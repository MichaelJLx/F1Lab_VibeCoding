import { MathUtils } from 'three';
import type { LateralDynamics } from '../vehicle/LateralDynamics';
import type { DriveCommand } from '../vehicle/Vehicle';
import { keyboardAssist } from './DrivingAssists';
import { buttons } from './Buttons';

export { resolveImpact } from '../vehicle/CollisionResponse';
export { buttons, keys } from './Buttons';
export type { DriveCommand };
export class PlayerDrive {
  mask = 0;
  reverse = false;
  private held = 0;
  steering = 0;
  private throttle = 0;
  private brake = 0;

  reset() {
    this.reverse = false;
    this.mask = this.held = this.steering = this.throttle = this.brake = 0;
  }
  command(h: number, speed: number, available: number, d: LateralDynamics): DriveCommand {
    const w = !!(this.mask & buttons.KeyW),
      s = !!(this.mask & buttons.KeyS),
      clutch = this.clutch;
    if (speed < 0.1 && s && !w && !clutch) this.held += h;
    else this.held = 0;
    if (this.held > 0.6) this.reverse = true;
    if (speed < 0.1 && w && !s) this.reverse = false;
    const braking = this.reverse ? w : s;
    const drive = !braking && !clutch && (this.reverse ? s : w);
    this.throttle += MathUtils.clamp(Number(drive) - this.throttle, -15 * h, 4 * h);
    this.brake += MathUtils.clamp(Number(braking) - this.brake, -12 * h, 7 * h);

    // Slew a normalized demand on the simulation clock, before applying the
    // speed-dependent steering lock. Unwind quickly, then build opposite lock.
    const target = Number(!!(this.mask & buttons.KeyA)) - Number(!!(this.mask & buttons.KeyD));
    let remaining = h;
    if (this.steering && this.steering * target <= 0) {
      const toCentre = Math.abs(this.steering) * .26;
      const unwind = Math.min(remaining, toCentre);
      this.steering = unwind === toCentre ? 0 : this.steering - Math.sign(this.steering) * unwind / .26;
      remaining -= unwind;
    }
    const step = remaining / (.80 + .36 * MathUtils.smoothstep(speed, 18, 65));
    this.steering += MathUtils.clamp(target - this.steering, -step, step);
    return keyboardAssist(this.steering, speed, available, d, this.throttle, this.brake, this.reverse, clutch);
  }
  get clutch() {
    return !!(this.mask & buttons.Space);
  }
}
