import * as T from 'three';
import rig from '../../../vehicles/rb22/rig/suspension.json';
// The source diffuser strakes are split across two assemblies and extend
// 24 mm below the plank. Fit both halves together before capturing link rest poses.
export function fitDiffuserEdges(car:T.Object3D){
 const {top,scale,minX,maxZ}=rig.diffuser;
 const fitted=new Set<T.BufferGeometry>();
 for(const name of ['floor','rear-wing']){
   car.getObjectByName(name)?.traverse(mesh=>{
     if(!(mesh instanceof T.Mesh) || fitted.has(mesh.geometry))return;
     const geometry=mesh.geometry,pos=geometry.getAttribute('position');
     let touched=false;
     for(let i=0;i<pos.count;i++){
       const y=pos.getY(i);
       if(y>=top || pos.getZ(i)>maxZ || Math.abs(pos.getX(i))<minX)continue;
       pos.setY(i,top-(top-y)*scale);
       touched=true;
     }
     fitted.add(geometry);
     if(touched){
       pos.needsUpdate=true;
       geometry.computeBoundingBox();geometry.computeBoundingSphere();
     }
   });
 }
}

type Hub={pivot:T.Group,base:T.Vector3};

// Each branch pivots at its inboard mount. The upright end follows the same
// hub transform as the wheel, including steering; normals follow the arm frame.
export function bindSuspensionLinks(chassis:T.Group,wheels:Record<string,Hub>){
 const buffers=new Map<T.BufferGeometry,{pos:T.BufferAttribute,normal:T.BufferAttribute}>();
 const links=rig.links.map(link=>{
   const mesh=chassis.getObjectByName(link.group)?.children[link.primitive] as T.Mesh;
   if(!mesh?.isMesh)throw new Error('Suspension rig does not match '+link.group);
   let attributes=buffers.get(mesh.geometry);
   if(!attributes){
     const clone=(name:string)=>{const source=mesh.geometry.getAttribute(name),array=new Float32Array(source.count*3);for(let i=0;i<source.count;i++){array[i*3]=source.getX(i);array[i*3+1]=source.getY(i);array[i*3+2]=source.getZ(i);}const result=new T.BufferAttribute(array,3).setUsage(T.DynamicDrawUsage);mesh.geometry.setAttribute(name,result);return result;};
     attributes={pos:clone('position'),normal:clone('normal')};buffers.set(mesh.geometry,attributes);
   }
   const {pos,normal}=attributes;
   const vertices=link.ranges.flatMap(([a,b])=>Array.from({length:b-a+1},(_,i)=>a+i));
   const rest=vertices.map(i=>new T.Vector3().fromBufferAttribute(pos,i));
   const span=Math.max(.001,link.outer-link.inner),inner=rest.filter(v=>Math.abs(v.x)<link.inner+span*.12),outer=rest.filter(v=>Math.abs(v.x)>link.outer-span*.10);
   const mean=(points:T.Vector3[])=>{const result=new T.Vector3();for(const p of points)result.add(p);return result.divideScalar(Math.max(1,points.length));};
   const end=mean(outer),middle=mean(inner);
   const zs=inner.map(v=>v.z),fork=zs.length>0 && Math.max(...zs)-Math.min(...zs)>.16;
   const anchors=fork?[mean(inner.filter(v=>v.z<=middle.z)),mean(inner.filter(v=>v.z>middle.z))]:[middle];
   const bones=anchors.map(anchor=>({
     anchor,direction:end.clone().sub(anchor).normalize(),length:Math.max(.001,end.distanceTo(anchor)),
     transform:new T.Matrix4(),normal:new T.Matrix3()
   }));
   // Pack the immutable coordinates and socket blends once. Each vertex
   // needs just one affine transform, plus the hub blend at the outer joint.
   const data=new Float32Array(vertices.length*9);
   rest.forEach((v,i)=>{
     const w=T.MathUtils.clamp((Math.abs(v.x)-link.inner)/span,0,1);
     const j=i*9;
     v.toArray(data,j);
     data[j+3]=normal.getX(vertices[i]);data[j+4]=normal.getY(vertices[i]);data[j+5]=normal.getZ(vertices[i]);
     data[j+6]=fork && Math.abs(v.z-anchors[1].z)<Math.abs(v.z-anchors[0].z)?1:0;
     data[j+7]=T.MathUtils.smoothstep(w,0,.14);
     data[j+8]=T.MathUtils.smoothstep(w,.82,1);
   });
   return {mesh,pos,normal,vertices,data,bones,end,upright:link.upright,ranges:link.ranges,last:new T.Matrix4().multiplyScalar(0),wheel:wheels[link.corner]};
 });
 const matrix=new T.Matrix4(),offset=new T.Matrix4(),rotation=new T.Matrix3();
 const end=new T.Vector3(),direction=new T.Vector3(),origin=new T.Vector3();
 const turn=new T.Quaternion(),stretch=new T.Matrix4();
 return ()=>{
   for(const link of links){
     const {mesh,pos,normal,vertices,data,wheel,ranges,last,bones}=link;
     mesh.updateWorldMatrix(true,false);wheel.pivot.updateWorldMatrix(true,false);
     offset.makeTranslation(-wheel.base.x,-wheel.base.y,-wheel.base.z);
     matrix.copy(mesh.matrixWorld).invert().multiply(wheel.pivot.matrixWorld).multiply(offset);
     if(matrix.elements.every((value,i)=>Math.abs(value-last.elements[i])<1e-6))continue;
     last.copy(matrix);
     if(link.upright)rotation.getNormalMatrix(matrix);
     else{
       end.copy(link.end).applyMatrix4(matrix);
       for(const bone of bones){
         // R * (I + (stretch - 1) d dᵀ) about the inboard socket.
         const {anchor,transform}=bone,{x,y,z}=bone.direction;
         direction.subVectors(end,anchor);
         const k=direction.length()/bone.length-1;
         turn.setFromUnitVectors(bone.direction,direction.normalize());
         stretch.set(1+k*x*x,k*x*y,k*x*z,0,k*y*x,1+k*y*y,k*y*z,0,k*z*x,k*z*y,1+k*z*z,0,0,0,0,1);
         transform.makeRotationFromQuaternion(turn).multiply(stretch);
         transform.setPosition(origin.copy(anchor).applyMatrix4(transform).negate().add(anchor));
         bone.normal.getNormalMatrix(transform);
       }
     }
     const hub=matrix.elements,positions=pos.array,normals=normal.array;
     for(let i=0,j=0;i<vertices.length;i++,j+=9){
       const at=vertices[i]*3,bone=bones[data[j+6]];
       const x=data[j],y=data[j+1],z=data[j+2];
       const m=link.upright?hub:bone.transform.elements;
       const arm=link.upright?1:data[j+7],joint=link.upright?0:data[j+8];
       for(let r=0;r<3;r++){
         const transformed=m[r]*x+m[r+4]*y+m[r+8]*z+m[r+12];
         const v=data[j+r]*(1-arm)+arm*transformed;
         positions[at+r]=joint===0?v:v+(hub[r]*x+hub[r+4]*y+hub[r+8]*z+hub[r+12]-v)*joint;
       }
       const n=link.upright?rotation.elements:bone.normal.elements;
       const a=data[j+3],b=data[j+4],c=data[j+5];
       const nx=n[0]*a+n[3]*b+n[6]*c,ny=n[1]*a+n[4]*b+n[7]*c,nz=n[2]*a+n[5]*b+n[8]*c;
       const length=Math.sqrt(nx*nx+ny*ny+nz*nz)||1;
       normals[at]=nx/length;normals[at+1]=ny/length;normals[at+2]=nz/length;
     }
     for(const [start,end] of ranges){pos.addUpdateRange(start*3,(end-start+1)*3);normal.addUpdateRange(start*3,(end-start+1)*3);}
     pos.needsUpdate=true;normal.needsUpdate=true;
   }
 };
}
