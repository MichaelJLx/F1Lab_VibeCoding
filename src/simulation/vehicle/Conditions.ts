import type {TyreCompound} from './TyreCompound';

// Nominal weather presets. +X/+Z are the map axes, not the car axes.
// Water is an effective film in mm, not a rainfall rate or a weather feed.
export const conditions={
 dry:{label:'晴天',air:15,road:32,water:0,rain:0,windX:0,windZ:0},
 hot:{label:'高温干地',air:34,road:52,water:0,rain:0,windX:0,windZ:0},
 windy:{label:'有风',air:15,road:32,water:0,rain:0,windX:6,windZ:-3},
 damp:{label:'小雨',air:18,road:21,water:.28,rain:.36,windX:0,windZ:0},
 rain:{label:'大雨',air:14,road:16,water:1.15,rain:1,windX:0,windZ:0},
 windRain:{label:'大雨有风',air:14,road:16,water:1.15,rain:1,windX:6,windZ:-3},
} as const;
export type Condition=keyof typeof conditions;
export type Weather=Readonly<{label:string;air:number;road:number;water:number;rain:number;windX:number;windZ:number;dynamic?:boolean}>;

// Ranges in m/s. Draw once at the scene boundary. Headless benchmarks
// use the nominal conditions above unless given an explicit realisation.
export const windRanges:Record<Condition,readonly [number,number]>={
 dry:[.5,2.4],hot:[1.1,3.5],windy:[5.5,9],damp:[1.7,4.5],rain:[2.4,5.6],windRain:[6.2,9.2]
};
export function sampleWeather(id:Condition,random=Math.random):Weather{
 const [lo,hi]=windRanges[id];
 const speed=lo+(hi-lo)*random(),angle=2*Math.PI*random();
 return {...conditions[id],dynamic:true,windX:speed*Math.sin(angle),windZ:-speed*Math.cos(angle)};
}
export function recommendedTyre(condition:Condition,current:TyreCompound):TyreCompound{
 if(conditions[condition].water>=conditions.rain.water)return 'wet';
 if(conditions[condition].water>0)return 'intermediate';
 return current==='wet'||current==='intermediate'?'soft':current;
}
// Empirical contact loss. A thin film suppresses adhesion even at low speed.
// The dynamic loss rises with water and speed, and falls with tread drainage
// and inflation. Worn grooves evacuate less water. This is not a CFD solver.
export function filmGrip(compound:TyreCompound,water:number,v:number,pressure:number,wear:number){
 if(water<=0)return 1;
 const inter=compound==='intermediate',wet=compound==='wet';
 const drainage=(wet?2.2:inter?.71:.075)*(1-.65*wear);
 const film=water/(water+drainage);
 const speed2=v*v*160/Math.max(100,pressure);
 const lift=speed2*film/(3600+speed2*film);
 const adhesion=1-film*(wet?.40:inter?.42:.54);
 // Deep blocks flex on a drying surface. Keep a crossover between the two treads.
 return adhesion*(1-lift*film*.94);
}
export function waterDrag(water:number,speed:number){
 return water*.0000045*speed*speed;
}
