import {BufferAttribute,BufferGeometry,Color,MathUtils,ShapeUtils,Vector2,Vector3} from 'three';
import type {Route,Landscape,SurfaceBatch} from './Landscape';

class Surface {
 positions:number[]=[];colors:number[]=[];uv:number[]=[];indices:number[]=[];
 vertex(v:Vector3,color:number,u:number,t:number,brightness=1){
   this.positions.push(v.x,v.y,v.z);
   tint.setHex(color).multiplyScalar(brightness);
   this.colors.push(Math.min(255,Math.round(tint.r*255)),Math.min(255,Math.round(tint.g*255)),Math.min(255,Math.round(tint.b*255)));
   this.uv.push(u,t);
 }
 quad(a:Vector3,b:Vector3,c:Vector3,d:Vector3,color:number,scale=4,shade=1){
   const i=this.positions.length/3;
   for(const p of [a,b,c,d])this.vertex(p,color,p.x/scale,(p.z+p.y)/scale,shade);
   this.indices.push(i,i+1,i+2,i+2,i+1,i+3);
 }
 pack(lit=true):SurfaceBatch{
   const batch:SurfaceBatch={positions:new Float32Array(this.positions),colors:new Uint8Array(this.colors),uv:new Float32Array(this.uv),indices:new Uint32Array(this.indices)};
   if(lit){
     const geometry=new BufferGeometry();
     geometry.setAttribute('position',new BufferAttribute(batch.positions,3));
     geometry.setIndex(new BufferAttribute(batch.indices,1));
     geometry.computeVertexNormals();
     batch.normals=geometry.getAttribute('normal').array as Float32Array;
   }
   return batch;
 }
}
const tint=new Color();
const {smoothstep,lerp}=MathUtils;
const lift=(p:Vector3,h:number)=>new Vector3(p.x,p.y+h,p.z);
let seed=90210;
const random=()=>((seed=(Math.imul(seed,1664525)+1013904223)>>>0)/4294967296);

// Outside run-off envelopes by station, measured along the simulator centreline.
const traps=[
 [238,1,75,21],[910,-1,115,16],[1080,1,120,26],[1150,-1,100,18],
 [2280,1,125,30],[2370,-1,65,12],[2500,1,100,21],[2880,1,132,31],
 [3140,-1,110,20],[3640,-1,240,36],[4330,1,140,28],[4550,-1,105,22],
 [4800,1,118,24],[5070,1,120,21],[5970,-1,185,24],[6588,1,85,28],[6640,-1,58,10]
];
function runoff(s:number,side:number){
 let extra=0;
 for(const [centre,dir,range,depth] of traps)if(dir===side)
   extra=Math.max(extra,depth*(1-smoothstep(Math.abs(s-centre),range*.16,range)));
 return extra;
}

