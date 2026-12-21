/**
 * The 3D view's light: where the sun stands, what colour day and night are on
 * each world, and the shadow map everything is drawn into from the sun.
 */

import type { Planet } from "@openfront/engine-api/game/FrenteMaps";
import lightSrc from "./shaders/light.glsl?raw";
import type { Projection3D } from "./View3D";
import { unproject } from "./View3D";

/** Put the shared lighting code into a fragment shader. */
export function withLight(src: string): string {
  return src.replace("//LIGHT", lightSrc);
}

/** Texture unit the shadow map lives on while the 3D view draws. */
export const SHADOW_UNIT = 6;

type V3 = readonly [number, number, number];

/** From the ground to the sun: west-south-west and high. */
export const SUN: V3 = (() => {
  const v: V3 = [-0.62, 0.3, 0.74];
  const l = Math.hypot(...v);
  return [v[0] / l, v[1] / l, v[2] / l];
})();

interface Mood {
  sun: V3;
  sky: V3;
  ground: V3;
  haze: readonly [number, number, number, number];
}

const DAY: Record<Planet, Mood> = {
  earth: {
    sun: [2.5, 2.3, 2.0],
    sky: [0.5, 0.62, 0.82],
    ground: [0.26, 0.25, 0.2],
    haze: [0.7, 0.8, 0.9, 0.5],
  },
  // No air: hard light, black shadows.
  moon: {
    sun: [2.9, 2.85, 2.75],
    sky: [0.12, 0.13, 0.15],
    ground: [0.17, 0.17, 0.17],
    haze: [0.05, 0.05, 0.06, 0.12],
  },
  mars: {
    sun: [2.3, 1.95, 1.6],
    sky: [0.58, 0.46, 0.38],
    ground: [0.3, 0.19, 0.13],
    haze: [0.82, 0.62, 0.45, 0.55],
  },
};

const NIGHT: Mood = {
  sun: [0.34, 0.4, 0.55],
  sky: [0.1, 0.12, 0.19],
  ground: [0.05, 0.055, 0.07],
  haze: [0.05, 0.07, 0.13, 0.55],
};

const mix = (a: number, b: number, t: number) => a + (b - a) * t;

export class Light {
  readonly shadowMat = new Float32Array(16);
  private shadowTex: WebGLTexture | null = null;
  private shadowFbo: WebGLFramebuffer | null = null;
  private mood: Mood = DAY.earth;
  private night = 0;
  private cache = new WeakMap<
    WebGLProgram,
    Record<string, WebGLUniformLocation | null>
  >();

