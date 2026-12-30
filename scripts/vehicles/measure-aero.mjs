// Project the same opaque RB22 triangles used by the renderer. Counting each
// covered cell once avoids counting both tyres or both skins of an aerofoil.
import {NodeIO} from '@gltf-transform/core';
import {ALL_EXTENSIONS} from '@gltf-transform/extensions';
import {Matrix4,Vector3} from 'three';
import {readFile,writeFile} from 'node:fs/promises';

const file='public/vehicles/rb22/model.glb';
const doc=await new NodeIO().registerExtensions(ALL_EXTENSIONS).read(file);
const cells=400; // 2.5 mm cells, all dimensions in m
function projection(u,v,extentU,extentV,filter=()=>true){
 const width=extentU*cells,height=extentV*cells,mask=new Uint8Array(width*height);
 const originU=width/2,originV=v==='y'?cells*.1:height/2;
 for(const node of doc.getRoot().listNodes()){
   if(!node.getMesh()||!filter(node.getName()))continue;
   const transform=new Matrix4().fromArray(node.getWorldMatrix()),p=new Vector3();
   for(const primitive of node.getMesh().listPrimitives()){
     if(primitive.getMaterial()?.getAlphaMode()==='BLEND')continue;
     const xyz=primitive.getAttribute('POSITION'),indices=primitive.getIndices().getArray();
     const x=new Float64Array(xyz.getCount()),y=new Float64Array(x.length);
     for(let i=0;i<x.length;i++){
       p.fromArray(xyz.getElement(i,[])).applyMatrix4(transform);
       x[i]=originU+p[u]*cells;y[i]=originV+p[v]*cells;
       if(x[i]<0||x[i]>=width||y[i]<0||y[i]>=height)throw Error('Projection outside grid');
     }
     for(let i=0;i<indices.length;i+=3){
       const a=indices[i],b=indices[i+1],c=indices[i+2];
       const bx=x[b]-x[a],by=y[b]-y[a],cx=x[c]-x[a],cy=y[c]-y[a],det=bx*cy-by*cx;
       if(Math.abs(det)<1e-8)continue;
       const x0=Math.floor(Math.min(x[a],x[b],x[c])),x1=Math.max(x[a],x[b],x[c]);
       const y0=Math.floor(Math.min(y[a],y[b],y[c])),y1=Math.max(y[a],y[b],y[c]);
       for(let j=y0;j<y1;j++)for(let k=x0;k<x1;k++){
         const dx=k+.5-x[a],dy=j+.5-y[a],s=(dx*cy-dy*cx)/det,t=(bx*dy-by*dx)/det;
         if(s>=0&&t>=0&&s+t<=1)mask[j*width+k]=1;
       }
     }
   }
 }
 let n=0,sumU=0,sumV=0,squareU=0;
 for(let i=0;i<mask.length;i++)if(mask[i]){
   const x=(i%width+.5-originU)/cells;
   sumU+=x;sumV+=(Math.floor(i/width)+.5-originV)/cells;
   squareU+=x*x;n++;
 }
 if(!n)throw Error('Missing projected geometry');
 const round=x=>+x.toFixed(5);
 return {area:round(n/cells**2),[u]:round(sumU/n),[v]:round(sumV/n),rms:round(Math.sqrt(squareU/n))};
}
const front=projection('x','y',2.4,1.6),side=projection('z','y',6,1.6);
const floor=projection('x','z',2.4,6,name=>name==='floor');
const result={source:file,cellMetres:1/cells,frontArea:front.area,sideArea:side.area,
 sideCentreZ:side.z,sideCentreHeight:side.y,floorRmsHalfWidth:floor.rms};
const output='vehicles/rb22/rig/aero-projections.json';
const json=JSON.stringify(result,null,2)+'\n';
if(process.argv.includes('--check')){
 if(await readFile(output,'utf8')!==json)throw Error('RB22 aero geometry changed');
}else await writeFile(output,json);
console.log(result);
