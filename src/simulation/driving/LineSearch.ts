import type {CornerGroup} from '../../tracks/CircuitData';
import type {Strategy} from './LapLearning';
import {fastestKerbTrial,groupCost,sameStrategy} from './KerbLine';

// Form candidate lines from each circuit's own linked corners. A compromise
// apex may be quicker than the independent optimum in two consecutive bends.
export function lineCandidates(best:number[],groups:CornerGroup[]){
 const choices=[best,best.map(()=>0),best.map(()=>1)];
 for(const direction of [-1,1]){
   const linked=best.slice(),alternate=best.slice();
   for(const {turn,last} of groups){
     if(turn===last)continue;
     for(let j=turn;j<=last;j++){
       linked[j]=.5+direction*.4*(2*(j-turn)/(last-turn)-1);
       alternate[j]=.5+direction*((j-turn)%2?.3:-.3);
     }
   }
   choices.push(linked,alternate,best.map(w=>Math.round(10*Math.max(0,Math.min(1,w+.2*direction)))/10));
 }
 const seen=new Set<string>();
 return choices.filter(row=>{
   const key=row.join(',');
   if(seen.has(key))return false;
   seen.add(key);return true;
 });
}

type Result=Strategy&{valid:boolean;time:number;exit:number};
// A measured strategy is also rolled out under today's tyre state. Require
// a gain larger than integration noise before replacing it. Entry validity
// is never traded away for lap time.
export function selectTrial<T extends Result>(trials:T[],run:number,incumbent?:Strategy){
 const eligible=trials.filter(t=>t.valid && t.time>0 && t.exit>0);
 const best=fastestKerbTrial(eligible,run);
 if(!best || !incumbent)return best;
 const baseline=eligible.find(t=>sameStrategy(t,incumbent));
 const score=(t:T)=>groupCost(t.time,t.exit/3.6,run);
 return baseline && score(baseline)-score(best)<.002?baseline:best;
}
