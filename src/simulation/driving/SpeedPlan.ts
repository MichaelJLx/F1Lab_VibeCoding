import * as T from 'three';
import { waterDrag } from '../vehicle/Conditions';
import { circuitDensity } from '../vehicle/Atmosphere';
import { rollingCoefficient, tyreCompounds } from '../vehicle/TyreCompound';
import { nominalGap, platformForces } from '../vehicle/AeroPlatform';
import { advanceWing, wingOpening } from '../vehicle/ActiveAero';
import { plannedForce } from '../vehicle/Gearbox';
import { tyreCapacity, suspensionParameters } from '../vehicle/Suspension';
import { lateralParameters } from '../vehicle/LateralDynamics';
import { wetPowerLimit } from './DrivingAssists';
import type { SimulationState } from '../runtime/SimulationState';
import type { Trajectory } from './Trajectory';
import type { DriverMemory } from './DriverMemory';
const iterations = 12;
const topSpeed = 110; // m/s, search bound only. The forward pass solves the power limit.

export class SpeedPlan {
  verticalCurve: number[] = [];
  densityCurve: number[] = [];
  headwind: number[] = [];
  crosswind: number[] = [];
  gradeCurve: number[] = [];
  brakingLimit: number[] = [];
  lateralCurve: number[] = [];
  pathLengths: number[] = [];
  speedPlan: number[] = [];
  planStep = 5;
  private speedSamples?: Float64Array;

