import { assetUrl } from "@openfront/shared/AssetUrls";
import { LitElement, html, svg } from "lit";
import { customElement } from "lit/decorators.js";
import { deviceKind } from "../DeviceProfile";
import { christmasOn, onBodyClassChange } from "../frente/Christmas";
import { prefersReducedMotion } from "../utilities/ReducedMotion";
import globeFrag from "./frente-globe.frag.glsl?raw";

const VERTEX = `#version 300 es
void main() {
  vec2 p = vec2((gl_VertexID << 1) & 2, gl_VertexID & 2);
  gl_Position = vec4(p * 2.0 - 1.0, 0.0, 1.0);
}`;

/** One turn of the Earth, and one of the sleigh around it, in seconds. */
const TURN_SECONDS = 150;
const SLEIGH_SECONDS = 30;

interface Place {
  x: number;
  y: number;
  r: number;
}

/** Where the Earth sits in the window: right of the menu, or above it. */
export function globePlace(w: number, h: number): Place {
  if (w >= 1024) {
    return { x: w * 0.74, y: h * 0.54, r: Math.min(h * 0.44, w * 0.27) };
  }
  const r = Math.min(w * 0.42, h * 0.3);
  return { x: w * 0.72, y: r * 0.95 + 40, r };
}

const REINDEER = svg`
  <path d="M0 0c4-3 11-3 15 0l4-6 5-1 2 2-4 2-3 7-2 2 5 6-1 1-7-5H5l-6 4-1-1 3-6z" />
  <path d="M20-6l-1-6m0 3-4-3m6 2 2-5m-1 3 4-2" fill="none" stroke="currentColor" stroke-width="1.1" stroke-linecap="round" />`;

/**
 * Frente Orbital — the menu's backdrop: the Earth from orbit, turning from
 * day into night, painted from the game's own world map. At Christmas the
 * north is under snow, the cities glow in the colours of fairy lights and a
 * sleigh goes round. The picture stands still with reduced motion or behind an
 * open page, and its WebGL context is given back while a game is on.
 */
@customElement("frente-globe")
export class FrenteGlobe extends LitElement {
  private gl: WebGL2RenderingContext | null = null;
  private program: WebGLProgram | null = null;
  private frame = 0;
  private last = 0;
  private started = performance.now();
  private loaded = 0;
  private generation = 0;
  private stop: (() => void) | null = null;

  createRenderRoot() {
    return this;
  }

  connectedCallback() {
    super.connectedCallback();
    this.stop = onBodyClassChange(this.sync);
    window.addEventListener("resize", this.redraw);
    void this.updateComplete.then(this.sync);
  }

  disconnectedCallback() {
    super.disconnectedCallback();
    this.stop?.();
    window.removeEventListener("resize", this.redraw);
    this.release();
  }

  private sync = () => {
    if (document.body.classList.contains("in-game")) return this.release();
    if (this.gl === null) this.start();
    this.redraw();
  };

  private start() {
    const canvas = document.createElement("canvas");
    canvas.className = "absolute inset-0 w-full h-full";
    canvas.setAttribute("aria-hidden", "true");
    let gl: WebGL2RenderingContext | null = null;
    try {
      gl = canvas.getContext("webgl2", {
        alpha: false,
        antialias: false,
        powerPreference: "low-power",
      });
    } catch {
      // No WebGL (or a test page): the background colour stays.
    }
    if (gl === null) return;
    const program = gl.createProgram()!;
    for (const [type, source] of [
      [gl.VERTEX_SHADER, VERTEX],
      [gl.FRAGMENT_SHADER, globeFrag],
    ] as const) {
      const shader = gl.createShader(type)!;
      gl.shaderSource(shader, source);
      gl.compileShader(shader);
      gl.attachShader(program, shader);
      gl.deleteShader(shader);
    }
    gl.linkProgram(program);
    if (!gl.getProgramParameter(program, gl.LINK_STATUS)) {
      console.warn("FrenteGlobe:", gl.getProgramInfoLog(program));
      return;
    }
    gl.useProgram(program);
    this.gl = gl;
    this.program = program;
    this.loaded = 0;
    this.querySelector("[data-globe]")?.replaceChildren(canvas);
    const generation = ++this.generation;
    this.loadMap(gl, () => generation === this.generation).catch((e) =>
      console.warn("FrenteGlobe: no map", e),
    );
  }

