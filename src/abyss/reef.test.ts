import { describe, expect, it } from 'vitest';
import { ABYSS, axisX, axisY, floorY } from './swim';
import { buildReef, KIND_HEIGHT } from './reef';

describe('buildReef', () => {
  const r = buildReef(7);
  const all = [...r.corals, ...r.kelp, ...r.rocks];

  it('counts', () => {
    expect([r.corals.length, r.kelp.length, r.rocks.length]).toEqual([90, 40, 24]);
  });

  it('deterministic', () => {
    expect(buildReef(7)).toEqual(r);
    expect(buildReef(8)).not.toEqual(r);
  });

  it('inside one period and the trench', () => {
    for (const o of all) {
      const d = Math.abs(o.x - axisX(o.z));
      expect(o.z).toBeGreaterThanOrEqual(0);
      expect(o.z).toBeLessThan(ABYSS.period);
      expect(d).toBeGreaterThanOrEqual(1.0);
      expect(d).toBeLessThanOrEqual(ABYSS.halfWidth + 0.5);
    }
  });

  it('sits on the floor', () => {
    for (const o of all) expect(Math.abs(o.y - floorY(o.x, o.z))).toBeLessThan(1e-6);
  });

  it('corridor stays open', () => {
    for (const c of r.corals) {
      const open = Math.abs(c.x - axisX(c.z)) > ABYSS.corridor || c.y + c.scale * KIND_HEIGHT[c.kind] < axisY(c.z) - 0.9;
      expect(open).toBe(true);
    }
    for (const o of r.kelp) expect(Math.abs(o.x - axisX(o.z))).toBeGreaterThan(ABYSS.corridor + 0.4);
    for (const o of r.rocks) expect(Math.abs(o.x - axisX(o.z)) - o.r).toBeGreaterThan(ABYSS.corridor + 0.4);
  });
});
