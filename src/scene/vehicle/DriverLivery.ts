import * as T from 'three';

// Shared with white-suit.glb. Centre front is x=1024, crown uses a planar UV
// island below the shell, followed by the visor and two fabric panels.
export function driverAtlas(){
 const canvas=document.createElement('canvas');
 canvas.width=2048;canvas.height=1024;
 const c=canvas.getContext('2d')!;
 const white='#f5f4f0',ice='#45eadc',carbon='#09162a';
 function ellipse(x:number,y:number,w:number,h:number,color:string){
   c.beginPath();c.ellipse(x,y,w,h,0,0,Math.PI*2);c.fillStyle=color;c.fill();
 }
 function stripe(path:string,color:string,width:number){
   c.strokeStyle=color;c.lineWidth=width;c.stroke(new Path2D(path));
 }
 function fill(path:string,color:string|CanvasGradient){
   c.fillStyle=color;c.fill(new Path2D(path));
 }
 c.fillStyle=white;c.fillRect(0,0,2048,1024);
 for(const side of [-1,1]){
   c.save();c.translate(1024,0);c.scale(side,1);
   // Visor gasket, temple paint and a pearl chin bar.
   fill('M0 0 H1024 V280 C669 304 521 355 0 320Z',carbon);
   fill('M401 306 C657 281 682 146 1024 143 V233 C767 220 708 296 401 306Z','#006687');
   fill('M475 303 C689 244 770 170 1024 174 V192 Q851 171 475 303Z',ice);
   stripe('M0 337 C729 364 679 237 1024 249','#dabe84',5);
   fill('M192 464 C686 450 714 295 1024 298 V466Z',carbon);
   stripe('M493 448 Q771 338 1024 353',ice,5);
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
 // An asymmetric wave sweeps from the temple across the rear lip.
 // Taper the highlights to keep the brow clear.
 c.save();c.translate(0,512);c.beginPath();c.rect(0,0,512,512);c.clip();
 const sea=c.createLinearGradient(158,471,480,108);
 sea.addColorStop(0,'#041529');sea.addColorStop(.36,'#083553');
 sea.addColorStop(.61,'#065384');sea.addColorStop(.87,'#007c97');sea.addColorStop(1,'#09afbf');
 fill('M-10 435 C200 454 252 310 287 221 C321 132 388 55 533 35 L533 523 H-10Z',sea);
 fill('M-10 472 C268 437 321 116 525 114 V520 H-10Z',carbon);
 fill('M30 429 C283 423 285 90 525 79 C301 143 298 451 30 429Z',ice);
 fill('M138 498 C330 391 320 187 524 144 C337 222 380 420 138 498Z','#00678c');
 fill('M197 497 C385 345 328 265 517 203 C384 265 382 413 197 497Z','#21c6cc');
 for(let i=0;i<7;i++){
   const d=6+i*7;
   stripe(`M${18+d} 487 C${237+d} 454 ${270+d} 191 520 ${81+d}`,'rgba(173,244,255,.57)',2.5-.19*i);
 }
 const foil=c.createLinearGradient(94,417,419,34);
 for(const [p,v] of [[0,'#885927'],[.25,'#e6b258'],[.51,'#fff1b7'],[.76,'#b9873e'],[1,'#edcd76']] as const)foil.addColorStop(p,v);
 fill('M-10 423 C313 417 176 66 524 22 C209 91 306 426 -10 423Z',foil);
 stripe('M35 401 C241 359 212 109 403 41','#a2b9c4',2);
 c.restore();
 // Two shallow intake pairs recessed into the pearl shell.
 for(const side of [-1,1]){
   c.save();c.translate(256,768);c.scale(side,1);
   for(const [x,y,w] of [[96,-131,30],[100,-110,25]]){
     c.save();c.translate(x,y);c.rotate(.27);
     const vent=new Path2D('M0 0 Q3 -4 10 -4 L'+w+' -2 Q'+(w+5)+' 2 '+w+' 7 L6 9 Q0 8 0 0');
     c.strokeStyle='rgba(47,66,76,.38)';c.lineWidth=3;c.stroke(vent);
     c.strokeStyle='rgba(245,253,255,.82)';c.lineWidth=1.5;c.stroke(vent);
     const slot=c.createLinearGradient(0,-4,0,8);
     slot.addColorStop(0,'#050910');slot.addColorStop(.59,'#121928');slot.addColorStop(1,'#5d656d');
     c.fillStyle=slot;c.fill(vent);c.restore();
   }
   c.restore();
 }
 c.fillStyle='#131517';c.fillRect(522,524,982,480);
 const g=c.createLinearGradient(0,560,0,953);
 for(const [p,color] of [[0,'#131a23'],[.21,'#243746'],[.44,'#436075'],[.50,'#1b283b'],[.61,'#0a111c'],[.89,'#192138'],[1,'#384654']] as const)g.addColorStop(p,color);
 c.fillStyle=g;c.fillRect(526,597,976,329);
 c.fillStyle=carbon;c.fillRect(527,528,974,87);
 c.fillStyle=ice;c.fillRect(527,535,974,11);c.fillRect(527,602,974,8);
 c.save();c.fillStyle=white;c.translate(1015,590);c.scale(1,1.38);
 c.font='italic 900 28px sans-serif';c.textAlign='center';c.fillText('F O R M U L A   L A B',0,0);c.restore();
 for(const side of [-1,1]){
   c.save();c.translate(1015,0);c.scale(side,1);
   for(let i=0;i<4;i++){
     const x=184+i*24;
     stripe('M'+x+' 588 l13 -29',i===0?ice:white,13);
   }
   fill('M301 622 L339 622 L362 892 L348 892Z','rgba(171,221,246,.15)');
   ellipse(319,740,6,24,'#596876');ellipse(319,737,4,17,'#a4b8c3');
   c.restore();
 }
 stripe('M528 623 Q987 612 1504 623','#82858c',3);
 stripe('M528 886 Q998 936 1504 886','#82858c',3);
 for(const x of [583,1447]){
   ellipse(x,752,40,101,carbon);ellipse(x,752,25,59,'#959799');ellipse(x,752,18,42,carbon);
   ellipse(x,752,8,18,'#acadaf');
 }
 const orange='#fa6417';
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
