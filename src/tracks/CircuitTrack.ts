import {SurfaceMaterial} from './SurfaceMaterial';
import {TrackBarriers} from './TrackBarriers';
import {RoadSpline} from './RoadSpline';
import {drivingProfile} from './DrivingProfile';
import {PitLane} from './PitLane';
import * as T from 'three';
import {addTrackBoards} from './BrakingBoards';
import {TrackSurface,junctionGrade,type ShoulderIndex,type ShoulderMesh} from './TrackSurface';
import type {CircuitData} from './CircuitData';
function kerbScale({taper,start,end}:CircuitData['kerbs'][number],s:number){
 return taper?taper.minimum+(1-taper.minimum)*T.MathUtils.smoothstep(Math.min(s-start,end-s),0,taper.distance):1;
}
function kerbWidth({width,widthProfile}:CircuitData['kerbs'][number],s:number){
 if(!widthProfile)return width;
 for(let i=1;i<widthProfile.length;i++){
   const [a,w]=widthProfile[i-1],[b,v]=widthProfile[i];
   if(s<=b)return T.MathUtils.lerp(w,v,T.MathUtils.smoothstep(s,a,b));
 }
 return widthProfile[widthProfile.length-1][1];
}
export type CollisionData={barriers:Float32Array;kinds?:Uint8Array;verge:ShoulderMesh;shoulders:ShoulderIndex|Float64Array};
export class CircuitTrack {
 onCollisionData?:(data:CollisionData)=>void;
 installCollisionData(data:CollisionData){
   this.barriers.install(data.barriers,data.kinds);
   this.surface.installShoulders(data.verge,data.shoulders);
   this.onCollisionData?.(data);
 }
 private spline?:RoadSpline;
 pit:PitLane;
 readonly surface=new TrackSurface();
 readonly barriers=new TrackBarriers();
 readonly pitVertices:Float32Array;
 get id(){return this.layout.id;}
 getSurfaceHeightAt(point:T.Vector3,includeKerbs=true){return this.surface.heightAt(point,includeKerbs);}
 getTrackElevationAt(s:number,offset=0){const p=this.point(s,offset);return this.surface.heightAt(p)??p.y;}
 group=new T.Group(); road:T.Mesh; curbs:T.Mesh; markings=new T.Group();signs=new T.Group();edges:T.LineSegments;
 length:number;startForward:T.Vector3;startLeft:T.Vector3;spawn:T.Vector3;spawnSlope=0;
 curbFaces:{s:number,heights:number[][],faces:T.Triangle[]}[]=[];
 private sampleScratch={a:new T.Vector3(),b:new T.Vector3(),p:new T.Vector3(),left:new T.Vector3()};
 private curveScratch=[new T.Vector3(),new T.Vector3(),new T.Vector3()];
 private curbPoint=new T.Vector3();private curbBary=new T.Vector3();
 private lastUnder?:boolean;
 private curbBands:{start:number,end:number,side:number}[]=[];
 profile!:ReturnType<typeof drivingProfile>;
 aeroZone(s:number){return this.profile.zones.findIndex(z=>(z.end<z.start?this.wrap(s)>=z.start||this.wrap(s)<z.end:this.wrap(s)>=z.start&&this.wrap(s)<z.end))+1;}
 constructor(public layout:CircuitData,signage=true){
 this.length=layout.geometryLength;
 const data=layout;
 // Pit geometry and map data use the original survey heading at the grid.
 const anchor=(s:number)=>{
   const t=this.wrap(s)/this.length*data.nodes.length,i=Math.floor(t),n=data.nodes;
   return new T.Vector3().copy(n[i]).lerp(n[(i+1)%n.length],t-i);
 };
 const start=anchor(data.grid.s),front=anchor(data.grid.s+1),back=anchor(data.grid.s-1);
 this.startForward=front.clone().sub(back);this.spawnSlope=this.startForward.y/Math.hypot(this.startForward.x,this.startForward.z);this.startForward.y=0;this.startForward.normalize();this.startLeft=new T.Vector3(-this.startForward.z,0,this.startForward.x);
 this.spawn=start.addScaledVector(this.startLeft,data.grid.lateral);
 this.profile=drivingProfile(this);
 this.pit=new PitLane(this);
 const vertices:number[]=[],indices:number[]=[],curbVertices:number[]=[],curbColors:number[]=[],curbIndices:number[]=[],lines:T.Vector3[]=[];
 // Generate one cross-section for the road, tyre contact, kerbs and paint.
 // Tight turns need shorter chords. Leave the straight sections at 1 m.
 const stations=new Set<number>([0,this.length]);
 for(let i=0;i<this.length;i++){
   const pieces=Math.max(1,Math.ceil(Math.abs(this.curvature(i+.5,2))/.025));
   for(let j=0;j<pieces;j++)stations.add(i+j/pieces);
 }
 const bands=layout.kerbs;
 const stripeLength=layout.kerbStripeLength,palette=layout.trackside.kerbColors;
 for(const band of bands){stations.add(band.start);stations.add(band.end);for(const s of band.stations)stations.add(s);}
 this.curbBands=bands;
 const uv:number[]=[],kerbUV:number[]=[];
 const ordered=[...stations].sort((a,b)=>a-b);
 const kerbTops:T.Vector3[][]=[];
 const rows=ordered.map(s=>{
   const left=this.point(s,this.width(s,1)),right=this.point(s,-this.width(s,-1));
   vertices.push(...left.toArray(),...right.toArray());
   const half=left.distanceTo(right)/2;
   // Offset the rubber texture by the surveyed line without displacing
   // the mesh or the longitudinal station used by signs and paint.
   const offsets=layout.reference?.lineOffsets;
   const t=s/this.length*layout.nodes.length,k=Math.floor(t);
   const shift=offsets?T.MathUtils.lerp(offsets[k%offsets.length],offsets[(k+1)%offsets.length],t-k):0;
   uv.push((half-shift)/2,s/2,(-half-shift)/2,s/2);
   return {s,left,right,across:left.clone().sub(right).normalize()};
 });
 for(let i=0;i<rows.length-1;i++){
   const a=rows[i],b=rows[i+1],j=2*i;
   indices.push(j,j+2,j+1,j+1,j+2,j+3);
   lines.push(a.left,b.left,a.right,b.right);
   const mid=(ordered[i]+ordered[i+1])/2;
   // Entry and exit kerbs can overlap on opposite sides of the road.
   for(const band of bands){
     if(mid<band.start || mid>=band.end)continue;
     const side=band.side;
     const innerA=side>0?a.left:a.right,innerB=side>0?b.left:b.right;
     // Fade configured kerb end ramps in both width and height. Contact uses these same vertices.
     const ta=kerbScale(band,ordered[i]),tb=kerbScale(band,ordered[i+1]);
     const outerA=innerA.clone().addScaledVector(a.across,kerbWidth(band,a.s)*ta*side);
     const outerB=innerB.clone().addScaledVector(b.across,kerbWidth(band,b.s)*tb*side);
     const flat=(p:T.Vector3)=>new T.Vector3(p.x,0,p.z);
     this.curbFaces.push({s:mid,heights:[[band.innerHeight*ta,band.innerHeight*tb,band.outerHeight*ta],[band.outerHeight*ta,band.innerHeight*tb,band.outerHeight*tb]],faces:[new T.Triangle(flat(innerA),flat(innerB),flat(outerA)),
       new T.Triangle(flat(outerA),flat(innerB),flat(outerB))]});
     const top=(v:T.Vector3,h:number)=>new T.Vector3(v.x,v.y+h,v.z);
     const ia=top(innerA,band.innerHeight*ta),ib=top(innerB,band.innerHeight*tb),oa=top(outerA,band.outerHeight*ta),ob=top(outerB,band.outerHeight*tb);
     kerbTops.push([ia,ib,oa],[oa,ib,ob]);
     const offset=curbVertices.length/3,color=new T.Color(palette[Math.floor(mid/stripeLength)%palette.length]);
     for(const [k,v] of [innerA,outerA,innerB,outerB,innerA,innerB,outerA,outerB].entries()){
       curbVertices.push(v.x,v.y+([band.innerHeight*ta,band.outerHeight*ta,band.innerHeight*tb,band.outerHeight*tb,0,0,0,0][k]),v.z);
       curbColors.push(color.r,color.g,color.b);
       const row=k%4<2?a:b;
       kerbUV.push(row.s,k%2?kerbWidth(band,row.s):0);
     }
     // Close the raised inner lip down to the shared edge, including at grazing angles.
     const faces=[0,2,1,1,2,3,4,5,0,0,5,2,1,3,6,6,3,7,4,6,5,5,6,7];
     if(ordered[i]===band.start)faces.push(4,0,6,6,0,1);
     if(ordered[i+1]===band.end)faces.push(5,7,2,2,7,3);
     for(const index of faces)curbIndices.push(offset+index);
   }
 }
 const geom=new T.BufferGeometry();geom.setAttribute('position',new T.Float32BufferAttribute(vertices,3));geom.setIndex(indices);geom.computeVertexNormals();
 geom.setAttribute('uv',new T.Float32BufferAttribute(uv,2));
 const size=128,pixels=new Uint8Array(size*size*4);
 let seed=1729;
 for(let i=0;i<pixels.length;i+=4){
   seed=(Math.imul(seed,1664525)+1013904223)>>>0;
   const grain=Math.min(255,156+(seed>>>25)*.65+(seed%19===0?18:0));
   pixels.fill(grain,i,i+3);pixels[i+3]=255;
 }
 const asphalt=new T.DataTexture(pixels,size,size);
 asphalt.wrapS=asphalt.wrapT=T.RepeatWrapping;
 asphalt.generateMipmaps=true;asphalt.minFilter=T.LinearMipmapLinearFilter;
 asphalt.magFilter=T.LinearFilter;asphalt.needsUpdate=true;
 this.road=new T.Mesh(geom,new SurfaceMaterial('road',{map:asphalt,bumpMap:asphalt,bumpScale:.0008,envMapIntensity:.08,color:0x666767,roughness:1,metalness:0,side:T.DoubleSide,forceSinglePass:true}));this.road.name='Circuit road';this.group.add(this.road);
 {
   for(let i=1;i<rows.length;i++){const a=rows[i-1],b=rows[i],junction=!(a.s>this.pit.exit+20&&b.s<this.length+this.pit.entry-20);this.surface.addFace(a.left,b.left,a.right,'asphalt',junction);this.surface.addFace(a.right,b.left,b.right,'asphalt',junction);}
   const lane=this.pit.surface(this.road.material as T.Material,junctionGrade(rows,this.pit.entry,this.pit.exit));
   this.pitVertices=lane.road.geometry.getAttribute("position").array as Float32Array;
   for(const [a,b,c] of kerbTops)this.surface.addFace(a,b,c,'kerb');
   for(const {start,end} of this.pit.dividerSegments())this.barriers.add(start,end,.14,.55);
   if(signage){this.road.add(lane.road);this.markings.add(lane.paint,this.pit.fence());}
   else{lane.road.geometry.dispose();lane.paint.geometry.dispose();(lane.paint.material as T.Material).dispose();}
 }
 const edgeGeom=new T.BufferGeometry().setFromPoints(lines);this.edges=new T.LineSegments(edgeGeom,new T.LineBasicMaterial({color:0xaaa899,transparent:true,opacity:.45}));this.group.add(this.edges);

 const cg=new T.BufferGeometry();cg.setAttribute('position',new T.Float32BufferAttribute(curbVertices,3));cg.setAttribute('color',new T.Float32BufferAttribute(curbColors,3));cg.setAttribute('uv',new T.Float32BufferAttribute(kerbUV,2));cg.setIndex(curbIndices);cg.computeVertexNormals();this.curbs=new T.Mesh(cg,new SurfaceMaterial('kerb',{vertexColors:true,roughness:.96,envMapIntensity:.14,side:T.DoubleSide}));this.group.add(this.curbs,this.markings);this.markings.add(this.signs);
 // Painted strips have physical width, so they foreshorten with the road.
 const paint:number[]=[],colors:number[]=[];
 const stripe=(back:number,front:number,right:number,left:number,color:T.Color)=>{
   const points=[this.point(back,right),this.point(back,left),this.point(front,left),this.point(front,right)];
   for(const i of [0,1,2,0,2,3]){
     const p=points[i];paint.push(p.x,p.y+.024,p.z);colors.push(color.r,color.g,color.b);
   }
 };
 const white=new T.Color(0xf5f3e9),yellow=new T.Color(0xe9bf43);
 for(let i=0;i<data.grid.rows*2;i++){
   const center=data.grid.s-i*data.grid.stagger;
   const gridOffset=this.gridOffset(center);
   const lateral=i%2===0?gridOffset:-gridOffset;
   const half=data.grid.boxWidth/2,front=center+2.8;
   stripe(front-.12,front,lateral-half,lateral+half,white);
   for(const edge of [lateral-half,lateral+half-.12])stripe(front-1.6,front,edge,edge+.12,white);
   stripe(center+1.65,center+1.75,lateral-.48,lateral+.48,yellow);
 }
 stripe(-.14,0,-this.width(0),this.width(0),white);
 const painted=new T.BufferGeometry();
 painted.setAttribute('position',new T.Float32BufferAttribute(paint,3));
 painted.setAttribute('color',new T.Float32BufferAttribute(colors,3));
 painted.computeVertexNormals();
 this.markings.add(new T.Mesh(painted,new SurfaceMaterial('paint',{vertexColors:true,side:T.DoubleSide,polygonOffset:true,polygonOffsetFactor:-1,polygonOffsetUnits:-1})));
 if(signage)addTrackBoards(this);
 this.group.name=layout.name;
 }
 gridOffset(station=this.layout.grid.s){
   return this.layout.grid.lateral || Math.min(3,this.width(station)-2);
 }
 wrap(s:number){return ((s%this.length)+this.length)%this.length;}
 rawSample(s:number,target=new T.Vector3()){
   return (this.spline??=new RoadSpline(this.layout)).sample(this.wrap(s),target);
 }
 width(s:number,lateral=1){
   const nodes=this.layout.nodes,t=this.wrap(s)*nodes.length/this.length,i=Math.floor(t);
   const key=lateral>=0?'widthLeft':'widthRight';
   return T.MathUtils.lerp(nodes[i][key],nodes[(i+1)%nodes.length][key],t-i);
 }
 point(s:number,lateral=0,target=new T.Vector3()){
   const scratch=this.sampleScratch,p=this.rawSample(s,scratch.p);
   if(lateral!==0){
     const f=this.rawSample(s+1,scratch.a).sub(this.rawSample(s-1,scratch.b));
     f.y=0;f.normalize();
     p.addScaledVector(scratch.left.set(-f.z,0,f.x),lateral);
     const node=this.layout.nodes[Math.floor(this.wrap(s)/this.length*this.layout.nodes.length)];
     p.y+=lateral*Math.tan((node.bankAngle??0)*Math.PI/180);
   }
   p.sub(this.spawn);
   return target.set(p.dot(this.startLeft),p.y,p.dot(this.startForward));
 }
 // Place boards on the rendered chord, including sub-metre apex sections.
 roadEdge(s:number,side:number){
   const uv=this.road.geometry.getAttribute('uv'),vertices=this.road.geometry.getAttribute('position');
   const station=this.wrap(s);
   let lo=0,hi=uv.count/2-1;
   while(hi-lo>1){
     const mid=(lo+hi)>>>1;
     if(uv.getY(2*mid)*2<=station)lo=mid;else hi=mid;
   }
   const a=2*lo+(side>0?0:1),b=a+2;
   const fraction=(station/2-uv.getY(a))/(uv.getY(b)-uv.getY(a));
   return new T.Vector3().fromBufferAttribute(vertices,a).lerp(new T.Vector3().fromBufferAttribute(vertices,b),fraction);
 }
 curbSide(s:number){
   let side=0;
   for(const b of this.curbBands)if(s>=b.start && s<=b.end){
     if(side && side!==b.side)return Math.sign(this.curvature(s));
     side=b.side;
   }
   return side;
 }
 curbWidth(s:number,offset:number){
   const band=this.layout.kerbs.find(b=>b.side===Math.sign(offset) && s>=b.start && s<=b.end);
   return band?kerbWidth(band,s)*kerbScale(band,s):0;
 }
 curbRise(station:number,contact:T.Vector3,across?:T.Vector3){
   // Strips are stored in station order. Only inspect triangles near this wheel.
   let lo=0,hi=this.curbFaces.length;
   while(lo<hi){
     const mid=(lo+hi)>>>1;
     if(this.curbFaces[mid].s<=station-15)lo=mid+1;else hi=mid;
   }
   if(lo===this.curbFaces.length || this.curbFaces[lo].s>=station+15)return 0;
   const point=this.curbPoint;
   const height=(fraction:number)=>{
     point.copy(contact);
     if(across)point.addScaledVector(across,fraction);
     point.y=0;
     for(let k=lo;k<this.curbFaces.length && this.curbFaces[k].s<station+15;k++)for(const [i,face] of this.curbFaces[k].faces.entries()){
       if(!face.containsPoint(point))continue;
       const bary=face.getBarycoord(point,this.curbBary);
       if(bary){const h=this.curbFaces[k].heights[i];return bary.x*h[0]+bary.y*h[1]+bary.z*h[2];}
     }
     return 0;
   };
   return across?.lengthSq()?(.25*height(-1)+.5*height(0)+.25*height(1)):height(0);
 }
 pose(s:number,lateral=0){const position=this.point(s,lateral),forward=this.point(s+2,lateral).sub(this.point(s-2,lateral)).normalize();const left=new T.Vector3(0,1,0).cross(forward).normalize(),up=forward.clone().cross(left).normalize();return {position,forward,quaternion:new T.Quaternion().setFromRotationMatrix(new T.Matrix4().makeBasis(left,up,forward))};}
 curvature(s:number,span=6){const [a,b,c]=this.curveScratch;this.point(s-span,0,a);this.point(s,0,b);this.point(s+span,0,c);const v=c.sub(b),u=b.sub(a);return Math.atan2(v.x*u.z-v.z*u.x,u.x*v.x+u.z*v.z)/Math.max(.01,(Math.hypot(u.x,u.z)+Math.hypot(v.x,v.z))/2);}
 setUnderbodyView(under:boolean){
   if(under===this.lastUnder)return;
   this.lastUnder=under;
   const mat=this.road.material as T.MeshStandardMaterial;
   // Main and pit asphalt share this material. Keep double-sided normals in
   // both modes and refresh the OPAQUE variant only when crossing the road.
   if(mat.transparent!==under){
     mat.transparent=under;
     mat.needsUpdate=true;
   }
   mat.opacity=under?.08:1;
   mat.depthWrite=!under;
   this.curbs.visible=this.markings.visible=!under;
   (this.edges.material as T.LineBasicMaterial).opacity=under?.08:.35;
 }
 dispose(){this.surface.clear();this.barriers.clear();const textures=new Set<T.Texture>(),materials=new Set<T.Material>(),geometries=new Set<T.BufferGeometry>();this.group.traverse(o=>{if(o instanceof T.InstancedMesh)o.dispose();if(o instanceof T.Mesh||o instanceof T.Line){geometries.add(o.geometry);for(const m of Array.isArray(o.material)?o.material:[o.material])materials.add(m);}});for(const m of materials){for(const value of Object.values(m))if(value instanceof T.Texture)textures.add(value);m.dispose();}for(const t of textures)t.dispose();for(const g of geometries)g.dispose();}

}
