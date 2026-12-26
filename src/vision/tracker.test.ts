import { describe, expect, it } from 'vitest';
import { Tracker } from './tracker';

describe('Tracker', () => {
  it('keeps the same id for a moving box and drops it after it disappears', () => {
    const tr = new Tracker();
    let id = -1;
    for (let i = 0; i < 30; i++) {
      const tracks = tr.update([{ label: 'person', score: 0.9, x: 0.1 + i * 0.005, y: 0.2, w: 0.2, h: 0.5 }], i / 30, 1 / 30);
      expect(tracks.length).toBe(1);
      if (id < 0) id = tracks[0].id;
      expect(tracks[0].id).toBe(id);
    }
    expect(tr.tracks[0].vx).toBeGreaterThan(0.05);
    let t = 1;
    for (let i = 0; i < 30; i++) tr.update([], (t += 1 / 30), 1 / 30);
    expect(tr.tracks.length).toBe(0);
  });

  it('separates two people', () => {
    const tr = new Tracker();
    const a = { label: 'person', score: 0.9, x: 0.1, y: 0.2, w: 0.2, h: 0.5 };
    const b = { label: 'person', score: 0.8, x: 0.6, y: 0.2, w: 0.2, h: 0.5 };
    tr.update([a, b], 0, 1 / 30);
    const ids = tr.update([b, a], 1 / 30, 1 / 30).map((t) => t.id);
    expect(new Set(ids).size).toBe(2);
    expect(tr.tracks.length).toBe(2);
  });
});
