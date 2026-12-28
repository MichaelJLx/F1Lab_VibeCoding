// FIA B5.7.1: one second between red groups. The starter chooses the hold.
// The simulator samples 0.2–3.0 seconds independently for each attempt.
export class StartSequence {
 private next=0;
 private readonly hold:number;
 reds=0;
 blue=false;
 lightsOutAt:number|undefined;
 constructor(private readonly start:number,random=Math.random){
   this.next=start+5000;
   this.hold=200+random()*2800;
 }
 frame(now:number){
   if(this.lightsOutAt!==undefined)return;
   this.blue=this.reds===0 && now<this.next && (now-this.start)%500<250;
   if(now<this.next)return;
   // Never skip a group or include a missed frame in the reaction interval.
   if(this.reds<5){
     this.reds++;
     this.next=now+(this.reds===5?this.hold:1000);
   }else{
     this.reds=0;
     this.lightsOutAt=now;
   }
 }
 reaction(time:number){
   return this.lightsOutAt===undefined || time<this.lightsOutAt ? undefined : time-this.lightsOutAt;
 }
}
