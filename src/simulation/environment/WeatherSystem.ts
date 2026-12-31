import { conditions, type Weather, type Condition } from '../vehicle/Conditions';
import { MathUtils } from 'three';

// A world-space wind field. Absolute simulation time keeps a presentation
// replica and a fixed-step solver in phase even when render frames are lost.
export class WeatherSystem {
  condition: Condition = 'dry';
  base: Weather = conditions.dry;
  current: Weather = this.base;
  private sample = -1;
  select(condition: Condition, base: Weather = conditions[condition]) {
    this.condition = condition;
    this.current = this.base = base;
    this.sample = -1;
  }
  at(time: number) {
    const w = this.base;
    if (!w.dynamic) return this.current;
    const sample = Math.floor(time * 20);
    if (sample === this.sample) return this.current;
    this.sample = sample;
    if (!sample) return (this.current = w);
    const t = sample / 20;
    const phase = Math.atan2(w.windX, w.windZ);
    const gust = 1 + 0.13 * Math.sin(t * 0.83 + phase) + 0.06 * Math.sin(t * 2.4);
    const angle = 0.16 * Math.sin(t * 0.35) + 0.06 * Math.sin(t * 1.6 + phase);
    const x = gust * Math.cos(angle),
      z = gust * Math.sin(angle);
    // A draining film follows rainfall more slowly than the airborne drops.
    // Keep the preset's tyre class stable during a stint.
    const rain = MathUtils.clamp(w.rain * (1 + 0.17 * Math.sin(t * 0.21) + 0.08 * Math.sin(t * 0.68)), 0, 1);
    const water = w.water * (1 + 0.09 * Math.sin(t * 0.21 - 0.84) + 0.015 * Math.sin(t * 0.68 - 1.2));
    return (this.current = { ...w, windX: w.windX * x - w.windZ * z, windZ: w.windX * z + w.windZ * x, rain, water });
  }
}
