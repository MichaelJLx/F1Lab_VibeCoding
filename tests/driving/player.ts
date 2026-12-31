import {Frame} from '../../src/simulation/runtime/Frame';
import test from 'node:test';
import assert from 'node:assert/strict';
import {Quaternion,Vector3} from 'three';
import {Cruise} from '../../src/simulation/driving/Cruise';
import {RacingLine} from '../../src/simulation/driving/RacingLine';
import {circuitData} from '../../src/tracks/CircuitRegistry';
import {CircuitTrack} from '../../src/tracks/CircuitTrack';
import {TrackBarriers} from '../../src/tracks/TrackBarriers';
import {LateralDynamics} from '../../src/simulation/vehicle/LateralDynamics';
import {resolveImpact} from '../../src/simulation/driving/DriveControl';

function session(id:string,fn:(drive:Cruise)=>void){
 const track=new CircuitTrack(circuitData(id),false);
 const car=new Cruise(track,new RacingLine(track,false));
 try{car.reset(true,true);car.launchFromGrid(180);fn(car);}
 finally{car.dispose();car.line.dispose();track.dispose();}
}
function run(d:Cruise,keys:number,frames:number){
 d.player.mask=keys;
 for(let i=0;i<frames;i++)d.tick(1/60);
}
for(const id of ['be-1925','mc-1929']){
 test(id+' clutch, pedals, reversing, steering and recovery stay under player control',()=>session(id,d=>{
   const start=d.pose().position.clone();
   run(d,0,30);run(d,17,30);
   assert.equal(d.speed,0);
   assert.ok(d.pose().position.distanceTo(start)<.001);
   run(d,1,90);assert.ok(d.speed>10);
   const v=d.speed;run(d,2,25);assert.ok(d.speed<v);
   run(d,2,145);assert.equal(d.snapshot().gear,-1);
   const distance=d.distance,angle=d.dynamics.tyres.RL.angle;
   run(d,2,1);assert.ok(Math.sin(d.dynamics.tyres.RL.angle-angle)<0);
   run(d,2,19);assert.ok(d.distance<distance);
   run(d,1,100);assert.ok(d.speed>4 && !d.player.reverse);
   run(d,5,20);assert.ok(d.dynamics.steer>.1);
   run(d,9,40);assert.ok(d.dynamics.steer<-.1);
   d.returnToRoad();assert.ok(d.invalidLap);assert.equal(d.speed,0);
   run(d,0,60);assert.equal(d.speed,0);
   assert.equal(d.history.length,0);
   d.reset();d.toggle();d.tick(.1);assert.ok(!d.manual && d.speed>0);
 }));
}
test('thin walls block a long sweep, grade separation and energy loss are respected',()=>{
 const walls=new TrackBarriers(),q=new Quaternion();
 walls.add(new Vector3(-4,0,8),new Vector3(4,0,8),.04,1);
 const hit=walls.sweep(new Vector3(),q,0,15)!;
 assert.ok(hit && hit.time>.34 && hit.time<.36 && hit.nz<-.99);
 assert.equal(walls.sweep(new Vector3(0,5,0),q,0,15),undefined);
 const d=new LateralDynamics();
 const v=resolveImpact(hit,d,55,0,1);
 assert.ok(v<0 && v>-10);assert.equal(d.yawRate,0);
});
test('glancing contact has angular impulse and does not teleport the player',()=>session('be-1925',d=>{
 run(d,1,75);
 const {position,quaternion}=d.pose();
 const delta=(x:number,z:number)=>new Vector3(x,0,z).applyQuaternion(quaternion).add(position);
 d.track.barriers.add(delta(.4,3),delta(4,3),.12,1);
 const before=position.clone();
 run(d,1,4);
 assert.ok(d.invalidLap && !d.recovering);
 assert.ok(position.distanceTo(before)<1.6);
 assert.equal(d.status,'running');
}));

