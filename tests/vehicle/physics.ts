import {steeringDemand} from '../../src/simulation/driving/DrivingAssists';
import test from 'node:test';
import assert from 'node:assert/strict';
import {densityAt,circuitDensity} from '../../src/simulation/vehicle/Atmosphere';
import {nominalGap,platformForces} from '../../src/simulation/vehicle/AeroPlatform';
import {energyWindow,lapRechargeLimit,deploymentLimit,Gearbox,fuelEnergyLimit,combustionPower,ratios} from '../../src/simulation/vehicle/Gearbox';
import {conditions,filmGrip,waterDrag} from '../../src/simulation/vehicle/Conditions';
import {tyreCompounds,type TyreCompound} from '../../src/simulation/vehicle/TyreCompound';
import {calibrateGearing} from '../../scripts/vehicles/calibrate-gearing.mjs';
import {LateralDynamics,lateralParameters} from '../../src/simulation/vehicle/LateralDynamics';
import {Suspension,corners,tyreCapacity} from '../../src/simulation/vehicle/Suspension';
import {Tyre} from '../../src/simulation/vehicle/Tyre';

const h=1/240;
function close(value:number,expected:number,tolerance=1e-6){
 assert.ok(Math.abs(value-expected)<=tolerance,`${value} vs ${expected} ± ${tolerance}`);
}

test('dynamic pressure, altitude and yaw change the forces on the car',()=>{
 const aero=(v:number,beta=0,rho=densityAt(0))=>platformForces(v,0,nominalGap.front,nominalGap.rear,beta,rho);
 const ref=aero(40),fast=aero(80),left=aero(40,.11),right=aero(40,-.11);
 close(fast.downforce,4*ref.downforce);close(fast.drag,4*ref.drag);
 close(left.drag,right.drag);close(left.sideForce,-right.sideForce);
 assert.ok(left.sideForce<0 && left.downforce<ref.downforce && left.drag>ref.drag);
 const spa=circuitDensity('be-1925',418),mexico=circuitDensity('mx-1962',0);
 assert.ok(mexico>.95 && mexico<1.02 && spa>1.16 && spa<1.2);
 close(aero(40,0,mexico).drag/aero(40,0,spa).drag,mexico/spa);
 close(aero(40,0,mexico).downforce/aero(40,0,spa).downforce,mexico/spa);
});

test('relative wind, air temperature and floor-edge clearance affect loads independently',()=>{
 const air=new LateralDynamics().suspension;
 air.headwind=5;air.crosswind=-6;air.setInlet(55,2);
 close(air.airSpeed,Math.hypot(60,4));close(air.beta,Math.atan2(-4,60));
 assert.ok(circuitDensity('be-1925',418,34)<circuitDensity('be-1925',418,15));
 const floor=(roll:number)=>platformForces(60,0,.018,.018,0,1.225,roll);
 close(floor(-.025).downforce,floor(.025).downforce);
 close(floor(-.025).floorRoll,-floor(.025).floorRoll);
 assert.ok(floor(.025).floorRoll<0);
 assert.ok(floor(.025).downforce<floor(0).downforce);
 const tail=platformForces(5,0,.018,.018,Math.PI);
 close(tail.downforce,0);assert.ok(tail.drag<0);
 const gust=(wind:number)=>{
   const car=new LateralDynamics();car.suspension.crosswind=wind;
   car.longitudinalStep(h,55,0,0,0,0);car.integrate(h,55,0,steeringDemand(car,55,0));
   return car;
 };
 const left=gust(-6),right=gust(6);
 close(left.yawRate,-right.yawRate);
 assert.ok(left.vy>0 && left.yawRate<0);
});

