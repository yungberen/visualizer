import * as THREE from 'three';
import type { AudioFeatures } from '../../audio/audioEngine';
import { clamp, lerp, smoothstep } from '../../util/math';
import { Pass, makeRT } from '../pass';
import { DEEP, MOUTH_FRAG } from './mouthShaders';
import { PRINT_COMP } from './popup';

export const MOUTH_CAMS = ['FACE', 'KEYS', 'SUCK', 'DIVE', 'WALL', 'GUM'] as const;
export type MouthCam = (typeof MOUTH_CAMS)[number];
const BANDS = 24;

/** MOUTH: the teeth are the keys, and down the throat there is another mouth. */
export class Mouth {
  cam: MouthCam = 'FACE';
  /** how many mouths have swallowed us in this drop */
  depth = 0;
  gum = 0;

  private time = 0;
  private beats = 0;
  private bars = 0;
  private camT = 0;
  private dropBeats = -1;
  private open = 0;
  private dark = 0;
  private glow = 0;
  private peak = 0.3;
  private bands = new Float32Array(BANDS);
  private eye = new THREE.Vector3(0, 0, 4);
  private look = new THREE.Vector3();
  private paint: Pass;
  private rt = makeRT(2, 2, { type: THREE.UnsignedByteType });
  private comp = new Pass(PRINT_COMP, { tMap: { value: this.rt.texture }, uFade: { value: 1 } }, { blending: THREE.AdditiveBlending, transparent: true });

  constructor() {
    const n = (value: unknown) => ({ value });
    this.paint = new Pass(MOUTH_FRAG, { uAspect: n(1.78), uTime: n(0), uBeat: n(0), uKick: n(0), uOpen: n(0), uWall: n(0), uGlow: n(0), uBubble: n(0), uDark: n(0), uFov: n(2), uRoll: n(0), uBands: n(this.bands), uEye: n(this.eye), uAt: n(this.look) });
  }

  update(a: AudioFeatures, dt: number, aspect: number, _fg: THREE.Color, _accent: THREE.Color, _accent2: THREE.Color, opacity: number, safe: boolean) {
    dt = Math.min(dt, 0.05);
    const ease = (from: number, to: number, tau: number) => lerp(from, to, 1 - Math.exp(-dt / tau)), beat = (dt * clamp(a.bpm || 120, 60, 200)) / 60, build = a.state === 'build' ? a.buildup : 0, drop = a.state === 'drop', rest = a.state === 'breakdown', kick = a.kick * (safe ? 0.7 : 1);
    this.time += dt;
    this.camT += dt;
    this.beats += beat;
    this.peak = Math.max(this.peak * Math.exp(-dt / 6), 0.25);
    for (let i = 0; i < BANDS; i++) {
      const s = a.spectrum[Math.floor(100 * (i / BANDS) ** 1.5)];
      this.peak = Math.max(this.peak, s);
      const v = smoothstep(0.2, 1, s / this.peak);
      this.bands[i] = ease(this.bands[i], v, v > this.bands[i] ? 0.03 : 0.16);
    }
    if (a.dropHit || (drop && this.dropBeats < 0)) this.dropBeats = 0;
    else if (drop) this.dropBeats += beat;
    else this.dropBeats = -1;
    if (a.barHit) this.bars++;

    // 16 beats down the throat, 8 on the keys, 8 before the wall
    const at = this.dropBeats % 32;
    if (drop) this.setCam(at < 16 ? 'DIVE' : at < 24 ? 'WALL' : 'KEYS');
    else if (rest) this.setCam('GUM');
    else if (build) this.setCam('SUCK');
    else if (this.cam !== 'FACE' && this.cam !== 'KEYS') this.setCam('FACE');
    else if (this.bars >= 4 && this.camT > 6) this.setCam(this.cam === 'FACE' ? 'KEYS' : 'FACE');

    const sing = clamp(0.12 + 0.75 * a.mid + 0.35 * a.snare + 0.12 * Math.sin(this.beats * Math.PI)), want = rest ? 0 : this.cam === 'DIVE' ? 0.93 + 0.07 * kick : this.cam === 'KEYS' ? 0.72 + 0.10 * kick : build ? lerp(sing, 0.95 + 0.04 * Math.sin(this.time * 50), build) : sing;
    this.open = ease(this.open, want, want > this.open ? 0.05 : 0.09);
    this.dark = ease(this.dark, rest ? 1 : 0, 0.5);
    this.glow = ease(this.glow, drop ? 1 : 0.25 * build, 0.2);
    // he blows for 7 beats, and on the 8th it bursts
    const g = this.beats % 8;
    this.gum = rest && this.camT > 0.8 && g < 7 ? smoothstep(0, 7, g) ** 0.6 * (0.94 + 0.06 * Math.sin(this.time * 3)) : 0;

    this.move(aspect, at, build);
    Object.entries({ uAspect: aspect, uTime: this.time, uBeat: this.beats, uKick: kick, uOpen: this.open, uWall: this.cam === 'WALL' ? 1 : 0, uGlow: this.glow, uBubble: this.gum, uDark: this.dark }).forEach(([k, v]) => (this.paint.u[k].value = v));
    this.comp.u.uFade.value = opacity;
  }
  private setCam(c: MouthCam) {
    if (this.cam === c) return;
    this.cam = c;
    this.camT = 0;
    this.bars = 0;
  }

