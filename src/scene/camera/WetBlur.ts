import * as T from 'three';
import {HorizontalBlurShader} from 'three/addons/shaders/HorizontalBlurShader.js';
import {VerticalBlurShader} from 'three/addons/shaders/VerticalBlurShader.js';
import {FullScreenQuad} from 'three/addons/postprocessing/Pass.js';

// Share a reduced Gaussian pyramid level between road roughness, translucent
// visor beads and scattering around lights. No second render of the world.
export class WetBlur {
 private readonly x=new T.ShaderMaterial({...HorizontalBlurShader,uniforms:T.UniformsUtils.clone(HorizontalBlurShader.uniforms),depthTest:false,depthWrite:false});
 private readonly y=new T.ShaderMaterial({...VerticalBlurShader,uniforms:T.UniformsUtils.clone(VerticalBlurShader.uniforms),depthTest:false,depthWrite:false});
 private readonly quad=new FullScreenQuad(this.x);
 private readonly line=new T.WebGLRenderTarget(1,1,{depthBuffer:false});
 private readonly blurred=new T.WebGLRenderTarget(1,1,{depthBuffer:false});
 // Extract small emitters before the Gaussian average erases them.
 // Work in the same display space as the resolved frame. Comparing to
 // the local mean keeps the whole overcast sky from becoming an emitter.
 private readonly lights=new T.WebGLRenderTarget(1,1,{
   depthBuffer:false,generateMipmaps:true,minFilter:T.LinearMipmapLinearFilter
 });
 private readonly extract=new T.ShaderMaterial({
   depthTest:false,depthWrite:false,
   uniforms:{source:{value:null as T.Texture|null},mean:{value:this.blurred.texture},stepUV:{value:new T.Vector2()}},
   vertexShader:`varying vec2 st;
     void main(){st=uv;gl_Position=vec4(position.xy,0.,1.);}`,
   fragmentShader:`
     varying vec2 st;
     uniform sampler2D source,mean;
     uniform vec2 stepUV;
     vec3 bright(vec2 uv,float local){
       vec3 rgb=texture2D(source,uv).rgb;
       float peak=max(rgb.r,max(rgb.g,rgb.b));
       float chroma=peak-min(rgb.r,min(rgb.g,rgb.b));
       float contrast=peak-local;
       float energy=smoothstep(.5,.94,peak+.26*chroma)*smoothstep(.035,.31,contrast+.18*chroma);
       return rgb*rgb*energy;
     }
     void main(){
       float local=dot(texture2D(mean,st).rgb,vec3(.25,.6,.15));
       vec2 a=stepUV,b=vec2(a.x,-a.y);
       vec3 e=bright(st,local);
       e+=bright(st+a,local)+bright(st-a,local)+bright(st+b,local)+bright(st-b,local);
       gl_FragColor=vec4(e*.2,1.);
     }`
 });
 get highlights(){return this.lights.texture;}
 render(renderer:T.WebGLRenderer,frame:T.Texture,size:T.Vector2,visor=false){
   const k=Math.min(.33,640/size.x,280/size.y);
   const w=Math.max(1,Math.round(size.x*k)),h=Math.max(1,Math.round(size.y*k));
   this.line.setSize(w,h);this.blurred.setSize(w,h);
   const target=renderer.getRenderTarget();
   this.x.uniforms.h.value=1/w;this.x.uniforms.tDiffuse.value=frame;
   this.y.uniforms.v.value=1.55/h;this.y.uniforms.tDiffuse.value=this.line.texture;
   this.quad.material=this.x;renderer.setRenderTarget(this.line);this.quad.render(renderer);
   this.quad.material=this.y;renderer.setRenderTarget(this.blurred);this.quad.render(renderer);
   if(visor){
     this.lights.setSize(w,h);
     this.extract.uniforms.source.value=frame;
     this.extract.uniforms.stepUV.value.set(.32/w,.32/h);
     this.quad.material=this.extract;renderer.setRenderTarget(this.lights);this.quad.render(renderer);
   }
   renderer.setRenderTarget(target);
   return this.blurred.texture;
 }
 dispose(){
   this.lights.dispose();this.extract.dispose();
   this.line.dispose();this.blurred.dispose();this.x.dispose();this.y.dispose();this.quad.dispose();
 }
}
