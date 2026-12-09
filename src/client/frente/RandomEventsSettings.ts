import type { RandomEventsConfig } from "@openfront/engine-api/Schemas";
import { html, type TemplateResult } from "lit";
import "../components/ToggleInputCard";
import { translateText } from "../Utils";

/**
 * Frente Orbital — lobby settings for random events (storms and economic
 * crises): on/off with the minutes between events, and optional custom
 * lengths. Shared by the host lobby and the singleplayer setup.
 */
export interface RandomEventsUi {
  enabled: boolean;
  every?: number;
  storm?: number;
  crisis?: number;
}

export const DEFAULT_RANDOM_EVENTS: RandomEventsUi = { enabled: true };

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
  ];
}
