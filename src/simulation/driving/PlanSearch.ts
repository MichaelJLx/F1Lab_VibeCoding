import { packPath } from './PathSampler';
import * as T from 'three';
import type { Condition, Weather } from '../vehicle/Conditions';
import type { TyreCompound } from '../vehicle/TyreCompound';
import type { SlideMark } from './DriverMemory';
import { nextStrategy, type GroupMemory } from './LapLearning';
import { lineCandidates, selectTrial } from './LineSearch';
import { kerbTrials } from './KerbLine';
import { Gearbox } from '../vehicle/Gearbox';
import { corners } from '../vehicle/Suspension';
import type { Pose, SimulationState } from '../runtime/SimulationState';
import type { DriverPlan } from './DriverPlan';
export type PlanRequest = {
  circuitId: string;
  condition?: Condition;
  weather?: Weather;
  cores?: number[];
  displayLine?: boolean;
  anchors?: GroupMemory[];
  lap: number;
  count: number;
  weights: number[];
  slides: SlideMark[];
  energyEnabled: boolean;
  wearEnabled: boolean;
  compound: TyreCompound;
  wear: number[];
  temperatures: number[];
  pressures?: number[];
  brakeHeat?: number[];
  energy: number;
  entrySpeeds: number[];
  pickup: number[];
  caution: number[];
  observations: [number, number][][];
};
export type LapPlan = ReturnType<PlanSearch['planLap']>;