  constructor(
    readonly state: SimulationState,
    readonly route: Trajectory,
    private source: { memory: DriverMemory }
  ) {}
  private get assistLimit() {
    return wetPowerLimit(this.state.weather.water);
  }
  private routeAeroZone(station: number) {
    return this.state.race.routeAeroZone(station, this.state.weather.water);
  }
  plannedSpeedAt(station: number) {
    return this.speedPlan[Math.floor(this.state.track.wrap(station - this.state.track.layout.grid.s) / this.planStep)];
  }
  // First estimate of acceleration for the load transfer calculation.
  driveAcceleration(v: number, opening: number, i: number, deployment: boolean) {
    const axial = v + this.headwind[i],
      across = this.crosswind[i],
      mass = lateralParameters.mass;
    const aero = platformForces(
      Math.hypot(axial, across),
      opening,
      nominalGap.front,
      nominalGap.rear,
      Math.atan2(across, axial),
      this.densityCurve[i]
    );
    const losses =
      (rollingCoefficient(v) * tyreCompounds[this.state.vehicle.tyreCompound].rolling) / tyreCompounds.soft.rolling +
      waterDrag(this.state.weather.water, v);
    return Math.min(
      14,
      (plannedForce(v, deployment, this.assistLimit) - aero.drag - losses * (mass * 9.81 + aero.downforce)) / mass -
        this.gradeCurve[i]
    );
  }
  // The worker can precompute load sensitivity for the final path. Never
  // cache grip, water-film loss, braking margins or the resulting speeds.
  createLoadTable() {
    return new Float64Array(Math.ceil(this.state.track.length / 5) * iterations * 4);
  }
  buildSpeedPlan(reuseGeometry = false, loadTable?: Float64Array) {
    const n = Math.ceil(this.state.track.length / 5);
    this.planStep = this.state.track.length / n;
    const speeds = this.speedPlan,
      curvatures = this.lateralCurve;
    const { FL, FR, RL, RR } = this.state.vehicle.dynamics.tyres;
    const weather = this.state.weather,
      water = weather.water;
    const assistLimit = this.assistLimit;
    const rolling = tyreCompounds[this.state.vehicle.tyreCompound].rolling / tyreCompounds.soft.rolling;
    const frontGrip = lateralParameters.grip * Math.min(FL.grip, FR.grip);
    const rearGrip = lateralParameters.grip * Math.min(RL.grip, RR.grip);
    // Leave some of the rear force budget for rotation when the driven
    // tyres have lost more grip than the fronts.
    const attackScale = this.state.vehicle.wearEnabled
      ? 1 - 0.65 * T.MathUtils.smoothstep(1 - rearGrip / frontGrip, 0.01, 0.055)
      : 1;
    // A standing lap starts from rest but must never brake to zero at the line.
    const fromRest = this.state.race.lap === 1 || this.state.race.standingLap;
    // Plan an early lift for the compression and crest at Eau Rouge/Raidillon.
    // The valley briefly raises the normal load well above the sustained limit.
    const compression = this.route.kerbDriver && this.state.race.timed ? this.route.groups[1] : undefined;
    const mass = lateralParameters.mass;
    // Estimated lateral acceleration envelope (m/s²), shared by every corner.
    const frontShare = lateralParameters.rearArm / (lateralParameters.frontArm + lateralParameters.rearArm);
    const wheelbase = lateralParameters.frontArm + lateralParameters.rearArm;
    const referenceF = (mass * 9.81 * frontShare) / 2;
    const referenceR = (mass * 9.81 * (1-frontShare)) / 2;
    const safetyMargin = (v: number) => {
      const mid = T.MathUtils.smoothstep(v, 29, 45) * (1 - T.MathUtils.smoothstep(v, 58, 75));
      return (this.state.race.timed ? 0.84 + 0.065 * T.MathUtils.smoothstep(v, 22, 60) + 0.02 * mid : 0.84) *
        (water ? 0.94 : 1);
    };
    // Bisection visits a discrete set of exactly representable speeds. The
    // same speed at different stations has identical tyre film and margin
    // only within this build. Clear before using any new tyre/weather state.
    const divisions = 1 << iterations;
    const samples = reuseGeometry && loadTable && this.state.race.timed
      ? (this.speedSamples ??= new Float64Array(divisions * 3)) : undefined;
    samples?.fill(0);
    const envelope = (v: number, opening: number, i: number, ax = 0, save = -1) => {
      const vertical = this.verticalCurve[i],
        density = this.densityCurve[i];
      const normal = mass * (9.81 + T.MathUtils.clamp(v * v * vertical, -7, 10));
      const transfer = (mass * ax * suspensionParameters.cgHeight) / wheelbase;
      const axial = v + this.headwind[i],
        across = this.crosswind[i];
      const air = across ? Math.hypot(axial, across) : Math.abs(axial),
        beta = across || axial < 0 ? Math.atan2(across, axial) : 0;
      const baseline = platformForces(air, opening, nominalGap.front, nominalGap.rear, beta, density);
      const deflection = (force: number, spring: number) =>
        T.MathUtils.clamp(force / (2 * spring), -suspensionParameters.travel, suspensionParameters.travel);
      const aero = platformForces(
        air,
        opening,
        nominalGap.front -
          deflection(
            baseline.frontDownforce - transfer + (normal - mass * 9.81) * frontShare,
            suspensionParameters.frontSpring
          ),
        nominalGap.rear -
          deflection(
            baseline.rearDownforce + transfer + (normal - mass * 9.81) * (1 - frontShare),
            suspensionParameters.rearSpring
          ),
        beta,
        density
      );
      const margin = safetyMargin(v);
      const frontFilm = water ? Math.min(FL.waterGrip(v), FR.waterGrip(v)) : 1;
      const rearFilm = water ? Math.min(RL.waterGrip(v), RR.waterGrip(v)) : 1;
      if (loadTable && save >= 0) {
        const loadF = normal * frontShare - transfer + aero.frontDownforce;
        const loadR = normal * (1 - frontShare) + transfer + aero.rearDownforce;
        loadTable[save] = v;
        loadTable[save+1] = opening;
        loadTable[save+2] = Math.pow(Math.max(0,loadF/2)/referenceF,suspensionParameters.loadExponent);
        loadTable[save+3] = Math.pow(Math.max(0,loadR/2)/referenceR,suspensionParameters.loadExponent);
      }
      const axle = (share: number, load: number, grip: number) =>
        (2 * tyreCapacity(load / 2, (mass * 9.81 * share) / 2, grip) * margin) / mass;
      const front = axle(frontShare, normal * frontShare - transfer + aero.frontDownforce, frontGrip * frontFilm);
      const rear = axle(1 - frontShare, normal * (1 - frontShare) + transfer + aero.rearDownforce, rearGrip * rearFilm);
      let lateral = Math.min(front / frontShare, rear / (1 - frontShare));
      if (!this.state.race.timed) lateral = Math.min(lateral, 16 + 0.0047 * v * v + normal / mass - 9.81);
      return {
        front,
        rear,
        lateral,
        drag:
          aero.drag +
          (rollingCoefficient(v) * rolling + waterDrag(water, v)) * (normal + aero.downforce) +
          mass * this.gradeCurve[i],
      };
    };
    const remaining = (capacity: number, lateral: number) => Math.sqrt(Math.max(0, capacity ** 2 - lateral ** 2));
    let travel = this.routeAeroZone(this.state.track.layout.grid.s - 1) ? 1 : 0;
    const openings: number[] = [];
    for (let i = 0; i < n; i++) {
      const d = i * this.planStep;
      let local = 0;
      if (!reuseGeometry) {
        const a = this.route.point(d - 20),
          b = this.route.point(d),
          c = this.route.point(d + 20);
        const ab = b.clone().sub(a),
          bc = c.clone().sub(b);
        this.densityCurve[i] = circuitDensity(this.state.track.id, b.y, weather.air);
        const dx = c.x - a.x,
          dz = c.z - a.z,
          norm = Math.max(0.01, Math.hypot(dx, dz));
        this.headwind[i] = -(weather.windX * dx + weather.windZ * dz) / norm;
        this.crosswind[i] = (weather.windZ * dx - weather.windX * dz) / norm;
        this.gradeCurve[i] = (9.81 * (c.y - a.y)) / Math.max(1, ab.length() + bc.length());
        this.verticalCurve[i] =
          (bc.y / Math.max(0.1, bc.length()) - ab.y / Math.max(0.1, ab.length())) /
          Math.max(1, (ab.length() + bc.length()) / 2);
        this.pathLengths[i] = b.distanceTo(this.route.point(d + this.planStep));
        // Estimate the path curvature over a car-length scale in hairpins and
        // a longer steering horizon in fast bends to suppress map-sampling kinks.
        local = Math.abs(this.route.curvature(d));
        const span = T.MathUtils.clamp(1 / Math.sqrt(Math.max(0.001, local)), 5, 18);
        const k = Math.abs(this.route.curvature(d, span));
        curvatures[i] = k;
      }
      const k = curvatures[i];
      travel = advanceWing(
        travel,
        !!this.routeAeroZone(this.state.track.layout.grid.s + d),
        this.pathLengths[i] /
          Math.max(5, this.route.referenceSpeed(this.state.track.wrap(this.state.track.layout.grid.s + d)))
      );
      openings[i] = wingOpening(travel);
      let lo = 0,
        hi = topSpeed;
      for (let j = 0; j < iterations; j++) {
        const v = (hi + lo) / 2, at = (i*iterations+j)*4;
        let capacity: number;
        if (samples && loadTable && loadTable[at] === v && loadTable[at+1] === openings[i]) {
          // This station, speed and wing position were solved on the same
          // geometry and wind arrays. Divergent bisection paths fall through.
          const jv = ((v * divisions) / topSpeed) * 3;
          if (!samples[jv]) {
            samples[jv] = safetyMargin(v);
            samples[jv + 1] = frontGrip * (water ? Math.min(FL.waterGrip(v), FR.waterGrip(v)) : 1);
            samples[jv + 2] = rearGrip * (water ? Math.min(RL.waterGrip(v), RR.waterGrip(v)) : 1);
          }
          const margin = samples[jv];
          const front = (2 * (samples[jv+1] * referenceF * loadTable[at+2]) * margin) / mass;
          const rear = (2 * (samples[jv+2] * referenceR * loadTable[at+3]) * margin) / mass;
          capacity = Math.min(front/frontShare,rear/(1-frontShare));
        } else capacity = envelope(v, openings[i], i, 0, loadTable && !reuseGeometry ? at : -1).lateral;
        if (k * v * v <= capacity) lo = v;
        else hi = v;
      }
      const station = this.state.track.wrap(this.state.track.layout.grid.s + d);
      // A measured straight-line speed envelope suppresses unrealistic overspeed
      // before Bus Stop; the backward braking pass still chooses the braking point.
      for (const cap of this.state.track.layout.driving.speedCaps)
        if (station >= cap.start && station <= cap.end) {
          lo = Math.min(lo, this.route.referenceSpeed(station) * cap.multiplier + cap.offset);
        }
      const pitStation = this.state.race.pitStation(this.state.track.layout.grid.s + d);
      if (pitStation >= this.state.track.pit!.limitEntry && pitStation <= this.state.track.pit!.limitExit) {
        // Pit walls leave little recovery space. Budget lateral acceleration on
        // the local exit radius before the braking sweep places the turn-in point.
        if (reuseGeometry) local = Math.abs(this.route.curvature(d));
        lo = Math.min(lo, this.state.track.pit!.speedLimit / 3.6, Math.sqrt(4.5 / Math.max(0.001, local, k)));
      }
      const corner = this.route.region(station);
      const proximity = Math.exp(-(((station - this.route.turns[corner]) / 60) ** 2));
      speeds[i] =
        lo *
        (1 + attackScale * this.route.apexGain[corner] * proximity) *
        (1 - 0.035 * this.source.memory.corners[corner].caution * proximity);
      // Apply the compression limit after any attack bonus. Leave room
      // for steering corrections and the transient suspension load.
      if (compression && station >= compression.start && station < compression.end)
        speeds[i] = Math.min(speeds[i], Math.sqrt((5.5 * 9.81) / Math.max(0.0001, k)));
    }
    // Two sweeps carry acceleration and braking constraints across the timing line.
    for (let pass = 0; pass < 2; pass++) {
      if (pass > 0) {
        let previous = this.routeAeroZone(this.state.track.layout.grid.s - this.planStep),
          enabled = !!previous;
        travel = enabled ? 1 : 0;
        for (let i = 0; i < n; i++) {
          const zone = this.routeAeroZone(this.state.track.layout.grid.s + i * this.planStep);
          if (zone !== previous) enabled = !!zone;
          if ((speeds[(i + 1) % n] ** 2 - speeds[i] ** 2) / (2 * this.pathLengths[i]) < -0.5) enabled = false;
          travel = advanceWing(travel, enabled, this.pathLengths[i] / Math.max(3, speeds[i]));
          openings[i] = wingOpening(travel);
          previous = zone;
        }
      }
      speeds[n] = this.state.race.lastLap ? 0 : fromRest ? topSpeed : speeds[0];
      // Near full steering lock the inside front unloads before peak
      // curvature. Transfer braking upstream so the tyre can roll again
      // before turn-in. Fade by distance along the chosen line.
      // For a maximum-lock apex, finish release 10 m ahead (0.25 × 40 m).
      let hairpin = 0;
      for (let i = n - 1; i >= 0; i--) {
        const lock = Math.atan(wheelbase * curvatures[i]);
        hairpin = Math.max(1.25 * T.MathUtils.smoothstep(lock, 0.36, 0.48), hairpin - this.pathLengths[i] / 40);
        const v = speeds[i + 1],
          ay = curvatures[i] * v * v;
        const capacity = envelope(v, openings[i], i, -Math.min(30, 12 + 0.0029 * v * v));
        const bias = suspensionParameters.brakeFront;
        const available = Math.min(
          remaining(capacity.front, ay * frontShare) / bias,
          remaining(capacity.rear, ay * (1 - frontShare)) / (1 - bias)
        );
        const pit = this.state.race.pitStation(this.state.track.layout.grid.s + i * this.planStep);
        const attack = this.state.race.timed ? 1 - T.MathUtils.smoothstep(curvatures[i] * v * v, 2, 10) : 0;
        const s = this.state.track.layout.grid.s + i * this.planStep;
        const lift = compression && s >= compression.start && s < compression.end;
        const late = attackScale * this.route.late[this.route.region(s)];
        const brake = Math.min(
          lift ? 5 : Infinity,
          pit >= this.state.track.pit!.limitEntry && pit <= this.state.track.pit!.limitExit
            ? 4
            : 12 + (5 + 2 * late) * attack + 0.0029 * v * v,
          (0.8 + (0.15 + 0.04 * late) * attack) * available + capacity.drag / mass
        );
        speeds[i] = Math.min(
          speeds[i],
          Math.sqrt(Math.max(0, v * v + 2 * brake * (1 - Math.min(1, hairpin)) * this.pathLengths[i]))
        );
      }
      if (pass === 0) this.brakingLimit = speeds.slice();
      if (fromRest) speeds[0] = 0;
      for (let i = 0; i < n; i++) {
        const v = speeds[i],
          capacity = envelope(v, openings[i], i, this.driveAcceleration(v, openings[i], i, this.state.race.flying));
        const traction = remaining(capacity.rear, curvatures[i] * v * v * (1 - frontShare));
        speeds[i + 1] = Math.min(
          speeds[i + 1],
          Math.sqrt(
            Math.max(
              0,
              v * v +
                2 *
                  (Math.min(traction, plannedForce(v, this.state.race.flying, assistLimit) / mass) -
                    capacity.drag / mass) *
                  this.pathLengths[i]
            )
          )
        );
      }
      if (!this.state.race.lastLap && !fromRest) speeds[0] = Math.min(speeds[0], speeds[n]);
    }
    this.applySlideLimits();
  }
  // Reapply at the line as the worker may have started before a late-lap incident.
  // Limit both targets and the driver's full-throttle override before the recorded station.
  applySlideLimits() {
    const n = this.pathLengths.length;
    for (const mark of this.source.memory.slides) {
      const centre = Math.round(this.state.track.wrap(mark.station - this.state.track.layout.grid.s) / this.planStep);
      const approach = Math.ceil(240 / this.planStep),
        exit = Math.ceil(140 / this.planStep);
      for (let offset = -approach; offset <= exit; offset++) {
        const i = (centre + offset + n) % n;
        const d =
          this.state.track.wrap(
            this.state.track.layout.grid.s + i * this.planStep - mark.station + this.state.track.length / 2
          ) -
          this.state.track.length / 2;
        const dv2 =
          d < 0
            ? 2 * Math.min(45, 15 + 0.003 * this.speedPlan[i] ** 2) * Math.max(0, -d - 8)
            : 2 * 11 * Math.max(0, d - 10);
        const limit = Math.sqrt(mark.safeSpeed ** 2 + dv2);
        this.speedPlan[i] = Math.min(this.speedPlan[i], limit);
        this.brakingLimit[i] = Math.min(this.brakingLimit[i], limit);
      }
    }
    if (this.state.race.timed) this.speedPlan[n] = this.speedPlan[0];
  }
  plannedSpeed() {
    const t = this.state.distance / this.planStep,
      i = Math.min(this.speedPlan.length - 2, Math.floor(t));
    return T.MathUtils.lerp(this.speedPlan[i], this.speedPlan[i + 1], t - i);
  }
}
