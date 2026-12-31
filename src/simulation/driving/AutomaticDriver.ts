import { steeringDemand } from './DrivingAssists';
import * as T from 'three';
import { tyreCompounds } from '../vehicle/TyreCompound';
import { platformForces } from '../vehicle/AeroPlatform';
import { lateralParameters } from '../vehicle/LateralDynamics';
import { corners } from '../vehicle/Suspension';
import type { DriverPlan } from './DriverPlan';
import type { Pose } from '../runtime/SimulationState';

/** The driver's pedal and steering inputs, separate from drivetrain and rack response. */
export class AutomaticDriver {
  accelerationCommand = 0;
  brakeForce = 0;
  remaining = 0;
  inPit = false;
  regulated = false;
  attack = false;
  index = 0;
  feedforward = 0;
  nearExit = false;
  private inverse = new T.Quaternion();
  constructor(private plan: DriverPlan) {}
  reset() {
    this.accelerationCommand = this.brakeForce = 0;
  }
  target(h: number) {
    const { state, profile } = this.plan,
      { vehicle: v, race, track } = state;
    const lapRemaining = track.length - state.distance;
    let target = Math.min(state.limitKmh / 3.6, profile.plannedSpeed() * state.pace);
    const localPitS = race.pitStation(state.s),
      pit = track.pit;
    const inPit = localPitS >= pit.entry && localPitS <= pit.exit;
    const remaining =
      race.lastLap && inPit ? pit.distanceBetween(localPitS, track.layout.pit.box.station) : lapRemaining;
    const regulated = inPit && localPitS <= pit.limitExit;

    if (regulated) target = Math.min(target, race.rules.pitTarget(target, localPitS, v.speed));
    // Keep enough creep torque to overcome rolling resistance until inside the
    // parking tolerance, then follow the final stopping envelope.
    if (race.lastLap)
      target = Math.min(
        Math.max(target, remaining > 0.12 ? 0.65 : 0),
        Math.sqrt(2 * 7 * Math.max(0, remaining - 0.08))
      );
    const index = Math.min(profile.speedPlan.length - 2, Math.floor(state.distance / profile.planStep));
    const v0 = profile.speedPlan[index] * state.pace,
      v1 = profile.speedPlan[index + 1] * state.pace;
    const planAcceleration = (v1 * v1 - v0 * v0) / (2 * Math.max(0.1, profile.pathLengths[index]));
    // A plan sample can straddle the exit beam. Never accelerate early.
    const feedforward =
      target >= state.limitKmh / 3.6 || (race.lastLap && remaining < 35)
        ? 0
        : regulated
          ? Math.min(planAcceleration, 2 * Math.max(0, pit.speedLimit / 3.6 - 1 - v.speed))
          : planAcceleration;
    const cruise = Number.isFinite(state.limitKmh),
      attack = !cruise && state.pace >= 1;
    const desiredAcceleration = T.MathUtils.clamp(
      (target - v.speed) * 4 + feedforward,
      -40,
      cruise ? 4.5 : attack ? 14 : 10.5
    );
    this.accelerationCommand += T.MathUtils.clamp(
      desiredAcceleration - this.accelerationCommand,
      -180 * h,
      (cruise ? 24 : attack ? 100 : 65) * h
    );

    this.remaining = remaining;
    this.inPit = inPit;
    this.regulated = regulated;
    this.attack = attack;
    this.index = index;
    this.feedforward = feedforward;
  }
  pedals(h: number, availableForce: number, drivenSpeed: number, slope: number, opening: number, k: number) {
    const { state, profile, route, learning } = this.plan,
      { vehicle: v, race } = state;
    const { RL, RR } = v.dynamics.tyres;
    const { index, attack, feedforward, regulated, inPit } = this;
    const suspension = v.dynamics.suspension;
    const resistance =
      platformForces(
        suspension.airSpeed,
        opening,
        suspension.frontGap,
        suspension.rearGap,
        suspension.beta,
        suspension.density,
        suspension.roll
      ).drag +
      v.dynamics.rollingDrag +
      lateralParameters.mass * 9.81 * Math.sin(slope);
    const corner = route.region(state.s);
    const learned = learning.memory.corners[corner];
    const frontLock = Math.max(-v.dynamics.tyres.FL.slip, -v.dynamics.tyres.FR.slip);
    const slip = Math.abs(
      Math.atan2(v.dynamics.vy - lateralParameters.rearArm * v.dynamics.yawRate, Math.max(3, v.speed))
    );

    const yawExcess = Math.abs(v.dynamics.yawRate) - v.speed * Math.abs(k);
    const oversteer =
      slip > 0.095 && (yawExcess > 0.12 || v.dynamics.steer * v.dynamics.yawRate < -0.003 || slip > 0.15);
    const locked = v.gearbox.brake > 0.05 && v.dynamics.tyres.FL.locked && v.dynamics.tyres.FR.locked;
    learning.observeIncident(
      v.speed <= 12
        ? undefined
        : oversteer
          ? 'oversteer'
          : Math.abs(v.dynamics.offset) > 2.5
            ? 'missed-apex'
            : locked
              ? 'front-lock'
              : undefined,
      h
    );
    // In a hairpin, wait for the steering to unwind before asking a worn
    // rear axle for the same drive as on a fast, open exit.
    let rearLoss = 0;
    if (v.wearEnabled && race.timed) {
      const deficit = 1 - Math.min(RL.grip, RR.grip) / tyreCompounds[v.tyreCompound].grip;
      const tight = T.MathUtils.smoothstep(Math.abs(v.dynamics.steer), 0.12, 0.3);
      rearLoss = T.MathUtils.smoothstep(deficit, 0.015, 0.08 - 0.035 * tight);
    }
    const apex = route.turns[corner],
      pickup = route.pickup[corner] * (1 - learned.caution) * (1 - 0.7 * rearLoss);
    const nearExit = state.s >= apex - 12 * pickup && state.s < apex + 95;
    let request = this.accelerationCommand * lateralParameters.mass + resistance;
    if (race.timed && !Number.isFinite(state.limitKmh)) {
      // On a straight the acceleration forecast is not a speed governor.
      // Preserve room for the next braking point and for lateral tyre force.
      const next = Math.min(index + 1, profile.brakingLimit.length - 1);
      const limit = Math.min(profile.brakingLimit[index], profile.brakingLimit[next]);
      const lateral = profile.lateralCurve[index] * v.speed ** 2;
      if (
        attack &&
        lateral < 3 &&
        v.speed + 1 < limit &&
        slip < 0.035 &&
        (feedforward >= 0 || (request < 0 && v.speed + 2 < limit))
      )
        request = availableForce;
      if (attack && nearExit && this.accelerationCommand >= -0.6 * pickup) {
        request += pickup * 0.12 * v.dynamics.rearDriveReserve;
      }
      const settledYaw = yawExcess < 0.08 && v.dynamics.steer * v.dynamics.yawRate >= 0;
      // Feed in power progressively as the rear contact patches unwind.
      // Waiting for a large slide caused a second steering input on exit.
      if (request > 0)
        request *=
          1 - T.MathUtils.smoothstep(slip, (settledYaw ? 0.046 : 0.038) - 0.018 * rearLoss, 0.115 - 0.03 * rearLoss);
      if (request < 0 && frontLock > 0.22) request *= 1 - 0.55 * T.MathUtils.smoothstep(frontLock, 0.22, 0.9);
    }
    // Trail the brake into turn-in. As lateral demand grows, release pressure
    // within the available tyre-force ellipse. Abort the trail on lock or power pickup.
    if (
      request < 0 ||
      (this.brakeForce > 0 &&
        nearExit === false &&
        state.s < apex &&
        Math.abs(v.dynamics.steer) > 0.012 &&
        request < resistance)
    ) {
      const susp = v.dynamics.suspension;
      const cap = corners.reduce(
        (sum, key) => sum + susp.capacity(key, lateralParameters.grip * v.dynamics.tyres[key].grip),
        0
      );
      const lateralForce = lateralParameters.mass * Math.abs(v.dynamics.ay);
      const reserve = Math.sqrt(Math.max(0, cap * cap - lateralForce * lateralForce));
      const wanted = Math.max(0, -request) * (oversteer ? 1 - 0.65 * T.MathUtils.smoothstep(slip, 0.08, 0.2) : 1);
      const releaseRate = cap * (frontLock > 0.15 || oversteer ? 14 : 3.8);
      this.brakeForce = Math.min(reserve, Math.max(wanted, this.brakeForce - releaseRate * h));
      request = -this.brakeForce;
    } else this.brakeForce = 0;
    if ((regulated || (route.kerbDriver && race.lap === 1 && inPit)) && request < 0) {
      // Ease the pedal when an inside tyre unloads on the narrow pit approach.
      const wheelSlip = Math.max(frontLock, -v.dynamics.tyres.RL.slip, -v.dynamics.tyres.RR.slip);
      request *= 1 - T.MathUtils.smoothstep(wheelSlip, 0.08, 0.35);
    }
    const coasting = this.accelerationCommand < -0.15 && request >= 0 && request < availableForce * 0.035;
    const coastRegen = coasting ? v.gearbox.coastRecoveryForce(drivenSpeed, h) : 0;
    if (coastRegen > 0) request = 0;

    this.nearExit = nearExit;
    return { force: request, regen: coastRegen, steer: 0 };
  }
  steer(pose: Pose, k: number, metric: number) {
    const { state, route } = this.plan,
      { vehicle: v, track } = state;
    const { inPit } = this;
    const look = T.MathUtils.clamp(4 + v.speed * 0.32, 5, Math.max(7, 24 / (1 + 14 * Math.abs(k))));
    const { position, quaternion } = pose;
    // Preview distances are metres, even where the garage is far from the
    // timing line and a pit sample spans only a fraction of a lap station.
    const previewScale = inPit ? 1 / Math.max(0.3, metric) : 1;
    const goal = route.point(state.distance + look * previewScale);
    const inverse = this.inverse.copy(quaternion).invert();
    const demand = (point: T.Vector3) => {
      const aim = point.sub(position).applyQuaternion(inverse);
      return (2 * aim.x) / Math.max(1, aim.x * aim.x + aim.z * aim.z);
    };
    // The distant point initiates turn-in; the near point preserves the apex in linked turns.
    const further = route.point(state.distance + (look + Math.min(16, v.speed * 0.23)) * previewScale);
    const transition = track.layout.driving.lookTransitions.reduce(
      (value, w) =>
        Math.max(value, T.MathUtils.smoothstep(state.s, ...w.start) * (1 - T.MathUtils.smoothstep(state.s, ...w.end))),
      0
    );
    const distantWeight = 0.32 + 0.13 * transition;
    const pursuit = (1 - distantWeight) * demand(goal) + distantWeight * demand(further);

    return steeringDemand(v.dynamics, v.speed, pursuit);
  }
}
