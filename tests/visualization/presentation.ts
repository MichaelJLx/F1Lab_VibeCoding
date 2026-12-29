import catalog from '../../src/tracks/generated/circuit-summaries.json';
import {circuitBuildings} from '../../src/scene/environment/CircuitBuildings';
import {boardLocations} from '../../src/tracks/BrakingBoards';
import {CircuitTrack} from '../../src/tracks/CircuitTrack';
import {landscapeRoute} from '../../src/scene/environment/Landscape';
import {build as buildLandscape} from '../../src/scene/environment/landscape.worker';
import {HelmetMount} from '../../src/scene/camera/HelmetMount';
import {CarMotion} from '../../src/scene/vehicle/CarMotion';
import {FrameBudget} from '../../src/scene/FrameBudget';
import {CameraOptics} from '../../src/scene/camera/CameraOptics';
import {CameraMotion} from '../../src/scene/camera/CameraMotion';
import cameraRig from '../../vehicles/rb22/rig/cameras.json';
import assert from 'node:assert/strict';
import test from 'node:test';
import * as T from 'three';
import {RearLight,type RearLightState} from '../../src/scene/vehicle/RearLight';
import {Inspector,defaultView} from '../../src/scene/Inspector';
import {CircuitSession} from '../../src/app/CircuitSession';
import {circuitData} from '../../src/tracks/CircuitRegistry';
import {energyWindow,Gearbox} from '../../src/simulation/vehicle/Gearbox';
import {HelmetLook,helmetLookLimits} from '../../src/scene/camera/HelmetLook';

test('chassis, steering and wheel phase interpolate at the same time across uneven frames',()=>{
 const session=new CircuitSession(circuitData('be-1925'),undefined,false);
 try{
   const car=session.cruise,motion=new CarMotion(),h=1/240;
   car.lap=2;car.distance=1750;car.status='running';car.speed=70;
   car.dynamics.steer=.02;
   for(const t of Object.values(car.dynamics.tyres)){
     t.omega=car.speed/t.radius;t.angle=2*Math.PI-.1;
   }
   const initial=car.pose();
   let time=h*1.5;
   car.tick(time,undefined,motion.capture);
   const frame=motion.sample(car),current=car.pose();
   assert.ok(frame.position.distanceTo(initial.position.lerp(current.position,.5))<1e-8);
   assert.ok(frame.quaternion.angleTo(initial.quaternion.slerp(current.quaternion,.5))<1e-6);
   assert.ok(Math.abs(frame.steer-(.02+car.dynamics.steer)/2)<1e-10);
   const phase=car.dynamics.tyres.FL.angle;
   assert.ok(phase>0 && phase<1);
   assert.ok(Math.abs(Math.cos(frame.spin.FL)-Math.cos((phase-.1)/2))<1e-9);
   for(const dt of [0,h*.1,1/144,1/60,1/30,1/120]){
     car.tick(dt,undefined,motion.capture);time+=dt;
     assert.ok(Math.abs(motion.sample(car).time-(time-h))<1e-10);
   }
   const frozen=frame.position.clone();
   car.toggle();car.tick(.1,undefined,motion.capture);
   assert.ok(frozen.distanceTo(motion.sample(car).position)<1e-9);
   car.toggle();car.tick(.01,undefined,motion.capture);
   assert.ok(Math.abs(motion.sample(car).time-(time+.01-h))<1e-10);
   car.reset();
   assert.equal(motion.sample(car).time,0);
   assert.ok(frame.position.distanceTo(car.pose().position)<1e-9);
 }finally{session.dispose();}
});

test('render budget absorbs isolated misses, handles repeated stalls and recovers gradually',()=>{
 const budget=new FrameBudget();
 const tick=(dt:number)=>budget.update(dt,true,.7);
 tick(.25);tick(1/30);
 assert.equal(budget.quality,1);
 for(let i=0;i<120;i++)tick(1/60);
 assert.equal(budget.quality,1);
 for(let i=0;i<60;i++)tick(i%6===0?1/30:1/60);
 assert.equal(budget.quality,.9);
 for(let i=0;i<360;i++)tick(1/30);
 assert.equal(budget.quality,.7);
 for(let i=0;i<15*60;i++)tick(1/60);
 assert.equal(budget.quality,.7);
 for(let i=0;i<2*60;i++)tick(1/60);
 assert.ok(Math.abs(budget.quality-.8)<1e-8);
});

test('dynamic resolution copies only the rendered region and restores the full viewport for optics',()=>{
 const optics=new CameraOptics(),camera=new T.PerspectiveCamera();
 const full=new T.Vector4(0,0,1440,700),rect=full.clone();
 let copied=0,painted=0;
 const renderer={
   getDrawingBufferSize:(size:T.Vector2)=>size.set(2160,1050),
   getPixelRatio:()=>1.5,
   getViewport:(v:T.Vector4)=>v.copy(rect),
   setViewport:(x:T.Vector4|number,y:number,w:number,h:number)=>
     typeof x==='number'?rect.set(x,y,w,h):rect.copy(x),
   copyFramebufferToTexture:(texture:T.FramebufferTexture)=>{
     copied++;
     assert.equal(texture.image.width,Math.round(rect.z*1.5));
     assert.equal(texture.image.height,Math.round(rect.w*1.5));
   },
   render:()=>{painted++;assert.ok(rect.equals(full));}
 } as unknown as T.WebGLRenderer;
 try{
   for(const scale of [1,.9,.8,.625,1]){
     optics.beginFrame(renderer,scale);
     assert.equal(Math.round(rect.z*1.5),Math.round(scale*2160));
     optics.render(renderer,camera,new T.Vector3(0,1,0),'follow');
   }
   assert.equal(copied,5);assert.equal(painted,5);
 }finally{optics.dispose();}
});

