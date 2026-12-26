import * as THREE from 'three';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import type { AudioFeatures } from '../../audio/audioEngine';
import { clamp, lerp, rng, smoothstep } from '../../util/math';
import { Pass, makeRT } from '../pass';
import { kitty } from './doner';
import { BUBBLE_FRAG, BUBBLE_VERT, CLOTH_FRAG, CLOTH_VERT, DRUM_FRAG, DRUM_VERT, PEEK_FRAG, PEEK_VERT, TUBE_FRAG, TUBE_VERT } from './laundryShaders';
import { PRINT_COMP } from './popup';

export const LAUNDRY_CAMS = ['FRONT', 'DOOR', 'PARTY', 'DRUM', 'FISH'] as const;
export type LaundryCam = (typeof LAUNDRY_CAMS)[number];
const BANDS = 24, COLS = 6, ROWS = 3, N = COLS * ROWS, FISH = 8, FLY = 80, INSIDE = 44, FX = 64, FZ = 30, V = THREE.Vector3;
const PINK = '#ee7f9c', NIGHT = '#0d1533', ENAMEL = ['#ffffff', '#ffe08a', '#9fe3d6', '#ffb3c4', '#a9cdf7', '#ffffff', '#ffc79a'].map((c) => new THREE.Color(c));

interface Machine { home: THREE.Vector3; stage: THREE.Vector3; turn: number; band: number; m: THREE.Matrix4; late: number }
interface Cloth { p: THREE.Vector3; v: THREE.Vector3; r: THREE.Euler; w: THREE.Vector3; size: number }

/** LAUNDRY: washing machines as equaliser; at the drop they dance in foam, then the camera is inside the drum. */
export class Laundry {
  cam: LaundryCam = 'FRONT';
  /** 0 on the wall, 1 on the dance floor */
  out = 0;
  foam = -2.4;
  machines: Machine[] = [];

  private time = 0;
  private beats = 0;
  private bars = 0;
  private camT = 0;
  private dropBeats = -1;
  private spin = 0;
  private door = 0;
  private peak = 0.3;
  private bands = new Float32Array(BANDS);
  private random = rng(21);
  private cloths: Cloth[] = [];
  private nextCloth = 0;
  private wet = new Float32Array(N * 4);
  private u: Record<string, THREE.IUniform>;
  private scene = new THREE.Scene();
  private tub = new THREE.Scene();
  private camera = new THREE.PerspectiveCamera(30, 1, 0.1, 200);
  private body: THREE.InstancedMesh;
  private chrome: THREE.InstancedMesh;
  private lamps: THREE.InstancedMesh;
  private drums: THREE.InstancedMesh;
  private suds: THREE.InstancedMesh;
  private flying: THREE.InstancedMesh;
  private inside: THREE.InstancedMesh;
  private wall: THREE.Group;
  private cat: THREE.Mesh;
  private sun = new THREE.DirectionalLight(0xffffff, 2);
  private back = new THREE.Color(PINK);
  private rt = makeRT(2, 2, { samples: 4, depth: true, type: THREE.UnsignedByteType });
  private comp = new Pass(PRINT_COMP, { tMap: { value: this.rt.texture }, uFade: { value: 1 } }, { blending: THREE.AdditiveBlending, transparent: true });

