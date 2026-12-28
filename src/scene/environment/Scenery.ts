import * as T from 'three';
import type {CircuitTrack} from '../../tracks/CircuitTrack';
import {ardennesRoute,type Landscape,type SurfaceBatch} from './Landscape';
import {circuitBuildings} from './CircuitBuildings';

function detail(net=false){
 const size=128,data=new Uint8Array(size*size*4);
 let seed=120;
 for(let i=0;i<data.length;i+=4){
   seed=(Math.imul(seed,1664525)+1013904223)>>>0;
   const x=(i/4)%size,y=Math.floor(i/4/size);
   const wire=((x+y)%64<3 || (x-y+size)%64<3);
   const grain=194+(seed>>>26);
   data.fill(net?255:grain,i,i+3);data[i+3]=net?(wire?232:0):255;
 }
 const map=new T.DataTexture(data,size,size);
 map.wrapS=map.wrapT=T.RepeatWrapping;map.generateMipmaps=true;
 map.minFilter=T.LinearMipmapLinearFilter;map.magFilter=T.LinearFilter;map.needsUpdate=true;
 return map;
}

// A single reusable fir silhouette, with irregular branch skirts and shaded roots.
function conifer(distant=false){
 const positions:number[]=[],colors:number[]=[],indices:number[]=[];
 const ring=distant?5:8;
 const profile=distant?[[0,.045,.31],[.21,.29,.57],[.55,.2,.92],[1,.003,1.42]]:[[0,.045,.31],[.29,.037,.42],[.21,.29,.57],[.60,.09,.94],[.47,.224,.73],[.82,.055,1.14],[.68,.142,.92],[1,.003,1.42]];
 for(const [y,r,light] of profile){
   const start=positions.length/3;
   for(let i=0;i<ring;i++){
     const angle=i*Math.PI*2/ring+y*.63,radius=r*(1+.14*Math.cos(i*3+y*19));
     positions.push(Math.sin(angle)*radius,y+Math.sin(i*5)*r*.13,Math.cos(angle)*radius);
     colors.push(light,light,light);
     if(start){
       const a=start+i,b=start+(i+1)%ring;
       indices.push(a-ring,b-ring,a,b-ring,b,a);
     }
   }
 }
 const geometry=new T.BufferGeometry();
 geometry.setAttribute('position',new T.Float32BufferAttribute(positions,3));
 geometry.setAttribute('color',new T.Float32BufferAttribute(colors,3));
 geometry.setIndex(indices);geometry.computeVertexNormals();
 return geometry;
}

// Use the same edge samples as the rendered asphalt. Leave both pit merges open.
function edgePaint(track:CircuitTrack){
 const road=track.road.geometry.getAttribute('position'),uv=track.road.geometry.getAttribute('uv');
 const pos:number[]=[],idx:number[]=[];
 const a=new T.Vector3(),b=new T.Vector3();
 for(let i=0;i<road.count;i+=2){
   const s=uv.getY(i)*2;
   for(let side=0;side<2;side++){
     const j=pos.length/3;
     a.fromBufferAttribute(road,i+side);b.fromBufferAttribute(road,i+1-side).sub(a).normalize();
     a.y+=.009;
     pos.push(...a.addScaledVector(b,.045).toArray(),...a.addScaledVector(b,.17).toArray());
     if(i>0 && !(side===1 && ((s>track.length-441 && s<track.length-332)||(s>365 && s<525))))
       idx.push(j-4,j-3,j,j-3,j+1,j);
   }
 }
 const g=new T.BufferGeometry();g.setAttribute('position',new T.Float32BufferAttribute(pos,3));g.setIndex(idx);
 return new T.Mesh(g,new T.MeshBasicMaterial({color:0xeae7da,polygonOffset:true,polygonOffsetFactor:-1,polygonOffsetUnits:-1,side:T.DoubleSide}));
}

