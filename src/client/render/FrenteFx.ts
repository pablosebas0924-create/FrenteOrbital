/**
 * Frente Orbital — cosmetic effects the battle feed hands to the renderer:
 * the storms on the map and pulse-shield activations. Written by
 * FrenteBattleFeed as game updates arrive, read by LightningPass each frame.
 * Purely visual; nothing here feeds back into the simulation.
 */
export interface FxStorm {
  id: number;
  x: number;
  y: number;
  radius: number;
}

export type ShieldPulseKind = "deflect" | "stop" | "fail";

export interface FxShieldPulse {
  x: number;
  y: number;
  radius: number;
  kind: ShieldPulseKind;
  /** performance.now() when it fired. */
  at: number;
}

export const frenteFx = {
  storms: [] as FxStorm[],
  pulses: [] as FxShieldPulse[],
  reset(): void {
    this.storms = [];
    this.pulses = [];
  },
};
