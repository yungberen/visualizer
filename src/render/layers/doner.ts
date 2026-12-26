import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import type { AudioFeatures } from '../../audio/audioEngine';
import { COLS, ROWS, Spit } from '../../doner/spit';
import { clamp, lerp, rng, smoothstep } from '../../util/math';
import { Pass, makeRT } from '../pass';
import { BIT_VERT, COUNTER_FRAG, FLAT_VERT, GRILL_FRAG, PEEL_FRAG, PEEL_VERT, PROP_FRAG, PROP_VERT, SPIT_FRAG, SPIT_VERT, WALL_FRAG, WINDOW_FRAG } from './donerShaders';
import { PRINT_COMP } from './popup';

export const DONER_CAMS = ['SHOP', 'GRILL', 'KNIFE', 'RIBBON', 'CAT'] as const;
export type DonerCam = (typeof DONER_CAMS)[number];
const BANDS = 24, BITS = 150, GRILL = -0.3, KNIFE = 2.75, TABLE = -0.9, V = THREE.Vector3;

interface Bit { p: THREE.Vector3; v: THREE.Vector3; r: THREE.Euler; w: THREE.Vector3; size: number; life: number }

/** DONER: the spit records the sound at the grill; at the drop the knife peels it as one ribbon, and it can be a disco ball. */
export class Doner {
  cam: DonerCam = 'SHOP';
  disco = 0;
  /** how thick the spit is; the build cuts it down */
  size = 1;
  long = 0;
  cuts = 0;

  private spit = new Spit();
  private tex = new THREE.DataTexture(this.spit.data, COLS, ROWS, THREE.RGBAFormat, THREE.UnsignedByteType);
  private time = 0;
  private beats = 0;
  private bars = 0;
  private camT = 0;
  private dropBeats = 0;
  private clock = 0;
  private peak = 0.3;
  private bands = new Float32Array(BANDS);
  private bits: Bit[] = [];
  private nextBit = 0;
  private random = rng(5);
  private rain = 0;
  private swing = 0;
  private u: Record<string, THREE.IUniform>;
  private scene = new THREE.Scene();
  private camera = new THREE.PerspectiveCamera(34, 1, 0.1, 200);
  private meat: THREE.Mesh[] = [];
  private peel: THREE.Mesh[] = [];
  private knife: THREE.Mesh[] = [];
  private pieces: THREE.InstancedMesh;
  private cat = new THREE.Group();
  private head: THREE.Mesh;
  private sign: THREE.Texture;
  private out = makeRT(2, 2, { samples: 4, depth: true, type: THREE.UnsignedByteType });
  private wet = makeRT(2, 2, { type: THREE.UnsignedByteType });
  private glass: Pass;
  private comp = new Pass(PRINT_COMP, { tMap: { value: this.out.texture }, uFade: { value: 1 } }, { blending: THREE.AdditiveBlending, transparent: true });

