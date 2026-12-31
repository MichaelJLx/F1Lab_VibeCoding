// Work in seconds of missed presentation time. A regular 60 Hz frame
// slowly pays back debt, so a missed refresh every few frames still counts.
export class FrameBudget {
 quality=1;
 private debt=0;
 private stable=0;
 private settle=0;
 update(dt:number,running:boolean,minimum:number,gpuMs?:number){
   if(dt<=0 || dt>.1)return;
   if(this.settle>0){
     this.settle-=dt;
     return;
   }
   // A GPU near saturation has little headroom for denser spray or a
   // camera cut. Do not increase resolution during that interval.
   const load=Math.max(dt,(gpuMs??0)/1000);
   const missed=Math.min(.017,Math.max(0,load-.018));
   this.debt=Math.max(0,this.debt+missed-.035*dt);
   this.stable=dt<.020 && (gpuMs??0)<14?this.stable+dt:0;
   const previous=this.quality;
   if(this.debt>.045)this.quality=Math.max(minimum,this.quality-.10);
   else if(this.stable>(running?16:4))this.quality=Math.min(1,this.quality+.10);
   else if(this.quality>=minimum)return;
   this.quality=Math.max(minimum,this.quality);
   this.debt=this.stable=0;
   if(Math.abs(previous-this.quality)<.001)return;
   // Let the new scene resolution settle before adjusting it again.
   this.settle=1;
 }
}
