import { describe, expect, it } from 'vitest';
import * as THREE from 'three';
import type { AudioFeatures } from '../../audio/audioEngine';
import { SPREADS } from '../../popup/cards';
import { PAGE, Popup } from './popup';

const audio = (o: Partial<AudioFeatures> = {}) =>
  ({ bpm: 120, beatPhase: 0, level: 0.5, bass: 0.5, mid: 0.5, high: 0.5, kick: 0, snare: 0, kickHit: false, barHit: false, dropHit: false, state: 'calm', buildup: 0, spectrum: new Float32Array(128).fill(0.5), ...o }) as AudioFeatures;
const c = new THREE.Color(1, 0.2, 0.1);
const run = (p: Popup, s: number, a: AudioFeatures) => {
  for (let i = 0; i < s * 60; i++) p.update(a, 1 / 60, 16 / 9, c, c, c, 1, true);
};

describe('popup', () => {
  it('hinges every card on a page', () => {
    for (const s of SPREADS) for (const k of s.cards) {
      expect(Math.abs(k.x)).toBeLessThan(PAGE.w);
      expect(Math.abs(k.z)).toBeLessThan(PAGE.d / 2);
    }
  });

  it('shuts on a build-up and opens on a new spread at the drop', () => {
    const p = new Popup();
    run(p, 3, audio());
    const was = p.name;
    run(p, 3, audio({ state: 'build', buildup: 1 }));
    expect(p.shut).toBeGreaterThan(0.9);
    p.update(audio({ state: 'drop', dropHit: true }), 1 / 60, 16 / 9, c, c, c, 1, true);
    expect(p.name).not.toBe(was);
    run(p, 1, audio({ state: 'drop' }));
    expect(p.shut).toBeLessThan(0.02);
  });

  it('turns the page every second shot of a steady song', () => {
    const p = new Popup();
    const seen = new Set<string>();
    for (let bar = 0; bar < 40; bar++) {
      p.update(audio({ barHit: true }), 1 / 60, 16 / 9, c, c, c, 1, true);
      run(p, 2, audio());
      seen.add(p.name);
    }
    expect(seen.size).toBe(SPREADS.length);
  });
});
