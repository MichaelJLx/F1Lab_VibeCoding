import {readFileSync} from 'node:fs';
import {build} from 'esbuild';
import {NodeIO} from '@gltf-transform/core';
import {ALL_EXTENSIONS} from '@gltf-transform/extensions';
import * as T from 'three';
import test from 'node:test';
import assert from 'node:assert/strict';
const built=await build({stdin:{contents:`export {fitDiffuserEdges} from './src/scene/vehicle/SuspensionLinks';export {distanceBoundary} from './src/scene/airflow/DistanceBoundary';export {createFlowSolver} from './src/scene/airflow/FlowSolver';export {bodyClearance} from './src/scene/airflow/FlowClearance';export {steps,seeds,ribbonVertices} from './src/scene/airflow/FlowLayout';`,resolveDir:process.cwd(),loader:'ts'},bundle:true,platform:'node',format:'esm',write:false,external:['three']});
const code=built.outputFiles[0].text.replaceAll('from "three"',`from "${new URL('../../node_modules/three/build/three.module.js',import.meta.url)}"`);
const {fitDiffuserEdges,distanceBoundary,createFlowSolver,bodyClearance,steps,seeds,ribbonVertices}=await import('data:text/javascript;base64,'+Buffer.from(code).toString('base64'));
const doc=await new NodeIO().registerExtensions(ALL_EXTENSIONS).read('public/vehicles/rb22/model.glb');
const rig=JSON.parse(readFileSync('vehicles/rb22/rig/wheels.json','utf8')).wheels;
const chassis=new T.Group();chassis.position.y=.30;
const poses=[],axes=[],shapes=[];
for(const n of doc.getRoot().listNodes()){
 if(!n.getMesh())continue;
 if(rig[n.getName()])continue;
 const group=new T.Group();group.name=n.getName();group.position.y=-.30;chassis.add(group);
 for(const p of n.getMesh().listPrimitives()){
  const g=new T.BufferGeometry();g.setAttribute('position',new T.BufferAttribute(new Float32Array(p.getAttribute('POSITION').getArray()),3));g.setIndex(Array.from(p.getIndices().getArray()));group.add(new T.Mesh(g,new T.MeshBasicMaterial()));
 }
}
fitDiffuserEdges(chassis);
for(const name of ['FL','FR','RL','RR']){
 const node=doc.getRoot().listNodes().find(n=>n.getName()===name),wheel=rig[name];
 const centre=new T.Vector3().fromArray(node.getTranslation()).add(new T.Vector3().fromArray(wheel.center));poses.push([...centre.toArray(),0]);axes.push(wheel.axis);
 let lo=Infinity,hi=-Infinity;const axis=new T.Vector3().fromArray(wheel.axis),p=new T.Vector3();
 for(const primitive of node.getMesh().listPrimitives()){
  const vertices=primitive.getAttribute('POSITION').getArray();for(let i=0;i<vertices.length;i+=3){const d=p.fromArray(vertices,i).dot(axis);lo=Math.min(lo,d);hi=Math.max(hi,d);}
 }
 shapes.push([wheel.radius,(hi-lo)/2]);
}
chassis.updateMatrixWorld(true);const clearance=bodyClearance(chassis).image.data;
const bytes=readFileSync('public/vehicles/rb22/airflow-boundary.bin'),sdf=new Int16Array(bytes.buffer.slice(bytes.byteOffset,bytes.byteOffset+bytes.byteLength));
const solve=createFlowSolver([],shapes,clearance,sdf),count=seeds.length*(steps+1)*ribbonVertices;
const buffers={density:new Float32Array(count),positions:new Float32Array(count*3),directions:new Float32Array(count*3),frames:new Float32Array(count*4),transit:new Float32Array(count),ratios:new Float32Array(count)};
const state={speed:60,opening:0,beta:0,yawRate:0,time:0,steer:0,frontGap:.03,rearGap:.04,poses,axes,matrices:[],toChassis:chassis.matrixWorld.clone().invert().toArray()};
test('real RB22 smoke paths remain smooth at tyres and below the nose/floor transition',()=>{
 const p=new T.Vector3(),a=new T.Vector3(),b=new T.Vector3(),u=new T.Vector3(),v=new T.Vector3();let maxTurn=0,location;
 for(const beta of [0,.08,-.08]){
  solve({...state,beta},buffers);
  for(let j=0;j<seeds.length;j++)for(let i=1;i<steps;i++){
   const k=(j*(steps+1)+i)*ribbonVertices*3;
   p.fromArray(buffers.positions,k);a.fromArray(buffers.positions,k-3*ribbonVertices);b.fromArray(buffers.positions,k+3*ribbonVertices);
   assert.ok(Number.isFinite(p.x+p.y+p.z));
   if(p.z>2.9||p.z< -2.7)continue;
   const turn=u.copy(p).sub(a).angleTo(v.copy(b).sub(p));if(turn>maxTurn){maxTurn=turn;location={j,i,beta,p:p.toArray()};}
   if(seeds[j][1]<.1&&p.z>-.8&&p.z<2.8)assert.ok(p.y<.045,`underfloor must not rise into the nose: ${p.y}`);
  }
 }
 assert.ok(maxTurn<.30,`RB22 segment turn ${maxTurn}: ${JSON.stringify(location)}`);
});

