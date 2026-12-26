import { describe, expect, it } from 'vitest';
import * as THREE from 'three';
import type { AudioFeatures } from '../../audio/audioEngine';
import { Chase, type ChaseCam } from './chase';
import { CITY, OBSTACLE, type Avoider, type Route } from '../../chase/route';

const audio = (o: Partial<AudioFeatures> = {}) =>
  ({ state: 'calm', level: 0.5, drop: 0, buildup: 0, bpm: 128, kick: 0, bass: 0.4, high: 0.2, dropHit: false, barHit: false, barIndex: 0, snare: 0, snareHit: false, kickHit: false, beatHit: false, beatIndex: 0, ...o }) as AudioFeatures;

/** fraction of frames the runner's chest is inside the frame, holding one camera angle */
function framed(cam: ChaseCam, seconds: number, a = audio()) {
  const c = new Chase(3);
  const fg = new THREE.Color(1, 1, 1), ac = new THREE.Color(1, 0, 0);
  c.nextCam(true, cam);
  let inFrame = 0, n = 0, pursuer = 0;
  for (let i = 0; i < seconds * 60; i++) {
    if (c.cam !== cam) c.nextCam(false, cam);
    c.update(a, 1 / 60, 16 / 9, fg, ac, 1);
    if (i < 60) continue; // settle
    const r = c.screen.runner, p = c.screen.pursuer;
    const inside = (v: THREE.Vector3) => v.z <= 1 && Math.abs(v.x - 0.5) < 0.5 && Math.abs(v.y - 0.5) < 0.5;
    n++;
    if (inside(r)) inFrame++;
    if (inside(p)) pursuer++;
  }
  return { runner: inFrame / n, pursuer: pursuer / n };
}

describe('Chase cameras', () => {
  for (const cam of ['CHASE', 'LOW', 'FRONT', 'SIDE', 'TOP'] as const) {
    it(`${cam} keeps the runner in frame through turns, lane changes and jumps`, () => {
      expect(framed(cam, 90).runner).toBeGreaterThan(0.97);
    });
  }

  it('CHASE, FRONT and TOP show the pursuer too', () => {
    // CHASE drops it at corners: the camera stays on the runner's street while the pursuer is still round the bend
    expect(framed('CHASE', 90).pursuer).toBeGreaterThan(0.65);
    expect(framed('FRONT', 90).pursuer).toBeGreaterThan(0.9);
    expect(framed('TOP', 90).pursuer).toBeGreaterThan(0.9);
  });

  it('holds the frame at drop speed', () => {
    for (const cam of ['CHASE', 'LOW', 'SIDE'] as const) expect(framed(cam, 60, audio({ state: 'drop', level: 1, drop: 1 })).runner).toBeGreaterThan(0.97);
  });

  it('neither figure hits an obstacle, on uneven frames with kick-boosted jumps; the gap follows the music', () => {
    const gaps: Record<string, number> = {};
    for (const state of ['calm', 'build', 'drop'] as const) {
      const c = new Chase(5);
      const inner = c as unknown as { route: Route; kid: Avoider; cop: Avoider; s: number; sP: number };
      const fg = new THREE.Color(1, 1, 1);
      let hits = 0, passed = 0, t = 0, lastBeat = -1;
      for (let i = 0; i < 60 * 60; i++) {
        const dt = i % 7 === 0 ? 0.045 : 1 / 60;
        t += dt;
        const beat = Math.floor((t * 128) / 60), hit = beat !== lastBeat;
        lastBeat = beat;
        const a = audio({
          state, level: 0.6 + 0.4 * Math.sin(t), drop: state === 'drop' ? 0.5 : 0, buildup: state === 'build' ? 1 : 0,
          kick: (t * 128 / 60) % 1 < 0.1 ? 1 : 0, kickHit: hit, beatHit: hit, beatIndex: beat, snareHit: hit && beat % 2 === 1, snare: hit && beat % 2 === 1 ? 1 : 0,
          barHit: hit && beat % 4 === 0, barIndex: Math.floor(beat / 4),
        });
        const s0 = inner.s, p0 = inner.sP;
        c.update(a, dt, 16 / 9, fg, fg, 1);
        for (const o of inner.route.obstacles)
          for (const [from, to, fig] of [[s0, inner.s, inner.kid], [p0, inner.sP, inner.cop]] as const) {
            if (!(o.s > from && o.s <= to)) continue;
            passed++;
            const inLane = Math.abs(fig.lat - o.lane * CITY.lane) < OBSTACLE.halfWidth + 0.4;
            if (inLane && !(o.kind === 'low' && fig.y > OBSTACLE.lowHeight)) hits++;
          }
      }
      expect(passed).toBeGreaterThan(50);
      expect(hits).toBe(0);
      gaps[state] = c.gap;
    }
    expect(gaps.build).toBeLessThan(gaps.calm);
    expect(gaps.drop).toBeGreaterThan(gaps.calm);
  });

  it('rebuilds the whole city around the runner as it crosses blocks, nothing cut off by the instance cap', () => {
    const c = new Chase(4);
    const inner = c as unknown as { city: THREE.InstancedMesh; cyl: THREE.InstancedMesh };
    const fg = new THREE.Color(1, 1, 1);
    const counts: number[] = [];
    let last = -1;
    for (let i = 0; i < 60 * 30; i++) {
      c.update(audio(), 1 / 60, 16 / 9, fg, fg, 1);
      if (inner.city.count !== last) counts.push((last = inner.city.count));
      expect(inner.cyl.count).toBeLessThan((inner.cyl.instanceMatrix.array.length / 16));
    }
    expect(counts.length).toBeGreaterThan(1);
    const cap = inner.city.instanceMatrix.array.length / 16;
    for (const n of counts) {
      expect(n).toBeGreaterThan(6000);
      expect(n).toBeLessThan(cap);
    }
  });

  it('music drives it: kicks pop obstacles up in the runner lane, the runner hops, junctions turn both ways', () => {
    const c = new Chase(6);
    const inner = c as unknown as { route: Route; kid: Avoider; s: number };
    const fg = new THREE.Color(1, 1, 1);
    let t = 0, lastBeat = -1, popped = 0, hops = 0, wasAir = false;
    const seen = new Set<number>();
    for (let i = 0; i < 60 * 90; i++) {
      t += 1 / 60;
      const beat = Math.floor((t * 128) / 60), hit = beat !== lastBeat;
      lastBeat = beat;
      c.update(audio({ state: 'drop', level: 0.9, kickHit: hit, beatHit: hit, beatIndex: beat, kick: hit ? 1 : 0 }), 1 / 60, 16 / 9, fg, fg, 1);
      for (const o of inner.route.obstacles)
        if (!seen.has(o.id)) {
          seen.add(o.id);
          if (o.s - inner.s < 40 && o.s - inner.s > 10) popped++; // spawned close ahead, not laid with the route
        }
      if (inner.kid.airborne && !wasAir) hops++;
      wasAir = inner.kid.airborne;
    }
    const turns = inner.route.turns();
    expect(popped).toBeGreaterThan(30);
    expect(hops).toBeGreaterThan(40);
    expect(turns.includes(1) && turns.includes(-1)).toBe(true);
  });
});
