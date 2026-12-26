import { describe, expect, it } from 'vitest';
import * as THREE from 'three';
import type { AudioFeatures } from '../../audio/audioEngine';
import { BODY } from '../../weave/spider';
import { WEB, type Web } from '../../weave/web';
import { Weave, WEAVE, WEAVE_CAMS, type WeaveCam } from './weave';

const audio = (o: Partial<AudioFeatures> = {}) =>
  ({ state: 'calm', level: 0.5, drop: 0, buildup: 0, bpm: 120, kick: 0, bass: 0.4, high: 0.2, kickHit: false, dropHit: false, barHit: false, barIndex: 0, ...o }) as AudioFeatures;

const fg = new THREE.Color(1, 1, 1), ac = new THREE.Color(1, 0, 0), ac2 = new THREE.Color(1, 0.5, 0);

interface Inner {
  web: Web;
  work: number;
  time: number;
  webMatrix: THREE.Matrix4;
  normal: THREE.Vector3;
  rig: { body: { thorax: THREE.Vector3; head: THREE.Vector3; fwd: THREE.Vector3 } };
  pose: { rear?: number; lift?: number[] };
  camPos: THREE.Vector3;
  slots: ({ web: Web } | null)[];
  setae: THREE.InstancedMesh;
  legs: THREE.InstancedMesh;
  dew: THREE.Mesh;
  plucks: { pos: THREE.Vector3; t0: number; amp: number }[];
  threads: THREE.Mesh;
  uniforms: Record<string, { value: unknown }>;
}
const inner = (w: Weave) => w as unknown as Inner;

const finite = (arr: ArrayLike<number>) => {
  for (let i = 0; i < arr.length; i++) if (!Number.isFinite(arr[i])) return false;
  return true;
};
function buffersFinite(w: Weave) {
  const g = inner(w).threads.geometry as THREE.InstancedBufferGeometry;
  const meshes = w.scene.children.filter((c): c is THREE.InstancedMesh => (c as THREE.InstancedMesh).isInstancedMesh);
  return finite(g.getAttribute('aA').array) && finite(g.getAttribute('aB').array) && meshes.every((m) => finite(m.instanceMatrix.array));
}
const inFrame = (v: THREE.Vector3) => v.z <= 1 && Math.abs(v.x - 0.5) < 0.5 && Math.abs(v.y - 0.5) < 0.5;

