import * as T from 'three';
import {shadeSize,shadeSpan,type Woodland} from './SpaWoodland';
import type {TrackShadows} from './TrackShadows';

type Program=Parameters<T.Material['onBeforeCompile']>[0];

// Low-frequency cloud banks and their projection use the same horizontal
// coordinate system. Cloud shadows stay fixed in the world during a pan.
export const cloudBanks=`
 float bank(vec2 ground){
   vec2 q=ground*.006;
   return smoothstep(-.14,1.42,sin(q.x+.52*sin(q.y))+.63*sin(q.y+.37*q.x)+.39*sin(dot(q,vec2(1.8,-1.2))));
 }`;

const parameters=`
 uniform vec3 circuitSun;
 uniform vec2 cloudTravel;
 uniform float skyWet;
 varying vec4 valley;
 varying vec2 weatherLight;`;

// Estimate open sky on vertices, including those in vehicle-local or
// instanced meshes. Distances in map space are independent of display scale.
const sampleLight=`
 vec3 delta=mvPosition.xyz*mat3(viewMatrix);
 vec3 ground=(cameraPosition+delta)*shelterTransform.w;
 vec2 mapUV=(ground.xz-shelterTransform.xy)/${shadeSpan.toFixed(1)}+.5;
 float shelter=texture2D(treeCover,mapUV).r;
 float above=clamp((ground.y+cameraPosition.y*shelterTransform.w)*.005+.42,0.,1.);
 float path=length(delta)*shelterTransform.w;
 vec2 skyUV=ground.xz+(730.-ground.y)*circuitSun.xz/max(.1,circuitSun.y)+cloudTravel;
 float cloud=bank(skyUV);
 float beam=1.-(.38+.15*skyWet)*cloud;
 float intoSun=max(0.,dot(delta,circuitSun)/max(length(delta),.001));
 float scatter=intoSun*intoSun;
 scatter*=scatter;
 float valleyMist=mix(1.23,.77,above);
 float reach=path*(.00085+.0048*skyWet*skyWet)*valleyMist;
 float mist=1.-exp(-reach*(.53+.56*smoothstep(55.,750.,path)+reach*.86));
 vec3 air=mix(vec3(.622,.706,.801),vec3(.82,.855,.87),smoothstep(100.,1250.,path));
 air+=vec3(.212,.159,.089)*scatter*beam*(1.-skyWet);
 valley=vec4(mix(air,vec3(.674,.72,.741),skyWet),mist);
 weatherLight=mix(vec2(beam,shelter),vec2(1.,0.),shelterTransform.z);
 valley.a*=1.-shelterTransform.z;`;

const illuminate=`
 float coverSky=weatherLight.y;
 float sunGain=weatherLight.x;
 reflectedLight.directDiffuse*=sunGain;
 reflectedLight.directSpecular*=sunGain;
 // Soft occlusion remains under clouds. Retain some warm reflected sunlight
 // beside a sunlit building rather than multiplying the entire colour by AO.
 reflectedLight.indirectDiffuse*=1.-coverSky*vec3(.54,.49,.42)
   +vec3(.15,.089,.039)*coverSky*sunGain*(1.-skyWet);
 reflectedLight.indirectSpecular*=1.-coverSky*.57;`;

const mist=`
 #ifdef USE_FOG
   gl_FragColor.rgb=mix(gl_FragColor.rgb,valley.rgb,valley.a);
 #endif`;

