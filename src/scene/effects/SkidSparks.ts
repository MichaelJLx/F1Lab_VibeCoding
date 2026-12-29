import * as T from 'three';
import {floorSamples} from '../../simulation/vehicle/AeroPlatform';
import type {Cruise} from '../../simulation/driving/Cruise';

const slots=320;
const additive={transparent:true,depthWrite:false,blending:T.AdditiveBlending};
const up=new T.Vector3(0,1,0);
const dynamic=(length:number,size:number)=>new T.BufferAttribute(new Float32Array(length*size),size).setUsage(T.DynamicDrawUsage);

export class SkidSparks {
 private particles=Array.from({length:slots},()=>({
   p:new T.Vector3(),v:new T.Vector3(),life:0,heat:0,bounces:0,age:0
 }));
 private sources=floorSamples.map(()=>({budget:0,active:false}));
 private cursor=0;
 private live=0;
 private forward=new T.Vector3();
 private across=new T.Vector3();
 private positions=dynamic(slots*4,3);
 private ends=dynamic(slots*4,3);
 private power=dynamic(slots*4,1);
 private heads=dynamic(slots,3);
 private intensity=dynamic(slots,1);
 private geometry=new T.BufferGeometry();
 private glowGeometry=new T.BufferGeometry();
 readonly trails=new T.Mesh(this.geometry,new T.ShaderMaterial({
   ...additive,side:T.DoubleSide,
   vertexShader:`
     attribute vec3 tail;
     attribute float heat;
     varying float energy;
     varying vec2 coord;
     void main(){
       vec3 a=(modelViewMatrix*vec4(position,1.)).xyz;
       vec3 b=(modelViewMatrix*vec4(tail,1.)).xyz;
       vec2 d=a.xy*max(.01,-b.z)-b.xy*max(.01,-a.z);
       vec2 side=vec2(-d.y,d.x)/max(.00001,length(d));
       vec3 p=mix(a,b,uv.x);
       p.xy+=side*uv.y*(1.-.75*uv.x)*clamp(-p.z*.0024,.008,.055);
       gl_Position=projectionMatrix*vec4(p,1.);
       coord=uv;energy=heat;
     }`,
   fragmentShader:`
     varying float energy;
     varying vec2 coord;
     void main(){
       float r=abs(coord.y);
       float core=1.-smoothstep(.06,.36,r);
       float glow=1.-smoothstep(.0,1.,r);
       float t=1.-coord.x;
       vec3 color=mix(vec3(1.,.15,.008),vec3(1.,.69,.12),t);
       color=mix(color,vec3(1.,.98,.83),core*t*energy);
       gl_FragColor=vec4(color,(core+.32*glow)*t*energy);
     }`
 }));
 constructor(scale:number){
   const uv=[],index=[];
   for(let i=0;i<slots;i++){
     const j=4*i;
     uv.push(0,-1,0,1,1,-1,1,1);
     index.push(j,j+1,j+2,j+2,j+1,j+3);
   }
   this.geometry.setIndex(index);
   this.geometry.setAttribute('uv',new T.Float32BufferAttribute(uv,2));
   this.geometry.setAttribute('position',this.positions);
   this.geometry.setAttribute('tail',this.ends);
   this.geometry.setAttribute('heat',this.power);
   this.glowGeometry.setAttribute('position',this.heads);
   this.glowGeometry.setAttribute('intensity',this.intensity);
   const glow=new T.Points(this.glowGeometry,new T.ShaderMaterial({
     ...additive,
     vertexShader:`attribute float intensity;varying float brightness;void main(){
       brightness=intensity;
       vec4 eye=modelViewMatrix*vec4(position,1.);
       gl_Position=projectionMatrix*eye;
       gl_PointSize=clamp(180./max(1.,-eye.z),2.,18.);
     }`,
     fragmentShader:`varying float brightness;void main(){
       float radius=length(gl_PointCoord-.5)*2.;
       float light=1.-smoothstep(.02,1.,radius);
       gl_FragColor=vec4(mix(vec3(1.,.31,.025),vec3(1.,.98,.83),light*light),light*light*brightness);
     }`
   }));
   glow.frustumCulled=false;this.trails.add(glow);
   this.trails.material.forceSinglePass=true;
   this.trails.scale.setScalar(scale);this.trails.frustumCulled=false;this.clear();
 }
 clear(){
   for(const p of this.particles)p.life=0;
   for(const s of this.sources){s.budget=0;s.active=false;}
   this.live=this.cursor=0;
   this.trails.visible=false;
   this.geometry.setDrawRange(0,0);this.glowGeometry.setDrawRange(0,0);
 }

