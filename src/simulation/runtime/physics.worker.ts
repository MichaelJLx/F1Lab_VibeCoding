import { packPath } from '../driving/PathSampler';
import { Vector3 } from 'three';
import { CircuitTrack } from '../../tracks/CircuitTrack';
import { loadCircuit } from '../../tracks/CircuitLoader';
import { installContactSolver } from '../../tracks/VehicleSweep';
import { Cruise } from '../driving/Cruise';
import { loadProfiles } from '../driving/DriverStore';
import { RacingLine } from '../driving/RacingLine';
import { corners } from '../vehicle/Suspension';
import { Frame } from './Frame';
import type { Request, Response } from './Protocol';

const send = (data: Response, transfer: Transferable[] = []) => self.postMessage(data, { transfer });
let drive: Cruise, frame: Frame;
let epoch = 0,
  last = 0,
  hud = 0,
  review = 0,
  cpu = 0;
let timer: ReturnType<typeof setTimeout> | undefined;
const buffers: Float64Array[] = [];
const waiting: Request[] = [];
let forceFrame = false;
let publishedRows: ReturnType<Cruise['snapshot']>['timingRows'];
function publish(force = false) {
  const values = buffers.pop();
  if (!values) {
    forceFrame ||= force;
    return;
  }
  frame.sync(drive, values, false);
  const stamp = performance.now();
  const snapshot = force || stamp - hud >= 80 ? drive.snapshot() : undefined;
  if (snapshot) {
    hud = stamp;
    // Session changes always send a full baseline, including after dropped frames.
    if (!force && publishedRows === snapshot.timingRows) snapshot.timingRows = undefined;
    else publishedRows = snapshot.timingRows;
  }
  const clip = drive.reviews.at(-1);
  const fresh = clip && clip.lap !== review ? clip : undefined;
  if (fresh) review = fresh.lap;
  send(
    { kind: 'frame', epoch, stamp: performance.timeOrigin + stamp, values, snapshot, review: fresh, cpu },
    fresh ? [values.buffer, fresh.data.buffer] : [values.buffer]
  );
  forceFrame = false;
}
const collect = () => frame.collect(drive);
function advance(now: number) {
  // Keep simulation time independent from RAF and prevent a backlog after
  // sleep, a breakpoint, or an overloaded device.
  const dt = Math.min(0.1, Math.max(0, (now - last) / 1000));
  last = now;
  drive.tick(dt, collect);
  cpu = cpu * 0.9 + (performance.now() - now) * 0.1;
}
function pump() {
  timer = undefined;
  advance(performance.now());
  const active = drive.status === 'running';
  publish(!active);
  if (active) timer = setTimeout(pump, Math.max(1, 8 - (performance.now() - last)));
}
function dispatch(msg: Request) {
  if (msg.kind === 'recycle') {
    buffers.push(msg.values);
    if (forceFrame) publish(true);
    return;
  }
  if (msg.kind === 'road') {
    drive.track.installCollisionData(msg.data);
    drive.planWorker?.postMessage({ road: msg.data });
    return;
  }
  if (msg.kind === 'keys') {
    if (drive.manual && drive.status === 'running') advance(performance.now());
    drive.player.mask = msg.mask;
    return;
  }
  if (drive.status === 'running') advance(performance.now());
  if (msg.kind === 'session') {
    epoch = msg.epoch;
    for (const k of corners) {
      const at = msg.centers[k];
      if (at) drive.contactCenters[k] = new Vector3(at.x, at.y, at.z);
    }
    if (msg.action === 'reset') {
      drive.reset(msg.manual, msg.manual);
      review = 0;
    } else if (msg.action === 'launch') drive.launchFromGrid(msg.reaction);
    else if (drive.status !== 'complete') drive.toggle();
    drive.player.mask = msg.mask;
  } else if (msg.kind === 'configure') {
    const c = msg.config;
    if (
      c.condition !== drive.condition ||
      c.weather.windX !== drive.baseWeather.windX ||
      c.weather.windZ !== drive.baseWeather.windZ
    )
      drive.setCondition(c.condition, c.tyreCompound, c.weather);
    drive.tyreCompound = c.tyreCompound;
    drive.energyEnabled = c.energyEnabled;
    drive.wearEnabled = c.wearEnabled;
    drive.pace = c.pace;
    drive.lapCount = c.lapCount;
    drive.limitKmh = c.limitKmh;
  } else if (msg.kind === 'return') drive.returnToRoad();
  else if (msg.kind === 'replace') drive.replaceTyres();
  clearTimeout(timer);
  last = performance.now();
  publish(true);
  if (drive.status === 'running') timer = setTimeout(pump, 8);
}
async function init(msg: Extract<Request, { kind: 'init' }>) {
  const data = await loadCircuit(msg.id);
  await loadProfiles(data.driving.memoryKey, msg.profiles);
  const track = new CircuitTrack(data, false);
  drive = new Cruise(track, new RacingLine(track, false), msg.config);
  drive.pace = msg.config.pace;
  drive.lapCount = msg.config.lapCount;
  drive.limitKmh = msg.config.limitKmh;
  drive.planWorker = new Worker(new URL('../driving/lap.worker.ts', import.meta.url), { type: 'module' });
  drive.planWorker.onerror = (e) => {
    e.preventDefault();
    drive.planWorker?.terminate();
    drive.planWorker = undefined;
  };
  // The headless line has no mesh updates. Ask the planner for the
  // draped vertices so presentation never rebuilds a full lap at the seam.
  drive.line.mesh.visible = true;
  drive.onPlan = (display) => {
    const points = packPath(drive.racePath);
    send(
      {
        kind: 'plan',
        epoch,
        lap: drive.lap,
        points,
        speeds: drive.speedPlan,
        lengths: drive.pathLengths,
        display,
      },
      display ? [points.buffer, display.buffer] : [points.buffer]
    );
  };
  frame = new Frame(drive);
  for (let i = 0; i < 3; i++) buffers.push(new Float64Array(frame.size));
  send({ kind: 'ready', wasm: false });
  for (const command of waiting) dispatch(command);
  waiting.length = 0;
  // Keep cold WASM compilation off the launch path.
  import('@dimforge/rapier3d-compat')
    .then(async (r) => {
      await r.init();
      installContactSolver(r.Cuboid);
      send({ kind: 'ready', wasm: true });
    })
    .catch(() => {
      /* Swept SAT remains active. */
    });
}
self.onmessage = ({ data }: MessageEvent<Request>) => {
  if (data.kind === 'init') {
    init(data).catch((e) => send({ kind: 'error', reason: String(e) }));
    return;
  }
  if (!drive) waiting.push(data);
  else dispatch(data);
};
