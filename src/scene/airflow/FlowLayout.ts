export const steps=192;
export const ribbonVertices=4;
export const seeds:Array<[number,number,number]>=[];
for(const side of [-1,1])for(const [x,y] of [[.09,.43],[.24,.57],[.36,.69],[.52,.66],[.68,.57],[.842,.45],[.89,.38],[.935,.28],[.986,.19],[.39,.054],[.21,.042],[.57,.095]]){
 seeds.push([side*x,y,3.85]);
}
// Probe families share a common free-stream inlet.
for(const side of [-1,1]){
 for(const [x,y] of [[.61,.37],[.63,.30],[.54,.32],[.82,.09],[.50,.50],[.565,.425]]){
   seeds.push([side*x,y,3.85]);
 }
}
// Dedicated upper-body and floor-edge smoke probes.
for(const side of [-1,1])for(const [x,y] of [[.30,.92],[.43,1.02],[.28,.98],[.66,.56],[1.37,.29],[.47,.47]])seeds.push([side*x,y,3.85]);
for(const side of [-1,1])for(const [x,y] of [[.18,.34],[.35,.4],[.51,.24],[.58,.53],[1.23,.53]])seeds.push([side*x,y,3.85]);
// Keep outboard probes at their inlet positions; obstacle guidance handles tyres.
// Inboard low probes enter the nose channels.
for(const seed of seeds)if(seed[1]>=.1&&seed[1]<.4&&Math.abs(seed[0])<=.57)seed[0]*=.65;
// Longitudinal probes on both sides of the plank, within the floor channels.
for(const side of [-1,1])for(const x of [.29,.46,.64])seeds.push([side*x,.065,3.85]);
// Synthetic fallback only: production uses the model distance field without
// stacking a second, oversized ellipsoid displacement envelope.
export const bodies=[
 [0,.38,1.12,.25,.27,1.28],[0,.50,-.42,.62,.48,1.38],
 ...[-1,1].flatMap(side=>[-1.69,1.69].map(z=>[side*.77,.35,z,.22,.35,.35]))
];

// Fixed, non-uniform smoke-wand spacing. Never randomize seeds per frame.
seeds.forEach((seed,i)=>{
 if(seed[1]>=.1)return;
 seed[0]+= .018*Math.sin(i*2.399);
 seed[1]=.043+.035*(.5+.5*Math.sin(i*1.73));
 seed[2]+= .16*Math.sin(i*2.17);
});
