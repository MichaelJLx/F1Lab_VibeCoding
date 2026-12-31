import * as T from 'three';
export type SurfaceMaterial='asphalt'|'pit'|'kerb';
type Face={triangle:T.Triangle;material:SurfaceMaterial;junction:boolean;normal:T.Vector3};
export type ShoulderMesh={positions:Float32Array;indices:Uint32Array};
export type ShoulderIndex=Map<number,number[]>;
import {cellKey,cellSize,pointKey,indexBounds} from './SpatialIndex';
// The same road index goes through the landscape, presentation, vehicle and
// planning workers. Preserve exact cell ids, face order and friction values.
export function packShoulders(bins:ShoulderIndex){
 let length=2*bins.size;
 for(const faces of bins.values())length+=faces.length;
 const packed=new Float64Array(length);
 let i=0;
 for(const [key,faces] of bins){
   packed[i++]=key;
   packed[i++]=faces.length;
   packed.set(faces,i);
   i+=faces.length;
 }
 return packed;
}
function shoulderCells(source:ShoulderIndex|Float64Array):ReadonlyMap<number,ArrayLike<number>>{
 if(source instanceof Map)return source;
 const cells=new Map<number,Float64Array>();
 for(let i=0;i<source.length;){
   const key=source[i++],size=source[i++];
   cells.set(key,source.subarray(i,i+size));
   i+=size;
 }
 return cells;
}
function heightOn(point:T.Vector3,{a,b,c}:T.Triangle,tolerance=1e-6){
 const x=point.x-a.x,z=point.z-a.z,bx=b.x-a.x,bz=b.z-a.z,cx=c.x-a.x,cz=c.z-a.z,det=bx*cz-bz*cx;
 if(Math.abs(det)<1e-8)return;
 const u=(x*cz-z*cx)/det,v=(bx*z-bz*x)/det;
 if(u>=-tolerance && v>=-tolerance && u+v<=1+tolerance)return a.y+u*(b.y-a.y)+v*(c.y-a.y);
}
/** One spatial index for both render triangles and physical contact queries. */
export class TrackSurface{
 private hit={height:0,normal:new T.Vector3(),material:'asphalt' as SurfaceMaterial,grip:1};
 private cells=new Map<number,Face[]>();
 private shoulders?:{mesh:ShoulderMesh;bins:ReturnType<typeof shoulderCells>};
 private shoulderFace=new T.Triangle();
 private shoulderHit={height:0,normal:new T.Vector3(),material:'shoulder' as const,grip:1};
 addFace(a:T.Vector3,b:T.Vector3,c:T.Vector3,material:SurfaceMaterial='asphalt',junction=false){
   const triangle=new T.Triangle(a,b,c),face={triangle,material,junction,normal:triangle.getNormal(new T.Vector3())};
   if(face.normal.y<0)face.normal.negate();
   const bounds=new T.Box3().setFromPoints([a,b,c]);
   indexBounds(this.cells,face,bounds.min.x,bounds.max.x,bounds.min.z,bounds.max.z);
 }
 /** Returned hit is borrowed until the next query; copy it if retained. */
 query(point:T.Vector3,includeKerbs=true){
   const faces=this.cells.get(pointKey(point));if(!faces)return;
   let found=false;const best=this.hit;
   for(const {triangle,normal,material} of faces){
     if(!includeKerbs&&material==='kerb')continue;
     const height=heightOn(point,triangle);
     if(height!==undefined && (!found || Math.abs(height-point.y)<Math.abs(best.height-point.y))){
       found=true;best.height=height;best.normal.copy(normal);best.material=material;
     }
   }
   return found?best:undefined;
 }
 // The white edge line is painted on the asphalt. Pit roads and kerbs
 // can support tyres, but neither extends this timed-lap boundary.
 asphaltHeightAt(point:T.Vector3){
   const faces=this.cells.get(pointKey(point));if(!faces)return;
   for(const face of faces)if(face.material==='asphalt'){
     const y=heightOn(point,face.triangle);
     if(y!==undefined && Math.abs(point.y-y)<1.5)return y;
   }
 }
 heightAt(point:T.Vector3,includeKerbs=true){return this.query(point,includeKerbs)?.height;}
 // Built in the landscape worker. Reference the clipped rendering triangles
 // directly, and only where a wheel can leave the road or pit surface.
 indexShoulder(bins:ShoulderIndex,mesh:{positions:number[];indices:number[]},start:number,grip:number){
   const {indices,positions}=mesh,{a,b,c}=this.shoulderFace;
   for(let i=start;i<indices.length;i+=3){
     a.fromArray(positions,indices[i]*3);b.fromArray(positions,indices[i+1]*3);c.fromArray(positions,indices[i+2]*3);
     for(let x=Math.floor(Math.min(a.x,b.x,c.x)/cellSize);x<=Math.floor(Math.max(a.x,b.x,c.x)/cellSize);x++)
       for(let z=Math.floor(Math.min(a.z,b.z,c.z)/cellSize);z<=Math.floor(Math.max(a.z,b.z,c.z)/cellSize);z++){
         const key=cellKey(x,z),list=bins.get(key);
         if(list)list.push(i,grip);else bins.set(key,[i,grip]);
       }
   }
 }
 installShoulders(mesh:ShoulderMesh,bins:ShoulderIndex|Float64Array){this.shoulders={mesh,bins:shoulderCells(bins)};}
 // Out-of-bounds is deliberately tested with query(), never with contact().
 contact(point:T.Vector3,includeKerbs=true){
   const road=this.query(point,includeKerbs);
   if(road && Math.abs(road.height-point.y)<1.5)return road;
   if(!this.shoulders)return;
   const list=this.shoulders.bins.get(pointKey(point));
   if(!list)return;
   const {indices,positions}=this.shoulders.mesh;
   const {a,b,c}=this.shoulderFace,hit=this.shoulderHit;
   let found=false;
   for(let i=0;i<list.length;i+=2){
     const j=list[i];
     a.fromArray(positions,indices[j]*3);b.fromArray(positions,indices[j+1]*3);c.fromArray(positions,indices[j+2]*3);
     // Adjacent clipped triangles can round differently at float32 precision.
     const height=heightOn(point,this.shoulderFace,.0002);
     if(height===undefined || Math.abs(height-point.y)>1 ||
       (found && Math.abs(height-point.y)>=Math.abs(hit.height-point.y)))continue;
     this.shoulderFace.getNormal(hit.normal);
     if(hit.normal.y<0)hit.normal.negate();
     found=true;hit.height=height;hit.grip=list[i+1];
   }
   return found?hit:undefined;
 }
 // One-time broad phase for solid objects. Include a car overhanging a
 // kerb, but exclude remote scenery and the other level of a crossing.
 withinReach(a:T.Vector3,b:T.Vector3,margin=4.5){
   const point=new T.Vector3(),nearest=new T.Vector3();
   const steps=Math.max(1,Math.ceil(a.distanceTo(b)/2));
   for(let i=0;i<=steps;i++){
     point.lerpVectors(a,b,i/steps);
     const key=pointKey(point);
     for(let x=-1;x<=1;x++)for(let z=-1;z<=1;z++){
       const list=this.cells.get(key+cellKey(x,z));
       if(list)for(const {triangle} of list){
         triangle.closestPointToPoint(point,nearest);
         if(Math.abs(nearest.y-point.y)<2 && point.distanceToSquared(nearest)<=margin*margin)return true;
       }
     }
   }
   return false;
 }
 junctionFaces(bounds:T.Box3){
   const result=new Set<T.Triangle>();
   for(let x=Math.floor(bounds.min.x/cellSize);x<=Math.floor(bounds.max.x/cellSize);x++)for(let z=Math.floor(bounds.min.z/cellSize);z<=Math.floor(bounds.max.z/cellSize);z++)for(const face of this.cells.get(cellKey(x,z))??[])if(face.junction)result.add(face.triangle);
   return result;
 }
 onJunction(p:T.Vector3){
   const cell=this.cells.get(pointKey(p));
   return cell?.some(({triangle:{a,b,c},junction})=>{if(!junction)return false;const cross=(u:T.Vector3,v:T.Vector3)=>(v.x-u.x)*(p.z-u.z)-(v.z-u.z)*(p.x-u.x);const sides=[cross(a,b),cross(b,c),cross(c,a)];return sides.every(v=>v>=0)||sides.every(v=>v<=0);})||false;
 }
 clear(){this.cells.clear();this.shoulders=undefined;}
}

