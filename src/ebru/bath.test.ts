import { describe, expect, it } from 'vitest';
import { AudioEngine, type AudioFeatures } from '../audio/audioEngine';
import { Bath, KIND, MAX_STROKES } from './bath';

describe('marbling bath', () => {
  it('drops ink on the drum, uses every tool and never runs out of room', () => {
    const b = new Bath(), used = new Set<number>(), styles = new Set<number>();
    let most = 0, baked = 0;
    for (let i = 0; i < 60 * 60; i++) {
      const f: AudioFeatures = { ...new AudioEngine().f, state: 'calm', kickHit: i % 30 === 0, snareHit: i % 60 === 30, hatHit: i % 15 === 7, barHit: i % 120 === 0, dropHit: false, bass: 0.6, high: 0.5 };
      b.update(f, 1 / 60);
      const n = b.ready();
      if (n) {
        expect(b.strokes.slice(0, n).every((s) => s.age >= s.time)).toBe(true);
        b.baked(n);
        baked += n;
      }
      b.strokes.forEach((s) => used.add(s.a[0]));
      styles.add(b.style);
      most = Math.max(most, b.strokes.length);
    }
    expect(used).toEqual(new Set(Object.values(KIND)));
    expect(styles.size).toBe(5);
    expect(baked).toBeGreaterThan(150);
    expect(most).toBeLessThan(MAX_STROKES);
  });
});
