import * as THREE from 'three';
import type { AudioFeatures } from '../../audio/audioEngine';
import { H, W, arms, flight, kraken, love, wall } from '../../sailor/ink';
import { clamp, lerp, smoothstep } from '../../util/math';
import { Pass, makeRT } from '../pass';
import { PRINT_COMP } from './popup';
import { SAILOR_FRAG } from './sailorShaders';

export const SAILOR_CAMS = ['POSE', 'HEART', 'SHIP', 'PUMP', 'KRAKEN', 'FIST', 'LOVE', 'NIGHT'] as const;
export type SailorCam = (typeof SAILOR_CAMS)[number];
const BANDS = 24, V = THREE.Vector3, CALM: SailorCam[] = ['POSE', 'HEART', 'POSE', 'SHIP'], SHOTS: SailorCam[] = ['PUMP', 'KRAKEN', 'FIST', 'LOVE'];

/** SAILOR: his biceps are the kick drum, and his tattoos do not sit still. */
export class Sailor {
  cam: SailorCam = 'POSE';
  /** left and right on the screen */
  pump: [number, number] = [0.2, 0.2];

  private time = 0;
  private beats = 0;
  private bars = 0;
  private shot = 0;
  private camT = 0;
  private dropBeats = -1;
  private dark = 0;
  private mouth = 0;
  private peak = 0.3;
  private bands = new Float32Array(BANDS);
  private g: CanvasRenderingContext2D | null = null;
  private last = -1;
  private tInk: THREE.Texture;
  private tWall: THREE.Texture;
  private fly: CanvasRenderingContext2D | null = null;
  private tFly: THREE.Texture;
  private eye = new V(0, 0.3, 7);
  private look = new V(0, 0.1, 0);
  private paint: Pass;
  private rt = makeRT(2, 2, { type: THREE.UnsignedByteType });
  private comp = new Pass(PRINT_COMP, { tMap: { value: this.rt.texture }, uFade: { value: 1 } }, { blending: THREE.AdditiveBlending, transparent: true });

  constructor() {
    const n = (value: unknown) => ({ value }), web = typeof document !== 'undefined';
    if (web) {
      const c = document.createElement('canvas');
      c.width = W;
      c.height = H;
      this.g = c.getContext('2d')!;
      this.tInk = new THREE.CanvasTexture(c);
      this.tInk.premultiplyAlpha = true;
      this.tWall = new THREE.CanvasTexture(wall());
      const f = document.createElement('canvas');
      f.width = W / 2;
      f.height = H / 2;
      this.fly = f.getContext('2d')!;
      this.fly.scale(0.5, 0.5);
      this.tFly = new THREE.CanvasTexture(f);
      this.tFly.premultiplyAlpha = true;
    } else {
      this.tInk = new THREE.Texture();
      this.tWall = new THREE.Texture();
      this.tFly = new THREE.Texture();
    }
    for (const t of [this.tInk, this.tWall, this.tFly]) t.colorSpace = THREE.SRGBColorSpace;
    this.tInk.generateMipmaps = false;
    this.tInk.minFilter = THREE.LinearFilter;
    this.paint = new Pass(SAILOR_FRAG, { tInk: n(this.tInk), tWall: n(this.tWall), tFly: n(this.tFly), uAspect: n(1.78), uTime: n(0), uBeat: n(0), uKick: n(0), uMouth: n(0), uDark: n(0), uWorld: n(0), uSleep: n(0), uFov: n(2.2), uBuild: n(0), uPump: n(new THREE.Vector2()), uEye: n(this.eye), uAt: n(this.look) });
  }

