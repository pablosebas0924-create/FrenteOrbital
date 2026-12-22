/**
 * Ships — how vessels are drawn moving. The simulation moves them from tile
 * to tile; here each one sails a smoothed version of that course some way
 * behind it: it gathers way and loses it slowly, turns no faster than its
 * size allows and heels a little in the turn. Its place is always on the
 * smoothed course, so there is nothing to hunt for and it can't weave.
 * `keepClear` then moves the hulls drawn off the shore and off each other.
 * Looks only: nothing goes back.
 */

import { angleTo } from "./RailGuns";

export interface HullClass {
  /** Beam as a share of the length. */
  beam: number;
  /** Tiles per second squared. */
  accel: number;
  brake: number;
  /** Fastest turn, in radians per second. */
  turn: number;
  /** Radians of heel in a hard turn, and of rolling in the swell. */
  heel: number;
  swell: number;
}

export const HULLS = {
  boat: {
    beam: 0.3,
    accel: 11,
    brake: 13,
    turn: 1.9,
    heel: 0.09,
    swell: 0.014,
  },
  cargo: {
    beam: 0.17,
    accel: 7,
    brake: 8,
    turn: 1.3,
    heel: 0.04,
    swell: 0.007,
  },
  warship: {
    beam: 0.13,
    accel: 8,
    brake: 9,
    turn: 1.25,
    heel: 0.07,
    swell: 0.009,
  },
  carrier: {
    beam: 0.27,
    accel: 4,
    brake: 4.5,
    turn: 0.75,
    heel: 0.025,
    swell: 0.004,
  },
  submarine: {
    beam: 0.12,
    accel: 7,
    brake: 8,
    turn: 1.25,
    heel: 0.04,
    swell: 0.004,
  },
} as const satisfies Record<string, HullClass>;

export interface Ship {
  id: number;
  hull: HullClass;
  /** Length drawn, in tiles, before `fit`. */
  len: number;
  /** Where it is on its smoothed course. */
  x: number;
  y: number;
  yaw: number;
  speed: number;
  /** Radians per second. */
  rate: number;
  pitch: number;
  roll: number;
  /** Moved aside to keep clear of land and other hulls. */
  offX: number;
  offY: number;
  /** Below 1 where the water is too narrow for the hull. */
  fit: number;
  /** What the three above are easing towards. */
  goalX: number;
  goalY: number;
  goalFit: number;
  /** Where it will be in a moment, to give way in time. */
  nextX: number;
  nextY: number;
  nextYaw: number;
  /** The simulated course: x, y, distance along it, from behind the ship on. */
  course: number[];
  /** How far along the course it is. */
  at: number;
  /** Half the length of course each point is averaged over. */
  round: number;
  /** The simulated speed, evened out. */
  pace: number;
  /** The route it follows; -1 without one. */
  plan: number;
  /** What is left of a jump in its course, fading away. */
  slipX: number;
  slipY: number;
}

/** The rest of a ship's way, where the game has told it: x, y, x, y… */
export interface Route {
  /** Changes when the ship is sent another way. */
  plan: number;
  points: readonly number[];
}
/** How many tiles of its route a ship is shown. */
export const ROUTE_AHEAD = 30;

/** Is there land (or a quay) at a map position? */
export type LandAt = (x: number, y: number) => boolean;

export function launchShip(
  id: number,
  hull: HullClass,
  len: number,
  x: number,
  y: number,
  yaw: number,
): Ship {
  return {
    id,
    hull,
    len,
    x,
    y,
    yaw,
    speed: 0,
    rate: 0,
    pitch: 0,
    roll: 0,
    offX: 0,
    offY: 0,
    fit: 1,
    goalX: 0,
    goalY: 0,
    goalFit: 1,
    nextX: x,
    nextY: y,
    nextYaw: yaw,
    course: [x, y, 0],
    at: 0,
    round: 0,
    pace: 0,
    plan: -1,
    slipX: 0,
    slipY: 0,
  };
}

