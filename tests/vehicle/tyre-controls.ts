import assert from 'node:assert/strict';
import test from 'node:test';
import * as T from 'three';
import {Tyre} from '../../src/simulation/vehicle/Tyre';
import {conditions,recommendedTyre,sampleWeather,windRanges,type Condition} from '../../src/simulation/vehicle/Conditions';
import {type TyreCompound,nextCompound,tyreCompounds,tyreGrip} from '../../src/simulation/vehicle/TyreCompound';
import {nextPressureUnit,pressureReading,wheelReadings,wearColour} from '../../src/ui/controls/VehicleStatus';
import {CircuitTrack} from '../../src/tracks/CircuitTrack';
import {circuitData} from '../../src/tracks/CircuitRegistry';
import {Cruise} from '../../src/simulation/driving/Cruise';
import {RacingLine} from '../../src/simulation/driving/RacingLine';
import {tyreView} from '../../src/scene/vehicle/TyreView';

test('each corner reports percent wear and the active compound thermal window independently',()=>{
 const wheel=(temperature:number,degradation:number)=>({temperature,degradation,contact:0,wear:0,locked:false,pressure:174});
 const tyres={FL:wheel(40,0),FR:wheel(45,25),RL:wheel(69,55),RR:wheel(96,100)};
 const {readings}=wheelReadings({tyres,compound:'wet'},true);
 assert.deepEqual(readings.map(w=>w.key),['FL','FR','RL','RR']);
 assert.deepEqual(readings.map(w=>w.state),['cold','ready','ready','hot']);
 assert.deepEqual(readings.map(w=>w.colour),[0,25,55,100].map(wearColour));
 assert.equal(new Set(readings.map(w=>w.colour)).size,4);
 assert.equal(wheelReadings({tyres,compound:'soft'},true).readings[3].state,'ready');
 const fresh=wheelReadings({tyres,compound:'wet'},false).readings;
 assert.ok(fresh.every(w=>w.wear===0&&w.colour===wearColour(0)&&w.temperature===57&&w.state==='ready'));
});

test('pressure units cycle without changing physical pressure; compounds trade grip for wear',()=>{
 assert.equal(nextPressureUnit(nextPressureUnit(nextPressureUnit('PSI'))),'PSI');
 assert.deepEqual(['PSI','BAR','kPa'].map(u=>pressureReading(160,u as 'PSI'|'BAR'|'kPa')),['23.2','1.60','160']);
 let selection:TyreCompound='soft';
 for(const expected of ['medium','hard','intermediate','wet','soft']){
  selection=nextCompound(selection);assert.equal(selection,expected);
 }
 const tyres=(['soft','medium','hard'] as const).map(compound=>{const t=new Tyre(.35);t.compound=compound;t.wearEnabled=true;t.lateralForce=3500;t.lateralSlip=.06;t.omega=40/.35;for(let i=0;i<240;i++)t.step(1/240,40,0,5000,3500);return t;});
 assert.ok(tyres[0].grip>tyres[1].grip&&tyres[1].grip>tyres[2].grip);
 assert.ok(tyres[0].degradation>tyres[1].degradation&&tyres[1].degradation>tyres[2].degradation);
});

test('disabled wear keeps each compound at peak grip even during a sustained lock',()=>{
 for(const compound of ['soft','medium','hard','intermediate','wet'] as const){
  const tyre=new Tyre(.35),spec=tyreCompounds[compound];
  tyre.compound=compound;
  tyre.wearEnabled=true;
  assert.equal(tyre.temperature,spec.blanket);
  const lock=()=>{for(let i=0;i<120;i++)tyre.step(1/240,40,-16000,5000,3500);};
  lock();
  assert.ok(tyre.temperature>spec.blanket && tyre.temperature>tyre.coreTemperature && tyre.degradation>0 && tyre.depthAt(tyre.angle)>0);
  tyre.wearEnabled=false;
  assert.equal(tyre.temperature,spec.optimal);
  assert.equal(tyre.runout,0);
  lock();
  assert.ok(tyre.locked && tyre.smokePower>0);
  assert.equal(tyre.degradation,0);
  assert.ok(tyre.heat.every(v=>v===0));
  assert.equal(tyre.temperature,spec.optimal);
  assert.equal(tyre.grip,spec.grip);
  assert.equal(tyre.depthAt(tyre.angle),0);
 }
});

