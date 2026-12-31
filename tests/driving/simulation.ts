import { CatmullRomCurve3, Vector3 } from 'three';
import { PathSampler, packPath, unpackPath } from '../../src/simulation/driving/PathSampler';
import { Timing } from '../../src/simulation/race/Timing';
import { TrackSurface, packShoulders } from '../../src/tracks/TrackSurface';
import { pointKey } from '../../src/tracks/SpatialIndex';

import test from 'node:test';
import assert from 'node:assert/strict';
import { SimulationState } from '../../src/simulation/runtime/SimulationState';
import { SimulationClock, stepSeconds } from '../../src/simulation/runtime/SimulationClock';
import { readClip } from '../../src/simulation/race/ReplayRecorder';
import { sampleWeather, conditions } from '../../src/simulation/vehicle/Conditions';
import { circuitData } from '../../src/tracks/CircuitRegistry';
import { CircuitTrack } from '../../src/tracks/CircuitTrack';
import { RacingLine } from '../../src/simulation/driving/RacingLine';
import { Cruise } from '../../src/simulation/driving/Cruise';
import { Frame } from '../../src/simulation/runtime/Frame';
import { TelemetryStore, controlKey } from '../../src/ui/telemetry/TelemetryStore';
import { PhysicsClient } from '../../src/simulation/runtime/PhysicsClient';
import { setup } from '../../src/simulation/runtime/Protocol';
import { createSearch } from '../../src/simulation/runtime/Planning';
const track = new CircuitTrack(circuitData('be-1925'), false);
const start = track.layout.grid.s,
  end = start + track.length;

test('fixed steps do not depend on presentation cadence or accumulate invalid deltas', () => {
  for (const hz of [24, 30, 59, 60, 90, 120, 144]) {
    const clock = new SimulationClock();
    let steps = 0,
      last = 0;
    for (let i = 0; i < hz * 4; i++)
      clock.advance(1 / hz, (h, final) => {
        assert.equal(h, stepSeconds);
        steps++;
        if (final) last++;
        return 0;
      });
    for (const dt of [-1, 0, Infinity, NaN]) clock.advance(dt, () => assert.fail('invalid delta'));
    assert.equal(steps, 960);
    assert.equal(last, hz * 4);
    assert.equal(clock.time, 4);
    assert.ok(clock.remainder < 1e-9);
  }
});

test('ordered timing gates interpolate crossings, reject incomplete attempts and carry excess time', () => {
  const state = new SimulationState(track),
    r = state.race;
  r.count = 2;
  r.reset(true);
  const [a, b] = track.profile.splits;
  r.advance(b + 1, b - 1, 0.02);
  r.advance(b - 1, b + 1, 0.02);
  assert.equal(r.splits.length, 0);
  assert.equal(r.finish(true, 0).accepted, false);
  assert.equal(r.history.length, 0);
  assert.equal(r.lap, 2);
  r.advance(a - 1, a + 1, 0.1);
  r.advance(b - 1, b + 1, 0.1);
  const carry = r.advance(end - 1, end + 3, 0.1);
  assert.ok(Math.abs(carry - 0.075) < 1e-8);
  assert.equal(r.finish(true, carry).accepted, true);
  assert.deepEqual(
    r.history[0].map((t) => Math.round(1000 * t)),
    [50, 150, 225]
  );
  assert.equal(r.elapsed, carry);
  assert.equal(r.lap, 3);
  assert.equal(r.invalidate(), true);
  assert.equal(r.invalidate(), false);
  r.advance(a - 1, a + 1, 0.1);
  r.advance(b - 1, b + 1, 0.1);
  assert.equal(r.finish(true, 0).accepted, false);
  assert.equal(r.history.length, 1);
  assert.equal(r.lap, 3);
});

test('weather and manual mode are reproduced by the same clock on the presentation replica', () => {
  const weather = sampleWeather('windRain', () => 0.41);
  const make = () =>
    new Cruise(track, new RacingLine(track, false), { condition: 'windRain', weather, tyreCompound: 'wet' });
  const a = make(),
    b = make();
  try {
    a.reset(true, true);
    a.launchFromGrid(160);
    a.player.mask = 1;
    a.tick(0.5);
    const original = a.weather;
    a.tick(0.75);
    assert.notEqual(original.water, a.weather.water);
    assert.notEqual(original.windZ, a.weather.windZ);
    assert.equal(setup(a).weather, weather);
    for (const t of Object.values(a.dynamics.tyres)) assert.equal(t.weather, a.weather);
    const out = new Frame(a),
      input = new Frame(b),
      values = new Float64Array(out.size);
    a.splits = [0.3];
    a.race.recoveryHold = 0.23;
    const release = a.snapshot();
    assert.equal(out.sync(a, values, false), values.length);
    assert.deepEqual(a.snapshot(), release);
    input.sync(b, values, true);
    assert.deepEqual(b.weather, a.weather);
    const store = new TelemetryStore();
    store.publish(release);
    assert.equal(store.getWeather(), a.weather);
    const gust = { ...release, weather: original };
    store.publish(gust);
    assert.equal(store.getWeather(), original);
    assert.equal(controlKey(release), controlKey(gust));
    assert.equal(b.manual, true);
    assert.equal(b.race.recoveryHold, a.race.recoveryHold);
    assert.equal(b.race.manualDistance, a.race.manualDistance);
    assert.deepEqual(b.splits, a.splits);
    b.replica = true;
    const t = b.simulationTime;
    b.status = 'running';
    b.tick(0.2);
    assert.equal(b.simulationTime, t);
    a.toggle();
    a.tick(1);
    assert.equal(a.simulationTime, t);
    a.reset();
    assert.equal(a.weather, weather);
    a.setCondition('dry', 'soft');
    assert.equal(a.weather, conditions.dry);
  } finally {
    for (const car of [a, b]) {
      car.dispose();
      car.line.dispose();
    }
  }
});