  constructor(
    private gl: WebGL2RenderingContext,
    /** Shadow map side in pixels; 0 = no shadows. */
    private size: number,
  ) {
    // Without shadows a 1×1 map keeps the sampler valid.
    const s = Math.max(1, size);
    this.shadowTex = gl.createTexture();
    gl.activeTexture(gl.TEXTURE0 + SHADOW_UNIT);
    gl.bindTexture(gl.TEXTURE_2D, this.shadowTex);
    gl.texStorage2D(gl.TEXTURE_2D, 1, gl.DEPTH_COMPONENT24, s, s);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    gl.texParameteri(
      gl.TEXTURE_2D,
      gl.TEXTURE_COMPARE_MODE,
      gl.COMPARE_REF_TO_TEXTURE,
    );
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_COMPARE_FUNC, gl.LEQUAL);
    this.shadowFbo = gl.createFramebuffer();
    gl.bindFramebuffer(gl.FRAMEBUFFER, this.shadowFbo);
    gl.framebufferTexture2D(
      gl.FRAMEBUFFER,
      gl.DEPTH_ATTACHMENT,
      gl.TEXTURE_2D,
      this.shadowTex,
      0,
    );
    gl.drawBuffers([gl.NONE]);
    gl.readBuffer(gl.NONE);
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    gl.bindTexture(gl.TEXTURE_2D, null);
    gl.activeTexture(gl.TEXTURE0);
  }

  get shadows(): boolean {
    return this.size > 0;
  }

  setMood(planet: Planet, night: number): void {
    const d = DAY[planet];
    const t = night;
    const m3 = (a: V3, b: V3): V3 => [
      mix(a[0], b[0], t),
      mix(a[1], b[1], t),
      mix(a[2], b[2], t),
    ];
    // At dusk the sun reddens before it goes.
    const dusk = 4 * t * (1 - t);
    const sun = m3(d.sun, NIGHT.sun);
    this.night = t;
    this.mood = {
      sun: [sun[0], sun[1] * (1 - 0.18 * dusk), sun[2] * (1 - 0.42 * dusk)],
      sky: m3(d.sky, NIGHT.sky),
      ground: m3(d.ground, NIGHT.ground),
      haze: [
        mix(d.haze[0], NIGHT.haze[0], t),
        mix(d.haze[1], NIGHT.haze[1], t),
        mix(d.haze[2], NIGHT.haze[2], t),
        d.haze[3],
      ],
    };
  }

  /** Fit the sun's camera to what the view shows, with room for `tall`. */
  aim(p: Projection3D, tall: number): void {
    // Two axes across the light, and the light itself.
    const [lx, ly, lz] = SUN;
    const rl = Math.hypot(lx, ly);
    const r: V3 = [-ly / rl, lx / rl, 0];
    const u: V3 = [
      ly * r[2] - lz * r[1],
      lz * r[0] - lx * r[2],
      lx * r[1] - ly * r[0],
    ];
    let a0 = Infinity;
    let a1 = -Infinity;
    let b0 = Infinity;
    let b1 = -Infinity;
    let c0 = Infinity;
    let c1 = -Infinity;
    for (const [nx, ny] of [
      [-1, -1.15],
      [1, -1.15],
      [-1, 1],
      [1, 1],
    ]) {
      const q = unproject(p, nx, ny, 0);
      for (const h of [0, tall]) {
        const a = q.x * r[0] + q.y * r[1];
        const b = q.x * u[0] + q.y * u[1] + h * u[2];
        const c = q.x * lx + q.y * ly + h * lz;
        a0 = Math.min(a0, a);
        a1 = Math.max(a1, a);
        b0 = Math.min(b0, b);
        b1 = Math.max(b1, b);
        c0 = Math.min(c0, c);
        c1 = Math.max(c1, c);
      }
    }
    // Things just outside the picture still throw shadows into it.
    a0 -= tall;
    a1 += tall;
    c1 += tall * 2;
    // Snap to whole texels so shadows don't shimmer while the camera pans.
    const n = Math.max(1, this.size);
    const ta = (a1 - a0) / n;
    const tb = (b1 - b0) / n;
    a0 = Math.floor(a0 / ta) * ta;
    b0 = Math.floor(b0 / tb) * tb;
    a1 = a0 + ta * n;
    b1 = b0 + tb * n;
    const sa = 2 / (a1 - a0);
    const sb = 2 / (b1 - b0);
    const sc = -2 / (c1 - c0);
    const m = this.shadowMat;
    for (let i = 0; i < 3; i++) {
      m[i * 4] = r[i] * sa;
      m[i * 4 + 1] = u[i] * sb;
      m[i * 4 + 2] = SUN[i] * sc;
      m[i * 4 + 3] = 0;
    }
    m[12] = -1 - a0 * sa;
    m[13] = -1 - b0 * sb;
    m[14] = 1 - c0 * sc;
    m[15] = 1;
  }

  /** Draw the shadow casters with the callback. */
  drawShadows(draw: () => void): void {
    if (!this.shadows) return;
    const gl = this.gl;
    gl.activeTexture(gl.TEXTURE0 + SHADOW_UNIT);
    gl.bindTexture(gl.TEXTURE_2D, null);
    gl.activeTexture(gl.TEXTURE0);
    gl.bindFramebuffer(gl.FRAMEBUFFER, this.shadowFbo);
    gl.viewport(0, 0, this.size, this.size);
    gl.enable(gl.DEPTH_TEST);
    gl.depthMask(true);
    gl.depthFunc(gl.LEQUAL);
    gl.clearDepth(1);
    gl.clear(gl.DEPTH_BUFFER_BIT);
    gl.enable(gl.POLYGON_OFFSET_FILL);
    gl.polygonOffset(2.2, 4);
    draw();
    gl.disable(gl.POLYGON_OFFSET_FILL);
    gl.disable(gl.DEPTH_TEST);
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
  }

  /** Set the light uniforms of the program in use. */
  apply(program: WebGLProgram): void {
    const gl = this.gl;
    let u = this.cache.get(program);
    if (u === undefined) {
      u = {};
      for (const k of [
        "uSunDir",
        "uSunColor",
        "uSkyColor",
        "uGroundColor",
        "uNight",
        "uHaze",
        "uShadowMap",
        "uShadowMat",
        "uShadowOn",
      ]) {
        u[k] = gl.getUniformLocation(program, k);
      }
      this.cache.set(program, u);
    }
    const m = this.mood;
    gl.uniform3f(u.uSunDir, SUN[0], SUN[1], SUN[2]);
    gl.uniform3f(u.uSunColor, m.sun[0], m.sun[1], m.sun[2]);
    gl.uniform3f(u.uSkyColor, m.sky[0], m.sky[1], m.sky[2]);
    gl.uniform3f(u.uGroundColor, m.ground[0], m.ground[1], m.ground[2]);
    gl.uniform1f(u.uNight, this.night);
    gl.uniform4f(u.uHaze, m.haze[0], m.haze[1], m.haze[2], m.haze[3]);
    gl.activeTexture(gl.TEXTURE0 + SHADOW_UNIT);
    gl.bindTexture(gl.TEXTURE_2D, this.shadowTex);
    gl.uniform1i(u.uShadowMap, SHADOW_UNIT);
    gl.uniformMatrix4fv(u.uShadowMat, false, this.shadowMat);
    gl.uniform1f(u.uShadowOn, this.shadows ? 1 : 0);
    gl.activeTexture(gl.TEXTURE0);
  }

  /** Unbind the shadow map so the 2D passes start clean. */
  release(): void {
    const gl = this.gl;
    gl.activeTexture(gl.TEXTURE0 + SHADOW_UNIT);
    gl.bindTexture(gl.TEXTURE_2D, null);
    gl.activeTexture(gl.TEXTURE0);
  }

  dispose(): void {
    this.gl.deleteTexture(this.shadowTex);
    this.gl.deleteFramebuffer(this.shadowFbo);
  }
}
