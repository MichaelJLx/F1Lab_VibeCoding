import assert from 'node:assert/strict';
import test from 'node:test';
import {Tyre} from '../../src/simulation/vehicle/Tyre';
import {nominalGap} from '../../src/simulation/vehicle/AeroPlatform';
import {corners,Suspension} from '../../src/simulation/vehicle/Suspension';
import {TyreSmoke,sprayFlux} from '../../src/scene/effects/TyreSmoke';
import {SkidSparks} from '../../src/scene/effects/SkidSparks';
import * as T from 'three';

test('lockup stores exact rubber phase and damage rotates with the contact patch',()=>{
 const tyre=new Tyre(.35);tyre.wearEnabled=true;tyre.angle=1.234567;
 for(let i=0;i<240;i++)tyre.step(1/240,40,-16000,5000,3500);
 assert.ok(tyre.locked);assert.equal(tyre.flatSpots[0].phase,1.234567);
 assert.ok(tyre.depthAt(1.234567)>.0001);assert.equal(tyre.depthAt(1.234567+Math.PI),0);
 assert.ok(tyre.smokePower>0);assert.ok(tyre.degradation>0);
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
test('a short single-wheel kerb at racing speed uses more stroke than chassis motion',()=>{
 const dt=1/240;
 for(const speed of [45,75]){
   const suspension=new Suspension(800,1.75,1.636);
   for(let i=0;i<270;i++)suspension.step(dt,speed,0,0,0);
   const preload=suspension.travel.FL,level=suspension.heave;
   let travel=0,lift=0,extension=0;
   for(let i=0;i<200;i++){
     for(const k of corners)suspension.sampleRoad(k,k==='FL'&&i<10?.028:0,dt,speed);
     suspension.step(dt,speed,0,0,0);
     travel=Math.max(travel,suspension.travel.FL-preload);
     extension=Math.min(extension,suspension.travel.FL-preload);
     lift=Math.max(lift,Math.abs(suspension.heave-level));
     assert.ok(corners.every(k=>suspension.loads[k]>=0&&Math.abs(suspension.travel[k])<.052));
   }
   assert.ok(travel>.017&&travel>1.8*lift&&extension<-.003);
   assert.ok(Math.abs(suspension.travel.FL-preload)<.001);
 }
});
test('loaded rolling tyres pump more spray than a locked wheel, with no spray at rest',()=>{
 const t=new Tyre(.35);
 t.compound='wet';
 const locked=sprayFlux(t,3000,1.15,34);
 assert.ok(locked>0);
 t.omega=34/.35;
 const wet=sprayFlux(t,3000,1.15,34);
 assert.ok(wet>locked);
 assert.ok(wet>sprayFlux(t,3000,.28,34));
 assert.ok(wet>sprayFlux(t,900,1.15,34));
 assert.equal(sprayFlux(t,0,1.15,34),0);
 assert.equal(sprayFlux(t,3000,0,34),0);
 assert.equal(sprayFlux(t,3000,1.15,0),0);
 t.compound='soft';assert.ok(wet>sprayFlux(t,3000,1.15,34));
});
test('smoke and wet spray share a bounded pool, unloaded wheels emit no spray',()=>{
 const tyres=Object.fromEntries(['FL','FR','RL','RR'].map(k=>[k,new Tyre(.35)]));
 for(const t of Object.values(tyres))t.smokePower=200000;
 const car=new T.Group(),wheels=Object.fromEntries(Object.keys(tyres).map(k=>{const pivot=new T.Group();pivot.position.y=.35;car.add(pivot);return [k,{pivot,radius:.35}];}));
 const cruise={status:'running',recovering:false,dynamics:{tyres},speed:60,track:{getSurfaceHeightAt:()=>0},gearbox:{brake:1}} as any;
 const smoke=new TyreSmoke(1);for(let i=0;i<180;i++)smoke.update(1/60,cruise,wheels,car,1);
 assert.ok((smoke.mesh.geometry as T.InstancedBufferGeometry).instanceCount>0);assert.ok((smoke.mesh.geometry as T.InstancedBufferGeometry).instanceCount<=256);
 smoke.clear();assert.equal(smoke.mesh.visible,false);
 cruise.weather={water:1.15};
 const loads={FL:0,FR:0,RL:0,RR:0};
 cruise.dynamics.suspension={loads};
 smoke.update(1/30,cruise,wheels,car,1);
 assert.equal(smoke.mesh.visible,false);
 for(const t of Object.values(tyres))t.smokePower=0;
 loads.FL=3000;
 smoke.update(1/30,cruise,wheels,car,1);
 assert.ok(smoke.mesh.visible);
 cruise.status='idle';
 smoke.update(1/30,cruise,wheels,car,1);
 assert.equal((smoke.mesh.geometry as T.InstancedBufferGeometry).instanceCount,0);
});

test('the rear wake rises with speed and the diffuser needs loaded rear contact patches',()=>{
 function wake(speed:number,rear:boolean){
   const car=new T.Group(),smoke=new TyreSmoke(1.25);
   car.scale.setScalar(1.25);
   const wheels=Object.fromEntries(corners.map(k=>{
     const pivot=new T.Group();
     pivot.position.set(k[1]==='L'?.75:-.75,.35,k[0]==='F'?1.7:-1.7);
     car.add(pivot);return [k,{pivot,radius:.35}];
   }));
   const tyres=Object.fromEntries(corners.map(k=>{
     const t=new Tyre(.35);t.omega=speed/.35;t.compound='wet';return [k,t];
   }));
   const loads={FL:1900,FR:1900,RL:rear?1900:0,RR:rear?1900:0};
   const cruise={speed,status:'running',weather:{water:1.15},track:{getSurfaceHeightAt:()=>0},dynamics:{tyres,suspension:{loads}}} as any;
   const geometry=smoke.mesh.geometry as T.InstancedBufferGeometry,centres=geometry.getAttribute('center');
   for(let i=0;i<90;i++){
     car.position.z+=speed*1.25/60;
     smoke.update(1/60,cruise,wheels,car,1.25,1);
     assert.ok(geometry.instanceCount<=256);
   }
   let floor=false,height=0;
   for(let i=0;i<geometry.instanceCount;i++){
     if(Math.abs(centres.getX(i))<.01)floor=true;
     height=Math.max(height,centres.getY(i));
   }
   assert.equal(floor,rear);
   cruise.status='paused';
   const before=centres.array.slice();
   smoke.update(1/20,cruise,wheels,car,1.25,1);
   assert.deepEqual(centres.array,before);
   geometry.dispose();(smoke.mesh.material as T.Material).dispose();
   return height;
 }
 assert.ok(wake(75,true)>wake(24,true)+.7);
 wake(61,false);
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

function skidFixture(){
 const sparks=new SkidSparks(1.25),s=new Suspension(800,1.75,1.636);
 const pose={position:new T.Vector3(),quaternion:new T.Quaternion()};
 const cruise={status:'running',recovering:false,speed:85,dynamics:{suspension:s},
   track:{getSurfaceHeightAt:(_p:T.Vector3)=>0}} as any;
 const step=(compression=0)=>{
   s.plank.sample(cruise.track,pose,s.heave,s.pitch,s.roll,cruise.speed,0,0);
   s.step(1/240,cruise.speed,0,0,0,compression);
   sparks.sample(cruise,pose,1/240);
 };
 return {s,pose,cruise,sparks,step};
}

test('a single shallow skid between frames emits once, leaves dynamics untouched and clears',()=>{
 const {s,pose,cruise,sparks,step}=skidFixture();
 cruise.track.getSurfaceHeightAt=(p:T.Vector3)=>p.x>0 && p.z>1 ? nominalGap.front-.0005 : 0;
 step();sparks.update(1/60,cruise);
 assert.equal(sparks.trails.visible,false);
 s.heave=-.001;
 s.plank.sample(cruise.track,pose,s.heave,s.pitch,s.roll,cruise.speed,0,0);
 s.step(1/240,cruise.speed,0,0,0);
 assert.ok(s.plank.patches[1].work>0 && s.plank.patches[0].work===0);
 assert.ok(s.rollRate>0);
 const before=JSON.stringify(s);
 sparks.sample(cruise,pose,1/240);
 assert.equal(JSON.stringify(s),before);
 s.reset();step();sparks.update(1/60,cruise);
 assert.ok(sparks.trails.visible);
 for(let i=0;i<35;i++)sparks.update(1/60,cruise);
 assert.equal(sparks.trails.visible,false);
 cruise.recovering=true;
 sparks.update(1/60,cruise);
 assert.equal(sparks.trails.geometry.drawRange.count,0);
});

test('wood supports the chassis but only metal emits, including both middle skids',()=>{
 const {s,cruise,sparks,step}=skidFixture();
 cruise.track.getSurfaceHeightAt=(p:T.Vector3)=>Math.abs(p.z-.6)<.01 ? .055 : 0;
 step();sparks.update(1/60,cruise);
 assert.ok(s.plank.patches.some(p=>!p.metal && p.force>0));
 assert.equal(sparks.trails.visible,false);
 cruise.track.getSurfaceHeightAt=(p:T.Vector3)=>Math.abs(p.z)<.59 ? .055 : 0;
 // Inspect the first physics step. At 85 m/s a fast spark can travel
 // 0.595 m in 1/60 s and clear the 0.59 m ledge before the height check.
 step();sparks.update(1/240,cruise);
 const g=sparks.trails.geometry,pos=g.getAttribute('position');
 assert.ok(g.drawRange.count>=12 && g.drawRange.count<=320*6);
 const xs=[];
 for(let i=0;i<g.drawRange.count/6;i++){
   xs.push(pos.getX(i*4));assert.ok(pos.getY(i*4)>.056);
 }
 assert.ok(Math.min(...xs)<0 && Math.max(...xs)>0);
 sparks.clear();assert.equal(sparks.trails.visible,false);
});

test('raked platform clears a smooth straight, sparks under compression and rebounds',()=>{
 const {s,cruise,sparks,step}=skidFixture();
 cruise.speed=300/3.6;
 assert.ok(s.frontGap>.045 && s.frontGap<s.rearGap);
 for(let i=0;i<=480;i++){cruise.speed=300/3.6*i/480;step();}
 for(let i=0;i<240;i++)step();
 sparks.update(1/60,cruise);
 assert.ok(s.frontGap>.005 && s.frontGap<.015);
 assert.equal(sparks.trails.visible,false);
 for(let i=0;i<36;i++)step(15);
 sparks.update(1/60,cruise);
 assert.ok(sparks.trails.visible);
 for(let i=0;i<240;i++){
   step();if(i%4===3)sparks.update(1/60,cruise);
 }
 assert.ok(s.plank.patches.every(p=>p.gap>0 && p.work===0));
 assert.equal(sparks.trails.visible,false);
});

test('front-only spray crosses the sidepod, drifts with wind and fades independently of lamp power',()=>{
 const run=(windX:number,lamp:number)=>{
   const smoke=new TyreSmoke(1),car=new T.Group(),pivot=new T.Group();
   pivot.position.set(.75,.35,1.75);car.add(pivot);
   const tyre=new Tyre(.35);
   tyre.omega=68/.35;tyre.compound='wet';
   const loads={FL:2800};
   const drive={speed:68,status:'running',weather:{water:1.15,windX,windZ:0},track:{getSurfaceHeightAt:()=>0},
     dynamics:{tyres:{FL:tyre},suspension:{loads}}} as any;
   const geo=smoke.mesh.geometry as T.InstancedBufferGeometry;
   const wheels={FL:{pivot,radius:.35}};
   for(let i=0;i<40;i++){
     car.position.z+=68/60;
     smoke.update(1/60,drive,wheels,car,1,lamp);
   }
   const positions=geo.getAttribute('center'),alpha=geo.getAttribute('alpha');
   const far:number[]=[],opacity:number[]=[];
   for(let i=0;i<geo.instanceCount;i++){
     if(positions.getZ(i)<car.position.z-3)far.push(positions.getX(i));
     opacity.push(alpha.getX(i));
   }
   assert.ok(far.length>5);
   assert.ok(Math.min(...opacity)<.1*Math.max(...opacity));
   loads.FL=0;
   for(let i=0;i<60;i++)smoke.update(1/60,drive,wheels,car,1,lamp);
   assert.equal(geo.instanceCount,0);
   assert.equal(smoke.mesh.visible,false);
   geo.dispose();(smoke.mesh.material as T.Material).dispose();
   return {far,opacity};
 };
 const lit=run(8,2.45),other=run(-8,2.45);
 assert.deepEqual(lit,run(8,0));
 assert.ok(lit.far.every((x,i)=>x>other.far[i]));
});
