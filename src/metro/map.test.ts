import { describe, expect, it } from 'vitest';
import { GATES, STEP, along, buildMetro } from './map';

const { lines, stations } = buildMetro();
describe('metro map', () => {
  it('lines are smooth, and only the ring is closed', () => {
    for (const l of lines) for (let i = 1; i < l.n; i++) {
      expect(l.dir[i * 2] * l.dir[i * 2 - 2] + l.dir[i * 2 + 1] * l.dir[i * 2 - 1]).toBeGreaterThan(0.93);
      expect(Math.abs(l.pos[i * 3 + 1] - l.pos[i * 3 - 2])).toBeLessThan(STEP * 2);
    }
    const a = along(lines[0], 0.01, 1), b = along(lines[0], lines[0].len - 0.01, 1);
    expect(Math.hypot(a.x - b.x, a.y - b.y, a.z - b.z)).toBeLessThan(0.1);
    expect(Math.cos(a.roll - b.roll)).toBeGreaterThan(0.99);
  });
  it('nothing crosses the ride, and it stays above the paper', () => {
    const r = lines[0];
    let near = Infinity; // one expect at the end: one per pair of points timed out on a busy machine
    for (let i = 0; i < r.n; i++) {
      expect(r.pos[i * 3 + 1]).toBeGreaterThan(0.8);
      for (const l of lines.slice(1)) for (let j = 0; j < l.n; j++) near = Math.min(near, Math.hypot(r.pos[i * 3] - l.pos[j * 3], r.pos[i * 3 + 1] - l.pos[j * 3 + 1], r.pos[i * 3 + 2] - l.pos[j * 3 + 2]));
    }
    expect(near).toBeGreaterThan(0.95);
  });
  it('every gate has a name, and most names have a place', () => {
    expect(stations.filter((s) => s.line === 0 && s.name).length).toBe(GATES);
    expect(stations[0].name).toBe('DROP');
    expect(stations.filter((s) => s.label).length).toBeGreaterThan(30);
  });
});
