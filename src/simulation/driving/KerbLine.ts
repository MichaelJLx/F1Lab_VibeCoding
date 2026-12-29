import {MathUtils} from 'three';
import type {CircuitTrack} from '../../tracks/CircuitTrack';
import type {Strategy,GroupMemory} from './LapLearning';
import {defaultStrategy,rememberGroup} from './LapLearning';

// Spa only. The other tracks do not yet have calibrated reference speeds
// and a measured seed for the curvature solver.
export const kerbPlannerEnabled=(track:CircuitTrack)=>track.id==='be-1925' && !!track.layout.reference;

const clamp01=(x:number)=>MathUtils.clamp(x,0,1);
const attack=(cut:number,apexGain=.05,late=.8,pickup=.6):Strategy=>
 ({...defaultStrategy(),cut,late,pickup,apexGain});

export function recoveryLine(record:GroupMemory){
 if(record.best && (!record.avoid || !sameStrategy(record.best,record.avoid)))return {...record.best};
 return attack(.35,0,0,0);
}

// Always run the asphalt-only control and the incumbent under the same
// conditions. Explore both sides of the measured solution, independently
// changing entry/exit use, throttle pickup and brake release.
export function kerbTrials(record:GroupMemory,hairpin=false){
 const best=record.best??attack(.84);
 const step=record.step;
 const pace=hairpin?attack(.84,.04,.7,.45):best;
 const options=[
   {...best},
   ...(record.alternate?[{...record.alternate.best}]:[]),
   ...[0,.45,.84,.92].map(cut=>({...pace,entry:0,exitOffset:0,cut})),
   // Test a late trail-brake and an early drive out separately, then
   // combine them. Keep the option to sacrifice a tight first apex.
   attack(.92,.055,.85),
   attack(.92,.063,1.23,.6),attack(.84,.054,.85,1),
   hairpin?attack(.92,.045,.94,.58):attack(.92,.073,1.18,.92),
   attack(.84,0,0,0),attack(.68,.025,.4,.3),
   {...best,cut:clamp01(best.cut-step)},
   {...best,cut:clamp01(best.cut+step)},
   {...best,entry:MathUtils.clamp(best.entry-step,-1,1),exitOffset:MathUtils.clamp(best.exitOffset+step,-1,1)},
   {...best,entry:MathUtils.clamp(best.entry+step,-1,1),exitOffset:MathUtils.clamp(best.exitOffset-step,-1,1)},
   {...best,late:Math.min(1.25,best.late+step),pickup:clamp01(best.pickup+step),apexGain:Math.min(.08,best.apexGain+step*.05)},
   {...best,late:Math.max(0,best.late-step),pickup:clamp01(best.pickup-step),apexGain:Math.max(0,best.apexGain-step*.05)}
 ];
 // Tight exits can spin the driven wheels. Compare the same widths
 // with a progressively gentler throttle map, including a zero-cut run.
 if(hairpin)options.push(...[0,.45,.92].map(cut=>attack(cut,0,0,0)));
 return options.filter((s,i)=>options.findIndex(t=>sameStrategy(s,t))===i &&
   (!record.avoid || !sameStrategy(record.avoid,s)));
}

export function rememberKerbGroup(record:GroupMemory,strategy:Strategy,cost:number,entry:number,incident:boolean){
 if(!incident && (!Number.isFinite(cost)||cost<=0||!Number.isFinite(entry)))return;
 // A flying approach to La Source is faster than the one after the
 // out lap. Keep both benchmarks so neither can freeze the other.
 if(!incident && record.best && record.time!==undefined && record.entrySpeed!==undefined &&
    Math.abs(record.entrySpeed-entry)>=3){
   const other=record.alternate;
   record.alternate={best:record.best,time:record.time,entrySpeed:record.entrySpeed};
   if(other && Math.abs(other.entrySpeed-entry)<3)Object.assign(record,other);
   else {delete record.best;delete record.time;delete record.entrySpeed;}
 }
 const previous=record.time;
 rememberGroup(record,strategy,cost,entry,incident);
 if(incident){
   record.avoid={...strategy};
   return;
 }
 if(record.clean>=3)delete record.avoid;
 if(previous===undefined || !record.best)return;
 // Narrow the search when the incumbent holds, expand after a real gain.
 if(record.time!==undefined && record.time<previous-.01)record.step=Math.min(.3,record.step*1.15);
 else if(record.clean%2===0)record.step=Math.max(.025,record.step*.8);
}

