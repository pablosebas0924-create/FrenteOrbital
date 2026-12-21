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
  rate: number;
  /** 0 on the ground … 1 drawn at its full size, in the air. */
  size: number;
  phase: Phase;
  /** Seconds in this phase, and how long it lasts where that is fixed. */
  t: number;
  span: number;
  /** Where the approach began. */
  from: { x: number; y: number; h: number; yaw: number };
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
const TURN = { fighter: 2.1, cargo: 1.1 };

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
    size: 1,
    phase: "air",
    t: 0,
    span: 0,
    from: { x, y, h, yaw },
  };
}

function enter(p: Plane, phase: Phase, span = 0): void {
  p.phase = phase;
  p.t = 0;
  p.span = span;
  p.from = { x: p.x, y: p.y, h: p.h, yaw: p.yaw };
}

/** Put a plane at the start of its take-off run. */
export function takeOff(p: Plane, strip: Strip): void {
  const parked = p.phase === "parked" || p.phase === "rollout";
  enter(p, "takeoff", ROLL_SECONDS);
  if (parked) p.t = -TAXI_SECONDS;
  else onStrip(p, strip, strip.runway.start, strip.runway.end, 0);
  p.speed = 0;
  p.rate = 0;
  if (!parked) p.size = 0;
}

/** Turn for home: down the glide path to the strip. */
export function comeIn(p: Plane, strip: Strip): void {
  if (p.phase !== "air") return;
  const [tx, ty] = onModel(strip.pose, [...strip.runway.touch, 0]);
  const d = Math.hypot(tx - p.x, ty - p.y);
  enter(p, "approach", clamp(d / Math.max(16, p.speed), 1.3, 4));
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
  p.pitch = 0;
  p.roll = pose.roll;
}

/**
 * Fly dt seconds after the simulated position (gx, gy) moving at `pace` tiles
 * a second. `cruise` is the height to hold here; `strip` its home or null.
 */
export function fly(
  p: Plane,
  kind: "fighter" | "cargo",
  gx: number,
  gy: number,
  pace: number,
  cruise: number,
  strip: Strip | null,
  set: FlightSettings,
  dt: number,
): void {
  p.t += dt;
  const flying =
    p.phase === "air" || (p.phase === "approach" && p.t < p.span * 0.35);
  p.size += ((flying ? 1 : 0) - p.size) * (1 - Math.exp(-dt * 2.2));
  if (strip === null && p.phase !== "air") enter(p, "air");
  if (strip !== null && p.phase !== "air") {
    const w = strip.runway;
    if (p.phase === "takeoff") {
      if (p.t < 0) {
        const k = smooth(1 + p.t / TAXI_SECONDS);
        const { x, y, yaw } = p.from;
        onStrip(p, strip, w.start, w.end, 0);
        p.x = x + (p.x - x) * k;
        p.y = y + (p.y - y) * k;
        p.yaw = yaw + angleTo(yaw, p.yaw) * k;
        return;
      }
      const k = Math.min(1, p.t / p.span);
      onStrip(p, strip, w.start, w.end, k * k);
      p.pitch = 0.16 * smooth((k - 0.75) * 4);
      const run =
        Math.hypot(w.end[0] - w.start[0], w.end[1] - w.start[1]) *
        strip.pose.scale;
      p.speed = (2 * k * run) / p.span;
      if (k >= 1) enter(p, "air");
      return;
    }
    if (p.phase === "approach") {
      glide(p, strip);
      if (p.t >= p.span) enter(p, "rollout", STOP_SECONDS);
      return;
    }
    const k = p.phase === "parked" ? 1 : Math.min(1, p.t / p.span);
    onStrip(p, strip, w.touch, w.stop, 1 - (1 - k) ** 2);
    p.speed = 0;
    if (p.phase === "rollout" && k >= 1) enter(p, "parked");
    return;
  }

  const dx = gx - p.x;
  const dy = gy - p.y;
  const d = Math.hypot(dx, dy);
  const off = d < 0.4 ? 0 : angleTo(p.yaw, Math.atan2(dy, dx));
  const ahead = d * Math.cos(off);
  const most = TURN[kind];
  // Some way behind the simulation at a steady pace; catches up when left.
  const want = clamp(
    pace + (ahead - 2) * 1.5,
    Math.max(6, pace * 0.55),
    Math.max(14, pace * 1.7 + d * 0.5),
  );
  p.speed += (want - p.speed) * (1 - Math.exp(-dt * 2.6));
  const turn = clamp(off * 2.6, -most, most);
  p.rate += (turn - p.rate) * (1 - Math.exp(-dt * 5));
  p.yaw += p.rate * dt;
  p.x += Math.cos(p.yaw) * p.speed * dt;
  p.y += Math.sin(p.yaw) * p.speed * dt;
  // Drawn in rather than left circling round a point it can't reach.
  if (d > 9) {
    const k = (1 - Math.exp(-dt * 2.2)) * ((d - 9) / d);
    p.x += dx * k;
    p.y += dy * k;
  }
  const bank = clamp(
    Math.atan(p.rate * (0.45 + p.speed * 0.035)),
    -set.maxBank,
    set.maxBank,
  );
  p.roll += (bank - p.roll) * (1 - Math.exp(-dt * 4.5));
  const was = p.h;
  const climb = clamp((cruise - p.h) * 1.1, -14, 11);
  p.h += climb * dt;
  const nose = Math.atan2(p.h - was, Math.max(4, p.speed) * Math.max(dt, 1e-3));
  p.pitch += (clamp(nose, -0.45, 0.5) - p.pitch) * (1 - Math.exp(-dt * 5));
}

/** A curve from where the approach began onto the end of the strip. */
function glide(p: Plane, strip: Strip): void {
  const w = strip.runway;
  const k = Math.min(1, p.t / p.span);
  const end = onModel(strip.pose, [...w.touch, w.z]);
  const on = onModel(strip.pose, [...w.stop, w.z]);
  const yaw1 = Math.atan2(on[1] - end[1], on[0] - end[0]);
  const f = p.from;
  const reach = Math.hypot(end[0] - f.x, end[1] - f.y);
  const m = Math.max(6, reach * 1.1);
  const at = (t: number): [number, number] => {
    const t2 = t * t;
    const t3 = t2 * t;
    const a = 2 * t3 - 3 * t2 + 1;
    const b = t3 - 2 * t2 + t;
    const c = 3 * t2 - 2 * t3;
    const d = t3 - t2;
    return [
      a * f.x + b * Math.cos(f.yaw) * m + c * end[0] + d * Math.cos(yaw1) * m,
      a * f.y + b * Math.sin(f.yaw) * m + c * end[1] + d * Math.sin(yaw1) * m,
    ];
  };
  const [x, y] = at(k);
  const [nx, ny] = at(Math.min(1, k + 0.02));
  const [lx, ly] = at(Math.max(0, k - 0.02));
  const yaw = k > 0.98 ? yaw1 : Math.atan2(ny - ly, nx - lx);
  const turn = angleTo(p.yaw, yaw);
  p.roll += (clamp(turn * 9, -0.9, 0.9) * (1 - k) - p.roll) * 0.25;
  p.x = x;
  p.y = y;
  p.yaw = yaw;
  // Most of the height goes early; the last of it is a shallow flare.
  p.h = end[2] + (f.h - end[2]) * (1 - smooth(k * 1.08)) ** 1.2;
  p.pitch = k > 0.8 ? 0.08 : -0.12 * smooth(k * 4);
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
