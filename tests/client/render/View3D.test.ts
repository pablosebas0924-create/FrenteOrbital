import { afterEach, describe, expect, it } from "vitest";
import { cityRadius } from "../../../src/client/render/three/CityPlan";
import { withDetail } from "../../../src/client/render/three/MeshBuilder";
import {
  cityTier,
  STRUCTURE_MODELS,
} from "../../../src/client/render/three/structures";
import { VEHICLE_MODELS } from "../../../src/client/render/three/vehicles";
import {
  createProjection,
  overscanned,
  pickGround,
  project,
  tiltForZoom,
  toNdc,
  unproject,
  view3d,
} from "../../../src/client/render/three/View3D";

const W = 1600;
const H = 900;

describe("the 3D view's camera", () => {
  afterEach(() => {
    view3d.heightAt = () => 0;
  });

  it("puts the point it looks at in the middle of the screen", () => {
    for (const zoom of [0.3, 1.5, 8, 20]) {
      const p = project(createProjection(), 700, 300, zoom, W, H, zoom);
      const c = toNdc(p, 700, 300, 0);
      expect(c.x).toBeCloseTo(0, 4);
      expect(c.y).toBeCloseTo(0, 4);
      expect(c.w).toBeCloseTo(1, 4);
    }
  });

  it("keeps the flat map's scale at the middle of the screen", () => {
    const zoom = 5;
    const p = project(createProjection(), 700, 300, zoom, W, H, zoom);
    // One tile east is `zoom` pixels to the right.
    expect((toNdc(p, 701, 300, 0).x * W) / 2).toBeCloseTo(zoom, 2);
  });

  it("goes from the map to the screen and back", () => {
    const p = project(createProjection(), 700, 300, 4, W, H, 4);
    for (const [x, y, h] of [
      [650, 260, 0],
      [760, 340, 6],
      [700, 380, 2],
    ]) {
      const s = toNdc(p, x, y, h);
      const back = unproject(p, s.x, s.y, h);
      expect(back.x).toBeCloseTo(x, 1);
      expect(back.y).toBeCloseTo(y, 1);
    }
  });

  it("raises things up the screen and leans over when close", () => {
    const p = project(createProjection(), 700, 300, 6, W, H, 6);
    expect(toNdc(p, 700, 300, 8).y).toBeGreaterThan(0);
    expect(tiltForZoom(10)).toBeGreaterThan(tiltForZoom(1));
    expect(tiltForZoom(0.2)).toBeLessThan(0.3);
  });

  it("picks the hill under the cursor, not the plain behind it", () => {
    const p = project(createProjection(), 700, 300, 6, W, H, 6);
    view3d.heightAt = () => 5;
    const s = toNdc(p, 720, 310, 5);
    const hit = pickGround(p, s.x, s.y);
    expect(hit.x).toBeCloseTo(720, 1);
    expect(hit.y).toBeCloseTo(310, 1);
  });

  it("fits the screen into the taller ground picture", () => {
    const p = project(createProjection(), 700, 300, 4, W, H, 4);
    const m = overscanned(p.ground, new Float32Array(9));
    const top = unproject(p, 0, 1, 0);
    const y = m[1] * top.x + m[4] * top.y + m[7];
    const w = m[2] * top.x + m[5] * top.y + m[8];
    expect(y / w).toBeCloseTo(1, 3);
  });
});

describe("the 3D view's models", () => {
  const all = Object.entries({ ...STRUCTURE_MODELS, ...VEHICLE_MODELS });

  it.each(all)("%s is a sound mesh at every level of detail", (_, make) => {
    const full = make();
    const far = withDetail(0.17, 0.35, make);
    for (const m of [full, far]) {
      expect(m.vertices).toBeGreaterThan(0);
      expect(m.geometry.length).toBe(m.vertices * 6);
      expect(m.paint.length).toBe(m.vertices * 4);
      expect(m.geometry.every(Number.isFinite)).toBe(true);
    }
    expect(far.vertices).toBeLessThanOrEqual(full.vertices);
  });

  it("grows cities with their level", () => {
    expect([1, 2, 5, 8, 15].map(cityTier)).toEqual([0, 1, 2, 3, 4]);
    // A city's model is as wide as the city: compare heights in tiles.
    expect(STRUCTURE_MODELS.city4().height * cityRadius(15)).toBeGreaterThan(
      2 * STRUCTURE_MODELS.city0().height * cityRadius(1),
    );
  });
});
