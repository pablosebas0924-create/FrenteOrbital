/**
 * RailGuns — the moving parts of every railgun in the 3D view. A gun stands
 * on its plot on land or, mounted on an aircraft carrier, on a sponson of the
 * flight deck: there it is a child of the ship, placed from the ship's own
 * position, heading, pitch and roll. The turret turns to the target, the
 * barrel rises, and the slug leaves from the muzzle.
 */

import type { ModelInstance } from "./ModelPass";

type P3 = readonly [number, number, number];

/** Where something stands and how it is turned, as the model shader does. */
export interface Pose {
  x: number;
  y: number;
  h: number;
  scale: number;
  yaw: number;
  pitch: number;
  roll: number;
}

/** What a mounted gun needs from its ship's last drawn position. */
export interface GunSite {
  id: number;
  ownerID: number;
  pose: Pose;
  /** On a ship's deck instead of its own plot. */
  naval: boolean;
  /** Map position it is aiming at, or null at rest. */
  aim: readonly [number, number] | null;
}

/** Paint shared by all parts of a gun. */
export type GunPaint = Pick<
  ModelInstance,
  "r" | "g" | "b" | "alpha" | "tint" | "glow" | "rise" | "seed"
>;

/** Centre of the turret ring: on the land plot, and on the carrier's deck. */
const LAND_RING: P3 = [0, 0.02, 0.058];
export const DECK_MOUNT: P3 = [0.3, 0.118, 0.0685];
/** Size of the naval gun: ship lengths per unit of the gun's model. */
const NAVAL_SCALE = 0.33;
/** The barrel's trunnion on the turret, and its muzzle, in gun units. */
const TRUNNION: P3 = [0.02, 0, 0.075];
const MUZZLE = 0.63;
/** Radians a second. */
const TURN_SPEED = 1.5;
const LIFT_SPEED = 0.5;

const TAU = Math.PI * 2;

/** A point of a model, in tiles on the map (same maths as model.vert.glsl). */
export function onModel(p: Pose, [px, py, pz]: P3): P3 {
  const x = px * p.scale;
  const y = py * p.scale;
  const z = pz * p.scale;
  const cr = Math.cos(p.roll);
  const sr = Math.sin(p.roll);
  const y1 = cr * y - sr * z;
  const z1 = sr * y + cr * z;
  const cp = Math.cos(p.pitch);
  const sp = Math.sin(p.pitch);
  const x2 = cp * x - sp * z1;
  const z2 = sp * x + cp * z1;
  const cy = Math.cos(p.yaw);
  const sy = Math.sin(p.yaw);
  return [p.x + cy * x2 - sy * y1, p.y + sy * x2 + cy * y1, p.h + z2];
}

/** Pitch and roll of something turned to `yaw` on a tilted deck. */
export function tiltAt(deck: Pose, yaw: number): [number, number] {
  const o = onModel({ ...deck, scale: 1 }, [0, 0, 0]);
  const n = onModel({ ...deck, scale: 1 }, [0, 0, 1]);
  const nx = n[0] - o[0];
  const ny = n[1] - o[1];
  const nz = Math.max(0.2, n[2] - o[2]);
  const c = Math.cos(yaw);
  const s = Math.sin(yaw);
  return [
    Math.atan(-(nx * c + ny * s) / nz),
    Math.atan(-(ny * c - nx * s) / nz),
  ];
}

/** The shortest way round from a to b. */
export function angleTo(a: number, b: number): number {
  let d = (b - a) % TAU;
  if (d > Math.PI) d -= TAU;
  if (d < -Math.PI) d += TAU;
  return d;
}

interface GunState {
  /** Turret against its base, barrel against the turret. */
  turn: number;
  lift: number;
  firedAt: number;
  muzzle: P3;
  ownerID: number;
  seen: number;
}

interface Launch {
  /** Muzzle against the tile it was fired from, when it was fired. */
  from: P3;
  x: number;
  y: number;
}

/** A slug is back on the simulation's own line this many tiles out. */
const MERGE_TILES = 30;

export class RailGuns {
  private guns = new Map<number, GunState>();
  private launches = new Map<number, Launch>();
  private frame = 0;