/** Points of the course closer together than this are left out. */
const SPACING = 0.45;
const SMALLEST = 0.4;
/** Motion is worked out in steps no longer than this, whatever the FPS. */
const STEP = 1 / 60;
/** How sharply the helm answers, in 1/s; critically damped. */
const HELM = 4.5;
/** Seconds ahead that ships look to give way to each other. */
const FORESIGHT = 0.45;

const clamp = (v: number, a: number, b: number) => Math.min(b, Math.max(a, v));

/** Put a ship on its simulated position at once, under way at `pace`. */
export function snapShip(
  s: Ship,
  x: number,
  y: number,
  yaw: number,
  pace = 0,
): void {
  s.x = s.nextX = x;
  s.y = s.nextY = y;
  s.yaw = s.nextYaw = yaw;
  s.speed = s.pace = pace;
  s.rate = 0;
  s.course.length = 0;
  s.course.push(x, y, 0);
  s.at = 0;
  s.round = 0;
  s.plan = -1;
  s.slipX = s.slipY = 0;
}

/** Bell-shaped weights over the stretch a point is averaged over. */
const SAMPLES = 33;
const WEIGHTS = Array.from(
  { length: SAMPLES },
  (_, i) => 1 + Math.cos(((i + 0.5) / SAMPLES) * 2 * Math.PI - Math.PI),
);

/** The course `at` this far along, corners rounded over `round` each way. */
export function onCourse(
  c: number[],
  at: number,
  round: number,
): [number, number] {
  const end = c[c.length - 1];
  at = clamp(at, c[2], end);
  // Its ends are where the simulation has them.
  const w = Math.min(round, at - c[2], end - at);
  let i = 0;
  let x = 0;
  let y = 0;
  for (let k = 0; k < SAMPLES; k++) {
    const d = at + (((k + 0.5) / SAMPLES) * 2 - 1) * w;
    while (i + 6 < c.length && c[i + 5] < d) i += 3;
    let px = c[i];
    let py = c[i + 1];
    if (i + 3 < c.length) {
      const f = clamp((d - c[i + 2]) / (c[i + 5] - c[i + 2] || 1), 0, 1);
      px += (c[i + 3] - px) * f;
      py += (c[i + 4] - py) * f;
    }
    x += px * WEIGHTS[k];
    y += py * WEIGHTS[k];
  }
  return [x / SAMPLES, y / SAMPLES];
}

/** Add the simulated position to the course, and drop what isn't needed. */
function chart(s: Ship, gx: number, gy: number): void {
  const c = s.course;
  const n = c.length;
  // The last point is the live one: it moves until it is far enough along.
  if (n >= 6) {
    const step = Math.hypot(gx - c[n - 6], gy - c[n - 5]);
    if (Math.hypot(c[n - 3] - c[n - 6], c[n - 2] - c[n - 5]) < SPACING) {
      c[n - 3] = gx;
      c[n - 2] = gy;
      c[n - 1] = c[n - 4] + step;
    } else {
      const d = Math.hypot(gx - c[n - 3], gy - c[n - 2]);
      if (d > 1e-4) c.push(gx, gy, c[n - 1] + d);
    }
  } else {
    const d = Math.hypot(gx - c[n - 3], gy - c[n - 2]);
    if (d > 1e-4) c.push(gx, gy, c[n - 1] + d);
  }
  while (c.length > 6 && c[5] < s.at - 20) c.splice(0, 3);

  // Turned back past the ship: no need to sail out to the turn and back.
  for (let i = c.length - 3; i > 0 && c[i + 2] > s.at + 5; i -= 3) {
    if (Math.hypot(c[i] - s.x, c[i + 1] - s.y) > 1.3) continue;
    s.slipX += s.x - c[i];
    s.slipY += s.y - c[i + 1];
    c.splice(0, i);
    s.at = c[2];
    s.round = 0;
    return;
  }
}

/**
 * Sail dt seconds after the simulated position (gx, gy), which moves at
 * `pace` tiles a second. `time` drives the swell. Corners are not rounded
 * across `land`. With its `route` known it sails right by the simulated
 * ship; without, as far behind as it takes to even out the zigzag.
 */
