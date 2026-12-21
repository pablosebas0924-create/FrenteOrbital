/**
 * Scene3D — puts the 3D view together each frame: the relief under the ground
 * picture, a real model for every building and unit, their shadows, smoke and
 * explosions. The renderer hands it the same updates the 2D passes get; how
 * the frame is ordered is in Renderer.renderFrame3D.
 */

import type { UnitType } from "@openfront/engine-api/game/GameTypes";
import type { Config } from "@openfront/engine-lib/configuration/Config";
import { deviceKind, deviceProfile } from "../../DeviceProfile";
import { frenteFx } from "../FrenteFx";
import type { MapLayerPass } from "../gl/passes/MapLayerPass";
import { mothershipDuration, saucerFrame } from "../gl/passes/MothershipPass";
import { createProgram } from "../gl/utils/GlUtils";
import { setStand } from "../gl/utils/Stand";
import type {
  DeadUnitFx,
  GhostPreviewData,
  TerrainRect,
  UnitState,
} from "../types";
import {
  STRUCTURE_TYPES,
  TrainType,
  UT_AIRCRAFT_CARRIER,
  UT_AIRPORT,
  UT_ALIEN_SHIP,
  UT_ATOM_BOMB,
  UT_CARGO_PLANE,
  UT_CITY,
  UT_DEFENSE_POST,
  UT_FACTORY,
  UT_FIGHTER,
  UT_HYDROGEN_BOMB,
  UT_MILITARY_BASE,
  UT_MIRV,
  UT_MIRV_WARHEAD,
  UT_MISSILE_SILO,
  UT_PORT,
  UT_PULSE_SHIELD,
  UT_RAILGUN,
  UT_RAILGUN_SHOT,
  UT_SAM_LAUNCHER,
  UT_SAM_MISSILE,
  UT_SHELL,
  UT_SUBMARINE,
  UT_TRADE_SHIP,
  UT_TRAIN,
  UT_TRANSPORT,
  UT_WARSHIP,
} from "../types";
import type { GroundFrame } from "./GroundPass";
import { GroundPass, invert3 } from "./GroundPass";
import { HeightField } from "./HeightField";
import { Light } from "./Light";
import type { ModelInstance, ModelName } from "./ModelPass";
import { ModelPass } from "./ModelPass";
import { Particles } from "./Particles";
import presentFrag from "./shaders/present.frag.glsl?raw";
import screenVert from "./shaders/screen.vert.glsl?raw";
import { cityTier } from "./structures";
import type { Projection3D } from "./View3D";
import {
  createProjection,
  FLIGHT_HEIGHT,
  GROUND_OVERSCAN,
  overscanned,
  planeAt,
  project,
  setView3dReady,
  toNdc,
  view3d,
} from "./View3D";

/** A building's plot, in tiles, and its smallest size in CSS pixels. */
const PLOT = 12;
const PLOT_PX_NEAR = 44;
const PLOT_PX_FAR = 17;

/** Length of a unit in tiles and its smallest size in CSS pixels. */
const VEHICLES: Record<string, { model: ModelName; len: number; px: number }> =
  {
    [UT_TRANSPORT]: { model: "transport", len: 8, px: 13 },
    [UT_TRADE_SHIP]: { model: "tradeShip", len: 9, px: 13 },
    [UT_WARSHIP]: { model: "warship", len: 13, px: 17 },
    [UT_AIRCRAFT_CARRIER]: { model: "carrier", len: 20, px: 24 },
    [UT_SUBMARINE]: { model: "submarine", len: 11, px: 15 },
    [UT_FIGHTER]: { model: "fighter", len: 6, px: 13 },
    [UT_CARGO_PLANE]: { model: "cargoPlane", len: 10, px: 16 },
    [UT_ATOM_BOMB]: { model: "atomBomb", len: 8, px: 16 },
    [UT_HYDROGEN_BOMB]: { model: "hydrogenBomb", len: 11, px: 22 },
    [UT_MIRV]: { model: "mirv", len: 13, px: 26 },
    [UT_MIRV_WARHEAD]: { model: "warhead", len: 3, px: 7 },
    [UT_SAM_MISSILE]: { model: "samMissile", len: 4.5, px: 9 },
    [UT_SHELL]: { model: "shell", len: 1.6, px: 4 },
    [UT_RAILGUN_SHOT]: { model: "slug", len: 9, px: 14 },
    [UT_ALIEN_SHIP]: { model: "saucer", len: 11, px: 17 },
    engine: { model: "trainEngine", len: 2.6, px: 5.5 },
    carriage: { model: "trainCarriage", len: 2.2, px: 4.6 },
    loaded: { model: "trainCarriageLoaded", len: 2.2, px: 4.6 },
  };

const SHIPS = new Set<string>([
  UT_TRANSPORT,
  UT_TRADE_SHIP,
  UT_WARSHIP,
  UT_AIRCRAFT_CARRIER,
  UT_SUBMARINE,
]);
const BALLISTIC = new Set<string>([UT_ATOM_BOMB, UT_HYDROGEN_BOMB, UT_MIRV]);

const BUILDINGS: Record<string, ModelName> = {
  [UT_PORT]: "port",
  [UT_FACTORY]: "factory",
  [UT_DEFENSE_POST]: "defensePost",
  [UT_SAM_LAUNCHER]: "samLauncher",
  [UT_MISSILE_SILO]: "missileSilo",
  [UT_AIRPORT]: "airport",
  [UT_MILITARY_BASE]: "militaryBase",
  [UT_RAILGUN]: "railgun",
  [UT_PULSE_SHIELD]: "pulseShield",
};

/** Buildings of the aliens that defend: a beam tower instead of a spire. */
const ALIEN_DEFENCE = new Set<string>([
  UT_DEFENSE_POST,
  UT_SAM_LAUNCHER,
  UT_RAILGUN,
]);

