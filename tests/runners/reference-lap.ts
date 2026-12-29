import model from '../../public/vehicles/rb22/manifest.json';
import rig from '../../vehicles/rb22/rig/wheels.json';

import benchmark from '../../circuits/spa/sources/sessions/race-pace/benchmark.json';
import assert from 'node:assert/strict';
import {Box3,InstancedMesh,Matrix4,Ray,Vector3} from 'three';
import {CircuitTrack} from '../../src/tracks/CircuitTrack';
import {circuitData} from '../../src/tracks/CircuitRegistry';
const circuit=circuitData('be-1925');
const raceSpeed={points:circuit.reference!.speed};
const turnStations=circuit.driving.turns;
import {RacingLine} from '../../src/simulation/driving/RacingLine';
import {energyWindow,Gearbox} from '../../src/simulation/vehicle/Gearbox';
import {Tyre} from '../../src/simulation/vehicle/Tyre';
import {nominalGap,platformForces} from '../../src/simulation/vehicle/AeroPlatform';
import {Suspension} from '../../src/simulation/vehicle/Suspension';
import {DriverMemory} from '../../src/simulation/driving/DriverMemory';
import {Cruise} from '../../src/simulation/driving/Cruise';

// Isolate load changes from steering inputs and the map's estimated elevations.
function settled(vertical:number,opening:number){
 const unit=new Suspension(800,1.75,1.636);
 for(let i=0;i<240;i++)unit.step(1/240,60,0,0,0,vertical,opening);
 return unit;
}
const level=settled(0,0),valley=settled(5,0),crest=settled(-5,0),open=settled(0,1);
const total=(unit:Suspension)=>Object.values(unit.loads).reduce((sum,value)=>sum+value,0);
assert.ok(total(valley)>total(level) && total(level)>total(crest));
assert.ok(open.drag<level.drag && open.downforce<level.downforce && open.heave>level.heave);
const kerb=new Suspension(800,1.75,1.636);
kerb.ground.FL=.035;
kerb.step(1/240,0,0,0,0);
assert.ok(kerb.hub.FL>0 && kerb.hub.FL<kerb.ground.FL && kerb.hub.FL>kerb.hub.FR);

const neutral=platformForces(65,0,nominalGap.front,nominalGap.rear);
const sliding=platformForces(65,0,nominalGap.front,nominalGap.rear,.08);
assert.ok(sliding.downforce<neutral.downforce && sliding.rearDownforce/neutral.rearDownforce<sliding.frontDownforce/neutral.frontDownforce);
const bottomed=platformForces(65,0,0,0);
assert.ok(bottomed.downforce<neutral.downforce);
const symmetric=new Suspension(800,1.75,1.636);
symmetric.ground.FL=symmetric.ground.FR=.02;
for(let i=0;i<30;i++)symmetric.step(1/240,0,0,0,0);
assert.ok(Math.abs(symmetric.roll)<1e-5 && symmetric.heave>0);

