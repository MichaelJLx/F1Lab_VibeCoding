import { Quaternion, Vector3 } from 'three';
import type { Cruise } from '../driving/Cruise';
import { corners } from '../vehicle/Suspension';

// Only numbers needed by the renderer. Bind both directions to the same
// layout. Full HUD data and review clips travel separately at lower rates.
const vehicle = ['speed', 'aeroZone', 'wingTravel', 'previousZone'] as const;
const progress = ['distance', 'travelled'] as const;
const race = ['lap', 'attempt', 'recoveryHold', 'manualDistance'] as const;
const timing = ['elapsed', 'finishHold'] as const;
const gearbox = ['rpm', 'index', 'throttle', 'brake', 'energy', 'electricKw', 'driveKw'] as const;
const body = ['steer', 'steerVelocity', 'acceleration', 'yawRate', 'ay', 'vy', 'headingError', 'offset'] as const;
const suspension = [
  'pitch',
  'roll',
  'heave',
  'heaveRate',
  'rollRate',
  'pitchRate',
  'airSpeed',
  'beta',
  'density',
  'headwind',
  'crosswind',
  'frontRoad',
  'rearRoad',
  'downforce',
  'frontDownforce',
  'drag',
] as const;
const axle = ['hub', 'hubRate', 'loads', 'surfaceGrip', 'travel', 'ground'] as const;
const wheel = [
  'omega',
  'angle',
  'slip',
  'runoutRate',
  'temperature',
  'coreTemperature',
  'pressure',
  'contactPressure',
  'degradation',
  'smokePower',
  'brakeHeat',
  'lateralSlip',
] as const;
export class Frame {
  readonly pose = { position: new Vector3(), quaternion: new Quaternion() };
  private work: Float64Array;
  readonly size: number;
  constructor(d: Cruise) {
    this.work = new Float64Array(d.dynamics.suspension.plank.patches.length);
    const patches = d.dynamics.suspension.plank.patches.filter((p) => p.metal).length;
    this.size =
      7 +
      2 +
      7 +
      3 +
      progress.length +
      vehicle.length +
      race.length +
      timing.length +
      gearbox.length +
      body.length +
      suspension.length +
      corners.length * (axle.length + wheel.length + 1) +
      patches * 8;
  }
  collect = (drive: Cruise) => {
    const patches = drive.dynamics.suspension.plank.patches;
    for (let i = 0; i < patches.length; i++) this.work[i] += patches[i].work;
  };
  sync(d: Cruise, values: Float64Array, reading: boolean) {
    if (values.length !== this.size) throw new RangeError('Invalid physics frame size');
    let i = 0;
    function block<K extends string>(obj: Record<K, number>, keys: readonly K[]) {
      for (const k of keys) {
        if (reading) obj[k] = values[i++];
        else values[i++] = obj[k];
      }
    }
    const scalar = (x: number) => (reading ? values[i++] : (values[i++] = x));
    const flag = (x: boolean) => !!scalar(+x);
    const vector = (v: Vector3) => {
      if (reading) v.fromArray(values, i);
      else v.toArray(values, i);
      i += 3;
    };
    const pose = reading ? this.pose : d.pose();
    vector(pose.position);
    if (reading) {
      pose.quaternion.fromArray(values, i);
      d.remotePose = pose;
    } else pose.quaternion.toArray(values, i);
    i += 4;
    const time = scalar(d.simulationTime);
    const steering = scalar(d.player.steering);
    const r = d.race;
    const invalid = flag(r.invalidLap),
      reverse = flag(d.player.reverse),
      deployment = flag(d.gearbox.deploymentAllowed),
      grid = flag(r.standingLap),
      restricted = flag(r.launchRestricted),
      recovered = flag(r.recoveredToMain),
      manual = flag(d.state.manual);
    const count = scalar(r.splits.length),
      s1 = scalar(r.splits[0] ?? 0),
      s2 = scalar(r.splits[1] ?? 0);
    if (reading) {
      d.state.clock.reset(time);
      d.state.updateWeather();
      r.invalidLap = invalid;
      d.player.reverse = reverse;
      d.player.steering = steering;
      d.gearbox.deploymentAllowed = deployment;
      r.standingLap = grid;
      r.launchRestricted = restricted;
      r.recoveredToMain = recovered;
      d.state.manual = manual;
      r.splits.length = count;
      if (count > 0) r.splits[0] = s1;
      if (count > 1) r.splits[1] = s2;
    }
    block(d.state, progress);
    block(d.vehicle, vehicle);
    block(r, race);
    block(r.timing, timing);
    block(d.gearbox, gearbox);
    block(d.dynamics, body);
    const s = d.dynamics.suspension;
    block(s, suspension);
    for (const key of axle) block(s[key], corners);
    for (const k of corners) {
      const tyre = d.dynamics.tyres[k];
      block(tyre, wheel);
      const locked = flag(tyre.locked);
      if (reading) tyre.locked = locked;
    }
    for (let j = 0; j < this.work.length; j++) {
      const p = s.plank.patches[j];
      if (!p.metal) continue;
      const work = scalar(this.work[j]);
      if (reading) p.work = work;
      this.work[j] = 0;
      const slip = scalar(p.slip);
      if (reading) p.slip = slip;
      vector(p.point);
      vector(p.normal);
    }
    return i;
  }
}
