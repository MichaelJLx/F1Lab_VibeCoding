import {TrackShadows} from './TrackShadows';
import * as T from 'three';
import type {Finish} from '../../tracks/SurfaceMaterial';
import {laneAsphalt,garageGlass,weatheredConcrete,transfer} from './SpaSurface';
import {asphalt,ripple} from './WetRoad';

// The original race colours, surveyed line, paint and sign artwork remain
// the base layer. Modulate reflectance by each scan's local / median albedo.
const detail:Record<Finish,string>={
 road:asphalt(),
 paint:`
   vec2 tile=pavement/2.1;
   float tooth=stoneReady?clamp((texture2D(stoneHeight,tile).r-.4235)*38.,-1.,1.):0.;
   float scuff=texture2D(drainage,pavement*.32).g;
   float wear=smoothstep(.045,.59,.52-scuff-.58*tooth);
   diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.095),.10+.62*wear)*(.93-.19*wet+.17*tooth);
   bump=stoneReady?(texture2D(stoneNormal,tile).rg-.5)*2.:vec2(0.);
   roughnessFactor=.70+.12*wear-.33*wet;
   coat=.18*wet;`,
 kerb:`
   vec2 tile=pavement/1.23;
   vec3 grain=texture2D(drainage,pavement*.19).rgb;
   float tooth=wallReady?texture2D(concreteColor,tile).g-.42:0.;
   float paint=wallReady?texture2D(paintRough,pavement*.25).r-.51:0.;
   // Old tyre transfer follows the kerb, while chips expose the cement.
   float rubber=texture2D(drainage,finishUV*vec2(.018,.58)).g;
   float rub=smoothstep(.52,.86,rubber+.24*(grain.g-.5))*(1.-smoothstep(.22,1.32,finishUV.y));
   float chip=smoothstep(.085,.254,-tooth-.9*paint-.245*(grain.b-.5)+.065*rub);
   float edgeWear=(1.-smoothstep(.0,.09,finishUV.y))*(.16+.35*grain.b);
   float joint=abs(fract(finishUV.x/1.5+.5)-.5);
   float seam=(1.-smoothstep(.0,.012,joint))*(1.-smoothstep(.01,.05,fwidth(finishUV.x)));
   diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.22,.21,.20),min(.9,chip*.72+edgeWear));
   diffuseColor.rgb*=clamp(.87+tooth*.88+paint*.65-.48*rub-.52*seam-.22*wet,.26,1.19);
   bump=wallReady?(texture2D(concreteNormal,tile).rg-.5)*.54:vec2(0.);
   roughnessFactor=clamp(.72+.42*paint-.31*wet+.18*chip,.27,.97);
   coat=wet*(.17+.085*rub)*(1.-.68*chip);`,
 verge:`
   vec3 macro=texture2D(drainage,pavement*.027).rgb;
   vec2 tile=pavement/2.;
   vec3 tint=vec3(1.);
   if(vFinish<.5){
     if(stoneReady){
       tint=texture2D(stoneColor,pavement/2.1).rgb/.06;
       bump=(texture2D(stoneNormal,pavement/2.1).rg-.5)*3.;
     }
     roughnessFactor=.91-.29*wet;
     coat=wet*(.065+.105*macro.r);
   }else if(vFinish<1.5){
     if(vergeReady){
       vec3 grass=texture2D(turfColor,pavement/2.51).rgb;
       tint=vec3(dot(grass,vec3(2.,6.2,1.7)))*mix(vec3(.47,.67,.54),vec3(.91,.72,.62),macro.r);
     }
     roughnessFactor=.98-.09*wet;
   }else if(vFinish<2.5){
     if(vergeReady){
       tint=texture2D(gravelColor,tile).rgb/.37;
       bump=(texture2D(gravelNormal,tile).rg-.5)*1.28;
     }
     roughnessFactor=.94-.18*wet;
   }else if(vFinish<3.5){
     if(vergeReady)tint=vec3(dot(texture2D(sandColor,tile).rgb,vec3(2.1,5.3,1.35)));
     roughnessFactor=.99-.14*wet;
   }else{
     vec2 panel=finishUV/3.6;
     vec2 line=abs(fract(panel+.5)-.5);
     float seam=(1.-smoothstep(.001,.004,min(line.x,line.y)))*(1.-smoothstep(.02,.12,fwidth(finishUV.x)));
     float dust=texture2D(drainage,finishUV*.21).g;
     float transfer=smoothstep(.52,.84,dust+.2*(macro.r-.5));
     float pore=wallReady?texture2D(concreteColor,pavement/1.23).g-.42:0.;
     float foot=1.-smoothstep(.0,.82,abs(finishUV.y-8.52));
     tint=vec3(.97+1.26*pore-.38*seam-.20*transfer-.36*foot);
     bump=wallReady?(texture2D(concreteNormal,pavement/1.23).rg-.5)*.7:vec2(0.);
     roughnessFactor=.85-.28*wet;
     coat=.11*wet;
   }
   float contact=1.-.29*exp(-vGap.x*3.)-.28*exp(-vGap.x*15.);
   // The outer edge of the paved apron collects grit and discolours
   // the adjacent turf. Never extend the physical limits of either strip.
   if(vGap.y<.45){
     vec2 grains=texture2D(drainage,pavement*.64).gb;
     float dust=1.-smoothstep(.01,.07+.32*grains.g,vGap.y);
     float dirt=.29+.28*grains.r+.18*macro.g;
     diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.137,.114,.075),dust*dirt);
     contact*=1.-dust*.21;
   }
   diffuseColor.rgb*=contact*clamp(tint,.24,1.9)*(.87+.33*(macro.g-.5)-wet*.24);
   coat*=contact;`,
 wall:`
   // Panel coordinates are physical distance along the wall and height.
   // Posts and caps have no panel UVs, so use their own spatial projection.
   vec2 st=finishUV;
   vec2 tile=st/1.23;
   if(vFinish<.5||vFinish>3.5)tile=vec2(vPoint.x+.35*vPoint.z,vPoint.y+vPoint.z)/1.23;
   float baseStain=1.-smoothstep(.0,.41,st.y);
   if(vFinish<1.5){
     float pore=wallReady?texture2D(concreteColor,tile).g-.42:0.;
     float drip=texture2D(drainage,tile*vec2(.43,.047)).r;
     float grime=vFinish<.5?0.:baseStain*(.37+.5*(drip-.5));
     float span=abs(fract(st.x/3.8+.5)-.5);
     float joint=vFinish<.5?0.:(1.-smoothstep(0.,.006,span))*(1.-smoothstep(.012,.08,fwidth(st.x)));
     diffuseColor.rgb*=max(.21,.91+1.18*pore+.21*(drip-.5)-grime-.53*joint-.21*wet);
     vec2 relief=wallReady?texture2D(concreteNormal,tile).rg-.5:vec2(0.);
     sideBump=relief*.82;
     roughnessFactor=.94-.24*wet;
   }else if(vFinish<2.5 || (vFinish>3.5 && vFinish<4.5)){
     float zinc=wallReady?texture2D(zincRough,tile.yx*.61).r-.52:0.;
     float roll=0.,bolt=0.;
     float mottle=texture2D(drainage,tile*.71).b-.5;
     if(vFinish<2.5){
       // Two pressed ribs per beam. Filter the folds, overlap and fasteners
       // before they flicker at distance or at grazing incidence.
       float closeUp=1.-smoothstep(.025,.11,fwidth(st.y));
       float fold=st.y*39.27;
       roll=clamp(sin(fold)*1.35,-.77,.77)*closeUp;
       vec2 d=abs(fract(st/vec2(1.9,.32)+vec2(.5,.0))-.5)*vec2(1.9,.32);
       bolt=(1.-smoothstep(.009,.024,length(d)))*(1.-smoothstep(.015,.09,fwidth(st.x)));
       float lap=abs(fract(st.x/3.8+.5)-.5);
       float joint=(1.-smoothstep(.0,.005,lap))*(1.-smoothstep(.02,.12,fwidth(st.x)));
       float dirt=baseStain*(.27+.46*mottle);
       float seam=abs(fract(st.y/.32+.5)-.5);
       float lapShade=(1.-smoothstep(.01,.064,seam))*.41;
       diffuseColor.rgb*=1.19-(.14*cos(fold)+lapShade)*closeUp-.64*bolt-.47*joint-dirt;
     }
     sideBump=vec2(zinc*.62,roll+zinc*.63+mottle*.08);
     diffuseColor.rgb*=1.+1.19*zinc+.23*mottle;
     // Cool sky on the upper lip, earth-coloured return on the lower fold.
     diffuseColor.rgb*=mix(vec3(.95,.87,.77),vec3(.89,.978,1.085),.5+.59*roll);
     roughnessFactor=clamp(.48+zinc-.17*wet,.22,.72);
     metalnessFactor=.51;
   }else{
     // Lapped flexible barrier covers, dirt at the base and tension creases.
     float lap=abs(fract(st.x/2.+.5)-.5);
     vec3 grain=texture2D(drainage,tile*.63).rgb;
     float grit=wallReady?texture2D(paintRough,tile*.68).r-.51:0.;
     float hem=(1.-smoothstep(.002,.016,abs(st.y-1.218)))*(1.-smoothstep(.015,.08,fwidth(st.y)));
     vec2 stud=vec2(abs(fract(st.x*2.)-.5)*.5,st.y-1.216);
     float eyelet=(1.-smoothstep(.009,.019,length(stud)))*(1.-smoothstep(.01,.07,fwidth(st.x)));
     vec3 creases=texture2D(drainage,tile*vec2(.28,.073)).rgb;
     float join=(1.-smoothstep(.0,.012,lap))*(1.-smoothstep(.018,.1,fwidth(st.x)));
     float shadow=vFinish<3.5?(.38+.5*(grain.g-.5))*baseStain+.26*join+.12*hem+.45*eyelet:0.;
     diffuseColor.rgb*=.81+.25*(creases.r-.5)+.32*grit+.115*(grain.g-.5)-shadow-.14*wet;
     sideBump=(creases.rg-.5)*.47+grit*.42;
     if(vFinish<3.5)sideBump+=vec2(join*.12,hem*.16);
     roughnessFactor=.69-.25*wet;
   }`,
 board:`
   vec2 rim=min(finishUV,1.-finishUV);
   vec2 sealEdge=(1.-smoothstep(vec2(.003),vec2(.014),rim))*(1.-smoothstep(vec2(.01),vec2(.05),fwidth(finishUV)));
   float seal=max(sealEdge.x,sealEdge.y);
   float dirt=texture2D(drainage,finishUV*vec2(.66,.24)).g;
   float spray=texture2D(drainage,finishUV*vec2(1.32,.68)).b;
   float splash=(1.-smoothstep(.0,.29,finishUV.y))*(.095+.16*dirt+.31*smoothstep(.46,.8,spray));
   diffuseColor.rgb*=(1.-.30*seal-splash)*(1.+.09*(dirt-.5)+.075*(spray-.5)-.07*wet);
   roughnessFactor=.56+.08*dirt-.21*wet+.21*splash;
   coat=wet*(1.-seal)*.071;`,
 steel:`
   float zinc=wallReady?texture2D(zincRough,finishUV).r-.52:0.;
   diffuseColor.rgb*=.92+.55*zinc;
   roughnessFactor=clamp(.51+zinc-.18*wet,.26,.76);`,
 foam:`
   float pores=texture2D(drainage,finishUV*1.6).g;
   float grime=1.-smoothstep(-.5,-.29,vPoint.y);
   diffuseColor.rgb*=.93+.32*(pores-.5)-.16*wet-.42*grime;
   roughnessFactor=.9-.2*wet;`,
 garage:`
   bool glass=finishUV.y>.5;
   vec2 st=vec2(dot(vPoint.xz,vec2(.73,.68)),vPoint.y);
   float drip=texture2D(drainage,st*vec2(.17,.023)).r;
   float dust=texture2D(drainage,st*.23).g;
   float zinc=wallReady?texture2D(zincRough,st*.36).r-.52:0.;
   float base=1.-smoothstep(.0,.092,finishUV.y);
   float recess=1.-smoothstep(.0,.14,min(finishUV.x,1.-finishUV.x));
   diffuseColor.rgb*=1.16+.24*zinc+.29*(drip-.5)-base*(.25+.52*dust)-.29*recess-.12*wet;
   if(!glass){
     float coverage=1.-smoothstep(.003,.021,fwidth(finishUV.y));
     float slat=sin((finishUV.y-.022)*321.70);
     normal=normalize(normal+viewMatrix[1].xyz*(.24*coverage*slat+zinc*.26));
   }
   roughnessFactor=glass?.19:clamp(.53+.67*zinc-.10*wet,.30,.74);
   metalnessFactor=glass?.08:.36;`,
 wire:`roughnessFactor=.51-.20*wet;`
};

