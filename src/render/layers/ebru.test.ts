import { describe, expect, it } from 'vitest';
import * as THREE from 'three';
import { AudioEngine, type AudioFeatures } from '../../audio/audioEngine';
import { Ebru } from './ebru';

describe('Ebru', () => {
  it('floods the tray at the drop, grows the tulips and takes both back', () => {
    const c = new THREE.Color(1, 0.2, 0.1), x = new Ebru();
    const run = (s: number, o: Partial<AudioFeatures>) => {
      for (let i = 0; i < s * 60; i++) x.update({ ...new AudioEngine().f, bpm: 120, dropHit: false, kickHit: i % 30 === 0, snareHit: i % 60 === 30, barHit: i % 120 === 0, ...o }, 1 / 60, 16 / 9, c, c, c, 1, true);
    };
    run(3, { state: 'calm' });
    expect([x.flood, x.grow]).toEqual([0, 0]);
    run(3, { state: 'build', buildup: 0.9 });
    expect(x.cam).toBe('TOP');
    run(1 / 60, { state: 'drop', dropHit: true });
    expect(x.cam).toBe('OVER');
    run(3, { state: 'drop' });
    expect(x.flood).toBeGreaterThan(0.99);
    expect(x.grow).toBeGreaterThan(1.2);
    run(6, { state: 'breakdown' });
    expect(x.grow).toBe(0);
    expect(x.flood).toBeLessThan(0.01);
    expect(x.night).toBeGreaterThan(0.95);
  });
});