test('camera exposure is frame-rate independent and stops on cuts, resets and pauses',()=>{
 const motion=new CameraMotion(),camera=new T.PerspectiveCamera();
 for(const hz of [30,60,120]){
   camera.position.setScalar(0);camera.quaternion.identity();
   motion.update(camera,'helmet',0,75);
   assert.equal(motion.enabled.value,false);
   camera.position.z=-75/hz;
   motion.update(camera,'helmet',1/hz,75);
   assert.ok(motion.enabled.value);
   assert.ok(Math.abs(motion.translation.z+75/64)<1e-6);
 }
 const high=motion.streakLimit.value;
 camera.position.z-=.3;
 motion.update(camera,'helmet',.025,20);
 assert.ok(motion.streakLimit.value<high);
 motion.update(camera,'helmet',.025,0);
 assert.equal(motion.enabled.value,false);
 assert.equal(motion.streakLimit.value,0);
 assert.equal(motion.translation.lengthSq(),0);
 motion.update(camera,'trackside',.04,60);
 assert.equal(motion.enabled.value,false);
 camera.rotateY(.01);
 motion.update(camera,'trackside',.06,60);
 assert.ok(motion.enabled.value && motion.rotation.y>0);
 camera.position.x+=200;
 motion.update(camera,'trackside',.08,60);
 assert.equal(motion.enabled.value,false);
 motion.bindWorld(new T.Group());
 motion.update(camera,'trackside',.1,60);
 assert.equal(motion.enabled.value,false);
});

test('road restores opaque double-sided shading on every underbody exit',()=>{
 const track=new CircuitTrack(circuitData('be-1925'),false);
 try{
   const road=track.road.material as T.MeshStandardMaterial;
   track.setUnderbodyView(false);
   for(const under of [true,false,true,false]){
     const version=road.version;
     track.setUnderbodyView(under);
     track.setUnderbodyView(under);
     assert.equal(road.version,version+1);
     assert.equal(road.side,T.DoubleSide);
     assert.equal(road.forceSinglePass,true);
     assert.equal(road.transparent,under);
     assert.equal(road.depthWrite,!under);
     assert.equal(road.opacity,under ? .08 : 1);
     assert.equal(track.curbs.visible,!under);
     assert.equal(track.markings.visible,!under);
   }
 }finally{track.dispose();}
});

test('helmet stays at the current chassis eye across motion, suspension and resets before rendering',()=>{
 const car=new T.Group(),body=new T.Group(),mount=new HelmetMount(),camera=new T.PerspectiveCamera();
 car.scale.setScalar(1.25);car.add(body);body.add(mount);
 car.updateMatrixWorld(true);
 for(const distance of [0,1.6,4.4,480,2110,0]){
   car.position.set(distance,12,1.5*distance);car.rotation.y=distance*.03;
   body.position.y=.28+.02*Math.sin(distance);
   body.rotation.set(.03,-.01,.04);
   mount.sync(camera,{pitch:.14,yaw:-.45},.02,.003,.009);
   const eye=new T.Vector3().fromArray(cameraRig.eye.position).add(new T.Vector3(0,.003,.009));
   assert.ok(body.worldToLocal(camera.position.clone()).distanceTo(eye)<1e-8);
   const q=body.getWorldQuaternion(new T.Quaternion()).multiply(mount.quaternion);
   assert.ok(camera.quaternion.angleTo(q)<1e-6);
   assert.equal(camera.scale.x,1);
 }
});

