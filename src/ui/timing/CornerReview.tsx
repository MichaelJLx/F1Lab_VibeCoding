import { readClip } from '../../simulation/race/ReplayRecorder';
import { useEffect, useMemo, useRef, useState } from 'react';
import type { Inspector } from '../../scene/Inspector';

export function CornerReview({ engine, close }: { engine: Inspector; close: () => void }) {
  const laps = engine.cruise.reviews;
  const reviewSections = engine.cruise.reviewSections;
  const [lap, setLap] = useState(laps.at(-1)?.lap),
    [section, setSection] = useState(reviewSections.length - 1);
  const [index, setIndex] = useState(0),
    [playing, setPlaying] = useState(false);
  const canvas = useRef<HTMLCanvasElement>(null);
  const frames = useMemo(
    () =>
      readClip(
        laps.find((x) => x.lap === lap),
        reviewSections[section]
      ),
    [laps, lap, reviewSections, section]
  );
  const frame = frames[Math.min(index, frames.length - 1)];
  useEffect(() => {
    if (!frame || !canvas.current) return;
    engine.reviewImage(canvas.current, frame);
  }, [engine, frame]);
  const cursor = useRef(index);
  cursor.current = index;
  useEffect(() => {
    if (!playing || !frames.length) return;
    let i = Math.min(cursor.current, frames.length - 1);
    const start = performance.now(),
      offset = frames[i].t;
    let id = 0;
    const play = (now: number) => {
      const time = offset + (now - start) / 1000;
      while (i + 1 < frames.length && frames[i + 1].t <= time) i++;
      if (i !== cursor.current) setIndex(i);
      if (i + 1 < frames.length) id = requestAnimationFrame(play);
      else setPlaying(false);
    };
    id = requestAnimationFrame(play);
    return () => cancelAnimationFrame(id);
  }, [playing, frames]);
  useEffect(() => {
    const escape = (e: KeyboardEvent) => {
      if (e.key === 'Escape') close();
    };
    window.addEventListener('keydown', escape);
    return () => window.removeEventListener('keydown', escape);
  }, [close]);
  const channels = useMemo(() => {
    const degrees = 180 / Math.PI;
    const start = frames[0]?.t ?? 0,
      span = Math.max(0.001, (frames.at(-1)?.t ?? 0) - start);
    const x = (t: number) => (150 * (t - start)) / span;
    return (
      [
        ['弯道半径', 'curve', 1, 'm'],
        ['前轮转角', 'rack', degrees, '°'],
        ['转向速率', 'yaw', degrees, '°/s'],
        ['车尾侧滑', 'rear', degrees, '°'],
      ] as const
    ).map(([name, key, scale, unit]) => {
      const value = (f: typeof frame) =>
        key === 'curve' ? Math.min(2000, 1 / Math.max(0.0005, Math.abs(f!.curve))) : f![key] * scale;
      const max = frames.reduce((m, f) => Math.max(m, Math.abs(value(f))), 0.001);
      const points = frames.map((f) => x(f.t).toFixed(2) + ',' + (12 - (10 * value(f)) / max).toFixed(2)).join(' ');
      return { name, key, unit, value, x, points };
    });
  }, [frames]);
  const { minimum, full, lift } = useMemo(() => {
    const minimum = frames.reduce((a, b) => (!a || b.speed < a.speed ? b : a), frames[0]);
    const pickup = minimum && frames.find((f) => f.t >= minimum.t && f.throttle > 0.08);
    const full = pickup && frames.find((f) => f.t >= pickup.t && f.throttle >= 0.99);
    const lift = frames.find((f) => f.throttle < 0.95);
    return { minimum, full, lift };
  }, [frames]);
  return (
    <aside className="corner-review" aria-label="行车回放">
      <header>
        <b>行车回放</b>
        <button onClick={close} aria-label="关闭回放">
          ×
        </button>
      </header>
      <div>
        <select
          aria-label="回放圈次"
          value={lap}
          onChange={(e) => {
            setPlaying(false);
            setLap(+e.target.value);
            setIndex(0);
          }}
        >
          {laps.map((x) => (
            <option key={x.lap} value={x.lap}>
              第 {x.lap} 圈
            </option>
          ))}
        </select>
        <select
          aria-label="回放弯道"
          value={section}
          onChange={(e) => {
            setPlaying(false);
            setSection(+e.target.value);
            setIndex(0);
          }}
        >
          {reviewSections.map((r, i) => (
            <option key={r.start} value={i}>
              {r.name}
            </option>
          ))}
        </select>
      </div>
      <canvas aria-label="行车回放画面" ref={canvas} width={480} height={240} />
      {!frame && <p>这段没有可回放的数据</p>}
      {frame && (
        <>
          <div>
            {Math.round(frame.s)} m · {Math.round(frame.speed)} km/h · {frame.gear} 挡 · {Math.round(frame.rpm)} RPM
          </div>
          <small>
            收油 {lift ? Math.round(lift.s) + ' m' : '—'} · 最低车速 {Math.round(minimum.speed)} km/h ·{' '}
            {Math.round(minimum.s)} m · 全油门 {full ? Math.round(full.s) + ' m' : '—'}
          </small>
          <div>
            油门 {Math.round(frame.throttle * 100)}%　刹车 {Math.round(frame.brake * 100)}%
          </div>
          {channels.map(({ name, key, unit, value, x, points }) => {
            return (
              <div className="review-channel" key={key}>
                <span>{name}</span>
                <svg viewBox="0 0 150 24">
                  <path d="M0 12h150" stroke="#ccc" />
                  <polyline fill="none" stroke="#b05713" points={points} />
                  <path d={'M' + x(frame.t) + ' 0v24'} stroke="#262522" />
                </svg>
                <b>
                  {key === 'curve' && value(frame) >= 2000
                    ? '直道'
                    : value(frame).toFixed(key === 'curve' ? 0 : 1) + ' ' + unit}
                </b>
              </div>
            );
          })}
          <div>
            <button
              onClick={() => {
                if (index === frames.length - 1) setIndex(0);
                setPlaying(!playing);
              }}
            >
              {playing ? '暂停' : '播放'}
            </button>
            <input
              aria-label="回放进度"
              type="range"
              min="0"
              max={frames.length - 1}
              value={index}
              onChange={(e) => {
                setPlaying(false);
                setIndex(+e.target.value);
              }}
            />
          </div>
        </>
      )}
    </aside>
  );
}
