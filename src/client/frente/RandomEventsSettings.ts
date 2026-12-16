import type { RandomEventsConfig } from "@openfront/engine-api/Schemas";
import { html, type TemplateResult } from "lit";
import "../components/ToggleInputCard";
import { translateText } from "../Utils";

/**
 * Frente Orbital — lobby settings: random events and natural phenomena
 * (minutes between them, how often each rarity comes up, how strong they
 * are), the tech tree, the alien invasion, the day/night cycle and credit
 * (borrowing gold, with 5 or 10 minutes to pay half of it back). Shared by
 * the host lobby and the singleplayer setup.
 */
export interface RandomEventsUi {
  enabled: boolean;
  every?: number;
  storm?: number;
  crisis?: number;
  /** Phenomenon strength, percent of normal. */
  power?: number;
  /** Relative weight of each rarity (percent). */
  common?: number;
  uncommon?: number;
  rare?: number;
  veryRare?: number;
  techTree: boolean;
  aliens: boolean;
  /** Chance (percent) that a game gets an alien invasion. */
  alienChance?: number;
  /** Alien strength, percent of normal. */
  alienStrength?: number;
  dayNight: boolean;
  dayMinutes?: number;
  nightMinutes?: number;
  /** Credit: minutes to pay back half of each loan (5 or 10); off if unset. */
  debtMinutes?: 5 | 10;
}

export const DEFAULT_RANDOM_EVENTS: RandomEventsUi = {
  enabled: true,
  // Off by default: every unit is available from the start; a room can
  // turn the tech tree on.
  techTree: false,
  aliens: true,
  dayNight: true,
};

/** The other Frente Orbital game settings (tech tree, aliens, day/night). */
export function frenteConfigExtras(s: RandomEventsUi): {
  techTree: boolean;
  alienInvasion: { enabled: boolean; chance: number; strength: number };
  dayNight: { enabled: boolean; dayMinutes: number; nightMinutes: number };
  debt: { enabled: boolean; repayMinutes: number };
} {
  return {
    techTree: s.techTree,
    alienInvasion: {
      enabled: s.aliens,
      chance: s.alienChance ?? 35,
      strength: s.alienStrength ?? 100,
    },
    dayNight: {
      enabled: s.dayNight,
      dayMinutes: s.dayMinutes ?? 8,
      nightMinutes: s.nightMinutes ?? 4,
    },
    debt: {
      enabled: s.debtMinutes !== undefined,
      repayMinutes: s.debtMinutes ?? 5,
    },
  };
}

function minutes(value: unknown, max: number): number | undefined {
  const n = typeof value === "number" ? value : Number(value);
  if (!Number.isFinite(n) || n < 1) return undefined;
  return Math.min(max, Math.round(n));
}

export function randomEventsConfig(s: RandomEventsUi): RandomEventsConfig {
  return {
    enabled: s.enabled,
    everyMinutes: s.every ?? 6,
    stormMinutes: s.storm ?? 3,
    crisisMinutes: s.crisis ?? 2,
    common: s.common ?? 60,
    uncommon: s.uncommon ?? 25,
    rare: s.rare ?? 12,
    veryRare: s.veryRare ?? 3,
    powerPercent: s.power ?? 100,
  };
}

