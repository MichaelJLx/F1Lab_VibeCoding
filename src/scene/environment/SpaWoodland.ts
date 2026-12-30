import type {Vector3} from 'three';
import type {Route,SurfaceBatch} from './Landscape';

// The four cuts are individual crowns, with a transparent margin for the
// mip chain. Bake branch depth and needles in the shared map worker once.
export function woodlandAtlas(){
 let seed=137;
 const random=()=>((seed=Math.imul(seed,1664525)+1013904223|0)>>>0)/4294967296;
 const width=768,height=512,pixels=new Uint8ClampedArray(width*height*4);
 for(let tree=0;tree<4;tree++){
   const x0=tree*192+96;
   function dab(cx:number,cy:number,rx:number,ry:number,gain:number,wood=false){
     for(let y=Math.max(3,Math.floor(cy-ry));y<=Math.min(height-4,cy+ry);y++)
       for(let x=Math.max(x0-92,Math.floor(cx-rx));x<=Math.min(x0+92,cx+rx);x++){
         if(((x-cx)/rx)**2+((y-cy)/ry)**2>1)continue;
         const i=(y*width+x)*4,k=gain*(.67+.61*random());
         pixels[i]=(wood?106:tree<2?86:113)*k;
         pixels[i+1]=(wood?91:tree<2?126:149)*k;
         pixels[i+2]=(wood?73:tree<2?83:80)*k;
         pixels[i+3]=255;
       }
   }
   const stem=(y:number)=>x0+Math.sin(y*.009+tree)*y*.015;
   for(let y=2;y<480;y++)dab(stem(y),y,3.7-y*.006,1.6,.67,true);
   for(let i=0;i<77;i++){
     const t=i/77,sign=random()<.5?-1:1;
     const y=126+t*334,x=stem(y);
     const pine=tree<2;
     const span=sign*(pine?76*(1-t)**.89:67*Math.sin(Math.PI*t)**.46)*(.25+.73*random());
     const rise=pine?-Math.abs(span)*.49:12+44*(1-t);
     const lum=(.48+.36*t+.57*random())*(sign<0?.89:1.08);
     for(let j=0;j<=26;j++){
       const f=j/26,bx=x+f*span,by=y+f*rise-7*Math.sin(f*3);
       dab(bx,by,1.45,2,.43,true);
       if(f<(pine?.18:.52))continue;
       // Let light through between adjacent whorls. Branch ends break
       // the silhouette without needing translucent fringes.
       if((j+3*i)%11<3)continue;
       for(let n=0;n<3;n++){
         const u=bx+(random()-.5)*(pine?11:24),v=by+(random()-.5)*(pine?19:35);
         dab(u,v,2+random()*5,2+random()*6,lum*(.38+.36*random()));
         for(let leaf=0;leaf<5;leaf++)dab(u+random()*9-4,v+random()*11-2,1+random()*2,1+random()*3,lum*(.71+.54*random()));
       }
     }
   }
 }
 return {width,height,pixels:new Uint8Array(pixels.buffer)};
}

export type Bank={base:Vector3;rim:Vector3};
export type Woodland={grove:SurfaceBatch;shelter:Uint8Array;centre:number[]};
export const shadeSize=768,shadeSpan=3840;

// Card order is bottom/top at each end. Broadcast views can reject an
// entire card in the vertex shader with no per-frame CPU visibility walk.
export function treeFootprints(batch:SurfaceBatch){
 const p=batch.positions,foot=batch.footprint=new Float32Array(p.length);
 for(let i=0;i<p.length;i+=12){
   const x=(p[i]+p[i+6])*.5,z=(p[i+2]+p[i+8])*.5;
   const radius=Math.hypot(p[i]-x,p[i+2]-z);
   for(let j=i;j<i+12;j+=3){foot[j]=x;foot[j+1]=z;foot[j+2]=radius;}
 }
 return batch;
}

