import {Euler,Object3D,Quaternion,Vector3,type Camera} from 'three';
import cameraRig from '../../../vehicles/rb22/rig/cameras.json';

const eye=cameraRig.eye;
const restInverse=new Quaternion().setFromEuler(new Euler(eye.pitch,Math.PI,0,'YXZ')).invert();
const neckToEye=new Vector3(0,.068,.09);
const localOffset=neckToEye.clone().applyQuaternion(restInverse);

/** Single eye frame on the sprung chassis, also used when viewed from outside. */
export class HelmetMount extends Object3D {
 private readonly worldScale=new Vector3();
 private readonly rotated=new Vector3();
 private fitted=false;
 fit(shell:Object3D){
   shell.quaternion.copy(restInverse);
   shell.position.set(0,0,-neckToEye.z).applyQuaternion(restInverse);
   this.add(shell);this.fitted=true;
   this.sync(undefined,{yaw:0,pitch:0},0,0,0);
 }
 sync(camera:Camera|undefined,look:{yaw:number;pitch:number},roll:number,heave:number,surge:number){
   this.position.set(eye.position[0],eye.position[1]+heave,eye.position[2]+surge);
   this.rotation.set(eye.pitch+look.pitch,Math.PI+look.yaw,roll,'YXZ');
   if(this.fitted){
     // Move the eyes through an arc about the neck. The optical pitch of the
     // camera is part of the bind pose, not an additional head tilt.
     this.position.add(this.rotated.copy(localOffset).applyQuaternion(this.quaternion)).sub(neckToEye);
   }
   if(!camera)return;
   this.updateWorldMatrix(true,false);
   this.matrixWorld.decompose(camera.position,camera.quaternion,this.worldScale);
 }
}
