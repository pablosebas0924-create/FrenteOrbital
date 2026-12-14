/**
 * LightningPass — Frente Orbital: purely cosmetic electric bolts that a
 * railgun slug throws off along its straight flight path.
 *
 * For every railgun shot in flight it draws a few jagged bolts between the
 * gun and the slug (re-randomised every few frames so they crackle) plus
 * short branching sparks around the slug itself. When the slug lands the
 * bolts linger and fade out for a moment. Geometry is built on the CPU each
 * frame as thin quads in world space; nothing here touches the simulation.
 */

import { deviceProfile } from "../../../DeviceProfile";
import { frenteFx } from "../../FrenteFx";
import type { UnitState } from "../../types";
import { UT_RAILGUN_SHOT } from "../../types";
import { createProgram } from "../utils/GlUtils";

import fragSrc from "../shaders/lightning/lightning.frag.glsl?raw";
import vertSrc from "../shaders/lightning/lightning.vert.glsl?raw";

const FLOATS_PER_VERTEX = 4; // x, y, alpha, core
/** How long the bolts linger after the slug lands (ms). */
const FADE_MS = 1800;
/** How often the bolt shapes are re-rolled (ms). */
const REROLL_MS = 70;

interface Shot {
  originX: number;
  originY: number;
  headX: number;
  headY: number;
  /** Still charging on the gun (no bolts yet). */
  charging: boolean;
  /** performance.now() when it landed, or -1 while in flight. */
  landedAt: number;
  seed: number;
}

/**
 * Frente Orbital: scales a particle or segment count by the device picked at
 * start (fewer on phones and laptops), never below `min`.
 */
function detail(n: number, min = 3): number {
  return Math.max(min, Math.round(n * deviceProfile().fxDetail));
}

export class LightningPass {
  private gl: WebGL2RenderingContext;
  private program: WebGLProgram;
  private vao: WebGLVertexArrayObject;
  private buf: WebGLBuffer;
  private uCamera: WebGLUniformLocation;
  private shots = new Map<number, Shot>();
  private data = new Float32Array(4096);
  private count = 0;
  private lastRoll = 0;
  private roll = 0;

  constructor(
    gl: WebGL2RenderingContext,
    private mapW: number,
  ) {
    this.gl = gl;
    this.program = createProgram(gl, vertSrc, fragSrc, "LightningPass");
    this.uCamera = gl.getUniformLocation(this.program, "uCamera")!;
    this.vao = gl.createVertexArray()!;
    this.buf = gl.createBuffer()!;
    gl.bindVertexArray(this.vao);
    gl.bindBuffer(gl.ARRAY_BUFFER, this.buf);
    const stride = FLOATS_PER_VERTEX * 4;
    gl.enableVertexAttribArray(0);
    gl.vertexAttribPointer(0, 2, gl.FLOAT, false, stride, 0);
    gl.enableVertexAttribArray(1);
    gl.vertexAttribPointer(1, 1, gl.FLOAT, false, stride, 8);
    gl.enableVertexAttribArray(2);
    gl.vertexAttribPointer(2, 1, gl.FLOAT, false, stride, 12);
    gl.bindVertexArray(null);
  }

  /** Track railgun slugs from the latest unit states. */
  updateUnits(units: ReadonlyMap<number, UnitState>): void {
    const now = performance.now();
    for (const u of units.values()) {
      if (u.unitType !== UT_RAILGUN_SHOT) continue;
      const x = (u.pos % this.mapW) + 0.5;
      const y = Math.floor(u.pos / this.mapW) + 0.5;
      let s = this.shots.get(u.id);
      if (s === undefined) {
        s = {
          originX: x,
          originY: y,
          headX: x,
          headY: y,
          charging: true,
          landedAt: -1,
          seed: u.id * 7919,
        };
        this.shots.set(u.id, s);
      }
      if (x !== s.originX || y !== s.originY) s.charging = false;
      s.headX = x;
      s.headY = y;
      if (!u.isActive && s.landedAt < 0) {
        s.landedAt = u.reachedTarget ? now : now - FADE_MS;
      }
    }
    for (const [id, s] of this.shots) {
      if (!units.has(id) && s.landedAt < 0) s.landedAt = now;
      if (s.landedAt >= 0 && now - s.landedAt > FADE_MS) this.shots.delete(id);
    }
  }

