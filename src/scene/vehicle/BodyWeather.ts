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
 uniform vec3 skinFlow,skinRain,skinEpoch;
 uniform vec4 skinPaths[3];
 uniform float skinTurn;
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
     // Apparent wind at this point includes angular velocity about the car.
     vec3 arm=vec3(-p.z,0.,p.x);
     // Flow separates around the nose and the shoulder of each sidepod.
     // An oblique wind moves the dividing streamline off the centreline.
     float deflect=(.06+.19*smoothstep(.025,.46,abs(n.x)))*smoothstep(.08,.44,p.y);
     float split=clamp(5.*p.x+skinFlow.x,-1.,1.)*deflect;
     vec3 localFlow=skinFlow+arm*skinTurn;
     localFlow.x-=localFlow.z*split;
     vec3 flow=localFlow-n*dot(n,localFlow);
     float id=fract(dot(seed,vec3(7.,17.,37.)));
     float life=fract(id+skinTime*(.43+.64*seed.y));
     float size=(.112+.166*seed.z)*(.60+.40*smoothstep(.0,.46,life))*(1.-smoothstep(.87,1.,life));
     float wet=detail*smoothstep(.0,.31,film)*smoothstep(id-.15,id+.15,film+.36);
     q-=flow*(.049*life+.135*dot(flow,q))/max(1.,dot(flow,flow));
     float r=length(q);
     float aa=max(.024,pixel*31.);
     float cap=wet*smoothstep(0.,.05,life)*(1.-smoothstep(size-aa,size+aa,r));
     vec3 slope=(q-n*dot(q,n))/max(.075,size);
     float edge=smoothstep(.45,1.,r/max(.045,size));
     float shear=smoothstep(.018,.69,length(flow));
     cap*=1.-.69*shear;
     if(length(flow)>.008){
       // Work in the most stable projection of each panel. Backtrace recent
       // deposits along the tangent; the head and the older tail can disagree
       // as the car turns. Offsets are bounded by the distance since release.
       bool nose=abs(n.z)>max(abs(n.x),abs(n.y));
       bool top=abs(n.y)>abs(n.x);
       vec3 across=(nose||top)?vec3(1,0,0):vec3(0,1,0);
       vec3 along=nose?vec3(0,1,0):vec3(0,0,1);
       vec2 velocity=vec2(dot(across,flow),dot(along,flow));
       float speed=length(velocity);
       vec2 axis=velocity/max(.001,speed);
       vec2 ortho=vec2(-axis.y,axis.x);
       vec2 surface=vec2(dot(across,p),dot(along,p));
       for(int i=0;i<3;i++){
         vec4 path=skinPaths[i];
         float cycle=skinEpoch[i];
         float age=fract(cycle);
         vec3 shift=path.xyz+arm*path.w;
         shift.x-=shift.z*split;
         shift-=n*dot(n,shift);
         vec2 travel=vec2(dot(across,shift),dot(along,shift));
         float scale=.85+.19*float(i);
         vec2 pitch=vec2(.034,.093)*scale;
         vec2 space=(surface-travel)/pitch+vec2(1.73,2.91)*float(i);
         vec3 grain=skinHash(vec3(floor(space),floor(cycle)+31.*float(i)));
         // A range of contact-line thresholds and residence times. Newly
         // arrived drops pin briefly, accelerate, then break up independently.
         float mobile=smoothstep(.009,.065+.22*grain.x,speed);
         float alive=smoothstep(.16*grain.z,.18+.16*grain.z,age)*
           (1.-smoothstep(.56+.22*grain.y,.90+.10*grain.y,age));
         vec2 d=(fract(space)-.5-(grain.xy-.5)*vec2(.54,.42))*pitch;
         float lag=(grain.z-.5)*.021*sin(3.14159*age);
         d+=ortho*(.0035*(grain.y-.5)*sin(12.*age+grain.z*6.28));
         float alongPath=-dot(d,axis)-lag;
         float reach=mix(.003,.041,shear)*(.38+.83*grain.x)*scale;
         float tail=clamp(alongPath,0.,reach);
         float turn=dot(ortho,travel)/max(.024,length(travel));
         float curve=tail*(.7*turn+.13*sin((107.+91.*grain.y)*tail+grain.z*6.28));
         vec2 delta=vec2(dot(d,ortho)+curve,alongPath-tail);
         float width=(.0017+.0014*grain.z)*scale*mix(1.,.31,smoothstep(0.,.006,tail));
         float dist=length(delta);
         float soft=max(.00024,pixel*.58);
         vec2 border=abs(fract(space)-.5);
         float trail=wet*mobile*alive*(1.-smoothstep(.38,.5,max(border.x,border.y)))*
           (1.-smoothstep(.49*reach,reach,tail))*(1.-smoothstep(width-soft,width+soft,dist));
         if(trail>cap){
           vec2 gradient=ortho*delta.x-axis*delta.y;
           vec3 side=across*gradient.x+along*gradient.y;
           slope=(side-n*dot(n,side))/width;
           edge=smoothstep(.32,1.,dist/width);
           cap=trail;
         }
       }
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
   skinPaths:{value:[new T.Vector4(0,0,0,0),new T.Vector4(0,0,0,0),new T.Vector4(0,0,0,0)]},
   skinEpoch:{value:new T.Vector3(0,.37,.71)},skinTurn:{value:0},
   skinFlow:{value:new T.Vector3()},skinRain:{value:new T.Vector3()},
   wheelSoil:{value:new T.Vector4(0,0,0,0)}
 };
 private inverse=new T.Quaternion();
 private target=new T.Vector3();
 private step=new T.Vector3();
 private clearRunoff(){
   const u=this.u;
   u.skinFlow.value.setScalar(0);
   u.skinEpoch.value.set(0,.37,.71);
   u.skinTurn.value=0;
   for(const path of u.skinPaths.value)path.setScalar(0);
 }
 reset(){
   const u=this.u;
   u.skinWater.value=u.skinTime.value=u.skinSoil.value=0;
   u.wheelSoil.value.setScalar(0);this.clearRunoff();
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
   if(!film.value){this.clearRunoff();return;}
   this.inverse.copy(chassis).invert();
   u.skinTime.value+=dt*(.064+.41*speed*speed);
   u.skinRain.value.copy(frame.air).addScaledVector(frame.gravity,7).applyQuaternion(this.inverse).normalize();
   // Estimate surface shear from relative dynamic pressure. The apparent
   // acceleration includes gravity, braking and cornering in g. All transport
   // is local to the sprung car, independent of the camera and world origin.
   const mobility=(.55+.65*film.value);
   const drag=Math.min(air,105)*.000225*mobility;
   const target=this.target.copy(frame.air).multiplyScalar(drag)
     .addScaledVector(frame.apparent,.062*mobility).applyQuaternion(this.inverse).clampLength(0,1.85);
   const turn=frame.yawRate*drag;
   // Integrate the exponential velocity response analytically, including
   // the distance travelled during a frame in which the wind changes.
   const tau=.036,blend=-Math.expm1(-dt/tau);
   const delta=this.step.copy(u.skinFlow.value).sub(target).multiplyScalar(tau*blend).addScaledVector(target,dt);
   const spin=turn*dt+(u.skinTurn.value-turn)*tau*blend;
   u.skinFlow.value.lerp(target,blend);
   u.skinTurn.value+=(turn-u.skinTurn.value)*blend;
   const distance=delta.length();
   for(let i=0;i<3;i++){
     const path=u.skinPaths.value[i],epoch=u.skinEpoch.value.getComponent(i);
     const response=.52+i*.36;
     const age=dt*(.27+.075*i)+distance*response/(.196+.028*i);
     const next=epoch+age;
     let portion=response;
     if(Math.floor(next)!==Math.floor(epoch)){
       path.setScalar(0);
       portion*=(next%1)/age;
     }
     path.x+=delta.x*portion;path.y+=delta.y*portion;path.z+=delta.z*portion;
     path.w+=spin*portion;
     u.skinEpoch.value.setComponent(i,next%4096);
   }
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
       mat.customProgramCacheKey=()=>key+'-panel-water-v3';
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
