import { describe, expect, it } from 'vitest';
import * as THREE from 'three';
import { AudioEngine, type AudioFeatures } from '../../audio/audioEngine';
import { Airhead } from './airhead';

describe('Airhead', () => {
  it('lies down in a build-up, stands up at the drop with the giant, glows at night', () => {
    const c = new THREE.Color(1, 0.2, 0.1), h = new Airhead();
    const run = (s: number, o: Partial<AudioFeatures>) => {
      for (let i = 0; i < s * 60; i++) h.update({ ...new AudioEngine().f, bpm: 120, level: 0.6, dropHit: false, ...o, kick: o.kick ?? Math.exp(-((i / 30) % 1) * 4) }, 1 / 60, 16 / 9, c, c, c, 1, true);
    };
    const height = () => h.men.slice(0, 6).reduce((s, m) => s + m.top, 0) / 6;
    run(4, { state: 'build', buildup: 1, snare: 0 });
    expect(height()).toBeLessThan(3);
    expect(h.giant).toBeLessThan(0.01);
    run(1 / 60, { state: 'drop', dropHit: true });
    expect(h.cam).toBe('GIANT');
    run(0.7, { state: 'drop' });
    expect(height()).toBeGreaterThan(4);
    run(3, { state: 'drop' });
    expect(h.giant).toBeGreaterThan(0.95);
    run(6, { state: 'breakdown' });
    expect(h.night).toBeGreaterThan(0.9);
    expect(h.cam).not.toBe('GIANT');
    expect(h.giant).toBeLessThan(0.01);
  });
});
