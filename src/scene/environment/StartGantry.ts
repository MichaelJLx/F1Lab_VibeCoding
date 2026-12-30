import * as T from 'three';
import {mergeGeometries} from 'three/addons/utils/BufferGeometryUtils.js';
import type {CircuitTrack} from '../../tracks/CircuitTrack';

// Two instanced passes for ten lamps. The red bank shares one step signal;
// no scene lights or full-screen bloom buffers are allocated per bulb.
function signalLenses(lit:{value:number},sun:T.Vector3){
 const dome=new T.SphereGeometry(.214,32,12,0,Math.PI*2,0,Math.PI/2);
 dome.rotateX(-Math.PI/2).scale(1,1,.23);
 // Keep both instance bases identical: the shader evaluates the driver
 // against local -Z. Flip the plane vertices, not the viewing direction.
 const halo=new T.PlaneGeometry(1.55,1.55).rotateY(Math.PI);
 const columns=new T.InstancedBufferAttribute(Float32Array.from({length:10},(_,i)=>i>>1),1);
 for(const g of [dome,halo])g.setAttribute('column',columns);
 const vertexShader=`
   attribute float column;
   uniform float lit;
   varying float powered;
   varying vec3 eye;
   varying vec2 lens;
   void main(){
     mat4 local=modelMatrix*instanceMatrix;
     vec4 point=local*vec4(position,1.);
     eye=normalize((cameraPosition-point.xyz)*mat3(local));
     powered=step(column+.5,lit)*smoothstep(.25,.88,-eye.z);
     lens=position.xy/.214;
     vec4 mvPosition=modelViewMatrix*(instanceMatrix*vec4(position,1.));
     gl_Position=projectionMatrix*mvPosition;
   }`;
 const lenses=new T.InstancedMesh(dome,new T.ShaderMaterial({
   toneMapped:false,polygonOffset:true,polygonOffsetUnits:-1,uniforms:{lit,sun:{value:sun}},vertexShader,
   fragmentShader:`
     uniform vec3 sun;
     uniform mat4 modelMatrix;
     varying float powered;
     varying vec3 eye;
     varying vec2 lens;
     void main(){
       vec3 view=normalize(eye);
       float r=length(lens);
       float pixel=max(length(dFdx(lens)),length(dFdy(lens)));
       vec3 n=normalize(vec3(lens*.23,-sqrt(max(.001,1.-r*r))));
       vec3 env=reflect(-view,n);
       float fresnel=pow(1.-clamp(dot(n,view),0.,1.),4.);
       // Staggered cells behind smoked glass. Average the die and diffuser
       // separately once the projected pitch drops below two pixels.
       vec2 cell=(lens-.064*view.xy-.032*n.xy)*6.;
       cell.y*=1.155;
       cell.x+=.5*mod(floor(cell.y+.5),2.);
       vec2 q=fract(cell+.5)-.5;
       float d=length(q);
       float detail=1.-smoothstep(.25,.66,pixel*6.);
       float chip=mix(.11,1.-smoothstep(.10,.26,d),detail);
       float cup=mix(.42,1.-smoothstep(.27,.46,d),detail);
       float shoulder=mix(.38,exp(-8.*d*d),detail);
       float face=1.-smoothstep(.86-.4*pixel,.91+.4*pixel,r);
       float rim=1.-smoothstep(.012,.056+pixel*.25,abs(r-.935));
       float glass=.004+.018*cup+.028*chip;
       vec3 base=vec3(glass,.26*glass,.29*glass);
       vec3 core=vec3(5.2,.15,.048)*chip;
       vec3 diffuser=vec3(1.62,.008,.003)*shoulder+vec3(.105,.001,.001);
       vec3 color=mix(vec3(.008)+.028*rim,base+powered*(core+diffuser),face);
       // The upper hood shades the glass. Keep sky and sun glints visible
       // on unlit lenses, without whitening the red signal.
       vec3 sky=vec3(.54,.71,.9)*smoothstep(-.06,.12,env.y);
       float highlight=pow(max(0.,dot(normalize(mat3(modelMatrix)*env),sun)),110.);
       float shade=1.-smoothstep(.22,.92,lens.y);
       color+=(sky*(.024+.12*fresnel)+vec3(.9,.83,.7)*highlight)*shade*(1.-.83*powered);
       color+=vec3(.32,.003,.001)*powered*rim;
       gl_FragColor=vec4(color,1.);
       #include <colorspace_fragment>
     }`
 }),10);
 const glow=new T.InstancedMesh(halo,new T.ShaderMaterial({
   transparent:true,depthWrite:false,blending:T.AdditiveBlending,toneMapped:false,
   uniforms:{lit},vertexShader,
   fragmentShader:`
     varying vec2 lens;
     varying float powered;
     void main(){
       float r=length(lens);
       float halo=.31*exp(-2.7*abs(r-.91))+.12*exp(-.69*r*r);
       float streak=.078*exp(-11.*abs(lens.y)-.58*abs(lens.x));
       float light=(halo+streak)*(1.-smoothstep(2.4,3.5,r))*powered;
       gl_FragColor=vec4(1.,.014,.004,light);
       #include <colorspace_fragment>
     }`
 }),10);
 lenses.name='Red LED lenses';
 glow.name='Red lens spill';
 glow.renderOrder=3;
 return {lenses,glow};
}

