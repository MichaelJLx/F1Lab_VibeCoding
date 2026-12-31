import * as T from 'three';
import type { CircuitTrack } from '../../tracks/CircuitTrack';
import type { Pose } from '../runtime/SimulationState';
import type { LateralDynamics } from '../vehicle/LateralDynamics';
import { wheelX, corners, type Corner } from '../vehicle/Suspension';
import { circuitDensity } from '../vehicle/Atmosphere';
import { WeatherSystem } from './WeatherSystem';

export class TrackEnvironment {
  readonly weather = new WeatherSystem();
  constructor(readonly track: CircuitTrack) {}
  contactCenters: Partial<Record<Corner, T.Vector3>> = Object.fromEntries(
    corners.map((k) => [k, new T.Vector3(wheelX(k), 0, k[0] === 'F' ? 1.693 : -1.693)])
  );
  private contactHub = new T.Vector3();
  private windRotation = new T.Quaternion();
  private contactAxle = new T.Vector3();
  private contactPoint = new T.Vector3();
  private contactDefault = new T.Vector3();
  private pitHeights: Record<Corner, number> = { FL: 0, FR: 0, RL: 0, RR: 0 };
  private contactUp = new T.Vector3(0, 1, 0);

  sampleContacts(h: number, pose: Pose, dynamics: LateralDynamics, speed: number, station: number, pitMerge: boolean) {
    let onKerb = false;
    const { position, quaternion } = pose;
    const suspension = dynamics.suspension;
    const weather = this.weather.current;
    suspension.density = circuitDensity(this.track.id, position.y, weather.air);
    // Rotate fixed world wind into vehicle coordinates, including yaw error.
    const localWind = this.contactAxle
      .set(weather.windX, 0, weather.windZ)
      .applyQuaternion(this.windRotation.copy(quaternion).invert());
    suspension.headwind = -localWind.z;
    suspension.crosswind = -localWind.x;
    const { plank, heave, pitch, roll } = suspension;
    plank.sample(this.track, pose, heave, pitch, roll, speed, dynamics.vy, dynamics.yawRate);
    const points = plank.patches,
      last = points.length - 1;
    suspension.frontRoad = (points[0].road + points[1].road) * 0.5;
    suspension.rearRoad = (points[last].road + points[last - 1].road) * 0.5;
    // At the Spa pit merge the four patches can straddle different facets
    // from the car origin. Grade already drives vertical acceleration. Use
    // the axle mean as datum here to avoid applying the same bump twice.
    let total = 0,
      count = 0;
    for (const key of corners) {
      const local = this.contactCenters[key];
      if (!local) continue;
      const hub = this.contactHub.copy(local).applyQuaternion(quaternion).add(position);
      const axle = this.contactAxle.set(1, 0, 0);
      if (key[0] === 'F') axle.applyAxisAngle(this.contactUp, dynamics.wheelAngle(local.x));
      axle.applyQuaternion(quaternion).multiplyScalar(key[0] === 'F' ? 0.11 : 0.14);
      const rise = this.track.curbRise(this.track.wrap(station + local.z), hub, axle);
      const ground = this.track.surface.contact(hub);
      if (rise > 0) onKerb = true;
      suspension.surfaceGrip[key] =
        (ground?.grip ?? 0) * (1 - (weather.water > 0 ? 0.32 : 0.14) * Math.min(1, rise / 0.035));
      // Gravel and sand absorb work in the bed. A paved apron has no such loss.
      suspension.looseDrag[key] = ground?.material === 'shoulder' ? 3 * Math.max(0, 0.7 - ground.grip) ** 2 : 0;
      // The centre sample already includes any kerb under it. If only
      // the shoulder of the tyre contacts a lip, use its weighted rise.
      const height = ground === undefined ? rise : ground.height - hub.y + (ground.material === 'asphalt' ? rise : 0);
      if (pitMerge) {
        this.pitHeights[key] = height;
        total += height;
        count++;
      } else suspension.sampleRoad(key, height, h, speed);
    }
    if (count) {
      for (const key of corners)
        if (this.contactCenters[key]) suspension.sampleRoad(key, this.pitHeights[key] - total / count, h, speed);
    }
    return onKerb;
  }
  outsideRoad(pose: Pose, whiteLines = false) {
    for (const key of corners) {
      const local =
        this.contactCenters[key] ?? this.contactDefault.set(wheelX(key), 0, key[0] === 'F' ? 1.693 : -1.693);
      const hub = this.contactHub.copy(local).applyQuaternion(pose.quaternion).add(pose.position);
      const across = this.contactAxle
        .set(1, 0, 0)
        .applyQuaternion(pose.quaternion)
        .multiplyScalar(key[0] === 'F' ? 0.15 : 0.19);
      for (const side of [-1, 0, 1]) {
        const contact = this.contactPoint.copy(hub).addScaledVector(across, side);
        const road = whiteLines ? this.track.surface.asphaltHeightAt(contact) : this.track.getSurfaceHeightAt(contact);
        if (road !== undefined && Math.abs(road - contact.y) < 1.5) return false;
      }
    }
    return true;
  }
}
