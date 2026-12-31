import * as T from 'three';
import type {CircuitTrack} from '../../tracks/CircuitTrack';
import {FrameBudget} from '../FrameBudget';
import {CircuitLight,cloudBanks} from './SpaLight';
import {Scenery} from './Scenery';

// One sky for the background and the low-frequency reflections on paint and glass.
function atmosphere(direction:T.Vector3){
 const pixels=new Uint8Array(256*256);
 let seed=249;
 for(let i=0;i<pixels.length;i++){seed=(Math.imul(seed,1664525)+1013904223)>>>0;pixels[i]=seed>>>24;}
 const noise=new T.DataTexture(pixels,256,256,T.RedFormat);
 noise.wrapS=noise.wrapT=T.RepeatWrapping;noise.generateMipmaps=true;
 noise.minFilter=T.LinearMipmapLinearFilter;noise.magFilter=T.LinearFilter;noise.needsUpdate=true;
 const sky=new T.Mesh(new T.SphereGeometry(1,32,16),new T.ShaderMaterial({
   uniforms:{probe:{value:false},eye:{value:new T.Vector3()},travel:{value:new T.Vector2()},overcast:{value:0},sun:{value:direction},cloud:{value:noise}},
   side:T.BackSide,depthWrite:false,
   vertexShader:`varying vec3 ray;
   void main(){
     ray=position;
     gl_Position=(projectionMatrix*vec4(mat3(viewMatrix)*position,1.)).xyww;
   }`,
   fragmentShader:`uniform float overcast;uniform vec3 sun;uniform sampler2D cloud;varying vec3 ray;
   uniform bool probe;
   uniform vec2 travel;uniform vec3 eye;
   ${cloudBanks}
   void main(){
     vec3 d=normalize(ray);
     float y=max(d.y,0.);
     float mu=max(dot(d,sun),0.);
     vec2 sky=probe?730.*d.xz/max(y,.06):eye.xz+(730.-eye.y)*d.xz/max(y,.06)+travel;
     vec2 st=sky*.000017;
     float billow=.5*texture2D(cloud,st).r+.27*texture2D(cloud,st*2.2).r+
        .15*texture2D(cloud,st*5.3).r+.08*texture2D(cloud,st*11.8).r;
     vec3 storm=vec3(.43,.49,.55)*(.98+.85*(billow-.5)-.22*y);
     vec3 c=storm;
     if(overcast<1.){
       float bankCover=bank(sky);
       float mask=smoothstep(.39,.69,billow+.34*bankCover-.115);
       float altitude=1.-exp(-3.6*y);
       vec3 blue=mix(vec3(.63,.77,.99),vec3(.042,.174,.465),altitude);
       vec3 vapour=mix(vec3(1.66,1.57,1.42),vec3(.42,.51,.65),smoothstep(.39,.93,billow+bankCover*.22));
       vapour+=vec3(1.3,1.15,.98)*pow(mu,12.)*(1.-.79*mask);
       c=mix(blue,vapour,mask);
       c+=vec3(1.,.83,.60)*(.64*pow(mu,8.)+1.9*pow(mu,163.)+
          (probe?0.:16.*smoothstep(.99989,.99998,mu)))*(1.-.6*mask);
       c=mix(c,storm,overcast);
     }
     c=mix(vec3(.76,.845,.96)-vec3(.33,.34,.39)*overcast,c,smoothstep(.02,.19,y));
     c=mix(vec3(.066,.071,.049),c,smoothstep(-.10,.01,d.y));
     gl_FragColor=vec4(c,1.);
     #include <tonemapping_fragment>
     #include <colorspace_fragment>
     // Match the horizon to fully attenuated scenery across the skyline.
     gl_FragColor.rgb=mix(gl_FragColor.rgb,vec3(.69,.74,.755),overcast*(1.-smoothstep(.04,.4,y)));
   }`
 }));
 sky.frustumCulled=false;sky.renderOrder=999;sky.raycast=()=>{};
 return {sky,noise};
}