const stored=new Map<string,string>();
Object.defineProperty(globalThis,'localStorage',{configurable:true,value:{
 getItem:(key:string)=>stored.get(key)??null,setItem:(key:string,value:string)=>stored.set(key,value)
}});
// A locked contact heats and wears one tread sector; heat decays but the flat survives.
const slick=new Tyre(.35);slick.wearEnabled=true;slick.omega=40/.35;
for(let i=0;i<120;i++)slick.step(1/240,40,-14000,4200,3200);
// The locked patch can be narrower than one of the 48 display sectors.
const scar=slick.angle,damage=slick.depthAt(scar),hot=Math.max(...slick.heat);
assert.ok(slick.locked && damage>0 && slick.pressure>160);
for(let i=0;i<1200;i++)slick.step(1/240,0,0,4000,2400);
assert.equal(slick.depthAt(scar),damage);assert.ok(Math.max(...slick.heat)<hot*.05);
// Optional consumption must affect both available drive and tyre grip.
const battery=new Gearbox();battery.consumption=true;
for(let i=0;i<1000;i++){const force=battery.update(.1,70);battery.account(70,force,.1,force);}
assert.ok(battery.energy<energyWindow);
const depleted=battery.update(.01,70);battery.consumption=false;
assert.ok(battery.update(.01,70)>=depleted);
battery.account(70,0,.01,0);assert.equal(battery.energy,energyWindow);
const worn=new Tyre(.35);worn.wearEnabled=true;worn.lateralSlip=.05;worn.lateralForce=3500;worn.omega=60/.35;
for(let i=0;i<1000;i++)worn.step(.01,60,0,4000,4000);
assert.ok(worn.degradation>0 && worn.grip<1);
worn.wearEnabled=false;assert.equal(worn.grip,1);
const brakingPlatform=new Suspension(800,1.75,1.636);
for(let i=0;i<240;i++)brakingPlatform.step(1/240,0,-30,0,0);
assert.ok(brakingPlatform.loads.FL>brakingPlatform.loads.RL);
// Only label canvases need a DOM; road geometry and the driving model run normally.
Object.assign(globalThis,{document:{createElement:()=>({getContext:()=>({fillRect(){},fillText(){},beginPath(){},arc(){},stroke(){},strokeRect(){}})})}});
const track=new CircuitTrack(circuit),car=new Cruise(track,new RacingLine(track));
for(const key of ['FL','FR','RL','RR'] as const){
 const hub=new Vector3().fromArray(model.pivots[key]).add(new Vector3().fromArray(rig.wheels[key].center));
 hub.y=0;car.contactCenters[key]=hub;
}
// Check the rendered divider against the full car envelope through pit exit.
const divider=track.markings.getObjectByName('Pit divider')!;
const uprights=divider.children.find(part=>part instanceof InstancedMesh) as InstancedMesh;
const posts=Array.from({length:uprights.count},(_,i)=>{
 const m=new Matrix4();uprights.getMatrixAt(i,m);return new Vector3().setFromMatrixPosition(m);
});
// Include the wall half-thickness and 15 cm of clearance around the wing tips.
const footprint=new Box3(new Vector3(-1.24,-4,-3.09),new Vector3(1.24,4,3.09));
function checkExit(pose:ReturnType<Cruise['pose']>){
 const inverse=pose.quaternion.clone().invert();
 for(let i=1;i<posts.length;i++){
   if(posts[i].distanceToSquared(pose.position)>100)continue;
   const a=posts[i-1].clone().sub(pose.position).applyQuaternion(inverse);
   const b=posts[i].clone().sub(pose.position).applyQuaternion(inverse);
   const dir=b.clone().sub(a),length=dir.length();
   const hit=new Ray(a,dir.normalize()).intersectBox(footprint,new Vector3());
   assert.ok(!footprint.containsPoint(a) && (!hit || hit.distanceTo(a)>length),'pit divider clearance at '+car.s);
 }
 for(const hub of Object.values(car.contactCenters)){
   const contact=hub.clone().applyQuaternion(pose.quaternion).add(pose.position);
   const y=track.getSurfaceHeightAt(contact);
   assert.ok(y!==undefined && Math.abs(y-contact.y)<.08,'wheel support at pit exit '+car.s);
 }
}
// Count wheel reversals after 3° of travel in the opposite direction.
// This includes normal turn-in and unwinding. Bound chatter on each lap
// separately so a clean flying lap cannot mask a poor transit path.
let extreme=0,direction=0,reversals=0;
const changes:number[]=[];
function observeSteering(){
 if(car.speed<=5)return;
 const wheel=car.dynamics.steer*10*180/Math.PI;
 if(direction*(wheel-extreme)>0)extreme=wheel;
 else if(Math.abs(wheel-extreme)>3){
   if(direction)reversals++;
   direction=Math.sign(wheel-extreme);
   extreme=wheel;
 }
}
let t1Kerb=0, crossingBrake=0, lineChange=0;
let previousLine:Vector3[]|undefined;
let kerbSamples=0,trailSamples=0;
const stats=turnStations.map((_,i)=>({turn:i+1,error:0,g:0,kph:0,steer:0,edge:0}));
car.lapCount=99;assert.equal(car.lapCount,44);
car.lapCount=Number(process.env.REFERENCE_LAPS??1);
const pitBox=track.pit.point(circuit.pit.box.station);
pitBox.y=track.getSurfaceHeightAt(pitBox,false)!;
for(let start=0;start<2;start++){
 const parked=car.pose();
 assert.ok(parked.position.distanceTo(pitBox)<1e-6);
 car.toggle();
 assert.ok(car.pose().position.distanceTo(parked.position)<1e-6);
 assert.ok(car.pose().quaternion.angleTo(parked.quaternion)<1e-6);
 car.tick(1/60);
 assert.ok(car.pose().position.distanceTo(parked.position)<.01);
 if(start===0)car.reset();
}
// Interpolate timing gates within a frame on the first flying lap.
function referenceSpeed(s:number){const points=raceSpeed.points,w=track.wrap(s);let lo=0,hi=points.length;while(lo<hi){const mid=(lo+hi)>>1;if(points[mid].s<w)lo=mid+1;else hi=mid;}const a=points[(lo-1+points.length)%points.length],b=points[lo%points.length],span=track.wrap(b.s-a.s),t=span?track.wrap(w-a.s)/span:0;return a.speed+(b.speed-a.speed)*t;}
const gates=[5023,5200,5982,6430,6588,6637,6750,6900];
let gate=0,previousGateTime=0,busEntry=0,busTime=0,busExit=0;
const fastComplex={minimum:Infinity,peakBrake:0};
const peakRearSlip=[0,0];
let kemmelSamples=0,kemmelFullThrottle=0,kemmelBrake=0;
for(let frame=0;frame<18000*(car.lapCount+2) && car.status==='running';frame++){
 const lap=car.lap,station=car.s,time=car.elapsed,prior=car.pose();
 car.tick(1/60);
 if(car.lap!==lap){
   changes.push(reversals);
   extreme=direction=reversals=0;
   const next=car.pose();
   assert.ok(next.position.distanceTo(prior.position)<car.speed/60+.05,'no teleport across timing line');
   assert.ok(next.quaternion.angleTo(prior.quaternion)<.003,'continuous timing line heading');
 }
 observeSteering();
 if(car.timed && car.lap!==lap){
   assert.equal(car.comparisons.length,8);
   car.comparisons.forEach((runs,i)=>{
     assert.ok(runs.length<27 && runs.some(r=>r.valid),'bounded search with a valid group '+i);
     assert.ok(runs.some(r=>r.cut===0) && runs.some(r=>r.cut>.5),'compare track-only and extended corridors');
     if(car.lap===2)console.log('Corner trial',i,runs.map(r=>[r.cut,r.late,+r.time.toFixed(3),+r.exit.toFixed(2),Math.round(r.brake),r.kerb,r.valid].join('/')).join(' '));
   });
 }
 if(car.lap!==lap)assert.equal(car.snapshot().power.energy,1);
 assert.equal(car.invalidLap,false,'normal driving must stay within the road and kerbs');
 const approach=car.lap===1 && car.s>=track.profile.zones[0].start;
 if(!car.flying){
   if(!approach){assert.equal(car.aeroZone,0);assert.equal(car.wingTravel,0);}
   assert.ok(car.gearbox.electricKw<=0,'non-flying laps cannot deploy ERS');
 }
 if(approach && car.s>track.profile.zones[0].start+1)assert.equal(car.aeroZone,1,'Spa out-lap SLM marker');
 if(car.lap===2 && car.s<30)assert.equal(car.wingTravel,1,'the wing stays open across the timing line');
 if(car.lap===1 && car.s>160 && car.s<300)assert.ok(Math.min(car.dynamics.tyres.FR.omega,car.dynamics.tyres.RR.omega)>0);
 if(car.timed && car.s>=0 && car.s<50){
   crossingBrake=Math.max(crossingBrake,car.gearbox.brake);
 }
 if(car.timed && car.s>200 && car.s<280 && car.dynamics.suspension.surfaceGrip.FR<.99)t1Kerb++;
 if(car.timed && car.racePath.points!==previousLine){
   if(previousLine)lineChange=Math.max(lineChange,...previousLine.map((p,i)=>p.distanceTo(car.racePath.points[i])));
   previousLine=car.racePath.points;
 }
 if(car.timed && car.s>=2855 && car.s<=2885 || car.timed && car.s>=3130 && car.s<=3160){
   const d=car.dynamics;
   const rearSlip=Math.abs(Math.atan2(d.vy-1.636*d.yawRate,car.speed))*180/Math.PI;
   const window=car.s<3000?0:1;
   peakRearSlip[window]=Math.max(peakRearSlip[window],rearSlip);
 }
 if(car.timed && car.s>=850 && car.s<1160){fastComplex.minimum=Math.min(fastComplex.minimum,car.speed*3.6);fastComplex.peakBrake=Math.max(fastComplex.peakBrake,car.gearbox.brake);}
 if(car.timed && car.s>=1400 && car.s<1950){
   kemmelSamples++;kemmelBrake=Math.max(kemmelBrake,car.gearbox.brake);
   if(car.gearbox.throttle>=.99)kemmelFullThrottle++;
 }
 if(lap===2 && !car.lastLap && station<gates[gate] && car.s>=gates[gate]){
   const fraction=(gates[gate]-station)/(car.s-station);
   const crossing=time+fraction*(car.elapsed-time);
   console.log('S3 gate',gates[gate], 'interval',gate?(crossing-previousGateTime).toFixed(3):'-',
     'km/h',(car.speed*3.6).toFixed(1),'PER reference',(referenceSpeed(gates[gate])*3.6).toFixed(1));
   if(gates[gate]===6430)busEntry=crossing;
   if(gates[gate]===6900){busTime=crossing-busEntry;busExit=car.speed*3.6;}
   previousGateTime=crossing;gate++;
 }
 const i=turnStations.reduce((nearest,s,j)=>Math.abs(s-car.s)<Math.abs(turnStations[nearest]-car.s)?j:nearest,0);
 const stat=stats[i],offset=Math.abs(car.dynamics.offset);
 stat.error=Math.max(stat.error,offset);
 stat.g=Math.max(stat.g,Math.abs(car.dynamics.ay)/9.81);
 stat.steer=Math.max(stat.steer,Math.abs(car.dynamics.steer)*180/Math.PI);
 if(car.timed && Math.abs(car.s-turnStations[i])<2)stat.kph=car.speed*3.6;
 const road=track.pose(car.s),normal=new Vector3(1,0,0).applyQuaternion(road.quaternion);
 const pose=car.pose();
 if(car.lap===1 && car.s<=490)checkExit(pose);
 for(const [key,local] of Object.entries(car.contactCenters)){
   const point=local.clone().applyQuaternion(pose.quaternion).add(pose.position);
   const section=track.pose(car.s+local.z);
   const left=new Vector3(1,0,0).applyQuaternion(section.quaternion);
   const lateral=point.sub(section.position).dot(left);
   const wheelStation=track.wrap(car.s+local.z);
   const kerbWidth=track.curbWidth(wheelStation,lateral);
   const pitStation=track.pit.routeStation(car.lastLap?car.s-track.length:car.s,!car.lastLap);
   let pitEdge=Infinity;
   if(!car.timed && pitStation>=-415 && pitStation<=488){
     const ps=pitStation+local.z,dir=track.pit!.point(ps+1).sub(track.pit!.point(ps-1)).normalize();
     const pitNormal=new Vector3(dir.z,0,-dir.x).normalize();
     const wheel=local.clone().applyQuaternion(pose.quaternion).add(pose.position);
     pitEdge=Math.abs(wheel.sub(track.pit!.point(ps)).dot(pitNormal))-3.2+.19;
   }
   stat.edge=Math.max(stat.edge,Math.min(pitEdge,Math.abs(lateral)-kerbWidth+(key[0]==='F'?.15:.19)-track.width(car.s+local.z,lateral)));
 }
 if(car.timed && Object.values(car.dynamics.suspension.surfaceGrip).some(g=>g<.99))kerbSamples++;
 if(car.timed && car.gearbox.brake>.025 && Math.abs(car.dynamics.steer)>.025 && Math.abs(car.dynamics.ay)>4)trailSamples++;
 assert.ok(Number.isFinite(car.speed+car.dynamics.offset+car.dynamics.suspension.heave));
}
changes.push(reversals);
console.log('Steering wheel reversals above 3 degrees per lap',changes);
assert.equal(changes.length,car.lapCount+2);
assert.ok(changes.every(n=>n>20 && n<65),'Spa steering oscillation regression');
assert.ok(kemmelBrake<.02,"no phantom braking on Kemmel before the Les Combes braking zone");
assert.ok(kemmelFullThrottle>kemmelSamples*.6,"Kemmel acceleration should use full throttle");
assert.equal(car.history.length,car.lapCount);
console.log('T1 inner kerb frames / timing straight peak brake / line change (m)',t1Kerb,crossingBrake,lineChange);
assert.ok(crossingBrake<.02);
// A converged line may legitimately stay identical across flying laps.

