import {Quaternion,Vector2,Vector3,type Camera} from 'three';
import rig from '../../../vehicles/rb22/rig/cameras.json';

type Motion={vy:number;yawRate:number;ay:number;acceleration:number};
type Wind={windX:number;windZ:number};

// Vehicle axes in metres: +X driver's left, +Y up, +Z forward. Use the
// velocity of the air (opposite of the direction the car is travelling).
// This also works before the first physics step, e.g. wind on the grid.
export class RainFrame {
 readonly wind=new Vector2();
 readonly air=new Vector3();
 readonly gravity=new Vector3(0,-1,0);
 readonly apparent=new Vector3(0,-1,0);
 readonly orientation=new Quaternion();
 yawRate=0;
 private inverse=new Quaternion();
 update(rotation:Quaternion,speed:number,motion:Motion,wind:Wind){
   this.wind.set(wind.windX,wind.windZ);
   this.orientation.copy(rotation);
   this.inverse.copy(rotation).invert();
   this.air.set(wind.windX,0,wind.windZ).applyQuaternion(this.inverse);
   this.air.x-=motion.vy;this.air.z-=speed;
   this.gravity.set(0,-1,0).applyQuaternion(this.inverse);
   this.apparent.copy(this.gravity);
   this.apparent.x-=motion.ay/9.81;
   this.apparent.z-=motion.acceleration/9.81;
   this.yawRate=motion.yawRate;
 }
}

// Camera axes: +X image right, -Z looking forward. Keep linear flow at the
// eye separate from angular motion about it. The latter varies over the lens.
export class LensFrame {
 readonly air=new Vector3();
 readonly fall=new Vector3();
 readonly apparent=new Vector3();
 readonly spin=new Vector3();
 private last=new Quaternion();
 private delta=new Quaternion();
 private toEye=new Quaternion();
 update(frame:RainFrame,camera:Camera,helmet:boolean,dt:number,cut:boolean){
   const rotation=camera.quaternion;
   const toEye=this.toEye.copy(rotation).invert().multiply(frame.orientation);
   const z=helmet?rig.eye.position[2]:rig.lens.fallback[2];
   this.air.copy(frame.air);
   this.air.x-=frame.yawRate*z;
   if(!helmet)this.air.z+=frame.yawRate*rig.lens.lateral;
   this.air.applyQuaternion(toEye);
   this.apparent.copy(frame.apparent).applyQuaternion(toEye);
   this.fall.copy(frame.gravity).applyQuaternion(toEye);
   this.spin.setScalar(0);
   if(!cut && dt>0 && dt<.15){
     // Log of the shortest rotation from the previous pose, in current axes.
     const q=this.delta.copy(rotation).invert().multiply(this.last);
     const s=Math.hypot(q.x,q.y,q.z);
     if(s>1e-7)this.spin.set(q.x,q.y,q.z).multiplyScalar(
       -Math.sign(q.w)*Math.min(9,2*Math.atan2(s,Math.abs(q.w))/dt)/s);
   }
   this.last.copy(rotation);
 }
}