export class Daylight{
 readonly direction=new T.Vector3(.65,.59,-.45).normalize();
 private sun=new T.DirectionalLight(0xfff1dc,3.48);
 private sky=atmosphere(this.direction);
 private landscape?:Scenery;
 readonly light=new CircuitLight(this.direction);
 private readonly skies=new Map<number,T.WebGLRenderTarget>();
 private readonly initialAzimuth=Math.atan2(-.45,.65);
 private skyLight=new T.HemisphereLight(0xc8dfff,0x928677,.83);
 private haze=new T.FogExp2(0xdde6ec,.00078);
 private seconds=0;
 private previous=new T.Matrix4();
 private dirty=true;
 private budget=new FrameBudget();
 private deviceRatio=1;
 constructor(private renderer:T.WebGLRenderer,private scene:T.Scene){
   scene.onBeforeRender=(_renderer,_scene,camera)=>this.landscape?.prepare(camera);
   const {sun}=this;
   renderer.toneMapping=T.ACESFilmicToneMapping;
   renderer.toneMappingExposure=1.02;
   renderer.shadowMap.enabled=true;
   renderer.shadowMap.type=T.PCFShadowMap;
   renderer.shadowMap.autoUpdate=false;
   sun.castShadow=true;
   sun.shadow.mapSize.setScalar(1024);
   Object.assign(sun.shadow.camera,{left:-6,right:6,top:6,bottom:-6,near:1,far:45});
   sun.shadow.camera.updateProjectionMatrix();
   sun.shadow.bias=-.00016;sun.shadow.normalBias=.014;sun.shadow.radius=1.6;
   sun.position.copy(this.direction).multiplyScalar(22);
   scene.add(this.sky.sky,sun,sun.target,this.skyLight);
   scene.fog=this.haze;
 }
 // Capture the sky alone, never the car, track or the analytic solar disc.
 // Three distinct films are possible. Reuse each convolution for the session.
 private environment(){
   const u=this.sky.sky.material.uniforms;
   // Bound the cache even if a future mode feeds continuously varying film.
   const key=this.overcast<.24?0:this.overcast<.75 ? .49 : 1;
   let env=this.skies.get(key);
   if(!env){
     const sphere=this.sky.sky.clone(),sky=new T.Scene(),generator=new T.PMREMGenerator(this.renderer);
     const dir=u.sun.value,cover=u.overcast.value;
     sky.add(sphere);
     u.probe.value=true;u.overcast.value=key;
     u.sun.value=new T.Vector3(.65,.59,-.45).normalize();
     try{
       env=generator.fromScene(sky,0,.1,10,{size:64});
       this.skies.set(key,env);
     }finally{
       u.probe.value=false;u.overcast.value=cover;u.sun.value=dir;generator.dispose();
     }
   }
   this.scene.environment=env.texture;
   this.scene.environmentIntensity=.72-.17*this.overcast;
 }
 private overcast=0;
 setWater(track:CircuitTrack,water:number){
   const wet=this.overcast=Math.min(1,water*1.75);
   const mat=track.road.material as T.MeshStandardMaterial;
   mat.roughness=1-.18*wet;
   this.sky.sky.material.uniforms.overcast.value=wet;
   this.haze.color.setHex(0xc0d3e6).lerp(new T.Color(0xacb6c1),wet);
   mat.color.setHex(0x636567).multiplyScalar(1-.29*wet);
   mat.envMapIntensity=.37+.19*wet;
   this.sun.intensity=3.48-3.14*wet;
   this.environment();
   this.dirty=true;
 }
 attach(track:CircuitTrack,path:T.CatmullRomCurve3,water:number){
   this.landscape?.dispose();
   this.light.reset();
   this.landscape=Scenery.load(track,this.light,path);
   this.setWater(track,water);
   track.road.traverse(o=>{if(o instanceof T.Mesh)o.receiveShadow=true;});
   track.curbs.receiveShadow=true;
   this.dirty=true;
 }
 bind(car:T.Group){
   // Skip internal electronics, transparent overlays and artificial contact patches.
   for(const name of ['body','floor','front-wing','rear-wing','FL','FR','RL','RR']){
     car.getObjectByName(name)?.traverse(o=>{
       if(o instanceof T.Mesh && o.material instanceof T.MeshStandardMaterial && !o.material.transparent){
         o.castShadow=true;o.receiveShadow=true;
       }
     });
   }
   this.dirty=true;
 }
 resize(width:number,height:number){
   this.deviceRatio=Math.max(1,Math.min(devicePixelRatio,2,Math.sqrt(3500000/(width*height))));
   this.renderer.setPixelRatio(this.deviceRatio);
 }
 update(camera:T.PerspectiveCamera,car:T.Group|undefined,dt:number,running:boolean,hide:boolean,wing:number,flowVisible=false,windX=0,windZ=0){
   const distance=car?camera.position.distanceTo(car.position):0;
   const outside=!!this.landscape && !hide;
   this.sky.sky.visible=outside;
   // Keep the same shader variant on inspection and circuit changes.
   this.haze.density=outside ? (.00116+.0067*this.overcast*this.overcast)/(1+Math.max(0,camera.position.y-110)*.006) : 0;
   this.skyLight.groundColor.setHex(hide?0xe5e3dc:0x928677);
   this.skyLight.intensity=hide?2.3:.83+.72*this.overcast;
   this.landscape?.update(outside);
   if(!car)return;
   // Drift through the afternoon in simulation time, never rotate the sun with the car.
   if(running){
     this.seconds+=dt;
   }
   if(running||this.dirty){
     const angle=.000073*this.seconds;
     this.direction.set(.65*Math.cos(angle)+.45*Math.sin(angle),.59-.14*Math.sin(angle),.65*Math.sin(angle)-.45*Math.cos(angle)).normalize();
   }
   const exposure=this.light.update(camera,car.scale.x,running?dt:0,this.overcast,windX,windZ,hide);
   this.renderer.toneMappingExposure=hide?1.02:exposure;
   this.sky.sky.material.uniforms.travel.value.copy(this.light.travel);
   this.sky.sky.material.uniforms.eye.value.copy(camera.position).multiplyScalar(1/car.scale.x);
   this.scene.environmentRotation.y=this.initialAzimuth-Math.atan2(this.direction.z,this.direction.x);
   const visible=!hide && distance<220;
   this.sun.shadow.intensity=visible?1:0;
   car.updateMatrix();
   if(!visible){
     this.dirty=true;
     this.sun.position.copy(this.sun.target.position).addScaledVector(this.direction,22);
   }
   if(visible && (this.dirty || running || !this.previous.equals(car.matrix) || wing!==this.lastWing)){
     this.sun.target.position.copy(car.position);
     this.sun.position.copy(car.position).addScaledVector(this.direction,22);
     this.renderer.shadowMap.needsUpdate=true;
     this.previous.copy(car.matrix);this.lastWing=wing;this.dirty=false;
   }
   const minimum=flowVisible && this.deviceRatio>=1.75 ? .625 : .7;
   this.budget.update(dt,running,minimum,this.gpuMs);
 }
 // In heavy rain the full-resolution lens pass is independent of the
 // dynamic scene viewport. Allow one more step only under sustained load.
 get sceneScale(){return Math.max((this.overcast>.65?.76:.85)/this.deviceRatio,this.budget.quality);}
 gpuMs?:number;
 private lastWing=-1;
 dispose(){
   this.light.dispose();
   for(const env of this.skies.values())env.dispose();
   this.landscape?.dispose();this.sun.shadow.dispose();this.sky.noise.dispose();
 }
}
