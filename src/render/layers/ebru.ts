import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import type { AudioFeatures } from '../../audio/audioEngine';
import { Bath, KIND, MAX_STROKES } from '../../ebru/bath';
import { clamp, lerp, smoothstep } from '../../util/math';
import { Pass, makeRT } from '../pass';
import { PRINT_COMP } from './popup';
import { BAKE_FRAG, LIVE_FRAG, SKY_FRAG, TULIP_FRAG, TULIP_VERT, WATER_FRAG, WATER_VERT, WOOD_FRAG, WOOD_VERT } from './ebruShaders';

export const EBRU_CAMS = ['TOP', 'TRAY', 'SKIM', 'FIELD', 'OVER'] as const;
export type EbruCam = (typeof EBRU_CAMS)[number];
const BANDS = 24, TULIPS = 110, TRAY = { x: 1.9, z: 1.25 };
// indigo, ox blood, ochre, green, chalk, soot
const DAY = [0x16307a, 0xa3161f, 0xe09a1e, 0x1f7355, 0xf4ead2, 0x1b1a22], NIGHT = [0x05060d, 0xd9a02c, 0x0a1026, 0x7a5312, 0x04050a, 0xf6d98a];

/** EBRU: the drums let ink fall on water and comb it. At the drop the tray floods and tulips of the same pattern grow. */
export class Ebru {
  cam: EbruCam = 'TOP';
  night = 0;
  /** 0 = tray on a table, 1 = the water is everywhere */
  flood = 0;
  grow = 0;
  readonly bath = new Bath();
  bakes = 0;

  private time = 0;
  private camT = 0;
  private bars = 0;
  private peak = 0.3;
  private bands = new Float32Array(BANDS);
  private bandMap = new THREE.DataTexture(this.bands, BANDS, 1, THREE.RedFormat, THREE.FloatType);
  private scene = new THREE.Scene();
  private camera = new THREE.PerspectiveCamera(40, 1, 0.03, 80);
  private look = new THREE.Vector3();
  private tray: THREE.Mesh;
  private comb: THREE.Mesh;
  private needle: THREE.Mesh;
  private tulips: THREE.Mesh;
  private base = [0, 1].map(() => makeRT(2048, 2048));
  private live = makeRT(1024, 1024);
  private rt = makeRT(2, 2, { samples: 4, depth: true });
  private inks = DAY.map((c) => new THREE.Color(c));
  private marble: Record<string, THREE.IUniform>;
  private u: Record<string, THREE.IUniform>;
  private bake: Pass;
  private alive: Pass;
  private sky: Pass;
  private comp = new Pass(PRINT_COMP, { tMap: { value: this.rt.texture }, uFade: { value: 1 } }, { blending: THREE.AdditiveBlending, transparent: true });
  private fresh = true;
  private pending = 0;

