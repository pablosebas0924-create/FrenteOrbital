import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { nextVersion } from "../scripts/frente/bumpVersion";

// Frente Orbital: resources/version.txt is the game's version counter. It
// goes up with every change pushed to main (LEEME-FRENTE-ORBITAL.md,
// «Versión»), and the menu, the footer and the bell's "new version" dot read
// it. Upstream ships the placeholder "x.xx.xx" there; it must not come back.
describe("Frente Orbital version", () => {
  it("is a real MAJOR.MINOR.PATCH version, not the placeholder", () => {
    const version = fs
      .readFileSync(path.join(__dirname, "../resources/version.txt"), "utf8")
      .trim();
    expect(version).toMatch(/^\d+\.\d+\.\d+$/);
  });

  it("goes up by a patch, a minor or a major step", () => {
    expect(nextVersion("4.4.0", "patch")).toBe("4.4.1");
    expect(nextVersion("4.4.9", "patch")).toBe("4.4.10");
    expect(nextVersion("4.4.3", "minor")).toBe("4.5.0");
    expect(nextVersion("4.5.2", "major")).toBe("5.0.0");
    expect(nextVersion("v4.4.0\n", "patch")).toBe("4.4.1");
  });

  it("refuses something that isn't a version", () => {
    expect(() => nextVersion("x.xx.xx", "patch")).toThrow();
  });
});
