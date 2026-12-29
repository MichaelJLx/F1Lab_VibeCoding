import type {Vector3} from 'three';
import type {CircuitData} from './CircuitData';

// Periodic cubic B-spline interpolation. Solving the cyclic tridiagonal
// system once gives continuous tangents and curvature even across s = 0.
export class RoadSpline{
 private readonly controls:Float64Array;
 private readonly scale:number;

 constructor({nodes,geometryLength}:CircuitData){
   const n=nodes.length;
   this.scale=n/geometryLength;
   const points=new Float64Array(n*3);
   for(let i=0;i<n;i++){
     points[3*i]=nodes[i].x;
     points[3*i+1]=nodes[i].y;
     points[3*i+2]=nodes[i].z;
   }
   // C[i-1] + 4 C[i] + C[i+1] = 6 P[i]. Each Jacobi pass at
   // least halves the maximum residual. No dense solve or per-frame fit.
   let current=points.slice(),next=new Float64Array(n*3);
   for(let pass=0;pass<32;pass++){
     for(let i=0;i<current.length;i++){
       const a=i>=3?i-3:i+current.length-3;
       const b=i+3<current.length?i+3:i+3-current.length;
       next[i]=(6*points[i]-current[a]-current[b])*.25;
     }
     const swap=next;next=current;current=swap;
   }
   this.controls=current;
 }

 // The caller wraps the station into [0, length). No per-sample allocation.
 sample(station:number,target:Vector3){
   const p=this.controls,n=p.length;
   const t=station*this.scale,i=Math.floor(t),u=t-i,v=1-u;
   const b=(i*3)%n,a=b===0?n-3:b-3,c=b+3===n?0:b+3,d=c+3===n?0:c+3;
   const w0=v*v*v/6,w1=(4-6*u*u+3*u*u*u)/6,w3=u*u*u/6,w2=1-w0-w1-w3;
   return target.set(
     w0*p[a]+w1*p[b]+w2*p[c]+w3*p[d],
     w0*p[a+1]+w1*p[b+1]+w2*p[c+1]+w3*p[d+1],
     w0*p[a+2]+w1*p[b+2]+w2*p[c+2]+w3*p[d+2]);
 }
}