  /** Turn every gun by dt seconds and add its parts to the list. */
  place(
    sites: readonly GunSite[],
    paint: (id: number) => GunPaint,
    now: number,
    dt: number,
    list: ModelInstance[],
  ): void {
    this.frame++;
    for (const s of sites) {
      let g = this.guns.get(s.id);
      const rest = s.naval ? 0 : -0.6;
      if (g === undefined) {
        g = {
          turn: rest,
          lift: 0.3,
          firedAt: -Infinity,
          muzzle: [s.pose.x, s.pose.y, s.pose.h],
          ownerID: s.ownerID,
          seen: 0,
        };
        this.guns.set(s.id, g);
      }
      const want =
        s.aim === null
          ? rest
          : Math.atan2(s.aim[1] - s.pose.y, s.aim[0] - s.pose.x) - s.pose.yaw;
      const step = TURN_SPEED * dt;
      g.turn += Math.min(step, Math.max(-step, angleTo(g.turn, want)));
      const lift = s.aim === null ? (s.naval ? 0.1 : 0.3) : 0.2;
      const up = LIFT_SPEED * dt;
      g.lift += Math.min(up, Math.max(-up, lift - g.lift));
      g.ownerID = s.ownerID;
      g.seen = this.frame;
      const kick = 0.09 * Math.exp(-(now - g.firedAt) / 320);
      g.muzzle = gunParts(s, g.turn, g.lift, kick, paint(s.id), list);
    }
    for (const [id, g] of this.guns) {
      if (g.seen !== this.frame) this.guns.delete(id);
    }
  }

  /** The muzzle of an owner's gun, if it is on the map. */
  muzzleOf(ownerID: number): P3 | null {
    for (const g of this.guns.values()) {
      if (g.ownerID === ownerID) return g.muzzle;
    }
    return null;
  }

  /**
   * Where to draw a slug the simulation has at (x, y): null while it charges
   * on the gun. `fired` is called once, as it leaves.
   */
  slug(
    id: number,
    ownerID: number,
    charging: boolean,
    x: number,
    y: number,
    cruise: number,
    now: number,
    fired: (at: P3) => void,
  ): P3 | null {
    if (charging) return null;
    let l = this.launches.get(id);
    if (l === undefined) {
      const at = this.muzzleOf(ownerID) ?? [x, y, cruise];
      l = { from: [at[0] - x, at[1] - y, at[2]], x, y };
      this.launches.set(id, l);
      for (const g of this.guns.values()) {
        if (g.ownerID === ownerID) g.firedAt = now;
      }
      fired(at);
    }
    const k = Math.max(0, 1 - Math.hypot(x - l.x, y - l.y) / MERGE_TILES);
    return [
      x + l.from[0] * k,
      y + l.from[1] * k,
      cruise + (l.from[2] - cruise) * k,
    ];
  }

  forget(id: number): void {
    this.launches.delete(id);
  }
}

/** Add a gun's parts to the list; gives back where its muzzle is. */
export function gunParts(
  s: Pick<GunSite, "pose" | "naval">,
  turn: number,
  lift: number,
  kick: number,
  paint: GunPaint,
  list: ModelInstance[],
): P3 {
  const { pose, naval } = s;
  const ring = onModel(pose, naval ? DECK_MOUNT : LAND_RING);
  if (naval) {
    list.push({
      model: "railDeck",
      ...pose,
      x: ring[0],
      y: ring[1],
      h: ring[2],
      ...paint,
    });
  }
  const yaw = pose.yaw + turn;
  const [pitch, roll] = tiltAt(pose, yaw);
  const turret: Pose = {
    x: ring[0],
    y: ring[1],
    h: ring[2],
    scale: pose.scale * (naval ? NAVAL_SCALE : 1),
    yaw,
    pitch,
    roll,
  };
  list.push({ model: "railTurret", ...turret, ...paint });
  const pin = onModel(turret, TRUNNION);
  const barrel: Pose = {
    ...turret,
    x: pin[0],
    y: pin[1],
    h: pin[2],
    pitch: pitch + lift,
  };
  const back = onModel(barrel, [-kick, 0, 0]);
  if ((paint.rise ?? 1) > 0.8) {
    list.push({
      model: "railBarrel",
      ...barrel,
      x: back[0],
      y: back[1],
      h: back[2],
      ...paint,
      rise: 1,
    });
  }
  return onModel(barrel, [MUZZLE, 0, 0]);
}