  constructor() {
    const f = (v = 0) => ({ value: v }), v4 = () => Array.from({ length: MAX_STROKES }, () => new THREE.Vector4());
    for (const t of this.base) {
      t.texture.wrapS = t.texture.wrapT = THREE.MirroredRepeatWrapping;
      t.texture.minFilter = t.texture.magFilter = THREE.LinearFilter;
    }
    this.live.texture.wrapS = this.live.texture.wrapT = THREE.MirroredRepeatWrapping;
    this.live.texture.generateMipmaps = true;
    this.live.texture.minFilter = THREE.LinearMipmapLinearFilter;
    this.live.texture.magFilter = THREE.LinearFilter;
    this.live.texture.anisotropy = 8;
    this.marble = { uA: { value: v4() }, uB: { value: v4() }, uCount: f(), tBase: { value: this.base[0].texture }, uInk: { value: this.inks }, uSway: { value: new THREE.Vector4() } };
    this.u = { uEye: { value: new THREE.Vector3() }, uPaper: { value: new THREE.Color(0xf3e8cf) }, uAccent: { value: new THREE.Color() }, uNight: f(), uTime: f(), uFlood: f(), uKick: f(), uGrow: f(), tLive: { value: this.live.texture }, tBands: { value: this.bandMap }, uRing: { value: this.bath.rings.map(() => new THREE.Vector3(0, 0, 9)) }, uEdge: { value: new THREE.Vector2(TRAY.x, TRAY.z) }, uInk2: { value: this.inks } };
    this.bake = new Pass(BAKE_FRAG, this.marble);
    this.alive = new Pass(LIVE_FRAG, this.marble);
    this.sky = new Pass(SKY_FRAG, { ...this.u, uInv: { value: new THREE.Matrix4() } });
    const add = (g: THREE.BufferGeometry, v: string, p: string, extra = {}) => {
      const m = new THREE.Mesh(g, new THREE.ShaderMaterial({ vertexShader: v, fragmentShader: p, uniforms: { ...this.u, ...extra }, side: THREE.DoubleSide }));
      m.frustumCulled = false;
      this.scene.add(m);
      return m;
    };
    add(new THREE.PlaneGeometry(80, 80).rotateX(-Math.PI / 2), WATER_VERT, WATER_FRAG, this.marble);
    const wood = (g: THREE.BufferGeometry[], color: number) => add(mergeGeometries(g.map((q) => (q.index ? q.toNonIndexed() : q))), WOOD_VERT, WOOD_FRAG, { uMove: { value: new THREE.Matrix4() }, uWood: { value: new THREE.Color(color) } });
    const w = 0.09, { x, z } = TRAY;
    this.tray = wood([...[-1, 1].map((s) => new THREE.BoxGeometry(2 * x + 4 * w, 0.26, w * 2).translate(0, -0.04, s * (z + w))), ...[-1, 1].map((s) => new THREE.BoxGeometry(w * 2, 0.26, 2 * z).translate(s * (x + w), -0.04, 0)), new THREE.PlaneGeometry(30, 30).rotateX(-Math.PI / 2).translate(0, -0.17, 0)], 0x8a5a34);
    // the comb lies along x and is 0.26 a tooth; it is turned and stretched for each stroke
    this.comb = wood([new THREE.BoxGeometry(2.7, 0.07, 0.07).translate(0, 0.3, 0), ...Array.from({ length: 11 }, (_, i) => new THREE.CylinderGeometry(0.012, 0.004, 0.32, 6).translate((i - 5) * 0.26, 0.13, 0))], 0xc99a5b);
    this.needle = wood([new THREE.CylinderGeometry(0.012, 0.003, 0.25, 8).translate(0, 0.12, 0), new THREE.CylinderGeometry(0.03, 0.022, 0.55, 10).translate(0, 0.5, 0)], 0x3b2a20);
    const sheet = new THREE.PlaneGeometry(2, 1, 8, 16).translate(0, 0.5, 0), parts = [0, 1, 2, 3, 4, 5, 6, 7, 8], root: number[] = [], part: number[] = [];
    for (let i = 0; i < TULIPS; i++) {
      const r = 0.55 + 8.5 * Math.sqrt((i + 0.5) / TULIPS), a = i * 2.39996, chance = ((i + 1) * 0.61803) % 1;
      for (const k of parts) {
        root.push(Math.cos(a) * r, Math.sin(a) * r, 0.8 + 0.5 * chance, chance);
        part.push(k < 6 ? (k / 6) * Math.PI * 2 + chance * 6 : k < 8 ? k * 2.6 + chance * 9 : 0, k < 6 ? k % 2 : k < 8 ? 2 : 3);
      }
    }
    const g = new THREE.InstancedBufferGeometry().copy(sheet as unknown as THREE.InstancedBufferGeometry);
    g.setAttribute('aRoot', new THREE.InstancedBufferAttribute(new Float32Array(root), 4));
    g.setAttribute('aPart', new THREE.InstancedBufferAttribute(new Float32Array(part), 2));
    g.instanceCount = TULIPS * parts.length;
    this.tulips = add(g, TULIP_VERT, TULIP_FRAG);
  }