export function sail(
  s: Ship,
  gx: number,
  gy: number,
  pace: number,
  time: number,
  dt: number,
  land?: LandAt,
  route: Route | null = null,
): void {
  chart(s, gx, gy);
  const c = s.course;
  const known = c.length;
  const sim = c[known - 1];
  if (route !== null) {
    const { points } = route;
    for (let i = 0; i + 1 < points.length; i += 2) {
      const n = c.length;
      const d = Math.hypot(points[i] - c[n - 3], points[i + 1] - c[n - 2]);
      if (d > 0.01) c.push(points[i], points[i + 1], c[n - 1] + d);
    }
  }
  const plan = route?.plan ?? -1;
  if (plan !== s.plan) {
    // Another way from here on: over to it little by little.
    const [x, y] = onCourse(c, s.at, s.round);
    s.slipX = s.x - x;
    s.slipY = s.y - y;
    s.plan = plan;
  }
  const round = rounding(s, land);
  const steps = Math.max(1, Math.ceil(dt / STEP - 1e-6));
  for (let i = 0; i < steps; i++) step(s, pace, round, sim, dt / steps);
  c.length = known;

  const h = s.hull;
  const seed = s.id * 1.7;
  const roll =
    (s.rate / h.turn) * clamp(s.speed / 8, 0, 1) * h.heel +
    h.swell *
      (Math.sin(time * 0.8 + seed) + 0.4 * Math.sin(time * 1.27 + seed * 2.3));
  const pitch = h.swell * 0.4 * Math.sin(time * 0.63 + seed * 1.3);
  const k = 1 - Math.exp(-dt * 2.5);
  s.roll += (roll - s.roll) * k;
  s.pitch += (pitch - s.pitch) * k;
}

/** How far from its corners the course ahead can be rounded off the land. */
function rounding(s: Ship, land?: LandAt): number {
  let round = widest(s);
  for (; land !== undefined && round > 0.4; round *= 0.6) {
    let dry = false;
    for (let d = 0; d <= 9 && !dry; d += 0.75) {
      const [x, y] = onCourse(s.course, s.at + d, round);
      dry = land(x, y);
    }
    if (!dry) break;
  }
  return round;
}

/**
 * Corners are rounded over about a ship's length; over more with the route
 * known, as the long steps of a slanting one take more evening out.
 */
const widest = (s: Ship) =>
  s.plan === -1 ? clamp(s.len * 0.7, 4, 8.5) : clamp(s.len * 1.2, 13, 16);

/** One step; `sim` is how far along the course the simulated ship is. */
function step(
  s: Ship,
  pace: number,
  round: number,
  sim: number,
  dt: number,
): void {
  const c = s.course;
  const h = s.hull;
  const end = c[c.length - 1];
  const left = end - s.at;
  s.pace += (pace - s.pace) * (1 - Math.exp(-dt * 3));

  s.round += clamp(round - s.round, -14 * dt, 4 * dt);

  // The helm answers late by 2/HELM seconds, so it is put over that early,
  // but never on the last few tiles, whose zigzag isn't evened out yet.
  const early = Math.max(
    s.at,
    Math.min(s.at + (s.speed * 2) / HELM, end - s.round - 1),
  );
  const [ax, ay] = onCourse(c, Math.max(s.at, early - 1), s.round);
  const [bx, by] = onCourse(c, Math.max(s.at + 2.5, early + 1), s.round);
  const known =
    left > (s.at < 4 ? 4.5 : 2.5) && Math.hypot(bx - ax, by - ay) > 0.3;
  const off = known ? angleTo(s.yaw, Math.atan2(by - ay, bx - ax)) : 0;

  // At a steady pace it stays `lag` behind; a stop is braked for.
  const lag = s.plan === -1 ? widest(s) + 3 : 1.5;
  const behind = sim - s.at;
  let want = Math.max(0, s.pace + (behind - lag) * 0.9);
  // With the simulated ship at rest it comes all the way in.
  if (pace < 0.1 && s.plan === -1) want = Math.max(want, 4);
  want = Math.min(want, Math.sqrt(1.6 * h.brake * left), left * 3);
  // It doesn't sail sideways: way comes off until the bow has come round.
  want *= Math.max(0, Math.cos(clamp(off * 1.15, -1.5, 1.5)));
  const hurry = 1 + Math.max(0, behind - lag * 2) / 12;
  s.speed += clamp(want - s.speed, -h.brake * dt, h.accel * hurry * dt);
  s.at = Math.min(end, s.at + s.speed * dt);

  // Critically damped, so it comes to its heading without swinging past it.
  const push = HELM * HELM * off - 2 * HELM * s.rate;
  s.rate = clamp(s.rate + push * dt, -h.turn, h.turn);
  s.yaw += s.rate * dt;

  const fade = Math.exp(-dt * 1.6);
  s.slipX *= fade;
  s.slipY *= fade;
  const [x, y] = onCourse(c, s.at, s.round);
  s.x = x + s.slipX;
  s.y = y + s.slipY;
  const soon = onCourse(c, s.at + s.speed * FORESIGHT, s.round);
  s.nextX = soon[0] + s.slipX;
  s.nextY = soon[1] + s.slipY;
  s.nextYaw = s.yaw + s.rate * FORESIGHT;
}

