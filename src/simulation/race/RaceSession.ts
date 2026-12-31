import type { CircuitTrack } from '../../tracks/CircuitTrack';
import { Timing, timeBeyondLine } from './Timing';
import { ReplayRecorder } from './ReplayRecorder';
import { RaceRules } from './RaceRules';

export class RaceSession {
  readonly timing = new Timing();
  readonly replay: ReplayRecorder;
  readonly rules: RaceRules;
  lap = 1;
  count = 1;
  attempt = 0;
  invalidLap = false;
  standingLap = false;
  launchRestricted = false;
  manualDistance = 0;
  recoveryHold = 0;
  rejoin?: { start: number; end: number };
  recoveredToMain = false;
  constructor(readonly track: CircuitTrack) {
    this.rules = new RaceRules(track);
    this.replay = new ReplayRecorder(track.layout.driving.reviewSections);
  }
  get timed() {
    return this.lap > 1 && !this.lastLap;
  }
  get lastLap() {
    return this.lap === this.count + 2;
  }
  get flying() {
    return this.timed && !this.invalidLap && !this.recovering;
  }
  get recovering() {
    return this.recoveryHold > 0;
  }
  get elapsed() {
    return this.timing.elapsed;
  }
  get history() {
    return this.timing.history;
  }
  get splits() {
    return this.timing.splits;
  }
  get finishHold() {
    return this.timing.finishHold;
  }
  reset(grid: boolean) {
    this.standingLap = this.launchRestricted = grid;
    this.lap = grid ? 2 : 1;
    this.attempt = 0;
    this.manualDistance = 0;
    this.timing.reset();
    this.replay.reset();
    this.clearIncident();
  }
  private clearIncident() {
    this.invalidLap = this.recoveredToMain = false;
    this.rejoin = undefined;
    this.recoveryHold = 0;
  }
  invalidate() {
    if (this.invalidLap) return false;
    this.invalidLap = true;
    this.timing.invalidate();
    this.replay.discard();
    return true;
  }
  pitStation(station: number) {
    return this.rules.pitStation(this, station);
  }
  routeAeroZone(station: number, water: number) {
    return this.rules.aeroZone(this, station, water);
  }
  activePitStation(station: number) {
    const s = this.pitStation(station),
      pit = this.track.pit;
    return s >= pit.entry && s <= pit.exit ? s : undefined;
  }
  advance(old: number, next: number, h: number) {
    const start = this.track.layout.grid.s;
    if (!this.flying) return timeBeyondLine(old, next, start + this.track.length, h);
    return this.timing.advance(start, start + this.track.length, this.track.profile.splits, old, next, h);
  }
  // Commit the lap before learning or adopting another trajectory.
  finish(manual: boolean, carry: number) {
    const accepted = this.flying && this.timing.commit();
    if (accepted) this.replay.commit(this.lap - 1);
    else this.replay.discard();
    const complete = manual && accepted && this.history.length >= this.count;
    if (complete) {
      this.timing.splits = [];
      return { accepted, complete };
    }
    if (!this.timed || accepted) this.lap++;
    this.attempt++;
    this.standingLap = false;
    this.clearIncident();
    this.timing.newAttempt(this.timed ? carry : 0);
    return { accepted, complete };
  }
}
