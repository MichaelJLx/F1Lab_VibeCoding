import {MeshoptDecoder} from 'three/addons/libs/meshopt_decoder.module.js';
import {Driver} from './vehicle/Driver';
import {broadcastEye} from './camera/Broadcast';
import {ChaseMount,sceneNear} from './camera/ChaseMount';
import {RainFrame} from './effects/RainFrame';
import {Rain} from './effects/Rain';
import {BodyWeather} from './vehicle/BodyWeather';
import {CarMotion} from './vehicle/CarMotion';
import {CameraOptics} from './camera/CameraOptics';
import {HelmetMount} from './camera/HelmetMount';
import {StartGantry} from './environment/StartGantry';
import {sampleWeather,type Condition} from '../simulation/vehicle/Conditions';
import type {TyreCompound} from '../simulation/vehicle/TyreCompound';
import {bindCameraHousing} from './vehicle/CameraHousing';
import {styleSteeringControls} from './vehicle/SteeringControls';
import cameraRig from '../../vehicles/rb22/rig/cameras.json';
import {RearLight,type RearLightState} from './vehicle/RearLight';
import {pressureMap} from './pressure/PressureMap';
import {createAirflow,airflowShape,previewWind} from './airflow/Airflow';
import {bindSuspensionLinks,fitDiffuserEdges} from './vehicle/SuspensionLinks';
import {staticDrop,rootClearance,staticRake,pivotHeight} from '../simulation/vehicle/AeroPlatform';
import {takeModel} from './vehicle/ModelRequests';
import {TyreSmoke} from './effects/TyreSmoke';
import {SkidSparks} from './effects/SkidSparks';
import {energyWindow,shiftRpm} from '../simulation/vehicle/Gearbox';
import {mirrorGlare} from './vehicle/MirrorGlare';
import {tyreView} from './vehicle/TyreView';
import {suspensionParameters,type Corner} from '../simulation/vehicle/Suspension';
import {sidewallExposure,wheelShadow} from './vehicle/WheelEffects';
import {setFlap,splitFlap,contactShadow} from './vehicle/ActiveWings';
import * as T from 'three';
import {OrbitControls} from 'three/addons/controls/OrbitControls.js';
import {GLTFLoader} from 'three/addons/loaders/GLTFLoader.js';
import {Daylight} from './environment/Daylight';
import {GpuTiming} from './GpuTiming';
import {PhysicsClient} from '../simulation/runtime/PhysicsClient';
import {CircuitSession} from '../app/CircuitSession';
import type {CircuitData} from '../tracks/CircuitData';
import {HelmetLook} from './camera/HelmetLook';
import wheelRig from '../../vehicles/rb22/rig/wheels.json';
import {type Cruise,type CruiseSnapshot,type ReviewFrame} from '../simulation/driving/Cruise';
export type View='helmet'|'trackside'|'onboard'|'hero'|'bottom'|'top'|'side'|'front'|'rear';
export const defaultView:View='hero';
export const names:Record<string,string>={body:'车身 / 侧箱',floor:'底板 / 扩散器',cockpit:'座舱 / Halo','front-wing':'前翼','rear-wing':'后翼',FL:'左前轮',FR:'右前轮',RL:'左后轮',RR:'右后轮'};
// Local broadcast positions, in track metres. Choose the next shot at its coverage boundary.

export class Inspector {
 gantry:StartGantry;
 onStartFrame?: (now:number)=>void;
 launch(reactionMs:number){
   if(!this.cruise.awaitingStart)return;
   this.cruise.launchFromGrid(reactionMs);this.physics.session('launch',reactionMs);
   this.last=performance.now();
   this.onCruise(this.cruise.snapshot());
 }
 private viewportWidth=1;private viewportHeight=1;private projectionMode='';
 private cockpitProjection(){
   const cockpit=this.mode==='helmet'||this.mode==='onboard';
   const key=`${cockpit}/${this.viewportWidth}/${this.viewportHeight}`;if(key===this.projectionMode)return;this.projectionMode=key;
   // The console has its own layout row. Move cockpit framing upward within
   // the remaining canvas without raising the driver's physical eye position.
   if(cockpit)this.camera.setViewOffset(this.viewportWidth,this.viewportHeight,0,Math.min(32,this.viewportHeight*.05),this.viewportWidth,this.viewportHeight);
   else this.camera.clearViewOffset();
 }

