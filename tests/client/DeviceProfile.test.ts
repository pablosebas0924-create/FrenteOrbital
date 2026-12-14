import { afterEach, describe, expect, test } from "vitest";
import {
  chosenDeviceKind,
  DEVICE_LOCKED_EVENT,
  deviceProfile,
  FrameCap,
  isDeviceProfileLocked,
  lockDeviceProfile,
  profileFor,
  setDeviceKind,
  unlockDeviceProfile,
} from "../../src/client/DeviceProfile";
import { renderDpr } from "../../src/client/render/gl/utils/Dpr";

/** Frames drawn in one second of a `hz` screen with a `cap` fps limit. */
function drawnPerSecond(hz: number, cap: number): number {
  const frameCap = new FrameCap();
  let drawn = 0;
  for (let i = 0; i < hz; i++) {
    if (frameCap.shouldDraw((i * 1000) / hz, cap)) drawn++;
  }
  return drawn;
}

describe("Frente Orbital device profile", () => {
  const dpr = window.devicePixelRatio;
  afterEach(() => {
    Object.defineProperty(window, "devicePixelRatio", {
      value: dpr,
      configurable: true,
      writable: true,
    });
    localStorage.removeItem("frenteOrbitalDevice");
    // Also drops the profile kept in memory, so tests don't leak into each other.
    unlockDeviceProfile();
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

  test("a choice made during a game waits for the game to end", () => {
    setDeviceKind("pc");
    let lockedEvents = 0;
    const onLocked = () => lockedEvents++;
    window.addEventListener(DEVICE_LOCKED_EVENT, onLocked);
    lockDeviceProfile();
    window.removeEventListener(DEVICE_LOCKED_EVENT, onLocked);
    expect(lockedEvents).toBe(1);
    expect(isDeviceProfileLocked()).toBe(true);

    // Picking a phone mid-game is saved but the resolution stays put, or
    // the canvas and the camera would disagree.
    setDeviceKind("mobile");
    expect(chosenDeviceKind()).toBe("mobile");
    expect(deviceProfile().dprCap).toBe(2);

    unlockDeviceProfile();
    expect(isDeviceProfileLocked()).toBe(false);
    expect(deviceProfile().dprCap).toBe(1.25);
  });

  test("the frame cap reaches its rate on common screens", () => {
    // 45 fps on a 60 Hz screen is 3 frames out of 4, not every other one.
    expect(drawnPerSecond(60, 45)).toBe(45);
    expect(drawnPerSecond(60, 30)).toBe(30);
    expect(drawnPerSecond(120, 30)).toBe(30);
    expect(drawnPerSecond(120, 45)).toBe(45);
    expect(drawnPerSecond(144, 30)).toBe(30);
    expect(drawnPerSecond(144, 45)).toBe(45);
    // No cap: every frame.
    expect(drawnPerSecond(144, 0)).toBe(144);
  });

  test("after a long pause the frame cap draws straight away", () => {
    const frameCap = new FrameCap();
    expect(frameCap.shouldDraw(0, 30)).toBe(true);
    expect(frameCap.shouldDraw(5000, 30)).toBe(true);
    // ...and doesn't burst to catch up on the missed frames.
    expect(frameCap.shouldDraw(5016, 30)).toBe(false);
  });
});
