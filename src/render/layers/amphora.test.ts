import { describe, expect, it } from 'vitest';
import * as THREE from 'three';
import { AudioEngine, type AudioFeatures } from '../../audio/audioEngine';
import { Amphora } from './amphora';

describe('Amphora', () => {
  it('breaks at the drop, is whole again every 8 beats, and is mended with gold in the quiet part', () => {
    const c = new THREE.Color(1, 0.2, 0.1), x = new Amphora();
    let most = 0, least = 1;
    const run = (s: number, o: Partial<AudioFeatures>) => {
      most = 0;
      least = 1;
      for (let i = 0; i < Math.round(s * 60); i++) {
        x.update({ ...new AudioEngine().f, bpm: 120, dropHit: false, barHit: i % 120 === 0, ...o }, 1 / 60, 16 / 9, c, c, c, 1, true);
        most = Math.max(most, x.apart);
        least = Math.min(least, x.apart);
      }
    };
    run(2, { state: 'calm' });
    run(3, { state: 'build', buildup: 0.9 });
    expect(most).toBe(0);
    run(1 / 60, { state: 'drop', dropHit: true });
    run(3, { state: 'drop' });
    expect(x.apart).toBeGreaterThan(0.9);
    run(2, { state: 'drop' });
    expect(least).toBeLessThan(0.02);
    expect(x.apart).toBeGreaterThan(0.9);
    run(8, { state: 'breakdown' });
    expect(x.apart).toBe(0);
    expect(x.gold).toBeGreaterThan(0.95);
    // the gold stays until the next time
    run(8, { state: 'calm' });
    expect(x.gold).toBeGreaterThan(0.5);
  });
});