  constructor() {
    this.tex.wrapS = THREE.RepeatWrapping;
    this.tex.magFilter = this.tex.minFilter = THREE.LinearFilter;
    this.sign = neon();
    const n = (value: unknown) => ({ value });
    this.u = {
      tSpit: n(this.tex), tSign: n(this.sign), uSize: n(1), uHeat: n(1), uNight: n(0), uDisco: n(0), uTime: n(0), uTurn: n(0), uKick: n(0), uFade: n(1), uOpen: n(0), uLit: n(1), uShut: n(0),
      uClock: n(0), uLong: n(0.01), uKnife: n(KNIFE), uBeat: n(0), uBands: n(this.bands),
      uNeon: n(new THREE.Color('#ff2f6d')), uNeon2: n(new THREE.Color('#19d3e6')), uParty: n(new THREE.Color('#ffd23c')),
    };
    const mat = (vertexShader: string, fragmentShader: string, o: THREE.ShaderMaterialParameters = {}) => new THREE.ShaderMaterial({ vertexShader, fragmentShader, uniforms: this.u, side: THREE.DoubleSide, ...o });
    const add = (g: THREE.BufferGeometry, m: THREE.Material, twin = true) => {
      const list = [new THREE.Mesh(g, m)];
      // the same thing upside down below the counter is its reflection
      if (twin) {
        const x = new THREE.Mesh(g, m);
        x.scale.y = -1;
        x.position.y = TABLE * 2;
        list.push(x);
      }
      for (const x of list) {
        x.frustumCulled = false;
        this.scene.add(x);
      }
      return list;
    };
    const wall = add(new THREE.PlaneGeometry(90, 50).translate(0, 10, -7), mat(FLAT_VERT, WALL_FRAG, { depthWrite: false }), false)[0];
    wall.renderOrder = -2;
    this.meat = add(new THREE.PlaneGeometry(1, 1, 220, 110), mat(SPIT_VERT, SPIT_FRAG));
    const strip = new THREE.PlaneGeometry(1, 2, 1100, 4).translate(0.5, 0, 0);
    this.peel = add(strip, mat(PEEL_VERT, PEEL_FRAG));
    const prop = mat(PROP_VERT, PROP_FRAG), steel = [0.75, 0.75, 0.78, 1], grey = [0.3, 0.3, 0.32, 0.8];
    const face = Math.atan2(-Math.cos(GRILL) * 1.0, 0.75), gx = 4.7, gz = -1.9;
    const turn = (g: THREE.BufferGeometry) => g.rotateY(face).translate(gx, 0, gz);
    add(mergeGeometries([
      paint(new THREE.CylinderGeometry(0.13, 0.13, 15, 12).translate(0, 6.3, 0), steel),
      paint(new THREE.LatheGeometry([[0, -0.45], [3.7, -0.45], [4.1, -0.05], [4.2, -0.05], [4.0, -0.6], [2.2, -0.75], [1.8, -0.9], [0, -0.9]].map(([x, y]) => new THREE.Vector2(x, y)), 64), steel),
      paint(new THREE.SphereGeometry(0.95, 32, 20).scale(1, 0.82, 1).translate(0, 10.7, 0), [0.85, 0.035, 0.02, 0.12]),
      paint(new THREE.SphereGeometry(0.42, 20, 14).scale(1, 1.9, 1).translate(0, 12.1, 0), [0.10, 0.42, 0.04, 0.12]),
      paint(new THREE.ConeGeometry(0.09, 0.5, 8).rotateZ(0.3).translate(-0.06, 13.05, 0), [0.22, 0.4, 0.07, 0]),
      ...[-1, 1].map((s) => paint(turn(new THREE.BoxGeometry(0.22, 11.6, 0.5).translate(s * 1.95, 4.9, -0.1)), grey)),
      ...[-0.6, 10.4].map((y) => paint(turn(new THREE.BoxGeometry(4.1, 0.5, 0.6).translate(0, y, -0.1)), grey)),
    ]), prop);
    add(turn(new THREE.PlaneGeometry(3.7, 10.6).translate(0, 4.9, 0.1)), mat(FLAT_VERT, GRILL_FRAG));
    this.knife = add(blade(), prop);
    const table = add(new THREE.PlaneGeometry(90, 60).rotateX(-Math.PI / 2).translate(0, TABLE, 20), mat(FLAT_VERT, COUNTER_FRAG, { transparent: true }), false)[0];
    table.renderOrder = 2;
    const curl = new THREE.PlaneGeometry(1, 1.5, 6, 8), q = curl.getAttribute('position');
    for (let i = 0; i < q.count; i++) {
      const x = q.getX(i) * (1 - 0.3 * Math.abs(q.getY(i))), y = q.getY(i);
      q.setXYZ(i, x, y, 0.55 * y * y + 0.18 * Math.cos(x * 4) + 0.1 * x * y);
    }
    curl.computeVertexNormals();
    this.pieces = new THREE.InstancedMesh(curl, mat(BIT_VERT, PEEL_FRAG), BITS);
    this.pieces.frustumCulled = false;
    this.pieces.renderOrder = 3;
    this.scene.add(this.pieces);
    for (let i = 0; i < BITS; i++) this.bits.push({ p: new V(0, -50, 0), v: new V(), r: new THREE.Euler(), w: new V(), size: 0, life: 0 });
    const cat = kitty();
    this.head = new THREE.Mesh(cat.head, prop);
    this.head.position.y = 2.75;
    this.cat.add(new THREE.Mesh(cat.body, prop), this.head);
    this.cat.position.set(-5.4, TABLE, 5.2);
    for (const c of this.cat.children) c.renderOrder = 4;
    this.scene.add(this.cat);
    this.glass = new Pass(WINDOW_FRAG, { tMap: { value: this.out.texture }, uRain: { value: 0 }, uTime: this.u.uTime, uAspect: { value: 1 } });
  }

