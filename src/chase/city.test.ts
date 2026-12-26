import { describe, expect, it } from 'vitest';
import { blockBoxes, streetBoxes, lampPositions, LAMP, M, PARK, WALK, type Box } from './city';
import { CITY, OBSTACLE } from './route';

const B = CITY.block;
const near = (v: number) => Math.abs(v - Math.round(v / B) * B);

function gen(fn: typeof blockBoxes, n = 6) {
  const boxes: Box[] = [], cyl: Box[] = [];
  for (let i = -n; i < n; i++) for (let j = -n; j < n; j++) fn(i, j, boxes, cyl);
  return { boxes, cyl };
}

describe('city generator', () => {
  it('keeps buildings behind the building line, inside their block', () => {
    const { boxes } = gen(blockBoxes);
    const built = boxes.filter((b) => b.m !== M.WALK);
    expect(built.length).toBeGreaterThan(500);
    for (const b of built) {
      for (const [c, s] of [[b.x, b.sx], [b.z, b.sz]]) {
        const lo = c - s / 2, hi = c + s / 2;
        expect(Math.floor(lo / B)).toBe(Math.floor((hi - 1e-6) / B)); // one block
        expect(near(lo)).toBeGreaterThanOrEqual(WALK - 1e-6);
        expect(near(hi)).toBeGreaterThanOrEqual(WALK - 1e-6);
      }
    }
  });

  it('builds a varied skyline: low shops to towers, with setbacks', () => {
    const { boxes } = gen(blockBoxes);
    const tops = boxes.filter((b) => b.m !== M.WALK).map((b) => b.y + b.sy / 2);
    expect(Math.min(...tops)).toBeLessThan(12);
    expect(Math.max(...tops)).toBeGreaterThan(55);
    for (const m of [M.GLASS, M.OFFICE, M.BRICK, M.SHOP, M.ROOF]) expect(boxes.some((b) => b.m === m)).toBe(true);
  });

  it('puts the lamp heads exactly where the lighting shader expects them', () => {
    const { boxes } = gen(streetBoxes);
    const heads = boxes.filter((b) => b.m === M.LAMP);
    expect(heads.length).toBeGreaterThan(100);
    const expected = new Set(lampPositions(-6 * B, 6 * B).map(([x, z]) => `${x.toFixed(2)},${z.toFixed(2)}`));
    for (const h of heads) {
      expect(h.y).toBeCloseTo(LAMP.y, 5);
      expect(expected.has(`${h.x.toFixed(2)},${h.z.toFixed(2)}`)).toBe(true);
    }
  });

  it('parks cars out of the runner lanes and away from intersections', () => {
    const { boxes } = gen(streetBoxes);
    const cars = boxes.filter((b) => b.m === M.CAR);
    expect(cars.length).toBeGreaterThan(50);
    for (const c of cars) {
      const alongX = c.sx > c.sz; // car body is long along its street
      const lat = alongX ? near(c.z) : near(c.x);
      const along = alongX ? near(c.x) : near(c.z);
      const half = Math.min(c.sx, c.sz) / 2, len = Math.max(c.sx, c.sz) / 2;
      expect(lat).toBeCloseTo(PARK, 5);
      expect(lat - half).toBeGreaterThan(CITY.lane + OBSTACLE.halfWidth - 0.5);
      expect(along - len).toBeGreaterThanOrEqual(9 - 1e-6);
    }
  });

  it('is deterministic per block', () => {
    const a: Box[] = [], b: Box[] = [];
    blockBoxes(3, -2, a, []);
    blockBoxes(3, -2, b, []);
    expect(a).toEqual(b);
  });
});
