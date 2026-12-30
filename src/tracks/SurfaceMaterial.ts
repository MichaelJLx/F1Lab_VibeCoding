import * as T from 'three';

export type Finish='road'|'paint'|'kerb'|'wall'|'verge'|'board'|'steel'|'foam'|'wire'|'garage';

// Keep physical materials separate from the appearance of the surface.
// Subtypes travel with the vertices so a full circuit still uses one draw
// for its barriers and one for its verges.
export const wallFinish={back:0,concrete:1,rail:2,tyres:3,steel:4,cover:5} as const;
export const vergeFinish={paving:0,grass:1,gravel:2,sand:3,apron:4} as const;
export class SurfaceMaterial extends T.MeshStandardMaterial {
 constructor(readonly finish:Finish,params:T.MeshStandardMaterialParameters={}){
   super({envMapIntensity:.28,roughness:.84,...params});
   this.name='Track '+finish;
 }
 override customProgramCacheKey(){return 'track-'+this.finish;}
}

// Galvanised wire with a highlight on one side of each strand, an occluded
// crossover and a soft alpha edge. Minification integrates the wire coverage.
export function safetyMesh(){
 const size=128,data=new Uint8Array(size*size*4);
 for(let y=0;y<size;y++)for(let x=0;x<size;x++){
   const a=(x+y)%64-2,b=(x-y+size)%64-2;
   const d=Math.abs(a)<Math.abs(b)?a:b,i=4*(y*size+x);
   const joint=Math.abs(a)<3 && Math.abs(b)<3;
   data.fill(joint?76:d<0?231:d===0?163:87,i,i+3);
   data[i+3]=Math.abs(d)<2?229:Math.abs(d)===2?48:0;
 }
 const map=new T.DataTexture(data,size,size);
 map.wrapS=map.wrapT=T.RepeatWrapping;map.generateMipmaps=true;map.anisotropy=4;
 map.minFilter=T.LinearMipmapLinearFilter;map.magFilter=T.LinearFilter;map.needsUpdate=true;
 return new SurfaceMaterial('wire',{map,transparent:true,depthWrite:false,side:T.DoubleSide,
   metalness:.47,roughness:.46,envMapIntensity:.56,forceSinglePass:true});
}
