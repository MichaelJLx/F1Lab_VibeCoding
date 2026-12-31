import type { Quaternion, Vector3 } from 'three';
import type { CircuitTrack } from '../../tracks/CircuitTrack';
import { PlayerDrive } from '../driving/DriveControl';
import { TrackEnvironment } from '../environment/TrackEnvironment';
import { RaceSession } from '../race/RaceSession';
import { Vehicle } from '../vehicle/Vehicle';
import { SimulationClock } from './SimulationClock';
import type { Condition, Weather } from '../vehicle/Conditions';
import type { TyreCompound } from '../vehicle/TyreCompound';
export type CruiseStatus = 'idle' | 'running' | 'paused' | 'complete';

export type Pose = { position: Vector3; quaternion: Quaternion };
export type SessionSetup = {
  condition?: Condition;
  weather?: Weather;
  tyreCompound?: TyreCompound;
  energyEnabled?: boolean;
  wearEnabled?: boolean;
};

export class SimulationState {
  readonly clock = new SimulationClock();
  readonly road: TrackEnvironment;
  readonly vehicle = new Vehicle();
  readonly player = new PlayerDrive();
  readonly race: RaceSession;
  status: CruiseStatus = 'idle';
  manual = false;
  trial = false;
  limitKmh = Infinity;
  pace = 1;
  distance = 0;
  travelled = 0;
  constructor(
    readonly track: CircuitTrack,
    setup: SessionSetup = {}
  ) {
    this.race = new RaceSession(track);
    this.road = new TrackEnvironment(track);
    this.applyCondition(setup.condition ?? 'dry', setup.weather);
    this.vehicle.energyEnabled = setup.energyEnabled ?? false;
    this.vehicle.wearEnabled = setup.wearEnabled ?? false;
    if (setup.tyreCompound) this.vehicle.tyreCompound = setup.tyreCompound;
  }
  get s() {
    return this.track.layout.grid.s + this.distance;
  }
  get condition() {
    return this.road.weather.condition;
  }
  get weather() {
    return this.road.weather.current;
  }
  applyCondition(condition: Condition, weather?: Weather) {
    this.road.weather.select(condition, weather);
    this.vehicle.setWeather(this.weather);
  }
  updateWeather() {
    const previous = this.weather;
    if (this.road.weather.at(this.clock.time) !== previous) this.vehicle.setWeather(this.weather);
  }
  reset(grid: boolean, manual: boolean) {
    this.status = 'idle';
    this.manual = grid && manual;
    this.distance = this.travelled = 0;
    this.clock.reset();
    this.updateWeather();
    this.vehicle.reset();
    this.race.reset(grid);
    if (!this.trial) this.track.barriers.restoreMarkers();
  }
}