/** What the renderer needs to know about a unit between two ticks. */
interface Track {
  unit: UnitState;
  // Where it is drawn from and to during this tick.
  x0: number;
  y0: number;
  x1: number;
  y1: number;
  at: number;
  /** Where and when it was first seen. */
  sx: number;
  sy: number;
  sh: number;
  born: number;
  yaw: number;
  yawTo: number;
  ax: number;
  ay: number;
  /** As last drawn. */
  x: number;
  y: number;
  h: number;
  speed: number;
  /** Smoke left to emit. */
  puff: number;
}

interface Building {
  unit: UnitState;
  x: number;
  y: number;
  tick: number;
}

const TAU = Math.PI * 2;
const clamp = (x: number, a = 0, b = 1) => Math.min(b, Math.max(a, x));
const smooth = (x: number) => {
  const c = clamp(x);
  return c * c * (3 - 2 * c);
};

function turnTowards(a: number, b: number, k: number): number {
  let d = (b - a) % TAU;
  if (d > Math.PI) d -= TAU;
  if (d < -Math.PI) d += TAU;
  return a + d * k;
}

export class Scene3D {
  /** This frame's camera, and the same for the ground picture. */
  readonly proj: Projection3D = createProjection();
  readonly groundCam = new Float32Array(9);

  private field: HeightField;
  private ground: GroundPass;
  private light: Light;
  private models: ModelPass;
  private particles: Particles;
  private present: WebGLProgram;
  private presentVao: WebGLVertexArrayObject;
  private uPresent: Record<string, WebGLUniformLocation | null> = {};

  private picture: { fbo: WebGLFramebuffer; tex: WebGLTexture } | null = null;
  private solid: {
    fbo: WebGLFramebuffer;
    color: WebGLRenderbuffer;
    depth: WebGLRenderbuffer;
  } | null = null;
  private resolved: { fbo: WebGLFramebuffer; tex: WebGLTexture } | null = null;
  private w = 0;
  private h = 0;
  private samples: number;
  private detail: number;

  private tracks = new Map<number, Track>();
  private buildings = new Map<number, Building>();
  private gameTick = 0;
  private tickAt = 0;
  private ghost: GhostPreviewData | null = null;
  private highlight: ReadonlySet<string> | null = null;
  private selected: readonly number[] = [];
  private dirty: { x0: number; y0: number; x1: number; y1: number } | null =
    null;
  private dirtyAt = 0;
  private start = performance.now();
  /** Frame pace, to ask less of a device that can't keep up. */
  private slow = 0;
  private eased = 0;
  private last = 0;
  private list: ModelInstance[] = [];
  private inverse = new Float32Array(9);
  private frame: GroundFrame;

  constructor(
    private gl: WebGL2RenderingContext,
    private mapW: number,
    private mapH: number,
    bytes: Uint8Array,
    private terrainSource: () => Uint8Array,
    bytesTex: WebGLTexture,
    /** Live RGBA float colour per smallID. */
    private palette: Float32Array,
    private config: Config,
  ) {
    const kind = deviceKind();
    this.detail = deviceProfile().fxDetail;
    this.samples = Math.min(
      kind === "mobile" ? 2 : 4,
      gl.getParameter(gl.MAX_SAMPLES) as number,
    );
    this.field = new HeightField(
      gl,
      bytes,
      mapW,
      mapH,
      kind === "mobile" ? 1050 : 2100,
      { earth: 0, moon: 0.75, mars: 0.3 }[config.planet().planet],
    );
    this.ground = new GroundPass(
      gl,
      this.field,
      bytesTex,
      mapW,
      mapH,
      kind === "mobile" ? 9 : 6,
      kind !== "mobile",
    );
    this.light = new Light(
      gl,
      kind === "mobile" ? 0 : kind === "laptop" ? 1536 : 2048,
    );
    this.models = new ModelPass(gl);
    this.particles = new Particles(
      gl,
      this.ground.noise,
      Math.round(300 + 1300 * this.detail),
    );
    this.present = createProgram(gl, screenVert, presentFrag, "Scene3D");
    this.presentVao = gl.createVertexArray()!;
    for (const k of ["uScene", "uTexel", "uVignette"]) {
      this.uPresent[k] = gl.getUniformLocation(this.present, k);
    }
    this.frame = {
      ground: this.groundCam,
      inverse: this.inverse,
      viewProj: this.proj.viewProj,
      eye: this.proj.eye,
      pxPerTile: 1,
      time: 0,
      planet: "earth",
      night: 0,
    };
    this.setFlat(false);
    setView3dReady(true);
  }

  // ---------------------------------------------------------------------
  // Updates, as they come from the game
  // ---------------------------------------------------------------------

  updateUnits(units: Map<number, UnitState>, gameTick: number): void {
    const now = performance.now();
    if (gameTick !== this.gameTick) {
      this.gameTick = gameTick;
      this.tickAt = now;
    }
    for (const id of this.tracks.keys()) {
      const u = units.get(id);
      if (u === undefined || !u.isActive) this.tracks.delete(id);
    }
    for (const u of units.values()) {
      if (!u.isActive) continue;
      const x = (u.pos % this.mapW) + 0.5;
      const y = Math.floor(u.pos / this.mapW) + 0.5;
      const t = this.tracks.get(u.id);
      if (t === undefined) {
        const lx = (u.lastPos % this.mapW) + 0.5;
        const ly = Math.floor(u.lastPos / this.mapW) + 0.5;
        const yaw = u.lastPos !== u.pos ? Math.atan2(y - ly, x - lx) : 0;
        this.tracks.set(u.id, {
          unit: u,
          x0: x,
          y0: y,
          x1: x,
          y1: y,
          at: now,
          sx: x,
          sy: y,
          sh: this.birthHeight(u, x, y),
          born: now,
          yaw,
          yawTo: yaw,
          ax: x,
          ay: y,
          x,
          y,
          h: 0,
          speed: 0,
          puff: 0,
        });
        continue;
      }
      t.unit = u;
      if (x === t.x1 && y === t.y1) {
        if (now - t.at > 1500) t.speed = 0;
        continue;
      }
      const far = Math.hypot(x - t.x1, y - t.y1) > 60;
      const gone = Math.max(1, now - t.at);
      t.speed = far ? 0 : (Math.hypot(x - t.x1, y - t.y1) / gone) * 1000;
      t.x0 = far ? x : t.x;
      t.y0 = far ? y : t.y;
      t.x1 = x;
      t.y1 = y;
      t.at = now;
      const dx = x - t.ax;
      const dy = y - t.ay;
      const d = Math.hypot(dx, dy);
      if (far) {
        t.ax = x;
        t.ay = y;
      } else if (d >= 3) {
        t.yawTo = Math.atan2(dy, dx);
        t.ax = x;
        t.ay = y;
      }
    }
  }

