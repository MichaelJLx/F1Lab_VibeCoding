import {MathUtils,Quaternion,Vector3} from 'three';
import type {Cruise} from '../../simulation/driving/Cruise';
import {corners} from '../../simulation/vehicle/Suspension';

type Pose=ReturnType<Cruise['pose']>;
class Sample {
 position=new Vector3();
 quaternion=new Quaternion();
 height=0;pitch=0;roll=0;steer=0;time=0;
 hubs={FL:0,FR:0,RL:0,RR:0};
 spin={FL:0,FR:0,RL:0,RR:0};

 read(drive:Cruise,pose:Pose){
   const {suspension,tyres,steer}=drive.dynamics;
   this.time=drive.simulationTime;
   this.position.copy(pose.position);this.quaternion.copy(pose.quaternion);
   this.height=suspension.bodyHeight;this.pitch=suspension.bodyPitch;this.roll=suspension.roll;
   this.steer=steer;
   for(const k of corners){
     this.hubs[k]=suspension.hub[k];
     this.spin[k]=tyres[k].angle;
   }
 }
}

// Present one physics step behind the clock. Both endpoints are known,
// so even a late paint never extrapolates the car beyond a contact.
export class CarMotion {
 private before=new Sample();
 private step=0;
 private prior=new Sample();
 private latest=new Sample();
 private stamp=0;
 receive(drive:Cruise,stamp:number){
   const sample=this.prior;this.prior=this.latest;this.latest=sample;
   sample.read(drive,drive.pose());
   this.stamp=stamp;
 }
 readonly frame=new Sample();

 // Called after the fixed-step clock advances but before the forces are applied.
 capture=(drive:Cruise,pose:Pose,step:number)=>{
   this.before.read(drive,pose);
   this.step=step;
 };

 sample(drive:Cruise){
   const remote=!!drive.remotePose;
   const a=remote?this.prior:this.before,b=this.frame;
   b.read(drive,drive.pose());
   const gap=b.time-a.time;
   if((remote ? gap<=0 || gap>.05 || a.position.distanceToSquared(b.position)>25 || drive.status!=='running'
       : !this.step || a.time!==b.time) || drive.recovering ||
      (drive.status!=='running' && drive.status!=='paused')){
     this.step=0;
     return b;
   }
   const lag=remote?MathUtils.clamp((.009-(performance.now()-this.stamp)/1000)/gap,0,1)
     :MathUtils.clamp(1-drive.accumulator/this.step,0,1);
   b.time-=lag*(remote?gap:this.step);
   b.position.lerp(a.position,lag);b.quaternion.slerp(a.quaternion,lag);
   b.height=MathUtils.lerp(b.height,a.height,lag);
   b.pitch=MathUtils.lerp(b.pitch,a.pitch,lag);
   b.roll=MathUtils.lerp(b.roll,a.roll,lag);
   b.steer=MathUtils.lerp(b.steer,a.steer,lag);
   for(const k of corners){
     b.hubs[k]=MathUtils.lerp(b.hubs[k],a.hubs[k],lag);
     // Rolling angles wrap at 2π. Interpolate along the actual short arc.
     const delta=a.spin[k]-b.spin[k];
     b.spin[k]+=lag*(delta-2*Math.PI*Math.round(delta/(2*Math.PI)));
   }
   return b;
 }
}
