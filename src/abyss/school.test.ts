import { describe, expect, it } from 'vitest';
import { ABYSS, axisX, axisY, floorY, Swim } from './swim';
import { Schools } from './school';

const calm = { level: 0.3, bass: 0.2, kick: 0, buildup: 0, drop: 0 };

function run(weird: number, fn: (s: Schools, d: { x: number; y: number; z: number }) => void, seconds = 60) {
  const sw = new Swim();
  const sc = new Schools(7);
  let t = 0;
  for (let i = 0; i < seconds * 60; i++) {
    const dt = i % 7 === 6 ? 0.5 : 1 / 60;
    t += dt;
    sw.update(calm, dt);
    const d = { x: axisX(sw.s), y: axisY(sw.s), z: sw.s };
    sc.update(t, dt, d, weird);
    fn(sc, d);
  }
}

describe('Schools', () => {
  it('never touches the diver', () => {
    let minGap = Infinity;
    run(1, (sc, d) => {
      for (let i = 0; i < sc.active; i++) {
        const f = sc.fish[i];
        minGap = Math.min(minGap, Math.hypot(f.x - d.x, f.y - d.y, f.z - d.z));
      }
    });
    expect(minGap).toBeGreaterThanOrEqual(ABYSS.minFishGap - 1e-6);
  }, 60000);

  it('stays in the trench', () => {
    let worstX = -Infinity, worstLo = -Infinity, worstHi = -Infinity;
    run(1, (sc) => {
      for (let i = 0; i < sc.active; i++) {
        const f = sc.fish[i];
        worstX = Math.max(worstX, Math.abs(f.x - axisX(f.z)) - (ABYSS.halfWidth - 0.5));
        worstLo = Math.max(worstLo, floorY(f.x, f.z) + 0.3 - f.y);
        worstHi = Math.max(worstHi, f.y - 7);
      }
    });
    expect(worstX).toBeLessThan(0);
    expect(worstLo).toBeLessThan(0);
    expect(worstHi).toBeLessThan(0);
  }, 60000);

  it('schools come at the diver', () => {
    const seenFront = [false, false, false];
    const passed = [false, false, false];
    run(0, (sc, d) => {
      for (let k = 0; k < 3; k++) {
        const r = sc.centerZ(k) - d.z;
        if (r > 10) seenFront[k] = true;
        else if (r < -5 && seenFront[k]) passed[k] = true;
      }
    });
    expect(passed).toEqual([true, true, true]);
  });

  it('newly activated fish start at their school, not streaking', () => {
    const sc = new Schools(3);
    const d = { x: 0, y: 1.8, z: 0 };
    let t = 0;
    for (let i = 0; i < 1800; i++) sc.update((t += 1 / 60), 1 / 60, d, 0);
    sc.update((t += 1 / 60), 1 / 60, d, 1);
    expect(sc.active).toBe(360);
    let far = 0, gap = Infinity;
    for (let i = 200; i < 360; i++) {
      const f = sc.fish[i];
      far = Math.max(far, Math.hypot(f.x - axisX(sc.centerZ(f.school)), f.z - sc.centerZ(f.school)));
      gap = Math.min(gap, Math.hypot(f.x - d.x, f.y - d.y, f.z - d.z));
    }
    expect(far).toBeLessThan(6);
    expect(gap).toBeGreaterThanOrEqual(ABYSS.minFishGap - 1e-6);
  });

  it('weird thickens schools', () => {
    const a = new Schools(1);
    a.update(0, 0.016, { x: 0, y: 1.8, z: 0 }, 0);
    expect(a.active).toBe(200);
    a.update(0.016, 0.016, { x: 0, y: 1.8, z: 0 }, 1);
    expect(a.active).toBe(360);
    expect(a.fish).toHaveLength(360);
  });
});
