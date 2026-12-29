import {existsSync,readFileSync} from 'node:fs';
import assert from 'node:assert/strict';
import test from 'node:test';
import * as T from 'three';
import catalog from '../../src/tracks/generated/circuit-summaries.json';
import {circuitData} from '../../src/tracks/CircuitRegistry';
import {validateCircuit} from '../../src/tracks/CircuitSchema';
import {CircuitTrack} from '../../src/tracks/CircuitTrack';
import {boardLocations} from '../../src/tracks/BrakingBoards';
import {TrackSurface} from '../../src/tracks/TrackSurface';
import {TrackBarriers} from '../../src/tracks/TrackBarriers';
import {CircuitSession} from '../../src/app/CircuitSession';
import {RacingLine} from '../../src/simulation/driving/RacingLine';
import {mapGeometry} from '../../src/ui/hud/TrackMapLayout';
import {TelemetryStore,controlKey,idleSnapshot} from '../../src/ui/telemetry/TelemetryStore';

test('all 24 circuits share a valid schema, closed road and complete map labels',()=>{
 assert.equal(catalog.length,24);
 for(const c of catalog){const d=circuitData(c.id);validateCircuit(d);const track=new CircuitTrack(d,false);
 try{
  assert.equal(track.profile.turns.length,c.turns);
  assert.ok(track.point(0).distanceTo(track.point(track.length))<1e-8);
  for(let i=0;i<16;i++)assert.ok(Number.isFinite(track.getSurfaceHeightAt(track.point(track.length*i/16))),c.id);
  assert.ok(Number.isFinite(track.getSurfaceHeightAt(track.pit.point(d.pit.box.station))),`${c.id} pit box`);
  const length=d.nodes.reduce((total,a,i)=>{
    const b=d.nodes[(i+1)%d.nodes.length];
    return total+Math.hypot(a.x-b.x,a.y-b.y,a.z-b.z);
  },0);
  assert.ok(Math.abs(length-d.officialLength)<.01,c.id+' metre scale');
  for(let s=0;s<track.length;s++){
    const change=Math.abs(track.curvature(s-.5,1)-track.curvature(s+.5,1));
    assert.ok(change<.014,c.id+' curvature spike at '+s);
    const forward=track.point(s+1).sub(track.point(s));
    for(const side of [-1,1]){
      const outer=(t:number)=>track.point(t,side*(track.width(t,side)+track.curbWidth(t,side)));
      assert.ok(forward.dot(outer(s+1).sub(outer(s)))>0,c.id+' folded edge at '+s);
    }
  }
  for(const side of [-1,1]){
    const {sections}=side>0?d.trackside.left:d.trackside.right;
    assert.deepEqual(sections[0].slice(1),sections.at(-1)!.slice(1));
    for(let i=0;i<d.nodes.length;i++){
      const {s}=d.nodes[i];
      const [,wall,apron,turf,bed,outer,sand,strip,stripEnd]=sections[i];
      assert.ok(apron<=turf&&turf<=bed&&bed<=outer&&outer<=sand&&sand<=wall,c.id+' crossed runoff layers at '+s);
      if(strip!==undefined)assert.ok(stripEnd!==undefined&&strip<=stripEnd&&stripEnd<=apron,c.id+' misplaced gravel strip at '+s);
      const lip=track.width(s,side)+track.curbWidth(s,side);
      assert.ok((strip??apron)>=lip-.011,c.id+' runoff inside kerb at '+s);
      assert.ok(wall>=lip+.5,c.id+' wall inside kerb clearance at '+s);
      assert.ok(Math.abs(wall-sections[i+1][1])<6,c.id+' discontinuous guard at '+s);
    }
    const bands=d.kerbs.filter(b=>b.side===side).sort((a,b)=>a.start-b.start);
    for(let i=1;i<bands.length;i++){
      assert.ok(bands[i].start-bands[i-1].end>24.5,c.id+' fragmented kerb at '+bands[i].start);
    }
  }
  const controls=JSON.parse(readFileSync('circuits/'+c.file.replace('circuit.json','sources/layout/road-control.json'),'utf8'));
  assert.ok(controls.straights.length>0,c.id);
  for(const [start,end] of controls.straights){
    // Leave three spline knots for the turn-in at either end. A straight
    // across the timing line must have a single bearing, even with a grade.
    const a=track.point(start+15),b=track.point(end-15);
    const normal=new T.Vector3(b.z-a.z,0,a.x-b.x).normalize();
    for(let station=start+15;station<end-15;station+=2.5){
      const error=Math.abs(track.point(station).sub(a).dot(normal));
      assert.ok(error<.02,c.id+' straight at '+station+' bends by '+error+' m');
      for(const side of [-1,1]){
        const width=track.width(station,side);
        const edge=Math.abs(track.roadEdge(station,side).sub(a).dot(normal));
        assert.ok(Math.abs(edge-width)<.02,c.id+' road edge at '+station+' offset by '+(edge-width)+' m');
      }
    }
  }
  // Midpoints of former gaps in long sweeps, including the opposite side of a pit opening.
  for(const [name,s,side] of [['barcelona',1200,-1],['austin',1500,-1],['shanghai',579,-1],['spa',6642,1]] as const){
    if(c.file===name+'/circuit.json')assert.ok(track.curbWidth(s,side)>0,name+' broken sweep');
  }
  for(const {station,side} of controls.pitOpenings??[]){
    assert.equal(track.curbWidth(station,side),0,c.id+' blocked pit opening');
  }
  for(const {start,end,side} of d.kerbs){
    const s=(start+end)/2;
    const p=track.roadEdge(s,side);
    const out=p.clone().sub(track.roadEdge(s,-side)).normalize();
    p.addScaledVector(out,track.curbWidth(s,side)*.5);
    assert.ok(track.curbRise(s,p)>0,c.id+' wheel contact');
    assert.equal(track.surface.query(p)?.material,'kerb',c.id+' kerb '+s);
  }
  // The road and the pit can overlap in plan at a tunnel, not on a flat merge.
  for(const {start,end,side} of d.kerbs){
    for(let s=start+.2;s<end;s+=.5){
      const edge=track.roadEdge(s,side);
      const out=edge.clone().sub(track.roadEdge(s,-side)).normalize();
      for(const fraction of [.1,.5,.99]){
        const p=edge.clone().addScaledVector(out,fraction*track.curbWidth(s,side));
        if(fraction===.5)assert.ok(track.curbRise(s,p)>0,c.id+' missing kerb contact at '+s);
        const hit=track.surface.query(p,false);
        if(hit?.material==='pit')assert.ok(Math.abs(p.y-hit.height)>3,c.id+' kerb crosses pit at '+s);
      }
    }
  }
  if(d.trackside.pitTunnel){
    const [start,end]=d.trackside.pitTunnel;
    let crossing=false;
    for(let s=start;s<=end;s++){
      const p=track.pit.point(s),upper=p.clone();
      upper.y+=6;
      const hit=track.surface.query(upper,false);
      if(hit?.material==='asphalt'){
        assert.ok(hit.height-p.y>5,c.id+' tunnel clearance');crossing=true;
      }
    }
    assert.ok(crossing,c.id+' missing upper deck');
  }
  const divider=track.pit.dividerSegments(),nearest=new T.Vector3();
  const boards=boardLocations(track);
  assert.equal(boards.filter(b=>b.kind==='corner').length,c.turns);
  assert.equal(boards.filter(b=>b.kind==='brake').length,d.driving.brakeApproaches.length*3);
  assert.equal(boards.filter(b=>b.kind==='pit').length,2);
  let transitions=0;
  for(let s=0;s<track.length;s++)if(track.aeroZone(s)!==track.aeroZone(s-1))transitions++;
  assert.equal(boards.filter(b=>b.kind==='aero').length,transitions);
  for(const {base,edge,width,forward,label,station,kind} of boards){
    const ahead=kind==='pit'?track.pit.point(station+1):track.point(station+1);
    const behind=kind==='pit'?track.pit.point(station-1):track.point(station-1);
    assert.ok(forward.dot(ahead.sub(behind).setY(0).normalize())>.99,c.id+' board heading');
    if(kind==='aero')assert.notEqual(track.aeroZone(station-.001),track.aeroZone(station+.001));
    if(kind==='corner')assert.ok(Math.abs(station-d.driving.turns[Number(label.slice(1))-1])<1e-6);
    assert.equal(base.y,edge.y);
    for(const run of divider)assert.ok(run.closestPointToPoint(base,true,nearest).distanceTo(base)>width/2+.55,c.id+' pit divider');
    const side=new T.Vector3(forward.z,0,-forward.x);
    for(const x of [-.5,0,.5]){
      const y=track.getSurfaceHeightAt(base.clone().addScaledVector(side,x*width));
      assert.ok(y===undefined||Math.abs(y-base.y)>1.6,`${c.id} ${label} blocks road`);
    }
  }
  const labels=mapGeometry(track).keyTurns;assert.equal(labels.length,c.turns);
  for(const {label} of labels)assert.ok(label[0]>=0&&label[0]<=300&&label[1]>=0&&label[1]<=220);
  for(let i=0;i<labels.length;i++)for(let j=i+1;j<labels.length;j++)assert.ok(Math.abs(labels[i].label[0]-labels[j].label[0])>=((i<9?7:12)+(j<9?7:12))/2+3||Math.abs(labels[i].label[1]-labels[j].label[1])>=10,`${c.id} labels ${i+1}/${j+1}`);
 }finally{track.dispose();}}
});
test('all pit junctions, wheel paths and divider footprints stay connected and clear',()=>{
 const v=new T.Vector3(),side=new T.Vector3();
 for(const {id} of catalog){
   const track=new CircuitTrack(circuitData(id),false),pit=track.pit;
   try{
     if(track.layout.pit.approach.kind==='junction'){
       for(const s of [pit.entry,pit.exit]){
         assert.ok(pit.point(s).distanceTo(track.point(s))<.005,id+' junction at '+s);
         const forward=pit.point(s+1).sub(pit.point(s-1)).normalize();
         assert.ok(forward.dot(track.point(s+1).sub(track.point(s-1)).normalize())>.99,id+' tangent at '+s);
       }
     }
     // Sampling only integer stations misses holes between successive cross-sections.
     for(let s=pit.entry;s<=pit.exit;s+=.25){
       const center=pit.point(s),f=pit.point(s+.5).sub(pit.point(s-.5));
       side.set(f.z,0,-f.x).normalize();
       for(const x of [-1,-.78,0,.78,1]){
         const y=track.getSurfaceHeightAt(v.copy(center).addScaledVector(side,x),false);
         assert.ok(y!==undefined && Math.abs(y-center.y)<.05,id+' unsupported pit lane at '+s);
       }
     }
     const b=track.pitVertices;
     for(let i=0;i<b.length;i+=9){
       const area=(b[i+3]-b[i])*(b[i+8]-b[i+2])-(b[i+5]-b[i+2])*(b[i+6]-b[i]);
       assert.ok(Math.abs(area)>=1e-8 && area>-.001,id+' collapsed or folded pit face');
     }
     for(const run of pit.dividerSegments()){
       const f=run.delta(v);
       side.set(f.z,0,-f.x).normalize();
       for(let i=0;i<=10;i++)for(const x of [-.15,0,.15]){
         run.at(i/10,v).addScaledVector(side,x);
         const y=track.getSurfaceHeightAt(v);
         assert.ok(y===undefined || Math.abs(y-v.y)>2,id+' divider on road');
       }
     }
   }finally{track.dispose();}
 }
});