  draw(cameraMatrix: Float32Array, zoom: number): void {
    if (this.shots.size === 0 && !frenteFx.hasAnything()) return;
    const now = performance.now();
    if (now - this.lastRoll > REROLL_MS) {
      this.lastRoll = now;
      this.roll++;
    }
    this.count = 0;
    // Line widths are in screen pixels, converted to tiles.
    const px = 1 / Math.max(0.05, zoom);
    for (const s of this.shots.values()) {
      if (s.charging) {
        this.sparks(s.headX, s.headY, 3, 4, s.seed + this.roll, 0.9, px);
        continue;
      }
      const fade =
        s.landedAt < 0 ? 1 : Math.max(0, 1 - (now - s.landedAt) / FADE_MS);
      if (fade <= 0) continue;
      const dx = s.headX - s.originX;
      const dy = s.headY - s.originY;
      const len = Math.hypot(dx, dy);
      if (len < 1) continue;
      for (let b = 0; b < 3; b++) {
        const rand = mulberry(s.seed + this.roll * 31 + b * 977);
        const amp = Math.min(6, 1.5 + len * 0.01) * (b === 0 ? 1 : 1.6);
        this.bolt(s, len, amp, rand, fade * (b === 0 ? 1 : 0.55), px);
      }
      if (s.landedAt < 0) {
        this.sparks(s.headX, s.headY, 5, 7, s.seed + this.roll, fade, px);
      } else {
        this.sparks(s.headX, s.headY, 8, 14, s.seed + this.roll, fade, px);
      }
    }
    this.drawStorms(now, px);
    this.drawFires(now, px);
    this.drawHurricanes(now, px);
    this.drawAsh(now, px);
    this.drawShocks(now, px);
    this.drawPulses(now, px);
    if (this.count === 0) return;

    const gl = this.gl;
    gl.useProgram(this.program);
    gl.uniformMatrix3fv(this.uCamera, false, cameraMatrix);
    gl.bindVertexArray(this.vao);
    gl.bindBuffer(gl.ARRAY_BUFFER, this.buf);
    gl.bufferData(
      gl.ARRAY_BUFFER,
      this.data.subarray(0, this.count * FLOATS_PER_VERTEX),
      gl.DYNAMIC_DRAW,
    );
    gl.blendFunc(gl.SRC_ALPHA, gl.ONE);
    gl.drawArrays(gl.TRIANGLES, 0, this.count);
    gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA);
    gl.bindVertexArray(null);
  }

  /** Storms: swirling grey wind bands, now and then a lightning flash. */
  private drawStorms(now: number, px: number): void {
    const STORM = 2;
    for (const s of frenteFx.storms) {
      const spin = (now / 1000) * 0.7 + s.id;
      const arms = 7;
      for (let k = 0; k < arms; k++) {
        let px0 = s.x;
        let py0 = s.y;
        for (let i = 1; i <= 12; i++) {
          const t = i / 12;
          const ang = spin + (k * Math.PI * 2) / arms + t * 2.2;
          const r = s.radius * (0.12 + 0.88 * t);
          const x = s.x + Math.cos(ang) * r;
          const y = s.y + Math.sin(ang) * r;
          const a = 0.32 * Math.sin(Math.PI * t);
          this.segment(px0, py0, x, y, 9 * px, a * 0.5, STORM);
          this.segment(px0, py0, x, y, 2.5 * px, a, STORM + 1);
          px0 = x;
          py0 = y;
        }
      }
      // Dashed outline so the edge of the slow zone is clear.
      const dashes = 36;
      for (let i = 0; i < dashes; i += 2) {
        const a0 = (i / dashes) * Math.PI * 2 - spin * 0.3;
        const a1 = ((i + 1) / dashes) * Math.PI * 2 - spin * 0.3;
        this.segment(
          s.x + Math.cos(a0) * s.radius,
          s.y + Math.sin(a0) * s.radius,
          s.x + Math.cos(a1) * s.radius,
          s.y + Math.sin(a1) * s.radius,
          2 * px,
          0.35,
          STORM + 1,
        );
      }
      // A lightning flash every few seconds.
      const beat = Math.floor(now / 140) + s.id * 17;
      if (beat % 19 === 0) {
        const rand = mulberry(beat * 31 + s.id);
        const sx = s.x + (rand() - 0.5) * s.radius;
        const sy = s.y + (rand() - 0.5) * s.radius;
        this.sparks(sx, sy, 3, s.radius * 0.25, beat, 0.9, px);
      }
    }
  }

  /** Wildfires: flickering flame tongues over the burning ground. */
  private drawFires(now: number, px: number): void {
    const FIRE = 8;
    for (const f of frenteFx.fires) {
      const n = detail(Math.max(8, Math.floor(f.radius * 2.2)));
      const rand = mulberry(f.id * 101 + 7);
      for (let i = 0; i < n; i++) {
        const ang = rand() * Math.PI * 2;
        const d = Math.sqrt(rand()) * f.radius;
        const x = f.x + Math.cos(ang) * d;
        const y = f.y + Math.sin(ang) * d;
        const flick = 0.5 + 0.5 * Math.sin(now / 90 + i * 1.7 + f.id);
        const h = (1.2 + rand() * 1.6) * (0.6 + 0.4 * flick);
        const sway = Math.sin(now / 260 + i) * 0.4;
        this.segment(x, y, x + sway, y - h, 6 * px, 0.35 * flick, FIRE);
        this.segment(x, y, x + sway * 0.6, y - h * 0.6, 2 * px, 0.8, FIRE + 1);
      }
      // A ring of embers marks the front.
      const dashes = 28;
      for (let i = 0; i < dashes; i += 2) {
        const a0 = (i / dashes) * Math.PI * 2 + now / 3000;
        const a1 = ((i + 1) / dashes) * Math.PI * 2 + now / 3000;
        this.segment(
          f.x + Math.cos(a0) * f.radius,
          f.y + Math.sin(a0) * f.radius,
          f.x + Math.cos(a1) * f.radius,
          f.y + Math.sin(a1) * f.radius,
          2 * px,
          0.45,
          FIRE,
        );
      }
    }
  }

  /** Hurricanes: a big spiral with an eye, its size and speed set by strength. */
  private drawHurricanes(now: number, px: number): void {
    const WIND = 2;
    const RAIN = 10;
    for (const h of frenteFx.hurricanes) {
      // Engine strength runs 0–100; 0.3–2.5 here.
      const s = Math.max(0.3, Math.min(2.5, h.strength / 40));
      const spin = -(now / 1000) * (0.8 + s * 0.5) + h.id;
      const arms = 4;
      const steps = detail(20, 8);
      for (let k = 0; k < arms; k++) {
        let x0 = h.x;
        let y0 = h.y;
        for (let i = 1; i <= steps; i++) {
          const t = i / steps;
          const ang = spin + (k * Math.PI * 2) / arms + t * 4.2;
          const r = h.radius * (0.15 + 0.85 * t);
          const x = h.x + Math.cos(ang) * r;
          const y = h.y + Math.sin(ang) * r;
          const a = (0.25 + s * 0.12) * Math.sin(Math.PI * t);
          this.segment(x0, y0, x, y, 14 * px, a * 0.45, WIND);
          this.segment(x0, y0, x, y, 3 * px, a, k % 2 === 0 ? WIND + 1 : RAIN);
          x0 = x;
          y0 = y;
        }
      }
      // The eye.
      const eye = h.radius * 0.12;
      for (let i = 0; i < 12; i++) {
        const a0 = (i / 12) * Math.PI * 2;
        const a1 = ((i + 1) / 12) * Math.PI * 2;
        this.segment(
          h.x + Math.cos(a0) * eye,
          h.y + Math.sin(a0) * eye,
          h.x + Math.cos(a1) * eye,
          h.y + Math.sin(a1) * eye,
          3 * px,
          0.7,
          WIND + 1,
        );
      }
      const beat = Math.floor(now / 120) + h.id * 13;
      if (beat % 11 === 0) {
        const rand = mulberry(beat * 17 + h.id);
        this.sparks(
          h.x + (rand() - 0.5) * h.radius,
          h.y + (rand() - 0.5) * h.radius,
          4,
          h.radius * 0.2,
          beat,
          0.9,
          px,
        );
      }
    }
  }

  /** Volcanic ash: slow dark puffs drifting over the no-fly zone. */
  private drawAsh(now: number, px: number): void {
    const ASH = 14;
    for (const c of frenteFx.ash) {
      const rand = mulberry(c.id * 37 + 3);
      const n = detail(Math.max(10, Math.floor(c.radius * 1.5)));
      for (let i = 0; i < n; i++) {
        const ang = rand() * Math.PI * 2 + now / 9000;
        const d = Math.sqrt(rand()) * c.radius;
        const x = c.x + Math.cos(ang) * d;
        const y = c.y + Math.sin(ang) * d;
        const r = 1.5 + rand() * 3;
        const a = 0.18 + 0.08 * Math.sin(now / 700 + i);
        this.segment(x - r, y, x + r, y, r * 1.6, a, ASH + 1);
      }
      const dashes = 30;
      for (let i = 0; i < dashes; i += 2) {
        const a0 = (i / dashes) * Math.PI * 2;
        const a1 = ((i + 1) / dashes) * Math.PI * 2;
        this.segment(
          c.x + Math.cos(a0) * c.radius,
          c.y + Math.sin(a0) * c.radius,
          c.x + Math.cos(a1) * c.radius,
          c.y + Math.sin(a1) * c.radius,
          2 * px,
          0.5,
          ASH,
        );
      }
    }
  }

  /**
   * A phenomenon about to strike: a red dashed ring over the area it will
   * hit, slowly turning and pulsing faster as the moment comes, with a
   * cross at the centre.
   */
  private drawWarning(
    s: { x: number; y: number; radius: number },
    now: number,
    t: number,
    px: number,
  ): void {
    const RED = 6;
    const pulse = 0.55 + 0.45 * Math.sin(now / (260 - 180 * t));
    const alpha = pulse * (t > 0.95 ? (1 - t) / 0.05 : 1);
    const dashes = 36;
    const spin = now / 4000;
    for (let i = 0; i < dashes; i += 2) {
      const a0 = (i / dashes) * Math.PI * 2 + spin;
      const a1 = ((i + 1) / dashes) * Math.PI * 2 + spin;
      const x0 = s.x + Math.cos(a0) * s.radius;
      const y0 = s.y + Math.sin(a0) * s.radius;
      const x1 = s.x + Math.cos(a1) * s.radius;
      const y1 = s.y + Math.sin(a1) * s.radius;
      this.segment(x0, y0, x1, y1, 8 * px, alpha * 0.3, RED);
      this.segment(x0, y0, x1, y1, 2.5 * px, alpha, RED + 1);
    }
    const c = Math.max(2, s.radius * 0.15);
    this.segment(s.x - c, s.y, s.x + c, s.y, 2.5 * px, alpha, RED + 1);
    this.segment(s.x, s.y - c, s.x, s.y + c, 2.5 * px, alpha, RED + 1);
  }

  /** Earthquakes, tsunamis, eruptions and alien landings: short shock rings. */
  private drawShocks(now: number, px: number): void {
    const DUR: Record<string, number> = {
      quake: 2600,
      tsunami: 3200,
      volcano: 4000,
      alien: 3000,
    };
    const durOf = (s: { kind: string; dur?: number }) =>
      s.dur ?? DUR[s.kind] ?? 3000;
    frenteFx.shocks = frenteFx.shocks.filter((s) => now - s.at < durOf(s));
    for (const s of frenteFx.shocks) {
      const dur = durOf(s);
      const t = (now - s.at) / dur;
      if (s.kind === "warning") {
        this.drawWarning(s, now, t, px);
        continue;
      }
      const alpha = 1 - t;
      const mode =
        s.kind === "quake"
          ? 12
          : s.kind === "tsunami"
            ? 10
            : s.kind === "volcano"
              ? 8
              : 16;
      const rings = s.kind === "tsunami" ? 4 : 3;
      for (let k = 0; k < rings; k++) {
        const tt = t * 1.4 - k * 0.18;
        if (tt <= 0 || tt >= 1) continue;
        const r = s.radius * tt;
        const segs = detail(40, 16);
        const rand = mulberry(Math.floor(now / 80) + k * 7);
        let prevX = 0;
        let prevY = 0;
        for (let i = 0; i <= segs; i++) {
          const ang = (i / segs) * Math.PI * 2;
          // Quakes crack (jagged), waves ripple, the rest are clean rings.
          const jag =
            s.kind === "quake"
              ? (rand() - 0.5) * 1.6
              : s.kind === "tsunami"
                ? Math.sin(ang * 8 + now / 120) * 0.8
                : 0;
          const x = s.x + Math.cos(ang) * (r + jag);
          const y = s.y + Math.sin(ang) * (r + jag);
          if (i > 0) {
            this.segment(prevX, prevY, x, y, 10 * px, alpha * 0.3, mode);
            this.segment(prevX, prevY, x, y, 2.5 * px, alpha, mode + 1);
          }
          prevX = x;
          prevY = y;
        }
      }
      if (s.kind === "volcano" && t < 0.7) {
        // Lava bombs flung out of the crater.
        const rand = mulberry(s.x * 31 + s.y);
        const bombs = detail(14, 4);
        for (let i = 0; i < bombs; i++) {
          const ang = rand() * Math.PI * 2;
          const reach = s.radius * (0.3 + rand() * 0.7) * Math.min(1, t * 2);
          const x = s.x + Math.cos(ang) * reach;
          const y = s.y + Math.sin(ang) * reach - Math.sin(t * Math.PI) * 4;
          this.segment(s.x, s.y, x, y, 2 * px, alpha * 0.6, 8);
          this.segment(x - 0.4, y, x + 0.4, y, 3 * px, alpha, 9);
        }
      }
      if (s.kind === "quake" && t < 0.5) {
        // Ground cracks radiating from the epicentre.
        this.sparks(s.x, s.y, 7, s.radius * 0.35, s.x + s.y, alpha, px);
      }
    }
  }

  /**
   * Pulse-shield domes. Raised: the dome shows for a moment and fades out.
   * Hit by a railgun slug: deflect (the dome lights up and the slug bounces
   * off to another point), stop (the slug disintegrates against it) or fail
   * (the dome flickers, cracks and the slug goes through).
   */
  private drawPulses(now: number, px: number): void {
    const durOf = (k: string) => (k === "up" ? 2600 : 1900);
    frenteFx.pulses = frenteFx.pulses.filter((p) => now - p.at < durOf(p.kind));
    for (const p of frenteFx.pulses) {
      const dur = durOf(p.kind);
      const t = (now - p.at) / dur;
      const mode = p.kind === "fail" ? 6 : 4;
      let alpha = 1 - t;
      let r = p.radius;
      if (p.kind === "up") {
        // Grows out of the generator, holds, then fades to invisible.
        r = p.radius * Math.min(1, t * 3);
        alpha = t < 0.6 ? 0.9 : (1 - t) / 0.4;
      } else if (p.kind === "fail") {
        // Flickers on and off as it breaks.
        alpha *= Math.floor(now / 70) % 2 === 0 ? 1 : 0.25;
      }
      this.dome(p.x, p.y, r, alpha, mode, now, p.kind === "fail", px);
      const hasHit = p.hitX !== undefined && p.hitY !== undefined;
      if (!hasHit || p.kind === "up") continue;
      const hx = p.hitX!;
      const hy = p.hitY!;
      if (p.kind === "deflect" && p.toX !== undefined && p.toY !== undefined) {
        // The slug glances off: a bright bolt from the impact point outward.
        const k = Math.min(1, t * 2.5);
        const ex = hx + (p.toX - hx) * k;
        const ey = hy + (p.toY - hy) * k;
        this.segment(hx, hy, ex, ey, 7 * px, alpha * 0.45, 0);
        this.segment(hx, hy, ex, ey, 2.2 * px, alpha, 1);
        this.sparks(hx, hy, 6, 3, Math.floor(now / 60), alpha, px);
      } else if (p.kind === "stop") {
        // The slug shatters: a burst of sparks spreading on the dome.
        const reach = 2 + t * 6;
        this.sparks(hx, hy, 12, reach, Math.floor(now / 50), alpha, px);
        this.sparks(
          hx,
          hy,
          6,
          reach * 0.5,
          Math.floor(now / 50) + 3,
          alpha,
          px,
        );
      } else if (
        p.kind === "fail" &&
        p.toX !== undefined &&
        p.toY !== undefined
      ) {
        // A crack where it broke, and the slug carrying on through.
        const k = Math.min(1, t * 2);
        this.segment(
          hx,
          hy,
          hx + (p.toX - hx) * k,
          hy + (p.toY - hy) * k,
          3 * px,
          alpha,
          7,
        );
        this.sparks(hx, hy, 8, 4, Math.floor(now / 80), alpha, px);
      }
    }
  }

  /** A hexagon-tiled dome outline with an inner ring. */
  private dome(
    cx: number,
    cy: number,
    r: number,
    alpha: number,
    mode: number,
    now: number,
    broken: boolean,
    px: number,
  ): void {
    if (r <= 0 || alpha <= 0) return;
    const sides = 6;
    for (const scale of [1, 0.62, 0.3]) {
      const rr = r * scale;
      const a = alpha * (scale === 1 ? 1 : 0.5);
      for (let i = 0; i < sides; i++) {
        if (broken && (i + Math.floor(now / 90)) % 3 === 0) continue;
        const a0 = (i / sides) * Math.PI * 2 + Math.PI / 6;
        const a1 = ((i + 1) / sides) * Math.PI * 2 + Math.PI / 6;
        const x0 = cx + Math.cos(a0) * rr;
        const y0 = cy + Math.sin(a0) * rr;
        const x1 = cx + Math.cos(a1) * rr;
        const y1 = cy + Math.sin(a1) * rr;
        this.segment(x0, y0, x1, y1, 14 * px, a * 0.3, mode);
        this.segment(x0, y0, x1, y1, 3 * px, a, mode + 1);
        if (scale === 1) {
          // Spokes give the honeycomb look.
          this.segment(cx, cy, x0, y0, 1.2 * px, a * 0.25, mode);
        }
      }
    }
  }

  /** A jagged bolt from the gun to the slug. */
  private bolt(
    s: Shot,
    len: number,
    amp: number,
    rand: () => number,
    alpha: number,
    px: number,
  ): void {
    const steps = Math.max(4, Math.min(60, Math.floor(len / 6)));
    const nx = -(s.headY - s.originY) / len;
    const ny = (s.headX - s.originX) / len;
    let prevX = s.originX;
    let prevY = s.originY;
    for (let i = 1; i <= steps; i++) {
      const t = i / steps;
      const off = i === steps ? 0 : (rand() * 2 - 1) * amp;
      const x = s.originX + (s.headX - s.originX) * t + nx * off;
      const y = s.originY + (s.headY - s.originY) * t + ny * off;
      // Brighter toward the slug.
      const a = alpha * (0.35 + 0.65 * t);
      this.segment(prevX, prevY, x, y, 7 * px, a * 0.4, 0);
      this.segment(prevX, prevY, x, y, 2.2 * px, a, 1);
      prevX = x;
      prevY = y;
    }
  }

  /** Short forked sparks around a point. */
  private sparks(
    cx: number,
    cy: number,
    n: number,
    reach: number,
    seed: number,
    alpha: number,
    px: number,
  ): void {
    const rand = mulberry(seed * 13 + 5);
    for (let i = 0; i < n; i++) {
      let x = cx;
      let y = cy;
      let ang = rand() * Math.PI * 2;
      for (let k = 0; k < 3; k++) {
        ang += (rand() - 0.5) * 1.4;
        const step = reach * (0.25 + rand() * 0.25);
        const nx = x + Math.cos(ang) * step;
        const ny = y + Math.sin(ang) * step;
        const a = alpha * (1 - k * 0.3);
        this.segment(x, y, nx, ny, 3.5 * px, a * 0.35, 0);
        this.segment(x, y, nx, ny, 1.2 * px, a, 1);
        x = nx;
        y = ny;
      }
    }
  }

  /** One thick line segment as two triangles. */
  private segment(
    x0: number,
    y0: number,
    x1: number,
    y1: number,
    width: number,
    alpha: number,
    core: number,
  ): void {
    const dx = x1 - x0;
    const dy = y1 - y0;
    const len = Math.hypot(dx, dy) || 1;
    const ox = (-dy / len) * width * 0.5;
    const oy = (dx / len) * width * 0.5;
    this.ensure(6);
    const v = this.data;
    let o = this.count * FLOATS_PER_VERTEX;
    const put = (x: number, y: number) => {
      v[o++] = x;
      v[o++] = y;
      v[o++] = alpha;
      v[o++] = core;
    };
    put(x0 + ox, y0 + oy);
    put(x0 - ox, y0 - oy);
    put(x1 + ox, y1 + oy);
    put(x1 + ox, y1 + oy);
    put(x0 - ox, y0 - oy);
    put(x1 - ox, y1 - oy);
    this.count += 6;
  }

  private ensure(vertices: number): void {
    const need = (this.count + vertices) * FLOATS_PER_VERTEX;
    if (need <= this.data.length) return;
    const next = new Float32Array(Math.max(need, this.data.length * 2));
    next.set(this.data);
    this.data = next;
  }

  dispose(): void {
    const gl = this.gl;
    gl.deleteProgram(this.program);
    gl.deleteVertexArray(this.vao);
    gl.deleteBuffer(this.buf);
  }
}

/** Small seeded PRNG (cosmetic only). */
function mulberry(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
