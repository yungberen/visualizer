import { describe, expect, it } from 'vitest';
import * as THREE from 'three';
import type { AudioFeatures } from '../../audio/audioEngine';
import { Abyss, type AbyssCam } from './abyss';
import { ABYSS } from '../../abyss/swim';

const audio = (o: Partial<AudioFeatures> = {}) =>
  ({ state: 'calm', level: 0.5, drop: 0, buildup: 0, bpm: 128, kick: 0, bass: 0.4, high: 0.2, dropHit: false, barHit: false, barIndex: 0, snare: 0, snareHit: false, kickHit: false, beatHit: false, beatIndex: 0, ...o }) as AudioFeatures;

const fg = new THREE.Color(1, 1, 1), ac = new THREE.Color(1, 0, 0);
const step = (ab: Abyss, a = audio(), dt = 1 / 60) => ab.update(a, dt, 16 / 9, fg, ac, 1, false);
type Inner = { diverPos: THREE.Vector3; periodic: THREE.Group; floor: THREE.Mesh; rt: THREE.WebGLRenderTarget; ghost: { mesh: THREE.Group };
  ghostGlow: THREE.Mesh; glowU: { value: number }; ghostPower: { value: THREE.Vector3 }; fx: { u: Record<string, { value: number }> } };
const inner = (ab: Abyss) => ab as unknown as Inner;

/** camera-to-diver distance each angle aims for */
const DIST: Record<AbyssCam, number> = {
  FOLLOW: Math.hypot(0, 1.2, 3.6), SIDE: Math.hypot(3.2, 0.4, 0.6), FACE: Math.hypot(0, 0.25, 2.2), POV: Math.hypot(0, 0.12, 0.35), ABOVE: Math.hypot(0, 5.5, 0.5),
};

