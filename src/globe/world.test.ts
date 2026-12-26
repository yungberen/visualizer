import { describe, expect, it } from 'vitest';
import * as THREE from 'three';
import { GRIP, HEART, SMALL, Snow, TURN, buildWorld, dive, ground } from './world';

describe('snow globe', () => {
  it('one step of the dive is exactly one ball further in', () => {
    const p = { at: new THREE.Vector3(0.3, 0.1, 0.8), turn: new THREE.Quaternion().setFromEuler(new THREE.Euler(0.1, 0.4, 0)) }, q = dive(p, 1);
    const want = p.at.clone().applyAxisAngle(new THREE.Vector3(0, 1, 0), TURN).multiplyScalar(SMALL).add(GRIP);
    expect(q.at.distanceTo(want)).toBeLessThan(1e-9);
    // half a step twice is one step
    expect(dive(dive(p, 0.5), 0.5).at.distanceTo(q.at)).toBeLessThan(1e-9);
    expect(HEART.distanceTo(GRIP)).toBeLessThan(SMALL);
  });
  it('snow stays in the glass, rises on a drum and settles', () => {
    const s = new Snow(800), mean = () => s.pos.reduce((a, v, i) => a + (i % 3 === 1 ? v : 0), 0) / s.n;
    for (let i = 0; i < 1200; i++) s.update(1 / 60, 0, 0);
    const low = mean();
    for (let i = 0; i < 40; i++) s.update(1 / 60, i === 0 ? 1.2 : 0, 0.3);
    expect(mean()).toBeGreaterThan(low + 0.08);
    for (let i = 0; i < s.pos.length; i += 3) {
      expect(Math.hypot(s.pos[i], s.pos[i + 1], s.pos[i + 2])).toBeLessThan(0.98);
      expect(s.pos[i + 1]).toBeGreaterThanOrEqual(ground(s.pos[i], s.pos[i + 2]) - 1e-3);
    }
  });
  it('has a mesh without broken numbers', () => {
    const g = buildWorld();
    for (const k in g.attributes) expect(g.getAttribute(k).array.every(Number.isFinite)).toBe(true);
    expect(g.getAttribute('position').count / 3).toBeLessThan(90000);
  });
});
