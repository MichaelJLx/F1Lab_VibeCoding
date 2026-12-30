import * as T from 'three';
import {wetBlend} from './Rain';
import {corners,type Corner} from '../../simulation/vehicle/Suspension';
import type {Tyre} from '../../simulation/vehicle/Tyre';
import type {Cruise} from '../../simulation/driving/Cruise';

const capacity=256;
type Wheel={pivot:T.Group,radius:number};
// Contact displaces water even under a locked wheel. Grooves also carry
// water round the tyre and discharge it as the tread leaves the ground.
export function sprayFlux(t:Tyre,load:number,water:number,speed:number){
 if(water<=0||load<=100)return 0;
 const rolling=Math.abs(t.omega*t.radius);
 const channels=(t.compound==='wet'?1:t.compound==='intermediate'?.63:.12)*(1-.65*t.degradation);
 const swept=speed*.69+Math.min(rolling,1.5*speed)*(.13+.22*channels);
 return Math.sqrt(Math.min(1,water)*T.MathUtils.smoothstep(load,100,1900))*T.MathUtils.smoothstep(swept,2,49);
}

/** World-space pooled billboards: old smoke stays at the contact patch as the car leaves. */
export class TyreSmoke{
 private geometry=new T.InstancedBufferGeometry();
 private centers=new Float32Array(capacity*3);
 private floors=new Float32Array(capacity);
 private sweeps=new Float32Array(capacity*3);
 private sizes=new Float32Array(capacity);private opacity=new Float32Array(capacity);private seeds=new Float32Array(capacity);
 private particles=Array.from({length:capacity},(_,i)=>({p:new T.Vector3(),v:new T.Vector3(),sweep:new T.Vector3(),age:0,life:0,strength:0,ground:0,front:false,seed:i*.61803399%1}));
 private remainder:Record<Corner,number>={FL:0,FR:0,RL:0,RR:0};
 private wet={value:0};private wind=new T.Vector3();private side=new T.Vector3();
 private cursor=0;private contact=new T.Vector3();private forward=new T.Vector3();
 readonly mesh:T.Mesh;
 constructor(scale:number){
   this.geometry.setAttribute('position',new T.Float32BufferAttribute([-1,-1,0,1,-1,0,1,1,0,-1,1,0],3));this.geometry.setIndex([0,1,2,0,2,3]);
   for(const [name,array,size] of [['center',this.centers,3],['sweep',this.sweeps,3],['ground',this.floors,1],['size',this.sizes,1],['alpha',this.opacity,1],['seed',this.seeds,1]] as const)this.geometry.setAttribute(name,new T.InstancedBufferAttribute(array,size).setUsage(T.DynamicDrawUsage));
   const material=new T.ShaderMaterial({transparent:true,depthWrite:false,depthTest:true,side:T.DoubleSide,forceSinglePass:true,...wetBlend,uniforms:{wet:this.wet},
     vertexShader:`
       attribute vec3 center,sweep;
       attribute float size,alpha,seed,ground;
       varying vec2 uvSmoke;
       varying float opacity,noiseSeed,clearance;
       void main(){
         vec4 eye=modelViewMatrix*vec4(center,1.);
         if(eye.z>=-.55){gl_Position=vec4(2.,2.,0.,1.);return;}
         // Project a parcel's length along the wake onto the camera plane.
         // This closes gaps at high speed without widening the jet sideways.
         vec3 span=mat3(modelViewMatrix)*sweep;
         vec2 projected=span.xy-span.z*eye.xy/eye.z;
         float stretch=length(projected);
         vec2 along=stretch>.0001?projected/stretch:vec2(0.,1.);
         vec2 normal2=vec2(along.y,-along.x);
         float radius=size*${scale.toFixed(4)};
         vec2 shift=normal2*(position.x*radius)+along*(position.y*(radius+stretch));
         clearance=center.y-ground+dot(shift,viewMatrix[1].xy)/${scale.toFixed(4)};
         uvSmoke=position.xy;
         opacity=alpha*smoothstep(.55,2.1,-eye.z);
         noiseSeed=seed;
         eye.xy+=shift;
         gl_Position=projectionMatrix*eye;
       }`,
     fragmentShader:`
       uniform float wet;
       varying vec2 uvSmoke;
       varying float opacity,noiseSeed,clearance;
       float hash(vec2 p){
         vec3 q=fract(p.xyx*vec3(.1031,.1030,.0973));
         q+=dot(q,q.yzx+33.33);
         return fract((q.x+q.y)*q.z);
       }
       float mist(vec2 p){
         vec2 c=floor(p),u=fract(p);
         u=u*u*(3.-2.*u);
         return mix(mix(hash(c),hash(c+vec2(1.,0.)),u.x),
                    mix(hash(c+vec2(0.,1.)),hash(c+1.),u.x),u.y);
       }
       void main(){
         float r=dot(uvSmoke,uvSmoke);
         if(r>1.||clearance<0.)discard;
         float cloud=exp(-r*3.2)*(1.-smoothstep(.56,1.,r));
         vec2 point=uvSmoke*4.2+noiseSeed*72.;
         float folds=.42+.76*mist(point)+.34*mist(point*3.1);
         if(wet>0. && noiseSeed<.32){
           // Ballistic spray is a sparse fan of elongated droplets. Let
           // the smaller, wind-borne parcels provide the continuous haze.
           vec2 fine=point*vec2(5.,2.6);
           vec2 cell=floor(fine);
           vec2 spot=fract(fine)-.24-.52*vec2(hash(cell),hash(cell+17.23));
           float bead=exp(-31.*dot(spot,spot));
           float fade=1.-smoothstep(.25,.94,max(fwidth(fine.x),fwidth(fine.y)));
           folds*=.54+1.75*mix(.10,bead,fade);
         }else if(wet>0.){
           folds*=.57+.47*mist(point*1.38);
         }
         gl_FragColor=vec4(mix(vec3(.87,.89,.90),vec3(.70,.76,.80),wet),cloud*folds*opacity*smoothstep(0.,.06,clearance));
       }`});
   this.mesh=new T.Mesh(this.geometry,material);this.mesh.scale.setScalar(scale);this.mesh.frustumCulled=false;this.mesh.visible=false;
 }
 clear(){for(const p of this.particles)p.life=0;for(const k of corners)this.remainder[k]=0;this.mesh.visible=false;this.geometry.instanceCount=0;}
 update(dt:number,cruise:Cruise,wheels:Partial<Record<Corner,Wheel>>,car:T.Group,scale:number){
   if(cruise.recovering || cruise.status==='idle'||cruise.status==='complete'){this.clear();return;}
   dt=Math.min(dt,.05);this.forward.set(0,0,1).applyQuaternion(car.quaternion);
   // Reuse the same pool for wheel spray, emitted only by loaded wheels.
   const water=cruise.weather?.water??0;
   if((this.wet.value>0)!==(water>0))this.clear();
   this.wet.value=Math.min(1,water*2);
   if(cruise.status!=='running')return;
   this.wind.set(cruise.weather?.windX??0,0,cruise.weather?.windZ??0);
   this.side.set(1,0,0).applyQuaternion(car.quaternion);
   for(const k of corners){
     const wheel=wheels[k],tyre=cruise.dynamics.tyres[k];
     const front=k[0]==='F';
     const spray=water>0?sprayFlux(tyre,cruise.dynamics.suspension.loads[k],water,cruise.speed):0;
     const power=water>0?spray*(front?105000:180000):tyre.smokePower;
     if(!wheel || power<=1000){this.remainder[k]=0;continue;}
     wheel.pivot.getWorldPosition(this.contact).divideScalar(scale);this.contact.y-=wheel.radius;
     const road=cruise.track.getSurfaceHeightAt(this.contact);if(road===undefined)continue;
     this.contact.y=road+.025;
     const strength=Math.min(1,power/180000);
     const rate=water>0?(front?87:150)*Math.sqrt(strength):Math.min(100,power/1800);
     this.remainder[k]+=dt*rate;
     while(this.remainder[k]>=1){
       this.remainder[k]--;
       const p=this.particles[this.cursor++%capacity];
       p.p.copy(this.contact);
       p.front=front;
       p.ground=road;p.age=0;p.strength=strength;
       if(water>0){
         const side=k[1]==='L'?1:-1,coarse=p.seed<.32;
         const lateral=coarse?p.seed/.32:(p.seed-.32)/.68;
         // Distribute emission along the swept path, in metres. Front-wheel
         // wash fans outboard. Rear mist is entrained in the diffuser wake.
         const elapsed=this.remainder[k]/rate;
         p.p.addScaledVector(this.forward,-wheel.radius*.64-cruise.speed*elapsed);
         p.p.addScaledVector(this.side,side*(lateral-.5)*.31);
         p.ground=p.p.y-.025;
         p.v.copy(this.forward).multiplyScalar(cruise.speed*(coarse?.12:.27+.2*lateral));
         p.sweep.copy(this.forward).multiplyScalar((cruise.speed-p.v.dot(this.forward))*(coarse?.011:.024));
         p.v.addScaledVector(this.side,side*(front?.9+2.6*lateral:3.9*lateral-1.7)*spray);
         p.v.y+=.42+spray*(coarse?1.2+2.6*lateral:(front?1.2:3.4)+1.65*lateral);
         p.life=coarse?.19+.19*spray:(front?.30:.48)+.32*spray;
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
   let count=0;
   for(const p of this.particles){
     if(p.life<=0)continue;
     const step=Math.max(0,Math.min(dt,p.age+dt));
     p.age+=dt;
     if(p.age>=p.life){p.life=0;continue;}
     const coarse=water>0&&p.seed<.32;
     if(water>0){
       // Finer droplets approach the wind velocity and settle much more slowly.
       const drag=coarse?1.4:4.6;
       p.v.lerp(this.wind,1-Math.exp(-step*drag));
       p.v.y-=step*(coarse?9.81:1.6);
     }else{
       p.v.x*=Math.exp(-step*1.8);p.v.z*=Math.exp(-step*1.8);
     }
     p.p.addScaledVector(p.v,step);
     if(coarse&&p.p.y<p.ground){p.life=0;continue;}
     const t=p.age/p.life;
     p.p.toArray(this.centers,count*3);
     p.sweep.toArray(this.sweeps,count*3);
     const spread=coarse?.125+p.age*1.15:.205+p.age*(p.front?1.85:3.2+1.8*p.strength);
     this.sizes[count]=water>0?spread:.085+p.age*(.26+p.strength*.25);
     this.opacity[count]=(water>0?.55*Math.sqrt(p.strength)*Math.min(1,p.age/.014):(.3+p.strength*.48)*Math.min(1,p.age/.045))*(1-t)*(1-t);
     this.seeds[count]=p.seed;this.floors[count]=p.ground;count++;
   }
   this.geometry.instanceCount=count;this.mesh.visible=count>0;
   if(count)for(const name of ['center','sweep','ground','size','alpha','seed'])this.geometry.attributes[name].needsUpdate=true;
 }
}
