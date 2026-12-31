import { MathUtils } from 'three';
export type DriverTrace = {
  entry: number;
  minimum: number;
  brakeRelease: number;
  turnIn: number;
  pickup: number;
  full: number;
};
export type RegionResult = { time: number; exit: number; trace: DriverTrace; incident: boolean };
export type CornerReport = {
  i: number;
  delta?: number;
  exitDelta?: number;
  pickupDelta?: number;
  previousSlide: boolean;
  limited: boolean;
};
export type LapTiming = {
  lap: number;
  total?: number;
  regions?: RegionResult[];
  sectors: { ms: number; color: 'purple' | 'green' | 'yellow' }[];
};
function sectorColor(ms: number, personal: number, session: number) {
  if (ms < session) return 'purple' as const;
  if (ms < personal) return 'green' as const;
  return 'yellow' as const;
}

export function timeBeyondLine(old: number, next: number, finish: number, h: number) {
  return old < finish && next > finish ? (h * (next - finish)) / (next - old) : 0;
}

export class Timing {
  elapsed = 0;
  splits: number[] = [];
  history: number[][] = [];
  regionHistory: RegionResult[][] = [];
  private bestStamps: number[] = [];
  private stamps: number[] = [0];
  finishHold = 0;
  reset() {
    this.cached = undefined;
    this.history = [];
    this.regionHistory = [];
    this.bestStamps = [];
    this.finishHold = 0;
    this.newAttempt();
  }
  newAttempt(carry = 0) {
    this.stamps = [0];
    this.splits = [];
    this.elapsed = carry;
  }
  invalidate() {
    this.newAttempt();
    this.finishHold = 0;
  }
  liveDelta(distance: number) {
    const t = distance / 10,
      i = Math.floor(t),
      a = this.bestStamps[i],
      b = this.bestStamps[i + 1];
    if (a !== undefined && b !== undefined) return this.elapsed - MathUtils.lerp(a, b, t - i);
  }
  // Both control modes report continuous, unwrapped progress. Never consume
  // a gate in reverse or on a negative lap after backing over the grid.
  advance(start: number, finish: number, splits: readonly number[], old: number, next: number, h: number) {
    const crossing = (s: number) => this.elapsed + (h * (s - old)) / (next - old);
    const split = splits[this.splits.length];
    if (old < split && next >= split) this.splits.push(crossing(split));
    const gate = start + this.stamps.length * 10;
    if (old < gate && next >= gate) this.stamps.push(crossing(gate));
    const carry = timeBeyondLine(old, next, finish, h);
    this.elapsed += h - carry;
    return carry;
  }
  commit() {
    if (this.splits.length !== 2) return false;
    if (this.history.every((row) => row[2] > this.elapsed)) this.bestStamps = this.stamps;
    this.history.push([...this.splits, this.elapsed]);
    this.finishHold = 4;
    return true;
  }
  private cached?: {
    history: number[][];
    count: number;
    lastRegion?: RegionResult[];
    running: boolean;
    first?: number;
    second?: number;
    rows: LapTiming[];
  };
  rows(running: boolean) {
    // Completed laps are append-only. The current lap changes only at sector gates.
    const { history, splits } = this;
    const count = history.length, lastRegion = this.regionHistory.at(-1), c = this.cached;
    if (c && c.history === history && c.count === count && c.lastRegion === lastRegion &&
        c.running === running && c.first === splits[0] && c.second === splits[1]) return c.rows;
    const best = [Infinity, Infinity, Infinity];
    const timingRows: LapTiming[] = (running ? [...this.history, this.splits] : this.history).map((ends, index) => ({
      lap: index + 1,
      total: ends[2],
      regions: this.regionHistory[index],
      sectors: ends.map((end, i) => {
        const ms = Math.round(1000 * (end - (ends[i - 1] ?? 0)));
        // One entrant: the session and personal benchmarks coincide.
        const color = sectorColor(ms, best[i], best[i]);
        best[i] = Math.min(best[i], ms);
        return { ms, color };
      }),
    }));

    this.cached = { history, count, lastRegion, running, first: splits[0], second: splits[1], rows: timingRows };
    return timingRows;
  }
}
