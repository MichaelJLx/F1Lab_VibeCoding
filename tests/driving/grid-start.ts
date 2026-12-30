import assert from 'node:assert/strict';
import test from 'node:test';
import {InstancedMesh,Matrix4,Vector3} from 'three';
import {StartClutch,StartSequence} from '../../src/simulation/driving/StartSequence';
import {Cruise} from '../../src/simulation/driving/Cruise';
import {RacingLine} from '../../src/simulation/driving/RacingLine';
import {CircuitTrack} from '../../src/tracks/CircuitTrack';
import {circuitData} from '../../src/tracks/CircuitRegistry';
import {StartGantry} from '../../src/scene/environment/StartGantry';

test('red groups light one second apart and extinguish together on a rendered frame',()=>{
 for(const [random,delay] of [[0,100],[.5,1800],[1,3500]]){
   const lights=new StartSequence(100,()=>random);
   lights.frame(100);assert.ok(lights.blue);assert.equal(lights.reds,0);
   lights.frame(350);assert.ok(!lights.blue);
   for(let i=0;i<5;i++){
     lights.frame(1100+i*1000);
     assert.equal(lights.reds,i+1);assert.ok(!lights.blue);
   }
   const due=5100+delay;
   lights.frame(due-1);assert.equal(lights.reds,5);
   assert.equal(lights.reaction(due-1),undefined);
   lights.frame(due+8);assert.equal(lights.reds,0);
   assert.equal(lights.reaction(due+5),undefined);
   lights.frame(due+25);assert.equal(lights.reaction(due+231),223);
 }
});
test('clutch release must match the hold and occur after lights out',()=>{
 const clutch=new StartClutch();
 assert.ok(clutch.hold('keyboard',0));
 assert.ok(!clutch.hold('keyboard',1));
 assert.ok(!clutch.hold(2,2));
 assert.equal(clutch.release(2,3),undefined);
 assert.equal(clutch.release('keyboard',3000),'early');
 assert.ok(clutch.hold(5,4000));
 for(let t=5000;t<=9000;t+=1000)clutch.sequence!.frame(t);
 clutch.sequence!.frame(12500);
 assert.equal(clutch.release(5,12680),180);
 assert.equal(clutch.release(5,12690),undefined);
 assert.ok(clutch.hold('keyboard',13000));
 clutch.cancel();
 assert.equal(clutch.release('keyboard',13100),undefined);
});
test('grid launches from rest without the pit limiter and reset returns to the pit',()=>{
 for(const id of ['be-1925','it-1922']){
   const track=new CircuitTrack(circuitData(id),false);
   const gantry=new StartGantry(track);
   gantry.set(5,false);gantry.set(0,false);
   const car=new Cruise(track,new RacingLine(track,false));
   const pit=car.point();
   car.reset(true);
   assert.ok(car.point().distanceTo(track.point(track.layout.grid.s,track.gridOffset()))<.001);
   assert.ok(car.point().distanceTo(pit)>2);
   assert.equal(car.pitLimiterActive,false);
   car.toggle();car.launchFromGrid(-1);car.tick(.1);
   assert.ok(car.awaitingStart);assert.equal(car.speed,0);
   car.launchFromGrid(215);assert.equal(car.elapsed,.215);
   car.launchFromGrid(990);assert.equal(car.elapsed,.215);
   let released=false;
   for(let i=0;i<210;i++){
     car.tick(1/60);
     if(car.speed*3.6<50){
       assert.equal(car.gearbox.deploymentAllowed,false);
       assert.equal(car.gearbox.electricKw,0);
     }else if(car.gearbox.deploymentAllowed)released=true;
   }
   assert.ok(released,'launch lockout ends after reaching 50 km/h');
   assert.ok(car.speed>track.pit.speedLimit/3.6, id+' speed '+car.speed);
   assert.ok(!car.invalidLap);assert.ok(car.distance>30);
   assert.ok(Math.abs(car.elapsed-3.715)<.01);
   car.reset();assert.ok(car.point().distanceTo(pit)<.001);
   assert.equal(car.elapsed,0);assert.equal(car.timed,false);
   car.toggle();car.tick(.2);assert.ok(car.speed>0);
   car.dispose();car.line.dispose();track.dispose();
 }
});