describe('Weave layer', () => {
  it('first web starts at the capture spiral', () => {
    const w = new Weave(3);
    const i = inner(w);
    expect(w.progress).toBeGreaterThanOrEqual(i.web.stage.spiral / i.web.total - 1e-9);
    expect(w.phase).toBe('build');
  });

  it('runs 240 s on uneven frames: build → hold → decay → build, new seed', () => {
    const w = new Weave(5);
    const seed0 = w.webSeed;
    const seen: string[] = [];
    let t = 0;
    for (let f = 0; f < 240 * 60; f++) {
      const dt = f % 7 === 0 ? 0.045 : 1 / 60;
      const beat = Math.floor(t * 2);
      t += dt;
      w.update(audio({ level: 1, kickHit: Math.floor(t * 2) !== beat, kick: 1 }), dt, 16 / 9, fg, ac, ac2, 1);
      if (seen[seen.length - 1] !== w.phase) seen.push(w.phase);
      if (f % 600 === 0) expect(buffersFinite(w)).toBe(true);
    }
    expect(seen.slice(0, 4)).toEqual(['build', 'hold', 'decay', 'build']);
    expect(w.webSeed).toBeGreaterThan(seed0);
    expect(buffersFinite(w)).toBe(true);
  });

  it('spider stays on the web plane', () => {
    const w = new Weave(7);
    const i = inner(w);
    const origin = new THREE.Vector3();
    for (let f = 0; f < 60 * 60; f++) {
      w.update(audio(), 1 / 60, 16 / 9, fg, ac, ac2, 1);
      origin.setFromMatrixPosition(i.webMatrix);
      const h = i.rig.body.thorax.clone().sub(origin).dot(i.normal);
      expect(h).toBeGreaterThan(BODY.height - 0.05);
      expect(h).toBeLessThan(BODY.height + WEB.billow + 0.05);
    }
  });

  it('WIDE keeps the spider and hub in frame', () => {
    const w = new Weave(9);
    let n = 0, spider = 0, hub = 0;
    for (let f = 0; f < 90 * 60; f++) {
      if (w.cam !== 'WIDE') w.nextCam(false, 'WIDE'); // Task 6 cuts angle every 12 s: hold WIDE
      w.update(audio(), 1 / 60, 16 / 9, fg, ac, ac2, 1);
      if (f < 60) continue;
      n++;
      if (inFrame(w.screen.spider)) spider++;
      if (inFrame(w.screen.hub)) hub++;
    }
    expect(w.cam).toBe('WIDE');
    expect(spider / n).toBeGreaterThan(0.99);
    expect(hub / n).toBeGreaterThan(0.99);
  });

  it('kick plucks the web at the spider', () => {
    const w = new Weave(11);
    const i = inner(w);
    for (let f = 0; f < 30; f++) w.update(audio(), 1 / 60, 16 / 9, fg, ac, ac2, 1);
    w.update(audio({ kickHit: true, kick: 1 }), 1 / 60, 16 / 9, fg, ac, ac2, 1);
    const p = i.plucks.reduce((a, b) => (b.t0 > a.t0 ? b : a));
    expect(p.t0).toBeCloseTo(i.time, 9);
    expect(p.amp).toBeGreaterThan(0.05);
    expect(p.pos.distanceTo(i.rig.body.thorax)).toBeLessThan(0.5);
  });

  it('survives bpm 0 and 2 s frame spikes', () => {
    const w = new Weave(13);
    const w0 = inner(w).work;
    for (let f = 0; f < 600; f++) w.update(audio({ bpm: 0 }), f % 30 === 0 ? 2 : 1 / 60, 16 / 9, fg, ac, ac2, 1);
    expect(inner(w).work).toBeGreaterThan(w0);
    expect(Number.isFinite(inner(w).work)).toBe(true);
    expect(buffersFinite(w)).toBe(true);
  });

  it('decay resumes on the layer clock after the scene was hidden', () => {
    const w = new Weave(15);
    const i = inner(w);
    i.work = i.web.total;
    let guard = 0;
    while (w.phase !== 'decay' && guard++ < 60 * 60) w.update(audio(), 1 / 60, 16 / 9, fg, ac, ac2, 1);
    expect(w.phase).toBe('decay');
    const fall = (i.uniforms.uFall.value as number[])[1];
    // hidden: no updates for a long while, then one frame
    w.update(audio(), 1 / 60, 16 / 9, fg, ac, ac2, 1);
    expect((i.uniforms.uFall.value as number[])[1] - fall).toBeLessThanOrEqual(0.05);
    expect((i.uniforms.uFall.value as number[])[1]).toBeGreaterThan(fall);
  });
});

/** fraction of frames the spider's chest (and the hub) are inside the frame, holding one camera angle */
function framed(cam: WeaveCam, seconds: number, aspect = 16 / 9, a = audio(), onFrame?: (w: Weave) => void) {
  const w = new Weave(3);
  w.nextCam(true, cam);
  let n = 0, spider = 0, hub = 0;
  for (let i = 0; i < seconds * 60; i++) {
    if (w.cam !== cam) w.nextCam(false, cam);
    w.update(a, 1 / 60, aspect, fg, ac, ac2, 1);
    if (i < 60) continue; // settle
    n++;
    if (inFrame(w.screen.spider)) spider++;
    if (inFrame(w.screen.hub)) hub++;
    onFrame?.(w);
  }
  return { spider: spider / n, hub: hub / n };
}

