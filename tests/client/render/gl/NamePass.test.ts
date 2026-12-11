import { describe, expect, it, vi } from "vitest";
import { NamePass } from "../../../../src/client/render/gl/passes/name-pass";
import { FlagAtlasArray } from "../../../../src/client/render/gl/passes/name-pass/FlagAtlasArray";
import { SkinAtlasArray } from "../../../../src/client/render/gl/passes/SkinAtlasArray";

describe("NamePass verified badge hover", () => {
  it("includes verified badge in nameplate hover bounding box", () => {
    const slot: any = { alive: true, startTime: 0, nameHalfWidth: 50 };
    for (const k of ["srcX", "tgtX"]) slot[k] = 100;
    for (const k of ["srcY", "tgtY"]) slot[k] = 200;
    for (const k of ["srcScale", "tgtScale"]) slot[k] = 10;
    slot.static = { smallID: 42, verified: true };

    const pass = Object.create(NamePass.prototype) as any;
    const name: any = {
      lerpSpeed: 10,
      nameScaleCap: 10,
      troopSizeMultiplier: 0.8,
    };
    name.nameScaleFactor = 1;
    Object.assign(pass, {
      settings: { name },
      slots: new Map([["p1", slot]]),
      fontBase: 32,
      fontSize: 32,
    });

    const cameraMatrix = new Float32Array([1, 0, 0, 0, 1, 0, 0, 0, 1]);
    pass.setMouseWorldPos(145, 182);
    expect(pass.hitTestNamePlate(1, cameraMatrix)).toBe(42);
    slot.static.verified = false;
    expect(pass.hitTestNamePlate(1, cameraMatrix)).toBe(0);
  });
});

describe("NamePass targeted nameplate hover", () => {
  it("uses the camera-dependent target boost", () => {
    const slot: any = {
      alive: true,
      startTime: 0,
      nameHalfWidth: 50,
      target: false,
      flagLayerIdx: -1,
      emojiAtlasIdx: -1,
    };
    for (const k of ["srcX", "tgtX"]) slot[k] = 100;
    for (const k of ["srcY", "tgtY"]) slot[k] = 200;
    for (const k of ["srcScale", "tgtScale"]) slot[k] = 10;
    slot.static = { smallID: 42, verified: false };

    const pass = Object.create(NamePass.prototype) as any;
    const name: any = {
      lerpSpeed: 10,
      nameScaleCap: 10,
      nameScaleFactor: 1,
      cullThreshold: 0.1,
      troopSizeMultiplier: 0.8,
      statusRowOffset: 0.6,
      emojiRowOffset: 0.6,
    };
    Object.assign(pass, {
      settings: { name },
      slots: new Map([["p1", slot]]),
      fontBase: 32,
      fontSize: 32,
    });

    const cameraMatrix = new Float32Array([0.001, 0, 0, 0, 0.001, 0, 0, 0, 1]);
    pass.setMouseWorldPos(160, 160);

    // This cursor position is outside the unboosted nameplate bounds.
    expect(pass.hitTestNamePlate(1, cameraMatrix)).toBe(0);

    // Targeting scales the plate to the cull threshold, expanding the bounds.
    slot.target = true;
    expect(pass.hitTestNamePlate(1, cameraMatrix)).toBe(42);

    // Here the boost is 2, so the cursor remains outside the plate.
    const zoomedMatrix = new Float32Array([0.002, 0, 0, 0, 0.002, 0, 0, 0, 1]);
    expect(pass.hitTestNamePlate(1, zoomedMatrix)).toBe(0);

    // The flag extends the hitbox beyond the name text on the left.
    slot.flagLayerIdx = 0;
    pass.setMouseWorldPos(-150, 200);
    expect(pass.hitTestNamePlate(1, cameraMatrix)).toBe(42);

    // Without a flag, the same position stays outside the plate.
    slot.flagLayerIdx = -1;
    expect(pass.hitTestNamePlate(1, cameraMatrix)).toBe(0);
  });
});

describe("NamePass draw hover-owner forwarding", () => {
  it("forwards the camera matrix and hover owner", () => {
    const nowSpy = vi.spyOn(performance, "now").mockReturnValue(1000);
    try {
      const slot: any = {
        alive: true,
        startTime: 0,
        nameHalfWidth: 50,
        target: true,
        flagLayerIdx: -1,
        emojiAtlasIdx: -1,
      };
      for (const k of ["srcX", "tgtX"]) slot[k] = 100;
      for (const k of ["srcY", "tgtY"]) slot[k] = 200;
      for (const k of ["srcScale", "tgtScale"]) slot[k] = 10;
      slot.static = { smallID: 42, verified: false };

      const textDraw = vi.fn();
      const statusDraw = vi.fn();
      const iconDraw = vi.fn();
      const pass = Object.create(NamePass.prototype) as any;
      const name: any = {
        lerpSpeed: 10,
        nameScaleCap: 10,
        nameScaleFactor: 1,
        cullThreshold: 0.1,
        troopSizeMultiplier: 0.8,
        statusRowOffset: 0.6,
        emojiRowOffset: 0.6,
      };
      const cameraMatrix = new Float32Array([
        0.001, 0, 0, 0, 0.001, 0, 0, 0, 1,
      ]);
      Object.assign(pass, {
        settings: { name, passEnabled: { nameDebug: false } },
        slots: new Map([["p1", slot]]),
        fontBase: 32,
        fontSize: 32,
        textProgram: { ready: true, draw: textDraw },
        statusIconProgram: { draw: statusDraw },
        iconProgram: { draw: iconDraw },
        stringDataDirty: false,
        cursorDataDirty: false,
        playerDataDirty: false,
        vao: {},
        maxPlayers: 1,
        highlightOwnerID: 0,
      });

      pass.setMouseWorldPos(160, 160);
      pass.draw(cameraMatrix, 0.5);

      expect(textDraw.mock.calls[0][0]).toBe(cameraMatrix);
      expect(statusDraw.mock.calls[0][0]).toBe(cameraMatrix);
      expect(iconDraw.mock.calls[0][0]).toBe(cameraMatrix);
      expect(textDraw.mock.calls[0][6]).toBe(42);
      expect(statusDraw.mock.calls[0][3]).toBe(42);
      expect(iconDraw.mock.calls[0][3]).toBe(42);
    } finally {
      nowSpy.mockRestore();
    }
  });
});