test('baked collision skin matches first-hit outer surfaces of the rendered RB22',()=>{
 const boundary=distanceBoundary(sdf);boundary.sync(state);const ray=new T.Raycaster();let maximum=0,samples=0;
 for(const side of [-1,1])for(let z=-2.5;z<2.8;z+=.17)for(const y of [.05,.16,.35,.55,.8,1.0]){
  ray.set(new T.Vector3(side*2,y,z),new T.Vector3(-side,0,0));
  const hit=ray.intersectObject(chassis,true)[0];if(!hit)continue;
  const distance=boundary.distanceAt(hit.point);maximum=Math.max(maximum,Math.abs(distance));samples++;
 }
 assert.ok(samples>100);assert.ok(maximum<.05,`outer collision skin error ${maximum} m`);
});

test('front outwash recovers while both sidepod streams follow the narrowing RB22 hull',()=>{
 const ray=new T.Raycaster();
 for(const speed of [80/3.6,60]){
  solve({...state,speed},buffers);
  for(const side of [-1,1]){
   let attached=0,outside=0;
   for(const [j,[x,y,inlet]] of seeds.entries()){
    if(x*side<=0||y<.1)continue;
    const at=z=>{
     const i=Math.round((inlet-z)*steps/(inlet+4.55));
     return new T.Vector3().fromArray(buffers.positions,(j*(steps+1)+i)*ribbonVertices*3);
    };
    const mid=at(0);
    if(side*x>=.8 && side*x<1.1){
     const shoulder=side*at(1.69).x;
     assert.ok(shoulder>.95 && shoulder<1.16 && side*mid.x<shoulder && side*mid.x>.8);
     outside++;
    }
    if(mid.y<.18||mid.y>.58||side*mid.x<.58||side*mid.x>.8)continue;
    ray.set(new T.Vector3(2*side,mid.y,mid.z),new T.Vector3(-side,0,0));
    const hit=ray.intersectObject(chassis,true)[0];
    assert.ok(hit);
    const gap=side*(mid.x-hit.point.x);
    if(gap>.025 && gap<.20 && side*(mid.x-at(-.7).x)>.04)attached++;
   }
   assert.ok(outside>=2 && attached>=6,JSON.stringify({speed,side,outside,attached}));
  }
 }
});

test('steering sweep keeps smoke clear of the rotated tyres, including crown routes',()=>{
 const up=new T.Vector3(0,1,0),p=new T.Vector3(),offset=new T.Vector3();
 const hubs=poses.map(pose=>new T.Vector3().fromArray(pose));
 for(let n=-10;n<=10;n++){
  const steer=n*.018;
  const turned=axes.map((axis,i)=>new T.Vector3(...axis).applyAxisAngle(up,i<2?steer:0));
  solve({...state,speed:26,beta:steer*.29,yawRate:steer*6,steer,axes:turned.map(v=>v.toArray())},buffers);
  for(let k=0;k<count;k+=ribbonVertices){
   p.fromArray(buffers.positions,k*3);
   for(let i=0;i<4;i++){
    offset.subVectors(p,hubs[i]);
    if(Math.abs(offset.z)>.55)continue;
    const axial=offset.dot(turned[i]);
    const gap=Math.max(Math.abs(axial)-shapes[i][1],offset.addScaledVector(turned[i],-axial).length()-shapes[i][0]);
    assert.ok(gap>.018,`gap ${gap}, steer ${steer}, probe ${Math.floor(k/((steps+1)*ribbonVertices))}, z ${p.z}`);
   }
  }
 }
});

