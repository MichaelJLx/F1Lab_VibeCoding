import * as T from 'three';
import type { SimulationState, Pose } from '../runtime/SimulationState';
import { corners, type Corner } from '../vehicle/Suspension';
import { energyWindow } from '../vehicle/Gearbox';
import { lateralParameters } from '../vehicle/LateralDynamics';
import { physicsHz } from '../runtime/SimulationClock';
export type WheelTelemetry = {
  energy: number;
  electricKw: number;
  aeroZone: number;
  delta?: number;
  tyres: Record<Corner, { temperature: number; pressure: number; wear: number; angle: number; omega: number }>;
};
export type ReviewFrame = {
  telemetry?: WheelTelemetry;
  s: number;
  t: number;
  position: T.Vector3;
  rotation: T.Quaternion;
  rack: number;
  curve: number;
  yaw: number;
  rear: number;
  speed: number;
  throttle: number;
  brake: number;
  rpm: number;
  gear: number;
  roll: number;
  pitch: number;
  heave: number;
  hubs: Record<Corner, number>;
};

export type ReviewSection = { name: string; start: number; end: number };
export type RecordedLap = { lap: number; data: Float32Array };
const stride = 25 + 6 * corners.length;
const capacity = 6144;

// Pack only sampled physics state. 30 Hz at normal pace, progressively
// decimated on long player laps. At most three ~1.13 MiB buffers per car.
export class ReplayRecorder {
  readonly sections: ReviewSection[];
  reviews: RecordedLap[] = [];
  private buffer?: Float32Array;
  private used = 0;
  private interval = physicsHz / 30;
  private next = 0;
  constructor(sections: ReviewSection[]) {
    this.sections = [...sections, { name: '完整圈', start: -Infinity, end: Infinity }];
  }
  reset() {
    this.reviews = [];
    this.discard();
  }
  discard() {
    this.next = this.used = 0;
    this.interval = physicsHz / 30;
  }
  accept(lap: RecordedLap) {
    this.reviews = [...this.reviews.filter((r) => r.lap !== lap.lap), lap].slice(-2);
  }
  commit(lap: number) {
    if (this.used && this.buffer) this.accept({ lap, data: this.buffer.slice(0, this.used) });
    this.discard();
  }
  record(state: SimulationState, pose: Pose, k: number) {
    const { race, vehicle: v, clock } = state;
    if (!race.flying || state.trial || clock.step < this.next) return;
    const data = (this.buffer ??= new Float32Array(capacity * stride));
    if (this.used === data.length) {
      for (let i = stride; i < data.length / 2; i += stride) data.copyWithin(i, 2 * i, 2 * i + stride);
      this.used /= 2;
      this.interval *= 2;
    }
    this.next = clock.step + this.interval;
    const { dynamics: d, gearbox: g } = v,
      sus = d.suspension;
    let i = this.used;
    data[i++] = state.s;
    data[i++] = race.elapsed;
    pose.position.toArray(data, i);
    i += 3;
    pose.quaternion.toArray(data, i);
    i += 4;
    data[i++] = d.steer;
    data[i++] = k;
    data[i++] = d.yawRate;
    data[i++] = Math.atan2(d.vy - lateralParameters.rearArm * d.yawRate, Math.max(3, v.speed));
    data[i++] = v.speed * 3.6;
    data[i++] = g.throttle;
    data[i++] = g.brake;
    data[i++] = g.rpm;
    data[i++] = state.manual && state.player.reverse ? -1 : g.index + 1;
    data[i++] = sus.roll;
    data[i++] = sus.pitch;
    data[i++] = sus.heave;
    data[i++] = v.energyEnabled ? g.energy / energyWindow : 1;
    data[i++] = g.electricKw;
    data[i++] = v.aeroZone;
    for (const key of corners) {
      const tyre = d.tyres[key];
      data[i++] = sus.hub[key];
      data[i++] = tyre.temperature;
      data[i++] = tyre.pressure;
      data[i++] = v.wearEnabled ? tyre.degradation * 100 : 0;
      data[i++] = tyre.angle;
      data[i++] = tyre.omega;
    }
    data[i++] = race.timing.liveDelta(state.distance) ?? NaN;
    this.used = i;
  }
}

// Decode only when the review panel is opened. No scene nodes or mutable
// physics objects are stored in the replay, even in the local fallback.
export function readClip(lap: RecordedLap | undefined, section: ReviewSection): ReviewFrame[] {
  const frames: ReviewFrame[] = [];
  if (!lap) return frames;
  const { data } = lap;
  for (let p = 0; p + stride <= data.length; p += stride) {
    const s = data[p];
    if (s < section.start || s > section.end) continue;
    const tyres = {} as WheelTelemetry['tyres'],
      hubs = {} as ReviewFrame['hubs'];
    let i = p + 24;
    for (const key of corners) {
      hubs[key] = data[i++];
      tyres[key] = { temperature: data[i++], pressure: data[i++], wear: data[i++], angle: data[i++], omega: data[i++] };
    }
    frames.push({
      s,
      t: data[p + 1],
      position: new T.Vector3().fromArray(data, p + 2),
      rotation: new T.Quaternion().fromArray(data, p + 5).normalize(),
      rack: data[p + 9],
      curve: data[p + 10],
      yaw: data[p + 11],
      rear: data[p + 12],
      speed: data[p + 13],
      throttle: data[p + 14],
      brake: data[p + 15],
      rpm: data[p + 16],
      gear: data[p + 17],
      roll: data[p + 18],
      pitch: data[p + 19],
      heave: data[p + 20],
      hubs,
      telemetry: {
        energy: data[p + 21],
        electricKw: data[p + 22],
        aeroZone: data[p + 23],
        tyres,
        delta: Number.isFinite(data[i]) ? data[i] : undefined,
      },
    });
  }
  return frames;
}
