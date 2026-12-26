import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import type { AudioFeatures } from '../../audio/audioEngine';
import { clamp, lerp, smoothstep } from '../../util/math';
import { FIGURES, arch, cutGlass, glassGeometry } from '../../vitray/glass';
import { Pass, makeRT } from '../pass';
import { PRINT_COMP } from './popup';
import { DUST_FRAG, DUST_VERT, FLAME_FRAG, FLAME_VERT, MERGE_FRAG, SHAFT_FRAG, SHARD_FRAG, SHARD_VERT, SKY_FRAG, STONE_FRAG, STONE_VERT } from './vitrayShaders';

export const VITRAY_CAMS = ['NAVE', 'WINDOW', 'FLOOR', 'CHASE', 'UNDER'] as const;
export type VitrayCam = (typeof VITRAY_CAMS)[number];
const BANDS = 24, CANDLES = 48;

/** VITRAY: light through stained glass saints of the disco. The drop blows the window out and the glass becomes a dragon. */
export class Vitray {
  cam: VitrayCam = 'NAVE';
  night = 0;
  figure = 0;
  /** 0 = all glass sits in the window, 1 = none */
  out = 0;
  /** seconds since the window broke */
  burst = 9;

  private time = 0;
  private beats = 0;
  private camT = 0;
  private bars = 0;
  private fly = 0;
  private ring = 9;
  private loose = 0;
  private voice = 0;
  private day = 0.7;
  private peak = 0.3;
  private bands = new Float32Array(BANDS);
  private bandMap = new THREE.DataTexture(this.bands, BANDS, 1, THREE.RedFormat, THREE.FloatType);
  private scene = new THREE.Scene();
  private panes = new THREE.Scene();
  private windows: THREE.Mesh[] = [];
  private flat: THREE.Mesh[] = [];
  private camera = new THREE.PerspectiveCamera(50, 1, 0.1, 80);
  private ortho = new THREE.OrthographicCamera(-4, 4, 14, 2, 0, 2);
  private look = new THREE.Vector3();
  private rt = makeRT(2, 2, { samples: 4, depth: true });
  private win = makeRT(512, 768, { depth: true });
  private shaft = makeRT(2, 2);
  private out2 = makeRT(2, 2);
  private shafts: Pass;
  private merge = new Pass(MERGE_FRAG, { tBase: { value: this.rt.texture }, tShaft: { value: this.shaft.texture } });
  private comp = new Pass(PRINT_COMP, { tMap: { value: this.out2.texture }, uFade: { value: 1 } }, { blending: THREE.AdditiveBlending, transparent: true });
  private u: Record<string, THREE.IUniform>;

  constructor() {
    const f = (v = 0) => ({ value: v }), v3 = () => ({ value: new THREE.Vector3() }), col = () => ({ value: new THREE.Color() });
    this.rt.depthTexture = new THREE.DepthTexture(2, 2);
    this.win.texture.generateMipmaps = true;
    this.win.texture.minFilter = THREE.LinearMipmapLinearFilter;
    this.ortho.position.z = 1;
    this.ortho.updateMatrixWorld();
    this.u = { tBands: { value: this.bandMap }, tWindow: { value: this.win.texture }, uSun: v3(), uEye: v3(), uCamX: v3(), uTime: f(), uOut: f(), uBurst: f(9), uFly: f(), uFlap: f(), uVoice: f(), uLoose: f(), uKick: f(), uRing: f(9), uDay: f(), uNight: f(), uCandle: f(), uSize: f(1), uTintA: col(), uTintB: col(), uFlat: f() };
    const add = (g: THREE.BufferGeometry, v: string, p: string, extra = {}, scene = this.scene, uniforms = {}) => {
      const m = new THREE.Mesh(g, new THREE.ShaderMaterial({ vertexShader: v, fragmentShader: p, uniforms: { ...this.u, ...uniforms }, side: THREE.DoubleSide, ...extra }));
      m.frustumCulled = false;
      scene.add(m);
      return m;
    };
    FIGURES.forEach((_, i) => {
      const g = glassGeometry(cutGlass(i));
      this.windows.push(add(g, SHARD_VERT, SHARD_FRAG));
      this.flat.push(add(g, SHARD_VERT, SHARD_FRAG, {}, this.panes, { uFlat: f(1) }));
    });
    add(church(), STONE_VERT, STONE_FRAG);
    // what the sun does where glass is missing
    const hole = new THREE.ShapeGeometry(new THREE.Shape(arch().map(([x, y]) => new THREE.Vector2(x, y)))).translate(0, 2, -0.3);
    add(hole, STONE_VERT, SKY_FRAG);
    add(hole, STONE_VERT, SKY_FRAG, {}, this.panes);
    const additive = { blending: THREE.AdditiveBlending, transparent: true, depthWrite: false };
    const dust = new THREE.BufferGeometry(), n = 700;
    dust.setAttribute('position', new THREE.Float32BufferAttribute(new Float32Array(n * 3), 3));
    dust.setAttribute('aAt', new THREE.Float32BufferAttribute(Float32Array.from({ length: n * 3 }, () => Math.random()), 3));
    const motes = new THREE.Points(dust, new THREE.ShaderMaterial({ vertexShader: DUST_VERT, fragmentShader: DUST_FRAG, uniforms: this.u, ...additive }));
    motes.frustumCulled = false;
    this.scene.add(motes);
    const flames = new THREE.InstancedBufferGeometry().copy(new THREE.PlaneGeometry(1, 1) as unknown as THREE.InstancedBufferGeometry);
    flames.setAttribute('aCandle', new THREE.InstancedBufferAttribute(Float32Array.from({ length: CANDLES * 4 }, (_, i) => candle(Math.floor(i / 4))[i % 4]), 4));
    flames.instanceCount = CANDLES;
    add(flames, FLAME_VERT, FLAME_FRAG, additive);
    this.shafts = new Pass(SHAFT_FRAG, { ...this.u, tDepth: { value: this.rt.depthTexture }, uInv: { value: new THREE.Matrix4() }, uSeed: f(), uDust: f(1) });
  }

