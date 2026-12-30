import {MathUtils} from 'three';

// Simulated shutter time in seconds, independent of the presentation rate.
// Shorten the exposure during pit manoeuvres so the tread stays legible.
export function exposureSeconds(speed:number,cockpit:boolean){
 const pace=MathUtils.smoothstep(speed,10,75);
 return MathUtils.lerp(1/160,cockpit?1/64:1/85,pace)*MathUtils.smoothstep(speed,3,18);
}
