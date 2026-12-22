import { html, LitElement, nothing } from "lit";
import { customElement, property, state } from "lit/decorators.js";
import {
  chosenDeviceKind,
  DEVICE_CHANGED_EVENT,
  DEVICE_LOCKED_EVENT,
  DeviceKind,
  deviceKind,
  guessDeviceKind,
  isDeviceProfileLocked,
  setDeviceKind,
} from "../DeviceProfile";
import { translateText } from "../Utils";

const ICONS: Record<DeviceKind, string> = {
  mobile:
    "M8 3h8a1 1 0 0 1 1 1v16a1 1 0 0 1-1 1H8a1 1 0 0 1-1-1V4a1 1 0 0 1 1-1zM11 18h2",
  laptop: "M6 5h12a1 1 0 0 1 1 1v9H5V6a1 1 0 0 1 1-1zM2.5 19h19",
  pc: "M4 4h16a1 1 0 0 1 1 1v10a1 1 0 0 1-1 1H4a1 1 0 0 1-1-1V5a1 1 0 0 1 1-1zM12 16v4M8 20h8",
};

function deviceIcon(kind: DeviceKind, size: string) {
  return html`<svg
    viewBox="0 0 24 24"
    fill="none"
    stroke="currentColor"
    stroke-width="1.8"
    stroke-linecap="round"
    stroke-linejoin="round"
    class="${size} shrink-0"
    aria-hidden="true"
  >
    <path d=${ICONS[kind]} />
  </svg>`;
}

const OPTIONS: { kind: DeviceKind; key: string; desc: string }[] = [
  {
    kind: "mobile",
    key: "frente.device.mobile",
    desc: "frente.device.mobile_desc",
  },
  {
    kind: "laptop",
    key: "frente.device.laptop",
    desc: "frente.device.laptop_desc",
  },
  {
    kind: "pc",
    key: "frente.device.pc",
    desc: "frente.device.pc_desc",
  },
];

/**
 * Frente Orbital — "where are you playing?": phone, laptop or PC. Asked the
 * first time the game opens (with a guess pre-selected), and changeable from
 * the chip under the logo. The choice tunes how much the game asks of the
 * device (see DeviceProfile).
 *
 * The chip lives under the logo; the question itself is a separate element
 * on <body>, so no transformed or blurred ancestor can pull it off-centre.
 */
@customElement("frente-device-picker")
export class FrenteDevicePicker extends LitElement {
  @state() private kind: DeviceKind = "pc";
  /** Locked while joining a lobby, like the rest of the home cards. */
  @property({ type: Boolean }) locked = false;
  private onChange = () => (this.kind = deviceKind());

  createRenderRoot() {
    return this;
  }

  connectedCallback() {
    super.connectedCallback();
    this.kind = deviceKind();
    window.addEventListener(DEVICE_CHANGED_EVENT, this.onChange);
    // First visit: ask straight away, unless the player is joining a lobby or
    // a game is already drawing (the guess stays until they pick).
    if (
      chosenDeviceKind() === null &&
      !this.locked &&
      !isDeviceProfileLocked()
    ) {
      openDeviceModal();
    }
  }

  disconnectedCallback() {
    super.disconnectedCallback();
    window.removeEventListener(DEVICE_CHANGED_EVENT, this.onChange);
  }

  render() {
    const current = OPTIONS.find((o) => o.kind === this.kind)!;
    return html`<button
      type="button"
      class="inline-flex items-center gap-1.5 rounded-full border border-white/15 bg-white/5 px-3 py-1 text-xs font-semibold text-white/80 cursor-pointer transition-colors duration-150 motion-reduce:transition-none hover:border-white/30 hover:bg-white/10 active:bg-white/20 focus-visible:outline-2 focus-visible:outline-cyan-300 ${
        this.locked ? "pointer-events-none opacity-50" : ""
      }"
      ?disabled=${this.locked}
      @click=${() => openDeviceModal()}
    >
      ${deviceIcon(this.kind, "size-4")} ${translateText(current.key)} ·
      <span class="text-cyan-300"
        >${translateText("frente.device.change")}</span
      >
    </button>`;
  }
}

function openDeviceModal(): void {
  if (document.querySelector("frente-device-modal")) return;
  document.body.appendChild(document.createElement("frente-device-modal"));
}

@customElement("frente-device-modal")
export class FrenteDeviceModal extends LitElement {
  private close = () => this.remove();
  private onKey = (e: KeyboardEvent) => {
    if (e.key === "Escape") this.close();
  };

  createRenderRoot() {
    return this;
  }

  connectedCallback() {
    super.connectedCallback();
    // A game starting closes the question: it would cover the map.
    window.addEventListener(DEVICE_LOCKED_EVENT, this.close);
    window.addEventListener("keydown", this.onKey);
  }

  disconnectedCallback() {
    super.disconnectedCallback();
    window.removeEventListener(DEVICE_LOCKED_EVENT, this.close);
    window.removeEventListener("keydown", this.onKey);
  }

  private pick(kind: DeviceKind) {
    setDeviceKind(kind);
    this.remove();
  }

  render() {
    const guess = guessDeviceKind();
    const kind = deviceKind();
    const first = chosenDeviceKind() === null;
    return html`<div
      class="fixed inset-0 z-[10050] flex items-center justify-center bg-black/70 p-4"
      @click=${(e: Event) => {
        // A click outside the card keeps the current (or guessed) device.
        if (e.target === e.currentTarget) this.close();
      }}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-label=${translateText("frente.device.title")}
        class="w-full max-w-md rounded-2xl border border-white/15 bg-slate-900/95 p-5 text-center text-white shadow-2xl"
      >
        <h3 class="text-xl font-bold">
          ${translateText("frente.device.title")}
        </h3>
        <p class="mt-1 text-sm text-white/60">
          ${translateText("frente.device.subtitle")}
        </p>
        <div class="mt-4 flex flex-col gap-2">
          ${OPTIONS.map(
            (o) =>
              html`<button
                type="button"
                class="flex items-center gap-3 rounded-xl border p-3 text-left transition-colors ${
                  o.kind === kind
                    ? "border-cyan-400/70 bg-cyan-500/15"
                    : "border-white/10 bg-white/5 hover:bg-white/10"
                }"
                @click=${() => this.pick(o.kind)}
              >
                <span class="text-cyan-300"
                  >${deviceIcon(o.kind, "size-8")}</span
                >
                <span class="flex flex-col">
                  <span class="font-bold"
                    >${translateText(o.key)}
                    ${
                      o.kind === guess && first
                        ? html`<span
                            class="ml-1 rounded bg-white/15 px-1.5 py-0.5 text-[10px] font-semibold uppercase"
                            >${translateText("frente.device.detected")}</span
                          >`
                        : nothing
                    }</span
                  >
                  <span class="text-xs text-white/60"
                    >${translateText(o.desc)}</span
                  >
                </span>
              </button>`,
          )}
        </div>
      </div>
    </div>`;
  }
}
