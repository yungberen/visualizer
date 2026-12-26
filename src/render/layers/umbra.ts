import * as THREE from 'three';
import type { AudioFeatures } from '../../audio/audioEngine';
import { Carve, SIZES } from '../../umbra/carve';
import { cat, dancer, singer } from '../../umbra/figures';
import { clamp, lerp, smoothstep } from '../../util/math';
import { Pass, makeRT } from '../pass';
import { PRINT_COMP } from './popup';
import { JUNK_FRAG, JUNK_VERT, ROOM_FRAG } from './umbraShaders';

export const UMBRA_CAMS = ['CORNER', 'REVEAL', 'WALL', 'JUNK'] as const;
export type UmbraCam = (typeof UMBRA_CAMS)[number];
export const ACTS = ['DANCERS', 'SINGERS', 'CATS'] as const;
const EACH = 420, KINDS = 8, COUNT = EACH * KINDS, SPAN = 4.2, MID = 2, DEEP = 7;

/** UMBRA: a cloud of junk that means nothing, and the two shadows it throws, which dance. */
export class Umbra {
  cam: UmbraCam = 'CORNER';
  act = 0;
  night = 0;
  /** 1 = every piece is where the shadows need it, 0 = a heap on the floor */
  held = 1;
  readonly pos = new Float32Array(COUNT * 4);

  private vel = new Float32Array(COUNT * 3);
  private seed = new Float32Array(COUNT * 6);
  private carve = new Carve();
  private time = 0;
  private churn = 0;
  private beats = 0;
  private camT = 0;
  private bars = 0;
  private slack = 0;
  private big = 1;
  private open = [0, 0];
  private goal = [0, 0, 0];
  private last = new Float32Array(COUNT * 3);
  /** how far the junk stands from the back wall; the shadow there does not care */
  private shift = 0;
  private spin = new Float32Array(COUNT * 4);
  private scene = new THREE.Scene();
  private camera = new THREE.PerspectiveCamera(36, 1, 0.1, 60);
  private lamps = [0, 1].map((k) => {
    const c = new THREE.OrthographicCamera(-SPAN, SPAN, SPAN, -SPAN, 0, 2 * DEEP);
    c.position.set(k ? DEEP : 0, MID, k ? 0 : DEEP);
    c.lookAt(0, MID, 0);
    c.updateMatrixWorld();
    return c;
  });
  private rt = makeRT(2, 2, { depth: true, samples: 4 });
  private shadows = [0, 1].map(() => {
    const t = makeRT(1536, 1536, { depth: true, type: THREE.UnsignedByteType });
    t.depthTexture = new THREE.DepthTexture(1536, 1536);
    return t;
  });
  private comp = new Pass(PRINT_COMP, { tMap: { value: this.rt.texture }, uFade: { value: 1 } }, { blending: THREE.AdditiveBlending, transparent: true });
  private room: Pass;
  private u: Record<string, THREE.IUniform>;

  constructor() {
    const f = (v = 0) => ({ value: v }), v3 = () => ({ value: new THREE.Vector3() }), col = () => ({ value: new THREE.Color() });
    this.u = {
      tShadowA: { value: null }, tShadowB: { value: null }, uLampA: col(), uLampB: col(), uAmb: col(), uWall: col(), uEye: v3(), uOn: { value: new THREE.Vector2(1, 1) }, uSoft: f(0.03), uTime: f(), uShift: f(),
      uInks: { value: Array.from({ length: 6 }, () => new THREE.Color()) },
    };
    this.room = new Pass(ROOM_FRAG, { ...this.u, uCamX: v3(), uCamY: v3(), uCamZ: v3(), uTan: f(), uAspect: f() });
    for (let i = 0; i < this.seed.length; i++) this.seed[i] = Math.random();
    const mat = new THREE.ShaderMaterial({ vertexShader: JUNK_VERT, fragmentShader: JUNK_FRAG, uniforms: this.u, side: THREE.DoubleSide });
    things().forEach((g, k) => {
      const out = new THREE.InstancedBufferGeometry();
      out.index = g.index;
      for (const n in g.attributes) out.setAttribute(n, g.getAttribute(n));
      // every kind has its own stretch of the shared arrays
      out.setAttribute('aPos', new THREE.InstancedBufferAttribute(this.pos.subarray(k * EACH * 4, (k + 1) * EACH * 4), 4));
      out.setAttribute('aSpin', new THREE.InstancedBufferAttribute(this.spin.subarray(k * EACH * 4, (k + 1) * EACH * 4), 4));
      out.setAttribute('aHue', new THREE.InstancedBufferAttribute(new Float32Array(EACH).map(() => Math.random()), 1));
      out.instanceCount = EACH;
      const m = new THREE.Mesh(out, mat);
      m.frustumCulled = false;
      this.scene.add(m);
    });
    this.figures();
    for (let i = 0; i < COUNT; i++) {
      this.target(i);
      this.last.set(this.goal, i * 3);
      this.pos.set([this.goal[0], this.goal[1], this.goal[2], SIZES[this.size(i)] * 1.15], i * 4);
    }
  }