test('recorded laps store world orientation and wheel telemetry, never invalid or trial samples', () => {
  const state = new SimulationState(track);
  const { race, clock } = state,
    recorder = race.replay,
    section = recorder.sections.at(-1)!;
  const sample = () => {
    const s = state.s,
      pose = track.pose(s);
    recorder.record(state, pose, 0.03);
    clock.advance(1 / 30, () => 0);
    race.timing.elapsed += 1 / 30;
    state.distance += 0.2;
    return pose;
  };
  race.reset(true);
  state.trial = true;
  sample();
  recorder.commit(1);
  assert.equal(recorder.reviews.length, 0);
  state.trial = false;
  sample();
  race.invalidate();
  sample();
  race.finish(false, 0);
  assert.equal(recorder.reviews.length, 0);
  const active = recorder.sections[0];
  state.distance = (active.start + active.end) * 0.5 - start;
  state.vehicle.dynamics.tyres.RL.omega = 78;
  const pose = sample();
  state.vehicle.dynamics.tyres.RL.omega = 55;
  for (let i = 0; i < 6500; i++) sample();
  race.timing.splits = [22, 50];
  race.finish(false, 0);
  const lap = recorder.reviews[0],
    frames = readClip(lap, section);
  assert.ok(frames.length > 3000 && frames.length < 6145);
  assert.ok(frames[0].rotation.angleTo(pose.quaternion) < 0.00001);
  assert.ok(frames[0].position.distanceTo(pose.position) < 0.001);
  assert.equal(frames[0].telemetry?.tyres.RL.omega, 78);
  assert.equal(frames.at(-1)?.telemetry?.tyres.RL.omega, 55);
  assert.ok(frames.every((f, i) => i === 0 || f.t > frames[i - 1].t));
  const subset = readClip(lap, active);
  assert.ok(subset.length && subset.length < frames.length);
  assert.ok(subset.every((f) => f.s >= active.start && f.s <= active.end));
  const transferred = structuredClone(lap, { transfer: [lap.data.buffer] });
  assert.equal(readClip(transferred, section).length, frames.length);
  recorder.accept({ lap: 2, data: transferred.data });
  recorder.accept({ lap: 3, data: transferred.data });
  assert.deepEqual(
    recorder.reviews.map((r) => r.lap),
    [2, 3]
  );
});

test('worker planning is isolated from live timing, controls and memory', () => {
  const car = new Cruise(track, new RacingLine(track, false));
  try {
    car.lap = 2;
    car.status = 'running';
    car.speed = 14;
    const before = car.snapshot();
    const planner = createSearch(track, car.line);
    assert.notEqual(planner.plan.state, car.state);
    assert.notEqual(planner.plan.learning.memory, car.plan.learning.memory);
    car.planWorker = {
      postMessage({ request }) {
        planner.planLap(structuredClone(request));
      },
      terminate() {},
    } as unknown as Worker;
    car.queue.stageNextLap();
    assert.deepEqual(car.snapshot(), before);
    assert.equal(car.simulationTime, 0);
    assert.equal(car.plan.learning.memory.laps.length, 0);
    planner.plan.route.dispose();
  } finally {
    car.dispose();
    car.line.dispose();
  }
});

test('pausing keeps a queued completed replay, resetting discards it and recycles stale frames', () => {
  const car = new Cruise(track, new RacingLine(track, false));
  const original = globalThis.Worker;
  const sent: string[] = [];
  let receiver: (event: { data: unknown }) => void;
  class TestWorker {
    set onmessage(callback: typeof receiver) {
      receiver = callback;
    }
    postMessage(message: { kind: string }) {
      sent.push(message.kind);
    }
    terminate() {}
  }
  globalThis.Worker = TestWorker as unknown as typeof Worker;
  const client = new PhysicsClient(car, () => assert.fail('obsolete pose should not be applied'));
  try {
    assert.equal(client.active, true);
    client.session('toggle');
    client.session('toggle');
    const replay = (epoch: number, lap: number) =>
      receiver({
        data: {
          kind: 'frame',
          epoch,
          stamp: 1,
          cpu: 1,
          values: new Float64Array(new Frame(car).size),
          review: { lap, data: new Float32Array(49) },
        },
      });
    replay(1, 1);
    assert.deepEqual(
      car.reviews.map((r) => r.lap),
      [1]
    );
    car.reset();
    client.session('reset');
    replay(2, 2);
    assert.deepEqual(car.reviews, []);
    assert.equal(sent.filter((kind) => kind === 'recycle').length, 2);
  } finally {
    globalThis.Worker = original;
    client.dispose();
    car.dispose();
    car.line.dispose();
  }
});

