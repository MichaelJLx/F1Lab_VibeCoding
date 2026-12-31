import assert from 'node:assert/strict';
import test from 'node:test';
import {SkidSparks} from '../../src/scene/effects/SkidSparks';
import {Vector3} from 'three';
import {createSearch} from '../../src/simulation/runtime/Planning';
import {Cruise} from '../../src/simulation/driving/Cruise';
import {DriverMemory} from '../../src/simulation/driving/DriverMemory';
import {CircuitTrack} from '../../src/tracks/CircuitTrack';
import {circuitData} from '../../src/tracks/CircuitRegistry';
const circuit=circuitData('be-1925');
import {RacingLine} from '../../src/simulation/driving/RacingLine';
import {Gearbox} from '../../src/simulation/vehicle/Gearbox';
const stored=new Map<string,string>();
Object.assign(globalThis,{localStorage:{getItem:(key:string)=>stored.get(key)??null,setItem:(key:string,value:string)=>stored.set(key,value)},
 document:{createElement:()=>({getContext:()=>({fillRect(){},fillText(){},beginPath(){},arc(){},stroke(){},strokeRect(){}})})}});
const track=new CircuitTrack(circuit);
function driver(){stored.clear();const car=new Cruise(track,new RacingLine(track));car.lapCount=3;car.lap=2;return car;}

test('different T4/T5 strategies join without a false steering reversal on Kemmel',()=>{
 const car=driver();
 for(const pair of [[1,0],[0,1],[.25,.85]]){
   const weights=Array(19).fill(0);weights[3]=pair[0];weights[4]=pair[1];car.setPath(weights);
   let peak=0,jump=0,previous=0;
   for(let s=1680;s<=1720;s++){
     const k=car.curvature(s-circuit.grid.s);
     peak=Math.max(peak,Math.abs(k));if(s>1680)jump=Math.max(jump,Math.abs(k-previous));previous=k;
   }
   assert.ok(peak<.0004,`false chicane curvature ${peak}`);
   assert.ok(jump<.00004,`curvature discontinuity ${jump}`);
 }
});

test('old controller learning cannot impose stale braking limits; history survives',()=>{
 stored.clear();const laps=[{date:1,sectors:[29,46,30]}];
 stored.set(circuit.driving.memoryKey,JSON.stringify({laps,corners:Array.from({length:19},()=>({time:8,line:1,pickup:.5,caution:1})),slides:[{station:1700,speed:30,safeSpeed:28}]}));
 const memory=new DriverMemory(circuit.driving.memoryKey,circuit.driving.turns.length,circuit.driving.groups.length);
 assert.deepEqual(memory.laps,laps);assert.equal(memory.slides.length,0);
 assert.ok(memory.corners.every(c=>c.caution===0 && c.line===0));
 memory.recordSlide(2330,45);
 assert.deepEqual(new DriverMemory(circuit.driving.memoryKey,circuit.driving.turns.length,circuit.driving.groups.length).slides,memory.slides,'current confirmed learning survives reload');
});

test('brief yaw transients do not poison next-lap speeds; sustained incidents still do',()=>{
 const car=driver();car.distance=2330-circuit.grid.s;car.speed=45;
 for(let frame=0;frame<20;frame++){
   for(let i=0;i<12;i++)car.plan.learning.observeIncident('oversteer',1/240);
   car.plan.learning.observeIncident(undefined,1/240);
 }
 assert.equal(car.plan.learning.memory.slides.length,0,'separate 50 ms transients must not accumulate');
 for(let i=0;i<60;i++)car.plan.learning.observeIncident('oversteer',1/240);
 assert.equal(car.plan.learning.memory.slides.length,1);
 assert.ok(Math.abs(car.plan.learning.memory.slides[0].station-2330)<1e-8);
 assert.ok(car.plan.learning.memory.slides[0].safeSpeed<45);
 car.reset();assert.equal(car.plan.learning.incident,undefined);
});

