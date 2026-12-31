// Compare identical 240 Hz inputs without GPU load or wall-clock scheduling differences.
import { build as landscape } from '../../src/scene/environment/landscape.worker';
import { landscapeRoute } from '../../src/scene/environment/Landscape';
import { CircuitTrack } from '../../src/tracks/CircuitTrack';
import { circuitData } from '../../src/tracks/CircuitRegistry';
import { Cruise, type PlanRequest } from '../../src/simulation/driving/Cruise';
import { sampleWeather } from '../../src/simulation/vehicle/Conditions';
import { RacingLine } from '../../src/simulation/driving/RacingLine';
import { createSearch } from '../../src/simulation/runtime/Planning';

Object.assign(globalThis, { document: { createElement: () => ({ getContext: () => ({ fillRect(){}, fillText(){} }) }) } });
const track = new CircuitTrack(circuitData('be-1925'), false);
const { barriers, kinds, verge: {positions, indices}, shoulders } = landscape(landscapeRoute(track));
track.installCollisionData({ barriers, kinds, verge: {positions, indices}, shoulders });
const car = new Cruise(track, new RacingLine(track, false));
car.setCondition('windRain', 'wet', sampleWeather('windRain', () => .42));
car.wearEnabled = car.energyEnabled = true;
car.lapCount = 2;
car.line.mesh.visible = true;
const search = createSearch(track, new RacingLine(track, false));
let pending: {generation: number; request: PlanRequest} | undefined;
const worker = {
  postMessage(data: typeof pending) { pending = data; },
  onmessage: undefined as ((m: unknown) => void) | undefined,
  terminate() {}
};
car.planWorker = worker as unknown as Worker;
const steps:number[] = [], gates:number[] = [], plans:number[] = [];
car.toggle();
for (let i = 0; i < 120 * 900 && car.status !== 'complete'; i++) {
  const lap = car.lap, start = performance.now();
  car.tick(1/120);
  const dt = performance.now() - start;
  if (lap !== car.lap) gates.push(dt);
  if (i > 360) steps.push(dt);
  if (pending) {
    const {generation,request} = pending;
    const then = performance.now();
    const plan = search.planLap(request);
    plans.push(performance.now()-then);
    worker.onmessage!({data: { generation,plan }});
    pending = undefined;
  }
}
steps.sort((a,b)=>a-b);
if (car.status !== 'complete'||car.history.length!==2) throw Error('Incomplete benchmark');
console.log(JSON.stringify({history:car.history, gates, plans, ticks:steps.length,
  percentiles:[.5,.95,.99].map(q=>steps[Math.floor(q*steps.length)])}));
