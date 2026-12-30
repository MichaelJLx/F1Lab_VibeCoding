import * as T from 'three';

import {corner,type Span} from './BuildingStrip';

// The steps, seats and stairs are pre-lit in the texture. Each bank needs
// only a sloping face and a plinth, with real canopy supports in front.
function seating(){
 const image=document.createElement('canvas');image.width=512;image.height=512;
 const c=image.getContext('2d')!;
 const paint=(x:number,y:number,w:number,h:number,color:string)=>{
   c.fillStyle=color;c.fillRect(x,y,w,h);
 };
 const palette=['#49677c','#45657a','#536f83','#536f83','#71899b','#68849b'];
 for(let j=0;j<16;j++){
   const y=32*j;
   paint(0,y,512,32,'#929797');
   paint(0,y,512,8,'#363f4a');
   paint(0,y+9,512,3,'#d8d8cf');
   paint(0,y+25,512,6,'#5c676d');
   paint(0,y+28,512,2,'#c2c5c6');
   for(let i=0;i<14;i++){
     const x=14+i*34+(j%2)*3;
     const color=palette[(i*7+j*5+Math.floor(i*j/3))%palette.length];
     paint(x-2,y+2,33,28,'#2b3641');
     paint(x+1,y+2,28,15,color);
     paint(x+1,y+2,28,2,'#adc1cb');
     paint(x+4,y+17,22,7,'#20384a');
     paint(x+3,y+25,23,4,color);
   }
 }
 const texture=new T.CanvasTexture(image);
 texture.colorSpace=T.SRGBColorSpace;texture.wrapT=T.RepeatWrapping;
 // Let the mip chain integrate entire seat rows at grazing angles.
 texture.anisotropy=2;
 return texture;
}

export class Grandstands{
 private positions:number[]=[];
 private uv:number[]=[];
 private colors:number[]=[];
 private indices:number[]=[];
 add(span:Span,rows:number,covered:boolean){
   const first=this.positions.length/3;
   for(const [i,cut] of span.entries())for(const rear of [0,1]){
     const p=corner(cut,rear*rows*.79,2.26+rear*rows*.4);
     this.positions.push(p.x,p.y,p.z);
     this.uv.push(i,rear*rows/16);
     const gain=covered?(rear?.28:.78):(rear?.78:.96);
     this.colors.push(gain,gain,gain);
   }
   this.indices.push(first,first+1,first+2,first+2,first+1,first+3);
 }
 mesh(){
   const g=new T.BufferGeometry();
   g.setAttribute('position',new T.Float32BufferAttribute(this.positions,3));
   g.setAttribute('color',new T.Float32BufferAttribute(this.colors,3));
   g.setAttribute('uv',new T.Float32BufferAttribute(this.uv,2));
   g.setIndex(this.indices);
   const mesh=new T.Mesh(g,new T.MeshBasicMaterial({map:seating(),side:T.DoubleSide,vertexColors:true}));
   mesh.name='Grandstand seating';mesh.userData.trackShadow=true;
   return mesh;
 }
}