test('cruise or reduced pace cannot write a low-speed racing constraint',()=>{
 const car=driver();car.speed=20;car.distance=1700-circuit.grid.s;
 for(const limited of [true,false]){
   car.limitKmh=limited?60:Infinity;car.pace=limited?1:.94;
   for(let i=0;i<240;i++)car.plan.learning.observeIncident('oversteer',1/240);
 }
 assert.equal(car.plan.learning.memory.slides.length,0);
});

test('line visibility is independent scene visibility and leave driving bit-for-bit identical',()=>{
 const a=driver(),b=driver();
 for(const car of [a,b]){
   car.planWorker={postMessage(){}} as unknown as Worker;
   car.setPath(Array(19).fill(0));car.buildSpeedPlan();car.showPlan();
   car.distance=1600-circuit.grid.s;car.speed=70;car.status='running';
   for(const tyre of Object.values(car.dynamics.tyres))tyre.omega=70/tyre.radius;
 }
 for(let i=0;i<120;i++){
   a.line.setVisible(i%2===0);b.line.setVisible(false);
   a.tick(1/60);b.tick(1/60);
 }
 assert.deepEqual(a.snapshot(),b.snapshot());
 assert.deepEqual(a.speedPlan,b.speedPlan);assert.equal(a.distance,b.distance);
 const visible:unknown[]=[];b.line.group.traverseVisible(o=>visible.push(o));
 assert.ok(!visible.includes(b.line.mesh));
});

test('selected paths sit above the rendered road and have usable buffers',()=>{
 const car=driver();car.showPlan();
 const g=car.line.mesh.geometry,p=g.getAttribute('position');
 assert.ok(p.count>100 && g.getAttribute('color').count===p.count);
 for(let i=0;i<p.count;i+=29){
   const point=car.line.mesh.position.clone().fromBufferAttribute(p,i),road=track.getSurfaceHeightAt(point);
   if(road!==undefined)assert.ok(Math.abs(point.y-road-.03)<.0001,`wrong surface clearance at vertex ${i}`);
 }

});

function runningAt(car:Cruise,s:number,speed=40){
 car.planWorker={postMessage(){}} as unknown as Worker;
 car.distance=s-circuit.grid.s;car.speed=speed;car.status='running';car.accumulator=0;
 car.dynamics.reset();for(const tyre of Object.values(car.dynamics.tyres))tyre.omega=speed/tyre.radius;
 car.setPath(Array(19).fill(0));car.buildSpeedPlan();
}

test('Spa opens at the final SLM board before the first timed lap and holds through the line without early ERS',()=>{
 const car=driver(),zone=track.profile.zones.find(z=>z.start>z.end)!;
 car.lap=1;
 runningAt(car,zone.start-12,53);
 let opened=false;
 for(let i=0;i<1200 && car.lap===1;i++){
   const previous=car.s;
   car.tick(1/240);
   if(previous<zone.start)assert.equal(car.wingTravel,0);
   else{
     if(!opened)assert.ok(previous-zone.start<.4);
     assert.equal(car.aeroZone,1);
     opened=true;
   }
   assert.ok(car.gearbox.electricKw<=0);
 }
 assert.ok(opened && car.lap===2 && car.wingTravel===1);
});

test('Kemmel activation stays locked on out, in and invalid laps, including unlimited battery',()=>{
 for(const consumption of [false,true])for(const phase of ['out','in','invalid','flying']){
   const car=driver();car.energyEnabled=consumption;
   car.lap=phase==='out'?1:phase==='in'?5:2;car.invalidLap=phase==='invalid';
   // Cross the real activation line, rather than injecting a wing mode.
   runningAt(car,1180,60);car.gearbox.energy=2e6;
   let deployed=false,opened=false;
   for(let i=0;i<100;i++){car.tick(1/60);deployed ||= car.gearbox.electricKw>1;opened ||= car.wingTravel>0;}
   if(phase==='flying'){assert.ok(deployed);assert.ok(opened);}
   else{assert.equal(deployed,false,phase);assert.equal(opened,false,phase);assert.equal(car.aeroZone,0);}
 }
});

