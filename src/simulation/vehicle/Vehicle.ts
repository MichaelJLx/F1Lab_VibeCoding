import * as T from 'three';
import { Gearbox, energyWindow } from './Gearbox';
import { corners } from './Suspension';
import { LateralDynamics, lateralParameters } from './LateralDynamics';
import { advanceWing, wingOpening } from './ActiveAero';
import type { TyreCompound } from './TyreCompound';
import { WorldMotion } from './WorldMotion';
export type DriveCommand = { steer: number; force: number; regen: number };
import type { Weather } from './Conditions';

export class Vehicle {
  readonly dynamics = new LateralDynamics();
  readonly motion = new WorldMotion();
  gearbox = new Gearbox();
  speed = 0;
  aeroZone = 0;
  previousZone = -1;
  wingTravel = 0;
  displayedLoads = { FL: 0, FR: 0, RL: 0, RR: 0 };
  energyEnabled = false;
  get tyreCompound() {
    return this.dynamics.tyres.FL.compound;
  }
  set tyreCompound(value: TyreCompound) {
    for (const k of corners) this.dynamics.tyres[k].compound = value;
  }
  get wearEnabled() {
    return this.dynamics.wearEnabled;
  }
  set wearEnabled(value: boolean) {
    this.dynamics.wearEnabled = value;
  }
  setWeather(weather: Weather) {
    for (const k of corners) this.dynamics.tyres[k].weather = weather;
  }
  reset() {
    this.gearbox = new Gearbox();
    this.speed = 0;
    this.dynamics.reset();
    this.aeroZone = this.wingTravel = 0;
    this.previousZone = -1;
    for (const k of corners) this.displayedLoads[k] = 0;
  }
  stopAfterIncident() {
    const tyres = { ...this.dynamics.tyres },
      energy = this.gearbox.energy,
      recharged = this.gearbox.recharged;
    this.reset();
    this.dynamics.tyres = tyres;
    for (const key of corners) {
      tyres[key].omega = 0;
      tyres[key].slip = 0;
      tyres[key].locked = false;
      tyres[key].clearFlatSpots();
    }
    Object.assign(this.gearbox, { energy, recharged, consumption: this.energyEnabled, deploymentAllowed: false });
  }
  disableDeployment() {
    this.aeroZone = 0;
    this.wingTravel = 0;
    this.gearbox.deploymentAllowed = false;
    this.gearbox.electricKw = 0;
  }
  setConsumption(enabled: boolean) {
    this.energyEnabled = enabled;
    if (!enabled) {
      this.gearbox.energy = energyWindow;
      this.gearbox.beginLap();
    }
  }
  get shaftSpeed() {
    const { RL, RR } = this.dynamics.tyres;
    return (RL.omega * RL.radius + RR.omega * RR.radius) / 2;
  }
  availableForce(h: number, shaft: number, deploy: boolean, assist: number) {
    this.gearbox.deploymentAllowed = deploy;
    this.gearbox.consumption = this.energyEnabled;
    return this.gearbox.update(h, shaft, this.speed, assist);
  }
  wing(h: number, zone: number, close: boolean, continuous: boolean, flying: boolean) {
    if (continuous || (this.previousZone >= 0 && zone !== this.previousZone)) this.aeroZone = zone;
    if (!zone || close) this.aeroZone = 0;
    this.previousZone = zone;
    this.wingTravel = continuous || flying || zone ? advanceWing(this.wingTravel, !!this.aeroZone, h) : 0;
    return wingOpening(this.wingTravel);
  }
  powerStep(
    h: number,
    reverse: boolean,
    command: DriveCommand,
    availableForce: number,
    slope: number,
    vertical: number,
    opening: number,
    drivenSpeed: number
  ) {
    const { force: request, regen: coastRegen } = command;
    const { RL, RR } = this.dynamics.tyres;
    this.gearbox.throttle = Math.min(1, Math.max(0, request / Math.max(1, availableForce)));
    this.gearbox.brake = Math.min(1, Math.max(0, -request / (40 * lateralParameters.mass)));
    this.speed = this.dynamics.longitudinalStep(
      h,
      this.speed,
      Math.min(request, availableForce),
      slope,
      vertical,
      opening,
      coastRegen
    );
    const shaftSpeed = 0.5 * (drivenSpeed + (RL.omega * RL.radius + RR.omega * RR.radius) / 2);
    this.gearbox.account(
      this.speed,
      this.dynamics.longitudinalForce,
      h,
      this.dynamics.wheelFx.RL + this.dynamics.wheelFx.RR,
      this.dynamics.rearPower,
      shaftSpeed
    );
    if (reverse) {
      // The powertrain solves magnitudes in the direction of travel. Advance
      // tread phase in the opposite direction without jumping at a gear change.
      for (const key of corners) {
        const tyre = this.dynamics.tyres[key];
        tyre.angle = T.MathUtils.euclideanModulo(tyre.angle - 2 * tyre.omega * h, 2 * Math.PI);
      }
    }
    if (this.wearEnabled && request < 0) {
      for (const key of corners)
        this.dynamics.tyres[key].absorbBrakeWork(h, key[0] === 'F' ? 1 : 1 - this.gearbox.recoveredFraction);
    }
    for (const k of corners)
      this.displayedLoads[k] +=
        (T.MathUtils.clamp(this.dynamics.suspension.loads[k], 0, 30000) - this.displayedLoads[k]) *
        (1 - Math.exp(-h / 0.06));
  }
}
