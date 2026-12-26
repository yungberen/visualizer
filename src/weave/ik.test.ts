import { describe, it, expect } from 'vitest';
import * as THREE from 'three';
import { solveTwoBone } from './ik';
import { rng } from '../util/math';

const V = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z);

describe('solveTwoBone', () => {
  it('keeps bone lengths', () => {
    const r = rng(7);
    const knee = V(0, 0, 0), foot = V(0, 0, 0);
    for (let i = 0; i < 50; i++) {
      const hip = V(r() - 0.5, r() - 0.5, r() - 0.5);
      const target = V(r() * 2 - 1, r() * 2 - 1, r() * 2 - 1).multiplyScalar(0.9);
      solveTwoBone(hip, target, 0.7, 0.8, V(0, 1, 0), knee, foot);
      expect(knee.distanceTo(hip)).toBeCloseTo(0.7, 5);
      expect(foot.distanceTo(knee)).toBeCloseTo(0.8, 5);
    }
  });

  it('reaches a reachable target', () => {
    const knee = V(0, 0, 0), foot = V(0, 0, 0);
    const ok = solveTwoBone(V(0, 0, 0), V(0.5, 0.4, -0.6), 0.7, 0.8, V(0, 1, 0), knee, foot);
    expect(ok).toBe(true);
    expect(foot.distanceTo(V(0.5, 0.4, -0.6))).toBeLessThan(1e-5);
  });

  it('bends the knee toward the pole', () => {
    const hip = V(0, 0, 0), target = V(1, 0, 0), pole = V(0.3, 1, 0);
    const knee = V(0, 0, 0), foot = V(0, 0, 0);
    solveTwoBone(hip, target, 0.8, 0.8, pole, knee, foot);
    expect(knee.y).toBeGreaterThan(0);
    expect(knee.z).toBeCloseTo(0, 6);
  });

  it('stretches toward an unreachable target', () => {
    const knee = V(0, 0, 0), foot = V(0, 0, 0);
    const ok = solveTwoBone(V(0, 0, 0), V(0, 0, 5), 0.7, 0.8, V(0, 1, 0), knee, foot);
    expect(ok).toBe(false);
    expect(foot.x).toBeCloseTo(0, 6);
    expect(foot.y).toBeCloseTo(0, 6);
    expect(foot.z).toBeCloseTo(1.5 - 1e-4, 6);
  });

  it('target at the hip gives no NaN', () => {
    const knee = V(0, 0, 0), foot = V(0, 0, 0);
    solveTwoBone(V(1, 2, 3), V(1, 2, 3), 0.7, 0.8, V(0, 1, 0), knee, foot);
    for (const v of [knee, foot]) expect(Number.isFinite(v.x + v.y + v.z)).toBe(true);
  });
});
