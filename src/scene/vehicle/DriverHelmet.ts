import * as T from 'three';
import {mergeGeometries} from 'three/addons/utils/BufferGeometryUtils.js';

// Shell sections in mm from eye level. The chin projects forward, while
// the rolled lower rim rises at the rear to clear the collar in extension.
// height, lateral radius, longitudinal radius, longitudinal offset, atlas row
type Ring=[number,number,number,number,number];
const cap:Ring[]=[
 [129,0,0,-10,0],[128,22,25,-10,0],[123,44,51,-10,0],[114,66,76,-9,0],
 [101,84,98,-8,0],[85,98,115,-6,0],[69,108,128,-4,0]
];
const shell:Ring[]=[
 cap[cap.length-1],[55,115,137,-2,40],[39,120,143,0,95],[19,123,147,1,150],
 [-5,124,149,2,211],[-32,123,149,4,274],[-51,121,147,6,306],
 [-76,115,141,13,366],[-105,108,135,21,429],[-124,104,129,26,474],
 [-132,100,124,29,490],[-136,98,120,30,505],[-128,70,83,25,509],[-124,0,0,20,509]
];
const visor:Ring[]=[
 [47,119,142,1,526],[43,123,147,2,543],[31,126,151,2,615],
 [11,128,153,3,697],[-12,129,154,3,813],[-32,127,153,4,925],
 [-39,126,151,5,966],[-43,122,148,5,996]
];

function surface(rows:Ring[],part:'cap'|'shell'|'visor'){
 const shield=part==='visor',sides=shield?40:64,arc=shield?1.59:Math.PI;
 const positions=[],uv=[],index=[];
 for(const [i,[height,rx,rz,offset,v]] of rows.entries()){
   for(let j=0;j<=sides;j++){
     const t=j/sides,a=(2*t-1)*arc,front=Math.cos(a);
     const x=rx*Math.sin(a),z=offset+rz*front;
     const y=shield?height*(1-.56*t**8-.56*(1-t)**8)-8*(1-front):
       height+Math.max(-height-45,0)*.29*(1-front);
     positions.push(x*.001,y*.001,z*.001);
     if(part==='cap')uv.push((256+2.32*x)/2048,1-(768-1.97*(z+4))/1024);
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

export function driverHelmet(map:T.Texture){
 const helmet=new T.Group();helmet.name='driver-helmet';
 const crown=surface(cap,'cap'),body=surface(shell,'shell');
 const paint=new T.Mesh(mergeGeometries([crown,body]),new T.MeshStandardMaterial({map,roughness:.29,metalness:.08}));
 const glass=new T.Mesh(surface(visor,'visor'),new T.MeshStandardMaterial({map,roughness:.10,metalness:.7}));
 paint.receiveShadow=glass.receiveShadow=true;
 helmet.add(paint,glass);
 return helmet;
}
