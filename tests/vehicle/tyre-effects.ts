import assert from 'node:assert/strict';
import test from 'node:test';
import {Tyre} from '../../src/simulation/vehicle/Tyre';
import {nominalGap} from '../../src/simulation/vehicle/AeroPlatform';
import {Suspension} from '../../src/simulation/vehicle/Suspension';
import {TyreSmoke} from '../../src/scene/effects/TyreSmoke';
import {SkidSparks} from '../../src/scene/effects/SkidSparks';
import * as T from 'three';

test('lockup stores exact rubber phase and damage rotates with the contact patch',()=>{
 const tyre=new Tyre(.35);tyre.angle=1.234567;
 for(let i=0;i<240;i++)tyre.step(1/240,40,-16000,5000,3500);
 assert.ok(tyre.locked);assert.equal(tyre.flatSpots[0].phase,1.234567);
 assert.ok(tyre.depthAt(1.234567)>.0001);assert.equal(tyre.depthAt(1.234567+Math.PI),0);
 assert.ok(tyre.smokePower>0);assert.equal(tyre.degradation,0,'flat spots do not require normal tyre wear');
 tyre.clearFlatSpots();assert.equal(tyre.depthAt(1.234567),0);assert.ok(tyre.wear.every(x=>x===0));
});
test('ordinary rolling stays smoke-free; severe lateral sliding produces friction smoke',()=>{
 const tyre=new Tyre(.35);tyre.omega=40/.35;tyre.lateralForce=4000;tyre.lateralSlip=.07;
 tyre.step(1/240,40,0,5000,3500);assert.equal(tyre.smokePower,0);
 tyre.lateralSlip=.4;tyre.step(1/240,40,0,5000,3500);assert.ok(tyre.smokePower>0);
 tyre.lateralSlip=0;tyre.step(1/240,40,0,5000,3500);assert.equal(tyre.smokePower,0);
});
test('independent bump and flat-spot runout move their own hubs; heavy braking loads the front',()=>{
 const s=new Suspension(800,1.75,1.636);s.ground.FL=.025;
 for(let i=0;i<50;i++)s.step(1/1200,0,0,0,0);
 assert.ok(s.hub.FL>s.hub.FR+.005);
 const smooth=new Suspension(800,1.75,1.636),flat=new Suspension(800,1.75,1.636);
 flat.runout.FL=.004;
 for(let i=0;i<100;i++){smooth.step(1/1200,30,0,0,0);flat.step(1/1200,30,0,0,0);}
 assert.ok(flat.hub.FL<smooth.hub.FL-.0005);
 s.reset();for(let i=0;i<240;i++)s.step(1/240,65,-35,0,0);
 assert.ok(s.loads.FL+s.loads.FR>s.loads.RL+s.loads.RR);
 assert.ok([s.heave,s.pitch,...Object.values(s.loads)].every(Number.isFinite));
});
test('smoke pool stays bounded and sparks require floor contact, then bounce above asphalt',()=>{
 const tyres=Object.fromEntries(['FL','FR','RL','RR'].map(k=>[k,new Tyre(.35)]));
 for(const t of Object.values(tyres))t.smokePower=200000;
 const car=new T.Group(),wheels=Object.fromEntries(Object.keys(tyres).map(k=>{const pivot=new T.Group();pivot.position.y=.35;car.add(pivot);return [k,{pivot,radius:.35}];}));
 const cruise={status:'running',recovering:false,dynamics:{tyres},speed:60,track:{getSurfaceHeightAt:()=>0},gearbox:{brake:1}} as any;
 const smoke=new TyreSmoke(1);for(let i=0;i<180;i++)smoke.update(1/60,cruise,wheels,car,1);
 assert.ok((smoke.mesh.geometry as T.InstancedBufferGeometry).instanceCount>0);assert.ok((smoke.mesh.geometry as T.InstancedBufferGeometry).instanceCount<=256);
 const sparks=new SkidSparks(1),chassis=new T.Group();chassis.position.y=.6;
 for(let i=0;i<60;i++)sparks.update(1/60,cruise,chassis,1,false);assert.equal(sparks.trails.visible,false);
 chassis.position.y=.20;for(let i=0;i<12;i++)sparks.update(1/60,cruise,chassis,1,false);
 assert.equal(sparks.trails.visible,true);
 const pos=sparks.trails.geometry.getAttribute('position');for(let i=0;i<sparks.trails.geometry.drawRange.count;i+=2)assert.ok(pos.getY(i)>=.0019);
 smoke.clear();sparks.clear();assert.equal(smoke.mesh.visible,false);assert.equal(sparks.trails.visible,false);
});

test('each suspension responds to its own kerb and rebounds, with shared pitch and roll',()=>{
 const keys=['FL','FR','RL','RR'] as const;
 for(const key of keys){
   const s=new Suspension(800,1.75,1.636);
   for(let i=0;i<12;i++){
     for(const k of keys)s.sampleRoad(k,k===key ? .028 : 0,1/240);
     s.step(1/240,0,0,0,0);
   }
   for(const k of keys)if(k!==key){
     assert.equal(s.ground[k],0);
     assert.ok(s.hub[key]>s.hub[k]+.01);
   }
   assert.ok(s.travel[key]>.005);
   assert.ok(s.roll*(key[1]==='L'?1:-1)>0);
   for(let i=0;i<180;i++){s.sampleRoad(key,0,1/240);s.step(1/240,0,0,0,0);}
   assert.ok(Math.abs(s.hub[key])<.0001);
 }
 const s=new Suspension(800,1.75,1.636);
 for(let i=0;i<120;i++)s.step(1/240,70,10,15,0);
 assert.ok(s.pitch<0 && s.roll>0 && s.heave<0);
 assert.ok(s.travel.RR>s.travel.RL && s.travel.FR>s.travel.FL);
});

test('a single shallow skid between frames emits once, leaves dynamics untouched and clears',()=>{
 const sparks=new SkidSparks(1.25),chassis=new T.Group(),s=new Suspension(800,1.75,1.636);
 chassis.position.y=.5;
 const pose={position:new T.Vector3(),quaternion:new T.Quaternion()};
 const cruise={status:'running',recovering:false,speed:85,dynamics:{suspension:s},
   track:{getSurfaceHeightAt:(p:T.Vector3)=>p.x>0 && p.z>1 ? nominalGap.front-.0005 : 0}} as any;
 sparks.sample(cruise,pose,1/240);
 sparks.update(1/60,cruise,chassis,1.25,false);
 assert.equal(sparks.trails.visible,false);
 s.heave=-.001;
 const before=JSON.stringify(s);
 sparks.sample(cruise,pose,1/240);
 assert.equal(JSON.stringify(s),before);
 s.heave=0;
 sparks.sample(cruise,pose,1/240);
 sparks.update(1/60,cruise,chassis,1.25,false);
 assert.ok(sparks.trails.visible);
 for(let i=0;i<35;i++)sparks.update(1/60,cruise,chassis,1.25,false);
 assert.equal(sparks.trails.visible,false);
 cruise.recovering=true;chassis.position.y=.1;
 sparks.update(1/60,cruise,chassis,1.25,false);
 assert.equal(sparks.trails.geometry.drawRange.count,0);
});
