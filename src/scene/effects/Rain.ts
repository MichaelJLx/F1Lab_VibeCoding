import type {TrackSurface} from '../../tracks/TrackSurface';
import * as T from 'three';

// Preserve the motion-depth channel in the resolved frame. Only RGB receives rain.
export const wetBlend={
 blending:T.CustomBlending,blendSrc:T.SrcAlphaFactor,blendDst:T.OneMinusSrcAlphaFactor,
 blendSrcAlpha:T.ZeroFactor,blendDstAlpha:T.OneFactor
} as const;

// Camera-centred, world-anchored periodic volume. The streak is the
// displacement of the drop relative to the eye during exposure.
const capacity=12500,sites=128;
// The first four instances at each sampled site share a world-space strike.
// The others are the distant rain volume. Keep one draw and a fixed budget.
class Impacts {
 readonly attribute=new T.InstancedBufferAttribute(new Float32Array(capacity),4,false,4)
   .setUsage(T.DynamicDrawUsage);
 private point=new T.Vector3();
 private forward=new T.Vector3();
 private cursor=0;
 private budget=0;
 private state=926;
 private random(){
   this.state=(Math.imul(this.state,1664525)+1013904223)>>>0;
   return this.state/4294967296;
 }
 clear(){
   this.attribute.array.fill(0,0,sites*4);
   this.cursor=this.budget=0;
   this.upload();
 }
 private upload(){
   this.attribute.clearUpdateRanges();
   this.attribute.addUpdateRange(0,sites*4);
   this.attribute.needsUpdate=true;
 }
 update(surface:TrackSurface,eye:T.Vector3,camera:T.Camera,velocity:T.Vector3,dt:number,time:number,rate:number){
   if(dt<=0)return;
   this.budget+=dt*440*rate;
   const count=Math.min(16,Math.floor(this.budget));
   if(!count)return;
   this.budget%=1;
   const f=this.forward.set(0,0,-1).applyQuaternion(camera.quaternion);
   f.y=0;f.normalize();
   for(let i=0;i<count;i++){
     const range=1.1+9*this.random(),side=(this.random()-.5)*Math.min(13,range*2.7);
     // Sample ahead by the time to impact. Query geometry only at birth,
     // at the level nearest the eye on multi-level circuits.
     const p=this.point.copy(eye).addScaledVector(f,range).addScaledVector(velocity,.086);
     p.x+=side*f.z;p.z-=side*f.x;
     const hit=surface.query(p);
     if(!hit||Math.abs(p.y-hit.height)>6)continue;
     this.attribute.setXYZW(this.cursor,p.x,hit.height+.003,p.z,time+.082-this.random()*dt);
     this.cursor=(this.cursor+1)%sites;
   }
   this.upload();
 }
}
export class Rain {
 private impacts=new Impacts();
 private lastEye=new T.Vector3();
 private lastView='';
 private uniforms={
   wind:{value:new T.Vector2()},drift:{value:new T.Vector2()},eye:{value:new T.Vector3()},velocity:{value:new T.Vector3()},
   cockpit:{value:false},seconds:{value:0},intensity:{value:0},scale:{value:1},
 };
 readonly mesh:T.Mesh<T.InstancedBufferGeometry,T.ShaderMaterial>;
 constructor(scale:number){
   this.uniforms.scale.value=scale;
   const geometry=new T.InstancedBufferGeometry();
   geometry.setAttribute('position',new T.Float32BufferAttribute([-1,-1,0,1,-1,0,1,1,0,-1,1,0],3));
   geometry.setAttribute('impact',this.impacts.attribute);
   geometry.setIndex([0,1,2,0,2,3]);
   const seeds=new Float32Array(4*capacity);
   let state=37;
   for(let i=0;i<seeds.length;i++){
     state=(Math.imul(state,1664525)+1013904223)>>>0;
     seeds[i]=state/4294967296;
   }
   geometry.setAttribute('seed',new T.InstancedBufferAttribute(seeds,4));
   const material=new T.ShaderMaterial({
     transparent:true,depthWrite:false,side:T.DoubleSide,forceSinglePass:true,...wetBlend,
     uniforms:this.uniforms,
     vertexShader:`
       attribute vec4 seed,impact;
       uniform vec3 eye,velocity;
       uniform bool cockpit;
       uniform vec2 wind,drift;
       uniform float seconds,intensity,scale;
       varying vec2 local;
       varying float opacity;
       void main(){
         vec3 box=vec3(32.,17.,32.);
         // Integrate wind separately: a change of weather must not replay
         // the entire elapsed flight at the new velocity.
         float carry=1.-.23*seed.w;
         vec3 fall=vec3(wind.x*carry,-4.8-4.4*seed.w,wind.y*carry);
         vec3 travel=vec3(drift.x*carry,seconds*fall.y,drift.y*carry);
         vec3 delta=mod(seed.xyz*box+travel-eye+.5*box,box)-.5*box;
         float splash=0.;
         if(gl_InstanceID<${sites*4} && impact.w>0.){
           float t=seconds-impact.w;
           int part=gl_InstanceID%4;
           if((part==0 && t>0.)||(part>0 && (t<0.||t>.16))){
             gl_Position=vec4(2.,2.,2.,1.);return;
           }
           delta=impact.xyz-eye;
           if(part==0)delta+=fall*t;
           else{
             // A few secondary droplets, then ballistic fall. The lateral
             // impulse follows the incoming rain, tiny ejecta drift faster.
             float a=seed.y*6.283;
             vec2 lateral=vec2(cos(a),sin(a))*(.24+.48*seed.x)+wind*(.065+.12*seed.z);
             float up=.42+.36*seed.w;
             if(t>up/4.905){gl_Position=vec4(2.,2.,2.,1.);return;}
             delta+=vec3(lateral.x,up-4.905*t,lateral.y)*t;
             fall=vec3(lateral.x,up-9.81*t,lateral.y);
             splash=1.-smoothstep(.035,.15,t);
           }
         }
         vec3 view=mat3(viewMatrix)*delta;
         float distance2=dot(delta,delta);
         if(view.z>=-.05 || distance2>=256. || (cockpit&&distance2<1.32&&splash==0.)){
           gl_Position=vec4(2.,2.,2.,1.);return;
         }
         float d=sqrt(distance2);
         vec3 streak=mat3(viewMatrix)*(fall-velocity)*(.0022+.003*seed.z);
         vec2 dir=streak.xy-streak.z*view.xy/min(-.15,view.z);
         vec2 tangent=dir*inversesqrt(dot(dir,dir)+1e-9);
         float size=mix(.002,.005,seed.w)+.00044*d;
         // Broader, softer circles of confusion close to the focal plane of the lens.
         size+=.009*(1.-smoothstep(.2,2.2,d));
         // Fast nearby rain goes out of focus. Bound the projected smear
         // in cockpit views and leave actual visor impacts to the lens.
         float span=length(dir);
         size*=1.+.23*splash;
         if(cockpit)span=min(span,(.004+.009*seed.w)*max(.1,-view.z));
         view.xy+=tangent*position.y*(.5*span+size)+vec2(-tangent.y,tangent.x)*size*position.x;
         opacity=(.12+.34*seed.w)*(.5+.5*intensity)*smoothstep(.18,1.45,d)*(1.-smoothstep(7.,16.,d));
         opacity*=inversesqrt(1.+length(dir)*3.5);
         if(cockpit)opacity*=.62*smoothstep(1.15,3.8,d);
         opacity*=1.-smoothstep(6.,8.5,abs(delta.y));
         opacity+=splash*.42*(1.-smoothstep(4.,12.,d));
         local=position.xy;
         gl_Position=projectionMatrix*vec4(view*scale,1.);
       }`,
     fragmentShader:`
       varying vec2 local;
       varying float opacity;
       void main(){
         float alpha=exp(-3.8*local.x*local.x)*(1.-smoothstep(.25,1.,abs(local.y)))*opacity;
         gl_FragColor=vec4(.76,.84,.90,alpha);
       }`
   });
   this.mesh=new T.Mesh(geometry,material);
   this.mesh.name='Rain volume';this.mesh.visible=false;this.mesh.frustumCulled=false;
   this.mesh.renderOrder=12;
   this.mesh.raycast=()=>{};
 }
 update(camera:T.Camera,mode:string,dt:number,intensity:number,quality:number,windX=0,windZ=0,surface?:TrackSurface){
   this.mesh.visible=intensity>0;
   if(!this.mesh.visible){if(this.lastView)this.impacts.clear();this.lastView='';return;}
   const u=this.uniforms;
   u.cockpit.value=mode==='helmet'||mode==='onboard';
   u.wind.value.set(windX,windZ);
   u.eye.value.copy(camera.position).divideScalar(u.scale.value);
   if(dt>0){
     const v=u.velocity.value.subVectors(u.eye.value,this.lastEye).divideScalar(dt);
     if(this.lastView!==mode||v.lengthSq()>150*150)v.setScalar(0);
     u.seconds.value+=dt;
     u.drift.value.addScaledVector(u.wind.value,dt);
     if(surface)this.impacts.update(surface,u.eye.value,camera,v,dt,u.seconds.value,intensity*quality);
   }
   this.lastEye.copy(u.eye.value);this.lastView=mode;
   u.intensity.value=intensity;
   this.mesh.geometry.instanceCount=Math.round(capacity*intensity*Math.min(quality,1));
 }
}