test('helmet look bounds include automatic corner gaze and tighten pitch at full head rotation',()=>{
 const look=new HelmetLook();
 for(const direction of [-1,1]){
   look.reset();look.drag(direction*10000,direction*10000,800);
   const pose=look.update(10,-direction*.2,-direction*.4);
   assert.ok(Math.abs(pose.yaw)<=helmetLookLimits.yaw);
   assert.ok(pose.pitch<=helmetLookLimits.up*.75+1e-10);
   assert.ok(pose.pitch>=-helmetLookLimits.down*.75-1e-10);
   look.drag(-direction*20,0,800);
   assert.ok(Math.abs(look.update(1,0,0).yaw)<helmetLookLimits.yaw,'reversing at the stop responds immediately without accumulated overshoot');
 }
});
test('helmet drag smoothing is frame-rate independent and recenter/reset do not retain old gaze',()=>{
 const a=new HelmetLook(),b=new HelmetLook();a.drag(210,-80,900);b.drag(210,-80,900);
 for(let i=0;i<30;i++)a.update(1/30,0,0);
 for(let i=0;i<144;i++)b.update(1/144,0,0);
 assert.ok(Math.abs(a.pose.yaw-b.pose.yaw)<1e-10);assert.ok(Math.abs(a.pose.pitch-b.pose.pitch)<1e-10);
 const before=a.pose.yaw;a.recenter();a.update(.016,0,0);
 assert.ok(Math.abs(a.pose.yaw)<Math.abs(before)&&Math.abs(a.pose.yaw)>0,'recenter is damped');
 a.update(2,0,0);assert.ok(Math.abs(a.pose.yaw)<1e-9);
 b.reset();assert.deepEqual(b.update(0,0,0),{pitch:0,yaw:0});
});
const state=(patch:Partial<RearLightState>={}):RearLightState=>({time:0,running:true,consumption:true,pitLimited:false,speed:40,electricKw:60,energyRatio:.8,deploymentAllowed:true,flying:true,brake:0,throttle:.5,...patch});
test('rear warning priority, exact 2/4 Hz edges and immediate dark state',()=>{
 const lamp=new RearLight(),s=state({pitLimited:true,electricKw:-80,energyRatio:.02});
 assert.equal(lamp.update(s),1);assert.equal(lamp.mode,'pit');
 assert.equal(lamp.update({...s,time:.249}),1);assert.equal(lamp.update({...s,time:.25}),0);assert.equal(lamp.update({...s,time:.5}),1);
 s.pitLimited=false;s.time=.6;assert.equal(lamp.update(s),1);assert.equal(lamp.mode,'recovery');
 assert.equal(lamp.update({...s,time:.724}),1);assert.equal(lamp.update({...s,time:.725}),0);assert.equal(lamp.update({...s,time:.85}),1);
 assert.equal(lamp.update(state({time:.9})),0);assert.equal(lamp.mode,'off');
});
test('low energy warning persists through threshold chatter until safe recovery',()=>{
 const lamp=new RearLight();lamp.update(state({energyRatio:.09}));assert.equal(lamp.mode,'low-energy');
 lamp.update(state({energyRatio:.105,time:.2}));assert.equal(lamp.mode,'low-energy');
 lamp.update(state({energyRatio:.12,time:.3}));assert.equal(lamp.mode,'off');
 lamp.update(state({energyRatio:0,time:.4,deploymentAllowed:false}));assert.equal(lamp.mode,'off');
 lamp.update(state({energyRatio:0,time:.5,consumption:false}));assert.equal(lamp.mode,'demo');
 lamp.update(state({energyRatio:0,time:.6,consumption:false,running:false}));assert.equal(lamp.mode,'demo');
 lamp.update(state({time:.7,running:false}));assert.equal(lamp.intensity,0);
});
test('demo rear lamps keep flashing at rest and paused while energy warnings remain gated',()=>{
 const lamp=new RearLight(),s=state({consumption:false,running:false,speed:0});
 assert.equal(lamp.update(s),1);
 assert.equal(lamp.update({...s,time:.4}),0);
 assert.equal(lamp.update({...s,time:.8}),1);
 assert.equal(lamp.update({...s,time:.9,consumption:true}),0);
 assert.equal(lamp.mode,'off');
 assert.equal(lamp.update({...s,time:1}),1);
});
test('fixed-time pulses do not accumulate render-frame drift or fractional brightness',()=>{
 const a=new RearLight(),b=new RearLight();a.update(state({electricKw:-30}));b.update(state({electricKw:-30}));
 for(let i=1;i<=240;i++){const time=i/240,expected=time%.25<.125?1:0;assert.equal(a.update(state({time,electricKw:-30})),expected);if(i%7===0)assert.equal(b.update(state({time,electricKw:-30})),expected);}
 a.reset();assert.equal(a.intensity,0);assert.equal(a.update(state({time:0,consumption:false})),1);
});
test('energy warning uses accepted power; braking remains a separate visual trigger',()=>{
 const gearbox=new Gearbox(),lamp=new RearLight();gearbox.consumption=true;gearbox.brake=1;
 gearbox.account(50,-3000,1/240,-2000);assert.equal(gearbox.electricKw,0);
 lamp.update(state({electricKw:gearbox.electricKw,energyRatio:1}));assert.equal(lamp.mode,'off');
 gearbox.energy=energyWindow*.8;gearbox.account(50,-3000,1/240,-2000);
 lamp.update(state({time:.1,electricKw:gearbox.electricKw}));assert.equal(lamp.mode,'recovery');
});
test('first-entry and switched-camera resets produce the same car-relative pose',()=>{
 function fixture(previous:string){const inspector=Object.create(Inspector.prototype) as Inspector;const car=new T.Group();car.position.set(50,4,-12);car.rotation.y=.72;Object.assign(inspector,{car,camera:new T.PerspectiveCamera(76,1.6,.02,15000),displayScale:1.25,session:{cruise:{status:'idle'}},controls:{target:new T.Vector3(100,10,200),enableDamping:true,autoRotate:true,update(){}},mode:previous,rotate:true});inspector.camera.position.set(900,400,-100);inspector.resetCamera();return inspector;}
 const first=fixture('follow'),switched=fixture('trackside');
 assert.equal(defaultView,'hero');assert.equal(switched.mode,'follow');assert.equal(switched.heroFollow,true);assert.equal(switched.rotate,false);
 assert.deepEqual(first.camera.position,switched.camera.position);assert.deepEqual(first.controls.target,switched.controls.target);assert.equal(switched.camera.fov,42);assert.equal(switched.targetPos,undefined);
});
test('simulation clock pauses and resets; pit limiter excludes a flying lap beside the pits',()=>{
 const session=new CircuitSession(circuitData('cn-2004'),undefined,false),car=session.cruise;
 try{car.status='running';car.tick(1/60);assert.equal(car.simulationTime,1/60);car.status='paused';car.tick(.2);assert.equal(car.simulationTime,1/60);
 car.distance=0;car.lap=1;assert.equal(car.pitLimiterActive,true);
 car.lap=2;assert.equal(car.pitLimiterActive,false);car.reset();assert.equal(car.simulationTime,0);
 }finally{session.dispose();}
});

