import { MathUtils } from 'three';
import { lateralParameters, type LateralDynamics } from '../vehicle/LateralDynamics';
import type { DriveCommand } from '../vehicle/Vehicle';
import { buttons } from './Buttons';
import { energyWindow } from '../vehicle/Gearbox';
import { conditions } from '../vehicle/Conditions';

export function keyboardAssist(
  mask: number,
  speed: number,
  available: number,
  d: LateralDynamics,
  throttle: number,
  brake: number,
  reverse: boolean,
  clutch: boolean
): DriveCommand {
  const lock = 0.05 + 0.54 / (1 + (speed / 18) ** 2);
  const steer = lock * (Number(!!(mask & buttons.KeyA)) - Number(!!(mask & buttons.KeyD)));
  const grip = (lateralParameters.mass * 9.81 + d.suspension.downforce) * lateralParameters.grip;
  const brakingForce = Math.min(40500, grip * 0.92) * brake;
  const torque = reverse ? MathUtils.clamp((4 - speed) * 2200, 0, 2500) : available;
  return { steer, force: brakingForce > 0 ? -brakingForce : clutch ? 0 : torque * throttle, regen: 0 };
}

export function wetPowerLimit(water: number) {
  return water <= 0 ? 1 : water >= conditions.rain.water * 0.85 ? 0.5 : 0.7;
}
export function deployment(attack: boolean, energyEnabled: boolean, energy: number, speed: number) {
  // Prioritise corner exits over maintaining peak output at the end
  // of a straight. A steady stint keeps a larger reserve for the next lap.
  let assist = attack ? 1 : 0.6;
  if (energyEnabled) {
    const soc = energy / energyWindow;
    const fast = MathUtils.smoothstep(speed, 65, 92);
    const reserve = MathUtils.smoothstep(soc, attack ? 0 : 0.12, attack ? 0.45 : 0.65);
    assist *= (attack ? 0.55 + 0.45 * reserve : reserve) * (1 - fast * (attack ? 0.55 : 0.8));
  }

  return assist;
}

export function steeringDemand(d: LateralDynamics, v: number, previewCurvature: number) {
  const p = lateralParameters,
    L = p.frontArm + p.rearArm;
  // Both pursuit points already include the car's heading and offset.
  // Correct the residual once, with separate feedback for lateral slip
  // so the driver can unwind the rack before the rear axle settles.
  const beta = Math.atan2(d.vy, Math.max(v, 1));
  const understeer = (p.mass / L) * (p.rearArm / p.frontStiffness - p.frontArm / p.rearStiffness);
  const look = 8 + v * 0.3;
  const error = Math.sin(d.headingError) + d.offset / look;
  const wantedCurvature = previewCurvature - (0.9 * error + 1.4 * Math.sin(beta)) / look;
  const loadScale = Math.max(1, (p.mass * 9.81 + d.suspension.downforce) / (p.mass * 9.81));
  return MathUtils.clamp(
    Math.atan(L * wantedCurvature) +
      (understeer * v * v * wantedCurvature) / loadScale -
      0.095 * (d.yawRate - v * wantedCurvature),
    -0.6,
    0.6
  );
}
