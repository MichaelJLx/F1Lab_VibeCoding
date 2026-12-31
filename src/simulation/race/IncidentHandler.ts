import { Vector3 } from 'three';
import { resolveImpact } from '../vehicle/CollisionResponse';
import type { SimulationState, Pose } from '../runtime/SimulationState';

/** Separate a supported excursion from a car that needs relocation. */
export class IncidentHandler {
  private blocked = 0;
  private spinTime = 0;
  private forward = new Vector3();
  constructor(
    private state: SimulationState,
    private onInvalid: (refresh: boolean) => void
  ) {}
  reset() {
    this.blocked = this.spinTime = 0;
  }
  invalidate(refresh = true) {
    if (!this.state.race.invalidate()) return;
    this.state.vehicle.disableDeployment();
    this.onInvalid(refresh);
  }
  returnToRoad() {
    const { manual, status, vehicle, player, track, s } = this.state;
    if (!manual || status !== 'running') return;
    this.invalidate(false);
    vehicle.stopAfterIncident();
    player.reset();
    vehicle.motion.reset(track.pose(s));
    this.reset();
  }
  private recoverToTrack() {
    const { state } = this,
      { race, track, vehicle } = state;
    this.invalidate(false);
    state.distance += Math.min(12, Math.max(0, (track.length - state.distance) * 0.5));
    race.rejoin = { start: state.distance, end: Math.min(track.length, state.distance + 100) };
    race.recoveredToMain = true;
    vehicle.stopAfterIncident();
    this.reset();
    race.recoveryHold = 0.65;
  }
  guided(h: number, pose: Pose, tangent: Vector3, checkLimits: boolean): 'recover' | 'skip' | undefined {
    const { state } = this,
      { vehicle: v, race, track, road } = state;
    const outside = road.outsideRoad(pose, checkLimits);
    const forward = this.forward.set(0, 0, 1).applyQuaternion(pose.quaternion).setY(0).normalize();
    const { x: fx, z: fz } = forward;
    const hit = track.barriers.sweep(
      pose.position,
      pose.quaternion,
      h * (v.speed * fx + v.dynamics.vy * fz),
      h * (v.speed * fz - v.dynamics.vy * fx)
    );
    if (hit) {
      this.invalidate();
      v.speed = Math.max(0, resolveImpact(hit, v.dynamics, v.speed, fx, fz));
      v.dynamics.offset += (hit.depth + 0.002) * (hit.nx * tangent.z - hit.nz * tangent.x);
    }
    this.blocked = hit ? this.blocked + h : Math.max(0, this.blocked - h * 0.5);
    if ((hit && v.speed < 0.5) || this.blocked > 0.35 || (outside && (!checkLimits || road.outsideRoad(pose)))) {
      this.recoverToTrack();
      return 'recover';
    }
    // A kerb still supports a wheel. Four tyres beyond the white line
    // invalidate the lap even if there is no need to relocate the car.
    if (outside) this.invalidate();
    this.spinTime = Math.abs(v.dynamics.headingError) > Math.PI / 3 && v.speed > 12 ? this.spinTime + h : 0;
    if (!state.trial && this.spinTime > 0.25 && !race.invalidLap) {
      this.invalidate();
      return 'skip';
    }
  }
}
