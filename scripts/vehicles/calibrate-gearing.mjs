// Reconstruct effective overall ratios, not gearbox tooth counts. Run at
// project root. Keep the telemetry out of the browser bundle.
import {readFileSync,readdirSync,existsSync} from 'node:fs';
import {pathToFileURL} from 'node:url';
const read=path=>JSON.parse(readFileSync(path,'utf8'));
const median=values=>{
 const a=values.slice().sort((x,y)=>x-y),n=a.length;
 return (a[Math.floor((n-1)/2)]+a[Math.floor(n/2)])/2;
};

export function calibrateGearing(){
 const {RL,RR}=read('vehicles/rb22/rig/wheels.json').wheels;
 const radius=(RL.radius+RR.radius)/2;
 const samples=Array.from({length:8},()=>({primary:[],stations:[]}));
 for(const track of readdirSync('circuits')){
   const path='circuits/'+track+'/sources/sessions/2026/car-data.json';
   if(!existsSync(path))continue;
   const lap=read(path),bins=samples.map(()=>[]);
   for(let i=1;i<lap.length-1;i++){
     const {n_gear:g,speed,rpm}=lap[i];
     // Drop shifts, launch clutch slip and very low rpm readings.
     if(!bins[g-1]||g!==lap[i-1].n_gear||g!==lap[i+1].n_gear||!(rpm>5500&&speed>45))continue;
     bins[g-1].push(rpm*2*Math.PI*radius*3.6/(60*speed));
   }
   bins.forEach((values,index)=>{
     if(values.length>=3)samples[index].stations.push(median(values));
     if(lap[0]?.driver_number===3)samples[index].primary.push(...values);
   });
 }
 return samples.map(({primary,stations},i)=>{
   const selected=primary.length>=20?primary:stations;
   if(!selected.length)throw new Error('Missing telemetry for gear '+(i+1));
   return {gear:i+1,primary:primary.length,stations:stations.length,
     source:selected===primary?'car 3':'circuit median',ratio:+median(selected).toFixed(3)};
 });
}
if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href)console.table(calibrateGearing());
