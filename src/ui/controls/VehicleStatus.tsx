import {useId} from 'react';
import type {CruiseSnapshot} from '../../simulation/driving/Cruise';
import {tyreCompounds} from '../../simulation/vehicle/TyreCompound';
import plan from '../../../vehicles/rb22/instruments/plan-view.json';

const corners=['FL','FR','RL','RR'] as const;
const wheelNames={FL:'左前轮',FR:'右前轮',RL:'左后轮',RR:'右后轮'};
export type PressureUnit='PSI'|'BAR'|'kPa';
export const nextPressureUnit=(unit:PressureUnit):PressureUnit=>unit==='PSI'?'BAR':unit==='BAR'?'kPa':'PSI';
export function pressureReading(kpa:number,unit:PressureUnit){return unit==='PSI'?(kpa/6.894757293).toFixed(1):unit==='BAR'?(kpa/100).toFixed(2):kpa.toFixed(0);}
const clamp=(value:number,low:number,high:number)=>Math.max(low,Math.min(high,Number.isFinite(value)?value:low));
// Continuous sRGB interpolation; physics already damps pressure before publishing.
function spectrum(value:number,stops:readonly (readonly [number,number,number,number])[]){
 const t=clamp(value,stops[0][0],stops.at(-1)![0]);
 const i=Math.max(1,stops.findIndex(stop=>stop[0]>=t)),a=stops[i-1],b=stops[i],f=(t-a[0])/(b[0]-a[0]);
 return `rgb(${[1,2,3].map(c=>Math.round(a[c]+(b[c]-a[c])*f)).join(' ')})`;
}
export const energyColour=(soc:number)=>spectrum(soc,[[0,239,68,68],[.25,242,140,35],[.5,234,179,8],[.75,143,193,47],[1,34,197,94]]);
export const wearColour=(wear:number)=>spectrum(wear,[[0,4,125,93],[25,91,124,38],[55,166,100,3],[80,192,64,24],[100,187,33,50]]);
export const pressureColour=(psi:number)=>spectrum(psi,[[17,77,158,228],[23.2,83,203,173],[29,234,177,76],[38,235,87,80]]);

export function ErsGauge({data,enabled}:{data:CruiseSnapshot;enabled:boolean}){
 const id=useId().replace(/:/g,''),soc=enabled?clamp(data.power?.energy??1,0,1):1;
 const charging=enabled&&data.status==='running'&&(data.power?.electric??0)<-.5&&soc<.99999;
 return <div className={`ers-gauge${charging?' is-charging':''}`} aria-label={`ERS 电量 ${(soc*100).toFixed(1)}%${charging?'，能量回收中':''}`}>
  <div className="ers-caption"><span>ERS <em>{charging?'回收':enabled&&data.status==='paused'?'暂停':enabled&&data.status==='running'&&(data.power?.electric??0)>.5?'部署':enabled?'待命':'满电'}</em></span><strong style={{color:energyColour(soc)}}>{(soc*100).toFixed(1)}<small>%</small></strong></div>
  <svg viewBox="0 0 202 16" role="meter" aria-label="电池电量" aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.round(soc*100)}>
   <defs><clipPath id={id}><rect className="ers-level" width={soc*198} height="16"/></clipPath></defs>
   <g fill="currentColor" opacity=".14">{Array.from({length:20},(_,i)=><rect key={i} x={i*10} y="2" width="8" height="12" rx="1"/>)}</g>
   <g style={{fill:energyColour(soc)}} className="ers-charge" clipPath={`url(#${id})`}>{Array.from({length:20},(_,i)=><rect key={i} x={i*10} y="2" width="8" height="12" rx="1"/>)}</g>
   <path d="M200 5v6" stroke="currentColor" strokeWidth="2" opacity=".4"/>
  </svg>
 </div>;
}
export function wheelReadings(data:Pick<CruiseSnapshot,'compound'|'tyres'>,wearEnabled:boolean){
 const {optimal,window:band}=tyreCompounds[data.compound??'soft'];
 const readings=corners.map(key=>{
   const t=data.tyres?.[key],wear=wearEnabled?clamp(t?.degradation??0,0,100):0;
   const temperature=wearEnabled?t?.temperature??optimal:optimal;
   const state=temperature<optimal-band?'cold':temperature>optimal+band?'hot':'ready';
   return {key,wear,colour:wearColour(wear),temperature,state,pressure:t?.pressure??160,core:wearEnabled?t?.core??temperature:optimal};
 });
 const range=wearEnabled?`工作区间 ${optimal-band}–${optimal+band}°C`:'保持最佳胎温，磨损关闭';
 return {readings,range};
}
export function VehicleStatus({data,wearEnabled,unit='PSI'}:{data:CruiseSnapshot;wearEnabled:boolean;unit?:PressureUnit}){
 const {readings,range}=wheelReadings(data,wearEnabled);
 return <div className="vehicle-status" aria-label="四轮状态">
  <svg className="vehicle-plan" viewBox={plan.viewBox} role="img" aria-label="RB22 俯视图">
   <g className="vehicle-outline" fillRule="evenodd">{['floor','body','cockpit','front-wing','rear-wing'].map(name=><path key={name} className={`plan-${name}`} d={plan.components.find(c=>c.name===name)!.d}/>)}</g>
   {readings.map(({key,colour,pressure})=>{
    const wheel=plan.wheels[key],psi=pressure/6.894757293;
    return <g key={key}><rect className="tyre-pressure-ring" x={wheel.x-wheel.width/2-5} y={wheel.y-wheel.height/2-5} width={wheel.width+10} height={wheel.height+10} rx="9" fill="none" stroke={pressureColour(psi)} strokeWidth="3"/>
     <path className="tyre-fill" d={plan.components.find(c=>c.name===key)!.d} fill={colour}/></g>;
   })}
  </svg>
  {readings.map(({key,wear,colour,temperature,state,pressure:kpa,core})=>{
   const pressure=pressureReading(kpa,unit);
   const label=`${wheelNames[key]} 胎面 ${Math.round(temperature)}°C，胎体 ${Math.round(core)}°C，胎压 ${pressure} ${unit}，磨损 ${wear.toFixed(1)}%`;
   return <div key={key} className={`wheel-status wheel-${key}`} aria-label={label} title={`${label} · ${range}`}>
    <b className="tyre-wear" style={{color:colour}}>{wear.toFixed(1)}<small>%</small></b>
    <div className="wheel-readings">
     <span className="pressure-value">{pressure}<small>{unit}</small></span>
     <span className={`tyre-temperature ${state}`}>{Math.round(temperature)}<small>°C</small></span>
    </div>
   </div>;
  })}
 </div>;
}
