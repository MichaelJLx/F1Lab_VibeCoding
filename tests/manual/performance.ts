// Dedicated test page. Use a fresh origin per run so the AI starts with the same history.
import { Inspector } from '../../src/scene/Inspector';
import { loadCircuit } from '../../src/tracks/CircuitLoader';
import { sampleWeather, recommendedTyre, type Condition } from '../../src/simulation/vehicle/Conditions';

const query = new URLSearchParams(location.search);
const condition = (query.get('weather') || 'windRain') as Condition;
const host = document.querySelector<HTMLElement>('#world')!;
const report = document.querySelector('pre')!;
const now = () => performance.now();
const start = now();
let ready = false;
const fail = (s: string) => { report.textContent = s; document.title = 'failed'; };
const scene = new Inspector(await loadCircuit(query.get('track') || 'be-1925'), host,
  () => { ready = true; }, () => {}, fail, () => {});
const drive = scene.cruise;
const renderer = scene.renderer;
const gl = renderer.getContext() as WebGL2RenderingContext;
const gpu = gl.getExtension('WEBGL_debug_renderer_info');
const device = gpu ? gl.getParameter(gpu.UNMASKED_RENDERER_WEBGL) : 'unknown';
const wait = (ms: number) => new Promise(resolve => setTimeout(resolve, ms));
const frames: number[][] = [];
const canvas = renderer.domElement;
let calls = 0, triangles = 0, cpu = 0, gpuMs = 0;
const draw = renderer.render.bind(renderer);
renderer.render = (...args) => {
  draw(...args);
  calls += renderer.info.render.calls;
  triangles += renderer.info.render.triangles;
};
const render = scene["renderView"].bind(scene);
scene["renderView"] = (...args) => {
  const t = now();
  const result = render(...args);
  cpu = now() - t;
  return result;
};
const get = gl.getQueryParameter.bind(gl);
gl.getQueryParameter = (q, key) => {
  const value = get(q, key);
  if (key === gl.QUERY_RESULT) gpuMs = value / 1e6;
  return value;
};
// Both builds use the same viewport. Dynamic resolution must not hide a regression.
scene['daylight'].budget.update = () => {};
Object.assign(window, { scene, performanceFrames: frames });
while (!ready && document.title !== 'failed' && now()-start < 60000) await wait(100);
if (!ready) {
  if (document.title !== 'failed') fail('加载超时');
  throw Error(report.textContent ?? '加载失败');
}
const loaded = now() - start;
drive.setCondition(condition, recommendedTyre(condition, 'soft'), sampleWeather(condition, () => .42));
scene['daylight'].setWater(scene.track, drive.weather.water);
drive.energyEnabled = drive.wearEnabled = true;
drive.lapCount = Number(query.get('laps') || 2);
scene.view(query.get('view') === 'follow' ? 'hero' : 'helmet');
await wait(2500);
const meta = { device, loaded, condition, size:[canvas.width,canvas.height], worker:scene['physics'].active };
let last = 0, progress = 0;
const record = (t:number) => {
  if (last && drive.status === 'running') {
    frames.push([t-last,drive.speed*3.6,drive.lap,drive.s,gpuMs,cpu,calls,triangles,scene['daylight'].sceneScale]);
  }
  last=t;
  calls=triangles=gpuMs=0;
  if (t-progress > 3000) {
    progress=t;
    report.textContent=JSON.stringify({ ...meta, frames:frames.length,lap:drive.lap,s:drive.s,stats:canvas.dataset });
  }
  if (t-launch > 3600000) { fail('运行超时'); return; }
  if (drive.status === 'complete' || (query.has('seconds') && t-launch > Number(query.get('seconds'))*1000)) finish();
  else requestAnimationFrame(record);
};
const stats = (rows:number[][]) => {
  const measure = (i:number) => {
    const a = rows.map(r=>r[i]).filter(x=>x>0).sort((a,b)=>a-b);
    return [a.length, ...[a.reduce((s,v)=>s+v,0)/a.length,...[.5,.95,.99].map(p=>a[Math.floor(p*a.length)])].map(x=>x ? +x.toFixed(3) : null)];
  };
  return { frame:measure(0), gpu:measure(4), renderCpu:measure(5), calls:measure(6), triangles:measure(7),
    over25:rows.filter(r=>r[0]>25).length, scale:measure(8) };
};
async function finish() {
  const laps = drive.history.map(a=>a.slice());
  if(drive.status==='running')scene.toggleCruise();
  await wait(1500);
  calls=0;
  await wait(2000);
  const result = { ...meta, laps, maxSpeed:frames.reduce((n,f)=>Math.max(n,f[1]),0),
    all:stats(frames), fast:stats(frames.filter(r=>r[1]>200)), pauseCalls:drive.status==='paused'?calls:null, memory:{...renderer.info.memory},
    gates:frames.flatMap((r,i)=>i&&r[2]!==frames[i-1][2]?[stats(frames.slice(Math.max(0,i-30),i+30))]:[]) };
  report.textContent=JSON.stringify(result);
  Object.assign(window,{result});
  document.title='finished';
}
const launch=now();
scene.toggleCruise();
requestAnimationFrame(record);