  // few big ones, many small ones
  private size = (i: number) => (i % 10 < 6 ? 0 : i % 10 < 9 ? 1 : 2);

  private figures() {
    const b = this.beats, t = b - Math.floor(b), act = ACTS[this.act];
    if (act === 'DANCERS') this.carve.set(dancer(b, 0), dancer(b, 1), this.big);
    // they take turns: one sings the low half, the other the high half
    else if (act === 'SINGERS') this.carve.set(singer(this.open[0], Math.sin(Math.PI * b)), singer(this.open[1], -Math.sin(Math.PI * b)), this.big);
    else {
      const sway = Math.cos(Math.PI * b), nod = Math.exp(-5 * t);
      this.carve.set(cat(sway, nod), cat(-sway, nod), this.big);
    }
  }

  private target(i: number) {
    const s = this.seed, o = i * 6, tri = (x: number) => 1 - Math.abs((Math.abs(x) % 2) - 1), c = this.churn;
    // the pieces keep wandering inside the figures; nobody sees that in the shadows
    return this.carve.place(this.size(i), tri(s[o] * 2 + c * (0.1 + 0.25 * s[o + 3])), tri(s[o + 1] * 2 + c * 0.06 * (s[o + 4] - 0.3)), tri(s[o + 2] * 2 + c * (0.1 + 0.25 * s[o + 5])), this.goal, 0);
  }

  update(a: AudioFeatures, dt: number, aspect: number, fg: THREE.Color, accent: THREE.Color, accent2: THREE.Color, opacity: number, safe: boolean) {
    dt = Math.min(dt, 1 / 30);
    const ease = (from: number, to: number, tau: number) => lerp(from, to, 1 - Math.exp(-dt / tau)), bpm = clamp(a.bpm || 120, 60, 200), build = a.state === 'build', drop = a.state === 'drop', rest = a.state === 'breakdown';
    this.time += dt;
    this.camT += dt;
    this.beats += (dt * bpm * (rest ? 0.5 : 1)) / 60;
    // stay with the beat of the music
    if (a.beatHit && !rest) this.beats = Math.round(this.beats);
    this.churn += dt * (0.5 + 2.2 * a.level + (a.snareHit ? 6 : 0));
    const band = (from: number, to: number) => {
      let m = 0;
      for (let k = from; k < to; k++) m = Math.max(m, a.spectrum[k]);
      return m;
    };
    this.open[0] = ease(this.open[0], band(2, 24), 0.04);
    this.open[1] = ease(this.open[1], band(30, 90), 0.04);
    this.big = ease(this.big, drop ? 1.16 : 1, 0.2);
    this.night = ease(this.night, rest ? 1 : 0, rest ? 1.2 : 0.3);
    this.direct(a);
    this.figures();
    // the build-up loosens everything until it drops to the floor in the dark
    const fall = build && a.buildup > 0.86;
    this.held = fall ? 0 : 1;
    this.slack = ease(this.slack, build ? smoothstep(0.2, 0.85, a.buildup) : 0, 0.15);
    this.physics(dt, a, safe);
    this.place(aspect);
    this.uniforms(a, aspect, fg, accent, accent2, opacity, safe, fall ? 0.1 : build ? 1 - 0.45 * a.buildup : 1);
  }

