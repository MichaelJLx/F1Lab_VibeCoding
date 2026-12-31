import * as T from 'three';
import { DriverMemory } from './DriverMemory';
import type { SimulationState } from '../runtime/SimulationState';
import type { Trajectory } from './Trajectory';
import { groupCost, rememberKerbGroup } from './KerbLine';
import { rememberGroup, type GroupMemory } from './LapLearning';
import type { CornerReport, DriverTrace } from '../race/Timing';

export class DriverLearning {
  readonly tyreDrivers = new Map<string, DriverMemory>();
  memory: DriverMemory;
  comparable = true;
  observations: Map<number, number>[];
  entrySpeeds: number[];
  traces: DriverTrace[] = [];
  incidents: number[] = [];
  exits: number[] = [];
  regionTimes: number[] = [];
  braking = false;
  groupRuns: { start: number; entry: number; cost?: number }[] = [];
  trialIncident = false;
  trialKerb = false;
  incident?: { kind: string; time: number; station: number; speed: number; recorded: boolean };
  slidesThisLap = new Set<number>();
  report?: CornerReport;
  slideBins = new Set<number>();

  constructor(
    readonly state: SimulationState,
    readonly route: Trajectory
  ) {
    this.memory = this.driverForTyres();
    this.entrySpeeds = route.groups.map(() => 0);
    this.observations = route.turns.map(() => new Map<number, number>());
    this.reset(false);
  }
  reset(grid: boolean) {
    this.report = undefined;
    this.braking = false;
    this.resetRun();
    this.entrySpeeds.fill(0);
    this.observations.forEach((m) => m.clear());
    this.restoreDriver();
    this.comparable = !grid;
  }
  resetRun() {
    this.incident = undefined;
    this.trialKerb = this.trialIncident = false;
    this.slideBins.clear();
    this.slidesThisLap.clear();
    this.traces = this.route.turns.map(() => ({
      entry: 0,
      minimum: Infinity,
      brakeRelease: 0,
      turnIn: 0,
      pickup: 0,
      full: 0,
    }));
    this.groupRuns = [];
    this.incidents = this.route.blank();
    this.exits = this.route.blank();
    this.regionTimes = this.route.blank();
  }
  saveGroup(i: number, record: GroupMemory) {
    const { turn, last } = this.route.groups[i];
    const incident = this.incidents.slice(turn, last + 1).some(Boolean);
    const run = this.groupRuns[i];
    if (this.route.kerbDriver && run?.cost === undefined) return;
    if (this.route.kerbDriver) {
      rememberKerbGroup(record, this.route.strategyAt(turn), run.cost!, run.entry, incident);
    } else {
      const time = this.regionTimes.slice(turn, last + 1).reduce((a, b) => a + b, 0);
      rememberGroup(
        record,
        this.route.strategyAt(turn),
        time,
        this.traces[turn].entry,
        incident,
        this.route.weights.slice(turn, last + 1)
      );
    }
  }
  selectDriver() {
    const memory = this.driverForTyres();
    if (this.memory !== memory) {
      this.memory = memory;
      this.observations = this.memory.corners.map((r) => new Map(r.time ? [[r.line, r.time]] : []));
      this.entrySpeeds.fill(0);
      // Do not teleport to another learned line in the middle of a corner.
      if (this.state.status === 'idle' && !this.state.race.standingLap) {
        this.restoreDriver();
        this.route.setPath(this.route.weights);
      }
    }
    this.incident = undefined;
    if (this.state.race.timed && this.state.distance > 0) this.comparable = false;
  }
  private driverForTyres() {
    // Preserve the original key for the default setup. Keep the live
    // timing table shared, but isolate grip and power limits at every venue.
    const key =
      this.state.track.layout.driving.memoryKey + (this.state.condition === 'dry' ? '' : '.' + this.state.condition);
    const tyres =
      this.state.vehicle.wearEnabled || this.state.vehicle.tyreCompound !== 'soft'
        ? key + '.' + this.state.vehicle.tyreCompound + (this.state.vehicle.wearEnabled ? '.wear' : '.peak')
        : key;
    const profile = this.state.vehicle.energyEnabled ? tyres + '.ers' : tyres;
    let memory = this.tyreDrivers.get(profile);
    if (!memory) {
      memory = new DriverMemory(profile, this.route.turns.length, this.route.groups.length);
      this.tyreDrivers.set(profile, memory);
    }
    return memory;
  }
  observeIncident(kind: string | undefined, h: number) {
    // A single physics sample (kerb unload or the natural yaw reversal between
    // linked bends) must not become a permanent braking point on later laps.
    if (
      this.state.manual ||
      !this.comparable ||
      !kind ||
      (this.state.trial && !this.route.kerbDriver) ||
      !this.state.race.flying ||
      Number.isFinite(this.state.limitKmh) ||
      this.state.pace < 1
    ) {
      this.incident = undefined;
      return;
    }
    if (this.incident?.kind !== kind)
      this.incident = {
        kind,
        time: 0,
        station: this.state.track.wrap(this.state.s),
        speed: this.state.vehicle.speed,
        recorded: false,
      };
    const event = this.incident;
    event.time += h;
    // A trial starts on a settled, ideal line. Leave room for the real
    // approach to vary, without recording those short transients as errors.
    const window = this.route.kerbDriver && this.state.trial ? 0.1 : 0.18;
    if (event.time < window || event.recorded) return;
    event.recorded = true;
    if (this.state.trial) {
      this.trialIncident = true;
      return;
    }
    const corner = this.route.region(event.station),
      bin = Math.floor(event.station / 50);
    this.memory.corners[corner].lastError = kind;
    this.incidents[corner] = 1;
    if (kind === 'oversteer') this.slidesThisLap.add(corner);
    if (!this.slideBins.has(bin)) {
      this.slideBins.add(bin);
      this.memory.recordSlide(event.station, event.speed);
    }
  }
  restoreDriver() {
    // A kerb allowance is not an interpolation weight for the transit line.
    if (this.route.kerbDriver) {
      this.route.weights = this.route.blank();
      this.route.pickup = this.route.blank();
      this.route.entry = this.route.blank();
      this.route.exitOffset = this.route.blank();
      return;
    }
    this.route.weights = this.memory.corners.map((r) => r.line);
    this.route.pickup = this.memory.corners.map((r) => r.pickup);
    this.memory.corners.forEach((r, i) => {
      if (r.time) this.observations[i].set(r.line, r.time);
    });
  }

