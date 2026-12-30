// Project in track metres before display scaling so joins, changes of
// camera and quantisation of the screen depth never move the water.
export const ripple=`
 uniform float wetSeconds,falling;
 uniform vec2 impactWind;
 vec3 ripple(vec2 metres,float footprint){
   vec2 cell=metres*3.2;
   vec3 seed=fract(floor(cell).xyx*vec3(.1031,.1030,.0973));
   seed+=dot(seed,seed.yzx+33.33);
   seed=fract((seed.xxy+seed.yzz)*seed.zyx);
   float time=wetSeconds*(1.+1.5*falling)+seed.z;
   // Renew the impact site between hits. Fade waves before their
   // wavelength drops below a pixel or the ring reaches a cell edge.
   vec2 delta=fract(cell)-(.30+.40*fract(seed.xy+floor(time)*vec2(.61,.37)));
   // The short-lived crown leans into the incident momentum. Capillary
   // waves propagate from the fixed impact point, not with the wind.
   float r=length(delta),age=fract(time)/(1.+1.5*falling);
   float front=r-.61*age;
   float pulse=exp(-300.*front*front-5.*age)*(1.-smoothstep(.235,.30,r));
   float ring=sin(78.*front)*pulse*(1.-smoothstep(.005,.019,footprint));
   vec2 splash=delta-impactWind*(.31*min(age,.086));
   float rim=length(splash)-min(.085,age*1.35);
   float crown=exp(-1280.*rim*rim-24.*age)*(1.-smoothstep(.19,.29,r));
   return vec3(delta/max(r,.006)*ring,crown)*(1.-smoothstep(.006,.042,footprint));
 }`;

export const asphalt=(wear?:string)=>`
 vec2 tile=pavement/2.1;
 vec3 low=texture2D(drainage,pavement*.023).rgb;
 vec3 high=texture2D(drainage,pavement*.137).rgb;
 // The useful range of the linear 8-bit asphalt scan is centred on 108/255.
 float grain=stoneReady?clamp((texture2D(stoneHeight,tile).r-.4235)*42.,-1.,1.):high.b-.5;
 vec2 stone=stoneReady?(texture2D(stoneNormal,tile).rg-.5)*3.4:(high.gb-.5)*.32;
 vec3 aggregate=stoneReady?clamp(texture2D(stoneColor,tile).rgb/.06,.36,1.91):vec3(1.);
 diffuseColor.rgb*=mix(vec3(1.),aggregate,.83)*(1.+.10*(low.g-.5)+.18*grain);
 ${wear??'bump=stone*.82;'}
 if(wet>0.){
   float grade=1.-abs(dot(normalize(vNormal),viewMatrix[1].xyz));
   float hollow=dot(low.rg,vec2(.46,.18))+dot(high.rg,vec2(.23,.13));
   float level=hollow${wear?'+.055*wash-.035*polish+.053*joint':''}+.145*(filmMm-1.)-.105*grain-min(.16,grade*9.);
   float pool=smoothstep(.461,.745,level);
   float footprint=max(length(dFdx(pavement)),length(dFdy(pavement)));
   vec3 impact=vec3(0.);
   if(falling>0. && footprint<.042)impact=ripple(pavement,footprint)*sqrt(falling);
   bump=mix(bump,stone*(1.-.79*pool)+(high.gb-.5)*.11+impact.xy*(.055+.30*pool),wet);
   glint=impact.z*(.09+.34*pool);
   diffuseColor.rgb*=1.+wet*(.22*grain+.27*(high.b-.5)-.2*pool);
   roughnessFactor=mix(roughnessFactor,${wear?'.375+.085*grit':'.36'},wet*pool);
   normal=mix(normal,nonPerturbedNormal,pool*wet);
   coat=wet*(.048+.24*pool);
 }`;
