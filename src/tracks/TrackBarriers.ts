import {Vector3,type Quaternion} from 'three';

import {sweepPanel,type Panel,type Impact} from './VehicleSweep';
import {cellKey,cellSize,indexBounds,pointKey} from './SpatialIndex';

// Store only solid panels within reach of the racing surface. Expand each
// grid membership by the car's bounding radius so one lookup covers the car.
export class TrackBarriers{
 private bins=new Map<number,Panel[]>();
 private fallen=new Set<Panel>();
 private forward=new Vector3();
 install(panels:Float32Array,kinds?:Uint8Array){
   const a=new Vector3(),b=new Vector3();
   for(let i=0;i<panels.length;i+=8)
     this.add(a.fromArray(panels,i),b.fromArray(panels,i+3),panels[i+6],panels[i+7],undefined,kinds?.[i/8]);
 }
 add(a:Vector3,b:Vector3,depth:number,height:number,marker?:Panel['marker'],kind=0){
   const length=Math.hypot(b.x-a.x,b.z-a.z);
   if(length<.001)return;
   const half=length/2,dx=(b.x-a.x)/length,dz=(b.z-a.z)/length;
   const panel={x:(a.x+b.x)/2,z:(a.z+b.z)/2,y:(a.y+b.y)/2,
     dx,dz,grade:(b.y-a.y)/length,half,depth,height,marker,kind};
   const r=3+depth;
   indexBounds(this.bins,panel,Math.min(a.x,b.x)-r,Math.max(a.x,b.x)+r,Math.min(a.z,b.z)-r,Math.max(a.z,b.z)+r);
 }
 // Separating axes of the yawed vehicle and the wall, including the end
 // faces. Test contact height along the panel, not at its first post.
 touches(position:Vector3,rotation:Quaternion){
   const list=this.bins.get(pointKey(position));
   if(!list)return false;
   const f=this.forward.set(0,0,1).applyQuaternion(rotation).setY(0).normalize();
   const length=2.65,width=.95;
   for(const p of list){
     const x=position.x-p.x,z=position.z-p.z;
     const along=x*p.dx+z*p.dz;
     const cos=Math.abs(f.x*p.dx+f.z*p.dz),sin=Math.abs(f.z*p.dx-f.x*p.dz);
     if(Math.abs(x*p.dz-z*p.dx)>p.depth+length*sin+width*cos ||
        Math.abs(along)>p.half+length*cos+width*sin ||
        Math.abs(x*f.z-z*f.x)>width+p.half*sin+p.depth*cos ||
        Math.abs(x*f.x+z*f.z)>length+p.half*cos+p.depth*sin)continue;
     const y=p.y+Math.max(-p.half,Math.min(along,p.half))*p.grade;
     if(position.y>=y+p.height || position.y+1<=y)continue;
     if(!p.marker)return true;
     // Foam signs fold away without stopping the vehicle.
     if(!this.fallen.has(p)){this.fallen.add(p);p.marker(false);}
   }
   return false;
 }
 // Fixed steps move less than a metre, including at maximum speed.
 // For longer casts also visit each intermediate cell.
 sweep(position:Vector3,rotation:Quaternion,mx=0,mz=0,markers=true){
   const f=this.forward.set(0,0,1).applyQuaternion(rotation).setY(0).normalize();
   let first:Impact|undefined,previous:number|undefined;
   const steps=Math.ceil(Math.max(Math.abs(mx),Math.abs(mz))/.25);
   for(let i=0;i<=steps;i++){
     const t=steps?i/steps:0;
     const key=cellKey(Math.floor((position.x+mx*t)/cellSize),Math.floor((position.z+mz*t)/cellSize));
     if(key===previous)continue;
     previous=key;
     const list=this.bins.get(key);
     if(!list)continue;
     for(const p of list){
       if(!p.marker)first=sweepPanel(p,position,f.x,f.z,mx,mz,first);
       else if(markers && !this.fallen.has(p) && sweepPanel(p,position,f.x,f.z,mx,mz)){
         this.fallen.add(p);p.marker(false);
       }
     }
   }
   return first;
 }
 restoreMarkers(){
   for(const p of this.fallen)p.marker!(true);
   this.fallen.clear();
 }
 clear(){this.bins.clear();this.fallen.clear();}
}
