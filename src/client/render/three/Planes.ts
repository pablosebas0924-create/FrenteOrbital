/**
 * Planes — how aircraft are drawn flying. The simulation hops them along
 * straight lines; here they fly curves after it: they bank into their turns,
 * roll down a runway or a carrier's deck to take off, climb to their cruising
 * height and come back down a glide path to land. Looks only.
 */

import type { Pose } from "./RailGuns";
import { angleTo, onModel } from "./RailGuns";

/** Tuning, from render-settings.json (`flight`). */
export interface FlightSettings {
  /** Tiles above the ground at cruise. */
  fighterHeight: number;
  cargoHeight: number;
  /** Share of the relief below that the cruising height follows. */
  terrainFollow: number;
  /** Least room above the ground itself. */
  clearance: number;
  /** Steepest bank, in radians. */
  maxBank: number;
}

/** A runway on a building or deck, in the model's own units. */
export interface Runway {
  /** Where the take-off run starts and ends, and where wheels touch down. */
  start: readonly [number, number];
  end: readonly [number, number];
  touch: readonly [number, number];
  stop: readonly [number, number];
  /** Height of its surface. */
  z: number;
}

export const RUNWAYS = {
  /** The bow catapult; back over the stern on the angled deck. */
  carrier: {
    start: [0.19, 0.0],
    end: [0.5, 0.0],
    touch: [-0.4, -0.04],
    stop: [-0.02, -0.0896],
    z: 0.077,
  },
  base: {
    start: [-0.38, 0.08],
    end: [0.46, 0.08],
    touch: [0.4, 0.08],
    stop: [-0.3, 0.08],
    z: 0.03,
  },
  airport: {
    start: [-0.4, 0.33],
    end: [0.44, 0.33],
    touch: [-0.36, 0.33],
    stop: [0.3, 0.33],
    z: 0.03,
  },
} as const satisfies Record<string, Runway>;

export type Phase = "takeoff" | "air" | "approach" | "rollout" | "parked";

export interface Plane {
  x: number;
  y: number;
  h: number;
  yaw: number;
  pitch: number;
  roll: number;
  speed: number;
  /** How fast it turns (radians) and climbs (tiles), per second. */
  rate: number;
  climb: number;
  /** The simulated position, smoothed, and its velocity. */
  goal: { x: number; y: number; vx: number; vy: number } | null;
  /** 0 on the ground … 1 drawn at its full size, in the air. */
  size: number;
  phase: Phase;
  /** Uses its runway the other way round (never a carrier's). */
  flip: boolean;
  /** Coming in: still on the way out past the strip's near end. */
  out: boolean;
  /** Coming in: lined up, and on the last curve down. */
  final: boolean;
  /** Seconds in this phase, and how long it lasts where that is fixed. */
  t: number;
  span: number;
  /** Where the approach began. */
  from: { x: number; y: number; h: number; yaw: number; speed: number };
}

/** Where the strip is right now: its building's or ship's pose. */
export interface Strip {
  pose: Pose;
  runway: Runway;
}

const ROLL_SECONDS = 1.15;
/** From where it was parked to the start of the run. */
const TAXI_SECONDS = 0.7;
const STOP_SECONDS = 1.1;
/** Sharpest turn of a fighter and of an airliner, radians per second. */
const TURN = { fighter: 1.7, cargo: 1.2 };
/** Slowest it is drawn flying, tiles per second. */
const STALL = 8;
/**
 * It steers for where the simulation will be this many seconds from now, not
 * for where it is: with LEAD * STEER about 4 a turn settles without swinging
 * past its heading and back.
 */
const LEAD = 1.2;
const STEER = 3.4;
/** How quickly the simulated course is followed: it hops from tick to tick. */
const FOLLOW = 5;
/** Left further behind than this (a hidden tab), it is put where it belongs. */
const LOST = 400;
/** Longest step the flight is worked out in, whatever the frame rate. */
const STEP = 1 / 60;

const clamp = (v: number, a: number, b: number) => Math.min(b, Math.max(a, v));
const smooth = (v: number) => {
  const c = clamp(v, 0, 1);
  return c * c * (3 - 2 * c);
};

