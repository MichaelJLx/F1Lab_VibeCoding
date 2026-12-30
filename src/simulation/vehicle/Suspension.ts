import {PlankContact} from './PlankContact';
import {nominalGap,platformForces,frontStation,rearStation,staticRake,staticDrop,rootClearance,pivotHeight,sideCentre} from './AeroPlatform';
/** Four contact patches and sprung-body heave/roll/pitch. SI, +X left, +Z forward.
 * Parameters are explicit engineering estimates, not team telemetry calibration.
 * Wheel displacement is relative to the local road tangent. */
export const suspensionParameters={cgHeight:pivotHeight,rollInertia:210,pitchInertia:1100,frontTrack:1.542,rearTrack:1.466,unsprungMass:32,frontSpring:131000,rearSpring:149000,compressionRatio:.63,reboundRatio:.82,frontAntiRoll:18000,rearAntiRoll:14500,travel:.046,bumpRate:720000,brakeFront:.57,loadExponent:.90};
export type Corner='FL'|'FR'|'RL'|'RR';
export const corners:Corner[]=['FL','FR','RL','RR'];
export function wheelX(key:Corner){
 return (key[1]==='L'?.5:-.5)*(key[0]==='F'?suspensionParameters.frontTrack:suspensionParameters.rearTrack);
}
export function tyreCapacity(load:number,reference:number,mu:number){
 return mu*reference*Math.pow(Math.max(0,load)/reference,suspensionParameters.loadExponent);
}
export function aeroForces(speed:number,opening:number,heave=0,pitch=0,density=1.225){
 return platformForces(speed,opening,nominalGap.front+heave-frontStation*pitch,nominalGap.rear+heave-rearStation*pitch,0,density);
}
export class Suspension {
 readonly plank=new PlankContact();
 get bodyPitch(){return staticRake+this.pitch;}
 get bodyHeight(){return pivotHeight-staticDrop+this.heave;}
 frontRoad=0;rearRoad=0;beta=0;density=1.225;sideForce=0;
 get frontGap(){return nominalGap.front+this.heave-frontStation*this.pitch-this.frontRoad;}
 get rearGap(){return nominalGap.rear+this.heave-rearStation*this.pitch-this.rearRoad;}
 roll=0;pitch=0;heave=0;rollRate=0;pitchRate=0;heaveRate=0;frontDownforce=0;downforce=0;drag=0;
 headwind=0;crosswind=0;airSpeed=0;
 film:Record<Corner,number>={FL:1,FR:1,RL:1,RR:1};
 setInlet(v:number,vy:number){
   const axial=v+this.headwind,across=vy+this.crosswind;
   this.airSpeed=Math.hypot(axial,across);
   this.beta=Math.atan2(across,axial);
 }
 looseDrag:Record<Corner,number>={FL:0,FR:0,RL:0,RR:0};
 surfaceGrip:Record<Corner,number>={FL:1,FR:1,RL:1,RR:1};
 ground:Record<Corner,number>={FL:0,FR:0,RL:0,RR:0};
 groundRate:Record<Corner,number>={FL:0,FR:0,RL:0,RR:0};
 runout:Record<Corner,number>={FL:0,FR:0,RL:0,RR:0};
 runoutRate:Record<Corner,number>={FL:0,FR:0,RL:0,RR:0};
 hub:Record<Corner,number>={FL:0,FR:0,RL:0,RR:0};
 hubRate:Record<Corner,number>={FL:0,FR:0,RL:0,RR:0};
 loads:Record<Corner,number>={FL:0,FR:0,RL:0,RR:0};
 travel:Record<Corner,number>={FL:0,FR:0,RL:0,RR:0};
 constructor(public mass:number,public a:number,public b:number){this.reset();}
 reset(){this.plank.reset();this.airSpeed=this.headwind=this.crosswind=0;this.frontRoad=this.rearRoad=this.beta=this.sideForce=0;this.roll=this.pitch=this.heave=this.rollRate=this.pitchRate=this.heaveRate=this.frontDownforce=this.downforce=this.drag=0;for(const k of corners){this.film[k]=1;this.looseDrag[k]=0;this.surfaceGrip[k]=1;this.loads[k]=this.mass*9.81*(k[0]==='F'?this.b:this.a)/(this.a+this.b)/2;this.runout[k]=this.runoutRate[k]=this.hub[k]=this.hubRate[k]=this.travel[k]=this.ground[k]=this.groundRate[k]=0;}}
 // Each rolling patch filters only its own elevation and vertical velocity.
 sampleRoad(key:Corner,height:number,dt:number,speed=0){
   if(dt<=0)return;
   // A tyre envelopes a lip over a short distance, not a fixed time.
   // Retain the carcass response at speed and avoid a one-step load spike.
   // Smoothly shorten the patch response from 22 ms at walking pace
   // toward a 9 ms carcass floor. At a slow apex a step must not
   // unload the other tyre as abruptly as a high-speed kerb strike.
   const tau=.009+.013/(1+(speed/23)**2);
   const change=(height-this.ground[key])*(-Math.expm1(-dt/tau));
   this.ground[key]+=change;
   this.groundRate[key]=change/dt;
 }
 step(dt:number,speed:number,ax:number,ay:number,slope:number,verticalAcceleration=0,opening=0,vy=0){
 for(const patch of this.plank.patches)patch.work=0;
 this.setInlet(speed,vy);
 const steps=Math.ceil(dt*1200);
 for(let i=0;i<steps;i++)this.integrate(dt/steps,ax,ay,slope,verticalAcceleration,opening);
 // Report stroke at the end of the step, in the same pose as the wheel rig.
 for(const key of corners){
   const front=key[0]==='F',z=front?this.a:-this.b;
   const x=wheelX(key);
   this.travel[key]=this.hub[key]-this.heave-this.roll*x+this.pitch*z;
 }
 }
 private integrate(dt:number,ax:number,ay:number,slope:number,verticalAcceleration:number,opening:number){
 const p=suspensionParameters,L=this.a+this.b,g=9.81*Math.cos(slope);
 const aero=platformForces(this.airSpeed,opening,this.frontGap,this.rearGap,this.beta,this.density,this.roll);this.sideForce=aero.sideForce;this.downforce=aero.downforce;this.drag=aero.drag;
 this.frontDownforce=aero.frontDownforce;
 // Torsion resists differential wheel travel. Equal bump at both wheels
 // produces no bar force; left and right reactions always cancel in heave.
 const twistFront=(this.hub.FL-this.hub.FR)/p.frontTrack-this.roll;
 const twistRear=(this.hub.RL-this.hub.RR)/p.rearTrack-this.roll;
 // Read both axle modes before integrating any hub. Extra support under
 // sustained downforce does not stiffen the differential wheel mode.
 const frontHeave=.5*(this.hub.FL+this.hub.FR)-this.heave+this.pitch*this.a;
 const rearHeave=.5*(this.hub.RL+this.hub.RR)-this.heave-this.pitch*this.b;
 let vertical=0,rollMoment=0,pitchMoment=0;
 for(const key of corners){
 const front=key[0]==='F',x=wheelX(key),z=front?this.a:-this.b;
 const compression=this.hub[key]-this.heave-this.roll*x+this.pitch*z,rate=this.hubRate[key]-this.heaveRate-this.rollRate*x+this.pitchRate*z;
 const spring=front?p.frontSpring:p.rearSpring,arb=front?p.frontAntiRoll:p.rearAntiRoll;
 // Critical damping per supported corner mass (PhysX Vehicles, suspension tuning).
 const cornerMass=this.mass*(front?this.b:this.a)/(2*L)-p.unsprungMass;
 const damper=2*(rate>=0?p.compressionRatio:p.reboundRatio)*Math.sqrt(spring*cornerMass);
 const heaveSupport=32000*Math.max(0,(front?frontHeave:rearHeave)-.009);
 const over=Math.max(0,Math.abs(compression)-.65*p.travel);
 const bump=over>0?p.bumpRate*Math.sign(compression)*over**1.2:0;
 // Digressive damping: retain body control at low shaft speed while letting
 // a fast kerb strike move the wheel without an equally sharp body impulse.
 const dampingForce=damper*rate*(.22+.78/(1+Math.abs(rate)/.18));
 const stop=1.6e6*Math.sign(compression)*Math.max(0,Math.abs(compression)-p.travel);
 const extra=spring*compression+heaveSupport+dampingForce+bump+stop+arb*(front?twistFront:twistRear)/(2*x);
 const base=this.mass*g*(front?this.b:this.a)/L/2;
 // Incremental tyre and suspension forces around the static equilibrium.
 const tyreForce=Math.max(-base,850000*(this.ground[key]-this.runout[key]-this.hub[key])+2400*(this.groundRate[key]-this.runoutRate[key]-this.hubRate[key]));
 this.hubRate[key]+=dt*((tyreForce-extra)/p.unsprungMass-verticalAcceleration);
 this.hub[key]+=dt*this.hubRate[key];
 this.loads[key]=base+tyreForce;
 const reaction=extra;
 vertical+=reaction;
 rollMoment+=x*reaction;pitchMoment-=z*reaction;
 }
 // Distributed compliant contact. Each patch contributes only its share
 // of the plank stiffness, including one-sided support on kerbs.
 const cp=Math.cos(this.bodyPitch),sp=Math.sin(this.bodyPitch),cr=Math.cos(this.roll),sr=Math.sin(this.roll);
 for(const patch of this.plank.patches){
   const {x,y,z,projection}=patch;
   const gap=(this.bodyHeight+rootClearance+cp*(sr*x+cr*y)-sp*z-patch.road)*projection;
   patch.gap=gap;patch.force=0;
   if(!patch.active || gap>=0)continue;
   const approach=(-this.heaveRate+z*this.pitchRate-x*this.rollRate)*projection;
   const force=Math.max(0,Math.min(12000,-gap*800000+approach*1800));
   patch.force=force;
   patch.work+=patch.mu*force*patch.slip*dt;
   const support=force*projection;
   vertical+=support;rollMoment+=x*support;pitchMoment-=z*support;
 }
 // Aero force applied at its front/rear balance; gravity along slope participates in pitch transfer.
 // mass already includes all four hubs. Charging vertical acceleration
 // to them again overestimated tyre loads through compressions and crests.
 const sprungMass=this.mass-4*p.unsprungMass;
 this.heaveRate+=dt*((vertical-this.downforce)/sprungMass-verticalAcceleration);
 // ay already includes the wind load. Move its line of action from the road
 // plane to the approximate centre of side pressure to avoid double counting.
 this.rollRate+=dt*(rollMoment+this.mass*ay*p.cgHeight+aero.floorRoll-this.sideForce*sideCentre.height)/p.rollInertia;
 this.pitchRate+=dt*(pitchMoment-this.mass*(ax+9.81*Math.sin(slope))*p.cgHeight+this.frontDownforce*this.a-(this.downforce-this.frontDownforce)*this.b)/p.pitchInertia;
 // Limit sprung-body movement to suspension travel and stop velocity into a stop.
 const rollLimit=.12/(Math.max(p.frontTrack,p.rearTrack)/2);
 const pitchLimit=.12/Math.max(this.a,this.b);
 const limit=(value:number,maximum:number)=>Math.max(-maximum,Math.min(maximum,value));
 this.heave=limit(this.heave+dt*this.heaveRate,.12);
 this.roll=limit(this.roll+dt*this.rollRate,rollLimit);
 this.pitch=limit(this.pitch+dt*this.pitchRate,pitchLimit);
 if(this.heave*this.heaveRate>0 && Math.abs(this.heave)>=.12)this.heaveRate=0;
 if(this.roll*this.rollRate>0 && Math.abs(this.roll)>=rollLimit)this.rollRate=0;
 if(this.pitch*this.pitchRate>0 && Math.abs(this.pitch)>=pitchLimit)this.pitchRate=0;
 }
 capacity(key:Corner,mu:number){const reference=this.mass*9.81*(key[0]==='F'?this.b:this.a)/(this.a+this.b)/2;return tyreCapacity(this.loads[key],reference,mu*this.surfaceGrip[key]*this.film[key]);}
 longitudinal(request:number,mu:number,lateralAcceleration:number){
 const f=suspensionParameters.brakeFront/2,r=(1-suspensionParameters.brakeFront)/2;
 const fractions=request<0?{FL:f,FR:f,RL:r,RR:r}:{FL:0,FR:0,RL:.5,RR:.5};
 const forces={} as Record<Corner,number>;
 for(const k of corners){const capacity=this.capacity(k,mu);const lateral=this.mass*Math.abs(lateralAcceleration)*this.loads[k]/Math.max(1,this.mass*9.81+this.downforce);const cap=Math.sqrt(Math.max(0,capacity**2-lateral**2));forces[k]=Math.max(-cap,Math.min(cap,request*fractions[k]));}
 return forces;
 }
}
