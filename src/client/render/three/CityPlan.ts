/**
 * CityPlan — where a city's streets and buildings go. Pure geometry: no GL,
 * no terrain of its own. Every city has one plan, drawn from its position and
 * big enough for the highest level: winding main streets out of the centre,
 * side streets off them, and lots along both. A level only decides how much
 * of the plan is built and how tall, so a city grows without moving.
 *
 * Two cities that reach each other share a road and the lots along it, and
 * split the ground between them, so nothing is ever built twice.
 */

import { seeded } from "./MeshBuilder";

/** Levels past this one add no more ground (Config.maxStructureLevel). */
const MAX_LEVEL = 15;
/** Two cities closer than their radii plus this many tiles grow together. */
const LINK_GAP = 8;
const TAU = Math.PI * 2;

/** Radius of a city in tiles, before its outline's bumps. */
export function cityRadius(level: number): number {
  const l = Math.min(MAX_LEVEL, Math.max(1, level));
  return 4.6 + Math.pow(l - 1, 0.8);
}

export interface Street {
  x0: number;
  y0: number;
  x1: number;
  y1: number;
  /** Width in tiles; main streets are wider. */
  w: number;
}

export interface Lot {
  x: number;
  y: number;
  /** The front faces its street. */
  yaw: number;
  /** Side of the plot in tiles. */
  size: number;
  /** Its own random number, 0–1. */
  r: number;
}

export interface Plan {
  seed: number;
  streets: Street[];
  lots: Lot[];
  lamps: { x: number; y: number }[];
}

/** Bumps of a city's outline: a factor on its radius by direction. */
export function outline(seed: number, a: number): number {
  const p = (seed % 1000) * 0.0063;
  return (
    1 +
    0.13 * Math.sin(2 * a + p * 7) +
    0.09 * Math.sin(3 * a + p * 13) +
    0.05 * Math.sin(5 * a + p * 29)
  );
}

/** Distance from a point to a street's middle line. */
export function streetDistance(s: Street, x: number, y: number): number {
  const dx = s.x1 - s.x0;
  const dy = s.y1 - s.y0;
  const l2 = dx * dx + dy * dy || 1;
  const t = Math.min(1, Math.max(0, ((x - s.x0) * dx + (y - s.y0) * dy) / l2));
  return Math.hypot(x - s.x0 - dx * t, y - s.y0 - dy * t);
}

