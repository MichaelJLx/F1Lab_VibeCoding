import {Tyre} from './Tyre';
import rig from '../../../vehicles/rb22/rig/wheels.json';
import {MathUtils} from 'three';
import {Suspension,corners,type Corner} from './Suspension';
// Generic, uncalibrated assumptions. Not RB22 factory/tyre data.
export const lateralParameters={mass:800,inertia:1250,frontArm:1.75,rearArm:1.636,frontStiffness:180000,rearStiffness:205000,grip:1.95,steerTime:.045,steerRate:1.6};
/** Single-track lateral force / yaw momentum model, SI units; +left. */
export class LateralDynamics {
 suspension=new Suspension(lateralParameters.mass,lateralParameters.frontArm,lateralParameters.rearArm);
 tyres=Object.fromEntries(corners.map(k=>[k,new Tyre(rig.wheels[k].radius)])) as Record<Corner,Tyre>;
 get flatSpotVibration(){let velocity=0;for(const k of corners)velocity+=this.tyres[k].runoutRate;return MathUtils.clamp(velocity*.00018,-.0015,.0015);}
 wearEnabled=false;
 rearDriveReserve=0;
 private steeringLoss=0;
 private wheelFy:Record<Corner,number>={FL:0,FR:0,RL:0,RR:0};
 longitudinalForce=0;wheelFx:Record<Corner,number>={FL:0,FR:0,RL:0,RR:0};
 steerVelocity=0;steer=0;vy=0;yawRate=0;ay=0;offset=0;headingError=0;acceleration=0;
 reset(){this.steeringLoss=0;this.rearDriveReserve=0;this.suspension.reset();this.longitudinalForce=0;for(const k of corners){this.wheelFy[k]=0;this.wheelFx[k]=0;const compound=this.tyres[k].compound;this.tyres[k]=new Tyre(rig.wheels[k].radius);this.tyres[k].compound=compound;}this.steerVelocity=this.steer=this.vy=this.yawRate=this.ay=this.offset=this.headingError=this.acceleration=0;}
 longitudinalStep(h:number,v:number,request:number,slope:number,verticalAcceleration:number,opening:number,coastRegen=0){
 for(const k of corners){this.suspension.runout[k]=this.tyres[k].runout;this.suspension.runoutRate[k]=this.tyres[k].runoutRate;}
 const p=lateralParameters;this.suspension.beta=Math.atan2(this.vy,Math.max(1,v));this.suspension.step(h,v,this.acceleration,this.ay,slope,verticalAcceleration,opening);
 // Dissipate the longitudinal share of sliding work only while in contact.
 let skidDrag=0;
 for(const patch of this.suspension.plank.patches){
   if(patch.work>0)skidDrag+=patch.work/(h*patch.slip)*Math.min(1,v/patch.slip);
 }
 const resistance=this.suspension.drag+p.mass*9.81*Math.sin(slope)+skidDrag;

 for(const k of corners){
   this.tyres[k].wearEnabled=this.wearEnabled;this.tyres[k].lateralG=this.ay/9.81;
   const front=k[0]==='F',track=front?1.60:1.55;
   const across=track*.5*(k[1]==='L'?1:-1),steer=front?this.wheelAngle(across):0;
   const forward=v-this.yawRate*across,lateralVelocity=this.vy+(front?p.frontArm:-p.rearArm)*this.yawRate;
   const speed=forward*Math.cos(steer)+lateralVelocity*Math.sin(steer);
   this.tyres[k].lateralSlip=Math.atan2(lateralVelocity,Math.max(2,forward))-steer;
   this.tyres[k].lateralForce=this.wheelFy[k];
   const fraction=request<0?(front?.57:.43)/2:(front?0:.5);
   const limit=this.suspension.capacity(k,p.grip*this.tyres[k].grip);
   const lateral=Math.abs(this.wheelFy[k]);
   const available=Math.sqrt(Math.max(0,limit*limit-lateral*lateral));
   const transfer=request>0 && !front?MathUtils.clamp((this.tyres.RR.omega-this.tyres.RL.omega)*20,-request*.10,request*.10)*(k==='RL'?1:-1):0;
   const demand=request*fraction+transfer-(front?0:Math.max(0,coastRegen)*.5);
   const slipAllowance=available*(1.04-.20*MathUtils.smoothstep(this.tyres[k].slip,.055,.12));
   this.wheelFx[k]=this.tyres[k].step(h,speed,Math.min(demand,slipAllowance),available,this.suspension.loads[k]);
 }
 this.longitudinalForce=corners.reduce((sum,k)=>sum+this.wheelFx[k],0);
 this.acceleration=(this.longitudinalForce-this.steeringLoss-resistance)/p.mass;return Math.max(0,v+h*this.acceleration);
 }
 step(h:number,v:number,curvature:number,previewCurvature:number){
 const p=lateralParameters,L=p.frontArm+p.rearArm;
 // Curvature feed-forward, with heading/slip and cross-track feedback.
 const beta=Math.atan2(this.vy,Math.max(v,1));
 const understeer=p.mass/L*(p.rearArm/p.frontStiffness-p.frontArm/p.rearStiffness);
 const look=8+v*.30;
 const wantedCurvature=previewCurvature-2*Math.sin(this.headingError+beta)/look-2*this.offset/(look*look);
 const loadScale=Math.max(1,(p.mass*9.81+this.suspension.downforce)/(p.mass*9.81));
 const command=MathUtils.clamp(Math.atan(L*wantedCurvature)+understeer*v*v*wantedCurvature/loadScale-.12*(this.yawRate-v*wantedCurvature),-.60,.60);
 // Critically damped rack, bounded rate and acceleration. Same state drives visible wheels.
 const rackAcceleration=(command-this.steer)/(p.steerTime*p.steerTime)-2*this.steerVelocity/p.steerTime;
 this.steerVelocity=MathUtils.clamp(this.steerVelocity+MathUtils.clamp(rackAcceleration,-10,10)*h,-p.steerRate,p.steerRate);
 this.steer=MathUtils.clamp(this.steer+this.steerVelocity*h,-.60,.60);
 const u=Math.max(v,3),rearSlip=-Math.atan2(this.vy-p.rearArm*this.yawRate,u);
 const force=(key:Corner,slip:number,stiffness:number)=>{
 const cap=this.suspension.capacity(key,p.grip*this.tyres[key].grip),limit=Math.sqrt(Math.max(0,cap*cap-this.wheelFx[key]**2));
 const nominal=p.mass*9.81*(key[0]==='F'?p.rearArm:p.frontArm)/L/2;
 const loadRatio=this.suspension.loads[key]/nominal;
 return limit>0?limit*Math.tanh(stiffness*.5*Math.pow(loadRatio,.85)*slip/limit):0;
 };
 const frontForce=(key:'FL'|'FR',x:number)=>{
   const localSpeed=Math.max(3,v-this.yawRate*x);
   const slip=this.wheelAngle(x)-Math.atan2(this.vy+p.frontArm*this.yawRate,localSpeed);
   return force(key,slip,p.frontStiffness);
 };
 const fl=frontForce('FL',.771),fr=frontForce('FR',-.771);
 const dl=this.wheelAngle(.771),dr=this.wheelAngle(-.771);
 const fx=this.wheelFx;
 // Resolve both steered contact forces into the body frame, including trail braking.
 const front=fl*Math.cos(dl)+fr*Math.cos(dr)+fx.FL*Math.sin(dl)+fx.FR*Math.sin(dr);
 const forwardLeft=fx.FL*Math.cos(dl)-fl*Math.sin(dl);
 const forwardRight=fx.FR*Math.cos(dr)-fr*Math.sin(dr);
 this.steeringLoss=fx.FL+fx.FR-forwardLeft-forwardRight;
 const differentialMoment=.771*(forwardRight-forwardLeft)+.733*(fx.RR-fx.RL);
 const rearLeft=force('RL',rearSlip,p.rearStiffness),rearRight=force('RR',rearSlip,p.rearStiffness);
 this.wheelFy.FL=fl;this.wheelFy.FR=fr;this.wheelFy.RL=rearLeft;this.wheelFy.RR=rearRight;
 const rear=rearLeft+rearRight;
 // Equal drive torque per rear wheel: the less loaded tyre sets the usable margin.
 const remaining=(key:Corner,fy:number)=>Math.sqrt(Math.max(0,this.suspension.capacity(key,p.grip*this.tyres[key].grip)**2-fy**2));
 this.rearDriveReserve=2*Math.min(remaining('RL',rearLeft),remaining('RR',rearRight));
 const dynamicVy=this.vy+h*((front+rear)/p.mass-v*this.yawRate);
 const dynamicYaw=this.yawRate+h*(p.frontArm*front-p.rearArm*rear+differentialMoment)/p.inertia;
 // Smooth low-speed handover avoids singular slip equations at standstill.
 const t=MathUtils.clamp((v-2)/3,0,1),blend=t*t*(3-2*t),kinYaw=v*Math.tan(this.steer)/L,kinVy=p.rearArm*kinYaw;
 this.vy=MathUtils.lerp(kinVy,dynamicVy,blend);this.yawRate=MathUtils.lerp(kinYaw,dynamicYaw,blend);
 this.ay=MathUtils.lerp(v*kinYaw,(front+rear)/p.mass,blend);
 const along=(v*Math.cos(this.headingError)-this.vy*Math.sin(this.headingError))/Math.max(.3,1-curvature*this.offset);
 this.offset+=h*(v*Math.sin(this.headingError)+this.vy*Math.cos(this.headingError));
 this.headingError+=h*(this.yawRate-curvature*along);
 this.headingError=Math.atan2(Math.sin(this.headingError),Math.cos(this.headingError));
 return Math.max(0,along);
 }
 wheelAngle(x:number,rack=this.steer){const L=lateralParameters.frontArm+lateralParameters.rearArm,k=Math.tan(rack)/L;return Math.atan2(L*k,1-k*x);}
}
