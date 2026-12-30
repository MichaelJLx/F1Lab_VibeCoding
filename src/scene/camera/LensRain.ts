import type {LensFrame} from '../effects/RainFrame';
import * as T from 'three';
import {FullScreenQuad} from 'three/addons/postprocessing/Pass.js';
import {GPUComputationRenderer,type Variable} from 'three/addons/misc/GPUComputationRenderer.js';

// Head-fixed surface, in metres. +Z runs back toward the driver. The
// same tilted, doubly curved section is used for refraction and liquid.
// z = -D + tilt*y + (kx*x² + ky*y²)/2, ray = depth * (slope,-1).
export const visorGeometry=`
 vec3 lensPoint(vec2 slope,bool helmet,out vec3 inward){
   vec2 curvature=helmet?vec2(8.6,2.35):vec2(0.);
   float tilt=helmet?.104:0.;
   float d=.095;
   float b=1.+tilt*slope.y;
   float depth=2.*d/(b+sqrt(b*b+2.*d*dot(curvature,slope*slope)));
   vec3 p=vec3(slope,-1.)*depth;
   inward=normalize(vec3(-curvature*p.xy-vec2(0.,tilt),1.));
   return p;
 }`;

const width=32,height=24;
const transport=visorGeometry+`
 uniform float speed,aspect,flux;
 uniform vec3 airVelocity,fall,apparent,spin;
 uniform vec2 rayScale,rayOffset;
 uniform bool helmet;
 float hash(vec2 p){
   vec3 q=fract(p.xyx*vec3(.1031,.1030,.0973));
   q+=dot(q,q.yzx+33.33);
   return fract((q.x+q.y)*q.z);
 }
 float lifespan(float size){return 2.86-1.64*size;}
 // A thin film responds more slowly to the same tangent forces.
 vec2 runoff(vec2 uv,float size,float seed,bool sheet){
   vec2 slope=(uv*2.-1.+rayOffset)*rayScale;
   vec3 n;
   vec3 p=lensPoint(slope,helmet,n);
   vec3 a=(airVelocity-cross(spin,p))/72.;
   float incidence=dot(a,n);
   vec3 tangent=a-n*incidence;
   vec3 weight=apparent-n*dot(apparent,n);
   // Near the stagnation zone, normal incidence creates little shear.
   // Upstream pressure feeds the surface stream, with weaker leeward drag.
   vec3 shear=tangent*(.58*length(tangent)+.84*max(incidence,0.));
   if(!helmet)shear+=vec3(0.,.12,0.)*max(incidence,0.)*speed;
   // Weight scales with volume, drag with area, adhesion with perimeter.
   vec3 force=1.46*size*shear+.29*size*size*weight;
   float pin=.066+.117*seed;
   float strength=length(force);
   float release=sheet?.104:smoothstep(pin,pin+.17,strength);
   // Projection derivative of p.xy / -p.z. A rearward path sweeps
   // around the temples; it is not a velocity from a 2D emitter.
   vec2 projected=(force.xy+slope*force.z)*(.095/(-p.z))/(2.*rayScale);
   return projected*(release/(1.+.46*strength));
 }
 vec2 drift(vec4 d){
   vec2 v=runoff(d.xy,d.z,hash(d.zz+2.),false);
   return v*smoothstep(.058,.24-.105*smoothstep(.18,.96,d.z),3.*d.w);
 }`;
const advance=transport+`
 uniform float dt,clock;
 uniform bool restart,packedState;
 void main(){
   vec2 id=gl_FragCoord.xy;
   vec4 d=texture2D(beads,id/resolution.xy);
   vec2 key=id+clock*51.7;
   if(restart||d.z==0.||3.*d.w>=lifespan(d.z)||any(lessThanEqual(d.xy,vec2(0.)))||any(greaterThanEqual(d.xy,vec2(1.)))){
     // A Poisson arrival process across the exposed area of the shield.
     vec2 hit=vec2(hash(key+23.74),hash(key-3.74));
     vec3 n;
     vec3 p=lensPoint((hit*2.-1.+rayOffset)*rayScale,helmet,n);
     // Front-facing projected area intercepts more rain. Airborne spray
     // and falling drops still reach a parked visor.
     float incoming=max(0.,dot(airVelocity+7.*fall-cross(spin,p),n));
     float probability=restart?.49*flux:1.-exp(-dt*flux*(.32+.038*incoming));
     d=vec4(0.);
     if(hash(key+.943)<probability){
       float size=hash(key+8.95);
       size=.08+.91*size*size;
       float age=restart?hash(id+26.)*lifespan(size):hash(key-17.)*min(.035,dt);
       d=vec4(hit,size,age/3.);
     }
   }else{
     d.xy+=dt*drift(d);
     d.w+=dt/3.;
     // Stochastic rounding keeps sub-texel motion and age on RGBA8 devices.
     if(packedState){
       d.xy+=(vec2(hash(key+.7),hash(key+4.))-.5)/255.;
       d.w+=(hash(key)-.5)/255.;
     }
   }
   gl_FragColor=d;
 }`;

