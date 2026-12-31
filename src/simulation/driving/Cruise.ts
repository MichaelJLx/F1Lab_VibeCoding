import type { Vector3 } from 'three';
import type { CircuitTrack } from '../../tracks/CircuitTrack';
import type { RacingLine } from './RacingLine';
import { PlanQueue } from './PlanQueue';
import type { PlanRequest } from './PlanSearch';
import { createSearch } from '../runtime/Planning';
import { SimulationState, type Pose, type SessionSetup, type CruiseStatus } from '../runtime/SimulationState';
import { SimulationKernel, type ContactObserver } from '../runtime/SimulationKernel';
import { snapshot, type CruiseSnapshot } from '../runtime/Snapshot';
import { conditions, type Condition } from '../vehicle/Conditions';
import { corners } from '../vehicle/Suspension';
import type { TyreCompound } from '../vehicle/TyreCompound';

export type { CruiseStatus, CruiseSnapshot };
export type { PlanRequest, LapPlan } from './PlanSearch';
export type { LapTiming, CornerReport } from '../race/Timing';
export type { ReviewFrame, WheelTelemetry } from '../race/ReplayRecorder';

/** Public session API for views, worker transport and headless tools. */
export class Cruise {
  readonly state: SimulationState;
  readonly kernel: SimulationKernel;
  readonly queue: PlanQueue;
  replica = false;
  remotePose?: Pose;
  remoteSnapshot?: CruiseSnapshot;
  onPlan?: (display?: Float32Array) => void;
  constructor(
    readonly track: CircuitTrack,
    readonly line: RacingLine,
    setup?: SessionSetup
  ) {
    this.state = new SimulationState(track, setup);
    this.kernel = new SimulationKernel(this.state);
    this.queue = new PlanQueue(
      this.plan,
      () => line.mesh.visible,
      (display) => this.showPlan(display),
      (request) => this.planLap(request)
    );
    this.kernel.onRouteChanged = () => this.showPlan();
    this.kernel.onLap = () => this.queue.adoptNextLap();
    this.kernel.onInvalidate = () => this.queue.cancel();
    this.setPath(this.plan.route.weights);
    this.kernel.refresh();
  }
  get plan() { return this.kernel.plan; }
  get player() { return this.state.player; }
  get manual() { return this.state.manual; }
  get race() { return this.state.race; }
  get vehicle() { return this.state.vehicle; }
  get s() { return this.state.s; }
  get simulationTime() { return this.state.clock.time; }
  get currentDelta() {
    if (this.remoteSnapshot) return this.remoteSnapshot.liveDelta;
    return this.flying ? this.race.timing.liveDelta(this.distance) : undefined;
  }
  get activePitStation() { return this.race.activePitStation(this.s); }
  get pitLimiterActive() {
    const s = this.activePitStation,
      pit = this.track.pit;
    return s !== undefined && s >= pit.limitEntry && s <= pit.limitExit;
  }

  get awaitingStart() { return this.race.standingLap && this.status === 'idle'; }
  get lapCount() { return this.race.count; }
  set lapCount(n: number) {
    if (this.status === 'idle' || this.status === 'complete')
      this.race.count = Math.max(1, Math.min(this.track.layout.raceLaps, Math.trunc(n) || 1));
  }

  get reviewSections() { return this.race.replay.sections; }
  get reviews() { return this.race.replay.reviews; }
  get comparisons() { return this.plan.comparisons; }
  get condition() { return this.state.condition; }
  get weather() { return this.state.weather; }
  get baseWeather() { return this.state.road.weather.base; }
  get planWorker() { return this.queue.planWorker; }
  set planWorker(worker: Worker | undefined) { this.queue.planWorker = worker; }
  get status() { return this.state.status; }
  set status(value: CruiseStatus) { this.state.status = value; }
  get distance() { return this.state.distance; }
  set distance(value: number) { this.state.distance = value; }
  get travelled() { return this.state.travelled; }
  set travelled(value: number) { this.state.travelled = value; }
  get speed() { return this.vehicle.speed; }
  set speed(value: number) { this.vehicle.speed = value; }
  get elapsed() { return this.race.timing.elapsed; }
  set elapsed(value: number) { this.race.timing.elapsed = value; }
  get lap() { return this.race.lap; }
  set lap(value: number) { this.race.lap = value; }
  get attempt() { return this.race.attempt; }
  set attempt(value: number) { this.race.attempt = value; }
  get invalidLap() { return this.race.invalidLap; }
  set invalidLap(value: boolean) { this.race.invalidLap = value; }
  get splits() { return this.race.timing.splits; }
  set splits(value: number[]) { this.race.timing.splits = value; }
  get pace() { return this.state.pace; }
  set pace(value: number) { this.state.pace = value; }
  get limitKmh() { return this.state.limitKmh; }
  set limitKmh(value: number) { this.state.limitKmh = value; }
  get aeroZone() { return this.vehicle.aeroZone; }
  set aeroZone(value: number) { this.vehicle.aeroZone = value; }
  get wingTravel() { return this.vehicle.wingTravel; }
  set wingTravel(value: number) { this.vehicle.wingTravel = value; }
  get accumulator() { return this.state.clock.remainder; }
  set accumulator(value: number) { this.state.clock.remainder = value; }
  get contactCenters() { return this.state.road.contactCenters; }
  set contactCenters(value: SimulationState['road']['contactCenters']) { this.state.road.contactCenters = value; }
  get racePath() { return this.plan.route.racePath; }
  get gearbox() { return this.vehicle.gearbox; }
  get dynamics() { return this.vehicle.dynamics; }
  get history() { return this.race.history; }
  get flying() { return this.race.flying; }
  get timed() { return this.race.timed; }
  get lastLap() { return this.race.lastLap; }
  get recovering() { return this.race.recovering; }
  get finishHold() { return this.race.finishHold; }
  get speedPlan() { return this.plan.profile.speedPlan; }
  get pathLengths() { return this.plan.profile.pathLengths; }
  get planStep() { return this.plan.profile.planStep; }
  get verticalCurve() { return this.plan.profile.verticalCurve; }

