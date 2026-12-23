import { UnitType } from "@openfront/engine-api/game/GameTypes";
import {
  FrenteEventUpdate,
  GameUpdateType,
} from "@openfront/engine-api/game/GameUpdates";
import { renderNumber } from "@openfront/engine-lib/Format";
import { assetUrl } from "@openfront/shared/AssetUrls";
import { html, LitElement, nothing, type TemplateResult } from "lit";
import { customElement, state } from "lit/decorators.js";
import { Controller } from "../../Controller";
import { deviceProfile } from "../../DeviceProfile";
import { NO_SNOW_CLASS, christmasOn } from "../../frente/Christmas";
import { currentNight } from "../../FrenteVision";
import { isWarning, warningHitsMe } from "../../FrenteWarnings";
import { frenteFx, ShieldPulseKind, ShockKind } from "../../render/FrenteFx";
import { translateText } from "../../Utils";
import { GameView, PlayerView } from "../../view";

/** How long a line stays on screen before fading (ms). */
const SHOW_MS = 9000;
/** Lines kept in the history. */
const MAX_HISTORY = 300;

interface FeedLine {
  id: number;
  at: number;
  /** Game time, "mm:ss". */
  clock: string;
  icon: string;
  tone: "red" | "orange" | "cyan" | "green" | "grey" | "violet" | "blue";
  body: TemplateResult;
  /** Natural phenomena: how rare it is (colours the line). */
  rarity?: Rarity;
}

const TONES: Record<FeedLine["tone"], string> = {
  red: "border-red-500/70",
  orange: "border-orange-400/70",
  cyan: "border-cyan-400/70",
  green: "border-emerald-400/70",
  grey: "border-white/30",
  violet: "border-violet-400/70",
  blue: "border-sky-400/70",
};

type Rarity = "common" | "uncommon" | "rare" | "very_rare";
/** Rarity colours: grey common, green uncommon, blue rare, purple very rare. */
const RARITY: Record<Rarity, { tone: FeedLine["tone"]; chip: string }> = {
  common: { tone: "grey", chip: "bg-slate-500/80" },
  uncommon: { tone: "green", chip: "bg-emerald-600/90" },
  rare: { tone: "blue", chip: "bg-sky-600/90" },
  very_rare: { tone: "violet", chip: "bg-violet-600/90" },
};
const isRarity = (x: string | null): x is Rarity =>
  x === "common" || x === "uncommon" || x === "rare" || x === "very_rare";

type TipKey = "railgun" | "nuke" | "crisis" | "alien" | "submarine" | "warning";
const TIPS_STORAGE = "frente.tipsSeen";
/** Hints already shown in this browser (see FrenteBattleFeed.tip). */
const tipsSeen: Set<string> = (() => {
  try {
    const raw = localStorage.getItem(TIPS_STORAGE);
    const list: unknown = raw === null ? [] : JSON.parse(raw);
    return new Set(
      Array.isArray(list) ? list.filter((k) => typeof k === "string") : [],
    );
  } catch {
    return new Set<string>();
  }
})();

/**
 * Frente Orbital — battle feed. Everything big that happens (nukes and
 * railgun shots, pulse shields at work, sunk carriers, alliances, betrayals,
 * eliminations, storms and economic crises) appears at the side of the screen
 * with each nation's flag, fades out on its own, and the whole history can be
 * opened at any time. It also hands storms and shield flashes to the
 * renderer (see FrenteFx).
 */
@customElement("frente-battle-feed")
export class FrenteBattleFeed extends LitElement implements Controller {
  public game: GameView;

  @state() private lines: FeedLine[] = [];
  @state() private historyOpen = false;
  @state() private now = Date.now();
  private nextId = 1;
  private timer: number | null = null;
  private planetAnnounced = false;

  createRenderRoot() {
    return this;
  }