export function newPlane(x: number, y: number, h: number, yaw: number): Plane {
  return {
    x,
    y,
    h,
    yaw,
    pitch: 0,
    roll: 0,
    speed: 0,
    rate: 0,
    climb: 0,
    goal: null,
    size: 1,
    phase: "air",
    flip: false,
    out: false,
    final: false,
    t: 0,
    span: 0,
    from: { x, y, h, yaw, speed: 0 },
  };
}

function enter(p: Plane, phase: Phase, span = 0): void {
  p.phase = phase;
  p.t = 0;
  p.span = span;
  p.from = { x: p.x, y: p.y, h: p.h, yaw: p.yaw, speed: p.speed };
}

type Leg = readonly [readonly [number, number], readonly [number, number]];

/** The take-off run and the landing, whichever way round they are used. */
function runs(p: Plane, w: Runway): { off: Leg; down: Leg } {
  return p.flip
    ? { off: [w.end, w.start], down: [w.stop, w.touch] }
    : { off: [w.start, w.end], down: [w.touch, w.stop] };
}

/** A leg on the map: its first point and its direction. */
function onMap(strip: Strip, [a, b]: Leg): [number, number, number, number] {
  const [ax, ay] = onModel(strip.pose, [...a, strip.runway.z]);
  const [bx, by] = onModel(strip.pose, [...b, strip.runway.z]);
  const d = Math.hypot(bx - ax, by - ay) || 1;
  return [ax, ay, (bx - ax) / d, (by - ay) / d];
}

/**
 * Put a plane at the start of its take-off run; the way round that suits
 * the direction it leaves in, if there is a choice.
 */
export function takeOff(p: Plane, strip: Strip, leaves?: number): void {
  const parked = p.phase === "parked" || p.phase === "rollout";
  p.flip = false;
  if (strip.runway !== RUNWAYS.carrier) {
    const { off } = runs(p, strip.runway);
    const [ax, ay, dx, dy] = onMap(strip, off);
    if (parked) {
      const [bx, by] = onMap(strip, [off[1], off[0]]);
      const near = Math.hypot(ax - p.x, ay - p.y);
      p.flip = Math.hypot(bx - p.x, by - p.y) < near;
    } else if (leaves !== undefined) {
      p.flip = dx * Math.cos(leaves) + dy * Math.sin(leaves) < 0;
    }
  }
  enter(p, "takeoff", ROLL_SECONDS);
  if (parked) p.t = -TAXI_SECONDS;
  else onStrip(p, strip, ...runs(p, strip.runway).off, 0);
  p.speed = 0;
  p.rate = 0;
  p.climb = 0;
  if (!parked) p.size = 0;
}

/** Turn for home: down the glide path to the strip. */
export function comeIn(p: Plane, strip: Strip): void {
  if (p.phase !== "air") return;
  enter(p, "approach");
  p.final = false;
  p.out = false;
  p.flip = false;
  if (strip.runway === RUNWAYS.carrier) return;
  const [ax, ay, dx, dy] = onMap(strip, runs(p, strip.runway).down);
  p.flip = (ax - p.x) * dx + (ay - p.y) * dy < 0;
}

/** Where the wheels touch, heading which way and how fast. */
function touchdown(
  p: Plane,
  strip: Strip,
): {
  end: readonly [number, number, number];
  yaw: number;
  speed: number;
} {
  const { z } = strip.runway;
  const [touch, stop] = runs(p, strip.runway).down;
  const end = onModel(strip.pose, [...touch, z]);
  const on = onModel(strip.pose, [...stop, z]);
  const dx = on[0] - end[0];
  const dy = on[1] - end[1];
  return {
    end,
    yaw: Math.atan2(dy, dx),
    // What the braking on the strip starts from.
    speed: (2 * Math.hypot(dx, dy)) / STOP_SECONDS,
  };
}

/** Put it `k` of the way from a to b along the strip. */
function onStrip(
  p: Plane,
  strip: Strip,
  a: readonly [number, number],
  b: readonly [number, number],
  k: number,
): void {
  const { pose, runway } = strip;
  const at = onModel(pose, [
    a[0] + (b[0] - a[0]) * k,
    a[1] + (b[1] - a[1]) * k,
    runway.z,
  ]);
  const to = onModel(pose, [b[0] * 2 - a[0], b[1] * 2 - a[1], runway.z]);
  [p.x, p.y, p.h] = at;
  p.yaw = Math.atan2(to[1] - at[1], to[0] - at[0]);
}