test('four wheels outside trigger recovery without refilling resources or counting an invalid lap',()=>{
 const car=driver();car.lap=2;car.lapCount=1;car.energyEnabled=true;car.wearEnabled=true;
 runningAt(car,1700);car.gearbox.energy=2e6;car.dynamics.tyres.FL.degradation=.25;car.dynamics.tyres.FL.temperature=105;car.dynamics.tyres.FL.wear[3]=.004;
 car.elapsed=30;car.splits=[29];car.dynamics.offset=30;
 const travelled=car.travelled;car.tick(1/60);
 assert.ok(car.invalidLap && car.recovering);assert.equal(car.elapsed,0);assert.deepEqual(car.splits,[]);
 assert.equal(car.snapshot().validLaps,0);assert.equal(car.snapshot().timingRows?.length,0);
 assert.equal(car.travelled,travelled,'relocation is not driven distance');
 const resetPosition=car.pose().position,centre=track.point(car.s);
 assert.ok(Math.hypot(resetPosition.x-centre.x,resetPosition.z-centre.z)<1e-6,'reset on centreline');
 assert.ok(Math.abs(resetPosition.y-track.getSurfaceHeightAt(resetPosition,false)!)<1e-6,'supported by rendered road');
 assert.equal(car.dynamics.offset,0);assert.equal(car.dynamics.headingError,0);
 assert.equal(car.gearbox.energy,2e6);assert.equal(car.dynamics.tyres.FL.degradation,.25);
 assert.equal(car.dynamics.tyres.FL.temperature,105);assert.equal(car.dynamics.tyres.FL.wear[3],0);
 car.tick(.7);for(let i=0;i<120;i++)car.tick(1/60);
 assert.ok(car.speed>0 && car.speed<25 && car.invalidLap && !car.recovering);
 assert.equal(car.gearbox.electricKw,0);assert.equal(car.wingTravel,0);
 for(let i=0;i<1200 && car.s<1840;i++){car.tick(1/60);assert.equal(car.recovering,false,'rejoin must not cause another recovery');}
 assert.ok(car.s>=1840,'smoothly rejoined the selected route');
 // Finish the invalid attempt; the next attempt must still be flying lap 1.
 car.race.rejoin=undefined;runningAt(car,circuit.grid.s+track.length-.1,25);
 for(let i=0;i<5&&car.invalidLap;i++)car.tick(1/60);
 assert.equal(car.invalidLap,false);assert.equal(car.lap,2);assert.equal(car.history.length,0);
 assert.equal(car.snapshot().validLaps,0);assert.equal(car.snapshot().lap,1);
 // A subsequent valid completion is accepted and only then starts the in-lap.
 runningAt(car,circuit.grid.s+track.length-.1,25);car.elapsed=105;car.splits=[29,75];
 car.tick(1/60);
 assert.equal(car.history.length,1);assert.equal(car.lastLap,true);assert.equal(car.snapshot().validLaps,1);
 assert.equal(car.gearbox.deploymentAllowed,false);assert.equal(car.wingTravel,0);assert.equal(car.gearbox.electricKw,0);
});

test('deployment lock still permits physical braking recovery',()=>{
 const gearbox=new Gearbox();gearbox.consumption=true;gearbox.deploymentAllowed=false;gearbox.energy=2e6;
 gearbox.update(1/60,60);gearbox.brake=.8;gearbox.account(60,-12000,1/60,-5000);
 assert.ok(gearbox.electricKw<0 && gearbox.energy>2e6);
 const charged=gearbox.energy;gearbox.brake=0;gearbox.throttle=1;
 gearbox.account(60,gearbox.update(1/60,60),1/60);
 assert.equal(gearbox.energy,charged);assert.equal(gearbox.electricKw,0);
});