console.log('Eau Rouge–Raidillon',fastComplex);
assert.ok(fastComplex.peakBrake<.15 && fastComplex.minimum>275,'dry flying lap through Eau Rouge–Raidillon');
const fastest=car.history.reduce((best,row)=>row[2]<best[2]?row:best);
console.log('Fastest flying lap',fastest[2].toFixed(3),'sectors',fastest.map((v,i)=>+(v-(fastest[i-1]??0)).toFixed(3)));
assert.ok(fastest[2]<107,'fresh-session Spa attack lap pace regression');
const lapTimes=car.history.map(row=>row[2]);
console.log('Timed laps (s)',lapTimes.map(time=>time.toFixed(3)).join(', '));
if(lapTimes.length>=5){
 const settled=lapTimes.slice(1,5);
 assert.ok(Math.max(...settled)-Math.min(...settled)<1,'repeatable multi-lap pace');
 assert.ok(lapTimes[4]-lapTimes[0]<2,'multi-lap pace regression');
}
console.table(stats.map(r=>Object.fromEntries(Object.entries(r).map(([k,v])=>[k,+v.toFixed(2)]))));
assert.equal(car.status,'complete');assert.equal(car.splits.length,0);
console.log('Last timed lap seconds',car.history.at(-1)![2].toFixed(3));
// Local regression limits, not claimed real-world performance.
assert.ok(stats[17].g<4 && stats[17].error<1.3,'T18 braking or tracking regression');
console.log('Bus Stop 6430–6900 m',busTime.toFixed(3),'s · exit',busExit.toFixed(1),'km/h');
assert.ok(busTime>0 && busTime<22 && busExit>210,'Bus Stop gate time and exit traction');
assert.ok(car.history.every(row=>row.length===3 && row[0]>0 && row[1]>row[0] && row[2]>row[1]));

