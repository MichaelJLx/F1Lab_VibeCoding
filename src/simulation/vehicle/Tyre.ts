// SI internally; displayed inflation and mean footprint pressure are gauge kPa.
// Generic tread and carcass estimates; no supplier calibration.
import {rollingCoefficient,tyreCompounds,tyreGrip,type TyreCompound} from './TyreCompound';
import {conditions,filmGrip,type Weather} from './Conditions';
const inflationAt=(temperature:number,compound:TyreCompound)=>261.3*(temperature+273.15)/(tyreCompounds[compound].blanket+273.15)-101.3;
export class Tyre{
 weather:Weather=conditions.dry;
 coreTemperature:number=tyreCompounds.soft.optimal;
 private readonly inertia=1.45; // kg m²
 axlePower=0; // W, signed mechanical work at this hub
 brakeHeat=0; // J still to reach the tyre through the rim
 absorbBrakeWork(dt:number,hydraulicFraction:number){
   if(this.simulateWear && this.axlePower<0)
     this.brakeHeat+=.035*(-this.axlePower)*dt*hydraulicFraction;
 }
 private rubber:TyreCompound='soft';
 private simulateWear=false;
 get compound(){return this.rubber;}
 set compound(value:TyreCompound){
   if(value===this.rubber)return;
   this.rubber=value;this.replace();
 }
 get wearEnabled(){return this.simulateWear;}
 set wearEnabled(enabled:boolean){
   if(enabled===this.simulateWear)return;
   this.simulateWear=enabled;
   // Enabling in motion starts with the warm set currently on the car.
   if(!enabled || Math.abs(this.omega)<1)this.replace();
 }
 omega=0;angle=0;slip=0;temperature:number=tyreCompounds.soft.optimal;pressure=inflationAt(this.coreTemperature,this.rubber);contactPressure=0;
 readonly heat=new Float32Array(48);
 readonly wear=new Float32Array(48);
 degradation=0;
 locked=false; lateralSlip=0; lateralForce=0; smokePower=0;
 // Fixed-size material-space scars, in radians and metres.
 readonly flatSpots=Array.from({length:8},()=>({phase:0,depth:0}));
 private scar=0; private cursor=0;
 runout=0;runoutRate=0;
 clearFlatSpots(){this.flatSpots.forEach(s=>s.depth=0);this.cursor=this.scar=0;this.wear.fill(0);this.heat.fill(0);this.runout=this.runoutRate=this.smokePower=0;this.locked=false;}
 depthAt(phase:number){
   let depth=0;
   for(const s of this.flatSpots){if(s.depth<=0)continue;const c=Math.cos(phase-s.phase);if(c>0)depth=Math.max(depth,this.radius-(this.radius-s.depth)/c);}
   return depth;
 }
 get grip(){
   const c=tyreCompounds[this.rubber];
   if(!this.simulateWear)return c.grip;
   // Pressure deviating from the hot target reduces the usable footprint.
   const delta=(this.pressure-inflationAt(c.optimal,this.rubber))/35;
   return tyreGrip(this.rubber,this.temperature,this.degradation)*(1-Math.min(.10,.035*delta*delta));
 }
 waterGrip(speed:number){
   return filmGrip(this.rubber,this.weather.water,speed,this.pressure,this.degradation);
 }
 rollingForce(speed:number,load:number){
   const flex=Math.sqrt(175/Math.max(110,this.pressure));
   return Math.max(0,load)*rollingCoefficient(speed)*tyreCompounds[this.rubber].rolling*flex;
 }
 // Worker trials and the live car must start with the same gas state.
 restore(temperature:number,wear:number,pressure=inflationAt(temperature,this.rubber),brakeHeat=0,core=temperature){
   this.coreTemperature=core;this.temperature=temperature;this.degradation=wear;this.pressure=pressure;this.brakeHeat=brakeHeat;
 }
 replace(){
   this.brakeHeat=0;this.degradation=0;
   this.coreTemperature=this.temperature=this.simulateWear?tyreCompounds[this.rubber].blanket:tyreCompounds[this.rubber].optimal;
   this.pressure=inflationAt(this.coreTemperature,this.rubber);
   this.clearFlatSpots();
 }
 private updateTread(dt:number,speed:number,load:number,slipPower:number,lateralPower:number){
   const c=tyreCompounds[this.rubber];
   // Local sliding work, carcass flex and air cooling. No uniform heating
   // of the unloaded inside wheel from the vehicle's total lateral g.
   const flex=this.rollingForce(speed,load)*speed;
   // Only a small share of disc heat reaches the rim, with a delay.
   // Regenerated energy has already been removed from this reservoir.
   const transfer=this.brakeHeat*(1-Math.exp(-dt/14));
   this.brakeHeat-=transfer;
   // Two thermal reservoirs. Slip acts on the surface, flex and rim heat
   // mostly enter the carcass. Internal conduction is equal and opposite.
   const {air,road,water}=this.weather;
   const contact=Math.max(0,Math.min(1,load/1800));
   const wet=water/(.5+water);
   const slipHeat=load>0?.19*slipPower+.77*lateralPower:0;
   const exchange=510*(this.temperature-this.coreTemperature);
   const airLoss=(18+.77*speed)*(this.temperature-air);
   const roadLoss=contact*(20+.30*speed+wet*(32+2.25*speed))*(this.temperature-road);
   const coreLoss=(8+.20*speed)*(this.coreTemperature-air);
   const capacity=c.capacity*this.massScale;
   const surface=slipHeat+.24*flex-exchange-(airLoss+roadLoss)*this.coolingScale;
   const bulk=.70*flex+exchange-coreLoss*this.coolingScale;
   const ambient=Math.min(air,road);
   this.temperature=Math.max(ambient,Math.min(165,this.temperature+dt*surface/(capacity*.36*(1-.30*this.degradation))));
   this.coreTemperature=Math.max(ambient,Math.min(150,this.coreTemperature+(dt*bulk+transfer)/(capacity*.64)));
   const hot=Math.max(0,this.temperature-c.optimal-c.window);
   const abrasion=load>0 ? .000002*speed*Math.min(2,load/3500)+1.45e-8*(slipPower+lateralPower) : 0;
   this.degradation=Math.min(1,this.degradation+dt*c.wear*abrasion*(1-.47*wet)*(1+Math.min(3,.002*hot*hot)));
 }
 private readonly coolingScale:number;
 private readonly massScale:number;
 constructor(readonly radius:number,width=.30){
   // Only the tread contribution to exposed area and thermal mass
   // scales with width. Both sidewalls remain roughly the same size.
   this.coolingScale=1+.4*(width/.30-1);
   this.massScale=1+.6*(width/.30-1);
 }
 step(dt:number,v:number,demand:number,capacity:number,load:number){
   const r=this.radius,inertia=this.inertia;
   // Implicit linear creep at low slip, saturated by the remaining friction ellipse.
   const peak=tyreCompounds[this.rubber].peakSlip;
   const slide=Math.max(0,Math.min(1,(Math.abs(this.slip)-peak)/.55));
   capacity=load>0?Math.max(0,capacity)*(1-.16*slide*slide*(3-2*slide)):0;
   const stiffness=capacity/(peak*Math.max(2,Math.abs(v)));
   const previousOmega=this.omega;
   const free=this.omega+dt*r*demand/inertia;
   const creep=stiffness*(free*r-v)/(1+dt*r*r*stiffness/inertia);
   // A brake cannot drive the contact patch backwards through zero rpm.
   const force=Math.max(-capacity,Math.min(capacity,Math.max(-stiffness*v,creep)));
   this.omega=Math.max(0,this.omega+dt*r*(demand-force)/inertia);
   // Limit the braking impulse to what the wheel absorbed before lock.
   // Sliding work after lock goes into the tread, not the discs or MGU-K.
   const effective=this.omega===0 && dt>0?Math.max(demand,force-previousOmega*inertia/(r*dt)):demand;
   this.axlePower=effective*r*.5*(previousOmega+this.omega);
   this.angle=(this.angle+this.omega*dt)%(2*Math.PI);
   const sliding=this.omega*r-v;
   this.slip=sliding/Math.max(2,Math.abs(v));
   const wasLocked=this.locked;
   this.locked=v>5 && this.slip<-.8 && demand<0 && load>100;
   if(this.simulateWear && this.locked && !wasLocked){
     let nearest=-1,distance=.12;
     this.flatSpots.forEach((s,i)=>{const d=Math.abs(Math.atan2(Math.sin(this.angle-s.phase),Math.cos(this.angle-s.phase)));if(s.depth>0 && d<distance){nearest=i;distance=d;}});
     this.scar=nearest>=0?nearest:this.cursor++%this.flatSpots.length;
     if(nearest<0){this.flatSpots[this.scar].phase=this.angle;this.flatSpots[this.scar].depth=0;}
   }
   const power=Math.abs(force*sliding);
   const lateralPower=Math.abs(this.lateralForce*v*Math.tan(Math.max(-1.2,Math.min(1.2,this.lateralSlip))));
   const smoking=load>100 && (Math.abs(v)>5 || this.omega*r>8) && (this.locked || (this.slip>.3 && demand>0) || Math.abs(this.lateralSlip)>.22);
   const smokeTarget=smoking?power+lateralPower:0;
   this.smokePower+=(smokeTarget-this.smokePower)*(1-Math.exp(-dt/.035));
   if(!smoking)this.smokePower=0;
   if(this.simulateWear && this.locked){
     // A still-sliding wheel moves the scar centre only while it is nearly stopped.
     const scar=this.flatSpots[this.scar];
     if(Math.abs(Math.atan2(Math.sin(this.angle-scar.phase),Math.cos(this.angle-scar.phase)))>.10){this.scar=this.cursor++%8;this.flatSpots[this.scar].phase=this.angle;this.flatSpots[this.scar].depth=0;}
     // At zero rotation the patch stops migrating. Anchor the scar at
     // this exact phase, even if the last increment was smaller than .10 rad.
     const stopped=this.flatSpots[this.scar];
     if(this.omega===0 && previousOmega>0)stopped.phase=this.angle;
     stopped.depth=Math.min(.006,stopped.depth+power*dt*2e-9);
   }
   if(this.simulateWear){
     const previous=this.runout;this.runout=this.depthAt(this.angle);this.runoutRate=(this.runout-previous)/Math.max(dt,1e-6);
     if(this.locked)for(let i=0;i<this.wear.length;i++)this.wear[i]=this.depthAt((i+.5)*2*Math.PI/this.wear.length);
     this.updateTread(dt,Math.abs(v),load,power,lateralPower);
   }
   const inflation=inflationAt(this.coreTemperature,this.rubber)+Math.min(12,Math.max(-4,(load-2800)/1000));
   this.pressure+=(Math.max(120,Math.min(260,inflation))-this.pressure)*(1-Math.exp(-dt/ .08));
   // A carcass carries part of the load. Footprint grows sublinearly with load.
   const area=Math.min(.045*this.massScale,.016*(160/this.pressure)*(Math.max(0,load)/2800)**.84);
   this.contactPressure+=((area>0?Math.min(1200,Math.max(0,load/area/1000)):0)-this.contactPressure)*(1-Math.exp(-dt/.06));
   if(!this.simulateWear)return force;
   const index=this.patch;
   const cooling=Math.exp(-dt*(.9+this.pressure/320));
   for(let i=0;i<this.heat.length;i++)this.heat[i]*=cooling;
   const overload=Math.max(0,(this.contactPressure-this.pressure-55)/100);
   this.heat[index]=Math.min(1,this.heat[index]+dt*overload*6);
   if(demand<0 && load>0)this.heat[index]=Math.min(1,this.heat[index]+dt*power*this.contactPressure/350000);
   return force;
 }
 get patch(){return Math.floor(this.angle/(2*Math.PI)*48)%48;}
}
