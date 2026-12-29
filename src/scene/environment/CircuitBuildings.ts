import {Grandstands} from './Grandstands';
import {backdropBuildings,ServiceFronts} from './Facades';
import {gantryLead} from './StartGantry';
import * as T from 'three';
import type {CircuitTrack} from '../../tracks/CircuitTrack';

const steel=0x39444d,roof=0xe1e4dd,glass=0x385362,concrete=0x989a96;
type Piece={matrix:T.Matrix4;color:number};

// Each group uses a single instanced box mesh. Local +X goes away from the
// circuit, Z runs along the facade. Build short bays on the local grade.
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
 const seats=new Grandstands();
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
   seats.add(bays,rows,covered);
   for(const [i,slot] of bays.entries()){
     if(!slot || (!bays[i-1] && !bays[i+1]))continue;
     const {v,out}=slot;
     const add=bay(v,out);
     add(depth/2,-5,0,depth,14.4,8.18,concrete);
     add(depth*.75,2.05+height*.23,0,depth*.5,height*.49,8.12,steel);
     add(depth/2,1.73+height/2,0,depth*1.105,.64,8.15,0x454f58,Math.atan2(height,depth));
     for(const h of [2.5,3.25])add(-.03,h,0,.06,.07,8.1,steel);
     add(0,2.7,3.8,.08,1.2,.08,steel);
     add(depth,1+height*.5,0,.26,height+3,8.1,0x565c5d);
     if(!covered)continue;
     const top=height+6.8;
     add(depth-.18,(top-1)/2,3.65,.36,top+1,.4,steel);
     // Brace the cantilever to the front of the seating bank.
     add(depth*.34,(top+2+height*.34)/2,3.65,.18,top-1-height*.34,.2,steel);
     add(depth*.42,top+.25,0,depth+4,.38,8.2,roof,-.08);
     add(depth*.42,top-.1,3.65,depth+4,.52,.26,steel,-.08);
     add(depth*.69,top-1.85,3.65,depth*.70,.24,.23,steel,-.47);
     add(-depth*.08-2,top+.95,0,.18,.86,8.2,0x1c2932);
     add(-depth*.08-2.1,top+.66,0,.04,.1,8.2,0xd03429);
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
 const bays:{v:T.Vector3;out:T.Vector3;pitch:number;label:string}[]=[];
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
     if(clearBay(v,out,depth,pitch/2+.4))bays.push({v,out,pitch,label});
   }
 }
 const rows=Math.max(1,Math.ceil(bays.length/8));
 const atlas=document.createElement('canvas');atlas.width=1024;atlas.height=128*rows;
 const print=atlas.getContext('2d')!;
 const positions:number[]=[],uv:number[]=[];
 print.font='italic 800 65px Arial, sans-serif';print.textAlign='center';
 let number=0;
 for(const {v,out,pitch,label} of bays){
   const part=bay(v,out);
   const add=(x:number,y:number,z:number,w:number,h:number,l:number,color:number)=>
     part(x*depth/15,y,z*pitch/7,w*depth/15,h,l*pitch/7,color);
   const col=number%8,row=Math.floor(number/8);
   print.fillStyle='#1a242c';print.fillRect(col*128,row*128,128,128);
   print.fillStyle='#ffffff';print.fillText(label,col*128+64,row*128+88);number++;
   const tangent=new T.Vector3(-out.z,0,out.x);
   const front=v.clone().addScaledVector(out,-.12*depth/15);
   const a=front.clone().addScaledVector(tangent,-pitch/2),b=front.clone().addScaledVector(tangent,pitch/2);
   if(track.surface.withinReach(a,b))track.barriers.add(a,b,.12*depth/15,4.4);
   for(const [a,b] of [[0,0],[0,1],[1,0],[1,0],[0,1],[1,1]]){
     const corner=v.clone().addScaledVector(out,-2.17*depth/15).addScaledVector(tangent,(a-.5)*1.27);
     positions.push(corner.x,corner.y+4.04+b*1.06,corner.z);uv.push((col+a)/8,1-(row+1-b)/rows);
   }
   add(7.5,3,0,15,11,7.2,0x72777a);
   if(label){
     fronts.add(v,out,-.12*depth/15,pitch*.94,0,4.42,false);
   }
   add(-.17,2.28,-3.31,.38,4.6,.37,roof);
   add(-.9,4.6,0,2.4,.42,7.2,0xcdccc5);
   add(-2.12,4.58,0,.06,.18,7.2,split?0xbb2824:accent);
   for(let i=0;i<2;i++){
     const y=6.45+i*3.25;
     add(6.6,y,0,14.4,3.25,7.1,glass);
     fronts.add(v,out,-.66*depth/15,pitch,y-1.55,3,true);
     add(-.7,y,-3.43,.25,2.9,.16,steel);
     add(6.7,y+1.47,0,17.7,.39,7.18,roof);
     add(-2,y-.49,0,.08,1.03,7.18,0x526978);
     add(-2,y+.04,0,.11,.06,7.18,roof);
   }
   add(5.7,11.65,0,19,.48,7.2,steel);
   add(-3.85,11.69,0,.17,.49,7.2,roof);

 }
 flush();
 const numbers=new T.BufferGeometry();
 numbers.setAttribute('position',new T.Float32BufferAttribute(positions,3));
 numbers.setAttribute('uv',new T.Float32BufferAttribute(uv,2));
 const numbersTexture=new T.CanvasTexture(atlas);numbersTexture.colorSpace=T.SRGBColorSpace;
 group.add(new T.Mesh(numbers,new T.MeshBasicMaterial({map:numbersTexture,side:T.DoubleSide})));
 if(split){
   // Endurance garages and the stepped control tower.
   for(let s=522;s<853;s+=10){
     const add=along(s,-1,24);
     add(7,-2,0,14,14,10.2,concrete);
     const origin=track.point(s,-24),out=origin.clone().sub(track.point(s)).setY(0).normalize();
     fronts.add(origin,out,-.14,9.45,0,4.3,false);
     fronts.add(origin,out,-.14,9.9,5,2.6,true);
     add(7,6.3,0,14,2.6,10.2,glass);
     add(7,7.8,0,16,.55,10.3,roof);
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
 if(pitTunnel){
   // Follow both the horizontal curve and the descent to the underpass.
   const x=pit.halfWidth+.55;
   for(let s=pitTunnel[0];s<pitTunnel[1];s+=2){
     const a=pit.point(s),b=pit.point(s+2),f=b.clone().sub(a);
     const add=bay(a.lerp(b,.5),new T.Vector3(f.z,0,-f.x).normalize());
     const span=f.length()+.55;
     add(0,4.2,0,x*2+.4,.45,span,concrete);
     for(const side of [-1,1])add(side*x,1.9,0,.36,4.5,span,concrete,0,true);
     if((s-pitTunnel[0])%6===0)add(0,3.94,0,2,.1,.35,0xffedbf);
   }
   flush();
 }
 if(tunnel){
   for(let s=tunnel[0];s<tunnel[1];s+=4){
     const add=along(s,1,0),width=track.width(s)+track.width(s,-1)+6;
     add(0,5.8,0,width,.8,4.7,concrete);
     add(width/2,2.6,0,.45,6,4.8,concrete,0,true);
     if((s-tunnel[0])%12===0)add(-width/2,2.6,0,.6,6,.8,steel,0,true);
     for(const side of [-1,1])add(side*3,5.35,0,.26,.1,3.2,0xffedbf);
   }
   flush();
 }
 const canvas=document.createElement('canvas');canvas.width=1024;canvas.height=96;
 const ctx=canvas.getContext('2d')!;
 ctx.fillStyle='#16222d';ctx.fillRect(0,0,1024,96);
 for(let i=0;i<3;i++){
   ctx.fillStyle=split?['#101112','#ffd035','#d52a26'][i]:'#'+kerbColors[i%kerbColors.length].toString(16).padStart(6,'0');ctx.beginPath();
   const x=27+i*22;ctx.moveTo(x,76);ctx.lineTo(x+24,20);ctx.lineTo(x+44,20);ctx.lineTo(x+20,76);ctx.fill();
 }
 ctx.fillStyle='#fff';ctx.font='italic 800 50px Arial, sans-serif';ctx.fillText(track.layout.name.toUpperCase(),131,67,865);
 const label=new T.CanvasTexture(canvas);label.colorSpace=T.SRGBColorSpace;
 const face=new T.MeshBasicMaterial({map:label});
 const start=track.layout.grid.s+gantryLead;
 const stations=split?[start,1340,2135,3370,5640,6410]:[start,...track.layout.driving.splits];
 for(const s of stations){
   if(tunnel && s>=tunnel[0] && s<=tunnel[1])continue;
   const add=along(s,1,0);
   const support=(side:number)=>{
     let offset=track.width(s,side)+2;
     while(offset<55 && [-1,0,1].some(delta=>track.surface.query(track.point(s+delta,offset*side))))offset+=1;
     return offset;
   };
   const left=split?0:support(1),right=split?0:support(-1);
   const width=split?(s===start?20:31):left+right;
   const centre=split?(s===start?1.3:0):(left-right)/2;
   for(const side of [-1,1])add(centre+side*width/2,3,0,.52,9,1.2,steel,0,true);
   add(centre,7,0,width+.6,2,1.2,steel);
   const sign=new T.Mesh(new T.PlaneGeometry(Math.min(width-.3,21),1.96),face);
   const f=track.pose(s).forward;
   sign.position.copy(track.point(s,centre)).addScaledVector(f,-.63);sign.position.y=track.point(s).y+7;
   sign.rotation.y=Math.atan2(-f.x,-f.z);group.add(sign);
 }
 flush();
 return group;
}