  init() {
    frenteFx.reset();
    this.lines = [];
    this.planetAnnounced = false;
    if (this.game) frenteFx.planet = this.game.config().planet().planet;
    this.timer = window.setInterval(() => {
      this.now = Date.now();
    }, 1000);
    return () => {
      if (this.timer !== null) clearInterval(this.timer);
      this.timer = null;
    };
  }

  tick() {
    const updates = this.game?.updatesSinceLastTick();
    if (!updates) return;
    const weather = updates[GameUpdateType.FrenteWeather];
    if (weather !== undefined && weather.length > 0) {
      const w = weather[weather.length - 1];
      frenteFx.storms = w.storms.map((s) => ({ ...s }));
      frenteFx.fires = (w.fires ?? []).map((s) => ({ ...s }));
      frenteFx.hurricanes = (w.hurricanes ?? []).map((s) => ({ ...s }));
      frenteFx.ash = (w.ash ?? []).map((s) => ({ ...s }));
    }
    for (const e of updates[GameUpdateType.FrenteEvent] ?? []) {
      this.onEvent(e);
    }
    frenteFx.planet = this.game.config().planet().planet;
    // Snow needs air: not on the Moon or Mars.
    const earth = frenteFx.planet === "earth";
    frenteFx.winter = earth && christmasOn();
    document.body.classList.toggle(NO_SNOW_CLASS, !earth);
    if (!this.game.inSpawnPhase()) this.announcePlanet();
    // Which players are aliens (their buildings are drawn differently);
    // also picks them up in a replay or after joining late.
    if (this.game.ticks() % 10 === 0) {
      const ids = new Set<number>();
      for (const p of this.game.players()) {
        if (p.id().startsWith("ALIENS")) ids.add(p.smallID());
      }
      if (ids.size !== frenteFx.alienOwners.size) frenteFx.alienOwners = ids;
    }
    // Day and night. What the dark and the sea hide is worked out in
    // GameView.update, before the units are drawn.
    frenteFx.night = currentNight(this.game);
  }

  private onMars(): boolean {
    return this.game.config().planet().planet === "mars";
  }

  /**
   * Frente Orbital: on the Moon or Mars, the first thing in the feed is
   * what is different there (see PlanetRules).
   */
  private announcePlanet() {
    if (this.planetAnnounced) return;
    this.planetAnnounced = true;
    const planet = this.game.config().planet().planet;
    if (planet === "earth") return;
    this.push({
      icon: planet === "moon" ? "🌑" : "🔴",
      tone: planet === "moon" ? "grey" : "orange",
      body: html`<b>${translateText(`frente.planet.${planet}_title`)}</b>
        ${translateText(`frente.planet.${planet}_rules`)}`,
    });
  }

  private player(id: number | null): PlayerView | null {
    if (id === null) return null;
    const p = this.game.playerBySmallID(id);
    return p.isPlayer() ? (p as PlayerView) : null;
  }

  private nation(p: PlayerView | null): TemplateResult {
    if (p === null) return html`<span class="text-white/60">?</span>`;
    const flag = p.cosmetics?.flag;
    return html`<span class="inline-flex items-center gap-1 align-middle"
      >${
        flag
          ? html`<img
              src=${assetUrl(flag)}
              alt=""
              class="h-3.5 w-5 rounded-[2px] object-cover ring-1 ring-black/40"
            />`
          : nothing
      }<b class="text-white">${p.displayName()}</b></span
    >`;
  }

  private clock(): string {
    const secs = Math.floor(this.game.ticksSinceStart() / 10);
    return `${String(Math.floor(secs / 60)).padStart(2, "0")}:${String(
      secs % 60,
    ).padStart(2, "0")}`;
  }

