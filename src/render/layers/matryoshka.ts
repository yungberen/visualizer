import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import type { AudioFeatures } from '../../audio/audioEngine';
import { HOME, LINE, ROW, SPLIT, THICK, pack, radius, size } from '../../matryoshka/nest';
import { clamp, lerp, rng, smoothstep } from '../../util/math';
import { Pass, makeRT } from '../pass';
import { DOLL_FRAG, DOLL_VERT, FLOOR_FRAG, FLOOR_VERT, PETAL_FRAG, PETAL_VERT, SHADE_FRAG, SHADE_VERT, WALL_FRAG } from './matryoshkaShaders';
import { PRINT_COMP } from './popup';

export const MATRYOSHKA_CAMS = ['ROW', 'FACE', 'DIVE', 'CROWD', 'SLEEP'] as const;
export type MatryoshkaCam = (typeof MATRYOSHKA_CAMS)[number];
const BANDS = 24, KINDS = 6, RINGS = [1, 9, 16, 23, 30, 37], CROWD = RINGS.reduce((a, b) => a + b, 0), MAX = CROWD * 2, V = THREE.Vector3, TOP = LINE[LINE.length - 1][1];
/** how much smaller the next doll is, in the dive and in the crowd */
const Q = 0.7;

interface Doll { x: number; y: number; z: number; s: number; yaw: number; tilt: number; squash: number; open: number; kind: number; seed: number; sing: number; awake: number }

/** MATRYOSHKA: singing nesting dolls. They pack themselves, and at the drop every opened doll holds a stranger one. */
export class Matryoshka {
  cam: MatryoshkaCam = 'ROW';
  packed = 0;
  /** dolls opened in this dive */
  depth = 0;
  count = 0;

  private time = 0;
  private beats = 0;
  private bars = 0;
  private camT = 0;
  private dropBeats = -1;
  private peak = 0.3;
  private bands = new Float32Array(BANDS);
  private random = rng(77);
  private crowd: { ring: number; a: number; r: number; seed: number; kind: number; s: number }[] = [];
  private u: Record<string, THREE.IUniform>;
  private mirrored: Record<string, THREE.IUniform>;
  private scene = new THREE.Scene();
  private camera = new THREE.PerspectiveCamera(30, 1, 0.05, 200);
  private halves: THREE.InstancedMesh[] = [];
  private mirror = new THREE.Group();
  private shade: THREE.InstancedMesh;
  private floor: THREE.Mesh;
  private petals: THREE.Mesh;
  private data = new THREE.InstancedBufferAttribute(new Float32Array(MAX * 4), 4);
  private m = new THREE.Matrix4();
  private lid = new THREE.Matrix4();
  private rt = makeRT(2, 2, { samples: 4, depth: true, type: THREE.UnsignedByteType });
  private wall: Pass;
  private comp = new Pass(PRINT_COMP, { tMap: { value: this.rt.texture }, uFade: { value: 1 } }, { blending: THREE.AdditiveBlending, transparent: true });

