import * as T from 'three';
import type {CircuitTrack} from '../../tracks/CircuitTrack';

// Fallback for circuits without recorded telemetry. Limit the squared
// corner speed by lateral acceleration, then propagate braking backwards
// and pickup forwards across the seam. This never edits the driving plan.
function speedEnvelope(track:CircuitTrack){
 const n=Math.ceil(track.length/5),step=track.length/n;
 const v2=Float32Array.from({length:n},(_,i)=>
   Math.min(91**2,25/Math.max(.002,Math.abs(track.curvature(i*step,18)))));
 for(const [direction,limit] of [[-1,34],[1,9]]){
   for(let k=0;k<2*n;k++){
     const i=direction>0?k%n:n-1-k%n;
     v2[i]=Math.min(v2[i],v2[(i-direction+n)%n]+2*limit*step);
   }
 }
 return Array.from(v2,(v,i)=>({s:i*step,speed:Math.sqrt(v)}));
}

// Rubber represents many laps. A change of weather must not move it.
function trackUsage(track:CircuitTrack){
 const samples=track.layout.reference?.speed??speedEnvelope(track),lap=track.length;
 const speed=new Float32Array(Math.ceil(lap));
 if(!samples.length)return speed;
 let k=0;
 for(let i=0;i<speed.length;i++){
   while(k<samples.length&&samples[k].s<i)k++;
   const a=samples[k-1]??samples[samples.length-1],b=samples[k]??samples[0];
   const from=k===0?a.s-lap:a.s,to=k===samples.length?b.s+lap:b.s;
   speed[i]=T.MathUtils.lerp(a.speed,b.speed,T.MathUtils.clamp((i-from)/Math.max(.001,to-from),0,1));
 }
 return speed;
}

export function bindTrackWear(track:CircuitTrack,edge:T.Mesh,path?:T.CatmullRomCurve3){
 const speed=trackUsage(track),n=speed.length;
 const at=(s:number)=>speed[(Math.round(s)+n)%n];
 const road=track.road.geometry,uv=road.getAttribute('uv'),a=road.getAttribute('position');
 // A kerb has duplicate stations at the vertical lips. Read the matching
 // cross-section directly; a linear walk would repeatedly backtrack there.
 const station=new Map<number,number>();
 // Reference circuits already encode the racing line in the road UVs.
 // The other paths are parameterised in centreline metres, not arc length.
 const centre=new Float32Array(uv.count/2),sample=new T.Vector3();
 // Paving joins stay parallel to the laid lane, even where a driver cuts across it.
 const across=new Float32Array(uv.count);
 const cycles=Math.round(track.length/292)/track.length;
 for(let i=0;i<uv.count;i+=2){
   const s=uv.getY(i)*2;
   station.set(s,i);
   across[i]=uv.getX(i)-uv.getX(i+1);across[i+1]=-across[i];
   if(!track.layout.reference?.lineOffsets&&path){
     path.getPoint(s/track.length,sample);
     const dx=a.getX(i)-a.getX(i+1),dz=a.getZ(i)-a.getZ(i+1);
     centre[i/2]=uv.getX(i)*2+((sample.x-a.getX(i))*dx+(sample.z-a.getZ(i))*dz)/((uv.getX(i)-uv.getX(i+1))*2);
   }
 }
 road.setAttribute('roadAcross',new T.BufferAttribute(across,1));
 for(const mesh of [track.road,edge,track.curbs]){
   const g=mesh.geometry,points=g.getAttribute('position'),coords=g.getAttribute('uv');
   const values=new Float32Array(points.count*4);
   for(let i=0;i<points.count;i++){
     // Four paint vertices per pair of road vertices. Project onto the
     // same transverse axis for the tyre path, including tapered ramp ends.
     const j=mesh===track.curbs?station.get(coords.getX(i))!:
       mesh===edge?2*Math.floor(i/4):i-i%2;
     const s=uv.getY(j)*2,span=(uv.getX(j)-uv.getX(j+1))*2;
     const dx=points.getX(i)-a.getX(j),dz=points.getZ(i)-a.getZ(j);
     const x=uv.getX(j)*2+(dx*(a.getX(j)-a.getX(j+1))+dz*(a.getZ(j)-a.getZ(j+1)))/span;
     const before=at(s-16),after=at(s+16);
     const braking=T.MathUtils.smoothstep((before*before-after*after)/64,1.4,28);
     const corner=1-T.MathUtils.smoothstep(at(s),32,80);
     values[i*4]=x-centre[j/2];
     values[i*4+3]=s*cycles;
     values[i*4+1]=braking;
     values[i*4+2]=.23+.47*corner+.3*Math.max(braking,T.MathUtils.smoothstep(after-before,1,8));
   }
   g.setAttribute('trackLane',new T.BufferAttribute(values,4));
 }
 // Pit and grid paint can share the shader but have no racing groove.
 track.group.traverse(o=>{
   if(!(o instanceof T.Mesh)||!['paint','road'].includes(o.material?.finish)||o.geometry.hasAttribute('trackLane'))return;
   if(o.material.finish==='road')o.geometry.setAttribute('roadAcross',new T.BufferAttribute(new Float32Array(o.geometry.attributes.position.count),1));
   o.geometry.setAttribute('trackLane',new T.BufferAttribute(new Float32Array(o.geometry.attributes.position.count*4),4));
 });
}

