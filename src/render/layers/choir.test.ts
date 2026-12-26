import { describe, expect, it } from 'vitest';
import * as THREE from 'three';
import { AudioEngine, type AudioFeatures } from '../../audio/audioEngine';
import { Choir } from './choir';

const col = new THREE.Color(1, 1, 1);
const audio = (o: Partial<AudioFeatures> = {}): AudioFeatures => ({ ...new AudioEngine().f, ...o });
const run = (c: Choir, a: AudioFeatures, seconds: number) => {
  for (let i = 0; i < seconds * 60; i++) c.update(a, 1 / 60, 16 / 9, col, col, 1, true);
};

describe('Choir', () => {
  it('dives into the throat on a build-up and surfaces above the full choir on the drop', () => {
    const c = new Choir();
    run(c, audio({ state: 'build', buildup: 0.95 }), 4);
    expect(c.cam).toBe('SWALLOW');
    expect(c.camera.position.z).toBeLessThan(0.7);
    expect(c.mouth).toBeGreaterThan(0.8);
    c.update(audio({ state: 'drop', dropHit: true, drop: 1 }), 1 / 60, 16 / 9, col, col, 1, true);
    expect(c.cam).toBe('CHOIR');
    run(c, audio({ state: 'drop' }), 2);
    expect(c.choir).toBeGreaterThan(0.95);
  });

  it('leaves only the soloist in a breakdown', () => {
    const c = new Choir();
    run(c, audio({ state: 'drop' }), 2);
    run(c, audio({ state: 'breakdown' }), 8);
    expect(c.cam).toBe('SOLO');
    expect(c.choir).toBeLessThan(0.02);
  });

  it('opens the mouth on the vocal range, not on bass', () => {
    const c = new Choir();
    const bass = new Float32Array(128).fill(1, 0, 30), voice = new Float32Array(128).fill(1, 40, 84);
    run(c, audio({ spectrum: bass }), 1);
    expect(c.mouth).toBeLessThan(0.05);
    run(c, audio({ spectrum: voice }), 1);
    expect(c.mouth).toBeGreaterThan(0.9);
  });

  it('gives resolution back when lowering it does not make frames faster', () => {
    const c = new Choir().res, start = c.scale;
    for (let i = 0; i < 300; i++) c.adapt(33);
    expect(c.scale).toBeCloseTo(start);
  });

  it('keeps every camera finite', () => {
    const c = new Choir();
    for (let i = 0; i < 40; i++) {
      run(c, audio({ barHit: i % 2 === 0, level: 0.6 }), 1.5);
      expect(Number.isFinite(c.camera.matrixWorld.elements.reduce((a, b) => a + b, 0))).toBe(true);
    }
  });
});
