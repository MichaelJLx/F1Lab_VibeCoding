import {readProfile,writeProfile} from './DriverStore';
import type {GroupMemory,Strategy} from './LapLearning';
// Relearn braking and traction after the gearing and thermal model update.
// Past lap times are still loaded for comparison.
const physicsRevision=2;
// Spa stores kerb allowances where other venues use line weights.
const revisionFor=(key:string)=>key==='f1lab.spa.driver.v1'||key.startsWith('f1lab.spa.driver.v1.')?5:4;
function validStrategy(s:Strategy){
 return s && [s.entry,s.apex,s.exitOffset,s.cut,s.late,s.pickup,s.apexGain].every(Number.isFinite);
}
function validGroup(r:GroupMemory){
 const other=r?.alternate;
 return r && Number.isFinite(r.step) && r.step>=.025 && r.step<=1 &&
   (!r.best || validStrategy(r.best)) && (!r.avoid || validStrategy(r.avoid)) &&
   (!other || (validStrategy(other.best) && Number.isFinite(other.time) && Number.isFinite(other.entrySpeed))) &&
   (!r.weights || (Array.isArray(r.weights) && r.weights.every(v=>Number.isFinite(v)&&v>=0&&v<=1)));
}
export type SlideMark={station:number,speed:number,safeSpeed:number,cleanPasses?:number};
export type CornerRecord={lastError?:string,trace?:{entry:number,minimum:number,brakeRelease:number,turnIn:number,pickup:number,full:number},time:number,line:number,pickup:number,caution:number};
const fresh=():CornerRecord=>({time:0,line:0,pickup:0,caution:0});
export class DriverMemory{
 groups:GroupMemory[]=[];
 slides:SlideMark[]=[];
 corners:CornerRecord[]=[];
 laps:{date:number;sectors:number[]}[]=[];
 constructor(private storageKey:string,count=0,groups=0){
   this.groups=Array.from({length:groups},()=>({step:.2,clean:0,failed:false}));
   this.corners=Array.from({length:count},fresh);
   try{
     const saved=JSON.parse(readProfile(this.storageKey)??'null');
     if(Array.isArray(saved?.laps))this.laps=saved.laps.slice(-60);
     if(saved?.physicsRevision!==physicsRevision || saved.revision!==revisionFor(this.storageKey) || saved?.corners?.length!==count)return;
     if(Array.isArray(saved.groups)&&saved.groups.length===groups)
       this.groups=saved.groups.map((r:GroupMemory,i:number)=>validGroup(r)?r:this.groups[i]);
     this.corners=saved.corners.map((r:CornerRecord)=>r && Number.isFinite(r.time)&&r.time>=0&&[r.line,r.pickup,r.caution].every(v=>Number.isFinite(v)&&v>=0&&v<=1)?r:fresh());
     if(Array.isArray(saved.slides))this.slides=saved.slides.filter((p:SlideMark)=>p && Number.isFinite(p.station) && p.station>=0 && Number.isFinite(p.speed) && p.speed>0 && Number.isFinite(p.safeSpeed) && p.safeSpeed>0 && p.safeSpeed<=p.speed);
   }catch{/* Storage can be unavailable in private browsing. */}
 }
 recordSlide(station:number,speed:number){
   const bin=Math.floor(station/50);
   const mark=this.slides.find(p=>Math.floor(p.station/50)===bin);
   const safeSpeed=speed*.94;
   if(mark && mark.safeSpeed<=safeSpeed){
     if(mark.cleanPasses){mark.cleanPasses=0;this.save();}
     return;
   }
   const next={station,speed,safeSpeed,cleanPasses:0};
   if(mark)Object.assign(mark,next);else this.slides.push(next);
   this.save();
 }
 save(){try{writeProfile(this.storageKey,JSON.stringify({revision:revisionFor(this.storageKey),physicsRevision,groups:this.groups,corners:this.corners,laps:this.laps,slides:this.slides}));}catch{/* Keep the session in memory. */}}
}
