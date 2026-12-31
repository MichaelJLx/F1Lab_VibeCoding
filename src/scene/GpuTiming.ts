// Sample GPU execution without ever waiting on the render thread. A single
// outstanding query also bounds overhead when a driver is several frames late.
export class GpuTiming {
 private ext:{TIME_ELAPSED_EXT:number;GPU_DISJOINT_EXT:number}|null;
 private pending?:WebGLQuery;
 private active=false;
 private samples=0;
 ms?:number;
 constructor(private gl:WebGL2RenderingContext){
   this.ext=gl.getExtension('EXT_disjoint_timer_query_webgl2');
 }
 begin(){
   const {gl,ext}=this;
   if(!ext || ++this.samples%12!==0 || gl.isContextLost())return;
   if(this.pending){
     const disjoint=gl.getParameter(ext.GPU_DISJOINT_EXT);
     if(!disjoint){
       if(!gl.getQueryParameter(this.pending,gl.QUERY_RESULT_AVAILABLE))return;
       const value=gl.getQueryParameter(this.pending,gl.QUERY_RESULT)/1e6;
       if(value>0&&Number.isFinite(value))this.ms=this.ms===undefined?value:.82*this.ms+.18*value;
     }else this.ms=undefined;
     gl.deleteQuery(this.pending);this.pending=undefined;
   }
   const query=gl.createQuery();if(!query)return;
   gl.beginQuery(ext.TIME_ELAPSED_EXT,query);
   this.active=true;this.pending=query;
 }
 end(){
   if(!this.active)return;
   this.gl.endQuery(this.ext!.TIME_ELAPSED_EXT);
   this.active=false;
 }
 dispose(){
   this.end();
   if(this.pending)this.gl.deleteQuery(this.pending);
   this.pending=undefined;
 }
}