test('water grip crosses over with tread drainage and deteriorates with speed and wear',()=>{
 const contact=(tyre:TyreCompound,mm:number,speed=55,wear=0,kPa=160)=>
   tyreCompounds[tyre].grip*filmGrip(tyre,mm,speed,kPa,wear);
 const damp=conditions.damp.water,rain=conditions.rain.water;
 close(contact('soft',0),1);close(waterDrag(0,80),0);
 assert.ok(contact('intermediate',damp)>contact('wet',damp));
 assert.ok(contact('wet',rain)>contact('intermediate',rain));
 assert.ok(contact('intermediate',rain)>contact('soft',rain));
 assert.ok(contact('wet',rain,80)<contact('wet',rain,35));
 assert.ok(contact('wet',rain,55,.7)<contact('wet',rain));
 assert.ok(contact('wet',rain,55,0,130)<contact('wet',rain));
 assert.ok(waterDrag(rain,80)>waterDrag(damp,80));
});

test('inflation follows the slower carcass and standing water cools the tread',()=>{
 const run=(weather:Tyre['weather'],core:number)=>{
   const t=new Tyre(.35);t.weather=weather;t.wearEnabled=true;t.restore(96,0,160,0,core);
   t.omega=50/t.radius;
   for(let i=0;i<240;i++)t.step(h,50,0,5000,2800);
   return t;
 };
 const warm=run(conditions.dry,96),cool=run(conditions.dry,70);
 assert.ok(cool.temperature>cool.coreTemperature && cool.pressure<warm.pressure);
 assert.ok(run(conditions.rain,96).temperature<warm.temperature);
 assert.ok(run(conditions.hot,96).temperature>warm.temperature);
});

test('gearing follows archived telemetry and boost recovers gradually after a lift',()=>{
 assert.deepEqual([...ratios],calibrateGearing().map(row=>row.ratio));
 close(fuelEnergyLimit(9000),2595);close(fuelEnergyLimit(10500),3000);
 close(fuelEnergyLimit(13000),3000);close(combustionPower(11000),400000);
 const box=new Gearbox();box.index=6;box.deploymentAllowed=false;box.boost=1;
 const full=box.update(0,75);
 for(let i=0;i<240;i++)box.update(h,75);
 box.throttle=1;
 const initial=box.update(h,75);
 for(let i=0;i<120;i++)box.update(h,75);
 const recovered=box.update(h,75);
 assert.ok(initial<.8*full && recovered>.95*full && recovered<full);
 assert.equal(box.index,6);
});

test('sprung mass and hubs together account for one vehicle mass on crests and dips',()=>{
 const {mass,frontArm,rearArm}=lateralParameters;
 for(const vertical of [-5,0,5]){
   const s=new Suspension(mass,frontArm,rearArm);
   for(const patch of s.plank.patches)patch.active=false;
   for(let i=0;i<480;i++)s.step(h,50,0,0,0,vertical);
   close(s.loads.FL,s.loads.FR);close(s.loads.RL,s.loads.RR);
   close(Object.values(s.loads).reduce((a,b)=>a+b,0),mass*(9.81+vertical)+s.downforce,1);
 }
});

test('each tyre shares grip between braking and turning, including changing surfaces',()=>{
 const car=new LateralDynamics(),s=car.suspension;
 assert.ok(tyreCapacity(4000,2000,2)<2*tyreCapacity(2000,2000,2));
 let v=55,combined=0;
 for(const tyre of Object.values(car.tyres))tyre.omega=v/tyre.radius;
 for(let i=0;i<240;i++){
   s.surfaceGrip.FL=i<80?1:.53;
   v=car.longitudinalStep(h,v,-7500,0,0,0);
   car.integrate(h,v,.006,steeringDemand(car,v,.006));
   for(const key of corners){
     const fx=car.wheelFx[key],fy=car['wheelFy'][key];
     if(Math.abs(fx)>500 && Math.abs(fy)>500)combined++;
     const bound=s.capacity(key,lateralParameters.grip*car.tyres[key].grip);
     assert.ok(Math.hypot(fx,fy)<=bound+1e-6);
   }
 }
 assert.ok(combined>50 && v<55);
});

