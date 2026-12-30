export type TyreCompound='soft'|'medium'|'hard'|'intermediate'|'wet';
// Effective tread temperatures (°C), thermal capacity (J/K) and relative
// grip/abrasion for this simulator, not measured Pirelli compound data.
export const tyreCompounds={
 soft:{label:'软胎',color:'#ed3446',grip:1,wear:1,optimal:96,window:8,capacity:8500,rolling:1.04,peakSlip:.09,blanket:70},
 medium:{label:'中性胎',color:'#f5ce36',grip:.98,wear:.73,optimal:100,window:9,capacity:10800,rolling:1,peakSlip:.087,blanket:70},
 hard:{label:'硬胎',color:'#f0f1ed',grip:.96,wear:.52,optimal:104,window:10,capacity:13000,rolling:.96,peakSlip:.085,blanket:70},
 intermediate:{label:'半雨胎',color:'#28bb62',grip:.91,wear:1.14,optimal:76,window:11,capacity:9000,rolling:1.15,peakSlip:.102,blanket:70},
 wet:{label:'全雨胎',color:'#258bed',grip:.80,wear:1.36,optimal:57,window:12,capacity:8800,rolling:1.29,peakSlip:.115,blanket:40},
} as const;
export function tyreGrip(compound:TyreCompound,temperature:number,wear:number){
 const c=tyreCompounds[compound];
 wear=Math.min(1,Math.max(0,wear));
 const cold=Math.max(0,c.optimal-c.window-temperature);
 const hot=Math.max(0,temperature-c.optimal-c.window);
 const thermal=1-Math.min(.19,.000105*cold*cold+.00016*hot*hot);
 // Light early abrasion costs less than running through the tread late in a stint.
 return c.grip*thermal*(1-.115*wear-.185*wear**3);
}
// Dry slick baseline from references/vehicle-dynamics/TUM_racecar.ini.
// Flex is a loss at the wheel. Loose material adds external ploughing
// resistance, which must not be credited as heat retained by the rubber.
export function rollingCoefficient(speed:number){
 return .013*(1+.000033*speed*speed)*Math.min(1,Math.abs(speed)/1.5);
}
export const compounds=Object.keys(tyreCompounds) as TyreCompound[];
export function nextCompound(compound:TyreCompound){
 return compounds[(compounds.indexOf(compound)+1)%compounds.length];
}
