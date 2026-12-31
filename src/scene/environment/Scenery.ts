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

type LandscapePacket=Omit<Landscape,'shoulders'>&{shoulders:Float64Array};
export class Scenery{
 static load(track:CircuitTrack,light:CircuitLight,path:T.CatmullRomCurve3){
   return new Scenery(track,light,path);
 }
 private group=new T.Group();
 private worker:Worker;
 private strips:{geometry:T.BufferGeometry;bounds:T.Sphere[];stride:number;count:number}[]=[];
 // Kerbs, paint and asphalt are already ordered by distance. Trim their
 // invisible prefix/suffix, preserving the original index order and a single
 // draw per strip. The collision and surface queries use the complete arrays.
 private addStrip(geometry:T.BufferGeometry,stride:number){
   const position=geometry.getAttribute('position'),index=geometry.index;
   const count=index?.count??position.count;
   const bounds:T.Sphere[]=[];
   const vertex=new T.Vector3(),box=new T.Box3();
   for(let start=0;start<count;start+=stride){
     box.makeEmpty();
     const stop=Math.min(count,start+stride);
     for(let i=start;i<stop;i++)box.expandByPoint(vertex.fromBufferAttribute(position,index?index.getX(i):i));
     const bound=box.getBoundingSphere(new T.Sphere());
     bound.radius+=.05;
     bounds.push(bound);
   }
   this.strips.push({geometry,bounds,stride,count});
 }
 private ranges:{bridge:number;bounds:T.Sphere[];meshes:T.Mesh[];tiles:NonNullable<SurfaceBatch['tiles']>}[]=[];
 private clip=new T.Matrix4();
 private frustum=new T.Frustum();
 // Cull in track coordinates for every camera, including the two sun maps.
 // Coalesce adjacent visible index ranges to avoid one draw per tile.
 prepare(camera:T.Camera){
   if(!this.ranges.length&&!this.strips.length)return;
   this.clip.multiplyMatrices(camera.projectionMatrix,camera.matrixWorldInverse).multiply(this.group.matrixWorld);
   this.frustum.setFromProjectionMatrix(this.clip);
   // The main surface and the pit branch share a parent, never hide it.
   // Sun maps use separate layers and contain no asphalt or road markings.
   if(camera.layers.isEnabled(0))for(const {geometry,bounds,stride,count} of this.strips){
     let first=0,end=bounds.length;
     while(first<end&&!this.frustum.intersectsSphere(bounds[first]))first++;
     while(first<end&&!this.frustum.intersectsSphere(bounds[end-1]))end--;
     geometry.setDrawRange(first*stride,first===end?0:Math.min(count,end*stride)-first*stride);
   }
   if(!this.group.visible)return;
   for(const {bounds,meshes,tiles,bridge} of this.ranges){
     if(!camera.layers.test(meshes[0].layers))continue;
     let used=0,end=-1;
     for(let i=0;i<tiles.length;i++){
       if(!this.frustum.intersectsSphere(bounds[i]))continue;
       const tile=tiles[i];
       // A few hundred offscreen triangles cost less than another material
       // submission. Bridge only small gaps, never remove visible triangles.
       if(!used||tile.start-end>bridge){
         const mesh=meshes[used++];
         mesh.visible=true;
         mesh.geometry.boundingSphere=bounds[i];
         mesh.geometry.drawRange.start=tile.start;
       }
       end=tile.start+tile.count;
       const range=meshes[used-1].geometry.drawRange;
       range.count=end-range.start;
     }
     while(used<meshes.length)meshes[used++].visible=false;
   }
 }
 private disposed=false;
 private constructor(track:CircuitTrack,private light:CircuitLight,path:T.CatmullRomCurve3){
   this.group.name=track.layout.shortName+' surroundings';
   track.group.add(this.group);
   const maps=sceneryMaps();
   this.worker=new Worker(new URL('./landscape.worker.ts',import.meta.url),{type:'module'});
   this.worker.onmessage=({data}:MessageEvent<LandscapePacket>)=>{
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
   this.addStrip(track.road.geometry,6*192);
   this.addStrip(track.curbs.geometry,3*768);
   this.addStrip(edge.geometry,12*192);
   this.addStrip(track.edges.geometry,4*192);
   // The connected groove replaces the tiled rubber overlay.
   (track.road.material as T.MeshStandardMaterial).map=null;
 }
 private install(data:LandscapePacket,maps?:SceneryMaps){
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
     geometry.setIndex(new T.BufferAttribute(batch.renderIndices??batch.indices,1));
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
     const attach=(g:T.BufferGeometry)=>{
       const mesh=new T.Mesh(g,material);
       mesh.name=kind;mesh.receiveShadow=kind==='verge';
       mesh.matrixAutoUpdate=false;
       this.group.add(mesh);
       return mesh;
     };
     if(!batch.tiles){attach(geometry);return;}
     const tiles=batch.tiles;
     const bounds=tiles.map(t=>new T.Sphere(new T.Vector3(t.x,t.y,t.z),t.radius));
     const meshes:T.Mesh[]=[];
     // Each additional draw must skip more than "bridge" indices.
     const bridge=3*(kind==='terrain'?2304:kind==='foliage'?1536:1024);
     const limit=Math.min(Math.ceil(tiles.length/2),1+Math.floor(batch.indices.length/(bridge+3)));
     for(let i=0;i<limit;i++){
       const g=new T.BufferGeometry();
       for(const [key,value] of Object.entries(geometry.attributes))g.setAttribute(key,value);
       g.setIndex(geometry.index);
       g.boundingSphere=bounds[i];
       const mesh=attach(g);
       mesh.frustumCulled=false;
       meshes.push(mesh);
     }
     this.ranges.push({bounds,meshes,tiles,bridge});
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