  constructor() {
    const n = (value: unknown) => ({ value }), R = this.random;
    this.u = { uTime: n(0), uBeat: n(0), uKick: n(0), uNight: n(0), uFade: n(1), uAspect: n(1), uDive: n(0), uZoom: n(0), uMirror: n(0), uBurst: n(0), uTurn: n(0), uBands: n(this.bands) };
    this.mirrored = { ...this.u, uMirror: n(1) };
    this.data.setUsage(THREE.DynamicDrawUsage);
    this.mirror.scale.y = -1;
    const paint = (uniforms: Record<string, THREE.IUniform>) => new THREE.ShaderMaterial({ vertexShader: DOLL_VERT, fragmentShader: DOLL_FRAG, uniforms, side: THREE.DoubleSide }), mats = [paint(this.u), paint(this.mirrored)];
    for (const top of [false, true]) {
      const g = half(top);
      g.setAttribute('aD', this.data);
      const x = new THREE.InstancedMesh(g, mats[0], MAX), y = new THREE.InstancedMesh(g, mats[1], MAX);
      y.instanceMatrix = x.instanceMatrix;
      x.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
      x.frustumCulled = y.frustumCulled = false;
      this.halves.push(x, y);
      this.scene.add(x);
      this.mirror.add(y);
    }
    const clear = { transparent: true, depthWrite: false };
    this.floor = new THREE.Mesh(new THREE.PlaneGeometry(90, 90).rotateX(-Math.PI / 2), new THREE.ShaderMaterial({ vertexShader: FLOOR_VERT, fragmentShader: FLOOR_FRAG, uniforms: this.u, ...clear }));
    this.shade = new THREE.InstancedMesh(new THREE.PlaneGeometry(2, 2).rotateX(-Math.PI / 2), new THREE.ShaderMaterial({ vertexShader: SHADE_VERT, fragmentShader: SHADE_FRAG, uniforms: this.u, ...clear }), MAX);
    this.shade.frustumCulled = false;
    const quad = new THREE.InstancedBufferGeometry(), sq = new THREE.PlaneGeometry(2, 2, 1, 1), many = 130;
    quad.index = sq.index;
    quad.setAttribute('position', sq.getAttribute('position'));
    quad.setAttribute('aS', new THREE.InstancedBufferAttribute(new Float32Array(Array.from({ length: many * 4 }, () => R())), 4));
    quad.instanceCount = many;
    this.petals = new THREE.Mesh(quad, new THREE.ShaderMaterial({ vertexShader: PETAL_VERT, fragmentShader: PETAL_FRAG, uniforms: this.u, side: THREE.DoubleSide }));
    this.petals.frustumCulled = false;
    this.scene.add(this.petals);
    this.floor.renderOrder = 1;
    this.shade.renderOrder = 2;
    for (const x of [this.halves[0], this.halves[2]]) x.renderOrder = 3;
    this.scene.add(this.mirror, this.floor, this.shade);
    RINGS.forEach((many, ring) => {
      for (let i = 0; i < many; i++) this.crowd.push({ ring, a: ((i + 0.5 * (ring % 2)) / many) * Math.PI * 2, r: ring * 2.15, seed: R(), kind: ring === 0 ? 0 : (i + ring) % 3 ? 0 : 1 + Math.floor(R() * 5), s: ring === 0 ? 1.7 : 0.72 + 0.25 * R() });
    });
    this.wall = new Pass(WALL_FRAG, this.u);
  }

  update(a: AudioFeatures, dt: number, aspect: number, _fg: THREE.Color, _accent: THREE.Color, _accent2: THREE.Color, opacity: number, safe: boolean) {
    dt = Math.min(dt, 0.05);
    const ease = (from: number, to: number, tau: number) => lerp(from, to, 1 - Math.exp(-dt / tau)), beat = (dt * clamp(a.bpm || 120, 60, 200)) / 60, build = a.state === 'build' ? a.buildup : 0, drop = a.state === 'drop', rest = a.state === 'breakdown', kick = a.kick * (safe ? 0.7 : 1), u = this.u;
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
    // the last ones are in just before the drop, however fast the build-up climbs
    const want = drop ? 0 : smoothstep(0.05, 0.93, build);
    this.packed = drop ? 0 : this.packed + clamp(want - this.packed, -dt * 0.8, dt * 1.1);

    if (a.barHit) this.bars++;
    if (drop) this.setCam(this.dropBeats % 32 < 16 ? 'DIVE' : 'CROWD');
    else if (rest) this.setCam('SLEEP');
    else if (build) this.setCam('ROW');
    else if (this.cam !== 'ROW' && this.cam !== 'FACE') this.setCam('ROW');
    else if (this.bars >= 4 && this.camT > 7) this.setCam(this.cam === 'ROW' ? 'FACE' : 'ROW');

    this.count = 0;
    if (this.cam === 'DIVE') this.dive();
    else if (this.cam === 'CROWD') this.party();
    else this.row(build, rest);
    for (const x of this.halves) x.count = this.count;
    this.halves[0].instanceMatrix.needsUpdate = this.halves[2].instanceMatrix.needsUpdate = this.data.needsUpdate = this.shade.instanceMatrix.needsUpdate = true;
    this.shade.count = this.count;
    this.floor.visible = this.shade.visible = this.cam !== 'DIVE';
    this.petals.visible = !this.floor.visible;
    // nobody sees the reflections between a hundred dolls
    this.mirror.visible = this.floor.visible && this.cam !== 'CROWD';

    u.uTime.value = this.time;
    u.uBeat.value = this.beats;
    u.uKick.value = kick;
    u.uNight.value = ease(u.uNight.value, rest ? 1 : 0, drop ? 0.1 : 0.7);
    u.uAspect.value = aspect;
    u.uDive.value = this.cam === 'DIVE' ? 1 : 0;
    this.comp.u.uFade.value = opacity;
    this.aim(aspect, build);
  }
  private setCam(c: MatryoshkaCam) {
    if (this.cam === c) return;
    this.cam = c;
    this.camT = 0;
    this.bars = 0;
  }

