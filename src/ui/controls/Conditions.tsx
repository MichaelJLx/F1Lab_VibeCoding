import {useSyncExternalStore} from 'react';
import type {TelemetryStore} from '../telemetry/TelemetryStore';
import {conditions,windRanges,type Weather,type Condition} from '../../simulation/vehicle/Conditions';

const presets=Object.keys(conditions) as Condition[];
// Arrow points downwind on the X/Z track map, not relative to the car.
function direction(w:Weather){return (Math.atan2(w.windX,-w.windZ)*180/Math.PI+360)%360;}
function description(id:Condition,weather?:Weather){
 const {label,air,road,water,windX,windZ}=weather??conditions[id];
 const wind=Math.hypot(windX,windZ);
 const flow=weather?wind.toFixed(1)+' m/s · 吹向 '+Math.round(direction(weather))%360+'°（地图上方为 0°，顺时针）':windRanges[id].join('–')+' m/s';
 const detail=' · 风速 '+flow+(water?' · 水膜 '+water.toFixed(2)+' mm':'');
 return label+' · 气温 '+air+'°C · 路温 '+road+'°C'+detail;
}
export function Conditions({value,store,disabled,change}:{value:Condition;store:TelemetryStore;disabled:boolean;change:(id:Condition)=>void}){
 const weather=useSyncExternalStore(store.subscribe,store.getWeather,store.getWeather);
 const preset=conditions[value];
 return <label className="session-conditions" title={description(value,weather)+(disabled?' · 当前不可切换':' · 切换干湿路面时自动匹配轮胎')}>
   <svg viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" strokeLinecap="round" strokeWidth="1.8">
     {preset.water>0?<path d="M6 14a4 4 0 1 1 0-8 6.4 6.4 0 0 1 12 1 3.5 3.5 0 0 1 0 7H6ZM8 17l-1 3m6-3-1 5m6-5-1 3"/>:
      value==='windy'?<path d="M3 8h9a3 3 0 1 0-3-3M3 12h16a3 3 0 1 0-3-3M5 16h9a3 3 0 1 1-3 3"/>:
      <><circle cx="12" cy="12" r="4"/><path d="M12 2v2m0 16v2M2 12h2m16 0h2M5 5l1.5 1.5m11 11L19 19M5 19l1.5-1.5m11-11L19 5"/></>}
   </svg>
   {preset.label}<small>路温 {preset.road}°C</small>
   {weather&&<span className="wind-speed"><i aria-hidden="true" style={{transform:'rotate('+direction(weather)+'deg)'}}>↑</i>{Math.hypot(weather.windX,weather.windZ).toFixed(1)} m/s</span>}
   <select aria-label="天气" value={value} disabled={disabled} onChange={e=>{change(e.target.value as Condition);e.currentTarget.blur();}}>
     {presets.map(id=><option key={id} value={id}>{description(id)}</option>)}
   </select>
 </label>;
}
