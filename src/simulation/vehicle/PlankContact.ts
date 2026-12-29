import {Vector3,Quaternion} from 'three';
import {floorSamples,pivotHeight,rootClearance,staticDrop,staticRake} from './AeroPlatform';
import type {TrackSurface} from '../../tracks/TrackSurface';

type Road={surface?:TrackSurface;getSurfaceHeightAt:(p:Vector3)=>number|undefined};
type Pose={position:Vector3;quaternion:Quaternion};

// A road plane per patch, sampled at 240 Hz. Suspension substeps integrate
// normal impulse and sliding work on that plane without querying the mesh again.
export class PlankContact {
 readonly patches=floorSamples.map(([x,y,z,metal])=>({
   x,y:y-pivotHeight,z,metal:!!metal,point:new Vector3(),normal:new Vector3(0,1,0),
   road:0,projection:1,slip:0,gap:0,force:0,work:0,mu:0,active:true
 }));
 private up=new Vector3();
 private velocity=new Vector3();
 private tilt=new Quaternion();
 private axis=new Vector3();
 private spin=new Quaternion();
 reset(){
   for(const p of this.patches){
     p.active=true;p.gap=p.road=p.force=p.work=p.slip=p.mu=0;p.projection=1;
     p.normal.set(0,1,0);p.point.set(0,0,0);
   }
 }
 sample(track:Road,pose:Pose,heave:number,pitch:number,roll:number,speed:number,vy:number,yaw:number){
   const {position,quaternion}=pose;
   this.up.set(0,1,0).applyQuaternion(quaternion);
   this.tilt.setFromAxisAngle(this.axis.set(1,0,0),pitch+staticRake)
     .multiply(this.spin.setFromAxisAngle(this.axis.set(0,0,1),roll));
   for(const p of this.patches){
     const v=p.point.set(p.x,p.y,p.z).applyQuaternion(this.tilt);
     const localHeight=v.y+pivotHeight-staticDrop+heave+rootClearance;
     v.y=localHeight-rootClearance;
     v.applyQuaternion(quaternion).add(position);v.y+=rootClearance;
     const hit=track.surface?.contact(v);
     const height=track.surface?hit?.height:track.getSurfaceHeightAt(v);
     p.active=height!==undefined;
     if(height===undefined){p.road=p.slip=0;continue;}
     if(hit)p.normal.copy(hit.normal);else p.normal.set(0,1,0);
     p.projection=Math.max(.1,p.normal.dot(this.up));
     p.road=localHeight+(height-v.y)*p.normal.y/p.projection;
     v.y=height;
     const velocity=this.velocity.set(vy+yaw*p.z,0,speed-yaw*p.x).applyQuaternion(quaternion);
     p.slip=velocity.addScaledVector(p.normal,-velocity.dot(p.normal)).length();
     p.mu=(p.metal ? .28 : .36)*(hit?.material==='kerb'?1.12:1);
   }
 }
}
