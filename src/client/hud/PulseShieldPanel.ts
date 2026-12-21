import type { Gold } from "@openfront/engine-api/game/GameTypes";
import type { Config } from "@openfront/engine-lib/configuration/Config";
import { CHANCE_SCALE } from "@openfront/engine-lib/configuration/PulseShieldRules";
import { renderNumber } from "@openfront/engine-lib/Format";
import { html, type TemplateResult } from "lit";
import { translateText } from "../Utils";

/** Chance to intercept at a level, as text: "70 %", "79.2 %". */
export function interceptPercent(config: Config, level: number): string {
  const { fail } = config.pulseShieldOdds(level);
  const percent = ((CHANCE_SCALE - fail) * 100) / CHANCE_SCALE;
  return `${Number(percent.toFixed(1))} %`;
}

/**
 * Frente Orbital: what a pulse shield does now, what its next level does and
 * what that costs. `level` 0 is one still to be built.
 */
export function pulseShieldPanel(
  config: Config,
  level: number,
  cost: Gold,
): TemplateResult {
  const top = level >= config.maxStructureLevel();
  const next = level + 1;
  const tiles = (l: number) =>
    translateText("frente.shield.tiles", {
      tiles: config.pulseShieldRange(l).toString(),
    });
  const row = (key: string, value: (l: number) => string) => html`
    <div
      style="display:flex;justify-content:space-between;gap:12px"
      data-shield=${key}
    >
      <span style="color:#9ad;font-weight:bold"
        >${translateText(`frente.shield.${key}`)}</span
      >
      <span translate="no"
        >${level > 0 ? value(level) : ""}${level > 0 && !top ? " → " : ""}${
          top ? "" : html`<b style="color:#7fe3ff" data-next>${value(next)}</b>`
        }</span
      >
    </div>
  `;
  return html`<div
    class="pulse-shield-panel"
    style="margin-top:6px;text-align:left;min-width:220px"
  >
    ${row("level", (l) => l.toString())} ${row("range", tiles)}
    ${row("chance", (l) => interceptPercent(config, l))}
    ${
      top
        ? html`<div data-shield="max">
            ${translateText("frente.shield.max")}
          </div>`
        : html`<div
            style="display:flex;justify-content:space-between;gap:12px"
            data-shield="cost"
          >
            <span style="color:#9ad;font-weight:bold"
              >${translateText(
                level > 0 ? "frente.shield.upgrade" : "frente.shield.build",
              )}</span
            >
            <b style="color:#ffd54a" translate="no">${renderNumber(cost)}</b>
          </div>`
    }
  </div>`;
}
