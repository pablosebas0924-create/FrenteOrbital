import { html, LitElement, svg } from "lit";
import { customElement, property } from "lit/decorators.js";

/**
 * Frente Orbital — text logo. This fork must not present itself as
 * "OpenFront" (LICENSE, AGPL §7 additional terms), so the upstream logo
 * image is replaced by this wordmark everywhere on the menus.
 *
 * The O of "Orbital" is a planet with a satellite going round it; at
 * Christmas it is a bauble (`fo-xmas-only` / `fo-xmas-hide`, frente/christmas.css).
 */
@customElement("frente-logo")
export class FrenteLogo extends LitElement {
  /**
   * "sm" for bars, "lg" for the hero, on two lines, "xs" for the phone's top
   * bar, where it sits between the menu button and three icons and has to
   * shrink with the screen or it runs over them.
   */
  @property()
  size: "xs" | "sm" | "lg" = "sm";

  createRenderRoot() {
    return this;
  }

  private planet() {
    return html`<svg
      viewBox="0 0 40 40"
      class="inline-block h-[0.74em] w-[0.74em] mx-[0.03em] overflow-visible align-baseline"
      aria-hidden="true"
    >
      ${svg`
        <g class="fo-xmas-hide">
          <circle cx="20" cy="20" r="15.5" fill="none" stroke="currentColor" stroke-width="8" />
          <g class="fo-satellite">
            <circle cx="20" cy="-5" r="3.6" fill="var(--color-cyber-yellow)" />
          </g>
        </g>
        <g class="fo-xmas-only">
          <path d="M20-7a4 4 0 0 1 3 6.500" fill="none" stroke="#ffcb52" stroke-width="2" stroke-linecap="round" />
          <rect x="15" y="-2.500" width="10" height="5" rx="1" fill="#ffcb52" />
          <circle cx="20" cy="20.500" r="19" fill="#d42f3c" />
          <path d="M2 16c6 5 12-3 18 1s12 4 18-1v8c-6 5-12-1-18-2S8 29 2 24z" fill="#fff" opacity=".92" />
          <path d="M9 11c2-3 5-5 8-5.500" fill="none" stroke="#fff" stroke-width="2.500" stroke-linecap="round" opacity=".7" />
        </g>`}
    </svg>`;
  }

  render() {
    const size =
      this.size === "lg"
        ? "flex-col text-[clamp(3.25rem,15vw,4.75rem)] lg:text-[clamp(4rem,11.5dvh,7rem)] leading-[0.86] tracking-[-0.035em]"
        : this.size === "xs"
          ? "gap-[0.28em] text-[clamp(0.8rem,4.2vw,1.35rem)] leading-none tracking-[-0.01em]"
          : "gap-[0.28em] text-xl leading-none tracking-[-0.01em]";
    return html`<span
      class="inline-flex select-none whitespace-nowrap font-display font-bold uppercase text-white ${size}"
      role="img"
      aria-label="Frente Orbital"
    >
      <span aria-hidden="true">Frente</span>
      <span aria-hidden="true">${this.planet()}rbital</span>
    </span>`;
  }
}
