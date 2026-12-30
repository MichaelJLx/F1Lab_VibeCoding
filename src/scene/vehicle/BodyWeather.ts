import * as T from 'three';
import {corners} from '../../simulation/vehicle/Suspension';
import type {LateralDynamics} from '../../simulation/vehicle/LateralDynamics';
import type {Weather} from '../../simulation/vehicle/Conditions';
import type {RainFrame} from '../effects/RainFrame';

// Source mesh metres survive wing animation, chassis roll and camera changes.
// Keep drops on the paint across UV seams and overlaps with number decals.
const varyings='varying vec3 skinPoint,skinNormal;\n';
const shader=varyings+`
 uniform mat3 normalMatrix;
 uniform vec4 wheelSoil;
 uniform vec3 skinFlow,skinRain,skinDrift;
 uniform float skinWater,skinTime,skinSoil;
 vec3 skinHash(vec3 p){
   p=fract(p*vec3(.1031,.1030,.0973));
   p+=dot(p,p.yxz+33.33);
   return fract((p.xxy+p.yxx)*p.zyx);
 }
`;

const finish=`
 float skyReflection=0.;
 if(skinWater>0.||skinSoil>0.){
   vec3 p=skinPoint,n=normalize(skinNormal);
   float pixel=max(length(dFdx(p)),length(dFdy(p)));
   float detail=1.-smoothstep(.0028,.010,pixel);
   // Cockpit recess, downward facing panels and the underside are sheltered.
   float exterior=smoothstep(-.64,-.12,n.y);
   if(abs(p.x)<.235&&p.z>-.30&&p.z<.79)exterior*=smoothstep(.65,.78,p.y);
   float exposure=exterior*(.38+.62*max(0.,-dot(n,skinRain)));
   float film=skinWater*exposure;
   diffuseColor.rgb*=1.-.12*film;
   roughnessFactor=mix(roughnessFactor,.155,film*.78);
   if(detail>0. && film>.005){
     // Small pinned beads and a separate mobile film share the panel
     // normal. The latter follows accumulated displacement, not time * speed.
     vec3 grid=p*63.;
     vec3 seed=skinHash(floor(grid));
     vec3 q=fract(grid)-.24-.52*seed;
     vec3 flow=skinFlow-n*dot(n,skinFlow);
     float id=fract(dot(seed,vec3(7.,17.,37.)));
     float life=fract(id+skinTime*(.43+.64*seed.y));
     float size=(.112+.166*seed.z)*(.60+.40*smoothstep(.0,.46,life))*(1.-smoothstep(.87,1.,life));
     float wet=detail*smoothstep(.0,.31,film)*smoothstep(id-.15,id+.15,film+.36);
     q-=flow*(.09*life+.33*dot(flow,q));
     float r=length(q);
     float aa=max(.024,pixel*31.);
     float cap=wet*smoothstep(0.,.05,life)*(1.-smoothstep(size-aa,size+aa,r));
     vec3 slope=(q-n*dot(q,n))/max(.075,size);
     float edge=smoothstep(.45,1.,r/max(.045,size));
     float shear=smoothstep(.045,.63,length(flow));
     if(shear>.001){
       // Follow the longitudinal section on both horizontal and vertical
       // panels. Each 96 mm reach has a moving head and a thinning tail.
       bool top=abs(n.y)>abs(n.x);
       vec2 xz=top?p.xz:p.yz;
       vec2 displacement=top?skinDrift.xz:skinDrift.yz;
       vec2 cells=(xz-displacement)*vec2(66.,10.);
       vec3 grain=skinHash(vec3(mod(floor(cells),256.),top?3.:19.));
       vec2 d=fract(cells)-vec2(.27+.46*grain.x,.18+.25*grain.y);
       float lengthWet=(.16+.39*grain.z)*shear;
       float tail=clamp(d.y,0.,lengthWet);
       d.x+=tail*(.14*sin(19.*tail+grain.z*6.)-clamp((top?flow.x:flow.y)*4.,-.42,.42));
       vec2 delta=vec2(d.x,(d.y-tail)*6.6);
       float trailSize=(.095+.091*grain.y)*mix(1.,.33,smoothstep(0.,.095,tail));
       float dist=length(delta);
       float trail=wet*shear*(1.-smoothstep(lengthWet*.65,lengthWet+.001,tail))*
           (1.-smoothstep(trailSize-aa,trailSize+aa,dist));
       vec3 side=top?vec3(delta.x,0.,delta.y):vec3(0.,delta.x,delta.y);
       slope=mix(slope,(side-n*dot(n,side))/max(.04,trailSize),trail);
       edge=mix(edge,smoothstep(.25,1.,dist/max(.04,trailSize)),trail);
       cap=max(cap*(1.-.52*shear),trail);
     }
     if(cap>.001){
       vec3 perturb=normalize(normalMatrix*slope+normal*.85);
       normal=normalize(mix(normal,perturb,cap));
       diffuseColor.rgb*=1.-cap*(.12+.34*edge);
       roughnessFactor=mix(roughnessFactor,.065,cap);
       // The sky-facing rim catches overcast light even on dark carbon.
       float sky=max(0.,dot(normal,viewMatrix[1].xyz));
       float rim=1.-clamp(dot(normal,normalize(vViewPosition)),0.,1.);
       skyReflection=cap*sky*sky*(.18+.73*rim*rim);
     }
   }
   if(skinSoil>0. && exterior>0.){
     // Cones open downstream of each tyre. Keep the two sides independent.
     vec2 load=mix(wheelSoil.yw,wheelSoil.xz,smoothstep(-.16,.16,p.x));
     vec2 behind=vec2(1.75,-1.636)-p.z;
     vec2 lateral=abs(abs(p.x)-vec2(.771,.733));
     vec2 plume=smoothstep(vec2(-.1),vec2(.4),behind)*
       (1.-smoothstep(vec2(.09),vec2(.37)+max(behind,0.)*.21,lateral));
     float soil=clamp(dot(load,plume)*exterior*(1.-smoothstep(.12,.92,p.y)),0.,1.);
     if(soil>.002){
       vec3 patchCell=p*23.;
       vec3 seed=skinHash(floor(patchCell));
       float stain=seed.y*(1.-smoothstep(.04,.45,length(fract(patchCell)-.40-.20*seed)));
       float speck=0.;
       if(detail>0.){
         vec3 cell=p*55.;
         vec3 point=skinHash(floor(cell)+14.);
         float r=length(fract(cell)-.24-.52*point);
         float radius=.11+.13*point.x;
         speck=(1.-smoothstep(radius-.08,radius+.08,r))*detail*point.z;
       }
       float cover=clamp(soil*(.15+.32*stain)+speck*min(1.,soil*5.),0.,.88);
       vec3 dirt=mix(vec3(.17,.123,.079),vec3(.045,.032,.021),skinWater);
       diffuseColor.rgb=mix(diffuseColor.rgb,dirt,cover);
       roughnessFactor=mix(roughnessFactor,.78-.25*skinWater,cover);
     }
   }
 }`;