/** Points along the hull's sides that must stay on water: along, across. */
const PROBES: readonly (readonly [number, number])[] = [
  [0.48, 0],
  [0.25, 0.5],
  [0.25, -0.5],
  [-0.1, 0.5],
  [-0.1, -0.5],
  [-0.46, 0.45],
  [-0.46, -0.45],
];

/** Push of the shore on a hull at (x, y), and how many probes touch it. */
function shore(
  s: Ship,
  x: number,
  y: number,
  size: number,
  land: LandAt,
): [number, number, number] {
  const c = Math.cos(s.yaw);
  const n = Math.sin(s.yaw);
  let px = 0;
  let py = 0;
  let hits = 0;
  for (const [a, b] of PROBES) {
    const fx = a * size;
    const fy = b * size * s.hull.beam;
    const dx = c * fx - n * fy;
    const dy = n * fx + c * fy;
    if (!land(x + dx, y + dy)) continue;
    const l = Math.hypot(dx, dy) || 1;
    px -= dx / l;
    py -= dy / l;
    hits++;
  }
  return [px, py, hits];
}

/** Closest approach of two hulls' centre lines: distance and direction. */
function gap(
  a: Ship,
  ax: number,
  ay: number,
  b: Ship,
  bx: number,
  by: number,
): [number, number, number] {
  const ha = a.len * a.fit * (0.5 - a.hull.beam * 0.5);
  const hb = b.len * b.fit * (0.5 - b.hull.beam * 0.5);
  const ux = Math.cos(a.yaw);
  const uy = Math.sin(a.yaw);
  const vx = Math.cos(b.yaw);
  const vy = Math.sin(b.yaw);
  let best = Infinity;
  let gx = 1;
  let gy = 0;
  const test = (s: number, t: number) => {
    const dx = ax + ux * s - bx - vx * t;
    const dy = ay + uy * s - by - vy * t;
    const d = Math.hypot(dx, dy);
    if (d < best) {
      best = d;
      gx = dx;
      gy = dy;
    }
  };
  // The nearest points of two segments: from each end onto the other, or
  // where they cross.
  for (const s of [-ha, ha]) {
    const wx = ax + ux * s - bx;
    const wy = ay + uy * s - by;
    test(s, clamp(wx * vx + wy * vy, -hb, hb));
  }
  for (const t of [-hb, hb]) {
    const wx = bx + vx * t - ax;
    const wy = by + vy * t - ay;
    test(clamp(wx * ux + wy * uy, -ha, ha), t);
  }
  const cross = ux * vy - uy * vx;
  if (Math.abs(cross) > 1e-4) {
    const wx = bx - ax;
    const wy = by - ay;
    const s = (wx * vy - wy * vx) / cross;
    const t = (wx * uy - wy * ux) / cross;
    if (Math.abs(s) < ha && Math.abs(t) < hb) {
      // Crossed: out sideways, the way the middles already lie.
      gx = ax - bx;
      gy = ay - by;
      best = 0;
    }
  }
  return [best, gx, gy];
}

