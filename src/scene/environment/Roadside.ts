import type {Route,SurfaceBatch} from './Landscape';

function randomSource(seed:number){
 return ()=>((seed=Math.imul(seed,1664525)+1013904223|0)>>>0)/4294967296;
}

// Four overlapping stands of foliage. Bake branches, individual clusters of
// leaves, and their own occlusion once in the scenery worker. Bottom-up UVs.
export function canopyAtlas(){
 const random=randomSource(5923);
 const w=512,h=256,pixels=new Uint8Array(2*w*2*h*4);
 for(let tile=0;tile<4;tile++){
   const start=(tile%2*w+Math.floor(tile/2)*h*w*2)*4;
   function tuft(cx:number,cy:number,rx:number,ry:number,light:number,warm:number){
     const left=Math.max(3,Math.floor(cx-rx)),right=Math.min(w-4,cx+rx);
     for(let y=Math.max(2,Math.floor(cy-ry));y<=Math.min(h-4,cy+ry);y++){
       const v=(y-cy)/ry;
       for(let x=left;x<=right;x++){
         const u=(x-cx)/rx;
         if(u*u+v*v>.61+.45*random())continue;
         const i=start+4*(x+y*2*w);
         const glow=light*(.78+.52*random()+.24*v-.18*u);
         pixels[i]=Math.min(255,14+(55+warm)*glow);
         pixels[i+1]=Math.min(255,24+85*glow);
         pixels[i+2]=Math.min(255,24+(38-warm*.4)*glow);
         pixels[i+3]=255;
       }
     }
   }
   for(let row=0;row<3;row++){
     const count=tile<2?10:7;
     for(let tree=0;tree<count;tree++){
       const x=52+(tree+.8*random())*(w-104)/count;
       const crown=(.64+random()*.36)*(244-row*65)*(.5+.5*Math.min(1,(Math.min(x,w-x)-45)/65));
       const conifer=tile===0 || tile===1 && random()<.7;
       const warm=conifer?-10+random()*11:random()*32;
       const gain=(.6+.4*random())*(row===0?.86:1);
       const radius=conifer?crown*(.145+random()*.1):crown*(.23+random()*.1);
       for(let y=2;y<crown;y++)tuft(x,y,2.2,1.4,.17,22);
       if(conifer){
         for(let y=crown;y>crown*.14;y-=2+random()*4){
           const r=2+radius*(1-y/crown)**.8*(.7+.4*random());
           for(let dx=-r;dx<r;dx+=2.5){
             const t=dx/r;
             tuft(x+dx,y-Math.abs(dx)*.4+random()*5,2+random()*4,2+random()*4,
               gain*(.26+.45*y/crown+.34*random()-.26*t),warm);
           }
         }
       }else{
         for(let k=0;k<210;k++){
           const angle=random()*Math.PI*2,r=Math.sqrt(random());
           const u=Math.cos(angle)*r,v=Math.sin(angle)*r;
           const cx=x+u*radius,cy=crown*(.61+.34*v),scale=2+random()*radius*.16;
           const lum=gain*(.80-.23*u+.3*v+random()*.26);
           tuft(cx,cy,scale*1.4,scale*1.2,lum*.56,warm);
           for(let i=0;i<8;i++)tuft(cx+(random()-.59)*scale*2,cy+(random()-.28)*scale*1.6,
             scale*.6,scale*.5,lum*(.75+.5*random()),warm);
         }
       }
     }
   }
   for(let i=0;i<550;i++)tuft(24+random()*(w-48),random()*35,5+random()*17,6+random()*10,.28+.42*random(),14);
   // Feather the silhouette inwards. In particular no crop may finish
   // on a vertical edge when seen along a hillside.
   for(let y=0;y<h;y++)for(let x=0;x<w;x++){
     const i=start+4*(x+y*2*w);
     if(!pixels[i+3])continue;
     const edge=Math.min(x,w-1-x);
     const limit=14+y*.19+5*Math.sin(y*.21)+9*random();
     if(edge<limit)pixels[i+3]=0;
     else{
       const light=.68+.5*random();
       for(let c=0;c<3;c++)pixels[i+c]=Math.min(255,pixels[i+c]*light);
     }
   }
 }
 return {pixels,width:2*w,height:2*h};
}

// World-fixed cards follow the two grades at their feet. Staggered depths
// supply parallax without any camera updates, collision faces or shadow pass.
export function roadside(ground:Route['ground'],forest:boolean,terrain:SurfaceBatch,dist:Float32Array,size:number):SurfaceBatch{
 const positions:number[]=[],colors:number[]=[],uv:number[]=[],indices:number[]=[];
 const random=randomSource(859);
 const [density,height]=forest?[.53,21]:{
   park:[.34,15],street:[.30,11],dunes:[.17,5],coast:[.15,8],desert:[.042,3]
 }[ground];
 const points=terrain.positions;
 for(let j=2;j<size-2;j++)for(let i=2;i<size-2;i++){
   const k=i+j*size,d=dist[k];
   if(d<(forest?44:37) || d>=314)continue;
   const x=points[3*k],z=points[3*k+2];
   const grove=.72+.3*Math.sin(x*.041+z*.023)+.27*Math.cos(z*.055-x*.019);
   if(random()>density*grove*(d<190?1:.46))continue;
   const angle=random()*Math.PI;
   const radius=ground==='park'?1.6:.94;
   const h=height*(.65+.58*random())*Math.min(1,.42+(d-34)*.02);
   const sample=(u:number,v:number)=>{
     const a=Math.floor(u),b=Math.floor(v),m=k+a+b*size;
     u-=a;v-=b;
     const y=(p:number)=>points[p*3+1];
     return u+v<1?y(m)*(1-u-v)+u*y(m+1)+v*y(m+size)
       :y(m+size+1)*(u+v-1)+(1-u)*y(m+size)+(1-v)*y(m+1);
   };
   // A short second plane at close range keeps a grove from disappearing
   // edge-on. Far ridges need only one silhouette.
   const draw=(angle:number,scale:number)=>{
     const dx=Math.cos(angle)*radius*scale,dz=Math.sin(angle)*radius*scale;
     const left=sample(-dx,-dz),right=sample(dx,dz);
     const sink=Math.max(.75,h*.12,(left+right)*.5-points[3*k+1]+1);
     if(sink>h*.48 || Math.abs(left-right)>h*.86)return false;
     const tile=forest?Math.floor(random()*3):2+Math.floor(random()*2);
     const flip=random()<.5;
     const first=positions.length/3;
     const shade=.65+.34*random();
     for(const side of [-1,1]){
       const base=(side<0?left:right)-sink;
       for(const top of [0,1]){
         positions.push(x+dx*12*side,base+top*h*scale,z+dz*12*side);
         const value=Math.round(255*shade*(top?1:.48));
         colors.push(value,value,value);
         uv.push((tile%2+((side<0)===flip?.006:.994))*.5,(Math.floor(tile/2)+.01+top*.98)*.5);
       }
     }
     indices.push(first,first+1,first+2,first+2,first+1,first+3);
     return true;
   };
   if(!draw(angle,1))continue;
   if(d<96)draw(angle+Math.PI*.46,.8);
   for(const [cell,shade] of [[k,.49],[k-1,.76],[k+size,.78]]){
     for(let c=0;c<3;c++)terrain.colors[cell*3+c]=Math.max(4,terrain.colors[cell*3+c]*shade);
   }
 }
 return {positions:new Float32Array(positions),colors:new Uint8Array(colors),indices:new Uint32Array(indices),uv:new Float32Array(uv)};
}
