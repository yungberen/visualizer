import { describe, expect, it } from 'vitest';
import * as THREE from 'three';
import { buildBags, buildWhale } from './parts';

/**
 * The scanner adds up how deep every surface lies, back minus front. That is only a thickness
 * when every surface is closed and turned the right way round.
 */
function leaks(g: THREE.BufferGeometry) {
  const p = g.getAttribute('position'), ix = g.index!.array, ids = new Map<string, number>(), id = (i: number) => {
    const k = `${Math.round(p.getX(i) * 2e4)},${Math.round(p.getY(i) * 2e4)},${Math.round(p.getZ(i) * 2e4)}`;
    if (!ids.has(k)) ids.set(k, ids.size);
    return ids.get(k)!;
  };
  const sum = new Map<number, number>();
  for (let t = 0; t < ix.length; t += 3) {
    const v = [id(ix[t]), id(ix[t + 1]), id(ix[t + 2])];
    if (v[0] === v[1] || v[1] === v[2] || v[0] === v[2]) continue;
    for (let e = 0; e < 3; e++) {
      const a = v[e], b = v[(e + 1) % 3], k = Math.min(a, b) * 1e7 + Math.max(a, b);
      sum.set(k, (sum.get(k) ?? 0) + (a < b ? 1 : -1));
    }
  }
  return [...sum.values()].filter((n) => n !== 0).length;
}
/** weighed volume: positive when the parts face outwards */
function weight(g: THREE.BufferGeometry) {
  const p = g.getAttribute('position'), m = g.getAttribute('aMat'), ix = g.index!.array, v = [0, 1, 2].map(() => new THREE.Vector3()), out = [0, 0, 0];
  for (let t = 0; t < ix.length; t += 3) {
    v.forEach((q, k) => q.fromBufferAttribute(p, ix[t + k]));
    const vol = v[0].dot(v[1].cross(v[2])) / 6;
    for (let c = 0; c < 3; c++) out[c] += vol * m.getComponent(ix[t], c);
  }
  return out;
}

describe('things for the scanner', () => {
  it('are closed and solid', () => {
    for (const g of [...buildBags(), buildWhale()]) {
      expect(leaks(g)).toBe(0);
      weight(g).forEach((w) => expect(w).toBeGreaterThan(0));
    }
  });
});
