import * as T from 'three';

// Shared with white-suit.glb. Centre front is x=1024, crown uses a planar UV
// island below the shell, followed by the visor and two fabric panels.
export function driverAtlas(){
 const canvas=document.createElement('canvas');
 canvas.width=2048;canvas.height=1024;
 const c=canvas.getContext('2d')!;
 const white='#ecebea',orange='#e37425',carbon='#1b1c20';
 function ellipse(x:number,y:number,w:number,h:number,color:string){
   c.beginPath();c.ellipse(x,y,w,h,0,0,Math.PI*2);c.fillStyle=color;c.fill();
 }
 function stripe(path:string,color:string,width:number){
   c.strokeStyle=color;c.lineWidth=width;c.stroke(new Path2D(path));
 }
 function fill(path:string,color:string){
   c.fillStyle=color;c.fill(new Path2D(path));
 }
 c.fillStyle=white;c.fillRect(0,0,2048,1024);
 for(const side of [-1,1]){
   c.save();c.translate(1024,0);c.scale(side,1);
   for(let i=0;i<3;i++){
     c.save();c.translate(0,-i*31);
     stripe('M500 249 Q650 300 747 181 Q853 39 934 177 L970 226',orange,13);
     c.restore();
   }
   stripe('M0 325 Q267 348 417 297 L528 226','#b0b1b1',3);
   stripe('M0 348 Q238 372 444 308 L591 219','#ffffff',7);
   stripe('M0 423 Q361 411 527 348 Q772 270 1024 310','#91969b',3);
   stripe('M0 429 Q361 417 527 354 Q772 276 1024 316','#ffffff',4);
   fill('M0 466 Q450 487 735 441 L1024 453 V512 H0Z',carbon);
   stripe('M0 481 Q497 499 737 453 L1024 465','#505254',3);
   for(let i=0;i<4;i++){
     ellipse(165+i*23,372-i*4,6,12,'#818388');ellipse(165+i*23,373-i*4,4,9,carbon);
   }

   c.restore();
 }
 for(let j=0;j<2;j++){
   const x=946+j*96;
   c.fillStyle='#68696b';c.fillRect(x-3,324,70,12);
   c.fillStyle=carbon;c.fillRect(x,326,64,7);
 }
 // Intake and exhaust slots across the crown.
 for(const side of [-1,1]){
   c.save();c.translate(256,768);c.scale(side,1);
   fill('M11 -222 Q66 -202 108 -155 Q63 -190 11 -194Z','#d0d3d6');
   stripe('M23 -208 Q88 -191 135 -132 Q193 -48 172 65 Q163 119 97 204',orange,7);
   stripe('M140 -115 Q207 -19 174 83 Q158 128 122 173',carbon,4);
   fill('M57 -122 Q114 -117 121 -89 L99 -101Z','#989ea3');
   fill('M62 -118 Q109 -111 119 -90 L90 -101Z',carbon);
   fill('M40 158 Q87 141 99 118 Q74 136 46 141Z','#aeb1b3');
   fill('M47 152 Q76 141 92 125 L49 143Z',carbon);
   c.restore();
 }
 c.fillStyle='#131517';c.fillRect(522,524,982,480);
 const g=c.createLinearGradient(0,560,0,953);
 for(const [p,color] of [[0,'#17191d'],[.23,'#333841'],[.46,'#555863'],[.55,'#272930'],[.82,'#1c1d22'],[1,'#12151a']] as const)g.addColorStop(p,color);
 c.fillStyle=g;c.fillRect(526,597,976,329);
 stripe('M528 623 Q987 612 1504 623','#82858c',3);
 stripe('M528 886 Q998 936 1504 886','#82858c',3);
 for(const x of [583,1447]){
   ellipse(x,752,40,101,carbon);ellipse(x,752,25,59,'#959799');ellipse(x,752,18,42,carbon);
   ellipse(x,752,8,18,'#acadaf');
 }
 // The back of the glove and gauntlet uses stitched leather panels.
 c.fillStyle='#23252a';c.fillRect(1520,524,528,500);
 c.save();c.translate(1536,528);
 fill('M20 0 H184 V75 Q125 113 162 206 L154 359 H22 Q59 211 20 120Z','#37393e');
 for(const line of ['M0 45 Q115 96 202 5','M20 0 L25 129 Q58 260 12 390','M181 0 L166 248 L189 368','M0 371 L205 348']){
   stripe(line,'#0a0e13',7);c.setLineDash([4,4]);stripe(line,'#9c9d9e',2);c.setLineDash([]);
 }
 for(let i=0;i<3;i++){
   c.save();c.translate(0,33*i);stripe('M55 190 Q78 147 112 171 L142 192',i===0?orange:white,15);c.restore();
 }
 stripe('M0 412 L208 396',orange,9);stripe('M0 435 L202 421','#96989e',4);
 c.restore();
 c.save();c.translate(1764,528);
 fill('M0 0H198V480H0Z','#eeeeeb');
 stripe('M21 0L11 165L14 347','#a4a5a3',2);
 stripe('M25 0L15 165L18 347','#fafafa',4);
 stripe('M0 409L198 409',carbon,142);
 stripe('M0 334L198 334','#32343a',4);
 stripe('M0 353L198 353','#92999f',2);
 stripe('M0 361L198 361','#53585d',2);
 fill('M0 375Q59 393 90 413L151 478H0Z','#24262b');
 stripe('M0 376Q59 394 90 414L151 480','#66686d',2);
 stripe('M0 385Q59 403 85 419L143 480','#0d1014',3);
 c.setLineDash([4,4]);stripe('M0 127 L198 134','#626569',2);
 stripe('M0 370 L198 370','#141516',2);c.restore();
 const cloth=c.getImageData(1536,528,428,480);
 for(let i=0;i<cloth.data.length;i+=4){
   const x=i/4%428,y=Math.floor(i/(4*428));
   const delta=((x+y)%3===0?7:-4)+((x*31+y*271+x*y)%13)-6;
   for(let j=0;j<3;j++)cloth.data[i+j]+=delta;
 }
 c.putImageData(cloth,1536,528);
 const texture=new T.CanvasTexture(canvas);
 texture.colorSpace=T.SRGBColorSpace;texture.anisotropy=4;texture.name='Driver equipment';
 return texture;
}