  private put(d: Doll) {
    const i = this.count++, w = 1 + 0.5 * d.squash, m = this.m.compose(new V(d.x, d.y, d.z), new THREE.Quaternion().setFromEuler(new THREE.Euler(0, d.yaw, d.tilt, 'ZYX')), new V(d.s * w, d.s * (1 - d.squash), d.s * w));
    this.halves[0].setMatrixAt(i, m);
    // the lid turns round its left edge, as if somebody lifts it
    this.lid.makeTranslation(-0.5 * d.open, SPLIT + 1.5 * d.open, -0.35 * d.open).multiply(new THREE.Matrix4().makeRotationZ(0.75 * d.open)).multiply(new THREE.Matrix4().makeTranslation(0, -SPLIT, 0)).premultiply(m);
    this.halves[2].setMatrixAt(i, this.lid);
    this.data.setXYZW(i, d.kind, d.seed, d.sing, d.awake);
    const k = d.s * lerp(1.25, 0.8, clamp(d.y / 3));
    this.shade.setMatrixAt(i, new THREE.Matrix4().compose(new V(d.x, 0.004 + i * 0.00002, d.z), new THREE.Quaternion(), new V(k, 1, k)));
  }

  private row(build: number, rest: boolean) {
    const places = pack(this.packed), phase = this.beats % 1;
    places.forEach((p, k) => {
      // big ones sing low, small ones high
      const v = this.bands[Math.min(BANDS - 1, Math.floor(k * 3.3))], hop = rest || p.y > 0.01 ? 0 : Math.abs(Math.sin(Math.PI * (this.beats + (k % 2) * 0.5))) * 0.22 * (0.3 + v) * (1 - build * 0.5), land = rest ? 0 : 0.10 * (0.4 + v) * Math.max(0, 1 - 5 * ((phase + (k % 2) * 0.5) % 1)), host = k ? places[k - 1] : null;
      if (p.inside && host && host.open < 0.01) return;
      const shake = k ? 0 : this.packed ** 6 * 0.05 * Math.sin(this.time * 55);
      this.put({ x: p.x + shake, y: p.y + hop, z: 0.25 * Math.cos(k * 1.3) * (1 - this.packed), s: size(k), yaw: rest ? 0.12 * Math.sin(k * 5) : 0.35 * Math.sin(this.beats * Math.PI * 0.25 + k * 0.6), tilt: rest ? 0.05 * Math.sin(this.time * 0.9 + k) : 0.09 * Math.sin(Math.PI * (this.beats + k * 0.5)) * (0.4 + v), squash: land + (k ? 0 : 0.05 * this.packed * Math.abs(Math.sin(this.beats * Math.PI * 2))), open: p.open * 0.75, kind: 0, seed: ((k * 2 + 0.5) / 6) % 1, sing: k === ROW - 1 && rest ? 0.25 + 0.6 * v : v, awake: k === ROW - 1 ? 1 : 0 });
    });
  }

  private dive() {
    const b = this.dropBeats % 32, t = (b % 2) / 2, z = Math.floor(b / 2) + smoothstep(0, 0.55, t);
    this.depth = z;
    this.u.uBurst.value = t;
    this.u.uTurn.value = Math.floor(b / 2);
    for (let i = Math.max(0, Math.floor(z) - 1); i < Math.floor(z) + 3; i++) {
      const e = z - i, open = clamp(e) * 1.7;
      if (e > 1.35) continue;
      const s = 1.75 * Q ** -e, v = this.bands[(i * 5) % 12];
      // the opened shell falls away under the next doll
      this.put({ x: 0, y: -2.6 * clamp(e) ** 1.5 * s, z: 0, s, yaw: e > -0.02 ? 0.25 * Math.sin(b * Math.PI) * (1 - clamp(e)) : 0, tilt: 0.06 * Math.sin(b * Math.PI) * (1 - clamp(e)), squash: e > -0.05 && e < 0.4 ? 0.09 * Math.exp(-6 * (b % 1)) : 0, open, kind: i % KINDS, seed: (i * 0.29) % 1, sing: clamp(0.25 + v), awake: 1 });
    }
    this.u.uZoom.value = z * 0.7 + this.time * 0.08;
  }

  private party() {
    const b = this.dropBeats;
    for (const c of this.crowd) {
      const wave = b - c.ring * 0.25, t = ((wave % 1) + 1) % 1, v = this.bands[(c.ring * 4) % BANDS], hop = Math.sin(Math.PI * t) * (0.45 + 0.8 * v), w = c.a + b * 0.05 * (c.ring % 2 ? 1 : -1), pops = (Math.floor(wave / 2) + Math.floor(c.seed * 8)) % 2 === 0, k = ((wave % 2) + 2) % 2 / 2, up = pops ? Math.sin(Math.PI * k) : 0;
      const d: Doll = { x: Math.sin(w) * c.r, y: hop, z: Math.cos(w) * c.r, s: c.s, yaw: c.ring ? w + 0.3 * Math.sin(b * Math.PI) : b * 0.8, tilt: 0.14 * Math.sin(Math.PI * (b + c.ring)), squash: 0.13 * Math.exp(-9 * t), open: up * 0.8, kind: c.kind, seed: c.seed, sing: clamp(0.3 + v), awake: 1 };
      this.put(d);
      if (up > 0.02) this.put({ ...d, y: d.y + up * c.s * 2.3, s: c.s * Q, squash: 0, open: 0, tilt: -d.tilt, kind: 1 + Math.floor(c.seed * 97) % 5, seed: (c.seed * 3.7) % 1 });
    }
  }