describe("FlagAtlasArray disposal", () => {
  it("guards against upload and callbacks when disposed while image is loading", () => {
    let deleted = false;
    const fakeGl: any = {
      MAX_ARRAY_TEXTURE_LAYERS: 256,
      TEXTURE_2D_ARRAY: 0x8c1a,
      RGBA8: 0x8058,
      RGBA: 0x1908,
      UNSIGNED_BYTE: 0x1401,
      getParameter: () => 256,
      createTexture: () => ({}),
      deleteTexture: () => (deleted = true),
      bindTexture: () => {},
      texStorage3D: () => {},
      texParameteri: () => {},
      texSubImage3D: vi.fn(),
      generateMipmap: vi.fn(),
    };
    let onReady = false;
    const atlas = new FlagAtlasArray(fakeGl, () => (onReady = true));
    let onload: (() => void) | undefined;
    vi.stubGlobal(
      "Image",
      class {
        width = 32;
        height = 32;
        set onload(fn: () => void) {
          onload = fn;
        }
      },
    );
    atlas.request("http://example.com/flag.png");
    atlas.dispose();
    expect(deleted).toBe(true);
    onload?.();
    expect(fakeGl.texSubImage3D).not.toHaveBeenCalled();
    expect(onReady).toBe(false);
  });
});

// Frente Orbital gives every computer nation its own flag, so a world map
// loads ~470 of them. Regenerating the mipmaps of the whole array (up to 512
// layers) after each one froze phones for minutes at the start of a game:
// long enough to miss the spawn phase and be dropped by the server.
describe("FlagAtlasArray uploads", () => {
  it("uploads each flag's own mip levels and never rebuilds the whole array", () => {
    const sub = vi.fn();
    const generateMipmap = vi.fn();
    const fakeGl: any = new Proxy(
      {
        TEXTURE_2D_ARRAY: 0x8c1a,
        getParameter: () => 256,
        createTexture: () => ({}),
        texSubImage3D: sub,
        generateMipmap,
      },
      { get: (t: any, k: string) => t[k] ?? (() => {}) },
    );
    const fakeCtx = {
      clearRect: () => {},
      drawImage: () => {},
      getImageData: (_x: number, _y: number, w: number, h: number) => ({
        width: w,
        height: h,
        data: new Uint8ClampedArray(w * h * 4),
      }),
    };
    const getContext = vi
      .spyOn(HTMLCanvasElement.prototype, "getContext")
      .mockReturnValue(fakeCtx as any);
    const loads: (() => void)[] = [];
    vi.stubGlobal(
      "Image",
      class {
        width = 300;
        height = 200;
        set onload(fn: () => void) {
          loads.push(fn);
        }
      },
    );
    try {
      const ready: [string, number][] = [];
      const atlas = new FlagAtlasArray(fakeGl, (url, layer) =>
        ready.push([url, layer]),
      );
      for (const url of ["a.svg", "b.svg", "c.svg"]) atlas.request(url);
      for (const load of loads) load();

      expect(generateMipmap).not.toHaveBeenCalled();
      expect(ready).toEqual([
        ["a.svg", 0],
        ["b.svg", 1],
        ["c.svg", 2],
      ]);
      // 128x85 has 8 levels: 128x85, 64x42, 32x21, 16x10, 8x5, 4x2, 2x1, 1x1.
      expect(sub).toHaveBeenCalledTimes(3 * 8);
      const sizes = sub.mock.calls
        .filter((c) => c[4] === 1)
        .map((c) => [c[1], c[5], c[6], c[7]]);
      expect(sizes).toEqual([
        [0, 128, 85, 1],
        [1, 64, 42, 1],
        [2, 32, 21, 1],
        [3, 16, 10, 1],
        [4, 8, 5, 1],
        [5, 4, 2, 1],
        [6, 2, 1, 1],
        [7, 1, 1, 1],
      ]);
      atlas.dispose();
    } finally {
      getContext.mockRestore();
      vi.unstubAllGlobals();
    }
  });
});

describe("SkinAtlasArray", () => {
  it("reuses scratch canvas across uploads", () => {
    const sub = vi.fn();
    const gl: any = new Proxy(
      { createTexture: () => ({}), texSubImage3D: sub },
      { get: (t: any, k: string) => t[k] ?? (() => {}) },
    );
    let canvasCount = 0;
    const orig = document.createElement.bind(document);
    vi.spyOn(document, "createElement").mockImplementation((t) => {
      if (t === "canvas") canvasCount++;
      return orig(t);
    });
    const atlas = new SkinAtlasArray(gl, [], () => {});
    const img = document.createElement("img");
    for (let i = 0; i < 2; i++) (atlas as any).uploadImage(img, i);
    expect(canvasCount).toBe(1);
    expect(sub).toHaveBeenCalledTimes(2);
    atlas.dispose();
  });
});
