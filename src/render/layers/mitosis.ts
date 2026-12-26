import * as THREE from 'three';
import type { AudioFeatures } from '../../audio/audioEngine';
import { Colony, MAX, face, heart, type Cell } from '../../mitosis/colony';
import { clamp, lerp, rng, smoothstep } from '../../util/math';
import { Pass, makeRT } from '../pass';
import { BEAR_FRAG, BEAR_VERT, CELL_FRAG, CELL_VERT, FIELD_FRAG, LENS_FRAG } from './mitosisShaders';
import { PRINT_COMP } from './popup';

export const MITOSIS_CAMS = ['FIELD', 'CLOSE', 'SPINDLE', 'SPLIT', 'TISSUE', 'HUNT', 'FACE', 'SLEEP'] as const;
export type MitosisCam = (typeof MITOSIS_CAMS)[number];
const BANDS = 24, FEW = 13;

/** MITOSIS: one cell under the microscope that doubles on every beat of the drop. */
export class Mitosis {
  cam: MitosisCam = 'FIELD';
  colony = new Colony(rng(1953));

  private time = 0;
  private beats = 0;
  private bars = 0;
  private camT = 0;
  private dropBeats = -1;
  private counted = 0;
  private night = 0;
  private mouth = 0;
  private walk = 0;
  private peak = 0.3;
  private bands = new Float32Array(BANDS);
  private wave = new Float32Array(64);
  private view = new THREE.Vector3(0, 0, 5);
  private star: Cell | null = null;
  private bear = new THREE.Vector4(0, 0, 1.5, 0);
  private look = new THREE.Vector2(1, 0);
  private label = '';
  private g: CanvasRenderingContext2D | null = null;
  private tText: THREE.Texture;
  private u: Record<string, THREE.IUniform>;
  private scene = new THREE.Scene();
  private camera = new THREE.OrthographicCamera();
  private geo = new THREE.InstancedBufferGeometry();
  private slots = ['aPos', 'aMate', 'aLook'].map((name) => {
    const x = new THREE.InstancedBufferAttribute(new Float32Array(MAX * 4), 4).setUsage(THREE.DynamicDrawUsage);
    this.geo.setAttribute(name, x);
    return x;
  });
  private field: Pass;
  private lens: Pass;
  private raw = makeRT(2, 2, { type: THREE.HalfFloatType });
  private rt = makeRT(2, 2, { type: THREE.UnsignedByteType });
  private comp = new Pass(PRINT_COMP, { tMap: { value: this.rt.texture }, uFade: { value: 1 } }, { blending: THREE.AdditiveBlending, transparent: true });

  constructor() {
    const n = (value: unknown) => ({ value }), quad = new THREE.PlaneGeometry(2, 2);
    if (typeof document !== 'undefined') {
      const c = document.createElement('canvas');
      c.width = 512;
      c.height = 64;
      this.g = c.getContext('2d')!;
      this.tText = new THREE.CanvasTexture(c);
    } else this.tText = new THREE.Texture();
    this.u = { uAspect: n(1.78), uTime: n(0), uKick: n(0), uBuild: n(0), uNight: n(0), uBands: n(this.bands), uWave: n(this.wave), uView: n(this.view), uBear: n(this.bear), uFace: n(this.look), uStep: n(0), uMouth: n(0), uSleep: n(0) };
    this.geo.index = quad.index;
    this.geo.setAttribute('position', quad.getAttribute('position'));
    const cells = new THREE.Mesh(this.geo, new THREE.ShaderMaterial({ vertexShader: CELL_VERT, fragmentShader: CELL_FRAG, uniforms: this.u, blending: THREE.AdditiveBlending, transparent: true, depthTest: false, depthWrite: false })), bear = new THREE.Mesh(quad, new THREE.ShaderMaterial({ vertexShader: BEAR_VERT, fragmentShader: BEAR_FRAG, uniforms: this.u, transparent: true, depthTest: false, depthWrite: false, side: THREE.DoubleSide }));
    cells.frustumCulled = bear.frustumCulled = false;
    bear.renderOrder = 1;
    this.scene.add(cells, bear);
    this.field = new Pass(FIELD_FRAG, this.u);
    this.lens = new Pass(LENS_FRAG, { tMap: n(this.raw.texture), tText: n(this.tText), uAspect: n(1.78), uEye: n(1), uBar: n(0.3), uTime: n(0) });
    this.colony.seed(FEW, 4);
  }

