import * as THREE from 'three';
import type { AudioFeatures } from '../../audio/audioEngine';
import { clamp, lerp, smoothstep } from '../../util/math';
import { buildBags, buildWhale } from '../../xray/parts';
import { Pass, makeRT } from '../pass';
import { PRINT_COMP } from './popup';
import { SCAN_FRAG, TAG_FRAG, TAG_VERT, THICK_FRAG, THICK_VERT } from './xrayShaders';

export const XRAY_CAMS = ['BELT', 'TURN', 'CLOSE', 'WHALE', 'RIBS'] as const;
export type XrayCam = (typeof XRAY_CAMS)[number];
const GAP = 3.9, SHOWN = 13, BANDS = 32;
// what the machine says it sees: kind of bag, middle, half size, words
const FINDS: [number, number, number, number, number, string][] = [
  [0, -0.92, -0.32, 0.6, 0.6, 'BAS  98%'], [0, 0, -0.42, 0.45, 0.32, 'KASET  1987'], [1, 0.3, 0.42, 0.52, 0.5, 'ÖRDEK  99%'], [1, -1.05, -0.42, 0.55, 0.5, 'YİNE ÖRDEK'], [2, -0.2, 0.58, 1.3, 0.4, 'TROMPET  94%'], [2, 0, -0.5, 1.32, 0.5, 'EKOLAYZIR'],
  [3, -0.95, 0.1, 0.68, 0.68, 'ZAMAN  71%'], [3, 1.15, -0.62, 0.5, 0.28, 'YAY'], [4, -0.3, 0.46, 1.2, 0.45, 'BALIK?'], [4, 1.2, 0.5, 0.42, 0.4, 'MUZ  100%'],
];
const WHALE_FINDS: [number, number, number, number, string][] = [[-2.8, -0.62, 0.75, 0.62, 'KALP'], [0.45, -0.45, 1.35, 0.72, 'KAYIP BAGAJ'], [-0.6, 0.1, 7.1, 2.5, 'BALİNA  100%']];

/** XRAY: an airport scanner that sees the music in the luggage, until something far too big is on the belt. */
export class Xray {
  cam: XrayCam = 'BELT';
  night = 0;
  /** 0 = luggage, 1 = the whale has the belt to itself */
  whale = 0;
  /** how far the belt has run */
  belt = 0;

  private time = 0;
  private swim = 0;
  private spin = 0;
  private camT = 0;
  private bars = 0;
  private beats = 0;
  private jolt = 0;
  private rush = 0;
  /** labels and frames keep their size on the screen */
  private zoom = 1;
  private peak = 0.4;
  private bands = new Float32Array(BANDS);
  private bandMap = new THREE.DataTexture(this.bands, BANDS, 1, THREE.RedFormat, THREE.FloatType);
  private scene = new THREE.Scene();
  private tags = new THREE.Scene();
  private camera = new THREE.PerspectiveCamera(20, 1, 0.5, 200);
  private look = new THREE.Vector3();
  /** the bag the camera stays with */
  private star = 0;
  private bags: { mesh: THREE.Mesh; at: THREE.InstancedBufferAttribute }[] = [];
  private whaleMesh: THREE.Mesh;
  private whaleAt = new THREE.InstancedBufferAttribute(new Float32Array(4), 4);
  private rollers: THREE.InstancedBufferAttribute;
  private box = new THREE.InstancedBufferAttribute(new Float32Array(40 * 4), 4);
  private tag = new THREE.InstancedBufferAttribute(new Float32Array(40 * 2), 2);
  private tagGeo: THREE.InstancedBufferGeometry;
  private labels: THREE.Texture;
  private thick = makeRT(2, 2, { samples: 4 });
  private out = makeRT(2, 2);
  private comp = new Pass(PRINT_COMP, { tMap: { value: this.out.texture }, uFade: { value: 1 } }, { blending: THREE.AdditiveBlending, transparent: true });
  private scan: Pass;
  private u: Record<string, THREE.IUniform>;

