// Bake a seamless aggregate and worn racing groove. The fine bump channel
// retains its 2 m repeat, independent of the much longer rubber pattern.
export function pavement(){
 const size=512,pixels=new Uint8Array(size*size*4);
 let seed=84;
 const random=()=>((seed=Math.imul(seed,1664525)+1013904223|0)>>>0)/4294967296;
 const streaks=Float32Array.from({length:size},random);
 for(let y=0;y<size;y++){
   const t=y/size*Math.PI*2;
   const drift=.12*Math.sin(t)+.035*Math.sin(3*t);
   const patch=Math.sin(t*2)+.55*Math.sin(t*3+1.7);
   for(let x=0;x<size;x++){
     const u=(x/size-.5)*16,d=Math.abs(u-drift);
     const grain=(random()+random()-1)*57;
     const streak=streaks[x]-.5;
     const speckle=random()<.018?42:0;
     const marks=Math.exp(-((d-.86)**2)*7);
     const groove=Math.exp(-.34*d*d);
     const shade=203+grain+speckle+streak*11+patch*4+Math.sin(x*.096+t)*3
       -groove*(23+9*streak+4*patch)-marks*(20+24*streak+8*patch);
     const index=4*(y*size+x);
     pixels.fill(Math.min(255,shade),index,index+3);
     pixels[index+3]=255;
   }
 }
 return {pixels,width:size,height:size};
}