export class CircuitLight{
 private readonly empty=new T.DataTexture(new Uint8Array(1),1,1,T.RedFormat);
 private readonly uniforms={
   circuitSun:{value:new T.Vector3()},skyWet:{value:0},treeCover:{value:this.empty},
   cloudTravel:{value:new T.Vector2()},shelterTransform:{value:new T.Vector4(0,0,0,1)}
 };
 get ready(){return !!this.cover;}
 get travel(){return this.uniforms.cloudTravel.value;}
 private readonly ahead=new T.Vector3();
 private readonly restore:(()=>void)[]=[];
 shieldLight=0;
 private ev=0;
 private cover?:Woodland['shelter'];
 constructor(sun:T.Vector3){this.uniforms.circuitSun.value=sun;this.empty.needsUpdate=true;}
 reset(){
   const u=this.uniforms;
   if(u.treeCover.value!==this.empty)u.treeCover.value.dispose();
   u.treeCover.value=this.empty;
   u.shelterTransform.value.set(0,0,0,1);
   this.cover=undefined;
   this.travel.set(0,0);
   this.ev=this.shieldLight=0;
   this.focus();
 }
 install({shelter,centre}:Woodland){
   this.cover=shelter;
   const tex=new T.DataTexture(shelter,shadeSize,shadeSize,T.RedFormat);
   tex.minFilter=tex.magFilter=T.LinearFilter;
   tex.needsUpdate=true;
   this.uniforms.treeCover.value=tex;
   this.uniforms.shelterTransform.value.setX(centre[0]).setY(centre[1]);
 }
 // Sample only the low-frequency sky loss ahead, before tonemapping. The
 // dashboard, start LEDs and spray should never drive the exposure.
 update(camera:T.Camera,scale:number,dt:number,wet:number,windX:number,windZ:number,hide=false){
   const {shelterTransform,cloudTravel,skyWet,circuitSun}=this.uniforms;
   const origin=shelterTransform.value;
   origin.w=1/scale;origin.z=hide?1:0;skyWet.value=wet;
   cloudTravel.value.x-=windX*dt;cloudTravel.value.y-=windZ*dt;
   const view=camera.getWorldDirection(this.ahead),p=camera.position;
   const cover=(d:number)=>{
     if(!this.cover)return 0;
     const x=((p.x*origin.w+view.x*d-origin.x)/shadeSpan+.5)*shadeSize-.5;
     const z=((p.z*origin.w+view.z*d-origin.y)/shadeSpan+.5)*shadeSize-.5;
     const a=Math.floor(x),b=Math.floor(z);
     if(a<0||a>=shadeSize-1||b<0||b>=shadeSize-1)return 0;
     const i=b*shadeSize+a,j=i+shadeSize;
     return T.MathUtils.lerp(T.MathUtils.lerp(this.cover[i],this.cover[i+1],x-a),
       T.MathUtils.lerp(this.cover[j],this.cover[j+1],x-a),z-b)/255;
   };
   const shade=.45*cover(12)+.35*cover(30)+.2*cover(54);
   // Mirror the low-frequency cloud function at the eye. The optics
   // only need a scalar incident intensity, not a frame readback.
   const sun=circuitSun.value,d=(730-p.y*origin.w)/Math.max(.1,sun.y);
   const x=.006*(p.x*origin.w+d*sun.x+cloudTravel.value.x);
   const z=.006*(p.z*origin.w+d*sun.z+cloudTravel.value.y);
   const cloud=T.MathUtils.smoothstep(Math.sin(x+.52*Math.sin(z))+.63*Math.sin(z+.37*x)
     +.39*Math.sin(1.8*x-1.2*z),-.14,1.42);
   this.shieldLight=(1-wet)*(1-.86*shade)*(1-.38*cloud);
   const glare=Math.max(0,view.dot(circuitSun.value))**5;
   const target=.27*shade-.24*glare*(1-wet)-.09*Math.max(0,view.y);
   this.ev=T.MathUtils.damp(this.ev,target,target<this.ev?5.8:3.1,dt);
   return 1.035*2**this.ev;
 }
 // Use a finite camera-to-car corridor, not an infinite ray. All four
 // vertices of a card share the same footprint, so a cut cannot slice a
 // trunk in half. Shadow maps deliberately keep the original foliage.
 private readonly subject={value:new T.Vector4(0,0,0,0)};
 focus(car?:T.Group){
   if(!car){this.subject.value.w=0;return;}
   const {x,y,z}=car.position;
   this.subject.value.set(x,y,z,car.scale.x);
 }
 bindFoliage(shader:Program){
   shader.uniforms.broadcastCar=this.subject;
   shader.vertexShader=`
     attribute vec3 footprint;
     uniform vec4 broadcastCar;
     varying float treeFade;
   `+shader.vertexShader.replace('#include <project_vertex>',`
     #include <project_vertex>
     treeFade=1.;
     if(broadcastCar.w>0.){
       vec2 axis=broadcastCar.xz-cameraPosition.xz;
       vec2 offset=(modelMatrix*vec4(footprint.x,0.,footprint.y,1.)).xz-cameraPosition.xz;
       float t=clamp(dot(offset,axis)/max(dot(axis,axis),.0001),0.,1.);
       float gap=(length(offset-t*axis)-footprint.z*length(modelMatrix[0].xyz))/broadcastCar.w;
       // Include wings and some lead room for the pan, even at a hairpin.
       treeFade=smoothstep(1.8+3.*t,5.8+3.*t,gap);
       if(treeFade==0.)gl_Position=vec4(2.,2.,2.,1.);
     }`);
   shader.fragmentShader='varying float treeFade;\n'+shader.fragmentShader.replace(
     '#include <alphatest_fragment>', 'diffuseColor.a*=treeFade;\n#include <alphatest_fragment>');
 }
 bind(shader:Program,unlit=false){
   Object.assign(shader.uniforms,this.uniforms);
   shader.vertexShader=parameters+cloudBanks+'uniform sampler2D treeCover; uniform vec4 shelterTransform;\n'+
     shader.vertexShader.replace('#include <project_vertex>','#include <project_vertex>\n'+sampleLight);
   shader.fragmentShader=parameters+'\n'+shader.fragmentShader.replace('#include <fog_fragment>',mist);
   if(unlit){
     shader.fragmentShader=shader.fragmentShader.replace('#include <opaque_fragment>',`
       outgoingLight*=mix(vec3(.60,.71,.79),vec3(1.11,1.08,1.),weatherLight.x*(1.-.70*skyWet));
       outgoingLight*=1.-.28*weatherLight.y;
       #include <opaque_fragment>`);
   }else shader.fragmentShader=shader.fragmentShader.replace('#include <lights_fragment_end>',
     '#include <lights_fragment_end>\n'+illuminate);
 }
 // The vehicle persists across circuits. Preserve panel-water, tyre and
 // emissive program hooks and give them back when the renderer closes.
 bindCar(car:T.Group,shadows:TrackShadows){
   const seen=new Set<T.Material>();
   car.traverse(o=>{
     if(!(o instanceof T.Mesh))return;
     for(const mat of Array.isArray(o.material)?o.material:[o.material]){
       if(!(mat instanceof T.MeshStandardMaterial)||mat.transparent||seen.has(mat))continue;
       seen.add(mat);
       const compile=mat.onBeforeCompile,cache=mat.customProgramCacheKey,key=mat.customProgramCacheKey();
       mat.customProgramCacheKey=()=>key+'-circuit-car';
       mat.onBeforeCompile=(shader,renderer)=>{
         compile.call(mat,shader,renderer);
         this.bind(shader);shadows.bind(shader,false);
       };
       mat.needsUpdate=true;
       this.restore.push(()=>{
         mat.onBeforeCompile=compile;mat.customProgramCacheKey=cache;
         // Three caches programs per material but retains one uniform table.
         // Drop the compiled variants before a return visit can reuse stale
         // shelter or weather handles. Material textures belong to the car.
         mat.dispose();mat.needsUpdate=true;
       });
     }
   });
 }
 dispose(){
   for(const release of this.restore)release();
   this.restore.length=0;
   this.reset();
   this.empty.dispose();
 }
}
