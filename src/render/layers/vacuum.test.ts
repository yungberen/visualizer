import { describe, expect, it } from 'vitest';
import * as THREE from 'three';
import type { AudioFeatures } from '../../audio/audioEngine';
import { VAC_CAMS, Vacuum, type VacCam } from './vacuum';
import { MICE, ROOM } from '../../vacuum/choreo';
import { VACUUM_FRAG } from '../../vacuum/shaders';

const audio = (o: Partial<AudioFeatures> = {}) =>
  ({ state: 'calm', level: 0.5, drop: 0, buildup: 0, bpm: 128, kick: 0, bass: 0.4, high: 0.2, dropHit: false, barHit: false, barIndex: 0, ...o }) as AudioFeatures;
const fg = new THREE.Color(1, 1, 1), ac = new THREE.Color(1, 0, 0);
const CAMS = VAC_CAMS;

/** fraction of frames the cat's head is inside the frame, holding one camera angle */
function framed(cam: VacCam, aspect: number, seconds = 60, check?: (v: Vacuum) => void) {
  const c = new Vacuum(3);
  c.nextCam(true, cam);
  let n = 0, inside = 0;
  for (let i = 0; i < seconds * 60; i++) {
    if (c.cam !== cam) c.nextCam(true, cam);
    c.update(audio(), 1 / 60, aspect, fg, ac, 1, true);
    check?.(c);
    if (i < 60) continue;
    const p = c.screen.cat;
    n++;
    if (p.z <= 1 && Math.abs(p.x - 0.5) < 0.5 && Math.abs(p.y - 0.5) < 0.5) inside++;
  }
  return inside / n;
}

describe('Vacuum layer', () => {
  for (const cam of CAMS) it(`${cam} keeps the cat's head in frame`, () => expect(framed(cam, 16 / 9)).toBeGreaterThan(0.97));

  it('portrait framing', () => {
    for (const cam of CAMS) expect(framed(cam, 9 / 16)).toBeGreaterThan(0.95);
  });

  it('camera never leaves the room', () => {
    for (const cam of CAMS)
      framed(cam, 16 / 9, 60, (v) => {
        const p = v.camera.position;
        expect(Math.abs(p.x)).toBeLessThan(ROOM.half);
        expect(Math.abs(p.z)).toBeLessThan(ROOM.half);
        expect(p.y).toBeGreaterThan(0);
        expect(p.y).toBeLessThan(ROOM.ceiling);
      });
  });

  it('packs choreography into uniforms', () => {
    const v = new Vacuum(2);
    for (let i = 0; i < 600; i++) v.update(audio(), 1 / 60, 16 / 9, fg, ac, 1, true);
    const mice = v.u.uMice.value as THREE.Vector4[], ms = v.u.uMiceS.value as THREE.Vector4[];
    expect(mice).toHaveLength(MICE);
    for (const s of ms) expect([0, 1, 2, 3]).toContain(s.x);
    expect((v.u.uCat.value as THREE.Vector4).x).toBe(v.choreo.cat.x);
  });

  it('frag defines each contract function once', () => {
    for (const name of ['sdRoom', 'sdCat', 'sdMouse', 'sdVac', 'warpRay', 'applyFog', 'lampFlicker', 'map', 'calcNormal', 'softShadow', 'calcAO', 'shade'])
      expect(VACUUM_FRAG.match(new RegExp(`\\b(?:vec2|vec3|float|void)\\s+${name}\\s*\\(`, 'g'))?.length, name).toBe(1);
  });

  it('flicker respects safe mode', () => {
    const v = new Vacuum(4);
    for (let i = 0; i < 30 * 60; i++) {
      v.update(audio({ state: 'build', high: 1, buildup: 1 }), 1 / 60, 16 / 9, fg, ac, 1, true);
      expect(v.flickerAmp).toBeLessThanOrEqual(0.3);
      expect(v.u.uFlicker.value).toBeGreaterThanOrEqual(0.7);
    }
  });

  it('flicker can black out when not safe, but rate-limited', () => {
    const v = new Vacuum(4);
    const starts: number[] = [];
    let dark = false, min = 1;
    for (let i = 0; i < 30 * 60; i++) {
      v.update(audio({ state: 'build', high: 1, buildup: 1 }), 1 / 60, 16 / 9, fg, ac, 1, false);
      const f = v.u.uFlicker.value as number;
      min = Math.min(min, f);
      if (f < 0.1 && !dark) starts.push(i / 60);
      dark = f < 0.1;
    }
    expect(min).toBeLessThan(0.1);
    for (const t of starts) expect(starts.filter((x) => x >= t && x < t + 1).length).toBeLessThanOrEqual(8);
  });

  it('trip rises in build-up and peaks on drop', () => {
    const v = new Vacuum(5);
    const step = (o: Partial<AudioFeatures>) => v.update(audio(o), 1 / 60, 16 / 9, fg, ac, 1, true);
    const trip = () => v.u.uTrip.value as number;
    for (let i = 0; i < 300; i++) step({});
    expect(trip()).toBeLessThan(0.3);
    for (let i = 0; i < 120; i++) step({ state: 'build', buildup: 1 });
    expect(trip()).toBeGreaterThanOrEqual(0.55);
    step({ state: 'drop', drop: 1, dropHit: true });
    expect(trip()).toBeGreaterThanOrEqual(0.95);
    const twoBars = (2 * 4 * 60) / 128;
    for (let i = 0; i < twoBars * 60 + 2; i++) step({});
    expect(trip()).toBeLessThan(0.3);
  });

  it('adapts render scale within bounds', () => {
    const v = new Vacuum(1);
    for (let i = 0; i < 300; i++) {
      v.adapt(30);
      expect(v.scale).toBeGreaterThanOrEqual(0.4);
    }
    expect(v.scale).toBe(0.4);
    for (let i = 0; i < 1000; i++) {
      v.adapt(8);
      expect(v.scale).toBeLessThanOrEqual(0.6);
    }
    expect(v.scale).toBe(0.6);
  });
});