  private move(aspect: number, at: number, build: number) {
    const e = this.eye, l = this.look, t = this.camT, u = this.paint.u, sway = Math.sin(this.time * 0.5), fit = Math.max(1, 1.45 / aspect);
    let fov = 2.2, roll = 0;
    this.depth = 0;
    if (this.cam === 'DIVE') {
      // one mouth every two beats, fastest through the lips
      const n = at / 2, k = Math.floor(n), f = n - k;
      this.depth = k;
      e.set(0.05 * Math.sin(n * 3), 0.05, 2.6 - (k + f - 0.10 * Math.sin(f * Math.PI * 2)) * DEEP);
      l.set(0.10 * Math.sin(n * 2), 0.02, e.z - 3);
      roll = 0.35 * Math.sin(n * 0.8);
      fov = 1.25;
    } else if (this.cam === 'WALL') {
      e.set(1.4 * Math.sin(t * 0.4), 0.8 * Math.cos(t * 0.33), (5.4 + 0.35 * t) * fit);
      l.set(e.x * 0.6, e.y * 0.6, 0);
      roll = 0.12 * Math.sin(t * 0.5);
      fov = 2.0;
    } else if (this.cam === 'KEYS') {
      e.set(0.55 * Math.sin(t * 0.55), 0.10 * Math.sin(t * 0.4), 0.95);
      l.set(e.x * 0.75, 0.04, -0.6);
      fov = 1.25;
    } else if (this.cam === 'SUCK') {
      e.set(0.02 * build * Math.sin(this.time * 41), 0.03 + 0.02 * build * Math.sin(this.time * 37), (4.4 - 1.8 * build * build) * fit);
      l.set(0, 0.02, 0);
    } else {
      e.set(0.8 * sway, 0.15 + 0.2 * Math.cos(this.time * 0.37), (this.cam === 'GUM' ? 4.7 : 4.3) * fit);
      l.set(0, this.cam === 'GUM' ? 0 : 0.04, 0);
    }
    u.uFov.value = fov;
    u.uRoll.value = roll;
  }

  render(r: THREE.WebGLRenderer, target: THREE.WebGLRenderTarget) {
    // shortcut: marched at 75 % of the size, raise it when the GPU allows
    const w = Math.round(target.width * 0.75), h = Math.round(target.height * 0.75);
    if (this.rt.width !== w || this.rt.height !== h) this.rt.setSize(w, h);
    this.paint.render(r, this.rt, 0, false);
    r.autoClear = false;
    this.comp.render(r, target, 0, false);
  }

  dispose() {
    for (const o of [this.rt, this.comp, this.paint]) o.dispose();
  }
}
