import type {TrackSurface} from '../../src/tracks/TrackSurface';
import {BodyWeather} from '../../src/scene/vehicle/BodyWeather';
import {LateralDynamics} from '../../src/simulation/vehicle/LateralDynamics';
import {conditions} from '../../src/simulation/vehicle/Conditions';
import catalog from '../../src/tracks/generated/circuit-summaries.json';
import {circuitBuildings} from '../../src/scene/environment/CircuitBuildings';
import {gantryLead} from '../../src/scene/environment/StartGantry';
import {addTrackBoards,boardLocations} from '../../src/tracks/BrakingBoards';
import {CircuitLight} from '../../src/scene/environment/SpaLight';
import {tileSurface} from '../../src/scene/environment/SurfaceTiles';
import {Scenery,edgePaint} from '../../src/scene/environment/Scenery';
import {bindTrackWear} from '../../src/scene/environment/SpaSurface';
import {TrackShadows} from '../../src/scene/environment/TrackShadows';
import {SurfaceMaterial,wallFinish,vergeFinish} from '../../src/tracks/SurfaceMaterial';
import {CircuitTrack} from '../../src/tracks/CircuitTrack';
import {landscapeRoute} from '../../src/scene/environment/Landscape';
import {build as buildLandscape} from '../../src/scene/environment/landscape.worker';
import {ChaseMount,sceneNear} from '../../src/scene/camera/ChaseMount';
import {HelmetMount} from '../../src/scene/camera/HelmetMount';
import {CarMotion} from '../../src/scene/vehicle/CarMotion';
import {FrameBudget} from '../../src/scene/FrameBudget';
import {broadcastEye} from '../../src/scene/camera/Broadcast';
import {WetBlur} from '../../src/scene/camera/WetBlur';
import {CameraOptics} from '../../src/scene/camera/CameraOptics';
import {RainFrame,LensFrame} from '../../src/scene/effects/RainFrame';
import {Rain} from '../../src/scene/effects/Rain';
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

test('track finishes share the weather clock and leave non-track materials alone',()=>{
 const optics=new CameraOptics(),root=new T.Group();
 const road=new SurfaceMaterial('road'),kerb=new SurfaceMaterial('kerb'),plain=new T.MeshStandardMaterial();
 const mesh=new T.PlaneGeometry();
 const apply=(material:T.Material)=>{
   const program={...T.ShaderLib.standard,uniforms:{} as Record<string,T.IUniform>};
   material.onBeforeCompile(program as any,{} as T.WebGLRenderer);
   return program;
 };
 try{
   root.add(new T.Mesh(mesh,road),new T.Mesh(mesh,plain));
   optics.motion.bindWorld(root,road);
   root.add(new T.Mesh(mesh,kerb));
   const a=apply(road),b=apply(kerb),c=apply(plain);
   assert.notEqual(road.customProgramCacheKey(),kerb.customProgramCacheKey());
   assert.equal(a.uniforms.roadSurface.value,true);
   assert.equal(b.uniforms.roadSurface.value,false);
   assert.equal(a.uniforms.stoneReady.value,false);
   assert.equal(a.uniforms.filmMm,b.uniforms.filmMm);
   assert.ok(!c.uniforms.filmMm);
   const frame=new RainFrame();frame.wind.set(4,-3);
   optics.weather(undefined,.36,.05,frame,true,.28);
   assert.deepEqual(a.uniforms.impactWind.value.toArray(),[4,-3]);
   assert.equal(a.uniforms.filmMm.value,.28);
   assert.equal(a.uniforms.wetSeconds.value,.05);
   assert.equal(a.uniforms.falling.value,.36);
   optics.weather(undefined,1,0,frame,true,1.15);
   assert.equal(a.uniforms.wetSeconds.value,.05);
   assert.equal(b.uniforms.filmMm.value,1.15);
   optics.weather(undefined,1,.1,frame,false,1.15);
   assert.equal(a.uniforms.falling.value,0);
   assert.equal(a.uniforms.filmMm.value,1.15);
   optics.weather(undefined,0,.1,frame);
   assert.equal(b.uniforms.filmMm.value,0);
 }finally{optics.dispose();road.dispose();plain.dispose();kerb.dispose();mesh.dispose();}
});

test('Spa rubber stays continuous across the start line, road, paint and kerbs',()=>{
 const track=new CircuitTrack(circuitData('be-1925'),false);
 const stripe=edgePaint(track);
 track.group.add(stripe);
 try{
   bindTrackWear(track,stripe);
   const road=track.road.geometry.getAttribute('trackLane'),paint=stripe.geometry.getAttribute('trackLane');
   const kerb=track.curbs.geometry.getAttribute('trackLane');
   for(const attr of [road,kerb,paint])assert.ok(attr.array.every(Number.isFinite));
   assert.equal(paint.count,road.count*2);
   let brake=false,straight=false;
   for(let i=0;i<road.count;i++){
     assert.ok(Math.abs(road.getX(i)-paint.getX(2*i))<.06);
     assert.equal(road.getY(i),paint.getY(2*i+1));
     assert.equal(road.getZ(i),paint.getZ(2*i));
     if(road.getY(i)>.7)brake=true;
     if(road.getZ(i)<.25)straight=true;
   }
   assert.ok(brake&&straight);
   assert.equal(road.getZ(0),road.getZ(road.count-2));
   assert.equal(road.getY(0),road.getY(road.count-2));
 }finally{track.dispose();}
});

