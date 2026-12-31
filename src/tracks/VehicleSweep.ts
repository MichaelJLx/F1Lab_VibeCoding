import {Quaternion,Vector3} from 'three';
import type {Cuboid} from '@dimforge/rapier3d-compat';

export const barrierKind={concrete:0,rail:1,tyres:2} as const;
// Dry lateral scrub and normal restitution are estimates, not crash-test data.
const response=[
 {friction:.37,restitution:.08},
 {friction:.24,restitution:.14},
 {friction:.54,restitution:.03}
];
export type Panel={kind:number;x:number;z:number;y:number;dx:number;dz:number;grade:number;half:number;depth:number;height:number;marker?:(standing:boolean)=>void};
export type Impact={time:number;depth:number;nx:number;nz:number;armX:number;armZ:number;friction:number;restitution:number};
type Box={x:number;z:number;half:number;width:number;bottom:number;top:number;shape?:Cuboid};
const car:Box[]=[
 {x:0,z:0,half:2.23,width:.76,bottom:.04,top:.89},
 {x:0,z:2.41,half:.26,width:.94,bottom:.06,top:.24},
 {x:0,z:-2.38,half:.24,width:.60,bottom:.28,top:.91},
 ...[-1.69,1.69].flatMap(z=>[-1,1].map(side=>({x:side*.79,z,half:.35,width:z>0?.15:.19,bottom:0,top:.71})))
];
let CuboidClass:typeof Cuboid|undefined;
// Only the real-time simulation needs the WASM contact manifold. Planning
// and the no-WASM fallback use the same swept separating axes and volumes.
export function installContactSolver(shape:typeof Cuboid){CuboidClass=shape;}
const up=new Vector3(0,1,0),carQ=new Quaternion(),wallQ=new Quaternion();
const carP=new Vector3(),wallP=new Vector3();

export function sweepPanel(p:Panel,origin:Vector3,fx:number,fz:number,mx:number,mz:number,first?:Impact){
 const relX=origin.x-p.x,relZ=origin.z-p.z;
 const tangent=relX*p.dx+relZ*p.dz;
 const reach=3+Math.abs(mx)+Math.abs(mz);
 if(Math.abs(relX*p.dz-relZ*p.dx)>p.depth+reach || Math.abs(tangent)>p.half+reach)return first;
 const y=p.y+Math.max(-p.half,Math.min(tangent,p.half))*p.grade-origin.y;
 if(y+p.height<0 || y>1)return first;
 for(const part of car){
   if(y+p.height<=part.bottom || y>=part.top)continue;
   const ox=fx*part.z+fz*part.x,oz=fz*part.z-fx*part.x;
   const x=relX+ox,z=relZ+oz;
   let enter=-Infinity,exit=first?.time??1,depth=Infinity,nx=0,nz=0;
   for(let i=0;i<4;i++){
     const ax=i===0?p.dz:i===1?p.dx:i===2?fz:fx;
     const az=i===0?-p.dx:i===1?p.dz:i===2?-fx:fz;
     const span=p.half*Math.abs(ax*p.dx+az*p.dz)+p.depth*Math.abs(ax*p.dz-az*p.dx)
       +part.half*Math.abs(ax*fx+az*fz)+part.width*Math.abs(ax*fz-az*fx);
     const at=x*ax+z*az,rate=mx*ax+mz*az,overlap=span-Math.abs(at);
     if(Math.abs(rate)<1e-10){
       if(overlap<0){exit=-1;break;}
     }else{
       const a=(-span-at)/rate,b=(span-at)/rate,lo=Math.min(a,b);
       if(lo>enter){
         enter=lo;
         if(lo>=0){nx=-Math.sign(rate)*ax;nz=-Math.sign(rate)*az;}
       }
       exit=Math.min(exit,Math.max(a,b));
     }
     if(enter<0 && overlap<depth){
       depth=overlap;nx=Math.sign(at||1)*ax;nz=Math.sign(at||1)*az;
     }
   }
   if(exit<0 || enter>exit)continue;
   const time=Math.max(0,enter);
   if(enter>=0)depth=0;
   if(!depth && nx*mx+nz*mz>=0)continue;
   if(first && time===first.time && first.depth>=depth)continue;
   const support=(dot:number,size:number)=>Math.abs(dot)<.001?0:Math.sign(dot)*size;
   const front=support(nx*fx+nz*fz,part.half),side=support(nx*fz-nz*fx,part.width);
   let armX=ox-front*fx-side*fz,armZ=oz-front*fz+side*fx;
   if(!front || !side){
     // A short barrier end may meet only one side of the wing. Apply
     // impulse at the centre of the actual overlap along the flat face.
     const tx=nz,tz=-nx;
     const center=tx*ox+tz*oz;
     const radius=part.half*Math.abs(tx*fx+tz*fz)+part.width*Math.abs(tx*fz-tz*fx);
     const other=-tx*(relX+mx*time)-tz*(relZ+mz*time);
     const extent=p.half*Math.abs(tx*p.dx+tz*p.dz)+p.depth*Math.abs(tx*p.dz-tz*p.dx);
     const mid=.5*(Math.max(center-radius,other-extent)+Math.min(center+radius,other+extent));
     const shift=mid-(armX*tx+armZ*tz);
     armX+=tx*shift;armZ+=tz*shift;
   }
   if(CuboidClass && !p.marker){
     const shape=part.shape??=new CuboidClass(part.width,(part.top-part.bottom)/2,part.half);
     const other=new CuboidClass(p.depth,p.height/2,p.half);
     carP.set(x+mx*time,(part.bottom+part.top)/2,z+mz*time);
     wallP.set(0,y+p.height/2,0);
     const hit=shape.contactShape(carP,carQ.setFromAxisAngle(up,Math.atan2(fx,fz)),other,wallP,
       wallQ.setFromAxisAngle(up,Math.atan2(p.dx,p.dz)),.002);
     if(hit && hit.normal2.x*nx+hit.normal2.z*nz>.98){
       // Face-on hits use the middle of the overlap, not an arbitrary GJK vertex.
       if(front && side){
         armX=hit.point1.x-carP.x+ox;armZ=hit.point1.z-carP.z+oz;
       }
       depth=Math.max(depth,-hit.distance);
     }
   }
   first={time,depth,nx,nz,armX,armZ,...response[p.kind]};
 }
 return first;
}
