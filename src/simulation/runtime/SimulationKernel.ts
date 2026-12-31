import * as T from 'three';
import { AutomaticDriver } from '../driving/AutomaticDriver';
import { deployment, wetPowerLimit } from '../driving/DrivingAssists';
import { DriverPlan } from '../driving/DriverPlan';
import { IncidentHandler } from '../race/IncidentHandler';
import { type Pose, SimulationState } from './SimulationState';
import { stepSeconds } from './SimulationClock';

export type ContactObserver = (pose: Pose, h: number) => void;
export class SimulationKernel {
  readonly plan: DriverPlan;
  readonly driver: AutomaticDriver;
  readonly incidents: IncidentHandler;
  onRouteChanged?: () => void;
  onLap?: () => void;
  onInvalidate?: () => void;
  constructor(readonly state: SimulationState) {
    this.plan = new DriverPlan(state);
    this.driver = new AutomaticDriver(this.plan);
    this.incidents = new IncidentHandler(state, (refresh) => {
      this.plan.learning.rejectAttempt();
      this.onInvalidate?.();
      if (refresh) this.refresh();
    });
  }
  resetControls() {
    this.driver.reset();
    this.incidents.reset();
  }
  refresh() {
    this.plan.profile.buildSpeedPlan();
    this.onRouteChanged?.();
  }
  pose(forward?: T.Vector3): Pose {
    return this.state.manual ? this.state.vehicle.motion.pose : this.guidedPose(forward);
  }
  private up = new T.Vector3(0, 1, 0);
  private left = new T.Vector3();
  private surfaceUp = new T.Vector3();
  private basis = new T.Matrix4();
  private heading = new T.Quaternion();
  private measureA = new T.Vector3();
  private measureB = new T.Vector3();
  guidedPose(forward = this.plan.route.tangentAt(this.state.distance)) {
    const { state, plan } = this;
    const position = plan.route.point(state.distance),
      left = this.left.set(forward.z, 0, -forward.x).normalize();
    const up = this.surfaceUp.crossVectors(forward, left).normalize();
    position.addScaledVector(left, state.vehicle.dynamics.offset);
    position.y = state.track.surface.contact(position, false)?.height ?? position.y;
    const quaternion = new T.Quaternion().setFromRotationMatrix(this.basis.makeBasis(left, up, forward));
    quaternion.multiply(this.heading.setFromAxisAngle(this.up, state.vehicle.dynamics.headingError));
    return { position, quaternion };
  }
  sampleContacts(h: number, pose = this.pose()) {
    const { state, plan } = this,
      { vehicle: v, race } = state;
    const merge = plan.route.kerbDriver && race.lap === 1 && race.activePitStation(state.s) !== undefined;
    const kerb = state.road.sampleContacts(h, pose, v.dynamics, v.speed, state.s, merge);
    if (state.trial && kerb) plan.learning.trialKerb = true;
  }
  tick(dt: number, observe?: ContactObserver, beforeLast?: ContactObserver) {
    const { state } = this;
    if (!Number.isFinite(dt) || dt <= 0) return 0;
    if (state.status === 'complete') {
      if (!state.manual)
        for (let t = 0; t < dt; t += stepSeconds)
          state.vehicle.dynamics.suspension.step(Math.min(stepSeconds, dt - t), 0, 0, 0, 0);
      return 0;
    }
    if (state.status !== 'running') return 0;
    return state.clock.advance(dt, (h, last) => {
      const metres = this.step(h, observe, last ? beforeLast : undefined);
      if (state.status !== 'running') state.clock.remainder = 0;
      return metres;
    });
  }
  private step(h: number, observe?: ContactObserver, beforeLast?: ContactObserver) {
    const { state, driver, plan } = this,
      { route, profile, learning } = plan;
    const { player, race, vehicle: v, manual, track } = state,
      d = v.dynamics;
    state.updateWeather();
    if (race.recovering) {
      race.recoveryHold = Math.max(0, race.recoveryHold - h);
      return 0;
    }
    if (!manual) driver.target(h);
    const shaft = v.shaftSpeed;
    if (v.speed * 3.6 >= 50) race.launchRestricted = false;
    const deploy =
      race.flying &&
      !race.launchRestricted &&
      (manual ? !player.reverse && !player.clutch : !Number.isFinite(state.limitKmh));
    const assist = manual ? 1 : deployment(driver.attack, v.energyEnabled, v.gearbox.energy, v.speed);
    const available = v.availableForce(h, shaft, deploy, assist * wetPowerLimit(state.weather.water));
    const tangent = manual ? undefined : route.tangentAt(state.distance);
    const pose = this.pose(tangent);
    if (tangent && !state.trial) {
      const result = this.incidents.guided(h, pose, tangent, race.flying);
      if (result === 'recover') {
        driver.reset();
        learning.incident = undefined;
        this.refresh();
      }
      if (result) return 0;
    }
    beforeLast?.(pose, h);
    this.sampleContacts(h, pose);
    d.suspension.setInlet(v.speed, d.vy);
    const input = manual ? player.command(h, v.speed, available, d) : undefined;
    const zone = race.routeAeroZone(state.s, state.weather.water);
    const opening = v.wing(
      h,
      zone,
      input ? input.force <= 0 || player.reverse : driver.accelerationCommand < -0.5,
      manual,
      race.flying
    );
    const slope = tangent ? Math.atan2(tangent.y, Math.hypot(tangent.x, tangent.z)) : v.motion.slope(player.reverse);
    const index = manual ? Math.floor(state.distance / profile.planStep) : driver.index;
    const vertical =
      v.speed ** 2 *
      T.MathUtils.lerp(
        profile.verticalCurve[index],
        profile.verticalCurve[(index + 1) % profile.verticalCurve.length],
        state.distance / profile.planStep - index
      );
    const k = manual ? track.curvature(state.s) : route.curvature(state.distance);
    const command = input ?? driver.pedals(h, available, shaft, slope, opening, k);
    const stopped = manual && v.speed < 0.08 && command.force <= 0;
    v.powerStep(h, manual && player.reverse, command, available, slope, vertical, opening, shaft);
    if (stopped) v.speed = 0;
    race.timing.finishHold = Math.max(0, race.finishHold - h);
    observe?.(pose, h);
    const metric = manual ? 1 : this.metric();
    if (!manual) command.steer = driver.steer(pose, k, metric);
    const ds = h * d.integrate(h, manual && player.reverse ? -v.speed : v.speed, manual ? 0 : k, command.steer);
    race.replay.record(state, pose, k);
    if (!tangent) return this.movePlayer(h);
    if (!state.trial) learning.trace(route.region(state.s), driver.nearExit);
    return this.moveGuided(h, ds, metric, pose, tangent);
  }
  private metric() {
    const { state, plan } = this;
    const a = Math.max(0, state.distance - 0.5),
      b = Math.min(state.track.length, state.distance + 0.5);
    return plan.route.point(b,this.measureB).distanceTo(plan.route.point(a,this.measureA)) / Math.max(0.01, b - a);
  }
  private movePlayer(h: number) {
    const { state } = this,
      { vehicle: v, player, race, track } = state;
    const step = v.motion.move(track, state.s, h, v.dynamics, v.speed, player.reverse);
    v.speed = step.speed;
    state.travelled += step.traveled;
    if (!race.invalidLap && (step.hit || state.road.outsideRoad(v.motion.pose, true))) this.incidents.invalidate(false);
    const old = track.layout.grid.s + race.manualDistance;
    race.manualDistance += step.ds;
    state.distance = track.wrap(race.manualDistance);
    const carry = race.advance(old, old + step.ds, h);
    if (race.manualDistance >= track.length) {
      const { complete } = race.finish(true, carry);
      if (complete) {
        state.distance = track.length;
        state.status = 'complete';
      } else {
        race.manualDistance -= track.length;
        v.gearbox.beginLap();
      }
    }
    return step.traveled;
  }
  private moveGuided(h: number, ds: number, metric: number, pose: Pose, tangent: T.Vector3) {
    const { state, driver, plan } = this,
      { vehicle: v, race, track } = state;
    const previous = state.s;
    // Interpolate the timing gate against the whole step, including the
    // fraction past the line. Sample the old trajectory only up to its end.
    const projected = state.distance + ds / Math.max(0.3, metric);
    state.distance = Math.min(track.length, projected);
    const next = plan.route.tangentAt(state.distance);
    const turn = Math.atan2(next.x * tangent.z - next.z * tangent.x, next.x * tangent.x + next.z * tangent.z);
    v.dynamics.advanceHeading(h, turn);
    // Trials score station crossing time and exit velocity. They have no
    // odometer, timing gates, or replay consumer for a second world pose.
    if (state.trial) return ds;
    plan.learning.measure(previous, h);
    const carry = race.advance(previous, track.layout.grid.s + projected, h);
    const metres =
      pose.position.distanceTo(this.guidedPose(next).position) + Math.max(0, projected - track.length) * metric;
    state.travelled += metres;

    if (race.rejoin && state.distance >= race.rejoin.end) {
      race.rejoin = undefined;
      this.onRouteChanged?.();
    }
    if (state.distance >= track.length && !race.lastLap) {
      const { accepted } = race.finish(false, carry);
      plan.learning.finish(accepted);
      this.incidents.reset();
      state.distance = projected - track.length;
      v.gearbox.deploymentAllowed = race.flying && !Number.isFinite(state.limitKmh);
      if (!race.flying) v.disableDeployment();
      v.gearbox.beginLap();
      this.onLap?.();
    } else if (race.lastLap && (driver.remaining < 0.12 || (driver.remaining < 0.35 && v.speed < 0.2))) {
      state.distance = track.length;
      v.speed = 0;
      v.dynamics.vy = v.dynamics.yawRate = v.dynamics.ay = v.dynamics.acceleration = 0;
      state.status = 'complete';
    }
    return metres;
  }
}