test('out, in and invalid laps flash mirror and rear lamps in phase, including recovery at rest',()=>{
 for(const consumption of [true,false]){
  const lamp=new RearLight();
  const transit=state({consumption,flying:false,deploymentAllowed:false,speed:0,electricKw:-80});
  for(const time of [0,.1,.25,.49,.5,.75]){
   lamp.update({...transit,time});
   assert.equal(lamp.mode,'transit');assert.equal(lamp.frontIntensity,lamp.intensity);
   assert.equal(lamp.intensity,time%.5<.25?1:0);
  }
  lamp.update({...transit,time:.8,pitLimited:true});
  assert.equal(lamp.mode,'pit');assert.equal(lamp.intensity,0);assert.equal(lamp.frontIntensity,0);
  lamp.update(state({time:1,consumption}));assert.equal(lamp.frontIntensity,0);
  if(consumption)assert.equal(lamp.intensity,0);
 }
});
test('flying-lap mirrors stay dark during normal driving, coast recovery, braking and energy shortage',()=>{
 const lamp=new RearLight();
 const coast=state({throttle:0,electricKw:-60});
 lamp.update(coast);assert.equal(lamp.mode,'coasting');assert.equal(lamp.intensity,1);
 lamp.update({...coast,time:.25});assert.equal(lamp.intensity,0);assert.equal(lamp.frontIntensity,0);
 const braking={...coast,time:.5,brake:.8};
 lamp.update(braking);assert.equal(lamp.mode,'braking');assert.equal(lamp.intensity,1);
 lamp.update({...braking,time:.625});assert.equal(lamp.intensity,0);assert.equal(lamp.frontIntensity,0);
 lamp.update(state({time:.7}));assert.equal(lamp.intensity,0);assert.equal(lamp.frontIntensity,0);
 lamp.update(state({time:.8,energyRatio:.02}));assert.equal(lamp.mode,'low-energy');assert.equal(lamp.frontIntensity,0);
 lamp.update(state({time:.9,brake:1,energyRatio:1,electricKw:0}));assert.equal(lamp.mode,'braking');assert.equal(lamp.frontIntensity,0);
 lamp.update(state({time:1,throttle:0,electricKw:0}));assert.equal(lamp.mode,'off');
});
test('lamp reset clears both outputs and frozen time cannot drift the flashing phase',()=>{
 const lamp=new RearLight(),s=state({flying:false});
 lamp.update(s);lamp.update({...s,time:.25});
 for(let i=0;i<30;i++){lamp.update({...s,time:.25});assert.equal(lamp.intensity,0);assert.equal(lamp.frontIntensity,0);}
 lamp.reset();assert.equal(lamp.intensity,0);assert.equal(lamp.frontIntensity,0);
 lamp.update({...s,time:0});assert.equal(lamp.intensity,1);assert.equal(lamp.frontIntensity,1);
 lamp.update(state({time:.2,running:false}));assert.equal(lamp.intensity,0);assert.equal(lamp.frontIntensity,0);
});

test('wheel display follows live energy, lap time, delta, tyres and exact rpm at 20 Hz',()=>{
 const fields:string[]=[];
 const ctx={fillRect(){},fillText(text:string){fields.push(text);}};
 const tyres=Object.fromEntries(['FL','FR','RL','RR'].map((k,i)=>[k,{temperature:90+i,pressure:160+i,degradation:.1+i*.01}]));
 const cruise={gearbox:{rpm:10887,index:6,energy:energyWindow*.65,electricKw:-55},speed:70,energyEnabled:true,wearEnabled:true,currentDelta:-.245,aeroZone:1,elapsed:76.234,flying:true,invalidLap:false,status:'running',lastLap:false,timed:true,dynamics:{tyres}};
 const display:any={wheelLCD:{image:{getContext:()=>ctx},needsUpdate:false},wheelRPM:{value:0},lcdTime:-1000,lastLCD:'',cruise};
 const update=(Inspector.prototype as any).updateWheelLCD;
 update.call(display);
 for(const value of ['252','10887','7','ERS 65%','回收','直道模式','-0.24','1:16.2','90°','磨损 10.0%'])assert.ok(fields.includes(value),value);
 assert.equal(display.wheelRPM.value,10887);
 const count=fields.length;cruise.gearbox.rpm=10901;update.call(display);
 assert.equal(fields.length,count,'texture update is throttled');assert.equal(display.wheelRPM.value,10901,'shift LED rpm remains frame responsive');
 display.lcdTime=-1000;cruise.gearbox.electricKw=120;cruise.aeroZone=0;update.call(display);assert.ok(fields.includes('释放'));assert.ok(fields.includes('基础模式'));
 display.lcdTime=-1000;cruise.gearbox.electricKw=0;cruise.wearEnabled=false;cruise.energyEnabled=false;update.call(display);assert.ok(fields.includes('关闭'));assert.ok(fields.includes('ERS 100%'));assert.ok(fields.includes('磨损 0.0%'));
 fields.length=0;display.lcdTime=-1000;
 update.call(display,{speed:0,rpm:5000,gear:0,t:12.4,telemetry:{energy:.4,electricKw:-12,aeroZone:0,delta:.32,tyres:{FL:{temperature:105,pressure:180,wear:8}}}});
 assert.ok(fields.includes('N'));assert.ok(fields.includes('ERS 40%'));assert.ok(fields.includes('0:12.4'));assert.ok(fields.includes('105°'));
});

