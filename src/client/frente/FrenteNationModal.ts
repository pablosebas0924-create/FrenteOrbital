import {
  FRENTE_EMBLEMS,
  FRENTE_LAYOUTS,
  FrenteEmblem,
  FrenteLayout,
  FrenteNation,
  frenteFlagDataUrl,
} from "@openfront/shared/FrenteNation";
import { html, LitElement } from "lit";
import { customElement, property, state } from "lit/decorators.js";
import { translateText } from "../Utils";
import { validateUsername } from "../validations/username";
import {
  loadFrenteNation,
  randomFrenteDesign,
  saveFrenteNation,
} from "./FrenteNationStore";

/**
 * Frente Orbital — "Create your nation": name, a main colour and two
 * secondary ones, and a flag built from them (stripes, crosses and an
 * emblem). Shown when a game starts; the server refuses a name or flag
 * someone else in the room already uses, and the player is sent back here.
 */
@customElement("frente-nation-modal")
export class FrenteNationModal extends LitElement {
  /** Shown in red at the top (e.g. "that name is taken"). */
  @property() warning = "";

  @state() private name = "";
  @state() private design: FrenteNation = randomFrenteDesign();
  @state() private error = "";

  private resolveResult!: (ok: boolean) => void;
  readonly result = new Promise<boolean>((r) => (this.resolveResult = r));

  createRenderRoot() {
    return this;
  }

  connectedCallback(): void {
    super.connectedCallback();
    const stored = loadFrenteNation();
    if (stored !== null) {
      this.name = stored.name;
      this.design = stored.design;
    }
    window.addEventListener("keydown", this.onKey);
  }

  disconnectedCallback(): void {
    window.removeEventListener("keydown", this.onKey);
    super.disconnectedCallback();
  }

  private onKey = (e: KeyboardEvent) => {
    if (e.key === "Escape") this.finish(false);
  };

  private finish(ok: boolean) {
    this.resolveResult(ok);
  }

  private confirm() {
    const name = this.name.trim();
    const check = validateUsername(name);
    if (!check.isValid) {
      this.error = check.error ?? translateText("frente.nation_name_invalid");
      return;
    }
    saveFrenteNation({ name, design: this.design });
    this.finish(true);
  }

  private setColor(i: 0 | 1 | 2, value: string) {
    const colors = [...this.design.colors] as FrenteNation["colors"];
    colors[i] = value;
    this.design = { ...this.design, colors };
  }

  private preview(layout: FrenteLayout, emblem: FrenteEmblem): string {
    return frenteFlagDataUrl({ ...this.design, layout, emblem });
  }