  update(a: AudioFeatures, dt: number, aspect: number, _fg: THREE.Color, accent: THREE.Color, accent2: THREE.Color, opacity: number, safe: boolean) {
    dt = Math.min(dt, 0.05);
    const ease = (from: number, to: number, tau: number) => lerp(from, to, 1 - Math.exp(-dt / tau)), beat = (dt * clamp(a.bpm || 120, 60, 200)) / 60, build = a.state === 'build' ? a.buildup : 0, drop = a.state === 'drop', rest = a.state === 'breakdown', kick = a.kick * (safe ? 0.6 : 1), u = this.u;
    this.time += dt;
    this.camT += dt;
    const step = (k: number) => Math.floor((this.beats + beat) * k) !== Math.floor(this.beats * k), half = step(2), one = step(1);
    this.beats += beat;
    this.peak = Math.max(this.peak * Math.exp(-dt / 6), 0.25);
    for (let i = 0; i < BANDS; i++) {
      const s = a.spectrum[Math.floor(100 * (i / BANDS) ** 1.5)];
      this.peak = Math.max(this.peak, s);
      const v = smoothstep(0.2, 1, s / this.peak);
      this.bands[i] = ease(this.bands[i], v, v > this.bands[i] ? 0.03 : 0.15);
    }
    // it turns against the clock, from the grill past the guest to the knife
    this.spit.roast(beat * (rest ? 0.25 : 0.8 + build * 0.9 + (drop ? 0.5 : 0)), GRILL, this.bands);
    this.tex.needsUpdate = true;

    if (a.dropHit || (drop && this.dropBeats < 0)) {
      this.dropBeats = 0;
      this.long = 0;
      this.size = Math.max(this.size, 0.5);
    }
    if (drop) this.dropBeats += beat;
    else this.dropBeats = -1;
    const leg = Math.floor(this.dropBeats / 16) % 2;
    this.disco = clamp(this.disco + (drop && leg === 1 ? dt * 2.2 : -dt * 2.5));
    this.size = drop ? 1 + 0.45 * Math.exp(-Math.max(0, this.dropBeats) * 0.7) * Math.cos(this.dropBeats * 3.2) * -1 + 0.05 * kick : ease(this.size, 1 - 0.62 * build, build ? 0.15 : 0.9);
    this.size = clamp(this.size, 0.35, 1.5);
    this.clock += drop || this.long > 0 ? dt * 1.5 : 0;
    this.long = drop ? Math.min(19, this.long + dt * (this.long < 6 ? 5.5 : 2)) : Math.max(0, this.long - dt * 14);

    // the knife works on the beat, faster and faster in the build
    const h = drop ? 0.5 + 0.36 * Math.sin(this.clock * 0.8) : 0.5 + 0.34 * Math.sin(this.beats * 1.9), now = !rest && !drop && (build > 0.5 ? half : one || a.kickHit);
    if (now) {
      const w = 0.09 + 0.08 * this.random(), r = this.spit.cut(KNIFE, h - w, h + w) * this.size;
      this.cuts++;
      this.swing = 1;
      const b = this.bits[this.nextBit++ % BITS], out = new V(Math.cos(KNIFE), 0, Math.sin(KNIFE));
      b.p.copy(out).multiplyScalar(r + 0.1).setY(h * 10);
      b.v.copy(out).multiplyScalar(1.6 + 2 * this.random()).add(new V(0, 1.5 + 4 * build, 0.8));
      b.r.set(0, -KNIFE + Math.PI / 2, 0);
      b.w.set(this.random() - 0.5, this.random() - 0.5, this.random() - 0.5).multiplyScalar(9);
      b.size = 0.7 + w * 5;
      b.life = 7;
    }
    if (drop) this.spit.cut(KNIFE, h - 0.09, h + 0.09, 4);
    this.swing = Math.max(0, this.swing - dt * 5);
    this.knives(h, drop, rest);
    this.fall(dt);

    u.uTime.value = this.time;
    u.uTurn.value = this.spit.turn;
    u.uKick.value = kick;
    u.uBeat.value = this.beats;
    u.uSize.value = this.size;
    u.uDisco.value = this.disco;
    u.uHeat.value = ease(u.uHeat.value, rest ? 0.05 : (0.75 + 0.5 * a.bass + 0.35 * build) * (1 - 0.75 * this.disco), 0.12);
    u.uNight.value = ease(u.uNight.value, rest ? 1 : 0, 0.5);
    u.uShut.value = rest ? 1 : 0;
    u.uOpen.value = ease(u.uOpen.value, drop ? 0.55 : 0, 0.3);
    // in the build the sign loses its letters and gets them back one by one
    u.uLit.value = build ? 0.2 * Math.ceil(clamp((build - 0.1) / 0.85) * 5) : 1;
    u.uClock.value = this.clock;
    u.uLong.value = Math.max(0.01, this.long);
    (u.uNeon.value as THREE.Color).lerp(accent, 0.03);
    (u.uNeon2.value as THREE.Color).lerp(accent2, 0.03);
    for (const p of this.peel) p.visible = this.long > 0.05;
    for (let i = 0; i < 2; i++) {
      this.meat[i].rotation.y = 0;
      this.meat[i].rotation.y = -this.spit.turn * 1;
    }

    this.cat.visible = u.uNight.value > 0.02;
    this.cat.position.y = lerp(TABLE - 5, TABLE, smoothstep(0.1, 0.8, u.uNight.value));
    // it looks at the meat, and now and then at you
    const me = smoothstep(5.2, 5.6, this.beats % 8) * (1 - smoothstep(7.4, 7.8, this.beats % 8));
    this.head.rotation.set(0.25 * (1 - me), lerp(2.45, 0.35, me), 0.12 * Math.sin(this.beats * 0.785));
    this.cat.children[0].rotation.y = 2.3;
    this.rain = ease(this.rain, rest ? 1 : 0, 0.5);
    this.glass.u.uRain.value = this.rain;
    this.glass.u.uAspect.value = aspect;
    this.comp.u.uFade.value = opacity;
    this.direct(a, build, drop, rest);
    this.aim(aspect);
  }

