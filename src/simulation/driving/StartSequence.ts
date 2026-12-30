// FIA B5.7.1: one second between red groups. The starter chooses the hold.
// Practice timing: a fresh 100–3500 ms hold on every clutch engagement.
export class StartSequence {
 private next=0;
 private readonly hold:number;
 reds=0;
 blue=false;
 lightsOutAt:number|undefined;
 constructor(private readonly start:number,random=Math.random){
   this.next=start+1000;
   this.hold=100+random()*3400;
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

// The same input must stay engaged through lights-out. Key repeats and
// a second pointer must never reset the random hold or release the clutch.
export class StartClutch {
 private owner?:'keyboard'|number;
 sequence?:StartSequence;
 hold(input:'keyboard'|number,time:number){
   if(this.sequence)return false;
   this.owner=input;
   this.sequence=new StartSequence(time);
   return true;
 }
 release(input:'keyboard'|number,time:number){
   if(!this.sequence||input!==this.owner)return;
   const reaction=this.sequence.reaction(time);
   this.cancel();
   return reaction??'early';
 }
 cancel(){this.owner=undefined;this.sequence=undefined;}
}
