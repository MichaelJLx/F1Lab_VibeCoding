import {SurfaceMaterial} from './SurfaceMaterial';
import * as T from 'three';
import type {CircuitTrack} from './CircuitTrack';

type Kind='corner'|'brake'|'aero'|'pit';
type Board={
 kind:Kind;station:number;label:string;width:number;height:number;
 base:T.Vector3;edge:T.Vector3;forward:T.Vector3;
};

// Place the whole board beyond the driving surface, including raised kerbs,
// adjacent pit lanes and other branches of a tight hairpin.
export function boardLocations(track:CircuitTrack){
 const boards:Board[]=[];
 const pit=track.pit;
 const divider=pit.dividerSegments(),nearest=new T.Vector3();
 function barrier(s:number,side:number){
   const walls=track.layout.trackside;
   const rows=(side>0?walls.left:walls.right).sections;
   const at=track.wrap(s);
   let i=1;
   while(i<rows.length-1&&rows[i][0]<at)i++;
   const a=rows[i-1],b=rows[i];
   return T.MathUtils.lerp(a[1],b[1],(at-a[0])/(b[0]-a[0]));
 }
 function place(kind:Kind,label:string,s:number,preferred=1){
   const inPit=kind==='pit';
   // Keep the Monaco limiter on its timing line, clear of the wall
   // around the inside of the entry. Scale both dimensions of the face.
   const narrow=track.id==='mc-1929' && inPit && s===pit.limitEntry;
   // Fit the T05 marker between the Les Combes kerb and raised bank.
   const cornerWidth=track.id==='be-1925' && label==='T05'?1.04:1.32;
   const normalWidth={brake:1.35,corner:cornerWidth,aero:1.6,pit:narrow?.78:1.02}[kind];
   const height=narrow?.76:inPit?.94:.78;
   const center=inPit?pit.point(s):track.point(s);
   const forward=(inPit?pit.point(s+1).sub(pit.point(s-1)):track.pose(s).forward).setY(0).normalize();
   const left=new T.Vector3(forward.z,0,-forward.x);
   if(inPit)preferred=track.point(s).sub(center).dot(left)>0?-1:1;
   for(const size of [1,.8,.64])for(const side of [preferred,-preferred]){
     const width=normalWidth*size;
     const available=inPit?5:barrier(s,side)-track.width(s,side);
     const lip=inPit?0:Math.max(...[-.4,0,.4].map(delta=>track.curbWidth(track.wrap(s+delta),side)));
     for(let gap=lip+(narrow?.14:.24);gap+width<Math.min(available-.16,7);gap+=.2){
       const edge=inPit?center.clone().addScaledVector(left,side*pit.halfWidth):track.roadEdge(s,side);
       const base=edge.clone().addScaledVector(left,side*(gap+width/2));
       if(boards.some(b=>b.base.distanceToSquared(base)<4))continue;
       if(divider.some(run=>run.closestPointToPoint(base,true,nearest).distanceTo(base)<width/2+.6))continue;
       // Footprint clearance alone can place a board behind a divider.
       // Check the cross-section and both sight lines into the speed zone.
       if(inPit){
         const rays=[center,pit.point(s-12),pit.point(s-22)].map(eye=>new T.Line3(eye,base));
         const point=new T.Vector3();
         if(divider.some(run=>run.closestPointToPoint(base,true,point).distanceTo(base)<8 &&
           rays.some(ray=>ray.closestPointToPoint(point,true,nearest).distanceTo(point)<.3)))continue;
       }
       let clear=true;
       for(const x of [-.5,0,.5])for(const z of [-.28,0,.28]){
         const p=base.clone().addScaledVector(left,width*x).addScaledVector(forward,z);
         const y=track.getSurfaceHeightAt(p);
         if(y!==undefined && Math.abs(y-base.y)<1.6)clear=false;
       }
       if(!clear)continue;
       // Facing streets split the available space at the central barrier.
       // Reserve the other half even when its pavement is a little lower.
       if(!inPit && track.layout.trackside.ground==='street'){
         const beyond=edge.clone().addScaledVector(left,side*(2*(gap+width)+.55));
         const opposite=track.surface.query(beyond,false);
         if(opposite?.material==='asphalt' && Math.abs(opposite.height-beyond.y)<2.5)continue;
       }
       boards.push({kind,station:inPit?s:track.wrap(s),label,width,height,base,edge,forward});
       return;
     }
   }
 }
 place('pit',String(pit.speedLimit),pit.limitEntry);
 place('pit','END',pit.limitExit);
 track.profile.turns.forEach((s,i)=>place('corner','T'+String(i+1).padStart(2,'0'),s,track.curvature(s)>0?-1:1));
 for(const entry of track.profile.brakeApproaches){
   const turn=track.profile.turns.find(s=>s>=entry)??track.profile.turns[0];
   const side=track.curvature(turn)>0?-1:1;
   for(const distance of [150,100,50])place('brake',String(distance),entry-distance,side);
 }
 // Match the fractional station used by the wing controller, including
 // zones that span the timing line. Touching zones need no change of mode.
 for(const {start,end} of track.profile.zones){
   if(!track.aeroZone(start-.001))place('aero','SLM ON',start);
   if(!track.aeroZone(end+.001))place('aero','SLM END',end);
 }
 return boards;
}

