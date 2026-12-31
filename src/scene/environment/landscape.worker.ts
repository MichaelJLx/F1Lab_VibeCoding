import {tileSurface} from './SurfaceTiles';
import {barrierKind} from '../../tracks/VehicleSweep';
import {wallFinish,vergeFinish} from '../../tracks/SurfaceMaterial';
import {BufferAttribute,BufferGeometry,Color,Line3,MathUtils,ShapeUtils,Vector2,Vector3} from 'three';
import {junctionGrade,TrackSurface,packShoulders} from '../../tracks/TrackSurface';
import {woodland,treeFootprints,type Bank} from './SpaWoodland';
import {roadside} from './Roadside';
import {clipVerge,roadCuts} from './RoadCut';
import type {Route,Landscape,SurfaceBatch} from './Landscape';

class Surface {
 cover?:TrackSurface;
 apron?:TrackSurface;
 private finishes?:number[];
 private gaps?:number[];
 panelFoot?:Line3;
 runoffEdge?:Line3;
 apronStation=0;
 readonly apronAxis=new Line3();
 finish=0;
 constructor(private cuts?:ReturnType<typeof roadCuts>,tagged=false){
   if(tagged)this.finishes=[];
   if(cuts)this.gaps=[];
 }
 positions:number[]=[];colors:number[]=[];uv:number[]=[];indices:number[]=[];
 vertex(v:Vector3,color:number,u:number,t:number,brightness=1){
   this.positions.push(v.x,v.y,v.z);
   tint.setHex(color).multiplyScalar(brightness);
   this.colors.push(Math.min(255,Math.round(tint.r*255)),Math.min(255,Math.round(tint.g*255)),Math.min(255,Math.round(tint.b*255)));
   if(this.finish===vergeFinish.apron && this.cuts){
     // Align slab joints with the pit lane, including curved pit aprons.
     const f=this.apronAxis.closestPointToPointParameter(v,false);
     u=this.apronStation+f;
     t=this.apronAxis.at(f,closest).distanceTo(v);
   }
   this.uv.push(u,t);this.finishes?.push(this.finish);
   // Distances on the clipped triangles interpolate in metres, so the
   // darkening at the foot of the wall is independent of runoff width.
   if(this.gaps)this.gaps.push(
     this.panelFoot?this.panelFoot.closestPointToPoint(v,true,closest).distanceTo(v):100,
     this.runoffEdge?this.runoffEdge.closestPointToPoint(v,true,closest).distanceTo(v):100);
 }
 quad(a:Vector3,b:Vector3,c:Vector3,d:Vector3,color:number,scale=4,shade=1){
   if(this.cuts){
     for(const tri of [[a,b,c],[c,b,d]])for(const poly of clipVerge(this.cuts,tri,this.cover,this.apron)){
       const first=this.positions.length/3;
       for(let i=2;i<poly.length;i++){
         // Coincident cut edges collapse to slivers when uploaded as float32.
         if(edge1.subVectors(poly[i-1],poly[0]).cross(edge2.subVectors(poly[i],poly[0])).lengthSq()<1e-12)continue;
         if(this.positions.length===first*3)for(const p of poly)this.vertex(p,color,p.x/scale,(p.z+p.y)/scale,shade);
         this.indices.push(first,first+i-1,first+i);
       }
     }
     return;
   }
   const i=this.positions.length/3;
   for(const p of [a,b,c,d])this.vertex(p,color,p.x/scale,(p.z+p.y)/scale,shade);
   this.indices.push(i,i+1,i+2,i+2,i+1,i+3);
 }
 // Local UVs keep construction joints and splash stains vertical even
 // when the wall changes heading or climbs a steep grade.
 panel(a:Vector3,b:Vector3,topA:Vector3,topB:Vector3,color:number,finish:number=wallFinish.concrete,start=0){
   const i=this.positions.length/3,end=start+a.distanceTo(b);
   this.finish=finish;
   this.vertex(a,color,start,0,.67);this.vertex(b,color,end,0,.67);
   this.vertex(topA,color,start,topA.y-a.y,.99);this.vertex(topB,color,end,topB.y-b.y,.99);
   this.finish=wallFinish.back;
   this.indices.push(i,i+1,i+2,i+2,i+1,i+3);
 }
 pack(lit=true):SurfaceBatch{
   const batch:SurfaceBatch={positions:new Float32Array(this.positions),colors:new Uint8Array(this.colors),uv:new Float32Array(this.uv),indices:new Uint32Array(this.indices)};
   if(this.gaps)batch.edgeDistances=new Float32Array(this.gaps);
   if(this.finishes)batch.finish=new Uint8Array(this.finishes);
   if(lit){
     const geometry=new BufferGeometry();
     geometry.setAttribute('position',new BufferAttribute(batch.positions,3));
     geometry.setIndex(new BufferAttribute(batch.indices,1));
     geometry.computeVertexNormals();
     batch.normals=geometry.getAttribute('normal').array as Float32Array;
   }
   return batch;
 }
}
const closest=new Vector3(),tint=new Color(),edge1=new Vector3(),edge2=new Vector3();
const {smoothstep,lerp}=MathUtils;
const lift=(p:Vector3,h:number)=>new Vector3(p.x,p.y+h,p.z);
// One section per road node. The duplicate finish section closes the loop
// for arbitrary-station lookups (e.g. placement of braking boards).
function crossSection(profile:Route['left'],i:number,s:number){
 const {sections,barriers}=profile;
 let j=0;
 while(j+1<barriers.length && barriers[j+1][0]<=s)j++;
 const [,edge,paved,innerGrass,gravel,outerGrass,sand,stripStart,stripEnd]=sections[i];
 return {edge,paved,innerGrass,gravel,outerGrass,sand,stripStart,stripEnd,kind:barriers[j][1]};
}

function alignBarrier(point:Vector3,s:number,profile:Route['left']){
 for(const line of profile.alignments??[]){
   const first=line[0][0],last=line[line.length-1][0];
   if(s<first || s>last)continue;
   let i=1;
   while(line[i][0]<s)i++;
   const a=line[i-1],b=line[i],t=(s-a[0])/(b[0]-a[0]);
   const blend=smoothstep(Math.min(s-first,last-s),0,18);
   point.x=lerp(point.x,lerp(a[1],b[1],t),blend);
   point.z=lerp(point.z,lerp(a[2],b[2],t),blend);
 }
}

const taperEnd=512,apronEnd=450;
const asphalt=0x67686a,serviceRoad=0x797b7c;

