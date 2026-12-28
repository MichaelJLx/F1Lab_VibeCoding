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
 function flush(){
   const mesh=new T.InstancedMesh(box,material,pieces.length);
   pieces.forEach(({matrix,color},i)=>{mesh.setMatrixAt(i,matrix);mesh.setColorAt(i,new T.Color(color));});
   mesh.computeBoundingSphere();group.add(mesh);pieces.length=0;
 }
 function bay(origin:T.Vector3,out:T.Vector3){
   const frame=new T.Matrix4().makeRotationY(Math.atan2(-out.z,out.x)).setPosition(origin);
   return (x:number,y:number,z:number,w:number,h:number,l:number,color:number,angle=0)=>{
     const matrix=new T.Matrix4().makeRotationZ(angle).scale(new T.Vector3(w,h,l)).setPosition(x,y,z);
     pieces.push({matrix:frame.clone().multiply(matrix),color});
   };
 }
 function along(s:number,side:number,offset:number){
   const v=track.point(s),out=track.point(s,side).sub(v).normalize();
   return bay(v.addScaledVector(out,offset),out);
 }
 function stand(start:number,end:number,side:number,offset:number,covered:boolean,rows:number){
   const depth=rows*.79,height=rows*.4;
   for(let s=start;s<end;s+=8){
     const add=along(s,side,offset);
     add(depth/2,.25,0,depth,4,8.15,concrete);
     add(depth/2,2.1+height/2,0,depth*1.1,.65,8.15,0x505963,.46);
     for(let i=0;i<rows;i++){
       const x=i*.79+.38,y=i*.40+2.35;
       add(x,y,0,.82,.21,8.12,concrete);
       add(x+.15,y+.24,0,.36,.35,7.2,i%5===4?0x567783:0x344e60);
     }
     for(const h of [2.5,3.25])add(-.03,h,0,.06,.07,8.1,steel);
     add(0,2.7,3.8,.08,1.2,.08,steel);
     add(depth,1+height*.5,0,.26,height+3,8.1,0x565c5d);
     if(!covered)continue;
     const top=height+6.8;
     add(depth-.18,(top-1)/2,3.65,.36,top+1,.4,steel);
     add(depth*.42,top+.25,0,depth+4,.38,8.2,roof,-.08);
     add(depth*.42,top-.1,3.65,depth+4,.52,.26,steel,-.08);
     add(depth*.69,top-1.85,3.65,depth*.70,.24,.23,steel,-.47);
     add(-depth*.08-2,top+.95,0,.18,.86,8.2,0x1c2932);
     add(-depth*.08-2.1,top+.66,0,.04,.1,8.2,0xd03429);
   }
   flush();
 }
 // Start / La Source, endurance straight, Raidillon, Combes, Bruxelles,
 // Pouhon and the Bus Stop. Leave the pit exit and run-off corridors free.
 stand(-214,96,1,15,true,20);
 // End the straight grandstand before the outside gravel bed widens.
 stand(101,155,1,15,true,13);
 stand(300,419,1,19,false,10);
 stand(542,802,1,18,true,18);
 stand(1005,1096,1,49,true,19);
 stand(2178,2258,1,51,false,10);
 stand(2830,2894,1,54,false,11);
 stand(3540,3670,-1,59,false,12);
 stand(6670,6744,1,21,true,12);
 const pit=track.pit;
 // Single atlas and draw call for the numbered garage headers.
 const atlas=document.createElement('canvas');atlas.width=atlas.height=1024;
 const print=atlas.getContext('2d')!;
 const positions:number[]=[],uv:number[]=[];
 print.font='italic 800 65px Arial, sans-serif';print.textAlign='center';
 let number=0;
 for(let s=-270;s<132;s+=7){
   const v=pit.point(s),forward=pit.point(s+1).sub(pit.point(s-1));
   const out=new T.Vector3(-forward.z,0,forward.x).normalize();
   const add=bay(v.addScaledVector(out,8.6),out);
   const col=number%8,row=Math.floor(number/8);
   print.fillStyle='#1a242c';print.fillRect(col*128,row*128,128,128);
   print.fillStyle='#ffffff';print.fillText(String(++number).padStart(2,'0'),col*128+64,row*128+88);
   const tangent=new T.Vector3(out.z,0,-out.x);
   for(const [a,b] of [[0,0],[0,1],[1,0],[1,0],[0,1],[1,1]]){
     const corner=v.clone().addScaledVector(out,6.35).addScaledVector(tangent,(a-.5)*1.27);
     positions.push(corner.x,corner.y+4.04+b*1.06,corner.z);uv.push((col+a)/8,1-(row+1-b)/8);
   }
   add(7.5,3,0,15,11,7.2,0x72777a);
   add(-.07,2,0,.2,4.4,6.5,0x182027);
   for(let i=0;i<8;i++)add(-.19,.31+i*.46,0,.08,.38,6.24,0x42494d);
   add(-.17,2.28,-3.31,.38,4.6,.37,roof);
   add(-.9,4.6,0,2.4,.42,7.2,0xcdccc5);
   add(-2.12,4.58,0,.06,.18,7.2,0xbb2824);
   for(let i=0;i<2;i++){
     const y=6.45+i*3.25;
     add(6.6,y,0,14.4,3.25,7.1,glass);
     add(-.7,y,0,.25,2.9,.1,0x8ca2ac);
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
 // Endurance garages and the stepped control tower.
 for(let s=550;s<792;s+=10){
   const add=along(s,-1,22);
   add(7,1,0,14,8,10.2,concrete);
   add(-.1,2,0,.22,3.9,9.4,steel);
   add(7,6.3,0,14,2.6,10.2,glass);
   add(7,7.8,0,16,.55,10.3,roof);
 }
 const tower=along(-228,-1,37);
 tower(3,5,0,11,16,16,concrete);
 for(let i=0;i<3;i++){
   tower(2,14+i*3,0,15,3,19,glass);
   tower(2,15.52+i*3,0,16,.36,20,roof);
 }
 tower(2,26,0,.12,10,.12,steel);
 flush();
 const canvas=document.createElement('canvas');canvas.width=1024;canvas.height=96;
 const ctx=canvas.getContext('2d')!;
 ctx.fillStyle='#16222d';ctx.fillRect(0,0,1024,96);
 for(let i=0;i<3;i++){
   ctx.fillStyle=['#101112','#ffd035','#d52a26'][i];ctx.beginPath();
   const x=27+i*22;ctx.moveTo(x,76);ctx.lineTo(x+24,20);ctx.lineTo(x+44,20);ctx.lineTo(x+20,76);ctx.fill();
 }
 ctx.fillStyle='#fff';ctx.font='italic 800 50px Arial, sans-serif';ctx.fillText('CIRCUIT DE SPA-FRANCORCHAMPS',131,67,865);
 const label=new T.CanvasTexture(canvas);label.colorSpace=T.SRGBColorSpace;
 const face=new T.MeshBasicMaterial({map:label});
 const start=track.layout.grid.s+gantryLead;
 for(const s of [start,1340,2135,3370,5640,6410]){
   const add=along(s,1,0);
   const width=s===start?20:31;
   const centre=s===start?1.3:0;
   for(const side of [-1,1])add(centre+side*width/2,3,0,.52,9,1.2,steel);
   add(centre,7,0,width+.6,2,1.2,steel);
   const sign=new T.Mesh(new T.PlaneGeometry(s===start?19.7:21,1.96),face);
   const f=track.pose(s).forward;
   sign.position.copy(track.point(s,centre)).addScaledVector(f,-.63);sign.position.y=track.point(s).y+7;
   sign.rotation.y=Math.atan2(-f.x,-f.z);group.add(sign);
 }
 flush();
 return group;
}