 private scratch={inverse:new T.Quaternion(),head:new T.Vector3(),eye:new T.Vector3(),patch:new T.Vector3(),roadUp:new T.Vector3()};
 private rainFrame=new RainFrame();
 private bodyWeather=new BodyWeather();
 private lcdTime=0;
 private gpu:GpuTiming;
 private metrics={frames:0,elapsed:0,cpu:0,last:0};
 tyreViews:Partial<Record<Corner,ReturnType<typeof tyreView>>>={};
 private session:CircuitSession;
 private physics:PhysicsClient;
 private connectPhysics(){
   this.motion=new CarMotion();
   return new PhysicsClient(this.cruise,(stamp,step)=>{
     this.invalidate();
     this.motion.receive(this.cruise,stamp);
     this.observeContact(this.cruise.pose(),step);
   });
 }
 get track(){return this.session.track;}get line(){return this.session.line;}get cruise(){return this.session.cruise;}
 scene=new T.Scene();camera=new T.PerspectiveCamera(40,1,.02,15000);
 renderer:T.WebGLRenderer;controls:OrbitControls;private daylight:Daylight;resize:ResizeObserver;
 mode:'helmet'|'trackside'|'onboard'|'follow'='follow';readonly displayScale=1.25;
 private updateLinks?:()=>void;
 private pressure?:ReturnType<typeof pressureMap>;
 private pressureEnabled=false;
 setPressure(on:boolean){this.invalidate();if(!this.car||on===this.pressureEnabled)return;this.pressure??=pressureMap(this.car);this.pressureEnabled=on;this.pressure.set(on);}
 private flowRequested=false;
 private flowShape?:ReturnType<typeof airflowShape>;
 private flow?:ReturnType<typeof createAirflow>;
 setAirflow(enabled:boolean){
   this.invalidate();
   this.flowRequested=enabled;
   if(enabled && this.flowShape && !this.flow){
     this.flow=createAirflow(this.flowShape,this.renderer);
     this.scene.add(this.flow.mesh);
   }
   if(this.flow)this.flow.setVisible(enabled);
 }
 private sparks=new SkidSparks(this.displayScale);
 private rain=new Rain(this.displayScale);
 private tyreSmoke=new TyreSmoke(this.displayScale);
 private wheelShadows:Record<string,ReturnType<typeof wheelShadow>>={};
 private inkMap?:T.Texture;
 shadow=contactShadow();frontFlap?:T.Group;rearFlap?:T.Group;wingTravel=0;
 steeringWheel?:T.Group;
 private wheelLCD?:T.CanvasTexture;
 private lastLCD='';
 private wheelRPM={value:0};
 private updateWheelLCD(sample?:ReviewFrame){
   const texture=this.wheelLCD;
   if(!texture)return;
   const box=this.cruise.gearbox,speed=Math.round(sample?.speed??this.cruise.speed*3.6),rpm=Math.round(sample?.rpm??box.rpm),gear=sample?.gear??(this.cruise.manual&&this.cruise.player.reverse?-1:box.index+1);
   this.wheelRPM.value=sample?.rpm??box.rpm;
   const now=performance.now();if(!sample&&now-this.lcdTime<50)return;this.lcdTime=now;
   const lap=this.cruise,recorded=sample?.telemetry;
   const delta=sample?recorded?.delta:lap.currentDelta;
   const soc=sample?recorded?.energy:lap.energyEnabled?box.energy/energyWindow:1;
   const electric=sample?recorded?.electricKw:box.electricKw;
   const aero=sample?recorded?.aeroZone:lap.aeroZone;
   const elapsed=sample?.t??(lap.flying?lap.elapsed:undefined);
   const time=elapsed===undefined?'—':`${Math.floor(elapsed/60)}:${(elapsed%60).toFixed(1).padStart(4,'0')}`;
   const energyMode=electric===undefined?'—':electric<-.01?'回收':electric>.01?'释放':'关闭';
   const tyres=sample?recorded?.tyres:Object.fromEntries((['FL','FR','RL','RR'] as Corner[]).map(k=>{
     const t=lap.dynamics.tyres[k];return [k,{temperature:t.temperature,pressure:t.pressure,wear:lap.wearEnabled?t.degradation*100:0}];
   }));
   const mode=sample?'REPLAY':lap.invalidLap?'INVALID':lap.status==='idle'?'READY':lap.lastLap?'IN LAP':!lap.timed?'OUT LAP':'PUSH';
   const key=[speed,rpm,gear,delta?.toFixed(2),soc?.toFixed(3),energyMode,aero,mode,time,
     ...Object.values(tyres??{}).map(t=>Math.round(t.temperature)+'/'+t.pressure.toFixed(1)+'/'+t.wear.toFixed(1))].join('/');
   if(key===this.lastLCD)return;
   this.lastLCD=key;
   const ctx=(texture.image as HTMLCanvasElement).getContext('2d')!;
   // Race-page hierarchy follows the supplied real-wheel reference. Physical
   // shift LEDs live above the LCD; the top LCD bar is available ERS energy.
   ctx.fillStyle='#10101f';ctx.fillRect(0,0,512,256);
   const field=(value:string,x:number,y:number,size:number,color='#e8ebff',align:CanvasTextAlign='center')=>{
     ctx.textAlign=align;ctx.font='600 '+size+'px monospace';ctx.fillStyle=color;ctx.fillText(value,x,y);
   };
   ctx.fillStyle='#232b3c';ctx.fillRect(12,10,344,16);
   if(soc!==undefined){ctx.fillStyle='#78dba6';ctx.fillRect(12,10,344*T.MathUtils.clamp(soc,0,1),16);}
   for(let i=1;i<24;i++){ctx.fillStyle='#10101f';ctx.fillRect(12+i*344/24,10,2,16);}
   field('ERS '+(soc===undefined?'—':Math.round(soc*100)+'%'),12,47,18,'#9accc6','left');
   field((suspensionParameters.brakeFront*100).toFixed(1),498,29,28,'#eef0ff','right');
   field('BRAKE BAL',498,47,12,'#99a1bc','right');
   field(energyMode,256,43,15,'#9accc6');
   field(aero===undefined?'—':aero?'直道模式':'基础模式',256,63,17,'#a7c9ff');
   ctx.fillStyle='#c5cbe2';ctx.fillRect(12,77,112,48);
   field(String(speed),68,114,42,'#171a2b');field('km/h',68,144,16,'#99a1bc');
   field(gear<0?'R':gear===0?'N':String(gear),250,139,90,'#9fe0b5');
   field(delta===undefined?'—':(delta>=0?'+':'')+delta.toFixed(2),498,94,32,
     delta===undefined?'#99a1bc':delta<=0?'#91e0ad':'#ff8f83','right');
   field('LAP DELTA',498,113,13,'#99a1bc','right');
   field(String(rpm),498,143,25,'#eef0ff','right');field('rpm',498,160,12,'#99a1bc','right');
   ctx.fillStyle='#33354e';ctx.fillRect(12,166,488,1);
   ['FL','FR','RL','RR'].forEach((k,i)=>{
     const tyre=tyres?.[k as Corner],x=16+i*125;
     field(k,x,184,13,'#99a1bc','left');
     field(tyre?Math.round(tyre.temperature)+'°':'—',x+98,186,20,
       tyre && tyre.temperature>120?'#ff9588':'#e8ebff','right');
     field(tyre?(tyre.pressure/100).toFixed(2)+' bar':'—',x,204,15,'#a6c8df','left');
     field(tyre?'磨损 '+tyre.wear.toFixed(1)+'%':'—',x,219,11,'#99a1bc','left');
   });
   ctx.fillStyle=aero?'#2c554f':'#3d3151';ctx.fillRect(12,223,488,25);
   field(mode,24,242,15,'#ecedff','left');
   field(time,254,242,19,'#ecedff');
   field(aero===undefined?'—':aero?'AERO SL':'AERO BASE',488,242,15,'#b5dfc9','right');
   texture.needsUpdate=true;
 }
 private mirrorFlash?:ReturnType<typeof mirrorGlare>;
 private tailPulse={value:0};
 private rearLampMaterials:T.MeshStandardMaterial[]=[];
 private mirrorLampMaterials:T.MeshStandardMaterial[]=[];
 private rearLight=new RearLight();
 private previewTime=0;
 private rearLightState:RearLightState={time:0,running:false,consumption:false,pitLimited:false,speed:0,electricKw:0,energyRatio:1,deploymentAllowed:false,flying:false,brake:0,throttle:0};
 private roofDrag?:{id:number,x:number,y:number};
 private driver?:Driver;
 private head=new T.Vector3();
 private helmetMount=new HelmetMount();
 private gridGaze=0;
 private optics=new CameraOptics();
 private helmetLook=new HelmetLook();
 private cameraHousing?:ReturnType<typeof bindCameraHousing>;
 onboardMount=new T.Object3D();
 chassis=new T.Group();
 car?:T.Group;wheels:Record<string,{pivot:T.Group,spin:T.Group,base:T.Vector3,axis:T.Vector3,radius:number,angle:number,steer:number}>={};
 frame=0;destroyed=false;selected:string|null=null;steering=0;
 last=performance.now();lastTelemetry=0;ray=new T.Raycaster();pointer=new T.Vector2();down=[0,0];
 constructor(data:CircuitData,public host:HTMLDivElement,public onReady:()=>void,public onSelect:(key:string|null)=>void,public onError:(s:string)=>void,public onCruise:(s:CruiseSnapshot)=>void){
 this.session=new CircuitSession(data,undefined,true,sampleWeather('dry'));
 this.physics=this.connectPhysics();
 this.renderer=new T.WebGLRenderer({antialias:true,alpha:true});this.renderer.setClearColor('#FFFDF7',1);host.appendChild(this.renderer.domElement);
 this.gpu=new GpuTiming(this.renderer.getContext() as WebGL2RenderingContext);
 this.daylight=new Daylight(this.renderer,this.scene);
 this.daylight.attach(this.track,this.cruise.racePath,this.cruise.weather.water);this.gantry=new StartGantry(this.track,this.daylight.direction);
 this.optics.prepareTrack();this.tyreSmoke.noise.value=this.optics.noise;
 this.optics.motion.bindWorld(this.track.group,this.track.road.material,this.daylight.light);
 this.camera.position.set(7,4,9);this.controls=new OrbitControls(this.camera,this.renderer.domElement);this.controls.target.set(0,.5,0);this.controls.enableDamping=true;this.controls.minDistance=.5;this.controls.maxDistance=7000;this.controls.maxPolarAngle=Math.PI;this.controls.enablePan=true;this.controls.screenSpacePanning=true;
 this.controls.addEventListener('change',()=>this.invalidate());
 this.controls.addEventListener('start',()=>this.chase?.orbit());
 this.resize=new ResizeObserver(()=>this.fit());this.resize.observe(host);this.fit();
 this.renderer.domElement.addEventListener('dblclick',this.helmetRecenter);window.addEventListener('blur',this.cockpitBlur);
 this.renderer.domElement.addEventListener('pointerdown',this.pointerDown);this.renderer.domElement.addEventListener('pointerup',this.pointerUp);this.renderer.domElement.addEventListener('lostpointercapture',this.roofCancel);this.renderer.domElement.addEventListener('pointercancel',this.roofCancel);this.renderer.domElement.addEventListener('pointermove',this.roofMove);
 this.track.group.scale.setScalar(this.displayScale);this.line.group.scale.setScalar(this.displayScale);
 this.scene.add(this.track.group,this.line.group,this.sparks.trails,this.tyreSmoke.mesh,this.rain.mesh);
 const loader=new GLTFLoader().setMeshoptDecoder(MeshoptDecoder);
 const equipment=takeModel(loader,'driver').catch(error=>{
   console.warn('车手模型暂时无法载入',error);return undefined;
 });
 takeModel(loader,'car').then(async g=>{
 const driver=await equipment;
 if(this.destroyed){this.disposeObject(g.scene);if(driver)this.disposeObject(driver.scene);return;}this.car=g.scene;this.scene.add(this.car);this.car.scale.setScalar(this.displayScale);
 // Preserve source textures and use the device's full oblique texture filtering.
 const anisotropy=this.renderer.capabilities.getMaxAnisotropy();
 this.car.traverse(object=>{
   if(!(object instanceof T.Mesh))return;
   for(const material of Array.isArray(object.material)?object.material:[object.material]){
     if(!(material instanceof T.MeshStandardMaterial))continue;
     if(!this.inkMap&&material.name.startsWith('sidewall')&&material.map)this.inkMap=sidewallExposure(material.map);
     for(const texture of [material.map,material.normalMap,material.roughnessMap,material.metalnessMap,material.emissiveMap])if(texture)texture.anisotropy=anisotropy;
   }
 });
 for(const child of [...this.car.children])if(/^(FL|FR|RL|RR)$/.test(child.name)){const rig=wheelRig.wheels[child.name as keyof typeof wheelRig.wheels],center=new T.Vector3().fromArray(rig.center),pivot=new T.Group(),spin=new T.Group();pivot.name=child.name;pivot.position.copy(child.position).add(center);child.position.copy(center).negate();this.car.remove(child);spin.add(child);pivot.add(spin);this.car.add(pivot);this.wheels[child.name]={pivot,spin,base:pivot.position.clone(),axis:new T.Vector3().fromArray(rig.axis).normalize(),radius:rig.radius,angle:0,steer:0};}
 fitDiffuserEdges(this.car);
 this.chassis.name='sprung-chassis';this.chassis.position.y=pivotHeight;
 for(const child of [...this.car.children]){
   // Wheel hubs follow the road frame; only sprung components inherit body motion.
   if(this.wheels[child.name])continue;
   child.position.y-=pivotHeight;
   this.chassis.add(child);
 }this.car.add(this.chassis);
 this.updateLinks=bindSuspensionLinks(this.chassis,this.wheels);
 // Lens on the front of the roll-hoop camera pod; coordinates relative to the sprung chassis.
 this.cameraHousing=bindCameraHousing(this.chassis);
 this.onboardMount.position.copy(this.cameraHousing.lens);
 this.onboardMount.rotation.set(-8*T.MathUtils.DEG2RAD,Math.PI,0,'YXZ');
 this.chassis.add(this.onboardMount,this.helmetMount);
 for(const [key,w] of Object.entries(this.wheels)){
   this.tyreViews[key as Corner]=tyreView(w.spin,w.radius,w.axis,this.inkMap);
   this.wheelShadows[key]=wheelShadow(w.pivot);
   const center=w.base.clone();center.y=0;
   this.cruise.contactCenters[key as keyof typeof this.wheels & ('FL'|'FR'|'RL'|'RR')]=center;
 }
 const cockpit=this.chassis.getObjectByName('cockpit');
 if(cockpit){
   // The GLB stores the grips, carbon face, LCD, LEDs and decals as separate primitives.
   const parts=cockpit.children.filter(child=>{
     if(!(child instanceof T.Mesh))return false;
     child.geometry.computeBoundingBox();
     const box=child.geometry.boundingBox;
     return box && box.min.x>=-.14 && box.max.x<=.14 && box.min.y>.51 &&
       box.max.y<.71 && box.min.z>.64 && box.max.z<.80;
   });
   const hub=new T.Group();hub.position.set(0,.608,.67);cockpit.add(hub);
   for(const part of parts){part.position.sub(hub.position);hub.add(part);}
   this.steeringWheel=hub;
   styleSteeringControls(hub,parts);
   const lcd=document.createElement('canvas');lcd.width=512;lcd.height=256;
   this.wheelLCD=new T.CanvasTexture(lcd);this.wheelLCD.colorSpace=T.SRGBColorSpace;
   const screen=parts.find((part):part is T.Mesh=>part instanceof T.Mesh && !Array.isArray(part.material) && part.material.name.startsWith('gp21_LCD'));
   if(screen){
     const geometry=screen.geometry.clone(),pos=geometry.getAttribute('position'),bounds=geometry.boundingBox!;
     const uv=[];
     for(let i=0;i<pos.count;i++)uv.push((bounds.max.x-pos.getX(i))/(bounds.max.x-bounds.min.x),(pos.getY(i)-bounds.min.y)/(bounds.max.y-bounds.min.y));
     geometry.setAttribute('uv',new T.Float32BufferAttribute(uv,2));screen.geometry=geometry;
     screen.material=new T.MeshBasicMaterial({map:this.wheelLCD,side:T.DoubleSide,toneMapped:false});
     // The source model places a static KERS strip in front of the LCD.
     // Live ERS is drawn on the canvas; this old overlay obscures its right column.
     for(const part of parts)if(part instanceof T.Mesh && !Array.isArray(part.material) && part.material.name.startsWith('kers_blue'))part.visible=false;
   }
   const lamps=parts.find((part):part is T.Mesh=>part instanceof T.Mesh && !Array.isArray(part.material) && part.material.name.startsWith('clearled'));
   if(lamps){
     lamps.material=new T.ShaderMaterial({
       uniforms:{rpm:this.wheelRPM},vertexShader:'varying vec3 p;void main(){p=position;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}',
       fragmentShader:`uniform float rpm;varying vec3 p;void main(){
         float t=clamp((.045-p.x)/.09,0.,1.);
         vec3 lit=t<.34?vec3(.5,7.,.8):t<.68?vec3(16.,.13,.18):vec3(2.,3.,12.);
         float on=step(.682,p.y)*step(8250.+${shiftRpm-8250}.0*t,rpm);
         gl_FragColor=vec4(mix(vec3(.018,.022,.025),lit,on),1.);
         #include <tonemapping_fragment>
         #include <colorspace_fragment>
       }`
     });
   }
 }
 // The GLB already contains two mirror emitters and three rear emitters.
 // Their material is shared across assemblies, so isolate the amber pair.
 const ledMask=new T.TextureLoader().load('/vehicles/rb22/rb22-led-optics.png');
 ledMask.flipY=false;
 ledMask.wrapS=ledMask.wrapT=T.RepeatWrapping;
 for(const [assembly,color] of [['cockpit',0xffa511],['rear-wing',0xff0204]] as const){
   this.chassis.getObjectByName(assembly)?.traverse(node=>{
     if(!(node instanceof T.Mesh) || !(node.material instanceof T.MeshStandardMaterial))return;
     if(assembly==='cockpit' && node.material.name.startsWith('glass.')){
       const cover=node.material.clone();cover.transparent=true;cover.opacity=.09;cover.depthWrite=false;node.material=cover;return;
     }
     // These three GLB primitives contain the lip, surround and rear crash structure.
     if(assembly==='rear-wing' && /^(redbull_detail|redbull_carbon2|redbull_paint)\./.test(node.material.name)){
       const receiver=node.material.clone();
       receiver.customProgramCacheKey=()=>'rear-lamp-rim-v1';
       receiver.onBeforeCompile=shader=>{
         shader.uniforms.tailPulse=this.tailPulse;
         shader.vertexShader='varying vec3 lampLocal;\n'+shader.vertexShader.replace('#include <begin_vertex>','#include <begin_vertex>\n lampLocal=position;');
         shader.fragmentShader='varying vec3 lampLocal; uniform float tailPulse;\n'+shader.fragmentShader.replace('#include <opaque_fragment>', `
           vec2 xy=vec2(lampLocal.x/.0411,(lampLocal.y-.3915)/.051);
           float rim=exp(-5.*abs(length(xy)-1.));
           float depth=1.-smoothstep(.002,.018,abs(lampLocal.z+2.43466));
           outgoingLight+=tailPulse*rim*depth*vec3(.38,.012,.004);
           #include <opaque_fragment>
         `);
       };
       node.material=receiver;
       return;
     }
     if(!node.material.name.startsWith('rear_light_2.'))return;
     const lens=node.material.clone();
     lens.emissiveMap=ledMask;
     lens.emissive.setHex(color);
     lens.emissiveIntensity=0;
     // Red channel = existing LED dies, green = local diffusion through the lens.
     // Attenuate the reflected white texture where the illuminated die dominates.
     const mirror=assembly==='cockpit';
     if(mirror)this.mirrorFlash=mirrorGlare(node);
     if(!mirror){
       // The central LED face and its backing are separated by just 4 micrometres.
       // Bias its depth slightly to keep the coplanar backing from breaking up the ring.
       lens.polygonOffset=true;
       lens.polygonOffsetFactor=-1;
       lens.polygonOffsetUnits=-1;
     }
     lens.customProgramCacheKey=()=>mirror?'mirror-amber-v3':'rear-red-diffuser-v3';
     lens.onBeforeCompile=shader=>{
       if(mirror){
         shader.fragmentShader=shader.fragmentShader.replace('#include <emissivemap_fragment>', `
           vec2 optics=texture2D(emissiveMap,vEmissiveMapUv).rg;
           float lampPulse=totalEmissiveRadiance.r;
           float scatter=pow(optics.g,0.68)*smoothstep(.24,.80,lampPulse);
           totalEmissiveRadiance*=3.4*scatter;
           totalEmissiveRadiance+=lampPulse*vec3(11.0,5.8,0.18)*optics.r;
         `).replace('#include <opaque_fragment>', `
           float litCoverage=clamp(lampPulse*(0.96*optics.r+0.42*optics.g),0.0,1.0);
           outgoingLight=mix(outgoingLight,totalEmissiveRadiance,litCoverage);
           #include <opaque_fragment>
         `);
         return;
       }
       shader.fragmentShader=shader.fragmentShader.replace('#include <emissivemap_fragment>', `
         vec3 optics=texture2D(emissiveMap,vEmissiveMapUv).rgb;
         float pulse=totalEmissiveRadiance.r;
         float core=optics.r*optics.b;
         float veil=.45*optics.b+.25*pow(optics.g,1.35);
         // Filtered dies give a continuous shoulder; the broader veil overlaps between LEDs.
         totalEmissiveRadiance=pulse*(vec3(5.0,.085,.035)*core+vec3(1.8,.012,.005)*veil);
       `).replace('#include <opaque_fragment>', `
         float coverage=1.-exp(-pulse*(2.8*core+2.4*veil));
         outgoingLight=mix(outgoingLight,totalEmissiveRadiance,coverage);
         #include <opaque_fragment>
       `);
     };
     lens.toneMapped=true;
     node.material=lens;
     (mirror?this.mirrorLampMaterials:this.rearLampMaterials).push(lens);
   });
 }
 const front=this.chassis.getObjectByName('front-wing'),rear=this.chassis.getObjectByName('rear-wing');
 if(front)this.frontFlap=splitFlap(front,true);
 if(rear)this.rearFlap=splitFlap(rear,false);
 this.placeCar();
 // Capture the rest pose once. Allocate stream buffers and fetch the
 // boundary only if the driver actually opens the airflow display.
 this.flowShape=airflowShape(this.chassis);
 this.setAirflow(this.flowRequested);
 this.daylight.bind(this.car);
 this.bodyWeather.bind(this.chassis);
 if(driver&&this.steeringWheel)this.driver=new Driver(this.chassis,this.steeringWheel,this.helmetMount,driver.scene);
 this.daylight.light.bindCar(this.car,this.optics.motion.surfaces.shadows);
 this.car.add(this.shadow);
 this.car.traverse(o=>{if(o instanceof T.Mesh)for(const m of Array.isArray(o.material)?o.material:[o.material])if(m instanceof T.MeshStandardMaterial)m.envMapIntensity=.8;});
 this.resetCamera();
 this.prepareCar(this.car);
 }).catch(error=>{
   if(this.destroyed)return;
   console.error('赛车载入失败',error);
   this.onError('赛车暂时无法载入，请刷新页面重试。');
 });
 }
 // Queue shader compilation and upload each unique paint/tyre texture
 // once while the loading indicator is up, never in a launch or camera cut.
 private prepareCar(car:T.Group){
   car.visible=false;
   // Seed the depth buffer with the cockpit and body before the more
   // expensive wet asphalt shaders. Keep transparent effects in their
   // original order. This uses the normal colour pass, no depth prepass.
   car.traverse(o=>{
     if(!(o instanceof T.Mesh)||o.renderOrder!==0)return;
     const materials=Array.isArray(o.material)?o.material:[o.material];
     if(materials.every(m=>!m.transparent&&m.depthWrite&&m.depthTest))o.renderOrder=-1;
   });
   this.renderer.compile(car,this.camera,this.scene);
   const maps=new Set<T.Texture>();
   if(this.inkMap)maps.add(this.inkMap);
   car.traverse(o=>{
     if(!(o instanceof T.Mesh))return;
     for(const material of Array.isArray(o.material)?o.material:[o.material]){
       if(!(material instanceof T.MeshStandardMaterial))continue;
       for(const t of [material.map,material.normalMap,material.roughnessMap,material.metalnessMap,material.emissiveMap])
         if(t?.image && !t.isRenderTargetTexture)maps.add(t);
     }
   });
   const upload=()=>{
     if(this.destroyed)return;
     const until=performance.now()+5;
     for(const t of maps){
       this.renderer.initTexture(t);maps.delete(t);
       if(performance.now()>=until)break;
     }
     if(maps.size){requestAnimationFrame(upload);return;}
     car.visible=true;
     // Neither the placeholder camera at the world origin nor an empty pit
     // needs a full shadow and post-processing pass while the GLBs decode.
     this.last=performance.now();
     this.tick(this.last);
     // The worker can finish after the car. Let the normal idle draw upload
     // the visible track before launch. A failed worker cannot lock the UI.
     const deadline=performance.now()+2000;
     const present=()=>{
       if(this.destroyed)return;
       if(!this.daylight.light.ready&&performance.now()<deadline)requestAnimationFrame(present);
       else this.onReady();
     };
     requestAnimationFrame(present);
   };
   requestAnimationFrame(upload);
 }
 setCondition(condition:Condition,compound:TyreCompound){
   this.invalidate();
   this.tyreSmoke.clear();
   this.cruise.setCondition(condition,compound,condition===this.cruise.condition?this.cruise.weather:sampleWeather(condition));
   this.daylight.setWater(this.track,this.cruise.weather.water);
   this.onCruise(this.cruise.snapshot());
 }
 setTyreCompound(compound:TyreCompound){this.invalidate();this.cruise.tyreCompound=compound;this.onCruise(this.cruise.snapshot());}
 replaceTyres(){this.invalidate();this.cruise.replaceTyres();this.physics.action('replace');this.onCruise(this.cruise.snapshot());}
 switchCircuit(data:CircuitData){
 this.resetDriver();this.optics.resetWeather();this.bodyWeather.reset();
 this.setAirflow(false);
 this.sparks.clear();this.tyreSmoke.clear();
   const next=new CircuitSession(data,this.session,true,sampleWeather(this.cruise.condition));
   this.daylight.attach(next.track,next.cruise.racePath,next.cruise.weather.water);this.gantry=new StartGantry(next.track,this.daylight.direction);
   this.optics.motion.bindWorld(next.track.group,next.track.road.material,this.daylight.light);
   this.scene.remove(this.track.group,this.line.group);this.physics.dispose();this.session.dispose();this.session=next;
   this.physics=this.connectPhysics();
   this.track.group.scale.setScalar(this.displayScale);this.line.group.scale.setScalar(this.displayScale);
   this.scene.add(this.track.group,this.line.group);
   this.select(null);
   this.rearLight.reset();this.previewTime=0;this.placeCar();this.resetCamera();this.onCruise(this.cruise.snapshot());
 }
 fit(){this.invalidate();const {width,height}=this.host.getBoundingClientRect();if(!width||!height)return;this.viewportWidth=width;this.viewportHeight=height;this.camera.aspect=width/height;this.cockpitProjection();this.camera.updateProjectionMatrix();this.daylight.resize(width,height);this.renderer.setSize(width,height);}
 private motion=new CarMotion();
 placeCar(){
   if(!this.car)return;
   const p=this.motion.sample(this.cruise);
   this.car.position.copy(p.position).multiplyScalar(this.displayScale);
   this.car.position.y+=rootClearance*this.displayScale;
   this.car.quaternion.copy(p.quaternion);this.car.scale.setScalar(this.displayScale);
   this.chassis.position.y=p.height;this.chassis.rotation.set(p.pitch,0,p.roll,'YXZ');
 }
 private chase?:ChaseMount;
 resetCamera(){
   this.view(defaultView);
   this.camera.fov=42;this.camera.updateProjectionMatrix();
 }
 private resetDriver(){
   this.head.set(0,0,0);this.gridGaze=0;this.helmetLook.reset();
   this.driver?.paddles.reset();
 }
 view(v:View){
 this.invalidate();
 if(this.mode==='helmet'&&v!=='helmet')this.helmetLook.recenter();
 this.endRoofDrag();
 this.cameraHousing?.setVisible(v!=='onboard');
 this.chase=undefined;
 if(v==='trackside'){
   this.mode='trackside';this.controls.enabled=false;
   return;
 }
 if(v==='helmet'){this.mode='helmet';this.controls.enabled=false;return;}
 if(v==='onboard'){this.onboardMount.rotation.set(-8*T.MathUtils.DEG2RAD,Math.PI,0,'YXZ');this.mode='onboard';this.controls.enabled=false;return;}
 this.controls.enabled=true;
 this.mode='follow';
 if(!this.car)return;
 this.controls.autoRotate=false;
 // Flush any previous orbit damping before docking on the car.
 const damping=this.controls.enableDamping;
 this.controls.enableDamping=false;this.controls.update();this.controls.enableDamping=damping;
 this.chase=new ChaseMount(this.cruise.awaitingStart);
 if(v!=='hero'){
   const presets={bottom:[5,-3.5,5],top:[0,8,.01],side:[8,1,.1],front:[0,1.2,9],rear:[0,1.5,-9]};
   const [x,y,z]=presets[v],s=Math.sqrt(this.displayScale);
   this.chase.preset(x/s,y/s,z/s,v==='bottom'?.15:.6);
 }
 this.chase.sync(this.car,this.camera,this.controls.target,this.displayScale,this.cruise.awaitingStart,0);
 this.controls.update();
 }
 controlsChanged(mask:number){this.cruise.player.mask=mask;this.physics.keys(mask);}
 returnToRoad(){if(this.physics.active)this.physics.action('return');else this.cruise.returnToRoad();}
 toggleCruise(){if(!this.car)return;this.invalidate();this.controlsChanged(0);
 if(this.cruise.status==='complete')this.resetGrid();
 this.cruise.toggle();this.physics.session('toggle');this.last=performance.now();this.onCruise(this.cruise.snapshot());}
 resetGrid(fromGrid=false){this.resetDriver();this.optics.resetWeather();this.bodyWeather.reset();this.gantry.set(0,false);this.sparks.clear();this.tyreSmoke.clear();this.steering=0;this.wingTravel=0;this.cruise.reset(fromGrid,fromGrid);this.physics.session('reset');for(const w of Object.values(this.wheels)){w.angle=0;w.steer=0;w.spin.quaternion.identity();w.pivot.rotation.y=0;}this.rearLight.reset();this.previewTime=0;this.placeCar();this.resetCamera();this.onCruise(this.cruise.snapshot());}
 select(key:string|null){this.selected=key;this.onSelect(key);}
 pointerDown=(e:PointerEvent)=>{this.down=[e.clientX,e.clientY];
 if((this.mode==='onboard'||this.mode==='helmet') && e.button===0 && !this.roofDrag){
   this.roofDrag={id:e.pointerId,x:e.clientX,y:e.clientY};
   this.renderer.domElement.setPointerCapture(e.pointerId);
 }
 };
 roofMove=(e:PointerEvent)=>{
   const drag=this.roofDrag;
   if(!drag || drag.id!==e.pointerId)return;
   this.invalidate();
   if(this.mode==='helmet'){
     this.helmetLook.drag(e.clientX-drag.x,e.clientY-drag.y,this.renderer.domElement.clientHeight);
     drag.x=e.clientX;drag.y=e.clientY;return;
   }
   const scale=72*T.MathUtils.DEG2RAD/Math.max(1,this.renderer.domElement.clientHeight);
   const rotation=this.onboardMount.rotation;
   rotation.y-=(e.clientX-drag.x)*scale;
   rotation.x=T.MathUtils.clamp(rotation.x-(e.clientY-drag.y)*scale,-Math.PI*.49,Math.PI*.49);
   drag.x=e.clientX;drag.y=e.clientY;
 };
 endRoofDrag(){
   const drag=this.roofDrag;this.roofDrag=undefined;
   if(drag && this.renderer.domElement.hasPointerCapture(drag.id))this.renderer.domElement.releasePointerCapture(drag.id);
 }
 roofCancel=(e:PointerEvent)=>{if(this.roofDrag?.id===e.pointerId)this.endRoofDrag();};
 helmetRecenter=()=>{this.invalidate();if(this.mode==='helmet')this.helmetLook.recenter();};
 cockpitBlur=()=>{this.endRoofDrag();};
 pointerUp=(e:PointerEvent)=>{if(this.mode==='onboard'||this.mode==='helmet'){this.roofCancel(e);return;}if(e.button!==0||Math.hypot(e.clientX-this.down[0],e.clientY-this.down[1])>5||!this.car)return;const r=this.renderer.domElement.getBoundingClientRect();this.pointer.set((e.clientX-r.left)/r.width*2-1,-(e.clientY-r.top)/r.height*2+1);this.ray.setFromCamera(this.pointer,this.camera);const hit=this.ray.intersectObject(this.car,true)[0];if(!hit){this.select(null);return;}let o:T.Object3D|null=hit.object;while(o&&!names[o.name])o=o.parent;this.select(o?.name??null);};
 // The hub follows the unsprung mass. The rubber takes up compression
 // against the road, so braking and bump travel reach the upright and links.
 private placeWheel(key:Corner,hub:number,steer:number){
   const wheel=this.wheels[key],car=this.car!;
   const patch=this.scratch.patch.set(wheel.base.x,0,wheel.base.z).applyQuaternion(car.quaternion)
     .addScaledVector(car.position,1/this.displayScale);
   const surface=this.track.surface.contact(patch);
   const up=this.scratch.roadUp.set(0,1,0);
   if(surface)up.copy(surface.normal).applyQuaternion(this.scratch.inverse.copy(car.quaternion).invert());
   const road=surface?(surface.height-patch.y)*surface.normal.y/Math.max(.5,up.y):-rootClearance;
   const tyre=this.cruise.dynamics.tyres[key];
   const y=Math.max(wheel.radius+hub-rootClearance,road+wheel.radius-.020-tyre.runout);
   wheel.pivot.position.set(wheel.base.x,y,wheel.base.z);
   wheel.pivot.rotation.y=steer;
   up.applyQuaternion(this.scratch.inverse.copy(wheel.pivot.quaternion).invert());
   this.tyreViews[key]?.contact((y-road)*up.y,up);
 }
 private observeContact=(pose:ReturnType<Cruise['pose']>,step:number)=>this.sparks.sample(this.cruise,pose,step);
 private redrawUntil=0;
 invalidate(){this.redrawUntil=performance.now()+650;}
 tick=(timestamp=performance.now())=>{
 if(this.destroyed)return;
 this.frame=requestAnimationFrame(this.tick);
 // The animation timestamp tracks presentation, independent of how late
 // this callback ran behind other main-thread work on the same frame.
 const now=performance.now(),dt=T.MathUtils.clamp((timestamp-this.last)/1000,0,.25);
 this.last=Math.max(timestamp,this.last);
 // Leave the last WebGL presentation on screen after damping settles.
 // Poll configuration cheaply so input and worker fallback remain live.
 if(this.cruise.status==='paused' && !this.onStartFrame && !this.cruise.awaitingStart &&
    !this.flowRequested && this.daylight.light.ready && now>this.redrawUntil){
   this.physics.configure();
   return;
 }
 if(this.car){
   this.chase?.capture(this.car,this.camera,this.controls.target,this.displayScale);
   if(this.physics.active)this.physics.configure();
   else this.cruise.tick(dt,this.observeContact,this.motion.capture);
 }
 this.placeCar();
 const frame=this.motion.frame;
 const warning=this.rearLightState,drive=this.cruise,gearbox=drive.gearbox;
 const weatherDt=drive.status==='paused'?0:dt;
 const platform=drive.dynamics.suspension;
 const pit=drive.activePitStation,{tunnel,pitTunnel}=this.track.layout.trackside;
 const roof=pit===undefined?tunnel:pitTunnel,station=pit??this.track.wrap(drive.s);
 // A roof stops direct strikes. Retained water still moves and drains.
 const exposed=!roof||station<roof[0]||station>roof[1];
 // Only the stationary preview animates independently of the simulation.
 if(drive.status==='idle')this.previewTime+=weatherDt;
 warning.time=drive.status==='idle'?this.previewTime:frame.time;warning.running=drive.status==='running';warning.consumption=drive.energyEnabled;warning.pitLimited=drive.pitLimiterActive;
 warning.speed=drive.speed;warning.electricKw=gearbox.electricKw;warning.energyRatio=gearbox.energy/energyWindow;warning.deploymentAllowed=gearbox.deploymentAllowed;
 warning.flying=drive.flying;warning.wet=drive.weather.water>0;warning.brake=gearbox.brake;warning.throttle=gearbox.throttle;
 const tail=drive.status==='paused'?this.rearLight.intensity:this.rearLight.update(warning),pulse=this.rearLight.frontIntensity;
 for(const lens of this.mirrorLampMaterials)lens.emissiveIntensity=pulse*1.6;
 // Identical GLB lenses and emissive power in every weather condition.
 this.tailPulse.value=tail*2.45;
 for(const lens of this.rearLampMaterials)lens.emissiveIntensity=this.tailPulse.value;
 if(this.car)this.sparks.update(dt,this.cruise);
 if(this.car)this.chase?.sync(this.car,this.camera,this.controls.target,this.displayScale,drive.awaitingStart,dt);
 if(this.car){
   const physics=this.cruise.dynamics;
   const speed=this.cruise.speed;
   // Aim at the upcoming driven line, including pit entry/exit. A single
   // look-ahead point also accounts for the car's actual heading error.
   const target=this.scratch.head;
   let yaw=0;
   if(speed>1){
     const lead=T.MathUtils.clamp(speed*.64,9,48);
     target.copy(drive.point(drive.distance+lead)).sub(frame.position)
       .applyQuaternion(this.scratch.inverse.copy(frame.quaternion).invert());
     yaw=T.MathUtils.smoothstep(speed,1,7)*Math.atan2(target.x,Math.max(1,target.z));
   }
   target.set(T.MathUtils.clamp(-physics.acceleration*.0018,-.07,.10),
     T.MathUtils.clamp(yaw+frame.steer*.16,-.38,.38),
     T.MathUtils.clamp(-physics.ay*.0011,-.063,.063));
   this.head.lerp(target,1-Math.exp(-weatherDt/.14));
   const vibration=T.MathUtils.clamp(physics.suspension.heaveRate*.002,-.003,.003)+physics.flatSpotVibration;
   // Look towards the actual gantry while stationary. Keep the same eye anchor
   // and let the driver return to the road as the car launches.
   let up=0;
   if(drive.awaitingStart){
     const signal=this.car.worldToLocal(this.scratch.eye.copy(this.gantry.centre).multiplyScalar(this.displayScale));
     up=Math.atan2(signal.y-this.chassis.position.y-cameraRig.eye.position[1],Math.hypot(signal.x,signal.z))*.62;
   }
   this.gridGaze=T.MathUtils.damp(this.gridGaze,up,10,dt);
   const look=this.helmetLook.update(dt,this.gridGaze-this.head.x,this.head.y);
   this.helmetMount.sync(this.mode==='helmet'?this.camera:undefined,look,this.head.z,vibration,this.head.x*.12);
 }
 if(this.mode==='trackside' && this.car){
   this.camera.position.copy(broadcastEye(this.track,this.cruise.s)).multiplyScalar(this.displayScale);
   this.camera.lookAt(this.car.position.x,this.car.position.y+.7,this.car.position.z);
 }
 else if(this.mode==='onboard'){this.onboardMount.getWorldPosition(this.camera.position);this.onboardMount.getWorldQuaternion(this.camera.quaternion);this.camera.position.y+=T.MathUtils.clamp(this.cruise.dynamics.suspension.heaveRate*.0015,-.002,.002)+this.cruise.dynamics.flatSpotVibration*.7;}
 else if(this.mode==='follow'){this.controls.update(dt);}
 const moving=this.cruise.status!=='idle';

 for(const [key,w] of Object.entries(this.wheels)){
 const target=key.startsWith('F')?this.cruise.dynamics.wheelAngle(w.base.x,moving?frame.steer:this.steering):0;
 const delta=(target-w.steer)*(1-Math.exp(-dt/.12));if(moving)w.steer=target;else w.steer+=T.MathUtils.clamp(delta,-dt*.95,dt*.95);
 const tyre=this.cruise.dynamics.tyres[key as Corner];
 this.tyreViews[key as Corner]?.update(tyre,weatherDt,platform.loads[key as Corner],exposed,
    this.mode==='helmet'||this.mode==='onboard',drive.status==='running'&&!drive.recovering);
 w.angle=frame.spin[key as Corner];w.spin.quaternion.setFromAxisAngle(w.axis,w.angle);
 this.placeWheel(key as Corner,this.motion.frame.hubs[key as Corner],w.steer);
 }
 this.updateLinks?.();
 if(this.car)this.tyreSmoke.update(dt,this.cruise,this.wheels,this.car,this.displayScale,this.tailPulse.value,this.chassis);
 if(this.steeringWheel && this.wheels.FL && this.wheels.FR){
   // Symmetric rack angle from the two displayed Ackermann angles.
   const left=this.wheels.FL.steer,right=this.wheels.FR.steer;
   const rack=Math.abs(left+right)>1e-6?Math.atan(2/(1/Math.tan(left)+1/Math.tan(right))):0;
   this.steeringWheel.rotation.z=-T.MathUtils.clamp(10*rack,-Math.PI,Math.PI);
 }
 this.driver?.update(gearbox.index,!!this.onStartFrame||drive.player.clutch,weatherDt,this.mode==='helmet');
 const distance=this.car?this.camera.position.distanceTo(this.car.position):0;
 // At long range the LCD is sub-pixel. Keep its separate shift LEDs live.
 this.wheelRPM.value=gearbox.rpm;
 if(distance<12||this.mode==='trackside'&&distance<32)this.updateWheelLCD();
 const height=this.car&&distance<80?this.car.worldToLocal(this.scratch.eye.copy(this.camera.position)).y:Infinity;
 // A downhill broadcast camera can be below the car's tangent plane.
 // Only an inspection orbit should switch to the underbody renderer.
 const under=this.mode==='follow'&&height<-.1;
 for(const [key,shadow] of Object.entries(this.wheelShadows)){
   shadow.position.y=-this.wheels[key].pivot.position.y+.009;
   shadow.visible=!under;
 }
 this.shadow.visible=!under;
 const speed=this.cruise.speed;
 this.cockpitProjection();
 const near=sceneNear(this.mode,distance,height);
 const fov=this.mode==='trackside' && this.car?T.MathUtils.clamp(2*Math.atan(12/Math.max(1,distance))*T.MathUtils.RAD2DEG,10,52):this.mode==='helmet'?cameraRig.eye.verticalFov:this.mode==='onboard'?cameraRig.lens.verticalFov:42+(this.mode==='follow' && !under?8*T.MathUtils.smoothstep(speed,12,86):0);
 if(Math.abs(this.camera.fov-fov)>.02||Math.abs(this.camera.near-near)>.0001){
   this.camera.near=near;
   this.camera.fov=this.mode==='follow'?T.MathUtils.damp(this.camera.fov,fov,4,dt):fov;
   this.camera.updateProjectionMatrix();
 }
 if(this.cruise.status==='idle'){
   this.wingTravel=0;
 }else this.wingTravel=this.cruise.wingTravel;
 const blend=this.wingTravel*this.wingTravel*(3-2*this.wingTravel);
 setFlap(this.frontFlap,blend);setFlap(this.rearFlap,blend);
 if(this.flow?.mesh.visible && this.car){
   const mesh=this.flow.mesh;
   mesh.position.copy(this.car.position);mesh.quaternion.copy(this.car.quaternion);mesh.scale.copy(this.car.scale);
   const {dynamics}=this.cruise;
   const beta=moving?dynamics.suspension.beta:0;
   // Stationary inspection uses a tunnel inlet only; leave wheels and vehicle forces at rest.
   const inlet=!moving && speed===0?previewWind:dynamics.suspension.airSpeed;
   const steer=moving?frame.steer:(this.wheels.FL.steer+this.wheels.FR.steer)*.5;
   this.chassis.updateMatrix();
   this.flow.uniforms.toChassis.value.copy(this.chassis.matrix).invert();
   ['FL','FR','RL','RR'].forEach((key,i)=>{
     const w=this.wheels[key],p=w.pivot.position;
     this.flow!.uniforms.wheelPose.value[i].set(p.x,p.y,p.z,w.steer);
     this.flow!.omega[i]=moving?this.cruise.dynamics.tyres[key as Corner].omega:speed/w.radius;
     this.flow!.uniforms.wheelAxis.value[i].copy(w.axis).applyQuaternion(w.pivot.quaternion).normalize();
   });
   this.flow.update(this.cruise.status==='paused'?0:dt,inlet,blend,beta,
     dynamics.suspension.frontGap,dynamics.suspension.rearGap,steer,dt,dynamics.yawRate);
 }
 if(this.pressureEnabled){
   const platform=this.cruise.dynamics.suspension;
   this.pressure?.update(blend,platform.beta,platform.airSpeed,platform.frontGap,platform.rearGap);
 }
 this.onStartFrame?.(performance.now());
 this.track.setUnderbodyView(under);
 this.daylight.update(this.camera,this.car,dt,this.cruise.status==='running',under,blend,this.flow?.mesh.visible,drive.weather.windX,drive.weather.windZ);this.mirrorFlash?.update(this.camera,pulse);
 const rain=under?0:drive.weather.rain;
 this.rain.update(this.camera,this.mode,weatherDt,exposed?rain:0,this.daylight.sceneScale,drive.weather.windX,drive.weather.windZ,this.track.surface);
 if(this.car){
   this.rainFrame.update(this.car.quaternion,drive.player.reverse?-drive.speed:drive.speed,drive.dynamics,drive.weather);
   this.bodyWeather.update(weatherDt,this.rainFrame,drive.weather,drive.dynamics,exposed,this.chassis.quaternion);
 }
 this.optics.weather(this.car,rain,weatherDt,this.rainFrame,exposed,drive.weather.water);
 this.gpu.begin();
 const drawCalls=this.renderView(under);
 this.gpu.end();
 this.daylight.gpuMs=this.gpu.ms;
 const metrics=this.metrics;metrics.frames++;metrics.elapsed+=dt;metrics.cpu+=performance.now()-now;
 if(now-metrics.last>1000){
   const canvas=this.renderer.domElement;
   canvas.dataset.gpuMs=this.gpu.ms?.toFixed(2)??'unsupported';
   canvas.dataset.physics=this.physics.active?'worker':'local';
   canvas.dataset.contacts=this.physics.wasm?'rapier+sat':'sat';
   canvas.dataset.physicsMs=this.physics.cpu.toFixed(2);
   canvas.dataset.frameMs=(metrics.elapsed*1000/metrics.frames).toFixed(2);
   canvas.dataset.mainMs=(metrics.cpu/metrics.frames).toFixed(2);
   canvas.dataset.pixelRatio=String(this.renderer.getPixelRatio()*this.daylight.sceneScale);
   canvas.dataset.drawCalls=String(drawCalls);
   canvas.dataset.flowFirstFrameMs=String(this.flow?.stats.firstFrameMs??-1);
   canvas.dataset.flowSolveMs=(this.flow?.stats.solveMs??0).toFixed(2);
   metrics.frames=metrics.elapsed=metrics.cpu=0;metrics.last=now;
 }
 if(now-this.lastTelemetry<100)return;this.lastTelemetry=now;this.onCruise({...this.cruise.snapshot(),flowRatio:this.flow?.mesh.visible?this.flow.stats.localRatio:undefined});

 };
 private renderView(under=false){
   const drive=this.cruise;
   this.optics.motion.update(this.camera,this.mode,this.motion.frame.time,
     drive.status==='running'&&!drive.recovering?drive.speed:0);
   const shadows=this.optics.motion.surfaces.shadows;
   this.daylight.light.focus(this.mode==='trackside'?this.car:undefined);
   shadows.enabled=!under;
   if(!under)shadows.update(this.renderer,this.scene,this.camera,this.daylight.direction);
   this.optics.beginFrame(this.renderer,this.daylight.sceneScale);
   this.renderer.render(this.scene,this.camera);
   const calls=this.renderer.info.render.calls;
   this.optics.render(this.renderer,this.camera,this.daylight.direction,this.mode,this.daylight.light.shieldLight);
   this.optics.motion.enabled.value=false;
   return calls+this.renderer.info.render.calls;
 }
 private replayCamera=new T.PerspectiveCamera(76,2,sceneNear('onboard',0,0),15000);
 reviewImage(canvas:HTMLCanvasElement,f:ReviewFrame){
   this.invalidate();
   const car=this.car;if(!car)return;
   const pos=car.position.clone(),q=car.quaternion.clone(),roll=this.chassis.rotation.clone(),height=this.chassis.position.y;
   const rack=this.steeringWheel?.rotation.z??0;
   car.position.copy(f.position).multiplyScalar(this.displayScale);car.position.y+=rootClearance*this.displayScale;car.quaternion.copy(f.rotation);
   this.chassis.position.y=pivotHeight-staticDrop+f.heave;this.chassis.rotation.set(staticRake+f.pitch,0,f.roll,'YXZ');
   for(const [name,w] of Object.entries(this.wheels)){
     const k=name as Corner,recorded=f.telemetry?.tyres[k];
     w.spin.quaternion.setFromAxisAngle(w.axis,recorded?.angle??w.angle);
     this.tyreViews[k]?.expose(recorded?.omega??f.speed/(3.6*w.radius),true);
     this.placeWheel(k,f.hubs[k],name.startsWith('F')?this.cruise.dynamics.wheelAngle(w.base.x,f.rack):0);
   }
   if(this.steeringWheel)this.steeringWheel.rotation.z=-T.MathUtils.clamp(10*f.rack,-Math.PI,Math.PI);
   this.updateLinks?.();
   const eyePosition=this.helmetMount.position.clone(),eyeRotation=this.helmetMount.quaternion.clone();
   this.helmetMount.sync(undefined,{yaw:T.MathUtils.clamp(f.rack*1.7,-.38,.38),pitch:0},0,0,0);
   this.driver?.pose();
   if(this.driver)this.driver.helmet.visible=true;
   this.updateWheelLCD(f);this.onboardMount.getWorldPosition(this.replayCamera.position);
   this.chassis.getWorldQuaternion(this.replayCamera.quaternion);
   this.replayCamera.rotateY(Math.PI);this.replayCamera.rotateX(-8*T.MathUtils.DEG2RAD);
   const renderer=this.renderer,viewport=renderer.getViewport(new T.Vector4());
   const source=renderer.domElement,ratio=renderer.getPixelRatio();
   const w=Math.min(source.width,source.height*2,canvas.width),h=Math.floor(w/2);
   // The replay is copied directly, without the optics pass. Keep its
   // alpha opaque and leave the live camera's particles out of the replay.
   const rain=this.optics.motion.rain.value,falling=this.rain.mesh.visible,spray=this.tyreSmoke.mesh.visible;
   this.daylight.light.focus();
   this.optics.motion.rain.value=0;
   this.rain.mesh.visible=this.tyreSmoke.mesh.visible=false;
   this.cameraHousing?.setVisible(false);renderer.setViewport(0,0,w/ratio,h/ratio);renderer.render(this.scene,this.replayCamera);
   this.optics.motion.rain.value=rain;
   this.rain.mesh.visible=falling;this.tyreSmoke.mesh.visible=spray;
   canvas.getContext('2d')?.drawImage(source,0,source.height-h,w,h,0,0,canvas.width,canvas.height);
   renderer.setViewport(viewport);car.position.copy(pos);car.quaternion.copy(q);this.chassis.rotation.copy(roll);this.chassis.position.y=height;
   for(const [key,w] of Object.entries(this.wheels)){
     const k=key as Corner,drive=this.cruise;
     w.spin.quaternion.setFromAxisAngle(w.axis,w.angle);
     this.tyreViews[k]?.expose(drive.status==='running'&&!drive.recovering?drive.dynamics.tyres[k].omega:0,
         this.mode==='helmet'||this.mode==='onboard');
     this.placeWheel(k,this.motion.frame.hubs[k],w.steer);
   }
   this.updateLinks?.();
   if(this.steeringWheel)this.steeringWheel.rotation.z=rack;
   this.helmetMount.position.copy(eyePosition);this.helmetMount.quaternion.copy(eyeRotation);
   this.driver?.pose();
   if(this.driver)this.driver.helmet.visible=this.mode!=='helmet';
   this.lcdTime=0;this.updateWheelLCD();this.cameraHousing?.setVisible(this.mode!=='onboard');this.renderView();
 }
 disposeObject(o:T.Object3D){const textures=new Set<T.Texture>();o.traverse(n=>{if(n instanceof T.SkinnedMesh)n.skeleton.dispose();if(n instanceof T.Mesh||n instanceof T.Line||n instanceof T.Points){n.geometry.dispose();for(const m of Array.isArray(n.material)?n.material:[n.material]){for(const value of Object.values(m))if(value instanceof T.Texture)textures.add(value);m.dispose();}}});for(const t of textures)t.dispose();}
 dispose(){this.gpu.dispose();this.physics.dispose();this.endRoofDrag();window.removeEventListener('blur',this.cockpitBlur);this.renderer.domElement.removeEventListener('dblclick',this.helmetRecenter);if(this.flow)this.flow.dispose();else this.flowShape?.clearance.dispose();this.pressure?.dispose();this.scene.remove(this.track.group,this.line.group);this.session.dispose();this.mirrorFlash?.dispose();Object.values(this.tyreViews).forEach(v=>v.dispose());this.inkMap?.dispose();this.wheelLCD?.dispose();this.destroyed=true;cancelAnimationFrame(this.frame);this.resize.disconnect();this.controls.dispose();this.renderer.domElement.removeEventListener('pointerdown',this.pointerDown);this.renderer.domElement.removeEventListener('pointerup',this.pointerUp);this.renderer.domElement.removeEventListener('lostpointercapture',this.roofCancel);this.renderer.domElement.removeEventListener('pointercancel',this.roofCancel);this.renderer.domElement.removeEventListener('pointermove',this.roofMove);this.optics.dispose();this.daylight.dispose();this.disposeObject(this.scene);this.renderer.dispose();this.renderer.domElement.remove();}
}
