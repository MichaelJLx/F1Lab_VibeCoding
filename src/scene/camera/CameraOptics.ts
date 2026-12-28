import * as T from 'three';

// A stable mask in visor space. Red stores fine wipe arcs, green stores dust.
// Generate it once, only when the helmet is actually used.
function visorWear(){
 const canvas=document.createElement('canvas');
 canvas.width=1536;canvas.height=768;
 const ctx=canvas.getContext('2d')!;
 ctx.fillStyle='#000';ctx.fillRect(0,0,canvas.width,canvas.height);
 let seed=413;
 const rand=()=>{
   seed=(Math.imul(seed,1664525)+1013904223)>>>0;
   return seed/4294967296;
 };
 ctx.globalCompositeOperation='lighter';
 ctx.strokeStyle='#f00';ctx.lineCap='round';
 for(let i=0;i<115;i++){
   const x=rand()*canvas.width,y=rand()*canvas.height;
   const length=7+rand()**3*112;
   const angle=.48*(x/768-1)+(rand()-.5)*1.6;
   ctx.save();ctx.translate(x,y);ctx.rotate(angle);
   ctx.globalAlpha=.28+rand()*.63;ctx.lineWidth=.55+rand()*.9;
   ctx.beginPath();ctx.moveTo(0,0);
   ctx.quadraticCurveTo(length*.48,0,length,length*length*.00056);
   ctx.stroke();ctx.restore();
 }
 ctx.fillStyle='#0f0';
 for(let i=0;i<460;i++){
   ctx.globalAlpha=.2+rand()*.65;
   ctx.beginPath();ctx.arc(rand()*canvas.width,rand()*canvas.height,.45+rand()**4*1.6,0,2*Math.PI);
   ctx.fill();
 }
 return new T.CanvasTexture(canvas);
}