test('all 24 circuits draw out, flying and return lines without connecting the pit box across the lap seam',()=>{
 const a=new T.Vector3(),b=new T.Vector3();
 for(const {id} of catalog){
   const session=new CircuitSession(circuitData(id),undefined,false);
   const {line,cruise,track}=session;
   try{
     const mesh=line.mesh.geometry,buffer=mesh.getAttribute('position');
     for(const lap of [1,2,3]){
       if(lap!==1){cruise.lap=lap;cruise.buildSpeedPlan();cruise.showPlan();}
       assert.equal(mesh.getAttribute('position'),buffer);
       assert.ok(buffer.count>track.length && mesh.getAttribute('color').array.every(Number.isFinite),id+' empty line');
       const stations=mesh.getAttribute('station');
       for(let i=0;i<buffer.count;i+=2){
         a.fromBufferAttribute(buffer,i);b.fromBufferAttribute(buffer,i+1);
         const point=cruise.point(stations.getX(i));
         a.lerp(b,.5);
         assert.ok(Math.hypot(point.x-a.x,point.z-a.z)<.001,id+' line off path');
       }
       const index=mesh.getIndex()!;
       for(let i=0;i<index.count;i+=3){
         a.fromBufferAttribute(buffer,index.getX(i));b.fromBufferAttribute(buffer,index.getX(i+2));
         assert.ok(a.distanceTo(b)<3,id+' line crosses lap seam');
       }
     }
   }finally{session.dispose();}
 }
});

