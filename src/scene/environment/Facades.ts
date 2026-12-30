import * as T from 'three';
import {corner,type Span} from './BuildingStrip';
import {SurfaceMaterial} from '../../tracks/SurfaceMaterial';
import type {CircuitTrack} from '../../tracks/CircuitTrack';

// Four reusable facade crops. Keep the light and the balcony shadows in
// the texture so an entire neighbourhood costs one unlit draw call.
function facadeAtlas(){
 const image=document.createElement('canvas');image.width=1024;image.height=1024;
 const ctx=image.getContext('2d')!;
 const paint=(x:number,y:number,w:number,h:number,fill:string)=>{
   ctx.fillStyle=fill;ctx.fillRect(x,y,w,h);
 };
 let seed=413;
 const random=()=>((seed=Math.imul(seed,1664525)+1013904223|0)>>>0)/4294967296;
 const glass=['#536b79','#547384','#7995a2','#344c5c','#6d8892','#a1b3b8'];
 for(let block=0;block<4;block++){
   const x=block*256;
   const base=['#dfd6c4','#dbc0a3','#b8c3c5','#728592'][block];
   const trim=['#f2ece1','#f8ecd9','#dce0dc','#9ba7ac'][block];
   const balcony=block<2;
   for(let row=0;row<32;row++){
     const y=row*32;
     paint(x,y,256,32,base);
     for(let i=0;i<8;i++){
       const left=x+i*32+(balcony?5:1);
       const w=balcony?22:30;
       paint(left-1,y+4,w+2,23,'#485460');
       paint(left,y+5,w,21,glass[Math.floor(random()*glass.length)]);
       paint(left,y+5,w,4,'rgba(18,30,44,.23)');
       paint(left+w/2,y+5,1,21,trim);
       if(balcony && random()<.22)paint(left,y+5,w,6+Math.floor(random()*10),'#e5e1d5');
       if(!balcony)paint(left,y+9,w,1,'#b6c3c9');
     }
     paint(x,y,256,3,'rgba(22,32,46,.32)');
     if(balcony){
       paint(x,y+21,256,8,'rgba(83,101,109,.64)');
       paint(x,y+20,256,1,trim);
       for(let col=0;col<256;col+=8)paint(x+col,y+21,1,8,trim);
       for(let col=0;col<256;col+=64)paint(x+col,y,3,30,base);
     }
     paint(x,y+28,256,2,'#65737a');
     paint(x,y+30,256,2,trim);
   }
   paint(x,0,256,6,trim);
   paint(x,6,256,2,'#6a7780');
 }
 const map=new T.CanvasTexture(image);
 map.colorSpace=T.SRGBColorSpace;map.anisotropy=4;
 return map;
}

export function backdropBuildings(track:CircuitTrack){
 const {buildings,ground,relief}=track.layout.trackside;
 if(!buildings?.length)return;
 const positions:number[]=[],uv:number[]=[],indices:number[]=[],colours:number[]=[];
 const stations=track.layout.nodes.filter((_,i)=>i%4===0).map(n=>track.point(n.s));
 // A long elevation card can straddle a road cut and a hillside. Continue
 // the wall below the lowest possible grade so neither end floats.
 const floor=stations.reduce((min,p)=>Math.min(min,p.y),Infinity)-10;
 for(const [i,[x,z,y,w,d,h]] of buildings.entries()){
   // Fix each plane in world space facing the closest road, so the skyline
   // stays put in the mirrors, through a corner and when orbiting the car.
   const distance=(p:T.Vector3)=>(p.x-x)**2+(p.z-z)**2;
   const road=stations.reduce((best,p)=>distance(p)<distance(best)?p:best);
   const span=Math.max(w,d),size=Math.sqrt(distance(road));
   if(size<span/2+5)continue;
   const dx=(road.z-z)/size,dz=(x-road.x)/size;
   let base=y;
   if(relief){
     const u=Math.round((x-relief.centre[0])/64)+32,v=Math.round((z-relief.centre[1])/64)+32;
     if(u>=0&&u<65&&v>=0&&v<65)base=Math.max(y,relief.heights[v*65+u]-3);
   }
   const depth=base-Math.min(floor,y-9);
   const columns=Math.max(1,Math.round(span/25)),rows=Math.max(1,Math.ceil((depth+h)/106));
   const block=ground==='street'&&track.layout.trackside.tunnel?i%3:i%4;
   // Short shaded returns keep the edge of a facade visible at shallow
   // angles. All three planes share one atlas, with no building interiors.
   const shade=.68+.15*Math.abs(dx)+.14*Math.sin(17*i);
   const retreat=Math.min(d,w,span*.48,18);
   const face=(x0:number,z0:number,x1:number,z1:number,divisions:number,light:number)=>{
     for(let j=0;j<divisions;j++)for(let r=0;r<rows;r++){
       const offset=positions.length/3;
       for(const a of [0,1])for(const b of [0,1]){
         const t=(j+a)/divisions;
         const down=(r+b)*(depth+h)/rows;
         positions.push(T.MathUtils.lerp(x0,x1,t),base+h-down,T.MathUtils.lerp(z0,z1,t));
         const crop=Math.min(1,Math.hypot(x1-x0,z1-z0)/divisions/22);
         uv.push((block*256+2+a*252*crop)/1024,1-b*Math.min(1,Math.ceil((depth+h)/rows/3.35)/32));
         const value=light*(1-.52*Math.min(1,down/h));
         colours.push(value,value,value);
       }
       indices.push(offset,offset+1,offset+2,offset+2,offset+1,offset+3);
     }
   };
   const x0=x-dx*span/2,x1=x+dx*span/2,z0=z-dz*span/2,z1=z+dz*span/2;
   face(x0,z0,x1,z1,columns,shade);
   for(const [u,v] of [[x0,z0],[x1,z1]]){
     const endX=u+dz*retreat,endZ=v-dx*retreat;
     // Other streets, e.g. the stacked return leg in Monaco, may be behind us.
     if(stations.every(p=>(p.x-endX)**2+(p.z-endZ)**2>(retreat+12)**2))
       face(u,v,endX,endZ,1,shade*.48);
   }
 }
 const geometry=new T.BufferGeometry();
 geometry.setAttribute('position',new T.Float32BufferAttribute(positions,3));
 geometry.setAttribute('uv',new T.Float32BufferAttribute(uv,2));
 geometry.setAttribute('color',new T.Float32BufferAttribute(colours,3));
 geometry.setIndex(indices);
 const mesh=new T.Mesh(geometry,new T.MeshBasicMaterial({map:facadeAtlas(),vertexColors:true,side:T.DoubleSide}));
 mesh.name='Background facades';
 return mesh;
}