type Probe = {
  plan: DriverPlan;
  state: SimulationState;
  tick(dt: number): number;
  pose(): Pose;
  resetControls(): void;
};
export class PlanSearch {
  constructor(
    readonly plan: DriverPlan,
    private createProbe: () => Probe,
    private prepareDisplay: (sample: (distance: number) => T.Vector3) => Float32Array
  ) {}
  planLap(request: PlanRequest) {
    const work=this.search(request);
    let result=work.next();
    while(!result.done)result=work.next();
    return result.value;
  }
  *search(request: PlanRequest) {
    const { state, route, profile, learning } = this.plan;
    state.applyCondition(request.condition ?? 'dry', request.weather);
    if (request.anchors) learning.memory.groups = request.anchors;
    state.race.invalidLap = false;
    state.race.rejoin = undefined;
    state.race.recoveredToMain = false;
    state.race.recoveryHold = 0;
    state.race.count = request.count;
    state.race.lap = request.lap;
    route.weights = request.weights;
    learning.memory.slides = request.slides.map((mark) => ({ ...mark }));
    learning.observations = request.observations.map((entries) => new Map(entries));
    route.pickup = [...request.pickup];
    learning.memory.corners.forEach((r, i) => (r.caution = request.caution[i]));
    state.vehicle.energyEnabled = request.energyEnabled;
    state.vehicle.dynamics.wearEnabled = request.wearEnabled;
    state.vehicle.gearbox.energy = request.energy;
    corners.forEach((k, i) => {
      const tyre = state.vehicle.dynamics.tyres[k];
      tyre.compound = request.compound;
      tyre.restore(
        request.temperatures[i],
        request.wear[i],
        request.pressures?.[i],
        request.brakeHeat?.[i],
        request.cores?.[i]
      );
    });
    route.clearChoices();
    this.nextPath();
    this.plan.comparisons = [];
    if (state.race.timed) {
      if (!route.kerbDriver) route.applyAnchors(learning.memory.groups);
      yield* this.compareCorners(request.entrySpeeds);
    }
    // The live driver applies current slide memory when adopting this geometry.
    learning.memory.slides = [];
    const loadTable=state.race.timed && request.wearEnabled ? profile.createLoadTable() : undefined;
    profile.buildSpeedPlan(false,loadTable);
    const display = request.displayLine ? this.prepareDisplay((distance) => route.point(distance)) : undefined;
    return {
      display,
      loadTable,
      grips: corners.map((k) => state.vehicle.dynamics.tyres[k].grip),
      caution: request.caution,
      lap: state.race.lap,
      entry: route.entry,
      apex: route.apex,
      exitOffset: route.exitOffset,
      cut: route.cut,
      late: route.late,
      comparisons: this.plan.comparisons,
      weights: route.weights,
      points: packPath(route.racePath),
      apexGain: route.apexGain,
      pickup: route.pickup,
      speed: profile.speedPlan,
      vertical: profile.verticalCurve,
      density: profile.densityCurve,
      headwind: profile.headwind,
      crosswind: profile.crosswind,
      grade: profile.gradeCurve,
      lateral: profile.lateralCurve,
      braking: profile.brakingLimit,
      lengths: profile.pathLengths,
    };
  }
  *compareCorners(entries: number[]) {
    const { state, route, profile, learning } = this.plan;
    const probe = this.createProbe();
    const { state: trialState, plan: trialPlan } = probe;
    trialState.applyCondition(state.condition, { ...state.weather, dynamic: false });
    trialState.race.lap = state.race.lap;
    trialState.race.count = state.race.count;
    trialState.trial = true;
    trialPlan.route.pickup = [...route.pickup];
    trialPlan.learning.memory.corners = learning.memory.corners;
    trialPlan.learning.memory.groups = learning.memory.groups;
    trialPlan.route.weights = [...route.weights];
    trialPlan.learning.memory.slides = learning.memory.slides;
    this.plan.comparisons = route.groups.map(() => []);
    trialState.vehicle.energyEnabled = state.vehicle.energyEnabled;
    trialState.vehicle.dynamics.wearEnabled = state.vehicle.wearEnabled;
    // Restart every comparison on identical rubber, including its temperature.
    const resetTyres = () => {
      for (const k of corners) {
        const source = state.vehicle.dynamics.tyres[k],
          t = trialState.vehicle.dynamics.tyres[k];
        t.compound = source.compound;
        t.restore(source.temperature, source.degradation, source.pressure, source.brakeHeat, source.coreTemperature);
        t.omega = trialState.vehicle.speed / t.radius;
      }
    };
    const candidates = route.kerbDriver
      ? learning.memory.groups.map((record, i) => {
          const { start, end } = route.groups[i];
          const slowest = Math.min(
            ...profile.speedPlan.slice(Math.floor(start / profile.planStep), Math.ceil(end / profile.planStep))
          );
          return kerbTrials(record, slowest < 22);
        })
      : undefined;
    const rounds = candidates ? Math.max(...candidates.map((c) => c.length)) : 27;
    for (let trial = 0; trial < rounds; trial++) {
      const entry = Math.floor(trial / 9) - 1,
        apex = (Math.floor(trial / 3) % 3) - 1,
        exitOffset = (trial % 3) - 1;
      const choices = route.groups.map((_, i) => {
        if (candidates) return candidates[i][trial] ?? candidates[i][0];
        const memory = learning.memory.groups[i],
          step = memory.best ? memory.step : 1;
        // Keep the exact measured incumbent in the comparison: an exploratory
        // lap is adopted only if its complete group rollout is faster.
        if (entry === 0 && apex === 0 && exitOffset === 0 && memory.best) return { ...memory.best };
        const anchor = nextStrategy(memory);
        return {
          ...anchor,
          entry: T.MathUtils.clamp(anchor.entry + entry * step, -2, 2),
          apex: T.MathUtils.clamp(anchor.apex + apex * step, -2, 2),
          exitOffset: T.MathUtils.clamp(anchor.exitOffset + exitOffset * step, -2, 2),
          cut: apex === 0 ? anchor.cut : Math.min(0.45, anchor.cut + 0.25 * step),
          late: T.MathUtils.clamp(anchor.late + (entry > 0 ? 0.15 * step : entry < 0 ? -0.1 * step : 0), 0, 1.25),
        };
      });
      choices.forEach((choice, i) => trialPlan.route.useStrategy(i, choice));
      resetTyres();
      trialPlan.route.setPath(trialPlan.route.weights);
      trialPlan.profile.buildSpeedPlan();
      for (let i=0;i<route.groups.length;i++) {
        if (candidates && !candidates[i][trial]) continue;
        yield;
        const {turn,start,end}=route.groups[i];
        trialPlan.learning.trialIncident = trialPlan.learning.trialKerb = false;
        trialPlan.learning.incident = undefined;
        trialState.distance = start - state.track.layout.grid.s;
        trialState.vehicle.speed =
          entries[i] ||
          (route.kerbDriver || state.weather.water > 0 ? profile.plannedSpeedAt(start) : route.referenceSpeed(start));
        trialState.vehicle.gearbox = new Gearbox();
        trialState.vehicle.dynamics.reset();
        trialState.vehicle.gearbox.energy = state.vehicle.gearbox.energy;
        trialState.vehicle.gearbox.throttle = 1;
        resetTyres();
        for (let j = 0; j < 10; j++) trialState.vehicle.gearbox.update(0.1, trialState.vehicle.speed);
        trialState.status = 'running';
        trialState.clock.reset();
        trialState.race.timing.elapsed = 0;
        probe.resetControls();
        trialPlan.learning.braking = false;
        trialState.vehicle.aeroZone = trialState.race.routeAeroZone(start, trialState.weather.water);
        trialState.vehicle.previousZone = trialState.vehicle.aeroZone;
        trialState.vehicle.wingTravel = Number(!!trialState.vehicle.aeroZone);
        let time = 0,
          brake = 0,
          kerb = false,
          valid = true;
        while (trialState.s < end && time < 60) {
          const before = trialState.s;
          probe.tick(1 / 60);
          time += Math.min(1, (end - before) / Math.max(0.00001, trialState.s - before)) / 60;
          if (!brake && trialState.vehicle.gearbox.brake > 0.1) brake = trialState.s;
          const pose = probe.pose();
          if (state.track.barriers.sweep(pose.position, pose.quaternion, 0, 0, false)) {
            valid = false;
            break;
          }
          if (!route.kerbDriver && trialState.road.outsideRoad(pose, true)) {
            valid = false;
            break;
          }
          if (route.kerbDriver) {
            kerb = trialPlan.learning.trialKerb;
            if (
              trialPlan.learning.trialIncident ||
              trialState.road.outsideRoad(pose, true) ||
              Math.abs(trialState.vehicle.dynamics.ay) > 6 * 9.81
            ) {
              valid = false;
              break;
            }
          }
          for (const k of corners) {
            const local = trialState.road.contactCenters[k]!,
              s = trialState.s + local.z;
            const section = state.track.pose(s);
            const offset = local
              .clone()
              .applyQuaternion(pose.quaternion)
              .add(pose.position)
              .sub(section.position)
              .applyQuaternion(section.quaternion.invert()).x;
            const kerbWidth = state.track.curbWidth(s, offset);
            const clearance =
              state.track.width(s, offset) + kerbWidth - Math.abs(offset) - (k[0] === 'F' ? 0.15 : 0.19);
            if (clearance < (route.kerbDriver ? 0.025 : -0.05)) valid = false;
            if (
              !route.kerbDriver &&
              Math.abs(trialState.s - route.turns[turn]) < 65 &&
              trialState.vehicle.dynamics.suspension.surfaceGrip[k] < 0.99
            )
              kerb = true;
          }
          if (route.kerbDriver && !valid) break;
        }
        this.plan.comparisons[i].push({
          ...choices[i],
          time,
          exit: trialState.vehicle.speed * 3.6,
          brake,
          kerb,
          valid: valid && trialState.s >= end,
        });
      }
    }
    this.plan.comparisons.forEach((results, i) => {
      const best = selectTrial(results, route.runAfterGroup(i), learning.memory.groups[i]?.best);
      if (route.kerbDriver) {
        if (best) route.useStrategy(i, best);
        return;
      }
      // Score the exit as well as the apex. A faster split which sacrifices
      // the following straight can lose the complete comparison.
      if (best)
        for (let j = route.groups[i].turn; j <= route.groups[i].last; j++) {
          route.entry[j] = best.entry;
          route.apex[j] = best.apex;
          route.exitOffset[j] = best.exitOffset;
          route.cut[j] = best.cut;
          route.late[j] = Number(best.late) * (1 - learning.memory.corners[j].caution);
          route.pickup[j] = best.pickup;
          route.apexGain[j] = best.apexGain;
        }
    });
    trialPlan.route.dispose();
    // The caller builds the final speed profile after applying slide memory.
    route.setPath(route.weights);
  }
  nextPath() {
    const { state, route, profile, learning } = this.plan;
    if (route.kerbDriver) {
      if (state.race.timed) route.applyAnchors(learning.memory.groups);
      else learning.restoreDriver();
      route.setPath(route.weights);
      profile.buildSpeedPlan();
      return;
    }
    const best = route.weights.map((weight, j) => {
      let time = Infinity;
      for (const [tested, actual] of learning.observations[j]) {
        if (actual < time) {
          time = actual;
          weight = tested;
        }
      }
      return weight;
    });
    const choices = lineCandidates(best, route.groups);
    const forecast = (weights: number[]) => {
      route.setPath(weights);
      profile.buildSpeedPlan();
      const times = route.blank();
      for (let i = 0; i < profile.speedPlan.length - 1; i++) {
        const distance = i * profile.planStep;
        const j = route.region(state.track.layout.grid.s + distance);
        times[j] += (2 * profile.pathLengths[i]) / Math.max(1, profile.speedPlan[i] + profile.speedPlan[i + 1]);
      }
      return times;
    };
    const baseline = forecast(best);
    // Compare measured split deltas on tested lines. For an untested line,
    // compare its physics forecast with the same reference geometry.
    const score = (weights: number[]) =>
      forecast(weights).map((time, j) => {
        const observed = learning.observations[j].get(weights[j]);
        const reference = learning.observations[j].get(best[j]);
        return observed !== undefined && reference !== undefined ? observed - reference : time - baseline[j];
      });
    const scores = choices.map(score);
    // Score linked corners through their common exit using one complete candidate.
    route.weights = [...best];
    const groups = route.groups.map((g) => Array.from({ length: g.last - g.turn + 1 }, (_, i) => g.turn + i));
    for (const group of groups) {
      const cost = (k: number) => group.reduce((sum, j) => sum + scores[k][j], 0);
      let selected = 0;
      for (let k = 1; k < choices.length; k++) {
        if (cost(k) < cost(selected) - 0.002) selected = k;
      }
      for (const j of group) route.weights[j] = choices[selected][j];
    }
    const joinedTime = score(route.weights).reduce((sum, time) => sum + time, 0);
    const totals = scores.map((regions) => regions.reduce((sum, time) => sum + time, 0));
    const quickest = totals.indexOf(Math.min(...totals));
    if (totals[quickest] + 0.002 < joinedTime) route.weights = choices[quickest];
    route.setPath(route.weights);
    profile.buildSpeedPlan();
  }
}