  private knives(h: number, drop: boolean, rest: boolean) {
    const r = this.spit.radius(KNIFE, h) * this.size + (drop ? 0.05 : 0.55 - 0.6 * this.swing) + (rest ? 6 : 0), [k, m] = this.knife;
    k.position.set(Math.cos(KNIFE) * r, h * 10, Math.sin(KNIFE) * r);
    k.rotation.set(0.12, -KNIFE + Math.PI / 2, 0.35 + 0.5 * this.swing, 'YXZ');
    k.visible = m.visible = !rest;
    m.position.set(k.position.x, TABLE * 2 - k.position.y, k.position.z);
    m.rotation.set(-k.rotation.x, k.rotation.y, -k.rotation.z, 'YXZ');
  }
  private fall(dt: number) {
    const m = new THREE.Matrix4(), q = new THREE.Quaternion(), s = new V();
    this.bits.forEach((b, i) => {
      if (b.life > 0) {
        b.life -= dt;
        const far = Math.hypot(b.p.x, b.p.z), floor = far < 4 ? -0.25 : TABLE + 0.2;
        if (b.p.y > floor + 0.02 || b.v.y > 0) {
          b.v.y -= 14 * dt;
          b.p.addScaledVector(b.v, dt);
          b.r.set(b.r.x + b.w.x * dt, b.r.y + b.w.y * dt, b.r.z + b.w.z * dt);
          if (b.p.y <= floor) {
            b.p.y = floor + 0.01;
            b.v.set(0, 0, 0);
            b.r.set(-Math.PI / 2, 0, b.r.z);
          }
        }
      }
      this.pieces.setMatrixAt(i, m.compose(b.p, q.setFromEuler(b.r), s.setScalar(Math.max(1e-4, b.size * smoothstep(0, 0.6, b.life)))));
    });
    this.pieces.instanceMatrix.needsUpdate = true;
  }

