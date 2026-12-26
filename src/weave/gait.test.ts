import { describe, it, expect } from 'vitest';
import * as THREE from 'three';
import { Gait, GROUP_A, GROUP_B } from './gait';

const UP = new THREE.Vector3(0, 1, 0);
const mk = () => Array.from({ length: 8 }, (_, i) => new THREE.Vector3((i % 4) * 0.5, 0, i < 4 ? -1 : 1));

/** Walk targets at `speed` along +x for `secs`; calls `each` after every frame. */
function walk(g: Gait, targets: THREE.Vector3[], speed: number, secs: number, each: () => void) {
  const vel = new THREE.Vector3(speed, 0, 0);
  const dts = [1 / 60, 1 / 30, 1 / 90];
  let t = 0, k = 0;
  while (t < secs) {
    const dt = dts[k++ % 3];
    for (const p of targets) p.x += speed * dt;
    g.update(targets, vel, UP, dt);
    each();
    t += dt;
  }
}

describe('Gait', () => {
  it('reset plants every foot on its target', () => {
    const g = new Gait(), t = mk();
    g.reset(t);
    for (let i = 0; i < 8; i++) {
      expect(g.feet[i].distanceTo(t[i])).toBe(0);
      expect(g.swing[i]).toBe(0);
    }
  });

  it('never swings both groups at once while walking at 6 m/s', () => {
    const g = new Gait(), t = mk();
    g.reset(t);
    let steps = 0;
    walk(g, t, 6, 5, () => {
      const a = GROUP_A.some((i) => g.swing[i] > 0), b = GROUP_B.some((i) => g.swing[i] > 0);
      expect(a && b).toBe(false);
      if (a || b) steps++;
    });
    expect(steps).toBeGreaterThan(10);
  });

  it('planted feet do not slide', () => {
    const g = new Gait(), t = mk();
    g.reset(t);
    let prev = g.feet.map((f) => f.clone()), prevSw = g.swing.slice();
    walk(g, t, 6, 3, () => {
      for (let i = 0; i < 8; i++) if (prevSw[i] === 0 && g.swing[i] === 0) expect(g.feet[i].distanceTo(prev[i])).toBe(0);
      prev = g.feet.map((f) => f.clone());
      prevSw = g.swing.slice();
    });
  });

  it('keeps feet within 0.6 of their targets at 6 m/s', () => {
    const g = new Gait(), t = mk();
    g.reset(t);
    let max = 0;
    let n = 0;
    // skip the first 0.5 s: from a standing start every foot drifts together before the first group steps
    walk(g, t, 6, 5, () => {
      if (n++ < 40) return;
      for (let i = 0; i < 8; i++) max = Math.max(max, g.feet[i].distanceTo(t[i]));
    });
    expect(max).toBeLessThan(0.6);
  });

  it('settles: stationary targets -> no swings after 1 s', () => {
    const g = new Gait(), t = mk();
    g.reset(t);
    walk(g, t, 6, 1, () => {});
    const vel = new THREE.Vector3();
    for (let k = 0; k < 60; k++) g.update(t, vel, UP, 1 / 60);
    g.update(t, vel, UP, 1 / 60);
    expect(g.swing.every((s) => s === 0)).toBe(true);
  });

  it('snaps when targets teleport 10 m', () => {
    const g = new Gait(), t = mk();
    g.reset(t);
    for (const p of t) p.x += 10;
    g.update(t, new THREE.Vector3(), UP, 1 / 60);
    for (let i = 0; i < 8; i++) expect(g.feet[i].distanceTo(t[i])).toBeLessThan(1e-9);
  });

  it('lift raises a foot above its target regardless of group', () => {
    const g = new Gait(), t = mk();
    g.reset(t);
    for (const i of [0, 4]) {
      const lift = new Array(8).fill(0);
      lift[i] = 1;
      g.update(t, new THREE.Vector3(), UP, 1 / 60, lift);
      expect(g.feet[i].clone().sub(t[i]).dot(UP)).toBeCloseTo(0.6, 6);
    }
    // releasing lands it smoothly back on the target
    for (let k = 0; k < 30; k++) g.update(t, new THREE.Vector3(), UP, 1 / 60);
    expect(g.feet[0].distanceTo(t[0])).toBeLessThan(1e-6);
    expect(g.swing[0]).toBe(0);
  });
});
