import type {Tile} from './SurfaceTiles';
import type {Woodland} from './SpaWoodland';
import type {Trackside,TracksideProfile} from '../../tracks/CircuitData';
import type {CircuitTrack} from '../../tracks/CircuitTrack';
import type {ShoulderIndex} from '../../tracks/TrackSurface';
export type Route=Pick<Trackside,'ground'|'garage'|'splitPaddock'|'relief'|'kerbColors'|'pitTunnel'|'pitRamp'|'tunnel'> & {stands?:Trackside['stands'];id:string;roadVertices:Float32Array;roadStations:Float32Array;kerbVertices:Float32Array;pitVertices:Float32Array;halfWidth:number;left:TracksideProfile;right:TracksideProfile;length:number;nodes:number[][];pit:number[][];entry:number;divider:number[][];pitWall:number[][]};
export type SurfaceBatch={tiles?:Tile[];renderIndices?:Uint32Array;footprint?:Float32Array;edgeDistances?:Float32Array;finish?:Uint8Array;positions:Float32Array;normals?:Float32Array;colors:Uint8Array;uv:Float32Array;indices:Uint32Array};
type TextureData={pixels:Uint8Array;width:number;height:number};
export type SceneryMaps={atlas:TextureData;crowns:TextureData};
export type Landscape={woodland:Woodland;foliage:SurfaceBatch;terrain:SurfaceBatch;verge:SurfaceBatch;wall:SurfaceBatch;net:SurfaceBatch;barriers:Float32Array;kinds:Uint8Array;shoulders:ShoulderIndex};

// Match the existing pit fence posts at both ends of the La Source island.
export function landscapeRoute(track:CircuitTrack):Route{
 const divider:number[][]=[];
 const {left,right,garage,ground,relief,splitPaddock,kerbColors}=track.layout.trackside;
 if(splitPaddock)for(let s=180;s<=288;s+=4){
   const foot=track.pit.dividerFoot(s);
   if(foot)divider.push(foot.toArray());
 }
 const local=(profile:TracksideProfile):TracksideProfile=>({
   ...profile,alignments:profile.alignments?.map(line=>line.map(([s,x,z])=>{
     const p=track.spawn.clone().set(x,0,z).sub(track.spawn);
     return [s,p.dot(track.startLeft),p.dot(track.startForward)];
   }))
 });
 const uv=track.road.geometry.getAttribute('uv');
 const roadStations=Float32Array.from({length:uv.count/2},(_,i)=>uv.getY(2*i)*2);
 // The approach trajectory may still be on the racing surface. Extending
 // the service apron along that part cuts across the inside of the chicane.
 const entry=track.layout.pit.surfaceStart;
 const pit=track.pit.surfaceCenters.slice(entry-track.pit.entry).map(p=>p.toArray());
 return {id:track.id,stands:track.layout.trackside.stands,tunnel:track.layout.trackside.tunnel,roadStations,roadVertices:track.road.geometry.getAttribute('position').array as Float32Array,
   kerbVertices:track.curbs.geometry.getAttribute('position').array as Float32Array,
   pitWall:splitPaddock?[]:track.pit.dividerSegments().map(r=>[...r.start.toArray(),...r.end.toArray()]),
   pitRamp:track.layout.trackside.pitRamp,pitTunnel:track.layout.trackside.pitTunnel,pitVertices:track.pitVertices,garage,ground,relief,splitPaddock,kerbColors,halfWidth:track.pit.halfWidth,left:local(left),right:local(right),length:track.length,entry,pit,divider,
   nodes:track.layout.nodes.map(node=>[...track.point(node.s).toArray(),node.widthLeft,node.widthRight])};
}
