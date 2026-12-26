import { describe, expect, it } from 'vitest';
import * as THREE from 'three';
import { AudioEngine, type AudioFeatures } from '../../audio/audioEngine';
import { SHAPES, Starlings } from './starlings';

describe('Starlings', () => {
  it('writes the song, takes off at the drop, sleeps in the breakdown', () => {
    const c = new THREE.Color(1, 0.2, 0.1), s = new Starlings(), seen = new Set<number>();
    const run = (sec: number, o: Partial<AudioFeatures>) => {
      for (let i = 0; i < sec * 60; i++) {
        const beat = i % 30 === 0, spectrum = new Float32Array(128).fill(0.1);
        spectrum.fill(i % 60 < 12 ? 0.9 : 0.1, 0, 5);
        spectrum.fill(i % 60 >= 30 && i % 60 < 42 ? 0.9 : 0.1, 34, 70);
        s.update({ ...new AudioEngine().f, bpm: 120, spectrum, dropHit: false, kickHit: i % 60 === 0, snareHit: i % 60 === 30, beatHit: beat, barHit: i % 120 === 0, ...o }, 1 / 60, 16 / 9, c, c, c, 1, true);
        seen.add(s.shape);
      }
    };
    run(12, { state: 'calm' });
    const lines = new Set(s.score.birds.slice(-10).map((b) => b.line));
    expect(lines.has(0) && lines.has(3)).toBe(true);
    expect(lines.has(2)).toBe(false);
    run(3, { state: 'build', buildup: 0.95 });
    expect(s.cam).toBe('SCORE');
    run(1 / 60, { state: 'drop', dropHit: true });
    expect(s.score.birds.every((b) => b.off < Infinity)).toBe(true);
    expect(s.cam).toBe('SKY');
    run(14, { state: 'drop' });
    expect(seen.has(SHAPES.giant) && seen.has(SHAPES.clef)).toBe(true);
    run(6, { state: 'breakdown' });
    expect(s.shape).toBe(SHAPES.cloud);
    expect(s.night).toBeGreaterThan(0.9);
  });
});
