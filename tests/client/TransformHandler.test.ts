import type { Cell } from "@openfront/engine-api/game/GameTypes";
import { EventBus } from "@openfront/shared/EventBus";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { view3d } from "../../src/client/render/three/View3D";
import {
  GOTO_INTERVAL_MS,
  GoToPositionEvent,
  TransformHandler,
} from "../../src/client/TransformHandler";
import type { GameView } from "../../src/client/view";

function makeHandler() {
  const game = {
    width: () => 400,
    height: () => 400,
    myPlayer: () => null,
  } as unknown as GameView;
  const eventBus = new EventBus();
  const handler = new TransformHandler(
    game,
    eventBus,
    document.createElement("canvas"),
  );
  return { handler, eventBus };
}

describe("TransformHandler", () => {
  it("re-measures the canvas when it resizes, without a window resize", () => {
    let notify: ResizeObserverCallback = () => {};
    const observed: Element[] = [];
    const disconnect = vi.fn();
    vi.stubGlobal(
      "ResizeObserver",
      class {
        constructor(callback: ResizeObserverCallback) {
          notify = callback;
        }
        observe(el: Element) {
          observed.push(el);
        }
        disconnect = disconnect;
      },
    );
    try {
      const canvas = document.createElement("div");
      let rect = { left: 0, top: 0, width: 390, height: 844 };
      canvas.getBoundingClientRect = () => rect as DOMRect;
      const handler = new TransformHandler(
        { width: () => 400, height: () => 400 } as unknown as GameView,
        new EventBus(),
        canvas,
      );
      const observer = handler.observeCanvasSize();
      expect(observed).toEqual([canvas]);

      // An iPhone rotated to landscape: the canvas changes size.
      rect = { left: 0, top: 0, width: 844, height: 390 };
      notify([], observer);
      expect(handler.boundingRect()).toMatchObject({ width: 844, height: 390 });

      // Panning up now goes until the map's bottom edge reaches mid-screen.
      handler.override(0, 0, 1);
      handler.onMove({ deltaX: 0, deltaY: -100000 } as any);
      expect(handler.screenToWorldCoordinatesFloat(422, 195).y).toBe(400);
    } finally {
      vi.unstubAllGlobals();
    }
  });

  it("starts with the default camera and no pending changes", () => {
    const { handler } = makeHandler();
    expect(handler.scale).toBe(1.8);
    expect(handler.hasChanged()).toBe(false);
  });

  it("treats a goTo tick after the target was cleared as a programming error", () => {
    const { handler } = makeHandler();
    handler.override(); // clears any target
    expect(() => (handler as any).goTo()).toThrow("null target");
  });

  describe("go-to animation", () => {
    beforeEach(() => {
      vi.useFakeTimers();
    });

    afterEach(() => {
      vi.useRealTimers();
    });

    it("pans toward the target each tick until manual control clears it", () => {
      const { handler, eventBus } = makeHandler();
      const startX = handler.offsetX;

      eventBus.emit(new GoToPositionEvent(500, 500));
      vi.advanceTimersByTime(GOTO_INTERVAL_MS);
      expect(handler.offsetX).not.toBe(startX);
      expect(handler.hasChanged()).toBe(true);

      // Taking manual control stops the pending go-to interval.
      handler.override(10, 20, 1);
      const [x, y] = [handler.offsetX, handler.offsetY];
      vi.advanceTimersByTime(GOTO_INTERVAL_MS * 5);
      expect(handler.offsetX).toBe(x);
      expect(handler.offsetY).toBe(y);
    });
  });

  describe("in the 3D view", () => {
    const sized = () => {
      const { handler, eventBus } = makeHandler();
      vi.spyOn(handler, "boundingRect").mockReturnValue({
        left: 0,
        top: 0,
        width: 1200,
        height: 800,
      } as DOMRect);
      handler.override(-100, -100, 4);
      return { handler, eventBus };
    };

    beforeEach(() => {
      view3d.active = true;
      view3d.heightAt = (x) => (x > 230 ? 3 : 0);
    });
    afterEach(() => {
      view3d.active = false;
      view3d.heightAt = () => 0;
    });

    it("goes from the screen to the map and back", () => {
      const { handler } = sized();
      const w = handler.screenToWorldCoordinatesFloat(300, 620);
      const s = handler.worldToScreenCoordinates(w as Cell);
      expect(s.x).toBeCloseTo(300, 0);
      expect(s.y).toBeCloseTo(620, 0);
    });

    it("zooms towards the cursor", () => {
      const { handler } = sized();
      const before = handler.screenToWorldCoordinatesFloat(420, 500);
      handler.onZoom({ x: 420, y: 500, delta: -150 } as any);
      const after = handler.screenToWorldCoordinatesFloat(420, 500);
      expect(handler.scale).toBeGreaterThan(4);
      expect(after.x).toBeCloseTo(before.x, 1);
      expect(after.y).toBeCloseTo(before.y, 1);
    });

    it("moves the ground with the hand when dragged", () => {
      const { handler } = sized();
      const at = handler.screenToWorldCoordinatesFloat(600, 400);
      handler.onMove({ deltaX: 40, deltaY: 30 } as any);
      const now = handler.screenToWorldCoordinatesFloat(640, 430);
      expect(now.x).toBeCloseTo(at.x, 0);
      expect(now.y).toBeCloseTo(at.y, 0);
    });
  });
});