  /** Warheads leave their missile high up; everything else starts low. */
  private birthHeight(u: UnitState, x: number, y: number): number {
    if (u.unitType !== UT_MIRV_WARHEAD) return 0;
    let best = 45;
    let near = 900;
    for (const t of this.tracks.values()) {
      if (t.unit.unitType !== UT_MIRV) continue;
      const d = Math.hypot(t.x - x, t.y - y);
      if (d < near) {
        near = d;
        best = Math.max(12, t.h);
      }
    }
    return best;
  }

  updateStructures(units: Map<number, UnitState>): void {
    for (const id of this.buildings.keys()) {
      const u = units.get(id);
      if (u === undefined || !u.isActive) {
        this.buildings.delete(id);
        this.field.removePad(id);
      }
    }
    for (const u of units.values()) {
      if (!u.isActive || !STRUCTURE_TYPES.has(u.unitType)) continue;
      const b = this.buildings.get(u.id);
      const x = (u.pos % this.mapW) + 0.5;
      const y = Math.floor(u.pos / this.mapW) + 0.5;
      this.field.setPad(u.id, x, y, PLOT / 2);
      if (b === undefined) {
        this.buildings.set(u.id, { unit: u, x, y, tick: this.gameTick });
      } else {
        b.unit = u;
        b.x = x;
        b.y = y;
      }
    }
    this.field.applyPads();
  }

  /** The strategic overlay (alt view) draws the map without its relief. */
  setFlat(flat: boolean): void {
    view3d.heightAt = flat ? () => 0 : (x, y) => this.field.heightAt(x, y);
  }

  setGhost(ghost: GhostPreviewData | null): void {
    this.ghost = ghost;
  }

  setHighlight(types: string[] | null): void {
    this.highlight = types === null ? null : new Set(types);
  }

  setSelected(ids: readonly number[]): void {
    this.selected = ids;
  }

  /** Something was destroyed: blow it up. `radius` is a nuke's, in tiles. */
  explode(
    unit: DeadUnitFx,
    radiusOf: (type: string) => number | undefined,
  ): void {
    if ((unit.tickAge ?? 0) > 5 || !view3d.active) return;
    const x = (unit.pos % this.mapW) + 0.5;
    const y = Math.floor(unit.pos / this.mapW) + 0.5;
    const h = this.field.heightAt(x, y);
    const type = unit.unitType;
    const d = this.detail;
    const p = this.particles;
    const radius = radiusOf(type);
    if (radius !== undefined && type !== UT_RAILGUN_SHOT) {
      if (!unit.reachedTarget) {
        // Shot down in the air.
        p.blast(x, y, h + 18, 5, d);
        return;
      }
      // The 2D effect's radius is far wider than the blast itself.
      const real = type === UT_MIRV_WARHEAD ? 16 : radius * 0.45;
      const cloud = Math.min(real, this.proj.eye[2] * 0.27);
      if (type === UT_MIRV_WARHEAD) {
        if (p.room > 0.45) {
          p.nuke(x, y, h, real, cloud * 0.7, cloud * 1.3, d * 0.3);
        } else {
          p.blast(x, y, h, cloud * 0.6, d * 0.5);
        }
      } else {
        p.nuke(x, y, h, real * 1.3, cloud, cloud * 1.9, d);
      }
      return;
    }
    if (type === UT_RAILGUN_SHOT) {
      p.blast(x, y, h, 9, d);
    } else if (type === UT_FIGHTER || type === UT_CARGO_PLANE) {
      if (!unit.reachedTarget) p.blast(x, y, h + FLIGHT_HEIGHT, 3.5, d);
    } else if (type === UT_WARSHIP || type === UT_AIRCRAFT_CARRIER) {
      p.blast(x, y, h, type === UT_WARSHIP ? 4.5 : 7, d);
      this.sinking(x, y, type === UT_WARSHIP ? 4 : 6);
    } else if (
      type === UT_SUBMARINE ||
      ((type === UT_TRADE_SHIP || type === UT_TRANSPORT) && !unit.reachedTarget)
    ) {
      p.blast(x, y, h, 3, d * 0.7);
    } else if (type === UT_SHELL) {
      if (unit.reachedTarget) p.blast(x, y, h, 1.5, d * 0.4);
    } else if (type === UT_TRAIN) {
      if (!unit.reachedTarget) p.blast(x, y, h, 2, d * 0.6);
    } else if (type === UT_ALIEN_SHIP) {
      if (!unit.reachedTarget) p.blast(x, y, h + 5, 5, d);
    } else if (STRUCTURE_TYPES.has(type)) {
      p.blast(x, y, h, 5, d);
      this.sinking(x, y, 4);
    }
  }

  /** A column of black smoke that keeps rising for a few seconds. */
  private sinking(x: number, y: number, size: number): void {
    const n = Math.ceil(16 * this.detail);
    for (let i = 0; i < n; i++) {
      this.particles.add({
        x: x + (Math.random() - 0.5) * size * 0.5,
        y: y + (Math.random() - 0.5) * size * 0.3,
        h: this.field.heightAt(x, y) + 0.4,
        vx: 1.2,
        vy: -0.4,
        vh: size * (0.7 + Math.random() * 0.3),
        r0: size * 0.16,
        r1: size * 0.75,
        life: 2.6,
        color: [0.16, 0.15, 0.15],
        to: [0.34, 0.33, 0.32],
        alpha: 0.7,
        wait: (i / n) * 4,
      });
    }
  }

