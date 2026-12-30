import {BuildingStrip,corner,spanAt,type Bay,type Span} from './BuildingStrip';
import {Grandstands} from './Grandstands';
import {backdropBuildings,ServiceFronts} from './Facades';
import {gantryFrame,gantryLead} from './StartGantry';
import * as T from 'three';
import {mergeGeometries} from 'three/addons/utils/BufferGeometryUtils.js';
import type {CircuitTrack} from '../../tracks/CircuitTrack';

const steel=0x39444d,roof=0xe1e4dd,glass=0x385362,concrete=0x989a96;
type Piece={matrix:T.Matrix4;color:number};

// Batch isolated supports as instanced boxes and continuous surfaces as
// shared sections. Local +X goes away from the circuit, Z along the facade.
export function circuitBuildings(track:CircuitTrack){
 const group=new T.Group(),box=new T.BoxGeometry(),material=new T.MeshStandardMaterial({roughness:.78});
 const pieces:Piece[]=[];
 const {garage,stands,splitPaddock:split,kerbColors,tunnel,pitTunnel}=track.layout.trackside;
 const accent=kerbColors[0];
 // Reject entire bays near a return leg, crossover, or pit junction.
 function clearBay(v:T.Vector3,out:T.Vector3,depth:number,halfSpan=4){
   const tangent=new T.Vector3(out.z,0,-out.x),point=new T.Vector3();
   for(let x=-3;x<=depth+1;x+=2)for(const z of [-halfSpan,0,halfSpan]){
     point.copy(v).addScaledVector(out,x).addScaledVector(tangent,z);
     if(track.surface.query(point))return false;
   }
   return true;
 }
 function flush(){
   if(!pieces.length)return;
   const mesh=new T.InstancedMesh(box,material,pieces.length);
   pieces.forEach(({matrix,color},i)=>{mesh.setMatrixAt(i,matrix);mesh.setColorAt(i,new T.Color(color));});
   mesh.computeBoundingSphere();group.add(mesh);pieces.length=0;
 }
 function bay(origin:T.Vector3,out:T.Vector3){
   const frame=new T.Matrix4().makeRotationY(Math.atan2(-out.z,out.x)).setPosition(origin);
   return (x:number,y:number,z:number,w:number,h:number,l:number,color:number,angle=0,solid=false)=>{
     const matrix=new T.Matrix4().makeRotationZ(angle).scale(new T.Vector3(w,h,l)).setPosition(x,y,z);
     pieces.push({matrix:frame.clone().multiply(matrix),color});
     if(solid){
       const foot=(d:number)=>new T.Vector3(x,0,z+d).applyMatrix4(frame);
       const a=foot(-l/2),b=foot(l/2);
       if(track.surface.withinReach(a,b))track.barriers.add(a,b,w/2,h);
     }
   };
 }
 function along(s:number,side:number,offset:number){
   const v=track.point(s),out=track.point(s,side).sub(v).normalize();
   return bay(v.addScaledVector(out,offset),out);
 }
 const seats=new Grandstands(),shell=new BuildingStrip();
 function stand(start:number,end:number,side:number,offset:number,covered:boolean,rows:number){
   const depth=rows*.79,height=rows*.4;
   // Keep the rear of a stand closed all the way down to the terrain.
   // On short city blocks avoid clusters of isolated single seating bays.
   // Eight metres along a hairpin can span several times that distance
   // at the grandstand. Keep the surveyed span on its own frontage.
   const mid=(start+end)/2,count=Math.max(2,Math.round((end-start)/8));
   const front=(s:number)=>{
     const v=track.point(s),out=track.point(s,side).sub(v).setY(0).normalize();
     return {v:v.addScaledVector(out,offset),out};
   };
   const axis=front(mid),along=new T.Vector3(-axis.out.z,0,axis.out.x).multiplyScalar(side);
   const straightBank=Array.from({length:count},(_,i)=>start+(i+.5)*(end-start)/count)
     .some(s=>Math.abs(track.curvature(s)*offset)>.08);
   const bays=Array.from({length:count},(_,i)=>{
     const d=(i-(count-1)/2)*8;
     const {v,out}=straightBank?{v:axis.v.clone().addScaledVector(along,d),out:axis.out}:front(mid+d);
     return clearBay(v,out,depth)?{v,out}:undefined;
   });
   for(const [i,slot] of bays.entries()){
     if(!slot || (!bays[i-1] && !bays[i+1]))continue;
     const {out}=slot;
     const span=spanAt(bays,i,8,side);
     seats.add(span,rows,covered);
     shell.add(span,0,depth,-12,2.26,concrete,{rise:height,open:'top'});
     for(const h of [2.5,3.25])shell.add(span,-.06,0,h-.035,h+.035,steel);
     shell.add(span,depth,depth+.26,-.5,height+2.5,0x565c5d);
     const post=bay(span[1].v,out);
     post(0,2.7,0,.08,1.2,.08,steel);
     if(!covered)continue;
     const top=height+6.8,lip=-depth*.08-2;
     const drop=-(depth+4)*Math.tan(.08),frontY=top+.25-drop/2;
     shell.add(span,lip,lip+depth+4,frontY-.19,frontY+.19,roof,{rise:drop,slope:drop});
     // Inlay the red band in the fascia instead of overlaying two skins.
     const cap=0x1c2932;
     shell.add(span,lip-.18,lip,frontY-.44,frontY-.32,cap);
     shell.add(span,lip-.18,lip,frontY-.32,frontY-.22,0xd03429);
     shell.add(span,lip-.18,lip,frontY-.22,frontY+.42,cap);
     // Shaded soffit, purlins, fascia joints and front handrail posts.
     // All share the existing grandstand and steel batches.
     shell.add(span,lip+.19,lip+.48,frontY-.48,frontY-.19,steel);
     post(lip-.212,frontY,0,.074,.85,.15,0x43535f);
     post(depth*.16,top-.55,0,depth*.40,.14,.19,0x55606a,-.32);
     for(const z of [-2,-4,-6])post(0,2.76,z,.07,1.05,.07,steel);
     post(depth-.18,(top-1)/2,0,.36,top+1,.4,steel);
     post(depth*.34,(top+2+height*.34)/2,0,.18,top-1-height*.34,.2,steel);
     post(depth*.42,top-.1,0,depth+4,.52,.26,steel,-.08);
     post(depth*.69,top-1.85,0,depth*.70,.24,.23,steel,-.47);
   }
   flush();
 }
 // Locate permanent and race-weekend grandstands by their front row, behind the safety line.
 for(const {start,end,side,offset,covered,rows} of stands)
   stand(start,end,side,offset,covered,rows);
 const pit=track.pit,fronts=new ServiceFronts();
 // Single atlas and draw call for the numbered garage headers.
 // Pit stations follow the simulation clock. Space the doors by distance
 // on the offset facade so tight bends and long pit entries do not leave holes.
 const bays:((Bay & {pitch:number;label:string})|undefined)[]=[];
 const depth=garage.depth??15;
 const blocks=garage.gap?
   [[garage.start,garage.gap[0],0,garage.gap[2]],[garage.gap[1],garage.end,garage.gap[2],garage.labels.length]]:
   [[garage.start,garage.end,0,garage.labels.length]];
 for(const [start,end,first,last] of blocks){
   const facade:T.Vector3[]=[],arc=[0];
   for(let s=start;s<=end;s++){
     const forward=pit.lanePoint(s+1).sub(pit.lanePoint(s-1));
     const out=new T.Vector3(forward.z,0,-forward.x).normalize().multiplyScalar(garage.side);
     const v=pit.lanePoint(s).addScaledVector(out,8.6);
     if(facade.length)arc.push(arc[arc.length-1]+v.distanceTo(facade[facade.length-1]));
     facade.push(v);
   }
   const length=arc[arc.length-1],count=last-first;
   const pitch=length/count;
   let j=1;
   for(let i=0;i<count;i++){
     const d=(i+.5)*pitch;
     while(j<arc.length-1 && arc[j]<d)j++;
     const a=facade[j-1],b=facade[j],v=a.clone().lerp(b,(d-arc[j-1])/(arc[j]-arc[j-1]));
     const out=new T.Vector3(b.z-a.z,0,a.x-b.x).normalize().multiplyScalar(garage.side);
     const label=garage.labels[first+i];
     bays.push(clearBay(v,out,depth,pitch/2+.4)?{v,out,pitch,label}:undefined);
   }
   bays.push(undefined);
 }
 const rows=Math.max(1,Math.ceil(garage.labels.length/8));
 const atlas=document.createElement('canvas');atlas.width=1024;atlas.height=128*rows;
 const print=atlas.getContext('2d')!;
 const positions:number[]=[],uv:number[]=[];
 print.font='italic 800 65px Arial, sans-serif';print.textAlign='center';
 let number=0;
 const scale=depth/15;
 for(const [i,slot] of bays.entries()){
   if(!slot)continue;
   const {pitch,label}=slot;
   const span=spanAt(bays,i,pitch,garage.side);
   const post=bay(span[0].v,slot.out);
   const strip=(a:number,b:number,low:number,high:number,color:number,textured=false)=>
     shell.add(span,a*scale,b*scale,low,high,color,{open:textured?'front':undefined});
   const col=number%8,row=Math.floor(number/8);
   print.fillStyle='#1a242c';print.fillRect(col*128,row*128,128,128);
   print.fillStyle='#ffffff';print.fillText(label,col*128+64,row*128+88);number++;
   const a=corner(span[0],-.12*scale,0),b=corner(span[1],-.12*scale,0);
   if(track.surface.withinReach(a,b))track.barriers.add(a,b,.12*scale,4.4);
   const left=corner(span[0],-2.25*scale,0),right=corner(span[1],-2.25*scale,0);
   const fraction=Math.min(1,1.27/left.distanceTo(right));
   for(const [u,t] of [[0,0],[0,1],[1,0],[1,0],[0,1],[1,1]]){
     const p=left.clone().lerp(right,.5+(u-.5)*fraction);
     positions.push(p.x,p.y+4.04+t*1.06,p.z);
     // Inset the UVs to keep the adjacent number out of oblique mip samples.
     uv.push((col+.04+.92*u)/8,1-(row+.96-.92*t)/rows);
   }
   strip(-.12,15,-2.5,0,0x72777a);
   strip(-.12,15,0,4.4,0x72777a,!!label);
   if(label)fronts.add(span,-.12*scale,0,4.4,false);
   post(-.17*scale,2.2,0,.38*scale,4.4,pitch*.05,roof);
   strip(-2.1,15,4.4,4.82,0xcdccc5);
   strip(-2.15,-2.1,4.49,4.67,split?0xbb2824:accent);
   // Keep the jamb and base inside the existing garage post envelope.
   strip(-.29,-.12,0,.22,0x404750);
   strip(-.43,-.12,4.12,4.4,0x25303b);
   strip(-2.05,-1.78,4.28,4.4,0x4b5255);
   post(-.31*scale,2.17,0,.13*scale,4.34,pitch*.022,steel);
   for(let floor=0;floor<2;floor++){
     const base=4.82+floor*3.25;
     strip(-.66,13.8,base,base+2.86,glass,true);
     fronts.add(span,-.66*scale,base,2.86,true);
     post(-.7*scale,base+1.43,0,.25*scale,2.86,pitch*.022,steel);
     strip(-.84,-.66,base+2.27,base+2.36,0x283843);
     strip(-2.10,-1.91,base+2.73,base+2.86,0x414e56);
     // Use interpolated cuts so the glazing bars follow the slope.
     for(let n=1;n<4;n++){
       const frame=bay(span[0].v.clone().lerp(span[1].v,n/4),slot.out);
       frame(-.73*scale,base+1.43,0,.14*scale,2.86,.085,0x26333d);
       frame(-2*scale,base+.33,0,.08*scale,.66,.085,steel);
     }
     strip(-2.15,15.55,base+2.86,base+3.25,roof);
     strip(-2.04,-1.96,base+.62,base+1.65,0x526978);
     strip(-2.055,-1.945,base+1.65,base+1.71,roof);
   }
   strip(-3.78,-3.42,11.15,11.32,0x586068);
   strip(-3.8,15.2,11.32,11.8,steel);
   strip(-3.97,-3.8,11.32,11.8,roof);
 }
 flush();
 const numbers=new T.BufferGeometry();
 numbers.setAttribute('position',new T.Float32BufferAttribute(positions,3));
 numbers.setAttribute('uv',new T.Float32BufferAttribute(uv,2));
 const numbersTexture=new T.CanvasTexture(atlas);numbersTexture.colorSpace=T.SRGBColorSpace;numbersTexture.anisotropy=4;
 group.add(new T.Mesh(numbers,new T.MeshBasicMaterial({map:numbersTexture,side:T.DoubleSide,polygonOffset:true,polygonOffsetUnits:-1})));
 if(split){
   // Endurance garages and the stepped control tower.
   const endurance:Bay[]=[];
   for(let s=522;s<853;s+=10){
     const v=track.point(s,-24),out=v.clone().sub(track.point(s)).setY(0).normalize();
     endurance.push({v,out});
   }
   for(let i=0;i<endurance.length;i++){
     const span=spanAt(endurance,i,10,-1);
     shell.add(span,0,14,-9,0,concrete);
     shell.add(span,0,14,0,4.3,concrete,{open:'front'});
     fronts.add(span,0,0,4.3,false);
     shell.add(span,0,14,4.3,5,concrete);
     shell.add(span,0,14,5,7.6,glass,{open:'front'});
     fronts.add(span,0,5,2.6,true);
     shell.add(span,-1,15,7.6,8.15,roof);
   }
   // Footbridge over the downhill straight, spanning the support paddock lane.
   const bridge=along(674,1,0);
   for(const x of [-22,26])bridge(x,3.1,0,.7,8,3.4,concrete);
   bridge(2,6.9,0,50,.6,3.6,steel);
   for(const z of [-1.7,1.7]){
     bridge(2,8.45,z,50,.13,.12,steel);
     for(let x=-23;x<=27;x+=2)bridge(x,7.8,z,.08,1.3,.08,steel);
   }
   const tower=along(-228,-1,37);
   tower(3,-2,0,11,30,16,concrete);
   for(let i=0;i<3;i++){
     tower(2,14+i*3,0,15,3,19,glass);
     tower(2,15.52+i*3,0,16,.36,20,roof);
   }
   tower(2,26,0,.12,10,.12,steel);
   flush();
 }
 group.add(fronts.mesh());
 if(stands.length)group.add(seats.mesh());
 const facades=backdropBuildings(track);
 if(facades)group.add(facades);
 // Sample both portals exactly. The underside, wall, fixtures and collision
 // segments share the same grade through bends and descents.
 function passage([start,end]:[number,number],pitLane:boolean){
   const step=pitLane?2:4,ceiling=pitLane?3.975:5.4,halfWall=pitLane?.18:.225;
   const path=(s:number)=>pitLane?pit.point(s):track.point(s);
   const cut=(s:number)=>{
     const f=path(s+1).sub(path(s-1));
     const width=pitLane?pit.halfWidth+.55:(track.width(s)+track.width(s,-1))/2+3;
     return {v:path(s),out:new T.Vector3(f.z,0,-f.x).normalize(),width,end:s===start||s===end};
   };
   let a=cut(start);
   for(let s=start;s<end;s+=step){
     const b=cut(Math.min(s+step,end));
     const deck=(p:typeof a)=>({...p,out:p.out.clone().multiplyScalar(p.width+halfWall)});
     shell.add([deck(a),deck(b)],-1,1,ceiling,ceiling+(pitLane?.45:.8),concrete);
     for(const side of [-1,1]){
       // From Portier to the chicane +out is driver left, towards the harbour.
       // The underground pit lane has solid walls on both sides.
       if(!pitLane&&side>0){
         if((s-start)%12===0)bay(a.v,a.out)(a.width,2.5,0,.6,5.8,.8,steel,0,true);
         continue;
       }
       const wall=(p:typeof a)=>({...p,v:corner(p,side*p.width,0)});
       const span:Span=[wall(a),wall(b)];
       shell.add(span,-halfWall,halfWall,-.4,ceiling,concrete,{open:'top'});
       const from=span[0].v,to=span[1].v;
       if(track.surface.withinReach(from,to))track.barriers.add(from,to,halfWall,ceiling);
     }
     if(!pitLane||(s-start)%6===0){
       const length=a.v.distanceTo(b.v),t=Math.min(.45,(pitLane?.175:1.6)/length);
       const lamp=(u:number)=>({v:a.v.clone().lerp(b.v,u),out:a.out.clone().lerp(b.out,u),end:true});
       const light:Span=[lamp(.5-t),lamp(.5+t)],half=pitLane?1:.13;
       for(const x of pitLane?[0]:[-3,3])shell.add(light,x-half,x+half,ceiling-.1,ceiling,0xffedbf,{open:'top'});
     }
     a=b;
   }
 }
 if(pitTunnel)passage(pitTunnel,true);
 if(tunnel)passage(tunnel,false);
 group.add(shell.mesh());
 const canvas=document.createElement('canvas');canvas.width=1024;canvas.height=96;
 const ctx=canvas.getContext('2d')!;
 ctx.fillStyle='#16222d';ctx.fillRect(0,0,1024,96);
 for(let i=0;i<3;i++){
   ctx.fillStyle=split?['#101112','#ffd035','#d52a26'][i]:'#'+kerbColors[i%kerbColors.length].toString(16).padStart(6,'0');ctx.beginPath();
   const x=27+i*22;ctx.moveTo(x,76);ctx.lineTo(x+24,20);ctx.lineTo(x+44,20);ctx.lineTo(x+20,76);ctx.fill();
 }
 ctx.fillStyle='#fff';ctx.font='italic 800 50px Arial, sans-serif';ctx.fillText(track.layout.name.toUpperCase(),131,67,865);
 const label=new T.CanvasTexture(canvas);label.colorSpace=T.SRGBColorSpace;
 const beams:T.BufferGeometry[]=[];
 const start=track.layout.grid.s+gantryLead;
 const stations=split?[start,1340,2135,3370,5640,6410]:[start,...track.layout.driving.splits];
 for(const s of stations){
   if(tunnel && s>=tunnel[0] && s<=tunnel[1])continue;
   const {position,out,yaw}=gantryFrame(track,s);
   const add=bay(position,out);
   const support=(side:number)=>{
     let offset=track.width(s,side)+2;
     while(offset<55 && [-1,0,1].some(delta=>track.surface.query(track.point(s+delta,offset*side))))offset+=1;
     return offset;
   };
   const left=split?0:support(1),right=split?0:support(-1);
   const width=split?(s===start?20:31):left+right;
   const centre=split?(s===start?1.3:0):(left-right)/2;
   for(const side of [-1,1])add(centre+side*width/2,2.25,0,.52,7.5,1.2,steel,0,true);
   // Print directly on the beam. Clamp the edge colour across the extra
   // span on wide bridges, retaining the original lettering proportions.
   const beam=new T.BoxGeometry(width+.6,2,1.2);
   const {uv,normal}=beam.attributes;
   for(let i=0;i<uv.count;i++){
     if(normal.getZ(i)>.5)uv.setX(i,.5+(uv.getX(i)-.5)*(width+.6)/Math.min(width-.3,21));
     else uv.setXY(i,0,0);
   }
   const centrePoint=position.clone().addScaledVector(out,centre);
   beam.rotateY(yaw+Math.PI).translate(centrePoint.x,centrePoint.y+7,centrePoint.z);
   beams.push(beam);
 }
 if(beams.length){
   const bridge=new T.Mesh(mergeGeometries(beams),new T.MeshBasicMaterial({map:label}));
   bridge.name='Gantry beams';bridge.userData.trackShadow=true;
   group.add(bridge);
 }
 flush();
 return group;
}
