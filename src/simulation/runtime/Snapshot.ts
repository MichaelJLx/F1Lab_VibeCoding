import type { SimulationState, CruiseStatus } from './SimulationState';
import type { DriverLearning } from '../driving/DriverLearning';
import type { LapTiming, CornerReport } from '../race/Timing';
import type { Weather } from '../vehicle/Conditions';
import type { TyreCompound } from '../vehicle/TyreCompound';
import { corners } from '../vehicle/Suspension';
import { wingOpening } from '../vehicle/ActiveAero';
import { energyWindow } from '../vehicle/Gearbox';
export type CruiseSnapshot = {
  weather?: Weather;
  learnedLaps?: number;
  pitStation?: number;
  invalidLap?: boolean;
  recovering?: boolean;
  attempt?: number;
  validLaps?: number;
  flowRatio?: number;
  liveDelta?: number;
  report?: CornerReport;
  power?: { electric: number; wheels: number; energy: number };
  platform?: { airSpeed?: number; beta?: number; wing: number; frontGap: number; rearGap: number };
  aero?: { front: number; rear: number; drag: number };
  compound?: TyreCompound;
  tyres?: Record<
    string,
    {
      temperature: number;
      core?: number;
      pressure: number;
      contact: number;
      wear: number;
      degradation: number;
      locked: boolean;
    }
  >;
  station?: number;
  gear?: number;
  rpm?: number;
  throttle?: number;
  brake?: number;
  finishHold?: boolean;
  phase?: 'out' | 'timed' | 'in';
  status: CruiseStatus;
  speed: number;
  progress: number;
  elapsed: number;
  distance: number;
  steer?: number;
  lateralG?: number;
  slip?: number;
  roll?: number;
  pitch?: number;
  heave?: number;
  lap?: number;
  lastLap?: number;
  bestLap?: number;
  timingRows?: LapTiming[];
  splits?: number[];
  aeroZone?: number;
  loads?: Record<string, number>;
};

export function snapshot(state: SimulationState, learning: DriverLearning): CruiseSnapshot {
  const { vehicle: v, race } = state;
  const timingRows = race.timing.rows(race.flying && state.status !== 'complete');
  const suspension = v.dynamics.suspension;
  const front = suspension.frontDownforce;
  const tyres = Object.fromEntries(
    corners.map((k) => {
      const t = v.dynamics.tyres[k];
      return [
        k,
        {
          temperature: t.temperature,
          core: t.coreTemperature,
          degradation: v.wearEnabled ? t.degradation * 100 : 0,
          pressure: t.pressure,
          contact: t.contactPressure,
          wear: 1000 * Math.max(...t.wear),
          locked: t.locked,
        },
      ];
    })
  );
  return {
    weather: state.weather,
    learnedLaps: state.manual ? undefined : learning.memory.laps.length,
    compound: v.tyreCompound,
    pitStation: race.activePitStation(state.s),
    invalidLap: race.invalidLap,
    recovering: race.recovering,
    attempt: race.attempt,
    validLaps: race.history.length,
    platform: {
      airSpeed: suspension.airSpeed,
      beta: suspension.beta,
      wing: wingOpening(v.wingTravel),
      frontGap: suspension.frontGap,
      rearGap: suspension.rearGap,
    },
    liveDelta: race.flying ? race.timing.liveDelta(state.distance) : undefined,
    report: race.flying || race.finishHold > 0 ? learning.report : undefined,
    power: {
      electric: v.gearbox.electricKw,
      wheels: v.gearbox.driveKw,
      energy: v.energyEnabled ? v.gearbox.energy / energyWindow : 1,
    },
    aero: { front, rear: suspension.downforce - front, drag: suspension.drag },
    tyres,
    station: state.track.wrap(state.s),
    finishHold: race.finishHold > 0,
    gear: state.manual && state.player.reverse ? -1 : v.gearbox.index + 1,
    rpm: v.gearbox.rpm,
    throttle: v.gearbox.throttle,
    brake: v.gearbox.brake,
    phase: race.lastLap ? 'in' : race.timed ? 'timed' : 'out',
    lap: Math.min(race.count, Math.max(0, race.lap - 1)),
    lastLap: race.history.at(-1)?.[2],
    bestLap: Math.min(...race.history.map((row) => row[2])),
    timingRows,
    splits: [...race.splits],
    aeroZone: v.aeroZone,
    status: state.status,
    speed: v.speed * 3.6,
    progress: state.distance / state.track.length,
    elapsed: race.elapsed,
    distance: state.travelled,
    roll: (v.dynamics.suspension.roll * 180) / Math.PI,
    pitch: (v.dynamics.suspension.pitch * 180) / Math.PI,
    heave: v.dynamics.suspension.heave * 1000,
    loads: { ...v.displayedLoads },
    steer: (v.dynamics.steer * 180) / Math.PI,
    lateralG: v.dynamics.ay / 9.81,
    slip: (Math.atan2(v.dynamics.vy, Math.max(v.speed, 0.1)) * 180) / Math.PI,
  };
}
