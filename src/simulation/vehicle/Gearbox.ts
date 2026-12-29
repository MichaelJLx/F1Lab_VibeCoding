import rig from '../../../vehicles/rb22/rig/wheels.json';

// FIA 2026 Section C, C5.2.7–12. Baseline dry, non-overtake envelope.
// The usable SOC swing is distinct from the per-lap recharge allowance.
export const energyWindow=4e6;
export const lapRechargeLimit=8.5e6;
const maxElectricalPower=350000;
const motorEfficiency=.93,recoveryEfficiency=.88;
export function deploymentLimit(speed:number){
 const kmh=Math.max(0,speed)*3.6;
 return Math.max(0,Math.min(maxElectricalPower,1800000-5000*kmh,6900000-20000*kmh));
}

// Estimated overall ratios, combustion curve and driveline losses.
export const shiftRpm=11400;
const shiftTime=.065;
const ratios=[16.0,12.39,9.81,8.11,6.84,5.98,5.29,4.73];
const radius=(rig.wheels.RL.radius+rig.wheels.RR.radius)/2;
const crankTorqueLimit=500;
function rpmAt(speed:number,index:number){return speed/radius*60/(2*Math.PI)*ratios[index];}
function combustionAt(speed:number,index:number){
 const rpm=Math.max(5000,rpmAt(speed,index));
 const torque=Math.min(440,400000/(rpm*2*Math.PI/60))*Math.min(1,.65+rpm/20000);
 return torque*ratios[index]/radius*.97*Math.max(0,Math.min(1,(14800-rpm)/800));
}
function motorAt(speed:number,index:number,power:number){
 return Math.min(crankTorqueLimit*ratios[index]/radius,power*motorEfficiency/Math.max(1,speed));
}
export function plannedForce(speed:number,deployment=true){
 const power=deployment?deploymentLimit(speed):0;
 let peak=0;
 for(let i=0;i<ratios.length;i++){
   if(rpmAt(speed,i)>shiftRpm && i<ratios.length-1)continue;
   peak=Math.max(peak,combustionAt(speed,i)+motorAt(speed,i,power));
 }
 return peak;
}
export class Gearbox{
 consumption=false;deploymentAllowed=true;energy=energyWindow;
 recharged=0;
 electricKw=0;driveKw=0;recoveredFraction=0;
 private combustionForce=0;
 private electricalLimit=0;
 index=0;rpm=5000;shift=0;throttle=0;brake=0;
 beginLap(){this.recharged=0;}
 private room(){return Math.max(0,Math.min(energyWindow-this.energy,lapRechargeLimit-this.recharged));}
 coastRecoveryForce(speed:number,dt=1/240){
   if(!this.consumption||speed<=5)return 0;
   return Math.min(1000,60000/speed,this.room()/(dt*speed*recoveryEfficiency))*Math.min(1,(speed-5)/10);
 }
 // rearPower is mechanical shaft power (W). Road contact power may
 // differ substantially under wheelspin or a lock. Hydraulic braking
 // supplies the balance whenever the pack cannot accept regeneration.
 account(speed:number,force:number,dt=0,rearForce=0,rearPower=rearForce*speed,shaftSpeed=speed){
   this.driveKw=force*speed/1000;
   this.electricKw=0;this.recoveredFraction=0;
   if(!this.consumption){this.energy=energyWindow;this.recharged=0;}
   if(dt<=0)return;
   if(rearPower>0 && this.deploymentAllowed){
     const assist=(rearPower-this.combustionForce*shaftSpeed)/motorEfficiency;
     const power=Math.min(this.electricalLimit,Math.max(0,assist),this.energy/dt);
     this.electricKw=power/1000;
     if(this.consumption)this.energy=Math.max(0,this.energy-power*dt);
   }else if(this.consumption && rearPower<0 && (this.throttle<=.03 || this.brake>.01)){
     const torqueCap=crankTorqueLimit*ratios[this.index]/radius*Math.max(0,shaftSpeed);
     const power=Math.min(maxElectricalPower,Math.min(-rearPower,torqueCap)*recoveryEfficiency,this.room()/dt);
     this.electricKw=-power/1000||0;
     this.energy=Math.min(energyWindow,this.energy+power*dt);
     this.recoveredFraction=Math.min(1,power/(-rearPower*recoveryEfficiency));
     this.recharged+=power*dt;
   }
 }
 update(dt:number,speed:number,roadSpeed=speed,assistFraction=1){
   this.shift=Math.max(0,this.shift-dt);
   if(!this.shift){
     const rpm=rpmAt(speed,this.index);
     if(rpm>=shiftRpm && this.index<7){this.index++;this.shift=shiftTime;}
     else if(this.index>0 && rpmAt(speed,this.index-1)<9900){this.index--;this.shift=shiftTime;}
   }
   this.rpm=Math.round(Math.max(5000,rpmAt(speed,this.index)));
   // Overlapping engagement: brief torque dip during handover, no
   // rectangular 62% power cut for the entire shift lockout.
   const coupling=1-.28*Math.sin(Math.PI*this.shift/shiftTime)**2;
   this.combustionForce=combustionAt(speed,this.index)*coupling;
   // Use road speed for the regulation and shaft speed for delivered torque.
   // Soften the final 0.5 MJ rather than cutting torque at an empty pack.
   const budget=this.consumption?Math.min(1,this.energy/5e5):1;
   const allowed=this.deploymentAllowed?deploymentLimit(roadSpeed)*Math.min(1,Math.max(0,assistFraction))*budget:0;
   this.electricalLimit=Math.max(0,Math.min(allowed,this.consumption?this.energy/Math.max(dt,1e-6):Infinity));
   return this.combustionForce+coupling*motorAt(speed,this.index,this.electricalLimit);
 }
}