test('rolling tread changes the wake and tracer dissipates without losing the free stream',()=>{
 solve({...state,omega:shapes.map(([r])=>state.speed/r)},buffers);
 const rolling=buffers.positions.slice();
 for(const [j,[x]] of seeds.entries()){
  const begin=j*(steps+1)*ribbonVertices;
  let last=1;
  for(let i=0;i<=steps;i++){
   const k=begin+i*ribbonVertices;
   const c=buffers.density[k];
   assert.ok(c>0 && c<=1);
   last=c;
   if(Math.abs(x)>1.3 && i<steps/2)assert.ok(Math.abs(buffers.positions[k*3]-x)<.08);
  }
  assert.ok(last<.65 && last<buffers.density[begin]);
 }
 solve({...state,omega:[0,0,0,0]},buffers);
 assert.ok(rolling.some((v,k)=>Math.abs(v-buffers.positions[k])>.025));
});

test('both sides of each RB22 smoke sheet advance smoothly through braking, steering and wing transitions',()=>{
 const p=new T.Vector3(),last=new T.Vector3(),dir=new T.Vector3(),prev=new T.Vector3();
 const up=new T.Vector3(0,1,0);
 let worst=0,where;
 const lastPoint=new T.Vector3(),before=buffers.positions.slice(),priorOffsets=buffers.frames.slice();
 let first=true;
 for(const [speed,opening,steer,frontGap,rearGap,pitch,locked] of [
   [70,0,0,.03,.04,.004,true], [85,1,0,.012,.02,.003,false],
   [50,.5,.08,.005,.041,.014,true], [26,0,.18,.019,.035,.009,false],
   [26,0,-.18,.019,.035,.009,false], [9,0,-.42,.04,.02,-.005,false],
   [0,0,0,.03,.04,.004,true]
 ]){
   const turned=axes.map((a,i)=>new T.Vector3(...a).applyAxisAngle(up,i<2?steer:0).toArray());
   const pose=new T.Matrix4().makeRotationFromEuler(new T.Euler(pitch,0,.05*steer,'YXZ')).setPosition(0,.257,0);
   solve({...state,speed,opening,steer,frontGap,rearGap,beta:.29*steer,yawRate:steer*Math.min(6,speed*.2),
     axes:turned,toChassis:pose.invert().toArray(),omega:shapes.map(([r],i)=>locked&&i<2?0:speed/r)},buffers);
   for(const blend of first?[1]:[.5,1])for(let j=0;j<seeds.length;j++)for(let edge=0;edge<ribbonVertices;edge++){
     const sign=edge%2?1:-1;
     for(let i=0;i<=steps;i++){
       const k=(j*(steps+1)+i)*ribbonVertices+edge;
       // Same offsets and snapshot interpolation as the vertex shader.
       p.fromArray(buffers.positions,k*3).addScaledVector(dir.fromArray(buffers.frames,k*4),sign);
       if(blend<1)p.lerp(lastPoint.fromArray(before,k*3).addScaledVector(dir.fromArray(priorOffsets,k*4),sign),1-blend);
       assert.ok(Number.isFinite(p.x+p.y+p.z) && p.y>-.0096);
       if(i>0){
         dir.subVectors(p,last);
         assert.ok(dir.z<0 && buffers.transit[k]>buffers.transit[k-ribbonVertices]);
         if(i>1){
           const turn=prev.angleTo(dir);
           if(turn>worst){worst=turn;where={speed,steer,blend,j,i,edge};}
         }
         prev.copy(dir);
       }
       last.copy(p);
     }
   }
   before.set(buffers.positions);priorOffsets.set(buffers.frames);first=false;
 }
 assert.ok(worst<.15,`ribbon corner ${worst} rad at ${JSON.stringify(where)}`);
});
