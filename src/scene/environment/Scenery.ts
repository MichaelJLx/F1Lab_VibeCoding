import * as T from 'three';
import type {CircuitTrack} from '../../tracks/CircuitTrack';
import {landscapeRoute,type Landscape,type SceneryMaps,type SurfaceBatch} from './Landscape';
import {circuitBuildings} from './CircuitBuildings';

function detail(kind: "grain"|"net"|"wall"="grain"){
 const net=kind==="net";
 const size=128,data=new Uint8Array(size*size*4);
 let seed=120;
 for(let i=0;i<data.length;i+=4){
   seed=(Math.imul(seed,1664525)+1013904223)>>>0;
   const x=(i/4)%size,y=Math.floor(i/4/size);
   const wire=((x+y)%64<3 || (x-y+size)%64<3);
   const grain=Math.min(255,190+(seed>>>26)+10*Math.sin(x*Math.PI/16)*Math.cos(y*Math.PI/32)
     +7*Math.cos((x-y)*Math.PI/8));
   const joint=kind==='wall'?(x===0?80:x===1?24:y<6?40:0):0;
   data.fill(net?255:grain-joint,i,i+3);data[i+3]=net?(wire?232:0):255;
 }
 const map=new T.DataTexture(data,size,size);
 map.wrapS=map.wrapT=T.RepeatWrapping;map.generateMipmaps=true;
 map.minFilter=T.LinearMipmapLinearFilter;map.magFilter=T.LinearFilter;map.needsUpdate=true;
 return map;
}

// Use the same edge samples as the rendered asphalt. Leave both pit merges open.
function edgePaint(track:CircuitTrack){
 const road=track.road.geometry.getAttribute('position'),uv=track.road.geometry.getAttribute('uv');
 const pos:number[]=[],idx:number[]=[];
 const a=new T.Vector3(),b=new T.Vector3();
 for(let i=0;i<road.count;i+=2){
   const s=uv.getY(i)*2;
   for(let side=0;side<2;side++){
     const j=pos.length/3;
     a.fromBufferAttribute(road,i+side);b.fromBufferAttribute(road,i+1-side).sub(a).normalize();
     a.y+=.009;
     // The clipped pit stripe crosses the right road edge from 428 to 432 m.
     // Continue its visible width on the main mesh, then ease into the normal inset.
     const split=track.layout.trackside.splitPaddock;
     const merge=split && side===1 && s>=428 && s<442;
     const blend=merge?T.MathUtils.smoothstep(s,432,442):1;
     const width=merge?.12*T.MathUtils.clamp((s-428)/4,0,1)+.05*blend:.17;
     const opening=split ? side===1 && ((s>track.length-441 && s<track.length-332)||(s>365 && s<=428))
       : (s<=track.pit.exit+10 || s>=track.length+track.pit.entry-10)
         && track.surface.query(a.clone().addScaledVector(b,-.24),false)?.material==='pit';
     pos.push(...a.addScaledVector(b,.045*blend).toArray(),...a.addScaledVector(b,width).toArray());
     if(i>0 && !opening)
       idx.push(j-4,j-3,j,j-3,j+1,j);
   }
 }
 const g=new T.BufferGeometry();g.setAttribute('position',new T.Float32BufferAttribute(pos,3));g.setIndex(idx);
 return new T.Mesh(g,new T.MeshBasicMaterial({color:0xeae7da,polygonOffset:true,polygonOffsetFactor:-1,polygonOffsetUnits:-1,side:T.DoubleSide}));
}

// Only the pixel buffers are shared across venues. The GPU textures still
// belong to one track and are disposed with its scene graph.
let textures:Promise<SceneryMaps|undefined>|undefined;
function sceneryMaps(){
 return textures??=new Promise<SceneryMaps|undefined>(resolve=>{
   const worker=new Worker(new URL('./maps.worker.ts',import.meta.url),{type:'module'});
   worker.onmessage=({data}:MessageEvent<SceneryMaps>)=>{worker.terminate();resolve(data);};
   worker.onerror=()=>{worker.terminate();textures=undefined;resolve(undefined);};
 });
}

export class Scenery{
 static load(track:CircuitTrack){
   return new Scenery(track);
 }
 private group=new T.Group();
 private worker:Worker;
 private disposed=false;
 private constructor(track:CircuitTrack){
   this.group.name=track.layout.shortName+' surroundings';
   track.group.add(this.group);
   const maps=sceneryMaps();
   this.worker=new Worker(new URL('./landscape.worker.ts',import.meta.url),{type:'module'});
   this.worker.onmessage=({data}:MessageEvent<Landscape>)=>{
     this.worker.terminate();
     track.barriers.install(data.barriers);
     track.surface.installShoulders(data.verge,data.shoulders);
     maps.then(result=>{if(!this.disposed)this.install(data,track,result);});
   };
   this.worker.postMessage(landscapeRoute(track));
   this.group.add(circuitBuildings(track),edgePaint(track));
 }
 private install(data:Landscape,track:CircuitTrack,maps?:SceneryMaps){
   const grain=detail();
   let foliage:T.DataTexture|undefined;
   if(maps){
     const tile=maps.pavement;
     const asphalt=new T.DataTexture(tile.pixels,tile.width,tile.height);
     asphalt.wrapS=asphalt.wrapT=T.RepeatWrapping;
     asphalt.repeat.set(1/8,2*Math.round(track.length/24)/track.length);
     asphalt.offset.x=.5;asphalt.generateMipmaps=true;
     asphalt.anisotropy=4;asphalt.minFilter=T.LinearMipmapLinearFilter;asphalt.magFilter=T.LinearFilter;
     asphalt.needsUpdate=true;
     (track.road.material as T.MeshStandardMaterial).map=asphalt;
     const {pixels,width,height}=maps.atlas;
     foliage=new T.DataTexture(pixels,width,height);
     foliage.colorSpace=T.SRGBColorSpace;
     foliage.magFilter=T.LinearFilter;foliage.minFilter=T.LinearMipmapLinearFilter;
     foliage.generateMipmaps=true;foliage.needsUpdate=true;
   }
   const surface=(batch:SurfaceBatch,kind:string)=>{
     const geometry=new T.BufferGeometry();
     geometry.setAttribute('position',new T.BufferAttribute(batch.positions,3));
     geometry.setAttribute('color',new T.BufferAttribute(batch.colors,3,true));
     geometry.setAttribute('uv',new T.BufferAttribute(batch.uv,2));
     geometry.setIndex(new T.BufferAttribute(batch.indices,1));
     const net=kind==='net';
     const material=kind==='foliage'?
       new T.MeshBasicMaterial({vertexColors:true,map:foliage,alphaTest:.43,side:T.DoubleSide}):net?new T.MeshBasicMaterial({vertexColors:true,map:detail('net'),transparent:true,depthWrite:false,side:T.DoubleSide}):
       new T.MeshLambertMaterial({vertexColors:true,map:kind==='wall'?detail('wall'):grain,side:T.DoubleSide});
     if(batch.normals)geometry.setAttribute('normal',new T.BufferAttribute(batch.normals,3));
     material.forceSinglePass=true;
     const mesh=new T.Mesh(geometry,material);
     mesh.name=kind;mesh.receiveShadow=kind==='verge';
     this.group.add(mesh);
   };
   surface(data.terrain,'terrain');surface(data.verge,'verge');surface(data.wall,'wall');surface(data.net,'net');
   if(foliage)surface(data.foliage,'foliage');
 }
 update(visible:boolean){this.group.visible=visible;}
 dispose(){
   this.disposed=true;this.worker.terminate();this.worker.onmessage=null;
 }
}
