import * as T from 'three';
import {mergeGeometries} from 'three/addons/utils/BufferGeometryUtils.js';

// Shoulder yoke stays under the belts. Only the short webs and helmet
// anchors move with the shell. All positions are sprung-chassis metres.
export function headRestraint(body:T.Group,helmet:T.Group){
 const composite=new T.MeshStandardMaterial({color:0x2b2d31,roughness:.45,metalness:.22});
 const web=new T.MeshStandardMaterial({color:0x151619,roughness:.86});
 const mounts=new T.MeshStandardMaterial({color:0x9b9b97,roughness:.32,metalness:.78});
 const frame:T.BufferGeometry[]=[],straps:T.BufferGeometry[]=[];
 const collar=new T.Shape();
 collar.moveTo(-.112,.265);collar.lineTo(-.112,.299);
 collar.quadraticCurveTo(-.071,.303,-.068,.343);collar.lineTo(-.061,.423);
 collar.quadraticCurveTo(-.061,.441,-.046,.441);collar.lineTo(.046,.441);
 collar.quadraticCurveTo(.061,.441,.061,.423);collar.lineTo(.068,.343);
 collar.quadraticCurveTo(.071,.303,.112,.299);collar.lineTo(.112,.265);
 frame.push(new T.ExtrudeGeometry(collar,{depth:.012,bevelThickness:.003,bevelSize:.003,bevelSegments:2}).translate(0,0,.146));
 const links=[-1,1].map(side=>{
   // Form the two shoulder pads and lay the harness over each pad.
   const pad=new T.CatmullRomCurve3([
     new T.Vector3(.103*side,.278,.145),new T.Vector3(.12*side,.294,.212),
     new T.Vector3(.12*side,.287,.297),new T.Vector3(.112*side,.254,.374),
     new T.Vector3(.085*side,.196,.444),new T.Vector3(.07*side,.122,.52)
   ]);
   const sweep=(width:number,height:number,lift:number,count:number)=>{
     const g=new T.BoxGeometry(width,height,1,1,1,count),p=g.getAttribute('position');
     for(let i=0;i<p.count;i++){
       const v=pad.getPoint((p.getZ(i)+.5)*count/25);
       p.setXYZ(i,v.x+p.getX(i),v.y+p.getY(i)+lift,v.z);
     }
     g.computeVertexNormals();return g;
   };
   frame.push(sweep(.071,.022,0,17).toNonIndexed());
   straps.push(sweep(.044,.006,.014,25),sweep(.063,.012,-.016,17));
   const pin=new T.Mesh(new T.CylinderGeometry(.008,.008,.009,12).rotateZ(Math.PI/2),mounts);
   pin.position.set(side*.113,-.049,-.05);helmet.add(pin);
   const tether=new T.Mesh(new T.BoxGeometry(.004,.017,1),web);
   const anchor=new T.Vector3(side*.059,.408,.15);
   body.add(tether);
   return {pin,tether,anchor};
 });
 body.add(new T.Mesh(mergeGeometries(frame),composite),new T.Mesh(mergeGeometries(straps),web));
 const inverse=new T.Matrix4(),point=new T.Vector3(),forward=new T.Vector3(0,0,1),delta=new T.Vector3();
 return ()=>{
   helmet.updateMatrix();
   const mount=helmet.parent!;
   mount.updateMatrix();body.updateMatrix();inverse.copy(body.matrix).invert();
   for(const {pin,tether,anchor} of links){
     point.copy(pin.position).applyMatrix4(helmet.matrix).applyMatrix4(mount.matrix);
     point.applyMatrix4(inverse);
     delta.subVectors(point,anchor);tether.scale.z=delta.length();
     tether.position.lerpVectors(anchor,point,.5);
     tether.quaternion.setFromUnitVectors(forward,delta.normalize());
   }
 };
}
