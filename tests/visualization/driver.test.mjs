import {readFileSync} from 'node:fs';
import {build} from 'esbuild';
import * as T from 'three';
import {GLTFLoader} from 'three/addons/loaders/GLTFLoader.js';
import test from 'node:test';
import assert from 'node:assert/strict';

const built=await build({stdin:{contents:`
 export {Driver,PaddleMotion} from './src/scene/vehicle/Driver';
 export {HelmetMount} from './src/scene/camera/HelmetMount';
`,resolveDir:process.cwd(),loader:'ts'},bundle:true,platform:'node',format:'esm',write:false,external:['three']});
const code=built.outputFiles[0].text.replaceAll('from "three"',`from "${import.meta.resolve('three')}"`)
 .replaceAll('from "three/addons/utils/BufferGeometryUtils.js"',`from "${import.meta.resolve('three/addons/utils/BufferGeometryUtils.js')}"`);
const {Driver,PaddleMotion,HelmetMount}=await import('data:text/javascript;base64,'+Buffer.from(code).toString('base64'));
const eye=JSON.parse(readFileSync('vehicles/rb22/rig/cameras.json','utf8')).eye;

test('one white suit across views, with fixed grip and continuous wrist alignment through full steering travel',async()=>{
 const file=readFileSync('public/drivers/white-suit.glb');
 const source=await new GLTFLoader().parseAsync(file.buffer.slice(file.byteOffset,file.byteOffset+file.length),'');
 const body=new T.Group(),wheel=new T.Group(),hub=new T.Group(),mount=new HelmetMount();
 const camera=new T.PerspectiveCamera();
 body.add(hub,mount);hub.position.y=-.3;hub.add(wheel);wheel.position.set(0,.608,.67);
 const driver=new Driver(body,wheel,mount,source.scene,new T.Texture());
 const sleeves=body.children.filter(m=>m.name==='driver-sleeve');
 const gloves=wheel.children.filter(m=>m.name==='driver-glove').map(m=>m.children[0]);
 assert.equal(sleeves.length,2);assert.equal(gloves.length,2);
 const neck=new T.Vector3().fromArray(eye.position).sub(new T.Vector3(0,.068,.09));
 const previous=[null,null];
 for(let i=-180;i<=180;i++){
   wheel.rotation.z=i*Math.PI/180;
   const yaw=-i*.38/180,firstPerson=i%2===0;
   mount.sync(camera,{yaw,pitch:0},0,0,0);
   driver.update(3,false,1/60,firstPerson);
   body.updateMatrixWorld(true);
   assert.equal(driver.helmet.visible,!firstPerson);
   assert.ok(camera.position.distanceTo(mount.position)<1e-7);
   assert.ok(Math.abs(camera.position.distanceTo(neck)-Math.hypot(.068,.09))<1e-7);
   assert.ok(driver.helmet.localToWorld(new T.Vector3(0,0,.09)).distanceTo(camera.position)<1e-7);
   const limbs=sleeves.map((s,k)=>{
     const glove=gloves[k];
     assert.ok(s.isSkinnedMesh&&glove.isSkinnedMesh&&s.visible&&glove.visible);
     const palm=glove.localToWorld(new T.Vector3(.133,.004,-.044));
     const wrist=glove.skeleton.bones[0].localToWorld(new T.Vector3(.133,.004,-.080));
     const cuff=s.skeleton.bones[1].localToWorld(new T.Vector3(0,.284,0));
     assert.ok(cuff.distanceTo(wrist)<1e-6,'detached wrist at '+i);
     assert.ok(Math.abs(s.position.distanceTo(palm)-.32)<1e-6,'overextended forearm at '+i);
     if(previous[k])assert.ok(s.position.distanceTo(previous[k])<.009,'elbow discontinuity at '+i);
     previous[k]=s.position.clone();
     return new T.Line3(s.position.clone(),wrist);
   });
   for(let j=0;j<=24;j++){
     const p=limbs[0].at(j/24,new T.Vector3());
     const q=limbs[1].closestPointToPoint(p,true,new T.Vector3());
     assert.ok(p.distanceTo(q)>.085,'crossed sleeves at '+i);
   }
 }
 driver.update(4,false,.04,true);
 assert.equal(gloves[1].morphTargetInfluences[0],1);assert.equal(gloves[0].morphTargetInfluences[0],0);
 driver.update(3,false,.04,false);
 assert.equal(gloves[0].morphTargetInfluences[0],1);assert.equal(gloves[1].morphTargetInfluences[0],0);
});

test('paddle pulses freeze on pause and reset cleanly on grid entry',()=>{
 const motion=new PaddleMotion();
 motion.update(4,false,.04);assert.equal(motion.right,0);
 motion.update(5,false,.04);assert.equal(motion.right,1);
 motion.update(5,false,0);assert.equal(motion.right,1);
 for(let i=0;i<10;i++)motion.update(5,true,.04);
 assert.ok(motion.clutch>.99);assert.equal(motion.right,0);
 motion.reset();motion.update(0,false,.04);
 assert.equal(motion.left+motion.right+motion.clutch,0);
});
