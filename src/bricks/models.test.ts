import { describe, expect, it } from 'vitest';
import { buildModels } from './models';

describe('bricks', () => {
  const models = buildModels();
  it('no two bricks share a place', () => {
    for (const m of models) {
      const seen = new Set<string>();
      for (const b of m.bricks) for (let k = 0; k < b.len; k++) {
        const key = [b.x + (b.turn ? 0 : k - (b.len - 1) / 2), b.y, b.z + (b.turn ? k - (b.len - 1) / 2 : 0)].join();
        expect(seen.has(key)).toBe(false);
        seen.add(key);
      }
    }
  });
  it('every model is big, stands on the floor and is not too heavy', () => {
    for (const m of models) {
      expect(m.bricks.some((b) => b.y === 0)).toBe(true);
      expect(m.top).toBeGreaterThan(20);
      expect(m.bricks.length).toBeGreaterThan(400);
      expect(m.bricks.length).toBeLessThan(2200);
      for (const b of m.bricks) if (b.part) expect(m.pivot[b.part]).toBeDefined();
    }
  });
});