test('rolling, loose surface and uphill losses consume speed without creating axle power',()=>{
 const coast=(grade:number,loose:number)=>{
   const car=new LateralDynamics();
   for(const key of corners){
     const tyre=car.tyres[key];tyre.omega=35/tyre.radius;
     car.suspension.looseDrag[key]=loose;
   }
   const v=car.longitudinalStep(h,35,0,grade,0,0);
   close(car.rearPower,0);assert.ok(car.rollingDrag>0);
   return v;
 };
 const level=coast(0,0);
 assert.ok(coast(.08,0)<level && level<35 && coast(-.08,0)>level);
 assert.ok(coast(0,.10)<level);
});

test('hot pressure, tread loss, brake heat and wheel lift have distinct effects',()=>{
 const t=new Tyre(.35);t.wearEnabled=true;t.restore(96,0);
 const peak=t.grip,rolling=t.rollingForce(45,3500);
 t.restore(96,0,130);
 assert.ok(t.grip<peak && t.rollingForce(45,3500)>rolling);
 t.restore(96,.7);
 assert.ok(t.grip<peak);
 t.omega=45/t.radius;
 close(t.step(h,45,-1000,5000,0),0);close(t.rollingForce(45,0),0);
 close(t.degradation,.7);
 t.absorbBrakeWork(h,0);close(t.brakeHeat,0);
 t.absorbBrakeWork(h,1);
 const heat=t.brakeHeat;assert.ok(heat>0 && heat<-t.axlePower*h);
 t.step(h,45,0,5000,3500);assert.ok(t.brakeHeat>0 && t.brakeHeat<heat);
 t.replace();close(t.brakeHeat,0);
});

test('normal deployment follows road speed, motor torque and available pack energy',()=>{
 for(const [kmh,kw] of [[120,350],[290,350],[320,200],[340,100],[343,40],[345,0],[360,0]])
   close(deploymentLimit(kmh/3.6),kw*1000);
 const box=new Gearbox();box.consumption=true;box.index=6;
 // Compare deployment at identical, settled boost.
 box.boost=1;box.throttle=1;
 const run=(roadSpeed:number)=>{
   const force=box.update(h,75,roadSpeed);
   box.account(roadSpeed,force,h,force,force*75,75);
   return force;
 };
 const initial=box.energy,boost=run(75);
 close(box.electricKw,350);close(initial-box.energy,350000*h);
 const ice=run(100);assert.ok(ice<boost);close(box.electricKw,0);
 box.energy=0;close(run(75),ice);close(box.energy,0);
});

test('locked tyres cannot recharge the battery and lap reset never refills it',()=>{
 const box=new Gearbox();box.consumption=true;box.brake=1;box.energy=1e6;
 const car=new LateralDynamics();
 for(const tyre of Object.values(car.tyres))tyre.omega=40/tyre.radius;
 for(let i=0;i<60;i++)car.longitudinalStep(h,40,-80000,0,0,0);
 assert.ok(car.tyres.RL.locked && car.tyres.RR.locked);
 const rear=car.wheelFx.RL+car.wheelFx.RR;
 assert.ok(rear<0);close(car.rearPower,0);
 box.account(40,-80000,h,rear,car.rearPower,0);
 close(box.electricKw,0);close(box.energy,1e6);
 box.recharged=lapRechargeLimit-100;
 box.account(40,-8000,h,-4000);
 close(box.recharged,lapRechargeLimit);close(box.energy,1e6+100);
 assert.ok(box.recoveredFraction>0 && box.recoveredFraction<1);
 close(box.coastRecoveryForce(40),0);
 box.beginLap();close(box.energy,1e6+100);close(box.recharged,0);
 box.energy=energyWindow-10;
 box.account(40,-8000,h,-4000);
 close(box.energy,energyWindow);close(box.recharged,10);
});
