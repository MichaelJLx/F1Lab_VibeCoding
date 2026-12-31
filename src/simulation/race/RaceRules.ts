import type { CircuitTrack } from '../../tracks/CircuitTrack';
import type { RaceSession } from './RaceSession';
export class RaceRules {
  constructor(private track: CircuitTrack) {}
  pitStation(race: RaceSession, station: number) {
    if (race.recoveredToMain || race.standingLap) return Infinity;
    if (race.lap === 1) return this.track.pit.routeStation(station, true);
    return race.lastLap ? this.track.pit.routeStation(station - this.track.length, false) : Infinity;
  }
  aeroZone(race: RaceSession, station: number, water: number) {
    if (water > 0) return 0;
    const zone = this.track.aeroZone(station);
    if (!zone) return 0;
    // At Spa the start/finish SLM zone begins on the run out of Bus Stop.
    // Only its upstream leg is eligible while preparing a flying lap.
    if (!race.flying) {
      if (this.track.id !== 'be-1925' || race.lap !== 1 || race.invalidLap || race.recovering) return 0;
      const { start, end } = this.track.profile.zones[zone - 1];
      if (start <= end || station < start) return 0;
    }
    const pit = race.pitStation(station);
    if (pit >= this.track.pit!.entry && pit <= this.track.pit!.exit) return 0;
    return zone;
  }

  pitTarget(target: number, local: number, speed: number) {
    const pit = this.track.pit;
    const distance = Math.max(0, pit.distanceBetween(local, pit.limitEntry) - 0.38 * speed);
    return Math.min(target, Math.sqrt((pit.speedLimit / 3.6 - 0.12) ** 2 + 14 * distance));
  }
}
