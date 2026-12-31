import { MathUtils, Matrix4, Quaternion, Vector3 } from 'three';
import type { CircuitTrack } from '../../tracks/CircuitTrack';
import type { Pose } from '../runtime/SimulationState';
import type { LateralDynamics } from './LateralDynamics';
import { resolveImpact } from './CollisionResponse';
export class WorldMotion {
  private yaw = 0;
  private normal = new Vector3(0, 1, 0);
  private basis = new Matrix4();
  private front = new Vector3();
  private left = new Vector3();
  private along = new Vector3();
  private center = new Vector3();
  private rear = new Vector3();
  readonly pose: Pose = { position: new Vector3(), quaternion: new Quaternion() };
  reset(pose: Pose) {
    this.normal.set(0, 1, 0).applyQuaternion(pose.quaternion);
    this.pose.position.copy(pose.position);
    this.pose.quaternion.copy(pose.quaternion);
    const f = this.front.set(0, 0, 1).applyQuaternion(pose.quaternion);
    this.yaw = Math.atan2(f.x, f.z);
  }
  slope(reverse: boolean) {
    return Math.asin(MathUtils.clamp(this.front.y, -1, 1)) * (reverse ? -1 : 1);
  }
  // Only timing and telemetry use the road coordinate. Never reconstruct
  // the world transform from the driving line, even on an invalid lap.
  move(track: CircuitTrack, station: number, h: number, d: LateralDynamics, speed: number, reverse: boolean) {
    const { position: p, quaternion: q } = this.pose;
    const v = reverse ? -speed : speed;
    const fx = Math.sin(this.yaw),
      fz = Math.cos(this.yaw);
    const mx = h * (v * fx + d.vy * fz),
      mz = h * (v * fz - d.vy * fx);
    const hit = track.barriers.sweep(p, q, mx, mz);
    const x = p.x,
      z = p.z;
    if (hit) {
      p.x += mx * hit.time + hit.nx * (hit.depth + 0.001);
      p.z += mz * hit.time + hit.nz * (hit.depth + 0.001);
      const after = resolveImpact(hit, d, v, fx, fz);
      speed = Math.max(0, reverse ? -after : after);
    } else {
      p.x += mx;
      p.z += mz;
    }
    this.yaw += h * d.yawRate;
    const ground = track.surface.contact(p, false);
    if (ground) {
      p.y = ground.height;
      this.normal.lerp(ground.normal, Math.min(1, h * 25)).normalize();
    }
    this.front.set(Math.sin(this.yaw), 0, Math.cos(this.yaw));
    this.left.crossVectors(this.normal, this.front).normalize();
    this.front.crossVectors(this.left, this.normal).normalize();
    q.setFromRotationMatrix(this.basis.makeBasis(this.left, this.normal, this.front));
    const traveled = Math.hypot(p.x - x, p.z - z);
    const tangent = track.point(station + 1, 0, this.along).sub(track.point(station - 1, 0, this.rear));
    const delta = track.point(station, 0, this.center).sub(p);
    const length = Math.max(0.001, Math.hypot(tangent.x, tangent.z));
    d.offset = (delta.z * tangent.x - delta.x * tangent.z) / length;
    d.headingError = Math.atan2(fx * tangent.z - fz * tangent.x, fx * tangent.x + fz * tangent.z);
    const progress = (-2 * delta.dot(tangent)) / Math.max(1, tangent.lengthSq());
    // Local projection cannot jump to a parallel straight or a bridge.
    const ds = MathUtils.clamp(progress, -2 * traveled, 2 * traveled);
    return { hit, speed, traveled, ds };
  }
}
