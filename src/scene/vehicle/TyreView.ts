import * as T from 'three';
import {blurLettering,spinningHub,wheelSweep} from './WheelEffects';
import type {Tyre} from '../../simulation/vehicle/Tyre';
import {tyreCompounds,type TyreCompound} from '../../simulation/vehicle/TyreCompound';

// Scars are in rubber material coordinates, so neither steering nor wheel spin
// can slide the mark across the tread. Exact phase is kept outside the heat texture.
export function tyreView(spin:T.Group,radius:number,axis=new T.Vector3(1,0,0),inkMap?:T.Texture){
 const materials:T.MeshStandardMaterial[]=[];
 const scars=Array.from({length:8},()=>new T.Vector2());
 const compoundColour={value:new T.Color(tyreCompounds.soft.color)};let compound:TyreCompound='soft';
 const groove={value:0},waterFilm={value:0},rolling={value:0};
 const sweep={value:0};
 const wheel=spin.children[0],center=wheel.position.clone().negate();
 const bottom=new T.Vector3(0,-1,0).addScaledVector(axis,axis.y).normalize();
 const tangent=new T.Vector3().crossVectors(bottom,axis).normalize();
 const roadUp={value:new T.Vector3(0,1,0)},hubHeight={value:radius};
 const inverseSpin=new T.Quaternion();
 const declarations=`uniform vec2 scars[8]; uniform float radius;
 float scarDepth(float u){float depth=0.;for(int j=0;j<8;j++){float c=cos(u-scars[j].x);if(scars[j].y>0. && c>0.)depth=max(depth,radius-(radius-scars[j].y)/c);}return depth;}`;
 wheel.traverse(obj=>{
   if(!(obj instanceof T.Mesh)||!(obj.material instanceof T.MeshStandardMaterial))return;
   if(obj.material.name.includes('wheel_hub')){
     obj.material=spinningHub(obj.material,axis,center,sweep);materials.push(obj.material);return;
   }
   if(!obj.material.name.startsWith('sidewall'))return;
   const mat=obj.material.clone() as T.MeshStandardMaterial;
   // A zero-strength normal map on this wheel contributes no detail.
   if(mat.normalScale.lengthSq()===0)mat.normalMap=null;
   mat.onBeforeCompile=shader=>{
     Object.assign(shader.uniforms,{roadUp,hubHeight,inkMap:{value:inkMap},sweep,compoundColour,groove,waterFilm,rolling,treadCenter:{value:center},radius:{value:radius},scars:{value:scars},tyreAxis:{value:axis},treadBottom:{value:bottom},treadTangent:{value:tangent}});
     shader.vertexShader=declarations+`uniform float hubHeight;uniform vec3 roadUp,treadCenter,tyreAxis,treadBottom,treadTangent; varying vec2 treadUV;varying vec3 treadLocal;\n`+shader.vertexShader.replace('#include <begin_vertex>',`#include <begin_vertex>
       vec3 radial=position-treadCenter;
       treadLocal=vec3(dot(radial,tyreAxis),dot(radial,treadTangent),dot(radial,treadBottom));
       radial-=tyreAxis*treadLocal.x;
       float angle=atan(dot(radial,treadTangent),dot(radial,treadBottom));
       treadUV=vec2(fract(angle/6.2831853+1.),smoothstep(radius*.88,radius*.97,length(radial)));
       transformed-=normalize(radial+vec3(1e-7))*scarDepth(angle)*treadUV.y;
       // Road plane expressed in the spinning wheel frame. Only compress
       // rubber below the contact plane, never scale the rim or upright.
       float penetration=-hubHeight-dot(transformed-treadCenter,roadUp);
       transformed+=roadUp*max(0.,penetration)*treadUV.y;`);
     shader.fragmentShader=declarations+'uniform vec3 compoundColour;uniform sampler2D inkMap;uniform float sweep,groove,waterFilm,rolling; varying vec2 treadUV;varying vec3 treadLocal;\n'+shader.fragmentShader.replace('#include <map_fragment>',`#include <map_fragment>
       float compoundInk=smoothstep(.04,.16,diffuseColor.r-max(diffuseColor.g,diffuseColor.b))*(1.-treadUV.y);
       diffuseColor.rgb=mix(diffuseColor.rgb,compoundColour*max(diffuseColor.r,max(diffuseColor.g,diffuseColor.b)),compoundInk);
       ${inkMap?blurLettering:''}
       // Rain tread stays in spinning wheel coordinates. Filter the fine
       // channels at distance without adding geometry or a texture fetch.
       float cut=0.;
       if(groove>0.){
         float shoulder=abs(treadLocal.x);
         float phase=atan(treadLocal.y,treadLocal.z)*(48./6.2831853)+shoulder*8.;
         float width=.095*groove,aa=min(.28,fwidth(phase)*.5+.01);
         float slots=1.-smoothstep(width-aa,width+aa,abs(fract(phase+.5)-.5));
         // Transverse cuts sweep across the exposure. Circumferential
         // grooves stay at the same lateral position as the wheel turns.
         slots=mix(slots,2.*width,smoothstep(.012,.155,sweep));
         float band=min(abs(shoulder-.039),abs(shoulder-.108));
         float blur=fwidth(shoulder);
         float channels=(1.-smoothstep(.002*groove,.006*groove+min(.005,blur),band))*(1.-smoothstep(.005,.025,blur));
         cut=max(channels,slots*(1.-smoothstep(.12,.28,aa)))*smoothstep(.94,1.,treadUV.y);
         diffuseColor.rgb*=1.-.72*cut;
       }
       float damage=scarDepth(treadUV.x*6.2831853)*treadUV.y;
       float worn=smoothstep(.000015,.0012,damage);
       float grain=.86+.14*sin(treadUV.x*2300.)*(1.-smoothstep(0.,.022,sweep));
       diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.49,.48,.45)*grain,worn*.86);`)
       .replace('#include <roughnessmap_fragment>',`#include <roughnessmap_fragment>
       roughnessFactor=mix(roughnessFactor,.98,max(worn,cut));
       // Scuffed rubber has a directional sheen. The finer circumferential
       // texture averages out along the rolling arc, leaving narrow bands
       // across the tread width. Filter subpixel bands in broadcast views.
       float contactBand=treadUV.y*(1.-smoothstep(.002,.012,fwidth(treadLocal.x)));
       float treadSheen=0.;
       if(contactBand>0.){
         float lane=treadLocal.x;
         float phase=atan(treadLocal.y,treadLocal.z);
         float ribs=.52*sin(324.*lane+1.2*sin(113.*lane))+.28*sin(779.*lane)+.20*sin(1441.*lane);
         float scuff=.54*cos(phase+lane*28.)*exp2(-.05*sweep*sweep)
                    +.65*cos(5.*phase+lane*41.)*exp2(-sweep*sweep)
                    +.55*cos(15.*phase+lane*110.)*exp2(-9.*sweep*sweep);
         float streak=smoothstep(.025,1.35,sweep);
         treadSheen=contactBand*(.37+.17*streak+(.12+.16*streak)*ribs+.16*scuff);
         roughnessFactor=mix(roughnessFactor,.56+.064*ribs+.044*scuff,contactBand*(1.-cut)*(1.-worn)*(.23+.35*streak));
         // Average the moving fine grain while preserving the stationary
         // contact silhouette and the laterally fixed rain channels.
         diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.015+.003*ribs),streak*contactBand*(1.-cut)*(1.-worn)*.81);
       }
       float coat=0.,bead=0.;
       if(waterFilm>0.){
         // Arc length in rubber coordinates. Whole repetitions close at the seam.
         float arc=atan(treadLocal.y,treadLocal.z)*(116./6.2831853);
         vec2 cells=vec2(mix(length(treadLocal.yz),treadLocal.x,treadUV.y)*56.,arc);
         vec2 cell=mod(floor(cells),116.);
         vec2 jitter=fract(sin(vec2(dot(cell,vec2(43.2,9.3)),dot(cell,vec2(12.7,61.1))))*517.6);
         vec2 drop=fract(cells)-.5-(jitter-.5)*.68;
         float filterWidth=max(fwidth(cells.x),fwidth(cells.y));
         bead=(1.-smoothstep(.025,.11+.13*jitter.x,length(drop)))*(1.-smoothstep(.18,1.,filterWidth))*(1.-rolling)*smoothstep(.28,.72,fract(jitter.y*9.2));
         float rivulet=.5+.5*sin(treadLocal.x*270.+.67*sin(treadLocal.x*111.));
         coat=waterFilm*clamp(.32+.52*treadUV.y+.27*cut+bead+.23*rolling*rivulet,0.,1.);
         roughnessFactor=mix(roughnessFactor,.19+.10*(1.-rivulet),coat);
         diffuseColor.rgb*=1.-.22*coat;
       }`)
       .replace('#include <opaque_fragment>',`
       if(treadSheen>0.){
         float glance=1.-max(0.,dot(normal,normalize(vViewPosition)));
         outgoingLight+=vec3(.79,.85,.94)*treadSheen*(.008+.032*glance*glance)*(1.-cut)*(1.-coat);
       }
       // Fresnel sheen on wet shoulders, strongest at grazing incidence.
       if(coat>0.){
         float grazing=1.-max(0.,dot(normal,normalize(vViewPosition)));
         float sky=smoothstep(-.25,.8,inverseTransformDirection(normal,viewMatrix).y);
         outgoingLight+=vec3(.71,.81,.87)*coat*(.019+.13*pow(grazing,4.)+.12*bead)*(.2+.8*sky);
       }
       #include <opaque_fragment>`);
   };
   mat.customProgramCacheKey=()=> inkMap?'rubber-contact-v7-exposed':'rubber-contact-v7';obj.material=mat;materials.push(mat);
 });
 function expose(omega:number,cockpit:boolean){
   sweep.value=wheelSweep(omega,radius,cockpit);
 }
 return {expose,contact(height:number,normal:T.Vector3){
   hubHeight.value=height;
   roadUp.value.copy(normal).applyQuaternion(inverseSpin.copy(spin.quaternion).invert());
 },dispose:()=>materials.forEach(m=>m.dispose()),update(t:Tyre,dt=0,load=0,exposed=true,cockpit=false,running=true){
   expose(running?t.omega:0,cockpit);
   if(compound!==t.compound){
     compound=t.compound;compoundColour.value.set(tyreCompounds[compound].color);
     groove.value=compound==='wet'?1:compound==='intermediate'?.60:0;
   }
   const speed=Math.abs(t.omega)*radius;
   rolling.value=T.MathUtils.smoothstep(speed,1,23);
   // First-order wetting balance. Rotation replenishes the tread at contact
   // and sheds water with radial acceleration even with the wheel unloaded.
   const pickup=Math.min(1,t.weather.water)*T.MathUtils.smoothstep(load,100,1800)*Math.min(14,speed*.55);
   const intake=pickup+(exposed?1.7*t.weather.rain:0);
   const loss=.32+.00024*speed*speed/radius+.7*groove.value*rolling.value;
   waterFilm.value=t.weather.water>0?T.MathUtils.damp(waterFilm.value,intake/(intake+loss),intake+loss,dt):0;
   for(let i=0;i<8;i++)scars[i].set(t.flatSpots[i].phase,t.flatSpots[i].depth);
 }};
}
