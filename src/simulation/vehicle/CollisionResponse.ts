import { MathUtils } from 'three';
import type { Impact } from '../../tracks/VehicleSweep';
import { lateralParameters, type LateralDynamics } from './LateralDynamics';
// Impulse per unit mass. Resolve at the actual point of contact so a rear
// tyre strike and a front wing strike give opposite yaw responses.
export function resolveImpact(hit: Impact, d: LateralDynamics, v: number, fx: number, fz: number) {
  const { nx, nz, armX: x, armZ: z } = hit;
  const ratio = lateralParameters.mass / lateralParameters.inertia;
  let vx = v * fx + d.vy * fz,
    vz = v * fz - d.vy * fx;
  const impulse = (ax: number, az: number, bounce: number, limit: number) => {
    const arm = z * ax - x * az;
    const approach = vx * ax + vz * az + arm * d.yawRate;
    const j = MathUtils.clamp((-(1 + bounce) * approach) / (1 + arm * arm * ratio), -limit, limit);
    vx += ax * j;
    vz += az * j;
    d.yawRate += arm * j * ratio;
    return j;
  };
  if (vx * nx + vz * nz + (z * nx - x * nz) * d.yawRate < 0) {
    const normal = impulse(nx, nz, hit.restitution, Infinity);
    impulse(nz, -nx, 0, hit.friction * normal);
  }
  d.vy = vx * fz - vz * fx;
  return vx * fx + vz * fz;
}
