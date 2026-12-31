import {PathSampler} from './PathSampler';
import * as T from 'three';
import type { CircuitTrack } from '../../tracks/CircuitTrack';
import type { RaceSession } from '../race/RaceSession';
import { kerbPath, kerbPlannerEnabled, recoveryLine } from './KerbLine';
import { nextStrategy, type GroupMemory, type Strategy } from './LapLearning';
import { lateralParameters } from '../vehicle/LateralDynamics';
// Split linked corners halfway between their mapped apexes. Each window includes entry and exit.
// Blend neighbouring strategies across the inter-corner boundary, including the
// final fast-line mix. A discrete weight here creates an artificial chicane.
function lineWeightAt(station: number, weights: number[], turns: number[], ends: number[]) {
  const j = ends.findIndex((end) => station < end),
    start = ends[j - 1] ?? 0,
    end = ends[j];
  const before = j > 0 ? Math.min(70, (turns[j] - start) * 0.65) : 0;
  const after = j < weights.length - 1 ? Math.min(70, (end - turns[j]) * 0.65) : 0;
  if (before && station < start + before) {
    const span = Math.min(before, (start - turns[j - 1]) * 0.65);
    return T.MathUtils.lerp(weights[j - 1], weights[j], T.MathUtils.smootherstep(station, start - span, start + span));
  }
  if (after && station > end - after) {
    const span = Math.min(after, (turns[j + 1] - end) * 0.65);
    return T.MathUtils.lerp(weights[j], weights[j + 1], T.MathUtils.smootherstep(station, end - span, end + span));
  }
  return weights[j];
}
const topSpeed = 110; // m/s, search bound only. The forward pass solves the power limit.