  constructor() {
    const f = (v = 0) => ({ value: v }), v3 = () => ({ value: new THREE.Vector3() }), col = () => ({ value: new THREE.Color() });
    this.u = { tBands: { value: this.bandMap }, uTime: f(), uEye: v3(), uRef: f(), uSwim: f() };
    const sum = { blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneFactor, blendEquation: THREE.AddEquation, depthTest: false, depthWrite: false, transparent: true, side: THREE.DoubleSide };
    const add = (g: THREE.BufferGeometry, at: THREE.InstancedBufferAttribute, extra = {}) => {
      const out = new THREE.InstancedBufferGeometry();
      out.index = g.index;
      for (const k in g.attributes) out.setAttribute(k, g.getAttribute(k));
      out.setAttribute('aAt', at);
      const mesh = new THREE.Mesh(out, new THREE.ShaderMaterial({ vertexShader: THICK_VERT, fragmentShader: THICK_FRAG, uniforms: { ...this.u, ...extra }, ...sum }));
      mesh.frustumCulled = false;
      this.scene.add(mesh);
      return mesh;
    };
    const slots = (n: number) => new THREE.InstancedBufferAttribute(new Float32Array(n * 4), 4);
    for (const g of buildBags()) {
      const at = slots(3);
      this.bags.push({ mesh: add(g, at), at });
    }
    this.whaleMesh = add(buildWhale(), this.whaleAt, { uSwim: f(1) });
    // the belt: a row of rollers and two rails
    this.rollers = slots(60);
    const drum = new THREE.LatheGeometry([[0, -0.75], [0.13, -0.75], [0.13, 0.75], [0, 0.75]].map(([x, y]) => new THREE.Vector2(x, y)), 12).rotateX(Math.PI / 2), n = drum.getAttribute('position').count, fill = (v: number[]) => new THREE.Float32BufferAttribute(Array.from({ length: n * 3 }, (_, i) => v[i % 3]), 3);
    drum.setAttribute('aMat', fill([0, 0, 0.32]));
    drum.setAttribute('aMove', fill([0, 0, 0]));
    drum.setAttribute('aPivot', fill([0, 0, 0]));
    if (volume(drum) < 0) for (let i = 0, a = drum.index!.array; i < a.length; i += 3) [a[i + 1], a[i + 2]] = [a[i + 2], a[i + 1]];
    add(drum, this.rollers);
    this.labels = words([...FINDS.map((q) => q[5]), ...WHALE_FINDS.map((q) => q[4])]);
    // one quad for the frame and one on top of it for the words
    const quad = new THREE.InstancedBufferGeometry(), rows = FINDS.length + WHALE_FINDS.length;
    quad.setAttribute('position', new THREE.Float32BufferAttribute([-1, -1, 0, 1, -1, 0, 1, 1, 0, -1, 1, 0, -1, 1.0001, 0, 1, 1.0001, 0, 1, 1.4, 0, -1, 1.4, 0], 3));
    quad.setIndex([0, 1, 2, 0, 2, 3, 4, 5, 6, 4, 6, 7]);
    quad.setAttribute('aBox', this.box);
    quad.setAttribute('aTag', this.tag);
    this.tagGeo = quad;
    const boxes = new THREE.Mesh(quad, new THREE.ShaderMaterial({ vertexShader: TAG_VERT, fragmentShader: TAG_FRAG, uniforms: { tLabels: { value: this.labels }, uAccent: col(), uRows: f(rows), uZoom: f(1), uTime: this.u.uTime, uCamX: v3(), uCamY: v3() }, transparent: true, depthTest: false, depthWrite: false, side: THREE.DoubleSide }));
    boxes.frustumCulled = false;
    this.tags.add(boxes);
    this.scan = new Pass(SCAN_FRAG, { tThick: { value: this.thick.texture }, uTint: col(), uAccent: col(), uNight: f(), uTime: this.u.uTime, uAspect: f(), uScan: f(), uPower: f(1), uJolt: f(), uPx: { value: new THREE.Vector2() } });
  }

