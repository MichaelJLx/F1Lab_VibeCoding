import * as T from 'three';

export type Bay={v:T.Vector3;out:T.Vector3};
type Cut=Bay & {end:boolean};
export type Span=readonly [Cut,Cut];

// A shared cross-section at each joint, ordered along local +Z. Leave
// real openings (e.g. gaps between pit blocks) capped on both sides.
export function spanAt(bays:readonly (Bay|undefined)[],i:number,pitch:number,direction:number):Span{
 const {v,out}=bays[i]!;
 const cut=(side:number):Cut=>{
   const other=bays[i+side*direction];
   if(other)return {
     v:v.clone().add(other.v).multiplyScalar(.5),
     out:out.clone().add(other.out).multiplyScalar(.5),end:false
   };
   return {v:v.clone().addScaledVector(new T.Vector3(-out.z,0,out.x),side*pitch/2),out,end:true};
 };
 return [cut(-1),cut(1)];
}

export function corner(cut:Bay,x:number,y:number){
 const p=cut.v.clone().addScaledVector(cut.out,x);
 p.y+=y;
 return p;
}

// Static, indexed exterior faces only. The top of a seating bank and the
// front of a garage can be filled by a textured surface on the same cuts.
export class BuildingStrip{
 private positions:number[]=[];
 private colors:number[]=[];
 private indices:number[]=[];
 private face(a:T.Vector3,b:T.Vector3,c:T.Vector3,d:T.Vector3,color:number){
   const j=this.positions.length/3,tint=new T.Color(color);
   for(const p of [a,b,c,d]){
     this.positions.push(p.x,p.y,p.z);
     this.colors.push(tint.r,tint.g,tint.b);
   }
   this.indices.push(j,j+1,j+2,j,j+2,j+3);
 }
 add(span:Span,x0:number,x1:number,bottom:number,top:number,color:number,
     {rise=0,slope=0,open}:{rise?:number;slope?:number;open?:'top'|'front'}={}){
   const section=(c:Cut)=>[
     corner(c,x0,bottom),corner(c,x1,bottom+slope),
     corner(c,x1,top+rise),corner(c,x0,top)
   ];
   const a=section(span[0]),b=section(span[1]);
   for(let i=0;i<4;i++){
     if((i===2&&open==='top')||(i===3&&open==='front'))continue;
     const j=(i+1)%4;
     this.face(a[i],a[j],b[j],b[i],color);
   }
   if(span[0].end)this.face(a[3],a[2],a[1],a[0],color);
   if(span[1].end)this.face(b[0],b[1],b[2],b[3],color);
 }
 mesh(){
   const g=new T.BufferGeometry();
   g.setAttribute('position',new T.Float32BufferAttribute(this.positions,3));
   g.setAttribute('color',new T.Float32BufferAttribute(this.colors,3));
   g.setIndex(this.indices);g.computeVertexNormals();
   const mesh=new T.Mesh(g,new T.MeshStandardMaterial({vertexColors:true,roughness:.78}));
   mesh.name='Building shells';mesh.userData.trackShadow=true;
   return mesh;
 }
}
