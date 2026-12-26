import { describe, expect, it } from 'vitest';
import * as THREE from 'three';
import { AudioEngine, type AudioFeatures } from '../../audio/audioEngine';
import { Neighbors } from './neighbors';
import { FLOORS } from './neighborsShaders';

const col = new THREE.Color(1, 1, 1);
const audio = (o: Partial<AudioFeatures> = {}): AudioFeatures => ({ ...new AudioEngine().f, ...o });
const run = (n: Neighbors, a: AudioFeatures, seconds: number) => {
  for (let i = 0; i < seconds * 60; i++) n.update(a, 1 / 60, 16 / 9, col, col, col, 1, true);
};
const loud = new Float32Array(128).fill(1);

describe('Neighbors', () => {
  it('wrings the block and turns the lights off top-down during a build-up', () => {
    const n = new Neighbors();
    run(n, audio({ spectrum: loud }), 1);
    expect(n.level[FLOORS - 1]).toBeGreaterThan(0.9);
    run(n, audio({ spectrum: loud, state: 'build', buildup: 0.6 }), 4);
    expect(n.twist).toBeGreaterThan(1.5);
    expect(n.level[FLOORS - 1]).toBeLessThan(0.05);
    expect(n.level[0]).toBeGreaterThan(0.9);
  });

  it('lets go on the drop: neighbouring floors spin in opposite directions and settle square', () => {
    const n = new Neighbors();
    run(n, audio({ state: 'build', buildup: 0.9 }), 3);
    const before = Array.from(n.angle);
    n.update(audio({ state: 'drop', dropHit: true }), 1 / 60, 16 / 9, col, col, col, 1, true);
    run(n, audio({ state: 'drop' }), 0.6);
    expect(Math.sign(n.angle[5] - before[5])).toBe(-Math.sign(n.angle[4] - before[4]));
    run(n, audio({ state: 'drop' }), 8);
    for (const a of n.angle) expect(Math.abs(Math.sin(2 * a))).toBeLessThan(0.05);
  });

  it('a breakdown leaves the building dark and moves in on one window', () => {
    const n = new Neighbors();
    run(n, audio({ spectrum: loud, state: 'breakdown' }), 14);
    expect(n.cam).toBe('LONELY');
    expect(Math.max(...Array.from(n.level).slice(3))).toBeLessThan(0.1);
    expect(n.camera.position.distanceTo(new THREE.Vector3(0, n.camera.position.y, 0))).toBeLessThan(7);
    expect(Math.abs(n.screen.star.x - 0.5)).toBeLessThan(0.1);
  });
});