  update(a: AudioFeatures, dt: number, aspect: number, _fg: THREE.Color, _accent: THREE.Color, _accent2: THREE.Color, opacity: number, safe: boolean) {
    dt = Math.min(dt, 0.05);
    const ease = (from: number, to: number, tau: number) => lerp(from, to, 1 - Math.exp(-dt / tau)), beat = (dt * clamp(a.bpm || 120, 60, 200)) / 60, build = a.state === 'build' ? a.buildup : 0, drop = a.state === 'drop', rest = a.state === 'breakdown', kick = a.kick * (safe ? 0.7 : 1), u = this.paint.u;
    this.time += dt;
    this.camT += dt;
    this.beats += beat;
    this.peak = Math.max(this.peak * Math.exp(-dt / 6), 0.25);
    for (let i = 0; i < BANDS; i++) {
      const s = a.spectrum[Math.floor(100 * (i / BANDS) ** 1.5)];
      this.peak = Math.max(this.peak, s);
      const v = smoothstep(0.2, 1, s / this.peak);
      this.bands[i] = ease(this.bands[i], v, v > this.bands[i] ? 0.03 : 0.18);
    }
    if (a.dropHit || (drop && this.dropBeats < 0)) this.dropBeats = 0;
    else if (drop) this.dropBeats += beat;
    else this.dropBeats = -1;

    // the arms take turns; in a build both swell and shake, in the drop both hit
    const side = Math.floor(this.beats) % 2;
    for (const k of [0, 1]) {
      const to = rest ? 0.05 : drop ? 0.65 + 0.85 * kick : 0.15 + 0.75 * kick * (side === k ? 1 : 0.15) + 0.9 * build * build + 0.10 * build * Math.sin(this.time * 47 + k * 2);
      this.pump[k] = ease(this.pump[k], to, to > this.pump[k] ? 0.035 : 0.13);
    }
    this.mouth = ease(this.mouth, rest ? 0.08 : clamp(0.9 * a.mid + 0.5 * a.snare + 0.5 * build), 0.06);
    this.dark = ease(this.dark, rest ? 1 : 0, rest ? 0.35 : 0.15);

    if (a.barHit) this.bars++;
    if (drop) this.setCam(SHOTS[Math.floor(this.dropBeats / 8) % 4]);
    else if (rest) this.setCam('NIGHT');
    else if (build || !CALM.includes(this.cam)) this.setCam('POSE');
    else if (this.bars >= 4 && this.camT > 6) this.setCam(CALM[++this.shot % 4]);

    const world = this.cam === 'KRAKEN' || this.cam === 'LOVE';
    this.aim(aspect, build, u);
    Object.entries({ uAspect: aspect, uTime: this.time, uBeat: this.beats, uKick: kick, uMouth: this.mouth, uDark: this.dark, uSleep: this.dark, uWorld: world ? 1 : 0, uBuild: build }).forEach(([k, v]) => (u[k].value = v));
    u.uPump.value.set(...this.pump);
    this.comp.u.uFade.value = opacity;

    // a drawing on every second frame is plenty for ink
    const frame = Math.floor(this.time * 30);
    if (this.g && frame !== this.last) {
      this.last = frame;
      (this.cam === 'KRAKEN' ? kraken : this.cam === 'LOVE' ? love : arms)(this.g, { beats: this.beats, kick, bands: this.bands, pump: this.pump, away: rest });
      this.tInk.needsUpdate = true;
      if (rest && this.fly) {
        flight(this.fly, { beats: this.beats, kick, bands: this.bands, pump: this.pump }, smoothstep(0.3, 4, this.camT));
        this.tFly.needsUpdate = true;
      }
    }
  }
  private setCam(c: SailorCam) {
    if (this.cam === c) return;
    this.cam = c;
    this.camT = 0;
    this.bars = 0;
    this.last = -1;
  }
  private aim(aspect: number, build: number, u: Record<string, THREE.IUniform>) {
    const t = this.camT, e = this.eye, l = this.look, sway = Math.sin(this.time * 0.4), fit = Math.max(1, 1.6 / aspect);
    let fov = 2.6;
    if (this.cam === 'HEART' || this.cam === 'SHIP') {
      const d = this.cam === 'SHIP' ? 1 : -1;
      e.set(d * (1.75 + 0.35 * sway), 0.35, 4.6 - 0.05 * t);
      l.set(d * 1.68, 0.38, 0);
    } else if (this.cam === 'PUMP') {
      e.set(1.3 * Math.sin(t * 0.7), -0.55, 5.9 * fit - 0.12 * t);
      l.set(0, 0.35, 0);
      fov = 2.45;
    } else if (this.cam === 'FIST') {
      // one fist every four beats
      const d = Math.floor(this.dropBeats / 4) % 2 ? 1 : -1;
      e.set(d * (1.9 - 0.3 * sway), 1.05, 3.9);
      l.set(d * 1.9, 0.95, 0.2);
      fov = 2.9;
    } else {
      e.set(0.9 * sway, 0.30, (this.cam === 'NIGHT' ? 5.0 : 5.9 - 1.5 * build * build) * fit);
      l.set(0, 0.26 + 0.12 * build, 0);
    }
    u.uFov.value = fov;
  }

  render(r: THREE.WebGLRenderer, target: THREE.WebGLRenderTarget) {
    // shortcut: marched at 80 % of the size, raise it when the GPU allows
    const w = Math.round(target.width * 0.8), h = Math.round(target.height * 0.8);
    if (this.rt.width !== w || this.rt.height !== h) this.rt.setSize(w, h);
    this.paint.render(r, this.rt, 0, false);
    r.autoClear = false;
    this.comp.render(r, target, 0, false);
  }

  dispose() {
    for (const o of [this.rt, this.comp, this.paint, this.tInk, this.tWall, this.tFly]) o.dispose();
  }
}