/** Wheels down: the nose and the wings come level with the deck. */
function settle(p: Plane, strip: Strip, pitch: number, dt: number): void {
  const k = 1 - Math.exp(-dt * 7);
  p.pitch += (pitch - p.pitch) * k;
  p.roll += (strip.pose.roll - p.roll) * k;
}

/** A curve (0 ≤ k ≤ 1) through two points with a velocity at each. */
function curve(
  [ax, ay]: readonly [number, number],
  [avx, avy]: readonly [number, number],
  [bx, by]: readonly [number, number],
  [bvx, bvy]: readonly [number, number],
  k: number,
): { x: number; y: number; dx: number; dy: number } {
  const k2 = k * k;
  const k3 = k2 * k;
  const a = 2 * k3 - 3 * k2 + 1;
  const b = k3 - 2 * k2 + k;
  const c = 3 * k2 - 2 * k3;
  const d = k3 - k2;
  const da = 6 * k2 - 6 * k;
  const db = 3 * k2 - 4 * k + 1;
  const dd = 3 * k2 - 2 * k;
  return {
    x: a * ax + b * avx + c * bx + d * bvx,
    y: a * ay + b * avy + c * by + d * bvy,
    dx: da * (ax - bx) + db * avx + dd * bvx,
    dy: da * (ay - by) + db * avy + dd * bvy,
  };
}

/** From where it was parked to the start of its run, nose first. */
function taxi(p: Plane, strip: Strip, k: number): void {
  const { x, y, yaw } = p.from;
  onStrip(p, strip, ...runs(p, strip.runway).off, 0);
  const d = Math.hypot(p.x - x, p.y - y);
  const ahead = (p.x - x) * Math.cos(yaw) + (p.y - y) * Math.sin(yaw);
  if (d < 0.05 || ahead < d * 0.5) {
    // Beside or behind it: pushed there.
    p.x = x + (p.x - x) * k;
    p.y = y + (p.y - y) * k;
    p.yaw = yaw + angleTo(yaw, p.yaw) * k;
    return;
  }
  const at = curve(
    [x, y],
    [Math.cos(yaw) * d, Math.sin(yaw) * d],
    [p.x, p.y],
    [Math.cos(p.yaw) * d, Math.sin(p.yaw) * d],
    k,
  );
  p.x = at.x;
  p.y = at.y;
  p.yaw = Math.atan2(at.dy, at.dx);
}

/**
 * Fly dt seconds after the simulated position (gx, gy). `cruise` is the
 * height to hold here; `strip` its home or null.
 */
export function fly(
  p: Plane,
  kind: "fighter" | "cargo",
  gx: number,
  gy: number,
  cruise: number,
  strip: Strip | null,
  set: FlightSettings,
  dt: number,
): void {
  const steps = Math.min(30, Math.max(1, Math.ceil(dt / STEP - 1e-6)));
  const h = dt / steps;
  for (let i = 0; i < steps; i++) {
    follow(p, gx, gy, h);
    p.t += h;
    const flying =
      p.phase === "air" ||
      (p.phase === "approach" && (!p.final || p.t < p.span * 0.35));
    p.size += ((flying ? 1 : 0) - p.size) * (1 - Math.exp(-h * 2.2));
    if (strip === null && p.phase !== "air") enter(p, "air");
    if (strip !== null && p.phase !== "air") onGround(p, strip, kind, set, h);
    else cruiseOn(p, kind, cruise, set, h);
  }
}

/** Smooth the simulated position's hops into a course with a velocity. */
function follow(p: Plane, gx: number, gy: number, dt: number): void {
  p.goal ??= { x: gx, y: gy, vx: 0, vy: 0 };
  const g = p.goal;
  if (Math.hypot(gx - g.x, gy - g.y) > LOST) {
    [g.x, g.y] = [gx, gy];
  }
  const k = 1 - Math.exp(-dt * FOLLOW);
  // How far the average trails is how fast it is going.
  g.vx += ((gx - g.x) * FOLLOW - g.vx) * k;
  g.vy += ((gy - g.y) * FOLLOW - g.vy) * k;
  g.x += (gx - g.x) * k;
  g.y += (gy - g.y) * k;
}