describe('Weave cameras', () => {
  for (const cam of WEAVE_CAMS) it(`${cam} keeps the spider in frame`, () => {
    expect(framed(cam, 60).spider).toBeGreaterThan(0.97);
  });

  it('EYES looks the spider in the face', () => {
    let n = 0, ok = 0;
    framed('EYES', 60, 16 / 9, audio(), (w) => {
      const i = inner(w), d = i.camPos.clone().sub(i.rig.body.head).normalize();
      n++;
      if (i.rig.body.fwd.dot(d) > 0.5) ok++;
    });
    expect(ok / n).toBeGreaterThan(0.95);
  });

  it('WIDE frames hub and spider at 9:16', () => {
    const r = framed('WIDE', 60, 9 / 16);
    expect(r.spider).toBeGreaterThan(0.97);
    expect(r.hub).toBeGreaterThan(0.97);
  });

  it('drop hit cuts to EYES', () => {
    const w = new Weave(3);
    for (let f = 0; f < 30; f++) w.update(audio(), 1 / 60, 16 / 9, fg, ac, ac2, 1);
    w.update(audio({ dropHit: true, state: 'drop', drop: 1 }), 1 / 60, 16 / 9, fg, ac, ac2, 1);
    expect(w.cam).toBe('EYES');
  });

  it('changes angle every 2 bars', () => {
    const w = new Weave(3);
    let changes = 0, last = w.cam;
    for (let f = 0; f < 16 * 2 * 60; f++) {
      // 120 BPM: a bar is 2 s; bars 0, 2, 4 … fire on their downbeat
      const bar = Math.floor(f / 120), hit = f % 120 === 0;
      w.update(audio({ barHit: hit, barIndex: bar }), 1 / 60, 16 / 9, fg, ac, ac2, 1);
      if (w.cam !== last) changes++;
      last = w.cam;
    }
    expect(changes).toBeGreaterThanOrEqual(5);
  });
});


describe('Weave details', () => {
  it('three ghost webs, dim and fully built', () => {
    const w = new Weave(3);
    const i = inner(w);
    w.update(audio(), 1 / 60, 16 / 9, fg, ac, ac2, 1);
    expect(w.ghostCount).toBe(3);
    for (let g = 0; g < 3; g++) {
      expect((i.uniforms.uAlpha.value as number[])[2 + g]).toBeLessThanOrEqual(0.4);
      expect((i.uniforms.uWork.value as number[])[2 + g]).toBeGreaterThanOrEqual(i.slots[2 + g]!.web.total);
    }
  });

  it('3 dew drops per spiral thread, within the cap', () => {
    const w = new Weave(3);
    const i = inner(w);
    const spiral = () => i.slots.slice(0, 5).reduce((n, s) => n + (s ? s.web.threads.filter((t) => t.kind === 'spiral').length : 0), 0);
    expect(w.dewCount).toBe(3 * spiral());
    // through a full cycle (second slot occupied by the falling web) too
    for (let f = 0; f < 90 * 60; f++) {
      i.work = f === 0 ? i.web.total : i.work;
      w.update(audio({ level: 1 }), 1 / 60, 16 / 9, fg, ac, ac2, 1);
      expect(w.dewCount).toBe(3 * spiral());
      expect(w.dewCount).toBeLessThanOrEqual(WEAVE.dewCap);
    }
  });

  it('setae follow the legs', () => {
    const w = new Weave(3);
    const i = inner(w);
    const a = new THREE.Vector3(), b = new THREE.Vector3(), r = new THREE.Vector3(), m = new THREE.Matrix4(), ab = new THREE.Vector3(), line = new THREE.Line3();
    for (let f = 0; f < 600; f++) {
      w.update(audio({ level: 1 }), 1 / 60, 16 / 9, fg, ac, ac2, 1);
      if (f % 50 !== 0) continue;
      for (let h = 0; h < 24 * 12; h++) {
        i.legs.getMatrixAt(Math.floor(h / 12), m);
        a.setFromMatrixPosition(m);
        b.set(m.elements[4], m.elements[5], m.elements[6]).add(a); // local y axis carries the length
        i.setae.getMatrixAt(h, m);
        r.setFromMatrixPosition(m);
        line.set(a, b).closestPointToPoint(r, true, ab);
        expect(ab.distanceTo(r)).toBeLessThan(0.06);
      }
    }
  });

  it('details keep buffers NaN-free over 60 s', () => {
    const w = new Weave(3);
    const i = inner(w);
    const D = (i.dew.geometry as THREE.InstancedBufferGeometry);
    for (let f = 0; f < 60 * 60; f++) {
      w.update(audio({ level: 1, kickHit: f % 30 === 0, kick: 1 }), f % 11 === 0 ? 0.05 : 1 / 60, 16 / 9, fg, ac, ac2, 1);
      if (f % 300 === 0) {
        expect(buffersFinite(w)).toBe(true);
        for (const n of ['aA', 'aB', 'aW', 'aR', 'aT']) expect(finite(D.getAttribute(n).array)).toBe(true);
        expect(finite(i.setae.instanceMatrix.array)).toBe(true);
      }
    }
  });
});