export function build({nodes,pit,length,entry,divider}:Route):Landscape{
 const terrain=new Surface(),verge=new Surface(),wall=new Surface(),net=new Surface();
 const n=nodes.length;
 const path=nodes.map(p=>new Vector3().fromArray(p));
 const station=(i:number)=>i/n*length;
 const section=path.map((v,i)=>{
   const forward=path[(i+1)%n].clone().sub(path[(i+n-1)%n]);
   return {v,axis:new Vector3(forward.z,0,-forward.x).normalize()};
 });
 // Distance to all nearby track segments limits the inside of hairpins.
 const bins=new Map<number,Vector3[]>(),cell=(x:number,z:number)=>Math.floor(x/40)*10000+Math.floor(z/40);
 const samples=[...path,...pit.map(p=>new Vector3().fromArray(p))];
 for(const p of samples){
   const key=cell(p.x,p.z);if(!bins.has(key))bins.set(key,[]);bins.get(key)!.push(p);
 }
 function distance(v:Vector3){
   const key=cell(v.x,v.z);let d=1600;
   for(let a=-1;a<=1;a++)for(let b=-1;b<=1;b++){
     const row=bins.get(key+a*10000+b);
     if(row)for(const p of row)d=Math.min(d,(p.x-v.x)**2+(p.z-v.z)**2);
   }
   return Math.sqrt(d);
 }
 const first=Math.round(175*n/length),last=Math.round(301*n/length);
 const median=divider.map(p=>new Vector3().fromArray(p));
 for(const side of [-1,1]){
   const rows=section.map(({v,axis},i)=>{
     const s=station(i),w=nodes[i][side>0?3:4],trap=runoff(s,side);
     const apron=s>6650 || s<195;
     const pitSide=side<0 && (s>6530 || s<512);
     const island=side<0 && i>=first && i<=last && median.length>1;
     // A large normal offset folds back on itself on the inside of the turn.
     const approach=side>0 && s<320 ? 1-smoothstep(s,160,215) : Number(apron);
     const radius=w+(island?2.7:lerp(5.7,3.8,approach))+trap;
     const at=(d:number,h:number)=>lift(v,h).addScaledVector(axis,side*d);
     const nearExit=pitSide?smoothstep(s,150,175)*(1-smoothstep(s,315,355)):0;
     let extent=radius+lerp(18,3,nearExit);
     while(extent>w+2 && distance(at(extent,0))<Math.min(15,extent*.65))extent-=2;
     // Do not let the median shared by the pit and track form an elevated ramp.
     const edge=island?radius:Math.min(radius,extent);
     const outside=at(edge,-.11);
     if(island){
       // Seal the barrier against the actual divider, leaving the pit exit open.
       const start=i-first<last-i;
       const join=start?median[0]:median[median.length-1];
       const anchor=start?first:last;
       const end=section[anchor],base=lift(end.v,-.11).addScaledVector(end.axis,-nodes[anchor][4]-2.7);
       outside.addScaledVector(join.clone().sub(base),1-smoothstep(Math.abs(i-anchor),0,6));
     }
     const guard=island || (!pitSide && distance(outside)>w+1.4);
     const line=Math.min(edge,w+(apron?1:island?1.8:2.8));
     // The divider foot sits only 40 cm outside the lane. Taper the cap,
     // posts and wire together to avoid overhanging the pit asphalt.
     const thickness=island?lerp(.35,1,smoothstep(Math.min(i-first,last-i),0,2)):1;
     const behind=(d:number)=>outside.clone().addScaledVector(axis,side*d*thickness);
     return {s,trap,pitSide,guard,apron,island,height:island?2.1:lerp(3.45,4.3,approach),
       p:[at(w-.45,-.054),at(w+.8,-.06),at(line,-.07),outside,
         at(extent,-.3-Math.max(0,extent-edge)*.13)],
       upright:behind(.26),post:behind(.38),back:behind(.64)};
   });
   if(rows[first].island){
     // Triangulate the enclosed ground once instead of extruding crossing skirts.
     const loop=[...rows.slice(first,last+1).map(r=>r.p[3]),...median.slice(1,-1).reverse()];
     const base=verge.positions.length/3;
     for(const v of loop)verge.vertex(v,0x748544,v.x/4,v.z/4);
     for(const [a,b,c] of ShapeUtils.triangulateShape(loop.map(v=>new Vector2(v.x,v.z)),[]))
       verge.indices.push(base+a,base+c,base+b);
   }
   let wireU=0;
   for(let i=0;i<n;i++){
     const a=rows[i],b=rows[(i+1)%n],p=a.p,q=b.p;
     const paved=a.apron||a.pitSide,gravel=a.trap>3 && !paved;
     verge.quad(p[0],q[0],p[1],q[1],paved?0x67686a:0x84904a);
     verge.quad(p[1],q[1],p[2],q[2],paved?0x636468:gravel?0x336b57:0x758a41);
     verge.quad(p[2],q[2],p[3],q[3],paved?0x626366:gravel?0xc6ae86:0x7e914b);
     if(!(a.island&&b.island)){
       verge.quad(p[3],q[3],p[4],q[4],a.pitSide?0x55565a:0x6b823f);
       verge.quad(p[4],q[4],lift(p[4],-10),lift(q[4],-10),0x536837);
     }
     if(!a.guard||!b.guard)continue;
     const tyre=a.island || a.trap>1 || (a.s>845 && a.s<1210);
     const color=tyre?(i%4<2?0xb92325:0xf2bd24):a.apron?0xb1b3ad:0x8d9598;
     const h=tyre?1.28:1.03;
     wall.quad(p[3],q[3],lift(p[3],h),lift(q[3],h),color,1,.84);
     wall.quad(lift(p[3],h),lift(q[3],h),lift(a.back,h),lift(b.back,h),color);
     if(!tyre&&!a.apron)for(const y of [.28,.59,.91])
       wall.quad(lift(p[3],y),lift(q[3],y),lift(p[3].clone().lerp(a.upright,-.24),y+.12),lift(q[3].clone().lerp(b.upright,-.24),y+.12),0xd6dadc);
     const height=a.height;
     if(a.island){
       wall.quad(a.back,b.back,lift(a.back,h),lift(b.back,h),color,1,.8);
       if(i===first||i===last-1){
         const end=i===first?a:b;
         wall.quad(end.p[3],end.back,lift(end.p[3],h),lift(end.back,h),color);
       }
     }
     wall.quad(a.upright,a.post,lift(a.upright,height),lift(a.post,height),0x465054);
     wall.quad(lift(a.post,height),lift(b.post,b.height),lift(a.post,height-.055),lift(b.post,b.height-.055),0x50595c);
     const base=net.positions.length/3,span=a.post.distanceTo(b.post);
     // Maintain post spacing and mesh pitch around the expanded outer radius.
     const panels=Math.ceil(span/4);
     for(let j=1;j<panels;j++){
       const u=a.upright.clone().lerp(b.upright,j/panels),v=a.post.clone().lerp(b.post,j/panels);
       const top=lerp(height,b.height,j/panels);
       wall.quad(u,v,lift(u,top),lift(v,top),0x465054);
     }
     for(const [j,r] of [a,b].entries())for(const y of [.85,r.height])net.vertex(lift(r.post,y),0x414a4e,wireU+j*span*3.5,y*3.5);
     wireU=(wireU+span*3.5)%1;
     net.indices.push(base,base+1,base+2,base+2,base+1,base+3);
   }
 }
 // Pit apron follows the separate lane even where it diverges at La Source.
 const lane=pit.map(p=>new Vector3().fromArray(p));
 for(const side of [-1,1]){
   const strip=lane.map((v,i)=>{
     const a=lane[Math.max(i-1,0)],b=lane[Math.min(i+1,lane.length-1)];
     const axis=new Vector3(b.z-a.z,0,a.x-b.x).normalize();
     const apron=side<0 && i+entry>=-276 && i+entry<=140;
     const at=(x:number)=>lift(v,apron?-.036:-.14).addScaledVector(axis,x*side);
     return {apron,inner:at(2.5),outer:at(side<0?14:6)};
   });
   for(let i=1;i<strip.length;i++){
     const a=strip[i-1],b=strip[i];
     verge.quad(a.inner,b.inner,a.outer,b.outer,a.apron?0x91918e:0x58595a);
   }
 }
 // Diffuse measured road heights into a rolling landscape, keeping road cuts
 // below the driving mesh. None of these triangles enter TrackSurface.
 const pitch=12,size=329,total=size*size,origin=path.reduce((p,v)=>p.add(v),new Vector3()).divideScalar(n);
 const x0=origin.x-(size-1)*pitch/2,z0=origin.z-(size-1)*pitch/2;
 let heights=new Float32Array(total),swap=new Float32Array(total);
 const dist=new Float32Array(total).fill(320);
 for(const p of samples){
   const col=Math.round((p.x-x0)/pitch),row=Math.round((p.z-z0)/pitch);
   for(let j=Math.max(0,row-26);j<=Math.min(size-1,row+26);j++)for(let i=Math.max(0,col-26);i<=Math.min(size-1,col+26);i++){
     const a=j*size+i,d=Math.sqrt((x0+i*pitch-p.x)**2+(z0+j*pitch-p.z)**2);
     if(d<dist[a]){dist[a]=d;heights[a]=p.y;}
   }
 }
 const fixed=heights.slice();
 for(let pass=0;pass<45;pass++){
   for(let i=0;i<total;i++){
     if(i<size||i>=total-size||i%size===0||i%size===size-1){swap[i]=heights[i];continue;}
     const avg=(heights[i-1]+heights[i+1]+heights[i-size]+heights[i+size])*.25;
     swap[i]=lerp(fixed[i],avg,smoothstep(dist[i],18,75));
   }
   [swap,heights]=[heights,swap];
 }
 const trees:number[]=[];
 for(let j=0;j<size;j++)for(let i=0;i<size;i++){
   const k=j*size+i,x=x0+i*pitch,z=z0+j*pitch,d=dist[k];
   const field=Math.sin(.017*x+.011*z)+Math.sin(.022*z-.008*x)+Math.sin(x*.051)*.6;
   const ridge=55+29*Math.sin(.007*x)*Math.cos(.005*z)+12*Math.sin(.016*z+.009*x)+5*field;
   const y=heights[k]-2.3+smoothstep(d,22,260)*ridge+smoothstep(d,210,820)*86;
   const forest=d>63+15*field && field<1.45;
   terrain.vertex(new Vector3(x,y,z),forest?0x385532:0x718447,x/15,z/15,.88+random()*.16+.08*field);

   if(!forest || d>290 || (d<110 && distance(new Vector3(x,y,z))<39))continue;
   const count=d<135?3:1;
   for(let t=0;t<count;t++){
     const dx=(random()-.5)*pitch,dz=(random()-.5)*pitch;
     trees.push(x+dx,y-4,z+dz,12+random()*15,random());
   }
 }
 // Keep the road cuts at full resolution. For distant hill patches retain
 // every perimeter vertex so adjacent levels share exactly the same seams.
 const patch=8;
 for(let j=0;j<size-1;j+=patch)for(let i=0;i<size-1;i+=patch){
   const start=j*size+i,centre=start+(size+1)*patch/2;
   if(dist[centre]>210){
     const end=start+(size+1)*patch;
     for(let t=0;t<patch;t++){
       const top=start+t,right=start+patch+t*size,bottom=end-t,left=end-patch-t*size;
       terrain.indices.push(centre,top+1,top,centre,right+size,right,
         centre,bottom-1,bottom,centre,left-size,left);
     }
   }else{
     for(let row=0;row<patch;row++)for(let col=0;col<patch;col++){
       const k=start+row*size+col;
       terrain.indices.push(k,k+size,k+1,k+1,k+size,k+size+1);
     }
   }
 }
 return {terrain:terrain.pack(),verge:verge.pack(),wall:wall.pack(),net:net.pack(false),trees:new Float32Array(trees)};
}
if(typeof self!=='undefined')self.onmessage=({data}:MessageEvent<Route>)=>{
 const result=build(data);
 const transfer=[result.trees.buffer];
 for(const mesh of [result.terrain,result.verge,result.wall,result.net])for(const a of Object.values(mesh))transfer.push(a.buffer);
 self.postMessage(result,{transfer});
};