 // Consume joules once per physics step. No second collision test at render time.
 sample(cruise:Cruise,pose:ReturnType<Cruise['pose']>,step:number){
   const patches=cruise.dynamics.suspension.plank.patches;
   for(let i=0;i<patches.length;i++){
     const p=patches[i],source=this.sources[i];
     if(!p.metal || p.work<=0 || p.slip<=5 || cruise.recovering){
       source.active=false;source.budget=0;continue;
     }
     const heat=Math.min(1,Math.sqrt(p.work/(step*100000)));
     source.budget+=p.work/42;
     if(!source.active)source.budget+=1+heat*3;
     source.active=true;
     this.forward.set(0,0,1).applyQuaternion(pose.quaternion).projectOnPlane(p.normal).normalize();
     this.across.crossVectors(p.normal,this.forward);
     const count=Math.min(12,Math.floor(source.budget));
     source.budget%=1;
     for(let j=0;j<count;j++){
       const spark=this.particles[this.cursor++%slots];
       if(spark.life<=0)this.live++;
       spark.p.copy(p.point).addScaledVector(p.normal,.004);
       spark.heat=.55+.45*heat;spark.life=.18+(.10+.21*Math.random())*heat;
       spark.age=spark.bounces=0;
       spark.v.copy(this.forward).multiplyScalar(p.slip*(.16+.26*Math.random()))
         .addScaledVector(this.across,(Math.random()-.5)*(3+5*heat))
         .addScaledVector(p.normal,-(.7+Math.random()*(1.6+heat*3)));
     }
   }
 }

 update(dt:number,cruise:Cruise){
   if(cruise.recovering || cruise.status==='idle' || cruise.status==='complete'){
     if(this.live || this.trails.visible)this.clear();
     return;
   }
   if(cruise.status!=='running' || !this.live)return;
   const {track}=cruise;
   let count=0;
   for(const spark of this.particles){
     if(spark.life<=0)continue;
     spark.life-=dt;spark.age+=dt;
     if(spark.life<=0)continue;
     const {v,p}=spark;
     v.y-=9.81*dt;p.addScaledVector(v,dt);
     const hit=track.surface?.contact(p);
     const road=track.surface?hit?.height:track.getSurfaceHeightAt(p);
     if(road!==undefined && p.y<road+.002){
       p.y=road+.002;
       const normal=hit?.normal??up,incoming=v.dot(normal);
       if(incoming<0){
         v.addScaledVector(normal,-1.62*incoming).multiplyScalar(.84);
         spark.heat*=.92;
         if(++spark.bounces>4){spark.life=0;continue;}
       }
     }
     const fade=spark.heat*Math.min(1,spark.life/.09);
     this.intensity.setX(count,fade);this.heads.setXYZ(count,p.x,p.y,p.z);
     const length=Math.min(spark.age,.014+.012*fade);
     for(let k=4*count;k<4*count+4;k++){
       this.positions.setXYZ(k,p.x,p.y,p.z);
       this.ends.setXYZ(k,p.x-v.x*length,p.y-v.y*length,p.z-v.z*length);
       this.power.setX(k,fade);
     }
     count++;
   }
   this.live=count;
   this.trails.visible=count>0;
   this.geometry.setDrawRange(0,count*6);this.glowGeometry.setDrawRange(0,count);
   if(count){
     this.positions.needsUpdate=this.ends.needsUpdate=this.power.needsUpdate=true;
     this.heads.needsUpdate=this.intensity.needsUpdate=true;
   }
 }
}