// The pole driver needs a sightline below the Halo and clear of its centre post.
export const gantryLead=19;
// Derive the level beam, supports and lamp frame from the same road sample.
// Positive offsets follow the lamp frame's local X axis.
export function gantryFrame(track:CircuitTrack,station:number){
 const position=track.point(station);
 const out=track.point(station,1).sub(position).setY(0).normalize();
 return {position,out,yaw:Math.atan2(-out.z,out.x)};
}

export class StartGantry {
 readonly centre=new T.Vector3();
 private lit={value:0};
 private glow:T.InstancedMesh;
 private blue={value:0};
 constructor(track:CircuitTrack,sun=new T.Vector3(0,1,0)){
   const {lenses,glow}=signalLenses(this.lit,sun);
   this.glow=glow;glow.visible=false;
   // The surrounding buildings include the start bridge on every circuit.
   const station=track.layout.grid.s+gantryLead;
   const offset=-Math.sign(track.gridOffset())*1.85;
   const root=new T.Group(),pose=gantryFrame(track,station);
   root.name='Start gantry';
   root.position.copy(pose.position);
   this.centre.copy(pose.position).addScaledVector(pose.out,offset);this.centre.y+=5.47;
   root.rotation.y=pose.yaw;
   const boxes:number[][]=[];
   const matrix=new T.Matrix4(),box=new T.BoxGeometry();
   const metal=new T.MeshStandardMaterial({color:0x14181c,roughness:.56,side:T.DoubleSide});
   // A recessed barrel joins the projecting lens to the case. Batch the
   // rim and shade with it so each lamp has one rigid depth reference.
   const housings=new T.InstancedMesh(mergeGeometries([
     new T.CylinderGeometry(.235,.234,.23,32,1,true,-Math.PI/2,Math.PI).rotateX(-Math.PI/2).translate(0,0,-.115),
     new T.CylinderGeometry(.224,.224,.052,40,1,true).rotateX(-Math.PI/2).translate(0,0,-.026),
     new T.TorusGeometry(.224,.014,6,40).translate(0,0,-.052)
   ]),metal,10);
   boxes.push([offset,5.83,.19,6.32,.12,.12],[offset,5.18,.19,6.32,.12,.12]);
   for(let j=0;j<5;j++){
     // Local +X is on the driver's left when facing +Z.
     const x=offset+(2-j)*.84;
     boxes.push([x,5.47,0,.68,1.16,.39],[x,5.99,.1,.15,.35,.17]);
     for(let k=0;k<2;k++){
       const y=5.21+k*.52;
       lenses.setMatrixAt(j*2+k,matrix.makeTranslation(x,y,-.242));
       glow.setMatrixAt(j*2+k,matrix.makeTranslation(x,y,-.305));
       housings.setMatrixAt(j*2+k,matrix.makeTranslation(x,y,-.195));
     }
   }
   const panels=new T.InstancedMesh(box,new T.ShaderMaterial({
     toneMapped:false,polygonOffset:true,polygonOffsetUnits:-1,uniforms:{flash:this.blue},
     vertexShader:`
       varying vec2 cell;
       void main(){
         cell=uv*24.;
         gl_Position=projectionMatrix*modelViewMatrix*instanceMatrix*vec4(position,1.);
       }`,
     fragmentShader:`
       varying vec2 cell;
       uniform float flash;
       void main(){
         float pitch=max(length(dFdx(cell)),length(dFdy(cell)));
         float dots=1.-smoothstep(.18,.45,length(fract(cell)-.5));
         float led=mix(dots,.34,smoothstep(.28,.65,pitch));
         vec3 panel=vec3(.004,.007,.012)+.017*led;
         gl_FragColor=vec4(panel+flash*vec3(.025,.54,2.8)*(.21+led),1.);
         #include <colorspace_fragment>
       }`
   }),2);
   for(let i=0;i<2;i++){
     const x=offset+(i?2.83:-2.83);
     boxes.push([x,5.56,0,.95,1,.34]);
     panels.setMatrixAt(i,matrix.makeScale(.8,.82,.09).setPosition(x,5.56,-.19));
   }
   const frame=new T.InstancedMesh(box,metal,boxes.length);
   boxes.forEach(([x,y,z,w,h,d],i)=>frame.setMatrixAt(i,matrix.makeScale(w,h,d).setPosition(x,y,z)));
   root.add(frame,housings,lenses,glow,panels);
   track.markings.add(root);
 }
 set(reds:number,blue:boolean){
   this.lit.value=reds;this.glow.visible=reds>0;
   this.blue.value=blue?1:0;
 }
}