  private physics(dt: number, a: AudioFeatures, safe: boolean) {
    const p = this.pos, v = this.vel, s = this.seed, spin = this.spin, g = this.goal, burst = a.dropHit ? 11 : 0;
    const k = 420, damp = Math.exp(-34 * dt), kick = a.kickHit && this.held ? (a.state === 'drop' ? 3.2 : 1.6) * (safe ? 0.8 : 1) : 0;
    for (let i = 0; i < COUNT; i++) {
      const o = i * 4, q = i * 3, e = i * 6, r = SIZES[this.size(i)];
      if (this.held) {
        const fit = SIZES[this.target(i)] * 1.15;
        p[o + 3] += (fit - p[o + 3]) * (1 - Math.exp(-12 * dt));
        // with one light out, that direction is free: the figure can be pulled apart along it
        const deep = 1 + this.night * 0.7, shake = this.slack * 0.5;
        g[2] *= deep;
        g[2] += this.shift;
        for (let c = 0; c < 3; c++) {
          // from one leg to the other without being seen on the way
          const jump = g[c] - this.last[q + c];
          if (Math.abs(jump) > 0.16) p[o + c] += jump;
          this.last[q + c] = g[c];
          const wob = shake * Math.sin(this.time * (5 + 9 * s[e + c]) + s[e + 3 + c] * 40) * (0.3 + s[e + ((c + 1) % 3)]);
          v[q + c] = (v[q + c] + (g[c] + wob - p[o + c]) * k * dt) * damp;
        }
        // a kick shoves the pieces along the light, where it does not show
        if (kick) {
          v[q + 2] += (s[e] - 0.5) * kick * 9;
          v[q] += (s[e + 1] - 0.5) * kick * 1.2;
        }
      } else {
        this.last.set([p[o], p[o + 1], p[o + 2]], q);
        v[q + 1] -= 13 * dt;
        v[q] *= 1 - 0.6 * dt;
        v[q + 2] *= 1 - 0.6 * dt;
      }
      if (burst) for (let c = 0; c < 3; c++) v[q + c] += (s[e + c] - (c === 1 ? 0 : 0.5)) * burst * 2;
      for (let c = 0; c < 3; c++) p[o + c] += v[q + c] * dt;
      if (!this.held) {
        // the heap: higher in the middle
        const floor = r * 0.7 + 0.42 * s[e + 4] * Math.max(0, 1 - (p[o] ** 2 + p[o + 2] ** 2) / 2.4);
        if (p[o + 1] < floor) {
          p[o + 1] = floor;
          v[q + 1] *= -0.32;
          v[q] = v[q] * 0.7 + (s[e] - 0.5) * 0.5;
          v[q + 2] = v[q + 2] * 0.7 + (s[e + 2] - 0.5) * 0.5;
        }
      }
      const n = Math.hypot(s[e] - 0.5, s[e + 1] - 0.5, s[e + 2] - 0.5) || 1, speed = Math.abs(v[q]) + Math.abs(v[q + 1]) + Math.abs(v[q + 2]);
      spin[o] = (s[e] - 0.5) / n;
      spin[o + 1] = (s[e + 1] - 0.5) / n;
      spin[o + 2] = (s[e + 2] - 0.5) / n;
      spin[o + 3] += dt * ((s[e + 3] - 0.5) * 2.5 + Math.min(speed, 12) * 0.5);
    }
    for (const m of this.scene.children as THREE.Mesh[]) for (const n of ['aPos', 'aSpin']) m.geometry.getAttribute(n).needsUpdate = true;
  }

  private direct(a: AudioFeatures) {
    if (a.barHit) this.bars++;
    if (a.dropHit) {
      this.act = 0;
      return this.setCam('CORNER');
    }
    if (a.state === 'build') {
      if (this.cam !== 'CORNER') this.setCam('CORNER');
    } else if (a.barHit && this.bars >= 4 && this.camT > 6) {
      this.setCam(UMBRA_CAMS[(UMBRA_CAMS.indexOf(this.cam) + 1) % UMBRA_CAMS.length]);
      if (this.cam === 'CORNER' || this.cam === 'WALL') this.act = (this.act + 1) % ACTS.length;
    }
  }

  private setCam(c: UmbraCam) {
    this.cam = c;
    this.shift = c === 'WALL' ? 2.4 : 0;
    this.camT = 0;
    this.bars = 0;
  }

