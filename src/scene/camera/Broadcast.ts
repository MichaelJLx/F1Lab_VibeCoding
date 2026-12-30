import type {CircuitTrack} from '../../tracks/CircuitTrack';
import {Vector3} from 'three';

type Shot={s:number;eye:Vector3};
const cameras=new WeakMap<CircuitTrack,Shot[]>();

// Keep the surveyed stations. Fill gaps where a long pan would look
// across an infield, through a crest, or into the roof of a tunnel.
function placeCameras(track:CircuitTrack){
 const {trackside,driving}=track.layout;
 const {tunnel}=trackside;
 const stations=driving.cameraStations.slice().sort((a,b)=>a-b);
 const shots:Shot[]=[];
 function add(s:number){
   const side=track.curvature(s)>0?-1:1;
   const bank=side>0?trackside.left:trackside.right;
   const i=Math.floor(s/track.length*track.layout.nodes.length);
   const width=track.width(s,side);
   // Mount on the track-facing lip of the fence instead of embedding
   // the lens in a grandstand, tree belt or the garage frontage.
   const limit=Math.min(bank.sections[i][1],bank.sections[i+1][1])-1.3;
   const inside=tunnel&&s>=tunnel[0]&&s<=tunnel[1];
   const reach=inside?width-.7:Math.max(width-.9,Math.min(width+16,limit));
   const eye=track.point(s,side*reach);
   eye.y+=inside?3.45:5.6+.09*Math.max(0,reach-width);
   shots.push({s,eye});
 }
 function bridge(a:number,b:number){
   if(b-a<104)return;
   const mid=(a+b)*.5;
   const chord=track.point(a).lerp(track.point(b),.5),road=track.point(mid);
   const portal=tunnel&&tunnel.some(s=>s>a&&s<b);
   if(!portal&&b-a<285&&road.y-chord.y<2.7&&Math.hypot(chord.x-road.x,chord.z-road.z)<11)return;
   bridge(a,mid);add(track.wrap(mid));bridge(mid,b);
 }
 stations.forEach((s,i)=>{
   add(s);
   bridge(s,stations[i+1]??stations[0]+track.length);
 });
 return shots;
}

export function broadcastEye(track:CircuitTrack,s:number){
 let shots=cameras.get(track);
 if(!shots){shots=placeCameras(track);cameras.set(track,shots);}
 const station=track.wrap(s);
 let best=shots[0],distance=Infinity;
 for(const shot of shots){
   const d=Math.abs(shot.s-station),arc=Math.min(d,track.length-d);
   if(arc<distance){distance=arc;best=shot;}
 }
 return best.eye;
}