export function sameStrategy(a:Strategy,b:Strategy){
 return a.cut===b.cut && a.entry===b.entry && a.exitOffset===b.exitOffset && a.apex===b.apex &&
   a.late===b.late && a.pickup===b.pickup && a.apexGain===b.apexGain;
}

// Add only the cost of carrying the exit velocity down the following
// straight. Kerb contact, maximum speed and path length earn no points.
export function groupCost(time:number,exitSpeed:number,run:number){
 const distance=MathUtils.clamp(run,0,120);
 return time+2*distance/Math.max(1,exitSpeed+Math.sqrt(exitSpeed**2+2*6*distance));
}

// The telemetry field 'exit' is in km/h. Keep the incumbent on a tie.
export function fastestKerbTrial<T extends {valid:boolean,time:number,exit:number}>(trials:T[],run:number){
 let best:T|undefined,minimum=Infinity;
 for(const trial of trials){
   if(!trial.valid)continue;
   const cost=groupCost(trial.time,trial.exit/3.6,run);
   if(cost<minimum){minimum=cost;best=trial;}
 }
 return best;
}

export function kerbPath(track:CircuitTrack,region:(s:number)=>number,speed:(s:number)=>number,
 cut:number[],entry:number[],exit:number[]){
 const {nodes,reference}=track.layout,n=nodes.length;
 const x=new Float64Array(n),z=new Float64Array(n),dx=new Float64Array(n),dz=new Float64Array(n);
 const left=new Float64Array(n),right=new Float64Array(n),offset=new Float64Array(n);
 for(let i=0;i<n;i++){
   const {s}=nodes[i],center=track.point(s),normal=track.point(s,1).sub(center);
   dx[i]=normal.x;dz[i]=normal.z;
   const j=region(s),inside=Math.sign(track.curvature(s,30));
   const transition=MathUtils.smootherstep(s-track.profile.turns[j],-30,30);
   const outer=clamp01(cut[j]+MathUtils.lerp(entry[j],exit[j],transition));
   // Reserve 0.95 m for the car and 0.20 m for steering error. Keep
   // extra room on the loaded, outside tyres at high speed.
   const limit=(side:number,width:number)=>{
     const use=inside===side?cut[j]:outer*(speed(s)>57 ? .58 : .88);
     return width-1.15+track.curbWidth(s,side)*use;
   };
   left[i]=limit(1,nodes[i].widthLeft);right[i]=-limit(-1,nodes[i].widthRight);
   const d=offset[i]=reference!.fastOffsets[i];
   x[i]=center.x+d*dx[i];z[i]=center.z+d*dz[i];
 }
 // Equalise signed curvature over progressively shorter chords. Move
 // laterally within each road section only. Keep the timing seam fixed.
 function bend(a:number,b:number,c:number){
   const u=x[b]-x[a],v=z[b]-z[a],w=x[c]-x[b],y=z[c]-z[b];
   const norm=Math.sqrt((u*u+v*v)*(w*w+y*y)*((u+w)**2+(v+y)**2));
   return 2*(v*w-u*y)/Math.max(1e-6,norm);
 }
 for(const h of [12,8,5,3,2,1])for(let pass=0;pass<40;pass++){
   for(let j=30;j<n-30;j++){
     const i=pass%2?n-j:j,a=i-h,c=i+h;
     const ab=(x[i]-x[a])**2+(z[i]-z[a])**2,bc=(x[c]-x[i])**2+(z[c]-z[i])**2;
     const target=(bend(a-h,a,i)+bend(i,c,c+h))/2;
     const change=MathUtils.clamp((bend(a,i,c)-target)*Math.sqrt(ab*bc)*.29,-.35,.35);
     const delta=MathUtils.clamp(offset[i]+change,right[i],left[i])-offset[i];
     offset[i]+=delta;x[i]+=delta*dx[i];z[i]+=delta*dz[i];
   }
 }
 return nodes.map(({s},i)=>track.point(s,offset[i]));
}