  private place(aspect: number) {
    const c = this.camera, t = this.camT, wide = Math.max(1, 1.5 / aspect);
    const go = (fov: number, x: number, y: number, z: number, lx: number, ly: number, lz: number) => {
      c.fov = fov;
      c.position.set(x, y, z);
      c.lookAt(lx, ly, lz);
    };
    if (this.cam === 'REVEAL') {
      // from the side it is rubbish; from where the lamp stands it is somebody
      const an = Math.PI / 2 - (Math.PI / 2) * smoothstep(0, 1, clamp((t - 0.8) / 3)), r = 8.2 * wide;
      go(30, Math.sin(an) * r, 1.9 + 0.5 * Math.sin(an * 2), Math.cos(an) * r, 0, 1.75, 0);
    } else if (this.cam === 'WALL') {
      // first only the shadow, then backwards through whatever is making it
      const k = smoothstep(0, 1, clamp((t - 3) / 3.2));
      go(lerp(58, 33, k), 0.35 * k, 1.75, lerp(0.75, 8.6 * wide, k), 0, 1.8, -3.1);
    }
    else if (this.cam === 'JUNK') {
      const an = 0.55 + 0.25 * Math.sin(t * 0.3);
      go(44, Math.sin(an) * 2.9, 1.5 + 0.25 * Math.sin(t * 0.5), Math.cos(an) * 2.9, -0.5, 1.75, -0.5);
    } else {
      const an = Math.PI / 4 + 0.13 * Math.sin(this.time * 0.25), r = (8.9 - Math.min(t, 8) * 0.1) * wide;
      go(38, Math.sin(an) * r - 0.6, 2.3, Math.cos(an) * r - 0.6, -0.95, 1.72, -0.95);
    }
    c.aspect = aspect;
    c.updateProjectionMatrix();
    c.updateMatrixWorld();
  }

  private uniforms(a: AudioFeatures, aspect: number, fg: THREE.Color, accent: THREE.Color, accent2: THREE.Color, opacity: number, safe: boolean, power: number) {
    const u = this.u, s = this.room.u, h = accent.getHSL({ h: 0, s: 0, l: 0 }).h, cream = new THREE.Color(1, 0.95, 0.86), ink = u.uInks.value as THREE.Color[], pulse = 1 + 0.16 * a.kick * (safe ? 0.6 : 1);
    u.uLampA.value.copy(accent2).lerp(cream, 0.34).lerp(new THREE.Color(0.5, 0.72, 1), this.night * 0.85).multiplyScalar(pulse);
    u.uLampB.value.copy(accent).lerp(cream, 0.3).multiplyScalar(pulse);
    u.uAmb.value.setHSL((h + 0.68) % 1, 0.55, 0.13);
    u.uWall.value.copy(cream).lerp(fg, 0.1).multiplyScalar(0.96);
    u.uOn.value.set(power, power * (1 - this.night));
    u.uSoft.value = 0.03 + 0.05 * this.slack;
    u.uEye.value.copy(this.camera.position);
    u.uTime.value = this.time;
    u.uShift.value = this.shift;
    ink[0].copy(cream);
    ink[1].copy(accent);
    ink[2].copy(accent2);
    ink[3].setHSL((h + 0.5) % 1, 0.45, 0.42);
    ink[4].setHSL((h + 0.62) % 1, 0.4, 0.3);
    ink[5].setHSL((h + 0.08) % 1, 0.25, 0.75);
    this.camera.matrixWorld.extractBasis(s.uCamX.value, s.uCamY.value, s.uCamZ.value);
    s.uCamZ.value.negate();
    s.uTan.value = Math.tan((this.camera.fov * Math.PI) / 360);
    s.uAspect.value = aspect;
    this.comp.u.uFade.value = opacity;
  }

  render(r: THREE.WebGLRenderer, target: THREE.WebGLRenderTarget) {
    if (this.rt.width !== target.width || this.rt.height !== target.height) this.rt.setSize(target.width, target.height);
    const u = this.u;
    u.tShadowA.value = u.tShadowB.value = null;
    this.lamps.forEach((l, k) => {
      r.setRenderTarget(this.shadows[k]);
      r.clear();
      r.render(this.scene, l);
    });
    u.tShadowA.value = this.shadows[0].depthTexture;
    u.tShadowB.value = this.shadows[1].depthTexture;
    r.setRenderTarget(this.rt);
    r.clear();
    this.room.render(r, this.rt, 0, false);
    r.autoClear = false;
    r.render(this.scene, this.camera);
    this.comp.render(r, target, 0, false);
  }

