import { html, LitElement } from "lit";
import { customElement, property } from "lit/decorators.js";

/**
 * Frente Orbital — text logo. This fork must not present itself as
 * "OpenFront" (LICENSE, AGPL §7 additional terms), so the upstream logo
 * image is replaced by this wordmark everywhere on the menus.
 */
@customElement("frente-logo")
export class FrenteLogo extends LitElement {
  /** "sm" for bars, "lg" for the hero. */
  @property()
  size: "sm" | "lg" = "sm";

  createRenderRoot() {
    return this;
  }

  render() {
    const big = this.size === "lg";
    return html`<span
      class="inline-flex flex-col items-center leading-none select-none"
      aria-label="Frente Orbital"
    >
      <span
        class="font-black uppercase italic tracking-[0.18em] bg-gradient-to-r from-sky-300 via-cyan-200 to-amber-300 bg-clip-text text-transparent drop-shadow-[0_2px_8px_rgba(56,189,248,0.35)] ${
          big ? "text-4xl sm:text-6xl" : "text-xl"
        }"
        >Frente Orbital</span
      >
      <span
        class="mt-1 font-semibold uppercase tracking-[0.35em] text-white/50 ${
          big ? "text-xs sm:text-sm" : "text-[9px]"
        }"
        >tierra · mar · aire · espacio</span
      >
    </span>`;
  }
}