/** The whole plan of a city, around (0, 0). */
export function planCity(seed: number): Plan {
  const rnd = seeded(seed);
  const reach = cityRadius(MAX_LEVEL) * 1.25;
  const streets: Street[] = [];
  const nodes: { x: number; y: number; road: number }[] = [];
  const starts: { x: number; y: number; a: number; w: number; len: number }[] =
    [];
  const spines = 4 + Math.floor(rnd() * 2);
  const turn = rnd() * TAU;
  for (let i = 0; i < spines; i++) {
    const a = turn + ((i + (rnd() - 0.5) * 0.45) / spines) * TAU;
    starts.push({ x: 0, y: 0, a, w: 0.62, len: reach });
  }
  nodes.push({ x: 0, y: 0, road: -1 });
  // Main streets first, then side streets, then lanes off those.
  for (let n = 0; n < starts.length && streets.length < 420; n++) {
    const s = starts[n];
    let { x, y, a } = s;
    let left = s.len;
    let since = 1.2 + rnd() * 1.6;
    let side = rnd() < 0.5 ? 1 : -1;
    const bend = (rnd() - 0.5) * 0.09;
    let steps = 0;
    while (left > 0) {
      const step = 1.15;
      a += bend + (rnd() - 0.5) * 0.22;
      let nx = x + Math.cos(a) * step;
      let ny = y + Math.sin(a) * step;
      if (Math.hypot(nx, ny) > reach) break;
      let joined = false;
      // Run into another street: end in a crossing instead of beside it.
      for (const q of nodes) {
        if (q.road === n) continue;
        if (steps < 2 && Math.hypot(q.x - s.x, q.y - s.y) < 1.7) continue;
        if (Math.hypot(q.x - nx, q.y - ny) < 1.35) {
          nx = q.x;
          ny = q.y;
          joined = true;
          break;
        }
      }
      streets.push({ x0: x, y0: y, x1: nx, y1: ny, w: s.w });
      if (joined) break;
      nodes.push({ x: nx, y: ny, road: n });
      x = nx;
      y = ny;
      left -= step;
      steps++;
      since -= step;
      if (since <= 0 && s.w > 0.4) {
        since = 1.5 + rnd() * 1.3;
        side = -side;
        starts.push({
          x,
          y,
          a: a + side * (Math.PI / 2 + (rnd() - 0.5) * 0.35),
          w: s.w > 0.55 ? 0.46 : 0.36,
          len: s.w > 0.55 ? 4 + rnd() * 7 : 2.5 + rnd() * 3,
        });
      }
    }
  }

  const lots: Lot[] = [];
  const lamps: { x: number; y: number }[] = [];
  const fits = (x: number, y: number, half: number): boolean => {
    for (const l of lots) {
      const d = (half + l.size / 2) * 0.96;
      const dx = l.x - x;
      const dy = l.y - y;
      if (dx * dx + dy * dy < d * d) return false;
    }
    for (const s of streets) {
      if (streetDistance(s, x, y) < s.w / 2 + half * 0.92) return false;
    }
    return true;
  };
  for (const s of streets) {
    const l = Math.hypot(s.x1 - s.x0, s.y1 - s.y0);
    if (l < 0.3) continue;
    const ux = (s.x1 - s.x0) / l;
    const uy = (s.y1 - s.y0) / l;
    for (const side of [-1, 1]) {
      const size = 0.92 + rnd() * 0.42;
      const out = s.w / 2 + size / 2 + 0.05;
      const at = l * (0.25 + 0.5 * rnd());
      const x = s.x0 + ux * at - uy * out * side;
      const y = s.y0 + uy * at + ux * out * side;
      if (fits(x, y, size / 2)) {
        // Fronts look at the street: the model's front is its -y side.
        const yaw = Math.atan2(uy, ux) + (side > 0 ? 0 : Math.PI);
        lots.push({ x, y, yaw, size, r: rnd() });
      }
    }
    if (rnd() < 0.62) {
      const side = rnd() < 0.5 ? -1 : 1;
      const out = s.w / 2 + 0.03;
      lamps.push({ x: s.x0 - uy * out * side, y: s.y0 + ux * out * side });
    }
  }
  // Back yards: whatever still fits between the streets.
  for (let i = 0; i < 520; i++) {
    const a = rnd() * TAU;
    const d = Math.sqrt(rnd()) * reach;
    const x = Math.cos(a) * d;
    const y = Math.sin(a) * d;
    const size = 0.8 + rnd() * 0.35;
    if (!fits(x, y, size / 2)) continue;
    let best = Infinity;
    let yaw = 0;
    for (const s of streets) {
      const e = streetDistance(s, x, y);
      if (e < best) {
        best = e;
        yaw = Math.atan2(s.y1 - s.y0, s.x1 - s.x0);
      }
    }
    lots.push({ x, y, yaw, size, r: rnd() });
  }
  return { seed, streets, lots, lamps };
}

export interface CitySite {
  id: number;
  x: number;
  y: number;
  level: number;
  seed: number;
}

/** How a lot is built up: 0 at the edge of a village, 1+ downtown. */
export interface BuiltLot extends Lot {
  urban: number;
  /** On the road to a neighbour, outside the city proper. */
  link: boolean;
}

export interface CityLayout {
  streets: Street[];
  lots: BuiltLot[];
  lamps: { x: number; y: number }[];
}

