import * as T from 'three';
import {wetBlend} from './Rain';
import {pivotHeight} from '../../simulation/vehicle/AeroPlatform';
import {corners,type Corner} from '../../simulation/vehicle/Suspension';
import type {Tyre} from '../../simulation/vehicle/Tyre';
import type {Cruise} from '../../simulation/driving/Cruise';

// Reserve five attached fans so slow frames cannot open a gap at the source.
const capacity=256,freeCount=capacity-5;
const sources=[...corners,'floor'] as const;
export function wakeLift(speed:number){
 return T.MathUtils.smoothstep(speed,4,88);
}
type Wheel={pivot:T.Group,radius:number};
// Contact displaces water even under a locked wheel. Grooves also carry
// water round the tyre and discharge it as the tread leaves the ground.
export function sprayFlux(t:Tyre,load:number,water:number,speed:number){
 if(water<=0||load<=100)return 0;
 const rolling=Math.abs(t.omega*t.radius);
 const channels=(t.compound==='wet'?1:t.compound==='intermediate'?.63:.12)*(1-.65*t.degradation);
 const swept=speed*.69+Math.min(rolling,1.5*speed)*(.13+.22*channels);
 return Math.sqrt(Math.min(1,water)*T.MathUtils.smoothstep(load,100,1900))*T.MathUtils.smoothstep(swept,2,66);
}

