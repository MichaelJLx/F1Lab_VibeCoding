import type {CircuitTrack} from '../../tracks/CircuitTrack';
export type Route={length:number;nodes:number[][];pit:number[][];entry:number;divider:number[][]};
export type SurfaceBatch={positions:Float32Array;normals?:Float32Array;colors:Uint8Array;uv:Float32Array;indices:Uint32Array};
export type Landscape={terrain:SurfaceBatch;verge:SurfaceBatch;wall:SurfaceBatch;net:SurfaceBatch;trees:Float32Array};

// Match the existing pit fence posts at both ends of the La Source island.
export function ardennesRoute(track:CircuitTrack):Route{
 const divider:number[][]=[];
 for(let s=180;s<=288;s+=4){
   const foot=track.pit.dividerFoot(s);
   if(foot)divider.push(foot.toArray());
 }
 return {length:track.length,entry:track.pit.entry,pit:track.layout.pit.surfacePoints,divider,
   nodes:track.layout.nodes.map(node=>[...track.point(node.s).toArray(),node.widthLeft,node.widthRight])};
}