  private async loadMap(gl: WebGL2RenderingContext, current: () => boolean) {
    // The land mask is the game's own terrain, one byte per tile, at a
    // quarter of the size (an eighth on phones).
    const [w, h, file] =
      deviceKind() === "mobile"
        ? [516, 258, "map16x.bin"]
        : [1032, 516, "map4x.bin"];
    const image = new Image();
    image.crossOrigin = "anonymous";
    image.src = assetUrl("maps/world/w2kland.4x.webp");
    const [bytes] = await Promise.all([
      fetch(assetUrl(`maps/world/${file}`)).then((r) => {
        if (!r.ok) throw new Error(`${file}: ${r.status}`);
        return r.arrayBuffer();
      }),
      image.decode(),
    ]);
    if (!current()) return;
    const terrain = new Uint8Array(bytes);
    const mask = new Uint8Array(w * h);
    for (let i = 0; i < mask.length; i++) mask[i] = terrain[i] & 0x80 ? 255 : 0;
    const texture = (unit: number, name: string, upload: () => void) => {
      gl.activeTexture(gl.TEXTURE0 + unit);
      gl.bindTexture(gl.TEXTURE_2D, gl.createTexture());
      gl.pixelStorei(gl.UNPACK_ALIGNMENT, 1);
      upload();
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
      gl.uniform1i(gl.getUniformLocation(this.program!, name), unit);
    };
    texture(0, "uLand", () =>
      gl.texImage2D(
        gl.TEXTURE_2D,
        0,
        gl.RGBA,
        gl.RGBA,
        gl.UNSIGNED_BYTE,
        image,
      ),
    );
    texture(1, "uMask", () =>
      gl.texImage2D(
        gl.TEXTURE_2D,
        0,
        gl.R8,
        w,
        h,
        0,
        gl.RED,
        gl.UNSIGNED_BYTE,
        mask,
      ),
    );
    this.loaded = performance.now();
    this.redraw();
  }

  private release() {
    cancelAnimationFrame(this.frame);
    this.frame = 0;
    this.generation++;
    this.gl?.getExtension("WEBGL_lose_context")?.loseContext();
    this.gl = null;
    this.program = null;
    this.querySelector("[data-globe]")?.replaceChildren();
  }

  private redraw = () => {
    if (this.gl === null || this.frame !== 0) return;
    this.last = 0;
    this.frame = requestAnimationFrame(this.draw);
  };

  private draw = (now: number) => {
    const gl = this.gl;
    this.frame = 0;
    if (gl === null || this.program === null) return;
    const still =
      prefersReducedMotion() || document.body.classList.contains("page-open");
    // Fading in needs a few frames even when the picture then stands still.
    if (!still || now - this.loaded < 1200) {
      this.frame = requestAnimationFrame(this.draw);
    }
    const mobile = deviceKind() === "mobile";
    if (now - this.last < (mobile ? 48 : 31)) return;
    this.last = now;

    const [w, h] = [window.innerWidth, window.innerHeight];
    const dpr = Math.min(window.devicePixelRatio || 1, mobile ? 1.25 : 1.5);
    const canvas = gl.canvas as HTMLCanvasElement;
    const [pw, ph] = [Math.round(w * dpr), Math.round(h * dpr)];
    if (canvas.width !== pw || canvas.height !== ph) {
      canvas.width = pw;
      canvas.height = ph;
    }
    gl.viewport(0, 0, pw, ph);
    const time = prefersReducedMotion() ? 0 : (now - this.started) / 1000;
    const at = globePlace(w, h);
    const u = (name: string) => gl.getUniformLocation(this.program!, name);
    gl.uniform2f(u("uRes"), pw, ph);
    gl.uniform3f(u("uGlobe"), at.x * dpr, at.y * dpr, at.r * dpr);
    gl.uniform1f(u("uPixel"), dpr);
    gl.uniform1f(u("uTime"), time);
    gl.uniform1f(u("uSpin"), (time / TURN_SECONDS) * 6.2832 + 0.35);
    gl.uniform1f(u("uWinter"), christmasOn() ? 1 : 0);
    gl.uniform1f(
      u("uShown"),
      this.loaded === 0 ? 0 : Math.min(1, (now - this.loaded) / 1000),
    );
    gl.drawArrays(gl.TRIANGLES, 0, 3);
    this.moveSleigh(at, time);
  };

