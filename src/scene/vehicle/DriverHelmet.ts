import * as T from 'three';
import {mergeGeometries} from 'three/addons/utils/BufferGeometryUtils.js';

// Shell sections in mm from eye level. The chin projects forward, while
// the rolled lower rim rises at the rear to clear the collar in extension.
// height, lateral radius, longitudinal radius, longitudinal offset, atlas row
type Ring=[number,number,number,number,number];
const cap:Ring[]=[
 [125,0,0,-12,0],[124,22,27,-12,0],[120,45,56,-12,0],[112,67,83,-11,0],
 [99,86,104,-10,0],[85,99,118,-8,0],[69,108,128,-6,0]
];
const shell:Ring[]=[
 cap[cap.length-1],[55,115,138,-4,40],[42,119,145,-2,77],[38,120,148,0,92],
 [34,120,144,0,102],[19,122,146,1,150],[-5,123,148,2,211],
 [-30,122,148,4,274],[-39,121,148,6,302],[-43,121,151,8,310],
 [-49,120,151,9,323],[-54,119,147,11,338],[-79,113,146,16,385],
 [-104,108,140,24,433],[-112,106,142,27,447],[-116,105,142,28,454],
 [-118,103,136,28,464],[-126,101,128,27,480],[-130,99,124,28,490],
 [-132,97,120,29,505],[-126,70,83,25,509],[-124,0,0,20,509]
];
const visor:Ring[]=[
 [38,121,146,1,526],[36,123,149,2,543],[25,125,152,2,615],
 [10,127,153,3,697],[-10,128,155,3,813],[-28,126,154,5,925],
 [-36,125,153,6,966],[-40,121,151,6,996]
];

// Project the dome and its aero lip in the same plane down to the visor
// gasket. Leave a gutter on all four sides of the crown atlas island.
function crownUV(uv:number[],x:number,z:number){
 uv.push((256+2.04*x)/2048,1-(768-1.54*(z+4))/1024);
}

function surface(rows:Ring[],part:'cap'|'shell'|'visor'){
 const shield=part==='visor',sides=shield?40:64,arc=shield?1.59:Math.PI;
 const positions=[],uv:number[]=[],index=[];
 for(const [i,[height,rx,rz,offset,v]] of rows.entries()){
   for(let j=0;j<=sides;j++){
     const t=j/sides,a=(2*t-1)*arc,front=Math.cos(a);
     // Flatten the front of the chin bar and tuck in its cheeks.
     const chin=part==='shell'?T.MathUtils.smoothstep(-height,40,108)*Math.max(0,front):0;
     const x=rx*Math.sin(a)*(1-.067*chin),z=offset+rz*front+9*chin*(1-front*front);
     const y=shield?height*(1-.56*t**8-.56*(1-t)**8)-8*(1-front):
       height+Math.max(-height-45,0)*.29*(1-front);
     positions.push(x*.001,y*.001,z*.001);
     if(part==='cap')crownUV(uv,x,z);
     else if(shield)uv.push((525+t*980)/2048,1-v/1024);
     else uv.push(t,1-(3+v)/1024);
     if(i&&j){
       const k=i*(sides+1)+j;
       index.push(k-sides-2,k-1,k,k-sides-2,k,k-sides-1);
     }
   }
 }
 const mesh=new T.BufferGeometry();
 mesh.setAttribute('position',new T.Float32BufferAttribute(positions,3));
 mesh.setAttribute('uv',new T.Float32BufferAttribute(uv,2));mesh.setIndex(index);mesh.computeVertexNormals();
 // Merge the normals on either side of the UV cut.
 if(!shield){
   const n=mesh.getAttribute('normal'),v=new T.Vector3(),end=new T.Vector3();
   for(let i=0;i<rows.length;i++){
     const k=i*(sides+1);
     v.fromBufferAttribute(n,k).add(end.fromBufferAttribute(n,k+sides)).normalize();
     for(const j of [k,k+sides])n.setXYZ(j,v.x,v.y,v.z);
     if(rows[i][1]===0)for(let j=0;j<=sides;j++)n.setXYZ(k+j,0,i?-1:1,0);
   }
 }
 return mesh;
}

// Rear deflector with a shallow upturned lip. Fade the chord into the
// shell at both ends so a turned head still clears the side pads.
function spoiler(){
 const positions=[],uv:number[]=[],index=[];
 const sections=[[99,-102],[89,-132],[78,-151],[79,-157],[73,-155],[65,-127]] as const;
 for(const [i,[height,z]] of sections.entries()){
   for(let j=0;j<=32;j++){
     const t=j/16-1;
     positions.push(-.091*t,.001*(height-t*t*20),.001*(z+t*t*52));
     crownUV(uv,-91*t,z+t*t*52);
     if(i&&j){
       const k=i*33+j;
       index.push(k-34,k-1,k,k-34,k,k-33);
     }
   }
 }
 const g=new T.BufferGeometry();
 g.setAttribute('position',new T.Float32BufferAttribute(positions,3));
 g.setAttribute('uv',new T.Float32BufferAttribute(uv,2));
 g.setIndex(index);g.computeVertexNormals();
 return g;
}

export function driverHelmet(map:T.Texture){
 const helmet=new T.Group();helmet.name='driver-helmet';
 const brow=shell.findIndex(row=>row[0]===visor[0][0]);
 const crown=surface([...cap,...shell.slice(1,brow+1)],'cap'),body=surface(shell.slice(brow),'shell');
 // Match normals across the separate atlas islands. Integrate the fittings
 // in the same two batches so head movement adds no per-frame work.
 const top=crown.attributes.normal,belt=body.attributes.normal,v=new T.Vector3(),w=new T.Vector3();
 for(let j=0;j<=64;j++){
   const i=top.count-65+j;
   v.fromBufferAttribute(top,i).add(w.fromBufferAttribute(belt,j)).normalize();
   top.setXYZ(i,v.x,v.y,v.z);belt.setXYZ(j,v.x,v.y,v.z);
 }
 const parts=[crown,body,spoiler()];
 for(const side of [-1,1]){
   for(const [radius,x,u] of [[.011,.127,.69],[.006,.129,.5],[.003,.130,.69]]){
     const pin=new T.CylinderGeometry(radius,radius,.002,16);
     pin.rotateZ(Math.PI/2);pin.translate(x*side,-.006,.027);
     for(let i=0;i<pin.attributes.uv.count;i++)pin.attributes.uv.setXY(i,u,u===.5?.98:.517);
     parts.push(pin);
   }
 }
 const paint=new T.Mesh(mergeGeometries(parts),new T.MeshStandardMaterial({map,roughness:.235,metalness:.12}));
 const glass=new T.Mesh(surface(visor,'visor'),new T.MeshStandardMaterial({map,roughness:.075,metalness:.46}));
 paint.receiveShadow=glass.receiveShadow=true;
 helmet.add(paint,glass);
 return helmet;
}
