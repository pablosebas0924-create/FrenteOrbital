/**
 * Ships — how vessels are drawn moving. The simulation moves them from tile
 * to tile; here each one has a hull with some inertia that sails after its
 * simulated position: it gathers way and loses it slowly, turns on a circle
 * its size asks for and heels in the turn. `keepClear` then moves the hulls
 * drawn off the shore and off each other. Looks only: nothing goes back.
 */

import { angleTo } from "./RailGuns";

export interface HullClass {
  /** Beam as a share of the length. */
  beam: number;
  /** Tiles per second squared. */
  accel: number;
  brake: number;
  /** Turning circle, in ship lengths. */
  radius: number;
  /** Radians of heel in a hard turn, and of rolling in the swell. */
  heel: number;
  swell: number;
}

export const HULLS = {
  boat: {
    beam: 0.3,
    accel: 11,
    brake: 13,
    radius: 0.55,
    heel: 0.2,
    swell: 0.05,
  },
  cargo: {
    beam: 0.17,
    accel: 6,
    brake: 7,
    radius: 0.8,
    heel: 0.07,
    swell: 0.024,
  },
  warship: {
    beam: 0.13,
    accel: 8,
    brake: 9,
    radius: 0.7,
    heel: 0.14,
    swell: 0.034,
  },
  carrier: {
    beam: 0.27,
    accel: 3.4,
    brake: 4,
    radius: 0.95,
    heel: 0.045,
    swell: 0.014,
  },
  submarine: {
    beam: 0.12,
    accel: 6,
    brake: 7,
    radius: 0.75,
    heel: 0.08,
    swell: 0.012,
  },
} as const satisfies Record<string, HullClass>;

export interface Ship {
  id: number;
  hull: HullClass;
  /** Length drawn, in tiles, before `fit`. */
  len: number;
  /** Where inertia has it, on or beside the simulated course. */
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
  /** The simulated course still ahead: x, y pairs. */
  course: number[];
}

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
    course: [],
  };
}

/** Points of the course closer together than this are left out. */
const SPACING = 0.45;
const SMALLEST = 0.4;

const clamp = (v: number, a: number, b: number) => Math.min(b, Math.max(a, v));

/** Put a ship on its simulated position at once. */
export function snapShip(s: Ship, x: number, y: number, yaw: number): void {
  s.x = x;
  s.y = y;
  s.yaw = yaw;
  s.speed = 0;
  s.rate = 0;
  s.course.length = 0;
}

/**
 * Sail dt seconds after the simulated position (gx, gy), which moves at
 * `pace` tiles a second. `time` drives the swell.
 */