test('bright pass is restricted to wet lens views, bounded and restores its target',()=>{
 const blur=new WetBlur(),screen=new T.WebGLRenderTarget(4,4),frame=new T.Texture();
 let target=screen,passes=0;
 const renderer={
   getRenderTarget:()=>target,setRenderTarget:(value:T.WebGLRenderTarget)=>{target=value;},
   render:()=>{passes++;}
 } as unknown as T.WebGLRenderer;
 try{
   const size=new T.Vector2(4096,2160);
   blur.render(renderer,frame,size);
   assert.equal(passes,2);
   assert.equal(target,screen);
   blur.render(renderer,frame,size,true);
   assert.equal(passes,4); // The lens pass writes blur and highlights together.
   assert.notEqual(blur.highlights,screen.texture);
   assert.equal(target,screen);
   assert.ok(blur.highlights.image.width<=640&&blur.highlights.image.height<=280);
   assert.ok(blur.highlights.generateMipmaps);
   const highlights=blur.highlights;
   blur.render(renderer,frame,size.set(960,480),true);
   assert.equal(blur.highlights,highlights);
   assert.equal(target,screen);
 }finally{blur.dispose();screen.dispose();frame.dispose();}
});

test('only broadcast tree cards receive the live sight line, including late worker batches',()=>{
 const motion=new CameraMotion(),root=new T.Group(),subject=new T.Group(),light=new CircuitLight(new T.Vector3(0,1,0));
 const geometry=new T.PlaneGeometry(),mat=new T.MeshBasicMaterial(),plain=new T.MeshBasicMaterial();
 const apply=(material:T.Material)=>{
   const program={...T.ShaderLib.basic,uniforms:{} as Record<string,T.IUniform>};
   material.onBeforeCompile(program as any,{} as T.WebGLRenderer);
   return program;
 };
 const background=new T.Mesh(new T.PlaneGeometry(),plain);
 root.add(background);
 try{
   motion.bindWorld(root,undefined,light);
   geometry.setAttribute('footprint',new T.Float32BufferAttribute(new Float32Array(12),3));
   root.add(new T.Mesh(geometry,mat));
   const trees=apply(mat),other=apply(plain);
   assert.ok(!other.uniforms.broadcastCar);
   assert.notEqual(mat.customProgramCacheKey(),plain.customProgramCacheKey());
   const aim=trees.uniforms.broadcastCar.value;
   assert.equal(aim.w,0);
   subject.position.set(-20,3,85);subject.scale.setScalar(1.25);
   light.focus(subject);
   assert.deepEqual(aim.toArray(),[-20,3,85,1.25]);
   light.focus();assert.equal(aim.w,0);
   light.focus(subject);light.reset();assert.equal(aim.w,0);
 }finally{light.dispose();motion.surfaces.dispose();geometry.dispose();mat.dispose();plain.dispose();background.geometry.dispose();}
});

test('circuit lighting retains the vehicle program and clears weather between tracks',()=>{
 const light=new CircuitLight(new T.Vector3(0,1,0)),camera=new T.PerspectiveCamera();
 const group=new T.Group(),shadow=new TrackShadows(),material=new T.MeshStandardMaterial();
 const mesh=new T.Mesh(new T.BoxGeometry(),material);group.add(mesh);
 const compile=material.onBeforeCompile,key=material.customProgramCacheKey();
 let released=0;
 material.addEventListener('dispose',()=>released++);
 light.bindCar(group,shadow);
 assert.notEqual(material.customProgramCacheKey(),key);
 light.update(camera,1.25,.5,0,-4,2);
 assert.deepEqual(light.travel.toArray(),[2,-1]);
 light.update(camera,1.25,0,1,6,-3);
 assert.deepEqual(light.travel.toArray(),[2,-1]);
 assert.equal(light.shieldLight,0);
 light.reset();
 assert.deepEqual(light.travel.toArray(),[0,0]);
 assert.equal(released,0);
 assert.notEqual(material.customProgramCacheKey(),key);
 light.dispose();
 assert.equal(material.onBeforeCompile,compile);
 assert.equal(material.customProgramCacheKey(),key);
 assert.equal(released,1);
 mesh.geometry.dispose();shadow.dispose();
});