  private onEvent(e: FrenteEventUpdate) {
    const a = this.player(e.player);
    const b = this.player(e.other);
    const A = this.nation(a);
    const B = this.nation(b);
    const t = (key: string, params?: Record<string, string | number>) =>
      translateText(`frente.feed.${key}`, params);
    let line: Omit<FeedLine, "id" | "at" | "clock"> | null = null;
    switch (e.kind) {
      case "nuke_launch": {
        const what =
          e.label === UnitType.MIRV
            ? t("mirv")
            : e.label === UnitType.HydrogenBomb
              ? t("hbomb")
              : t("abomb");
        line = {
          icon: "☢️",
          tone: "red",
          body: b
            ? html`${A} ${t("launched")} ${what} ${t("against")} ${B}`
            : html`${A} ${t("launched")} ${what}`,
        };
        break;
      }
      case "railgun_fire":
        line = {
          icon: "⚡",
          tone: "cyan",
          body: b
            ? html`${A} ${t("railgun_at")} ${B}`
            : html`${A} ${t("railgun")}`,
        };
        break;
      case "shield_deflect":
      case "shield_stop":
      case "shield_fail": {
        const kind = e.kind.slice("shield_".length) as ShieldPulseKind;
        this.pulse(e, kind);
        line = {
          icon: kind === "fail" ? "💥" : "🛡️",
          tone: kind === "fail" ? "orange" : "cyan",
          body: html`${t(`shield_${kind}`)} ${A} · ${B}`,
        };
        break;
      }
      case "carrier_sunk":
        line = {
          icon: "🚢",
          tone: "orange",
          body: b
            ? html`${B} ${t("sank_carrier_of")} ${A}`
            : html`${t("carrier_lost")} ${A}`,
        };
        break;
      case "alliance":
        line = {
          icon: "🤝",
          tone: "green",
          body: html`${A} ${t("allied_with")} ${B}`,
        };
        break;
      case "betrayal":
        line = {
          icon: "🗡️",
          tone: "red",
          body: html`${A} ${t("betrayed")} ${B}`,
        };
        break;
      case "eliminated":
        line = {
          icon: "☠️",
          tone: "grey",
          body: html`${A} ${t("eliminated")}`,
        };
        break;
      case "storm_start":
        // On Mars, storms are dust storms (a great one when it's rare).
        line = this.onMars()
          ? {
              icon: "🌪️",
              tone: "orange",
              rarity: e.label === "rare" ? "rare" : undefined,
              body: html`${t(
                e.label === "rare"
                  ? "great_dust_storm_start"
                  : "dust_storm_start",
              )}`,
            }
          : { icon: "🌀", tone: "violet", body: html`${t("storm_start")}` };
        break;
      case "storm_end":
        line = {
          icon: "🌤️",
          tone: "grey",
          body: html`${t(this.onMars() ? "dust_storm_end" : "storm_end")}`,
        };
        break;
      case "meteor": {
        this.shock(e, "volcano", 0);
        const hit = e.points?.[1] ?? 0;
        line = {
          icon: "☄️",
          tone: "red",
          body: html`${t("meteor")}
          ${
            hit > 0
              ? html`<span class="text-orange-300"
                  >(${hit} ${t("units_lost")})</span
                >`
              : nothing
          }`,
        };
        break;
      }
      case "crisis_start":
        line = {
          icon: "📉",
          tone: "orange",
          body: html`${t("crisis_start")} ${A}
            <span class="text-orange-300">(−${e.label ?? "50"}% 💰)</span>`,
        };
        break;
      case "crisis_end":
        line = {
          icon: "📈",
          tone: "green",
          body: html`${A} ${t("crisis_end")}`,
        };
        break;
      case "fire_start":
        line = { icon: "🔥", tone: "orange", body: html`${t("fire_start")}` };
        break;
      case "fire_end":
        line = { icon: "🌱", tone: "grey", body: html`${t("fire_end")}` };
        break;
      case "quake": {
        this.shock(e, "quake", 0);
        const hit = e.points?.[1] ?? 0;
        line = {
          icon: "🏚️",
          tone: "orange",
          body: html`${t("quake")}
          ${
            hit > 0
              ? html`<span class="text-orange-300"
                  >(${hit} ${t("structures_hit")})</span
                >`
              : nothing
          }`,
        };
        break;
      }
      case "tsunami": {
        this.shock(e, "tsunami", 0);
        const hit = e.points?.[1] ?? 0;
        line = {
          icon: "🌊",
          tone: "blue",
          body: html`${t("tsunami")}
          ${
            hit > 0
              ? html`<span class="text-sky-300"
                  >(${hit} ${t("units_lost")})</span
                >`
              : nothing
          }`,
        };
        break;
      }
      case "hurricane_start":
        line = {
          icon: "🌀",
          tone: "blue",
          body: html`${t("hurricane_start")}`,
        };
        break;
      case "hurricane_landfall":
        if (deviceProfile().shake)
          frenteFx.shakeUntil = performance.now() + 600;
        line = {
          icon: "🌪️",
          tone: "orange",
          body: html`${t("hurricane_landfall")}`,
        };
        break;
      case "hurricane_end":
        line = { icon: "🌤️", tone: "grey", body: html`${t("hurricane_end")}` };
        break;
      case "volcano":
        this.shock(e, "volcano", 0);
        line = { icon: "🌋", tone: "red", body: html`${t("volcano")}` };
        break;
      case "ash_end":
        line = { icon: "✈️", tone: "grey", body: html`${t("ash_end")}` };
        break;
      case "shield_up":
        this.pulse(e, "up");
        break;
      case "sub_sunk":
        line = {
          icon: "🫧",
          tone: "orange",
          body: b
            ? html`${B} ${t("sank_sub_of")} ${A}`
            : html`${t("sub_lost")} ${A}`,
        };
        break;
      case "alien_incoming": {
        // The mothership: a saucer comes down over every landing site.
        const g = this.game;
        const sites = (e.points ?? [])
          .filter((p) => g.isValidRef(p))
          .map((p) => ({ x: g.x(p) + 0.5, y: g.y(p) + 0.5 }));
        if (sites.length > 0) {
          frenteFx.motherships.push({
            sites,
            size: Math.min(
              40,
              Math.max(8, Math.min(g.width(), g.height()) / 45),
            ),
            at: performance.now(),
            // The label says in how many ticks they touch down.
            descent: Number(e.label ?? 80) * 100,
          });
        }
        line = {
          icon: "🛸",
          tone: "violet",
          body: html`<b class="text-lime-300">${t("alien_incoming")}</b>
            ${t("alien_incoming_hint")}`,
        };
        break;
      }
      case "alien_start": {
        const g = this.game;
        if (e.player !== null) {
          frenteFx.alienOwners = new Set([...frenteFx.alienOwners, e.player]);
        }
        for (const p of e.points ?? (e.tile === null ? [] : [e.tile])) {
          if (!g.isValidRef(p)) continue;
          frenteFx.shocks.push({
            x: g.x(p) + 0.5,
            y: g.y(p) + 0.5,
            radius: 30,
            kind: "alien",
            at: performance.now(),
          });
        }
        if (deviceProfile().shake)
          frenteFx.shakeUntil = performance.now() + 900;
        line = {
          icon: "👽",
          tone: "violet",
          body: html`<b class="text-lime-300">${t("alien_start")}</b>
            ${t("alien_start_hint")}`,
        };
        break;
      }
      case "alien_end":
        line = {
          icon: "🛸",
          tone: "green",
          body: html`${t(e.label === "defeated" ? "alien_defeated" : "alien_left")}`,
        };
        break;
      case "alien_expand": {
        const g = this.game;
        if (e.tile !== null && g.isValidRef(e.tile)) {
          frenteFx.shocks.push({
            x: g.x(e.tile) + 0.5,
            y: g.y(e.tile) + 0.5,
            radius: 22,
            kind: "alien",
            at: performance.now(),
          });
        }
        line = {
          icon: "👽",
          tone: "violet",
          body: html`<b class="text-lime-300">${t("alien_expand")}</b>`,
        };
        break;
      }
      case "alien_razed":
      case "alien_bounty":
        line = {
          icon: "🛸",
          tone: "green",
          body: html`${A} ${t(e.kind)}
            <span class="text-amber-300"
              >(+${renderNumber(Number(e.label ?? 0))} 💰)</span
            >`,
        };
        break;
      case "quake_warning":
      case "meteor_warning":
      case "volcano_warning":
      case "tsunami_warning":
      case "hurricane_warning": {
        const hitsMe = warningHitsMe(this.game, e);
        const ticks = e.points?.[1] ?? 100;
        if (e.tile !== null) {
          frenteFx.shocks.push({
            x: this.game.x(e.tile) + 0.5,
            y: this.game.y(e.tile) + 0.5,
            radius: Math.max(4, e.points?.[0] ?? 10),
            kind: "warning",
            at: performance.now(),
            dur: ticks * 100,
          });
        }
        line = {
          icon: "⚠️",
          tone: hitsMe ? "red" : "orange",
          rarity: isRarity(e.label) ? e.label : undefined,
          body: html`${t(e.kind)}
            <span class="text-white/60"
              >(${translateText("frente.feed.in_seconds", {
                s: Math.max(1, Math.round(ticks / 10)),
              })})</span
            >
            ${
              hitsMe
                ? html`<b class="text-red-300">${t("in_your_land")}</b>`
                : nothing
            }`,
        };
        break;
      }
      case "debt_warning": {
        // Only your own deadline.
        const me = this.game.myPlayer();
        if (a === null || a !== me) break;
        line = {
          icon: "⏳",
          tone: "orange",
          body: html`${t("debt_warning")}
            <span class="text-amber-300"
              >(${renderNumber(Number(e.label ?? 0))} 💰)</span
            >`,
        };
        break;
      }
      case "debt_unstable": {
        // Only your own debt climbing a tier (points[0], 1..4).
        const me = this.game.myPlayer();
        if (a === null || a !== me) break;
        const tier = Math.min(4, Math.max(1, e.points?.[0] ?? 1));
        line = {
          icon: tier >= 4 ? "☠️" : tier >= 3 ? "🚨" : "⚠️",
          tone: tier >= 3 ? "red" : "orange",
          body: html`<b>${t(`debt_tier_${tier}`)}</b>
            <span class="text-orange-300">(${e.label ?? 0}%)</span>`,
        };
        break;
      }
      case "debt_unrest": {
        // The riot shows on the map for everyone; the line only for you.
        this.shock(e, "riot", 10);
        const me = this.game.myPlayer();
        if (a === null || a !== me) break;
        const [, lost = 0, hit = 0, fled = 0] = e.points ?? [];
        line = {
          icon: "🔥",
          tone: "red",
          body: html`${t("debt_unrest")}
            <span class="text-red-300"
              >${[
                lost > 0 ? t("debt_unrest_tiles", { n: lost }) : "",
                hit > 0 ? t("debt_unrest_buildings", { n: hit }) : "",
                fled > 0 ? `−${renderNumber(fled)} 💰` : "",
              ]
                .filter((x) => x !== "")
                .join(" · ")}</span
            >`,
        };
        break;
      }
      case "debt_default":
        this.shock(e, "riot", 8);
        line = {
          icon: "🏦",
          tone: "red",
          body: html`${A} ${t("debt_default")}
            <span class="text-red-300"
              >(${renderNumber(Number(e.label ?? 0))} 💰)</span
            >`,
        };
        break;
      case "debt_catastrophe":
        this.shock(e, "debt_collapse", 16);
        line = {
          icon: "💥",
          tone: "red",
          body: html`${A}
            ${t("debt_catastrophe", {
              land: e.points?.[2] ?? 50,
            })}
            <span class="text-red-300"
              >(${renderNumber(Number(e.label ?? 0))} 💰)</span
            >`,
        };
        break;
      case "research_done": {
        // Only your own research (and your allies') makes the feed.
        const me = this.game.myPlayer();
        if (a === null || me === null || (a !== me && !me.isFriendly(a))) break;
        line = {
          icon: "🔬",
          tone: "cyan",
          body: html`${A} ${t("research_done")}
            <b
              >${translateText(`frente.tech.branch_${e.label}`)}
              ${e.points?.[0] ?? ""}</b
            >`,
        };
        break;
      }
    }
    if (line === null) return;
    if (isRarity(e.label) && line.rarity === undefined) {
      line.rarity = e.label;
      line.tone = RARITY[e.label].tone;
    }
    this.push(line);
    this.tipsFor(e);
  }

