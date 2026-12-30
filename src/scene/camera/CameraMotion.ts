import * as T from 'three';
import type {CircuitLight} from '../environment/SpaLight';
import {TrackMaterials} from '../environment/TrackMaterials';
import {SurfaceMaterial} from '../../tracks/SurfaceMaterial';

/** Camera displacement during a short exposure, in the current camera frame.
 * Keep pose history only. No previous colour frame is blended into the image. */
export class CameraMotion {
 readonly translation=new T.Vector3();
 readonly rotation=new T.Vector3();
 readonly enabled={value:false};
 readonly surfaces=new TrackMaterials();
 readonly rain={value:0};
 readonly streakLimit={value:0};
 private previousPosition=new T.Vector3();
 private previousRotation=new T.Quaternion();
 private inverse=new T.Quaternion();
 private turn=new T.Quaternion();
 private previousTime=0;
 private previousMode='';

 bindWorld(root:T.Group,road?:T.Material|T.Material[],light?:CircuitLight){
   this.previousMode='';
   const enabled=this.enabled;
   const shadows=this.surfaces.shadows;shadows.reset();
   // Reuse the opaque scenery's alpha until the final pass writes alpha=1.
   // Untouched car, sky and cockpit pixels retain 1. Transparent materials
   // keep their usual blending. Scenery tiles may arrive after track load.
   const bind=(object:T.Object3D)=>{
     if(object instanceof T.Group)object.addEventListener('childadded',event=>event.child.traverse(bind));
     if(!(object instanceof T.Mesh))return;
     const material=object.material;
     if(light && object.name==='Near woodland')shadows.addCrown(object,material.map,material.alphaTest);
     if(material instanceof SurfaceMaterial){
       if(['wall','steel','foam','garage'].includes(material.finish))shadows.add(object,material.finish==='foam');
       if(['road','paint','kerb','verge'].includes(material.finish))object.receiveShadow=true;
     }else if(object.userData.trackShadow || (object instanceof T.InstancedMesh && material instanceof T.MeshStandardMaterial))
       shadows.add(object);
     if(!(material instanceof T.MeshBasicMaterial || material instanceof T.MeshStandardMaterial ||
          material instanceof T.MeshLambertMaterial))return;
     if(material.onBeforeCompile!==T.Material.prototype.onBeforeCompile)return;
     if(light){
       const key=material.customProgramCacheKey()+(object.geometry.hasAttribute('footprint')?'-trees':'');
       material.customProgramCacheKey=()=>key+'-circuit';
     }
     material.onBeforeCompile=shader=>{
       shader.uniforms.writeMotionDepth=enabled;
       shader.uniforms.rain=this.rain;
       shader.uniforms.roadSurface={value:material===road};
       shader.fragmentShader='uniform float rain;uniform bool roadSurface,writeMotionDepth;\n'+shader.fragmentShader.replace(
         '#include <dithering_fragment>',
         `#include <dithering_fragment>
          #ifdef OPAQUE
            if(writeMotionDepth||rain>0.){
              float depth=1.-min(.98,sqrt(gl_FragCoord.w));
              gl_FragColor.a=rain>0.?.5*(depth+(roadSurface?0.:1.)):depth;
            }
          #endif`);
       if(material instanceof SurfaceMaterial)this.surfaces.bind(shader,material.finish,!!light);
       if(light){
         if(object.geometry.hasAttribute('footprint'))light.bindFoliage(shader);
         light.bind(shader,material instanceof T.MeshBasicMaterial);
         if(material instanceof T.MeshStandardMaterial&&!(material instanceof SurfaceMaterial))shadows.bind(shader,false);
       }
     };
   };
   root.traverse(bind);
 }

 update(camera:T.PerspectiveCamera,mode:string,time:number,speed:number){
   const dt=time-this.previousTime;
   const continuous=this.previousMode===mode && dt>0 && dt<=.12 && speed>3;
   this.previousTime=time;
   this.previousMode=speed>3?mode:'';
   this.inverse.copy(camera.quaternion).invert();
   this.translation.subVectors(camera.position,this.previousPosition).applyQuaternion(this.inverse);
   this.turn.copy(this.previousRotation).invert().multiply(camera.quaternion);
   this.previousPosition.copy(camera.position);
   this.previousRotation.copy(camera.quaternion);
   // Reject camera cuts, teleports and discontinuities on reset or resume.
   this.enabled.value=continuous && this.translation.lengthSq()<(170*dt)**2 && Math.abs(this.turn.w)>Math.cos(2.5*dt);
   if(!this.enabled.value){
     this.streakLimit.value=0;
     this.translation.setScalar(0);this.rotation.setScalar(0);return;
   }
   const cockpit=mode==='helmet'||mode==='onboard';
   // Fixed exposure in simulation seconds, independent of refresh rate.
   // Open up progressively at race pace, keeping slow pit manoeuvres legible.
   const pace=T.MathUtils.smoothstep(speed,10,75);
   const shutter=T.MathUtils.lerp(1/160,cockpit?1/64:1/85,pace);
   this.streakLimit.value=T.MathUtils.lerp(.004,cockpit?.046:.034,pace);
   const gain=shutter*T.MathUtils.smoothstep(speed,3,18)/dt;
   this.translation.multiplyScalar(gain);
   this.rotation.set(this.turn.x,this.turn.y,this.turn.z).multiplyScalar(2*Math.sign(this.turn.w)*gain);
 }
}
