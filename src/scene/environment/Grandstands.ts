import * as T from 'three';

type Bay={v:T.Vector3;out:T.Vector3};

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
 texture.anisotropy=4;
 return texture;
}

export class Grandstands{
 private positions:number[]=[];
 private uv:number[]=[];
 private colors:number[]=[];
 private indices:number[]=[];
 add(bays:(Bay|undefined)[],rows:number,covered:boolean){
   const depth=rows*.79,height=rows*.4;
   // Neighbouring sections share the same cut, even on an outside bend.
   const corner=({v,out}:Bay,next:Bay|undefined,side:number,rear:number)=>{
     const point=v.clone().addScaledVector(out,depth*rear);
     if(next)return point.lerp(next.v.clone().addScaledVector(next.out,depth*rear),.5);
     return point.addScaledVector(new T.Vector3(-out.z,0,out.x),4*side);
   };
   for(const [i,bay] of bays.entries()){
     if(!bay || (!bays[i-1]&&!bays[i+1]))continue;
     const first=this.positions.length/3;
     const direction=bays[i+1]?bays[i+1]!.v.clone().sub(bay.v):bay.v.clone().sub(bays[i-1]!.v);
     const sign=Math.sign(direction.z*bay.out.x-direction.x*bay.out.z);
     for(const side of [-1,1])for(const rear of [0,1]){
       const p=corner(bay,bays[i+side],sign*side,rear);
       this.positions.push(p.x,p.y+2.26+rear*height,p.z);
       this.uv.push(side<0?0:1,rear*rows/16);
       const gain=covered?(rear?.28:.78):(rear?.78:.96);
       this.colors.push(gain,gain,gain);
     }
     this.indices.push(first,first+1,first+2,first+2,first+1,first+3);
   }
 }
 mesh(){
   const g=new T.BufferGeometry();
   g.setAttribute('position',new T.Float32BufferAttribute(this.positions,3));
   g.setAttribute('color',new T.Float32BufferAttribute(this.colors,3));
   g.setAttribute('uv',new T.Float32BufferAttribute(this.uv,2));
   g.setIndex(this.indices);
   const mesh=new T.Mesh(g,new T.MeshBasicMaterial({map:seating(),side:T.DoubleSide,vertexColors:true}));
   mesh.name='Grandstand seating';
   return mesh;
 }
}