test('Spa pit exit narrows continuously and the out-lap path turns without a kink',()=>{
 const session=new CircuitSession(circuitData('be-1925'),undefined,false);
 const {track,cruise}=session;
 try{
   const path=(s:number)=>cruise.point(s-track.layout.grid.s);
   // Sample the same path used by the driver and dashed racing line.
   for(let s=335;s<=405;s+=5){
     const a=path(s).sub(path(s-5)).setY(0),b=path(s+5).sub(path(s)).setY(0);
     assert.ok(a.angleTo(b)<.025 && a.cross(b).y<0,`reversal or sharp turn at ${s} m`);
   }
   let previous=Infinity;
   for(let s=325;s<=433;s++){
     const center=track.pit.point(s);
     const right=track.point(s,-1).sub(track.point(s)).normalize();
     for(const d of [-1,1])assert.ok(track.surface.query(center.clone().addScaledVector(right,d)),`wheel at ${s} m`);
     let lo=5,hi=10;
     while(hi-lo>.001){
       const mid=(lo+hi)/2;
       if(track.surface.query(track.point(s,-mid)))lo=mid;else hi=mid;
     }
     assert.ok(lo<=previous+.001,`pit edge turns out at ${s} m`);
     if(s>325)assert.ok(previous-lo<.12,`abrupt narrowing at ${s} m`);
     previous=lo;
   }
   assert.ok(Math.abs(previous-track.width(433,-1))<.01);
 }finally{session.dispose();}
});

test('La Source barriers follow both sides of the hairpin and leave the pit exit clear',()=>{
 const track=new CircuitTrack(circuitData('be-1925'),false);
 const {wall,net,terrain}=buildLandscape(landscapeRoute(track));
 const geometry=new T.BufferGeometry();
 geometry.setAttribute('position',new T.BufferAttribute(wall.positions,3));
 geometry.setIndex(new T.BufferAttribute(wall.indices,1));
 const barrier=new T.Mesh(geometry,new T.MeshBasicMaterial({side:T.DoubleSide}));
 try{
   const bounds=new T.Box3(),ray=new T.Raycaster(),p=new T.Vector3(),q=new T.Vector3(),r=new T.Vector3();
   for(let s=175;s<=301;s++)bounds.expandByPoint(track.point(s));
   bounds.expandByScalar(40);
   for(let s=196;s<=290;s+=2){
     const centre=track.point(s);
     ray.ray.origin.copy(centre);ray.ray.origin.y+=.5;
     for(const side of [-1,1]){
       ray.ray.direction.copy(track.point(s,side)).sub(centre).setY(0).normalize();
       const hit=ray.intersectObject(barrier,false)[0];
       assert.ok(hit && hit.distance>track.width(s,side) && hit.distance<(side<0?14:40),
         `barrier at ${s} m, side ${side}, distance ${hit?.distance}`);
     }
   }
   for(const {indices,positions} of [wall,net]){
     for(let i=0;i<indices.length;i+=3){
       p.fromArray(positions,indices[i]*3);
       if(!bounds.containsPoint(p))continue;
       q.fromArray(positions,indices[i+1]*3);
       for(let j=0;j<=8;j++){
         r.lerpVectors(p,q,j/8);
         assert.equal(track.surface.query(r),undefined,`barrier above road at ${r.toArray()}`);
       }
     }
   }
   // Distant terrain shares its full perimeter with the high-detail patches.
   let area=0;
   for(let i=0;i<terrain.indices.length;i+=3){
     p.fromArray(terrain.positions,terrain.indices[i]*3);
     q.fromArray(terrain.positions,terrain.indices[i+1]*3);
     r.fromArray(terrain.positions,terrain.indices[i+2]*3);
     const projected=q.sub(p).cross(r.sub(p)).y*.5;
     assert.ok(projected>0);area+=projected;
   }
   assert.ok(Math.abs(area-(328*12)**2)<1 && terrain.indices.length/3<110000);
 }finally{geometry.dispose();barrier.material.dispose();track.dispose();}
});

test('Spa uses the measured lap scale and both sides of overlapping kerb zones',()=>{
 const track=new CircuitTrack(circuitData('be-1925'),false);
 try{
   const {nodes,kerbs}=track.layout;
   const length=nodes.reduce((total,p,i)=>{
     const q=nodes[(i+1)%nodes.length];
     return total+Math.hypot(q.x-p.x,q.y-p.y,q.z-p.z);
   },0);
   assert.equal(track.length,7004);
   assert.ok(Math.abs(length-track.length)<.01);
   for(const band of kerbs){
     const s=(band.start+band.end)/2;
     const p=track.point(s,band.side*(track.width(s,band.side)+band.width/2));
     assert.equal(track.surface.query(p)?.material,'kerb');
     assert.ok(track.curbRise(s,p)>0);
   }
   for(const side of [-1,1]){
     assert.ok(track.curbWidth(1020,side)>.7);
     assert.equal(track.surface.query(track.point(1020,side*(track.width(1020,side)+.4)))?.material,'kerb');
   }
   const last=kerbs.find(b=>b.start<6656 && b.end>6656 && b.side===1)!;
   assert.ok(track.curbWidth(last.start+1,1)<track.curbWidth(last.start+11,1));
 }finally{track.dispose();}
});

