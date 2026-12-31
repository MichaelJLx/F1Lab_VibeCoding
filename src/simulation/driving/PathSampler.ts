import {CatmullRomCurve3, Vector3} from 'three';

// Preserve double precision across both worker boundaries without cloning
// a nested JS array per control point.
export function packPath(curve: CatmullRomCurve3) {
  const values = new Float64Array(curve.points.length * 3);
  curve.points.forEach((point,i) => point.toArray(values, 3*i));
  return values;
}

export function unpackPath(values: Float64Array) {
  const points = Array.from({length: values.length / 3}, (_,i) => new Vector3().fromArray(values, 3*i));
  return new CatmullRomCurve3(points, true);
}

/** The active lap has immutable control points. Cache only the current
 * curve's cubic coefficients. Keep the same centripetal parameterisation
 * and operation order as Three.js, including repeated points at a join. */
export class PathSampler {
  private curve?: CatmullRomCurve3;
  private coefficients = new Float64Array(0);
  private ready = new Uint8Array(0);
  sample(curve: CatmullRomCurve3, t: number, out = new Vector3()) {
    const points = curve.points, n = points.length;
    if (!curve.closed || curve.curveType !== 'centripetal' || t<0 || t>1) return curve.getPoint(t,out);
    if (curve!==this.curve) {
      this.curve=curve;
      if(this.ready.length<n) {
        this.ready=new Uint8Array(n);
        this.coefficients=new Float64Array(n*12);
      } else this.ready.fill(0);
    }
    const at=n*t, segment=Math.floor(at), i=segment%n, base=i*12;
    if(!this.ready[i]){
      this.prepare(base,points[(i+n-1)%n],points[i],points[(i+1)%n],points[(i+2)%n]);
      this.ready[i]=1;
    }
    const v=this.coefficients, u=at-segment, u2=u*u, u3=u2*u;
    return out.set(
      v[base]+v[base+1]*u+v[base+2]*u2+v[base+3]*u3,
      v[base+4]+v[base+5]*u+v[base+6]*u2+v[base+7]*u3,
      v[base+8]+v[base+9]*u+v[base+10]*u2+v[base+11]*u3
    );
  }
  private prepare(index:number,a:Vector3,b:Vector3,c:Vector3,d:Vector3){
    let left=a.distanceToSquared(b)**.25, mid=b.distanceToSquared(c)**.25, right=c.distanceToSquared(d)**.25;
    if(mid<1e-4)mid=1;
    if(left<1e-4)left=mid;
    if(right<1e-4)right=mid;
    const values=this.coefficients;
    for(const axis of ['x','y','z'] as const){
      const p=a[axis],q=b[axis],r=c[axis],s=d[axis];
      const from=((q-p)/left-(r-p)/(left+mid)+(r-q)/mid)*mid;
      const to=((r-q)/mid-(s-q)/(mid+right)+(s-r)/right)*mid;
      values[index++]=q;
      values[index++]=from;
      values[index++]=-3*q+3*r-2*from-to;
      values[index++]=2*q-2*r+from+to;
    }
  }
}
