import { describe, expect, it } from 'vitest';
import { BeatTracker } from './beat';
import { DropDetector } from './drop';
import { BandNormalizer, OnsetDetector } from './analysis';
import { rng } from '../util/math';

function runClickTrack(bpm: number, seconds: number, jitter = 0.008) {
  const tr = new BeatTracker();
  const r = rng(7);
  const spb = 60 / bpm;
  let next = 0.3;
  let beats = 0;
  for (let t = 0; t < seconds; t += 1 / 60) {
    if (t >= next) {
      tr.addOnset(t, 0.8 + r() * 0.2, true);
      next += spb + (r() - 0.5) * jitter;
    }
    if (tr.update(t).beatHit) beats++;
  }
  return { tr, beats };
}

describe('BeatTracker', () => {
  for (const bpm of [96, 124, 128, 140]) {
    it(`locks onto ${bpm} BPM`, () => {
      const { tr } = runClickTrack(bpm, 20);
      expect(Math.abs(tr.bpm - bpm)).toBeLessThan(1);
    });
  }

  it('fires one beat per click once locked', () => {
    const { beats } = runClickTrack(128, 30);
    expect(beats).toBeGreaterThan(60);
    expect(beats).toBeLessThan(66);
  });

  it('tap tempo overrides', () => {
    const tr = new BeatTracker();
    for (let i = 0; i < 4; i++) tr.tap(i * 0.5);
    expect(Math.round(tr.bpm)).toBe(120);
  });
});

function runBuildDrop(gainDb: number) {
  const d = new DropDetector();
  const dt = 1 / 60;
  let dropAt = -1;
  let sawBuild = false;
  for (let t = 0; t < 30; t += dt) {
    const groove = t < 12 || t >= 20;
    const buildT = Math.max(0, t - 12);
    const st = d.update(t, dt, {
      bassDb: (groove ? -12 + Math.sin(t * 13) * 3 : -70) + gainDb,
      highDb: (groove ? -30 : -34 + buildT * 2) + gainDb,
      levelDb: (groove ? -14 : -24 + buildT) + gainDb,
      onset: Math.floor(t * (groove ? 2 : 2 + buildT)) !== Math.floor((t - dt) * (groove ? 2 : 2 + buildT)),
    });
    if (st.state === 'build') sawBuild = true;
    if (st.dropHit && dropAt < 0) dropAt = t;
  }
  return { sawBuild, dropAt };
}

describe('DropDetector', () => {
  it('detects build-up then drop when bass returns', () => {
    const { sawBuild, dropAt } = runBuildDrop(0);
    expect(sawBuild).toBe(true);
    expect(dropAt).toBeGreaterThan(19.9);
    expect(dropAt).toBeLessThan(20.6);
  });

  it('detects the drop regardless of input level', () => {
    for (const gain of [-36, -20, 6]) {
      const { dropAt } = runBuildDrop(gain);
      expect(dropAt, `gain ${gain} dB`).toBeGreaterThan(19.9);
      expect(dropAt, `gain ${gain} dB`).toBeLessThan(20.6);
    }
  });

  it('does not fire on a steady groove', () => {
    const d = new DropDetector();
    const dt = 1 / 60;
    let drops = 0;
    for (let t = 0; t < 60; t += dt) {
      const st = d.update(t, dt, { bassDb: -12 + Math.sin(t * 13) * 6, highDb: -30, levelDb: -14, onset: false });
      if (st.dropHit) drops++;
    }
    expect(drops).toBe(0);
  });
});

describe('BandNormalizer', () => {
  it('maps the same pattern to the same range at different levels', () => {
    const run = (offset: number) => {
      const n = new BandNormalizer();
      let peak = 0;
      for (let i = 0; i < 600; i++) {
        const v = n.update((i % 30 < 3 ? -10 : -40) + offset, 1 / 60);
        if (i > 400) peak = Math.max(peak, v);
      }
      return peak;
    };
    expect(Math.abs(run(0) - run(-30))).toBeLessThan(0.05);
    expect(run(0)).toBeGreaterThan(0.8);
  });
});

describe('OnsetDetector', () => {
  it('picks periodic spikes and respects refractory', () => {
    const o = new OnsetDetector(40, 1.5, 0.1);
    let hits = 0;
    for (let i = 0; i < 600; i++) {
      const flux = i % 30 === 0 || i % 30 === 1 ? 1 : 0.05;
      if (o.update(flux, i / 60) > 0) hits++;
    }
    expect(hits).toBeGreaterThanOrEqual(18);
    expect(hits).toBeLessThanOrEqual(20);
  });
});