  /** Terrain changed (water nukes): redo the relief there, a moment later. */
  terrainChanged(rects: readonly TerrainRect[]): void {
    this.dirty ??= { x0: Infinity, y0: Infinity, x1: 0, y1: 0 };
    const d = this.dirty;
    for (const r of rects) {
      d.x0 = Math.min(d.x0, r.x);
      d.y0 = Math.min(d.y0, r.y);
      d.x1 = Math.max(d.x1, r.x + r.w - 1);
      d.y1 = Math.max(d.y1, r.y + r.h - 1);
    }
    this.dirtyAt = performance.now();
  }

  // ---------------------------------------------------------------------
  // Drawing
  // ---------------------------------------------------------------------

  /** Set the camera of this frame. All in device pixels but cssZoom. */
  begin(
    cx: number,
    cy: number,
    zoom: number,
    w: number,
    h: number,
    cssZoom: number,
    shakeX: number,
    shakeY: number,
  ): void {
    const p = project(this.proj, cx, cy, zoom, w, h, cssZoom);
    if (shakeX !== 0 || shakeY !== 0) {
      // Shift the finished picture: add to x and y a share of w.
      for (const m of [p.ground, p.viewProj]) {
        const n = m === p.ground ? 3 : 4;
        for (let i = 0; i < m.length; i += n) {
          m[i] += shakeX * m[i + n - 1];
          m[i + 1] += shakeY * m[i + n - 1];
        }
      }
    }
    overscanned(p.ground, this.groundCam);
    invert3(this.groundCam, this.inverse);
    view3d.skew = Math.tan(p.tilt);
    const f = this.frame;
    f.pxPerTile = zoom;
    f.time = (performance.now() - this.start) / 1000;
    f.planet = frenteFx.planet;
    f.night = frenteFx.night;
    this.light.setMood(f.planet, f.night);
    if (this.dirty !== null && performance.now() - this.dirtyAt > 400) {
      const d = this.dirty;
      this.dirty = null;
      this.field.refresh(this.terrainSource(), d.x0, d.y0, d.x1, d.y1);
    }
    this.keepPace();
    this.resize(w, h);
  }

  /** The picture the 2D passes paint the ground's overlays into. */
  get groundTarget(): {
    fbo: WebGLFramebuffer;
    tex: WebGLTexture;
    w: number;
    h: number;
  } {
    return { ...this.picture!, w: this.w, h: this.pictureH };
  }

  private get pictureH(): number {
    return Math.round(this.h * (1 + GROUND_OVERSCAN));
  }

  /** Paint land and sea over the bound target. */
  drawGround(
    land: MapLayerPass | undefined,
    water: MapLayerPass | undefined,
  ): void {
    this.ground.drawPicture(this.frame, land, water);
  }

  /** Everything solid, then smoke; the result goes to the canvas. */
  draw(cssZoom: number): void {
    const gl = this.gl;
    const now = performance.now();
    const dt = Math.min(0.1, (now - (this.last || now)) / 1000);
    this.last = now;
    const { proj, frame, light, models } = this;

    this.list.length = 0;
    this.particles.step(dt);
    this.placeBuildings(cssZoom);
    this.placeUnits(cssZoom, now, dt);
    this.placeMotherships(now);
    this.placeDomes(now);
    this.placeFires(frame.time);
    this.placeGhost(cssZoom);
    models.prepare(this.list, frame.pxPerTile);

    gl.disable(gl.BLEND);
    if (light.shadows) {
      light.aim(proj, 14);
      light.drawShadows(() => models.drawShadow(light.shadowMat));
    }

    gl.bindFramebuffer(gl.FRAMEBUFFER, this.solid!.fbo);
    gl.viewport(0, 0, this.w, this.h);
    gl.clearColor(0, 0, 0, 1);
    gl.clearDepth(1);
    gl.depthMask(true);
    gl.enable(gl.DEPTH_TEST);
    gl.depthFunc(gl.LEQUAL);
    gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
    this.ground.drawRelief(
      frame,
      this.picture!.tex,
      this.w,
      this.pictureH,
      light,
    );
    models.draw(proj.viewProj, proj.eye, frame.time, light, false);
    // See-through things: tested against the rest but not hiding each other.
    gl.depthMask(false);
    gl.enable(gl.BLEND);
    gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA);
    models.draw(proj.viewProj, proj.eye, frame.time, light, true);
    const bright = 1 - 0.8 * frame.night;
    this.particles.draw(proj, [bright, bright, Math.min(1, bright + 0.05)]);
    light.release();
    gl.depthMask(true);
    gl.disable(gl.DEPTH_TEST);
    gl.disable(gl.BLEND);