// Work in display space, after the scene's ACES pass. Copy only the resolved
// colour buffer, so MSAA, transparency and custom emissive materials stay intact.
export class CameraOptics {
 private buffer?:T.FramebufferTexture;
 private size=new T.Vector2();
 private screen=new T.OrthographicCamera(-1,1,1,-1,0,1);
 private material=new T.ShaderMaterial({
   uniforms:{
     frame:{value:null as T.FramebufferTexture|null},
     wear:{value:null as T.CanvasTexture|null},
     visor:{value:false},onboard:{value:false},sunView:{value:new T.Vector3()},
     rayScale:{value:new T.Vector2()},rayOffset:{value:new T.Vector2()}
   },
   depthTest:false,depthWrite:false,toneMapped:false,
   vertexShader:`
     varying vec2 p;
     void main(){
       p=position.xy;
       gl_Position=vec4(p,0.,1.);
     }`,
   fragmentShader:`
     varying vec2 p;
     uniform sampler2D frame,wear;
     uniform bool visor,onboard;
     uniform vec3 sunView;
     uniform vec2 rayScale,rayOffset;
     vec3 bright(vec2 coord){
       vec3 s=texture2D(frame,coord).rgb;
       // Include saturated red lamps even though their luma is low.
       float peak=max(s.r,max(s.g,s.b));
       return s*s*smoothstep(.82,1.,peak);
     }
     void main(){
       float r2=dot(p,p);
       vec2 uv=.5+.5*p;
       float reflectance=0.;
       if(visor){
         // The inner face wraps around the eye. Across the thin, locally parallel
         // faces the emerging ray is parallel to the incident ray. Retain only
         // its small lateral offset, not the angle inside the polycarbonate.
         vec2 slope=(p+rayOffset)*rayScale;
         vec3 ray=normalize(vec3(slope,-1.));
         vec3 inward=normalize(vec3(-slope*vec2(.86,.24),1.));
         vec3 glass=refract(ray,inward,1./1.586);
         float cosInside=max(.01,dot(-glass,inward));
         // Approximate depth for a colour-only pass: 2.5 mm shield, 3 m plane.
         vec2 lateral=(glass.xy+slope*glass.z)*(.0025/cosInside);
         uv+=.5*lateral/(3.*rayScale);
         float grazing=1.-clamp(dot(-ray,inward),0.,1.);
         reflectance=.051+.949*pow(grazing,5.);
       }else if(onboard){
         uv-=.005*p*r2;
       }
       vec3 c=texture2D(frame,uv).rgb;
       // Soft shoulder, slightly cooler shadows and gradual optical falloff.
       float luma=dot(c,vec3(.2126,.7152,.0722));
       c+=.095*c*(1.-c)*(2.*c-1.);
       c+=mix(vec3(.002,.006,.013),vec3(.012,.004,-.006),luma)*(.94-.5*luma);
       c*=1.-.064*smoothstep(.32,1.91,r2);
       if(visor){
         // The temples continue beyond the frame. Only the brow and cheek
         // pads occlude the view, without a closed oval or a bright side rim.
         float x2=p.x*p.x;
         float brow=p.y+.034-.042*x2+.019*x2*x2;
         float cheek=-p.y+.055*x2+.068*smoothstep(.68,1.06,abs(p.x));
         float edge=max(brow,cheek);
         float tint=smoothstep(.34,.94,p.y);
         c*=vec3(.997,1.,1.)-tint*vec3(.15,.095,.07);
         float side=.5+.5*sunView.x*p.x;
         float sky=reflectance*tint*(.25+.45*side);
         c=mix(c,vec3(.59,.72,.81),sky);
         // Short light spread from the visible image only. Halo and cockpit
         // depth occlusion are already resolved in the colour buffer.
         vec2 radius=vec2(.0028)/rayScale;
         vec3 spread=.25*(bright(uv+radius)+bright(uv-radius)
                         +bright(uv+vec2(radius.x,-radius.y))
                         +bright(uv+vec2(-radius.x,radius.y)));
         vec3 ray=normalize(vec3((p+rayOffset)*rayScale,-1.));
         float incidence=max(dot(ray,sunView),0.);
         float sun=pow(incidence,12.)*smoothstep(.26,.88,luma);
         float periphery=smoothstep(.12,.81,r2);
         vec2 marks=texture2D(wear,.5+.5*p).rg*mix(.1,1.,periphery);
         vec3 glint=vec3(.13+.36*sun)+spread*.27;
         c+=((1.-c)*(.073*spread+marks.r*glint+vec3(1.,.91,.75)*.075*sun));
         c+=marks.g*(glint*.84-c*.19);
         c*=1.-.065*smoothstep(.86,1.,abs(p.x));
         c*=1.-.22*smoothstep(.79,.94,edge);
         float seam=1.-smoothstep(.0,.032,abs(edge-.968));
         vec3 lining=vec3(.036,.041,.049)+vec3(.03,.035,.04)*seam;
         c=mix(c,lining,smoothstep(.878,.956,edge));
       }
       gl_FragColor=vec4(c,1.);
     }`
 });
 private quad=new T.Mesh(new T.PlaneGeometry(2,2),this.material);
 render(renderer:T.WebGLRenderer,camera:T.PerspectiveCamera,sun:T.Vector3,mode:string){
   const {x:w,y:h}=renderer.getDrawingBufferSize(this.size);
   if(!w || !h)return;
   const u=this.material.uniforms;
   if(!this.buffer || this.buffer.image.width!==w || this.buffer.image.height!==h){
     this.buffer?.dispose();
     this.buffer=new T.FramebufferTexture(w,h);
     this.buffer.minFilter=this.buffer.magFilter=T.LinearFilter;
     u.frame.value=this.buffer;
   }
   u.visor.value=mode==='helmet';
   if(u.visor.value)u.wear.value??=visorWear();
   u.onboard.value=mode==='onboard';
   u.sunView.value.copy(sun).transformDirection(camera.matrixWorldInverse);
   const projection=camera.projectionMatrix.elements;
   u.rayScale.value.set(1/projection[0],1/projection[5]);
   u.rayOffset.value.set(projection[8],projection[9]);
   renderer.copyFramebufferToTexture(this.buffer);
   renderer.render(this.quad,this.screen);
 }
 dispose(){
   this.material.uniforms.wear.value?.dispose();
   this.buffer?.dispose();
   this.quad.geometry.dispose();
   this.material.dispose();
 }
}
