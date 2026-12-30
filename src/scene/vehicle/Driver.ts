import * as T from 'three';
import cameraRig from '../../../vehicles/rb22/rig/cameras.json';
import {driverAtlas} from './DriverLivery';
import {driverHelmet} from './DriverHelmet';
import {headRestraint} from './HeadRestraint';
import type {HelmetMount} from '../camera/HelmetMount';

// The lower link includes 36 mm of palm past the wrist crease.
// Solve the intersection of two spheres. Project the preferred elbow
// direction onto its circle, so steering never stretches the arms.
function elbowSolver(){
 const axis=new T.Vector3(),pole=new T.Vector3();
 return (shoulder:T.Vector3,palm:T.Vector3,side:number,lock:number,out:T.Vector3)=>{
   axis.subVectors(palm,shoulder);
   const span=Math.max(.001,axis.length());axis.divideScalar(span);
   const upper=.265,lower=.320;
   const along=(span*span+upper*upper-lower*lower)/(2*span);
   const offset=Math.sqrt(Math.max(0,upper*upper-along*along));
   // Keep the rising arm outside the descending one in a hairpin.
   const cross=T.MathUtils.smoothstep(Math.abs(lock),1.6,Math.PI);
   const high=side*Math.sign(lock)*cross;
   pole.set(side*(.22+.76*cross),-1+1.60*high-.10*cross,.11);
   pole.addScaledVector(axis,-pole.dot(axis)).normalize();
   return out.copy(shoulder).addScaledVector(axis,along).addScaledVector(pole,offset);
 };
}

// Both gloves and sleeves use the original garment/hand surfaces. Each
// pair shares one set of weights, with independent bone poses per side.
function jointMesh(geometry:T.BufferGeometry,cloth:T.Material,axis:'y'|'z',start:number,end:number){
 if(!geometry.hasAttribute('skinIndex')){
   const pos=geometry.getAttribute('position');
   const indices=new Uint16Array(pos.count*4),weights=new Float32Array(pos.count*4);
   for(let i=0;i<pos.count;i++){
     const mix=T.MathUtils.smoothstep(axis==='y'?pos.getY(i):pos.getZ(i),start,end);
     indices[4*i+1]=1;
     weights[4*i]=1-mix;weights[4*i+1]=mix;
   }
   geometry.setAttribute('skinIndex',new T.Uint16BufferAttribute(indices,4));
   geometry.setAttribute('skinWeight',new T.Float32BufferAttribute(weights,4));
 }
 const mesh=new T.SkinnedMesh(geometry,cloth);
 const base=new T.Bone(),tip=new T.Bone();
 mesh.add(base,tip);mesh.bind(new T.Skeleton([base,tip]));
 return {mesh,base,tip};
}

function arm(side:number,cloth:T.Material,wheel:T.Group,body:T.Group,source:T.Group){
 const geometry=(name:string)=>(source.getObjectByName(name) as T.Mesh).geometry;
 const suit=new T.Mesh(geometry('Suit'),cloth);suit.receiveShadow=true;
 const {mesh:hand,base:carpus}=jointMesh(geometry('Grasp'),cloth,'z',-.079,-.016);
 hand.receiveShadow=true;
 hand.boundingSphere=new T.Sphere(new T.Vector3(.133,0,-.036),.124);
 const holder=new T.Group();holder.name='driver-glove';holder.scale.x=side;
 const lever=new T.MeshStandardMaterial({color:0x35383f,metalness:.64,roughness:.4});
 const shift=new T.Mesh(new T.BoxGeometry(.065,.038,.004),lever);
 shift.position.set(.089,.022,.031);
 const clutch=shift.clone();clutch.position.set(.086,-.021,.028);
 holder.add(hand,shift,clutch);wheel.add(holder);
 suit.scale.x=side;body.add(suit);
 // The whole sleeve is one garment. Its rest origin sits on the elbow.
 // Blend the two bones over the fold so neither cut ends nor telescoping
 // sections can appear at the elbow, even at opposite steering locks.
 const {mesh:sleeve,base:upper,tip:lower}=jointMesh(geometry('Sleeve'),cloth,'y',-.052,.052);
 sleeve.name='driver-sleeve';sleeve.receiveShadow=true;sleeve.scale.x=side;
 sleeve.boundingSphere=new T.Sphere(new T.Vector3(),.33);
 body.parent!.add(sleeve);
 const socket=new T.Vector3(side*.158,.201,.252),shoulder=new T.Vector3();
 const elbow=sleeve.position,palm=new T.Vector3(),solve=elbowSolver();
 const joint=new T.Vector3(.133,.004,-.044),forward=new T.Vector3(0,0,1);
 const inverse=new T.Quaternion(),wristAxis=new T.Vector3();
 const axis=new T.Vector3(),across=new T.Vector3(),out=new T.Vector3(),basis=new T.Matrix4();
 const proximal=new T.Vector3();
 return {
   pose(center:T.Vector3){
     shoulder.copy(socket).applyQuaternion(body.quaternion).add(body.position);
     // A small forward roll of the shoulders at large locks allows the
     // upper arm to clear the chin without moving the belted torso.
     shoulder.z+=.022*T.MathUtils.smoothstep(Math.abs(wheel.rotation.z),1.6,2.85);
     palm.copy(joint);palm.x*=side;
     palm.applyQuaternion(wheel.quaternion).add(center);
     solve(shoulder,palm,side,wheel.rotation.z,elbow);
     // Transport the forearm frame across the elbow by the shortest
     // rotation. Independent lookAt frames can twist a sleeve inside out.
     axis.subVectors(palm,elbow).normalize();
     proximal.subVectors(elbow,shoulder).normalize();
     // The palm pivot is 36 mm ahead of the anatomical wrist. Align
     // the heel of the hand with the forearm in mirrored grip space,
     // leaving the fingers fixed to the wheel and its moving paddles.
     wristAxis.copy(axis).applyQuaternion(inverse.copy(wheel.quaternion).invert());
     wristAxis.x*=side;
     carpus.quaternion.setFromUnitVectors(forward,wristAxis);
     carpus.position.copy(joint).applyQuaternion(carpus.quaternion).negate().add(joint);
     axis.x*=side;proximal.x*=side;
     across.set(-axis.z,0,axis.x).normalize();out.crossVectors(across,axis);
     lower.quaternion.setFromRotationMatrix(basis.makeBasis(across,axis,out));
     upper.quaternion.setFromUnitVectors(axis,proximal).multiply(lower.quaternion);
   },
   pull(value:number,bite:number){
     hand.morphTargetInfluences![0]=value;hand.morphTargetInfluences![1]=bite;
     shift.position.z=.031-.009*value;clutch.position.z=.028-.009*bite;
   }
 };
}