// Visual mass balance only. No forces or tyre state are written back.
export class BodyWeather {
 private readonly u={
   skinWater:{value:0},skinTime:{value:0},skinSoil:{value:0},
   skinDrift:{value:new T.Vector3()},skinFlow:{value:new T.Vector3()},skinRain:{value:new T.Vector3()},
   wheelSoil:{value:new T.Vector4(0,0,0,0)}
 };
 private inverse=new T.Quaternion();
 reset(){
   const u=this.u;
   u.skinWater.value=u.skinTime.value=u.skinSoil.value=0;
   u.wheelSoil.value.setScalar(0);u.skinDrift.value.setScalar(0);
 }
 update(dt:number,frame:RainFrame,weather:Weather,dynamics:LateralDynamics,exposed:boolean,chassis:T.Quaternion){
   if(dt<=0)return;
   const u=this.u,{loads,looseDrag}=dynamics.suspension;
   const rain=exposed?weather.rain:0;
   if(!weather.water&&!u.skinWater.value&&!u.skinSoil.value&&
      !looseDrag.FL&&!looseDrag.FR&&!looseDrag.RL&&!looseDrag.RR)return;
   const air=frame.air.length(),speed=Math.min(1.3,air/72);
   const wash=.046*rain+.006*speed;
   let spray=0,peak=0;
   for(let i=0;i<corners.length;i++){
     const k=corners[i],tyre=dynamics.tyres[k];
     const roll=Math.min(1,Math.abs(tyre.omega)*tyre.radius/40)*Math.min(1,Math.max(0,loads[k])/1300);
     const water=roll*Math.min(1,weather.water);
     spray+=water*.25;
     // Small road-film deposits on wet asphalt, heavier pickup on
     // loose shoulders. A stationary tyre cannot throw dirt.
     const pickup=.0045*water+looseDrag[k]*roll*(1.4+8*weather.water);
     const rate=pickup+wash;
     let soil=u.wheelSoil.value.getComponent(i);
     if(rate>0)soil+=(pickup/rate-soil)*(-Math.expm1(-rate*dt));
     if(soil<.0001&&pickup===0)soil=0;
     u.wheelSoil.value.setComponent(i,soil);
     peak=Math.max(soil,peak);
   }
   u.skinSoil.value=peak;
   const supply=rain*(.64+1.05*speed)+spray*.21;
   const loss=.13+speed*speed*1.08;
   const film=u.skinWater;
   film.value=T.MathUtils.damp(film.value,supply/(supply+loss),supply+loss,dt);
   if(film.value<.001&&!supply)film.value=0;
   if(!film.value){u.skinDrift.value.setScalar(0);return;}
   this.inverse.copy(chassis).invert();
   u.skinTime.value+=dt*(.064+.41*speed*speed);
   u.skinRain.value.copy(frame.air).addScaledVector(frame.gravity,7).applyQuaternion(this.inverse).normalize();
   const flow=u.skinFlow.value.copy(frame.air).multiplyScalar(speed/72).addScaledVector(frame.apparent,.065)
     .applyQuaternion(this.inverse).clampLength(0,1);
   // Surface tension pins small deposits until shear exceeds breakaway.
   const drift=u.skinDrift.value;
   drift.addScaledVector(flow,dt*(.19+.27*film.value)*T.MathUtils.smoothstep(flow.length(),.075,.30));
   drift.x%=256/66;drift.y%=256/66;drift.z%=256/10;
 }
 bind(chassis:T.Group){
   const seen=new Set<T.Material>();
   for(const name of ['body','front-wing','rear-wing','floor','cockpit']){
     chassis.getObjectByName(name)?.traverse(node=>{
       if(!(node instanceof T.Mesh))return;
       const mat=node.material;
       if(!(mat instanceof T.MeshStandardMaterial)||seen.has(mat)||
          !/^redbull_(paint|decals|number_|carbon|detail)/.test(mat.name))return;
       seen.add(mat);
       const compile=mat.onBeforeCompile,key=mat.customProgramCacheKey();
       mat.customProgramCacheKey=()=>key+'-panel-water-v2';
       mat.onBeforeCompile=(program,renderer)=>{
         compile.call(mat,program,renderer);
         Object.assign(program.uniforms,this.u);
         program.vertexShader=varyings+program.vertexShader.replace('#include <begin_vertex>',
           '#include <begin_vertex>\n skinPoint=position;skinNormal=normal;');
         program.fragmentShader=shader+program.fragmentShader.replace('#include <normal_fragment_maps>',
           '#include <normal_fragment_maps>\n'+finish).replace('#include <lights_fragment_end>',
           '#include <lights_fragment_end>\n reflectedLight.indirectSpecular+=vec3(.63,.72,.8)*skyReflection;');
       };
     });
   }
 }
}