test('presentation reads a reusable snapshot without steering or advancing the car',()=>session('be-1925',drive=>{
 const out=new Frame(drive);
 const replica=new Cruise(drive.track,new RacingLine(drive.track,false));
 const incoming=new Frame(replica);
 const buffer=new Float64Array(out.size);
 try{
   run(drive,1,100);run(drive,5,10);
   assert.equal(out.sync(drive,buffer,false),buffer.length);
   assert.ok(buffer.every(Number.isFinite));
   incoming.sync(replica,buffer,true);
   assert.equal(replica.simulationTime,drive.simulationTime);
   assert.equal(replica.speed,drive.speed);
   assert.equal(replica.player.steering,drive.player.steering);
   assert.ok(replica.pose().position.equals(drive.pose().position));
   assert.ok(replica.pose().quaternion.equals(drive.pose().quaternion));
   const at=replica.pose().position.clone();
   run(drive,1,5);
   assert.ok(at.equals(replica.pose().position));
   assert.ok(!at.equals(drive.pose().position));
 }finally{replica.dispose();replica.line.dispose();}
}));
test('reverse through start cannot finish a lap, and steering does not pull toward the line',()=>session('mc-1929',d=>{
 run(d,2,110);assert.equal(d.snapshot().gear,-1);
 assert.ok(d.distance>d.track.length-12);
 run(d,1,105);
 assert.ok(d.distance<50);assert.equal(d.history.length,0);
 assert.equal(d.dynamics.steer,0);
 assert.equal(d.lap,2);
}));
test('a valid manual finish has three sectors, keeps the player in control and never teaches the automatic driver',()=>session('be-1925',d=>{
 const saved:string[]=[];
 Object.assign(globalThis,{localStorage:{setItem:(key:string)=>saved.push(key)}});
 const goTo=(s:number)=>{
   const station=s-.03;
   d.distance=station-d.track.layout.grid.s;
   d.race.manualDistance=d.distance;
   d.player.reset();d.vehicle.motion.reset(d.track.pose(station));
   d.speed=12;
   for(const t of Object.values(d.dynamics.tyres))t.omega=d.speed/t.radius;
   run(d,1,5);
 };
 try{
   for(const gate of [...d.track.profile.splits,d.track.length+d.track.layout.grid.s])goTo(gate);
   assert.equal(d.history.length,1);
   assert.equal(d.history[0].length,3);
   assert.equal(d.status,'complete');assert.equal(d.snapshot().timingRows.length,1);
   assert.deepEqual(saved,[]);
 }finally{Reflect.deleteProperty(globalThis,'localStorage');}
}));
test('manual movement is identical across presentation rates',()=>{
 const results:number[][]=[];
 for(const hz of [30,60,120])session('be-1925',d=>{
   d.player.mask=1;
   for(let i=0;i<hz;i++)d.tick(1/hz);
   d.player.mask=9;
   for(let i=0;i<hz/2;i++)d.tick(1/hz);
   results.push([...d.pose().position.toArray(),d.speed,d.dynamics.steer,d.dynamics.yawRate]);
 });
 for(const row of results.slice(1))assert.deepEqual(row,results[0]);
});

test('WASM manifold and swept fallback agree on impact time, side and wall type',async()=>{
 const {installContactSolver}=await import('../../src/tracks/VehicleSweep');
 const {init,Cuboid}=await import('@dimforge/rapier3d-compat');
 await init();
 const q=new Quaternion(),origin=new Vector3();
 const strike=(kind:number)=>{
   const walls=new TrackBarriers();
   walls.install(new Float32Array([.4,0,3,4,0,3,.07,1]),new Uint8Array([kind]));
   const hit=walls.sweep(origin,q,0,1)!;
   const d=new LateralDynamics();
   resolveImpact(hit,d,15,0,1);
   assert.ok(d.yawRate>0 && Number.isFinite(d.yawRate));
   return hit;
 };
 const concrete=strike(0);
 installContactSolver(Cuboid);
 const rubber=strike(2);
 assert.equal(concrete.time,rubber.time);
 assert.ok(rubber.restitution<concrete.restitution);
 assert.ok(rubber.friction>strike(1).friction);
});

test('keyboard taps build progressively, unwind first and never snap to opposite lock',()=>session('be-1925',d=>{
 const drive=d.player,step=1/120;
 const press=(mask:number,n:number,speed:number)=>{
   drive.mask=mask;
   let steering=0;
   for(let i=0;i<n;i++)steering=drive.command(step,speed,0,d.dynamics).steer;
   return steering;
 };
 for(const speed of [0,30,80]){
   drive.reset();
   const tap=press(4,12,speed),half=press(4,42,speed),lock=press(4,96,speed);
   assert.ok(tap>0 && tap<.13*lock && Math.abs(half-4.5*tap)<1e-8);
   assert.ok(press(8,12,speed)>0);
   assert.ok(press(8,48,speed)<0);
   assert.equal(press(12,48,speed),0);
   assert.equal(press(0,1,speed),0);
 }
 drive.reset();run(d,4,6);
 assert.ok(d.dynamics.steer>0 && d.dynamics.steer<.05);
 run(d,0,30);assert.ok(Math.abs(d.dynamics.steer)<.002);
}));
