import {Object3D,Vector3,type Camera} from 'three';
import cameraRig from '../../../vehicles/rb22/rig/cameras.json';

/** Parent this to the sprung chassis. Only the eye pose inherits its display scale. */
export class HelmetMount extends Object3D {
 private readonly worldScale=new Vector3();
 sync(camera:Camera,look:{yaw:number;pitch:number},roll:number,heave:number,surge:number){
   const eye=cameraRig.eye;
   this.position.set(eye.position[0],eye.position[1]+heave,eye.position[2]+surge);
   this.rotation.set(eye.pitch+look.pitch,Math.PI+look.yaw,roll,'YXZ');
   // Physics moves both ancestors before WebGLRenderer updates scene matrices.
   this.updateWorldMatrix(true,false);
   this.matrixWorld.decompose(camera.position,camera.quaternion,this.worldScale);
 }
}
