import * as T from 'three';
import {floorSamples,rootClearance,staticDrop} from '../../simulation/vehicle/AeroPlatform';
import type {Cruise} from '../../simulation/driving/Cruise';

const slots=160;
export class SkidSparks {
 private positions=new Float32Array(slots*6);
 private geometry=new T.BufferGeometry();
 readonly trails=new T.LineSegments(this.geometry,new T.LineBasicMaterial({vertexColors:true,depthWrite:false,transparent:true,blending:T.AdditiveBlending}));
 private particles=Array.from({length:slots},()=>({p:new T.Vector3(),v:new T.Vector3(),life:0,bounces:0}));
 private heads=new Float32Array(slots*3);
 private intensity=new Float32Array(slots);
 private glowGeometry=new T.BufferGeometry();
 private colors=new Float32Array(slots*6);
 private cursor=0;
 private remainder=0;
 private contact=new T.Vector3();private hit=new T.Vector3();
 constructor(scale:number){
   const colors=this.colors;
   for(let i=0;i<slots;i++)colors.set([1,.83,.40,1,.25,.025],i*6);
   this.geometry.setAttribute('position',new T.BufferAttribute(this.positions,3).setUsage(T.DynamicDrawUsage));
   this.geometry.setAttribute('color',new T.BufferAttribute(colors,3).setUsage(T.DynamicDrawUsage));
   this.glowGeometry.setAttribute('position',new T.BufferAttribute(this.heads,3).setUsage(T.DynamicDrawUsage));
   this.glowGeometry.setAttribute('intensity',new T.BufferAttribute(this.intensity,1).setUsage(T.DynamicDrawUsage));
   const glow=new T.Points(this.glowGeometry,new T.ShaderMaterial({
     transparent:true,depthWrite:false,blending:T.AdditiveBlending,
     vertexShader:`attribute float intensity;varying float brightness;void main(){brightness=intensity;
       vec4 eye=modelViewMatrix*vec4(position,1.);
       gl_Position=projectionMatrix*eye;
       gl_PointSize=clamp(90./max(1.,-eye.z),1.,7.);
     }`,
     fragmentShader:`varying float brightness;void main(){
       float radius=length(gl_PointCoord-.5)*2.;
       float light=1.-smoothstep(.05,1.,radius);
       gl_FragColor=vec4(mix(vec3(1.,.32,.035),vec3(1.,.96,.76),light*light),light*brightness);
     }`
   }));
   glow.frustumCulled=false;this.trails.add(glow);
   this.trails.scale.setScalar(scale);this.trails.frustumCulled=false;this.trails.visible=false;
 }
 private forward=new T.Vector3();
 private blocks=floorSamples.map(([x,y,z])=>new T.Vector3(x,y-.30,z));
 private frame=new T.Matrix4();
 private rotation=new T.Quaternion();
 private tilt=new T.Euler();
 private origin=new T.Vector3();
 private unit=new T.Vector3(1,1,1);
 private peak=0;
 private budget=0;
 private scraping=false;
 private sampled=false;

 clear(){
   for(const p of this.particles)p.life=0;
   this.remainder=this.peak=this.budget=0;
   this.sampled=this.scraping=this.trails.visible=false;
   this.geometry.setDrawRange(0,0);this.glowGeometry.setDrawRange(0,0);
 }

 // Same sprung transform as Inspector.placeCar, in metres. Record a brief
 // contact even when the chassis rebounds before the next rendered frame.
 sample(cruise:Cruise,pose:ReturnType<Cruise['pose']>,step:number){
   this.sampled=true;
   if(cruise.speed<=5 || cruise.recovering)return;
   const s=cruise.dynamics.suspension;
   this.origin.set(0,.30-staticDrop+s.heave,0).applyQuaternion(pose.quaternion).add(pose.position);
   this.origin.y+=rootClearance;
   this.rotation.setFromEuler(this.tilt.set(s.pitch,0,s.roll,'YXZ')).premultiply(pose.quaternion);
   this.frame.compose(this.origin,this.rotation,this.unit);
   this.measure(cruise,this.frame,1,step);
 }