test('Spa wall and catch fence clear the entire road and pit',()=>{
 const track=new CircuitTrack(circuitData('be-1925'),false);
 try{
   const result=buildLandscape(landscapeRoute(track));
   assert.ok(!('trees' in result));
   // A bank behind the wall used to show through the painted runoff at
   // the Bus Stop. Inspect the topmost rendered face, including scenery.
   const {verge}=result,geometry=new T.BufferGeometry();
   geometry.setAttribute('position',new T.BufferAttribute(verge.positions,3));
   geometry.setIndex(new T.BufferAttribute(verge.indices,1));
   const mesh=new T.Mesh(geometry,new T.MeshBasicMaterial({side:T.DoubleSide}));
   try{
     for(const distance of [26,28,30,32,34,36]){
       const origin=track.point(6595,-distance);origin.y+=3;
       const ray=new T.Raycaster(origin,new T.Vector3(0,-1,0),1.5,4.25);
       assert.ok(ray.intersectObject(mesh,false).length,'open bank at Bus Stop, offset '+distance);
     }
     for(const [s,d] of [[6639,19.7],[6639.5,18.9],[6643.5,14.2],[6644,13.9]]){
       const origin=track.point(s,d);origin.y+=3;
       const ray=new T.Raycaster(origin,new T.Vector3(0,-1,0));
       const face=ray.intersectObject(mesh,false)[0]?.face;
       assert.ok(face && verge.colors[face.a*3]>verge.colors[face.a*3+1],'uncovered painted apron at '+s);
     }
   }finally{geometry.dispose();mesh.material.dispose();}
   const p=new T.Vector3(),q=new T.Vector3(),sample=new T.Vector3();
   for(const {indices,positions} of [result.wall,result.net]){
     for(let i=0;i<indices.length;i+=3){
       p.fromArray(positions,indices[i]*3);
       q.fromArray(positions,indices[i+1]*3);
       for(const t of [0,.25,.5,.75,1]){
         sample.lerpVectors(p,q,t);
         assert.equal(track.surface.query(sample),undefined);
       }
     }
   }
 }finally{track.dispose();}
});

function assertNoCrossings(points:Float32Array,id:string){
 const cross=(a:T.Vector3,b:T.Vector3,c:T.Vector3)=>(b.x-a.x)*(c.z-a.z)-(b.z-a.z)*(c.x-a.x);
 const runs:{a:T.Vector3;b:T.Vector3;min:number;max:number}[]=[];
 for(let i=0;i<points.length;i+=12){
   const a=new T.Vector3().fromArray(points,i),b=new T.Vector3().fromArray(points,i+6);
   const previous=runs.at(-1);
   if(previous?.b.equals(a)){
     assert.ok(a.clone().sub(previous.a).dot(b.clone().sub(a))>0,id+' reversing fence at '+i/12);
   }
   runs.push({a,b,min:Math.min(a.x,b.x),max:Math.max(a.x,b.x)});
 }
 runs.sort((a,b)=>a.min-b.min);
 for(let i=0;i<runs.length;i++){
   const {a,b,max}=runs[i];
   for(let j=i+1;j<runs.length&&runs[j].min<=max;j++){
     const {a:u,b:v}=runs[j];
     if(Math.abs(u.y-a.y)>5)continue;
     assert.ok(cross(a,b,u)*cross(a,b,v)>=0||cross(u,v,a)*cross(u,v,b)>=0,id+' crossing fence panels');
   }
 }
}