// Build-only lookup. A clipped pit polygon can share an edge with several
// road triangles. Use one continuous grade for its road, paint and contact
// vertices, independent of which clipping plane created each vertex.
export function junctionGrade(rows:{s:number;left:T.Vector3;right:T.Vector3}[],entry:number,exit:number){
 const reach=9;
 const edges=new Map<number,T.Line3[]>(),length=rows[rows.length-1].s;
 for(let i=1;i<rows.length;i++){
   if(rows[i-1].s>exit+20 && rows[i].s<length+entry-20)continue;
   for(const side of ['left','right'] as const){
     const a=rows[i-1][side],b=rows[i][side],edge=new T.Line3(a,b);
     const x0=Math.min(a.x,b.x)-reach,x1=Math.max(a.x,b.x)+reach;
     const z0=Math.min(a.z,b.z)-reach,z1=Math.max(a.z,b.z)+reach;
     indexBounds(edges,edge,x0,x1,z0,z1);
   }
 }
 return (p:T.Vector3,center=false)=>{
   const bin=edges.get(pointKey(p));
   if(!bin)return p.y;
   let nearest=reach*reach,height=p.y;
   for(const {start:a,end:b} of bin){
     const dx=b.x-a.x,dz=b.z-a.z,x=p.x-a.x,z=p.z-a.z;
     const t=T.MathUtils.clamp((x*dx+z*dz)/(dx*dx+dz*dz||1),0,1);
     const distance=(x-t*dx)**2+(z-t*dz)**2;
     if(distance>=nearest)continue;
     const y=T.MathUtils.lerp(a.y,b.y,t);
     if(Math.abs(p.y-y)>=2)continue; // Separate decks at an underpass.
     nearest=distance;height=y;
   }
   const distance=Math.sqrt(nearest);
   // A nearby ramp can be at a different level. Fade rapidly with grade
   // separation, but keep a shared edge coincident at distance zero.
   const overlap=1-T.MathUtils.smoothstep(distance,center?3:0,center?reach:3);
   const relief=T.MathUtils.smoothstep(Math.abs(height-p.y),.85,2);
   return T.MathUtils.lerp(p.y,height,overlap*(1-relief));
 };
}