  update(a: AudioFeatures, dt: number, aspect: number, _fg: THREE.Color, accent: THREE.Color, accent2: THREE.Color, opacity: number, safe: boolean) {
    dt = Math.min(dt, 0.05);
    const ease = (from: number, to: number, tau: number) => lerp(from, to, 1 - Math.exp(-dt / tau)), bpm = clamp(a.bpm || 120, 60, 200), build = a.state === 'build', drop = a.state === 'drop', rest = a.state === 'breakdown', soft = safe ? 0.6 : 1;
    this.time += dt;
    this.camT += dt;
    this.beats += (dt * bpm) / 60;
    this.peak = Math.max(this.peak * Math.exp(-dt / 6), 0.25);
    for (let i = 0; i < BANDS; i++) {
      const s = a.spectrum[Math.floor(100 * (i / BANDS) ** 1.5)];
      this.peak = Math.max(this.peak, s);
      const v = smoothstep(0.25, 1, s / this.peak);
      this.bands[i] = ease(this.bands[i], v, v > this.bands[i] ? 0.03 : 0.2);
    }
    this.bandMap.needsUpdate = true;
    this.ring = a.kickHit ? 0 : this.ring + dt * 9;
    this.burst += dt;
    if (a.dropHit || (drop && this.out < 0.01)) {
      this.burst = 0;
      this.out = 1;
      this.fly = 0;
    }
    if (!drop && this.out > 0) {
      // the glass goes back, slowly, and makes another picture
      if (this.out === 1) this.figure = (this.figure + 1) % FIGURES.length;
      this.out = Math.max(0, this.out - dt / (rest ? 6 : 2.5));
    }
    this.fly += dt * (bpm / 120) * 0.85;
    this.loose = ease(this.loose, build ? 0.25 + 0.75 * a.buildup : 0, 0.25);
    this.voice = ease(this.voice, a.mid, 0.05);
    this.night = ease(this.night, rest ? 1 : 0, rest ? 1 : 0.4);
    this.day = ease(this.day, rest ? 0.3 : build ? 0.8 + 0.5 * a.buildup : drop ? 1.15 : 0.85, 0.35);
    this.direct(a);
    this.place(aspect);
    this.windows.forEach((m, i) => (m.visible = this.flat[i].visible = i === this.figure));
    const u = this.u, t = this.time;
    u.uTime.value = t;
    u.uSun.value.set(0.16 * Math.sin(t * 0.07), -0.4 - 0.05 * Math.sin(t * 0.05), 0.9).normalize();
    u.uEye.value.copy(this.camera.position);
    u.uCamX.value.setFromMatrixColumn(this.camera.matrixWorld, 0);
    u.uOut.value = this.out;
    u.uBurst.value = this.burst;
    u.uFly.value = this.fly;
    // one stroke of the wings a beat, down on the drum
    u.uFlap.value = Math.cos(this.beats * Math.PI * 2) * 0.55 + 0.25;
    u.uVoice.value = this.voice;
    u.uLoose.value = this.loose;
    u.uKick.value = a.kick * soft;
    u.uRing.value = this.ring;
    u.uDay.value = this.day * (1 + 0.25 * a.kick * soft);
    u.uNight.value = this.night;
    u.uCandle.value = Math.max(this.night, 0.12);
    u.uTintA.value.copy(accent);
    u.uTintB.value.copy(accent2);
    const s = this.shafts.u;
    s.uInv.value.multiplyMatrices(this.camera.matrixWorld, this.camera.projectionMatrixInverse);
    s.uSeed.value = (t * 7.3) % 1;
    // a hole gives far more light than coloured glass
    s.uDust.value = lerp(this.cam === 'WINDOW' ? 0.8 : 1.6, 1.15, smoothstep(0, 1, this.out)) * (1 - 0.45 * this.loose);
    this.comp.u.uFade.value = opacity;
  }

