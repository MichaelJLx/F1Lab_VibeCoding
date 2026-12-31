import * as T from 'three';
import {ImprovedNoise} from 'three/addons/math/ImprovedNoise.js';

// A seamless tile in two frequency bands. Sample it in road coordinates
// for aggregate, in lens coordinates for patchy wetting of the tear-off.
export function wetNoise(){
 const n=new ImprovedNoise(),size=128,data=new Uint8Array(size*size*4);
 for(let y=0;y<size;y++)for(let x=0;x<size;x++){
   const u=x*2*Math.PI/size,v=y*2*Math.PI/size;
   const a=(3+Math.cos(v))*Math.cos(u),b=(3+Math.cos(v))*Math.sin(u),c=Math.sin(v);
   const i=(y*size+x)*4;
   for(let k=0;k<3;k++){
     const f=[1,3,6][k];
     data[i+k]=T.MathUtils.clamp(127+149*n.noise(a*f,b*f,c*f+10*k),0,255);
   }
   data[i+3]=255;
 }
 const tex=new T.DataTexture(data,size,size);
 tex.wrapS=tex.wrapT=T.RepeatWrapping;
 tex.minFilter=T.LinearMipmapLinearFilter;tex.magFilter=T.LinearFilter;
 tex.generateMipmaps=true;tex.needsUpdate=true;
 return tex;
}