export function sail(
  s: Ship,
  gx: number,
  gy: number,
  pace: number,
  time: number,
  dt: number,
): void {
  const c = s.course;
  const n = c.length;
  if (n === 0 || Math.hypot(c[n - 2] - gx, c[n - 1] - gy) > SPACING) {
    c.push(gx, gy);
  }
  // Leave behind what has been passed.
  while (c.length > 2) {
    const d0 = Math.hypot(c[0] - s.x, c[1] - s.y);
    const d1 = Math.hypot(c[2] - s.x, c[3] - s.y);
    if (d1 > d0 && d0 > 0.9) break;
    c.splice(0, 2);
  }
  // How far there is to go, and a point some way down the course to steer by.
  const look = Math.max(1.2, s.len * 0.32);
  let left = 0;
  let px = s.x;
  let py = s.y;
  let tx = gx;
  let ty = gy;
  let found = false;
  for (let i = 0; i <= c.length; i += 2) {
    const qx = i < c.length ? c[i] : gx;
    const qy = i < c.length ? c[i + 1] : gy;
    left += Math.hypot(qx - px, qy - py);
    if (!found && left >= look) {
      tx = qx;
      ty = qy;
      found = true;
    }
    px = qx;
    py = qy;
  }

  const h = s.hull;
  const off = left < 0.12 ? 0 : angleTo(s.yaw, Math.atan2(ty - s.y, tx - s.x));
  // Full speed keeps a third of a length behind; a stop is braked for.
  const lag = s.len * 0.3;
  let want = Math.max(0, pace + (left - lag) * 1.1);
  want = Math.min(want, Math.sqrt(2 * h.brake * Math.max(0, left - 0.1)));
  want *= Math.max(0.22, Math.cos(clamp(off, -1.5, 1.5)));
  const before = s.speed;
  s.speed += clamp(want - s.speed, -h.brake * dt, h.accel * dt);
  // The rudder needs way on; engines alone turn a hull slowly.
  const most = s.speed / (h.radius * s.len) + 0.16;
  const helm = left < 0.12 ? 0 : clamp(off * 2.4, -most, most);
  s.rate += (helm - s.rate) * (1 - Math.exp(-dt * 3.2));
  s.yaw += s.rate * dt;
  s.x += Math.cos(s.yaw) * s.speed * dt;
  s.y += Math.sin(s.yaw) * s.speed * dt;

  // Never far from where the game has it.
  const slack = 2 + s.len * 0.4;
  if (left > slack) {
    const k = (1 - Math.exp(-dt * 3)) * ((left - slack) / left);
    s.x += (c[0] - s.x) * k;
    s.y += (c[1] - s.y) * k;
  }
  if (left < 1.5) {
    const k = 1 - Math.exp(-dt * 1.2);
    s.x += (gx - s.x) * k;
    s.y += (gy - s.y) * k;
  }

  const swell = 1 - 0.35 * clamp(s.speed / 10, 0, 1);
  const seed = s.id * 1.7;
  const roll =
    s.rate * clamp(s.speed / 6, 0.2, 1.4) * h.heel * 1.6 +
    h.swell *
      swell *
      (Math.sin(time * 1.05 + seed) + 0.5 * Math.sin(time * 1.73 + seed * 2.3));
  const pitch =
    clamp((s.speed - before) / Math.max(dt, 1e-3) / 90, -0.05, 0.05) +
    h.swell * 0.5 * Math.sin(time * 0.83 + seed * 1.3);
  const k = 1 - Math.exp(-dt * 3.5);
  s.roll += (clamp(roll, -0.35, 0.35) - s.roll) * k;
  s.pitch += (pitch - s.pitch) * k;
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

/** Move the hulls clear of the land and of each other. */
export function keepClear(
  ships: readonly Ship[],
  land: LandAt,
  dt: number,
): void {
  const ease = Math.exp(-dt * 0.9);
  for (const s of ships) {
    s.offX *= ease;
    s.offY *= ease;
    s.fit = Math.min(1, s.fit + dt * 0.25);
  }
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
  for (const s of ships) {
    const cx = Math.floor(s.x / cell);
    const cy = Math.floor(s.y / cell);
    for (let j = -1; j <= 1; j++) {
      for (let i = -1; i <= 1; i++) {
        for (const o of near.get(`${cx + i},${cy + j}`) ?? []) {
          if (o.id <= s.id) continue;
          const reach = (s.len + o.len) / 2 + 2 * MOST_OFF;
          if (Math.hypot(o.x - s.x, o.y - s.y) < reach) pairs.push([s, o]);
        }
      }
    }
  }
  /** Too far apart to touch, whichever way they point? */
  const apart = (a: Ship, b: Ship): boolean => {
    const dx = a.x + a.offX - b.x - b.offX;
    const dy = a.y + a.offY - b.y - b.offY;
    const reach = (a.len + b.len) * 0.56 + 0.2;
    return dx * dx + dy * dy > reach * reach;
  };
  const move = (s: Ship, dx: number, dy: number): void => {
    let nx = s.offX + dx;
    let ny = s.offY + dy;
    const l = Math.hypot(nx, ny);
    if (l > MOST_OFF) {
      nx *= MOST_OFF / l;
      ny *= MOST_OFF / l;
    }
    const size = s.len * s.fit;
    const was = shore(s, s.x + s.offX, s.y + s.offY, size, land)[2];
    if (shore(s, s.x + nx, s.y + ny, size, land)[2] > was) return;
    s.offX = nx;
    s.offY = ny;
  };
  for (let round = 0; round < 6; round++) {
    for (const s of ships) {
      const size = s.len * s.fit;
      const [px, py, hits] = shore(s, s.x + s.offX, s.y + s.offY, size, land);
      if (hits === 0) continue;
      const l = Math.hypot(px, py);
      if (l > 0.3) move(s, (px / l) * 0.45, (py / l) * 0.45);
      // Shores on both sides: the hull has to give.
      else s.fit = Math.max(SMALLEST, s.fit * 0.94);
    }
    let touching = false;
    for (const [a, b] of pairs) {
      if (apart(a, b)) continue;
      const need = berth(a, b);
      const [d, gx, gy] = gap(
        a,
        a.x + a.offX,
        a.y + a.offY,
        b,
        b.x + b.offX,
        b.y + b.offY,
      );
      if (d >= need) continue;
      touching = true;
      let ux = gx;
      let uy = gy;
      let l = Math.hypot(ux, uy);
      if (l < 0.05) {
        // One on top of the other: apart sideways, always the same way.
        ux = -Math.sin(a.yaw);
        uy = Math.cos(a.yaw);
        l = 1;
      }
      // The lighter one gives way more.
      const share = b.len / (a.len + b.len);
      const by = (need - d) * 1.02;
      move(a, (ux / l) * by * share, (uy / l) * by * share);
      move(b, (-ux / l) * by * (1 - share), (-uy / l) * by * (1 - share));
    }
    if (!touching && round > 1) break;
  }
  // No room left to give way: whatever still touches is drawn smaller.
  for (let round = 0; round < 8; round++) {
    let touching = false;
    for (const [a, b] of pairs) {
      if (apart(a, b) || hullGap(a, b) >= berth(a, b) * 0.9) continue;
      if (a.fit <= SMALLEST && b.fit <= SMALLEST) continue;
      touching = true;
      a.fit = Math.max(SMALLEST, a.fit * 0.93);
      b.fit = Math.max(SMALLEST, b.fit * 0.93);
    }
    if (!touching) break;
  }
  for (const s of ships) {
    for (let i = 0; i < 12 && s.fit > SMALLEST; i++) {
      const size = s.len * s.fit;
      if (shore(s, s.x + s.offX, s.y + s.offY, size, land)[2] === 0) break;
      s.fit = Math.max(SMALLEST, s.fit * 0.93);
    }
  }
}