  private moveSleigh(at: Place, time: number) {
    const sleigh = this.querySelector<SVGElement>("[data-sleigh]");
    if (sleigh === null) return;
    const a = (time / SLEIGH_SECONDS) * 6.2832 - 2.2;
    const spot = (t: number): [number, number] => {
      const ex = Math.cos(t) * at.r * 1.2;
      const ey = Math.sin(t) * at.r * 0.3;
      return [at.x + ex * 0.96 + ey * 0.26, at.y - ex * 0.26 + ey * 0.96];
    };
    // sin(a) > 0 is this side of the Earth, where it flies left to right.
    const front = Math.sin(a) > 0;
    const [x, y] = spot(-a + Math.PI);
    const [nx, ny] = spot(-a + Math.PI - 0.02);
    const behind = !front && Math.hypot(x - at.x, y - at.y) < at.r;
    const size = (0.72 + 0.28 * Math.sin(a)) * Math.min(1, at.r / 300);
    const flip = nx < x ? -1 : 1;
    const tilt = (Math.atan2((ny - y) * flip, (nx - x) * flip) * 180) / Math.PI;
    sleigh.style.opacity = behind ? "0" : "1";
    sleigh.style.transform = `translate(${x}px, ${y}px) rotate(${tilt}deg) scale(${size * flip}, ${size}) translate(-50%, -50%)`;
  }

  render() {
    return html`
      <div data-globe class="absolute inset-0"></div>
      <svg
        data-sleigh
        class="fo-xmas-only absolute left-0 top-0 w-[150px] h-[50px] transition-opacity duration-300 text-[#ffe2a0] overflow-visible"
        viewBox="0 0 150 50"
        fill="currentColor"
        aria-hidden="true"
      >
        <path
          d="M44 24 64 21M44 24 98 17"
          fill="none"
          stroke="currentColor"
          stroke-width=".8"
          opacity=".7"
        />
        <g transform="translate(64 26)">${REINDEER}</g>
        <g transform="translate(97 22)">${REINDEER}</g>
        <circle cx="125.5" cy="16" r="2" fill="#ff4b4b" />
        <path
          d="M8 18c1 8 5 12 12 12h16c6 0 9-5 8-12-3 4-8 5-13 5-8 0-14-1-17-7z"
          fill="#c22b38"
        />
        <path
          d="M10 36h31c5 0 7-3 6-6M17 30v6M34 30v6"
          fill="none"
          stroke="currentColor"
          stroke-width="1.5"
          stroke-linecap="round"
        />
        <path d="M24 22c0-7 3-10 7-10s7 4 7 10z" fill="#c22b38" />
        <circle cx="31.5" cy="9" r="3.6" fill="#f3d3b5" />
        <path d="M28 10c0 4 7 4 7.500 0l-1 6h-5z" fill="#fff" />
        <path d="M27.500 7.500c0-6 6-7 8-2l-3-.5 3 2.500z" fill="#c22b38" />
        <path d="M10 18c-2-8 6-12 10-7 3 3 3 7 3 10H13z" fill="#7a5130" />
      </svg>
    `;
  }
}
