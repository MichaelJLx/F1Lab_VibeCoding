import {waterDrag} from './Conditions';
import {sideCentre} from './AeroPlatform';
import {Tyre} from './Tyre';
import rig from '../../../vehicles/rb22/rig/wheels.json';
import {MathUtils} from 'three';
import {Suspension,corners,suspensionParameters,wheelX,type Corner} from './Suspension';
const newTyre=(key:Corner)=>new Tyre(rig.wheels[key].radius,key[0]==='F'?.30:.38);
// Generic, uncalibrated assumptions. Not RB22 factory/tyre data.
export const lateralParameters={mass:800,inertia:1250,frontArm:1.75,rearArm:1.636,frontStiffness:180000,rearStiffness:205000,grip:1.95,steerTime:.052,steerRate:1.6};
/** Four wheel contact forces, SI units; +X left, +Z forward. */
export class LateralDynamics {
 suspension=new Suspension(lateralParameters.mass,lateralParameters.frontArm,lateralParameters.rearArm);
 tyres=Object.fromEntries(corners.map(k=>[k,newTyre(k)])) as Record<Corner,Tyre>;
 get flatSpotVibration(){let velocity=0;for(const k of corners)velocity+=this.tyres[k].runoutRate;return MathUtils.clamp(velocity*.00018,-.0015,.0015);}
 get wearEnabled(){return this.tyres.FL.wearEnabled;}
 set wearEnabled(enabled:boolean){
   for(const k of corners){
     this.tyres[k].wearEnabled=enabled;
     if(!enabled)this.suspension.runout[k]=this.suspension.runoutRate[k]=0;
   }
 }
 rearDriveReserve=0;
 rollingDrag=0;
 // Axle torque times rotation speed, upstream of wheel inertia and slip.
 rearPower=0;
 private rolling:Record<Corner,number>={FL:0,FR:0,RL:0,RR:0};
 private wheelFy:Record<Corner,number>={FL:0,FR:0,RL:0,RR:0};
 longitudinalForce=0;wheelFx:Record<Corner,number>={FL:0,FR:0,RL:0,RR:0};
 steerVelocity=0;steer=0;vy=0;yawRate=0;ay=0;offset=0;headingError=0;acceleration=0;
 reset(){
   this.rollingDrag=this.rearPower=0;this.rearDriveReserve=0;this.suspension.reset();this.longitudinalForce=0;
   for(const k of corners){
     this.rolling[k]=0;this.wheelFy[k]=0;this.wheelFx[k]=0;
     const {compound,wearEnabled,weather}=this.tyres[k];
     this.tyres[k]=newTyre(k);
     this.tyres[k].weather=weather;this.tyres[k].compound=compound;this.tyres[k].wearEnabled=wearEnabled;
   }
   this.steerVelocity=this.steer=this.vy=this.yawRate=this.ay=this.offset=this.headingError=this.acceleration=0;
 }
 longitudinalStep(h:number,v:number,request:number,slope:number,verticalAcceleration:number,opening:number,coastRegen=0){
 for(const k of corners){this.suspension.runout[k]=this.tyres[k].runout;this.suspension.runoutRate[k]=this.tyres[k].runoutRate;}
 const p=lateralParameters;this.suspension.step(h,v,this.acceleration,this.ay,slope,verticalAcceleration,opening,this.vy);
 // Dissipate the longitudinal share of sliding work only while in contact.
 let skidDrag=0;
 for(const patch of this.suspension.plank.patches){
   if(patch.work>0)skidDrag+=patch.work/(h*patch.slip)*Math.min(1,v/patch.slip);
 }
 const resistance=this.suspension.drag+p.mass*9.81*Math.sin(slope)+skidDrag;

 // Sample the differential once, before either driven wheel advances.
 const {RL,RR}=this.tyres;
 const bias=request>0?MathUtils.clamp((RR.omega-RL.omega)*20,-request*.10,request*.10):0;
 this.rearPower=this.rollingDrag=this.longitudinalForce=0;
 for(const k of corners){
   const front=k[0]==='F',tyre=this.tyres[k];
   const across=wheelX(k),steer=front?this.wheelAngle(across):0;
   const forward=v-this.yawRate*across,lateralVelocity=this.vy+(front?p.frontArm:-p.rearArm)*this.yawRate;
   const speed=forward*Math.cos(steer)+lateralVelocity*Math.sin(steer);
   this.tyres[k].lateralSlip=Math.atan2(lateralVelocity,Math.max(2,forward))-steer;
   this.tyres[k].lateralForce=this.wheelFy[k];
   const split=suspensionParameters.brakeFront;
   const fraction=request<0?(front?split:1-split)/2:(front?0:.5);
   this.suspension.film[k]=tyre.waterGrip(speed);
   const limit=this.suspension.capacity(k,p.grip*tyre.grip);
   const lateral=Math.abs(this.wheelFy[k]);
   const available=Math.sqrt(Math.max(0,limit*limit-lateral*lateral));
   const transfer=front?0:(k==='RL'?bias:-bias);
   const demand=request*fraction+transfer-(front?0:Math.max(0,coastRegen)*.5);
   const slipAllowance=available*(1.04-.20*MathUtils.smoothstep(this.tyres[k].slip,.055,.12));
   const load=this.suspension.surfaceGrip[k]>0?this.suspension.loads[k]:0;
   const applied=Math.min(demand,slipAllowance);
   const fx=tyre.step(h,speed,applied,available,load);
   this.wheelFx[k]=fx;
   if(!front)this.rearPower+=tyre.axlePower;
   const rolling=tyre.rollingForce(speed,load)+(this.suspension.looseDrag[k]+waterDrag(tyre.weather.water,speed))*load*Math.min(1,Math.abs(speed));
   this.rolling[k]=rolling*Math.sign(speed);
   this.rollingDrag+=rolling;
   this.longitudinalForce+=(fx-this.rolling[k])*Math.cos(steer)-this.wheelFy[k]*Math.sin(steer);
 }
 this.acceleration=(this.longitudinalForce-resistance)/p.mass;
 // Rotating body coordinates. The matching -v*r term is in step().
 // Only the physical acceleration drives longitudinal load transfer.
 return Math.max(0,v+h*(this.acceleration+this.vy*this.yawRate));
 }
 step(h:number,v:number,curvature:number,previewCurvature:number){
 const p=lateralParameters,L=p.frontArm+p.rearArm;
 // Both pursuit points already include the car's heading and offset.
 // Correct the residual once, with separate feedback for lateral slip
 // so the driver can unwind the rack before the rear axle settles.
 const beta=Math.atan2(this.vy,Math.max(v,1));
 const understeer=p.mass/L*(p.rearArm/p.frontStiffness-p.frontArm/p.rearStiffness);
 const look=8+v*.30;
 const error=Math.sin(this.headingError)+this.offset/look;
 const wantedCurvature=previewCurvature-(.9*error+1.4*Math.sin(beta))/look;
 const loadScale=Math.max(1,(p.mass*9.81+this.suspension.downforce)/(p.mass*9.81));
 const command=MathUtils.clamp(Math.atan(L*wantedCurvature)+understeer*v*v*wantedCurvature/loadScale-.095*(this.yawRate-v*wantedCurvature),-.60,.60);
 // Critically damped rack, bounded rate and acceleration. Same state drives visible wheels.
 const rackAcceleration=(command-this.steer)/(p.steerTime*p.steerTime)-2*this.steerVelocity/p.steerTime;
 this.steerVelocity=MathUtils.clamp(this.steerVelocity+MathUtils.clamp(rackAcceleration,-10,10)*h,-p.steerRate,p.steerRate);
 this.steer=MathUtils.clamp(this.steer+this.steerVelocity*h,-.60,.60);
 const rearSlip=(x:number)=>-Math.atan2(this.vy-p.rearArm*this.yawRate,Math.max(3,v-this.yawRate*x));
 const force=(key:Corner,slip:number,stiffness:number)=>{
 const cap=this.suspension.capacity(key,p.grip*this.tyres[key].grip),limit=Math.sqrt(Math.max(0,cap*cap-this.wheelFx[key]**2));
 const nominal=p.mass*9.81*(key[0]==='F'?p.rearArm:p.frontArm)/L/2;
 const loadRatio=this.suspension.loads[key]/nominal;
 // Beyond peak slip angle a sliding slick loses lateral grip.
 const slide=MathUtils.smoothstep(Math.abs(slip),.14,.42);
 return limit>0?limit*(1-.18*slide)*Math.tanh(stiffness*.5*Math.pow(loadRatio,.85)*slip/limit):0;
 };
 const frontForce=(key:'FL'|'FR',x:number)=>{
   const localSpeed=Math.max(3,v-this.yawRate*x);
   const slip=this.wheelAngle(x)-Math.atan2(this.vy+p.frontArm*this.yawRate,localSpeed);
   return force(key,slip,p.frontStiffness);
 };
 const xf=wheelX('FL'),xr=wheelX('RL');
 const fl=frontForce('FL',xf),fr=frontForce('FR',-xf);
 const dl=this.wheelAngle(xf),dr=this.wheelAngle(-xf);
 const fx=this.wheelFx;
 // Resolve both steered contact forces into the body frame, including trail braking.
 const left=fx.FL-this.rolling.FL,right=fx.FR-this.rolling.FR;
 const front=fl*Math.cos(dl)+fr*Math.cos(dr)+left*Math.sin(dl)+right*Math.sin(dr);
 const forwardLeft=left*Math.cos(dl)-fl*Math.sin(dl);
 const forwardRight=right*Math.cos(dr)-fr*Math.sin(dr);
 const differentialMoment =xf*(forwardRight-forwardLeft)+xr*(fx.RR-this.rolling.RR-fx.RL+this.rolling.RL);
 const rearLeft=force('RL',rearSlip(xr),p.rearStiffness),rearRight=force('RR',rearSlip(-xr),p.rearStiffness);
 this.wheelFy.FL=fl;this.wheelFy.FR=fr;this.wheelFy.RL=rearLeft;this.wheelFy.RR=rearRight;
 const rear=rearLeft+rearRight;
 // Equal drive torque per rear wheel: the less loaded tyre sets the usable margin.
 const remaining=(key:Corner,fy:number)=>Math.sqrt(Math.max(0,this.suspension.capacity(key,p.grip*this.tyres[key].grip)**2-fy**2));
 this.rearDriveReserve=2*Math.min(remaining('RL',rearLeft),remaining('RR',rearRight));
 const lateralAcceleration=(front+rear+this.suspension.sideForce)/p.mass;
 const dynamicVy=this.vy+h*(lateralAcceleration-v*this.yawRate);
 const windMoment=this.suspension.sideForce*(sideCentre.z+(p.frontArm-p.rearArm)/2);
 const dynamicYaw=this.yawRate+h*(p.frontArm*front-p.rearArm*rear+differentialMoment+windMoment)/p.inertia;
 // Smooth low-speed handover avoids singular slip equations at standstill.
 const t=MathUtils.clamp((v-2)/3,0,1),blend=t*t*(3-2*t),kinYaw=v*Math.tan(this.steer)/L,kinVy=p.rearArm*kinYaw;
 this.vy=MathUtils.lerp(kinVy,dynamicVy,blend);this.yawRate=MathUtils.lerp(kinYaw,dynamicYaw,blend);
 this.ay=MathUtils.lerp(v*kinYaw,lateralAcceleration,blend);
 const along=(v*Math.cos(this.headingError)-this.vy*Math.sin(this.headingError))/Math.max(.3,1-curvature*this.offset);
 this.offset+=h*(v*Math.sin(this.headingError)+this.vy*Math.cos(this.headingError));
 return Math.max(0,along);
 }
 advanceHeading(h:number,pathTurn:number){
 this.headingError+=h*this.yawRate-pathTurn;
 this.headingError=Math.atan2(Math.sin(this.headingError),Math.cos(this.headingError));
 }
 wheelAngle(x:number,rack=this.steer){const L=lateralParameters.frontArm+lateralParameters.rearArm,k=Math.tan(rack)/L;return Math.atan2(L*k,1-k*x);}
}
