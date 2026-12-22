import { describe, expect, test } from "vitest";
import {
  fadedAlpha,
  zoomFade,
} from "../../../../src/client/render/gl/passes/name-pass/NameFade";
import settings from "../../../../src/client/render/gl/render-settings.json";

const WIDTH = 1600;
/** The alpha of a name this many tiles tall, at a zoom in CSS px per tile. */
function alpha(zoom: number, tall: number): number {
  const scale = (2 * zoom) / WIDTH;
  const fade = zoomFade([scale, 0, 0], WIDTH, settings.name);
  return fadedAlpha(fade, tall * scale);
}

describe("NameFade", () => {
  test("names are whole from afar and all but gone up close", () => {
    for (const tall of [6, 15, 40]) {
      expect(alpha(1, tall)).toBe(1);
      expect(alpha(20, tall)).toBeLessThan(0.1);
      expect(alpha(20, tall)).toBeGreaterThan(0);
    }
  });

  test("they fade little by little, never back up on the way in", () => {
    for (const tall of [6, 15, 40]) {
      let last = 1;
      for (let zoom = 0.2; zoom <= 20; zoom *= 1.02) {
        const a = alpha(zoom, tall);
        expect(a).toBeLessThanOrEqual(last + 1e-9);
        expect(last - a).toBeLessThan(0.08);
        last = a;
      }
    }
  });

  test("a big nation's name gives way first", () => {
    expect(alpha(3, 45)).toBeLessThan(0.5);
    expect(alpha(3, 6)).toBe(1);
  });
});
