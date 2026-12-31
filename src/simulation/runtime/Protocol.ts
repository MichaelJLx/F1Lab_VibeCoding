import type { Cruise, CruiseSnapshot } from '../driving/Cruise';
import type { Corner } from '../vehicle/Suspension';
import type { CollisionData } from '../../tracks/CircuitTrack';

export type Setup = Pick<
  Cruise,
  'condition' | 'weather' | 'tyreCompound' | 'wearEnabled' | 'energyEnabled' | 'lapCount' | 'pace' | 'limitKmh'
>;
export function setup(d: Cruise): Setup {
  return {
    condition: d.condition,
    weather: d.baseWeather,
    tyreCompound: d.tyreCompound,
    wearEnabled: d.wearEnabled,
    energyEnabled: d.energyEnabled,
    lapCount: d.lapCount,
    pace: d.pace,
    limitKmh: d.limitKmh,
  };
}
export type Request =
  | { kind: 'init'; id: string; profiles: Map<string, string>; config: Setup }
  | { kind: 'road'; data: CollisionData }
  | { kind: 'configure'; config: Setup }
  | { kind: 'keys'; mask: number }
  | { kind: 'return' | 'replace' }
  | { kind: 'recycle'; values: Float64Array }
  | {
      kind: 'session';
      epoch: number;
      manual: boolean;
      action: 'reset' | 'launch' | 'toggle';
      reaction: number;
      mask: number;
      centers: Partial<Record<Corner, { x: number; y: number; z: number }>>;
    };
export type Response =
  | { kind: 'ready'; wasm: boolean }
  | { kind: 'error'; reason: string }
  | {
      kind: 'plan';
      epoch: number;
      lap: number;
      points: Float64Array;
      speeds: number[];
      lengths: number[];
      display?: Float32Array;
    }
  | {
      kind: 'frame';
      epoch: number;
      stamp: number;
      values: Float64Array;
      cpu: number;
      snapshot?: CruiseSnapshot;
      review?: Cruise['reviews'][number];
    };