// During rain alpha stores a road flag and inverse depth. Screen-space
// hits supply only low-frequency reflected radiance on rough wet asphalt.
export const wetOptics=`
 uniform float rain,film;
 uniform sampler2D softFrame,wetLights,waterField,noiseMap,residue;
 uniform vec3 upEye,carEye;
 float motionDepth(float a){
   if(rain==0.)return 1.-a;
   return a<.5?1.-2.*a:2.-2.*a;
 }
 vec3 wetSurface(vec2 uv,vec4 surface,vec3 colour){
   if(rain==0.||surface.a>=.49)return colour;
   float code=motionDepth(surface.a);
   float depth=1./max(.0001,code*code);
   vec3 incident=vec3((uv*2.-1.+rayOffset)*rayScale,-1.);
   float cosine=clamp(-dot(normalize(incident),upEye),0.,1.);
   if(cosine<.025||depth>95.)return colour;
   float planeDepth=dot(carEye,upEye)/dot(incident,upEye);
   depth=mix(depth,planeDepth,1.-smoothstep(.045,.14,abs(planeDepth-depth)/depth));
   float fade=rain*(1.-smoothstep(60.,95.,depth));
   float fresnel=.04+.19*pow(1.-cosine,4.);
   // Ignore sub-visible reflection weights on rough, steeply viewed tarmac.
   if(fade*fresnel<.019)return colour;
   // Only add a muted reflection where a real object is found. Puddle
   // coverage and sky reflection are evaluated on the asphalt geometry.
   vec3 reflected=reflect(incident,upEye);
   float tolerance=max(.32,depth*.09);
   // A ray's projected UV is independent of absolute depth. Four increasing
   // steps cover the same near-contact to distant reflection interval.
   for(int j=0;j<4;j++){
     float f=.20+.26*float(j);
     vec3 ray=incident+reflected*(.012+f*f*(.55+1.65*f));
     vec3 samplePos=ray*depth;
     if(samplePos.z>-.05)break;
     vec2 tap=.5+.5*(ray.xy/(-ray.z*rayScale)-rayOffset);
     if(any(lessThan(tap,vec2(0.)))||any(greaterThan(tap,vec2(1.))))break;
     float mask=texture2D(frame,tap).a;
     if(mask<.5)continue;
     float z=motionDepth(mask);
     float obstacle=1./max(.0001,z*z);
     float confidence=1.;
     if(mask>.998){
       vec3 offset=samplePos-carEye;
       // The wet-road pass follows transparent spray. Fade uncertain
       // near-car hits before the end of the reflection volume, or its
       // silhouette cuts a hard edge across the already resolved mist.
       confidence=(1.-smoothstep(5.,12.,dot(offset,offset)))*
                   (1.-smoothstep(1.05,1.65,dot(offset,upEye)));
       if(confidence<=0.)continue;
       obstacle=-samplePos.z;
     }
     float hit=smoothstep(-tolerance,0.,obstacle-depth)*(1.-smoothstep(.0,tolerance,obstacle+samplePos.z));
     if(hit<.08)continue;
     vec2 smear=vec2(.008,.022+.023*f);
     vec3 sheen=texture2D(softFrame,tap).rgb*.4+.30*(texture2D(softFrame,tap+smear).rgb+texture2D(softFrame,tap-smear).rgb);
     float weight=fade*fresnel*hit*(1.-.68*f)*confidence*smoothstep(.08,.26,hit);
     return mix(colour,sheen,weight);
   }
   return colour;
 }

 // The camera focuses down track. Lens droplets are out of focus even when
 // the road is sharp. Slope bends light, thickness diffuses it locally.
 vec3 lensWater(vec2 uv,vec3 c){
   vec2 texel=1./vec2(textureSize(waterField,0));
   vec3 water=texture2D(waterField,uv).rgb;
   vec2 scale=vec2(rayScale.y/rayScale.x,1.);
   vec2 plane=p/scale;
   vec3 grain=texture2D(noiseMap,plane*.115).rgb;
   float trail=texture2D(residue,uv).r;
   // Extinction increases with both suspended microdroplets and the
   // actual water left along recent tracks. Keep clear patches between hits.
   float patches=smoothstep(.39,.75,.68*grain.r+.32*grain.g);
   float veil=film*(.16+.48*patches+.14*smoothstep(.33,.98,dot(p,p)));
   float haze=clamp(veil+1.23*trail,0.,1.);
   vec2 offset=(grain.gb-.5)*scale*(.009*film+.032*trail);
   float strike=water.g;
   vec2 slope=vec2(0.);
   float lens=smoothstep(.002,.39,water.r+.28*strike+.12*water.b);
   if(lens>0.){
     vec2 dx=vec2(texel.x,0.),dy=vec2(0.,texel.y);
     slope=vec2(texture2D(waterField,uv+dx).r-texture2D(waterField,uv-dx).r,
                     texture2D(waterField,uv+dy).r-texture2D(waterField,uv-dy).r);
     offset+=slope*scale*(.059+strike*.092);
   }
   vec3 diffused=texture2D(softFrame,uv+offset).rgb;
   float sheet=smoothstep(.42,1.,haze);
   if(sheet>.01){
     vec2 span=scale*(.009+.018*trail+.006*sheet);
     vec2 at=uv+offset;
     vec3 halo=texture2D(softFrame,at+span).rgb+texture2D(softFrame,at-span).rgb
             +texture2D(softFrame,at+vec2(span.x,-span.y)).rgb+texture2D(softFrame,at+vec2(-span.x,span.y)).rgb;
     diffused=mix(diffused,.25*halo,sheet*.64);
   }
   float light=dot(diffused,vec3(.25,.6,.15));
   float scatter=clamp(haze+(.85+.1*strike)*lens,0.,.995);
   c=mix(c,diffused,scatter);
   // Diffusion is strongest over wet trails near bright objects. The
   // contact flash follows the local illumination and dies with the splash.
   c+=max(vec3(0.),diffused-c)*haze*.36;
   c=mix(c,vec3(.50,.56,.58),.095*haze);
   // The same water that refracts the image also scatters light. A
   // curved bead samples a displaced cone of directions. The wide lobe
   // lights its footprint, the narrow lobe travels across it as we turn.
   if(lens>.001||trail>.025){
     float spread=log2(max(1.,float(textureSize(wetLights,0).y)/185.));
     vec2 at=uv+offset;
     vec3 wide=textureLod(wetLights,uv+offset*.27,spread+2.28).rgb;
     vec3 core=textureLod(wetLights,at,spread+.62+.65*water.r).rgb;
     float bead=smoothstep(.009,.19,water.r+.20*strike);
     float rim=bead*(1.-smoothstep(.14,.38,water.r));
     vec3 glow=wide*(bead*1.85+rim+trail*.66)+core*lens*(1.56+1.1*strike);
     // Roll off the bright core without bleaching the red/green LEDs.
     c+=(1.-c)*(glow/(.8+glow));
   }
   c+=lens*(.47-light)*.116;
   c+=(.15+.85*light)*(.084*strike-.104*slope.y*lens+.018*water.b);
   return c;
 }`;
