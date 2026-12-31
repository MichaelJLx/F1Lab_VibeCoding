import * as T from 'three';
import {WetBlur} from './WetBlur';
import {LensFrame,type RainFrame} from '../effects/RainFrame';
import {LensRain,visorGeometry} from './LensRain';
import {wetNoise,wetOptics} from './WetOptics';
import {CameraMotion} from './CameraMotion';

// A stable mask in visor space. R: wipe scratches, G: grit, B: oily film.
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
 for(let i=0;i<145;i++){
   const x=rand()*canvas.width,y=rand()*canvas.height;
   const length=7+rand()**3*112;
   const angle=.48*(x/768-1)+(rand()-.5)*1.6;
   ctx.save();ctx.translate(x,y);ctx.rotate(angle);
   const tracks=i%6===0?4:1;
   for(let j=0;j<tracks;j++){
     const d=j*rand()*3;
     ctx.globalAlpha=(.32+rand()*.64)/(1+j*.8);ctx.lineWidth=.7+rand()*.9;
     ctx.beginPath();ctx.moveTo(j*rand()*8,d);
     ctx.quadraticCurveTo(length*.48,d,length,d+length*length*.00056);
     ctx.stroke();
   }
   ctx.restore();
 }
 ctx.fillStyle='#0f0';
 for(let i=0;i<740;i++){
   const x=rand()*canvas.width,y=rand()*canvas.height,r=.55+rand()**5*2.5;
   ctx.globalAlpha=.32+rand()*.65;
   ctx.beginPath();ctx.ellipse(x,y,r,r*(.6+rand()*.7),rand()*Math.PI,0,2*Math.PI);
   ctx.fill();
 }
 // Soft residue streaks collect around the edges of the tear-off.
 const film=ctx.createRadialGradient(0,0,0,0,0,1);
 film.addColorStop(0,'#00f');film.addColorStop(1,'#000');
 ctx.fillStyle=film;
 for(let i=0;i<75;i++){
   const x=rand()*canvas.width,y=rand()*canvas.height;
   ctx.save();ctx.translate(x,y);ctx.rotate(.55*(x/768-1)+(rand()-.5)*.3);
   ctx.scale(12+rand()**2*105,3+rand()**2*22);
   ctx.globalAlpha=.24+rand()*.48;
   ctx.fillRect(-1,-1,2,2);ctx.restore();
 }
 return new T.CanvasTexture(canvas);
}

