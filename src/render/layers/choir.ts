import * as THREE from 'three';
import { SPECTRUM_BINS, type AudioFeatures } from '../../audio/audioEngine';
import { clamp, lerp, smoothstep } from '../../util/math';
import { Pass, makeRT } from '../pass';
import { ResScaler } from './resScaler';
import { CHOIR_COMP, CHOIR_FRAG, HIST_HZ, HIST_N } from './choirShaders';

export const CHOIR_CAMS = ['SOLO', 'PROFILE', 'TIDE', 'CHOIR', 'SWALLOW'] as const;
export type ChoirCam = (typeof CHOIR_CAMS)[number];
/** cams the bar clock rotates through; SWALLOW only comes from a build-up */
const CYCLE: ChoirCam[] = ['SOLO', 'TIDE', 'CHOIR', 'PROFILE'];
const CAM_BARS = 4;
/** Chladni mode pairs; a new figure every bar */
const MODES: [number, number][] = [[1, 2], [2, 3], [1, 4], [3, 4], [2, 5], [3, 5], [1, 5], [4, 5]];
const MOUTH = new THREE.Vector3(0, 0.72, 0.6);

const floatTex = (n: number) => {
  const t = new THREE.DataTexture(new Float32Array(n * 4), n, 1, THREE.RGBAFormat, THREE.FloatType);
  t.needsUpdate = true;
  return t;
};

/** CHOIR: a liquid-metal face surfaces and sings; on the drop an endless choir does, one head per frequency band. */
export class Choir {
  cam: ChoirCam = 'SOLO';
  /** 0..1 how far the choir has risen around the soloist */
  choir = 0;
  mouth = 0;
  eyes = 0;
  readonly res = new ResScaler(0.5);
  readonly camera = new THREE.PerspectiveCamera(42, 16 / 9, 0.01, 100);
  readonly screen = { solo: new THREE.Vector3() };

  private solo = 0;
  private dive = 0;
  private melt = 0;
  private time = 0;
  private camT = 0;
  private bars = 0;
  private side = 1;
  private sway = 0;
  private mode = 0;
  private avg = [0, 0, 0];
  private histClock = 0;
  private spec = floatTex(SPECTRUM_BINS);
  private hist = floatTex(HIST_N);
  private rt = makeRT(2, 2);
  private march: Pass;
  private comp = new Pass(CHOIR_COMP, { tMap: { value: this.rt.texture } }, { blending: THREE.AdditiveBlending, transparent: true });

  constructor() {
    const f = (v = 0) => ({ value: v });
    const v3 = () => ({ value: new THREE.Vector3() });
    this.march = new Pass(CHOIR_FRAG, {
      tSpec: { value: this.spec }, tHist: { value: this.hist },
      uCamPos: v3(), uCamX: v3(), uCamY: v3(), uCamZ: v3(),
      uFg: { value: new THREE.Color() }, uAccent: { value: new THREE.Color() },
      uRes: { value: new THREE.Vector2(2, 2) }, uMode: { value: new THREE.Vector2(1, 2) },
      uTan: f(), uTime: f(), uSolo: f(), uChoir: f(), uMouth: f(), uEyes: f(), uKick: f(), uBass: f(), uHigh: f(),
      uDrop: f(), uSway: f(), uMelt: f(), uHistFrac: f(), uOpacity: f(1),
    });
  }

  update(a: AudioFeatures, dt: number, aspect: number, fg: THREE.Color, accent: THREE.Color, opacity: number, safe: boolean) {
    dt = Math.min(dt, 0.05);
    this.time += dt;
    this.camT += dt;
    this.direct(a);

    const ease = (from: number, to: number, tau: number) => lerp(from, to, 1 - Math.exp(-dt / tau));
    const quiet = a.state === 'breakdown';
    this.solo = ease(this.solo, 1, 0.9);
    const want = this.cam === 'CHOIR' || a.state === 'drop' ? 1 : quiet || this.cam === 'SWALLOW' ? 0 : this.cam === 'SOLO' ? 0.25 : 0.7;
    this.choir = ease(this.choir, want, a.state === 'drop' ? 0.35 : 1.1);
    this.dive = this.cam === 'SWALLOW' ? ease(this.dive, clamp((a.buildup - 0.35) / 0.6), 0.4) : 0;
    this.melt = ease(this.melt, quiet ? 1 : 0, 1.5);

    // the soloist sings the vocal range: fast to open, slower to close
    let v = 0;
    for (let i = 40; i < 84; i++) v += a.spectrum[i];
    v = clamp((v / 44) * 1.7 - 0.15 + a.snare * 0.2);
    const open = Math.max(v, this.dive, a.drop);
    this.mouth = ease(this.mouth, open, open > this.mouth ? 0.035 : 0.11);
    this.eyes = ease(this.eyes, a.state === 'drop' ? 1 : a.state === 'build' ? 0.15 + a.buildup * 0.5 : smoothstep(0.35, 0.8, a.level) * 0.55, a.drop > 0.5 ? 0.06 : 0.5);
    this.sway += (dt * a.bpm * Math.PI) / 60 / 2;

    this.pushHistory(a, dt);
    const sp = this.spec.image.data as Float32Array;
    for (let i = 0; i < SPECTRUM_BINS; i++) sp[i * 4] = ease(sp[i * 4], a.spectrum[i], a.spectrum[i] > sp[i * 4] ? 0.03 : 0.12);
    this.spec.needsUpdate = true;

    this.place(aspect);
    const u = this.march.u;
    const e = this.camera.matrixWorld;
    e.extractBasis(u.uCamX.value, u.uCamY.value, u.uCamZ.value);
    u.uCamPos.value.copy(this.camera.position);
    u.uTan.value = Math.tan((this.camera.fov * Math.PI) / 360);
    u.uFg.value.copy(fg);
    u.uAccent.value.copy(accent);
    (u.uMode.value as THREE.Vector2).lerp(new THREE.Vector2(...MODES[this.mode]), 1 - Math.exp(-dt / 0.12));
    u.uTime.value = this.time;
    u.uSolo.value = this.solo;
    u.uChoir.value = this.choir;
    u.uMouth.value = this.mouth;
    u.uEyes.value = this.eyes;
    u.uKick.value = a.kick * (safe ? 0.5 : 1);
    u.uBass.value = a.bass;
    u.uHigh.value = a.high;
    u.uDrop.value = a.drop * (safe ? 0.4 : 1);
    u.uSway.value = this.sway;
    u.uMelt.value = this.melt;
    u.uHistFrac.value = this.histClock * HIST_HZ;
    u.uOpacity.value = opacity;
  }

