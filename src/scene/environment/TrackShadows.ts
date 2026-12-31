import * as T from 'three';

// The car's existing close shadow follows the suspension every frame.
// Static structures use two independently cached sun projections.
const layer=4,size=1536;
function tile(span:number,lead:number,step:number,range:number){
 const sun=new T.OrthographicCamera(-span/2,span/2,span/2,-span/2,.5,range*2);
 sun.layers.set(layer);
 const depth=new T.DepthTexture(size,size,T.UnsignedIntType);
 depth.compareFunction=T.LessEqualCompare;
 depth.magFilter=depth.minFilter=T.LinearFilter;
 const target=new T.WebGLRenderTarget(size,size,{depthTexture:depth,format:T.RedFormat});
 return {span,lead,step,range,sun,depth,target,projection:new T.Matrix4(),anchor:new T.Vector3()};
}
export class TrackShadows {
 private readonly near=tile(152,19,22,130);
 private readonly far=tile(600,112,64,460);
 private readonly tiles=[this.near,this.far];
 private readonly caster=new T.MeshBasicMaterial({colorWrite:false,side:T.DoubleSide});
 private leaves?:T.MeshBasicMaterial;
 private readonly centre=new T.Vector3();
 private readonly lastSun=new T.Vector3();
 private readonly snap=new T.Vector3();
 private readonly rotation=new T.Quaternion();
 private boards?:T.InstancedMesh;
 private version=-1;
 private dirty=true;
 private readonly uniforms={
   trackDepth:{value:this.near.depth},trackShade:{value:1},trackProjection:{value:this.near.projection},
   farDepth:{value:this.far.depth},farProjection:{value:this.far.projection}
 };
 set enabled(value:boolean){this.uniforms.trackShade.value=value?1:0;}
 reset(){this.enabled=true;this.leaves?.dispose();this.leaves=undefined;this.boards=undefined;this.dirty=true;}
 addCrown(mesh:T.Mesh,map:T.Texture,cutoff:number){
   mesh.layers.enable(layer+1);
   this.leaves??=new T.MeshBasicMaterial({map,alphaTest:cutoff,colorWrite:false,side:T.DoubleSide});
   this.dirty=true;
 }
 add(mesh:T.Mesh,boards=false){
   mesh.layers.enable(layer);
   if(boards&&mesh instanceof T.InstancedMesh)this.boards=mesh;
   this.dirty=true;
 }
 update(renderer:T.WebGLRenderer,scene:T.Scene,camera:T.Camera,direction:T.Vector3){
   const version=this.boards?.instanceMatrix.version??-1;
   const invalidate=this.dirty||version!==this.version||direction.distanceToSquared(this.lastSun)>=.000002;
   let refreshedNear=false;
   for(const t of this.tiles){
     const focus=camera.getWorldDirection(this.centre).multiplyScalar(t.lead).add(camera.position);
     // Refresh far shadows slightly early on a free frame. A cut, a
     // changed caster or leaving the overlap still redraws immediately.
     const step=t===this.far&&!refreshedNear?t.step-3:t.step;
     if(!invalidate&&t.anchor.distanceToSquared(focus)<step*step)continue;
     refreshedNear=t===this.near;
     this.dirty=true;
     this.draw(renderer,scene,t,focus,direction);
     t.anchor.copy(focus);
   }
   if(invalidate)this.lastSun.copy(direction);
   this.version=version;
   this.dirty=false;
 }
 private draw(renderer:T.WebGLRenderer,scene:T.Scene,t:ReturnType<typeof tile>,focus:T.Vector3,direction:T.Vector3){
   const {sun,span}=t;
   sun.position.copy(direction);sun.lookAt(0,0,0);
   const point=this.snap.copy(focus).applyQuaternion(this.rotation.copy(sun.quaternion).invert());
   point.multiplyScalar(size/span).round().multiplyScalar(span/size).applyQuaternion(sun.quaternion);
   sun.position.copy(point).addScaledVector(direction,t.range);
   sun.updateMatrixWorld();
   t.projection.multiplyMatrices(sun.projectionMatrix,sun.matrixWorldInverse);
   const target=renderer.getRenderTarget(),override=scene.overrideMaterial;
   const refresh=renderer.shadowMap.needsUpdate,clear=renderer.autoClear;
   try{
     renderer.shadowMap.needsUpdate=false;
     scene.overrideMaterial=this.caster;
     renderer.setRenderTarget(t.target);
     renderer.render(scene,sun);
     if(this.leaves){
       // Only the small cutout batch needs texture reads in this depth pass.
       renderer.autoClear=false;sun.layers.set(layer+1);
       scene.overrideMaterial=this.leaves;
       renderer.render(scene,sun);
     }
   }finally{
     renderer.autoClear=clear;sun.layers.set(layer);
     renderer.setRenderTarget(target);scene.overrideMaterial=override;
     renderer.shadowMap.needsUpdate=refresh;
   }
 }
 bind(shader:Parameters<T.Material['onBeforeCompile']>[0],coat=true){
   Object.assign(shader.uniforms,this.uniforms);
   shader.vertexShader='uniform mat4 trackProjection,farProjection;varying vec3 shadeCoord,farCoord;\n'+shader.vertexShader.replace(
     '#include <project_vertex>',`#include <project_vertex>
       vec4 surfacePos=vec4(transformed,1.);
       #ifdef USE_INSTANCING
         surfacePos=instanceMatrix*surfacePos;
       #endif
       surfacePos=modelMatrix*surfacePos;
       shadeCoord=(trackProjection*surfacePos).xyz*.5+.5;
       farCoord=(farProjection*surfacePos).xyz*.5+.5;`);
   shader.fragmentShader=`
     uniform highp sampler2DShadow trackDepth,farDepth;
     uniform float trackShade;
     varying vec3 shadeCoord,farCoord;
   `+shader.fragmentShader.replace('#include <lights_fragment_end>',`#include <lights_fragment_end>
     // Fade relative to the viewer, inside the common area of successive tiles.
     float nearWeight=1.-smoothstep(34.,52.,length(vViewPosition-vec3(0.,0.,19.)));
     float tileCoverage=trackShade*(1.-smoothstep(158.,228.,length(vViewPosition-vec3(0.,0.,112.))));
     if(tileCoverage>0.){
       float visible=1.;
       if(nearWeight>0.){
         vec3 coord=shadeCoord-vec3(0.,0.,.00038);
         vec3 tap=vec3(.65/${size}.,.32/${size}.,0.);
         vec3 other=vec3(-tap.y,tap.x,0.);
         visible=.25*(texture(trackDepth,coord+tap)+texture(trackDepth,coord-tap)
                     +texture(trackDepth,coord+other)+texture(trackDepth,coord-other));
       }
       if(nearWeight<1.){
         float broad=texture(farDepth,farCoord-vec3(0.,0.,.00043));
         visible=mix(broad,visible,nearWeight);
       }
       float shade=tileCoverage*(1.-visible);
       reflectedLight.directDiffuse*=1.-.93*shade;
       reflectedLight.directSpecular*=1.-.93*shade;
       reflectedLight.indirectDiffuse*=vec3(1.)-vec3(.24,.185,.128)*shade;
       ${coat?'coat*=1.-.48*shade;':''}
     }`);
 }
 dispose(){this.leaves?.dispose();for(const t of this.tiles)t.target.dispose();this.caster.dispose();}
}
