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
 type Upload={pos:T.BufferAttribute,normal:T.BufferAttribute,ranges:number[][],dirty:boolean};
 const buffers=new Map<T.BufferGeometry,Upload>();
 const frames=new Map<T.Mesh,T.Matrix4>();
 const pivots=new Set<T.Group>();
 function hubTransform(inverse:T.Matrix4,wheel:Hub){
   pivots.add(wheel.pivot);
   return {inverse,wheel,offset:new T.Matrix4().makeTranslation(-wheel.base.x,-wheel.base.y,-wheel.base.z),
     matrix:new T.Matrix4().multiplyScalar(0),normal:new T.Matrix3(),changed:false};
 }
 const hubs=new Map<string,ReturnType<typeof hubTransform>>();
 const links=rig.links.map(link=>{
   const mesh=chassis.getObjectByName(link.group)?.children[link.primitive] as T.Mesh;
   if(!mesh?.isMesh)throw new Error('Suspension rig does not match '+link.group);
   let attributes=buffers.get(mesh.geometry);
   if(!attributes){
     const clone=(name:string)=>{const source=mesh.geometry.getAttribute(name),array=new Float32Array(source.count*3);for(let i=0;i<source.count;i++){array[i*3]=source.getX(i);array[i*3+1]=source.getY(i);array[i*3+2]=source.getZ(i);}const result=new T.BufferAttribute(array,3).setUsage(T.DynamicDrawUsage);mesh.geometry.setAttribute(name,result);return result;};
     attributes={pos:clone('position'),normal:clone('normal'),ranges:[],dirty:false};buffers.set(mesh.geometry,attributes);
   }
   const {pos,normal}=attributes;
   attributes.ranges.push(...link.ranges);
   let inverse=frames.get(mesh);
   if(!inverse){inverse=new T.Matrix4();frames.set(mesh,inverse);}
   const id=mesh.id+'-'+link.corner;
   let hub=hubs.get(id);
   if(!hub){hub=hubTransform(inverse,wheels[link.corner]);hubs.set(id,hub);}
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
   return {attributes,hub,vertices,data,bones,end,upright:link.upright};
 });
 // Merge adjacent strips once. A culled mesh may go many frames without
 // uploading, so the next upload must cover every moving strip in the buffer.
 for(const buffer of buffers.values()){
   const merged:number[][]=[];
   for(const [start,end] of buffer.ranges.sort((a,b)=>a[0]-b[0])){
     const previous=merged[merged.length-1];
     if(previous&&start<=previous[1]+32)previous[1]=Math.max(previous[1],end);
     else merged.push([start,end]);
   }
   buffer.ranges=merged;
 }
 const matrix=new T.Matrix4();
 const end=new T.Vector3(),direction=new T.Vector3(),origin=new T.Vector3();
 const turn=new T.Quaternion(),stretch=new T.Matrix4();
 return ()=>{
   for(const pivot of pivots)pivot.updateWorldMatrix(true,false);
   for(const [mesh,inverse] of frames){
     mesh.updateWorldMatrix(true,false);
     inverse.copy(mesh.matrixWorld).invert();
   }
   for(const hub of hubs.values()){
     matrix.multiplyMatrices(hub.inverse,hub.wheel.pivot.matrixWorld).multiply(hub.offset);
     hub.changed=false;
     for(let i=0;i<16;i++){
       if(Math.abs(matrix.elements[i]-hub.matrix.elements[i])<1e-6)continue;
       hub.changed=true;hub.matrix.copy(matrix);hub.normal.getNormalMatrix(matrix);break;
     }
   }
   for(const link of links){
     if(!link.hub.changed)continue;
     const {attributes,vertices,data,bones}=link;
     const {pos,normal}=attributes;
     attributes.dirty=true;
     const {matrix,normal:rotation}=link.hub;
     if(!link.upright){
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
       let px=m[0]*x+m[4]*y+m[8]*z+m[12];
       let py=m[1]*x+m[5]*y+m[9]*z+m[13];
       let pz=m[2]*x+m[6]*y+m[10]*z+m[14];
       if(arm!==1){
         px=x*(1-arm)+arm*px;py=y*(1-arm)+arm*py;pz=z*(1-arm)+arm*pz;
       }
       if(joint!==0){
         px+=(hub[0]*x+hub[4]*y+hub[8]*z+hub[12]-px)*joint;
         py+=(hub[1]*x+hub[5]*y+hub[9]*z+hub[13]-py)*joint;
         pz+=(hub[2]*x+hub[6]*y+hub[10]*z+hub[14]-pz)*joint;
       }
       positions[at]=px;positions[at+1]=py;positions[at+2]=pz;
       const n=link.upright?rotation.elements:bone.normal.elements;
       const a=data[j+3],b=data[j+4],c=data[j+5];
       // Match the position weights at both sockets, including upright steer.
       let nx=n[0]*a+n[3]*b+n[6]*c,ny=n[1]*a+n[4]*b+n[7]*c,nz=n[2]*a+n[5]*b+n[8]*c;
       if(arm!==1){nx=a+(nx-a)*arm;ny=b+(ny-b)*arm;nz=c+(nz-c)*arm;}
       if(joint!==0){
         const r=rotation.elements;
         nx+=(r[0]*a+r[3]*b+r[6]*c-nx)*joint;
         ny+=(r[1]*a+r[4]*b+r[7]*c-ny)*joint;
         nz+=(r[2]*a+r[5]*b+r[8]*c-nz)*joint;
       }
       const length=Math.sqrt(nx*nx+ny*ny+nz*nz)||1;
       normals[at]=nx/length;normals[at+1]=ny/length;normals[at+2]=nz/length;
     }
   }
   for(const buffer of buffers.values()){
     if(!buffer.dirty)continue;
     buffer.dirty=false;
     const {pos,normal,ranges}=buffer;
     pos.clearUpdateRanges();normal.clearUpdateRanges();
     for(const [start,end] of ranges){pos.addUpdateRange(start*3,(end-start+1)*3);normal.addUpdateRange(start*3,(end-start+1)*3);}
     pos.needsUpdate=true;normal.needsUpdate=true;
   }
 };
}