  private direct(a: AudioFeatures, build: number, drop: boolean, rest: boolean) {
    if (a.barHit) this.bars++;
    const next: readonly DonerCam[] = drop ? ['RIBBON'] : rest ? ['CAT'] : build ? ['KNIFE', 'SHOP'] : ['SHOP', 'GRILL', 'KNIFE'];
    if (!next.includes(this.cam)) this.setCam(next[0]);
    else if (next.length > 1 && this.bars >= 4 && this.camT > 6) this.setCam(next[(next.indexOf(this.cam) + 1) % next.length]);
  }
  private setCam(c: DonerCam) {
    this.cam = c;
    this.camT = 0;
    this.bars = 0;
  }
  private aim(aspect: number) {
    const c = this.camera, t = this.camT, s = Math.sin(this.time * 0.23), look = new V(), p = c.position, wide = Math.max(1, 1.45 / aspect);
    let fov = 34;
    if (this.cam === 'GRILL') {
      p.set(-3.6 + 0.12 * t, 3.2 + 0.12 * t, 9.6);
      look.set(1.7, 5.6, 0);
      fov = 40;
    } else if (this.cam === 'KNIFE') {
      p.set(-9.2 + 0.1 * t, 7.2 - 0.1 * t, 8.6);
      look.set(-1.0, 5.2, 0);
      fov = 42;
    } else if (this.cam === 'RIBBON') {
      const w = 1.45 + 0.75 * Math.sin(t * 0.2), far = 11.5 + 7 * smoothstep(0, 4, t) + 1.5 * Math.sin(t * 0.31);
      p.set(Math.cos(w) * far, 5 + 4.4 * Math.sin(t * 0.27 + 0.4), Math.sin(w) * far);
      look.set(0, 5.6, 0);
      fov = 48;
    } else if (this.cam === 'CAT') {
      p.set(-1.8 + 0.5 * s, 3.4, 20 - 0.12 * Math.min(t, 20));
      look.set(-1.3, 4.9, 0);
    } else {
      p.set(2.4 * s - 1, 4.2, 23);
      look.set(-0.4, 5.6, 0);
    }
    c.fov = Math.min(80, fov * wide);
    c.aspect = aspect;
    c.updateProjectionMatrix();
    c.lookAt(look);
    c.updateMatrixWorld();
  }

  render(r: THREE.WebGLRenderer, target: THREE.WebGLRenderTarget) {
    if (this.out.width !== target.width || this.out.height !== target.height) for (const x of [this.out, this.wet]) x.setSize(target.width, target.height);
    r.setRenderTarget(this.out);
    r.clear();
    r.render(this.scene, this.camera);
    const wet = this.rain > 0.01;
    if (wet) {
      this.glass.render(r, this.wet, 0, false);
      r.autoClear = false;
    }
    this.comp.u.tMap.value = (wet ? this.wet : this.out).texture;
    this.comp.render(r, target, 0, false);
  }

  dispose() {
    for (const o of [this.tex, this.sign, this.out, this.wet, this.glass, this.comp, this.pieces]) o.dispose();
    this.scene.traverse((o) => {
      if (!(o instanceof THREE.Mesh)) return;
      o.geometry.dispose();
      (o.material as THREE.Material).dispose();
    });
  }
}

