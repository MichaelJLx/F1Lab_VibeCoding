import type {CircuitData} from './CircuitData';
/** Validate at import/build boundaries, never inside the render or physics loop. */
export function validateCircuit(value:unknown):asserts value is CircuitData{
 const d=value as CircuitData;
 const require=(ok:unknown,message:string)=>{if(!ok)throw new Error(`${d?.id??'Circuit'}: ${message}`);};
 require(d&&d.schemaVersion===1,'unsupported schema');
 require(typeof d.id==='string'&&typeof d.name==='string'&&typeof d.shortName==='string','identity');
 require(d.display&&typeof d.display.name==='string'&&typeof d.display.region==='string','display');
 require(Number.isInteger(d.raceLaps)&&d.raceLaps>0&&Array.isArray(d.sources)&&d.sources.every(s=>typeof s==='string'),'race and sources');
 const finite=(n:number)=>Number.isFinite(n);
 require(finite(d.geometryLength)&&d.geometryLength>500&&d.officialLength>0,'length');
 require(d.nodes?.length>50,'centreline');
 for(const [i,n] of d.nodes.entries()){
   require([n.s,n.x,n.y,n.z,n.widthLeft,n.widthRight].every(finite),'node numbers');
   require(n.widthLeft>0&&n.widthRight>0&&n.s>=0&&n.s<d.geometryLength,'node bounds');
   require(i===0?n.s===0:n.s>d.nodes[i-1].s,'ordered station samples');
   require(Math.abs(n.s-i*d.geometryLength/d.nodes.length)<.02,'uniform centreline spacing');
 }
 require(d.grid&&Object.values(d.grid).filter(v=>typeof v==='number').every(finite),'grid');
 require(d.kerbStripeLength>0&&Array.isArray(d.kerbs),'kerbs');
 for(const k of d.kerbs)require(k.start>=0&&k.end<=d.geometryLength&&k.end>k.start&&Math.abs(k.side)===1&&k.width>0&&k.stations.every(s=>finite(s)&&s>k.start&&s<k.end),'kerb interval');
 for(const {widthProfile,start,end} of d.kerbs){
   if(widthProfile)require(widthProfile.length>=2 && widthProfile.every(([s,w],i)=>
     finite(s)&&s>=start&&s<=end&&(!i||s>widthProfile[i-1][0])&&finite(w)&&w>0),'kerb width profile');
 }
 require(d.trackside,'missing trackside');
 {
   const {kerbColors,ground,garage,relief,buildings,tunnel,pitTunnel,pitRamp,splitPaddock}=d.trackside;
   require(['park','desert','street','coast','dunes'].includes(ground),'terrain type');
   require(kerbColors.length>1 && kerbColors.every(c=>Number.isInteger(c)&&c>=0&&c<=0xffffff),'kerb palette');
   require(d.pit?.box && garage && Array.isArray(garage.labels),'pit garage');
   const {box,limitEntry,limitExit}=d.pit;
   require(limitEntry<=garage.start && garage.start<box.station && box.station<garage.end &&
     garage.end<=limitExit && Math.abs(garage.side)===1 && Math.abs(garage.pitSide??1)===1,'garage extent');
   require(finite(box.offset) && box.offset*garage.side>0 && Math.abs(box.offset)<5,'working lane');
   if(garage.gap){
     const [a,b,count]=garage.gap;
     require(Number.isInteger(count) && count>0 && count<garage.labels.length,'split garage labels');
     require(garage.start<a && a<b && b<garage.end && (box.station<a || box.station>b),'garage break');
   }
   if(garage.pinch){
     const [a,b,width]=garage.pinch;
     require(garage.start<=a && a<=b && b<=garage.end && width>=2 && width<=d.pit.halfWidth,'pit wall clearance');
   }
   if(garage.depth!==undefined)require(garage.depth>0 && garage.depth<=20,'garage depth');
   require(garage.labels.length>0 && garage.labels.every(label=>typeof label==='string'),'garage labels');
   require(splitPaddock || relief,'terrain grid');
   if(relief)require(relief.centre.length===2 && relief.centre.every(finite) &&
     relief.heights.length===65*65 && relief.heights.every(finite),'terrain samples');
   if(pitTunnel)require(pitTunnel[0]>=d.pit.entry && pitTunnel[0]<pitTunnel[1] && pitTunnel[1]<=d.pit.exit,'pit tunnel bounds');
   if(pitRamp)require(pitTunnel && pitRamp[0]>=d.pit.entry && pitRamp[0]<=pitTunnel[0] &&
     pitRamp[1]>=pitTunnel[1] && pitRamp[1]<=d.pit.exit,'pit ramp bounds');
   if(tunnel)require(tunnel[0]>=0 && tunnel[0]<tunnel[1] && tunnel[1]<=d.geometryLength,'tunnel bounds');
   for(const b of buildings??[])require(b.length===7 && b.every(finite) && b[3]>0 && b[4]>0 && b[5]>0,'building footprint');
   const ordered=(rows:[number,...unknown[]][])=>rows.every(([s],i)=>
     finite(s)&&s>=0&&s<=d.geometryLength&&(!i||s>rows[i-1][0]));
   for(const {sections,barriers,alignments} of [d.trackside.left,d.trackside.right]){
     require(ordered(sections)&&sections[0]?.[0]===0&&sections[sections.length-1][0]===d.geometryLength,'trackside coverage');
     require(sections.length===d.nodes.length+1&&sections.every((row,i)=>{
       const [s,edge,apron,innerGrass,gravel,outerGrass,sand,start,end]=row;
       const ends=[apron,innerGrass,gravel,outerGrass,sand];
       const node=d.nodes[i%d.nodes.length];
       const width=Math.max(node.widthLeft,node.widthRight);
       return Math.abs(s-i*d.geometryLength/d.nodes.length)<.02&&finite(edge)&&edge>width
         &&(row.length===7 || (row.length===9&&start!==undefined&&end!==undefined&&
           finite(start)&&finite(end)&&start>=width-.01&&end>=start&&end<=apron))
         &&ends.every((v,j)=>finite(v)&&v<=edge&&v>=(j?ends[j-1]:width-.01));
     }),'trackside widths');
     require(sections[0].length===sections[sections.length-1].length&&sections[0].slice(1).every((v,j)=>v===sections[sections.length-1][j+1]),'trackside join');
     require(ordered(barriers)&&barriers[0]?.[0]===0&&barriers.every(([,k])=>['rail','concrete','tyres'].includes(k)),'barrier types');
     for(const line of alignments??[])require(line.length>=2&&ordered(line)&&line.every(p=>p.length===3&&p.every(finite)),'barrier alignment');
   }
   for(const {start,end,side,offset,rows,covered} of d.trackside.stands)
     require(start>=0&&end>start&&end<=d.geometryLength&&Math.abs(side)===1&&offset>0&&Number.isInteger(rows)&&rows>0&&typeof covered==='boolean','grandstand');
 }
 const p=d.pit;
 require(p&&p.entry<0&&p.exit>0&&p.limitEntry>=p.entry&&p.limitExit<=p.exit&&p.limitEntry<p.limitExit,'pit limits');
 require(Number.isInteger(p.exit-p.entry)&&p.surfaceStart>=p.entry&&p.surfaceStart<p.exit&&
   p.exitBlendStart>=p.entry&&p.exitBlendStart<=p.exit&&p.exitEnd>p.exit&&p.exitEnd<d.geometryLength,'pit merge bounds');
 const {start,end,narrowing}=p.edge;
 for(const ramp of [start,end])if(ramp)require(ramp[0]>=p.entry&&ramp[0]<ramp[1]&&ramp[1]<=p.exit,'pit taper');
 if(narrowing!==undefined)require(end&&narrowing>=0&&narrowing<1,'pit taper width');
 require(p.points?.length===Math.floor(p.exit-p.entry)+1&&p.points.every(v=>v.length===3&&v.every(finite)),'pit centreline');
 require(p.surfacePoints?.length===p.points.length&&p.surfacePoints.every(v=>v.length===3&&v.every(finite)),'pit surface centreline');
 require(p.box.station>=(p.approach?.blendIn?.[1]??p.entry)&&p.box.station<p.exitBlendStart&&p.box.length>0&&p.halfWidth>0&&p.speedLimit>0,'pit box');
 require(p.approach.kind==='junction'||(p.approach.kind==='blend'&&p.approach.blendIn?.length===2&&p.approach.blendOut?.length===2),'pit approach');
 const f=d.driving;
 require(f&&f.turns.length>0&&f.turnNames.length===f.turns.length,'corner names');
 require(f.turns.every((s,i)=>finite(s)&&s>=0&&s<d.geometryLength&&(i===0||s>=f.turns[i-1])),'corner stations');
 require(f.splits.length===2&&f.splits[0]>0&&f.splits[1]>f.splits[0]&&f.splits[1]<d.geometryLength,'timing sectors');
 require(f.groups.flatMap(g=>Array.from({length:g.last-g.turn+1},(_,i)=>g.turn+i)).join(',')===f.turns.map((_,i)=>i).join(','),'complete corner groups');
 for(const z of f.zones)require([z.start,z.end].every(s=>finite(s)&&s>=0&&s<d.geometryLength)&&z.start!==z.end,'aero zone');
 if(d.reference){const r=d.reference;require([r.raceOffsets,r.lineOffsets,r.fastOffsets,r.smoothing].every(a=>a.length===d.nodes.length),'reference line sample count');require(r.speed.every(p=>finite(p.s)&&finite(p.speed)),'reference speeds');}
}

/** Simplify long straights for both maps, keeping bends above 8 cm chord error. */
export function outlineNodes(nodes:CircuitData['nodes']){
 return nodes.filter((p,i)=>{
   if(i%3===0)return true;
   const a=nodes[(i+nodes.length-1)%nodes.length],b=nodes[(i+1)%nodes.length];
   return Math.hypot(a.x+b.x-2*p.x,a.z+b.z-2*p.z)>.16;
 });
}
