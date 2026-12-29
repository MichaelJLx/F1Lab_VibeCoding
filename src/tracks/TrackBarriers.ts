import {Vector3,type Quaternion} from 'three';

type Panel={x:number;z:number;y:number;dx:number;dz:number;grade:number;half:number;depth:number;height:number;marker?:(standing:boolean)=>void};
const cell=(x:number,z:number)=>x*65536+z;

// Store only solid panels within reach of the racing surface. Expand each
// grid membership by the car's bounding radius so one lookup covers the car.
export class TrackBarriers{
 private bins=new Map<number,Panel[]>();
 private fallen=new Set<Panel>();
 private forward=new Vector3();
 install(panels:Float32Array){
   const a=new Vector3(),b=new Vector3();
   for(let i=0;i<panels.length;i+=8)
     this.add(a.fromArray(panels,i),b.fromArray(panels,i+3),panels[i+6],panels[i+7]);
 }
 add(a:Vector3,b:Vector3,depth:number,height:number,marker?:Panel['marker']){
   const length=Math.hypot(b.x-a.x,b.z-a.z);
   if(length<.001)return;
   const half=length/2,dx=(b.x-a.x)/length,dz=(b.z-a.z)/length;
   const panel={x:(a.x+b.x)/2,z:(a.z+b.z)/2,y:(a.y+b.y)/2,
     dx,dz,grade:(b.y-a.y)/length,half,depth,height,marker};
   const r=3+depth;
   for(let i=Math.floor((Math.min(a.x,b.x)-r)/8);i<=Math.floor((Math.max(a.x,b.x)+r)/8);i++)
     for(let j=Math.floor((Math.min(a.z,b.z)-r)/8);j<=Math.floor((Math.max(a.z,b.z)+r)/8);j++){
       const key=cell(i,j),list=this.bins.get(key);
       if(list)list.push(panel);else this.bins.set(key,[panel]);
     }
 }
 // Separating axes of the yawed vehicle and the wall, including the end
 // faces. Test contact height along the panel, not at its first post.
 touches(position:Vector3,rotation:Quaternion){
   const list=this.bins.get(cell(Math.floor(position.x/8),Math.floor(position.z/8)));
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
 restoreMarkers(){
   for(const p of this.fallen)p.marker!(true);
   this.fallen.clear();
 }
 clear(){this.bins.clear();this.fallen.clear();}
}