  get energyEnabled() { return this.vehicle.energyEnabled; }
  set energyEnabled(value: boolean) {
    if (value === this.energyEnabled) return;
    this.vehicle.setConsumption(value);
    this.settingsChanged();
  }
  get wearEnabled() { return this.vehicle.wearEnabled; }
  set wearEnabled(value: boolean) {
    if (value === this.wearEnabled) return;
    this.vehicle.wearEnabled = value;
    this.settingsChanged(true);
  }
  get tyreCompound() { return this.vehicle.tyreCompound; }
  set tyreCompound(value: TyreCompound) {
    if (value === this.tyreCompound) return;
    this.vehicle.tyreCompound = value;
    this.settingsChanged(true);
  }
  replaceTyres() {
    for (const k of corners) this.dynamics.tyres[k].replace();
    this.settingsChanged(true);
  }
  setCondition(
    value: Condition,
    compound = this.tyreCompound,
    weather = value === this.condition ? this.baseWeather : conditions[value]
  ) {
    if (
      value === this.condition &&
      compound === this.tyreCompound &&
      (weather === this.baseWeather || weather === this.weather)
    )
      return;
    if (value !== this.condition || weather !== this.weather) this.state.applyCondition(value, weather);
    if (this.weather.water > 0) {
      this.aeroZone = 0;
      this.vehicle.previousZone = 0;
    }
    if (compound !== this.tyreCompound) this.tyreCompound = compound;
    else this.settingsChanged();
  }
  private settingsChanged(tyres = false) {
    const suspension = this.dynamics.suspension;
    if (tyres) for (const k of corners) suspension.runout[k] = suspension.runoutRate[k] = 0;
    this.plan.learning.selectDriver();
    this.queue.cancel();
    if (!this.replica) this.kernel.refresh();
  }
  planLap(request: PlanRequest) {
    return createSearch(this.track, this.line).planLap(request);
  }
  setPath(weights: number[]) {
    this.plan.route.setPath(weights);
  }
  buildSpeedPlan(reuse = false) {
    this.plan.profile.buildSpeedPlan(reuse);
  }
  plannedSpeed() {
    return this.plan.profile.plannedSpeed();
  }
  point(distance = this.distance) {
    return this.plan.route.point(distance);
  }
  curvature(distance = this.distance, span = 4) {
    return this.plan.route.curvature(distance, span);
  }
  pose(forward?: Vector3) {
    return this.remotePose ?? this.kernel.pose(forward);
  }
  sampleContacts(h: number, pose = this.pose()) {
    this.kernel.sampleContacts(h, pose);
  }
  showPlan(prepared?: Float32Array) {
    this.onPlan?.(prepared);
    // Use unwrapped lap distance for both geometry and braking. On a pit
    // lap distance 0 and distance length are on different roads.
    this.line.update((distance) => this.point(distance), prepared);
    this.line.shade((distance) => {
      const i = Math.min(this.pathLengths.length - 1, Math.floor(distance / this.planStep));
      return (this.speedPlan[i] ** 2 - this.speedPlan[i + 1] ** 2) / (2 * this.pathLengths[i]);
    });
  }
  launchFromGrid(reactionMs: number) {
    if (!this.awaitingStart || !Number.isFinite(reactionMs) || reactionMs < 0) return;
    this.elapsed = reactionMs / 1000;
    this.status = 'running';
  }

  toggle() {
    if (this.awaitingStart) return;
    if (this.status === 'running') {
      this.status = 'paused';
      return;
    }
    if (this.status === 'complete') this.reset();
    if (this.status === 'idle' && !this.replica) this.kernel.refresh();
    this.status = 'running';
  }
  reset(fromGrid = false, manual = false) {
    this.remotePose = this.remoteSnapshot = undefined;
    this.queue.cancel();
    this.state.reset(fromGrid, manual);
    this.kernel.resetControls();
    this.plan.reset(fromGrid);
    this.player.reset();
    this.vehicle.motion.reset(this.kernel.guidedPose());
    if (!this.replica) this.kernel.refresh();
  }
  returnToRoad() {
    this.kernel.incidents.returnToRoad();
  }
  tick(dt: number, observe?: ContactObserver, beforeLast?: (drive: Cruise, pose: Pose, h: number) => void) {
    if (this.replica) return 0;
    if (this.status === 'running' && !this.manual && this.distance > this.track.length * 0.6) this.queue.stageNextLap();
    return this.kernel.tick(dt, observe, beforeLast ? (pose, h) => beforeLast(this, pose, h) : undefined);
  }
  snapshot(): CruiseSnapshot {
    return this.remoteSnapshot
      ? { ...this.remoteSnapshot, status: this.status, weather: this.weather }
      : snapshot(this.state, this.plan.learning);
  }
  dispose() {
    this.queue.dispose();
    this.plan.route.dispose();
  }
}
