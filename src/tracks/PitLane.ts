import {SurfaceMaterial,safetyMesh,wallFinish} from './SurfaceMaterial';
import * as T from 'three';
import type {CircuitTrack} from './CircuitTrack';

// Clipping can return repeated vertices or slivers that collapse at GPU
// precision. Do not register those faces in either the mesh or contact index.
function collapsed(a:T.Vector3,b:T.Vector3,c:T.Vector3){
 const x=Math.fround(a.x),z=Math.fround(a.z);
 const area=(Math.fround(b.x)-x)*(Math.fround(c.z)-z)-(Math.fround(b.z)-z)*(Math.fround(c.x)-x);
 return Math.abs(area)<1e-8;
}

// Reviewed tie-ins in pit station metres. A fitted approach can cross to
// the wrong side before peeling away, or touch the road twice. These
// intervals stop before garages and retain the original timing stations.
const tieIns:Record<string,{approach?:number;departure?:number;median?:[number,number,number]}>={
 'gb-1948':{approach:-540,departure:615},
 'br-1940':{approach:-307},
 'us-2023':{approach:-137},
 'bh-2002':{departure:467},
 'hu-1986':{departure:495},
 'ca-1978':{departure:289},
 'sg-2008':{median:[-480,-395,9.1]},
 'at-1969':{median:[306,453,11.45]}
};