  update(a: AudioFeatures, dt: number, aspect: number, _fg: THREE.Color, accent: THREE.Color, accent2: THREE.Color, opacity: number, safe: boolean) {
    dt = Math.min(dt, 0.05);
    const ease = (from: number, to: number, tau: number) => lerp(from, to, 1 - Math.exp(-dt / tau)), drop = a.state === 'drop', rest = a.state === 'breakdown';
    this.time += dt;
    this.camT += dt;
    this.peak = Math.max(this.peak * Math.exp(-dt / 6), 0.25);
    for (let i = 0; i < BANDS; i++) {
      const s = a.spectrum[Math.floor(100 * (i / BANDS) ** 1.5)];
      this.peak = Math.max(this.peak, s);
      const v = smoothstep(0.25, 1, s / this.peak);
      this.bands[i] = ease(this.bands[i], v, v > this.bands[i] ? 0.05 : 0.22);
    }
    this.bandMap.needsUpdate = true;
    this.bath.update(a, dt);
    this.night = ease(this.night, rest ? 1 : 0, rest ? 1 : 0.35);
    this.flood = ease(this.flood, drop ? 1 : 0, drop ? 0.25 : 0.7);
    this.grow = drop ? Math.min(this.grow + dt * 0.75, 1.3) : Math.max(0, this.grow - dt * (rest ? 0.25 : 1));
    this.direct(a);
    this.place(aspect);
    const u = this.u, m = this.marble, soft = safe ? 0.6 : 1;
    this.bath.strokes.forEach((s, i) => {
      m.uA.value[i].fromArray(s.a);
      m.uB.value[i].fromArray(s.b);
    });
    m.uCount.value = this.bath.strokes.length;
    this.pending = this.bath.ready();
    const build = a.state === 'build' ? a.buildup : 0;
    m.uSway.value.set(0.012 + 0.05 * build, 0.004 * a.bass + 0.012 * build * a.kick, this.time, 0);
    // the show's own colours go into two of the six pots
    this.inks.forEach((c, i) => {
      c.set(DAY[i]);
      if (i === 1) c.lerp(accent, 0.55);
      if (i === 0) c.lerp(accent2, 0.3);
      c.lerp(new THREE.Color(NIGHT[i]), this.night);
    });
    this.bath.rings.forEach((r, i) => u.uRing.value[i].fromArray(r));
    u.uEye.value.copy(this.camera.position);
    u.uAccent.value.copy(accent);
    u.uNight.value = this.night;
    u.uTime.value = this.time;
    u.uFlood.value = this.flood;
    u.uKick.value = a.kick * soft;
    u.uGrow.value = this.grow;
    const edge = this.flood ** 3 * 38;
    u.uEdge.value.set(TRAY.x + edge, TRAY.z + edge);
    this.tulips.visible = this.grow > 0;
    this.tools();
    this.sky.u.uInv.value.multiplyMatrices(this.camera.matrixWorld, this.camera.projectionMatrixInverse);
    this.comp.u.uFade.value = opacity;
  }

  private tools() {
    const move = (m: THREE.Mesh) => ((m.material as THREE.ShaderMaterial).uniforms.uMove.value as THREE.Matrix4), s = this.bath.tool, here = this.flood < 0.3;
    move(this.tray).makeTranslation(0, -1.2 * this.flood, 0);
    this.tray.visible = this.flood < 0.9;
    this.comb.visible = !!s && here && s.a[0] === KIND.comb;
    this.needle.visible = !!s && here && s.a[0] !== KIND.comb;
    if (!s) return;
    const t = clamp(s.age / s.time, 0, 1), k = t * t * (3 - 2 * t), up = 0.35 * Math.max(0, (s.age - s.time) / 0.1);
    if (s.a[0] === KIND.comb) {
      const wide = s.a[3] / 0.26, along = (k - 0.5) * 2;
      // teeth stand where the lines are: across the way the comb is pulled
      move(this.comb).makeRotationY(Math.atan2(s.b[0], -s.b[1])).scale(new THREE.Vector3(wide * (Math.abs(s.b[0]) > 0.5 ? 0.42 : 1), 1, 1)).setPosition(s.b[0] * along * 1.6 + (s.b[0] ? 0 : s.a[1]), up, -s.b[1] * along);
    } else {
      const a = k * Math.PI * 4 * Math.sign(s.b[2] || 1), spin = s.a[0] === KIND.swirl, r = 0.3 * (1 - k);
      move(this.needle).makeRotationZ(-0.35).setPosition(s.a[1] + (spin ? Math.cos(a) * r : s.b[0] * (k - 0.3) * 0.7), up, -s.a[2] + (spin ? Math.sin(a) * r : -s.b[1] * (k - 0.3) * 0.7));
    }
  }