 private measure(cruise:Cruise,frame:T.Matrix4,scale:number,step:number){
   let depth=0;
   for(const block of this.blocks){
     const p=this.contact.copy(block).applyMatrix4(frame).divideScalar(scale);
     const height=cruise.track.getSurfaceHeightAt(p);
     if(height===undefined || height<=p.y)continue;
     depth=Math.max(depth,height-p.y);
     if(depth>this.peak){
       this.peak=depth;
       this.hit.copy(p);this.hit.y=height+.003;
       this.forward.set(0,0,1).transformDirection(frame);
     }
   }
   if(depth>0){
     const severity=Math.min(1,Math.sqrt(depth/.009));
     this.budget+=step*cruise.speed*severity*(1+3*severity);
   }
 }

 update(dt:number,cruise:Cruise,chassis:T.Group,scale:number,preview:boolean){
   if(preview || cruise.recovering || cruise.status==='idle' || cruise.status==='complete'){
     if(this.trails.visible || this.sampled || this.scraping)this.clear();
     return;
   }
   if(cruise.status!=='running')return;
   const {track,speed}=cruise;
   // Include the last pose after integration, without counting its time twice.
   if(speed>5){
     chassis.updateWorldMatrix(true,false);
     this.measure(cruise,chassis.matrixWorld,scale,this.sampled?0:Math.min(dt,.05));
   }
   if(this.peak>0){
     const severity=Math.min(1,Math.sqrt(this.peak/.009));
     if(!this.scraping)this.remainder=1+Math.floor(5*severity);
     this.remainder+=this.budget;
     while(this.remainder>=1){
       this.remainder--;
       const spark=this.particles[this.cursor++%slots];
       spark.p.copy(this.hit);spark.life=.12+severity*(.16+Math.random()*.16);spark.bounces=0;
       spark.v.copy(this.forward).multiplyScalar(speed*(.18+.25*Math.random()));
       spark.v.x+=Math.random()*3.2-1.6;spark.v.z+=Math.random()*3.2-1.6;
       spark.v.y-=.4+Math.random()*1.4;
     }
   }else this.remainder=0;
   this.scraping=this.peak>0;
   this.peak=this.budget=0;this.sampled=false;
   let count=0;
   for(const spark of this.particles){
     if(spark.life<=0)continue;
     spark.life-=dt;if(spark.life<=0)continue;
     spark.v.y-=9.81*dt;spark.p.addScaledVector(spark.v,dt);
     const road=track.getSurfaceHeightAt(spark.p);
     if(road!==undefined && spark.p.y<road+.002){
       spark.p.y=road+.002;
       // Reflect relative to the local road, including uphill or downhill motion.
       const normal=track.surface?.query(spark.p)?.normal;
       const incoming=normal?spark.v.dot(normal):spark.v.y;
       if(incoming<0){
         if(normal)spark.v.addScaledVector(normal,-1.52*incoming);
         else spark.v.y=-spark.v.y*.52;spark.v.x*=.77;spark.v.z*=.77;spark.bounces++;}
       if(spark.bounces>3){spark.life=0;continue;}
     }
     const fade=Math.min(1,spark.life/.07);
     this.intensity[count]=fade;
     const c=count*6;
     this.colors[c]=fade;this.colors[c+1]=.9*fade;this.colors[c+2]=.59*fade;
     this.colors[c+3]=fade*.64;this.colors[c+4]=.18*fade;this.colors[c+5]=.015*fade;
     spark.p.toArray(this.heads,count*3);
     const i=count++*6;spark.p.toArray(this.positions,i);
     this.positions[i+3]=spark.p.x-spark.v.x*.018;
     this.positions[i+4]=spark.p.y-spark.v.y*.018;
     this.positions[i+5]=spark.p.z-spark.v.z*.018;
   }
   this.trails.visible=count>0;this.geometry.setDrawRange(0,count*2);
   this.glowGeometry.setDrawRange(0,count);
   if(count){this.glowGeometry.attributes.position.needsUpdate=true;this.glowGeometry.attributes.intensity.needsUpdate=true;}
   if(count){this.geometry.attributes.position.needsUpdate=true;this.geometry.attributes.color.needsUpdate=true;}
 }
}