  update(a: AudioFeatures, dt: number, aspect: number, _fg: THREE.Color, _accent: THREE.Color, _accent2: THREE.Color, opacity: number, safe: boolean) {
    dt = Math.min(dt, 0.05);
    const ease = (from: number, to: number, tau: number) => lerp(from, to, 1 - Math.exp(-dt / tau)), pace = clamp(a.bpm || 120, 60, 200) / 60, beat = dt * pace, build = a.state === 'build' ? a.buildup : 0, drop = a.state === 'drop', rest = a.state === 'breakdown', kick = a.kick * (safe ? 0.7 : 1), C = this.colony;
    this.time += dt;
    this.camT += dt;
    this.beats += beat;
    this.peak = Math.max(this.peak * Math.exp(-dt / 6), 0.25);
    for (let i = 0; i < BANDS; i++) {
      const s = a.spectrum[Math.floor(100 * (i / BANDS) ** 1.5)];
      this.peak = Math.max(this.peak, s);
      const v = smoothstep(0.2, 1, s / this.peak);
      this.bands[i] = ease(this.bands[i], v, v > this.bands[i] ? 0.03 : 0.2);
    }
    for (let i = 0; i < 64; i++) this.wave[i] = ease(this.wave[i], clamp(a.waveL[i * 8], -1, 1), 0.04);
    this.mouth = ease(this.mouth, rest ? 0.1 : clamp(a.mid + 0.6 * a.snare), 0.06);
    this.night = ease(this.night, rest ? 1 : 0, 0.8);

    if (a.dropHit || (drop && this.dropBeats < 0)) {
      this.dropBeats = 0;
      this.counted = -1;
    } else if (drop) this.dropBeats += beat;
    else this.dropBeats = -1;
    if (a.barHit) this.bars++;

    // one cell, two, four ... and after 32 beats from the start
    const at = this.dropBeats % 32, whole = Math.floor(at);
    if (drop && whole !== this.counted) {
      this.counted = whole;
      if (whole === 0) {
        const one = this.star ?? C.cells[0];
        C.seed(1, 0);
        if (one) C.cells[0].hue = one.hue;
        C.cells[0].axis = 0.2;
        this.star = null;
      }
      if (whole < 9) C.divideAll();
    }
    if (!drop && C.alive > FEW) C.cull(FEW);
    if (!drop && !rest && a.barHit && this.cam === 'FIELD' && C.alive <= FEW) {
      const c = C.cells[Math.floor(this.time * 7) % C.cells.length];
      if (!c.mate) C.divide(c);
    }

    if (drop) this.setCam(at < 10 ? 'SPLIT' : at < 16 ? 'TISSUE' : at < 24 ? 'HUNT' : 'FACE');
    else if (rest) this.setCam('SLEEP');
    else if (build) this.setCam('SPINDLE');
    else if (this.cam !== 'FIELD' && this.cam !== 'CLOSE') this.setCam('FIELD');
    else if (this.bars >= 4 && this.camT > 6) this.setCam(this.cam === 'FIELD' ? 'CLOSE' : 'FIELD');
    if (!drop && (!this.star || !C.cells.includes(this.star) || this.star.dying)) this.star = [...C.cells].filter((c) => !c.dying).sort((p, q) => Math.hypot(p.x, p.y) - Math.hypot(q.x, q.y))[0] ?? null;
    if (this.star && !this.star.mate) this.star.ready = ease(this.star.ready, build ? 1 : 0, 0.5);

    this.crawl(dt, beat, drop, rest);
    const s = this.bear.z, d = this.look.x, body: [number, number, number][] = this.cam === 'SPLIT' || this.cam === 'FACE' ? [] : [-0.8, 0, 0.8].map((k) => [this.bear.x + k * s * d, this.bear.y, s * 0.62]);
    C.step(dt, { space: drop ? 0.93 : 1.28, pull: drop ? 0.9 : 0.10, split: (drop ? 0.8 : 3) / pace, time: this.time, bodies: body });

    this.fill(kick);
    this.zoom(dt, aspect, build, kick);
    Object.entries({ uAspect: aspect, uTime: this.time, uKick: kick, uBuild: build, uNight: this.night, uStep: this.walk, uMouth: this.mouth, uSleep: this.night }).forEach(([k, v]) => (this.u[k].value = v));
    this.comp.u.uFade.value = opacity;
  }
  private setCam(c: MitosisCam) {
    if (this.cam === c) return;
    this.cam = c;
    this.camT = 0;
    this.bars = 0;
    if (c === 'HUNT') this.bear.set(-26, 0, 5.2, 0);
    if (c === 'FIELD' || c === 'SLEEP') this.bear.set(c === 'SLEEP' ? 0 : -9, -1.2, 1.5, 0);
  }

  /** the bear takes two steps a beat; in the drop he is a giant */
  private crawl(dt: number, beat: number, drop: boolean, rest: boolean) {
    const b = this.bear;
    if (rest) {
      b.y = -0.6 + 0.12 * Math.sin(this.time * 0.8);
      b.w = 0.08 * Math.sin(this.time * 0.5);
      this.look.x = 1;
      return;
    }
    this.walk += beat;
    if (this.cam === 'HUNT') {
      b.x += beat * 5.6;
      b.y = 1.6 * Math.sin(b.x * 0.16);
      b.w = 0.16 * Math.cos(b.x * 0.16);
    } else if (drop) b.x = -99;
    else {
      b.x += beat * 0.62 * this.look.x;
      if (Math.abs(b.x) > 9.5) {
        this.look.x = -Math.sign(b.x);
        b.x = 9.4 * Math.sign(b.x);
        b.y = 2.4 * Math.sin(this.time);
      }
      b.w = 0.1 * Math.sin(this.beats * Math.PI * 0.5) * this.look.x;
    }
    void dt;
  }