/** colour and mirror for all of a part; alpha above 1.5 glows by itself */
export function paint(g: THREE.BufferGeometry, c: number[]) {
  const x = g.index ? g.toNonIndexed() : g, n = x.getAttribute('position').count;
  x.deleteAttribute('uv');
  x.setAttribute('aC', new THREE.Float32BufferAttribute(Array.from({ length: n * 4 }, (_, i) => c[i % 4]), 4));
  return x;
}
function blade() {
  const s = new THREE.Shape();
  s.moveTo(-0.28, 0);
  s.lineTo(0.28, 0);
  s.lineTo(0.28, 4.6);
  s.quadraticCurveTo(0.25, 5.3, -0.28, 5.5);
  s.closePath();
  return mergeGeometries([
    paint(new THREE.ExtrudeGeometry(s, { depth: 0.05, bevelEnabled: false }).translate(0, -2.4, 0), [0.95, 0.96, 1, 1]),
    paint(new THREE.CapsuleGeometry(0.24, 1.5, 6, 12).translate(0, -3.4, 0.02), [0.05, 0.03, 0.025, 0.1]),
  ]);
}
export function kitty(fur = [0.035, 0.032, 0.045, 0.05]) {
  const ball = (x: number, y: number, z: number, rx: number, ry: number, rz: number, c = fur) => paint(new THREE.SphereGeometry(1, 28, 20).scale(rx, ry, rz).translate(x, y, z), c);
  const tail = new THREE.TubeGeometry(new THREE.CatmullRomCurve3([[0, 0.2, -0.8], [-0.9, 0.18, -1.3], [-1.7, 0.2, -0.7], [-1.9, 0.5, 0.1], [-1.6, 0.85, 0.35]].map((p) => new V(...p))), 40, 0.17, 10);
  const ear = (s: number) => paint(new THREE.ConeGeometry(0.27, 0.62, 14).rotateZ(-s * 0.25).translate(s * 0.42, 0.72, -0.05), fur), eye = [0.6, 1.5, 0.25, 2];
  return {
    body: mergeGeometries([ball(0, 0.85, -0.25, 0.95, 0.9, 1.0), ball(0, 1.55, 0.05, 0.68, 1.15, 0.7), ball(-0.3, 0.6, 0.62, 0.2, 0.75, 0.22), ball(0.3, 0.6, 0.62, 0.2, 0.75, 0.22), ball(-0.3, 0.12, 0.8, 0.24, 0.14, 0.32), ball(0.3, 0.12, 0.8, 0.24, 0.14, 0.32), paint(tail, fur)]),
    head: mergeGeometries([ball(0, 0.1, 0, 0.74, 0.64, 0.66), ball(0, -0.12, 0.5, 0.3, 0.22, 0.25), ear(-1), ear(1), ball(-0.28, 0.16, 0.57, 0.14, 0.13, 0.08, eye), ball(0.28, 0.16, 0.57, 0.14, 0.13, 0.08, eye), ball(-0.28, 0.16, 0.64, 0.035, 0.11, 0.03, [0, 0, 0, 2]), ball(0.28, 0.16, 0.64, 0.035, 0.11, 0.03, [0, 0, 0, 2])]),
  };
}
/** red: the tube, green: its glow */
function neon() {
  if (typeof document === 'undefined') return new THREE.Texture();
  const c = document.createElement('canvas');
  c.width = 1024;
  c.height = 1024;
  const g = c.getContext('2d')!;
  g.fillStyle = '#000';
  g.fillRect(0, 0, 1024, 1024);
  g.globalCompositeOperation = 'lighter';
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  g.lineJoin = 'round';
  const put = (t: string, x: number, y: number, px: number, w: number) => {
    g.font = `800 ${px}px "Avenir Next", "Futura", "Helvetica Neue", Arial, sans-serif`;
    g.strokeStyle = '#0a0';
    g.shadowColor = '#0f0';
    g.lineWidth = w;
    for (const b of [46, 18]) {
      g.shadowBlur = b;
      g.strokeText(t, x, y);
    }
    g.shadowBlur = 2;
    g.shadowColor = g.strokeStyle = '#f00';
    g.lineWidth = w * 0.55;
    g.strokeText(t, x, y);
  };
  put('DÖNER', 512, 272, 270, 13);
  put('AÇIK', 256, 768, 170, 11);
  put('KAPALI', 768, 768, 118, 9);
  const t = new THREE.CanvasTexture(c);
  t.anisotropy = 8;
  return t;
}
