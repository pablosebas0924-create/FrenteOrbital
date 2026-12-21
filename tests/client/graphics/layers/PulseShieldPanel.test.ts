import { Config } from "@openfront/engine-lib/configuration/Config";
import { pulseShieldCost } from "@openfront/engine-lib/configuration/PulseShieldRules";
import { render } from "lit";
import { describe, expect, it } from "vitest";
import {
  interceptPercent,
  pulseShieldPanel,
} from "../../../../src/client/hud/PulseShieldPanel";

const config = new Config({} as never, false);
const show = (level: number) => {
  const div = document.createElement("div");
  render(pulseShieldPanel(config, level, pulseShieldCost(level + 1)), div);
  const row = (k: string) => div.querySelector(`[data-shield=${k}]`);
  return {
    row,
    text: (k: string) => row(k)!.textContent!.replace(/\s+/g, " "),
  };
};

describe("pulseShieldPanel", () => {
  it("shows what the shield does now, what is next and its price", () => {
    const { row, text } = show(2);
    expect(text("level")).toContain("2 → 3");
    expect(text("chance")).toContain("75 % → 79 %");
    expect(text("cost")).toContain("6.48M");
    expect(row("max")).toBeNull();
  });

  it("shows only the first level of one still to be built", () => {
    const { text } = show(0);
    expect(text("chance")).toContain("70 %");
    expect(text("chance")).not.toContain("→");
    expect(text("cost")).toContain("2.00M");
  });

  it("offers nothing past the highest level", () => {
    const { row } = show(config.maxStructureLevel());
    expect(row("cost")).toBeNull();
    expect(row("max")).not.toBeNull();
  });

  it("rounds the chance to a tenth", () => {
    expect(interceptPercent(config, 4)).toBe("82.2 %");
  });
});