export const transfer=`
 float axle=abs(laneWear.x);
 float width=.32+.46*laneWear.y;
 float wheel=1.-smoothstep(.02,width+.3,abs(axle-.84));
 float line=1.-smoothstep(.68,2.25+laneWear.y,axle);
 float usage=laneWear.z*(.61*wheel+.39*line);
`;

// Seamless world-space aggregate and patches, separate longitudinal roller
// marks in road metres. Suppress isolated glints once a stone is subpixel.
export const laneAsphalt=transfer+`
 float area=abs(dFdx(pavement.x)*dFdy(pavement.y)-dFdy(pavement.x)*dFdx(pavement.y));
 float clearChip=1.-smoothstep(.00012,.0032,area);
 vec2 bed=mat2(.8,-.6,.6,.8)*pavement*.196;
 vec3 coarse=stoneReady?texture2D(stoneColor,bed).rgb:vec3(.06);
 float chips=clamp((coarse.g-.06)*11.,-.56,.65);
 vec3 streak=texture2D(drainage,vec2(laneWear.x*.063,laneWear.w)).rgb;
 float polish=clamp(usage*(.55+.8*streak.g+.45*(streak.b-.5)),0.,1.);
 float wash=smoothstep(.33,.72,low.r*.66+high.r*.34);
 float batch=smoothstep(.41,.61,low.g+.12*(high.g-.5));
 float dust=smoothstep(2.,5.,axle)*smoothstep(.41,.68,high.b);
 // Fine black rubber is deposited in braking zones. The high-frequency
 // component and paving seams fade with screen footprint.
 float lateral=fwidth(roadMetres);
 float brake=laneWear.y*wheel*smoothstep(.35,.72,streak.g+.19*(high.r-.5));
 float marbles=dust*clearChip*smoothstep(.38,.72,abs(grain)*.64+chips*.32);
 float edge=abs(fract((roadMetres+.013*(high.b-.5))/3.65)-.5)*3.65;
 float joint=(1.-smoothstep(.003,.026+lateral*.41,edge))*(1.-smoothstep(.014,.068,lateral));
 joint*=smoothstep(.31,.72,low.b+.25*(high.b-.5));
 float aged=.91-.18*batch+.15*wash+.11*(high.g-.5);
 float grit=clamp(.43*grain+.82*chips,-.65,.65);
 diffuseColor.rgb*=mix(vec3(.94,.964,1.),vec3(1.07,1.02,.957),wash);
 diffuseColor.rgb*=1.-.35*brake-.47*marbles-.33*joint;
 diffuseColor.rgb*=vec3(.99,1.,.967)*aged*(1.-.52*polish+.11*dust);
 diffuseColor.rgb*=1.+.83*chips+.68*grit*clearChip+.19*(streak.g-.5);
 roughnessFactor=clamp(.765+.14*wash-.098*batch-.22*polish+.26*grit+.06*dust-.072*brake+.08*marbles,.39,.97);
 vec2 turn=stoneReady?texture2D(stoneNormal,bed).xy-.5:vec2(0.);
 bump=(stone*(.68+.44*clearChip)+mat2(.8,.6,-.6,.8)*turn*1.46)*(1.-.31*polish);
`;

export const weatheredConcrete=`
 vec3 faceNoise=texture2D(drainage,(vPoint.xz+vPoint.y*vec2(.23,.84))*.12).rgb;
 float soot=1.-smoothstep(.04,.52,finishUV.y);
 float fade=.84+.21*faceNoise.r+.12*(faceNoise.b-.5);
 float runoff=smoothstep(.58,.81,faceNoise.g+.14*(faceNoise.b-.5));
 diffuseColor.rgb*=fade*(1.-.21*soot-.08*runoff);
 diffuseColor.rgb*=mix(vec3(1.),vec3(1.06,.956,.86),soot*runoff);
 roughnessFactor=clamp(roughnessFactor+.05*runoff-.045*wet*soot,.18,1.);
`;

export const garageGlass=`
 if(glass){
   // Distant forest and sky reflected in the recessed glass. The horizon
   // changes with the viewing angle, but the frame remains on the wall.
   vec3 reflected=reflect(-normalize(vViewPosition),normal)*mat3(viewMatrix);
   float forest=texture2D(drainage,reflected.xz*.79).g;
   float horizon=smoothstep(-.01,.15,reflected.y+.12*(forest-.5));
   float reveal=smoothstep(.5,.69,finishUV.y)*(1.-smoothstep(.85,1.,finishUV.y));
   vec3 sky=mix(vec3(.016,.033,.031),vec3(.12,.184,.226),horizon);
   diffuseColor.rgb=mix(diffuseColor.rgb*.48,sky,.55*reveal);
   roughnessFactor=.235+.09*dust;
 }else diffuseColor.rgb*=.77+.21*dust;
`;
