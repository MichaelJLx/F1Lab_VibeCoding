// Spatially compact index ranges over one unchanged set of vertex attributes.
// Bound every vertex, including triangles whose centroid lies in another cell.
export type Tile = {start:number; count:number; x:number; y:number; z:number; radius:number};
export function tileSurface(points:Float32Array, indices:Uint32Array, span=320){
  const cells=new Map<number,number>();
  const tags=new Uint32Array(indices.length/3);
  const counts:number[]=[];
  for(let i=0;i<indices.length;i+=3){
    const a=3*indices[i], b=3*indices[i+1], c=3*indices[i+2];
    const x=Math.floor((points[a]+points[b]+points[c])/(3*span));
    const z=Math.floor((points[a+2]+points[b+2]+points[c+2])/(3*span));
    const key=x+z*65536;
    let id=cells.get(key);
    if(id===undefined){id=cells.size;cells.set(key,id);counts.push(0);}
    tags[i/3]=id;
    counts[id]+=3;
  }
  let start=0;
  const cursor=counts.map(n=>{const at=start;start+=n;return at;});
  const sorted=new Uint32Array(indices.length);
  for(let i=0;i<indices.length;i+=3){
    const id=tags[i/3], j=cursor[id];
    sorted[j]=indices[i];sorted[j+1]=indices[i+1];sorted[j+2]=indices[i+2];
    cursor[id]+=3;
  }
  const tiles=counts.map((count,id)=>{
    const start=cursor[id]-count;
    let minX=Infinity,minY=Infinity,minZ=Infinity,maxX=-Infinity,maxY=-Infinity,maxZ=-Infinity;
    for(let j=start;j<cursor[id];j++){
      const v=3*sorted[j];
      minX=Math.min(minX,points[v]);maxX=Math.max(maxX,points[v]);
      minY=Math.min(minY,points[v+1]);maxY=Math.max(maxY,points[v+1]);
      minZ=Math.min(minZ,points[v+2]);maxZ=Math.max(maxZ,points[v+2]);
    }
    return {start,count,x:(minX+maxX)/2,y:(minY+maxY)/2,z:(minZ+maxZ)/2,
      radius:.01+Math.hypot(maxX-minX,maxY-minY,maxZ-minZ)/2};
  });
  return {indices:sorted,tiles};
}