// A fresh impact spreads against the shield and recoils in place. Detached
// flecks live only through that impact. Only mobile beads leave a short neck.
const splatVertex=transport+`
 uniform sampler2D state;
 varying vec2 local;
 varying vec4 shape;
 void main(){
   vec4 d=texelFetch(state,ivec2(gl_InstanceID%${width},gl_InstanceID/${width}),0);
   if(d.z<=0.){gl_Position=vec4(2.,2.,0.,1.);return;}
   vec2 v=drift(d)*vec2(aspect,1.);
   float rate=length(v);
   float angle=hash(d.zz)*6.283;
   vec2 dir=rate>.002?normalize(v):vec2(sin(angle),cos(angle));
   float age=d.w*3.;
   float strike=1.-smoothstep(.015,.105,age);
   float spread=smoothstep(0.,.024,age)*strike;
   float trail=min(1.7,rate*3.);
   float r=(.0048+.023*d.z*d.z)*(1.+.85*spread);
   local=position.xy*vec2(1.65+strike*.85,1.65+strike*.85+.5*trail)-vec2(0.,.5*trail);
   vec2 offset=mat2(dir.y,-dir.x,dir.x,dir.y)*local;
   gl_Position=vec4((d.xy+r*offset/vec2(aspect,1.))*2.-1.,0.,1.);
   shape=vec4(trail,strike,d.z,1.-smoothstep(.68,1.,age/lifespan(d.z)));
 }`;
const splatFragment=`
 varying vec2 local;
 varying vec4 shape;
 void main(){
   float tail=shape.x,hit=shape.y,seed=shape.z;
   vec2 q=local;
   q.x+=sin(seed*56.+q.y*2.3)*(.09+.09*hit);
   q.x*=1.+.11*tail;
   q.y*=1.-.094*tail;
   float r2=dot(q,q);
   float cap=exp(-2.25*r2);
   float splash=0.;
   if(hit>0.){
     vec2 satellite=q-vec2(1.21+.38*seed,.72-seed);
     vec2 second=q+vec2(.79,1.4-.61*seed);
     splash=exp(-18.*dot(satellite,satellite))+.7*exp(-26.*dot(second,second));
     splash+=exp(-10.*abs(r2-.85))*.34;
     splash*=hit;
   }
   float trace=clamp(-q.y/(tail+.001),0.,1.);
   float thread=(1.-smoothstep(.06,.42,abs(q.x)))*(1.-trace)*smoothstep(.0,.68,-q.y)*min(1.,tail);
   float h=cap*(1.-.36*hit)+.27*thread+splash*.57;
   gl_FragColor=vec4(h*(.43+.51*seed),splash+hit*cap,thread,0.)*shape.w;
 }`;

// The liquid left by impacts is slower than the free beads. Integrate
// residue on a much coarser surface so the film spreads between streaks.
const residue=transport+`
 uniform float dt;
 uniform bool restart;
 uniform sampler2D history,impacts;
 varying vec2 at;
 void main(){
   vec2 from=at-runoff(at,.88,0.,true)*dt;
   float old=0.;
   if(!restart&&all(greaterThan(from,vec2(0.)))&&all(lessThan(from,vec2(1.))))
     old=texture2D(history,from).r;
   vec2 span=vec2(.006/aspect,.006);
   vec3 contact=texture2D(impacts,at).rgb;
   contact+=.5*(texture2D(impacts,at+span).rgb+texture2D(impacts,at-span).rgb
             +texture2D(impacts,at+vec2(span.x,-span.y)).rgb+texture2D(impacts,at+vec2(-span.x,span.y)).rgb);
   float deposited=dot(contact,vec3(1.6,11.,2.1));
   float shed=.86+1.65*speed*speed;
   float k=deposited+shed;
   float thickness=mix(old,deposited/k,1.-exp(-dt*k));
   // Avoid a permanent film when 8-bit rounding swallows the last drainage.
   gl_FragColor=vec4(max(0.,thickness-min(dt*.24,.002)),0.,0.,1.);
 }`;

