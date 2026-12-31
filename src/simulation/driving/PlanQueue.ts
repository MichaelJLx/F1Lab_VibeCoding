import { unpackPath } from './PathSampler';
import * as T from 'three';
import type { DriverPlan } from './DriverPlan';
import type { LapPlan, PlanRequest } from './PlanSearch';
import { corners } from '../vehicle/Suspension';

/** Plan versioning and adoption. Predictions never mutate the live car. */
export class PlanQueue {
  constructor(
    private plan: DriverPlan,
    private displayLine: () => boolean,
    private showPlan: (display?: Float32Array) => void,
    private localPlan: (request: PlanRequest) => LapPlan
  ) {}
  cancel() {
    this.generation++;
    this.requestedLap = 0;
    this.pendingPlan = undefined;
  }
  dispose() {
    this.cancel();
    this.planWorker?.terminate();
    this.planWorker = undefined;
  }
  // Browser builds this in a dedicated worker. Node regression uses the same planner.
  planWorker?: Worker;
  pendingPlan?: { plan: LapPlan; path: T.CatmullRomCurve3 };
  private preparePlan(plan: LapPlan) {
    const path = unpackPath(plan.points);
    this.pendingPlan = { plan, path };
  }
  private requestedLap = 0;
  generation = 0;
  stageNextLap() {
    const { state, route, profile, learning } = this.plan;
    const lap = state.race.lap + (state.race.timed && state.race.invalidLap ? 0 : 1);
    if (this.requestedLap === lap || state.race.lastLap || state.race.recovering) return;
    this.requestedLap = lap;
    const observations = learning.observations.map((m, j) => {
      const copy = new Map(m);
      if (state.race.timed && learning.comparable && j < route.region(state.s) && !learning.incidents[j]) {
        const w = route.weights[j];
        copy.set(w, Math.min(copy.get(w) ?? Infinity, learning.regionTimes[j]));
      }
      return [...copy];
    });
    const anchors = learning.memory.groups.map((r) => ({
      ...r,
      best: r.best ? { ...r.best } : undefined,
      weights: r.weights ? [...r.weights] : undefined,
    }));
    if (state.race.flying && learning.comparable)
      route.groups.forEach(({ last }, i) => {
        if (route.kerbDriver || state.s > route.ends[last]) learning.saveGroup(i, anchors[i]);
      });
    const entrySpeeds = !learning.comparable ? route.groups.map(() => 0) : learning.entrySpeeds.slice();
    if (route.kerbDriver && state.race.lap === 1) {
      // The out lap reaches La Source slower than a rolling lap. Carry
      // its predicted finish speed forward to the first comparison gate.
      const end = profile.speedPlan[profile.speedPlan.length - 1];
      const run = route.groups[0].start - state.track.layout.grid.s;
      entrySpeeds[0] = Math.sqrt(Math.max(0, end * end + 2 * profile.driveAcceleration(end, 0, 0, true) * run));
    }
    const request: PlanRequest = {
      circuitId: state.track.id,
      condition: state.condition,
      weather: state.weather,
      cores: corners.map((k) => state.vehicle.dynamics.tyres[k].coreTemperature),
      displayLine: this.displayLine(),
      anchors,
      lap,
      count: state.race.count,
      weights: [...route.weights],
      slides: learning.memory.slides,
      energyEnabled: state.vehicle.energyEnabled,
      wearEnabled: state.vehicle.wearEnabled,
      compound: state.vehicle.tyreCompound,
      wear: corners.map((k) => state.vehicle.dynamics.tyres[k].degradation),
      temperatures: corners.map((k) => state.vehicle.dynamics.tyres[k].temperature),
      pressures: corners.map((k) => state.vehicle.dynamics.tyres[k].pressure),
      brakeHeat: corners.map((k) => state.vehicle.dynamics.tyres[k].brakeHeat),
      energy: state.vehicle.gearbox.energy,
      entrySpeeds,
      pickup: route.pickup,
      caution: learning.memory.corners.map((r) => r.caution),
      observations,
    };
    if (this.planWorker) {
      const generation = this.generation;
      this.planWorker.onmessage = ({ data }) => {
        if (
          data.generation === generation &&
          this.generation === generation &&
          data.plan.lap === state.race.lap + (state.race.timed && state.race.invalidLap ? 0 : 1)
        )
          this.preparePlan(data.plan);
      };
      this.planWorker.postMessage({ generation, request });
    } else this.preparePlan(this.localPlan(request));
  }
  adoptNextLap() {
    const { state, route, profile, learning } = this.plan;
    const pending = this.pendingPlan;
    this.cancel();
    if (!pending || pending.plan.lap !== state.race.lap) {
      if (route.kerbDriver) {
        if (state.race.timed) route.applyAnchors(learning.memory.groups);
        else {
          learning.restoreDriver();
          route.apexGain = route.blank();
          route.late = route.blank();
        }
      } else route.applyAnchors(learning.memory.groups, true);
      route.setPath(route.weights);
      profile.buildSpeedPlan();
      this.showPlan();
      return;
    }
    const { plan, path } = pending;
    route.apexGain = plan.apexGain;
    route.pickup = plan.pickup;
    route.entry = plan.entry;
    route.apex = plan.apex;
    route.exitOffset = plan.exitOffset;
    this.plan.comparisons = plan.comparisons;
    route.cut = plan.cut;
    route.late = plan.late;
    route.weights = plan.weights;
    route.racePath = path;
    profile.speedPlan = plan.speed;
    profile.brakingLimit = plan.braking;
    profile.pathLengths = plan.lengths;
    profile.verticalCurve = plan.vertical;
    profile.densityCurve = plan.density;
    profile.headwind = plan.headwind;
    profile.crosswind = plan.crosswind;
    profile.gradeCurve = plan.grade;
    profile.lateralCurve = plan.lateral;
    // A failed late corner can invalidate a selected trajectory. Normal lap
    // changes only install the worker result, including its draped line.
    const key = route.pathKey(route.weights),
      late = route.late.slice(),
      gain = route.apexGain.slice();
    route.applyAnchors(learning.memory.groups, true);
    const changed = route.pathKey(route.weights) !== key;
    if (changed) route.setPath(route.weights);
    const gripChanged =
      state.vehicle.wearEnabled && corners.some((k, i) => state.vehicle.dynamics.tyres[k].grip !== plan.grips[i]);
    if (
      changed ||
      gripChanged ||
      learning.memory.corners.some(
        (r, i) => r.caution !== plan.caution[i] || route.late[i] !== late[i] || route.apexGain[i] !== gain[i]
      )
    ) {
      profile.buildSpeedPlan(!changed, changed ? undefined : plan.loadTable);
    } else profile.applySlideLimits();
    this.showPlan(changed ? undefined : plan.display);
  }
}