test('invalidating a lap discards stale worker results and plans a replacement valid lap',()=>{
 const car=driver();let request:any;
 car.planWorker={postMessage(message:any){request=message;}} as unknown as Worker;
 car.queue.stageNextLap();const stale=request;
 assert.equal(stale.request.lap,3);
 car.kernel.incidents.invalidate();
 car.planWorker.onmessage!({data:{generation:stale.generation,plan:{lap:3}}} as MessageEvent);
 assert.equal(car.queue.pendingPlan,undefined,'stale plan cannot be adopted after invalidation');
 car.queue.stageNextLap();assert.equal(request.request.lap,2,'retry the same effective flying-lap number');
 assert.notEqual(request.generation,stale.generation);
 const out=driver();out.lap=1;out.invalidLap=true;
 out.planWorker={postMessage(message:any){request=message;}} as unknown as Worker;
 out.queue.stageNextLap();assert.equal(request.request.lap,2,'an invalid out-lap still prepares the first flying lap');
});

test('inside tyres on asphalt or kerb do not trigger recovery',()=>{
 const car=driver();runningAt(car,1700);
 const center=car.racePath.getPoint(track.wrap(car.s)/track.length).sub(track.point(car.s));
 const side=track.point(car.s,1).sub(track.point(car.s)).normalize();
 car.dynamics.offset=track.width(car.s,1)-center.dot(side);
 assert.equal(car.state.road.outsideRoad(car.pose()),false,'inside pair still supported');
 car.dynamics.offset+=3;assert.equal(car.state.road.outsideRoad(car.pose()),true);
});

test('Spa distinguishes a legal straddle, a supported track-limit breach and a full excursion',()=>{
 const car=driver();
 for(const [s,side] of [[230,-1],[2195,1]]){
   const pose=(d:number)=>track.pose(s,side*(track.width(s,side)+d));
   assert.ok(track.curbWidth(s,side)>.8);
   assert.equal(car.state.road.outsideRoad(pose(.25),true),false);
   assert.equal(car.state.road.outsideRoad(pose(1.13),true),true);
   assert.equal(car.state.road.outsideRoad(pose(1.13)),false);
   assert.equal(car.state.road.outsideRoad(pose(2.2)),true);
 }
 runningAt(car,2195);
 car.kernel.pose=()=>track.pose(2195,track.width(2195,1)+1.13);
 car.tick(1/240);
 assert.ok(car.invalidLap && !car.recovering);
 assert.equal(car.history.length,0);
});

test('a pit-area recovery stays on the main road without snapping back across the divider',()=>{
 const car=driver();car.lap=1;runningAt(car,100);car.dynamics.offset=40;car.tick(1/60);
 assert.ok(car.recovering);
 const end=car.race.rejoin!.end;
 assert.ok(car.point(end-.01).distanceTo(car.point(end+.01))<.05);
 const expected=car.racePath.getPoint(track.wrap(circuit.grid.s+end)/track.length);
 assert.ok(car.point(end).distanceTo(expected)<1e-6);
});

test('skid sampling cannot change the driver, four suspension corners, ERS or tyres',()=>{
 const a=driver(),b=driver(),sparks=new SkidSparks(1.25);
 for(const car of [a,b]){
   car.planWorker={postMessage(){}} as unknown as Worker;
   car.buildSpeedPlan();car.distance=1600-circuit.grid.s;car.speed=70;car.status='running';
   for(const key of ['FL','FR','RL','RR'] as const){
     car.contactCenters[key]=new Vector3((key[1]==='L'?1:-1)*(key[0]==='F' ? .771 : .733),0,key[0]==='F'?1.693:-1.693);
     const tyre=car.dynamics.tyres[key];tyre.omega=70/tyre.radius;
   }
 }
 let observations=0;
 for(let i=0;i<60;i++){
   a.tick(1/60,(pose,h)=>{observations++;sparks.sample(a,pose,h);});
   b.tick(1/60);
 }
 assert.equal(observations,240);
 assert.deepEqual(a.snapshot(),b.snapshot());
 assert.deepEqual(a.dynamics.suspension,b.dynamics.suspension);
 assert.deepEqual(a.dynamics.tyres,b.dynamics.tyres);
 assert.equal(a.distance,b.distance);
});