  private push(line: Omit<FeedLine, "id" | "at" | "clock">) {
    this.lines = [
      ...this.lines,
      { ...line, id: this.nextId++, at: Date.now(), clock: this.clock() },
    ].slice(-MAX_HISTORY);
    this.now = Date.now();
  }

  /** First-time hints for what just happened to the local player. */
  private tipsFor(e: FrenteEventUpdate) {
    const me = this.game.myPlayer()?.smallID();
    if (me === undefined) return;
    if (e.kind === "railgun_fire" && e.other === me) this.tip("railgun");
    if (e.kind === "nuke_launch" && e.other === me) this.tip("nuke");
    if (e.kind === "crisis_start" && e.player === me) this.tip("crisis");
    if (e.kind === "alien_start") this.tip("alien");
    if (e.kind === "sub_sunk" && e.player === me) this.tip("submarine");
    if (isWarning(e) && warningHitsMe(this.game, e)) this.tip("warning");
  }

  /**
   * Frente Orbital: a short hint the first time something happens to you
   * (a railgun aimed at you, a crisis, a phenomenon heading your way…),
   * shown once per browser.
   */
  private tip(key: TipKey) {
    if (tipsSeen.has(key)) return;
    tipsSeen.add(key);
    try {
      localStorage.setItem(TIPS_STORAGE, JSON.stringify([...tipsSeen]));
    } catch {
      // Private mode or full storage: the hint may show again next time.
    }
    this.push({
      icon: "💡",
      tone: "cyan",
      body: html`<span class="text-cyan-100"
        >${translateText(`frente.tips.${key}`)}</span
      >`,
    });
  }

