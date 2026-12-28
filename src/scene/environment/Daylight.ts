import * as T from 'three';
import type {CircuitTrack} from '../../tracks/CircuitTrack';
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
   uniforms:{sun:{value:direction},cloud:{value:noise}},
   side:T.BackSide,depthWrite:false,
   vertexShader:`varying vec3 ray;
   void main(){
     ray=position;
     gl_Position=(projectionMatrix*vec4(mat3(viewMatrix)*position,1.)).xyww;
   }`,
   fragmentShader:`uniform vec3 sun;uniform sampler2D cloud;varying vec3 ray;
   void main(){
     vec3 d=normalize(ray);
     float y=max(d.y,0.);
     float mu=max(dot(d,sun),0.);
     vec3 c=mix(vec3(.76,.87,.96),vec3(.065,.26,.59),1.-exp(-3.1*y));
     vec2 uv=d.xz/(.16+y)*.028;
     float f=.53*texture2D(cloud,uv).r+.26*texture2D(cloud,uv*2.17).r+
       .14*texture2D(cloud,uv*4.53).r+.07*texture2D(cloud,uv*9.1).r;
     float cover=smoothstep(.51,.76,f)*smoothstep(.01,.22,y);
     c=mix(c,vec3(.76,.82,.89)+.64*f,cover);
     c+=vec3(1.,.91,.72)*(.36*pow(mu,9.)+1.6*pow(mu,280.)+14.*smoothstep(.99992,.99998,mu));
     c=mix(vec3(.10,.135,.072),c,smoothstep(-.17,0.,d.y));
     gl_FragColor=vec4(c,1.);
     #include <tonemapping_fragment>
     #include <colorspace_fragment>
   }`
 }));
 sky.frustumCulled=false;sky.renderOrder=999;sky.raycast=()=>{};
 return {sky,noise};
}

export class Daylight{
 readonly direction=new T.Vector3(.65,.88,-.45).normalize();
 private sun=new T.DirectionalLight(0xfff1d7,2.6);
 private sky=atmosphere(this.direction);
 private env:T.WebGLRenderTarget;
 private landscape?:Scenery;
 private skyLight=new T.HemisphereLight(0xd6ebff,0x928677,1.04);
 private haze=new T.FogExp2(0xdde6ec,.00078);
 private seconds=0;
 private previous=new T.Matrix4();
 private dirty=true;
 private quality=1;
 private averageFrameTime=0;
 private slow=0;
 private fast=0;
 private deviceRatio=1;
 constructor(private renderer:T.WebGLRenderer,scene:T.Scene){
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
   const skyScene=new T.Scene(),pmrem=new T.PMREMGenerator(renderer);
   skyScene.add(this.sky.sky);
   this.env=pmrem.fromScene(skyScene,0,.1,10,{size:128});
   pmrem.dispose();
   scene.environment=this.env.texture;scene.environmentIntensity=.83;
   scene.add(this.sky.sky,sun,sun.target,this.skyLight);
   scene.fog=this.haze;
 }
 attach(track:CircuitTrack){
   this.landscape?.dispose();
   this.landscape=Scenery.load(track);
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
   this.renderer.setPixelRatio(Math.max(.85,this.deviceRatio*this.quality));
 }
 update(camera:T.PerspectiveCamera,car:T.Group|undefined,dt:number,running:boolean,hide:boolean,wing:number,flowVisible=false){
   const distance=car?camera.position.distanceTo(car.position):0;
   const outside=!!this.landscape && !hide;
   this.sky.sky.visible=outside;
   // Keep the same shader variant on inspection and circuit changes.
   this.haze.density=outside ? .00076/(1+Math.max(0,camera.position.y-110)*.006) : 0;
   this.skyLight.groundColor.setHex(hide?0xe5e3dc:0x928677);
   this.skyLight.intensity=hide?2.3:1.04;
   this.landscape?.update(camera, outside);
   if(!car)return;
   // Drift through the afternoon in simulation time, never rotate the sun with the car.
   if(running){
     this.seconds+=dt;
     const angle=.000073*this.seconds;
     this.direction.set(.65*Math.cos(angle)+.45*Math.sin(angle),.88-.14*Math.sin(angle),.65*Math.sin(angle)-.45*Math.cos(angle)).normalize();
   }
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
   // Hysteresis avoids reallocating the drawing buffer on isolated long frames.
   if(dt<=0 || dt>.10)return;
   // Alternating one- and two-refresh frames can cancel in the slow counter
   // when forest tiles or transparent smoke fill the screen. Use the same
   // average for both, without reducing the minimum for scenery alone.
   const monitor=flowVisible || (outside && this.deviceRatio>1);
   this.averageFrameTime=monitor?T.MathUtils.damp(this.averageFrameTime,dt,6,dt):0;
   const overloaded=this.averageFrameTime>.0205;
   this.slow=dt>.027||overloaded?this.slow+1:Math.max(0,this.slow-1);
   this.fast=dt<.019?this.fast+1:monitor?Math.max(0,this.fast-10):0;
   const minimum=flowVisible && this.deviceRatio>=1.75 ? .625 : .7;
   const reduce=this.slow>48 && this.quality>minimum;
   if(reduce || this.quality<minimum || (this.fast>300 && this.quality<1)){
     this.quality=this.quality<minimum ? minimum : T.MathUtils.clamp(this.quality+(reduce?-.15:.15),minimum,1);
     this.averageFrameTime=this.slow=this.fast=0;
     this.renderer.setPixelRatio(Math.max(.85,this.deviceRatio*this.quality));
   }
 }
 private lastWing=-1;
 dispose(){
   this.landscape?.dispose();this.sun.shadow.dispose();this.sky.noise.dispose();this.env.dispose();
 }
}