  rejectAttempt() {
    if (
      this.comparable &&
      this.state.race.timed &&
      !this.state.manual &&
      !Number.isFinite(this.state.limitKmh) &&
      this.state.pace >= 1
    ) {
      const corner = this.route.region(this.state.s),
        group = this.route.groups.findIndex((g) => corner >= g.turn && corner <= g.last);
      if (group >= 0) {
        const learn = this.route.kerbDriver ? rememberKerbGroup : rememberGroup;
        learn(this.memory.groups[group], this.route.strategyAt(corner), 0, this.state.vehicle.speed, true);
        this.memory.save();
      }
    }

    this.comparable = false;
    this.report = undefined;
  }
  trace(corner: number, nearExit: boolean) {
    const trace = this.traces[corner];
    if (!trace.entry) trace.entry = this.state.vehicle.speed;
    trace.minimum = Math.min(trace.minimum, this.state.vehicle.speed);
    if (!trace.turnIn && Math.abs(this.state.vehicle.dynamics.steer) > 0.025) trace.turnIn = this.state.s;
    if (this.braking && this.state.vehicle.gearbox.brake < 0.02) trace.brakeRelease = this.state.s;
    this.braking = this.state.vehicle.gearbox.brake > 0.02;
    if (nearExit && !trace.pickup && this.state.vehicle.gearbox.throttle > 0.04) trace.pickup = this.state.s;
    if (nearExit && this.state.vehicle.gearbox.throttle > 0.99 && !trace.full) trace.full = this.state.s;
  }
  measure(previousStation: number, h: number) {
    const trace = this.traces[this.route.region(previousStation)];
    if (this.state.race.flying && !this.state.trial)
      this.route.groups.forEach(({ start, end }, i) => {
        const crossing = (s: number) =>
          this.state.race.elapsed + (h * (s - previousStation)) / (this.state.s - previousStation);
        if (previousStation < start && this.state.s >= start) {
          this.entrySpeeds[i] = this.state.vehicle.speed;
          if (this.route.kerbDriver) this.groupRuns[i] = { entry: this.state.vehicle.speed, start: crossing(start) };
        }
        if (this.route.kerbDriver && previousStation < end && this.state.s >= end && this.groupRuns[i]) {
          const run = this.groupRuns[i];
          run.cost = groupCost(crossing(end) - run.start, this.state.vehicle.speed, this.route.runAfterGroup(i));
        }
      });
    const j = this.route.region(previousStation),
      end = this.route.ends[j];
    const fraction = this.state.s > end ? (end - previousStation) / (this.state.s - previousStation) : 1;
    this.regionTimes[j] += h * fraction;
    this.exits[j] = this.state.vehicle.speed * 3.6;
    if (fraction < 1 || this.state.distance >= this.state.track.length) {
      if (fraction < 1) this.regionTimes[j + 1] += h * (1 - fraction);
      if (this.state.race.flying) {
        const best = this.state.race.history.reduce(
          (winner, row, i) => (row[2] < (this.state.race.history[winner]?.[2] ?? Infinity) ? i : winner),
          0
        );
        const ref = this.state.race.timing.regionHistory[best]?.[j],
          last = this.state.race.timing.regionHistory.at(-1)?.[j];
        this.report = {
          i: j,
          delta: ref ? this.regionTimes[j] - ref.time : undefined,
          exitDelta: ref ? this.exits[j] - ref.exit : undefined,
          pickupDelta: last?.trace.pickup && trace.pickup ? trace.pickup - last.trace.pickup : undefined,
          previousSlide: !!last?.incident,
          limited: this.memory.slides.some(
            (mark) => this.route.region(mark.station) === j && mark.safeSpeed < mark.speed
          ),
        };
      }
    }
    if (Number.isFinite(this.state.limitKmh) || this.state.pace < 1) this.comparable = false;
  }
  finish(accepted: boolean) {
    if (accepted) {
      const timing = this.state.race.timing;
      timing.regionHistory.push(
        this.regionTimes.map((time, i) => ({
          time,
          exit: this.exits[i],
          incident: this.slidesThisLap.has(i),
          trace: { ...this.traces[i] },
        }))
      );
      if (this.comparable) {
        const sectors = timing.history.at(-1)!;
        this.memory.groups.forEach((record, i) => this.saveGroup(i, record));
        this.regionTimes.forEach((time, i) => {
          const r = this.memory.corners[i];
          if (this.incidents[i]) r.caution = Math.min(1, r.caution + 0.25);
          else {
            r.caution *= 0.96;
            const old = this.observations[i].get(this.route.weights[i]) ?? Infinity;
            this.observations[i].set(this.route.weights[i], Math.min(time, old));
            const similar = !r.trace || Math.abs(this.traces[i].entry - r.trace.entry) < 3;
            if (!r.time || (similar && time < r.time))
              Object.assign(r, {
                time,
                line: this.route.weights[i],
                pickup: this.route.pickup[i],
                trace: { ...this.traces[i] },
              });
          }
        });
        for (const mark of this.memory.slides) {
          if (this.slideBins.has(Math.floor(mark.station / 50))) {
            mark.cleanPasses = 0;
            continue;
          }
          mark.cleanPasses = (mark.cleanPasses ?? 0) + 1;
          if (mark.cleanPasses >= 2) mark.safeSpeed = Math.min(mark.speed, mark.safeSpeed + mark.speed * 0.02);
        }
        this.memory.slides = this.memory.slides.filter((mark) => mark.safeSpeed < mark.speed);
        this.memory.laps.push({ date: Date.now(), sectors: sectors.map((t, i) => t - (sectors[i - 1] ?? 0)) });
        this.memory.laps = this.memory.laps.slice(-60);
        this.memory.save();
      }
    }
    this.resetRun();
    this.route.pickup = this.memory.corners.map((r) => T.MathUtils.clamp(r.pickup + 0.12 - r.caution, 0, 1));
    this.comparable = true;
  }
}
