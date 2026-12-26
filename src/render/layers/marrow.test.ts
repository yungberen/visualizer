import { describe, expect, it } from 'vitest';
import * as THREE from 'three';
import { AudioEngine, type AudioFeatures } from '../../audio/audioEngine';
import { CROWD, Marrow, ecg } from './marrow';

const col = new THREE.Color(1, 1, 1);
const audio = (o: Partial<AudioFeatures> = {}): AudioFeatures => ({ ...new AudioEngine().f, ...o });
const step = (m: Marrow, a: AudioFeatures, n = 1) => {
  for (let i = 0; i < n; i++) m.update(a, 1 / 60, 16 / 9, col, col, col, 1, true);
};
const meshes = (m: Marrow) => m.scene.children[0].children as THREE.InstancedMesh[];

describe('Marrow', () => {
  it('flies apart on the drop, calls the ring of dancers and comes back whole', () => {
    const m = new Marrow();
    step(m, audio(), 30);
    expect(meshes(m)[0].count).toBeGreaterThan(0);
    const alone = meshes(m)[0].count;
    step(m, audio({ state: 'drop', dropHit: true }));
    let far = 0;
    for (let i = 0; i < 40; i++) {
      step(m, audio({ state: 'drop' }));
      far = Math.max(far, m.burst);
    }
    expect(m.cam).toBe('MACABRE');
    expect(far).toBeGreaterThan(0.8);
    expect(meshes(m)[0].count).toBe(alone * (CROWD + 1));
    step(m, audio({ state: 'drop' }), 240);
    expect(m.burst).toBeLessThan(0.02);
  });

  it('opens the rib cage and goes in during a build-up', () => {
    const m = new Marrow();
    step(m, audio({ state: 'build', buildup: 0.9 }), 240);
    expect(m.cam).toBe('CAGE');
    expect(m.rig.cage).toBeGreaterThan(0.8);
    const heart = new THREE.Vector3().setFromMatrixPosition(m.rig.heart.matrixWorld);
    expect(m.camera.position.distanceTo(heart)).toBeLessThan(1.4);
  });

  it('never writes a broken matrix', () => {
    const m = new Marrow();
    for (let i = 0; i < 300; i++) step(m, audio({ beatHit: i % 30 === 0, kickHit: i % 30 === 0, kick: 1, dropHit: i === 100, state: i > 100 ? 'drop' : 'calm' }));
    for (const x of meshes(m)) expect(Array.from(x.instanceMatrix.array.slice(0, x.count * 16)).every(Number.isFinite)).toBe(true);
  });

  it('draws a spike right after a kick and rests before the next', () => {
    expect(ecg(0.05)).toBeGreaterThan(1);
    expect(Math.abs(ecg(0.8))).toBeLessThan(0.01);
  });
});