  private direct(a: AudioFeatures) {
    if (a.barHit) this.bars++;
    if (a.dropHit) return this.setCam('NAVE');
    if (a.state === 'build') {
      if (this.cam !== 'WINDOW') this.setCam('WINDOW');
      return;
    }
    const next: readonly VitrayCam[] = a.state === 'drop' ? ['NAVE', 'CHASE', 'UNDER'] : a.state === 'breakdown' ? ['NAVE', 'FLOOR', 'WINDOW'] : ['NAVE', 'FLOOR', 'WINDOW', 'UNDER'];
    if (!next.includes(this.cam)) this.setCam(next[0]);
    else if (this.bars >= 4 && this.camT > 6) this.setCam(next[(next.indexOf(this.cam) + 1) % next.length]);
  }
  private setCam(c: VitrayCam) {
    this.cam = c;
    this.camT = 0;
    this.bars = 0;
  }
  private path(s: number) {
    return new THREE.Vector3(1.7 * Math.sin(s), 7.6 + 2.2 * Math.sin(s * 0.73 + 0.8), 11 + 6 * Math.sin(s * 0.47));
  }

  private place(aspect: number) {
    const c = this.camera, t = this.camT, L = this.look, tall = Math.max(1, 1.2 / aspect);
    let fov = 52;
    if (this.cam === 'NAVE') {
      c.position.set(2.4 * Math.sin(t * 0.12 + 0.5), 2.6 + 0.12 * t, 27 - 0.35 * t);
      L.set(0, 7.0 + 1.1 * this.out, 4);
      fov = 52 + 12 * smoothstep(0, 1, this.out);
    } else if (this.cam === 'WINDOW') {
      fov = 48;
      c.position.set(1.8 * Math.sin(t * 0.2 + 0.4), 6.6, 15.5 - 0.35 * t);
      L.set(0, 7.9, 0);
    } else if (this.cam === 'FLOOR') {
      c.position.set(-5 + 0.25 * t, 1.1, 21);
      L.set(1, 3.4, 5);
      fov = 60;
    } else if (this.cam === 'CHASE') {
      // in front of the head, looking back at it with the light behind the wings
      const p = this.path(this.fly - 0.35);
      L.lerp(p, t < 0.05 ? 1 : 0.1);
      c.position.set(L.x * 0.4 + 3.4 * Math.sin(t * 0.5), clamp(L.y - 1.8, 1.5, 9), L.z + 8.5);
      fov = 60;
    } else {
      c.position.set(1.6 * Math.sin(t * 0.15), 0.9, 19 - 0.25 * t);
      L.set(0, 9.5, 8.5);
      fov = 66;
    }
    c.fov = Math.min(95, fov * tall);
    c.aspect = aspect;
    c.lookAt(L);
    c.updateProjectionMatrix();
    c.updateMatrixWorld();
  }

  render(r: THREE.WebGLRenderer, target: THREE.WebGLRenderTarget) {
    if (this.rt.width !== target.width || this.rt.height !== target.height) {
      for (const t of [this.rt, this.out2]) t.setSize(target.width, target.height);
      this.shaft.setSize(target.width >> 1, target.height >> 1);
      this.u.uSize.value = target.height;
    }
    r.setRenderTarget(this.win);
    r.clear();
    r.render(this.panes, this.ortho);
    r.setRenderTarget(this.rt);
    r.clear();
    r.render(this.scene, this.camera);
    this.shafts.render(r, this.shaft);
    this.merge.render(r, this.out2);
    this.comp.render(r, target, 0, false);
  }

