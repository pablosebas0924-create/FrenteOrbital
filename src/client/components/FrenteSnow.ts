import { LitElement, html } from "lit";
import { customElement } from "lit/decorators.js";
import { deviceKind } from "../DeviceProfile";
import {
  NO_SNOW_CLASS,
  christmasOn,
  onBodyClassChange,
} from "../frente/Christmas";
import {
  onReducedMotionChange,
  prefersReducedMotion,
} from "../utilities/ReducedMotion";

interface Flake {
  x: number;
  y: number;
  /** 0 far … 1 near: size, speed and brightness. */
  near: number;
  sway: number;
}

const FRAME_MS = 1000 / 30;

/**
 * Frente Orbital — falling snow for the Christmas edition: behind the menu,
 * and thinner over the map during a game. Takes no clicks. It stays off with
 * reduced motion, and in games on a phone, where the map needs the battery.
 */
@customElement("frente-snow")
export class FrenteSnow extends LitElement {
  private flakes: Flake[] = [];
  private frame = 0;
  private last = 0;
  private stop: (() => void)[] = [];

  createRenderRoot() {
    return this;
  }

  connectedCallback() {
    super.connectedCallback();
    this.stop = [
      onBodyClassChange(this.sync),
      onReducedMotionChange(this.sync),
    ];
    window.addEventListener("resize", this.resize);
    void this.updateComplete.then(this.sync);
  }

  disconnectedCallback() {
    super.disconnectedCallback();
    this.stop.forEach((s) => s());
    window.removeEventListener("resize", this.resize);
    this.halt();
  }

  private get canvas(): HTMLCanvasElement | null {
    return this.querySelector("canvas");
  }

  private wanted(): boolean {
    if (!christmasOn() || prefersReducedMotion()) return false;
    const body = document.body.classList;
    if (body.contains("page-open")) return false;
    if (!body.contains("in-game")) return true;
    return !body.contains(NO_SNOW_CLASS) && deviceKind() !== "mobile";
  }

  private sync = () => {
    const wanted = this.wanted();
    this.classList.toggle("hidden", !wanted);
    if (!wanted) return this.halt();
    this.resize();
    if (this.frame === 0) this.frame = requestAnimationFrame(this.draw);
  };

  private halt() {
    cancelAnimationFrame(this.frame);
    this.frame = 0;
  }

  private resize = () => {
    const canvas = this.canvas;
    if (canvas === null || !this.wanted()) return;
    const [w, h] = [window.innerWidth, window.innerHeight];
    if (canvas.width !== w || canvas.height !== h) {
      canvas.width = w;
      canvas.height = h;
    }
    const inGame = document.body.classList.contains("in-game");
    const count = Math.round(
      Math.min(160, (w * h) / 9000) * (inGame ? 0.55 : 1),
    );
    while (this.flakes.length < count) {
      this.flakes.push({
        x: Math.random(),
        y: Math.random(),
        near: Math.random() ** 2,
        sway: Math.random() * 6.28,
      });
    }
    this.flakes.length = count;
  };

  private draw = (now: number) => {
    this.frame = requestAnimationFrame(this.draw);
    const since = now - this.last;
    if (since < FRAME_MS - 2) return;
    this.last = now;
    const canvas = this.canvas;
    const ctx = canvas?.getContext("2d");
    if (!canvas || !ctx) return;
    const dt = Math.min(since, 100) / 1000;
    const { width: w, height: h } = canvas;
    ctx.clearRect(0, 0, w, h);
    ctx.fillStyle = "#f4faf8";
    for (const f of this.flakes) {
      f.sway += dt * (0.5 + f.near);
      f.y += (dt * (22 + 60 * f.near)) / h;
      f.x += (dt * (Math.sin(f.sway) * 14 + 7)) / w;
      if (f.y > 1.02) {
        f.y = -0.02;
        f.x = Math.random();
      }
      if (f.x > 1.02) f.x = -0.02;
      ctx.globalAlpha = 0.3 + 0.55 * f.near;
      ctx.beginPath();
      ctx.arc(f.x * w, f.y * h, 0.8 + 2.2 * f.near, 0, 6.2832);
      ctx.fill();
    }
  };

  render() {
    return html`<canvas
      class="block w-full h-full"
      aria-hidden="true"
    ></canvas>`;
  }
}