export function renderRandomEventsCards(
  s: RandomEventsUi,
  onChange: (next: RandomEventsUi) => void,
): TemplateResult[] {
  const card = (
    labelKey: string,
    checked: boolean,
    value: number | undefined,
    def: number,
    max: number,
    toggle: (checked: boolean, v: number | undefined) => RandomEventsUi,
    input: (v: number) => RandomEventsUi,
  ) =>
    html`<toggle-input-card
      .labelKey=${labelKey}
      .checked=${checked}
      .inputMin=${1}
      .inputMax=${max}
      .inputStep=${1}
      .inputValue=${value}
      .inputAriaLabel=${translateText(labelKey)}
      .inputPlaceholder=${translateText("game_settings.mins_placeholder")}
      .defaultInputValue=${def}
      .minValidOnEnable=${1}
      .onToggle=${(c: boolean, v: number | string | undefined) =>
        onChange(toggle(c, minutes(v, max)))}
      .onInput=${(e: Event) => {
        const v = minutes((e.target as HTMLInputElement).value, max);
        if (v !== undefined) onChange(input(v));
      }}
    ></toggle-input-card>`;
  return [
    card(
      "frente.events_every",
      s.enabled,
      s.every,
      6,
      60,
      (c, v) => ({ ...s, enabled: c, every: v }),
      (v) => ({ ...s, every: v }),
    ),
    card(
      "frente.events_storm",
      s.storm !== undefined,
      s.storm,
      3,
      30,
      (c, v) => ({ ...s, storm: c ? (v ?? 3) : undefined }),
      (v) => ({ ...s, storm: v }),
    ),
    card(
      "frente.events_crisis",
      s.crisis !== undefined,
      s.crisis,
      2,
      30,
      (c, v) => ({ ...s, crisis: c ? (v ?? 2) : undefined }),
      (v) => ({ ...s, crisis: v }),
    ),
    card(
      "frente.events_power",
      s.power !== undefined,
      s.power,
      100,
      300,
      (c, v) => ({ ...s, power: c ? Math.max(25, v ?? 100) : undefined }),
      (v) => ({ ...s, power: Math.max(25, v) }),
    ),
    ...(
      [
        ["common", 60, "frente.rarity_weight_common"],
        ["uncommon", 25, "frente.rarity_weight_uncommon"],
        ["rare", 12, "frente.rarity_weight_rare"],
        ["veryRare", 3, "frente.rarity_weight_veryRare"],
      ] as const
    ).map(([key, def, label]) =>
      card(
        label,
        s[key] !== undefined,
        s[key],
        def,
        100,
        (c, v) => ({ ...s, [key]: c ? (v ?? def) : undefined }),
        (v) => ({ ...s, [key]: v }),
      ),
    ),
    html`<button
      type="button"
      class="flex min-h-[100px] w-full flex-col items-center justify-center gap-2 rounded-xl border p-3 transition-all ${
        s.techTree
          ? "border-blue-400/60 bg-blue-500/20 text-white"
          : "border-white/10 bg-white/5 text-white/60 hover:bg-white/10"
      }"
      @click=${() => onChange({ ...s, techTree: !s.techTree })}
    >
      <span class="text-xl">🔬</span>
      <span class="text-center text-xs font-bold uppercase tracking-wide"
        >${translateText("frente.tech_tree")}</span
      >
    </button>`,
    html`<button
      type="button"
      class="flex min-h-[100px] w-full flex-col items-center justify-center gap-2 rounded-xl border p-3 transition-all ${
        s.debtMinutes !== undefined
          ? "border-amber-400/60 bg-amber-500/20 text-white"
          : "border-white/10 bg-white/5 text-white/60 hover:bg-white/10"
      }"
      title=${translateText("frente.debt.setting_hint")}
      @click=${() =>
        onChange({
          ...s,
          // Off → 5 min → 10 min → off.
          debtMinutes:
            s.debtMinutes === undefined
              ? 5
              : s.debtMinutes === 5
                ? 10
                : undefined,
        })}
    >
      <span class="text-xl">🏦</span>
      <span class="text-center text-xs font-bold uppercase tracking-wide"
        >${translateText("frente.debt.setting")}</span
      >
      <span class="text-center text-[11px] text-white/70"
        >${
          s.debtMinutes === undefined
            ? translateText("frente.debt.setting_off")
            : translateText("frente.debt.setting_minutes", {
                minutes: s.debtMinutes,
              })
        }</span
      >
    </button>`,
    card(
      "frente.aliens",
      s.aliens,
      s.alienChance,
      35,
      100,
      (c, v) => ({ ...s, aliens: c, alienChance: v }),
      (v) => ({ ...s, alienChance: v }),
    ),
    card(
      "frente.alien_strength",
      s.alienStrength !== undefined,
      s.alienStrength,
      100,
      300,
      (c, v) => ({
        ...s,
        alienStrength: c ? Math.max(25, v ?? 100) : undefined,
      }),
      (v) => ({ ...s, alienStrength: Math.max(25, v) }),
    ),
    card(
      "frente.day_minutes",
      s.dayNight,
      s.dayMinutes,
      8,
      60,
      (c, v) => ({ ...s, dayNight: c, dayMinutes: v }),
      (v) => ({ ...s, dayMinutes: v }),
    ),
    card(
      "frente.night_minutes",
      s.nightMinutes !== undefined,
      s.nightMinutes,
      4,
      60,
      (c, v) => ({ ...s, nightMinutes: c ? (v ?? 4) : undefined }),
      (v) => ({ ...s, nightMinutes: v }),
    ),
  ];
}