/** Taking off, coming in to land, braking or parked. */
function onGround(
  p: Plane,
  strip: Strip,
  kind: "fighter" | "cargo",
  set: FlightSettings,
  dt: number,
): void {
  const w = strip.runway;
  if (p.phase === "takeoff") {
    if (p.t < 0) {
      taxi(p, strip, smooth(1 + p.t / TAXI_SECONDS));
      settle(p, strip, 0, dt);
      return;
    }
    const k = Math.min(1, p.t / p.span);
    onStrip(p, strip, ...runs(p, w).off, k * k);
    settle(p, strip, k > 0.75 ? 0.16 : 0, dt);
    const run =
      Math.hypot(w.end[0] - w.start[0], w.end[1] - w.start[1]) *
      strip.pose.scale;
    p.speed = (2 * k * run) / p.span;
    if (k >= 1) enter(p, "air");
    return;
  }
  if (p.phase === "approach") {
    if (!p.final && !lineUp(p, strip, kind, set, dt)) return;
    glide(p, strip, set, dt);
    if (p.t >= p.span) enter(p, "rollout", STOP_SECONDS);
    return;
  }
  const k = p.phase === "parked" ? 1 : Math.min(1, p.t / p.span);
  onStrip(p, strip, ...runs(p, w).down, 1 - (1 - k) ** 2);
  settle(p, strip, 0, dt);
  p.speed = 0;
  p.rate = 0;
  p.climb = 0;
  if (p.phase === "rollout" && k >= 1) enter(p, "parked");
}

/** The wings lean with the turn, and only then. */
function lean(p: Plane, set: FlightSettings, dt: number): void {
  const bank = clamp(
    Math.atan(p.rate * (0.45 + p.speed * 0.035)),
    -set.maxBank,
    set.maxBank,
  );
  p.roll += (bank - p.roll) * (1 - Math.exp(-dt * 4));
}

function cruiseOn(
  p: Plane,
  kind: "fighter" | "cargo",
  cruise: number,
  set: FlightSettings,
  dt: number,
): void {
  const { x, y, vx, vy } = p.goal!;
  // Where the simulation is now: the average trails it by 1 / FOLLOW.
  const dx = x + vx / FOLLOW - p.x;
  const dy = y + vy / FOLLOW - p.y;
  const d = Math.hypot(dx, dy);
  if (d > LOST) {
    p.x += dx;
    p.y += dy;
    p.yaw = Math.atan2(vy, vx);
    p.speed = Math.hypot(vx, vy);
    p.rate = 0;
    return;
  }
  const pace = Math.hypot(vx, vy);
  steer(p, dx + vx * LEAD, dy + vy * LEAD, TURN[kind], dt);

  const ahead = dx * Math.cos(p.yaw) + dy * Math.sin(p.yaw);
  const want = clamp(
    pace + ahead * 0.9,
    Math.max(STALL, pace * 0.6),
    Math.max(STALL * 1.6, pace * 1.6 + d * 0.3),
  );
  p.speed += (want - p.speed) * (1 - Math.exp(-dt * 2));
  p.yaw += p.rate * dt;
  p.x += Math.cos(p.yaw) * p.speed * dt;
  p.y += Math.sin(p.yaw) * p.speed * dt;
  lean(p, set, dt);

  climbTo(p, cruise, 12, dt);
}

/** Turn towards a point (ax, ay) away, no faster than `most`. */
function steer(
  p: Plane,
  ax: number,
  ay: number,
  most: number,
  dt: number,
): void {
  let off = angleTo(p.yaw, Math.atan2(ay, ax));
  // Nearly behind it either way round will do: go on the way it is turning.
  if (Math.abs(off) > 1.9 && off * p.rate < 0 && Math.abs(p.rate) > 0.15) {
    off = -off;
  }
  // Too close to mean anything: hold the turn instead of twitching round it.
  const near = smooth(Math.hypot(ax, ay) / 5);
  const turn = clamp(off * STEER, -most, most) * near + p.rate * (1 - near);
  p.rate += (turn - p.rate) * (1 - Math.exp(-dt * 7));
}