test('all circuits build finite scenery with clear roads, pit lanes and numbered garages',()=>{
 const ctx={fillRect(){},fillText(){},beginPath(){},moveTo(){},lineTo(){},fill(){}};
 const original=globalThis.document;
 Object.defineProperty(globalThis,'document',{configurable:true,value:{createElement:()=>({getContext:()=>ctx})}});
 try{
   for(const {id} of catalog){
     const track=new CircuitTrack(circuitData(id),false);
     try{
       const landscape=buildLandscape(landscapeRoute(track));
       const {wall,net,verge,terrain,foliage}=landscape;
       assert.ok(!foliage.normals && foliage.indices.length/3<20000,id+' cutout budget');
       assert.ok(foliage.uv.every(u=>u>=0 && u<=1),id+' atlas coordinates');
       assertNoCrossings(net.positions,id);
       for(const batch of [wall,net,verge,terrain,foliage]){
         assert.ok(batch.indices.length>0 && batch.positions.every(Number.isFinite),id);
         assert.ok(batch.indices.every(i=>i<batch.positions.length/3),id);
       }
       const point=new T.Vector3(),a=new T.Vector3(),b=new T.Vector3();
       for(let i=0;i<foliage.positions.length;i+=6){
         assert.equal(track.surface.query(point.fromArray(foliage.positions,i)),undefined,id+' foliage on road');
       }
       const tri=new T.Triangle(a,b,new T.Vector3());
       // A bridge may span the lower deck. It must still leave a clear road beneath.
       for(const {indices,positions} of [verge,terrain,wall]){
         for(let i=0;i<indices.length;i+=3){
           tri.a.fromArray(positions,indices[i]*3);
           tri.b.fromArray(positions,indices[i+1]*3);
           tri.c.fromArray(positions,indices[i+2]*3);
           if(tri.getArea()<1e-5)continue;
           tri.getMidpoint(point);
           const y=track.surface.heightAt(point);
           if(y!==undefined)assert.ok(point.y<=y+.003 || point.y>=y+4.95,id+' blocked road');
         }
       }
       const segment=new T.Line3(a,b);
       const signs=boardLocations(track).map(({base,forward,width,station})=>{
         const side=new T.Vector3(forward.z,0,-forward.x);
         if(id==='az-2016' && ((station>2165 && station<2505)||(station>4718 && station<5058)))
           assert.ok(base.clone().sub(track.point(station)).dot(side)<0,'sign in Baku shared median');
         return [-.5,0,.5].map(k=>base.clone().addScaledVector(side,k*width));
       });
       for(let i=0;i<net.positions.length;i+=12){
         a.fromArray(net.positions,i);b.fromArray(net.positions,i+6);
         for(const t of [0,.25,.5,.75]){
           point.lerpVectors(a,b,t);
           const hit=track.surface.query(point);
           if(hit)assert.ok(Math.abs(hit.height-point.y)>=4,id+' fence on asphalt or kerb');
         }
         for(const samples of signs){
           if(samples[1].distanceToSquared(a)>225)continue;
           for(const v of samples){
             segment.closestPointToPoint(v,true,point);
             assert.ok(point.distanceTo(v)>.55,id+' fence clips sign');
           }
         }
       }
       const structures=circuitBuildings(track);
       track.group.add(structures);
       assert.ok(structures.getObjectByName('Garage fronts'),id);
       if(track.layout.trackside.stands.length)assert.ok(structures.getObjectByName('Grandstand seating'),id);
       assert.ok(landscape.shoulders.size>0 && landscape.barriers.length%8===0,id);
       track.barriers.install(landscape.barriers);
       track.surface.installShoulders(verge,landscape.shoulders);
       for(let s=0;s<track.length;s++)for(const side of [-1,1]){
         // Sample between the integer road stations, just outside the
         // mesh rather than the spline. A curved chord can leave a sliver.
         const lip=track.roadEdge(s+.33,side);
         const direction=lip.clone().sub(track.roadEdge(s+.33,-side)).normalize();
         lip.addScaledVector(direction,.04);
         const edge=track.surface.contact(lip);
         assert.ok(edge && (edge.material!=='shoulder'||Math.abs(edge.height-lip.y)<.07),
           id+' discontinuous road edge at '+s+' side '+side);
         const d=track.width(s,side)+track.curbWidth(s,side)+.3;
         const p=track.point(s,d*side),hit=track.surface.contact(p);
         assert.ok(hit && (hit.material!=='shoulder'||Math.abs(hit.height-p.y)<.15),
           id+' missing or raised shoulder at '+s+' side '+side);
       }
       for(const {kind,station,label,base,forward} of boardLocations(track)){
         if(kind!=='pit')continue;
         const lateral=new T.Vector3(forward.z,0,-forward.x);
         if(id==='sa-2021' && label==='80')
           assert.ok(base.clone().sub(track.pit.point(station)).dot(lateral)>0,'Jeddah limiter behind wall');
       }
       const pit=track.pit;
       for(let s=pit.entry+1;s<pit.exit;s++){
         const center=pit.lanePoint(s);
         const forward=pit.lanePoint(s+1).sub(pit.lanePoint(s-1)).setY(0).normalize();
         const rotation=new T.Quaternion().setFromUnitVectors(new T.Vector3(0,0,1),forward);
         assert.ok(!track.barriers.touches(center,rotation),id+' wall blocks pit at '+s);
         const hit=track.surface.query(center);
         assert.ok(hit && Math.abs(hit.height-center.y)<.18,id+' pit height at '+s);
       }
       for(let s=0;s<track.length;s++){
         const {position,quaternion}=track.pose(s);
         assert.ok(!track.barriers.touches(position,quaternion),id+' blocked centreline at '+s);
       }
       if(id==='az-2016'){
         // The two carriageways are at different heights. The high apron
         // must not overhang the lower one, even with a shared barrier.
         const geometry=new T.BufferGeometry();
         geometry.setAttribute('position',new T.BufferAttribute(verge.positions,3));
         geometry.setIndex(new T.BufferAttribute(verge.indices,1));
         const mesh=new T.Mesh(geometry,new T.MeshBasicMaterial({side:T.DoubleSide}));
         try{
           for(const [s,reach] of [[2300,.3],[4900,.3],[5065,1.3],[4708,2.4]]){
             const p=track.pose(s,track.width(s,1)+.3);
             const car=track.pose(s,track.width(s,1)+reach);
             assert.ok(track.barriers.touches(car.position,car.quaternion),'median unreachable at '+s);
             const ray=new T.Raycaster(p.position.clone().add(new T.Vector3(0,3,0)),new T.Vector3(0,-1,0));
             const hit=ray.intersectObject(mesh,false)[0];
             assert.ok(hit && Math.abs(hit.distance-3)<.15,'Baku apron overlap at '+s);
           }
         }finally{geometry.dispose();mesh.material.dispose();}
       }
       if(id==='mc-1929'){
         const skyline=structures.getObjectByName('Background facades') as T.Mesh;
         assert.ok(skyline && skyline.geometry.getAttribute('uv').count>0);
         assert.ok(landscape.barriers.length>0);
       }
       if(id==='be-1925'){
         // The paved shoulder must reach beyond the former triangular grass overlay.
         for(let s=410;s<=550;s+=2){
           const p=track.point(s,-track.width(s,-1)-.45);
           const hit=track.surface.contact(p);
           assert.ok(hit && hit.grip>.9 && Math.abs(hit.height-p.y)<.05,'Spa apron at '+s);
         }
         const p=track.point(530,-9.1);
         assert.equal(track.surface.query(p),undefined);
         assert.ok(track.surface.contact(p)!.grip<.8,'grass outside the apron');
         p.y+=5;
         assert.equal(track.surface.contact(p),undefined);
       }
       if(id==='mc-1929'||id==='jp-1962'){
         const geometry=new T.BufferGeometry();
         geometry.setAttribute('position',new T.BufferAttribute(verge.positions,3));
         geometry.setIndex(new T.BufferAttribute(verge.indices,1));
         const surface=new T.Mesh(geometry,new T.MeshBasicMaterial({side:T.DoubleSide}));
         const up=new T.Raycaster(new T.Vector3(),new T.Vector3(0,1,0),.18,4.9);
         try{
           // Pit bank above Monaco T16 and the sides of Suzuka's underpass.
           for(const s of id==='mc-1929'?[2730,2745,2770,2790]:[2520,2530,2540,2554]){
             const side=id==='mc-1929'?-1:1;
             up.ray.origin.copy(track.point(s,side*(track.width(s,side)+.65)));
             assert.equal(up.intersectObject(surface,false).length,0,id+' earth above shoulder at '+s);
           }
         }finally{geometry.dispose();surface.material.dispose();}
       }
       const numbers=structures.children.find(o=>o instanceof T.Mesh && o.material.map && !(o instanceof T.InstancedMesh)) as T.Mesh;
       assert.equal(numbers.geometry.getAttribute('position').count,6*track.layout.trackside.garage.labels.length,id+' clipped garage');
       const uv=numbers.geometry.getAttribute('uv');
       for(let i=0;i<uv.count;i++)assert.ok(uv.getY(i)>=0 && uv.getY(i)<=1,id);
     }finally{track.dispose();}
   }
 }finally{
   if(original===undefined)Reflect.deleteProperty(globalThis,'document');
   else Object.defineProperty(globalThis,'document',{configurable:true,value:original});
 }
});