  private aim(aspect: number, build: number) {
    const c = this.camera, t = this.camT, look = new V(0, 1.4, 0), p = c.position;
    let fov = 30;
    if (this.cam === 'DIVE') {
      p.set(0.5 * Math.sin(this.time * 0.7), 2.1, 9.2);
      look.set(0, 1.85, 0);
    } else if (this.cam === 'CROWD') {
      const w = 0.25 * t, low = Math.floor(this.dropBeats / 8) % 2 === 1;
      if (low) { p.set(Math.sin(w) * 9, 2.6, Math.cos(w) * 9); look.set(0, 1.9, 0); } else { p.set(Math.sin(w) * 15, 10.5, Math.cos(w) * 15); look.set(0, 0.4, 0); }
      fov = 46;
    } else if (this.cam === 'FACE') {
      const x = lerp(-3.4, 3.4, smoothstep(0, 9, t));
      p.set(x + 0.6, 2.1, 7.2);
      look.set(x, lerp(1.9, 0.9, smoothstep(0, 9, t)), 0);
    } else if (this.cam === 'SLEEP') {
      // slowly over to the small one that is still singing
      const k = smoothstep(3, 14, t), x = HOME[ROW - 1];
      p.set(lerp(1.5 * Math.sin(t * 0.12), x - 1.1, k), lerp(1.9, 0.75, k), lerp(13.5, 4.6, k));
      look.set(lerp(0, x - 0.75, k), lerp(1.7, 0.55, k), 0);
    } else {
      p.set(1.2 * Math.sin(this.time * 0.2), 2.6, lerp(13, 8.5, build ** 2));
      look.set(0, 1.55, 0);
    }
    c.fov = Math.min(85, (Math.atan(Math.tan((fov * Math.PI) / 360) * Math.max(1, (this.cam === 'DIVE' ? 0.8 : 1.5) / aspect)) * 360) / Math.PI);
    c.aspect = aspect;
    c.updateProjectionMatrix();
    c.lookAt(look);
    c.updateMatrixWorld();
  }

  render(r: THREE.WebGLRenderer, target: THREE.WebGLRenderTarget) {
    if (this.rt.width !== target.width || this.rt.height !== target.height) this.rt.setSize(target.width, target.height);
    r.setRenderTarget(this.rt);
    r.clear();
    this.wall.render(r, this.rt, 0, false);
    r.autoClear = false;
    r.render(this.scene, this.camera);
    this.comp.render(r, target, 0, false);
  }

  dispose() {
    for (const o of [this.rt, this.comp, this.wall]) o.dispose();
    this.scene.traverse((o) => {
      if (!(o instanceof THREE.Mesh)) return;
      o.geometry.dispose();
      (o.material as THREE.Material).dispose();
    });
  }
}

/** one half of the hollow wooden doll: painted outside, bare wood inside and on the rim */
function half(top: boolean) {
  const n = 16, at = (i: number) => (top ? lerp(SPLIT, TOP, 1 - (1 - i / n) ** 1.6) : lerp(0, SPLIT, i / n)), P = THREE.Vector2, out: THREE.Vector2[] = [], inn: THREE.Vector2[] = [];
  for (let i = 0; i <= n; i++) {
    const y = at(i), r = radius(y);
    out.push(new P(Math.max(r, 1e-4), y));
    inn.push(new P(Math.max(r - THICK, 1e-4), top ? Math.min(y, TOP - THICK) : Math.max(y, THICK)));
  }
  const rim = top ? [out[0], inn[0]] : [out[n], inn[n]], foot = top ? [] : [[new P(1e-4, 0), out[0]], [new P(1e-4, THICK), inn[0]]];
  // turned by half a circle, so that the seam is at the back and the face looks along +z
  return mergeGeometries([out, inn, rim, ...foot].map((line, k) => {
    const g = new THREE.LatheGeometry(line, 36, Math.PI, Math.PI * 2);
    g.setAttribute('aWood', new THREE.Float32BufferAttribute(new Float32Array(g.getAttribute('position').count).fill(k ? 1 : 0), 1));
    return g;
  }));
}