test('local tyre work heats the loaded wheel, overheating accelerates wear and costs grip',()=>{
 const run=(temperature:number,load:number)=>{
  const t=new Tyre(.35);
  t.wearEnabled=true;t.temperature=temperature;t.omega=50/t.radius;
  t.lateralForce=load;t.lateralSlip=.08;
  for(let i=0;i<240;i++)t.step(1/240,50,0,5000,load);
  return t;
 };
 const low=run(96,800),high=run(96,5000),hot=run(125,5000);
 assert.ok(high.temperature>low.temperature && high.pressure>low.pressure);
 assert.ok(hot.degradation>high.degradation && high.degradation>low.degradation);
 assert.ok(hot.grip<high.grip);
 for(const compound of ['soft','medium','hard'] as const){
  const {optimal,grip}=tyreCompounds[compound];
  assert.equal(tyreGrip(compound,optimal,0),grip);
  assert.ok(tyreGrip(compound,80,0)<grip);
  assert.ok(tyreGrip(compound,optimal,1)<tyreGrip(compound,optimal,.5));
 }
 assert.ok(tyreGrip('soft',120,.3)<tyreGrip('medium',108,.2));
});

test('replacement preserves lap, car motion and tyre phase, resets wear and invalidates stale planning',()=>{
 const track=new CircuitTrack(circuitData('be-1925'),false),line=new RacingLine(track,false),car=new Cruise(track,line);
 try{
  car.distance=2000;car.elapsed=22.5;car.speed=50;car.status='running';car.lap=2;car.wearEnabled=true;
  const pose=car.pose().position.clone(),oldGeneration=(car as any).generation;
  car.tyreCompound='hard';
  const hardPlan=[...car.speedPlan];car.tyreCompound='soft';
  assert.ok(car.speedPlan.some((v,i)=>v>hardPlan[i]+.1),'planner uses compound grip');
  car.tyreCompound='hard';
  for(const t of Object.values(car.dynamics.tyres)){t.degradation=.6;t.pressure=205;t.temperature=120;t.omega=123;t.angle=1.23;t.flatSpots[0].depth=.003;}
  car.replaceTyres();
  assert.equal(car.distance,2000);assert.equal(car.elapsed,22.5);assert.equal(car.speed,50);assert.equal(car.lap,2);assert.equal(car.status,'running');assert.ok(car.pose().position.distanceTo(pose)<1e-8);
  for(const t of Object.values(car.dynamics.tyres)){assert.equal(t.compound,'hard');assert.equal(t.pressure,160);assert.equal(t.degradation,0);assert.equal(t.omega,123);assert.equal(t.angle,1.23);assert.ok(t.flatSpots.every(s=>s.depth===0));}
  assert.ok((car as any).generation>oldGeneration);
  assert.ok(Object.values(car.snapshot().tyres!).every(t=>t.temperature===70));
  car.dynamics.tyres.RR.temperature=117;car.dynamics.tyres.RR.pressure=193;car.dynamics.tyres.RR.brakeHeat=1200;
  assert.equal(car.snapshot().tyres!.RR.temperature,117);
  let request:any;car.planWorker={postMessage(data:unknown){request=data;},terminate(){}} as unknown as Worker;
  (car as any).stageNextLap();assert.equal(request.request.compound,'hard');assert.deepEqual(request.request.wear,[0,0,0,0]);
  assert.deepEqual(request.request.temperatures,[70,70,70,117]);
  assert.deepEqual(request.request.pressures,[160,160,160,193]);
  assert.deepEqual(request.request.brakeHeat,[0,0,0,1200]);
  car.dynamics.reset();assert.ok(Object.values(car.dynamics.tyres).every(t=>t.compound==='hard' && t.wearEnabled && t.temperature===70));
  car.wearEnabled=false;
  assert.ok(Object.values(car.snapshot().tyres!).every(t=>t.temperature===tyreCompounds.hard.optimal && t.degradation===0));
 }finally{car.dispose();line.dispose();track.dispose();}
});

for(const id of ['be-1925','mx-1962'])test(id+' separates learning by compound, wear and energy settings',()=>{
 const track=new CircuitTrack(circuitData(id),false),line=new RacingLine(track,false),car=new Cruise(track,line);
 try{
  const memory=()=>(car as any).memory;
  const original=memory();
  car.wearEnabled=true;
  memory().recordSlide(4500,45);
  memory().groups[0].time=12;
  car.tyreCompound='medium';
  assert.equal(memory().slides.length,0);
  assert.equal(memory().groups[0].time,undefined);
  car.tyreCompound='soft';
  assert.equal(memory().slides[0].station,4500);
  assert.equal(memory().groups[0].time,12);
  car.energyEnabled=true;assert.equal(memory().slides.length,0);
  car.energyEnabled=false;assert.equal(memory().slides[0].station,4500);
  car.wearEnabled=false;
  assert.equal(memory(),original);
  assert.equal(memory().slides.length,0);
 }finally{car.dispose();line.dispose();track.dispose();}
});

test('each live weather switch samples speed and map direction independently within its preset',()=>{
 for(const id of Object.keys(conditions) as Condition[]){
   const [lo,hi]=windRanges[id];
   const a=sampleWeather(id,()=>0),b=sampleWeather(id,()=>.25);
   assert.equal(a.windZ,-lo);assert.equal(a.windX,0);
   assert.ok(b.windX>lo&&b.windX<hi&&Math.abs(b.windZ)<1e-6);
   assert.equal(b.water,conditions[id].water);
 }
 assert.equal(recommendedTyre('windRain','hard'),'wet');
});