function boardFace({kind,label,width,height}:Board){
 const canvas=document.createElement('canvas');
 canvas.height=160;canvas.width=Math.round(160*width/height);
 const ctx=canvas.getContext('2d')!,w=canvas.width;
 const dark=kind==='aero'||kind==='corner';
 ctx.fillStyle=dark?'#171c20':'#fafaf6';ctx.fillRect(0,0,w,160);
 ctx.textAlign='center';ctx.textBaseline='middle';
 ctx.fillStyle=dark?'#fff':'#101215';
 if(kind==='pit'){
   ctx.strokeStyle=label==='END'?'#171c20':'#d92222';ctx.lineWidth=12;
   ctx.beginPath();ctx.arc(w/2,80,68,0,Math.PI*2);ctx.stroke();
   ctx.font=label==='END'?'bold 45px sans-serif':'bold 82px sans-serif';
 }else if(dark){
   ctx.fillStyle=label==='SLM END'?'#c4c8ca':'#ff9600';ctx.fillRect(0,0,10,160);
   ctx.fillStyle='#fafaf6';ctx.font=kind==='corner'?'bold 115px sans-serif':'bold 71px sans-serif';
 }else{
   ctx.strokeStyle='#141619';ctx.lineWidth=5;ctx.strokeRect(7,7,w-14,146);
   ctx.font='900 134px sans-serif';
 }
 ctx.fillText(label,w/2,85,w-32);
 const map=new T.CanvasTexture(canvas);map.colorSpace=T.SRGBColorSpace;
 map.anisotropy=4;
 return new SurfaceMaterial('board',{map,roughness:.57,envMapIntensity:.32});
}

export function addTrackBoards(track:CircuitTrack){
 const boards=boardLocations(track);
 const faces=new Map<string,SurfaceMaterial>(),plane=new T.PlaneGeometry(1,1);
 // The print is the front face, including after the sign folds. Omit
 // +Z from the foam, and point that opening down for the buried sills.
 const foam=new T.BoxGeometry(),normal=foam.getAttribute('normal');
 foam.setIndex(Array.from(foam.index!.array).filter(i=>normal.getZ(i)<.5));
 foam.clearGroups();
 const blocks=new T.InstancedMesh(foam,new SurfaceMaterial('foam',{roughness:.94}),2*boards.length);
 const transform=new T.Object3D();
 boards.forEach((board,i)=>{
   const {base,forward,width,height,label,kind}=board;
   const yaw=Math.atan2(-forward.x,-forward.z);
   transform.rotation.set(Math.PI/2,yaw,0,'YXZ');
   // Keep the sill under the sign. Extending it to the asphalt crosses
   // raised kerbs and produces a floating ledge over a sloping verge.
   transform.position.copy(base);transform.position.y-=.35;
   transform.scale.set(width+.08,.5,.68);
   transform.updateMatrix();blocks.setMatrixAt(i*2,transform.matrix);blocks.setColorAt(i*2,new T.Color(0x505351));
   transform.rotation.x=0;
   transform.position.copy(base);transform.position.y+=height/2-.02;
   transform.scale.set(width,height,.36);
   transform.updateMatrix();blocks.setMatrixAt(i*2+1,transform.matrix);
   blocks.setColorAt(i*2+1,new T.Color(kind==='brake'||kind==='pit'?0xdedfdc:0x24282a));
   const key=kind+label;
   if(!faces.has(key))faces.set(key,boardFace(board));
   const face=new T.Mesh(plane,faces.get(key));
   face.name=kind+' '+label;
   face.position.copy(transform.position).addScaledVector(forward,-.18);
   face.quaternion.copy(transform.quaternion);face.scale.set(width,height,1);
   track.signs.add(face);
   const across=new T.Vector3(forward.z,0,-forward.x).multiplyScalar(width/2);
   const a=base.clone().sub(across),b=base.clone().add(across);
   if(track.surface.withinReach(a,b)){
     const body=transform.matrix.clone(),origin=face.position.clone(),rotation=face.quaternion.clone();
     track.barriers.add(a,b,.18,height,standing=>{
       face.quaternion.copy(rotation);face.position.copy(origin);
       if(standing)blocks.setMatrixAt(i*2+1,body);
       else{
         face.rotateX(-Math.PI/2);
         face.position.copy(base).addScaledVector(forward,height/2);
         face.position.y+=.015;
         const flat=new T.Matrix4().compose(face.position,face.quaternion,new T.Vector3(width,height,.05));
         blocks.setMatrixAt(i*2+1,flat);
         face.position.y+=.025;
       }
       blocks.instanceMatrix.needsUpdate=true;
     });
   }
 });
 track.signs.add(blocks);
}