// Roots are sampled from the surveyed rear embankment, beyond the solid
// wall. The far hills keep their existing single-plane tree groups.
export function woodland(banks:Bank[],roofs:Vector3[],centre:Vector3,blocked:(p:Vector3)=>boolean,ground:Route['ground'],forest:boolean):Woodland{
 // Sparse broadleaf groups on street courses, low wind-pruned scrub
 // beside the sea, and the taller conifer mix in the Ardennes.
 const [coverage,size,conifers,warm]=forest?[1,1,.5,0]:{
   park:[.64,.81,.19,.015],street:[.24,.57,0,.04],coast:[.22,.44,0,.11],
   dunes:[.39,.24,.15,.15],desert:[.105,.26,0,.21]
 }[ground];
 let seed=137;
 const rnd=()=>((seed=Math.imul(seed,1664525)+1013904223|0)>>>0)/4294967296;
 const pos:number[]=[],uv:number[]=[],tint:number[]=[],indices:number[]=[];
 const shelter=new Uint8Array(shadeSize*shadeSize);
 function canopy(p:Vector3,radius:number,strength:number){
   const x=((p.x-centre.x)/shadeSpan+.5)*shadeSize-.5,z=((p.z-centre.z)/shadeSpan+.5)*shadeSize-.5;
   const r=radius*shadeSize/shadeSpan;
   for(let j=Math.max(0,Math.ceil(z-r));j<=Math.min(z+r,shadeSize-1);j++)
     for(let i=Math.max(0,Math.ceil(x-r));i<=Math.min(x+r,shadeSize-1);i++){
       const w=Math.max(0,1-((x-i)**2+(z-j)**2)/(r*r)),k=j*shadeSize+i;
       shelter[k]+=(255-shelter[k])*w*w*strength;
     }
 }
 for(const roof of roofs)canopy(roof,32,.24);
 for(const {base,rim} of banks){
   const density=.52+.25*Math.sin(base.x*.038)+.18*Math.sin(base.z*.061+base.x*.05);
   if(rnd()>density*coverage)continue;
   const root=base.clone().lerp(rim,.32+.62*rnd());
   if(blocked(root))continue;
   const species=rnd(),pine=species<conifers;
   const tile=pine?Math.floor(2*species/conifers):2+Math.floor(2*(species-conifers)/(1-conifers));
   const h=size*(pine?18:14)*(.82+rnd()*.73),radius=h*(pine?.225:.34)*(.97+.19*Math.sin(root.z*.92));
   const shade=(.75+.48*rnd()),yaw=rnd()*Math.PI,warmth=warm+Math.sin(13*yaw)*.085;
   canopy(root,h*1.45,.27);
   const card=(angle:number,r:number,height:number,lum:number)=>{
     const first=pos.length/3,dx=r*Math.sin(angle),dz=r*Math.cos(angle);
     for(const sign of [-1,1])for(const top of [0,1]){
       pos.push(root.x+sign*dx,root.y-.52+height*top,root.z+sign*dz);
       uv.push((tile+(sign<0?.008:.992))/4,.004+.992*top);
       const g=Math.min(255,lum*(top?242:149));
       tint.push(Math.min(255,g*(1+warmth)),g,Math.min(255,g*(1-warmth)));
     }
     indices.push(first,first+1,first+2,first+2,first+1,first+3);
   };
   card(yaw,radius,h,shade);card(yaw+1.57,radius*.91,h*.98,shade);
   // A staggered understorey breaks up the uniform strip below the branches.
   if(rnd()<.78*coverage)card(yaw+.72,size*(2+rnd()*2),size*(3.3+rnd()*4),shade*.88);
 }
 const grove={positions:new Float32Array(pos),uv:new Float32Array(uv),colors:new Uint8Array(tint),indices:new Uint32Array(indices)};
 return {grove:treeFootprints(grove),shelter,centre:[centre.x,centre.z]};
}