/** Do these two reach each other? */
export function citiesTouch(a: CitySite, b: CitySite): boolean {
  const d = Math.hypot(a.x - b.x, a.y - b.y);
  return d < cityRadius(a.level) + cityRadius(b.level) + LINK_GAP;
}

/** The winding road between two cities: the same seen from either. */
export function linkRoad(a: CitySite, b: CitySite): Street[] {
  if (a.id > b.id) [a, b] = [b, a];
  const rnd = seeded(a.seed ^ Math.imul(b.seed, 31));
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  const l = Math.hypot(dx, dy) || 1;
  const n = Math.max(3, Math.round(l / 1.2));
  const sway = (rnd() - 0.5) * 0.22 * l;
  const wave = (rnd() - 0.5) * 0.12 * l;
  const at = (t: number): [number, number] => {
    const off = sway * Math.sin(Math.PI * t) + wave * Math.sin(2 * Math.PI * t);
    return [a.x + dx * t - (dy / l) * off, a.y + dy * t + (dx / l) * off];
  };
  const out: Street[] = [];
  for (let i = 0; i < n; i++) {
    const [x0, y0] = at(i / n);
    const [x1, y1] = at((i + 1) / n);
    out.push({ x0, y0, x1, y1, w: 0.62 });
  }
  return out;
}

/**
 * What stands of a city's plan now, in map coordinates. `free` says whether
 * something of a given half size can stand on a spot (dry land, not on a
 * railway, clear of other structures).
 */
export function layoutCity(
  plan: Plan,
  city: CitySite,
  others: readonly CitySite[],
  free: (x: number, y: number, half: number) => boolean,
): CityLayout {
  const radius = cityRadius(city.level);
  const near = others.filter((o) => o.id !== city.id && citiesTouch(city, o));
  /** On this city's share of the ground between it and its neighbours. */
  const mine = (x: number, y: number, margin: number): boolean => {
    const d = Math.hypot(x - city.x, y - city.y) + margin;
    return near.every(
      (o) =>
        d / radius <
        (Math.hypot(x - o.x, y - o.y) - margin) / cityRadius(o.level),
    );
  };
  /** 0 in the centre, 1 at the edge. */
  const part = (x: number, y: number): number => {
    const dx = x - city.x;
    const dy = y - city.y;
    const edge = radius * outline(city.seed, Math.atan2(dy, dx));
    return Math.hypot(dx, dy) / edge;
  };

  const roads: Street[] = [];
  for (const o of near) {
    const road = linkRoad(city, o);
    if (!road.every((s) => free(s.x1, s.y1, 0.2) || part(s.x1, s.y1) < 0.4)) {
      continue;
    }
    for (const s of road) {
      const mx = (s.x0 + s.x1) / 2;
      const my = (s.y0 + s.y1) / 2;
      if (mine(mx, my, 0)) roads.push(s);
    }
  }

  const streets: Street[] = [...roads];
  for (const s of plan.streets) {
    const m: Street = {
      x0: s.x0 + city.x,
      y0: s.y0 + city.y,
      x1: s.x1 + city.x,
      y1: s.y1 + city.y,
      w: s.w,
    };
    if (part(m.x1, m.y1) > 1.02 || part(m.x0, m.y0) > 1.02) continue;
    if (!mine(m.x1, m.y1, 0) || !free(m.x1, m.y1, 0.1)) continue;
    streets.push(m);
  }

  const lots: BuiltLot[] = [];
  const grown = Math.min(1, city.level / 11);
  const clear = (x: number, y: number, half: number) =>
    roads.every((s) => streetDistance(s, x, y) >= s.w / 2 + half * 0.92);
  for (const l of plan.lots) {
    const x = l.x + city.x;
    const y = l.y + city.y;
    const p = part(x, y);
    if (p > 1) continue;
    // Gaps between the houses close up as the city grows.
    const full = 0.66 + 0.34 * grown + (1 - p) * 0.3;
    if ((l.r * 7.31) % 1 > full) continue;
    const half = l.size / 2;
    if (!mine(x, y, half) || !clear(x, y, half) || !free(x, y, half)) continue;
    const urban = (1 - p) * (0.34 + 0.95 * grown) + (l.r - 0.5) * 0.24;
    lots.push({ ...l, x, y, urban, link: false });
  }
  // Houses along the road out to the neighbours.
  const rnd = seeded(city.seed + 991);
  for (const s of roads) {
    const mx = (s.x0 + s.x1) / 2;
    const my = (s.y0 + s.y1) / 2;
    if (part(mx, my) < 0.9) continue;
    const yaw = Math.atan2(s.y1 - s.y0, s.x1 - s.x0);
    for (const side of [-1, 1]) {
      const size = 0.95 + rnd() * 0.25;
      const r = rnd();
      const out = s.w / 2 + size / 2 + 0.05;
      const x = mx - Math.sin(yaw) * out * side;
      const y = my + Math.cos(yaw) * out * side;
      const half = size / 2;
      if (!mine(x, y, half) || !clear(x, y, half) || !free(x, y, half)) {
        continue;
      }
      if (
        lots.some(
          (o) => Math.hypot(o.x - x, o.y - y) < (half + o.size / 2) * 0.96,
        )
      ) {
        continue;
      }
      lots.push({
        x,
        y,
        yaw: yaw + (side > 0 ? 0 : Math.PI),
        size,
        r,
        urban: 0.08 + 0.32 * grown * r + 0.1 * r,
        link: true,
      });
    }
  }

  const kept = usedStreets(streets, roads.length, lots, city);
  const lamps = plan.lamps
    .map((l) => ({ x: l.x + city.x, y: l.y + city.y }))
    .filter(
      (l) =>
        mine(l.x, l.y, 0) &&
        free(l.x, l.y, 0.1) &&
        kept.some((s) => streetDistance(s, l.x, l.y) < 0.5),
    );
  roads.forEach((s, i) => {
    if (i % 2 === 0 && part(s.x0, s.y0) > 0.9) lamps.push({ x: s.x0, y: s.y0 });
  });
  return { streets: kept, lots, lamps };
}

