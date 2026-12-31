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
 // In the lens path the local mean already exists in the vertical filter.
 // Write its colour and the scattering pyramid base in the same WebGL2 draw.
 private readonly lens=new T.WebGLRenderTarget(1,1,{count:2,depthBuffer:false});
 private readonly extract=new T.ShaderMaterial({
   depthTest:false,depthWrite:false,
   uniforms:{...this.y.uniforms,source:{value:null as T.Texture|null},stepUV:{value:new T.Vector2()}},
   vertexShader:VerticalBlurShader.vertexShader,
   fragmentShader:`
     layout(location=1) out highp vec4 emitters;
     uniform sampler2D source;
     uniform vec2 stepUV;
     vec3 bright(vec2 uv,float local){
       vec3 rgb=texture2D(source,uv).rgb;
       float peak=max(rgb.r,max(rgb.g,rgb.b));
       float chroma=peak-min(rgb.r,min(rgb.g,rgb.b));
       float contrast=peak-local;
       float energy=smoothstep(.5,.94,peak+.26*chroma)*smoothstep(.035,.31,contrast+.18*chroma);
       return rgb*rgb*energy;
     }
   `+VerticalBlurShader.fragmentShader.replace('gl_FragColor = sum;',`
       gl_FragColor=sum;
       // Match the former RGBA8 intermediate, including UNORM rounding.
       float local=dot(roundEven(clamp(sum.rgb,0.,1.)*255.)/255.,vec3(.25,.6,.15));
       vec2 a=stepUV,b=vec2(a.x,-a.y);
       vec3 e=bright(vUv,local);
       e+=bright(vUv+a,local)+bright(vUv-a,local)+bright(vUv+b,local)+bright(vUv-b,local);
       emitters=vec4(e*.2,1.);
   `)
 });
 get highlights(){return this.lens.textures[1];}
 constructor(){
   this.highlights.generateMipmaps=true;
   this.highlights.minFilter=T.LinearMipmapLinearFilter;
 }
 render(renderer:T.WebGLRenderer,frame:T.Texture,size:T.Vector2,visor=false){
   const k=Math.min(.33,640/size.x,280/size.y);
   const w=Math.max(1,Math.round(size.x*k)),h=Math.max(1,Math.round(size.y*k));
   const output=visor?this.lens:this.blurred;
   this.line.setSize(w,h);output.setSize(w,h);
   const target=renderer.getRenderTarget();
   this.x.uniforms.h.value=1/w;this.x.uniforms.tDiffuse.value=frame;
   this.y.uniforms.v.value=1.55/h;this.y.uniforms.tDiffuse.value=this.line.texture;
   try{
     this.quad.material=this.x;renderer.setRenderTarget(this.line);this.quad.render(renderer);
     if(visor){
       this.extract.uniforms.source.value=frame;
       this.extract.uniforms.stepUV.value.set(.32/w,.32/h);
     }
     this.quad.material=visor?this.extract:this.y;
     renderer.setRenderTarget(output);this.quad.render(renderer);
     return output.texture;
   }finally{renderer.setRenderTarget(target);}
 }
 dispose(){
   this.lens.dispose();this.extract.dispose();
   this.line.dispose();this.blurred.dispose();this.x.dispose();this.y.dispose();this.quad.dispose();
 }
}