const variables=`
 varying vec3 vPoint;
 varying vec2 finishUV;
 varying float vFinish;
`;
const uniforms=`
 uniform float filmMm;
 uniform bool stoneReady,wallReady,vergeReady;
 uniform sampler2D drainage,stoneHeight,stoneNormal,stoneColor;
 uniform sampler2D zincRough,concreteColor,concreteNormal,paintRough;
 uniform sampler2D turfColor,gravelColor,gravelNormal,sandColor;
`;

const texture=()=>({value:null as T.Texture|null});
export class TrackMaterials {
 readonly shadows=new TrackShadows();
 private readonly u={
   drainage:texture(),stoneHeight:texture(),stoneNormal:texture(),stoneColor:texture(),
   concreteColor:texture(),concreteNormal:texture(),zincRough:texture(),paintRough:texture(),
   turfColor:texture(),gravelColor:texture(),gravelNormal:texture(),sandColor:texture(),
   stoneReady:{value:false},wallReady:{value:false},vergeReady:{value:false},
   impactWind:{value:new T.Vector2()},filmMm:{value:0},wetSeconds:{value:0},falling:{value:0}
 };
 private readonly maps:T.Texture[]=[];
 update(dt:number,water:number,falling:number,wind?:T.Vector2){
   const u=this.u;
   u.impactWind.value.set(wind?.x??0,wind?.y??0);
   u.filmMm.value=water;u.falling.value=falling;
   if(falling>0)u.wetSeconds.value=(u.wetSeconds.value+dt)%256;
 }
 // Stream once per renderer. Keep the original colour and grain while
 // each set loads, or if its files are unavailable. No per-frame uploads.
 prepare(noise:T.DataTexture){
   const u=this.u;
   if(u.drainage.value)return;
   u.drainage.value=noise;
   const loader=new T.TextureLoader();
   const group=(flag:{value:boolean},files:[ReturnType<typeof texture>,string][])=>{
     let left=files.length;
     for(const [slot,name] of files){
       const tex=loader.load('/materials/'+name+'_1k.jpg',()=>{if(--left===0)flag.value=true;});
       if(name.endsWith('_diff'))tex.colorSpace=T.SRGBColorSpace;
       tex.wrapS=tex.wrapT=T.RepeatWrapping;// Gradients of the normal/height maps are already band-limited by
       // the material. Reserve the wider anisotropic footprint for albedo.
       tex.anisotropy=name.endsWith('_diff')?4:2;
       slot.value=tex;this.maps.push(tex);
     }
   };
   group(u.stoneReady,[[u.stoneColor,'clean_asphalt_diff'],[u.stoneHeight,'clean_asphalt_disp'],[u.stoneNormal,'clean_asphalt_nor_gl']]);
   group(u.wallReady,[[u.concreteColor,'rough_concrete_diff'],[u.concreteNormal,'rough_concrete_nor_gl'],
     [u.zincRough,'corrugated_iron_02_rough'],[u.paintRough,'painted_concrete_02_rough']]);
   group(u.vergeReady,[[u.turfColor,'grass_ground_diff'],[u.gravelColor,'gravel_floor_02_diff'],
     [u.gravelNormal,'gravel_floor_02_nor_gl'],[u.sandColor,'sand_03_diff']]);
 }
 bind(shader:Parameters<T.Material['onBeforeCompile']>[0],finish:Finish,detailed=false){
   const verge=finish==='verge',tagged=finish==='wall'||verge;
   const paved=detailed&&finish==='road';
   const lane=detailed&&['road','kerb','paint'].includes(finish);
   const varyings=variables+(paved?'varying float roadMetres;\n':'')+(lane?'varying vec4 laneWear;\n':'')+(verge?'varying vec2 vGap;\n':'');
   Object.assign(shader.uniforms,this.u);
   shader.vertexShader=varyings+(paved?'attribute float roadAcross;\n':'')+(lane?'attribute vec4 trackLane;\n':'')+(verge?'attribute vec2 edgeDistances;\n':'')+(tagged?'attribute float finishId;\n':'')+shader.vertexShader.replace(
     '#include <begin_vertex>',`#include <begin_vertex>
       ${paved?'roadMetres=roadAcross;':''}
       ${verge?'vGap=edgeDistances;':''}
       ${lane?'laneWear=trackLane;':''}
       vPoint=position;finishUV=uv;vFinish=${tagged?'finishId':'0.'};`);
   let surface=detail[finish];
   if(detailed){
     if(finish==='road'){
       // The connected groove replaces the cyclic lane mask on the active track.
       surface=asphalt(laneAsphalt);
     }
     if(lane&&finish!=='road')surface+=transfer+`
       float rubberFilm=usage*(.68+.56*texture2D(drainage,pavement*.37).b);
       diffuseColor.rgb*=1.-.47*rubberFilm;
       roughnessFactor-=.085*rubberFilm*(1.-wet);
     `;
     if(finish==='wall')surface+=weatheredConcrete;
     if(finish==='garage')surface+=garageGlass;
   }
   shader.fragmentShader=varyings+uniforms+(finish==='road'?ripple:'')+shader.fragmentShader
     .replace('#include <normal_fragment_maps>',`#include <normal_fragment_maps>
       float wet=clamp(filmMm*1.75,0.,1.),coat=0.,glint=0.;
       vec2 pavement=vPoint.xz,bump=vec2(0.),sideBump=vec2(0.);
       ${surface}
       diffuseColor.rgb=mix(diffuseColor.rgb,vec3(dot(diffuseColor.rgb,vec3(.21,.72,.07))),.05);
       ${finish==='wall'?`
         vec3 up=viewMatrix[1].xyz;
         normal=normalize(normal+cross(up,normal)*sideBump.x+up*sideBump.y);`:''}
       ${['road','kerb','paint','verge'].includes(finish)?`
         normal=normalize(normal+mat3(viewMatrix)*vec3(bump.x,0.,bump.y));`:''}`)
     .replace('#include <opaque_fragment>',`
       if(coat>0.){
         float grazing=1.-clamp(dot(normal,normalize(vViewPosition)),0.,1.);
         float fresnel=.02+.98*pow(grazing,5.);
         outgoingLight=mix(outgoingLight,vec3(.245,.28,.30),coat*(.09+.91*fresnel))+glint;
       }
       #include <opaque_fragment>`);
   if(detailed||['road','paint','kerb','verge','garage','board'].includes(finish))this.shadows.bind(shader);
 }
 dispose(){this.shadows.dispose();for(const map of this.maps)map.dispose();}
}
