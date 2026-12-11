import { html, LitElement } from "lit";
import { customElement, property } from "lit/decorators.js";

/**
 * Frente Orbital — text logo. This fork must not present itself as
 * "OpenFront" (LICENSE, AGPL §7 additional terms), so the upstream logo
 * image is replaced by this wordmark everywhere on the menus.
 */
@customElement("frente-logo")
export class FrenteLogo extends LitElement {
  /**
   * "sm" for bars, "lg" for the hero, "xs" for the phone's top bar, where it
   * sits between the menu button and three icons and has to shrink with the
   * screen or it runs over them.
   */
  @property()
  size: "xs" | "sm" | "lg" = "sm";

  createRenderRoot() {
    return this;
  }

  render() {
    const title =
      this.size === "lg"
        ? "text-4xl sm:text-6xl tracking-[0.18em]"
        : this.size === "xs"
          ? "text-[clamp(0.8rem,3.6vw,1.25rem)] tracking-[0.1em]"
          : "text-xl tracking-[0.18em]";
    const subtitle =
      this.size === "lg"
        ? "text-xs sm:text-sm tracking-[0.35em]"
        : this.size === "xs"
          ? "text-[clamp(6px,1.7vw,9px)] tracking-[0.2em]"
          : "text-[9px] tracking-[0.35em]";
    return html`<span
      class="inline-flex flex-col items-center leading-none select-none"
      aria-label="Frente Orbital"
    >
      <span
        class="font-black uppercase italic bg-gradient-to-r from-sky-300 via-cyan-200 to-amber-300 bg-clip-text text-transparent drop-shadow-[0_2px_8px_rgba(56,189,248,0.35)] ${title}"
        >Frente Orbital</span
      >
      <span
        class="${this.size === "xs" ? "mt-0.5" : "mt-1"} font-semibold uppercase text-white/50 ${subtitle}"
        >tierra · mar · aire · espacio</span
      >
    </span>`;
  }
}
