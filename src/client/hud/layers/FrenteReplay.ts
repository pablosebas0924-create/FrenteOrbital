import { GameUpdateType } from "@openfront/engine-api/game/GameUpdates";
import { assetUrl } from "@openfront/shared/AssetUrls";
import { html, LitElement, nothing } from "lit";
import { customElement, query, state } from "lit/decorators.js";
import { Controller } from "../../Controller";
import { deviceProfile } from "../../DeviceProfile";
import { translateText } from "../../Utils";
import { GameView, PlayerView } from "../../view";

/** Game ticks between two recorded frames until the device is read. */
const FRAME_TICKS = 20;
/** A full copy every this many frames, so seeking stays fast. */
const KEYFRAME_EVERY = 30;
/** Frames per second shown at 1x. */
const BASE_FPS = 6;
const SPEEDS = [1, 2, 4, 8, 16] as const;

/** Feed events marked on the timeline, with their marker colour. */
const MARKED: Record<string, { icon: string; color: string }> = {
  nuke_launch: { icon: "☢️", color: "#ef4444" },
  railgun_fire: { icon: "⚡", color: "#22d3ee" },
  alien_start: { icon: "👽", color: "#84cc16" },
  alien_end: { icon: "🛸", color: "#84cc16" },
  quake: { icon: "🏚️", color: "#a16207" },
  tsunami: { icon: "🌊", color: "#3b82f6" },
  volcano: { icon: "🌋", color: "#f97316" },
  hurricane_start: { icon: "🌀", color: "#60a5fa" },
  fire_start: { icon: "🔥", color: "#fb923c" },
  storm_start: { icon: "⛈️", color: "#94a3b8" },
  eliminated: { icon: "☠️", color: "#e5e7eb" },
};

interface Marker {
  frame: number;
  kind: string;
}

interface Nation {
  name: string;
  color: string;
  flag: HTMLImageElement | null;
}

/**
 * Frente Orbital — game replay. While the game runs it quietly records who
 * owns the map (a coarse grid every 2 s, as changes) and the big events;
 * from the end screen it plays it all back fast: each nation growing with
 * its colours and flag, with pause, speed and a time bar marking the bombs,
 * railgun shots, alien invasions and natural phenomena.
 */
@customElement("frente-replay")
export class FrenteReplay extends LitElement implements Controller {
  public game: GameView;

  @state() private open = false;
  @state() private frame = 0;
  @state() private playing = false;
  @state() private speed: (typeof SPEEDS)[number] = 2;
  @query("canvas#frente-replay-canvas") private canvas?: HTMLCanvasElement;

  private step = 1;
  private frameTicks = FRAME_TICKS;
  private gw = 0;
  private gh = 0;
  private land: Uint8Array = new Uint8Array(0);
  private last: Uint16Array = new Uint16Array(0);
  private keyframes = new Map<number, Uint16Array>();
  private diffs: Uint32Array[] = [];
  private frames = 0;
  private markers: Marker[] = [];
  private nations = new Map<number, Nation>();
  /** Grid being shown, and which frame it holds. */
  private shown: Uint16Array = new Uint16Array(0);
  private shownFrame = -1;
  private timer: number | null = null;
  private small: HTMLCanvasElement | null = null;

  createRenderRoot() {
    return this;
  }

  init() {
    this.reset();
    const onOpen = () => this.show();
    window.addEventListener("frente-open-replay", onOpen);
    return () => {
      window.removeEventListener("frente-open-replay", onOpen);
      this.stopTimer();
    };
  }

  private reset() {
    this.open = false;
    this.frames = 0;
    this.diffs = [];
    this.keyframes.clear();
    this.markers = [];
    this.nations.clear();
    this.gw = 0;
  }

  tick() {
    const g = this.game;
    if (!g || g.inSpawnPhase()) return;
    if (this.gw === 0) this.setupGrid();
    for (const e of g.updatesSinceLastTick()?.[GameUpdateType.FrenteEvent] ??
      []) {
      if (MARKED[e.kind] !== undefined) {
        this.markers.push({ frame: this.frames, kind: e.kind });
      }
    }
    if (g.ticks() % this.frameTicks === 0 || this.frames === 0) this.record();
  }

  private setupGrid() {
    const g = this.game;
    // Coarser and less often on phones and laptops (DeviceProfile).
    const profile = deviceProfile();
    this.frameTicks = profile.replayFrameTicks;
    this.step = Math.max(
      1,
      Math.ceil(Math.max(g.width(), g.height()) / profile.replayGrid),
    );
    this.gw = Math.ceil(g.width() / this.step);
    this.gh = Math.ceil(g.height() / this.step);
    this.land = new Uint8Array(this.gw * this.gh);
    this.last = new Uint16Array(this.gw * this.gh);
    for (let y = 0; y < this.gh; y++) {
      for (let x = 0; x < this.gw; x++) {
        const ref = this.sample(x, y);
        this.land[y * this.gw + x] = g.isLand(ref) ? 1 : 0;
      }
    }
  }