test('surface queries distinguish overpasses, kerbs and material without per-query allocation',()=>{
 const surface=new TrackSurface(),p=new T.Vector3(.2,0,.2);
 for(const y of [0,5])surface.addFace(new T.Vector3(0,y,0),new T.Vector3(1,y,0),new T.Vector3(0,y,1));
 const hit=surface.query(p)!;assert.equal(hit.height,0);assert.equal(hit.normal.y,1);
 p.y=4.9;assert.equal(surface.query(p),hit);assert.equal(hit.height,5);
 surface.addFace(new T.Vector3(0,5.1,0),new T.Vector3(1,5.1,0),new T.Vector3(0,5.1,1),'kerb');p.y=5.1;
 assert.equal(surface.query(p)?.material,'kerb');assert.equal(surface.heightAt(p,false),5);
 surface.clear();assert.equal(surface.query(p),undefined);
});
test('wall boxes follow yaw, end caps and height while foam boards yield once',()=>{
 const barriers=new TrackBarriers(),q=new T.Quaternion(),car=new T.Vector3();
 const a=new T.Vector3(1.4,0,-3),b=new T.Vector3(1.4,0,3);
 barriers.add(a,b,.14,1);
 assert.equal(barriers.touches(car,q),false);
 q.setFromAxisAngle(new T.Vector3(0,1,0),Math.PI/2);
 assert.equal(barriers.touches(car,q),true);
 assert.equal(barriers.touches(car.set(0,0,4.1),q),false);
 assert.equal(barriers.touches(car.set(0,5,0),q),false);
 barriers.clear();
 const state:boolean[]=[];
 barriers.add(a,b,.14,1,v=>state.push(v));
 for(let i=0;i<2;i++)assert.equal(barriers.touches(car.set(0,0,0),q),false);
 barriers.restoreMarkers();
 assert.deepEqual(state,[false,true]);
});
test('hidden lines defer rendering; revealing them uses the latest route and colour',()=>{
 const track=new CircuitTrack(circuitData(catalog[0].id),false),line=new RacingLine(track),workerLine=new RacingLine(track,false);let samples=0;
 const route=(s:number)=>{samples++;return track.point(s);};
 line.setVisible(false);line.update(route);line.shade(()=>3);
 workerLine.update(route);workerLine.shade(()=>3);assert.equal(samples,0);
 assert.equal(workerLine.mesh.geometry.getAttribute('position'),undefined);
 line.setVisible(true);assert.ok(samples>0);assert.ok(line.mesh.geometry.getAttribute('color').count>0);assert.equal(line.group.children.length,1);
 line.dispose();workerLine.dispose();track.dispose();
});
test('telemetry numbers update subscribers without changing the controls key',()=>{
 const store=new TelemetryStore();let calls=0;const off=store.subscribe(()=>calls++);
 const moving={...idleSnapshot,speed:100,elapsed:2,distance:100};store.publish(moving);
 assert.equal(store.get(),moving);assert.equal(calls,1);assert.equal(controlKey(idleSnapshot),controlKey(moving));
 assert.notEqual(controlKey(moving),controlKey({...moving,phase:'timed'}));off();store.publish(idleSnapshot);assert.equal(calls,1);
});
test('session disposal terminates its planner and releases shared resources once',()=>{
 const session=new CircuitSession(circuitData(catalog[0].id),undefined,false);let terminated=0,disposed=0;
 session.cruise.planWorker={terminate(){terminated++;}} as unknown as Worker;
 session.track.road.geometry.addEventListener('dispose',()=>disposed++);
 session.dispose();session.dispose();assert.equal(terminated,1);assert.equal(disposed,1);
 assert.equal(session.track.getSurfaceHeightAt(new T.Vector3()),undefined);
});

