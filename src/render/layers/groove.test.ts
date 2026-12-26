import { describe, expect, it } from 'vitest';
import * as THREE from 'three';
import { AudioEngine, type AudioFeatures } from '../../audio/audioEngine';
import { Groove } from './groove';
import { DISC, FINE_HZ, REV } from './grooveShaders';

const col = new THREE.Color(1, 1, 1);
const audio = (o: Partial<AudioFeatures> = {}): AudioFeatures => ({ ...new AudioEngine().f, ...o });
const run = (g: Groove, a: AudioFeatures, seconds: number) => {
  for (let i = 0; i < seconds * 60; i++) {
    g.listen(a, 1 / 60);
    g.update(a, 1 / 60, 16 / 9, col, col, 1, true);
  }
};
const fine = (g: Groove) => (g as unknown as { fine: THREE.DataTexture }).fine.image.data as Float32Array;

describe('Groove', () => {
  it('launches out of the groove on the drop and lands on the disc view', () => {
    const g = new Groove();
    run(g, audio(), 1);
    expect(g.wide).toBe(false);
    g.update(audio({ dropHit: true }), 1 / 60, 16 / 9, col, col, 1, true);
    expect(g.cam).toBe('LAUNCH');
    run(g, audio({ state: 'drop' }), 1.3);
    expect(g.cam).toBe('DISC');
    expect(g.wide).toBe(true);
  });

  it('is back in the groove during a build-up', () => {
    const g = new Groove();
    g.update(audio({ dropHit: true }), 1 / 60, 16 / 9, col, col, 1, true);
    run(g, audio(), 1.5);
    run(g, audio({ state: 'build', buildup: 0.5 }), 2);
    expect(g.cam).toBe('TRENCH');
  });

  it('cuts left and right channels into separate walls, newest first', () => {
    const g = new Groove();
    const waveL = new Float32Array(1024).fill(0.5), waveR = new Float32Array(1024).fill(-0.25);
    run(g, audio({ waveL, waveR }), 0.5);
    expect(fine(g)[0]).toBeCloseTo(1);
    expect(fine(g)[1]).toBeCloseTo(-0.5);
    const last = Math.floor(0.45 * FINE_HZ) * 4, unheard = Math.floor(0.6 * FINE_HZ) * 4;
    expect(fine(g)[last]).toBeCloseTo(1);
    expect(fine(g)[unheard]).toBe(0);
  });

  it('flips the record when the side is full and never leaves the lacquer', () => {
    const g = new Groove();
    for (let i = 0; i < 60 * (((DISC.outer - DISC.inner) / DISC.pitch) * REV + 3); i++) {
      g.listen(audio(), 1 / 60);
      expect(g.cutRadius).toBeGreaterThanOrEqual(DISC.inner - 1e-6);
    }
    expect(g.side).toBe(1);
  });
});
