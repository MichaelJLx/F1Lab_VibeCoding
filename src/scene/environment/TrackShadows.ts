import * as T from 'three';

// The car's existing close shadow follows the suspension every frame.
// Static structures use a separate, light-space snapped depth tile.
const layer=4,span=152,size=1536;
export class TrackShadows {
 private readonly sun=new T.OrthographicCamera(-span/2,span/2,span/2,-span/2,.5,260);
 private readonly depth=new T.DepthTexture(size,size,T.UnsignedIntType);
 private readonly target=new T.WebGLRenderTarget(size,size,{depthTexture:this.depth,format:T.RedFormat});
 private readonly caster=new T.MeshBasicMaterial({colorWrite:false,side:T.DoubleSide});
 private leaves?:T.MeshBasicMaterial;
 private readonly centre=new T.Vector3();
 private readonly anchor=new T.Vector3();
 private readonly lastSun=new T.Vector3();
 private readonly snap=new T.Vector3();
 private readonly rotation=new T.Quaternion();
 private boards?:T.InstancedMesh;
 private version=-1;
 private dirty=true;
 private readonly uniforms={
   trackDepth:{value:this.depth},trackShade:{value:1},trackProjection:{value:new T.Matrix4()}
 };
 constructor(){
   this.sun.layers.set(layer);
   this.depth.compareFunction=T.LessEqualCompare;
   this.depth.magFilter=this.depth.minFilter=T.LinearFilter;
 }
 set enabled(value:boolean){this.uniforms.trackShade.value=value?1:0;}
 reset(){this.enabled=true;this.leaves?.dispose();this.leaves=undefined;this.boards=undefined;this.dirty=true;}
 addCrown(mesh:T.Mesh,map:T.Texture,cutoff:number){
   mesh.layers.enable(layer+1);
   this.leaves=new T.MeshBasicMaterial({map,alphaTest:cutoff,colorWrite:false,side:T.DoubleSide});
   this.dirty=true;
 }
 add(mesh:T.Mesh,boards=false){
   mesh.layers.enable(layer);
   if(boards&&mesh instanceof T.InstancedMesh)this.boards=mesh;
   this.dirty=true;
 }
 update(renderer:T.WebGLRenderer,scene:T.Scene,camera:T.Camera,direction:T.Vector3){
   const version=this.boards?.instanceMatrix.version??-1;
   const focus=camera.getWorldDirection(this.centre).multiplyScalar(19).add(camera.position);
   if(!this.dirty&&version===this.version&&this.anchor.distanceToSquared(focus)<22*22&&
      direction.distanceToSquared(this.lastSun)<.000002)return;
   this.anchor.copy(focus);this.lastSun.copy(direction);this.version=version;
   const sun=this.sun;
   sun.position.copy(direction);sun.lookAt(0,0,0);
   const point=this.snap.copy(focus).applyQuaternion(this.rotation.copy(sun.quaternion).invert());
   point.multiplyScalar(size/span).round().multiplyScalar(span/size).applyQuaternion(sun.quaternion);
   sun.position.copy(point).addScaledVector(direction,130);
   sun.updateMatrixWorld();
   this.uniforms.trackProjection.value.multiplyMatrices(sun.projectionMatrix,sun.matrixWorldInverse);
   const target=renderer.getRenderTarget(),override=scene.overrideMaterial;
   const refresh=renderer.shadowMap.needsUpdate,clear=renderer.autoClear;
   this.dirty=true;
   try{
     renderer.shadowMap.needsUpdate=false;
     scene.overrideMaterial=this.caster;
     renderer.setRenderTarget(this.target);
     renderer.render(scene,sun);
     if(this.leaves){
       // Only the small cutout batch needs texture reads in this depth pass.
       renderer.autoClear=false;sun.layers.set(layer+1);
       scene.overrideMaterial=this.leaves;
       renderer.render(scene,sun);
     }
     this.dirty=false;
   }finally{
     renderer.autoClear=clear;sun.layers.set(layer);
     renderer.setRenderTarget(target);scene.overrideMaterial=override;
     renderer.shadowMap.needsUpdate=refresh;
   }
 }
 bind(shader:Parameters<T.Material['onBeforeCompile']>[0],coat=true){
   Object.assign(shader.uniforms,this.uniforms);
   shader.vertexShader='uniform mat4 trackProjection;varying vec3 shadeCoord;\n'+shader.vertexShader.replace(
     '#include <project_vertex>',`#include <project_vertex>
       vec4 surfacePos=vec4(transformed,1.);
       #ifdef USE_INSTANCING
         surfacePos=instanceMatrix*surfacePos;
       #endif
       shadeCoord=(trackProjection*modelMatrix*surfacePos).xyz*.5+.5;`);
   shader.fragmentShader=`
     uniform highp sampler2DShadow trackDepth;
     uniform float trackShade;
     varying vec3 shadeCoord;
   `+shader.fragmentShader.replace('#include <lights_fragment_end>',`#include <lights_fragment_end>
     // Fade relative to the viewer, inside the common area of successive tiles.
     float tileCoverage=trackShade*(1.-smoothstep(34.,52.,length(vViewPosition-vec3(0.,0.,19.))));
     if(tileCoverage>0.){
       vec3 coord=shadeCoord-vec3(0.,0.,.00038);
       vec3 tap=vec3(.65/${size}.,.32/${size}.,0.);
       vec3 other=vec3(-tap.y,tap.x,0.);
       float visible=.25*(texture(trackDepth,coord+tap)+texture(trackDepth,coord-tap)
                        +texture(trackDepth,coord+other)+texture(trackDepth,coord-other));
       float shade=tileCoverage*(1.-visible);
       reflectedLight.directDiffuse*=1.-.93*shade;
       reflectedLight.directSpecular*=1.-.93*shade;
       reflectedLight.indirectDiffuse*=1.-.19*shade;
       ${coat?'coat*=1.-.48*shade;':''}
     }`);
 }
 dispose(){this.leaves?.dispose();this.target.dispose();this.caster.dispose();}
}