test('raycasts hit both aggregate beds and the paved lane at the Red Bull Ring',()=>{
 const track=new CircuitTrack(circuitData('at-1969'),false);
 const {verge}=buildLandscape(landscapeRoute(track));
 const geometry=new T.BufferGeometry();
 geometry.setAttribute('position',new T.BufferAttribute(verge.positions,3));
 geometry.setIndex(new T.BufferAttribute(verge.indices,1));
 const mesh=new T.Mesh(geometry,new T.MeshBasicMaterial({side:T.DoubleSide}));
 const ray=new T.Raycaster();
 ray.ray.direction.set(0,-1,0);
 try{
   for(const turn of [9,10]){
     const s=track.profile.turns[turn-1]+40;
     const rows=track.layout.trackside.left.sections;
     const [,,apron,grass,gravel,,,start,end]=rows[Math.round(s*(rows.length-1)/track.length)];
     assert.ok(start!==undefined&&end!==undefined);
     const colour=(d:number)=>{
       ray.ray.origin.copy(track.point(s,d));ray.ray.origin.y+=3;
       const hit=ray.intersectObject(mesh,false)[0];
       assert.ok(hit?.face,'missing ground at '+d);
       const i=hit.face.a*3;
       return Array.from(verge.colors.slice(i,i+3));
     };
     const inside=colour((start+end)/2);
     assert.deepEqual(inside,colour((grass+gravel)/2));
     assert.notDeepEqual(inside,colour((end+apron)/2));
   }
 }finally{geometry.dispose();mesh.material.dispose();track.dispose();}
});

test('Montreal close exit walls remain visible at the modelled offsets',()=>{
 const track=new CircuitTrack(circuitData('ca-1978'),false);
 const {wall}=buildLandscape(landscapeRoute(track));
 const geometry=new T.BufferGeometry();
 geometry.setAttribute('position',new T.BufferAttribute(wall.positions,3));
 geometry.setIndex(new T.BufferAttribute(wall.indices,1));
 const mesh=new T.Mesh(geometry,new T.MeshBasicMaterial({side:T.DoubleSide}));
 const ray=new T.Raycaster();
 try{
   for(const turn of [4,8,14]){
     const s=track.profile.turns[turn-1]+30,side=turn===8?1:-1;
     const edge=track.point(s,side*track.width(s,side));
     ray.ray.direction.copy(edge).sub(track.point(s)).setY(0).normalize();
     ray.ray.origin.copy(edge);ray.ray.origin.y+=.5;
     const hit=ray.intersectObject(mesh,false)[0];
     assert.ok(hit&&Math.abs(hit.distance-1.8)<.15,'T'+turn+' exit wall '+hit?.distance);
   }
 }finally{geometry.dispose();mesh.material.dispose();track.dispose();}
});