  render() {
    const d = this.design;
    const colorLabels = [
      "frente.nation_color_main",
      "frente.nation_color_second",
      "frente.nation_color_third",
    ] as const;
    return html`
      <div
        class="fixed inset-0 z-[10000] flex items-center justify-center bg-black/70 backdrop-blur-sm p-2 sm:p-4"
        @click=${(e: Event) => {
          if (e.target === e.currentTarget) this.finish(false);
        }}
      >
        <div
          class="relative w-full max-w-2xl max-h-[95dvh] overflow-y-auto rounded-2xl border border-white/15 bg-slate-900/95 p-4 sm:p-6 text-white shadow-2xl"
        >
          <button
            class="absolute right-3 top-3 h-8 w-8 rounded-full bg-white/10 hover:bg-white/20"
            aria-label=${translateText("common.close")}
            @click=${() => this.finish(false)}
          >
            ✕
          </button>
          <h2 class="text-xl sm:text-2xl font-black tracking-wide">
            ${translateText("frente.nation_title")}
          </h2>
          <p class="mt-1 text-sm text-white/60">
            ${translateText("frente.nation_sub")}
          </p>
          ${
            this.warning
              ? html`<div
                  class="mt-3 rounded-lg border border-red-400/50 bg-red-500/20 px-3 py-2 text-sm font-semibold text-red-200"
                >
                  ${this.warning}
                </div>`
              : null
          }

          <div class="mt-4 flex flex-col sm:flex-row gap-4 items-center">
            <img
              src=${frenteFlagDataUrl(d)}
              alt=""
              class="w-48 h-32 rounded-md border border-white/20 shadow-lg"
            />
            <div class="flex-1 w-full">
              <label class="text-xs font-bold uppercase text-white/60"
                >${translateText("frente.nation_name")}</label
              >
              <input
                class="mt-1 w-full rounded-lg border border-white/20 bg-black/40 px-3 py-2 text-lg font-bold text-white outline-none focus:border-sky-400"
                maxlength="20"
                .value=${this.name}
                placeholder=${translateText("frente.nation_name_placeholder")}
                @input=${(e: Event) => {
                  this.name = (e.target as HTMLInputElement).value;
                  this.error = "";
                }}
              />
              ${
                this.error
                  ? html`<div class="mt-1 text-sm text-red-300">
                      ${this.error}
                    </div>`
                  : null
              }
              <div class="mt-3 grid grid-cols-3 gap-2">
                ${([0, 1, 2] as const).map(
                  (i) =>
                    html`<label
                      class="flex flex-col items-center gap-1 text-[11px] text-white/70"
                    >
                      <input
                        type="color"
                        class="h-10 w-full cursor-pointer rounded border border-white/20 bg-transparent"
                        .value=${d.colors[i]}
                        @input=${(e: Event) =>
                          this.setColor(
                            i,
                            (e.target as HTMLInputElement).value,
                          )}
                      />
                      ${translateText(colorLabels[i])}
                    </label>`,
                )}
              </div>
            </div>
          </div>

          <h3 class="mt-5 text-xs font-bold uppercase text-white/60">
            ${translateText("frente.nation_layout")}
          </h3>
          <div class="mt-2 grid grid-cols-4 sm:grid-cols-6 gap-2">
            ${FRENTE_LAYOUTS.map(
              (layout) =>
                html`<button
                  class="rounded-md border-2 p-0.5 ${
                    d.layout === layout
                      ? "border-sky-400"
                      : "border-transparent hover:border-white/30"
                  }"
                  @click=${() => (this.design = { ...d, layout })}
                >
                  <img
                    src=${this.preview(layout, "none")}
                    alt=${layout}
                    class="w-full rounded-sm"
                  />
                </button>`,
            )}
          </div>

          <h3 class="mt-4 text-xs font-bold uppercase text-white/60">
            ${translateText("frente.nation_emblem")}
          </h3>
          <div class="mt-2 grid grid-cols-4 sm:grid-cols-7 gap-2">
            ${FRENTE_EMBLEMS.map(
              (emblem) =>
                html`<button
                  class="rounded-md border-2 p-0.5 ${
                    d.emblem === emblem
                      ? "border-sky-400"
                      : "border-transparent hover:border-white/30"
                  }"
                  @click=${() => (this.design = { ...d, emblem })}
                >
                  <img
                    src=${this.preview(d.layout, emblem)}
                    alt=${emblem}
                    class="w-full rounded-sm"
                  />
                </button>`,
            )}
          </div>

          <div
            class="mt-6 flex flex-col-reverse sm:flex-row gap-2 sm:justify-end"
          >
            <button
              class="rounded-lg bg-white/10 px-4 py-2 font-semibold hover:bg-white/20"
              @click=${() => (this.design = randomFrenteDesign())}
            >
              🎲 ${translateText("frente.nation_random")}
            </button>
            <button
              class="rounded-lg bg-gradient-to-r from-sky-500 to-cyan-400 px-6 py-2 font-black text-slate-900 hover:brightness-110"
              @click=${() => this.confirm()}
            >
              ${translateText("frente.nation_ready")}
            </button>
          </div>
        </div>
      </div>
    `;
  }
}
