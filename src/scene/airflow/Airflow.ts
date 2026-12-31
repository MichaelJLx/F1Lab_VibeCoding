import {rootClearance} from '../../simulation/vehicle/AeroPlatform';
import layout from '../../../vehicles/rb22/rig/airflow-boundary.json';
import wheelRig from '../../../vehicles/rb22/rig/wheels.json';
import {steps,seeds,ribbonVertices} from './FlowLayout';
import type {FlowState,FlowBuffers,FlowResult,FlowRequest} from './FlowProtocol';
import {bodyClearance} from './FlowClearance';
import * as T from 'three';

export const previewWind=70;

const wheelKeys=['FL','FR','RL','RR'] as const;
export function airflowShape(chassis:T.Group){
 const shapes=wheelKeys.map(key=>{
   const rig=wheelRig.wheels[key],hub=chassis.parent!.getObjectByName(key)!;
   hub.updateWorldMatrix(true,true);
   const inverse=hub.matrixWorld.clone().invert(),axis=new T.Vector3().fromArray(rig.axis),v=new T.Vector3(),matrix=new T.Matrix4();
   let low=Infinity,high=-Infinity;
   hub.traverse(object=>{
     if(!(object instanceof T.Mesh))return;
     matrix.multiplyMatrices(inverse,object.matrixWorld);
     const vertices=object.geometry.getAttribute('position');
     for(let i=0;i<vertices.count;i++){
       const axial=v.fromBufferAttribute(vertices,i).applyMatrix4(matrix).dot(axis);
       low=Math.min(low,axial);high=Math.max(high,axial);
     }
   });
   return new T.Vector2(rig.radius,Number.isFinite(high-low)?(high-low)/2:.22);
 });
 return {shapes,clearance:bodyClearance(chassis)};
}
export function createAirflow({shapes,clearance}:ReturnType<typeof airflowShape>,renderer:T.WebGLRenderer){
 const worker=new Worker(new URL('./flow.worker.ts',import.meta.url),{type:'module'});
 // The bake is contiguous along Z. Swizzle texture coordinates instead of
 // transposing the volume. Encode the near-surface band at 1 mm per byte.
 const hull=layout.volumes[0], [nx,ny,nz]=hull.size;
 const skin=new T.Data3DTexture(new Uint8Array(hull.length),nz,ny,nx);
 skin.format=T.RedFormat;skin.minFilter=skin.magFilter=T.LinearFilter;
 const origin=new T.Vector3().fromArray(hull.min);origin.y-=layout.modelOriginY;
 const count=seeds.length*(steps+1)*ribbonVertices;
 const positions=new Float32Array(count*3),directions=new Float32Array(count*3);
 const coords=new Float32Array(count*3),underfloor=new Uint8Array(count),outwash=new Uint8Array(count);
 const indices=new (count>65535?Uint32Array:Uint16Array)(seeds.length*steps*12);
 const sides=[-1,1,-2,2];
 let cursor=0;
 seeds.forEach(([x,y],j)=>{
   for(let i=0;i<=steps;i++){
     const base=(j*(steps+1)+i)*ribbonVertices;
     for(let k=0;k<ribbonVertices;k++){
       const v=base+k;
       coords[3*v]=sides[k];coords[3*v+1]=i/steps;coords[3*v+2]=j;
       underfloor[v]=y<.1?1:0;outwash[v]=Math.abs(x)>=.8 && y>=.1?1:0;
     }
     if(i===steps)continue;
     for(let sheet=0;sheet<ribbonVertices;sheet+=2){
       const a=base+sheet,b=a+ribbonVertices;
       indices[cursor++]=a;indices[cursor++]=a+1;indices[cursor++]=b;
       indices[cursor++]=b;indices[cursor++]=a+1;indices[cursor++]=b+1;
     }
   }
 });
 const geometry=new T.BufferGeometry();
 const pos=new T.BufferAttribute(positions,3).setUsage(T.DynamicDrawUsage);
 const dir=new T.BufferAttribute(directions,3).setUsage(T.DynamicDrawUsage);
 geometry.setAttribute('outwash',new T.BufferAttribute(outwash,1));
 geometry.setAttribute('underfloor',new T.BufferAttribute(underfloor,1));geometry.setAttribute('position',pos);geometry.setAttribute('direction',dir);
 const previous=new T.BufferAttribute(new Float32Array(count*3),3).setUsage(T.DynamicDrawUsage);
 const previousDirection=new T.BufferAttribute(new Float32Array(count*3),3).setUsage(T.DynamicDrawUsage);
 const frameAttribute=new T.BufferAttribute(new Float32Array(count*4),4).setUsage(T.DynamicDrawUsage);
 const previousFrame=new T.BufferAttribute(new Float32Array(count*4),4).setUsage(T.DynamicDrawUsage);
 geometry.setAttribute('frame',frameAttribute);geometry.setAttribute('previousFrame',previousFrame);
 geometry.setAttribute('previousDirection',previousDirection);
 geometry.setAttribute('previous',previous);
 geometry.setAttribute('flow',new T.BufferAttribute(coords,3));geometry.setIndex(new T.BufferAttribute(indices,1));
 // Pack travel, relative speed and concentration into one attribute per
 // snapshot so the shader also fits WebGL's minimum attribute budget.
 const transport=new T.BufferAttribute(new Float32Array(count*3),3).setUsage(T.DynamicDrawUsage);
 const previousTransport=new T.BufferAttribute(new Float32Array(count*3),3).setUsage(T.DynamicDrawUsage);
 geometry.setAttribute('transport',transport);
 geometry.setAttribute('previousTransport',previousTransport);
 // One repeatable scalar field replaces sixteen per-fragment noise hashes.
 const values=new Uint8Array(256*256);
 for(let i=0,r=7321;i<values.length;i++){
   r=(Math.imul(1664525,r)+1013904223)>>>0;
   values[i]=r>>>24;
 }
 const noiseMap=new T.DataTexture(values,256,256,T.RedFormat);
 noiseMap.minFilter=noiseMap.magFilter=T.LinearFilter;
 noiseMap.wrapS=noiseMap.wrapT=T.RepeatWrapping;
 noiseMap.needsUpdate=true;
 const uniforms={noiseMap:{value:noiseMap},skin:{value:skin},skinOrigin:{value:origin},cellSize:{value:layout.spacing},blend:{value:1},wheelShape:{value:shapes},wheelAxis:{value:wheelKeys.map(k=>new T.Vector3().fromArray(wheelRig.wheels[k].axis))},wheelPose:{value:Array.from({length:4},()=>new T.Vector4())},toChassis:{value:new T.Matrix4()},clearance:{value:clearance},advection:{value:0},exposure:{value:0},signal:{value:0}};
 const material=new T.ShaderMaterial({uniforms,side:T.DoubleSide,transparent:true,forceSinglePass:true,depthWrite:false,
 vertexShader:`
 uniform float advection,exposure;
 uniform highp sampler2D noiseMap;
 attribute float underfloor,outwash;varying float detached;varying float continuity;varying float crosswind;varying float floorStream;attribute vec3 direction,flow,previous,previousDirection;attribute vec4 frame,previousFrame;
 varying float ribbonFacing;
 attribute vec3 transport,previousTransport;uniform float blend;varying vec3 tint;

 varying vec3 localPoint;
 varying float travel;
 varying vec3 trace;
 float hash(vec2 p){
   vec3 q=fract(vec3(p.xyx)*.1031);q+=dot(q,q.yzx+33.33);
   return fract((q.x+q.y)*q.z);
 }
 void main(){
   trace=vec3(sign(flow.x),flow.yz);vec3 tracer=mix(previousTransport,transport,blend);travel=tracer.x;float localSpeed=tracer.y;vec3 centre=mix(previous,position,blend);

   vec3 tangent=normalize(mix(previousDirection,direction,blend));
   vec3 localAxis=mix(previousFrame.xyz,frame.xyz,blend);
   vec3 localOffset=localAxis*sign(flow.x);
   localPoint=centre+localOffset;floorStream=underfloor;detached=outwash;
   // At a flow separation, dissolve the displaced portion during interpolation
   // instead of drawing a solid sweep through the cockpit or rear wing.
   float separation=smoothstep(.14,.40,length(position-previous));
   // The crosswind displacement is shared by both sides of a section.
   vec2 drift=vec2(travel-advection,trace.z)*.64;
   vec2 f=fract(drift);
   float wind=texture2D(noiseMap,(floor(drift)+f*f*(3.-2.*f)+.5)/256.).r;
   crosswind=(wind-.5)*(.12+.20*smoothstep(.55,.95,trace.y))/(1.+exposure*exposure*.4096);
   float seedPhase=hash(vec2(trace.z,3.17));
   float fade=smoothstep(.015*seedPhase,.13+.09*seedPhase,trace.y)*(1.-smoothstep(.62+.10*seedPhase,1.,trace.y));
   tint=mix(vec3(.15,.42,.70),vec3(.72,.80,.88),smoothstep(.25,1.2,localSpeed));
   tint=mix(tint,vec3(1.,.43,.22),smoothstep(1.15,1.8,localSpeed)*(1.-floorStream));
   tint=mix(tint,vec3(.20,.48,.84),floorStream*.64);
   float opacity=mix(.195,.14,floorStream)+.05*clamp(localSpeed,0.,1.8);
   continuity=tracer.z*fade*opacity*(1.-separation*4.*blend*(1.-blend));
   // Do not snap individual ribbon vertices to a nearest-neighbour height map.
   // The solver bounds the channel centre; fragments fade at the actual skin.
   vec4 eye=modelViewMatrix*vec4(localPoint,1.);
   // Two transported ribbons preserve volume without a view-facing
   // normal flip; each sheet feathers independently along its true edges.
   vec3 surfaceNormal=mat3(modelViewMatrix)*cross(tangent,localAxis);
   surfaceNormal/=max(length(surfaceNormal),1.e-6);
   ribbonFacing=.65+.35*abs(dot(surfaceNormal,normalize(-eye.xyz)));
   gl_Position=projectionMatrix*eye;
 }`,fragmentShader:`
 uniform highp sampler3D skin;uniform vec3 skinOrigin;uniform float cellSize;
 varying float detached;varying float continuity;varying float crosswind;varying float floorStream;uniform vec4 wheelPose[4];uniform vec3 wheelAxis[4];uniform vec2 wheelShape[4];uniform mat4 toChassis;uniform sampler2D clearance;
 uniform float advection,exposure,signal;varying vec3 tint;varying float ribbonFacing;
 varying vec3 localPoint;
 varying float travel;
 varying vec3 trace;
 uniform highp sampler2D noiseMap;
 float noise(vec2 p){
   vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);
   return texture2D(noiseMap,(i+f+.5)/256.).r;
 }
 // Filter detail that travels farther than its wavelength during an exposure.
 float advectedNoise(vec2 uv,float frequency){
   float response=1./(1.+exposure*exposure*frequency*frequency);
   return mix(.5,noise(uv*frequency),response);
 }
 // Interpolate visibility rather than heights: empty cells have no roof.
 // This also works with nearest-only float textures on mobile GPUs.
 float floorFade(vec2 uv,float y){
   ivec2 size=textureSize(clearance,0);
   vec2 pixel=uv*vec2(size)-.5;
   ivec2 lo=ivec2(floor(pixel)),hi=min(lo+1,size-1);
   lo=max(lo,ivec2(0));
   vec4 roof=vec4(texelFetch(clearance,lo,0).r,texelFetch(clearance,ivec2(hi.x,lo.y),0).r,
                  texelFetch(clearance,ivec2(lo.x,hi.y),0).r,texelFetch(clearance,hi,0).r);
   vec4 fade=smoothstep(.001,.004,roof-y);
   vec2 f=fract(pixel);
   return mix(mix(fade.x,fade.y,f.x),mix(fade.z,fade.w,f.x),f.y);
 }
 void main(){
   if(continuity<.0005)discard;
   float clearanceFade=1.;
   // The four tyre envelopes are disjoint. Select the nearest axle and
   // side using the actual hub positions, then test its steered cylinder.
   int axle=localPoint.z>.5*(wheelPose[0].z+wheelPose[2].z)?0:2;
   int i=axle+(abs(localPoint.x-wheelPose[axle].x)<abs(localPoint.x-wheelPose[axle+1].x)?0:1);
   vec3 d=localPoint-wheelPose[i].xyz;
   vec2 shape=wheelShape[i];
   if(abs(d.z)<shape.x+shape.y+.08 && abs(d.y)<shape.x+.08 && abs(d.x)<shape.x+shape.y+.08){
     float axial=dot(d,wheelAxis[i]);
     vec2 q=vec2(abs(axial)-shape.y,length(d-wheelAxis[i]*axial)-shape.x);
     clearanceFade=smoothstep(.008,.035,length(max(q,vec2(0.))));
   }
   vec3 body=(toChassis*vec4(localPoint,1.)).xyz;
   vec2 cell=body.xz/vec2(2.4,6.)+.5;
   if(floorStream>.5){
     if(all(greaterThanEqual(cell,vec2(0.))) && all(lessThan(cell,vec2(1.))))
       clearanceFade*=floorFade(cell,body.y);
   }else{
     vec3 sampleUV=((body-skinOrigin).zyx/cellSize+.5)/vec3(textureSize(skin,0));
     if(all(greaterThanEqual(sampleUV,vec3(0.))) && all(lessThan(sampleUV,vec3(1.))))
       clearanceFade*=smoothstep(128.,149.,texture(skin,sampleUV).r*255.);
   }
   if(clearanceFade<.001 || localPoint.y<mix(0.,-${rootClearance},floorStream))discard;
   vec2 uv=vec2(travel-advection,trace.x*1.8+trace.z*11.);
   float billow=1.15*advectedNoise(uv,.82)+.50*advectedNoise(uv,2.1);
   float radius=abs(trace.x-crosswind);
   float edge=.66+.12*billow;
   // Keep the injected smoke column continuous; noise modulates its fringes.
   float column=exp(-1.9*radius*radius)*(1.-smoothstep(.72,1.,radius));
   float fringe=(1.-smoothstep(edge*.24,edge,radius))*smoothstep(.25,1.32,billow);
   float wisps=advectedNoise(vec2(uv.x*.75,trace.x*2.7+trace.z*3.1),1.3);
   float density=(.64*column+.36*fringe)*(.68+.32*wisps);
   // At the shoulders several tubes overlap in projection. Diffuse and
   // attenuate this smoke as it mixes downstream of the front wheels.
   float mixing=smoothstep(.19,.46,trace.y);
   density*=mix(1.,(.57-.15*mixing)*(.74+.32*billow),detached);
   gl_FragColor=vec4(tint,continuity*ribbonFacing*clearanceFade*signal*density);
   #include <colorspace_fragment>
 }`});
 geometry.setDrawRange(0,0);
 const mesh=new T.Mesh(geometry,material);mesh.name='Wind tunnel smoke';mesh.visible=false;mesh.frustumCulled=false;mesh.raycast=()=>{};
 let elapsed=Infinity,pending=false,received=false,disposed=false,ready=false;
 let latest:FlowState|undefined;
 let smoothSpeed=0,smoothOpening=0,smoothBeta=0,smoothSteer=0,smoothYawRate=0,flowTime=0,appearance=0;
 let buffers:FlowBuffers|undefined={density:new Float32Array(count),positions:new Float32Array(count*3),directions:new Float32Array(count*3),frames:new Float32Array(count*4),transit:new Float32Array(count),ratios:new Float32Array(count)};
 let shownAt=0,blendAge=0;
 const stats={solveMs:0,updates:0,localRatio:1,firstFrameMs:-1};
 worker.onmessage=({data}:{data:FlowResult})=>{
   if(disposed)return;
   // Fixed underfloor probe at the middle of the car, not an invented speed value.
   stats.localRatio=data.ratios[(9*(steps+1)+Math.round(steps*.5))*ribbonVertices];
   // Reuse GPU attributes; transfer the scratch arrays back on the next request.
   const old=previous.array as Float32Array,current=pos.array as Float32Array;
   for(let i=0;i<current.length;i++)old[i]=received?old[i]+(current[i]-old[i])*uniforms.blend.value:data.positions[i];
   const oldDir=previousDirection.array as Float32Array,currentDir=dir.array as Float32Array;
   for(let i=0;i<currentDir.length;i++)oldDir[i]=received?oldDir[i]+(currentDir[i]-oldDir[i])*uniforms.blend.value:data.directions[i];
   const oldFrame=previousFrame.array as Float32Array,currentFrame=frameAttribute.array as Float32Array;
   for(let i=0;i<currentFrame.length;i++)oldFrame[i]=received?oldFrame[i]+(currentFrame[i]-oldFrame[i])*uniforms.blend.value:data.frames[i];
   // Interpolate offsets with consistent sheet order along the entire path.
   // Flipping individual axes would cross the two edges between stations.
   currentFrame.set(data.frames);frameAttribute.needsUpdate=previousFrame.needsUpdate=true;
   current.set(data.positions);currentDir.set(data.directions);
   const before=previousTransport.array,now=transport.array;
   if(received)for(let i=0;i<now.length;i++)before[i]+=(now[i]-before[i])*uniforms.blend.value;
   for(let i=0;i<count;i++){
     now[3*i]=data.transit[i];
     now[3*i+1]=data.ratios[i];
     now[3*i+2]=data.density[i];
   }
   if(!received)before.set(now);
   pos.needsUpdate=previous.needsUpdate=previousDirection.needsUpdate=dir.needsUpdate=true;
   transport.needsUpdate=previousTransport.needsUpdate=true;
   if(!received)geometry.setDrawRange(0,geometry.index!.count);
   blendAge=0;uniforms.blend.value=0;received=true;pending=false;buffers=data;stats.solveMs=data.solveMs;stats.updates++;
 };
 worker.onerror=event=>{pending=false;console.error('Airflow worker:',event.message);};
 const poses=Array.from({length:4},()=>new Array<number>(4)),axes=Array.from({length:4},()=>new Array<number>(3));
 function submit(){
   if(!ready||pending||!buffers||!latest||disposed)return;
   const request:FlowRequest={type:'step',state:latest,buffers};
   pending=true;worker.postMessage(request,[buffers.density.buffer,buffers.positions.buffer,buffers.directions.buffer,buffers.frames.buffer,buffers.transit.buffer,buffers.ratios.buffer]);buffers=undefined;
 }
 // Fetch the boundary once on first activation.
 // Reopening uses the resident full-length field and never waits for particles.
 fetch('/vehicles/rb22/airflow-boundary.bin').then(response=>{
   if(!response.ok)throw new Error(`Airflow boundary: ${response.status}`);
   return response.arrayBuffer();
 }).then(buffer=>{
   if(disposed)return;
   const distances=new Int16Array(buffer),bytes=skin.image.data;
   for(let i=0;i<hull.length;i++)bytes[i]=Math.max(0,Math.min(255,128+distances[hull.offset+i]));
   skin.needsUpdate=true;renderer.initTexture(skin);
   const init:FlowRequest={type:'init',parts:[],shapes:shapes.map(s=>s.toArray()),clearance:clearance.image.data as Float32Array,distance:distances};
   worker.postMessage(init,[buffer]);ready=true;submit();
 }).catch(error=>{if(!disposed)console.error(error);});
 const omega:number[]=[0,0,0,0];
 return {mesh,uniforms,stats,omega,setVisible(on:boolean){mesh.visible=on;appearance=0;elapsed=Infinity;shownAt=performance.now();stats.firstFrameMs=-1;},dispose(){disposed=true;worker.terminate();noiseMap.dispose();skin.dispose();uniforms.clearance.value.dispose();geometry.dispose();material.dispose();},
 update(dt:number,speed:number,opening:number,beta:number,frontGap:number,rearGap:number,steer:number,renderDt=dt,yawRate=0){
   if(!mesh.visible&&received)return;
   if(received&&stats.firstFrameMs<0)stats.firstFrameMs=performance.now()-shownAt;
   appearance=Math.min(1,appearance+Math.max(0,renderDt)/.15);
   const damping=received && elapsed!==Infinity?1-Math.exp(-Math.max(0,renderDt)/.06):1;
   smoothSpeed+=(speed-smoothSpeed)*damping;smoothOpening+=(opening-smoothOpening)*damping;
   smoothYawRate+=(yawRate-smoothYawRate)*damping;flowTime+=Math.max(0,dt);
   smoothBeta+=(beta-smoothBeta)*damping;smoothSteer+=(steer-smoothSteer)*damping;
   uniforms.signal.value=received?appearance*T.MathUtils.smoothstep(speed,0,4)*(.48+.52*Math.min(1,smoothSpeed/90)):0;
   uniforms.advection.value+=Math.max(0,smoothSpeed)*dt;
   uniforms.exposure.value=Math.max(0,smoothSpeed)/120;
   // Start each worker snapshot from the displayed shape with a soft onset.
   blendAge+=Math.max(0,renderDt);
   const t=blendAge/.043;
   uniforms.blend.value=1-(1+t)*Math.exp(-t);
   elapsed+=renderDt;if(elapsed<1/8 || pending)return;elapsed=0;
   for(let i=0;i<4;i++){uniforms.wheelPose.value[i].toArray(poses[i]);uniforms.wheelAxis.value[i].toArray(axes[i]);}
   latest={omega,speed:smoothSpeed,opening:smoothOpening,beta:smoothBeta,frontGap,rearGap,steer:smoothSteer,yawRate:smoothYawRate,time:flowTime,poses,axes,matrices:[],toChassis:uniforms.toChassis.value.toArray()};
   submit();
 }};
}