describe('Abyss', () => {
  for (const cam of ['FOLLOW', 'SIDE', 'FACE', 'ABOVE'] as const) {
    it(`${cam} keeps the diver in frame`, () => {
      const ab = new Abyss(3);
      ab.nextCam(true, cam);
      let inFrame = 0, n = 0;
      for (let i = 0; i < 90 * 60; i++) {
        if (ab.cam !== cam) ab.nextCam(false, cam);
        const t = i / 60;
        step(ab, audio({ level: 0.5 + 0.5 * Math.sin(t * 0.7), bass: 0.5 + 0.5 * Math.sin(t * 1.3), kick: (t * 2) % 1 < 0.1 ? 1 : 0 }));
        if (i < 60) continue;
        const d = ab.screen.diver;
        n++;
        if (d.z <= 1 && Math.abs(d.x - 0.5) < 0.5 && Math.abs(d.y - 0.5) < 0.5) inFrame++;
      }
      expect(inFrame / n).toBeGreaterThan(0.97);
    });
  }

  it('POV looks ahead', () => {
    const ab = new Abyss(3);
    ab.nextCam(true, 'POV');
    const dir = new THREE.Vector3();
    let worst = 1;
    for (let i = 0; i < 60 * 60; i++) {
      if (ab.cam !== 'POV') ab.nextCam(true, 'POV');
      step(ab);
      // the 12 s no-bar fallback may switch away inside the step: only POV frames count
      if (ab.cam === 'POV') worst = Math.min(worst, ab.camera.getWorldDirection(dir).z);
    }
    expect(worst).toBeGreaterThan(0.9);
  });

  it('switches every 2 bars, cuts to POV on drop', () => {
    const ab = new Abyss(5);
    const seen = new Set<AbyssCam>([ab.cam]);
    let bar = 0;
    for (let i = 0; i < 16 * 60; i++) {
      const hit = i > 0 && i % 120 === 0;
      if (hit) bar++;
      step(ab, audio({ barHit: hit, barIndex: bar }));
      seen.add(ab.cam);
    }
    expect(bar).toBe(7);
    step(ab, audio({ barHit: true, barIndex: 8 }));
    seen.add(ab.cam);
    expect(seen.size).toBeGreaterThanOrEqual(3);
    step(ab, audio({ dropHit: true, drop: 1, state: 'drop' }));
    expect(ab.cam).toBe('POV');
  });

  it('snaps after being hidden', () => {
    const ab = new Abyss(3);
    for (let i = 0; i < 5 * 60; i++) step(ab);
    ab.swim.s += 30;
    step(ab);
    expect(Math.abs(ab.camera.position.distanceTo(inner(ab).diverPos) - DIST[ab.cam])).toBeLessThan(0.5);
  });

  it('setSize reallocates', () => {
    const ab = new Abyss();
    ab.setSize(1920, 1080);
    expect(inner(ab).rt.width).toBe(1920);
    expect(inner(ab).rt.height).toBe(1080);
  });

  it('water clears on drop', () => {
    const ab = new Abyss(3);
    for (let i = 0; i < 3 * 60; i++) step(ab);
    expect(ab.water.uDensity.value).toBeCloseTo(ABYSS.fogCalm, 2);
    step(ab, audio({ dropHit: true, drop: 1, state: 'drop' }));
    let min = Infinity;
    for (let i = 0; i < 1.5 * 60; i++) {
      step(ab);
      min = Math.min(min, ab.water.uDensity.value);
    }
    expect(min).toBeLessThan(ABYSS.fogClear + 0.05);
    for (let i = 0; i < 6 * 60; i++) step(ab);
    expect(Math.abs(ab.water.uDensity.value - ABYSS.fogCalm)).toBeLessThan(0.05);
  });

  it('build-up thickens the water', () => {
    const ab = new Abyss(3);
    for (let i = 0; i < 6 * 60; i++) step(ab, audio({ state: 'build', buildup: 1 }));
    expect(ab.water.uDensity.value).toBeCloseTo(ABYSS.fogBuild, 1);
  });

  it('periodic shift is seamless', () => {
    const ab = new Abyss(3);
    const { periodic, floor } = inner(ab);
    const L = ABYSS.period, box = new THREE.Box3();
    let checks = 0;
    for (const s of [39.9, 40.1, 39.9, 79.95, 80.05, 0.05, -0.05]) {
      ab.swim.s = s;
      step(ab);
      const now = ab.swim.s;
      expect(periodic.position.z).toBe(Math.floor(now / L) * L);
      floor.updateWorldMatrix(true, false);
      box.setFromObject(floor);
      expect(box.min.z).toBeLessThanOrEqual(now - 40);
      expect(box.max.z).toBeGreaterThanOrEqual(now + 80);
      checks++;
    }
    expect(checks).toBe(7);
  });

  it('drop reveals the ghost in POV', () => {
    const ab = new Abyss(3);
    for (let i = 0; i < 3 * 60; i++) step(ab);
    step(ab, audio({ dropHit: true, drop: 1, state: 'drop' }));
    let drop = 1;
    for (let i = 0; i < 1.5 * 60; i++) step(ab, audio({ drop: (drop *= Math.exp(-1 / 60 / 1.2)), state: 'drop' }));
    expect(ab.cam).toBe('POV');
    const p = inner(ab).ghost.mesh.getWorldPosition(new THREE.Vector3()).project(ab.camera);
    expect(p.z).toBeLessThan(1);
    expect(Math.abs(p.x)).toBeLessThan(1);
    expect(Math.abs(p.y)).toBeLessThan(1);
    expect(ab.water.uDensity.value).toBeLessThanOrEqual(ABYSS.fogClear + 0.05);
  });

  for (const safe of [false, true]) {
    it(`drop flash respects safe (${safe})`, () => {
      const ab = new Abyss(3);
      const st = (a = audio()) => ab.update(a, 1 / 60, 16 / 9, fg, ac, 1, safe);
      for (let i = 0; i < 2 * 60; i++) st();
      const base = ab.water.uLampPower.value.x;
      st(audio({ dropHit: true, drop: 1, state: 'drop' }));
      let peak = ab.water.uLampPower.value.x;
      for (let i = 0; i < 60; i++) {
        st();
        peak = Math.max(peak, ab.water.uLampPower.value.x);
      }
      if (safe) {
        expect(peak / base).toBeLessThanOrEqual(1.3 + 1e-6);
        expect(peak / base).toBeGreaterThan(1.2);
      } else expect(peak / base).toBeCloseTo(1.8, 1);
      // gone after 0.4 s
      expect(ab.water.uLampPower.value.x / base).toBeCloseTo(1, 3);
    });
  }

  it('safe drop has no CA pulse', () => {
    const ab = new Abyss(3);
    const st = (a = audio()) => ab.update(a, 1 / 60, 16 / 9, fg, ac, 1, true);
    for (let i = 0; i < 60; i++) st();
    const ca = inner(ab).fx.u.uCA.value;
    st(audio({ dropHit: true, drop: 1, state: 'drop' }));
    expect(inner(ab).fx.u.uCA.value).toBeCloseTo(ca, 9);
  });

  it('ghost lights up while the water is clear, then goes dark', () => {
    const ab = new Abyss(3);
    for (let i = 0; i < 60; i++) step(ab);
    step(ab, audio({ dropHit: true, drop: 1, state: 'drop' }));
    for (let i = 0; i < 30; i++) step(ab);
    const n = inner(ab);
    expect(n.ghostGlow.visible).toBe(true);
    expect(n.glowU.value).toBeGreaterThan(0.3);
    expect(n.ghostPower.value.x).toBeGreaterThan(4 * ab.water.uLampPower.value.x);
    for (let i = 0; i < 3 * 60; i++) step(ab);
    expect(n.ghostGlow.visible).toBe(false);
  });

  it('eel fades out at its loop wrap', () => {
    const ab = new Abyss(3);
    const t = () => (ab as unknown as { time: number }).time % 14;
    let nearWrap = 0;
    for (let i = 0; i < 15 * 60; i++) {
      step(ab, audio({ state: 'build', buildup: 1 }));
      if (t() < 0.05 || t() > 13.95) {
        expect(ab.eelVis).toBeLessThan(0.01);
        nearWrap++;
      }
    }
    expect(nearWrap).toBeGreaterThan(0);
  });

  it('eel shows in the build-up only', () => {
    const ab = new Abyss(3);
    for (let i = 0; i < 2 * 60; i++) step(ab);
    expect(ab.eelVis).toBe(0);
    let max = 0;
    for (let i = 0; i < 14 * 60; i++) {
      step(ab, audio({ state: 'build', buildup: 1 }));
      max = Math.max(max, ab.eelVis);
    }
    expect(max).toBeGreaterThan(0.9);
  });
});
