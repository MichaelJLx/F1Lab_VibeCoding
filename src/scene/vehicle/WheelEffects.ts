import * as T from 'three';
import {exposureSeconds} from '../camera/Exposure';
import {contactShadow} from './ActiveWings';

export function wheelShadow(pivot:T.Group){
 const shadow=contactShadow();
 shadow.scale.set(.64/2.28,1,.88/5.5);
 pivot.add(shadow);
 return shadow;
}

export function wheelSweep(omega:number,radius:number,cockpit:boolean){
 const rate=Math.abs(omega);
 return Math.min(2*Math.PI,rate*exposureSeconds(rate*radius,cockpit));
}

// Two halves of the RB22 sidewall run in opposite directions on the atlas.
// Stitch them into one revolution. Keep compound ink and neutral markings
// separate so one table covers both faces of all four wheels and all tyres.
const width=512,height=64,levels=8;
export function inkLevels(ink:Float32Array){
 const pixels=new Uint8Array(width*height*levels*2);
 let row=new Float32Array(width),tmp=new Float32Array(width);
 for(let y=0;y<height;y++)for(let channel=0;channel<2;channel++){
   const start=y*width*2+channel;
   for(let x=0;x<width;x++)row[x]=ink[start+2*x];
   // Three running box filters approximate a Gaussian. Only filter along
   // the circumference, wrapping at the joint, never across the rim.
   for(let level=0;level<levels;level++){
     const radius=1<<level,scale=1/(2*radius+1);
     for(let pass=0;pass<3;pass++){
       let sum=0;
       for(let i=-radius;i<=radius;i++)sum+=row[i&(width-1)];
       for(let x=0;x<width;x++){
         tmp[x]=sum*scale;
         sum+=row[(x+radius+1)&(width-1)]-row[(x-radius)&(width-1)];
       }
       const swap=row;row=tmp;tmp=swap;
     }
     const dest=level*width*height*2+start;
     for(let x=0;x<width;x++)pixels[dest+x*2]=Math.round(255*row[x]);
   }
 }
 return pixels;
}

export function sidewallExposure(map:T.Texture){
 const canvas=document.createElement('canvas');
 canvas.width=width;canvas.height=height;
 const c=canvas.getContext('2d')!;
 c.imageSmoothingQuality='high';
 // The GLB ships a single 1024² repeating sRGB base map. Draw only
 // the two 96-pixel strips and integrate light in linear space.
 const source=map.image as HTMLImageElement;
 c.drawImage(source,0,318,1024,96,0,0,width/2,height);
 c.translate(width,height);c.scale(-1,-1);
 c.drawImage(source,0,918,1024,96,0,0,width/2,height);
 const rgba=c.getImageData(0,0,width,height).data;
 const ink=new Float32Array(width*height*2);
 const grey=new T.Color();
 const linear=Float32Array.from({length:256},(_,i)=>grey.setHex(i*0x010101).r);
 for(let i=0;i<ink.length;i+=2){
   const neutral=linear[rgba[i*2+1]];
   ink[i]=Math.max(0,linear[rgba[i*2]]-neutral);
   ink[i+1]=Math.max(0,neutral-linear[24]);
 }
 const texture=new T.DataTexture(inkLevels(ink),width,height*levels,T.RGFormat);
 texture.name='Sidewall angular exposure';
 texture.wrapS=T.RepeatWrapping;
 texture.minFilter=T.LinearMipmapLinearFilter;texture.magFilter=T.LinearFilter;
 texture.generateMipmaps=true;texture.needsUpdate=true;
 return texture;
}

// Texture coordinate Y of the two opposing lettering bands is reversed
// about row 666. A smooth step between scales avoids shutter-speed jumps.
export const blurLettering=`
 #ifdef USE_MAP
 if(sweep>.012){
   float mip=clamp(log2(max(.001,fwidth(treadLocal.x)*240.+fwidth(length(treadLocal.yz))*840.)),0.,2.);
   vec2 atlas=vec2(vMapUv.x,fract(vMapUv.y)*1024.);
   vec2 strip=atlas.y<666.?vec2(.5*atlas.x,(atlas.y-318.)/96.):
                             vec2(1.-.5*atlas.x,(1014.-atlas.y)/96.);
   if(strip.y>0. && strip.y<1.){
     float level=clamp(log2(sweep*(${width}.0*.205/6.2831853)),0.,${levels-1}.0);
     vec2 tap=vec2(strip.x,(clamp(strip.y,.07,.93)+floor(level))/${levels}.);
     vec2 lo=textureLod(inkMap,tap,mip).rg;
     vec2 hi=textureLod(inkMap,tap+vec2(0.,1./${levels}.),mip).rg;
     vec2 dye=mix(lo,hi,fract(level));
     vec3 exposed=vec3(.009)+compoundColour*dye.x+vec3(dye.y);
     diffuseColor.rgb=mix(diffuseColor.rgb,exposed,smoothstep(.012,.095,sweep));
   }
 }
 #endif`;

// At speed, average the moving spoke faces towards their annular profile.
// Keep the original geometry, lighting, outer lip, depth and occlusion.
export function spinningHub(material:T.MeshStandardMaterial,axis:T.Vector3,centre:T.Vector3,sweep:{value:number}){
 const rim=material.clone();
 rim.customProgramCacheKey=()=> 'exposed-wheel-hub';
 rim.onBeforeCompile=shader=>{
   Object.assign(shader.uniforms,{sweep,axle:{value:axis},centre:{value:centre}});
   const varyings='varying vec3 rimRadial,rimAxis;\n';
   shader.vertexShader=varyings+'uniform vec3 axle,centre;\n'+shader.vertexShader.replace('#include <begin_vertex>',`#include <begin_vertex>
     vec3 local=position-centre;
     rimRadial=normalMatrix*(local-axle*dot(local,axle))/length(normalMatrix*axle);
     rimAxis=normalize(normalMatrix*axle);`);
   shader.fragmentShader=varyings+'uniform float sweep;\n'+shader.fragmentShader.replace('#include <normal_fragment_maps>',`#include <normal_fragment_maps>
     if(sweep>0.){
       float radial=length(rimRadial);
       float spokes=1.-smoothstep(.173,.205,radial);
       float rotation=smoothstep(.05,.73,sweep);
       vec3 face=faceforward(rimAxis,-vViewPosition,rimAxis);
       vec3 radialDir=rimRadial/max(.001,radial);
       float bevel=1.-smoothstep(.0,.012,abs(radial-.029));
       vec3 disc=normalize(face+(.67*bevel-.23)*radialDir);
       float smear=rotation*spokes;
       normal=normalize(mix(normal,disc,.945*smear));
       roughnessFactor=mix(roughnessFactor,.51,smear);
       float nut=1.-smoothstep(.036,.049,radial);
       diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.32,.34,.39),nut*rotation*.91);
       diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.010,.012,.016),smear*smoothstep(.054,.069,radial)*.94);
     }`);
 };
 return rim;
}