  private pulse(e: FrenteEventUpdate, kind: ShieldPulseKind) {
    if (e.tile === null) return;
    const g = this.game;
    const level =
      g
        .units(UnitType.PulseShield)
        .find((u) => u.tile() === e.tile)
        ?.level() ?? 1;
    const pts = e.points ?? [];
    const at = (i: number) =>
      pts[i] !== undefined && g.isValidRef(pts[i])
        ? { x: g.x(pts[i]) + 0.5, y: g.y(pts[i]) + 0.5 }
        : null;
    const hit = at(1);
    const to = at(2);
    frenteFx.pulses.push({
      x: g.x(e.tile) + 0.5,
      y: g.y(e.tile) + 0.5,
      radius: pts[0] ?? g.config().pulseShieldRange(level),
      kind,
      hitX: hit?.x,
      hitY: hit?.y,
      toX: to?.x,
      toY: to?.y,
      at: performance.now(),
    });
  }

  private shock(e: FrenteEventUpdate, kind: ShockKind, fallback: number) {
    if (e.tile === null) return;
    const g = this.game;
    const radius = e.points?.[0] ?? fallback;
    frenteFx.shocks.push({
      x: g.x(e.tile) + 0.5,
      y: g.y(e.tile) + 0.5,
      radius: Math.max(6, radius),
      kind,
      at: performance.now(),
    });
    if (deviceProfile().shake && (kind === "quake" || kind === "volcano")) {
      frenteFx.shakeUntil =
        performance.now() + (kind === "volcano" ? 1200 : 900);
    }
    // A nation sinking under its debt shakes the screen for longer, and
    // hardest when it is your own.
    if (deviceProfile().shake && kind === "debt_collapse") {
      const mine = e.player === g.myPlayer()?.smallID();
      frenteFx.shakeUntil = Math.max(
        frenteFx.shakeUntil,
        performance.now() + (mine ? 2800 : 1400),
      );
    }
  }

