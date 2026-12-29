export type TyreCompound='soft'|'medium'|'hard';
// Effective tread temperatures (°C), thermal capacity (J/K) and relative
// grip/abrasion for this simulator, not measured Pirelli compound data.
export const tyreCompounds={
 soft:{label:'软胎',color:'#ed3446',grip:1,wear:1,optimal:96,window:8,capacity:8500,rolling:1.04,peakSlip:.09},
 medium:{label:'中性胎',color:'#f5ce36',grip:.98,wear:.73,optimal:100,window:9,capacity:10800,rolling:1,peakSlip:.087},
 hard:{label:'硬胎',color:'#f0f1ed',grip:.96,wear:.52,optimal:104,window:10,capacity:13000,rolling:.96,peakSlip:.085},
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
export const nextCompound=(compound:TyreCompound):TyreCompound=>compound==='soft'?'medium':compound==='medium'?'hard':'soft';