  private sample(x: number, y: number): number {
    const g = this.game;
    const half = this.step >> 1;
    return g.ref(
      Math.min(g.width() - 1, x * this.step + half),
      Math.min(g.height() - 1, y * this.step + half),
    );
  }

  private record() {
    const g = this.game;
    const n = this.gw * this.gh;
    const now = new Uint16Array(n);
    const changes: number[] = [];
    for (let i = 0; i < n; i++) {
      const owner = g.ownerID(
        this.sample(i % this.gw, Math.floor(i / this.gw)),
      );
      now[i] = owner;
      if (owner !== this.last[i]) changes.push((i << 12) | (owner & 0xfff));
      if (owner !== 0 && !this.nations.has(owner)) this.learnNation(owner);
    }
    if (this.frames % KEYFRAME_EVERY === 0)
      this.keyframes.set(this.frames, now);
    this.diffs.push(Uint32Array.from(changes));
    this.last = now;
    this.frames++;
  }

  private learnNation(smallID: number) {
    const p = this.game.playerBySmallID(smallID);
    if (!p.isPlayer()) return;
    const pv = p as PlayerView;
    let flag: HTMLImageElement | null = null;
    const src = pv.cosmetics?.flag;
    if (src) {
      flag = new Image();
      flag.src = assetUrl(src);
    }
    this.nations.set(smallID, {
      name: pv.displayName(),
      color: pv.territoryColor().toHex(),
      flag,
    });
  }

  // ---------------------------------------------------------------- viewer

  private show() {
    if (this.frames === 0) return;
    this.open = true;
    this.frame = 0;
    this.shownFrame = -1;
    this.playing = true;
    this.startTimer();
    void this.updateComplete.then(() => this.paint());
  }

  private close() {
    this.open = false;
    this.playing = false;
    this.stopTimer();
  }

  private startTimer() {
    this.stopTimer();
    // Coarser recordings (DeviceProfile) hold more ticks a frame: step slower
    // so 1x shows the same game time a second on every device.
    const stepMs = (1000 / BASE_FPS) * (this.frameTicks / FRAME_TICKS);
    this.timer = window.setInterval(() => {
      if (!this.playing) return;
      if (this.frame >= this.frames - 1) {
        this.playing = false;
        return;
      }
      this.frame = Math.min(this.frames - 1, this.frame + this.speed);
      this.paint();
    }, stepMs);
  }

  private stopTimer() {
    if (this.timer !== null) clearInterval(this.timer);
    this.timer = null;
  }

  /** The grid at `frame`, from the nearest keyframe before it. */
  private gridAt(frame: number): Uint16Array {
    if (this.shownFrame >= 0 && frame >= this.shownFrame) {
      for (let f = this.shownFrame + 1; f <= frame; f++) this.apply(f);
    } else {
      const k = Math.floor(frame / KEYFRAME_EVERY) * KEYFRAME_EVERY;
      this.shown = Uint16Array.from(this.keyframes.get(k)!);
      for (let f = k + 1; f <= frame; f++) this.apply(f);
    }
    this.shownFrame = frame;
    return this.shown;
  }

  private apply(f: number) {
    for (const c of this.diffs[f]) this.shown[c >>> 12] = c & 0xfff;
  }

  private paint() {
    const canvas = this.canvas;
    if (!canvas) return;
    const grid = this.gridAt(this.frame);
    const gw = this.gw;
    const gh = this.gh;
    this.small ??= document.createElement("canvas");
    this.small.width = gw;
    this.small.height = gh;
    const sctx = this.small.getContext("2d")!;
    const img = sctx.createImageData(gw, gh);
    const rgb = new Map<number, [number, number, number]>();
    const sums = new Map<number, [number, number, number]>();
    for (let i = 0; i < grid.length; i++) {
      const o = grid[i];
      let c: [number, number, number];
      if (o === 0) {
        c = this.land[i] ? [52, 61, 48] : [18, 32, 54];
      } else {
        let known = rgb.get(o);
        if (known === undefined) {
          const hex = this.nations.get(o)?.color ?? "#888888";
          known = [
            parseInt(hex.slice(1, 3), 16),
            parseInt(hex.slice(3, 5), 16),
            parseInt(hex.slice(5, 7), 16),
          ];
          rgb.set(o, known);
        }
        c = known;
        const s = sums.get(o) ?? [0, 0, 0];
        s[0] += i % gw;
        s[1] += Math.floor(i / gw);
        s[2]++;
        sums.set(o, s);
      }
      img.data[i * 4] = c[0];
      img.data[i * 4 + 1] = c[1];
      img.data[i * 4 + 2] = c[2];
      img.data[i * 4 + 3] = 255;
    }
    sctx.putImageData(img, 0, 0);

    const W = canvas.width;
    const H = canvas.height;
    const ctx = canvas.getContext("2d")!;
    ctx.imageSmoothingEnabled = false;
    ctx.clearRect(0, 0, W, H);
    ctx.drawImage(this.small, 0, 0, W, H);
    // Flags and names of the bigger nations at their centre.
    const sx = W / gw;
    const sy = H / gh;
    const minCells = (gw * gh) / 400;
    const big = [...sums.entries()]
      .filter(([, s]) => s[2] >= minCells)
      .sort((a, b) => b[1][2] - a[1][2])
      .slice(0, 24);
    ctx.textAlign = "center";
    ctx.font = "bold 12px sans-serif";
    for (const [id, s] of big) {
      const n = this.nations.get(id);
      if (!n) continue;
      const cx = (s[0] / s[2] + 0.5) * sx;
      const cy = (s[1] / s[2] + 0.5) * sy;
      if (n.flag?.complete && n.flag.naturalWidth > 0) {
        ctx.drawImage(n.flag, cx - 12, cy - 22, 24, 16);
      }
      ctx.lineWidth = 3;
      ctx.strokeStyle = "rgba(0,0,0,0.8)";
      ctx.strokeText(n.name, cx, cy + 8);
      ctx.fillStyle = "#fff";
      ctx.fillText(n.name, cx, cy + 8);
    }
  }

