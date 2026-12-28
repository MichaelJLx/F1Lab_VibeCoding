import * as T from 'three';
import {platformForces,rootClearance,frontStation,rearStation} from '../../simulation/vehicle/AeroPlatform';
import {wingCp} from '../pressure/WingPressure';
import {distanceBoundary} from './DistanceBoundary';
import {flowBoundary} from './FlowBoundary';
import {RibbonFrame} from './RibbonFrame';
import {steps,seeds,bodies,ribbonVertices} from './FlowLayout';
import type {FlowPart,FlowState,FlowBuffers} from './FlowProtocol';

// The full field and triangle clearance solve run off the rendering thread.
export function createFlowSolver(parts:FlowPart[],sizes:number[][],clearance?:Float32Array,distance?:Int16Array){
 const toChassis=new T.Matrix4(),fromChassis=new T.Matrix4(),channelPoint=new T.Vector3();
 const root=new T.Group();
 const meshes=(distance?[]:parts).map(part=>{
   const geometry=new T.BufferGeometry();geometry.setAttribute('position',new T.BufferAttribute(part.positions,3));
   if(part.indices)geometry.setIndex(new T.BufferAttribute(part.indices,1));
   const mesh=new T.Mesh(geometry,new T.MeshBasicMaterial());mesh.matrixAutoUpdate=false;mesh.matrix.fromArray(part.matrix);root.add(mesh);return mesh;
 });
 const grid=distance?distanceBoundary(distance):null;
 const displacementBodies=grid?[]:bodies;
 const boundary=grid??flowBoundary(root),shapes=sizes.map(v=>new T.Vector2().fromArray(v));
 // Conservative, slope-limited floor envelope, built once from the mesh raster.
 const floorLeft=new Float32Array(160),floorRight=new Float32Array(160);
 for(let row=0;row<160;row++){
   let left=.70,right=.70;
   for(let other=0;other<160;other++){
     const allowance=Math.abs(row-other)*6/160*.35;
     left=Math.min(left,-(clearance?.[other*256+2]??-.7)-.025+allowance);
     right=Math.min(right,(clearance?.[other*256+3]??.7)-.025+allowance);
   }
   floorLeft[row]=Math.max(.15,left);floorRight[row]=Math.max(.15,right);
 }
 function floorWidth(z:number,side:number){
   const t=T.MathUtils.clamp((z+3)/6*160-.5,0,159),i=Math.min(158,Math.floor(t)),values=side<0?floorLeft:floorRight;
   return T.MathUtils.lerp(values[i],values[i+1],t-i);
 }
 const poses=Array.from({length:4},()=>new T.Vector4()),axes=Array.from({length:4},()=>new T.Vector3());
 const offset=new T.Vector3(),radial=new T.Vector3(),normal=new T.Vector3();
 const velocity=new T.Vector3(),mid=new T.Vector3(),p=new T.Vector3(),edge=new Float32Array(65);
 const spin=new Float32Array(4);
 const previousVelocity=new T.Vector3(),projectionVelocity=new T.Vector3(),boundaryPoint=new T.Vector3(),tangent=new T.Vector3();
 const frame=new RibbonFrame();
 const widths=new Float32Array(steps+1),densities=new Float32Array(steps+1),ratios=new Float32Array(steps+1);
 // Symmetric samples at fixed downstream stations. No temporal lag or Z drift.
 const radius=10;
 const kernel=Float64Array.from({length:2*radius+1},(_,i)=>Math.exp(-.5*((i-radius)/3.15)**2));
 const sum=kernel.reduce((a,b)=>a+b);
 for(let i=0;i<kernel.length;i++)kernel[i]/=sum;
 const path=Array.from({length:steps+1},()=>new T.Vector3()),smooth=path.map(()=>new T.Vector3());
 const overlap=new Float32Array(seeds.length);
 const diffusion=new Float32Array(steps+1);
 const speeds=new Float32Array(steps+1),travel=new Float32Array(steps+1);
 return (state:FlowState,buffers:FlowBuffers)=>{
   const {speed,opening,beta,frontGap,rearGap,steer}=state;
   if(state.toChassis)toChassis.fromArray(state.toChassis);else toChassis.identity();
   fromChassis.copy(toChassis).invert();
   const road=state.toChassis ? -rootClearance : 0;
   for(let i=0;i<4;i++){poses[i].fromArray(state.poses[i]);axes[i].fromArray(state.axes[i]);spin[i]=T.MathUtils.clamp((state.omega?.[i]??speed/shapes[i].x)*shapes[i].x/Math.max(speed,1),0,1.8);}
   meshes.forEach((mesh,i)=>mesh.matrix.fromArray(state.matrices[i]));if(grid)grid.sync(state);else (boundary as ReturnType<typeof flowBoundary>).sync(root);
   const aero=platformForces(speed,opening,frontGap,rearGap,beta);
   const turbulence=Math.max(T.MathUtils.smoothstep(speed,25,65),T.MathUtils.smoothstep(Math.abs(steer),.08,.28)*T.MathUtils.smoothstep(speed,8,25));
   // Relative air velocity includes rotation about the car's CG, not camera yaw.
   const rotation=T.MathUtils.clamp((state.yawRate??0)/Math.max(8,speed),-.09,.09);
   const phase=(state.time??0)*.7;
   const incident=Math.tan(T.MathUtils.clamp(beta,-.22,.22));
   let axialRatio=1,mixing=0;
   // Wake deficit from drag momentum, using an expanding Gaussian pair.
   const dragArea=speed>.01?aero.drag/(.5*1.225*speed*speed):0;
   // Bernoulli edge speed derived from tunnel pressure taps; resample once per field update.
   for(let i=0;i<65;i++)edge[i]=Math.sqrt(Math.max(.015,1-wingCp(i/64,true,opening)));
   function wingSpeed(chord:number,height:number){
     if(chord<0 || chord>1 || Math.abs(height)>.27)return 0;
     const t=chord*64,i=Math.min(63,Math.floor(t));
     return (edge[i]+(edge[i+1]-edge[i])*(t-i)-1)*Math.exp(-Math.abs(height)/.09)*Math.min(1,chord*40,(1-chord)*25);
   }
   function field(point:T.Vector3){
     const {x,y,z}=point;
     let vx=-incident-rotation*z,vy=0,forward=Math.max(.7,1-rotation*x);
     for(const [cx,cy,cz,rx,ry,rz] of displacementBodies){
       const a=(x-cx)/rx,b=(y-cy)/ry,c=(z-cz)/rz;
       const r2=Math.max(1,a*a+b*b+c*c),dipole=.5/(r2*Math.sqrt(r2));
       vx+=3*dipole*a*c/r2*rx/rz;vy+=3*dipole*b*c/r2*ry/rz;
       forward+=dipole*(1-3*c*c/r2);
     }
     const span=Math.exp(-Math.pow(Math.abs(x)/1.03,6));
     const wing=(station:number,height:number,reach:number)=>Math.exp(-Math.pow((z-station)/reach,2)-Math.pow((y-height)/.38,2))*span;
     vy+=.15*aero.frontWing*wing(2.24,.19,.47)+.32*aero.rearWing*wing(-2.54,.86,.91);
     if(y<.19)forward+=span*wingSpeed((2.68-z)/.60,y-.19);
     if(y<.86)forward+=span*wingSpeed((-1.92-z)/.68,y-.86);
     const floor=Math.exp(-Math.pow((y-.06)/.12,2)-Math.pow(x/.66,4));
     forward+=floor*.35*(aero.frontFloor+aero.rearFloor)*Math.exp(-Math.pow((z+.15)/1.6,4));
     vy+=floor*.24*aero.rearFloor*Math.exp(-Math.pow((z+1.85)/.65,2));
     // Finite-core streamwise vortices. An opposite mirror vortex below the
     // road cancels normal velocity at the ground. Positions are model estimates.
     const side=x>=0?1:-1;
     const sidepod=Math.exp(-Math.pow((Math.abs(x)-.62)/.23,2)-((z+.35)/1.05)**2-((y-.55)/.3)**2);
     vy-=.13*sidepod;forward+=.18*sidepod;
     vx+=side*.036*aero.frontWing*Math.exp(-Math.pow((z-2.18)/.6,2)-((Math.abs(x)-.83)/.28)**2-((y-.3)/.4)**2);
     const spine=Math.exp(-Math.pow((y-.91)/.25,2)-((z+.75)/1.1)**2);
     vx-=x*.10*spine;

     // Convect the velocity deficit with the local relative wind. Steering
     // skews the wake only near the wheel, not along the entire car.
     let wheelLoss=0;
     mixing=0;
     for(let i=0;i<4;i++){
       const hub=poses[i],age=hub.z-z-.31;
       if(age<=0 || Math.abs(x-hub.x)>1.35)continue;
       const skew=(incident+rotation*(hub.z-age*.5))*age-.13*axes[i].z*(1-Math.exp(-age*3));
       const spread=shapes[i].y+.095*age;
       const dx=(x-hub.x+skew)/spread,dy=(y-hub.y)/(.24+.07*age);
       const wake=(1-Math.exp(-age*6))*Math.exp(-age/1.7-.5*(dx*dx+dy*dy));
       const loss=(.34+.095*spin[i])*wake;
       if(i<2)wheelLoss+=loss;
       forward-=loss;
       mixing+=wake*(.6+.4*spin[i]);
       // Entrain air along the wake edges and carry tread rotation downstream.
       vx-=wake*(.29*dx+.055*spin[i]*dy*side);
       vy+=wake*spin[i]*(.115-.055*dx*dx);
     }
     function rollUp(start:number,offset:number,height:number,radius:number,length:number,circulation:number){
       const age=start-z;
       if(age<=0)return;
       const dx=x-(side*offset-incident*age),dy=y-height,imageY=y+height;
       const core=radius+.038*age;
       const strength=turbulence*side*circulation*(-Math.expm1(-age/.15))*Math.exp(-age/length);
       const real=strength/(core*core+dx*dx+dy*dy),image=strength/(core*core+dx*dx+imageY*imageY);
       vx+=-real*dy+image*imageY;vy+=(real-image)*dx;
     }
     // Local pressure loading drives circulation. Wheel-wake velocity deficit
     // reduces the head available at the inlet. Yaw redistributes incidence.
     const incidence=T.MathUtils.clamp(1-side*2*incident,.55,1.45);
     const lipLoad=aero.frontFloor*(1-wheelLoss)**2*incidence;
     rollUp(.78,.62,.33,.056,1.35,.041*lipLoad);
     rollUp(.55,.76,Math.max(.05,frontGap+.038),.042,2.1,-.032*aero.frontFloor*incidence);
     rollUp(2.32,.88,.20,.060,1.1,.032*aero.frontWing);
     rollUp(-1.76,.57,Math.max(.11,rearGap+.14),.070,1.35,-.042*aero.rearFloor);
     // Counter-rotating trailing vortices: circulation falls with wing load,
     // the finite core spreads downstream and the wake is convected by sideslip.
     if(z<-2.12){
       const behind=-2.12-z,core=.10+.07*behind;
       for(const side of [-1,1]){
         const dx=x-(side*.77-incident*behind),dy=y-(.78+.09*behind);
         const width=.32+.13*behind,height=.36+.10*behind;
         const deficit=dragArea/(8*Math.PI*width*height)*Math.exp(-.5*((dx/width)**2+((y-.47)/height)**2));
         forward-=deficit*(1-Math.exp(-behind*4));
         const strength=turbulence*side*.047*aero.rearWing*(1-Math.exp(-behind*4))/(core*core+dx*dx+dy*dy);
         vx-=strength*dy;vy+=strength*dx;
       }
     }
     // Analytic curl of a smooth vector potential, restricted to the wake.
     // Divergence-free perturbation avoids uncorrelated per-point jitter.
     if(z<-2.65){
       const age=-z-2.65,envelope=(1-Math.exp(-age*age))*Math.exp(-age/4);
       const a=1.7*x+.5*z-phase,b=1.3*y-.8*z+phase*.71,c=1.1*z+.7*x-phase*.83;
       const curlX=-1.1*Math.cos(c);
       const curlY=-.8*Math.cos(b)-1.7*Math.cos(a);
       const curlZ=.7*Math.cos(c)-1.3*Math.cos(b);
       vx+=envelope*(.065*turbulence*curlX+.035*x);
       vy+=envelope*(.065*turbulence*curlY+.055*aero.rearFloor);
       forward+=envelope*.04*turbulence*curlZ;
     }
     axialRatio=Math.max(.25,forward);
     velocity.set(vx/axialRatio,vy/axialRatio,-1);
     // Oriented finite cylinders follow the actual four wheel hubs and steering.
     for(let i=0;i<4;i++){
       const wheel=poses[i],axis=axes[i],shape=shapes[i];
       offset.set(point.x-wheel.x,point.y-wheel.y,point.z-wheel.z);
       const axial=offset.dot(axis);
       radial.copy(offset).addScaledVector(axis,-axial);
       const r=radial.length(),qAxial=Math.abs(axial)-shape.y,qRadial=r-shape.x;
       const distance=Math.hypot(Math.max(0,qAxial),Math.max(0,qRadial))+Math.min(0,Math.max(qAxial,qRadial));
       if(distance<.23 && distance>-.4){
         radial.multiplyScalar(1/Math.max(r,.001));
         if(qAxial>0 && qRadial>0)normal.copy(axis).multiplyScalar(Math.sign(axial)*qAxial).addScaledVector(radial,qRadial).normalize();
         else normal.copy(qAxial>qRadial?axis:radial).multiplyScalar(qAxial>qRadial?Math.sign(axial)||1:1);
         const inward=velocity.dot(normal);
         if(inward<0)velocity.addScaledVector(normal,-inward*(1-T.MathUtils.smoothstep(distance,.025,.23)));
         // Rolling about +X carries the upstream tread down and the top
         // forward. Only the tangential component acts on nearby air.
         const entrain=.18*spin[i]*Math.exp(-Math.max(0,distance)/.065);
         velocity.addScaledVector(normal.crossVectors(axis,radial),entrain);
         if(point.y<wheel.y-.16)velocity.y=Math.max(0,velocity.y);
       }
       // Smooth pressure gradient on the incoming face. Both escape
       // directions are available, including the space over the crown.
       const dz=point.z-wheel.z;
       if(dz>0 && dz<1.35){
         const lateral=axial-axis.z*dz, height=point.y-wheel.y;
         const across=lateral/(shape.y+.095),above=height/shape.x;
         const pressure=Math.exp(-((dz-.42)**2)/.215-across*across-.85*above*above);
         velocity.x+=.46*pressure*Math.tanh(5*across);
         velocity.y+=.56*pressure*T.MathUtils.smoothstep(above,.08,.85);
       }
     }
     if(grid && z<1.45 && z> -1.48 && Math.abs(x)>.22 && y<.8){
       // Follow the local surface slope only in the near field. Relax
       // attachment on the receding ramp where the flow can separate.
       const surface=grid.shoulder(point);
       const gap=Math.abs(x)-surface;
       const weight=Math.exp(-Math.max(0,gap)/.20)*T.MathUtils.smoothstep(surface,.19,.42)
         *T.MathUtils.smoothstep(1.45-z,0,.6)*T.MathUtils.smoothstep(z,-1.48,-.95);
       const slope=grid.slope(point);
       const pressure=T.MathUtils.clamp((.049-gap)*1.9,0,.32);
       velocity.x+=side*weight*(pressure+T.MathUtils.clamp(slope,-.26,.40)*.82);
       const ramp=Math.exp(-(((z+.47)/.57)**2)-(((Math.abs(x)-.68)/.21)**2)-(((y-.42)/.26)**2));
       velocity.x-=side*.17*ramp;
       velocity.y-=.12*ramp;
       mixing+=weight*Math.max(0,-slope);
     }
     // Query boundary direction without moving the integration sample.
     boundaryPoint.copy(point);boundary.repel(boundaryPoint,velocity);
     return velocity;
   }
   // Preserve downstream station while projecting out of the wheel/road wedge.
   function project(point:T.Vector3,body=true){
     const station=point.z;
     point.y=Math.max(.025,point.y);
     for(let pass=0;pass<2;pass++){
       for(let i=0;i<4;i++){
         const wheel=poses[i],axis=axes[i],shape=shapes[i];
         const dz=point.z-wheel.z,dy=point.y-wheel.y;
         const radius=shape.x+.071;
         if(Math.abs(dz)>radius+shape.y*Math.abs(axis.z)+.18 || Math.abs(dy)>radius)continue;
         const axial=(point.x-wheel.x)*axis.x+axis.y*dy+axis.z*dz;
         const sideRoom=shape.y+.071-Math.abs(axial);
         if(sideRoom<=0)continue;
         const along=dz-axis.z*axial;
         const topRoom=Math.sqrt(Math.max(0,radius*radius-along*along))-dy;
         const reach=Math.sqrt(Math.max(0,radius*radius-dy*dy));
         const weight=1-T.MathUtils.smoothstep(Math.abs(along),reach,reach+.18);
         // Nearest accessible face at this station. No inlet-based route.
         if(dy>0 && topRoom<sideRoom)point.y+=Math.max(0,topRoom)*weight;
         else point.x+=(Math.sign(axial)||1)*sideRoom*weight/axis.x;
       }
       if(body&&pass===0){projectionVelocity.set(0,0,0);boundary.repel(point,projectionVelocity);}
       point.z=station;point.y=Math.max(.025,point.y);
     }
   }
   let index=0,probe=0;
   for(const [x,y,inlet] of seeds){
     const underfloor=y<.1,seedPhase=probe++*2.399;
     const step=(inlet+4.55)/steps;
     let variance=.005,concentration=1;
     if(underfloor){
       // A separate channel field: external tyre/body exclusion must never push
       // Venturi flow outside the floor. Sample the actual underside silhouette.
       for(let i=0;i<=steps;i++){
         const z=inlet-i*step;
         const diffuser=T.MathUtils.smoothstep(-z,1.4,2.7);
         const wake=T.MathUtils.smoothstep(-z,2.8,4.55);
         channelPoint.set(x,.04,z).applyMatrix4(toChassis);
         const row=Math.max(0,Math.min(159,Math.floor((channelPoint.z+3)/6*160)));
         const side=x<0?-1:1,edge=floorWidth(channelPoint.z,side);
         const shoulder=1-(z>0 ? .245 : .20)*Math.exp(-(((Math.abs(z)-1.69)/.49)**2));
         const width=Math.max(.15,Math.min(.70,edge))*shoulder;
         // Pressure imbalance displaces confined flow gradually. Bounded normalized
         // coordinates keep the plume on its side of the plank even at large yaw.
         const age=inlet-z,localIncidence=incident+rotation*z;
         const entry=T.MathUtils.smootherstep(age,0,2.2);
         const wander=.024*Math.sin(z*1.15+seedPhase-phase)*turbulence;
         const fraction=T.MathUtils.clamp(Math.abs(x)/.85-side*localIncidence*.85*entry+wander,.10,.94);
         const channelX=side*(.14+fraction*Math.max(0,width-.14));
         const enter=T.MathUtils.smootherstep(inlet-z,.4,1.5);
         channelPoint.x=T.MathUtils.lerp(x,channelX,enter);
         const col=Math.max(0,Math.min(63,Math.floor((channelPoint.x+1.2)/2.4*64)));
         const base=4*(row*64+col),bottom=clearance?.[base],top=clearance?.[base+1];
         let ceiling=road+T.MathUtils.lerp(frontGap,rearGap,T.MathUtils.smoothstep(-z,-frontStation,-rearStation))+.12*diffuser;
         if(bottom!==undefined && top!==undefined && bottom<=top){channelPoint.y=bottom-.006;ceiling=Math.min(ceiling,channelPoint.applyMatrix4(fromChassis).y);}
         else channelPoint.applyMatrix4(fromChassis);
         const gap=Math.max(.002,ceiling-road);
         const margin=Math.min(.011,gap*.32);
         p.set(channelPoint.x,road+margin+(gap-margin)*(.38+.12*Math.sin(seedPhase)+.20*diffuser+.035*turbulence*Math.sin(z*1.3+seedPhase-phase)),z);
         // Release the last confined cross-section into the wake. Keep
         // individual exit positions, advect with yaw and entrain upward.
         if(z< -2.7 && i>0){
           const last=path[i-1],depth=-2.7-z;
           const fraction=T.MathUtils.clamp((Math.abs(last.x)-.14)/.55,0,1);
           const entrain=1-Math.exp(-depth*4);
           const roll=turbulence*Math.sin(depth*3.1+seedPhase-phase);
           const lateral=side*(.035+.19*fraction+.055*roll)-localIncidence;
           const lift=(.10+.20*(1-fraction)+.064*roll)*(1-.24*opening);
           p.x=last.x+step*lateral*entrain;
           p.y=last.y+step*lift*entrain;
         }
         const load=T.MathUtils.clamp((aero.frontFloor+aero.rearFloor)*.5,.25,1.5);
         const imbalance=T.MathUtils.clamp(1-side*localIncidence*1.8,.65,1.35);
         diffusion[i]=.06+.22*diffuser+1.1*wake;
         path[i].copy(p);speeds[i]=1+.65*load*imbalance*Math.exp(-(((z+.2)/1.3)**2))+.18*diffuser-.35*wake;
       }
     }

     // Trace the free stream back from the front axle to the inlet.
     // This keeps smoke sampling balanced when the car turns under the air.
     const axle=poses[0].z;
     const drift=(inlet-axle)*(incident+.5*rotation*(inlet+axle));
     p.set(x+.85*drift,y,inlet);
     previousVelocity.set(-incident-rotation*inlet,0,-1).normalize();
     if(!underfloor)for(let i=0;i<=steps;i++){
       project(p);path[i].copy(p);field(p);
       diffusion[i]=mixing;
       speeds[i]=axialRatio*velocity.length();
       mid.copy(p).addScaledVector(velocity,step*.5);field(mid);
       velocity.normalize();
       velocity.lerp(previousVelocity,.42).normalize();
       const angle=previousVelocity.angleTo(velocity),limit=step*3.1;
       if(angle>limit)velocity.lerp(previousVelocity,1-limit/angle).normalize();
       previousVelocity.copy(velocity);
       const dz=Math.max(.25,-velocity.z);
       p.addScaledVector(velocity,step/dz);p.z=inlet-(i+1)*step;
     }
     // Relax around the tyres before the final smooth pass. Re-project in
     // stages so the crown/side transition does not pin a single vertex.
     const outwash=Math.abs(x)>=.8 && !underfloor;
     if(!underfloor)for(let pass=0;pass<12;pass++){
       for(let i=1;i<steps;i++){
         const stride=i>1 && i<steps-1 && pass%3!==0?2:1;
         smooth[i].copy(path[i-stride]).addScaledVector(path[i],2).add(path[i+stride]).multiplyScalar(.25);
         if(pass%4===3)project(smooth[i],pass===7);
       }
       for(let i=1;i<steps;i++)path[i].copy(smooth[i]);
     }
     for(let i=0;i<=steps;i++){
       let x=0,y=0,ratio=0;
       for(let k=0;k<kernel.length;k++){
         const station=Math.max(0,Math.min(steps,i+k-radius)),sample=path[station];
         ratio+=kernel[k]*speeds[station];
         x+=kernel[k]*sample.x;y+=kernel[k]*sample.y;
       }
       smooth[i].set(x,y,path[i].z);
       // Travel is time of flight expressed in free-stream metres. Use the
       // actual smoothed arc, including both wheel detours and diffuser lift.
       ratios[i]=Math.max(.25,ratio);
       travel[i]=i===0?0:travel[i-1]+smooth[i].distanceTo(smooth[i-1])*.5*(1/ratios[i]+1/ratios[i-1]);
     }
     for(let i=0;i<=steps;i++){
       path[i].copy(smooth[i]);
       let width=underfloor
         ? (.078+.028*(.5+.5*Math.sin(seedPhase))+.038*T.MathUtils.smoothstep(i/steps,.2,1))*(1+.10*Math.sin(travel[i]*1.2+seedPhase-phase))
         : (outwash ? .131 : .092)+.013*Math.sin(seedPhase)+.086*T.MathUtils.smoothstep(-path[i].z,1.55,4.4);
       if(underfloor && path[i].z<2.25 && path[i].z> -2.7){
         channelPoint.copy(path[i]).applyMatrix4(toChassis);
         const row=Math.max(0,Math.min(159,Math.floor((channelPoint.z+3)/6*160)));
         const lo=clearance?clearance[row*64*4+2]:-.7,hi=clearance?clearance[row*64*4+3]:.7;
         const room=Math.min(channelPoint.x-lo,hi-channelPoint.x,Math.abs(channelPoint.x)-.14);
         width=Math.min(width,Math.max(.008,room-.012));
       }
       // Advect a Gaussian smoke cross-section. Eddy mixing increases
       // variance and dilutes tracer mass along the actual transit time.
       const ds=i===0?0:travel[i]-travel[i-1];
       const eddy=diffusion[i]+T.MathUtils.smoothstep(-path[i].z,2.1,3.7);
       variance+=ds*(.00052+.0055*eddy);
       concentration*=Math.exp(-ds*(.028+.26*eddy));
       if(!underfloor || path[i].z< -2.7)width*=Math.min(1.72,Math.sqrt(variance/.005));
       densities[i]=concentration*Math.sqrt(.005/variance);
       widths[i]=width;
     }
     // Begin contracting before a restriction, then expand gradually. The
     // triangular filter rounds the joins within the 12 mm floor margin.
     const rate=step*.14;
     for(let i=1;i<=steps;i++)widths[i]=Math.min(widths[i],widths[i-1]+rate);
     for(let i=steps-1;i>=0;i--)widths[i]=Math.min(widths[i],widths[i+1]+rate);
     for(let i=0;i<=steps;i++){
       let width=0;
       for(let k=-4;k<=4;k++)width+=(5-Math.abs(k))*widths[Math.max(0,Math.min(steps,i+k))]/25;
       tangent.copy(path[Math.min(steps,i+1)]).sub(path[Math.max(0,i-1)]).normalize();
       if(i===0)frame.reset(tangent);else frame.advance(tangent);
       // Rotate the transported basis onto the constant-Z section. Both
       // edges always advance downstream, even on the inside of a bend.
       const n=frame.normal,tilt=n.z/(1-tangent.z);
       const nx=n.x+tilt*tangent.x,ny=n.y+tilt*tangent.y;
       const height=Math.max(.001,path[i].y-(underfloor?road+.001:.011));
       const vertical=width*height/Math.sqrt(height*height+width*width);
       for(let j=0;j<ribbonVertices;j++){
         buffers.density[index]=densities[i];
         const f=index*4;
         buffers.frames[f]=(j<2?nx:ny)*width;
         buffers.frames[f+1]=(j<2?ny:-nx)*vertical;
         buffers.frames[f+2]=0;
         buffers.frames[f+3]=width;
         const k=index*3;buffers.transit[index]=travel[i];buffers.ratios[index]=ratios[i];
         path[i].toArray(buffers.positions,k);tangent.toArray(buffers.directions,k);index++;
       }
     }
   }
   // Normalize overlapping smoke samples in physical cross-sections.
   // Nearby tubes sample the same plume and should not add full opacity.
   const stride=(steps+1)*ribbonVertices;
   const {positions,density}=buffers;
   for(let i=0;i<=steps;i++){
     overlap.fill(1);
     const start=i*ribbonVertices;
     for(let a=0;a<seeds.length;a++){
       const k=3*(start+a*stride);
       for(let b=0;b<a;b++){
         const l=3*(start+b*stride);
         const dx=positions[k]-positions[l];
         if(Math.abs(dx)>.16)continue;
         const dy=positions[k+1]-positions[l+1];
         const weight=1-dx*dx/.0256-dy*dy/.04;
         if(weight>0){overlap[a]+=weight*weight;overlap[b]+=weight*weight;}
       }
     }
     for(let a=0;a<seeds.length;a++){
       const k=start+a*stride;
       density.fill(density[k]/Math.sqrt(overlap[a]),k,k+ribbonVertices);
     }
   }
   return buffers;
 };
}