  private fill(kick: number) {
    const [P, M, L] = this.slots.map((x) => x.array as Float32Array), C = this.colony.cells, wide = Math.sqrt(C.length) * 0.98, on = this.cam === 'FACE' ? smoothstep(0, 0.7, this.camT) : 0, wink = smoothstep(0.75, 0.95, Math.sin(this.beats * Math.PI * 0.25));
    C.forEach((c, i) => {
      const r = Math.hypot(c.x, c.y), m = c.mate, v = this.bands[Math.min(23, Math.floor((this.cam === 'TISSUE' || this.cam === 'HUNT' ? r / wide : c.seed) * 23.9))];
      // a ring of light runs outwards through the tissue
      let glow = (this.cam === 'TISSUE' ? 1.5 * v * v : 0.8 * v) + 0.7 * kick * Math.exp(-((r / wide - ((this.beats * 0.5) % 1)) ** 2) * 30), hue = c.hue, life = c.life;
      if (on > 0) {
        const f = this.dropBeats % 32 > 28 ? heart(c.x / wide, c.y / wide, kick) : face(c.x / wide, c.y / wide, this.mouth, wink), to = [0.7, 0.1, 0.4, 0.95, 0.4][f];
        if (on > c.seed) hue = to;
        glow = lerp(glow, [0.15 + 0.35 * kick, 1.5, 1.2, 1.2, 0.6][f], on);
        life *= lerp(1, f === 0 ? 0.55 : 1.25, on);
      }
      P.set([c.x, c.y, c.r, c.axis], i * 4);
      M.set([m ? (m.x - c.x) / c.r : 0, m ? (m.y - c.y) / c.r : 0, m ? c.bond : 0, c.ready], i * 4);
      L.set([hue, glow, c.seed, life * (1 - 0.72 * this.night)], i * 4);
    });
    this.geo.instanceCount = C.length;
    for (const x of this.slots) x.needsUpdate = true;
  }

  private zoom(dt: number, aspect: number, build: number, kick: number) {
    const R = Math.sqrt(this.colony.cells.length) * 0.98, fit = Math.max(1, 1.3 / aspect), v = this.view, s = this.star, L = this.lens.u;
    let x = 0, y = 0, z = 5.4, tau = 0.5;
    if (this.cam === 'SPLIT') {
      z = 1.18 * R + 0.75;
      tau = 0.28;
    } else if (this.cam === 'TISSUE') {
      x = 6 * Math.sin(this.camT * 0.5);
      y = 4 * Math.cos(this.camT * 0.4);
      z = 6.5;
    } else if (this.cam === 'HUNT') {
      x = clamp(this.bear.x + 2, -13, 13);
      y = this.bear.y * 0.7;
      z = 10.5;
    } else if (this.cam === 'FACE') z = 1.10 * R;
    else if ((this.cam === 'CLOSE' || this.cam === 'SPINDLE') && s) {
      x = s.x;
      y = s.y;
      z = this.cam === 'CLOSE' ? 1.9 : 2.6 - 1.25 * build;
    }
    const k = 1 - Math.exp(-dt / tau);
    v.x = lerp(v.x, x, k);
    v.y = lerp(v.y, y, k);
    v.z = lerp(v.z, z * fit * (1 - 0.015 * kick), k);
    L.uAspect.value = aspect;
    L.uEye.value = lerp(L.uEye.value, this.cam === 'TISSUE' || this.cam === 'HUNT' ? 0 : 1, k);
    // a round number of micrometres that fits: one cell is 20 µm wide
    const um = [2, 5, 10, 20, 50, 100, 200].find((q) => q / 10 / v.z > 0.16) ?? 200, n = this.colony.alive, label = `${um} µm   ×${Math.round(2200 / v.z / 10) * 10}   n=${n}`;
    L.uBar.value = um / 10 / v.z;
    if (this.g && label !== this.label) {
      this.label = label;
      this.g.fillStyle = '#000';
      this.g.fillRect(0, 0, 512, 64);
      this.g.fillStyle = '#fff';
      this.g.font = '600 38px "Helvetica Neue", Arial, sans-serif';
      this.g.textBaseline = 'middle';
      this.g.fillText(label, 0, 34);
      this.tText.needsUpdate = true;
    }
  }

  render(r: THREE.WebGLRenderer, target: THREE.WebGLRenderTarget) {
    for (const t of [this.raw, this.rt]) if (t.width !== target.width || t.height !== target.height) t.setSize(target.width, target.height);
    this.field.render(r, this.raw, 0, false);
    r.autoClear = false;
    r.setRenderTarget(this.raw);
    r.render(this.scene, this.camera);
    this.lens.render(r, this.rt, 0, false);
    r.autoClear = false;
    this.comp.render(r, target, 0, false);
  }

  dispose() {
    for (const o of [this.raw, this.rt, this.comp, this.field, this.lens, this.tText]) o.dispose();
    this.scene.traverse((o) => {
      if (!(o instanceof THREE.Mesh)) return;
      o.geometry.dispose();
      (o.material as THREE.Material).dispose();
    });
  }
}