  update(a: AudioFeatures, dt: number, aspect: number, _fg: THREE.Color, accent: THREE.Color, accent2: THREE.Color, opacity: number, safe: boolean) {
    dt = Math.min(dt, 0.05);
    const ease = (from: number, to: number, tau: number) => lerp(from, to, 1 - Math.exp(-dt / tau)), bpm = clamp(a.bpm || 120, 60, 200), build = a.state === 'build', drop = a.state === 'drop', rest = a.state === 'breakdown';
    this.camT += dt;
    this.time += dt * (rest ? 0.45 : 1);
    this.beats += (dt * bpm) / 60;
    this.peak = Math.max(this.peak * Math.exp(-dt / 6), 0.25);
    for (let i = 0; i < BANDS; i++) {
      const from = Math.floor(100 * (i / BANDS) ** 1.6), to = Math.max(from + 1, Math.floor(100 * ((i + 1) / BANDS) ** 1.6));
      let s = 0;
      for (let k = from; k < to; k++) s = Math.max(s, a.spectrum[k]);
      this.peak = Math.max(this.peak, s);
      // band 0 is the heart: it listens to the kick
      const v = i === 0 ? a.kick : (s / this.peak) ** 1.5;
      this.bands[i] = ease(this.bands[i], v, v > this.bands[i] ? 0.02 : 0.16);
    }
    this.bandMap.needsUpdate = true;
    if (a.kickHit) this.spin += 1;
    this.jolt = a.dropHit ? (safe ? 0.8 : 1.6) : this.jolt * Math.exp(-dt / 0.22) + (drop && a.snareHit && !safe ? 0.25 : 0);
    this.rush = ease(this.rush, build ? a.buildup : 0, 0.3);
    // the belt moves on every beat, and races before the drop
    const f = this.beats % 1, step = (Math.PI / 2) * Math.sin(Math.PI * f);
    this.belt += dt * (bpm / 60) * (GAP / 4) * lerp(step, 1, this.rush) * (1 + 5 * this.rush ** 2) * (rest ? 0.4 : 1);
    this.whale = ease(this.whale, drop || rest ? 1 : 0, drop ? 0.3 : 0.5);
    this.swim += dt * (drop ? 1.15 : 0.35);
    if (a.dropHit) this.swim = -0.72;
    this.night = ease(this.night, rest ? 1 : 0, rest ? 0.7 : 0.15);
    this.direct(a);
    this.put(a);
    this.place(aspect);
    const s = this.scan.u, u = this.u, t = (this.tags.children[0] as THREE.Mesh).material as THREE.ShaderMaterial;
    u.uTime.value = this.time;
    u.uEye.value.copy(this.camera.position);
    u.uRef.value = this.camera.position.distanceTo(this.look);
    s.uTint.value.copy(accent2);
    s.uAccent.value.copy(accent);
    s.uNight.value = this.night;
    s.uAspect.value = aspect;
    s.uScan.value = 0.5 + 0.55 * Math.sin((this.beats * Math.PI) / 8);
    s.uPower.value = 1 + 0.35 * this.rush + (safe ? 0.12 : 0.22) * a.kick;
    s.uJolt.value = this.jolt;
    t.uniforms.uAccent.value.copy(accent).multiplyScalar(lerp(0.78, 1, this.night));
    t.uniforms.uZoom.value = this.zoom;
    this.camera.matrixWorld.extractBasis(t.uniforms.uCamX.value, t.uniforms.uCamY.value, new THREE.Vector3());
    this.comp.u.uFade.value = opacity;
  }

  private direct(a: AudioFeatures) {
    if (a.barHit) this.bars++;
    if (a.dropHit) return this.setCam('WHALE');
    const big = this.whale > 0.5, next = big ? (['WHALE', 'RIBS'] as const) : (['BELT', 'TURN', 'CLOSE'] as const);
    if (a.state === 'build') {
      if (this.cam !== 'BELT') this.setCam('BELT');
    } else if (!(next as readonly string[]).includes(this.cam)) this.setCam(next[0]);
    else if (this.bars >= 4 && this.camT > 6) this.setCam(next[((next as readonly string[]).indexOf(this.cam) + 1) % next.length]);
  }

  private setCam(c: XrayCam) {
    this.cam = c;
    this.camT = 0;
    this.bars = 0;
    this.star = Math.round(this.belt / GAP) + 1;
  }

  /** luggage, whale, rollers and the boxes around what was found */
  private put(a: AudioFeatures) {
    const first = Math.floor(this.belt / GAP) - 6, used = this.bags.map(() => 0), box = this.box.array as Float32Array, tag = this.tag.array as Float32Array, away = smoothstep(0, 1, this.whale) * 1.6;
    let n = 0;
    const alone = this.cam === 'TURN' || this.cam === 'CLOSE';
    const found = (x: number, y: number, w: number, h: number, label: number, sure: number) => {
      box.set([x, y, w, h], n * 4);
      tag.set([label, sure], n * 2);
      n++;
    };
    for (let i = 0; i < SHOWN; i++) {
      const id = first + i, kind = (((id * 2) % 5) + 5) % 5, x = id * GAP - this.belt, y = 5.5 * away * Math.sin(id * 5.1 + 1) - 9 * away ** 2 + 0.05 * a.kick * Math.sin(id * 2.3);
      this.bags[kind].at.setXYZW(used[kind]++, x, y, 0, 1);
      if (away < 0.1) FINDS.forEach((q, k) => q[0] === kind && found(x + q[1], y + q[2], q[3], q[4], k, alone ? (id === this.star ? smoothstep(0.4 + (k % 2) * 0.9, 1.2 + (k % 2) * 0.9, this.camT) : 0) : smoothstep(2.4, 1.2, x + q[1]) * smoothstep(-6, -4, x)));
    }
    this.bags.forEach(({ mesh, at }, k) => {
      (mesh.geometry as THREE.InstancedBufferGeometry).instanceCount = used[k];
      at.needsUpdate = true;
    });
    // it comes in from the right and takes its time
    const wx = lerp(17, 0, smoothstep(-1.6, 0.6, this.swim)) + 1.1 * Math.sin(Math.max(this.swim, 0) * 0.4);
    this.whaleMesh.visible = this.whale > 0.02;
    // and leaves to the left
    const gone = a.state === 'drop' || a.state === 'breakdown' ? 0 : (1 - this.whale) * -14;
    this.whaleAt.setXYZW(0, wx + gone, 0.1, 0, 1);
    this.whaleAt.needsUpdate = true;
    if (this.whale > 0.9 && this.night < 0.5) WHALE_FINDS.forEach((q, k) => found(wx + q[0], q[1], q[2], q[3], FINDS.length + k, smoothstep(1.2 + k * 1.1, 2 + k * 1.1, this.swim)));
    for (let i = 0; i < 60; i++) this.rollers.setXYZW(i, (i - 30) * 0.42 - (this.belt % 0.42), -1.62 - 1.5 * this.whale, 0, 1);
    this.rollers.needsUpdate = true;
    this.tagGeo.instanceCount = n;
    this.box.needsUpdate = this.tag.needsUpdate = true;
  }