  dispose() {
    for (const o of [this.shafts, this.merge, this.comp, this.rt, this.win, this.shaft, this.out2, this.bandMap]) o.dispose();
    for (const m of [...this.scene.children, ...this.panes.children] as THREE.Mesh[]) {
      m.geometry.dispose();
      (m.material as THREE.Material).dispose();
    }
  }
}

/** two rows on the steps of the altar; the last number is the band it burns with */
const candle = (i: number) => {
  const row = Math.floor(i / BANDS), k = i % BANDS;
  return [(k - 11.5) * 0.36 + row * 0.18, 1.45 - row * 0.5, 1.7 + row * 0.7, k];
};

/** nave, columns, pointed ribs, altar and the wax of the candles, all as one mesh */
function church() {
  const parts: THREE.BufferGeometry[] = [], add = (g: THREE.BufferGeometry) => {
    const q = g.index ? g.toNonIndexed() : g;
    q.deleteAttribute('uv');
    parts.push(q);
  };
  const wall = new THREE.Shape([[-11, 0], [11, 0], [11, 20], [-11, 20]].map(([x, y]) => new THREE.Vector2(x, y))), round = (d: number, y = 2) => arch(-d).map(([x, z]) => new THREE.Vector2(x, z + y));
  wall.holes.push(new THREE.Path(round(0)));
  add(new THREE.ExtrudeGeometry(wall, { depth: 0.8, bevelEnabled: false }).translate(0, 0, -0.75));
  // two mouldings round the window
  for (const [d, z] of [[0.25, 0.35], [0.6, 0.15]]) {
    const s = new THREE.Shape(round(d + 0.22));
    s.holes.push(new THREE.Path(round(d)));
    add(new THREE.ExtrudeGeometry(s, { depth: z, bevelEnabled: false }));
  }
  add(new THREE.PlaneGeometry(22, 44).rotateX(-Math.PI / 2).translate(0, 0, 21));
  for (const s of [-1, 1]) add(new THREE.PlaneGeometry(44, 20).rotateY(-s * Math.PI / 2).translate(s * 10.5, 10, 21));
  add(new THREE.PlaneGeometry(22, 20).rotateY(Math.PI).translate(0, 10, 34));
  for (const [y, z, d] of [[0.25, 2.2, 2.6], [0.7, 1.7, 1.5]]) add(new THREE.BoxGeometry(9.6, 0.5, d).translate(0, y, z));
  for (let i = 0; i < CANDLES; i++) {
    const [x, y, z] = candle(i), h = 0.42;
    add(new THREE.CylinderGeometry(0.06, 0.07, h, 8).translate(x, y - h / 2 - 0.02, z));
  }
  for (const z of [4.5, 11, 17.5, 24]) {
    for (const s of [-1, 1]) {
      // a bundle of thin columns
      for (let i = 0; i < 6; i++) add(new THREE.CylinderGeometry(0.2, 0.2, 9.5, 10).translate(s * 6.7 + Math.cos(i * 1.047) * 0.36, 4.75, z + Math.sin(i * 1.047) * 0.36));
      add(new THREE.CylinderGeometry(0.75, 0.95, 0.7, 12).translate(s * 6.7, 0.35, z));
      add(new THREE.CylinderGeometry(0.95, 0.6, 0.6, 12).translate(s * 6.7, 9.6, z));
    }
    const rib = (x: number, y: number, R: number, from: number, to: number, bend: (p: THREE.Vector3, t: number) => void) => {
      const pts = Array.from({ length: 13 }, (_, i) => {
        const t = i / 12, p = new THREE.Vector3(x + Math.cos(lerp(from, to, t)) * R, y + Math.sin(lerp(from, to, t)) * R, z);
        bend(p, t);
        return p;
      });
      add(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts), 16, 0.2, 7));
    };
    // ribs that cross the nave, and ribs that go diagonally to the next bay
    for (const s of [-1, 1]) for (const d of [0, 1]) rib(-s * 1.9, 9.6, 8.6, s > 0 ? 0 : Math.PI, s > 0 ? 1.348 : Math.PI - 1.348, (p, t) => void (p.z += d * 3.25 * t));
  }
  // the vault above the ribs
  for (const s of [-1, 1]) add(new THREE.CylinderGeometry(8.9, 8.9, 44, 18, 1, true, 0.215, 1.355).rotateX(-Math.PI / 2).applyMatrix4(new THREE.Matrix4().makeScale(s, 1, 1)).translate(-s * 1.9, 9.6, 21));
  const g = mergeGeometries(parts);
  parts.forEach((p) => p.dispose());
  return g;
}
