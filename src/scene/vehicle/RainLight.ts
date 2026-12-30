import * as T from 'three';
import {wetBlend} from '../effects/Rain';
import {pivotHeight} from '../../simulation/vehicle/AeroPlatform';

// Dimensions measured at the three rear-facing lenses in the sprung frame.
// A single additive draw keeps the depth encoded in the scene alpha intact.
export function rainLights(){
 const geometry=new T.InstancedBufferGeometry();
 geometry.setAttribute('position',new T.Float32BufferAttribute([-1,-1,0,1,-1,0,1,1,0,-1,1,0],3));
 geometry.setIndex([0,1,2,0,2,3]);
 geometry.setAttribute('lens',new T.InstancedBufferAttribute(new Float32Array([
    0,.3915-pivotHeight,-2.445, .559,.859-pivotHeight,-2.45, -.559,.859-pivotHeight,-2.45
 ]),3));
 geometry.instanceCount=3;
 const material=new T.ShaderMaterial({
   ...wetBlend,blendSrc:T.OneFactor,blendDst:T.OneFactor,depthWrite:false,transparent:true,toneMapped:false,
   uniforms:{power:{value:0},haze:{value:0}},
   vertexShader:`
     attribute vec3 lens;
     varying vec2 offset,face;
     varying float wing,visiblePower;
     uniform float power;
     void main(){
       vec4 eye=modelViewMatrix*vec4(lens,1.);
       vec3 back=-normalize(modelViewMatrix[2].xyz);
       float facing=dot(back,normalize(-eye.xyz));
       visiblePower=power*smoothstep(.06,.83,facing);
       wing=step(.1,abs(lens.x));
       vec2 up=normalize(modelViewMatrix[1].xy+vec2(0.,.0001));
       offset=position.xy*mix(.56,.34,wing);
       // Project the diode pattern into the lens plane, while suspended
       // water scatters the much wider halo in view space.
       vec3 side=normalize(modelViewMatrix[0].xyz);
       vec3 vertical=normalize(modelViewMatrix[1].xyz);
       mat2 basis=mat2(up.y,-up.x,up);
       vec2 projected=basis*offset;
       vec3 plane=vec3(projected,0.)+normalize(eye.xyz)*dot(projected,back.xy)/max(.08,facing);
       face=vec2(dot(plane,side),dot(plane,vertical));
       eye.xyz-=normalize(eye.xyz)*.035;
       eye.xy+=projected*length(modelViewMatrix[1].xyz);
       gl_Position=projectionMatrix*eye;
     }`,
   fragmentShader:`
     varying vec2 offset,face;
     varying float wing,visiblePower;
     uniform float haze;
     void main(){
       vec2 d=abs(offset);
       d.y=max(0.,d.y-mix(.014,.055,wing));
       float r2=dot(d,d);
       vec2 diode=d/mix(vec2(.039,.036),vec2(.017,.023),wing);
       float core=exp2(-dot(diode,diode));
       // Average the LED matrix into a continuous core below a pixel.
       vec2 pitch=face*vec2(50.,50.);
       float pixel=max(fwidth(pitch.x),fwidth(pitch.y));
       float die=1.-smoothstep(.28,.47,length(fract(pitch+vec2(.5,0.))-.5));
       float bank=1.-smoothstep(.93,1.1,max(abs(face.x)/.030,abs(face.y)/.040));
       core=mix(core*.68+bank*(.20+.62*mix(die,.54,smoothstep(.19,.74,pixel))),core,wing);
       float bleed=exp2(-r2*mix(90.,218.,wing));
       float scatter=exp2(-r2*mix(24.,80.,wing))*(.19+.39*haze);
       vec3 glow=vec3(1.,.027,.014)*(.74*bleed+scatter)+vec3(1.3,1.08,.46)*core;
       gl_FragColor=vec4(glow*visiblePower,0.);
     }`
 });
 const mesh=new T.Mesh(geometry,material);
 mesh.frustumCulled=false;
 mesh.raycast=()=>{};
 mesh.visible=false;mesh.renderOrder=11;
 return mesh;
}
