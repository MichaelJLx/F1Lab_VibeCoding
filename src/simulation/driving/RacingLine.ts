import * as T from 'three';
import type {CircuitTrack} from '../../tracks/CircuitTrack';
export class RacingLine {
 group=new T.Group();
 curve:T.CatmullRomCurve3;mesh:T.Mesh;
 private pendingPath?:(distance:number)=>T.Vector3;
 private pendingShade?:(s:number)=>number;
 // Display state never calls the driver or changes a planned path.
 setVisible(selected:boolean){
 this.mesh.visible=selected&&this.renderEnabled;
 if(this.mesh.visible){if(this.pendingPath)this.update(this.pendingPath);if(this.pendingShade)this.shade(this.pendingShade);}
 }
 private onSurface(point:T.Vector3){point.y=(this.track.getSurfaceHeightAt(point)??point.y)+.03;return point;}
 constructor(public track:CircuitTrack,private renderEnabled=true){
 const points=track.layout.nodes.map((n,i)=>track.point(n.s,track.layout.reference?.lineOffsets[i]??0));this.curve=new T.CatmullRomCurve3(points,true,'centripetal');
 this.mesh=new T.Mesh(new T.BufferGeometry(),new T.MeshBasicMaterial({vertexColors:true,side:T.DoubleSide,transparent:true,depthWrite:false,polygonOffset:true,polygonOffsetFactor:-2,polygonOffsetUnits:-2}));
 this.mesh.renderOrder=3;this.group.add(this.mesh);this.mesh.visible=renderEnabled;
 }
 // Reuse the topology across plans. Adjacent sections of each dash share
 // a cross-section, so tight corners cannot open gaps between their quads.
 private allocate(){
   const g=this.mesh.geometry,distances:number[]=[],indices:number[]=[];
   for(let start=0;start<this.track.length;start+=5.5){
     const end=Math.min(start+3.5,this.track.length);
     for(let j=0;j<=5;j++){
       const distance=Math.min(start+.7*j,end),i=distances.length;
       distances.push(distance,distance);
       if(j)indices.push(i-2,i-1,i,i-1,i+1,i);
       if(distance===end)break;
     }
   }
   g.setAttribute('station',new T.Float32BufferAttribute(distances,1));
   for(const name of ['position','color'])g.setAttribute(name,new T.BufferAttribute(new Float32Array(distances.length*3),3));
   g.setIndex(indices);
 }
 update(sample:(distance:number)=>T.Vector3,prepared?:Float32Array){
   if(!this.renderEnabled)return;
   if(!this.mesh.visible){this.pendingPath=sample;return;}
   this.pendingPath=undefined;
   const g=this.mesh.geometry;
   if(!g.hasAttribute('station'))this.allocate();
   const position=g.getAttribute('position');
   if(prepared)position.array.set(prepared);
   else this.samplePositions(sample,position);
   position.needsUpdate=true;
   g.computeBoundingSphere();
 }
 // Build the same surface-conforming dashes in the planning worker. Transfer a
 // separate array so the worker keeps its station topology for the next lap.
 prepare(sample:(distance:number)=>T.Vector3){
   const g=this.mesh.geometry;
   if(!g.hasAttribute('station'))this.allocate();
   const array=new Float32Array(g.getAttribute('position').array.length);
   this.samplePositions(sample,new T.BufferAttribute(array,3));
   return array;
 }
 private samplePositions(sample:(distance:number)=>T.Vector3,position:T.BufferAttribute|T.InterleavedBufferAttribute){
   const stations=this.mesh.geometry.getAttribute('station');
   const side=new T.Vector3(),p=new T.Vector3();
   let current=sample(0),previous=current;
   for(let i=0;i<stations.count;i+=2){
     const next=i+2<stations.count?sample(stations.getX(i+2)):current;
     side.set(next.z-previous.z,0,previous.x-next.x).normalize().multiplyScalar(.1);
     for(let j=0;j<2;j++){
       this.onSurface(p.copy(current).addScaledVector(side,j?-1:1));
       position.setXYZ(i+j,p.x,p.y,p.z);
     }
     previous=current;current=next;
   }
 }
 shade(braking:(distance:number)=>number){
   if(!this.renderEnabled)return;
   if(!this.mesh.visible){this.pendingShade=braking;return;}
   this.pendingShade=undefined;
   const g=this.mesh.geometry,stations=g.getAttribute('station'),colors=g.getAttribute('color');
   const clear=new T.Color('#a8f0a0'),brake=new T.Color('#fb765a'),coast=new T.Color('#9dbbc5'),color=new T.Color();
   for(let i=0;i<stations.count;i+=2){
     const deceleration=braking(stations.getX(i));
     color.copy(deceleration< -1?clear:coast).lerp(brake,T.MathUtils.smoothstep(deceleration,1,18));
     colors.setXYZ(i,color.r,color.g,color.b);
     colors.setXYZ(i+1,color.r,color.g,color.b);
   }
   colors.needsUpdate=true;
 }
 dispose(){this.pendingPath=undefined;this.pendingShade=undefined;this.mesh.geometry.dispose();(this.mesh.material as T.Material).dispose();}
 point(s:number){return this.curve.getPoint(this.track.wrap(s)/this.track.length);}
}