  constructor() {
    const n = (value: unknown) => ({ value }), random = this.random;
    this.u = { uTime: n(0), uNight: n(0), uFade: n(1), uKick: n(0), uMany: n(0.1), uHigh: n(9), uBands: n(this.bands) };
    const mat = (vertexShader: string, fragmentShader: string, o: THREE.ShaderMaterialParameters = {}) => new THREE.ShaderMaterial({ vertexShader, fragmentShader, uniforms: this.u, side: THREE.DoubleSide, ...o });
    const many = (g: THREE.BufferGeometry, m: THREE.Material, count: number, scene = this.scene) => {
      const x = new THREE.InstancedMesh(g, m, count);
      x.frustumCulled = false;
      scene.add(x);
      return x;
    };
    for (let i = 0; i < N; i++) {
      const c = i % COLS, r = Math.floor(i / COLS);
      this.machines.push({ home: new V((c - 2.5) * 2.52, 1.36 + r * 2.78, -1.1), stage: new V((c - 2.5) * 3.7 + (r % 2 ? 1.2 : -0.6), 1.36, 1.6 + (2 - r) * 4.1), turn: random() * 6, band: Math.round((c + r * COLS) * 1.27), m: new THREE.Matrix4(), late: random() });
    }
    this.body = many(machine(), new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.28 }), N);
    this.chrome = many(ring(), new THREE.MeshStandardMaterial({ color: '#dfe3e8', metalness: 1, roughness: 0.16 }), N);
    this.lamps = many(new THREE.PlaneGeometry(1, 1).translate(0.5, 0, 0), new THREE.MeshBasicMaterial(), N * 6);
    const disc = new THREE.CircleGeometry(0.8, 48);
    disc.setAttribute('aM', new THREE.InstancedBufferAttribute(this.wet, 4));
    this.drums = many(disc, mat(DRUM_VERT, DRUM_FRAG), N);
    this.suds = many(new THREE.IcosahedronGeometry(1, 2), new THREE.MeshStandardMaterial({ color: '#eef6ff', roughness: 0.45, emissive: '#9db4cc', emissiveIntensity: 0.32 }), FX * FZ);
    for (let i = 0; i < N; i++) this.body.setColorAt(i, ENAMEL[(i * 5 + Math.floor(i / COLS)) % ENAMEL.length]);
    for (const x of [this.body, this.chrome, this.suds]) x.castShadow = x.receiveShadow = true;
    const cut = (count: number) => {
      const g = new THREE.PlaneGeometry(2, 2, 10, 10);
      g.setAttribute('aK', new THREE.InstancedBufferAttribute(new Float32Array(Array.from({ length: count }, () => [Math.floor(random() * 4), Math.floor(random() * 8), random()]).flat()), 3));
      return g;
    };
    const cloth = mat(CLOTH_VERT, CLOTH_FRAG);
    this.flying = many(cut(FLY), cloth, FLY);
    this.inside = many(cut(INSIDE), cloth, INSIDE, this.tub);
    for (let i = 0; i < FLY; i++) this.cloths.push({ p: new V(0, -30, 0), v: new V(), r: new THREE.Euler(), w: new V(), size: 0.7 + 0.45 * random() });

    const quad = new THREE.InstancedBufferGeometry(), sq = new THREE.PlaneGeometry(2, 2), count = 420;
    quad.index = sq.index;
    quad.setAttribute('position', sq.getAttribute('position'));
    quad.setAttribute('aS', new THREE.InstancedBufferAttribute(new Float32Array(Array.from({ length: count * 4 }, () => random())), 4));
    quad.instanceCount = count;
    const soap = new THREE.Mesh(quad, mat(BUBBLE_VERT, BUBBLE_FRAG, { transparent: true, depthWrite: false, blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor }));
    soap.frustumCulled = false;
    soap.renderOrder = 5;
    this.scene.add(soap);

    this.wall = room();
    this.scene.add(this.wall, this.sun, this.sun.target);
    this.sun.castShadow = true;
    this.sun.shadow.mapSize.set(2048, 2048);
    this.sun.shadow.normalBias = 0.05;
    this.sun.shadow.bias = -0.0005;
    this.sun.shadow.radius = 4;
    Object.assign(this.sun.shadow.camera, { left: -20, right: 20, top: 18, bottom: -14, near: 1, far: 70 });

    // the big drum with the cat in front of its window
    const tube = mat(TUBE_VERT, TUBE_FRAG), side = new THREE.Mesh(new THREE.CylinderGeometry(7.2, 7.2, 24, 96, 1, true).rotateX(Math.PI / 2).translate(0, 0, -12), tube), front = new THREE.Mesh(new THREE.CircleGeometry(7.3, 96).translate(0, 0, -24), tube);
    this.cat = new THREE.Mesh(kitty([1.0, 0.40, 0.09, 0.05]).head, mat(PEEK_VERT, PEEK_FRAG));
    this.cat.scale.setScalar(6.4);
    this.tub.add(side, front, this.cat);
    for (const x of [side, front, this.cat]) x.frustumCulled = false;
  }

  update(a: AudioFeatures, dt: number, aspect: number, _fg: THREE.Color, accent: THREE.Color, accent2: THREE.Color, opacity: number, safe: boolean) {
    dt = Math.min(dt, 0.05);
    const ease = (from: number, to: number, tau: number) => lerp(from, to, 1 - Math.exp(-dt / tau)), beat = (dt * clamp(a.bpm || 120, 60, 200)) / 60, build = a.state === 'build' ? a.buildup : 0, drop = a.state === 'drop', rest = a.state === 'breakdown', kick = a.kick * (safe ? 0.7 : 1), u = this.u;
    this.time += dt;
    this.camT += dt;
    const half = Math.floor((this.beats + beat) * 2) !== Math.floor(this.beats * 2);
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
    this.out = clamp(this.out + (drop ? dt / 0.9 : -dt / 1.3));
    this.foam = ease(this.foam, drop ? 0.15 : build > 0.4 ? -1.9 + 1.1 * build : -2.4, drop ? 0.8 : 1.2);
    u.uNight.value = ease(u.uNight.value, rest ? 1 : 0, rest ? 0.5 : 0.25);
    u.uTime.value = this.time;
    u.uKick.value = kick;
    u.uMany.value = ease(u.uMany.value, drop ? 1 : 0.12 + 0.6 * build, 0.6);
    u.uHigh.value = drop ? 13 : 10;
    this.spin += dt * (2.2 + 4.5 * a.bass + 2 * kick);

    this.wash(a, dt, build, drop, rest, accent, accent2);
    this.laundry(dt, drop && half, this.dropBeats);
    this.sudsy();
    const n = u.uNight.value as number;
    this.back.set(PINK).lerp(new THREE.Color(NIGHT), n);
    this.sun.position.set(9, 19, 20);
    this.sun.color.setRGB(lerp(1, 0.35, n), lerp(0.96, 0.5, n), lerp(0.9, 1.1, n));
    (this.suds.material as THREE.MeshStandardMaterial).emissiveIntensity = 0.32 * (1 - n);
    this.sun.intensity = lerp(1.6 - 0.2 * this.out, 0.28, n);
    this.scene.environmentIntensity = lerp(0.42 - 0.08 * this.out, 0.05, n);
    this.comp.u.uFade.value = opacity;

    if (a.barHit) this.bars++;
    if (drop) this.setCam(Math.floor(this.dropBeats / 16) % 2 ? 'DRUM' : 'PARTY');
    else if (rest) this.setCam('FISH');
    else if (build) this.setCam('FRONT');
    else if (this.cam !== 'FRONT' && this.cam !== 'DOOR') this.setCam('FRONT');
    else if (this.bars >= 4 && this.camT > 6) this.setCam(this.cam === 'FRONT' ? 'DOOR' : 'FRONT');
    // in the close view a new door on every bar
    if (this.cam === 'DOOR' && a.barHit) this.door = (this.door + 7) % N;
    this.aim(aspect, build, kick);
  }
  private setCam(c: LaundryCam) {
    if (this.cam === c) return;
    this.cam = c;
    this.camT = 0;
    this.bars = 0;
  }

  /** where every machine stands and how hard it works */
  private wash(a: AudioFeatures, dt: number, build: number, drop: boolean, rest: boolean, accent: THREE.Color, accent2: THREE.Color) {
    const q = new THREE.Quaternion(), e = new THREE.Euler(), p = new V(), one = new V(1, 1, 1), m = new THREE.Matrix4(), k = new THREE.Matrix4(), col = new THREE.Color(), b = this.beats, night = this.u.uNight.value as number;
    this.machines.forEach((x, i) => {
      const v = this.bands[Math.min(BANDS - 1, x.band)] * (rest ? 0 : 1), t = clamp(this.out * 1.6 - x.late * 0.6), g = t * t * (3 - 2 * t), shake = (0.02 + 0.06 * v + 0.09 * build) * (1 - g) * (rest ? 0 : 1);
      x.turn += dt * (rest ? (i === FISH ? 0.6 : 0) : 1.6 + 8 * v + 12 * build + (drop ? 8 : 0));
      const odd = i % 2, hop = Math.abs(Math.sin(Math.PI * (b + odd * 0.5))), step = Math.floor(b / 8) + clamp((b % 8) * 1.2 - x.late * 0.6);
      p.lerpVectors(x.home, x.stage, g);
      p.y += Math.sin(Math.PI * g) * (2.5 + 3 * x.late) + g * (1.5 * hop * (0.6 + 0.6 * a.bass) + this.foam * 0.4 + 0.2);
      p.z += Math.sin(Math.PI * g) * 3 + (1 - g) * 0.28 * v;
      p.x += Math.sin(this.time * 47 + i) * shake;
      e.set(g * 0.1 * Math.sin(b * Math.PI + i), g * (0.35 * Math.sin((b * Math.PI) / 2 + odd * 3.14) + step * Math.PI * 2 * (odd ? 1 : -1)), Math.sin(this.time * 41 + i * 2) * shake * 0.6 + g * 0.16 * Math.sin(b * Math.PI + odd * 3.14));
      x.m.compose(p, q.setFromEuler(e), one);
      this.body.setMatrixAt(i, x.m);
      this.drums.setMatrixAt(i, m.multiplyMatrices(x.m, k.makeTranslation(0, -0.22, 1.125)));
      // the door hangs on its left side
      const open = g * (1.9 + 0.25 * Math.sin(b * Math.PI * 2 + i));
      m.multiplyMatrices(x.m, k.makeTranslation(-0.95, -0.22, 1.14)).multiply(k.makeRotationY(-open)).multiply(k.makeTranslation(0.95, 0, 0));
      this.chrome.setMatrixAt(i, m);
      this.wet.set([x.turn, clamp(v * 0.5 + build * 1.2 + (drop ? 1 : 0)), rest && i === FISH ? 1 : 0, i === FISH ? 1 : 0], i * 4);
      for (let j = 0; j < 6; j++) {
        const on = v * 6 > j + 0.3 || (build > 0 && build * 6 > j) ? 1 : 0.12;
        m.multiplyMatrices(x.m, k.makeTranslation(0.12 + j * 0.145, 1.02, 1.125)).multiply(k.makeScale(0.11, 0.17, 1));
        this.lamps.setMatrixAt(i * 6 + j, m);
        this.lamps.setColorAt(i * 6 + j, col.copy(accent).lerp(accent2, j / 5).multiplyScalar(on * (1 - 0.95 * night)));
      }
    });
    for (const x of [this.body, this.chrome, this.drums, this.lamps]) x.instanceMatrix.needsUpdate = true;
    this.lamps.instanceColor!.needsUpdate = true;
    this.drums.geometry.getAttribute('aM').needsUpdate = true;
  }

  /** clothes jump out of the open doors; in the drum they go round and some fall through the middle */
  private laundry(dt: number, now: boolean, beats: number) {
    const q = new THREE.Quaternion(), s = new V(), m = new THREE.Matrix4(), e = new THREE.Euler(), p = new V(), R = () => this.random() - 0.5;
    if (now && beats > 0.5) for (let k = 0; k < 5; k++) {
      const c = this.cloths[this.nextCloth++ % FLY], x = this.machines[Math.floor(this.random() * N)];
      c.p.set(0, -0.2, 1.3).applyMatrix4(x.m);
      c.v.set(0, 0, 1).transformDirection(x.m).multiplyScalar(3.5).add(p.set(R() * 4, 8 + 5 * this.random(), 1 + 3 * this.random()));
      c.w.set(R() * 6, R() * 6, R() * 5);
    }
    this.cloths.forEach((c, i) => {
      if (c.p.y > -3) {
        c.v.y -= 6.5 * dt;
        c.v.multiplyScalar(Math.exp(-dt * (c.v.y < 0 ? 1.4 : 0.35)));
        c.p.addScaledVector(c.v, dt);
        c.r.set(c.r.x + c.w.x * dt, c.r.y + c.w.y * dt, c.r.z + c.w.z * dt);
      }
      this.flying.setMatrixAt(i, m.compose(c.p, q.setFromEuler(c.r), s.setScalar(c.p.y > -3 ? c.size : 1e-4)));
    });
    this.flying.instanceMatrix.needsUpdate = true;
    if (this.cam !== 'DRUM') return;
    for (let i = 0; i < INSIDE; i++) {
      const h = ((i * 0.618) % 1), z = -4.5 - 18 * ((i * 0.7548 + this.time * 0.02) % 1), w = this.spin * (0.85 + 0.1 * h) + i * 1.1, u = (this.beats * 0.25 + h) % 1, fall = i % 4 === 0 ? Math.sin(Math.PI * clamp(u * 2)) : 0, r = 5.9 - 0.8 * h;
      p.set(Math.cos(w) * r * (1 - fall * 1.5), Math.sin(w) * r * (1 - fall * 1.5), z);
      e.set(0.5 * Math.sin(this.time * 2 + i), 0.6 * Math.cos(this.time * 1.7 + i), w + i);
      this.inside.setMatrixAt(i, m.compose(p, q.setFromEuler(e), s.setScalar(1.25 + 0.5 * h)));
    }
    this.inside.instanceMatrix.needsUpdate = true;
  }

  private sudsy() {
    this.suds.visible = this.foam > -2.2;
    if (!this.suds.visible) return;
    const m = new THREE.Matrix4(), q = new THREE.Quaternion(), p = new V(), s = new V();
    for (let i = 0; i < FX * FZ; i++) {
      const c = i % FX, r = Math.floor(i / FX), h = (Math.sin(i * 12.9898) * 43758.5453) % 1, g = Math.abs(h), x = (c / (FX - 1) - 0.5) * 38 + h * 0.9, z = 0.4 + r * 0.66 + h * 0.6, b = this.bands[Math.min(BANDS - 1, Math.floor(Math.abs(c - FX / 2)))], size = 0.36 + 0.62 * g * g;
      const y = this.foam - 0.3 + 0.3 * Math.sin(x * 0.7 + this.time * 0.9) * Math.cos(z * 0.6 - this.time * 0.7) + 1.5 * b * smoothstep(13, 4, z) * smoothstep(-1.2, 0, this.foam) - 0.045 * z + 0.55 * g * g;
      this.suds.setMatrixAt(i, m.compose(p.set(x, y, z), q, s.setScalar(size)));
    }
    this.suds.instanceMatrix.needsUpdate = true;
  }

  private aim(aspect: number, build: number, kick: number) {
    const c = this.camera, t = this.camT, look = new V(), p = c.position;
    let fov = 30;
    c.up.set(0, 1, 0);
    if (this.cam === 'DOOR') {
      const h = this.machines[this.door].home;
      p.set(h.x + 0.7 - 0.12 * t, h.y + 0.15, 5.4);
      look.set(h.x + 0.1, h.y - 0.12, 0);
      fov = 34;
    } else if (this.cam === 'PARTY') {
      const w = 0.55 * Math.sin(t * 0.35);
      p.set(Math.sin(w) * 25, 6.4 + 2.2 * Math.sin(t * 0.27) - 0.25 * kick, 5 + Math.cos(w) * 21);
      look.set(0, 3.6, 5);
      fov = 40;
    } else if (this.cam === 'DRUM') {
      p.set(1.2 * Math.sin(t * 0.5), 1.0 * Math.cos(t * 0.43), -0.5 - 2.5 * smoothstep(0, 6, t));
      look.set(0, 0, -24);
      const roll = 0.55 * Math.sin(this.beats * 0.26);
      c.up.set(Math.sin(roll), Math.cos(roll), 0);
      fov = 62;
      this.tub.children.forEach((x) => { if (x !== this.inside && x !== this.cat) x.rotation.z = this.spin; });
      this.cat.position.set(0.8 * Math.sin(this.beats * 0.39), -1.6 + 0.4 * Math.abs(Math.sin(this.beats * Math.PI)), -30.5);
      this.cat.rotation.set(0.1 * Math.sin(this.beats * 0.8), 0.25 * Math.sin(this.beats * 0.5), 0.45 * Math.sin((this.beats * Math.PI) / 4));
    } else if (this.cam === 'FISH') {
      const h = this.machines[FISH].home, k = smoothstep(0, 14, t);
      p.set(lerp(-1.5, h.x + 0.3, k), lerp(4.6, h.y - 0.1, k), lerp(17, 6.4, k));
      look.set(lerp(0, h.x, k), lerp(4.4, h.y - 0.2, k), 0);
    } else {
      p.set(0, 4.7, 21.5 - 5 * build);
      look.set(0, 4.45, 0);
    }
    const v = Math.tan((fov * Math.PI) / 360) * Math.max(1, (this.cam === 'FRONT' ? 1.42 : 1.2) / aspect);
    c.fov = (Math.atan(v) * 360) / Math.PI;
    c.aspect = aspect;
    c.updateProjectionMatrix();
    c.lookAt(look);
    c.updateMatrixWorld();
  }

  render(r: THREE.WebGLRenderer, target: THREE.WebGLRenderTarget) {
    if (!this.scene.environment) {
      const auto = r.autoClear, make = new THREE.PMREMGenerator(r);
      this.scene.environment = make.fromScene(new RoomEnvironment(), 0.03).texture;
      make.dispose();
      r.autoClear = auto;
    }
    if (this.rt.width !== target.width || this.rt.height !== target.height) this.rt.setSize(target.width, target.height);
    const was = r.shadowMap.enabled, type = r.shadowMap.type, old = r.getClearColor(new THREE.Color()), alpha = r.getClearAlpha(), tub = this.cam === 'DRUM';
    r.shadowMap.enabled = !tub;
    r.shadowMap.type = THREE.PCFShadowMap;
    r.setClearColor(this.back, 1);
    r.setRenderTarget(this.rt);
    r.clear();
    r.render(tub ? this.tub : this.scene, this.camera);
    r.setClearColor(old, alpha);
    r.shadowMap.enabled = was;
    r.shadowMap.type = type;
    this.comp.render(r, target, 0, false);
  }

  dispose() {
    for (const o of [this.rt, this.comp, this.sun]) o.dispose();
    this.scene.environment?.dispose();
    for (const s of [this.scene, this.tub]) s.traverse((o) => {
      if (!(o instanceof THREE.Mesh)) return;
      o.geometry.dispose();
      const m = o.material as THREE.MeshStandardMaterial;
      m.map?.dispose();
      m.dispose();
    });
  }
}