    // Smooth the edges down to one picture and put it on the canvas.
    gl.bindFramebuffer(gl.READ_FRAMEBUFFER, this.solid!.fbo);
    gl.bindFramebuffer(gl.DRAW_FRAMEBUFFER, this.resolved!.fbo);
    gl.blitFramebuffer(
      0,
      0,
      this.w,
      this.h,
      0,
      0,
      this.w,
      this.h,
      gl.COLOR_BUFFER_BIT,
      gl.NEAREST,
    );
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    gl.viewport(0, 0, this.w, this.h);
    gl.useProgram(this.present);
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, this.resolved!.tex);
    gl.uniform1i(this.uPresent.uScene, 0);
    gl.uniform2f(this.uPresent.uTexel, 1 / this.w, 1 / this.h);
    gl.uniform1f(this.uPresent.uVignette, 0.16);
    gl.bindVertexArray(this.presentVao);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
    gl.bindVertexArray(null);
    gl.enable(gl.BLEND);
    gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA);

    setStand({
      up: proj.up,
      scaleX: proj.ground[0],
      scaleY: proj.scaleY,
      mapW: this.mapW,
      mapH: this.mapH,
      heightTex: this.field.heightTex,
    });
  }

  /**
   * Below some 24 frames a second for a while, first soften the edges less,
   * then drop the shadows and most of the smoke.
   */
  private keepPace(): void {
    if (this.eased >= 2 || this.last === 0 || document.hidden) return;
    const dt = (performance.now() - this.last) / 1000;
    this.slow = Math.max(0, this.slow + (dt > 0.042 ? Math.min(dt, 0.2) : -dt));
    if (this.slow < 4) return;
    this.slow = 0;
    this.eased++;
    if (this.eased === 1) {
      this.samples = 0;
      this.w = 0; // the frame's buffers are made again
    } else {
      this.light.dispose();
      this.light = new Light(this.gl, 0);
      this.light.setMood(this.frame.planet, this.frame.night);
      this.detail *= 0.4;
    }
  }

  /** The camera for a flat layer h tiles up (storm clouds). */
  planeAt(h: number, out: Float32Array): Float32Array {
    return planeAt(this.proj, h, out);
  }

  /** On screen, with room for something `r` tiles across? */
  private visible(x: number, y: number, h: number, r: number): boolean {
    const q = toNdc(this.proj, x, y, h);
    if (q.w <= 0.05) return false;
    const mx = (r * this.proj.ground[0]) / q.w;
    const my = (r * this.proj.scaleY) / q.w;
    return q.x > -1 - mx && q.x < 1 + mx && q.y > -1 - my * 1.6 && q.y < 1 + my;
  }

  private colorOf(id: number): readonly [number, number, number] {
    const o = id * 4;
    const p = this.palette;
    return [p[o], p[o + 1], p[o + 2]];
  }

  /** Size of a building's plot in tiles at this zoom. */
  private plot(cssZoom: number): number {
    const t = smooth((Math.log(cssZoom) - Math.log(0.45)) / Math.log(5));
    const px = PLOT_PX_FAR + (PLOT_PX_NEAR - PLOT_PX_FAR) * t;
    return Math.max(PLOT, px / cssZoom);
  }

  private modelFor(u: UnitState): ModelName {
    if (frenteFx.alienOwners.has(u.ownerID)) {
      return ALIEN_DEFENCE.has(u.unitType) ? "alienBeam" : "alienSpire";
    }
    if (frenteFx.planet !== "earth") {
      if (u.unitType === UT_AIRPORT) return "spaceport";
      if (u.unitType === UT_CITY) {
        return u.level <= 2 ? "colony0" : u.level <= 7 ? "colony1" : "colony2";
      }
    }
    if (u.unitType === UT_CITY) {
      return `city${cityTier(u.level)}` as ModelName;
    }
    return BUILDINGS[u.unitType] ?? "city0";
  }

  /** How far the ground rises above h under a plot of this size. */
  private bump(x: number, y: number, size: number, h: number): number {
    const r = size * 0.42;
    let top = h;
    for (const [dx, dy] of [
      [-r, -r],
      [r, -r],
      [-r, r],
      [r, r],
    ]) {
      top = Math.max(top, this.field.heightAt(x + dx, y + dy));
    }
    return top - h + 0.05;
  }

  private buildProgress(u: UnitState): number {
    if (!u.underConstruction || u.constructionStartTick === null) return 1;
    const total =
      this.config.unitInfo(u.unitType as UnitType).constructionDuration ?? 50;
    const part = clamp(
      (performance.now() - this.tickAt) / this.config.msPerTick(),
    );
    return clamp((this.gameTick + part - u.constructionStartTick) / total);
  }

  private placeBuildings(cssZoom: number): void {
    const size = this.plot(cssZoom);
    const smoky = size * cssZoom > 38;
    const time = this.frame.time;
    for (const b of this.buildings.values()) {
      const u = b.unit;
      const h = this.field.heightAt(b.x, b.y);
      if (!this.visible(b.x, b.y, h, size)) continue;
      const [r, g, bl] = this.colorOf(u.ownerID);
      const model = this.modelFor(u);
      const seed = (u.id * 0.6180339) % 1;
      const hot = this.highlight?.has(u.unitType) ?? false;
      const upgrading =
        this.ghost?.canUpgrade === true &&
        this.ghost.upgradeTargetTile === u.pos;
      const doomed =
        u.markedForDeletion !== false && Math.floor(time * 3) % 2 === 0;
      const base: ModelInstance = {
        model,
        x: b.x,
        y: b.y,
        // Drawn bigger than its levelled plot when seen from far away.
        h: h + (size > PLOT * 1.05 ? this.bump(b.x, b.y, size, h) : 0.05),
        scale: size,
        r,
        g,
        b: bl,
        seed,
        tint: doomed ? 0.45 : upgrading ? 0.3 : hot ? 0.22 : 0,
        glow: hot || upgrading ? 0.16 + 0.1 * Math.sin(time * 5) : 0,
      };
      if (doomed) {
        base.r = 0.9;
        base.g = 0.15;
        base.b = 0.1;
      } else if (upgrading) {
        base.r = 0.2;
        base.g = 0.95;
        base.b = 0.3;
      }
      if (u.underConstruction) {
        this.list.push({ ...base, model: "site", tint: 0 });
        base.rise = this.buildProgress(u);
        if (base.rise > 0.02) this.list.push(base);
        continue;
      }
      this.list.push(base);
      if (model === "factory" && smoky)
        this.chimneys(b.x, b.y, base.h, size, seed);
    }
  }

  /** Smoke of a factory: worked out from the clock, nothing to remember. */
  private chimneys(
    x: number,
    y: number,
    h: number,
    size: number,
    seed: number,
  ): void {
    const n = Math.round(3 + 6 * this.detail);
    const t = this.frame.time;
    for (const [cx, cy, cz, r, white] of [
      [-0.36, -0.22, 0.54, 0.03, 0],
      [-0.23, -0.26, 0.46, 0.026, 0],
      [0.3, -0.24, 0.33, 0.07, 1],
    ]) {
      for (let i = 0; i < n; i++) {
        const k = (t * 0.17 + i / n + seed + cx) % 1;
        const g = white ? 0.92 : 0.5 + 0.2 * k;
        this.particles.still(
          x + (cx + k * 0.42) * size,
          y + (cy - k * 0.1) * size,
          h + (cz + 0.34 * Math.sqrt(k)) * size,
          size * (r + k * 0.12),
          [g, g, g],
          (white ? 0.42 : 0.5) * Math.min(1, k * 8) * (1 - k),
          0,
          (seed + i * 0.37) % 1,
        );
      }
    }
  }

  private placeUnits(cssZoom: number, now: number, dt: number): void {
    const ms = this.config.msPerTick();
    const ceiling = this.proj.eye[2] * 0.8;
    const time = this.frame.time;
    const turn = 1 - Math.exp(-dt * 7);
    for (const t of this.tracks.values()) {
      const u = t.unit;
      const type = u.unitType;
      const k = clamp((now - t.at) / ms);
      t.x = t.x0 + (t.x1 - t.x0) * k;
      t.y = t.y0 + (t.y1 - t.y0) * k;
      t.yaw = turnTowards(t.yaw, t.yawTo, turn);
      if (u.waitTicks > 0 || frenteFx.hidden.has(u.id)) continue;
      let key: string = type;
      if (type === UT_TRAIN) {
        key =
          u.trainType === TrainType.Engine ||
          u.trainType === TrainType.TailEngine
            ? "engine"
            : u.loaded
              ? "loaded"
              : "carriage";
      }
      const v = VEHICLES[key];
      if (v === undefined) continue;
      const scale = Math.max(v.len, v.px / cssZoom);
      const moving = t.speed > 0.1 && now - t.at < 1200;

      // Height and pitch.
      let h = 0;
      let pitch = 0;
      let roll = 0;
      if (SHIPS.has(type)) {
        roll = Math.sin(time * 1.1 + u.id) * 0.025;
        pitch = Math.sin(time * 0.9 + u.id * 1.7) * 0.012;
        h = 0.04;
        if (type === UT_SUBMARINE) h = -0.012 * scale;
      } else if (BALLISTIC.has(type)) {
        [h, pitch] = this.ballistic(t);
      } else if (type === UT_MIRV_WARHEAD) {
        const p = this.progress(t);
        h = t.sh * (1 - p * p);
        pitch = -Math.atan2(2 * t.sh * p + 4, this.span(t));
      } else if (type === UT_FIGHTER || type === UT_CARGO_PLANE) {
        const up = smooth((now - t.born) / 2200);
        const left = type === UT_CARGO_PLANE ? this.landing(u, t.x, t.y) : 1;
        const a = Math.min(up, left);
        const floor = this.field.heightAt(t.x, t.y) * 0.6;
        h = 0.6 + (FLIGHT_HEIGHT + floor) * a;
        let d = (t.yawTo - t.yaw) % TAU;
        if (d > Math.PI) d -= TAU;
        if (d < -Math.PI) d += TAU;
        roll = clamp(d * 1.1, -0.9, 0.9);
        pitch = up < 1 ? 0.22 * (1 - up) : left < 1 ? -0.1 * (1 - left) : 0;
      } else if (type === UT_SAM_MISSILE) {
        const target = this.tracks.get(u.targetUnitId ?? -1);
        const top = target?.h ?? 16;
        const p = this.progress(t, target?.x, target?.y);
        h = Math.max(1.5, top * p);
        pitch = Math.atan2(top, this.span(t, target?.x, target?.y));
      } else if (type === UT_SHELL) {
        h = 1.4;
      } else if (type === UT_RAILGUN_SHOT) {
        h = 4 + this.field.heightAt(t.x, t.y);
      } else if (type === UT_ALIEN_SHIP) {
        h = 4.5 + Math.sin(time * 1.6 + u.id) * 0.5;
        h += this.field.heightAt(t.x, t.y);
        roll = Math.sin(time * 1.1 + u.id) * 0.07;
      } else if (type === UT_TRAIN) {
        h = this.field.heightAt(t.x, t.y) + 0.05;
        const c = Math.cos(t.yaw) * scale * 0.5;
        const s = Math.sin(t.yaw) * scale * 0.5;
        pitch = Math.atan2(
          this.field.heightAt(t.x + c, t.y + s) -
            this.field.heightAt(t.x - c, t.y - s),
          scale,
        );
      }
      // Nothing flies behind the camera.
      if (h > 0) h = (h * ceiling) / (h * 0.6 + ceiling);
      t.h = h;
      if (!this.visible(t.x, t.y, h, scale)) continue;

      const [r, g, b] = this.colorOf(u.ownerID);
      const selected = this.selected.includes(u.id);
      this.list.push({
        model: v.model,
        x: t.x,
        y: t.y,
        h: h + (SHIPS.has(type) ? 0 : 0.03 * scale),
        scale,
        yaw: type === UT_ALIEN_SHIP ? time * 0.8 : t.yaw,
        pitch,
        roll,
        r,
        g,
        b,
        seed: (u.id * 0.6180339) % 1,
        glow: selected ? 0.1 + 0.07 * Math.sin(time * 6) : 0,
        noShadow: h > 40,
      });
      if (SHIPS.has(type) && moving) {
        this.list.push({
          model: "wake",
          x: t.x,
          y: t.y,
          h: 0.03,
          scale,
          yaw: t.yaw,
          r: 1,
          g: 1,
          b: 1,
          alpha: 0.98 * clamp(t.speed / 3, 0.35, 1),
        });
      }
      this.exhaust(t, type, scale, pitch, dt);
    }
  }

  /** Length of the flight and how much of it is behind, by distance. */
  private span(t: Track, tx?: number, ty?: number): number {
    const tile = t.unit.targetTile;
    const x = tx ?? (tile === null ? t.x : (tile % this.mapW) + 0.5);
    const y = ty ?? (tile === null ? t.y : Math.floor(tile / this.mapW) + 0.5);
    return Math.max(1, Math.hypot(x - t.sx, y - t.sy));
  }

  private progress(t: Track, tx?: number, ty?: number): number {
    const tile = t.unit.targetTile;
    if (tx === undefined && tile === null) return 0.5;
    const x = tx ?? (tile! % this.mapW) + 0.5;
    const y = ty ?? Math.floor(tile! / this.mapW) + 0.5;
    const done = Math.hypot(t.x - t.sx, t.y - t.sy);
    const left = Math.hypot(x - t.x, y - t.y);
    return done / Math.max(1e-3, done + left);
  }

  /** Height and pitch of a missile along its arc. */
  private ballistic(t: Track): [number, number] {
    const span = this.span(t);
    const peak = Math.min(110, span * 0.32 + 6);
    const p = this.progress(t);
    const from = this.field.heightAt(t.sx, t.sy);
    const h = from * (1 - p) + 4 * peak * p * (1 - p);
    return [h, Math.atan2(4 * peak * (1 - 2 * p), span)];
  }

  /** 1 cruising, down to 0 over the airport it flies to. */
  private landing(u: UnitState, x: number, y: number): number {
    const port = this.buildings.get(u.targetUnitId ?? -1);
    let tx: number;
    let ty: number;
    if (port !== undefined) {
      tx = port.x;
      ty = port.y;
    } else if (u.targetTile !== null) {
      tx = (u.targetTile % this.mapW) + 0.5;
      ty = Math.floor(u.targetTile / this.mapW) + 0.5;
    } else {
      return 1;
    }
    return smooth(Math.hypot(tx - x, ty - y) / 30);
  }

  /** Trails of fire and smoke behind whatever burns fuel. */
  private exhaust(
    t: Track,
    type: string,
    scale: number,
    pitch: number,
    dt: number,
  ): void {
    const rocket =
      BALLISTIC.has(type) ||
      type === UT_SAM_MISSILE ||
      type === UT_MIRV_WARHEAD;
    if (!rocket && type !== UT_RAILGUN_SHOT) return;
    const c = Math.cos(pitch);
    const x = t.x - Math.cos(t.yaw) * c * scale * 0.55;
    const y = t.y - Math.sin(t.yaw) * c * scale * 0.55;
    const h = t.h - Math.sin(pitch) * scale * 0.55;
    const s = scale * (type === UT_MIRV_WARHEAD ? 0.2 : 0.11);
    if (type === UT_RAILGUN_SHOT) {
      this.particles.still(
        t.x,
        t.y,
        t.h,
        scale * 0.35,
        [0.5, 0.85, 1],
        0.7,
        1,
        0.3,
      );
      return;
    }
    const flick = 0.85 + 0.3 * Math.random();
    this.particles.still(
      x,
      y,
      h,
      s * 1.7 * flick,
      [1, 0.72, 0.32],
      0.95,
      1,
      0.5,
    );
    this.particles.still(x, y, h, s * 3.6, [1, 0.45, 0.12], 0.35, 1, 0.2);
    if (type === UT_MIRV_WARHEAD && this.particles.room < 0.5) return;
    t.puff += dt * 36 * this.detail;
    while (t.puff >= 1) {
      t.puff -= 1;
      this.particles.add({
        x,
        y,
        h,
        vx: (Math.random() - 0.5) * s,
        vy: (Math.random() - 0.5) * s,
        vh: s * 0.3,
        r0: s * 0.9,
        r1: s * (3 + Math.random()),
        life: type === UT_SAM_MISSILE ? 1.6 : 3.2,
        color: [1.1, 1.08, 1.05],
        to: [0.95, 0.95, 0.96],
        alpha: 0.5,
      });
    }
  }

  private placeMotherships(now: number): void {
    if (frenteFx.motherships.length === 0) return;
    frenteFx.motherships = frenteFx.motherships.filter(
      (m) => now - m.at < mothershipDuration(m),
    );
    for (const m of frenteFx.motherships) {
      for (let i = 0; i < m.sites.length; i++) {
        const f = saucerFrame(m, i, now);
        if (f === null || f.alpha <= 0) continue;
        const away = (f.scale - 1) / 3;
        const floor = this.field.heightAt(f.site.x, f.site.y);
        const hover = f.size * 1.5;
        const h =
          floor + hover + Math.min(away * f.size * 12, this.proj.eye[2] * 0.7);
        const x = f.site.x - away * f.size * 7;
        const y = f.site.y - away * f.size * 4;
        const scale = f.size * 2.6;
        if (!this.visible(x, y, h, scale)) continue;
        this.list.push({
          model: "saucer",
          x,
          y,
          h,
          scale,
          yaw: now / 900 + i,
          roll: Math.sin(now / 700 + i) * 0.05,
          r: 0.5,
          g: 1,
          b: 0.4,
          alpha: f.alpha < 0.98 ? f.alpha * 0.98 : 1,
        });
        if (f.beam > 0.02) {
          this.list.push({
            model: "beam",
            x: f.site.x,
            y: f.site.y,
            h: floor,
            scale: hover * 0.97,
            r: 0.5,
            g: 1,
            b: 0.5,
            alpha: Math.min(0.98, f.beam),
          });
        }
      }
    }
  }

  /** A shield's dome flares up when something hits it. */
  private placeDomes(now: number): void {
    for (const p of frenteFx.pulses) {
      const t = (now - p.at) / (p.kind === "up" ? 1400 : 1100);
      if (t < 0 || t >= 1) continue;
      const fail = p.kind === "fail";
      this.list.push({
        model: "dome",
        x: p.x + 0.5,
        y: p.y + 0.5,
        h: this.field.heightAt(p.x, p.y) - 0.2,
        scale: p.radius * (p.kind === "up" ? smooth(t * 2.2) : 1) + 0.01,
        r: fail ? 1 : 0.35,
        g: fail ? 0.35 : 0.8,
        b: fail ? 0.25 : 1,
        alpha: 0.95 * (1 - smooth(t)),
      });
    }
  }

  /** Wildfires and erupting volcanoes. */
  private placeFires(time: number): void {
    const n = Math.round(10 + 34 * this.detail);
    for (const f of frenteFx.fires) {
      if (!this.visible(f.x, f.y, 0, f.radius * 2)) continue;
      for (let i = 0; i < n; i++) {
        const a = i * 2.39996;
        const d = f.radius * Math.sqrt((i + 0.5) / n);
        const x = f.x + Math.cos(a) * d;
        const y = f.y + Math.sin(a) * d;
        const h = this.field.heightAt(x, y);
        const k = (time * 0.7 + i * 0.37) % 1;
        const s = Math.max(1.2, f.radius * 0.13);
        this.particles.still(
          x,
          y,
          h + s * (0.3 + k * 1.1),
          s * (1 - 0.5 * k),
          [1, 0.55 - 0.25 * k, 0.12],
          0.75 * (1 - k) * Math.min(1, k * 6),
          1,
          (i * 0.61) % 1,
        );
        if (i % 2 === 0) {
          const q = (time * 0.16 + i * 0.29) % 1;
          this.particles.still(
            x + q * s * 5,
            y - q * s,
            h + s * (1 + q * 7),
            s * (0.8 + q * 2.4),
            [0.3, 0.28, 0.27],
            0.42 * (1 - q) * Math.min(1, q * 5),
            0,
            (i * 0.23) % 1,
          );
        }
      }
    }
    for (const f of frenteFx.ash) {
      if (!this.visible(f.x, f.y, 0, f.radius * 2)) continue;
      const base = this.field.heightAt(f.x, f.y);
      const s = Math.max(2, f.radius * 0.16);
      for (let i = 0; i < n; i++) {
        const k = (time * 0.12 + i / n) % 1;
        const a = i * 2.39996;
        const g = 0.24 + 0.16 * k;
        this.particles.still(
          f.x + Math.cos(a) * s * k * 1.8 + k * k * f.radius * 0.7,
          f.y + Math.sin(a) * s * k * 1.8,
          base + k * f.radius * 0.9,
          s * (0.5 + k * 2.2),
          [g, g * 0.95, g * 0.92],
          0.7 * (1 - k) * Math.min(1, k * 10),
          k < 0.08 ? 1 - k * 12 : 0,
          (i * 0.41) % 1,
        );
      }
    }
  }

  /** The building being placed, see-through under the cursor. */
  private placeGhost(cssZoom: number): void {
    const g = this.ghost;
    if (g === null || g.canUpgrade) return;
    const alien = frenteFx.alienOwners.has(g.ownerID);
    const model: ModelName | undefined = alien
      ? "alienSpire"
      : g.ghostType === UT_CITY
        ? frenteFx.planet === "earth"
          ? "city1"
          : "colony0"
        : g.ghostType === UT_AIRPORT && frenteFx.planet !== "earth"
          ? "spaceport"
          : BUILDINGS[g.ghostType];
    if (model === undefined) return;
    const x = g.tileX + 0.5;
    const y = g.tileY + 0.5;
    const [r, gr, b] = g.canBuild
      ? this.colorOf(g.ownerID)
      : ([0.95, 0.15, 0.1] as const);
    const size = this.plot(cssZoom);
    const h = this.field.heightAt(x, y);
    this.list.push({
      model,
      x,
      y,
      h: h + this.bump(x, y, size, h) + 0.2,
      scale: size,
      r,
      g: gr,
      b,
      alpha: g.canBuild ? 0.72 : 0.5,
      tint: g.canBuild ? 0.12 : 0.75,
    });
  }

  // ---------------------------------------------------------------------

  private resize(w: number, h: number): void {
    if (w === this.w && h === this.h) return;
    this.freeTargets();
    this.w = w;
    this.h = h;
    const gl = this.gl;
    const target = (tw: number, th: number) => {
      const tex = gl.createTexture()!;
      gl.activeTexture(gl.TEXTURE0);
      gl.bindTexture(gl.TEXTURE_2D, tex);
      gl.texStorage2D(gl.TEXTURE_2D, 1, gl.RGBA8, tw, th);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
      const fbo = gl.createFramebuffer()!;
      gl.bindFramebuffer(gl.FRAMEBUFFER, fbo);
      gl.framebufferTexture2D(
        gl.FRAMEBUFFER,
        gl.COLOR_ATTACHMENT0,
        gl.TEXTURE_2D,
        tex,
        0,
      );
      return { fbo, tex };
    };
    this.picture = target(w, this.pictureH);
    this.resolved = target(w, h);
    const fbo = gl.createFramebuffer()!;
    gl.bindFramebuffer(gl.FRAMEBUFFER, fbo);
    const buffer = (format: number, at: number) => {
      const rb = gl.createRenderbuffer()!;
      gl.bindRenderbuffer(gl.RENDERBUFFER, rb);
      gl.renderbufferStorageMultisample(
        gl.RENDERBUFFER,
        this.samples,
        format,
        w,
        h,
      );
      gl.framebufferRenderbuffer(gl.FRAMEBUFFER, at, gl.RENDERBUFFER, rb);
      return rb;
    };
    this.solid = {
      fbo,
      color: buffer(gl.RGBA8, gl.COLOR_ATTACHMENT0),
      depth: buffer(gl.DEPTH_COMPONENT24, gl.DEPTH_ATTACHMENT),
    };
    gl.bindRenderbuffer(gl.RENDERBUFFER, null);
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
  }

  private freeTargets(): void {
    const gl = this.gl;
    for (const t of [this.picture, this.resolved]) {
      if (t === null) continue;
      gl.deleteFramebuffer(t.fbo);
      gl.deleteTexture(t.tex);
    }
    if (this.solid !== null) {
      gl.deleteFramebuffer(this.solid.fbo);
      gl.deleteRenderbuffer(this.solid.color);
      gl.deleteRenderbuffer(this.solid.depth);
    }
    this.picture = null;
    this.resolved = null;
    this.solid = null;
  }

  dispose(): void {
    setView3dReady(false);
    setStand(null);
    this.freeTargets();
    this.particles.dispose();
    this.models.dispose();
    this.light.dispose();
    this.ground.dispose();
    this.field.dispose();
    this.gl.deleteProgram(this.present);
    this.gl.deleteVertexArray(this.presentVao);
  }
}