test('circuit registration, lazy loading and local sources resolve in the unified layout',async()=>{
 const registry=JSON.parse(readFileSync('circuits/catalog.json','utf8')) as {id:string,directory:string}[];
 assert.deepEqual(registry.map(row=>row.id),catalog.map(row=>row.id));
 const {loadCircuit}=await import('../../src/tracks/CircuitLoader');
 for(const row of registry){
  const file=`circuits/${row.directory}/circuit.json`;
  const source=JSON.parse(readFileSync(file,'utf8'));
  const loaded=await loadCircuit(row.id);
  assert.deepEqual(loaded,source);
  for(const reference of source.sources ?? []){
   if(!/^https?:/.test(reference))assert.ok(existsSync(reference),`${row.id}: ${reference}`);
  }
 }
 await assert.rejects(async()=>loadCircuit('unknown-circuit'),/Unknown circuit/);
});

test('event updates remain on the specified side and do not erase the outer runoff',()=>{
 function section(id:string,turn:number,key:'left'|'right'){
   const d=circuitData(id),s=d.driving.turns[turn-1]+40;
   return d.trackside[key].sections[Math.round(s*d.nodes.length/d.geometryLength)];
 }
 for(const turn of [9,10]){
   const [,,apron,grass,gravel,,,start,end]=section('at-1969',turn,'left');
   assert.ok(start!==undefined&&end!==undefined);
   assert.equal(end-start,2.5);
   assert.ok(apron>end&&gravel>grass,'escape lane and outer gravel bed');
   assert.equal(section('at-1969',turn,'right')[7],undefined);
 }
 for(const turn of [6,10]){
   const [,,apron,turf,bed]=section('au-1953',turn,'left');
   assert.ok(turf>apron&&bed===turf);
 }
 for(const turn of [6,10,14,16]){
   const [,,,,,,,start,end]=section('qa-2004',turn,turn<14?'right':'left');
   assert.ok(start!==undefined&&end!==undefined&&end>start);
 }
 for(const c of catalog){
   const {trackside}=circuitData(c.id);
   if(trackside.ground==='street')for(const side of [trackside.left,trackside.right]){
     for(const [,,,turf,gravel,,,strip] of side.sections){
       assert.equal(gravel,turf,c.id+' false gravel trap');
       assert.equal(strip,undefined);
     }
   }
 }
});

