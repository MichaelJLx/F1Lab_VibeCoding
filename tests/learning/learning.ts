import assert from 'node:assert/strict';
import test from 'node:test';
import {defaultStrategy,rememberGroup,nextStrategy,type GroupMemory} from '../../src/simulation/driving/LapLearning';
import {DriverMemory} from '../../src/simulation/driving/DriverMemory';
import {fastestKerbTrial,kerbTrials,recoveryLine,rememberKerbGroup,sameStrategy} from '../../src/simulation/driving/KerbLine';

test('Spa ranks valid gate times including exit carry, never kerb use',()=>{
 const asphalt={time:12,exit:180,valid:true,cut:0,kerb:false};
 const kerb={...asphalt,cut:1,kerb:true,time:12.02};
 const illegal={...kerb,time:10,exit:210,valid:false};
 assert.equal(fastestKerbTrial([kerb,illegal,asphalt],100),asphalt);
 assert.equal(fastestKerbTrial([illegal],100),undefined);
 const fastExit={...kerb,exit:195};
 assert.equal(fastestKerbTrial([asphalt,fastExit],0),asphalt);
 assert.equal(fastestKerbTrial([asphalt,fastExit],100),fastExit);
 assert.equal(fastestKerbTrial([asphalt,{...kerb,time:12}],100),asphalt);
});

test('Spa explores either side of the winner and temporarily excludes failed strategies',()=>{
 const memory:GroupMemory={step:.2,clean:0,failed:false};
 const safe={...defaultStrategy(),cut:.45},risk={...safe,cut:.65};
 rememberKerbGroup(memory,safe,12,55,false);
 const trials=kerbTrials(memory);
 assert.ok(trials.some(s=>s.late>1.1 && s.pickup>.9 && s.apexGain>.06));
 assert.ok(trials.some(s=>s.cut===0 && !s.entry && !s.exitOffset));
 assert.ok(trials.some(s=>s.cut>safe.cut) && trials.some(s=>s.cut<safe.cut));
 rememberKerbGroup(memory,risk,10,55,true);
 assert.equal(memory.step,.1);
 assert.deepEqual(recoveryLine(memory),safe);
 assert.ok(!kerbTrials(memory).some(s=>sameStrategy(s,risk)));
 for(let i=0;i<3;i++)rememberKerbGroup(memory,safe,12,55,false);
 assert.ok(memory.step<.1 && !memory.avoid);
 const step=memory.step;
 rememberKerbGroup(memory,risk,11.9,55,false);
 assert.ok(memory.step>step);
 assert.deepEqual(memory.best,risk);
});

test('Spa preserves separate La Source benchmarks after pit and rolling approaches',()=>{
 const memory:GroupMemory={step:.2,clean:0,failed:false};
 const slow=defaultStrategy(),rolling={...slow,cut:.7};
 rememberKerbGroup(memory,slow,12,72,false);
 rememberKerbGroup(memory,rolling,11.8,79,false);
 rememberKerbGroup(memory,rolling,12.1,72,false);
 assert.equal(memory.time,12);
 assert.deepEqual(memory.best,slow);
 assert.deepEqual(memory.alternate?.best,rolling);
 rememberKerbGroup(memory,slow,11.9,79,false);
 assert.equal(memory.time,11.8);
 assert.deepEqual(memory.best,rolling);
});