test('session water, tyre heat and driver memory survive planning and reset without contaminating dry runs',()=>{
 const track=new CircuitTrack(circuitData('be-1925'),false),line=new RacingLine(track,false),car=new Cruise(track,line);
 try{
  const memory=()=>car['memory'];
  car.wearEnabled=true;
  const dry=memory(),drySpeed=[...car.speedPlan];
  dry.recordSlide(520,43);
  car.setCondition('windy','soft');
  assert.equal(memory().slides.length,0);
  assert.ok(Math.max(...car['headwind'])>5 && Math.min(...car['headwind'])<-5);
  assert.equal(recommendedTyre('damp','hard'),'intermediate');
  car.aeroZone=1;car.wingTravel=.8;
  car.setCondition('rain',recommendedTyre('rain',car.tyreCompound));
  assert.equal(car.aeroZone,0);
  assert.equal(car.wingTravel,.8);
  assert.equal(car.tyreCompound,'wet');
  assert.ok(car.speedPlan.some((v,i)=>v<drySpeed[i]-5));
  assert.ok(car['headwind'].every(v=>v===0));
  car.reset();
  for(const tyre of Object.values(car.dynamics.tyres)){
   assert.equal(tyre.weather,conditions.rain);
   assert.equal(tyre.coreTemperature,40);
   assert.ok(tyre.waterGrip(60)<1);
  }
  car.dynamics.tyres.FL.coreTemperature=49;
  let request:any;
  car.planWorker={postMessage(data:any){request=data.request;},terminate(){}} as unknown as Worker;
  car['stageNextLap']();
  assert.equal(request.condition,'rain');
  assert.deepEqual(request.cores,[49,40,40,40]);
  const wind=sampleWeather('windRain',()=>.25);
  car.setCondition('windRain','wet',wind);
  car['stageNextLap']();
  assert.equal(request.weather,wind);
  assert.ok(Math.max(...car['headwind'])>6);
  const worker=new Cruise(track,new RacingLine(track,false));
  try{
    const planned=worker.planLap(structuredClone(request));
    assert.deepEqual(worker.weather,wind);
    assert.ok(Math.max(...planned.headwind)>6);
  }finally{worker.line.dispose();worker.dispose();}
  car.tyreCompound='soft';
  assert.equal(car.weather,wind);
  assert.ok(car.dynamics.tyres.FL.waterGrip(60)<.5);
  car.setCondition('dry',recommendedTyre('dry','wet'));
  assert.equal(memory(),dry);
  assert.equal(memory().slides[0].station,520);
  assert.equal(car.dynamics.tyres.FL.waterGrip(60),1);
 }finally{car.dispose();line.dispose();track.dispose();}
});

test('compound colour updates tyre sidewall shader while preserving the rubber material map',()=>{
 const spin=new T.Group(),wheel=new T.Group(),material=new T.MeshStandardMaterial({name:'sidewall-test',map:new T.Texture()});spin.add(wheel);wheel.add(new T.Mesh(new T.SphereGeometry(.35),material));
 const view=tyreView(spin,.35),bound=(wheel.children[0] as T.Mesh).material as T.MeshStandardMaterial;
 const shader:any={uniforms:{},vertexShader:'#include <begin_vertex>',fragmentShader:'#include <map_fragment>\n#include <roughnessmap_fragment>'};bound.onBeforeCompile(shader,{} as T.WebGLRenderer);
 const tyre=new Tyre(.35);tyre.compound='medium';view.update(tyre);
 assert.equal(shader.uniforms.compoundColour.value.getHexString(),new T.Color(tyreCompounds.medium.color).getHexString());assert.equal(bound.map,material.map);
 tyre.compound='hard';view.update(tyre);assert.equal(shader.uniforms.compoundColour.value.getHexString(),new T.Color(tyreCompounds.hard.color).getHexString());
 for(const [name,depth] of [['wet',1],['intermediate',.60],['soft',0]] as const){
   tyre.compound=name;view.update(tyre);
   assert.equal(shader.uniforms.groove.value,depth);
   assert.equal(bound.map,material.map);
 }
 tyre.weather=conditions.rain;tyre.omega=60/.35;
 const film=shader.uniforms.waterFilm;
 view.update(tyre,.5,0,false);assert.equal(film.value,0);
 view.update(tyre,.5,3000,false);const wet=film.value;
 assert.ok(wet>.5&&wet<1);
 view.update(tyre,0,0,false);assert.equal(film.value,wet);
 view.update(tyre,.5,0,false);assert.ok(film.value<wet);
 tyre.omega=0;view.update(tyre,1,0,true);assert.ok(film.value>.6);
 tyre.weather=conditions.dry;view.update(tyre,.05,3000,true);assert.equal(film.value,0);
 view.dispose();
});