// Work in display space, after the scene's ACES pass. Copy only the resolved
// colour buffer, so MSAA, transparency and custom emissive materials stay intact.
export class CameraOptics {
 readonly motion=new CameraMotion();
 get noise(){return this.material.uniforms.noiseMap.value??=wetNoise();}
 prepareTrack(){this.motion.surfaces.prepare(this.noise);}
 private buffer?:T.FramebufferTexture;
 private size=new T.Vector2();
 private viewport=new T.Vector4();
 private reduced=false;
 // Keep the browser's multisampled canvas fixed. Only shade and copy
 // the active region, then resolve the optics across the full display.
 beginFrame(renderer:T.WebGLRenderer,scale:number){
   renderer.getDrawingBufferSize(this.size);
   this.reduced=scale<.999 && this.size.x>0 && this.size.y>0;
   if(!this.reduced)return;
   renderer.getViewport(this.viewport);
   this.size.multiplyScalar(scale).round().clampScalar(1,Infinity);
   const ratio=renderer.getPixelRatio();
   renderer.setViewport(0,0,this.size.x/ratio,this.size.y/ratio);
 }
 private screen=new T.OrthographicCamera(-1,1,1,-1,0,1);
 private material=new T.ShaderMaterial({
   uniforms:{
     frame:{value:null as T.FramebufferTexture|null},
     rain:this.motion.rain,film:{value:0},
     wetLights:{value:null as T.Texture|null},softFrame:{value:null as T.Texture|null},residue:{value:null as T.Texture|null},waterField:{value:null as T.Texture|null},noiseMap:{value:null as T.DataTexture|null},
     upEye:{value:new T.Vector3()},carEye:{value:new T.Vector3()},
     sensorTime:{value:0},
     moving:this.motion.enabled,travel:{value:this.motion.translation},turn:{value:this.motion.rotation},
     streakLimit:this.motion.streakLimit,
     wear:{value:null as T.CanvasTexture|null},
     shieldLight:{value:-1},visor:{value:false},onboard:{value:false},sunView:{value:new T.Vector3()},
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
     #include <common>
     uniform float sensorTime,shieldLight;
     varying vec2 p;
     uniform sampler2D frame,wear;
     uniform bool visor,onboard;
     uniform bool moving;
     uniform float streakLimit;
     uniform vec3 travel,turn;
     uniform vec3 sunView;
     uniform vec2 rayScale,rayOffset;
     ${visorGeometry}
     ${wetOptics}
     vec3 expose(vec2 uv,vec4 centre){
       float depthCode=motionDepth(centre.a);
       if(!moving || depthCode<.004)return centre.rgb;
       // Perspective flow: translation scales with inverse depth. Panning
       // changes the ray even for distant objects and during a sideways look.
       vec2 slope=(uv*2.-1.+rayOffset)*rayScale;
       vec3 delta=travel*depthCode*depthCode+cross(turn,vec3(slope,-1.));
       vec2 motion=.5*(delta.xy+slope*delta.z)/rayScale;
       vec2 extent=vec2(textureSize(frame,0));
       vec2 pixels=motion*extent;
       // Keep the sight line readable while the verge, walls and near
       // asphalt sweep past at their own projected velocities.
       float edge=smoothstep(.015,.58,dot(p,p));
       float limit=clamp(extent.x*streakLimit,4.,96.);
       motion*=mix(.42,1.,edge)*inversesqrt(1.+dot(pixels,pixels)/(limit*limit));
       float span=length(motion*extent);
       if(span<.85)return centre.rgb;
       // Symmetric pairs avoid shifting thin lines. More taps only for
       // fast foreground pixels, with stable sub-pixel dithering on long trails.
       int pairs=span<6.?2:(span<20.?4:6);
       // Rain haze already removes fine detail. Keep the exposure length
       // and depth rejection but use fewer pairs on its long streaks.
       if(rain>.55&&pairs>2)pairs-=pairs==6?2:1;
       float jitter=fract(52.982*fract(dot(gl_FragCoord.xy,vec2(.06711,.005837))))-.5;
       jitter*=smoothstep(6.,24.,span);
       vec3 sum=centre.rgb;
       float total=1.;
       for(int i=1;i<=6;i++){
         if(i>pairs)break;
         float t=(float(i)+jitter)/(float(pairs)+.5);
         vec2 offset=motion*(.5*t);
         vec4 a=texture2D(frame,uv-offset);
         vec4 b=texture2D(frame,uv+offset);
         // The car and cockpit write no motion depth. Reject silhouettes
         // across both ends of the exposure, including the halo and wheels.
         vec2 gap=abs(vec2(motionDepth(a.a),motionDepth(b.a))-depthCode)/depthCode;
         vec2 weights=(1.-smoothstep(vec2(.15),vec2(.48),gap))*(1.-.22*t*t);
         sum+=a.rgb*weights.x+b.rgb*weights.y;
         total+=weights.x+weights.y;
       }
       return sum/total;
     }
     vec3 bright(vec2 coord){
       vec3 s=texture2D(frame,coord).rgb;
       // Include saturated red lamps even though their luma is low.
       float peak=max(s.r,max(s.g,s.b));
       return s*s*smoothstep(.82,1.,peak);
     }
     vec3 sensor(vec3 c,vec2 uv){
       if(rain>0.){
         // FilmPass-style monochromatic grain at display resolution, after
         // refraction. Follow simulation time so pausing freezes the sensor.
         float grey=dot(c,vec3(.2126,.7152,.0722));
         float grain=rand(uv+fract(floor(sensorTime*48.)*.618034))-.5;
         c=mix(c,vec3(grey),rain*.06);
         c+=rain*grey*(1.-grey)*(.22*(grey-.43)+grain*.076);
       }
       return c;
     }
     void main(){
       float r2=dot(p,p);
       vec2 uv=.5+.5*p;
       float edge=0.,reflectance=0.,brow=0.,cheek=0.;
       vec3 hit=vec3(0.),inside=vec3(0.),ray=vec3(0.);
       if(visor){
         // The temples continue beyond the frame. Only the brow and cheek
         // pads occlude the view, without a closed oval or a bright side rim.
         float x2=p.x*p.x;
         brow=p.y+.034-.042*x2+.019*x2*x2;
         cheek=-p.y+.055*x2+.068*smoothstep(.68,1.06,abs(p.x));
         edge=max(brow,cheek);
         // The inner face wraps around the eye. Across the thin, locally parallel
         // faces the emerging ray is parallel to the incident ray. Retain only
         // its small lateral offset, not the angle inside the polycarbonate.
         vec2 slope=(p+rayOffset)*rayScale;
         ray=normalize(vec3(slope,-1.));
         vec3 inward;
         hit=lensPoint(slope,true,inward);
         inside=inward;
         vec3 glass=refract(ray,inward,1./1.586);
         float cosInside=max(.01,dot(-glass,inward));
         // Approximate depth for a colour-only pass: 2.5 mm shield, 3 m plane.
         vec2 lateral=(glass.xy+slope*glass.z)*(.0025/cosInside);
         uv+=.5*lateral/(3.*rayScale);
         // The lining fully occludes the glass in these pixels.
         if(edge>=.956){
           float lip=1.-smoothstep(.0,.032,abs(edge-.968));
           vec3 pad=vec3(.036,.041,.049)+vec3(.03,.035,.04)*lip;
           gl_FragColor=vec4(sensor(pad,uv),1.);
           return;
         }
         float grazing=1.-clamp(dot(-ray,inward),0.,1.);
         reflectance=.051+.949*pow(grazing,5.);
       }else if(onboard){
         uv-=.005*p*r2;
       }
       vec4 centre=texture2D(frame,uv);
       vec3 c=wetSurface(uv,centre,expose(uv,centre));
       // Soft shoulder, slightly cooler shadows and gradual optical falloff.
       float luma=dot(c,vec3(.2126,.7152,.0722));
       c+=.095*c*(1.-c)*(2.*c-1.);
       c+=mix(vec3(.002,.006,.013),vec3(.012,.004,-.006),luma)*(.94-.5*luma);
       c*=1.-.064*smoothstep(.32,1.91,r2);
       if(visor){
         float x2=p.x*p.x;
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
         float incidence=max(dot(ray,sunView),0.)*(1.-rain);
         float sun=pow(incidence,12.)*smoothstep(.26,.88,luma);
         float periphery=smoothstep(.045,.74,r2);
         // Keep grit round on wide and narrow screens. The residue stays fixed
         // to the visor while the reflected light changes with head movement.
         float aspect=rayScale.x/(2.*rayScale.y);
         vec2 maskUV=.5+.5*p*min(vec2(1.),vec2(aspect,1./aspect));
         // Arc length on the same curved sheet that carries the water.
         // Anchoring dirt here keeps its scale independent of the display.
         bool wrap=shieldLight>=0.;
         if(wrap){
           vec2 arc=hit.xy*(1.+vec2(12.33,.92)*hit.xy*hit.xy);
           maskUV=clamp(.5+arc/vec2(.312,.156),.001,.999);
           incidence*=mix(.66,1.,shieldLight);
           sun*=shieldLight;
         }
         vec3 marks=texture2D(wear,maskUV).rgb*mix(.32,1.,periphery);
         float grazingLight=pow(incidence,4.)*(.35+.65*luma);
         vec3 glint=vec3(.25+.44*grazingLight)+spread*.34;
         vec3 haze=vec3(.65,.72,.8)*(.085+.085*side)+.3*spread+vec3(.32,.28,.22)*grazingLight;
         c+=(1.-c)*(.09*spread+marks.r*glint+marks.b*haze+vec3(1.,.91,.75)*.075*sun);
         c+=marks.g*(glint*.72-c*.52);
         c-=marks.b*c*.085;
         c*=1.-.065*smoothstep(.86,1.,abs(p.x));
         c*=1.-.22*smoothstep(.79,.94,edge);
         if(wrap){
           // Secondary reflection on the rear face. Only broad patches
           // of sky and warm cockpit light survive the near-focus blur.
           vec3 bounce=reflect(ray,inside);
           float arc=smoothstep(.08,.9,abs(bounce.x));
           float daylight=smoothstep(-.12,.72,bounce.y);
           vec3 bounceTint=mix(vec3(.19,.155,.14),vec3(.61,.74,.82),daylight);
           float sheen=reflectance*(.27+arc*.88+.53*side);
           c=mix(c*vec3(.981,.998,.995),bounceTint,sheen);
           // Rolled tear-off edges. Two displaced, defocused highlights
           // catch light under the brow, well away from the sight line.
           float band=edge+(brow>cheek?-.057:.025)*x2-.009*p.x;
           float across=abs(band-.856);
           float blur=max(.004,fwidth(band)*1.35);
           float lip=1.-smoothstep(.002,.006+blur,across);
           float inner=1.-smoothstep(.0,.004+blur,abs(band-.832));
           float shadow=1.-smoothstep(.0,.022,abs(band-.869));
           float sideGlint=smoothstep(.05,.95,abs(p.x));
           float litArc=max(0.,dot(normalize(inside+ray*.36),-sunView));
           float light=.20+.24*side+.28*sideGlint+.46*shieldLight*litArc;
           light*=mix(.62,1.,smoothstep(.09,.67,luma));
           c*=1.-.24*shadow;
           c+=(1.-c)*vec3(.67,.85,.93)*light*(.24*lip+.07*inner+.029*smoothstep(.76,.86,band));
           // Light collected by fine wipe scratches and dry specks is
           // directional. Keep bright points out of the dark cockpit.
           vec2 slope=dot(sunView,inside)*inside.xy-sunView.xy;
           float flash=pow(max(0.,1.-dot(slope,slope)),6.)*shieldLight*smoothstep(.0,.52,incidence);
           float gleam=marks.r*(.04+.51*flash+.12*side)+marks.b*(.045+.11*flash);
           c+=(1.-c)*vec3(1.,.93,.78)*gleam*(.38+.62*luma)*(1.-.54*rain);
           c*=1.-marks.g*(.27+.14*periphery);
         }
       }
       if((visor||onboard)&&rain>0.)c=lensWater(uv,c);
       if(visor){
         float seam=1.-smoothstep(.0,.032,abs(edge-.968));
         vec3 lining=vec3(.036,.041,.049)+vec3(.03,.035,.04)*seam;
         c=mix(c,lining,smoothstep(.878,.956,edge));
       }
       c=sensor(c,uv);
       gl_FragColor=vec4(c,1.);
     }`
 });
 private car?:T.Group;
 private blur?:WetBlur;
 private drops?:LensRain;
 private weatherFrame?:RainFrame;
 private lensFrame=new LensFrame();
 private air=0;
 private dt=0;
 private incoming=0;
 private lensMode='';
 weather(car:T.Group|undefined,rain:number,dt:number,frame:RainFrame,exposed=true,water=rain){
   this.car=car;
   this.motion.rain.value=rain;
   this.dt=dt;
   const sensor=this.material.uniforms.sensorTime;
   sensor.value=(sensor.value+dt)%64;
   this.weatherFrame=frame;
   this.air=Math.min(frame.air.length()/72,1.25);
   this.incoming=exposed?rain:0;
   this.motion.surfaces.update(dt,rain>0?water:0,this.incoming,frame.wind);
   const film=this.material.uniforms.film;
   // Intercepted flux increases with speed, drainage continues under cover.
   const target=this.incoming*(.14+.87*Math.min(1,this.air));
   film.value=rain?T.MathUtils.damp(film.value,target,target>film.value?2.6:.65+this.air,dt):0;
 }
 resetWeather(){this.lensMode='';this.material.uniforms.film.value=0;}
 private wetFrame(renderer:T.WebGLRenderer,camera:T.PerspectiveCamera,mode:string){
   const u=this.material.uniforms;
   if(!u.rain.value){this.lensMode='';return;}
   this.blur??=new WetBlur();
   const onLens=mode==='helmet'||mode==='onboard';
   u.softFrame.value=this.blur.render(renderer,this.buffer!,this.size,onLens);
   if(onLens){
     u.wetLights.value=this.blur.highlights;
     this.drops??=new LensRain(renderer);
     const helmet=mode==='helmet',cut=mode!==this.lensMode;
     if(cut)this.drops.reset();
     this.lensFrame.update(this.weatherFrame!,camera,helmet,this.dt,cut);
     u.waterField.value=this.drops.update(renderer,this.size,this.dt,this.incoming,this.lensFrame,helmet,u.rayScale.value,u.rayOffset.value);
     u.residue.value=this.drops.residue;
     this.dt=0;
   }
   this.lensMode=mode;
 }
 private quad=new T.Mesh(new T.PlaneGeometry(2,2),this.material);
 render(renderer:T.WebGLRenderer,camera:T.PerspectiveCamera,sun:T.Vector3,mode:string,shieldLight=-1){
   const {x:w,y:h}=this.size;
   if(!w || !h)return;
   const u=this.material.uniforms;
   if(!this.buffer || this.buffer.image.width!==w || this.buffer.image.height!==h){
     this.buffer?.dispose();
     this.buffer=new T.FramebufferTexture(w,h);
     this.buffer.minFilter=this.buffer.magFilter=T.LinearFilter;
     u.frame.value=this.buffer;
   }
   if(u.rain.value>0){
     const up=u.upEye.value.set(0,1,0);
     if(this.car)up.applyQuaternion(this.car.quaternion);
     up.transformDirection(camera.matrixWorldInverse);
     if(this.car)u.carEye.value.copy(this.car.position).applyMatrix4(camera.matrixWorldInverse);
   }
   u.visor.value=mode==='helmet';
   u.shieldLight.value=shieldLight;
   if(u.visor.value)u.wear.value??=visorWear();
   u.onboard.value=mode==='onboard';
   u.sunView.value.copy(sun).transformDirection(camera.matrixWorldInverse);
   const projection=camera.projectionMatrix.elements;
   u.rayScale.value.set(1/projection[0],1/projection[5]);
   u.rayOffset.value.set(projection[8],projection[9]);
   renderer.copyFramebufferToTexture(this.buffer);
   if(this.reduced)renderer.setViewport(this.viewport);
   this.wetFrame(renderer,camera,mode);
   renderer.render(this.quad,this.screen);
 }
 dispose(){
   this.motion.surfaces.dispose();
   this.blur?.dispose();this.drops?.dispose();
   this.material.uniforms.noiseMap.value?.dispose();
   this.material.uniforms.wear.value?.dispose();
   this.buffer?.dispose();
   this.quad.geometry.dispose();
   this.material.dispose();
 }
}
