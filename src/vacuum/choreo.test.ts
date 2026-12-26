import { describe, expect, it } from 'vitest';
import { Choreo, MICE, ROOM, type ChoreoInput, type Mouse } from './choreo';

const input = (o: Partial<ChoreoInput> = {}): ChoreoInput => ({ dt: 1 / 60, level: 0.5, bass: 0.4, kick: 0, drop: 0, state: 'calm', bpm: 128, ...o });
const run = (c: Choreo, sec: number, f: (t: number) => Partial<ChoreoInput> = () => ({})) => {
  for (let t = 0; t < sec; t += 1 / 60) c.update(input(f(t)));
};
const inside = (m: Mouse) => Math.abs(m.x) <= ROOM.half && Math.abs(m.z) <= ROOM.half;
const finite = (c: Choreo) =>
  [c.cat.x, c.cat.z, c.cat.heading, c.cat.stride, c.suck, c.dropT, ...c.vac.grip, ...c.vac.bin, ...c.vac.nozzle, ...c.vac.right].every(Number.isFinite) &&
  c.mice.every((m) => [m.x, m.y, m.z, m.heading, m.t, m.stretch, m.sx, m.sz].every(Number.isFinite));
const toNozzle = (c: Choreo, m: Mouse) => Math.hypot(m.x - c.vac.nozzle[0], m.y - c.vac.nozzle[1], m.z - c.vac.nozzle[2]);

describe('Choreo', () => {
  it('cat and every mouse stay inside the room', () => {
    const c = new Choreo(1);
    run(c, 120, (t) => {
      expect(Math.abs(c.cat.x)).toBeLessThan(ROOM.half - 0.5);
      expect(Math.abs(c.cat.z)).toBeLessThan(ROOM.half - 0.5);
      expect(c.mice.every(inside)).toBe(true);
      return { level: 0.5 + 0.5 * Math.sin(t), bass: 0.5 + 0.5 * Math.sin(t * 1.7) };
    });
  });

  it('mice cycle flee -> sucked -> binned -> spawn -> flee', () => {
    const c = new Choreo(2);
    const seen = new Set<string>();
    const last = c.mice.map((m) => m.state as string);
    const transitions = new Set<string>();
    run(c, 90, () => {
      expect(c.mice.length).toBe(MICE);
      c.mice.forEach((m, i) => {
        seen.add(m.state);
        if (m.state !== last[i]) transitions.add(`${last[i]}>${m.state}`);
        last[i] = m.state;
      });
      return {};
    });
    expect(c.caught).toBeGreaterThanOrEqual(3);
    expect([...seen].sort()).toEqual(['binned', 'flee', 'spawn', 'sucked']);
    expect([...transitions].sort()).toEqual(['binned>spawn', 'flee>sucked', 'spawn>flee', 'sucked>binned']);
  });

  it('a sucked mouse closes on the nozzle every frame', () => {
    const c = new Choreo(4);
    let idx = -1;
    for (let f = 0; f < 60 * 60 && idx < 0; f++) {
      c.update(input());
      idx = c.mice.findIndex((m) => m.state === 'sucked');
    }
    expect(idx).toBeGreaterThanOrEqual(0);
    const m = c.mice[idx];
    let prev = toNozzle(c, m), maxStretch = m.stretch, frames = 0;
    while (m.state === 'sucked') {
      maxStretch = Math.max(maxStretch, m.stretch);
      c.update(input());
      if (m.state !== 'sucked') break;
      const d = toNozzle(c, m);
      expect(d).toBeLessThanOrEqual(prev + 0.02);
      prev = d;
      frames++;
    }
    expect(m.state).toBe('binned');
    expect(frames).toBeGreaterThan(20);
    expect(maxStretch).toBeGreaterThanOrEqual(3.4);
  });

  it('drop sucks a crowd', () => {
    const c = new Choreo(5);
    run(c, 20);
    const calmR = c.suckRadius();
    const before = c.caught;
    c.update(input({ drop: 1, state: 'drop' }));
    expect(c.dropT).toBeGreaterThan(0);
    for (let t = 0; t < 2; t += 1 / 60) {
      if (c.dropT > 0) expect(c.suckRadius()).toBeGreaterThanOrEqual(3 * calmR - 1e-9);
      c.update(input());
    }
    expect(c.caught - before).toBeGreaterThanOrEqual(4);
  });

  it('survives dt spikes', () => {
    const c = new Choreo(6);
    let k = 0;
    run(c, 60, () => {
      expect(finite(c)).toBe(true);
      expect(c.mice.every(inside)).toBe(true);
      expect(Math.abs(c.cat.x)).toBeLessThan(ROOM.half - 0.5);
      expect(Math.abs(c.cat.z)).toBeLessThan(ROOM.half - 0.5);
      return { dt: k++ % 2 ? 1 / 60 : 0.5 };
    });
  });

  it('shrugs off a NaN frame', () => {
    const c = new Choreo(8);
    c.update(input({ dt: NaN, level: NaN }));
    run(c, 10, () => {
      expect(finite(c)).toBe(true);
      return {};
    });
    expect(finite(c)).toBe(true);
  });

  it('keeps moving in silence', () => {
    const c = new Choreo(7);
    let dist = 0, px = c.cat.x, pz = c.cat.z;
    run(c, 60, () => {
      dist += Math.hypot(c.cat.x - px, c.cat.z - pz);
      px = c.cat.x;
      pz = c.cat.z;
      return { level: 0, bass: 0, bpm: 0 };
    });
    expect(dist).toBeGreaterThan(10);
    expect(c.caught).toBeGreaterThanOrEqual(1);
    expect(finite(c)).toBe(true);
  });

  it('is deterministic per seed', () => {
    const a = new Choreo(3), b = new Choreo(3);
    run(a, 30);
    run(b, 30);
    expect(a.mice.map((m) => [m.x, m.y, m.z, m.state])).toEqual(b.mice.map((m) => [m.x, m.y, m.z, m.state]));
  });
});