/** World-space pooled billboards: old smoke stays at the contact patch as the car leaves. */
export class TyreSmoke{
 private geometry=new T.InstancedBufferGeometry();
 private centers=new Float32Array(capacity*3);
 private floors=new Float32Array(capacity);
 private sweeps=new Float32Array(capacity*3);
 private sizes=new Float32Array(capacity);private opacity=new Float32Array(capacity);private seeds=new Float32Array(capacity);
 private particles=Array.from({length:freeCount},(_,i)=>({p:new T.Vector3(),v:new T.Vector3(),sweep:new T.Vector3(),age:0,life:0,strength:0,ground:0,grade:0,lift:0,floor:false,front:false,seed:i*.61803399%1}));
 private remainder={FL:0,FR:0,RL:0,RR:0,floor:0};
 readonly noise={value:null as T.Texture|null};
 private toCar={value:new T.Matrix4()};
 private hubs={value:corners.map(()=>new T.Vector3())};
 private lamp={value:new T.Vector3()};
 private pulse={value:0};
 private clock=0;
 private up=new T.Vector3();
 private wet={value:0};private wind=new T.Vector3();private side=new T.Vector3();
 private cursor=0;private contact=new T.Vector3();private forward=new T.Vector3();
 readonly mesh:T.Mesh;
 constructor(scale:number){
   this.geometry.setAttribute('position',new T.Float32BufferAttribute([-1,-1,0,1,-1,0,1,1,0,-1,1,0],3));this.geometry.setIndex([0,1,2,0,2,3]);
   for(const [name,array,size] of [['center',this.centers,3],['sweep',this.sweeps,3],['ground',this.floors,1],['size',this.sizes,1],['alpha',this.opacity,1],['seed',this.seeds,1]] as const)this.geometry.setAttribute(name,new T.InstancedBufferAttribute(array,size).setUsage(T.DynamicDrawUsage));
   const material=new T.ShaderMaterial({transparent:true,depthWrite:false,depthTest:true,side:T.DoubleSide,forceSinglePass:true,...wetBlend,uniforms:{wet:this.wet,noiseMap:this.noise,lamp:this.lamp,pulse:this.pulse,toCar:this.toCar,hubs:this.hubs},
     vertexShader:`
       attribute vec3 center,sweep;
       uniform vec3 lamp;
       uniform mat4 toCar;
       uniform float pulse;
       varying vec2 localGlow;
       varying vec3 carPos;
       varying float energy;
       attribute float size,alpha,seed,ground;
       varying vec2 uvSmoke;
       varying float opacity,noiseSeed,clearance;
       void main(){
         vec4 eye=modelViewMatrix*vec4(center,1.);
         float radius=size*${scale.toFixed(4)};
         float density=alpha*smoothstep(.65+radius*1.55,1.8+radius*2.4,-eye.z);
         if(density<.008){gl_Position=vec4(2.,2.,0.,1.);return;}
         // Project a parcel's length along the wake onto the camera plane.
         // This closes gaps at high speed without widening the jet sideways.
         vec3 span=mat3(modelViewMatrix)*sweep;
         vec2 projected=span.xy-span.z*eye.xy/eye.z;
         float stretch=length(projected);
         vec2 along=stretch>.0001?projected/stretch:vec2(0.,1.);
         vec2 normal2=vec2(along.y,-along.x);
         // Trim the transparent margin before rasterisation. Fade the largest
         // parcels before the camera passes through the centre of the cloud.
         float support=mix(.71,.94,smoothstep(.01,.29,density));
         // Clamp the projected sweep for parcels passing under the camera.
         // Otherwise its axial component fills the screen at the near plane.
         vec2 shift=support*(normal2*(position.x*radius)+along*(position.y*(radius+min(stretch,-.32*eye.z))));
         vec3 beam=center-lamp;
         float metres=length(beam);
         energy=pulse*(1.-smoothstep(.25,3.1,metres))/(1.+1.8*metres*metres);
         localGlow=(mat3(viewMatrix)*beam).xy+shift/${scale.toFixed(4)};
         vec3 parcel=center+vec3(shift,0.)*mat3(viewMatrix)/${scale.toFixed(4)};
         carPos=(toCar*vec4(parcel,1.)).xyz;
         clearance=center.y-ground+dot(shift,viewMatrix[1].xy)/${scale.toFixed(4)};
         uvSmoke=position.xy*support;
         opacity=density;
         noiseSeed=seed;
         eye.xy+=shift;
         gl_Position=projectionMatrix*eye;
       }`,
     fragmentShader:`
       uniform float wet;
       uniform vec3 hubs[4];
       varying vec2 uvSmoke;
       varying float opacity,noiseSeed,clearance;
       uniform sampler2D noiseMap;
       varying float energy;
       varying vec2 localGlow;
       varying vec3 carPos;
       void main(){
         float r=dot(uvSmoke,uvSmoke);
         if(r>=1. || clearance<-.008)discard;
         float cloud=1.-r;
         float density=opacity*smoothstep(-.008,.075,clearance);
         // Fade in metres outside each moving tread. A depth test alone cuts
         // an opaque arc through the jet when viewed across the contact patch.
         if(wet>0. && carPos.z> -2.45){
           bool front=carPos.z>0.;
           vec3 hub=front?(carPos.x>0.?hubs[0]:hubs[1]):(carPos.x>0.?hubs[2]:hubs[3]);
           vec3 delta=carPos-hub;
           float clearanceTyre=max(length(delta.yz)-.352,abs(delta.x)-(front?.15:.19));
           density*=smoothstep(-.009,.178,clearanceTyre);
           // Most of the mass stays behind the wheel rather than on the
           // curved underside, even looking nearly parallel to the road.
           density*=mix(.27,1.,smoothstep(.31,.64,-delta.z));
         }
         // One filtered tile also used by the asphalt and the wet lens.
         vec2 st=uvSmoke*vec2(.23,.34)+noiseSeed*vec2(7.7,13.4);
         vec3 detail=texture2D(noiseMap,st).rgb;
         float folds=.34+.78*detail.g+.49*detail.b;
         if(wet>0. && noiseSeed<.32){
           float beads=smoothstep(.62,.85,detail.b);
           folds*=.52+1.65*beads;
         }
         vec3 colour=mix(vec3(.87,.89,.90),vec3(.70,.76,.80),wet);
         float glow=energy/(1.+13.*dot(localGlow,localGlow));
         colour+=vec3(1.25,-.53,-.55)*glow;
         gl_FragColor=vec4(colour,cloud*cloud*cloud*folds*density);
       }`});
   this.mesh=new T.Mesh(this.geometry,material);this.mesh.scale.setScalar(scale);this.mesh.frustumCulled=false;this.mesh.visible=false;
 }
 clear(){for(const p of this.particles)p.life=0;for(const k of sources)this.remainder[k]=0;this.clock=0;this.mesh.visible=false;this.geometry.instanceCount=0;}
 update(dt:number,cruise:Cruise,wheels:Partial<Record<Corner,Wheel>>,car:T.Group,scale:number,tail=0,chassis?:T.Group){
   if(cruise.recovering || cruise.status==='idle'||cruise.status==='complete'){this.clear();return;}
   dt=Math.min(dt,.08);this.forward.set(0,0,1).applyQuaternion(car.quaternion);
   // Reuse the same pool for wheel spray, emitted only by loaded wheels.
   const water=cruise.weather?.water??0;
   if((this.wet.value>0)!==(water>0))this.clear();
   this.wet.value=Math.min(1,water*2);
   if(cruise.status!=='running')return;
   this.pulse.value=tail*this.wet.value;
   this.clock=(this.clock+dt)%64;
   this.up.set(0,1,0).applyQuaternion(car.quaternion);
   // Local lamp coordinates on the sprung rear crash structure, in metres.
   const lamp=this.lamp.value.set(0,.3915,-2.435);
   if(chassis){lamp.y-=pivotHeight;chassis.localToWorld(lamp);}
   else car.localToWorld(lamp);
   lamp.divideScalar(scale);
   if(water>0){
     this.toCar.value.makeRotationFromQuaternion(car.quaternion).transpose();
     this.toCar.value.setPosition(this.contact.copy(car.position).multiplyScalar(-1/scale).applyMatrix4(this.toCar.value));
     for(let i=0;i<4;i++){
       const hub=wheels[corners[i]]?.pivot;
       if(hub)this.hubs.value[i].copy(hub.position);
       else this.hubs.value[i].setScalar(100);
     }
   }
   this.wind.set(cruise.weather?.windX??0,0,cruise.weather?.windZ??0);
   this.side.set(1,0,0).applyQuaternion(car.quaternion);
   const lift=wakeLift(cruise.speed);
   let rearFlow=0,count=0;
   for(const k of sources){
     const floor=k==='floor',front=k[0]==='F';
     let strength=0,radius=0;
     if(floor){
       // Diffuser entrainment is fed by displaced road water, not rainfall.
       strength=.48*rearFlow*lift;
       if(strength<.015){this.remainder.floor=0;continue;}
       this.contact.copy(lamp).addScaledVector(this.forward,.16).addScaledVector(this.up,-.22);
     }else{
       const wheel=wheels[k],tyre=cruise.dynamics.tyres[k];
       if(!wheel)continue;
       const spray=water>0?sprayFlux(tyre,cruise.dynamics.suspension.loads[k],water,cruise.speed):0;
       strength=water>0?spray*(front?.59:1):Math.min(1,tyre.smokePower/180000);
       if(strength<.006){this.remainder[k]=0;continue;}
       radius=wheel.radius;
       wheel.pivot.getWorldPosition(this.contact).divideScalar(scale).addScaledVector(this.up,-radius);
       if(!front)rearFlow+=spray;
     }
     const road=cruise.track.getSurfaceHeightAt(this.contact);
     if(road===undefined){this.remainder[k]=0;continue;}
     const height=floor?.14+.055*lift:.033;
     this.contact.y=road+height;
     const rate=water>0?(floor?55:front?61:104)*Math.sqrt(strength):Math.min(100,strength*100);
     if(water>0){
       // Continuous contact sheet anchored to the trailing edge of the patch.
       // The moving parcels below take over as the sheet breaks up.
       const offset=floor?.21:.19+radius*.51+.09*lift;
       const at=count*3;
       this.contact.toArray(this.centers,at);
       this.forward.toArray(this.sweeps,at);
       for(let i=0;i<3;i++){
         this.centers[at+i]-=this.sweeps[at+i]*offset;
         this.sweeps[at+i]*=.19+.32*lift;
       }
       this.centers[at+1]+=floor?.03:.041+.037*lift;
       this.floors[count]=road-this.forward.y*offset;
       this.sizes[count]=floor?.29+.14*lift:(front?.132:.176)+.05*lift;
       this.opacity[count]=(.32+.19*lift)*Math.sqrt(strength);
       this.seeds[count]=.5+count*.11+.004*Math.sin(23*this.clock+count);
       count++;
     }
     this.remainder[k]+=dt*rate;
     while(this.remainder[k]>=1){
       this.remainder[k]--;
       const p=this.particles[this.cursor++%freeCount];
       p.p.copy(this.contact);
       p.front=front;p.floor=floor;p.lift=lift;
       p.ground=road;p.age=0;p.strength=strength;
       if(water>0){
         const side=k[1]==='L'?1:-1,coarse=!floor&&p.seed<.32;
         const lateral=floor?p.seed:coarse?p.seed/.32:(p.seed-.32)/.68;
         const elapsed=this.remainder[k]/rate;
         p.p.addScaledVector(this.forward,-radius*.46-cruise.speed*elapsed);
         p.p.addScaledVector(this.side,side*(lateral-.5)*(floor?.73:.29));
         p.ground=p.p.y-height;p.grade=this.forward.y;
         p.v.copy(this.forward).multiplyScalar(cruise.speed*(coarse?.12:floor?.22:.27+.2*lateral));
         p.sweep.copy(this.forward).multiplyScalar((cruise.speed-p.v.dot(this.forward))*(coarse?.008:.014));
         p.v.addScaledVector(this.side,side*(front?.9+2.6*lateral:4.7*lateral-2.1)*strength);
         const rise=coarse?1.8+3.1*lateral:floor?10.6+3.6*lateral:(front?2.6:7.4)+3.3*lateral;
         p.v.addScaledVector(this.up,.33+rise*lift*Math.sqrt(strength));
         p.life=coarse?.17+.15*lift:(front?.24:.39)+.25*lift;
         p.age=elapsed-dt;
       }else{
         p.sweep.setScalar(0);
         p.p.x+=(Math.random()-.5)*.12;p.p.z+=(Math.random()-.5)*.12;
         p.v.copy(this.forward).multiplyScalar(cruise.speed*.12);
         p.v.x+=(Math.random()-.5)*.7;p.v.z+=(Math.random()-.5)*.7;p.v.y=.22+strength*.25;
         p.life=.8+strength*.9;
       }
     }
   }
   for(const p of this.particles){
     if(p.life<=0)continue;
     const step=Math.max(0,Math.min(dt,p.age+dt));
     p.age+=dt;
     if(p.age>=p.life){p.life=0;continue;}
     const coarse=water>0&&!p.floor&&p.seed<.32;
     if(water>0){
       // Finer droplets approach the wind velocity and settle much more slowly.
       const drag=coarse?1.4:p.floor?3.6:4.6;
       p.v.lerp(this.wind,1-Math.exp(-step*drag));
       p.v.y-=step*(coarse?9.81:1.6);
       p.ground+=step*p.grade*Math.hypot(p.v.x,p.v.z);
     }else{
       p.v.x*=Math.exp(-step*1.8);p.v.z*=Math.exp(-step*1.8);
     }
     p.p.addScaledVector(p.v,step);
     if(coarse&&p.p.y<p.ground){p.life=0;continue;}
     const t=p.age/p.life;
     // The shader rejects density < .008 even with full visibility.
     const alpha=(water>0?(p.floor?.49:.59)*Math.sqrt(p.strength)*Math.min(1,p.age/.009):(.3+p.strength*.48)*Math.min(1,p.age/.045))*(1-t)*(1-t);
     if(Math.fround(alpha)<.008)continue;
     p.p.toArray(this.centers,count*3);
     p.sweep.toArray(this.sweeps,count*3);
     const spread=coarse?.106+p.age*1.1:(p.floor?.23:.16)+p.age*(p.front?1.55:1.9+2.25*p.lift);
     this.sizes[count]=water>0?spread:.085+p.age*(.26+p.strength*.25);
     this.opacity[count]=alpha;
     this.seeds[count]=p.seed;this.floors[count]=p.ground;count++;
   }
   this.geometry.instanceCount=count;this.mesh.visible=count>0;
   if(count)for(const name of ['center','sweep','ground','size','alpha','seed']){
     const attribute=this.geometry.attributes[name] as T.InstancedBufferAttribute;
     attribute.clearUpdateRanges();attribute.addUpdateRange(0,count*attribute.itemSize);
     attribute.needsUpdate=true;
   }
 }
}
