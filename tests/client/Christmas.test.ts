import fs from "node:fs";
import path from "node:path";
import vm from "node:vm";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { globePlace } from "../../src/client/components/FrenteGlobe";
import {
  applyChristmas,
  christmasOn,
  isChristmasSeason,
} from "../../src/client/frente/Christmas";
import { UserSettings } from "../../src/client/UserSettings";

// The date check runs before the first paint, so it is an inline script in
// index.html. Run that very script here.
const page = fs.readFileSync(path.join(__dirname, "../../index.html"), "utf8");
const script = /<script id="christmas-season">([\s\S]*?)<\/script>/.exec(
  page,
)![1];

function openPageOn(year: number, month: number, day: number) {
  vi.setSystemTime(new Date(year, month - 1, day, 12));
  vm.runInNewContext(script, { document, localStorage, Date });
}

describe("Christmas edition", () => {
  beforeEach(() => {
    vi.useFakeTimers();
    localStorage.clear();
    document.body.className = "";
    delete document.body.dataset.christmasSeason;
  });
  afterEach(() => {
    vi.useRealTimers();
    localStorage.clear();
    document.body.className = "";
    delete document.body.dataset.christmasSeason;
  });

  it.each([
    [2026, 12, 1],
    [2026, 12, 25],
    [2027, 1, 6],
  ])("shows on %i-%i-%i", (y, m, d) => {
    openPageOn(y, m, d);
    expect(isChristmasSeason()).toBe(true);
    expect(christmasOn()).toBe(true);
  });

  it.each([
    [2026, 11, 30],
    [2027, 1, 7],
    [2027, 7, 15],
  ])("is packed away on %i-%i-%i, and can't be turned on", (y, m, d) => {
    openPageOn(y, m, d);
    expect(christmasOn()).toBe(false);
    applyChristmas(true);
    expect(christmasOn()).toBe(false);
  });

  it("stays off for a player who turned it off", () => {
    const settings = new UserSettings();
    expect(settings.christmasTheme()).toBe(true);
    settings.toggleChristmasTheme();
    openPageOn(2026, 12, 24);
    expect(isChristmasSeason()).toBe(true);
    expect(christmasOn()).toBe(false);
    settings.toggleChristmasTheme();
    applyChristmas(settings.christmasTheme());
    expect(christmasOn()).toBe(true);
  });
});

describe("the menu's globe", () => {
  it("leaves the menu's column clear on a computer", () => {
    for (const [w, h] of [
      [1024, 768],
      [1440, 900],
      [2560, 1300],
    ]) {
      const { x, r } = globePlace(w, h);
      // The column starts at the page's margin and is 30rem wide.
      const column = Math.max(w * 0.03, (w - 1248) / 2) + 480;
      expect(x - r).toBeGreaterThan(Math.min(column, w * 0.46));
    }
  });
});