export function build({id,tunnel,stands=[],roadVertices,roadStations,pitVertices,kerbVertices,nodes,pit,length,entry,divider,pitWall,pitTunnel,pitRamp,left,right,halfWidth,garage,ground,relief,kerbColors,splitPaddock:split=false}:Route):Landscape{
 const cuts=roadCuts(roadVertices,pitVertices,kerbVertices);
 const terrain=new Surface(),verge=new Surface(cuts,true),wall=new Surface(undefined,true),net=new Surface();
 const barriers:number[]=[],kinds:number[]=[];
 const panelFoot=new Line3(),runoffEdge=new Line3();
 const corridor=new TrackSurface();
 const openings:Vector3[][]=[];
 const fills:{a:Vector3;b:Vector3;c:Vector3;d:Vector3;color:number}[]=[];
 const skirts:{a:Vector3;b:Vector3;tipA:Vector3;tipB:Vector3;color:number}[]=[];
 const slopes:typeof skirts=[];
 const shoulders:Landscape['shoulders']=new Map();
 function shoulder(a:Vector3,b:Vector3,c:Vector3,d:Vector3,color:number,scale=4,grip=.94,finish:number=vergeFinish.paving){
   const start=verge.indices.length;
   verge.finish=finish;
   verge.quad(a,b,c,d,color,scale);
   verge.finish=vergeFinish.paving;
   // Free driving can traverse all runoff strips up to the wall.
   if(start<verge.indices.length)
     cuts.indexShoulder(shoulders,verge,start,grip);
 }
 function barrier(a:Vector3,b:Vector3,backA:Vector3,backB:Vector3,height:number,kind:keyof typeof barrierKind='concrete'){
   const u=a.clone().lerp(backA,.5),v=b.clone().lerp(backB,.5);
   kinds.push(barrierKind[kind]);
   barriers.push(u.x,u.y,u.z,v.x,v.y,v.z,
     (a.distanceTo(backA)+b.distanceTo(backB))*.25,height);
 }
 const n=nodes.length;
 const [near,far]={
   park:[0x72884d,0x46683d],desert:[0xc5ad81,0xb69d71],
   dunes:[0xb4ac79,0x8c935a],street:[0x868580,0x68726b],
   coast:[0xbab39d,0xa9a68e]
 }[ground];
 const turf=ground==='park'?near:0x77894b;
 // Effective dry grip relative to asphalt. The shared quads carry both
 // the surface type and the visual texture scale, independent of colour.
 const aggregate=[0xcbb99b,1.25,.53,vergeFinish.gravel] as const;
 const grass=[turf,3.2,.61,vergeFinish.grass] as const;
 const materials=[grass,aggregate,grass,[0xd8c28f,2.7,.49,vergeFinish.sand],[asphalt,4,.94,vergeFinish.paving]] as const;
 const clearings:Vector3[]=[];
 const terrainContrast=split?1:ground==='park'?.71:ground==='dunes'?.44:.26;
 const banks:Bank[]=[],roofs:Vector3[]=[];
 const path=nodes.map(p=>new Vector3().fromArray(p));
 const station=(i:number)=>i/n*length;
 const section=path.map((v,i)=>{
   const forward=path[(i+1)%n].clone().sub(path[(i+n-1)%n]);
   return {v,axis:new Vector3(forward.z,0,-forward.x).normalize()};
 });
 // Distance to all nearby track segments limits the inside of hairpins.
 const bins=new Map<number,Vector3[]>(),cell=(x:number,z:number)=>Math.floor(x/40)*10000+Math.floor(z/40);
 const samples=[...path,...pit.map(p=>new Vector3().fromArray(p))];
 for(const p of samples){
   const key=cell(p.x,p.z);if(!bins.has(key))bins.set(key,[]);bins.get(key)!.push(p);
 }
 function distance(v:Vector3){
   const key=cell(v.x,v.z);let d=1600;
   for(let a=-1;a<=1;a++)for(let b=-1;b<=1;b++){
     const row=bins.get(key+a*10000+b);
     if(row)for(const p of row)d=Math.min(d,(p.x-v.x)**2+(p.z-v.z)**2);
   }
   return Math.sqrt(d);
 }
 // Test the whole wall segment against other branches, including the separate
 // pit road. Check the road and retaining lip with a margin for the mesh posts.
 const widths=new Map(samples.map((v,i)=>[v,i<n?
   Math.min(Math.max(nodes[i][3],nodes[i][4])+2,left.sections[i][1]-.3,right.sections[i][1]-.3):halfWidth+1.2]));
 // Opposing streets can share a median narrower than two independent
 // runoffs (Baku). Project onto the opposite chord, not its nearest node.
 const indices=new Map(path.map((v,i)=>[v,i]));
 // Find an actual grade-separated crossing (Suzuka). The elevated
 // road needs a bridge edge here, not an embankment across the lower road.
 const deck=path.map((v,i)=>{
   const key=cell(v.x,v.z);
   for(let x=-1;x<=1;x++)for(let z=-1;z<=1;z++){
     const row=bins.get(key+x*10000+z);
     if(!row)continue;
     for(const p of row){
       const j=indices.get(p);
       if(j===undefined || v.y-p.y<4 || Math.abs(section[j].axis.dot(section[i].axis))>.78)continue;
       if((v.x-p.x)**2+(v.z-p.z)**2<16**2)return true;
     }
   }
   return false;
 });
 function sharedMedian(i:number,side:number,w:number){
   if(ground!=='street')return;
   const {v,axis}=section[i],key=cell(v.x,v.z);
   let gap=7,result;
   for(let x=-1;x<=1;x++)for(let z=-1;z<=1;z++){
     const row=bins.get(key+x*10000+z);
     if(!row)continue;
     for(const p of row){
       const j=indices.get(p);
       if(j===undefined || Math.min(Math.abs(j-i),n-Math.abs(j-i))<18 || axis.dot(section[j].axis)>-.85)continue;
       const q=path[(j+1)%n],dx=q.x-p.x,dz=q.z-p.z;
       const u=((v.x-p.x)*dx+(v.z-p.z)*dz)/(dx*dx+dz*dz);
       if(u<0||u>1)continue;
       const y=lerp(p.y,q.y,u),d=side*((p.x+u*dx-v.x)*axis.x+(p.z+u*dz-v.z)*axis.z);
       const room=d-w-nodes[j][side>0?3:4];
       if(room<1 || room>=gap || Math.abs(y-v.y)>2.5)continue;
       gap=room;
       result={mid:w+room*.5,owner:i<j,lower:Math.min(v.y,y)-.11,upper:Math.max(v.y,y)-.11};
     }
   }
   return result;
 }
 function clear(v:Vector3){
   const key=cell(v.x,v.z);
   for(let a=-1;a<=1;a++)for(let b=-1;b<=1;b++){
     const row=bins.get(key+a*10000+b);
     if(row)for(const p of row){
       // Lower catch fencing needs clearance beneath the elevated deck.
       const above=p.y-v.y;
       if(above < -5 || above>4.95 || (above>4 && deck[indices.get(p)??-1]))continue;
       const x=v.x-p.x,z=v.z-p.z;
       const clearance=widths.get(p)!+(p.y-v.y>3.5?3:0);
       if(x*x+z*z<clearance**2)return false;
     }
   }
   return true;
 }
 // Index the actual, clipped divider. Only one wall should occupy the
 // median on a pit straight. Do not bridge a gap between separate panels.
 const medians=new Map<number,Vector3[]>();
 for(const panel of pitWall){
   const a=new Vector3().fromArray(panel),b=new Vector3().fromArray(panel,3);
   const steps=Math.ceil(a.distanceTo(b));
   for(let j=0;j<=steps;j++){
     const p=a.clone().lerp(b,j/steps),key=cell(p.x,p.z);
     if(!medians.has(key))medians.set(key,[]);
     medians.get(key)!.push(p);
   }
 }
 function besideDivider(v:Vector3,axis:Vector3,side:number,edge:number){
   if(!medians.size)return false;
   const key=cell(v.x,v.z);
   for(let a=-1;a<=1;a++)for(let b=-1;b<=1;b++){
     const row=medians.get(key+a*10000+b);
     if(row)for(const p of row){
       if(Math.abs(p.y-v.y)>3)continue;
       const dx=p.x-v.x,dz=p.z-v.z;
       const d=(dx*axis.x+dz*axis.z)*side;
       if(d>0 && d<=Math.max(edge+4,22) && Math.abs(dx*axis.z-dz*axis.x)<2.7)return true;
     }
   }
   return false;
 }
 const upper=path.filter((_,j)=>deck[j]);
 const probe=new Vector3();
 function safeSpan(a:Vector3,b:Vector3){
   const steps=Math.ceil(a.distanceTo(b));
   for(let i=1;i<steps;i++)if(!clear(probe.lerpVectors(a,b,i/steps)))return false;
   return true;
 }
 const first=Math.round(175*n/length),last=Math.round(301*n/length);
 const median=divider.map(p=>new Vector3().fromArray(p));
 let exitCorner:{foot:Vector3;back:Vector3}|undefined;
 const apronCover=new TrackSurface();
 const grade=junctionGrade(Array.from(roadStations,(s,i)=>({
   s,left:new Vector3().fromArray(roadVertices,6*i),right:new Vector3().fromArray(roadVertices,6*i+3)
 })),entry,entry+pit.length-1);
 const pitEdge=(v:Vector3)=>{
   v.y=grade(v)-.012;
   return v;
 };
 const lane=(split?pit.slice(0,apronEnd-entry+1):pit).map(p=>new Vector3().fromArray(p));
 const aprons=[-1,1].map(side=>{
   const strip=lane.map((v,i)=>{
     const a=lane[Math.max(i-1,0)],b=lane[Math.min(i+1,lane.length-1)];
     const axis=new Vector3(b.z-a.z,0,a.x-b.x).normalize();
     const apron=side===garage.side && i+entry>=garage.start-6 && i+entry<=garage.end+8;
     if(!split){
       const at=(x:number)=>pitEdge(v.clone().addScaledVector(axis,x*side));
       const work=side===garage.side?smoothstep(Math.min(i+entry-garage.start,garage.end-i-entry),-25,-4):0;
       const taper=smoothstep(Math.min(i,lane.length-1-i),0,36);
       const s=entry+i;
       const portal=pitTunnel && side<0?1-smoothstep(Math.max(pitTunnel[0]-s,s-pitTunnel[1]),0,12):0;
       const width=lerp(lerp(halfWidth+1.35*taper,12,work),halfWidth+.37,portal);
       const outer=at(width);
       const toe=at(width+9);
       return {apron,guard:false,foot:at(0),back:at(0),inner:at(pitRamp&&s>=pitRamp[0]&&s<=pitRamp[1]?0:halfWidth-.3),outer,toe};
     }
     const at=(x:number)=>pitEdge(v.clone().addScaledVector(axis,x*side));
     const station=i+entry;
     const fullWidth=side<0?lerp(6,14,smoothstep(station,-330,-276)):6;
     const width=lerp(2.5,fullWidth,smoothstep(station,entry,-354)*(1-smoothstep(station,350,apronEnd)));
     const guard=side<0 && ((station>=-354 && station<=-276)||(station>=143 && station<=325));
     return {apron,guard,toe:at(width+7),foot:at(5.5),back:at(5.85),inner:at(2.5),outer:at(width)};
   });
   for(let i=1;i<strip.length;i++){
     const a=strip[i-1],b=strip[i];
     // Only the open cutting is at ground level. Keep the roof of an
     // actual underpass intact, even when it lies over the pit footprint.
     if(pitTunnel && entry+i>pitTunnel[0] && entry+i<=pitTunnel[1])continue;
     apronCover.addFace(a.inner,b.inner,a.outer,'pit',true);
     apronCover.addFace(a.outer,b.inner,b.outer,'pit',true);
   }
   return {side,strip};
 });
 verge.apron=apronCover;
 let entryCorner:{foot:Vector3;back:Vector3}|undefined;
 for(const side of [-1,1]){
   // Read the same float32 chords as the asphalt, including extra apex and
   // kerb samples. A small underlap only hides rasterisation at grazing angles.
   let chord=0;
   const edgeAt=(s:number)=>{
     while(chord>0 && roadStations[chord]>s)chord--;
     while(chord+2<roadStations.length && roadStations[chord+1]<=s)chord++;
     const start=chord*6+(side>0?0:3);
     const t=(s-roadStations[chord])/(roadStations[chord+1]-roadStations[chord]||1);
     return new Vector3().fromArray(roadVertices,start).lerp(new Vector3().fromArray(roadVertices,start+6),t);
   };
   const rows=section.map(({v,axis},i)=>{
     const s=station(i),w=nodes[i][side>0?3:4];
     const shared=sharedMedian(i,side,w);
     const profile=crossSection(side>0?left:right,i,s);
     const apron=split ? s>6650 || s<195 : Math.min(s,length-s)<185;
     const pitSide=split && side<0 && (s>6576 || s<taperEnd);
     const island=side<0 && i>=first && i<=last && median.length>1;
     // A large normal offset folds back on itself on the inside of the turn.
     const approach=split && side>0 && s<320 ? 1-smoothstep(s,160,215) : Number(apron);
     const radius=island?w+2.7:profile.edge;
     const at=(d:number,h:number)=>lift(v,h).addScaledVector(axis,side*d);
     const endurance=split && side<0 && s>=510 && s<=870;
     const nearExit=pitSide?smoothstep(s,150,175)*(1-smoothstep(s,315,355)):0;
     let extent=radius+lerp(ground==='street'?9:18,3,nearExit);
     while(extent>w+2 && distance(at(extent,0))<Math.min(15,extent*.65))extent=Math.max(w+2,extent-2);
     // Do not let the median shared by the pit and track form an elevated ramp.
     const edge=shared?shared.mid-.21:island||!split?radius:Math.min(radius,extent);
     // Extend the hard strip up to the service apron where the lanes
     // diverge after the chicane. Clipping stops it at the pit edge.
     const splitEntry=pitSide && s>=6650 && s<6715;
     extent=Math.max(extent,edge,splitEntry?radius+6:0);
     const outside=at(edge,-.11);
     alignBarrier(outside,s,side>0?left:right);
     if(island){
       // Seal the barrier against the actual divider, leaving the pit exit open.
       const start=i-first<last-i;
       const join=start?median[0]:median[median.length-1];
       const anchor=start?first:last;
       const end=section[anchor],base=lift(end.v,-.11).addScaledVector(end.axis,-nodes[anchor][4]-2.7);
       outside.addScaledVector(join.clone().sub(base),1-smoothstep(Math.abs(i-anchor),0,6));
     }
     // A break for the exit gate, then the extended right wall towards Eau Rouge.
     const exitWall=split && side<0 && s>=333 && s<taperEnd;
     // On folded street layouts the return leg can be closer to the pit
     // divider than the pit straight itself. Keep its own roadside wall.
     const alongsidePit=s>=length+entry-6 || s<=entry+pit.length+6;
     const guard=deck[i] || (shared?shared.owner:split ? island || ((!pitSide || exitWall) && distance(outside)>w+1.4)
       : (!alongsidePit || !besideDivider(v,axis,side,edge)) && clear(outside) && safeSpan(at(Math.min(edge,w+2.1),0),outside));
     if(edge>20)for(let d=16;d<edge+14;d+=8)clearings.push(at(d,0));

     // The divider foot sits only 40 cm outside the lane. Taper the cap,
     // posts and wire together to avoid overhanging the pit asphalt.
     const thickness=shared ? .66 : island ? lerp(.35,1,smoothstep(Math.min(i-first,last-i),0,2)) : 1;
     const behind=(d:number)=>outside.clone().addScaledVector(axis,side*d*thickness);
     // A flush asphalt apron, gravel trap and grass can independently taper to zero.
     const lip=lift(edgeAt(s),-.006);
     const band=(d:number)=>d>=edge?outside.clone():lip.clone().lerp(outside,(Math.max(w,d)-w)/(edge-w));
     // Follow the surveyed apron edge all the way through the merge.
     // The pit asphalt has priority over these strips on both paddocks.
     const paved=band(shared?edge:profile.paved),gravel=band(profile.gravel);
     // At the Bus Stop the pit runs uphill across the inside of the
     // chicane. Only the pit strip should extend its grade into this bank.
     const approachBank=pitSide && s>6576 && s<6650;
     const apronBehind=(pitSide&&!approachBank)||endurance||ground==='street';
     // Each apron continues under the shared wall to its far face.
     const run=extent-edge;
     const rim=shared?behind(.64):outside.clone().addScaledVector(axis,side*run);
     rim.y-=smoothstep(run,0,3)*(apronBehind?.15:.19+run*.13);
     const p=[lip.clone().addScaledVector(axis,-side*.07),paved,gravel,outside,rim];
     const layers=shared?Array.from({length:6},()=>outside.clone()):
       [paved,band(profile.innerGrass),gravel,band(profile.outerGrass),band(profile.sand),outside];
     // Discard sub-decimetre remnants of the survey interpolation. Collapse
     // shared boundaries together so the remaining strips stay contiguous.
     for(let k=1;k<layers.length-1;k++){
       if(layers[k].distanceToSquared(layers[k-1])<.04)layers[k]=layers[k-1].clone();
     }
     for(let k=layers.length-2;k>=0;k--){
       if(layers[k].distanceToSquared(outside)<.04)layers[k]=outside.clone();
     }
     // Run out below the relief on a slope. A vertical drop here appears
     // as a high black wall alongside any neighbouring, lower pit lane.
     const toe=shared?rim:at(extent+12,0);
     const strip=!shared && profile.stripStart!==undefined&&profile.stripEnd!==undefined?
       [band(profile.stripStart),band(profile.stripEnd)]:undefined;
     return {s,kind:profile.kind,layers,strip,pitSide,approachBank,endurance,guard,island,shared,toe,height:island?2.1:lerp(3.45,4.3,approach),p,
       upright:behind(.26),post:behind(.38),back:behind(.64)};
   });
   // At exceptionally tight apexes even the minimum verge width can exceed
   // the inside radius. Replace a short folded run with one checked chord.
   if(!split){
     const cross=(a:Vector3,b:Vector3,c:Vector3)=>(b.x-a.x)*(c.z-a.z)-(b.z-a.z)*(c.x-a.x);
     for(let i=0;i<n;i++)for(let j=i+2;j<=i+5;j++){
       const a=rows[i],b=rows[(i+1)%n],c=rows[j%n],d=rows[(j+1)%n];
       if(!a.guard||!b.guard||!c.guard||!d.guard)continue;
       const x=a.post,y=b.post,u=c.post,v=d.post;
       if(cross(x,y,u)*cross(x,y,v)>=0||cross(u,v,x)*cross(u,v,y)>=0)continue;
       for(let k=i+1;k<=j;k++){
         const row=rows[k%n],t=(k-i)/(j+1-i);
         for(let m=0;m<row.layers.length;m++)row.layers[m].lerpVectors(a.layers[m],d.layers[m],t);
         row.post.lerpVectors(a.post,d.post,t);
         row.back.lerpVectors(a.back,d.back,t);
         row.upright.lerpVectors(a.upright,d.upright,t);
         row.guard=row.guard && clear(row.p[3]) && clear(row.post);
       }
     }
   }
   if(split && side<0){
     // At Bus Stop the two sets of normal offsets fold back before
     // meeting. Span the bank with chords between the opposing legs,
     // underlapping the paved edges. Road and apron cuts still apply.
     const inner=(s:number)=>{
       const {v,axis}=section[Math.round(n*s/length)];
       return lift(v,-.21).addScaledVector(axis,-10);
     };
     for(let s=6542;s<6594;s+=4){
       const t=6652-(s-6542)*.7;
       shoulder(inner(s),inner(s+4),inner(t),inner(t-2.8),...grass);
     }
   }
   if(rows[first].island){
     // Triangulate the enclosed ground once instead of extruding crossing skirts.
     const loop=[...rows.slice(first,last+1).map(r=>r.p[3]),...median.slice(1,-1).reverse()];
     const base=verge.positions.length/3;
     for(const v of loop)verge.vertex(v,0x748544,v.x/4,v.z/4);
     for(const [a,b,c] of ShapeUtils.triangulateShape(loop.map(v=>new Vector2(v.x,v.z)),[]))
       verge.indices.push(base+a,base+c,base+b);
   }
   // Validate complete panels before rendering so rejected spans cannot
   // leave a single post or short wall fragment at a merge.
   const visiblePanels=rows.map((a,i)=>{
     const b=rows[(i+1)%n];
     // At Interlagos the higher pit exit already has a divider. The
     // two clipped runs below it would leave free ends in the grass.
     if(id==='br-1940' && side>0 && a.s>=330 && a.s<465)return false;
     if(deck[i] && deck[(i+1)%n])return true;
     if(a.shared||b.shared){
       if(!a.guard||!b.guard)return false;
       for(const t of [0,.25,.5,.75,1])for(const [u,v] of [[a.p[3],b.p[3]],[a.back,b.back]]){
         if(cuts.query(probe.lerpVectors(u,v,t)))return false;
       }
       return true;
     }
     return a.guard && b.guard && (split || (safeSpan(a.p[3],b.p[3]) && clear(a.back) &&
       clear(b.back) && safeSpan(a.back,b.back)));
   });
   if(!split)for(let i=0;i<n;i++){
     if(!visiblePanels[i] || visiblePanels[(i+n-1)%n])continue;
     let j=i,distance=0;
     while(visiblePanels[j%n] && distance<12){
       distance+=rows[j%n].post.distanceTo(rows[(j+1)%n].post);
       j++;
     }
     if(distance<12)for(let k=i;k<j;k++)visiblePanels[k%n]=false;
   }
   // A divided street has one wall on the high road. Join the low
   // road's two free ends to its back face, including the wall collider.
   const terminals=rows.filter((r,i)=>r.shared?.owner &&
     (!rows[(i+n-1)%n].shared || !rows[(i+1)%n].shared));
   if(terminals.length)for(let i=0;i<n;i++){
     const incoming=visiblePanels[(i+n-1)%n];
     if(incoming===visiblePanels[i])continue;
     const row=rows[i],next=rows[(i+(incoming?1:n-1))%n];
     if(next.shared?.owner!==false)continue;
     const target=terminals.find(r=>r.back.distanceToSquared(next.back)<25);
     if(!target)continue;
     const a=row.p[3],b=target.back.clone().setY(next.back.y);
     const rear=b.clone().add(row.back).sub(a);
     const clearJoin=[0,.25,.5,.75,1].every(t=>
       !cuts.query(probe.lerpVectors(a,b,t)) && !cuts.query(probe.lerpVectors(row.back,rear,t)));
     if(!clearJoin)continue;
     const color=0x9b9c98;
     barrier(a,b,row.back,rear,1.06);
     wall.panel(a,b,lift(a,1.06),lift(b,1.06),color);
     wall.quad(lift(a,1.06),lift(b,1.06),lift(row.back,1.06),lift(rear,1.06),color);
     wall.quad(row.back,rear,lift(row.back,1.06),lift(rear,1.06),color);
     shoulder(lift(a,-.02),lift(b,-.02),lift(next.p[3],-.02),lift(next.back,-.02),asphalt);
   }
   chord=0;
   let wireU=0,wallU=0;
   for(let i=0;i<n;i++){
     const a=rows[i],b=rows[(i+1)%n],p=a.p,q=b.p;

     const stand=stands.find(r=>r.side===side&&a.s>=r.start-12&&a.s<=r.end+12);
     const covered=tunnel&&a.s>=tunnel[0]&&a.s<=tunnel[1];
     if(covered&&side>0)roofs.push(path[i]);
     if(stand?.covered)roofs.push(path[i].clone().addScaledVector(section[i].axis,side*(stand.offset+3)));
     if(a.endurance)roofs.push(a.back);
     const open=split?a.s>355&&a.s<6470:a.s>entry+pit.length+15&&a.s<length+entry-15;
     if(open&&!stand&&!covered&&!deck[i]&&visiblePanels[i]&&!a.endurance&&!a.pitSide&&
        !a.shared&&p[3].distanceToSquared(p[4])>(ground==='street'?36:100))banks.push({base:p[3],rim:p[4]});
     if(visiblePanels[i]&&!p[3].equals(q[3]))verge.panelFoot=panelFoot.set(p[3],q[3]);
     const painted=split && (side>0 ? (a.s>945 && a.s<1248)||(a.s>6508 && a.s<6667) : a.s>1116 && a.s<1357);
     // Split only curved spans. Carry the correction through tapering bands,
     // fading to zero at their far edge so no new cracks reach the barrier.
     const end=b.s||length;
     let previous=p[0],layers=a.layers,strip=a.strip;
     const connect=(inner:Vector3,next:Vector3[],to?:Vector3[])=>{
       if((!layers[0].equals(p[3])||!next[0].equals(q[3]))&&!layers[0].equals(next[0]))
         verge.runoffEdge=runoffEdge.set(layers[0],next[0]);
       if(painted){
         const bands=[0xb93a35,0xc84035,0xf1e6ce,0xe5b737,0x414448];
         let u=previous,v=inner;
         for(let k=0;k<bands.length;k++){
           const t=(k+1)/bands.length;
           const x=previous.clone().lerp(layers[0],t),y=inner.clone().lerp(next[0],t);
           shoulder(u,v,x,y,bands[k]);u=x;v=y;
         }
       }else if(strip && to){
         shoulder(previous,inner,strip[0],to[0],asphalt);
         shoulder(strip[0],to[0],strip[1],to[1],...aggregate);
         shoulder(strip[1],to[1],layers[0],next[0],asphalt);
       }else shoulder(previous,inner,layers[0],next[0],asphalt);
       for(let k=0;k<materials.length;k++){
         if(layers[k].equals(layers[k+1]) && next[k].equals(next[k+1]))continue;
         const [colour,scale,grip,finish]=materials[k];
         shoulder(layers[k],next[k],layers[k+1],next[k+1],colour,scale,grip,finish);
       }
       verge.runoffEdge=undefined;
       previous=inner;layers=next;strip=to;
     };
     const mid=(a.s+end)/2;
     const err=edgeAt(mid).sub(probe.lerpVectors(p[0],q[0],.5));
     err.addScaledVector(section[i].axis,-side*.07);err.y-=.006;
     if(err.lengthSq()>.012**2){
       edgeAt(a.s);
       for(let j=chord+1;roadStations[j]<end-.001;j++){
         if(roadStations[j]<=a.s+.001)continue;
         const t=(roadStations[j]-a.s)/(end-a.s),base=p[0].clone().lerp(q[0],t);
         const axis=section[i].axis.clone().lerp(section[(i+1)%n].axis,t).normalize();
         const inner=lift(edgeAt(roadStations[j]),-.006).addScaledVector(axis,-side*.07);
         const delta=inner.clone().sub(base);
         const interpolate=(u:Vector3[],v:Vector3[])=>u.map((x,k)=>{
           const point=x.clone().lerp(v[k],t);
           return point.addScaledVector(delta,1-smoothstep(point.distanceTo(base),.2,1.2));
         });
         connect(inner,interpolate(a.layers,b.layers),a.strip&&b.strip?interpolate(a.strip,b.strip):undefined);
       }
     }
     connect(q[0],b.layers,b.strip);
     verge.panelFoot=undefined;
     if(deck[i] || deck[(i+1)%n]){
       const u=lift(a.back,-.35),v=lift(b.back,-.35);
       wall.quad(a.back,b.back,u,v,0x60666a);
       wall.quad(u,v,lift(path[i],-.46),lift(path[(i+1)%n],-.46),0x484c50);
       if(!deck[i] || !deck[(i+1)%n]){
         const end=deck[i]?b:a,centre=deck[i]?path[(i+1)%n]:path[i];
         wall.quad(end.back,centre,lift(end.back,-12),lift(centre,-12),0x777b7f);
       }
     }else if(!(a.island&&b.island)){
       const fill=a.endurance||(a.pitSide && !a.approachBank)?serviceRoad:near;
       // Finish the median at the rear of its last panel. Connecting a
       // half-metre wall to a full embankment hangs a wedge over the return.
       if(a.shared || b.shared){
         // Finish the high side at the wall. Extend the low foundation
         // underneath it so slightly different station spacing cannot
         // expose the underlying terrain between the two carriageways.
         const base=(row:typeof a)=>row.shared && row.back.y<=row.shared.lower+.01?
           row.back.clone().lerp(row.p[3],-3):row.back;
         shoulder(p[3],q[3],base(a),base(b),asphalt);
         if(!a.shared || !b.shared){
           const cap=a.shared?a:b,other=a.shared?b:a;
           const low=cap.shared!.lower;
           wall.quad(cap.p[3],cap.back,cap.p[3].clone().setY(low),cap.back.clone().setY(low),0x808181);
           fills.push({a:cap.back,b:other.back,c:cap.back.clone().setY(low),d:other.p[4],color:fill});
         }
       }
       else fills.push({a:p[3],b:q[3],c:p[4],d:q[4],color:fill});
       if(!a.shared&&!b.shared)skirts.push({a:p[4],b:q[4],tipA:a.toe,tipB:b.toe,color:fill});
     }
     // A pit apron, a bank behind a hairpin or an adjacent higher
     // carriageway must never bury the lower wall or its runoff. Store
     // the footprint only for clipping scenery, never as tyre contact.
     // Cut just below the visible paving, up to the wall face. Clipping
     // above it leaves thin wedges of the higher bank across a hairpin.
     const insideA=lift(p[0],-.015),insideB=lift(q[0],-.015);
     const outsideA=lift(p[3],-.015),outsideB=lift(q[3],-.015);
     if(visiblePanels[i] || a.shared || b.shared){
       corridor.addFace(insideA,insideB,outsideA,'asphalt',true);
       corridor.addFace(insideB,outsideB,outsideA,'asphalt',true);
     }else openings.push([insideA,insideB,outsideA,outsideB]);
     if(!visiblePanels[i])continue;
     if(split && side<0 && b.s>6500 && !b.pitSide && rows[(i+2)%n].pitSide){
       entryCorner={foot:q[3],back:b.back};
     }
     if(split && side<0 && a.s>=333 && a.s<taperEnd && !exitCorner)
       exitCorner={foot:p[3],back:a.back};
     const tyre=a.island || a.kind==='tyres';
     const stripe=Math.floor(a.s/15)%2;
     const color=tyre?(split?(stripe?0xb92325:0xf2bd24):kerbColors[stripe]):a.kind==='concrete'?0xb1b3ad:0x8d9598;
     const h=tyre?1.28:1.03,hB=b.island||b.kind==='tyres'?1.28:1.03;
     const topA=lift(p[3],h),topB=lift(q[3],hB),rearA=lift(a.back,h),rearB=lift(b.back,hB);
     const face=tyre?wallFinish.tyres:a.kind==='rail'?wallFinish.rail:wallFinish.concrete;
     const back=tyre?wallFinish.cover:a.kind==='rail'?wallFinish.steel:wallFinish.back;
     wall.finish=back;
     if(a.shared || b.shared){
       const lowA=a.back.clone().setY(a.shared?.lower??a.back.y),lowB=b.back.clone().setY(b.shared?.lower??b.back.y);
       const frontA=p[3].clone().setY(lowA.y),frontB=q[3].clone().setY(lowB.y);
       const drop=Math.max(a.back.y-lowA.y,b.back.y-lowB.y);
       barrier(frontA,frontB,lowA,lowB,Math.max(h,hB)+drop,tyre?'tyres':a.kind);
       wall.quad(lowA,lowB,rearA,rearB,color,1,.8);
     }else{
       barrier(p[3],q[3],a.back,b.back,Math.max(h,hB),tyre?'tyres':a.kind);
       wall.quad(a.back,b.back,rearA,rearB,color,1,.8);
     }
     wall.panel(p[3],q[3],topA,topB,color,face,wallU);
     wallU+=p[3].distanceTo(q[3]);
     wall.finish=back;
     wall.quad(topA,topB,rearA,rearB,color);
     if(!visiblePanels[(i+n-1)%n])wall.quad(p[3],a.back,topA,rearA,color);
     if(!visiblePanels[(i+1)%n]){
       wall.quad(q[3],b.back,topB,rearB,color);
       wall.finish=wallFinish.steel;
       wall.quad(b.upright,b.post,lift(b.upright,b.height),lift(b.post,b.height),0x465054);
     }
     wall.finish=wallFinish.back;
     // Continue the concrete parapet under the bridge, but stop the tall
     // fence clear of the soffit and the upper rail.
     if(upper.some(point=>point.y>p[3].y+4 && point.distanceToSquared(p[3])<14*14))continue;
     const height=a.height;
     wall.finish=wallFinish.steel;
     wall.quad(a.upright,a.post,lift(a.upright,height),lift(a.post,height),0x465054);
     wall.quad(lift(a.post,height),lift(b.post,b.height),lift(a.post,height-.055),lift(b.post,b.height-.055),0x50595c);
     const base=net.positions.length/3,span=a.post.distanceTo(b.post);
     // Maintain post spacing and mesh pitch around the expanded outer radius.
     const panels=Math.ceil(span/4);
     for(let j=1;j<panels;j++){
       const u=a.upright.clone().lerp(b.upright,j/panels),v=a.post.clone().lerp(b.post,j/panels);
       const top=lerp(height,b.height,j/panels);
       wall.quad(u,v,lift(u,top),lift(v,top),0x465054);
     }
     wall.finish=wallFinish.back;
     for(const [j,r] of [a,b].entries())for(const y of [.85,r.height])net.vertex(lift(r.post,y),0x414a4e,wireU+j*span*3.5,y*3.5);
     wireU=(wireU+span*3.5)%1;
     net.indices.push(base,base+1,base+2,base+2,base+1,base+3);
   }
 }
 verge.apron=undefined;
 // Pit apron follows the separate lane even where it diverges at La Source.
 for(const {side,strip} of aprons){
   // The pit exit descends below the racing surface at Yas. Continue
   // the tunnel's right wall through both open ramps, following the bank.
   if(side<0 && pitRamp && pitTunnel){
     const lining=strip.map(({outer},i)=>{
       const s=i+entry;
       if(s<pitRamp[0] || s>pitRamp[1] || (s>pitTunnel[0] && s<pitTunnel[1]))return;
       const outward=outer.clone().sub(lane[i]).setY(0).normalize();
       const foot=lift(outer,-.08),back=foot.clone().addScaledVector(outward,.36);
       let nearest=35**2,bank=foot.y;
       for(const p of path){
         const d=(p.x-foot.x)**2+(p.z-foot.z)**2;
         if(d<nearest){nearest=d;bank=p.y;}
       }
       const high=Math.max(1.1,bank-foot.y+.36);
       return {foot,back,high,top:lift(foot,high),rear:lift(back,high)};
     });
     for(let i=1;i<lining.length;i++){
       const a=lining[i-1],b=lining[i];
       if(!a||!b)continue;
       barrier(a.foot,b.foot,a.back,b.back,Math.max(a.high,b.high));
       wall.panel(a.foot,b.foot,a.top,b.top,0x9b9c98);
       wall.quad(a.top,b.top,a.rear,b.rear,0xbebbb2);
       wall.quad(a.back,b.back,a.rear,b.rear,0x87878a);
       if(!lining[i-2])wall.quad(a.foot,a.back,a.top,a.rear,0x87878a);
       if(!lining[i+1])wall.quad(b.foot,b.back,b.top,b.rear,0x87878a);
     }
   }
   // Close the infield between the last runoff panel and the *outer*
   // pit wall, leaving both the racing line and the pit access open.
   const join=strip.find(p=>p.guard);
   const panel=(a:{foot:Vector3;back:Vector3},b:{foot:Vector3;back:Vector3},start:boolean,endCap:boolean)=>{
     barrier(a.foot,b.foot,a.back,b.back,1.12);
     const front=lift(a.foot,1.12),end=lift(b.foot,1.12);
     wall.panel(a.foot,b.foot,front,end,0x9b9c98);
     wall.quad(front,end,lift(a.back,1.12),lift(b.back,1.12),0xc0bfb7);
     wall.quad(a.back,b.back,lift(a.back,1.12),lift(b.back,1.12),0x8c908d);
     if(start)wall.quad(a.foot,a.back,front,lift(a.back,1.12),0x9b9c98);
     if(endCap)wall.quad(b.foot,b.back,end,lift(b.back,1.12),0x9b9c98);
   };
   if(entryCorner && join && safeSpan(entryCorner.foot,join.foot) && safeSpan(entryCorner.back,join.back)){
     const end={foot:join.foot,back:join.foot.clone().add(entryCorner.back).sub(entryCorner.foot)};
     panel(entryCorner,end,false,true);
     verge.quad(entryCorner.foot,join.foot,lift(entryCorner.foot,-3),lift(join.foot,-3),near);
   }
   if(exitCorner && split && side<0){
     const end=strip[325-entry];
     if(safeSpan(end.foot,exitCorner.foot) && safeSpan(end.back,exitCorner.back))
       panel(end,exitCorner,false,false);
   }
   for(let i=1;i<strip.length;i++){
     const a=strip[i-1],b=strip[i];
     if(a.guard&&b.guard&&!a.foot.equals(b.foot))verge.panelFoot=panelFoot.set(a.foot,b.foot);
     if(a.apron&&lane[i-1].distanceToSquared(lane[i])>1e-6){
       verge.apronStation=i-1+entry;
       verge.apronAxis.set(lane[i-1],lane[i]);
       shoulder(a.inner,b.inner,a.outer,b.outer,0x91918e,4,.94,vergeFinish.apron);
     }else shoulder(a.inner,b.inner,a.outer,b.outer,serviceRoad);
     verge.panelFoot=undefined;
     const hard=a.apron || (split && (side>0 || i+entry>=-310));
     slopes.push({a:a.outer,b:b.outer,tipA:a.toe,tipB:b.toe,color:hard?serviceRoad:near});
     if(a.guard&&b.guard)panel(a,b,!strip[i-2]?.guard,!strip[i+1]?.guard);
   }
 }
 // Extend the protected footprint across open gates only after adding
 // their physical pit pavement. Banks and skirts always have last priority.
 for(const [a,b,c,d] of openings){
   corridor.addFace(a,b,c,'asphalt',true);
   corridor.addFace(b,d,c,'asphalt',true);
 }
 verge.cover=corridor;
 verge.apron=apronCover;
 for(const {a,b,c,d,color} of fills)verge.quad(a,b,c,d,color);
 // Diffuse measured road heights into a rolling landscape, keeping road cuts
 // below the driving mesh. None of these triangles enter TrackSurface.
 const pitch=12,size=329,total=size*size,origin=path.reduce((p,v)=>p.add(v),new Vector3()).divideScalar(n);
 if(relief)origin.set(relief.centre[0],0,relief.centre[1]);
 const x0=origin.x-(size-1)*pitch/2,z0=origin.z-(size-1)*pitch/2;
 let heights=new Float32Array(total),swap=new Float32Array(total);
 const dist=new Float32Array(total).fill(320);
 for(const p of [...samples,...clearings]){
   const col=Math.round((p.x-x0)/pitch),row=Math.round((p.z-z0)/pitch);
   for(let j=Math.max(0,row-26);j<=Math.min(size-1,row+26);j++)for(let i=Math.max(0,col-26);i<=Math.min(size-1,col+26);i++){
     const a=j*size+i,d=Math.sqrt((x0+i*pitch-p.x)**2+(z0+j*pitch-p.z)**2);
     if(d<dist[a]){dist[a]=d;heights[a]=p.y;}
   }
 }
 // Lower the terrain grid under both legs of a crossover and under pit ramps.
 const ceiling=new Float32Array(total).fill(Infinity);
 for(const p of samples){
   const col=Math.round((p.x-x0)/pitch),row=Math.round((p.z-z0)/pitch);
   for(let j=Math.max(0,row-2);j<=Math.min(size-1,row+2);j++)for(let i=Math.max(0,col-2);i<=Math.min(size-1,col+2);i++){
     const k=j*size+i;
     ceiling[k]=Math.min(ceiling[k],p.y-.5);
   }
 }
 const fixed=heights.slice();
 for(let pass=0;pass<45;pass++){
   for(let i=0;i<total;i++){
     if(i<size||i>=total-size||i%size===0||i%size===size-1){swap[i]=heights[i];continue;}
     const avg=(heights[i-1]+heights[i+1]+heights[i-size]+heights[i+size])*.25;
     swap[i]=lerp(fixed[i],avg,smoothstep(dist[i],18,75));
   }
   [swap,heights]=[heights,swap];
 }

 for(let j=0;j<size;j++)for(let i=0;i<size;i++){
   const k=j*size+i,x=x0+i*pitch,z=z0+j*pitch,d=dist[k];
   const field=Math.sin(.017*x+.011*z)+Math.sin(.022*z-.008*x)+Math.sin(x*.051)*.6;
   const ridge=55+29*Math.sin(.007*x)*Math.cos(.005*z)+12*Math.sin(.016*z+.009*x)+5*field;
   let y=heights[k]-2.3;
   if(relief){
     const xGrid=32+(x-origin.x)/64,zGrid=32+(z-origin.z)/64;
     const col=Math.floor(xGrid),row=Math.floor(zGrid),t=xGrid-col;
     const sample=(offset:number)=>lerp(relief.heights[offset],relief.heights[offset+1],t);
     const base=row*65+col;
     const dem=lerp(sample(base),sample(base+65),zGrid-row);
     // Blend the coarse DEM only outside the graded shoulders.
     y=lerp(y,dem-2.3,smoothstep(d,32,170));
   }else y+=smoothstep(d,22,260)*ridge+smoothstep(d,210,820)*86;
   heights[k]=Math.min(ceiling[k],y);
   // Extend the variation into the hills in the same metre space as
   // the near copses. Bake the broad changes of cover in vertex colours.
   const forest=terrainContrast*smoothstep(d,44,125)*smoothstep(
     .52+.25*Math.sin(x*.038)+.18*Math.sin(z*.061+x*.05)+.08*field,.28,.86);
   terrain.vertex(new Vector3(x,heights[k],z),d>75?far:near,x/15,z/15,(.94+.07*field)*(1-.32*forest));
 }
 // Sample the actual diagonal of each terrain cell. Sink just the far end
 // below that surface, including pit cuttings on a steep cross slope.
 function embed(p:Vector3){
   const x=(p.x-x0)/pitch,z=(p.z-z0)/pitch,i=Math.floor(x),j=Math.floor(z);
   if(i<0||j<0||i>=size-1||j>=size-1)return lift(p,-5);
   const u=x-i,v=z-j,k=j*size+i;
   const [a,b,c,d]=[heights[k],heights[k+1],heights[k+size],heights[k+size+1]];
   const y=u+v<1?a+(b-a)*u+(c-a)*v:d+(c-d)*(1-u)+(b-d)*(1-v);
   return p.clone().setY(y-.35);
 }
 for(const {a,b,tipA,tipB,color} of skirts){
   if(a!==tipA || b!==tipB)verge.quad(a,b,a===tipA?a:embed(tipA),b===tipB?b:embed(tipB),color);
 }
 // Carry the bank down to the neighbouring surface at a continuous
 // grade. Clipping a higher bank at the verge edge leaves a vertical
 // step, while snapping individual intersections creates thin spikes.
 verge.cover=undefined;
 for(const {a,b,tipA,tipB,color} of slopes){
   shoulder(a,b,embed(tipA),embed(tipB),color,4,color===serviceRoad?.94:ground==='park'?.61:.55,
     color===serviceRoad||ground==='street'?vergeFinish.paving:ground==='park'?vergeFinish.grass:vergeFinish.sand);
 }
 // Keep the road cuts at full resolution. For distant hill patches retain
 // every perimeter vertex so adjacent levels share exactly the same seams.
 const patch=8;
 for(let j=0;j<size-1;j+=patch)for(let i=0;i<size-1;i+=patch){
   const start=j*size+i,centre=start+(size+1)*patch/2;
   if(dist[centre]>210){
     const end=start+(size+1)*patch;
     for(let t=0;t<patch;t++){
       const top=start+t,right=start+patch+t*size,bottom=end-t,left=end-patch-t*size;
       terrain.indices.push(centre,top+1,top,centre,right+size,right,
         centre,bottom-1,bottom,centre,left-size,left);
     }
   }else{
     for(let row=0;row<patch;row++)for(let col=0;col<patch;col++){
       const k=start+row*size+col;
       terrain.indices.push(k,k+size,k+1,k+1,k+size,k+size+1);
     }
   }
 }
 const land=terrain.pack();
 for(let i=0;i<pit.length;i+=4){
   const s=entry+i;
   if(s>=garage.start&&s<=garage.end)roofs.push(new Vector3().fromArray(pit[i]));
 }
 const woods=woodland(banks,roofs,origin,p=>!!corridor.query(p)||cuts.withinReach(p,p,6),ground,split);
 return {terrain:land,woodland:woods,foliage:treeFootprints(roadside(ground,split,land,dist,size)),verge:verge.pack(),wall:wall.pack(),net:net.pack(),barriers:new Float32Array(barriers),kinds:new Uint8Array(kinds),shoulders};
}
if(typeof self!=='undefined')self.onmessage=({data}:MessageEvent<Route>)=>{
 const result=build(data);
 const transfer:Transferable[]=[result.barriers.buffer,result.kinds.buffer];
 transfer.push(result.woodland.shelter.buffer);
 for(const mesh of [result.woodland.grove,result.terrain,result.foliage,result.verge,result.wall,result.net]){
   // The collision index refers to the original verge triangle order.
   if(mesh.indices.length>=30000){
     const {indices,tiles}=tileSurface(mesh.positions,mesh.indices);
     mesh.tiles=tiles;
     if(mesh===result.verge)mesh.renderIndices=indices;
     else mesh.indices=indices;
   }
   for(const a of Object.values(mesh))if(ArrayBuffer.isView(a))transfer.push(a.buffer as ArrayBuffer);
 }
 const shoulders=packShoulders(result.shoulders);
 transfer.push(shoulders.buffer);
 self.postMessage({...result,shoulders},{transfer});
};
