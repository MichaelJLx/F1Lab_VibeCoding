import {MathUtils,Quaternion,Vector3,type Group,type PerspectiveCamera} from 'three';

// With a 24-bit depth buffer, the 2 cm inspection plane costs over 14 cm
// per depth step at 200 scene units. Reserve that range for close inspection.
export function sceneNear(mode:'follow'|'trackside'|'helmet'|'onboard',distance:number,height:number){
 if(mode==='helmet')return .12;
 if(mode==='onboard')return .08;
 if(mode==='trackside')return .8;
 return .02+.48*MathUtils.smoothstep(distance,4,6)*MathUtils.smoothstep(height,.1,1.25);
}

// Both ends of the sight line live in the vehicle frame. No accumulation of
// world-space heading deltas, even on a camera cut or a recovery teleport.
export class ChaseMount {
 private eye=new Vector3();
 private aim=new Vector3();
 private inverse=new Quaternion();
 private grid=0;
 private custom=false;

 constructor(grid:boolean){
   this.grid=Number(grid);
 }
 preset(x:number,y:number,z:number,aimY:number){
   this.custom=true;
   this.eye.set(x,y,z);
   this.aim.set(0,aimY,0);
 }
 orbit(){this.custom=true;}
 // OrbitControls changes its camera synchronously on wheel and drag events.
 // Capture those edits before the simulation advances the car.
 capture(car:Group,camera:PerspectiveCamera,target:Vector3,scale:number){
   if(!this.custom)return;
   this.inverse.copy(car.quaternion).invert();
   this.eye.copy(camera.position).sub(car.position).applyQuaternion(this.inverse).divideScalar(scale);
   this.aim.copy(target).sub(car.position).applyQuaternion(this.inverse).divideScalar(scale);
 }
 sync(car:Group,camera:PerspectiveCamera,target:Vector3,scale:number,waiting:boolean,dt:number){
   if(!this.custom){
     this.grid=waiting?1:MathUtils.damp(this.grid,0,4.5,dt);
     const distance=Math.max(7.25,3.12+3.42/camera.aspect);
     this.eye.set(0,2.16+.09*this.grid,-distance);
     this.aim.set(0,.73+.51*this.grid,1.55+.95*this.grid);
   }
   camera.position.copy(this.eye).multiplyScalar(scale).applyQuaternion(car.quaternion).add(car.position);
   target.copy(this.aim).multiplyScalar(scale).applyQuaternion(car.quaternion).add(car.position);
 }
}