test('group exploration preserves measured best and backs off immediately after an incident',()=>{
 const memory:GroupMemory={step:.2,clean:0,failed:false};const safe=defaultStrategy();
 rememberGroup(memory,safe,12,55,false,[.2,.8]);
 const trial=nextStrategy(memory);assert.ok(trial.late>safe.late&&trial.apexGain>safe.apexGain);
 rememberGroup(memory,trial,12.3,55,false);assert.deepEqual(memory.best,safe);assert.deepEqual(memory.weights,[.2,.8]);assert.ok(memory.step<.2);
 const smaller=memory.step;
 rememberGroup(memory,trial,10,55,true);assert.deepEqual(nextStrategy(memory),safe);assert.equal(memory.step,smaller*.5);assert.equal(memory.time,12);
 rememberGroup(memory,safe,12,55,false);const fast={...nextStrategy(memory),apex:.2};
 rememberGroup(memory,fast,11.9,55,false);assert.deepEqual(memory.best,fast);assert.equal(memory.time,11.9);
 // A rolling-start advantage cannot replace the same-entry benchmark.
 rememberGroup(memory,{...fast,entry:1},10,70,false);assert.deepEqual(memory.best,fast);
});
test('learned groups and lap history remain isolated per circuit',()=>{
 const values=new Map<string,string>();
 Object.defineProperty(globalThis,'localStorage',{configurable:true,value:{getItem:(k:string)=>values.get(k)??null,setItem:(k:string,v:string)=>values.set(k,v)}});
 const a=new DriverMemory('circuit-a',16,8),b=new DriverMemory('circuit-b',14,7);
 rememberGroup(a.groups[0],defaultStrategy(),8,40,false);a.save();
 assert.equal(new DriverMemory('circuit-a',16,8).groups[0].time,8);assert.equal(b.groups[0].best,undefined);
 delete (globalThis as {localStorage?:unknown}).localStorage;
});

test('Spa migrates only its own line model and restores both approach speeds',()=>{
 const key='f1lab.spa.driver.v1',values=new Map<string,string>();
 Object.defineProperty(globalThis,'localStorage',{configurable:true,value:{
   getItem:(k:string)=>values.get(k)??null,setItem:(k:string,v:string)=>values.set(k,v)
 }});
 try{
   const original=new DriverMemory('other',1,1);
   original.laps.push({date:1,sectors:[29,49,29]});
   rememberGroup(original.groups[0],defaultStrategy(),12,50,false);
   original.save();
   values.set(key,values.get('other')!);
   const spa=new DriverMemory(key,1,1);
   assert.deepEqual(spa.laps,original.laps);
   assert.equal(spa.groups[0].time,undefined);
   rememberKerbGroup(spa.groups[0],defaultStrategy(),12,72,false);
   rememberKerbGroup(spa.groups[0],{...defaultStrategy(),cut:.45},11.6,79,false);
   spa.save();
   const restored=new DriverMemory(key,1,1);
   assert.equal(restored.groups[0].alternate?.entrySpeed,72);
   assert.equal(restored.groups[0].best?.cut,.45);
   assert.equal(new DriverMemory('other',1,1).groups[0].time,12);
 }finally{delete (globalThis as {localStorage?:unknown}).localStorage;}
});

import {lineCandidates,selectTrial} from '../../src/simulation/driving/LineSearch';
test('each circuit explores its own linked turns without leaking Spa corner numbers',()=>{
 const best=[.2,.35,.4,.25];
 const choices=lineCandidates(best,[{turn:1,last:2,start:100,end:250}]);
 assert.ok(choices.some(row=>row[1]<.2&&row[2]>.8&&row[0]===best[0]));
 assert.ok(choices.some(row=>row[2]<.2&&row[1]>.8&&row[3]===best[3]));
 assert.deepEqual(best,[.2,.35,.4,.25]);
 assert.equal(new Set(choices.map(row=>row.join(','))).size,choices.length);
});
test('predictive comparison keeps a measured incumbent under noise and rejects invalid shortcuts',()=>{
 const baseline={...defaultStrategy(),valid:true,time:10,exit:144};
 const nominal={...baseline,cut:.3,time:9.999};
 const illegal={...baseline,cut:.8,time:8.4,valid:false};
 const fast={...nominal,time:10.05,exit:167};
 assert.equal(selectTrial([illegal,nominal,baseline],80,baseline),baseline);
 assert.equal(selectTrial([illegal,nominal,baseline,fast],100,baseline),fast);
 assert.equal(selectTrial([illegal],80),undefined);
});
