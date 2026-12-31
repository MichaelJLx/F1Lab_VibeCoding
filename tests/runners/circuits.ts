import assert from 'node:assert/strict';
import {build as buildLandscape} from '../../src/scene/environment/landscape.worker';
import {landscapeRoute} from '../../src/scene/environment/Landscape';
import {CircuitTrack} from '../../src/tracks/CircuitTrack';
import {circuitData} from '../../src/tracks/CircuitRegistry';
import circuits from '../../src/tracks/generated/circuit-summaries.json';
import {Cruise} from '../../src/simulation/driving/Cruise';
import {conditions,sampleWeather,recommendedTyre,type Condition} from '../../src/simulation/vehicle/Conditions';
import {RacingLine} from '../../src/simulation/driving/RacingLine';
Object.assign(globalThis,{document:{createElement:()=>({getContext:()=>({fillRect(){},fillText(){}})})}});
// Route lifecycle regression. The separate Spa run exercises the full candidate planner.
const dynamic=process.argv.includes('--dynamic');
const allConditions=process.argv.includes('--conditions');
const selected=process.argv.find(arg=>arg.startsWith('--track='))?.slice(8);
if(selected)assert.ok(circuits.some(c=>c.id===selected),'unknown circuit '+selected);
const weather=process.argv.find(arg=>arg.startsWith('--weather='))?.slice(10) as Condition|undefined;
if(weather)assert.ok(Object.hasOwn(conditions,weather),'unknown condition '+weather);
const presets:Condition[]=weather?[weather]:allConditions?Object.keys(conditions) as Condition[]:['dry'];
for(const condition of presets)for(const {id} of circuits){
 if(selected && selected!==id)continue;
 const track=new CircuitTrack(circuitData(id),false),line=new RacingLine(track),car=new Cruise(track,line);
 if(process.argv.includes('--contacts')){
   const {barriers,kinds,verge,shoulders}=buildLandscape(landscapeRoute(track));
   track.installCollisionData({barriers,kinds,verge,shoulders});
   assert.equal(kinds.length,barriers.length/8);
   assert.ok(barriers.length && shoulders.size,id+' physical trackside data');
 }
 if(!process.argv.includes('--plan'))car.queue.stageNextLap=()=>{};
 const pit=track.pit!;
 assert.ok(pit && pit.entry<0 && pit.exit>0,id+' pit lane');
 for(const s of track.layout.pit.approach.kind==='junction'?[pit.entry,pit.exit]:[]){
   assert.ok(pit.point(s).distanceTo(track.point(s))<.005,id+' junction position');
   const tangent=pit.point(s+1).sub(pit.point(s-1)).normalize();
   assert.ok(tangent.dot(track.point(s+1).sub(track.point(s-1)).normalize())>.99,id+' junction tangent');
 }
 for(let s=pit.entry+2;s<pit.exit-2;s+=5){
   const p=pit.point(s),height=track.getSurfaceHeightAt(p);
   assert.ok(height!==undefined&&Math.abs(height-p.y)<.12,id+' pit surface support '+s);
 }
 if(allConditions||weather||dynamic){
   // Repeatable base wind, with the same evolving gusts and film as the UI.
   const base=dynamic?sampleWeather(condition,()=>.42):conditions[condition];
   car.setCondition(condition,recommendedTyre(condition,'soft'),base);
   car.wearEnabled=true;car.energyEnabled=true;
 }
 const wet=car.weather.water>0;
 car.lapCount=1;car.toggle();let resets=0,last=false;
 for(let i=0;i<60*1400&&car.status!=='complete';i++){
   car.tick(1/60);if(car.recovering&&!last)resets++;last=car.recovering;
   assert.ok(Number.isFinite(car.speed),id+' finite speed');
   if(allConditions||weather||dynamic){
     assert.ok(!car.invalidLap,id+' '+condition+' clean lap at '+car.s);
     if(wet)assert.equal(car.aeroZone,0,id+' wet aero');
   }
   if(!car.flying){
     if(!wet && id==='be-1925' && car.lap===1 && car.s>=track.profile.zones[0].start){
       if(car.s>track.profile.zones[0].start+1)assert.equal(car.aeroZone,1,'Spa flying lap approach');
     }else assert.equal(car.aeroZone,0,id+' base aero outside flying laps');
     assert.ok(car.gearbox.electricKw<=0,id+' no ERS deployment outside flying laps');
   }
 }
 assert.equal(car.status,'complete',id+' completes pit-out / lap / pit-in');
 assert.equal(resets,0,id+' stays on track');assert.equal(car.history.length,1,id+' valid lap');
 const [s1,s2,total]=car.history[0];assert.ok(s1>0&&s2>s1&&total>s2,id+' three timing sectors');
 console.log(id, 'OK', total.toFixed(3)+' s', track.profile.turns.length+' turns',condition);
 car.dispose();line.dispose();track.dispose();
}