test('changing tyre or weather mid-lap keeps the time but cannot train either setup', () => {
  const car = new Cruise(track, new RacingLine(track, false));
  try {
    car.status = 'running';
    car.lap = 2;
    car.distance = 100;
    const previous = car.plan.learning.memory;
    car.setCondition('rain', 'wet');
    const current = car.plan.learning.memory;
    assert.notEqual(previous, current);
    assert.equal(car.plan.learning.comparable, false);
    car.elapsed = 107;
    car.splits = [30, 80];
    const result = car.race.finish(false, 0);
    car.plan.learning.finish(result.accepted);
    assert.deepEqual(car.history, [[30, 80, 107]]);
    assert.equal(previous.laps.length, 0);
    assert.equal(current.laps.length, 0);
    assert.equal(car.plan.learning.comparable, true);
  } finally {
    car.dispose();
    car.line.dispose();
  }
});

test('cached lap samples match Three at seams, repeated points and path replacement', () => {
  const sampler = new PathSampler(), out = new Vector3();
  for (const dx of [4, 0, -4]) {
    const curve = new CatmullRomCurve3(
      [new Vector3(), new Vector3(dx, 0, 0), new Vector3(8, 2, 9), new Vector3(-1, 1, 4)], true
    );
    assert.deepEqual(unpackPath(packPath(curve)).points, curve.points);
    for (let i = 0; i <= 500; i++) {
      const t = i / 500;
      assert.equal(sampler.sample(curve, t, out), out);
      assert.deepEqual(out, curve.getPoint(t));
    }
  }
});

test('sector table stays immutable between crossings and refreshes after invalidation and reset', () => {
  const timing = new Timing();
  const first = timing.rows(true);
  assert.equal(first, timing.rows(true));
  timing.splits.push(31.456);
  const split = timing.rows(true);
  assert.equal(first[0].sectors.length, 0);
  assert.equal(split[0].sectors[0].ms, 31456);
  timing.invalidate();
  assert.deepEqual(timing.rows(true), first);
  timing.splits.push(32, 72);
  timing.elapsed = 95;
  assert.ok(timing.commit());
  assert.equal(timing.rows(false)[0].total, 95);
  timing.reset();
  assert.deepEqual(timing.rows(false), []);
});

test('packed shoulder cells retain exact grip, negative coordinates and overlapping heights', () => {
  const point = new Vector3(-3, .79, 2);
  const mesh = { positions:new Float32Array([-4,0,1, -1,0,1, -4,0,5, -4,.8,1, -1,.8,1, -4,.8,5]),
    indices:new Uint32Array([0,1,2,3,4,5]) };
  const bins = new Map([[9, [0,.2]], [pointKey(point), [0,.402,3,.82901]]]);
  const packed = packShoulders(bins);
  const original = new TrackSurface(), copy = new TrackSurface();
  original.installShoulders(mesh, bins);
  copy.installShoulders(mesh, structuredClone(packed, { transfer:[packed.buffer] }));
  assert.equal(copy.contact(point)?.grip, .82901);
  assert.deepEqual(copy.contact(point), original.contact(point));
  assert.equal(copy.contact(new Vector3(9,1,5)), undefined);
});

test('handoff acceleration cache preserves each station after the tyres change', () => {
  const car = new Cruise(track, new RacingLine(track, false));
  try {
    car.lapCount = 2;
    car.setCondition('windRain', 'wet', sampleWeather('windRain', () => .42));
    car.wearEnabled = true;
    car.lap = 2;
    const { profile } = car.plan;
    const loads = profile.createLoadTable();
    profile.buildSpeedPlan(false, loads);
    const initial = profile.speedPlan.slice();
    for (const wear of [.045, .34]) {
      car.dynamics.tyres.FL.restore(62, wear);
      car.dynamics.tyres.RR.restore(69, wear * 1.2);
      profile.buildSpeedPlan(true, loads);
      const speed = profile.speedPlan.slice(), braking = profile.brakingLimit.slice();
      profile.buildSpeedPlan(false);
      assert.deepEqual(speed, profile.speedPlan);
      assert.deepEqual(braking, profile.brakingLimit);
      assert.notDeepEqual(speed, initial);
    }
  } finally {
    car.dispose();
    car.line.dispose();
  }
});