test('Spa tree shadows keep solid depth and restore the target on a failed cutout pass',()=>{
 const shadows=new TrackShadows(),camera=new T.PerspectiveCamera(),scene=new T.Scene();
 const crown=new T.Mesh(new T.PlaneGeometry(),new T.MeshBasicMaterial()),map=new T.Texture();
 const renderer={
   shadowMap:{needsUpdate:true},autoClear:true,
   getRenderTarget:()=>null,setRenderTarget:()=>{},
   render:(world:T.Scene,light:T.Camera)=>{
     if(!light.layers.test(crown.layers)){assert.ok(renderer.autoClear);return;}
     assert.equal(renderer.autoClear,false);
     assert.equal((world.overrideMaterial as T.MeshBasicMaterial).map,map);
     assert.equal(world.overrideMaterial?.alphaTest,.44);
     throw Error('cutout');
   }
 };
 const refresh=()=>shadows.update(renderer as unknown as T.WebGLRenderer,scene,camera,new T.Vector3(1,1,0).normalize());
 try{
   shadows.addCrown(crown,map,.44);
   assert.throws(refresh,/cutout/);
   assert.ok(renderer.autoClear&&renderer.shadowMap.needsUpdate);
   assert.equal(scene.overrideMaterial,null);
   shadows.reset();refresh();
 }finally{crown.geometry.dispose();crown.material.dispose();map.dispose();shadows.dispose();}
});

test('track shadows reuse both tiles, refresh after board impacts and restore the moving shadow pass',()=>{
 const shadows=new TrackShadows(),scene=new T.Scene(),camera=new T.PerspectiveCamera();
 const boards=new T.InstancedMesh(new T.BoxGeometry(),new T.MeshStandardMaterial(),1);
 const sun=new T.Vector3(1,2,1).normalize(),main=new T.WebGLRenderTarget(8,8);
 let target=main,draws=0,fail=false;
 const renderer={
   shadowMap:{needsUpdate:true},
   getRenderTarget:()=>target,
   setRenderTarget:(t:T.WebGLRenderTarget)=>{target=t;},
   render:(world:T.Scene,light:T.Camera)=>{
     assert.ok(light.layers.test(boards.layers));
     assert.equal(world.overrideMaterial?.colorWrite,false);
     assert.notEqual(target,main);
     assert.equal(renderer.shadowMap.needsUpdate,false);
     if(fail)throw Error('interrupted');
     draws++;
   }
 };
 const refresh=()=>shadows.update(renderer as unknown as T.WebGLRenderer,scene,camera,sun);
 try{
   shadows.add(boards,true);
   refresh();camera.position.x+=4;refresh();
   assert.equal(draws,2);
   boards.instanceMatrix.needsUpdate=true;refresh();refresh();
   assert.equal(draws,4);
   camera.position.x+=30;refresh();
   assert.equal(draws,5); // only the inner tile
   camera.position.x+=40;refresh();refresh();
   assert.equal(draws,7); // the outer threshold was also crossed
   shadows.reset();fail=true;
   assert.throws(refresh,/interrupted/);
   assert.equal(target,main);
   assert.equal(scene.overrideMaterial,null);
   assert.equal(renderer.shadowMap.needsUpdate,true);
   fail=false;refresh();assert.equal(draws,9);
 }finally{
   boards.dispose();boards.material.dispose();boards.geometry.dispose();main.dispose();shadows.dispose();
 }
});