test('pit speed lines, garage sides and protection match the 24 archived profiles',()=>{
 const registry=JSON.parse(readFileSync('circuits/catalog.json','utf8'));
 const nearest=new T.Vector3();
 for(const {directory,id} of registry){
   const folder='circuits/'+directory+'/sources/pit-lane/';
   const profile=JSON.parse(readFileSync(folder+'pit-profile.json','utf8'));
   const index=JSON.parse(readFileSync(folder+'fia-pit-index.json','utf8'));
   const drawing=index.pages.find((p:{sourceFile:string;page:number})=>p.sourceFile===profile.drawing && p.page===profile.page);
   assert.ok(drawing && existsSync(folder+profile.drawing),directory);
   const track=new CircuitTrack(circuitData(id),false),pit=track.pit;
   try{
     const {garage}=track.layout.trackside,{box}=track.layout.pit;
     assert.equal(pit.speedLimit,drawing.postedLimitKmh??80,directory);
     assert.deepEqual(garage.labels,profile.garage.labels,directory);
     assert.equal(garage.side,profile.garage.side,directory);
     for(const door of profile.redBullDoors)assert.ok(garage.labels.includes(door),directory);
     let distance=0;
     for(let s=pit.limitEntry;s<pit.limitExit;){
       const next=Math.min(pit.limitExit,Math.floor(s)+1);
       distance+=pit.lanePoint(s).distanceTo(pit.lanePoint(next));s=next;
     }
     assert.ok(Math.abs(distance-profile.lengthM)<.05,directory+' limiter length');
     const offset=pit.point(box.station).sub(pit.lanePoint(box.station));
     const forward=pit.lanePoint(box.station+1).sub(pit.lanePoint(box.station-1));
     const normal=new T.Vector3(forward.z,0,-forward.x).normalize().multiplyScalar(garage.side);
     assert.ok(offset.dot(normal)>3,directory+' stop missing from working lane');
     const runs=pit.dividerSegments();
     let length=0;
     for(let i=0;i<runs.length;i++){
       const current=runs[i],next=runs[i+1];
       length+=current.distance();
       if(next && current.end.equals(next.start)){
         assert.ok(current.delta(new T.Vector3()).dot(next.delta(new T.Vector3()))>0,directory+' reversing divider');
       }else{
         assert.ok(length>=12,directory+' isolated divider');
         length=0;
       }
     }
     if(!track.layout.trackside.splitPaddock && directory!=='monaco'){
       const a=pit.lanePoint(garage.start+2),b=pit.lanePoint(garage.end-2);
       const lateral=new T.Vector3(b.z-a.z,0,a.x-b.x).normalize();
       for(let s=garage.start+2;s<garage.end-2;s+=2){
         assert.ok(Math.abs(pit.lanePoint(s).sub(a).dot(lateral))<.02,directory+' pit lane bends by garage at '+s);
       }
     }
     for(let s=garage.start+2;s<garage.end-2;s+=2){
       const centre=pit.lanePoint(s);
       assert.ok(runs.some(run=>run.closestPointToPoint(centre,true,nearest).distanceTo(centre)<pit.halfWidth+1 &&
         nearest.sub(centre).dot(normal)<0),directory+' gap in pit wall at '+s);
     }
     if(directory==='monaco'){
       assert.equal(pit.speedLimit,60);assert.ok(Math.abs(distance-325)<.05);
       // The limiter sign sits on a single sweep, formerly a short S-bend.
       for(let s=-36;s<=44;s+=2){
         const a=pit.lanePoint(s).sub(pit.lanePoint(s-4)).setY(0);
         const b=pit.lanePoint(s+4).sub(pit.lanePoint(s)).setY(0);
         assert.ok(a.angleTo(b)<.045 && a.cross(b).y<0,'pit exit kink at '+s);
       }
       assert.equal(garage.side,1);assert.deepEqual(profile.redBullDoors,['5']);
       assert.ok(Math.abs(pit.lanePoint(180).y)<4);
       assert.ok(box.station<-200 && box.station>-250);
     }
   }finally{track.dispose();}
 }
});
