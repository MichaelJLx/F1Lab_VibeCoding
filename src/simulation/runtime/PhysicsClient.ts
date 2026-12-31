import { unpackPath } from '../driving/PathSampler';
import type { Cruise } from '../driving/Cruise';
import { legacyProfiles } from '../driving/DriverStore';
import { Frame } from './Frame';
import { setup, type Request, type Response, type Setup } from './Protocol';

// Main-thread presentation endpoint. The epoch invalidates queued frames
// and lap changes immediately on a reset, pause or circuit change.
export class PhysicsClient {
  private worker?: Worker;
  private frame: Frame;
  private epoch = 0;
  private resetEpoch = 0;
  private config: Setup;
  private last = 0;
  cpu = 0;
  wasm = false;
  get active() {
    return !!this.worker;
  }
  constructor(
    private drive: Cruise,
    private received: (stamp: number, step: number) => void
  ) {
    this.frame = new Frame(drive);
    this.config = setup(drive);
    try {
      this.worker = new Worker(new URL('./physics.worker.ts', import.meta.url), {
        type: 'module',
        name: 'vehicle-240hz',
      });
      this.worker.onmessage = ({ data }: MessageEvent<Response>) => this.receive(data);
      this.worker.onerror = (e) => {
        e.preventDefault();
        this.fallback(e.message);
      };
      this.send({
        kind: 'init',
        id: drive.track.id,
        profiles: legacyProfiles(drive.track.layout.driving.memoryKey),
        config: this.config,
      });
      drive.track.onCollisionData = (data) => this.send({ kind: 'road', data });
      drive.replica = true;
    } catch (e) {
      this.fallback(String(e));
    }
  }
  private send(msg: Request) {
    this.worker?.postMessage(msg, msg.kind === 'recycle' ? [msg.values.buffer] : []);
  }
  configure() {
    const c = this.config,
      d = this.drive;
    if (
      !this.worker ||
      (d.baseWeather === c.weather &&
        d.tyreCompound === c.tyreCompound &&
        d.energyEnabled === c.energyEnabled &&
        d.wearEnabled === c.wearEnabled &&
        d.pace === c.pace &&
        d.lapCount === c.lapCount &&
        d.limitKmh === c.limitKmh)
    )
      return;
    this.config = setup(d);
    this.send({ kind: 'configure', config: this.config });
  }
  keys(mask: number) {
    this.send({ kind: 'keys', mask });
  }
  action(kind: 'replace' | 'return') {
    this.send({ kind });
  }
  session(action: 'reset' | 'launch' | 'toggle', reaction = 0) {
    this.configure();
    const d = this.drive;
    this.last = 0;
    this.epoch++;
    if (action === 'reset') this.resetEpoch = this.epoch;
    this.send({
      kind: 'session',
      action,
      epoch: this.epoch,
      manual: d.manual,
      reaction,
      mask: d.player.mask,
      centers: d.contactCenters,
    });
  }
  private receive(message: Response) {
    if (!this.worker) return;
    if (message.kind === 'error') {
      this.fallback(message.reason);
      return;
    }
    if (message.kind === 'ready') {
      this.wasm = message.wasm;
      return;
    }
    const d = this.drive;
    if (message.kind === 'plan') {
      if (message.epoch !== this.epoch) return;
      d.lap = message.lap;
      d.plan.route.racePath = unpackPath(message.points);
      d.plan.profile.speedPlan = message.speeds;
      d.plan.profile.pathLengths = message.lengths;
      d.showPlan(message.display);
      return;
    }
    const { values, snapshot, review, stamp } = message;
    // Transferred clips are sent once. Keep a completed lap even if the
    // player paused while its final frame was still queued.
    if (review && message.epoch >= this.resetEpoch) d.race.replay.accept(review);
    if (message.epoch === this.epoch) {
      this.cpu = message.cpu;
      this.frame.sync(d, values, true);
      if (snapshot) {
        const rows = snapshot.timingRows;
        snapshot.timingRows ??= d.remoteSnapshot?.timingRows;
        d.remoteSnapshot = snapshot;
        // Keep completed sectors if a worker fails mid-session.
        for (const row of rows ?? []) {
          if (row.total === undefined || row.lap <= d.history.length) continue;
          const [first, second] = row.sectors;
          d.history.push([first.ms / 1000, (first.ms + second.ms) / 1000, row.total]);
          if (row.regions) d.race.timing.regionHistory.push(row.regions);
        }
        if (snapshot.status === 'complete') d.status = 'complete';
      }
      const pose = this.frame.pose;
      d.track.barriers.touches(pose.position, pose.quaternion);
      this.received(stamp - performance.timeOrigin, this.last ? Math.max(0.001, (stamp - this.last) / 1000) : 1 / 120);
      this.last = stamp;
    }
    this.send({ kind: 'recycle', values });
  }
  private fallback(reason: string) {
    console.warn('Vehicle worker unavailable, resuming local fixed steps', reason);
    const d = this.drive;
    if (d.remotePose && d.manual) d.vehicle.motion.reset(d.remotePose);
    this.dispose();
    d.remotePose = d.remoteSnapshot = undefined;
    d.buildSpeedPlan();
    d.showPlan();
    try {
      d.planWorker = new Worker(new URL('../driving/lap.worker.ts', import.meta.url), { type: 'module' });
    } catch {
      /* Headless synchronous planner. */
    }
  }
  dispose() {
    this.drive.track.onCollisionData = undefined;
    this.drive.replica = false;
    this.worker?.terminate();
    this.worker = undefined;
  }
}