  private direct(a: AudioFeatures) {
    if (a.barHit) this.bars++;
    if (a.dropHit) return this.setCam('OVER');
    const next: readonly EbruCam[] = a.state === 'drop' ? ['OVER', 'FIELD'] : a.state === 'build' ? ['TOP'] : ['TOP', 'TRAY', 'SKIM'];
    if (!next.includes(this.cam)) this.setCam(next[0]);
    else if (this.bars >= 4 && this.camT > 6) this.setCam(next[(next.indexOf(this.cam) + 1) % next.length]);
  }
  private setCam(c: EbruCam) {
    this.cam = c;
    this.camT = 0;
    this.bars = 0;
  }

  private place(aspect: number) {
    const c = this.camera, t = this.camT, L = this.look, wide = Math.max(1, 1.5 / aspect);
    c.up.set(0, 1, 0);
    let fov = 40;
    L.set(0, 0, 0);
    if (this.cam === 'TOP') {
      // straight down, turning like someone who walks round the table
      const s = 0.12 * Math.sin(t * 0.2);
      c.position.set(0.001, (3.35 - 0.05 * t) * wide, 0.25);
      c.up.set(s, 0, -1);
    } else if (this.cam === 'TRAY') {
      const an = 0.5 * Math.sin(t * 0.14 + 0.4);
      c.position.set(Math.sin(an) * 3.6 * wide, 2.1, Math.cos(an) * 3.6 * wide);
    } else if (this.cam === 'SKIM') {
      c.position.set(-0.9 + 0.12 * t, 0.42, 1.15);
      L.set(-0.35 + 0.12 * t, 0, 0.1);
      fov = 38;
    } else if (this.cam === 'FIELD') {
      // between the stems
      c.position.set(3.2 * Math.sin(t * 0.16), 0.55 + 0.1 * t, 4.6 - 0.35 * t);
      L.set(0, 1.0, -1.5);
      fov = 58;
    } else {
      const an = -0.4 + 0.14 * t, r = lerp(3.4, 6.6, smoothstep(0, 5, t)) * wide;
      c.position.set(Math.sin(an) * r, lerp(3.2, 2.5, smoothstep(0, 5, t)), Math.cos(an) * r);
      L.set(0, 0.6, 0);
      fov = 48;
    }
    c.fov = fov;
    c.aspect = aspect;
    c.lookAt(L);
    c.updateProjectionMatrix();
    c.updateMatrixWorld();
  }

  render(r: THREE.WebGLRenderer, target: THREE.WebGLRenderTarget) {
    if (this.rt.width !== target.width || this.rt.height !== target.height) this.rt.setSize(target.width, target.height);
    const m = this.marble;
    if (this.fresh) {
      // an empty bath: only the size, a pale yellow
      this.fresh = false;
      const old = r.getClearColor(new THREE.Color()), alpha = r.getClearAlpha();
      r.setClearColor(0xe9d9ae, 1);
      r.setRenderTarget(this.base[0]);
      r.clear();
      r.setClearColor(old, alpha);
    }
    if (this.pending) {
      m.uCount.value = this.pending;
      this.bake.render(r, this.base[1]);
      this.base.reverse();
      m.tBase.value = this.base[0].texture;
      this.bath.baked(this.pending);
      this.bakes++;
      this.pending = 0;
      this.bath.strokes.forEach((s, i) => {
        m.uA.value[i].fromArray(s.a);
        m.uB.value[i].fromArray(s.b);
      });
      m.uCount.value = this.bath.strokes.length;
    }
    this.alive.render(r, this.live);
    r.setRenderTarget(this.rt);
    r.clear();
    this.sky.render(r, this.rt, 0, false);
    r.autoClear = false;
    r.render(this.scene, this.camera);
    this.comp.render(r, target, 0, false);
  }

  dispose() {
    for (const o of [this.bake, this.alive, this.sky, this.comp, ...this.base, this.live, this.rt, this.bandMap]) o.dispose();
    for (const m of this.scene.children as THREE.Mesh[]) {
      m.geometry.dispose();
      (m.material as THREE.Material).dispose();
    }
  }
}
