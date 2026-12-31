/** Integer physics ticks are the only time base for the running simulation.
 * A frame may consume several steps. Pauses never accrue time debt. */
export const physicsHz = 240;
export const stepSeconds = 1 / physicsHz;
export class SimulationClock {
  private ticks = 0;
  remainder = 0;
  get step() {
    return this.ticks;
  }
  get time() {
    return this.ticks / physicsHz;
  }
  reset(time = 0) {
    this.ticks = Math.round(time * physicsHz);
    this.remainder = 0;
  }
  advance(dt: number, step: (h: number, last: boolean) => number) {
    if (!(dt > 0 && Number.isFinite(dt))) return 0;
    this.remainder += dt;
    let metres = 0;
    while (this.remainder + 1e-12 >= stepSeconds) {
      this.remainder = Math.max(0, this.remainder - stepSeconds);
      this.ticks++;
      metres += step(stepSeconds, this.remainder + 1e-12 < stepSeconds);
    }
    return metres;
  }
}