/** Station-based racing path. No renderer, storage, simulation tick or worker. */
export class Trajectory {
  readonly kerbDriver: boolean;
  readonly ends: number[];
  readonly turns: number[];
  readonly groups: CircuitTrack['profile']['groups'];
  racePath!: T.CatmullRomCurve3;
  weights: number[] = [];
  entry: number[] = [];
  apex: number[] = [];
  exitOffset: number[] = [];
  cut: number[] = [];
  late: number[] = [];
  apexGain: number[] = [];
  pickup: number[] = [];
  constructor(
    readonly track: CircuitTrack,
    readonly race: RaceSession
  ) {
    this.kerbDriver = kerbPlannerEnabled(track);
    this.turns = track.profile.turns;
    this.groups = track.profile.groups;
    this.ends = this.turns.map((s, i) => (s + (this.turns[i + 1] ?? Infinity)) / 2);
    this.clearChoices();
    this.weights = this.blank();
    this.pickup = this.blank();
  }
  clearChoices() {
    this.entry = this.blank();
    this.apex = this.blank();
    this.exitOffset = this.blank();
    this.cut = this.blank();
    this.late = this.blank();
    this.apexGain = this.blank();
  }
  get timed() {
    return this.race.timed;
  }
  dispose() {
    this.pathCache.clear();
  }
  runAfterGroup(i: number) {
    const end = this.groups[i].end;
    return (this.groups[i + 1]?.start ?? this.track.length + this.groups[0].start) - end;
  }
  useStrategy(i: number, choice: Strategy) {
    const { turn, last } = this.groups[i];
    for (let j = turn; j <= last; j++) {
      this.entry[j] = choice.entry;
      this.apex[j] = choice.apex;
      this.exitOffset[j] = choice.exitOffset;
      this.cut[j] = choice.cut;
      this.late[j] = choice.late;
      this.apexGain[j] = choice.apexGain;
      this.pickup[j] = choice.pickup;
      if (this.kerbDriver) this.weights[j] = choice.cut;
    }
  }
  region(s: number) {
    const station = this.track ? this.track.wrap(s) : s;
    return this.ends.findIndex((end) => station < end);
  }
  blank() {
    return this.turns.map(() => 0);
  }
  referenceSpeed(s: number) {
    const samples = this.track.layout.reference?.speed;
    if (!samples?.length)
      return Math.min(topSpeed, Math.sqrt(25 / Math.max(0.002, Math.abs(this.track.curvature(s, 18)))));
    let lo = 0,
      hi = samples.length;
    while (lo < hi) {
      const mid = (lo + hi) >>> 1;
      if (samples[mid].s < s) lo = mid + 1;
      else hi = mid;
    }
    const b = samples[lo % samples.length],
      a = samples[(lo + samples.length - 1) % samples.length];
    return T.MathUtils.lerp(a.speed, b.speed, this.track.wrap(s - a.s) / Math.max(0.01, this.track.wrap(b.s - a.s)));
  }
  setGeometryPath(weights: number[], key: string) {
    const n = Math.ceil(this.track.length / 5),
      ds = this.track.length / n;
    const points = Array.from({ length: n }, (_, i) => {
      const s = i * ds,
        j = this.region(s),
        apex = this.turns[j] + 8 * this.apex[j],
        side = Math.sign(this.track.curvature(apex, 18));
      const width = this.track.width(s, side),
        k = Math.abs(this.track.curvature(apex, 18));
      const reach = Math.min(110, Math.max(35, (1 / Math.sqrt(Math.max(0.0001, k))) * 5));
      const d = s - apex,
        inside = Math.exp(-((d / (reach * 0.48)) ** 2)),
        outside = Math.exp(-(((Math.abs(d) - reach) / (reach * 0.65)) ** 2));
      const amplitude = Math.min(width - 1.55, 1.2 + weights[j] * 1.4);
      const shift =
        0.25 *
        (this.entry[j] * Math.exp(-(((d + reach) / 50) ** 2)) +
          this.exitOffset[j] * Math.exp(-(((d - reach) / 50) ** 2)));
      const offset = side * amplitude * (inside - 0.6 * outside) + shift;
      return this.track.point(
        s,
        T.MathUtils.clamp(offset, -this.track.width(s, -1) + 1.35, this.track.width(s, 1) - 1.35)
      );
    });
    // Smooth in road cross-sections; longitudinal stations and height remain registered.
    const scratch = new T.Vector3();
    for (let pass = 0; pass < 12; pass++) {
      const offsets = points.map((_, i) => {
        const s = i * ds,
          center = this.track.point(s),
          normal = this.track.point(s, 1).sub(center);
        return T.MathUtils.clamp(
          scratch
            .copy(points[(i + n - 1) % n])
            .lerp(points[(i + 1) % n], 0.5)
            .sub(center)
            .dot(normal),
          -this.track.width(s, -1) + 1.35,
          this.track.width(s, 1) - 1.35
        );
      });
      points.forEach((p, i) => p.lerp(this.track.point(i * ds, offsets[i]), 0.45));
    }
    this.racePath = new T.CatmullRomCurve3(points, true);
    if (this.pathCache.size >= 12) this.pathCache.delete(this.pathCache.keys().next().value!);
    this.pathCache.set(key, this.racePath);
  }
  pathCache = new Map<string, T.CatmullRomCurve3>();
  pathKey(weights: number[]) {
    return (
      Number(this.timed) +
      ':' +
      weights.join(',') +
      ':' +
      this.cut.join(',') +
      ':' +
      this.entry.join(',') +
      ':' +
      this.apex.join(',') +
      ':' +
      this.exitOffset.join(',')
    );
  }
  setPath(weights: number[]) {
    const key = this.pathKey(weights);
    const cached = this.pathCache.get(key);
    if (cached) {
      this.racePath = cached;
      return;
    }
    const reference = this.track.layout.reference;
    if (!reference) {
      this.setGeometryPath(weights, key);
      return;
    }
    if (this.kerbDriver) {
      // Use the same smoothed path solver on the out and in laps.
      // With no kerb allowance the car stays on asphalt between pit blends.
      const points = kerbPath(
        this.track,
        (s) => this.region(s),
        (s) => this.referenceSpeed(s),
        weights,
        this.entry,
        this.exitOffset
      );
      this.racePath = new T.CatmullRomCurve3(points, true);
      if (this.pathCache.size >= 12) this.pathCache.delete(this.pathCache.keys().next().value!);
      this.pathCache.set(key, this.racePath);
      return;
    }
    const fastSections = this.track.layout.nodes.map((n) => T.MathUtils.smoothstep(this.referenceSpeed(n.s), 52, 82));
    const margins = this.track.layout.nodes.map((n) => {
      const side = this.track.curbSide(n.s);
      const j = this.region(n.s),
        apex = this.turns[j];
      const apexCurvature = this.track.curvature(apex);
      const use = side === Math.sign(apexCurvature) ? Math.exp(-(((n.s - apex) / 35) ** 2)) : 0;
      // Allow for the axle sweeping inside the centre path on a tight hairpin.
      const cutAllowance = 1.06 - Math.min(0.52, Math.abs(apexCurvature) * lateralParameters.frontArm ** 2);
      return {
        left: 1.5 - (side > 0 ? use : 0) * cutAllowance,
        right: 1.5 - (side < 0 ? use : 0) * cutAllowance,
        use,
        side,
      };
    });
    const points = this.track.layout.nodes.map((n, i) => {
      const seam = Math.min(n.s, this.track.length - n.s);
      const j = this.region(n.s),
        start = this.ends[j - 1] ?? 0,
        end = this.ends[j];
      const fade = Math.min(35, (this.turns[j] - start) / 2, (end - this.turns[j]) / 2);
      const blend = weights[j] * T.MathUtils.smoothstep(Math.min(n.s - start, end - n.s), 0, fade);
      const offset = T.MathUtils.lerp(
        reference.raceOffsets[i],
        reference.lineOffsets[i],
        blend * T.MathUtils.smoothstep(seam, 30, 120)
      );
      const apexShift = (weights[j] - 0.5) * 14;
      const apexFraction = Math.exp(-(((n.s - this.turns[j] - apexShift) / 24) ** 2));
      const cut = blend * apexFraction;
      const inside = Math.sign(this.track.curvature(this.turns[j]));
      const reserve = 1.5 - 0.3 * cut + reference.smoothing[i].reserve;
      const m = margins[i];
      const edge = m.side > 0 ? n.widthLeft - m.left : -n.widthRight + m.right;
      const line = T.MathUtils.lerp(offset + inside * 0.6 * cut, edge, m.use * weights[j]);
      return this.track.point(
        n.s,
        T.MathUtils.clamp(line, -n.widthRight + Math.min(reserve, m.right), n.widthLeft - Math.min(reserve, m.left))
      );
    });
    // Fair the reconstructed S3 line laterally within each road cross-section.
    // This removes short kinks without moving the curve along the lap or cutting corners.
    const sections = this.track.layout.nodes.map((n, i) => {
      const center = this.track.point(n.s),
        normal = this.track.point(n.s, 1).sub(center);
      const weight = reference.smoothing[i].section;
      return { center, normal, weight, initial: points[i].clone().sub(center).dot(normal) };
    });
    for (let pass = 0; pass < 24; pass++) {
      const offsets = sections.map(({ center, normal, weight, initial }, i) => {
        if (!weight) return initial;
        const n = this.track.layout.nodes[i];
        const mean = points[i - 1]
          .clone()
          .lerp(points[i + 1], 0.5)
          .sub(center)
          .dot(normal);
        const corrected = T.MathUtils.clamp(
          mean,
          Math.max(-n.widthRight + margins[i].right, initial - 1.6),
          Math.min(n.widthLeft - margins[i].left, initial + 1.6)
        );
        return T.MathUtils.lerp(points[i].clone().sub(center).dot(normal), corrected, 0.8 * weight);
      });
      sections.forEach(({ center, normal, weight }, i) => {
        if (weight) points[i].copy(center).addScaledVector(normal, offsets[i]);
      });
    }
    // Fair linked direction changes together inside the sampled road.
    const entry = this.track.layout.nodes.findIndex((n) => n.s >= reference.fairingRange[0]);
    const exit = this.track.layout.nodes.findIndex((n) => n.s >= reference.fairingRange[1]);
    const bend = (a: T.Vector3, b: T.Vector3, c: T.Vector3) => {
      const ux = b.x - a.x,
        uz = b.z - a.z,
        vx = c.x - b.x,
        vz = c.z - b.z;
      return (
        (2 * (ux * vz - uz * vx)) /
        Math.max(0.001, Math.hypot(ux, uz) * Math.hypot(vx, vz) * Math.hypot(c.x - a.x, c.z - a.z))
      );
    };
    // Match neighbouring signed curvature using metric distances. Coarse passes
    // place the entry and exit, fine passes smooth the change through each apex.
    const probe = new T.Vector3();
    for (const stride of [10, 5, 3, 2, 1]) {
      for (let pass = 0; pass < 55; pass++) {
        for (let i = entry; i < exit; i++) {
          const a = points[i - stride],
            b = points[i],
            c = points[i + stride];
          const target = (bend(points[i - 2 * stride], a, b) + bend(b, c, points[i + 2 * stride])) / 2;
          const { center, normal } = sections[i],
            n = this.track.layout.nodes[i];
          const current = bend(a, b, c);
          const derivative = (bend(a, probe.copy(b).addScaledVector(normal, 0.04), c) - current) / 0.04;
          if (Math.abs(derivative) < 0.0001) continue;
          const offset = probe.copy(b).sub(center).dot(normal);
          const correction = T.MathUtils.clamp((target - current) / derivative, -0.4, 0.4);
          const transitLimit =
            reference.smoothing[i].transit || (0.55 + 3.2 * fastSections[i]) * reference.smoothing[i].transitFade;
          const adjust = this.timed ? 8 : transitLimit;
          const initial = sections[i].initial;
          b.copy(center).addScaledVector(
            normal,
            T.MathUtils.clamp(
              offset + 0.55 * correction,
              Math.max(-n.widthRight + margins[i].right, initial - adjust),
              Math.min(n.widthLeft - margins[i].left, initial + adjust)
            )
          );
        }
      }
    }
    // At sustained high pace optimise the whole entry-to-exit arc. A tight local
    // fit to noisy registered positions can otherwise create a false braking point.
    points.forEach((point, i) => {
      const pace = fastSections[i],
        kerb = margins[i].use * weights[this.region(this.track.layout.nodes[i].s)];
      const s = this.track.layout.nodes[i].s;
      // Keep Bruxelles and the next left on one continuous arc through the change of direction.
      const linked = reference.smoothing[i].linked;
      const paired = reference.smoothing[i].pair;
      // Change both apexes coherently; keep alternatives inside the same track corridor.
      const compromise = (weights[reference.pairedTurns[0]] + weights[reference.pairedTurns[1]]) * 0.5;
      const w = T.MathUtils.lerp(
        T.MathUtils.lerp((0.56 + 0.42 * pace) * (1 - kerb * (1 - pace)), 0.96, linked),
        0.96 - 0.4 * compromise,
        paired
      );
      const lineWeight = this.timed ? 0.98 - 0.18 * lineWeightAt(s, weights, this.turns, this.ends) : w;
      point.lerp(this.track.point(s, reference.fastOffsets[i]), lineWeight);
      if (this.timed && kerb > 0) {
        const side = margins[i].side;
        const apex = this.track.point(s, side * (this.track.width(s, side) - 0.48));
        point.lerp(apex, 0.45 * kerb);
      }
      const hairpin = reference.hairpin;
      if (this.timed && s > hairpin.start && s < hairpin.end) {
        const cut =
          Math.exp(-(((s - hairpin.apex) / 30) ** 2)) *
          T.MathUtils.smoothstep(Math.min(s - hairpin.start, hairpin.end - s), 0, 15);
        const inside = hairpin.side * (this.track.width(s, hairpin.side) - 0.48);
        point.lerp(this.track.point(s, inside), cut * (0.9 + 0.1 * weights[hairpin.turn]));
      }
      const j = this.region(s),
        side = this.track.curbSide(s);
      if (
        this.timed &&
        s > reference.shiftRange[0] &&
        s < reference.shiftRange[1] &&
        (this.entry[j] || this.exitOffset[j])
      ) {
        const apex = this.turns[j] + this.apex[j] * 8;
        const shift =
          this.entry[j] * Math.exp(-(((s - apex + 65) / 50) ** 2)) +
          this.exitOffset[j] * Math.exp(-(((s - apex - 65) / 50) ** 2));
        const center = this.track.point(s),
          normal = this.track.point(s, 1).sub(center);
        const fade = T.MathUtils.smootherstep(
          Math.min(
            s - reference.shiftRange[0],
            reference.shiftRange[1] - s,
            s - (this.ends[j - 1] ?? 0),
            (this.ends[j] ?? this.track.length) - s
          ),
          0,
          40
        );
        const offset = point.clone().sub(center).dot(normal) + shift * 0.35 * fade;
        point.lerp(
          center.addScaledVector(
            normal,
            T.MathUtils.clamp(offset, -this.track.width(s, -1) + 0.48, this.track.width(s, 1) - 0.48)
          ),
          fade
        );
      }
      if (this.timed && this.cut[j] && side && side === Math.sign(this.track.curvature(this.turns[j]))) {
        const fraction = Math.exp(-(((s - this.turns[j] - this.apex[j] * 8) / 28) ** 2));
        const edge = side * (this.track.width(s, side) - 0.3);
        point.lerp(
          this.track.point(s, edge),
          (this.cut[j] *
            fraction *
            T.MathUtils.smootherstep(margins[i].use, 0, 0.6) *
            [-8, -4, 4, 8].filter((d) => this.track.curbSide(s + d) === side).length) /
            4
        );
      }
    });
    this.racePath = new T.CatmullRomCurve3(points, true);
    if (this.pathCache.size >= 12) this.pathCache.delete(this.pathCache.keys().next().value!);
    this.pathCache.set(key, this.racePath);
  }
  strategyAt(j: number) {
    return {
      entry: this.entry[j],
      apex: this.apex[j],
      exitOffset: this.exitOffset[j],
      cut: this.cut[j],
      late: this.late[j],
      pickup: this.pickup[j],
      apexGain: this.apexGain[j],
    };
  }
  applyAnchors(groups: GroupMemory[], keepSelection = false) {
    if (!this.timed) return;
    this.groups.forEach(({ turn, last }, i) => {
      const record = groups[i];
      if (this.kerbDriver) {
        if (!keepSelection || record.failed) this.useStrategy(i, recoveryLine(record));
        return;
      }
      if (!record?.best) return;
      const strategy = nextStrategy(record);
      if (keepSelection && !record.failed) return;
      for (let j = turn; j <= last; j++) {
        this.weights[j] = record.weights?.[j - turn] ?? this.weights[j];
        this.entry[j] = strategy.entry;
        this.apex[j] = strategy.apex;
        this.exitOffset[j] = strategy.exitOffset;
        this.cut[j] = strategy.cut;
        this.late[j] = strategy.late;
        this.pickup[j] = strategy.pickup;
        this.apexGain[j] = strategy.apexGain;
      }
    });
  }
  private sampler = new PathSampler();
  private scratch = [new T.Vector3(),new T.Vector3(),new T.Vector3()];
  point(distance: number, out?: T.Vector3) {
    const station = this.track.layout.grid.s + distance;
    const path = this.sampler.sample(this.racePath, this.track.wrap(station) / this.track.length, out);
    if (this.race.rejoin && distance >= this.race.rejoin.start && distance < this.race.rejoin.end) {
      return this.track
        .point(station)
        .lerp(path, T.MathUtils.smootherstep(distance, this.race.rejoin.start, this.race.rejoin.end));
    }
    // After a centreline reset, stay on the main road instead of crossing the pit wall.
    if (this.race.recoveredToMain) return path;
    // Stay in the painted pole slot for launch, then blend into the planned line.
    if (this.race.standingLap && distance < 105) {
      return this.track.point(station, this.track.gridOffset()).lerp(path, T.MathUtils.smootherstep(distance, 5, 105));
    }
    const pitStation = this.race.pitStation(station);
    const pit = this.track.pit;
    if (pit && this.track.layout.pit.approach.kind === 'junction') {
      // Blend lateral position on the main road before the junction. Pit station
      // advances at a different arc-length rate; blending both roads after the
      // junction can overtake the pit path and then reverse direction.
      if (pitStation >= pit.entry - (this.track.layout.pit.approach.distance ?? 0) && pitStation < pit.entry)
        return path.lerp(
          this.track.point(station),
          T.MathUtils.smootherstep(pitStation, pit.entry - (this.track.layout.pit.approach.distance ?? 0), pit.entry)
        );
      if (pitStation >= pit.entry && pitStation <= pit.exit) return pit.point(pitStation);
      if (this.race.lap === 1 && pitStation > pit.exit && pitStation < pit.exitEnd)
        return pit.exitLine(pitStation, path);
      return path;
    }
    if (
      this.race.lap === 1 &&
      pitStation >= this.track.pit!.exitBlendStart &&
      pitStation < this.track.pit!.exitEnd &&
      this.track.pit
    )
      return this.track.pit.exitLine(pitStation, path);
    if (pitStation >= this.track.pit!.entry && pitStation <= this.track.pit!.exit && this.track.pit) {
      return path.lerp(this.track.pit.point(pitStation), this.track.pit.blend(pitStation));
    }
    return path;
  }
  tangentAt(distance: number) {
    return this.point(distance + 2)
      .sub(this.point(distance - 2, this.scratch[0]))
      .normalize();
  }
  curvature(distance: number, span = 4) {
    const a = this.point(distance - span, this.scratch[0]),
      b = this.point(distance, this.scratch[1]),
      c = this.point(distance + span, this.scratch[2]),
      v = c.sub(b),
      u = b.sub(a);
    return (
      Math.atan2(v.x * u.z - v.z * u.x, u.x * v.x + u.z * v.z) /
      Math.max(0.1, (Math.hypot(u.x, u.z) + Math.hypot(v.x, v.z)) / 2)
    );
  }
}