  dispose() {
    for (const o of [this.room, this.comp, this.rt, ...this.shadows]) o.dispose();
    for (const m of this.scene.children as THREE.Mesh[]) {
      m.geometry.dispose();
      (m.material as THREE.Material).dispose();
    }
  }
}

/** eight kinds of junk, each about one unit from the middle to the end; aPaint marks a second colour */
function things(): THREE.BufferGeometry[] {
  const lathe = (p: number[][], n = 14) => new THREE.LatheGeometry(p.map(([x, y]) => new THREE.Vector2(x, y)), n);
  const join = (parts: [THREE.BufferGeometry, number][]) => {
    const pos: number[] = [], nor: number[] = [], paint: number[] = [], index: number[] = [];
    for (const [g, k] of parts) {
      const base = pos.length / 3, n = g.getAttribute('position').count;
      for (const v of g.getAttribute('position').array) pos.push(v);
      for (const v of g.getAttribute('normal').array) nor.push(v);
      for (const i of g.index?.array ?? Array.from({ length: n }, (_, j) => j)) index.push(base + i);
      for (let i = 0; i < n; i++) paint.push(k);
      g.dispose();
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
    g.setAttribute('aPaint', new THREE.Float32BufferAttribute(paint, 1));
    g.setIndex(index);
    return g;
  };
  const flat = (r: (a: number) => number, n: number, hole: number) => {
    const s = new THREE.Shape(Array.from({ length: n }, (_, i) => new THREE.Vector2(Math.cos((i / n) * Math.PI * 2) * r(i), Math.sin((i / n) * Math.PI * 2) * r(i))));
    if (hole) s.holes.push(new THREE.Path().absarc(0, 0, hole, 0, Math.PI * 2, true));
    return new THREE.ExtrudeGeometry(s, { depth: 0.24, bevelEnabled: false, curveSegments: 10 }).translate(0, 0, -0.12);
  };
  const ball = (r: number, x: number, y: number, z: number) => new THREE.SphereGeometry(r, 12, 9).translate(x, y, z);
  return [
    // bottle, tin, gear, spoon, toy block, ring, rubber duck, star
    join([[lathe([[0, -1], [0.36, -1], [0.38, 0.1], [0.14, 0.45], [0.13, 0.85], [0.17, 0.86], [0.17, 0.97], [0, 0.97]]), 0], [lathe([[0.39, -0.7], [0.395, -0.69], [0.395, -0.1], [0.39, -0.09]]), 1]]),
    join([[lathe([[0, -0.75], [0.52, -0.75], [0.56, -0.68], [0.56, 0.68], [0.52, 0.75], [0, 0.72]], 16), 0], [lathe([[0.565, -0.4], [0.57, -0.39], [0.57, 0.39], [0.565, 0.4]], 16), 1]]),
    join([[flat((i) => (i % 4 < 2 ? 0.98 : 0.74), 40, 0.3), 0]]),
    join([[new THREE.SphereGeometry(0.3, 14, 9).scale(1, 1.35, 0.4).translate(0, 0.62, 0), 0], [new THREE.CylinderGeometry(0.07, 0.1, 1.4, 8).translate(0, -0.35, 0), 0]]),
    join([[new THREE.BoxGeometry(1.05, 1.05, 1.05), 0], [new THREE.CylinderGeometry(0.3, 0.3, 1.08, 14), 1], [new THREE.CylinderGeometry(0.3, 0.3, 1.08, 14).rotateX(Math.PI / 2), 1]]),
    join([[new THREE.TorusGeometry(0.68, 0.26, 10, 22), 0]]),
    join([[ball(0.58, 0, -0.25, 0).scale(1, 0.8, 1.25), 0], [ball(0.38, 0, 0.42, 0.38), 0], [new THREE.ConeGeometry(0.17, 0.34, 8).rotateX(Math.PI / 2).translate(0, 0.38, 0.85), 1]]),
    join([[flat((i) => (i % 2 ? 0.45 : 1), 10, 0), 0]]),
  ];
}