/** No steeper than about 20 degrees, eased into and out of. */
function climbTo(p: Plane, h: number, most: number, dt: number): void {
  const steep = Math.min(12, p.speed * 0.36);
  const climb = clamp((h - p.h) * 1.1, -steep, Math.min(most, steep));
  p.climb += (climb - p.climb) * (1 - Math.exp(-dt * 4.5));
  p.h += Math.min(most, p.climb) * dt;
  const nose = Math.atan2(p.climb, Math.max(STALL, p.speed));
  p.pitch += (nose - p.pitch) * (1 - Math.exp(-dt * 5));
}

/**
 * Fly round until the strip lies ahead: past it on one side if need be, then
 * onto its centre line. True once it is lined up.
 */
function lineUp(
  p: Plane,
  strip: Strip,
  kind: "fighter" | "cargo",
  set: FlightSettings,
  dt: number,
): boolean {
  const { end, yaw, speed } = touchdown(p, strip);
  const c = Math.cos(yaw);
  const s = Math.sin(yaw);
  const rx = p.x - end[0];
  const ry = p.y - end[1];
  const before = -(rx * c + ry * s);
  const aside = ry * c - rx * s;
  const d = Math.hypot(rx, ry);
  if (
    (before > 12 &&
      before < 50 &&
      Math.abs(aside) < 1.5 + before * 0.2 &&
      Math.abs(angleTo(p.yaw, yaw)) < 0.45) ||
    p.t > 16
  ) {
    enter(p, "approach", clamp((d * 2.1) / (p.speed + speed), 0.8, 6));
    p.t = dt;
    p.final = true;
    return true;
  }
  let back = before * 0.55;
  let side = 0;
  if (p.out ? before > 34 : before < 11) p.out = !p.out;
  if (p.out) {
    // Far enough aside to turn back onto the line in one half circle.
    back = 46;
    side = ((aside < 0 ? -1 : 1) * 36) / TURN[kind];
  }
  steer(
    p,
    -c * back - s * side - rx,
    -s * back + c * side - ry,
    TURN[kind],
    dt,
  );
  const want = clamp(d * 0.6, 16, Math.max(40, p.from.speed));
  p.speed += (want - p.speed) * (1 - Math.exp(-dt * 1.6));
  p.yaw += p.rate * dt;
  p.x += Math.cos(p.yaw) * p.speed * dt;
  p.y += Math.sin(p.yaw) * p.speed * dt;
  lean(p, set, dt);
  climbTo(p, end[2] + 8 + d * 0.12, 0, dt);
  return false;
}

/** From its course in the air onto the end of the strip, in one curve. */
function glide(p: Plane, strip: Strip, set: FlightSettings, dt: number): void {
  const k = Math.min(1, p.t / p.span);
  const f = p.from;
  const { end, yaw, speed } = touchdown(p, strip);
  const v0 = Math.max(STALL, f.speed) * p.span;
  const v1 = speed * p.span;
  const at = curve(
    [f.x, f.y],
    [Math.cos(f.yaw) * v0, Math.sin(f.yaw) * v0],
    [end[0], end[1]],
    [Math.cos(yaw) * v1, Math.sin(yaw) * v1],
    k,
  );
  const was = p.yaw;
  p.x = at.x;
  p.y = at.y;
  p.yaw = Math.atan2(at.dy, at.dx);
  p.speed = Math.hypot(at.dx, at.dy) / p.span;
  p.rate = angleTo(was, p.yaw) / dt;
  // Wings level again before the wheels touch.
  const left = 1 - smooth((k - 0.7) / 0.3);
  p.rate *= left;
  lean(p, set, dt);
  // Most of the height goes early; the last of it is a shallow flare.
  const h = end[2] + (f.h - end[2]) * (1 - smooth(k * 1.04)) ** 1.2;
  p.climb = (h - p.h) / dt;
  p.h = h;
  const nose = k > 0.85 ? 0.08 : Math.atan2(p.climb, Math.max(6, p.speed));
  p.pitch += (clamp(nose, -0.3, 0.1) - p.pitch) * (1 - Math.exp(-dt * 5));
}

/** Height to hold over ground `below` tiles high, for either kind. */
export function cruiseHeight(
  kind: "fighter" | "cargo",
  below: number,
  set: FlightSettings,
): number {
  const base = kind === "fighter" ? set.fighterHeight : set.cargoHeight;
  return Math.max(base + below * set.terrainFollow, below + set.clearance);
}