describe('Weave fear behaviours', () => {
  const step = (w: Weave, a: AudioFeatures, n: number, each?: () => void) => {
    for (let f = 0; f < n; f++) {
      w.update(a, 1 / 60, 16 / 9, fg, ac, ac2, 1);
      each?.();
    }
  };

  it('build-up pulls the camera in', () => {
    const mean = (buildup: number) => {
      const w = new Weave(3), i = inner(w);
      w.nextCam(true, 'HERO');
      let sum = 0, n = 0;
      for (let f = 0; f < 20 * 60; f++) {
        if (w.cam !== 'HERO') w.nextCam(false, 'HERO');
        w.update(audio({ state: 'build', buildup }), 1 / 60, 16 / 9, fg, ac, ac2, 1);
        if (f >= 10 * 60) {
          sum += i.camPos.distanceTo(i.rig.body.thorax);
          n++;
        }
      }
      return sum / n;
    };
    expect(mean(1)).toBeLessThan(0.8 * mean(0));
  });

  it('breakdown freezes the weaving and rears up', () => {
    const w = new Weave(3), i = inner(w);
    step(w, audio(), 60);
    const work = i.work;
    step(w, audio({ state: 'breakdown' }), 120);
    step(w, audio({ state: 'breakdown' }), 60);
    expect(i.work).toBe(work);
    expect(i.rig.body.fwd.dot(i.normal)).toBeGreaterThan(0.5);
    step(w, audio(), 180);
    expect(i.work).toBeGreaterThan(work);
    expect(i.pose.rear).toBeLessThan(0.05);
  });

  it('drop lunges at the lens, then settles', () => {
    const w = new Weave(3), i = inner(w);
    w.nextCam(true, 'EYES');
    step(w, audio(), 180);
    const d = () => i.camPos.distanceTo(i.rig.body.thorax);
    const before = d();
    step(w, audio({ dropHit: true }), 1);
    step(w, audio(), 17);
    expect(d()).toBeLessThanOrEqual(0.6 * before);
    step(w, audio(), 180);
    expect(Math.abs(d() - before)).toBeLessThanOrEqual(0.1 * before);
    expect(w.lunge).toBe(0);
  });

  it('lunge works during hold and decay', () => {
    const w = new Weave(3), i = inner(w);
    i.work = i.web.total;
    let guard = 0;
    while (w.phase !== 'hold' && guard++ < 3600) step(w, audio(), 1);
    expect(w.phase).toBe('hold');
    for (const phase of ['hold', 'decay'] as const) {
      const seed = w.webSeed;
      step(w, audio({ dropHit: true }), 1);
      expect(w.lunge).toBeGreaterThan(0.9);
      expect(w.phase).toBe(phase);
      expect(w.webSeed).toBe(seed);
      guard = 0;
      while (w.phase !== 'decay' && phase === 'hold' && guard++ < 3600) step(w, audio(), 1);
    }
  });

  it('weaves faster in a drop than in calm', () => {
    const gain = (a: AudioFeatures) => {
      const w = new Weave(3), i = inner(w), w0 = i.work;
      step(w, a, 300);
      return i.work - w0;
    };
    expect(gain(audio({ state: 'drop', drop: 1 }))).toBeGreaterThan(1.3 * gain(audio()));
  });

  it('legs twitch during a build-up', () => {
    const w = new Weave(3), i = inner(w);
    let twitched = false;
    for (let f = 0; f < 16 * 120; f++) {
      w.update(audio({ state: 'build', buildup: 1, barHit: f % 120 === 0, barIndex: Math.floor(f / 120) }), 1 / 60, 16 / 9, fg, ac, ac2, 1);
      if (i.pose.lift?.some((l) => l > 0)) twitched = true;
    }
    expect(twitched).toBe(true);
  });
});
