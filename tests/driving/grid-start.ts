import assert from 'node:assert/strict';
import test from 'node:test';
import {InstancedMesh,Matrix4,Vector3} from 'three';
import {StartSequence} from '../../src/simulation/driving/StartSequence';
import {Cruise} from '../../src/simulation/driving/Cruise';
import {RacingLine} from '../../src/simulation/driving/RacingLine';
import {CircuitTrack} from '../../src/tracks/CircuitTrack';
import {circuitData} from '../../src/tracks/CircuitRegistry';
import {StartGantry} from '../../src/scene/environment/StartGantry';

test('red groups light one second apart and extinguish together on a rendered frame',()=>{
 for(const random of [0,.5,.999]){
   const lights=new StartSequence(100,()=>random);
   lights.frame(100);assert.ok(lights.blue);assert.equal(lights.reds,0);
   lights.frame(350);assert.ok(!lights.blue);
   for(let i=0;i<5;i++){
     lights.frame(5100+i*1000);
     assert.equal(lights.reds,i+1);assert.ok(!lights.blue);
   }
   const due=9100+200+random*2800;
   lights.frame(due-1);assert.equal(lights.reds,5);
   assert.equal(lights.reaction(due-1),undefined);
   lights.frame(due+8);assert.equal(lights.reds,0);
   assert.equal(lights.reaction(due+5),undefined);
   lights.frame(due+25);assert.equal(lights.reaction(due+231),223);
 }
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
   for(let i=0;i<210;i++)car.tick(1/60);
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