export class LensRain {
 private readonly compute:GPUComputationRenderer;
 private readonly beads:Variable;
 private readonly field=new T.WebGLRenderTarget(1,1,{depthBuffer:false});
 private readonly sheet:T.Mesh<T.InstancedBufferGeometry,T.ShaderMaterial>;
 private readonly screen=new T.OrthographicCamera(-1,1,1,-1,0,1);
 private readonly previous=new T.Color();
 private readonly params={
   flux:{value:0},aspect:{value:1},speed:{value:0},helmet:{value:true},
   airVelocity:{value:new T.Vector3()},fall:{value:new T.Vector3()},spin:{value:new T.Vector3()},
   apparent:{value:new T.Vector3()},rayScale:{value:new T.Vector2()},rayOffset:{value:new T.Vector2()},
   clock:{value:0},dt:{value:0},restart:{value:true},packedState:{value:false},
 };
 private trail=new T.WebGLRenderTarget(1,1,{depthBuffer:false,format:T.RedFormat});
 private next=this.trail.clone();
 private coat=new T.ShaderMaterial({
   uniforms:{...this.params,history:{value:this.trail.texture},impacts:{value:this.field.texture}},
   vertexShader:`varying vec2 at;
     void main(){at=uv;gl_Position=vec4(position.xy,0.,1.);}`,
   fragmentShader:residue,depthWrite:false,depthTest:false,toneMapped:false
 });
 private quad=new FullScreenQuad(this.coat);
 get residue(){return this.trail.texture;}
 constructor(renderer:T.WebGLRenderer){
   const gpu=this.compute=new GPUComputationRenderer(width,height,renderer);
   const packed=!renderer.extensions.has('EXT_color_buffer_float');
   this.params.packedState.value=packed;
   gpu.setDataType(packed?T.UnsignedByteType:T.FloatType);
   this.beads=gpu.addVariable('beads',advance,gpu.createTexture());
   gpu.setVariableDependencies(this.beads,[this.beads]);
   Object.assign(this.beads.material.uniforms,this.params);
   const error=gpu.init();
   if(error)throw new Error(error);
   const geom=new T.InstancedBufferGeometry();
   geom.setAttribute('position',new T.Float32BufferAttribute([-1,-1,0,1,-1,0,1,1,0,-1,1,0],3));
   geom.setIndex([0,1,2,0,2,3]);geom.instanceCount=width*height;
   this.sheet=new T.Mesh(geom,new T.ShaderMaterial({
     uniforms:{...this.params,state:{value:null}},vertexShader:splatVertex,fragmentShader:splatFragment,
     transparent:true,depthWrite:false,depthTest:false,toneMapped:false,
     blending:T.CustomBlending,blendSrc:T.OneFactor,blendDst:T.OneFactor
   }));
   this.sheet.frustumCulled=false;
 }
 reset(){this.params.restart.value=true;}
 update(renderer:T.WebGLRenderer,size:T.Vector2,dt:number,rain:number,frame:LensFrame,helmet:boolean,scale:T.Vector2,offset:T.Vector2){
   const p=this.params;
   const k=Math.min(1,1440/size.x,600/size.y);
   const width=Math.max(1,Math.round(size.x*k)),height=Math.max(1,Math.round(size.y*k));
   if(dt===0&&!p.restart.value&&width===this.field.width&&height===this.field.height)return this.field.texture;
   p.aspect.value=size.x/size.y;
   p.dt.value=Math.min(.08,dt);
   p.clock.value=(p.clock.value+p.dt.value)%64;
   p.flux.value=rain;p.helmet.value=helmet;
   p.speed.value=Math.min(1.4,frame.air.length()/72);
   p.airVelocity.value.copy(frame.air);p.spin.value.copy(frame.spin);
   p.fall.value.copy(frame.fall);p.apparent.value.copy(frame.apparent);
   p.rayScale.value.copy(scale);p.rayOffset.value.copy(offset);
   if(dt>0||p.restart.value)this.compute.compute();
   this.sheet.material.uniforms.state.value=this.compute.getCurrentRenderTarget(this.beads).texture;
   this.field.setSize(width,height);
   // Keep history independent of dynamic scene resolution.
   const w=Math.max(1,Math.round(152*p.aspect.value));
   if(this.trail.width!==w){
     this.trail.setSize(w,152);this.next.setSize(w,152);
     p.restart.value=true;
   }
   const target=renderer.getRenderTarget(),alpha=renderer.getClearAlpha();
   renderer.getClearColor(this.previous);
   renderer.setClearColor(0,0);
   renderer.setRenderTarget(this.field);
   renderer.render(this.sheet,this.screen);
   if(dt>0||p.restart.value){
     this.coat.uniforms.history.value=this.trail.texture;
     renderer.setRenderTarget(this.next);
     this.quad.render(renderer);
     const swap=this.trail;this.trail=this.next;this.next=swap;
   }
   p.restart.value=false;
   renderer.setRenderTarget(target);
   renderer.setClearColor(this.previous,alpha);
   return this.field.texture;
 }
 dispose(){
   this.coat.dispose();this.quad.dispose();this.trail.dispose();this.next.dispose();
   this.compute.dispose();this.beads.material.dispose();
   this.sheet.material.dispose();this.sheet.geometry.dispose();this.field.dispose();
 }
}
