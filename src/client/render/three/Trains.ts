/**
 * Trains — how trains are drawn running. The simulation hops the engine and
 * each car two tiles a tick; here the whole train is one thing on one curve:
 * the engine's track, smoothed. It pulls out of the station gently, catches
 * up with the simulation on the way, and every car sits on the track a fixed
 * distance behind the one before it. Looks only.
 */

import { onCourse } from "./Ships";

export interface Train {
  /** Where the engine has been: x, y, distance along, one after another. */
  course: number[];
  /** Where the station's track begins and, once it got there, ends. */
  start: number;
  done: boolean;
  /** The front of the engine, as a distance along the course. */
  at: number;
  speed: number;
  /** The simulation's speed, smoothed. */
  pace: number;
}

/** A car's place on the track. */
export interface CarPlace {
  x: number;
  y: number;
  yaw: number;
  /** 0 still (or already) inside the station … 1 out on the track. */
  out: number;
}

/** Tiles a second, gained or lost in a second. */
const PULL = 8;
/** Kept behind the simulation, so the track ahead is known. */
const LAG = 3;
/** Corners are rounded over this many tiles. */
const ROUND = 2;
/** Slowest it rolls into its last station. */
const CRAWL = 7;
/** Further behind (a hidden tab), it is put where it belongs. */
const LOST = 70;
const STEP = 1 / 60;

const clamp = (v: number, a: number, b: number) => Math.min(b, Math.max(a, v));
const smooth = (v: number) => {
  const c = clamp(v, 0, 1);
  return c * c * (3 - 2 * c);
};

/**
 * A train along these points, the engine at the last one: about to leave the
 * station at the first, or on its way already.
 */
export function newTrain(
  points: readonly (readonly [number, number])[],
  leaving: boolean,
): Train {
  const t: Train = {
    course: [points[0][0], points[0][1], 0],
    start: 0,
    done: false,
    at: 0,
    speed: 0,
    pace: 0,
  };
  for (const [x, y] of points) lay(t, x, y);
  if (!leaving) {
    t.start = -1e9;
    t.at = end(t);
  }
  return t;
}

const end = (t: Train) => t.course[t.course.length - 1];

/** The engine got here. */
export function lay(t: Train, x: number, y: number): void {
  const c = t.course;
  const n = c.length;
  const d = Math.hypot(x - c[n - 3], y - c[n - 2]);
  if (d > 0.01) c.push(x, y, c[n - 1] + d);
}

/**
 * Run dt seconds after the simulation, which moves at `pace` tiles a second
 * and has yet to cover the last `left` tiles laid. `length` is the train's.
 * False once all of it is in its last station.
 */
export function run(
  t: Train,
  pace: number,
  left: number,
  length: number,
  dt: number,
): boolean {
  const steps = Math.min(30, Math.max(1, Math.ceil(dt / STEP - 1e-6)));
  const h = dt / steps;
  for (let i = 0; i < steps; i++) {
    let want: number;
    if (t.done) {
      const rest = Math.max(0, end(t) - t.at);
      const most = Math.max(t.pace, CRAWL) * 1.3;
      want = Math.min(most, Math.sqrt(CRAWL * CRAWL + 1.4 * PULL * rest));
    } else {
      t.pace += (pace - t.pace) * (1 - Math.exp(-h * 3));
      const behind = end(t) - left * (1 - (i + 1) / steps) - LAG - t.at;
      if (behind > LOST) {
        t.at += behind;
        t.speed = t.pace;
      }
      want = clamp(t.pace + behind * 0.8, 0, Math.max(6, t.pace * 1.4));
    }
    const pull = clamp((want - t.speed) * 4, -PULL * 1.5, PULL);
    t.speed = Math.max(0, t.speed + pull * h);
    t.at += t.speed * h;
    // Never past the track there is.
    if (!t.done) t.at = Math.min(t.at, end(t));
  }
  const c = t.course;
  while (c.length > 6 && c[5] < t.at - length - 12) c.splice(0, 3);
  return !t.done || t.at - length < end(t);
}

/** The place of a car whose middle is `back` behind the train's front. */
export function carAt(t: Train, back: number, size: number): CarPlace {
  const c = t.course;
  const d = t.at - back;
  const last = end(t);
  const [x, y] = onCourse(c, d, ROUND);
  // It stands on its two bogies: along the chord between them.
  const half = size * 0.36;
  const [ax, ay] = onCourse(c, d - half, ROUND);
  const [bx, by] = onCourse(c, d + half, ROUND);
  let yaw = 0;
  if (Math.hypot(bx - ax, by - ay) > 1e-3) yaw = Math.atan2(by - ay, bx - ax);
  let out = smooth((d - t.start) / size);
  if (t.done) out = Math.min(out, smooth((last - d) / size));
  return { x, y, yaw, out };
}
