import { afterEach, describe, expect, test } from "vitest";
import {
  chosenDeviceKind,
  deviceProfile,
  profileFor,
  setDeviceKind,
} from "../../src/client/DeviceProfile";
import { renderDpr } from "../../src/client/render/gl/utils/Dpr";

describe("Frente Orbital device profile", () => {
  const dpr = window.devicePixelRatio;
  afterEach(() => {
    Object.defineProperty(window, "devicePixelRatio", {
      value: dpr,
      configurable: true,
      writable: true,
    });
    localStorage.removeItem("frenteOrbitalDevice");
  });

  test("the picked device is remembered and sets how much the game asks", () => {
    setDeviceKind("mobile");
    expect(chosenDeviceKind()).toBe("mobile");
    expect(deviceProfile().maxFps).toBe(30);
    // A 3x phone screen renders at 1.25x.
    Object.defineProperty(window, "devicePixelRatio", {
      value: 3,
      configurable: true,
      writable: true,
    });
    expect(renderDpr()).toBe(1.25);

    setDeviceKind("pc");
    expect(deviceProfile().maxFps).toBe(0); // uncapped
    expect(renderDpr()).toBe(2);
  });

  test("phones get the lightest settings, PCs the richest", () => {
    const m = profileFor("mobile");
    const l = profileFor("laptop");
    const p = profileFor("pc");
    expect(m.fxDetail).toBeLessThan(l.fxDetail);
    expect(l.fxDetail).toBeLessThan(p.fxDetail);
    expect(m.replayGrid).toBeLessThan(p.replayGrid);
    expect(m.shake).toBe(false);
  });
});
