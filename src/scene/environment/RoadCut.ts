import {Box3,Triangle,Vector3} from 'three';
import {TrackSurface} from '../../tracks/TrackSurface';

// Copy the actual lane triangles into a worker-local spatial index. No scenery
// geometry is registered with the simulation's contact surface.
export function roadCuts(road:Float32Array,pit:Float32Array,kerbs:Float32Array){
 const index=new TrackSurface();
 const vertex=(array:Float32Array,i:number)=>new Vector3().fromArray(array,i);
 for(let i=6;i<road.length;i+=6){
   const a=vertex(road,i-6),b=vertex(road,i-3),c=vertex(road,i),d=vertex(road,i+3);
   index.addFace(a,c,b,'asphalt',true);index.addFace(b,c,d,'asphalt',true);
 }
 for(let i=0;i<pit.length;i+=9)index.addFace(vertex(pit,i),vertex(pit,i+3),vertex(pit,i+6),'pit',true);
 // The first four vertices of each eight-vertex kerb block form its top.
 // A high verge can otherwise hide a section even on an unbroken strip.
 for(let i=0;i<kerbs.length;i+=24){
   const a=vertex(kerbs,i),b=vertex(kerbs,i+3),c=vertex(kerbs,i+6),d=vertex(kerbs,i+9);
   index.addFace(a,c,b,'kerb',true);index.addFace(b,c,d,'kerb',true);
 }
 return index;
}

const cross=(a:Vector3,b:Vector3,p:Vector3)=>(b.x-a.x)*(p.z-a.z)-(b.z-a.z)*(p.x-a.x);
const bounds=new Box3();

// Subtract only the part of a polygon that could cover a road. Above an
// underpass, keep the bridge deck and remove the vertical skirt below it.
function subtract(poly:Vector3[],{a,b,c}:Triangle,output:Vector3[][],depth:number){
 const area=cross(a,b,c);
 const skip=()=>output.push(poly);
 if(Math.abs(area)<1e-8)return skip();
 const height=(p:Vector3)=>p.y-a.y-((b.y-a.y)*cross(a,p,c)+(c.y-a.y)*cross(a,b,p))/area;
 const ceiling=depth>1?8:5;
 if(poly.every(p=>height(p)<-depth)||poly.every(p=>height(p)>ceiling))return skip();
 const sign=Math.sign(area);
 const planes=[(p:Vector3)=>sign*cross(a,b,p),(p:Vector3)=>sign*cross(b,c,p),
   (p:Vector3)=>sign*cross(c,a,p),(p:Vector3)=>height(p)+depth,(p:Vector3)=>ceiling-height(p)];
 let inside=poly;
 const outside:Vector3[][]=[];
 for(const plane of planes){
   const rest:Vector3[]=[],keep:Vector3[]=[];
   for(let i=0;i<inside.length;i++){
     const p=inside[i],q=inside[(i+1)%inside.length],dp=plane(p),dq=plane(q);
     if(dp>=0)keep.push(p);
     if(dp<=0)rest.push(p);
     if(dp*dq<0){
       const cut=p.clone().lerp(q,dp/(dp-dq));
       rest.push(cut);keep.push(cut);
     }
   }
   if(keep.length<3)return skip();
   if(rest.length>=3)outside.push(rest);
   inside=keep;
 }
 output.push(...outside);
}

export function clipVerge(index:TrackSurface,vertices:Vector3[],corridor?:TrackSurface,apron?:TrackSurface){
 bounds.setFromPoints(vertices);
 let pieces=[vertices];
 // The pit verge replaces the bank on either side of its own grade.
 // Ordinary asphalt only clips overlying material, as before.
 for(const surface of [apron,corridor,index]){
   if(!surface)continue;
   for(const face of surface.junctionFaces(bounds)){
     const depth=surface===apron?4.9:.003;
     const {a,b,c}=face;
     if(bounds.max.y<Math.min(a.y,b.y,c.y)-depth || bounds.min.y>Math.max(a.y,b.y,c.y)+(surface===apron?8:5) ||
       bounds.max.x<Math.min(a.x,b.x,c.x)||bounds.min.x>Math.max(a.x,b.x,c.x)||
       bounds.max.z<Math.min(a.z,b.z,c.z)||bounds.min.z>Math.max(a.z,b.z,c.z))continue;
     const next:Vector3[][]=[];
     for(const poly of pieces)subtract(poly,face,next,depth);
     pieces=next;
     if(!pieces.length)return pieces;
   }
 }
 return pieces;
}
