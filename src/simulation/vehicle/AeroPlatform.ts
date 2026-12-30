import rig from '../../../vehicles/rb22/rig/suspension.json';
import projection from '../../../vehicles/rb22/rig/aero-projections.json';

// Model-space floor samples in metres; ground effect coefficients are estimates.
export const staticDrop=.043;
export const staticRake=.22*Math.PI/180;
export const rootClearance=.012/1.25;
export const pivotHeight=.30;
// Uniform pressure over the projected side silhouette is an approximation.
// Its centroid is relative to mid-wheelbase, not the sprung mass centre.
export const sideCentre={z:projection.sideCentreZ,height:projection.sideCentreHeight+rootClearance-staticDrop};
const halfWidth=projection.floorRmsHalfWidth;
export const floorSamples=rig.probes;
export const frontStation=floorSamples[0][2],rearStation=floorSamples[floorSamples.length-1][2];
function clearance([,y,z]:number[]){
 return rootClearance+pivotHeight-staticDrop+(y-pivotHeight)*Math.cos(staticRake)-z*Math.sin(staticRake);
}
export const nominalGap={front:clearance(floorSamples[0]),rear:clearance(floorSamples[floorSamples.length-1])};
// Reference efficiency to the flat plank rather than its upturned ends.
const heightMap=[[0,.76],[.006,.94],[.018,1.045],[.035,1.06],[.075,1],[.12,.88],[.18,.80]];
function floorEfficiency(gap:number){
 for(let i=1;i<heightMap.length;i++){
   const [x,y]=heightMap[i], [a,b]=heightMap[i-1];
   if(gap<x){const t=Math.max(0,(gap-a)/(x-a));return b+(y-b)*t*t*(3-2*t);}
 }
 return heightMap[heightMap.length-1][1];
}
// Coefficients below include reference area (m²). Wing travel is the
// measured actuator opening, independent of the driver's mode request.
export function platformForces(speed:number,opening:number,frontGap:number,rearGap:number,beta=0,density=1.225,roll=0){
 const wing=Math.max(0,Math.min(1,opening));
 const q=.5*density*speed*speed;
 // At large crosswind angles only the streamwise component feeds the
 // wings and floor. Do not generate inverted wing loads in a tailwind.
 const along=Math.cos(beta);
 const liftQ=q*Math.max(0,along)**2;
 const cross=Math.sin(beta),slip=Math.min(1,cross*cross/.03);
 const frontWing=(1.05-.45*wing)*(1-.04*slip);
 const rearWing=(1.35-.70*wing)*(1-.07*slip);
 // Two strips preserve the second moment of the model's floor planform.
 // Positive roll raises the left (+X) side. Unequal suction also rolls the car.
 const edge=halfWidth*Math.sin(roll);
 const frontLeft=floorEfficiency(frontGap+edge),rearLeft=floorEfficiency(rearGap+edge);
 const frontRight=edge===0?frontLeft:floorEfficiency(frontGap-edge);
 const rearRight=edge===0?rearLeft:floorEfficiency(rearGap-edge);
 const frontScale=.5*1.15*(1-.035*slip),rearScale=.5*1.45*(1-.07*slip);
 const frontFloor=frontScale*(frontLeft+frontRight),rearFloor=rearScale*(rearLeft+rearRight);
 const floorRoll=liftQ*halfWidth*(frontScale*(frontRight-frontLeft)+rearScale*(rearRight-rearLeft));
 const frontDownforce=liftQ*(frontFloor+frontWing);
 const rearDownforce=liftQ*(rearFloor+rearWing);
 // Profile drag, induced drag and losses in yaw. The lateral force
 // opposes sideslip, including while the rear is sliding on braking.
 // Exclude tyre rolling losses, now applied at each contact patch.
 const dragArea=.383*projection.frontArea+.19*(frontWing/1.05)**2+.22*(rearWing/1.35)**2+.14*((frontFloor+rearFloor)/2.60)**2+.065*slip
   +.164*projection.sideArea*cross*cross;
 const drag=q*dragArea*along,sideForce=-q*.315*projection.sideArea*cross;
 return {frontWing,rearWing,frontFloor,rearFloor,frontDownforce,rearDownforce,downforce:frontDownforce+rearDownforce,drag,dragArea,sideForce,floorRoll};
}