export class PitLane {
 get entry(){return this.track.layout.pit.entry;}get exit(){return this.track.layout.pit.exit;}
 get limitEntry(){return this.track.layout.pit.limitEntry;}get limitExit(){return this.track.layout.pit.limitExit;}
 get speedLimit(){return this.track.layout.pit.speedLimit;}get halfWidth(){return this.track.layout.pit.halfWidth;}
 get exitBlendStart(){return this.track.layout.pit.exitBlendStart;}get exitEnd(){return this.track.layout.pit.exitEnd;}
 private readonly centers:T.Vector3[];
 readonly surfaceCenters:T.Vector3[];
 private readonly distances:Float64Array;
 constructor(private track:CircuitTrack){
   const pit=track.layout.pit;
   const align=(points:number[][])=>{
     const path=points.map(p=>new T.Vector3().fromArray(p));
     // Pit samples use their own station clock. Correct only the two tie-ins
     // after the main road has been fitted, leaving the garage and limiter fixed.
     if(pit.approach.kind==='junction'){
       const span=Math.min(40,Math.floor((path.length-1)/2));
       for(const sign of [1,-1]){
         const index=sign===1?0:path.length-1,station=this.entry+index;
         const delta=track.point(station).sub(path[index]);
         for(let i=0;i<span;i++){
           path[index+i*sign].addScaledVector(delta,1-T.MathUtils.smootherstep(i,0,span));
         }
       }
     }
     const fit=tieIns[track.id];
     if(fit)this.fitJunction(path,fit);
     return path;
   };
   this.centers=align(pit.points);
   this.surfaceCenters=align(pit.surfacePoints);
   this.distances=new Float64Array(this.centers.length);
   for(let i=1;i<this.centers.length;i++){
     this.distances[i]=this.distances[i-1]+this.centers[i].distanceTo(this.centers[i-1]);
   }
 }
 private fitJunction(path:T.Vector3[],fit:typeof tieIns[string]){
   const track=this.track,garage=track.layout.trackside.garage;
   const side=garage.pitSide??garage.side;
   for(let i=1;i<path.length-1;i++){
     const s=this.entry+i,point=path[i];
     const approach=fit.approach!==undefined && s<fit.approach;
     const departure=fit.departure!==undefined && s>fit.departure;
     const median=fit.median;
     if(!approach && !departure && !(median && s>=median[0] && s<=median[1]))continue;
     // Reproject onto the local main-road tangent. Blending equal station
     // numbers would also change longitudinal speed through the junction.
     let station=s;
     for(let j=0;j<5;j++){
       const origin=track.point(station),axis=track.point(station+1).sub(track.point(station-1)).setY(0).normalize();
       const ds=axis.dot(point.clone().sub(origin));
       station+=T.MathUtils.clamp(ds,-12,12);
       if(Math.abs(ds)<.001)break;
     }
     const origin=track.point(station),normal=track.point(station,side).sub(origin).setY(0).normalize();
     const offset=point.clone().sub(origin).dot(normal);
     if(median){
       const [start,end,width]=median;
       const weight=T.MathUtils.smootherstep(Math.min(s-start,end-s),0,24);
       point.addScaledVector(normal,(width-offset)*weight);
     }else{
       const distance=approach?fit.approach!-s:s-fit.departure!;
       const blend=approach?fit.approach!-this.entry:this.exit-fit.departure!;
       const w=T.MathUtils.smootherstep(distance,0,blend*.55);
       point.addScaledVector(normal,-offset*w);
       point.y=T.MathUtils.lerp(point.y,origin.y,w);
     }
   }
 }
 private sample(path:T.Vector3[],s:number){
   const t=T.MathUtils.clamp(s-this.entry,0,path.length-1),i=Math.floor(t);
   return path[i].clone().lerp(path[Math.min(i+1,path.length-1)],t-i);
 }
 point(s:number){return this.sample(this.centers,s);}
 lanePoint(s:number){return this.sample(this.surfaceCenters,s);}
 private metres(s:number){
   const arc=this.distances,t=T.MathUtils.clamp(s-this.entry,0,arc.length-1);
   const i=Math.min(arc.length-2,Math.floor(t));
   return T.MathUtils.lerp(arc[i],arc[i+1],t-i);
 }
 distanceBetween(a:number,b:number){return this.metres(b)-this.metres(a);}
 // Only the pit part of an in/out lap is remapped. The approach, both tie-ins
 // and all flying-lap stations keep their original race distances.
 routeStation(local:number,out:boolean){
   const {grid,pit}=this.track.layout;
   const join=out?this.exitBlendStart:(pit.approach.blendIn?.[1]??this.entry);
   if(out?local>=join:local<=join)return local;
   const target=T.MathUtils.lerp(this.metres(pit.box.station),this.metres(join),(local-grid.s)/(join-grid.s));
   const arc=this.distances;
   let lo=0,hi=arc.length-1;
   while(hi-lo>1){
     const mid=(lo+hi)>>1;
     if(arc[mid]<target)lo=mid;else hi=mid;
   }
   return this.entry+lo+T.MathUtils.clamp((target-arc[lo])/(arc[hi]-arc[lo]||1),0,1);
 }
 exitLine(s:number,race:T.Vector3){
   if(s<=this.exit)return this.point(s);
   const t=T.MathUtils.clamp((s-this.exit)/(this.exitEnd-this.exit),0,1);
   const offset=this.point(this.exit).sub(this.track.point(this.exit));
   const edge=this.track.point(s).add(offset);
   return edge.lerp(race,t*t*t*(10-15*t+6*t*t));
 }
 blend(s:number){const a=this.track.layout.pit.approach;return a.kind==='blend'?T.MathUtils.smoothstep(s,...a.blendIn!)*(1-T.MathUtils.smoothstep(s,...a.blendOut!)):T.MathUtils.smootherstep(s,this.entry,this.entry+35)*(1-T.MathUtils.smootherstep(s,this.exit-30,this.exit));}
 dividerFoot(s:number){
   const tunnel=this.track.layout.trackside.pitTunnel;
   if(tunnel && s>=tunnel[0]-4 && s<=tunnel[1]+4)return;
   const {inner,outer,left}=this.edges(s);
   // Only the divider chooses the track-facing side. Swapping the road's
   // edges between successive sections would create a bow-tie and two holes.
   const {garage}=this.track.layout.trackside;
   const working=s>=garage.start-20 && s<=garage.end+20;
   // Main-road and pit stations are independent. Comparing equal
   // station numbers can flip the wall across the lane on a shortcut.
   const reverse=this.track.layout.pit.edge.orientation==='toward-track' &&
     (working?garage.side:(garage.pitSide??garage.side))>0;
   const foot=(reverse?outer:inner).addScaledVector(left,reverse?-.4:.4);
   const clearance=working?.28:.6;
   return !this.track.surface.onJunction(foot.clone().addScaledVector(left,reverse?-clearance:clearance)) &&
     !this.track.surface.onJunction(foot) ? foot : undefined;
 }
 private divider?:T.Line3[];
 dividerSegments(){
   if(this.divider)return this.divider;
   const runs:T.Line3[]=[];
   let previous:T.Vector3|undefined;
   const sample=new T.Vector3(),normal=new T.Vector3();
   const clear=(a:T.Vector3,b:T.Vector3)=>{
     // Check the solid wall footprint, including both ends and the kerb lip.
     normal.set(b.z-a.z,0,a.x-b.x).normalize();
     const steps=Math.max(1,Math.ceil(a.distanceTo(b)/.35));
     for(let i=0;i<=steps;i++)for(const offset of [-.2,0,.2]){
       sample.lerpVectors(a,b,i/steps).addScaledVector(normal,offset);
       const y=this.track.surface.heightAt(sample);
       if(y!==undefined && Math.abs(y-sample.y)<3)return false;
     }
     return true;
   };
   const start=this.track.layout.pit.approach.blendIn?.[1]??this.entry;
   for(let s=start;s<=this.exit;s+=4){
     const next=this.dividerFoot(s);
     if(previous && next && previous.distanceToSquared(next)<49 && clear(previous,next))runs.push(new T.Line3(previous,next));
     previous=next;
   }
   // Protect the exposed side of a street pit exit. Leave the working
   // apron and both merges open, even on a reverse-facing garage row.
   const {garage,ground}=this.track.layout.trackside;
   if(ground==='street'){
     const side=garage.pitSide??garage.side;
     let last:T.Vector3|undefined;
     for(let s=start;s<=this.exit;s+=4){
       if((s>=garage.start-20&&s<=garage.end+20)||!this.dividerFoot(s)){
         last=undefined;continue;
       }
       const {left}=this.edges(s);
       const next=this.lanePoint(s).addScaledVector(left,side*(this.halfWidth+2.1));
       if(last && last.distanceToSquared(next)<49 && clear(last,next))runs.push(new T.Line3(last,next));
       last=next;
     }
   }
   // A few clipped panels at a merge look like free-standing obstacles.
   // Keep complete runs only, with no connection across a gate or tunnel.
   // On some entry/exit blends the trajectory starts on the far side of
   // the racing line. A clipped fragment there cannot separate the lanes.
   // Use the nearest main-road section, not the pit station clock.
   const onPitSide=(point:T.Vector3)=>{
     let best=Infinity,station=0;
     for(const {s} of this.track.layout.nodes){
       if(s>this.exit+60 && s<this.track.length+this.entry-60)continue;
       const dist=this.track.point(s,0,sample).distanceToSquared(point);
       if(dist<best){best=dist;station=s;}
     }
     const {position,forward}=this.track.pose(station);
     return (garage.pitSide??garage.side)*
       ((point.x-position.x)*forward.z-(point.z-position.z)*forward.x)>0;
   };
   this.divider=[];
   for(let i=0;i<runs.length;){
     const first=i;
     let length=0;
     do{length+=runs[i++].distance();}while(i<runs.length && runs[i].start===runs[i-1].end);
     if(length>=12 && (length>=100 || onPitSide(runs[(first+i)>>1].start)))this.divider.push(...runs.slice(first,i));
   }
   return this.divider;
 }
 // Modelled divider in the available median. Both ends stop before the merge paint.
 fence(){
   const frame:number[]=[],wire:number[]=[],uv:number[]=[],meshUV:number[]=[],finish:number[]=[];
   let station=0;
   const posts:T.Vector3[]=[];
   const baseHeight=.55,meshHeight=1.45,pitch=.16;
   const runs=this.dividerSegments();
   const normals=runs.map(({start:a,end:b})=>new T.Vector3(b.z-a.z,0,a.x-b.x).normalize());
   for(const [i,run] of runs.entries()){
     const {start:a,end:b}=run,length=run.distance();
     if(posts.at(-1)!==a)posts.push(a);
     posts.push(b);
     // Use one bisector at each shared end instead of two perpendicular
     // caps that leave wedge-shaped holes at the apex of a curve.
     const start=runs[i-1]?.end===a,end=runs[i+1]?.start===b;
     const left=start?normals[i].clone().add(normals[i-1]).normalize():normals[i];
     const right=end?normals[i].clone().add(normals[i+1]).normalize():normals[i];
     const point=(x:number,y:number,offset=0)=>{
       const p=a.clone().lerp(b,x/length);
       if(offset)p.addScaledVector(x===0?left:right,offset);
       p.y+=y;return p;
     };
     // A continuous low wall and top rail give the mesh a readable silhouette.
     for(const [bottom,top,radius] of [[0,baseHeight,.14],[1.98,2.02,.025]]){
       const add=(p:T.Vector3,x:number,y:number)=>{
         frame.push(...p.toArray());uv.push(station+x,y);
         finish.push(bottom>0?wallFinish.steel:wallFinish.concrete);
       };
       for(const x of [0,length]){
         if(x===0?start:end)continue;
         const l=point(x,bottom,-radius),r=point(x,bottom,radius),u=point(x,top,-radius),v=point(x,top,radius);
         add(l,x,bottom);add(r,x+2*radius,bottom);add(u,x,top);
         add(r,x+2*radius,bottom);add(v,x+2*radius,top);add(u,x,top);
       }
       const section=[[-radius,bottom],[-radius,top],[radius,top],[radius,bottom]];
       for(let k=0;k<3;k++){
         const [x,y]=section[k],[u,v]=section[k+1];
         for(const [d,h,t] of [[0,y,x],[length,y,x],[0,v,u],[length,y,x],[length,v,u],[0,v,u]])
           add(point(d,h,t),d,y===v?h+t:h);
       }
     }
     // Physical mesh pitch with mipmapped coverage, even far down the straight.
     for(const [x,y] of [[0,0],[length,0],[0,meshHeight],[length,0],[length,meshHeight],[0,meshHeight]]){
       wire.push(...point(x,baseHeight+y).toArray());
       meshUV.push((station+x)/(2*pitch),y/(2*pitch));
     }
     station+=length;
   }
   const geometry=(v:number[])=>new T.BufferGeometry().setAttribute('position',new T.Float32BufferAttribute(v,3));
   const group=new T.Group();group.name='Pit divider';
   const wall=geometry(frame);
   wall.setAttribute('uv',new T.Float32BufferAttribute(uv,2));
   wall.setAttribute('finishId',new T.Uint8BufferAttribute(finish,1));wall.computeVertexNormals();
   group.add(new T.Mesh(wall,new SurfaceMaterial('wall',{color:0x9c9e99,roughness:.88,side:T.DoubleSide})));
   const mesh=geometry(wire);mesh.setAttribute('uv',new T.Float32BufferAttribute(meshUV,2));mesh.computeVertexNormals();
   const net=safetyMesh();net.color.setHex(0x586261);
   group.add(new T.Mesh(mesh,net));
   const uprights=new T.InstancedMesh(new T.BoxGeometry(.075,2,.075),new SurfaceMaterial('steel',{color:0x758180,roughness:.48,metalness:.54}),posts.length);
   posts.forEach((p,i)=>uprights.setMatrixAt(i,new T.Matrix4().makeTranslation(p.x,p.y+1,p.z)));
   group.add(uprights);return group;
 }
 // The station clock can change scale at the pit box. Sample each side
 // at equal physical distance so the inside edge cannot fold back there.
 private offsetStation(s:number,metres:number){
   const step=Math.sign(metres);
   let remaining=Math.abs(metres);
   while(remaining>0 && (step>0?s<this.exit:s>this.entry)){
     const i=step>0?Math.floor(s-this.entry):Math.ceil(s-this.entry);
     const end=this.entry+i+step;
     const length=this.surfaceCenters[i].distanceTo(this.surfaceCenters[i+step])*Math.abs(end-s);
     if(remaining<=length)return T.MathUtils.lerp(s,end,remaining/length);
     remaining-=length;s=end;
   }
   return s;
 }
 private edges(s:number){
   const center=this.sample(this.surfaceCenters,s);
   const dir=this.sample(this.surfaceCenters,this.offsetStation(s,1.5))
     .sub(this.sample(this.surfaceCenters,this.offsetStation(s,-1.5)));
   const left=new T.Vector3(dir.z,0,-dir.x).normalize();
   // Taper the outlet only after its wheels are supported by the main road.
   const edge=this.track.layout.pit.edge;
   const width=this.halfWidth*(edge.start?T.MathUtils.smootherstep(s,...edge.start):1)*(1-(edge.narrowing??0)*(edge.end?T.MathUtils.smootherstep(s,...edge.end):0));
   // Include the working lane in the same asphalt and wheel-contact triangles.
   const garage=this.track.layout.trackside.garage;
   const apron=5.45*T.MathUtils.smootherstep(Math.min(s-garage.start,garage.end-s),-8,8);
   const work=Math.max(width,apron);
   const pinch=garage.pinch;
   const barrier=pinch?T.MathUtils.lerp(width,pinch[2],
     T.MathUtils.smootherstep(Math.min(s-pinch[0],pinch[1]-s),-22,-2)):width;
   return {left,inner:center.clone().addScaledVector(left,garage.side>0?work:barrier),
     outer:center.clone().addScaledVector(left,garage.side<0?-work:-barrier),width,work};
 }
 surface(asphalt:T.Material,grade:(point:T.Vector3,center?:boolean)=>number){
   // Fit the whole cross-section to the adjacent road before clipping. This
   // avoids building a step between the centre and the edge of a merging lane.
   const ramp=this.track.layout.trackside.pitRamp;
   const blend=(s:number)=>ramp?T.MathUtils.smoothstep(Math.max(ramp[0]-s,s-ramp[1]),0,20):1;
   for(const [i,v] of this.surfaceCenters.entries()){
     const road=this.track.surface.heightAt(v,false);
     const h=road!==undefined && Math.abs(road-v.y)<2?road:grade(v,true);
     v.y=T.MathUtils.lerp(v.y,h,blend(this.entry+i));
   }
   const pos:number[]=[],uv:number[]=[],paint:number[]=[],colors:number[]=[];
   // Subtract the actual main-road triangles in plan view. Each surviving
   // polygon retains its pit-lane elevation and cannot cross the merge seam.
   const emit=(s:number,polygon:T.Vector3[],stripe=false,box=false)=>{
     const bounds=new T.Box3().setFromPoints(polygon),near=this.track.surface.junctionFaces(bounds);
     let pieces=[polygon];
     const y=polygon.reduce((v,p)=>v+p.y,0)/polygon.length;
     for(const {a,b,c} of near){
       if(Math.abs((a.y+b.y+c.y)/3-y)>2)continue;
       if(Math.min(a.x,b.x,c.x)>bounds.max.x || Math.max(a.x,b.x,c.x)<bounds.min.x ||
          Math.min(a.z,b.z,c.z)>bounds.max.z || Math.max(a.z,b.z,c.z)<bounds.min.z)continue;
       const sign=Math.sign((b.x-a.x)*(c.z-a.z)-(b.z-a.z)*(c.x-a.x));
       if(!sign)continue;
       const remaining:T.Vector3[][]=[];
       for(const piece of pieces){
         // A triangle that misses the polygon must not subdivide it along
         // the infinite extension of a clipping plane.
         if([[a,b],[b,c],[c,a]].some(([u,v])=>piece.every(p=>
           sign*((v.x-u.x)*(p.z-u.z)-(v.z-u.z)*(p.x-u.x))<=0))){
           remaining.push(piece);continue;
         }
         let inside=piece;
         for(const [u,v] of [[a,b],[b,c],[c,a]]){
           const d=(p:T.Vector3)=>sign*((v.x-u.x)*(p.z-u.z)-(v.z-u.z)*(p.x-u.x));
           if(inside.every(p=>d(p)>=0))continue;
           if(inside.every(p=>d(p)<=0)){remaining.push(inside);inside=[];break;}
           const keep:T.Vector3[]=[],outside:T.Vector3[]=[];
           inside.forEach((p,j)=>{
             const q=inside[(j+1)%inside.length],dp=d(p),dq=d(q);
             if(dp>=0)keep.push(p);
             if(dp<=0)outside.push(p);
             if(dp*dq<0){const cut=p.clone().lerp(q,dp/(dp-dq));
               keep.push(cut);outside.push(cut);}
           });
           if(outside.length>=3)remaining.push(outside);
           inside=keep;
         }
       }
       pieces=remaining;
     }
     // Grade final fragments without changing shared source vertices.
     for(const poly of pieces)for(let i=0;i<poly.length;i++){
       const v=poly[i],h=T.MathUtils.lerp(v.y,grade(v),blend(s));
       if(h!==v.y)poly[i]=new T.Vector3(v.x,h,v.z);
     }
     const center=stripe?undefined:this.sample(this.surfaceCenters,s);
     const forward=center && this.sample(this.surfaceCenters,s+1).sub(center).setY(0).normalize();
     for(const poly of pieces)for(let j=1;j+1<poly.length;j++){
       const tri=[poly[0],poly[j],poly[j+1]] as const;
       if(collapsed(...tri))continue;
       if(!stripe)this.track.surface.addFace(...tri,'pit');
       for(const p of tri){
         if(stripe){paint.push(p.x,p.y+.007,p.z);colors.push(...(box?[.68,.39,.08]:[.68,.63,.54]));}
         else if(center && forward){
           pos.push(...p.toArray());
           const x=p.x-center.x,z=p.z-center.z;
           uv.push((x*forward.z-z*forward.x)/2,(s+x*forward.x+z*forward.z)/2);
         }
       }
     }
   };
   const box=this.track.layout.pit.box;
   const start=this.offsetStation(box.station,-box.length/2),end=this.offsetStation(box.station,box.length/2);
   let a=this.edges(this.track.layout.pit.surfaceStart);
   for(let s=this.track.layout.pit.surfaceStart;s<this.exit;s++){
     const b=this.edges(s+1);
     emit(s,[a.inner,b.inner,a.outer]);emit(s,[a.outer,b.inner,b.outer]);
     for(const side of [-1,1]){
       if(s+1>start && s<end){
         const offset=side*1.5;
         const mark=(station:number,x:number)=>this.point(station)
           .addScaledVector(a.left.clone().lerp(b.left,station-s).normalize(),x);
         const from=Math.max(s,start),to=Math.min(s+1,end);
         emit(s,[mark(from,offset),mark(to,offset),mark(to,offset+.12),mark(from,offset+.12)],true,true);
       }
       const edge=side>0?'inner':'outer';
       const line=(e:typeof a)=>e[edge].clone().addScaledVector(e.left,
         side===this.track.layout.trackside.garage.side?side*(e.width-e.work):0);
       const u=line(a),v=line(b);
       emit(s,[u,v,v.clone().addScaledVector(b.left,-side*.12),u.clone().addScaledVector(a.left,-side*.12)],true);
     }
     a=b;
   }
   for(const station of [this.limitEntry,this.limitExit]){
     const from=this.edges(this.offsetStation(station,-.1)),to=this.edges(this.offsetStation(station,.1));
     emit(station,[from.inner,to.inner,to.outer,from.outer],true);
   }
   const geometry=(vertices:number[])=>new T.BufferGeometry().setAttribute('position',new T.Float32BufferAttribute(vertices,3));
   // The driving line and apron use the finished seam, including the part
   // supported entirely by the main road.
   for(const path of [this.centers,this.surfaceCenters])for(const v of path){
     const y=this.track.surface.heightAt(v,false);
     if(y!==undefined && Math.abs(y-v.y)<2)v.y=y;
   }
   const base=geometry(pos);base.setAttribute('uv',new T.Float32BufferAttribute(uv,2));base.computeVertexNormals();
   const lines=geometry(paint).setAttribute('color',new T.Float32BufferAttribute(colors,3));
   lines.computeVertexNormals();
   return {road:new T.Mesh(base,asphalt),paint:new T.Mesh(lines,new SurfaceMaterial('paint',{vertexColors:true,side:T.DoubleSide}))};
 }
}