// Recesses, roller shutters, reflections and mullions share a single map.
// Keep garage collision and the projecting balconies on the structural bays.
export class ServiceFronts{
 private positions:number[]=[];
 private uv:number[]=[];
 private indices:number[]=[];
 add(span:Span,setback:number,bottom:number,height:number,glass:boolean){
   const first=this.positions.length/3;
   for(const i of [0,1])for(const j of [0,1]){
     const v=corner(span[i],setback,0);
     this.positions.push(v.x,v.y+bottom+j*height,v.z);
     this.uv.push(.002+i*.996,(glass?.502:.002)+j*.496);
   }
   this.indices.push(first,first+1,first+2,first+2,first+1,first+3);
 }
 mesh(){
   const image=document.createElement('canvas');image.width=image.height=512;
   const c=image.getContext('2d')!;
   const paint=(x:number,y:number,w:number,h:number,color:string)=>{
     c.fillStyle=color;c.fillRect(x,y,w,h);
   };
   paint(0,256,512,256,'#1f2930');
   for(let i=0;i<24;i++){
     const y=260+i*10;
     paint(10,y,492,9,'#56626d');
     paint(10,y,492,1,'#90989d');
     paint(10,y+7,492,2,'#3d454b');
   }
   for(const x of [4,500])paint(x,256,8,256,'#abb1b3');
   for(let i=0;i<32;i++)paint(10,256+i*2,492,2,'rgba(12,22,32,'+(.8-i*.024)+')');
   for(let i=0;i<6;i++){
     const x=i*86;
     paint(x,0,86,256,'#31495c');
     paint(x,4,81,138,i%3===1?'#7293a2':'#668797');
     paint(x,120+i*3,81,33,'#47606d');
     paint(x,178,81,42,'#22333d');
     paint(x,202,81,5,'#8497a3');
     paint(x+2,0,3,256,'#aebac0');
     paint(x+6,0,4,256,'#21323f');
   }
   for(let i=0;i<38;i++)paint(0,i*2,512,2,'rgba(8,18,29,'+(.65-i*.016)+')');
   const texture=new T.CanvasTexture(image);
   texture.colorSpace=T.SRGBColorSpace;texture.anisotropy=4;
   const geometry=new T.BufferGeometry();
   geometry.setAttribute('position',new T.Float32BufferAttribute(this.positions,3));
   geometry.setAttribute('uv',new T.Float32BufferAttribute(this.uv,2));
   geometry.setIndex(this.indices);
   geometry.computeVertexNormals();
   const mesh=new T.Mesh(geometry,new SurfaceMaterial('garage',{map:texture,side:T.DoubleSide,envMapIntensity:.42}));
   mesh.name='Garage fronts';
   return mesh;
 }
}