export class Scenery{
 static load(track:CircuitTrack){
   if(track.id==='be-1925')return new Scenery(track);
 }
 private group=new T.Group();
 private worker:Worker;
 private groves:T.InstancedMesh[]=[];
 private nearTree=conifer();
 private farTree=conifer(true);
 private eye=new T.Vector3();
 private constructor(track:CircuitTrack){
   this.group.name='Ardennes';
   track.group.add(this.group);
   this.worker=new Worker(new URL('./ardennes.worker.ts',import.meta.url),{type:'module'});
   this.worker.onmessage=({data}:MessageEvent<Landscape>)=>{
     this.worker.terminate();
     this.install(data);
   };
   this.worker.postMessage(ardennesRoute(track));
   this.group.add(circuitBuildings(track),edgePaint(track));
 }
 private install(data:Landscape){
   const grain=detail();
   const surface=(batch:SurfaceBatch,kind:string)=>{
     const geometry=new T.BufferGeometry();
     geometry.setAttribute('position',new T.BufferAttribute(batch.positions,3));
     geometry.setAttribute('color',new T.BufferAttribute(batch.colors,3,true));
     geometry.setAttribute('uv',new T.BufferAttribute(batch.uv,2));
     geometry.setIndex(new T.BufferAttribute(batch.indices,1));
     const net=kind==='net';
     const material=net?new T.MeshBasicMaterial({vertexColors:true,map:detail(true),transparent:true,depthWrite:false,side:T.DoubleSide}):
       new T.MeshLambertMaterial({vertexColors:true,map:grain,side:T.DoubleSide});
     if(batch.normals)geometry.setAttribute('normal',new T.BufferAttribute(batch.normals,3));
     material.forceSinglePass=true;
     const mesh=new T.Mesh(geometry,material);
     mesh.name=kind;mesh.receiveShadow=kind==='verge';
     this.group.add(mesh);
   };
   surface(data.terrain,'terrain');surface(data.verge,'verge');surface(data.wall,'wall');surface(data.net,'net');
   const geometry=this.nearTree,mat=new T.MeshLambertMaterial({vertexColors:true});
   const tiles=new Map<number,number[]>(),trees=data.trees;
   for(let i=0;i<trees.length;i+=5){
     const k=Math.floor(trees[i]/230)*100+Math.floor(trees[i+2]/230);
     if(!tiles.has(k))tiles.set(k,[]);
     tiles.get(k)!.push(i);
   }
   const m=new T.Matrix4(),color=new T.Color(),leaf=new T.Color(0x779253),scale=new T.Vector3();
   for(const ids of tiles.values()){
     const grove=new T.InstancedMesh(geometry,mat,ids.length);
     ids.forEach((i,j)=>{
       const h=trees[i+3],f=trees[i+4],w=h*(.68+.47*f);
       grove.setMatrixAt(j,m.makeRotationY(6.28*f).scale(scale.set(w,h,w)).setPosition(trees[i],trees[i+1],trees[i+2]));
       grove.setColorAt(j,color.setHex(0x335943).lerp(leaf,f*f));
     });
     grove.computeBoundingSphere();this.groves.push(grove);this.group.add(grove);
   }
 }
 update(camera:T.Camera,visible:boolean){
   this.group.visible=visible;
   if(!visible)return;
   this.eye.copy(camera.position).divideScalar(this.group.parent!.scale.x);
   for(const tree of this.groves){
     const b=tree.boundingSphere!;
     const distance=b.center.distanceToSquared(this.eye);
     tree.visible=distance<(640+b.radius)**2;
     if(!tree.visible)continue;
     // Reuse instance matrices and colours. Hysteresis keeps whole groves
     // from changing detail repeatedly as the car rounds a bend.
     const threshold=(tree.geometry===this.nearTree?235:205)+b.radius;
     tree.geometry=distance<threshold*threshold?this.nearTree:this.farTree;
   }
 }
 dispose(){
   this.worker.terminate();this.worker.onmessage=null;
   // Leave the attached near geometry to CircuitTrack, release the other LOD.
   for(const tree of this.groves)tree.geometry=this.nearTree;
   this.farTree.dispose();
 }
}