test('rain follows camera velocity, scales by weather and stops on pause or a cut',()=>{
 const rain=new Rain(1.25),camera=new T.PerspectiveCamera();
 const {material,geometry}=rain.mesh;
 const {velocity,seconds}=material.uniforms;
 try{
   rain.update(camera,'follow',.02,0,1);
   assert.equal(rain.mesh.visible,false);
   rain.update(camera,'follow',.02,.36,1);
   assert.ok(rain.mesh.visible);
   const drizzle=geometry.instanceCount;
   assert.ok(drizzle>0);
   camera.position.z+=1.25;
   rain.update(camera,'follow',.02,1,1,4,-2);
   assert.deepEqual(material.uniforms.wind.value.toArray(),[4,-2]);
   assert.equal(material.uniforms.cockpit.value,false);
   assert.equal(velocity.value.z,50);
   assert.ok(geometry.instanceCount>drizzle);
   const full=geometry.instanceCount,time=seconds.value;
   rain.update(camera,'follow',0,1,.8);
   assert.equal(seconds.value,time);
   assert.equal(geometry.instanceCount,Math.round(full*.8));
   camera.position.z+=1.25;
   rain.update(camera,'helmet',.02,1,1);
   assert.equal(material.uniforms.cockpit.value,true);
   assert.equal(velocity.value.lengthSq(),0);
   rain.update(camera,'helmet',.02,0,1);
   assert.equal(rain.mesh.visible,false);
   camera.position.z+=1.25;
   rain.update(camera,'helmet',.02,1,1);
   assert.equal(velocity.value.lengthSq(),0);
 }finally{geometry.dispose();material.dispose();}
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
test('wet track keeps the warning lights active even while deploying in a flying lap',()=>{
 const lamp=new RearLight();
 assert.equal(lamp.update(state({wet:true})),1);
 assert.equal(lamp.frontIntensity,1);
 assert.equal(lamp.update(state({wet:true,time:.25})),0);
 assert.equal(lamp.update(state({wet:true,time:.5})),1);
 assert.equal(lamp.update(state({time:.55})),0);
});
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
 function fixture(previous:string){const inspector=Object.create(Inspector.prototype) as Inspector;const car=new T.Group();car.position.set(50,4,-12);car.rotation.y=.72;Object.assign(inspector,{car,camera:new T.PerspectiveCamera(76,1.6,.02,15000),displayScale:1.25,session:{cruise:{status:'idle'}},controls:{target:new T.Vector3(100,10,200),enableDamping:true,autoRotate:true,update(){}},mode:previous});inspector.camera.position.set(900,400,-100);inspector.resetCamera();return inspector;}
 const first=fixture('follow'),switched=fixture('trackside');
 assert.equal(defaultView,'hero');assert.equal(switched.mode,'follow');assert.equal(switched.controls.autoRotate,false);
 assert.deepEqual(first.camera.position,switched.camera.position);assert.deepEqual(first.controls.target,switched.controls.target);assert.equal(switched.camera.fov,42);
});
test('chase camera stays docked through cornering, elevation, resets and a user orbit',()=>{
 const car=new T.Group(),camera=new T.PerspectiveCamera(42,1.9),target=new T.Vector3(),scale=1.25;
 const mount=new ChaseMount(false);
 const local=(v:T.Vector3)=>v.clone().sub(car.position).applyQuaternion(car.quaternion.clone().invert()).divideScalar(scale);
 let eye=new T.Vector3(0,2.16,-7.25),aim=new T.Vector3(0,.73,1.55);
 for(let i=0;i<120;i++){
   if(i===40){
     mount.orbit();
     camera.position.x+=2;target.y+=.1;
     eye=local(camera.position);aim=local(target);
   }
   mount.capture(car,camera,target,scale);
   car.position.set(300*Math.sin(i),i*.5,400*Math.cos(i));
   car.rotation.set(.09*Math.sin(i),i*.1,.03*Math.cos(i),'YXZ');
   mount.sync(car,camera,target,scale,false,1/60);
   assert.ok(local(camera.position).distanceTo(eye)<1e-9);
   assert.ok(local(target).distanceTo(aim)<1e-9);
 }
 const grid=new ChaseMount(true);
 grid.sync(car,camera,target,scale,true,0);
 assert.ok(local(target).y>1.1);
 grid.sync(car,camera,target,scale,false,2);
 assert.ok(Math.abs(local(target).y-.73)<.001);
});
test('visor water responds to relative airflow, drains under cover and stops on pause',()=>{
 const optics=new CameraOptics(),car=new T.Group();
 try{
   const state=optics as any;
   const film=state.material.uniforms.film;
   const frame=new RainFrame();
   optics.weather(car,1,1,frame);
   const parked=film.value;assert.ok(parked>0&&parked<.2);
   frame.air.set(-72*Math.sin(.20),0,-72*Math.cos(.20));
   optics.weather(car,1,1,frame);
   assert.ok(film.value>.9);
   assert.equal(state.weatherFrame,frame);
   const wet=film.value;
   optics.weather(car,1,0,frame,false);assert.equal(film.value,wet);
   optics.weather(car,1,.5,frame,false);
   assert.equal(state.incoming,0);assert.ok(film.value>0&&film.value<wet);
   assert.equal(optics.motion.rain.value,1);
   optics.weather(car,0,.1,frame);assert.equal(film.value,0);
 }finally{optics.dispose();}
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

test('exterior cameras keep depth precision while close inspection retains near details',()=>{
 const follow=sceneNear('follow',9,2);
 const step=(distance:number,near:number)=>distance*distance/(near*2**24);
 assert.ok(step(200,follow)<.01);
 assert.ok(sceneNear('trackside',40,4)>=follow);
 assert.equal(sceneNear('follow',1,1),.02);
 assert.equal(sceneNear('follow',8,-1),.02);
 for(const mode of ['helmet','onboard'] as const){
   assert.ok(sceneNear(mode,1,.8)<=.12 && sceneNear(mode,1,.8)>.05);
 }
});

test('braking board print closes the open foam face before impact, when flat and after reset',()=>{
 const track=new CircuitTrack(circuitData('be-1925'),false);
 const original=globalThis.document;
 const ctx={fillRect(){},fillText(){},beginPath(){},arc(){},stroke(){},strokeRect(){}};
 Object.defineProperty(globalThis,'document',{configurable:true,value:{createElement:()=>({getContext:()=>ctx})}});
 try{
   const boards=boardLocations(track);
   addTrackBoards(track);
   const foam=track.signs.children.find(o=>o instanceof T.InstancedMesh) as T.InstancedMesh;
   const normal=foam.geometry.getAttribute('normal');
   assert.ok(foam.geometry.index!.array.every(i=>normal.getZ(i)<.5));
   const matrix=new T.Matrix4(),z=new T.Vector3(0,0,1);
   for(const [i,board] of boards.entries()){
     const face=track.signs.children[i] as T.Mesh;
     const check=()=>{
       foam.getMatrixAt(2*i+1,matrix);
       assert.ok(face.position.distanceTo(new T.Vector3(0,0,.5).applyMatrix4(matrix))<.001);
       assert.ok(z.clone().applyQuaternion(face.quaternion).dot(z.clone().transformDirection(matrix))>.999);
     };
     check();
     if(board.kind!=='brake')continue;
     track.barriers.touches(board.base,new T.Quaternion());
     if(z.clone().applyQuaternion(face.quaternion).y<.99)continue;
     check();track.barriers.restoreMarkers();check();
     assert.ok(z.clone().applyQuaternion(face.quaternion).dot(board.forward)<-.999);
     return;
   }
   assert.fail('no accessible braking board folded');
 }finally{
   track.dispose();
   if(original===undefined)Reflect.deleteProperty(globalThis,'document');
   else Object.defineProperty(globalThis,'document',{configurable:true,value:original});
 }
});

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
       const {grove,shelter}=landscape.woodland;
       assert.ok(grove.positions.length>0 && grove.positions.every(Number.isFinite),id);
       assert.equal(grove.positions.length,grove.colors.length);
       assert.ok(shelter.some(v=>v>0),id);
       for(const batch of [grove,foliage]){
         const p=batch.positions,f=batch.footprint!;
         assert.equal(p.length,f.length);
         for(let j=0;j<p.length;j+=3){
           const start=j-j%12;
           if(f[j]!==f[start]||f[j+1]!==f[start+1]||f[j+2]!==f[start+2]||
              !(Math.hypot(p[j]-f[j],p[j+2]-f[j+1])<=f[j+2]+.001))assert.fail(id+' incomplete tree footprint');
         }
       }
       for(const s of track.layout.driving.cameraStations){
         const eye=broadcastEye(track,s);
         assert.ok(eye.toArray().every(Number.isFinite),id);
         assert.equal(eye,broadcastEye(track,s+track.length));
         assert.ok(eye.y>track.point(s).y+1,id);
       }
       const edge=edgePaint(track);
       track.group.add(edge);
       const path=new T.CatmullRomCurve3(track.layout.nodes.map(({s})=>track.point(s,1)),true);
       bindTrackWear(track,edge,path);
       const attr=track.road.geometry.getAttribute('trackLane');
       for(const mesh of [track.road,track.curbs,edge]){
         const lane=mesh.geometry.getAttribute('trackLane');
         assert.ok(lane.array.every(Number.isFinite),id+' disconnected rubber');
       }
       assert.equal(attr.getW(0),0);
       assert.ok(Number.isInteger(attr.getW(attr.count-1)),id+' groove seam');
       assert.ok(attr.array.some((v,i)=>i%4===1&&v>.4),id+' no braking zone');
       if(!track.layout.reference){
         const offset=2*track.road.geometry.getAttribute('uv').getX(0)-attr.getX(0);
         assert.ok(Math.abs(offset-1)<.03,id+' unregistered tyre path');
       }
       const gaps=verge.edgeDistances!;
       assert.equal(gaps.length,verge.positions.length/3*2,id+' contact shade');
       assert.ok(gaps.every(d=>Number.isFinite(d)&&d>=0),id+' invalid material distance');
       assert.ok(gaps.some((d,i)=>i%2===0&&d<.01),id+' missing wall foot');
       const kerbUV=track.curbs.geometry.getAttribute('uv');
       assert.equal(kerbUV.count,track.curbs.geometry.getAttribute('position').count);
       assert.ok(kerbUV.array.every(Number.isFinite));
       for(const batch of [wall,net,verge]){
         assert.equal(batch.uv.length,batch.positions.length/3*2,id+' texture mapping');
         assert.ok(batch.uv.every(Number.isFinite)&&batch.normals?.every(Number.isFinite),id);
         if(batch===net)continue;
         const types=batch.finish!,ind=batch.indices;
         assert.equal(types.length,batch.positions.length/3,id+' missing surface tag');
         assert.ok(types.every(k=>k<=(batch===wall?wallFinish.cover:vergeFinish.apron)),id);
         for(let i=0;i<ind.length;i+=3){
           const finish=types[ind[i]];
           if(finish!==types[ind[i+1]]||finish!==types[ind[i+2]])assert.fail(id+' mixed material triangle');
         }
       }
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
       const beam=structures.getObjectByName('Gantry beams') as T.Mesh;
       const start=track.layout.grid.s+gantryLead;
       const stations=track.layout.trackside.splitPaddock?[start]:[start,...track.layout.driving.splits];
       const tunnel=track.layout.trackside.tunnel;
       if(id==='mc-1929'){
         assert.ok(tunnel);
         // Cast at eye level between successive columns, in race direction.
         const walls=structures.getObjectByName('Building shells') as T.Mesh;
         for(let s=tunnel[0]+6;s<tunnel[1]-2;s+=12){
           const {position,forward}=track.pose(s);
           const left=new T.Vector3(forward.z,0,-forward.x).normalize();
           position.y+=2;
           const limit=(track.width(s,1)+track.width(s,-1))/2+4;
           const hit=(sign:number)=>new T.Raycaster(position,left.clone().multiplyScalar(sign),0,limit).intersectObject(walls,false);
           assert.ok(hit(-1).length,'missing landward tunnel wall at '+s);
           assert.equal(hit(1).length,0,'closed harbour side at '+s);
         }
       }
       for(const s of stations){
         if(tunnel && s>=tunnel[0] && s<=tunnel[1])continue;
         const {position,forward}=track.pose(s);
         forward.setY(0).normalize();
         position.y+=7;
         const cast=new T.Raycaster(position.addScaledVector(forward,-4),forward,3,3.8);
         const hit=cast.intersectObject(beam,false)[0];
         assert.ok(hit?.uv && Math.abs(hit.uv.y-.5)<.01,id+' unprinted beam facing traffic at '+s);
       }
       // Both triangles of every span must face the same way, including
       // the inner edge of an offset building on a tight turn.
       for(const name of ['Building shells','Garage fronts','Grandstand seating']){
         const part=structures.getObjectByName(name) as T.Mesh;
         if(!part)continue;
         const pos=part.geometry.getAttribute('position'),index=part.geometry.index!;
         const n=new T.Vector3();
         const normal=(i:number,target:T.Vector3)=>{
           tri.a.fromBufferAttribute(pos,index.getX(i));
           tri.b.fromBufferAttribute(pos,index.getX(i+1));
           tri.c.fromBufferAttribute(pos,index.getX(i+2));
           return tri.getNormal(target);
         };
         for(let i=0;i<index.count;i+=6){
           if(!(normal(i,n).dot(normal(i+3,point))>0))assert.fail(id+' folded '+name+' at '+i);
         }
       }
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

test('visor transforms crosswind, cornering loads, yaw and head rotation into the instantaneous eye frame',()=>{
 const frame=new RainFrame(),eye=new LensFrame(),camera=new T.PerspectiveCamera();
 const rotation=new T.Quaternion();
 const motion={vy:1,ay:9.81,acceleration:-4.905,yawRate:.5};
 frame.update(rotation,60,motion,{windX:7,windZ:-2});
 assert.deepEqual(frame.air.toArray(),[6,0,-62]);
 assert.deepEqual(frame.apparent.toArray(),[-1,-1,.5]);
 camera.rotation.y=Math.PI;
 eye.update(frame,camera,true,1/60,true);
 assert.ok(Math.abs(eye.air.x+6-.5*cameraRig.eye.position[2])<1e-7);
 assert.ok(Math.abs(eye.air.z-62)<1e-7);
 assert.equal(eye.spin.lengthSq(),0);
 camera.rotation.y+=.04;
 eye.update(frame,camera,true,.02,false);
 assert.ok(Math.abs(eye.spin.y-2)<1e-6);
 assert.ok(eye.air.x<-7);
 eye.update(frame,camera,true,0,false);
 assert.equal(eye.spin.lengthSq(),0);
 rotation.setFromAxisAngle(new T.Vector3(0,1,0),Math.PI/2);
 frame.update(rotation,60,motion,{windX:7,windZ:-2});
 assert.ok(Math.abs(frame.air.z+53)<1e-7);
 assert.ok(Math.abs(frame.air.x-1)<1e-7);
});

test('rain integrates changing wind and lands on sampled surfaces with bounded queries and no paused drift',()=>{
 const rain=new Rain(1),camera=new T.PerspectiveCamera(),geo=rain.mesh.geometry;
 const u=rain.mesh.material.uniforms;
 let calls=0;
 const surface={query:(p:T.Vector3)=>{calls++;return {height:p.z*.03};}} as TrackSurface;
 try{
   rain.update(camera,'helmet',.05,1,1,3,-4,surface);
   assert.equal(calls,16);
   const a=geo.getAttribute('impact');
   assert.ok(a.getW(0)>u.seconds.value);
   assert.ok(Math.abs(a.getY(0)-a.getZ(0)*.03-.003)<1e-6);
   rain.update(camera,'helmet',.05,1,1,-3,4,surface);
   assert.ok(u.drift.value.length()<1e-6);
   rain.update(camera,'helmet',0,1,1,6,8,surface);
   assert.equal(calls,32);
   assert.ok(u.drift.value.length()<1e-6);
   rain.update(camera,'helmet',.02,0,1,0,0,surface);
   assert.equal(a.getW(0),0);
 }finally{geo.dispose();rain.mesh.material.dispose();}
});

test('mobile panel beads accumulate rearward shear and crosswind, freeze when paused and reset on a cut',()=>{
 const body=new BodyWeather(),frame=new RainFrame(),dynamics=new LateralDynamics();
 const q=new T.Quaternion(),drift=body['u'].skinPaths.value[0];
 frame.update(q,0,dynamics,conditions.rain);
 body.update(1,frame,conditions.rain,dynamics,true,q);
 assert.ok(drift.x===0 && drift.z===0 && drift.y<0);
 body.reset();
 frame.update(q,70,dynamics,conditions.windRain);
 body.update(.22,frame,conditions.windRain,dynamics,true,q);
 assert.ok(drift.z<-.06&&drift.x>0);
 const latched=drift.clone();
 body.update(0,frame,conditions.windRain,dynamics,true,q);
 assert.deepEqual(drift,latched);
 frame.update(q,48,dynamics,{windX:-10,windZ:0});
 body.update(.09,frame,conditions.rain,dynamics,true,q);
 assert.ok(drift.x<latched.x&&drift.z<latched.z);
 body.reset();assert.equal(drift.lengthSq(),0);
});

test('panel film drains under cover, pickup requires loaded rotating tyres and is local to each corner',()=>{
 const body=new BodyWeather(),frame=new RainFrame(),dynamics=new LateralDynamics();
 const q=new T.Quaternion(),u=body['u'];
 const {loads,looseDrag}=dynamics.suspension;
 frame.update(q,0,dynamics,conditions.rain);
 body.update(2,frame,conditions.rain,dynamics,true,q);
 const parked=u.skinWater.value;
 assert.ok(parked>.4&&parked<1);
 assert.equal(u.skinSoil.value,0);
 body.update(0,frame,conditions.rain,dynamics,false,q);
 assert.equal(u.skinWater.value,parked);
 frame.update(q,64,dynamics,conditions.rain);
 body.update(.6,frame,conditions.rain,dynamics,false,q);
 assert.ok(u.skinWater.value>0&&u.skinWater.value<parked);
 looseDrag.FL=looseDrag.FR=looseDrag.RR=.08;
 loads.FL=loads.FR=loads.RL=1500;loads.RR=0;
 dynamics.tyres.FL.omega=dynamics.tyres.RL.omega=dynamics.tyres.RR.omega=120;
 body.update(.5,frame,conditions.rain,dynamics,true,q);
 const soil=u.wheelSoil.value,deposit=soil.x;
 assert.ok(deposit>.2&&soil.z>0&&soil.z<.01);
 assert.equal(soil.y,0);assert.equal(soil.w,0);
 looseDrag.FL=0;
 body.update(1,frame,conditions.rain,dynamics,true,q);
 assert.ok(soil.x<deposit&&soil.x>0);
 body.reset();
 assert.equal(soil.lengthSq()+u.skinWater.value,0);
});

test('changing circuit plans with the new wind and retains tyre and driving options',()=>{
 const previous=new CircuitSession(circuitData('be-1925'),undefined,false);
 let next:CircuitSession|undefined;
 try{
   const first=previous.cruise;
   first.setCondition('windRain','wet');
   first.energyEnabled=true;first.wearEnabled=true;
   const weather={...conditions.windRain,windX:0,windZ:8};
   next=new CircuitSession(circuitData('cn-2004'),previous,false,weather);
   const car=next.cruise;
   assert.equal(car.condition,'windRain');assert.equal(car.weather,weather);
   assert.equal(car.tyreCompound,'wet');assert.ok(car.wearEnabled&&car.energyEnabled);
   assert.equal(car.dynamics.tyres.FL.weather,weather);
   assert.ok(Math.max(...car.plan.profile.headwind)>7.5);
   assert.equal(first.weather,conditions.windRain);
 }finally{next?.dispose();previous.dispose();}
});

import {GpuTiming} from '../../src/scene/GpuTiming';
test('GPU sampling never reads a pending result and drops disjoint samples',()=>{
 let ready=false,disjoint=false,allocated=0,reads=0;
 const gl={
   getExtension:()=>({TIME_ELAPSED_EXT:1,GPU_DISJOINT_EXT:2}),
   getParameter:()=>disjoint,isContextLost:()=>false,
   createQuery(){allocated++;return {};},
   deleteQuery(){allocated--;},beginQuery(){},endQuery(){},
   QUERY_RESULT:1,QUERY_RESULT_AVAILABLE:0,
   getQueryParameter(_:unknown,key:number){if(!key)return ready;reads++;return 8e6;}
 } as unknown as WebGL2RenderingContext;
 const timer=new GpuTiming(gl);
 function frames(){for(let i=0;i<12;i++){timer.begin();timer.end();}}
 frames();frames();assert.equal(reads,0);assert.equal(allocated,1);
 ready=true;frames();assert.equal(timer.ms,8);
 disjoint=true;frames();assert.equal(timer.ms,undefined);assert.equal(reads,1);
 timer.dispose();assert.equal(allocated,0);
});

test('spatial tiles keep every triangle, winding and tight-turn vertex inside the culling bounds',()=>{
 const positions=new Float32Array([-110,8,4, -115,7,9, -103,1,5, 98,-6,18, 98,1,2, 88,3,18, 715,2,4]);
 const indices=new Uint32Array([0,1,2, 3,4,5, 2,1,0, 0,5,6, 3,4,5]);
 const original=indices.slice(), result=tileSurface(positions,indices,32);
 assert.deepEqual(indices,original);
 const faces=(a:Uint32Array)=>Array.from({length:a.length/3},(_,i)=>a.slice(i*3,i*3+3).join(',')).sort();
 assert.deepEqual(faces(result.indices),faces(indices));
 let count=0;
 for(const t of result.tiles){
   assert.equal(t.start,count);
   const center=new T.Vector3(t.x,t.y,t.z);
   for(const j of result.indices.subarray(t.start,t.start+t.count))
     assert.ok(new T.Vector3().fromArray(positions,j*3).distanceTo(center)<=t.radius);
   count+=t.count;
 }
 assert.equal(count,indices.length);
});

test('scenery combines visible runs and re-evaluates bounds for every camera and track transform',()=>{
 const group=new T.Group();
 const meshes=Array.from({length:3},()=>new T.Mesh(new T.BufferGeometry()));
 const bounds=[0,11,1,12,2].map(x=>new T.Sphere(new T.Vector3(x,0,-5),.25));
 const tiles=bounds.map((_,i)=>({start:i*3,count:3}));
 const scenery=Object.assign(Object.create(Scenery.prototype),{
   group,strips:[],ranges:[{meshes,bounds,tiles,bridge:0}],clip:new T.Matrix4(),frustum:new T.Frustum()
 });
 const visible=(x:number,half:number)=>{
   const camera=new T.OrthographicCamera(-half,half,half,-half,.1,100);
   camera.position.x=x;camera.updateMatrixWorld();group.updateMatrixWorld();
   scenery.prepare(camera);
   return meshes.filter(m=>m.visible).map(m=>m.geometry.drawRange);
 };
 assert.deepEqual(visible(1,3),[{start:0,count:3},{start:6,count:3},{start:12,count:3}]);
 assert.deepEqual(visible(5,8),[{start:0,count:15}]);
 assert.deepEqual(visible(20,4),[]);
 group.position.x=30;group.scale.setScalar(2);
 assert.deepEqual(visible(53,2),[{start:3,count:3},{start:9,count:3}]);
 scenery.ranges[0].bridge=3;
 assert.deepEqual(visible(53,2),[{start:3,count:9}]);
});

test('track strip trimming never drops a visible span or alters the road indices after a camera cut',()=>{
 const group=new T.Group();
 const clip=new T.Matrix4(),frustum=new T.Frustum();
 const scenery=Object.assign(Object.create(Scenery.prototype),{group,strips:[],ranges:[],clip,frustum});
 const camera=new T.OrthographicCamera(-2,2,2,-2,.1,100);
 const points=[0,10,20,30,40].flatMap(x=>[x-1,0,-5,x+1,0,-5,x,1,-5]);
 const indices=[0,1,2,3,4,5,6,7,8,9,10,11,12,13,14];
 const mesh=new T.BufferGeometry().setAttribute('position',new T.Float32BufferAttribute(points,3));
 mesh.setIndex(indices);
 const lines=new T.BufferGeometry().setAttribute('position',new T.Float32BufferAttribute(
   [0,10,20,30,40].flatMap(x=>[x,0,-5,x,1,-5]),3));
 scenery.addStrip(mesh,6);
 scenery.addStrip(lines,4);
 for(const [x,start,count] of [[40,12,3],[10,0,6],[20,6,6],[60,18,0],[0,0,6]]){
   camera.position.x=x;camera.updateMatrixWorld();
   scenery.prepare(camera);
   assert.equal(mesh.drawRange.count,count);
   assert.equal(lines.drawRange.count,count*2/3);
   if(count){
     assert.equal(mesh.drawRange.start,start);
     assert.equal(lines.drawRange.start,start*2/3);
   }
   assert.deepEqual(Array.from(mesh.index!.array),indices);
 }
 mesh.dispose();lines.dispose();
});

test('paint runoff follows signed wind, yaw, braking and speed in the local chassis frame',()=>{
 const sample=(speed:number,x:number,z:number,yaw=0,brake=0,hz=60)=>{
   const body=new BodyWeather(),frame=new RainFrame(),d=new LateralDynamics(),q=new T.Quaternion();
   d.yawRate=yaw;d.acceleration=brake;
   frame.update(q,speed,d,{windX:x,windZ:z});
   for(let i=0;i<hz;i++)body.update(1/hz,frame,conditions.rain,d,true,q);
   return body['u'];
 };
 const left=sample(50,8,0),right=sample(50,-8,0),low=sample(20,0,0),fast=sample(72,0,0);
 assert.ok(left.skinFlow.value.x>0 && right.skinFlow.value.x<0);
 assert.ok(-fast.skinFlow.value.z>-low.skinFlow.value.z*5);
 assert.ok(sample(50,0,9).skinFlow.value.z>sample(50,0,-9).skinFlow.value.z);
 assert.ok(sample(12,0,0,0,-20).skinFlow.value.z>0);
 const corner=sample(40,0,0,.65);
 assert.ok(corner.skinTurn.value>0 && corner.skinPaths.value.every(path=>path.w>0));
 assert.ok(new Set(corner.skinPaths.value.map(path=>path.z)).size===3);
 assert.ok(sample(40,0,0,.65,0,30).skinFlow.value.distanceTo(sample(40,0,0,.65,0,120).skinFlow.value)<.003);
});