  private clock(frame: number): string {
    const secs = Math.floor((frame * this.frameTicks) / 10);
    return `${String(Math.floor(secs / 60)).padStart(2, "0")}:${String(
      secs % 60,
    ).padStart(2, "0")}`;
  }

  private seek(frame: number) {
    this.frame = Math.max(0, Math.min(this.frames - 1, frame));
    this.paint();
  }

  render() {
    if (!this.open) return nothing;
    const last = Math.max(1, this.frames - 1);
    const aspect = this.gw / Math.max(1, this.gh);
    const W = 960;
    const H = Math.round(W / aspect);
    return html`<div
      class="fixed inset-0 z-[10000] flex items-center justify-center bg-black/80 p-3"
    >
      <div
        class="flex w-full max-w-5xl flex-col gap-2 rounded-xl border border-white/15 bg-slate-900/95 p-3 text-white shadow-2xl"
      >
        <div class="flex items-center justify-between">
          <h3 class="text-lg font-bold">
            🎞️ ${translateText("frente.replay.title")}
          </h3>
          <button
            class="h-7 w-7 rounded-full bg-white/10 hover:bg-white/20"
            @click=${() => this.close()}
          >
            ✕
          </button>
        </div>
        <canvas
          id="frente-replay-canvas"
          width=${W}
          height=${H}
          class="max-h-[65dvh] w-full rounded-md object-contain"
          style="image-rendering: pixelated"
        ></canvas>
        <div class="relative h-4 w-full">
          ${this.markers.map((m) => {
            const info = MARKED[m.kind];
            return html`<button
              class="absolute top-0 h-4 w-1 -translate-x-1/2 rounded-sm opacity-90 hover:w-2"
              style="left:${(m.frame / last) * 100}%;background:${info.color}"
              title="${info.icon} ${translateText(`frente.replay.ev_${m.kind}`)} · ${this.clock(
                m.frame,
              )}"
              @click=${() => this.seek(m.frame)}
            ></button>`;
          })}
        </div>
        <input
          type="range"
          min="0"
          max=${last}
          .value=${String(this.frame)}
          class="w-full accent-cyan-400"
          @input=${(e: Event) =>
            this.seek(Number((e.target as HTMLInputElement).value))}
        />
        <div class="flex flex-wrap items-center gap-2 text-sm">
          <button
            class="rounded bg-cyan-600 px-3 py-1 font-bold hover:bg-cyan-500"
            @click=${() => {
              if (!this.playing && this.frame >= this.frames - 1) this.seek(0);
              this.playing = !this.playing;
            }}
          >
            ${
              this.playing
                ? `⏸ ${translateText("frente.replay.pause")}`
                : `▶ ${translateText("frente.replay.play")}`
            }
          </button>
          <span class="text-white/60"
            >${translateText("frente.replay.speed")}</span
          >
          ${SPEEDS.map(
            (s) =>
              html`<button
                class="rounded px-2 py-1 text-xs font-bold ${
                  this.speed === s
                    ? "bg-white/30"
                    : "bg-white/10 hover:bg-white/20"
                }"
                @click=${() => (this.speed = s)}
              >
                ${s}x
              </button>`,
          )}
          <span class="ml-auto font-mono text-white/70"
            >${this.clock(this.frame)} / ${this.clock(last)}</span
          >
        </div>
        <div class="flex flex-wrap gap-x-3 gap-y-1 text-[11px] text-white/60">
          ${Object.entries(MARKED).map(
            ([k, v]) =>
              html`<span class="inline-flex items-center gap-1"
                ><span
                  class="inline-block h-2 w-2 rounded-sm"
                  style="background:${v.color}"
                ></span
                >${v.icon} ${translateText(`frente.replay.ev_${k}`)}</span
              >`,
          )}
        </div>
      </div>
    </div>`;
  }
}