test('all red lenses and their spill face the pole driver and extinguish together',()=>{
 const track=new CircuitTrack(circuitData('be-1925'),false);
 const gantry=new StartGantry(track);
 const lenses=track.markings.getObjectByName('Red LED lenses');
 const spill=track.markings.getObjectByName('Red lens spill');
 assert.ok(lenses instanceof InstancedMesh && spill instanceof InstancedMesh);
 assert.equal(lenses.count,10);
 assert.equal(spill.count,lenses.count);
 track.group.updateMatrixWorld(true);
 const eye=track.point(track.layout.grid.s,track.gridOffset());
 eye.y+=.7;
 gantry.set(3,false);
 assert.ok(spill.visible);
 for(const mesh of [lenses,spill]){
   assert.equal(mesh.material.uniforms.lit.value,3);
   for(let i=0;i<mesh.count;i++){
     assert.equal(mesh.geometry.getAttribute('column').getX(i),i>>1);
     const m=new Matrix4();
     mesh.getMatrixAt(i,m);
     m.premultiply(mesh.matrixWorld);
     const toEye=eye.clone().sub(new Vector3().setFromMatrixPosition(m)).normalize();
     assert.ok(toEye.dot(new Vector3(0,0,-1).transformDirection(m))>.88);
   }
 }
 gantry.set(0,false);
 assert.equal(lenses.material.uniforms.lit.value,0);
 assert.equal(spill.visible,false);
 track.dispose();
});

test('a solid barrier triggers recovery before all tyres leave the road',()=>{
 const track=new CircuitTrack(circuitData('mc-1929'),false);
 const car=new Cruise(track,new RacingLine(track,false));
 try{
   car.toggle();
   const {position,quaternion}=car.pose();
   const end=(x:number)=>new Vector3(x,0,2).applyQuaternion(quaternion).add(position);
   assert.ok(track.surface.query(position));
   track.barriers.add(end(-2),end(2),.15,1);
   car.tick(1/60);
   assert.ok(car.invalidLap && car.recovering);
   assert.equal(car.speed,0);
 }finally{car.dispose();car.line.dispose();track.dispose();}
});

test('Monaco leaves the working lane and returns to garage 5 without an off-track reset',()=>{
 const track=new CircuitTrack(circuitData('mc-1929'),false);
 const car=new Cruise(track,new RacingLine(track,false));
 const {pit}=track,stall=pit.point(track.layout.pit.box.station);
 try{
   for(const out of [true,false]){
     car.reset();
     if(out){
       assert.ok(car.point().distanceTo(stall)<.001);
       assert.ok(Math.abs(car.snapshot().pitStation!-track.layout.pit.box.station)<.001);
     }
     else{
       // Start just before the pit approach. No racing laps or planner trials.
       car.lap=car.lapCount+2;
       car.distance=track.length-track.layout.grid.s+pit.entry-100;
       car.buildSpeedPlan();car.speed=car.plannedSpeed();
       for(const tyre of Object.values(car.dynamics.tyres))tyre.omega=car.speed/tyre.radius;
     }
     car.toggle();
     let limited=false,unlimited=false;
     for(let frame=0;frame<60*42;frame++){
       car.tick(1/60);
       assert.ok(!car.invalidLap && !car.recovering);
       if(car.pitLimiterActive){
         limited=true;assert.ok(car.speed*3.6<=pit.speedLimit);
       }else unlimited=true;
       if(out?car.s>pit.exit:car.status==='complete')break;
     }
     assert.ok(limited && unlimited);
     if(out)assert.ok(car.s>pit.exit && !car.pitLimiterActive);
     else{
       assert.equal(car.status,'complete');
       assert.ok(car.pose().position.distanceTo(stall)<.2);
     }
   }
 }finally{car.dispose();car.line.dispose();track.dispose();}
});