/**
 * The streets that can be reached from the centre and lead somewhere: stubs
 * cut off by the shore or a neighbour go, and so do dead ends without houses.
 */
function usedStreets(
  streets: readonly Street[],
  /** The first few lead to neighbours, which carry them on: they all stay. */
  roads: number,
  lots: readonly BuiltLot[],
  city: CitySite,
): Street[] {
  const key = (x: number, y: number) =>
    `${Math.round(x * 20)},${Math.round(y * 20)}`;
  const at = new Map<string, number[]>();
  const ends = streets.map((s) => [key(s.x0, s.y0), key(s.x1, s.y1)]);
  ends.forEach((e, i) => {
    for (const k of e) at.set(k, [...(at.get(k) ?? []), i]);
  });
  const reached = new Set<number>();
  const queue = [key(city.x, city.y)];
  const seen = new Set(queue);
  for (let k = queue.pop(); k !== undefined; k = queue.pop()) {
    for (const i of at.get(k) ?? []) {
      reached.add(i);
      for (const e of ends[i]) {
        if (!seen.has(e)) {
          seen.add(e);
          queue.push(e);
        }
      }
    }
  }
  const lived = streets.map((s) =>
    lots.some((l) => streetDistance(s, l.x, l.y) < s.w / 2 + l.size * 0.75),
  );
  for (let again = true; again;) {
    again = false;
    for (const i of reached) {
      if (lived[i] || i < roads) continue;
      const dead = ends[i].some(
        (k) => at.get(k)!.filter((j) => reached.has(j)).length < 2,
      );
      if (dead) {
        reached.delete(i);
        again = true;
      }
    }
  }
  return streets.filter((_, i) => reached.has(i));
}
