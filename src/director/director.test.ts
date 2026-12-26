import { describe, expect, it } from 'vitest';
import type { AudioFeatures } from '../audio/audioEngine';
import type { MusicState } from '../audio/drop';
import { Director } from './director';
import { SCENES } from './scenes';

const SILHOUETTE = 2, FLUX = 0;

function audio(state: MusicState, dropHit = false): AudioFeatures {
  return { bpm: 120, level: 0.3, state, dropHit, barHit: false } as AudioFeatures;
}

/** run the director for `secs` at 60 fps; returns the end time */
function run(d: Director, t0: number, secs: number, state: MusicState, cameraOn: boolean) {
  let t = t0;
  for (let i = 0; i < secs * 60; i++) d.update((t += 1 / 60), 1 / 60, audio(state), cameraOn);
  return t;
}

function locked(scene: number) {
  const d = new Director();
  d.select(scene, 0, 120);
  d.locked = true;
  return d;
}

describe('Director living transitions', () => {
  const TERRAIN = 5;
  const step = (d: Director, t: number, dropHit = false) => d.update(t, 1 / 60, audio('calm', dropHit), false);

  it('select starts a 2-beat living transition, start flag on the first frame only', () => {
    const d = new Director();
    step(d, 0);
    d.select(TERRAIN, 0, 120);
    step(d, 1 / 60);
    expect(d.living?.start).toBe(true);
    step(d, 2 / 60);
    expect(d.living?.start).toBe(false);
    step(d, 0.5);
    expect(d.living?.p).toBeCloseTo(0.5, 1);
    step(d, 1.1);
    expect(d.living).toBeNull();
  });

  it('layers switch at once, the rest glides', () => {
    const d = new Director();
    step(d, 0);
    const fb0 = d.params.feedback;
    d.select(TERRAIN, 0, 120);
    step(d, 1 / 60);
    expect(d.params.terrain).toBe(1);
    step(d, 0.5);
    const fb1 = 0.76;
    expect(d.params.feedback).toBeLessThan(Math.max(fb0, fb1) - 0.01);
    expect(d.params.feedback).toBeGreaterThan(Math.min(fb0, fb1) + 0.01);
  });

  it('living does not jump the camera', () => {
    const d = new Director();
    step(d, 0);
    step(d, 1); // let the constructor's cut flash decay
    d.select(TERRAIN, 1, 120);
    step(d, 1 + 1 / 60);
    expect(d.cut).toBe(0);
  });

  it('a drop cuts a running transition', () => {
    const d = new Director();
    step(d, 0);
    d.select(TERRAIN, 0, 120);
    step(d, 0.3);
    expect(d.living).not.toBeNull();
    step(d, 0.32, true);
    expect(d.living).toBeNull();
    expect(d.cut).toBe(1);
  });
});

describe('Director fossil', () => {
  it('on in silhouette with camera', () => {
    const d = locked(SILHOUETTE);
    run(d, 0, 4, 'calm', true);
    expect(d.params.fossil).toBeGreaterThan(0.9);
  });

  it('off without camera', () => {
    const d = locked(SILHOUETTE);
    run(d, 0, 4, 'calm', false);
    expect(d.params.fossil).toBeLessThan(0.05);
  });

  it('drop keeps it 0.8 s for the shatter, then hides it', () => {
    const d = locked(SILHOUETTE);
    let t = run(d, 0, 4, 'calm', true);
    d.update((t += 1 / 60), 1 / 60, audio('drop', true), true);
    t = run(d, t, 0.3, 'drop', true);
    expect(d.params.fossil).toBeGreaterThan(0.9);
    run(d, t, 3, 'drop', true);
    expect(d.params.fossil).toBeLessThan(0.05);
  });

  it('extra fossil shows in calm with camera but not during a build', () => {
    const d = locked(FLUX);
    d.fossilExtra = 1;
    run(d, 0, 4, 'calm', true);
    expect(d.params.fossil).toBeGreaterThan(0.9);
    run(d, 4, 4, 'build', true);
    expect(d.params.fossil).toBeLessThan(0.05);
  });

  it('flux without the extra roll stays off', () => {
    const d = locked(FLUX);
    d.fossilExtra = 0;
    run(d, 0, 4, 'calm', true);
    expect(d.params.fossil).toBeLessThan(0.05);
  });
});

describe('WEAVE scene', () => {
  it('WEAVE is a scene and select() brings it in with a living transition', () => {
    const d = new Director();
    d.select(SCENES.findIndex((s) => s.id === 'weave'), 0, 120);
    expect(d.current.id).toBe('weave');
    d.update(1 / 60, 1 / 60, audio('calm'), false);
    expect(d.living).not.toBeNull();
    expect(d.params.weave).toBe(1); // layer params jump at a living transition
    expect(d.params.particles).toBe(0);
  });
});

describe('ABYSS scene', () => {
  it('select() brings ABYSS in and CHASE out', () => {
    const d = new Director();
    d.select(SCENES.findIndex((s) => s.id === 'abyss'), 0, 120);
    expect(d.current.id).toBe('abyss');
    run(d, 0, 3, 'calm', false);
    expect(d.params.abyss).toBe(1);
    expect(d.params.chase).toBe(0);
    expect(d.params.particles).toBe(0);
  });
});

describe('scenes with their own drop', () => {
  const at = (id: string) => SCENES.findIndex((s) => s.id === id);
  it('keeps the scene and its picture clean through the drop, then moves on', () => {
    for (let n = 0; n < 40; n++) {
      const d = new Director();
      d.select(at('groove'), 0, 120);
      d.update(10, 1 / 60, audio('drop', true), false);
      expect(d.current.id).toBe('groove');
      expect(d.autoAscii || d.autoDither).toBe(false);
      for (let b = 1; b <= 8; b++) d.update(10 + b * 2, 1 / 60, { ...audio('drop'), barHit: true }, false);
      expect(d.current.id).not.toBe('groove');
    }
  });
  it('plays that drop once per visit: the next one cuts, a double hit does not', () => {
    const d = new Director();
    d.select(at('groove'), 0, 120);
    d.update(10, 1 / 60, audio('drop', true), false);
    d.update(12, 1 / 60, audio('drop', true), false);
    expect(d.current.id).toBe('groove');
    d.update(30, 1 / 60, audio('drop', true), false);
    expect(d.current.id).not.toBe('groove');
  });
  it('still cuts away from ordinary scenes', () => {
    const d = new Director();
    d.select(at('terrain'), 0, 120);
    d.update(10, 1 / 60, audio('drop', true), false);
    expect(d.current.id).not.toBe('terrain');
  });
});