/** Room two hulls need between their centre lines. */
export function berth(a: Ship, b: Ship): number {
  return (
    ((a.len * a.fit * a.hull.beam + b.len * b.fit * b.hull.beam) / 2) * 1.12 +
    0.1
  );
}

/** How far apart two ships' centre lines are drawn. */
export function hullGap(a: Ship, b: Ship): number {
  return gap(a, a.x + a.offX, a.y + a.offY, b, b.x + b.offX, b.y + b.offY)[0];
}

/** Furthest a hull is moved off its course, in tiles. */
const MOST_OFF = 11;
/** How quickly a hull is seen to give way, in 1/s. */
const YIELD = 5;

/** A hull as the solver places it: now, and where it will be in a moment. */
function placed(s: Ship, soon: boolean): Ship {
  return {
    ...s,
    x: (soon ? s.nextX : s.x) + s.goalX,
    y: (soon ? s.nextY : s.y) + s.goalY,
    yaw: soon ? s.nextYaw : s.yaw,
    fit: s.goalFit,
  };
}

/**
 * Move the hulls clear of the land and of each other. The room each needs is
 * worked out on its goal, which holds still while it does the job; what is
 * drawn eases towards it, so nothing twitches along a shore or in a crowd.
 */
export function keepClear(
  ships: readonly Ship[],
  land: LandAt,
  dt: number,
): void {
  // Only those in the same part of the sea can touch.
  const cell = 24;
  const near = new Map<string, Ship[]>();
  for (const s of ships) {
    const k = `${Math.floor(s.x / cell)},${Math.floor(s.y / cell)}`;
    const l = near.get(k);
    if (l === undefined) near.set(k, [s]);
    else l.push(s);
  }
  const pairs: [Ship, Ship][] = [];
  const rivals = new Map<Ship, Ship[]>();
  for (const s of ships) {
    const cx = Math.floor(s.x / cell);
    const cy = Math.floor(s.y / cell);
    for (let j = -1; j <= 1; j++) {
      for (let i = -1; i <= 1; i++) {
        for (const o of near.get(`${cx + i},${cy + j}`) ?? []) {
          if (o.id <= s.id) continue;
          const reach = (s.len + o.len) / 2 + 2 * MOST_OFF;
          if (Math.hypot(o.x - s.x, o.y - s.y) > reach) continue;
          pairs.push([s, o]);
          for (const [a, b] of [
            [s, o],
            [o, s],
          ]) {
            const l = rivals.get(a);
            if (l === undefined) rivals.set(a, [b]);
            else l.push(b);
          }
        }
      }
    }
  }

  const ashore = (s: Ship, dx = 0, dy = 0): number => {
    const size = s.len * s.goalFit;
    return shore(s, s.x + s.goalX + dx, s.y + s.goalY + dy, size, land)[2];
  };
  /** Room missing between two, and which way `a` gives it, or null. */
  const clash = (
    a: Ship,
    b: Ship,
    room: number,
  ): [number, number, number] | null => {
    const reach = (a.len + b.len) * 0.56 + 0.2;
    let worst: [number, number, number] | null = null;
    for (const soon of [false, true]) {
      const dx = (soon ? a.nextX - b.nextX : a.x - b.x) + a.goalX - b.goalX;
      const dy = (soon ? a.nextY - b.nextY : a.y - b.y) + a.goalY - b.goalY;
      if (dx * dx + dy * dy > reach * reach) continue;
      const pa = placed(a, soon);
      const pb = placed(b, soon);
      const need = berth(pa, pb) * room;
      const [d, gx, gy] = gap(pa, pa.x, pa.y, pb, pb.x, pb.y);
      if (d < need && (worst === null || need - d > worst[0])) {
        worst = [need - d, gx, gy];
      }
    }
    return worst;
  };
  const crowded = (s: Ship): boolean =>
    ashore(s) > 0 ||
    (rivals.get(s) ?? []).some((o) => clash(s, o, 1.08) !== null);

  const move = (s: Ship, dx: number, dy: number): void => {
    let nx = s.goalX + dx;
    let ny = s.goalY + dy;
    const l = Math.hypot(nx, ny);
    if (l > MOST_OFF) {
      nx *= MOST_OFF / l;
      ny *= MOST_OFF / l;
    }
    if (ashore(s, nx - s.goalX, ny - s.goalY) > ashore(s)) return;
    s.goalX = nx;
    s.goalY = ny;
  };
  /** A step off the shore it touches; false when there is none to take. */
  const offShore = (s: Ship): boolean => {
    const x = s.x + s.goalX;
    const y = s.y + s.goalY;
    const [px, py, hits] = shore(s, x, y, s.len * s.goalFit, land);
    const l = Math.hypot(px, py);
    if (hits === 0 || l <= 0.3) return false;
    const { goalX, goalY } = s;
    move(s, (px / l) * 0.3, (py / l) * 0.3);
    return s.goalX !== goalX || s.goalY !== goalY;
  };

  // Back to its course and its size, where that touches nothing.
  const ease = Math.exp(-dt * 0.9);
  for (const s of ships) {
    const { goalX, goalY, goalFit } = s;
    if (goalX === 0 && goalY === 0 && goalFit === 1) continue;
    s.goalX *= ease;
    s.goalY *= ease;
    if (Math.hypot(s.goalX, s.goalY) < 0.01) s.goalX = s.goalY = 0;
    if (crowded(s)) {
      s.goalX = goalX;
      s.goalY = goalY;
    }
    if (goalFit === 1) continue;
    // Room to spare first, or it would grow and shrink for ever.
    const { goalX: x, goalY: y } = s;
    s.goalFit = Math.min(1, goalFit * 1.12);
    for (let i = 0; i < 6 && offShore(s); i++);
    if (crowded(s)) {
      s.goalX = x;
      s.goalY = y;
      s.goalFit = goalFit;
    } else {
      s.goalFit = Math.min(1, goalFit + dt * 0.25);
    }
  }

  for (let round = 0; round < 6; round++) {
    for (const s of ships) {
      for (let i = 0; i < 4 && offShore(s); i++);
    }
    let touching = false;
    for (const [a, b] of pairs) {
      const hit = clash(a, b, 1);
      if (hit === null) continue;
      touching = true;
      let [, ux, uy] = hit;
      let l = Math.hypot(ux, uy);
      if (l < 0.05) {
        // One on top of the other: apart sideways, always the same way.
        ux = -Math.sin(a.yaw);
        uy = Math.cos(a.yaw);
        l = 1;
      }
      // The lighter one gives way more.
      const share = b.len / (a.len + b.len);
      const by = hit[0] * 1.02;
      move(a, (ux / l) * by * share, (uy / l) * by * share);
      move(b, (-ux / l) * by * (1 - share), (-uy / l) * by * (1 - share));
    }
    if (!touching && round > 1) break;
  }
  // No room left to give way: whatever still touches is drawn smaller.
  for (let round = 0; round < 8; round++) {
    let touching = false;
    for (const [a, b] of pairs) {
      if (a.goalFit <= SMALLEST && b.goalFit <= SMALLEST) continue;
      if (clash(a, b, 0.9) === null) continue;
      touching = true;
      a.goalFit = Math.max(SMALLEST, a.goalFit * 0.93);
      b.goalFit = Math.max(SMALLEST, b.goalFit * 0.93);
    }
    if (!touching) break;
  }
  const k = 1 - Math.exp(-dt * YIELD);
  for (const s of ships) {
    for (let i = 0; i < 12 && s.goalFit > SMALLEST; i++) {
      if (ashore(s) === 0) break;
      s.goalFit = Math.max(SMALLEST, s.goalFit * 0.93);
    }
    s.offX += (s.goalX - s.offX) * k;
    s.offY += (s.goalY - s.offY) * k;
    s.fit += (s.goalFit - s.fit) * k;
  }
}