function tint(g: THREE.BufferGeometry, color: string) {
  const x = g.index ? g.toNonIndexed() : g, c = new THREE.Color(color), n = x.getAttribute('position').count;
  x.setAttribute('color', new THREE.Float32BufferAttribute(Array.from({ length: n * 3 }, (_, i) => [c.r, c.g, c.b][i % 3]), 3));
  return x;
}
/** enamel box with a panel, two knobs, a drawer, and feet; the door is a mesh of its own */
function machine() {
  const knob = (x: number, c: string) => tint(new THREE.CylinderGeometry(0.13, 0.15, 0.12, 24).rotateX(Math.PI / 2).translate(x, 1.02, 1.14), c);
  return mergeGeometries([
    tint(new RoundedBoxGeometry(2.4, 2.6, 2.2, 4, 0.12), '#f4f1ea'),
    tint(new RoundedBoxGeometry(2.24, 0.42, 0.06, 2, 0.03).translate(0, 1.02, 1.09), '#5fc4b0'),
    tint(new RoundedBoxGeometry(0.5, 0.26, 0.05, 2, 0.02).translate(-0.8, 1.02, 1.12), '#fdfbf5'),
    knob(-0.34, '#ff6f61'), knob(-0.02, '#ffd166'),
    tint(new THREE.TorusGeometry(0.93, 0.07, 10, 48).translate(0, -0.22, 1.09), '#cfd6d8'),
    ...[-0.95, 0.95].flatMap((x) => [-0.8, 0.8].map((z) => tint(new THREE.CylinderGeometry(0.12, 0.14, 0.1, 12).translate(x, -1.33, z), '#333a44'))),
  ]);
}
function ring() {
  return mergeGeometries([new THREE.TorusGeometry(0.85, 0.105, 16, 56), new RoundedBoxGeometry(0.12, 0.42, 0.12, 2, 0.04).translate(0.93, 0, 0.1)].map((g) => (g.index ? g.toNonIndexed() : g)));
}
/** floor, wall, and a shelf with everything one needs */
function room() {
  const g = new THREE.Group(), std = (o: THREE.MeshStandardMaterialParameters) => new THREE.MeshStandardMaterial({ roughness: 0.6, ...o }), put = (x: THREE.BufferGeometry, m: THREE.Material) => {
    const mesh = new THREE.Mesh(x, m);
    mesh.receiveShadow = true;
    g.add(mesh);
    return mesh;
  };
  const px = new Uint8Array(['#3fae9c', '#f3ead6', '#f3ead6', '#3fae9c'].flatMap((h) => [...new THREE.Color(h).toArray().map((v) => v * 255), 255])), tiles = new THREE.DataTexture(px, 2, 2);
  tiles.wrapS = tiles.wrapT = THREE.RepeatWrapping;
  tiles.repeat.set(40, 40);
  tiles.needsUpdate = true;
  put(new THREE.PlaneGeometry(120, 120).rotateX(-Math.PI / 2), std({ map: tiles, roughness: 0.3 }));
  put(new THREE.PlaneGeometry(120, 60).translate(0, 20, -2.3), std({ color: PINK, roughness: 0.9 }));
  const box = (x: number, y: number, w: number, h: number, c: string) => tint(new RoundedBoxGeometry(w, h, 0.8, 2, 0.04).translate(x, y + h / 2, -1.0), c), can = (x: number, h: number, r: number, c: string) => tint(new THREE.CylinderGeometry(r * 0.8, r, h, 24).translate(x, 8.34 + h / 2, -0.9), c), top = 8.34;
  const things = put(mergeGeometries([
    ...[-7.75, 7.75].map((x) => tint(new RoundedBoxGeometry(0.34, 8.6, 2.6, 2, 0.05).translate(x, 4.3, -1.05), '#e4576f')),
    tint(new RoundedBoxGeometry(15.9, 0.2, 2.5, 2, 0.05).translate(0, 8.26, -1.05), '#e4576f'),
    box(-6.3, top, 0.9, 1.3, '#ff8c42'), box(-5.2, top, 0.8, 1.05, '#2f6fde'), can(-4.1, 1.0, 0.36, '#fff3da'), can(-4.1, 1.35, 0.13, '#e4576f'),
    box(0.1, top, 1.4, 0.32, '#ffffff'), box(0.05, top + 0.32, 1.3, 0.3, '#ffd166'), box(0.12, top + 0.62, 1.35, 0.3, '#5fc4b0'), box(0.06, top + 0.92, 1.2, 0.28, '#ff9fb2'),
    can(4.0, 0.9, 0.4, '#5fc4b0'), box(5.2, top, 0.85, 1.25, '#e4576f'), box(6.25, top, 0.85, 0.95, '#ffd166'),
  ]), std({ vertexColors: true, roughness: 0.4 }));
  things.castShadow = true;
  return g;
}