  /** build-up: fly into the throat. drop: come out above the whole choir. otherwise cut on the bar clock. */
  private direct(a: AudioFeatures) {
    if (a.barHit) {
      this.bars++;
      this.mode = (this.mode + 1 + (a.barIndex % 3)) % MODES.length;
    }
    if (a.dropHit) this.setCam('CHOIR');
    else if (this.cam === 'SWALLOW') {
      if (a.state !== 'build') this.setCam('SOLO');
    } else if (a.state === 'build' && a.buildup > 0.35) this.setCam('SWALLOW');
    else if (a.state === 'breakdown') {
      if (this.cam !== 'SOLO') this.setCam('SOLO');
    } else if (this.bars >= CAM_BARS && this.camT > 5) this.setCam(CYCLE[(CYCLE.indexOf(this.cam) + 1) % CYCLE.length]);
  }

  private setCam(c: ChoirCam) {
    this.cam = c;
    this.camT = 0;
    this.bars = 0;
    this.side = -this.side;
  }

  /** x = age: newest sample at 0. The sea reads it by distance, so it shows the last seconds of the song as rings. */
  private pushHistory(a: AudioFeatures, dt: number) {
    const h = this.hist.image.data as Float32Array;
    const now = [Math.max(a.bass, a.kick), a.mid, a.high];
    for (let i = 0; i < 3; i++) this.avg[i] = lerp(this.avg[i], now[i], 1 - Math.exp(-dt / 0.6));
    this.histClock += dt;
    while (this.histClock >= 1 / HIST_HZ) {
      this.histClock -= 1 / HIST_HZ;
      h.copyWithin(4, 0, (HIST_N - 1) * 4);
      for (let i = 0; i < 3; i++) h[i] = lerp(h[4 + i], now[i] - this.avg[i], 0.45);
    }
    this.hist.needsUpdate = true;
  }

  private place(aspect: number) {
    const c = this.camera, t = this.camT, s = this.side;
    const look = new THREE.Vector3(0, 0.95, 0);
    let fov = 42;
    if (this.cam === 'SOLO') {
      const a = s * (0.55 - t * 0.05);
      c.position.set(Math.sin(a) * 4.1, 1.15 + t * 0.02, Math.cos(a) * 4.1);
    } else if (this.cam === 'PROFILE') {
      c.position.set(s * (4.0 - t * 0.05), 0.9, 1.9 - t * 0.1);
      look.set(0, 0.95, 0.45);
      fov = 40;
    } else if (this.cam === 'TIDE') {
      c.position.set(s * (1.9 - t * 0.12), 0.42, 9.5 - t * 0.45);
      look.set(s * 0.4, 1.0, 0);
      fov = 50;
    } else if (this.cam === 'CHOIR') {
      const a = s * (0.25 + t * 0.03), r = 7.6 + Math.min(t, 14) * 0.45;
      c.position.set(Math.sin(a) * r, 4.2 + Math.min(t, 14) * 0.25, Math.cos(a) * r);
      look.set(0, 0.3, -1.6);
      fov = 46;
    } else {
      const k = this.dive * this.dive * (3 - 2 * this.dive);
      c.position.set(s * 0.5 * (1 - k), lerp(1.1, MOUTH.y, k), lerp(3.8, 0.45, k));
      look.set(0, lerp(0.95, MOUTH.y - 0.02, k), 0);
      fov = lerp(42, 75, k);
    }
    c.fov = fov;
    c.aspect = aspect;
    c.updateProjectionMatrix();
    c.lookAt(look);
    c.updateMatrixWorld();
    this.screen.solo.set(0, 1.25, 0.6).project(c);
    this.screen.solo.x = this.screen.solo.x * 0.5 + 0.5;
    this.screen.solo.y = this.screen.solo.y * 0.5 + 0.5;
  }

  render(r: THREE.WebGLRenderer, target: THREE.WebGLRenderTarget, w: number, h: number) {
    const rw = Math.max(2, Math.round(w * this.res.scale)), rh = Math.max(2, Math.round(h * this.res.scale));
    if (this.rt.width !== rw || this.rt.height !== rh) this.rt.setSize(rw, rh);
    (this.march.u.uRes.value as THREE.Vector2).set(rw, rh);
    this.march.render(r, this.rt);
    this.comp.render(r, target, 0, false);
  }

  dispose() {
    this.march.dispose();
    this.comp.dispose();
    this.rt.dispose();
    this.spec.dispose();
    this.hist.dispose();
  }
}