  private place(aspect: number) {
    const c = this.camera, t = this.camT, wide = Math.max(1, 1.55 / aspect), L = this.look;
    let fov = 16, an = 0, up = 0, dist = 16.5 * wide;
    L.set(0, -0.12, 0);
    if (this.cam === 'TURN') {
      // one bag, looked at from all sides
      an = Math.sin(t * 0.55) * 1.15;
      up = 0.3 * Math.sin(t * 0.4);
      dist = 13 * wide;
      L.x = this.star * GAP - this.belt;
    } else if (this.cam === 'CLOSE') {
      an = 0.25 * Math.sin(t * 0.5);
      dist = 9.2 * wide;
      L.set(this.star * GAP - this.belt + 0.75 * Math.sin(t * 0.45 - 0.8), 0.05, 0);
    } else if (this.cam === 'WHALE') {
      an = -0.12 + 0.3 * Math.sin(t * 0.25);
      up = 0.14 * Math.sin(t * 0.33);
      fov = 24;
      dist = (15 + 6.5 * smoothstep(0.5, 3.5, t)) * wide;
      L.y = 0;
    } else if (this.cam === 'RIBS') {
      an = -0.75 + t * 0.09;
      up = 0.1;
      fov = 34;
      dist = 9;
      L.set(-1.2, -0.05, 0);
    }
    this.zoom = (dist * Math.tan((fov * Math.PI) / 360)) / 2.3;
    c.fov = fov;
    c.aspect = aspect;
    c.position.set(Math.sin(an) * Math.cos(up), Math.sin(up), Math.cos(an) * Math.cos(up)).multiplyScalar(dist).add(L);
    c.lookAt(L);
    c.updateProjectionMatrix();
    c.updateMatrixWorld();
  }

  render(r: THREE.WebGLRenderer, target: THREE.WebGLRenderTarget) {
    if (this.thick.width !== target.width || this.thick.height !== target.height) for (const t of [this.thick, this.out]) t.setSize(target.width, target.height);
    this.scan.u.uPx.value.set(1 / target.width, 1 / target.height);
    const old = r.getClearColor(new THREE.Color()), alpha = r.getClearAlpha();
    r.setClearColor(0x000000, 0);
    r.setRenderTarget(this.thick);
    r.clear();
    r.render(this.scene, this.camera);
    r.setClearColor(old, alpha);
    this.scan.render(r, this.out);
    r.autoClear = false;
    r.setRenderTarget(this.out);
    r.render(this.tags, this.camera);
    this.comp.render(r, target, 0, false);
  }

  dispose() {
    for (const o of [this.scan, this.comp, this.thick, this.out, this.bandMap, this.labels]) o.dispose();
    for (const m of [...this.scene.children, ...this.tags.children] as THREE.Mesh[]) {
      m.geometry.dispose();
      (m.material as THREE.Material).dispose();
    }
  }
}

function volume(g: THREE.BufferGeometry) {
  const p = g.getAttribute('position'), a = g.index!.array, v = [0, 1, 2].map(() => new THREE.Vector3());
  let s = 0;
  for (let i = 0; i < a.length; i += 3) {
    v.forEach((q, k) => q.fromBufferAttribute(p, a[i + k]));
    s += v[0].dot(v[1].cross(v[2]));
  }
  return s;
}

/** one line of a texture for every label */
function words(list: string[]): THREE.Texture {
  // no canvas in the tests
  if (typeof document === 'undefined') return new THREE.Texture();
  const c = document.createElement('canvas'), W = 512, H = 72;
  c.width = W;
  c.height = H * list.length;
  const x = c.getContext('2d')!;
  x.fillStyle = '#fff';
  x.font = `600 46px "JetBrains Mono", ui-monospace, Menlo, monospace`;
  x.textBaseline = 'middle';
  list.forEach((s, i) => x.fillText(s, 4, H * (i + 0.5)));
  const t = new THREE.CanvasTexture(c);
  t.anisotropy = 8;
  return t;
}