test('out, flying and in laps adopt prepared plans without resampling the road on the line',()=>{
 const car=driver(),line=new RacingLine(track,false),planner=createSearch(track,line);
 // Only step across the seam. Skip the search, retain the planner, message
 // copy, surface sampling and live timer used during a real handoff.
 car.lapCount=2;
 planner.nextPath=()=>planner.plan.route.setPath(planner.plan.route.weights);
 planner.compareCorners=function*(){};

 let message:any;
 car.planWorker={postMessage(m:unknown){message=structuredClone(m);},terminate(){}} as unknown as Worker;
 car.plan.route.setPath=()=>assert.fail('rebuilt path at the line');
 car.plan.profile.buildSpeedPlan=()=>assert.fail('rebuilt unchanged speed plan at the line');
 (car.line as any).samplePositions=()=>assert.fail('sampled display mesh on the main thread');
 try{
   for(const lap of [1,2,3]){
     car.lap=lap;car.status='running';car.distance=track.length-.05;
     car.elapsed=lap===1?0:90;car.splits=lap===1?[]:[30,60];
     car.speed=40;car.accumulator=0;
     car.dynamics.reset();
     for(const tyre of Object.values(car.dynamics.tyres))tyre.omega=car.speed/tyre.radius;
     car.queue.stageNextLap();
     const plan=planner.planLap(message.request);
     assert.ok(plan.display);
     car.planWorker.onmessage!({data:{generation:message.generation,plan:structuredClone(plan)}} as MessageEvent);
     car.tick(1/60);
     assert.equal(car.lap,lap+1);
     assert.equal(car.history.length,lap-1);
     assert.ok(car.distance>0 && car.distance<1 && car.elapsed<.02);
     if(lap>1){
       const untilLine=car.history.at(-1)![2]-90;
       assert.ok(untilLine>0 && untilLine<1/240);
       if(car.flying)assert.ok(Math.abs(untilLine+car.elapsed-1/60)<1e-9);
     }
     assert.deepEqual(car.line.mesh.geometry.getAttribute('position').array,plan.display);
     assert.deepEqual(car.speedPlan,plan.speed);
   }
 }finally{car.dispose();car.line.dispose();planner.plan.route.dispose();line.dispose();}
});

test('refreshing tyre wear on prepared curvature matches a full plan',()=>{
 const car=driver();
 try{
   car.wearEnabled=true;
   car.buildSpeedPlan();
   car.dynamics.tyres.FL.degradation=.3;
   car.buildSpeedPlan(true);
   const refreshed=car.speedPlan.slice();
   car.buildSpeedPlan();
   assert.deepEqual(car.speedPlan,refreshed);
 }finally{car.dispose();car.line.dispose();}
});

test('attack, steady and cruise control use distinct demands on the same Kemmel straight',()=>{
 const run=(limit:number,pace:number,speed:number)=>{
   const car=driver();car.limitKmh=limit;car.pace=pace;car.energyEnabled=true;
   runningAt(car,1300,speed);
   let peak=0;
   for(let i=0;i<180;i++){
     car.tick(1/60);peak=Math.max(peak,car.gearbox.electricKw);
   }
   return {peak,speed:car.speed*3.6,energy:car.gearbox.energy};
 };
 const attack=run(Infinity,1,60),steady=run(Infinity,.94,60);
 assert.ok(attack.speed>steady.speed && attack.peak>steady.peak && steady.peak>0);
 assert.ok(steady.energy>attack.energy);
 for(const limit of [60,120]){
   const cruise=run(limit,1,limit/3.6-4);
   assert.ok(Math.abs(cruise.speed-limit)<.3);
   assert.equal(cruise.peak,0);
 }
});
