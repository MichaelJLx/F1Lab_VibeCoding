import {bindTrackWear} from './SpaSurface';
import type {CircuitLight} from './SpaLight';
import * as T from 'three';
import type {CircuitTrack} from '../../tracks/CircuitTrack';
import {landscapeRoute,type Landscape,type SceneryMaps,type SurfaceBatch} from './Landscape';
import {circuitBuildings} from './CircuitBuildings';
import {safetyMesh,SurfaceMaterial} from '../../tracks/SurfaceMaterial';

function terrainGrain(){
 const size=128,data=new Uint8Array(size*size*4);
 let seed=120;
 for(let i=0;i<data.length;i+=4){
   seed=(Math.imul(seed,1664525)+1013904223)>>>0;
   const x=(i/4)%size,y=Math.floor(i/4/size);
   const grain=Math.min(255,190+(seed>>>26)+10*Math.sin(x*Math.PI/16)*Math.cos(y*Math.PI/32)
     +7*Math.cos((x-y)*Math.PI/8));
   data.fill(grain,i,i+3);data[i+3]=255;
 }
 const map=new T.DataTexture(data,size,size);
 map.wrapS=map.wrapT=T.RepeatWrapping;map.generateMipmaps=true;
 map.minFilter=T.LinearMipmapLinearFilter;map.magFilter=T.LinearFilter;map.needsUpdate=true;
 return map;
}

// Use the same edge samples as the rendered asphalt. Leave both pit merges open.
export function edgePaint(track:CircuitTrack){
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
 g.computeVertexNormals();
 return new T.Mesh(g,new SurfaceMaterial('paint',{color:0xeae7da,polygonOffset:true,polygonOffsetFactor:-1,polygonOffsetUnits:-1,side:T.DoubleSide}));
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
 static load(track:CircuitTrack,light:CircuitLight,path:T.CatmullRomCurve3){
   return new Scenery(track,light,path);
 }
 private group=new T.Group();
 private worker:Worker;
 private disposed=false;
 private constructor(track:CircuitTrack,private light:CircuitLight,path:T.CatmullRomCurve3){
   this.group.name=track.layout.shortName+' surroundings';
   track.group.add(this.group);
   const maps=sceneryMaps();
   this.worker=new Worker(new URL('./landscape.worker.ts',import.meta.url),{type:'module'});
   this.worker.onmessage=({data}:MessageEvent<Landscape>)=>{
     this.worker.terminate();
     if(this.disposed)return;
     const {positions,indices}=data.verge;
     track.installCollisionData({barriers:data.barriers,kinds:data.kinds,verge:{positions,indices},shoulders:data.shoulders});
     maps.then(result=>{if(!this.disposed)this.install(data,result);});
   };
   this.worker.postMessage(landscapeRoute(track));
   const edge=edgePaint(track);
   this.group.add(circuitBuildings(track),edge);
   bindTrackWear(track,edge,path);
   // The connected groove replaces the tiled rubber overlay.
   (track.road.material as T.MeshStandardMaterial).map=null;
 }
 private install(data:Landscape,maps?:SceneryMaps){
   const grain=terrainGrain();
   let foliage:T.DataTexture|undefined;
   if(maps){
     const {pixels,width,height}=maps.atlas;
     foliage=new T.DataTexture(pixels,width,height);
     foliage.colorSpace=T.SRGBColorSpace;
     foliage.magFilter=T.LinearFilter;foliage.minFilter=T.LinearMipmapLinearFilter;
     foliage.generateMipmaps=true;foliage.needsUpdate=true;
   }
   const surface=(batch:SurfaceBatch,kind:string,atlas?:T.Texture)=>{
     const geometry=new T.BufferGeometry();
     geometry.setAttribute('position',new T.BufferAttribute(batch.positions,3));
     geometry.setAttribute('color',new T.BufferAttribute(batch.colors,3,true));
     geometry.setAttribute('uv',new T.BufferAttribute(batch.uv,2));
     geometry.setIndex(new T.BufferAttribute(batch.indices,1));
     if(batch.edgeDistances)geometry.setAttribute('edgeDistances',new T.BufferAttribute(batch.edgeDistances,2));
     if(batch.footprint)geometry.setAttribute('footprint',new T.BufferAttribute(batch.footprint,3));
     if(batch.finish)geometry.setAttribute('finishId',new T.BufferAttribute(batch.finish,1));
     const material=atlas?new T.MeshBasicMaterial({vertexColors:true,map:atlas,alphaTest:.44,side:T.DoubleSide}):
       kind==='foliage'?
       new T.MeshBasicMaterial({vertexColors:true,map:foliage,alphaTest:.43,side:T.DoubleSide}):
       kind==='net'?safetyMesh():
       kind==='wall'||kind==='verge'?new SurfaceMaterial(kind,{vertexColors:true,side:T.DoubleSide}):
       new T.MeshLambertMaterial({vertexColors:true,map:grain,side:T.DoubleSide});
     if(kind==='net')material.vertexColors=true;
     if(batch.normals)geometry.setAttribute('normal',new T.BufferAttribute(batch.normals,3));

     material.forceSinglePass=true;
     const mesh=new T.Mesh(geometry,material);
     mesh.name=kind;mesh.receiveShadow=kind==='verge';
     this.group.add(mesh);
   };
   surface(data.terrain,'terrain');surface(data.verge,'verge');surface(data.wall,'wall');surface(data.net,'net');
   if(foliage)surface(data.foliage,'foliage');
   this.light.install(data.woodland);
   if(maps&&data.woodland.grove.indices.length){
     const {pixels,width,height}=maps.crowns;
     const atlas=new T.DataTexture(pixels,width,height);
     atlas.colorSpace=T.SRGBColorSpace;
     atlas.generateMipmaps=true;atlas.minFilter=T.LinearMipmapLinearFilter;atlas.magFilter=T.LinearFilter;
     atlas.needsUpdate=true;
     surface(data.woodland.grove,'Near woodland',atlas);
   }
 }
 update(visible:boolean){this.group.visible=visible;}
 dispose(){
   this.disposed=true;this.worker.terminate();this.worker.onmessage=null;
 }
}