/** Positive X is the driver's left. Upshift on the right, downshift on the left. */
export class PaddleMotion{
 private previous?:number;
 private age=1;
 private side=0;
 left=0;right=0;clutch=0;
 reset(){this.previous=undefined;this.age=1;this.left=this.right=this.clutch=0;}
 update(gear:number,held:boolean,dt:number){
   if(this.previous!==undefined&&gear!==this.previous){
     this.side=Math.sign(gear-this.previous);this.age=0;
   }
   this.previous=gear;
   if(dt<=0)return;
   this.age+=Math.min(dt,.04);
   const pull=T.MathUtils.smoothstep(this.age,0,.032)*(1-T.MathUtils.smoothstep(this.age,.055,.171));
   this.left=this.side<0?pull:0;
   this.right=this.side>0?pull:0;
   this.clutch=T.MathUtils.damp(this.clutch,held?1:0,held?20:32,dt);
 }
}

export class Driver{
 readonly paddles=new PaddleMotion();
 private readonly left:ReturnType<typeof arm>;
 private readonly right:ReturnType<typeof arm>;
 private readonly center=new T.Vector3();
 private readonly body=new T.Group();
 private readonly tether:()=>void;
 private angle=Infinity;
 readonly helmet:T.Group;
 constructor(chassis:T.Group,private wheel:T.Group,private mount:HelmetMount,source:T.Group,map:T.Texture=driverAtlas()){
   const cloth=new T.MeshStandardMaterial({map,vertexColors:true,roughness:.82,side:T.DoubleSide});
   this.body.name='driver-suit';this.body.position.y=-.012;chassis.add(this.body);
   this.helmet=driverHelmet(map);mount.fit(this.helmet);
   this.tether=headRestraint(this.body,this.helmet);
   this.left=arm(1,cloth,wheel,this.body,source);this.right=arm(-1,cloth,wheel,this.body,source);
   this.center.copy(wheel.position).add(wheel.parent!.position);
   this.pose();
 }
 pose(){
   // Quaternion restoration after replay can wrap the Euler yaw by 2π.
   const yaw=T.MathUtils.euclideanModulo(this.mount.rotation.y,2*Math.PI)-Math.PI;
   const seatZ=-.066+(this.mount.position.z-cameraRig.eye.position[2])*.12;
   const twist=T.MathUtils.clamp(yaw*.105,-.046,.046);
   if(this.angle!==this.wheel.rotation.z||this.body.rotation.y!==twist||this.body.position.z!==seatZ){
     // The belts hold the hips against the seat as the shoulders turn.
     this.body.rotation.y=twist;this.body.position.z=seatZ;
     this.body.position.x=-.53*Math.sin(twist);
     this.angle=this.wheel.rotation.z;
     this.left.pose(this.center);this.right.pose(this.center);
   }
   this.tether();
 }
 update(gear:number,held:boolean,dt:number,firstPerson:boolean){
   this.helmet.visible=!firstPerson;
   this.pose();this.paddles.update(gear,held,dt);
   this.left.pull(this.paddles.left,this.paddles.clutch);
   this.right.pull(this.paddles.right,0);
 }
}