console.log("Kerb and trail braking samples",kerbSamples,trailSamples);
assert.ok(kerbSamples>0 && trailSamples>0);
assert.ok(stats.every(s=>s.kph>0 && s.g<6 && s.edge<.05),'all 19 corner envelopes');

if(car.history.length>=3){
 const flying=car.history;const mean=flying.reduce((a,r)=>a+r[2],0)/flying.length;
 const sectors=[0,1,2].map(i=>flying.reduce((a,r)=>a+r[i]-(r[i-1]??0),0)/flying.length);
 console.log('Flying mean (excludes start and stop laps)',mean.toFixed(3),'sectors',sectors.map(s=>s.toFixed(3)));
 console.log('Observed delta vs clean race mean (s)',(mean-benchmark.mean).toFixed(3));
}

const restored=new DriverMemory(circuit.driving.memoryKey,circuit.driving.turns.length,circuit.driving.groups.length);
assert.equal(restored.laps.length,Math.min(60,car.lapCount));
assert.ok(restored.corners.some(r=>r.time>0 && r.pickup>0));

console.log('T8 entry / T9 rear slip peaks (degrees)',peakRearSlip.map(x=>x.toFixed(1)));
assert.ok(peakRearSlip.every(peak=>peak<9),'repeatable rear stability through Bruxelles and the following left');
// A clean run need not create a learning penalty; confirmed incidents are covered
// separately in driving.ts. Any recorded limit must still survive a reset.
car.reset();car.toggle();
for(const mark of restored.slides){
 const index=Math.round(track.wrap(mark.station-car.s)/car.planStep)%car.pathLengths.length;
 assert.ok(car.speedPlan[index]<=mark.safeSpeed+.001,'restored slide constrains the next run');
}