  private chip(l: FeedLine) {
    if (l.rarity === undefined) return nothing;
    return html`<span
      class="mr-1 rounded px-1 py-[1px] text-[10px] font-bold uppercase tracking-wide text-white ${
        RARITY[l.rarity].chip
      }"
      >${translateText(`frente.rarity.${l.rarity}`)}</span
    >`;
  }

  render() {
    if (!this.game) return nothing;
    const recent = this.lines
      .filter((l) => this.now - l.at < SHOW_MS)
      .slice(-deviceProfile().feedLines);
    // In portrait below lg the build bar is a 66px column on the right edge:
    // the button and the toasts stay left of it, or they would cover it.
    // Phones (DeviceProfile) get a smaller, shorter feed.
    return html`
      <div
        class="pointer-events-none fixed right-2 z-[60] flex flex-col items-end gap-1 side-bar:right-[4.75rem] ${
          deviceProfile().feedLines <= 3
            ? "top-[22%] w-[min(14rem,60vw)] text-[11px] side-bar:w-[min(14rem,calc(100vw-5.5rem))]"
            : "top-[30%] w-[min(20rem,80vw)] side-bar:w-[min(20rem,calc(100vw-5.5rem))]"
        }"
      >
        <button
          class="pointer-events-auto mb-1 rounded-md hud-panel px-2.5 py-1.5 text-xs font-bold text-white hover:bg-slate-800"
          title=${translateText("frente.feed.history")}
          @click=${() => (this.historyOpen = !this.historyOpen)}
        >
          📜 ${translateText("frente.feed.history")} (${this.lines.length})
        </button>
        ${recent.map((l) => {
          const age = this.now - l.at;
          const fading = age > SHOW_MS - 2000;
          return html`<div
            class="w-full rounded-md border-l-4 ${
              TONES[l.tone]
            } bg-black/65 px-2 py-1 text-xs leading-snug text-white/85 shadow transition-opacity duration-[2000ms] ${
              fading ? "opacity-0" : "opacity-100"
            }"
          >
            <span class="mr-1">${l.icon}</span>${this.chip(l)}${l.body}
          </div>`;
        })}
      </div>
      ${this.historyOpen ? this.renderHistory() : nothing}
    `;
  }

  private renderHistory() {
    return html`<div
      class="fixed inset-0 z-[9000] flex items-center justify-center bg-black/50 p-3"
      @click=${(e: Event) => {
        if (e.target === e.currentTarget) this.historyOpen = false;
      }}
    >
      <div
        class="flex max-h-[80dvh] w-full max-w-lg flex-col rounded-xl border border-white/15 bg-slate-900/95 text-white shadow-2xl"
      >
        <div
          class="flex items-center justify-between border-b border-white/10 px-4 py-2"
        >
          <h3 class="font-bold">📜 ${translateText("frente.feed.history")}</h3>
          <button
            class="h-7 w-7 rounded-full bg-white/10 hover:bg-white/20"
            @click=${() => (this.historyOpen = false)}
          >
            ✕
          </button>
        </div>
        <div class="flex-1 overflow-y-auto px-3 py-2 text-sm">
          ${
            this.lines.length === 0
              ? html`<p class="py-6 text-center text-white/50">
                  ${translateText("frente.feed.empty")}
                </p>`
              : [...this.lines]
                  .reverse()
                  .map(
                    (l) =>
                      html`<div
                        class="mb-1 rounded border-l-4 ${
                          TONES[l.tone]
                        } bg-white/5 px-2 py-1"
                      >
                        <span class="mr-2 font-mono text-xs text-white/40"
                          >${l.clock}</span
                        ><span class="mr-1">${l.icon}</span>${this.chip(
                          l,
                        )}${l.body}
                      </div>`,
                  )
          }
        </div>
      </div>
    </div>`;
  }
}
