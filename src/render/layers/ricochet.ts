import * as THREE from 'three';
import type { AudioFeatures } from '../../audio/audioEngine';
import { BALL, MAX_PADS, Path } from '../../ricochet/path';
import { clamp, lerp } from '../../util/math';
import { Pass, makeRT } from '../pass';
import { PRINT_COMP } from './popup';
import { BALL_FRAG, BALL_VERT, SKY_FRAG, TOWN_FRAG, TOWN_VERT } from './ricochetShaders';

export const RICOCHET_CAMS = ['FOLLOW', 'TOWN', 'BELOW', 'PLAN'] as const;
export type RicochetCam = (typeof RICOCHET_CAMS)[number];
const CANON = 64, DOTS = 160;

/** RICOCHET: every hit in the music raises a tower under the ball. The song builds a town and then plays it in canon. */
export class Ricochet {
  cam: RicochetCam = 'FOLLOW';
  night = 0;
  readonly path = new Path();
  /** balls in the canon now */
  followers = 0;

  private hits: number[] = [];
  private time = 0;
  private camT = 0;
  private bars = 0;
  private side = 1;
  private beat = 0.5;
  private spin = 0;
  /** a wave through the town: centre, radius, height */
  private wave = { x: 0, z: 0, r: 0, h: 0 };
  private high = 0;
  private focus = new THREE.Vector3();
  private far = 26;
  private scene = new THREE.Scene();
  private camera = new THREE.PerspectiveCamera(24, 1, 0.5, 400);
  private sunCam = new THREE.OrthographicCamera(-1, 1, 1, -1, 1, 260);
  private rt = makeRT(2, 2, { depth: true, samples: 4 });
  private shadow = makeRT(2048, 2048, { depth: true, type: THREE.UnsignedByteType });
  private comp = new Pass(PRINT_COMP, { tMap: { value: this.rt.texture }, uFade: { value: 1 } }, { blending: THREE.AdditiveBlending, transparent: true });
  private sky: Pass;
  private u: Record<string, THREE.IUniform>;
  private pos = new THREE.InstancedBufferAttribute(new Float32Array(MAX_PADS * 4), 4);
  private face = new THREE.InstancedBufferAttribute(new Float32Array(MAX_PADS * 4), 4);
  private looks = new THREE.InstancedBufferAttribute(new Float32Array(MAX_PADS * 4), 4);
  private ball = new THREE.InstancedBufferAttribute(new Float32Array((CANON + DOTS) * 4), 4);
  private move = new THREE.InstancedBufferAttribute(new Float32Array((CANON + DOTS) * 4), 4);
  private town: THREE.InstancedBufferGeometry[] = [];

  constructor() {
    const f = (v = 0) => ({ value: v }), v3 = () => ({ value: new THREE.Vector3() }), col = () => ({ value: new THREE.Color() });
    this.shadow.depthTexture = new THREE.DepthTexture(2048, 2048);
    this.u = {
      uInks: { value: Array.from({ length: 5 }, () => new THREE.Color()) }, uSkyA: col(), uSkyB: col(), uDeep: col(), uSun: { value: new THREE.Vector3(-0.52, 0.62, 0.4).normalize() }, uEye: v3(),
      uNight: f(), uTime: f(), uBase: f(), uKick: f(), uHigh: f(), tShadow: { value: this.shadow.depthTexture }, uSunMat: { value: new THREE.Matrix4() },
    };
    this.sky = new Pass(SKY_FRAG, { ...this.u, uCamX: v3(), uCamY: v3(), uCamZ: v3(), uTan: f(), uAspect: f() });
    const inst = (g: THREE.BufferGeometry, at: Record<string, THREE.InstancedBufferAttribute>) => {
      const out = new THREE.InstancedBufferGeometry();
      out.index = g.index;
      for (const k of ['position', 'normal']) out.setAttribute(k, g.getAttribute(k));
      for (const k in at) out.setAttribute(k, at[k]);
      return out;
    };
    const add = (g: THREE.InstancedBufferGeometry, m: THREE.ShaderMaterial) => {
      const mesh = new THREE.Mesh(g, m);
      mesh.frustumCulled = false;
      this.scene.add(mesh);
    };
    for (const round of [1, 0]) for (const part of [0, 1, 2, 3]) {
      const h = part === 3 ? 1 : part ? 60 : 0.3, cone = round ? new THREE.SphereGeometry(1, 28, 14, 0, Math.PI * 2, 0, Math.PI / 2).scale(1, 0.62, 1) : new THREE.ConeGeometry(Math.SQRT2, 1, 4, 1).rotateY(Math.PI / 4).translate(0, 0.5, 0).toNonIndexed();
      const solid = part === 3 ? cone : round ? new THREE.CylinderGeometry(1, 1, h, 36) : new THREE.BoxGeometry(2, h, 2);
      if (part === 3) solid.computeVertexNormals();
      if (part === 1 || part === 2) solid.translate(0, -h / 2, 0);
      const g = inst(solid, { aPos: this.pos, aFace: this.face, aLook: this.looks });
      this.town.push(g);
      add(g, new THREE.ShaderMaterial({ vertexShader: TOWN_VERT, fragmentShader: TOWN_FRAG, uniforms: { ...this.u, uPart: f(part), uRound: f(round) } }));
    }
    const balls = inst(new THREE.IcosahedronGeometry(1, 4), { aBall: this.ball, aMove: this.move });
    balls.instanceCount = CANON + DOTS;
    add(balls, new THREE.ShaderMaterial({ vertexShader: BALL_VERT, fragmentShader: BALL_FRAG, uniforms: this.u }));
    // a town to begin with
    for (let i = 0; i < 48; i++) {
      this.path.advance(0.5);
      this.strike(i % 4 === 2 && i > 3, 0.5);
    }
    this.focus.set(...this.path.at(0)!.p);
  }

  private strike(wall: boolean, beat: number, high?: number, sharp?: number) {
    this.path.hit(wall, beat, high, sharp);
    this.hits.push(this.path.now);
    if (this.hits.length > MAX_PADS) this.hits.shift();
  }

  update(a: AudioFeatures, dt: number, aspect: number, fg: THREE.Color, accent: THREE.Color, accent2: THREE.Color, opacity: number, safe: boolean) {
    dt = Math.min(dt, 0.05);
    this.time += dt;
    this.camT += dt;
    const ease = (from: number, to: number, tau: number) => lerp(from, to, 1 - Math.exp(-dt / tau));
    this.beat = 60 / clamp(a.bpm || 120, 60, 200);
    this.path.advance(dt);
    const since = this.path.since, T = this.beat;
    if (a.dropHit) this.strike(false, T, 5.5, 0);
    else if (a.state === 'build') {
      // on the spot, twice and then four times a beat, while the tower lifts it out of the town
      const step = a.buildup > 0.6 ? T / 4 : T / 2;
      if (since >= step * 0.98) this.path.dribble(step, (step / T) * (0.5 + a.buildup * 0.9));
    } else if (since > T * 0.3) {
      if (a.kickHit) this.strike(false, T, 1.7 + a.bass * 0.5, a.snareHit ? 1.7 : 0.4 + 0.9 * Math.abs(Math.sin(this.time * 3.1)));
      else if (a.snareHit) this.strike(true, T);
      // no hit when one was due: it still needs something to land on
      else if (since > T * 1.25 || (a.beatHit && since > T * 0.6)) this.strike(false, T, 1.4);
    }
    const want = a.state === 'drop' ? CANON : a.state === 'breakdown' ? 10 : a.state === 'build' ? 1 : 4;
    this.followers = ease(this.followers, want, want > this.followers ? 0.55 : 0.4);
    this.high = ease(this.high, a.high, 0.1);
    const w = this.wave;
    if (a.dropHit || (a.state === 'drop' && a.kickHit)) {
      const [x, , z] = this.path.at(0)!.p;
      Object.assign(w, { x, z, r: 0, h: a.dropHit ? 5 : Math.max(1.1, w.h) });
    }
    w.r += (dt / T) * 13;
    w.h = ease(w.h, 0, T * 1.3);
    this.night = ease(this.night, a.state === 'breakdown' ? 1 : 0, a.state === 'breakdown' ? 1.8 : 0.3);
    this.balls();
    this.pads();
    this.direct(a);
    this.place(aspect, dt, a);
    this.uniforms(a, aspect, fg, accent, accent2, opacity, safe);
  }

  /** how far the wave lifts whatever is at x, z; balls ride it like the towers do */
  private lift(x: number, z: number) {
    const w = this.wave;
    return w.h * Math.exp(-(((Math.hypot(x - w.x, z - w.z) - w.r) / 3) ** 2)) * Math.min(1, w.r / 3);
  }

  private balls() {
    const b = this.ball.array as Float32Array, m = this.move.array as Float32Array;
    b.fill(0);
    // the canon: everyone flies the same way, one beat behind the one before
    for (let i = 0; i < CANON; i++) {
      const s = i === 0 ? 1 : clamp(this.followers - i), at = s > 0 ? this.path.at(i * this.beat) : null;
      if (!at) continue;
      b.set([at.p[0], at.p[1] + this.lift(at.p[0], at.p[2]), at.p[2], BALL * (i ? 0.95 * s : 1.2) * (this.cam === 'TOWN' ? 1.25 : 1)], i * 4);
      m.set([...at.v, i ? 0 : 1], i * 4);
    }
    for (let i = 0; i < DOTS; i++) {
      const k = i / DOTS, at = this.path.at((i + 1 - ((this.path.now / this.beat) * 12) % 1) * (this.beat / 12));
      if (!at) continue;
      b.set([...at.p, 0.085 * (1 - k)], (CANON + i) * 4);
      m.set([0, 0, 0, 2], (CANON + i) * 4);
    }
    this.ball.needsUpdate = this.move.needsUpdate = true;
  }

  private pads() {
    const P = this.path, p = this.pos.array as Float32Array, f = this.face.array as Float32Array, l = this.looks.array as Float32Array;
    P.pads.forEach((q, i) => {
      const age = P.now - q.born, turn = Math.floor(age / this.beat + 0.02);
      // hit again whenever one of the followers comes by
      const ago = turn < this.followers ? Math.max(0, age - turn * this.beat) : age, rnd = Math.abs(Math.sin(q.id * 12.9898) * 43758.5453) % 1;
      // the oldest ones sink back into the haze
      const old = P.pads.length === MAX_PADS ? clamp(1 - i / 14) ** 2 * 30 : 0;
      p.set([q.p[0], q.p[1] + q.up - old + this.lift(q.p[0], q.p[2]), q.p[2], age + 0.001], i * 4);
      f.set([...q.n, q === P.last.pad ? P.since : ago], i * 4);
      l.set([rnd, q.wall ? 1 : 0, Math.floor(((rnd * 97) % 1) * 4), 0], i * 4);
    });
    this.pos.needsUpdate = this.face.needsUpdate = this.looks.needsUpdate = true;
    for (const g of this.town) g.instanceCount = P.pads.length;
  }

  private direct(a: AudioFeatures) {
    if (a.barHit) this.bars++;
    if (a.dropHit) this.setCam('TOWN');
    else if (a.state === 'build') {
      if (this.cam !== 'FOLLOW') this.setCam('FOLLOW');
    } else if (this.bars >= 4 && this.camT > 6) this.setCam(RICOCHET_CAMS[(RICOCHET_CAMS.indexOf(this.cam) + 1) % RICOCHET_CAMS.length]);
  }

  private setCam(c: RicochetCam) {
    this.cam = c;
    this.camT = 0;
    this.bars = 0;
    this.side = -this.side;
  }

  private place(aspect: number, dt: number, a: AudioFeatures) {
    const c = this.camera, t = this.camT, lead = this.path.at(0)!, cut = t < 0.03, to = new THREE.Vector3(...lead.p);
    this.spin += dt * 0.07 * this.side;
    let dist = 26, tilt = 0.6, span = 26;
    if (this.cam === 'TOWN' || this.cam === 'PLAN') {
      // the middle of the last few dozen towers
      const q = this.path.pads.slice(-90), m = new THREE.Vector3();
      for (const k of q) m.add(new THREE.Vector3(...k.p));
      to.copy(m.divideScalar(q.length)).lerp(new THREE.Vector3(...lead.p), 0.3);
      dist = this.cam === 'PLAN' ? 74 : 52 + t * 1.2;
      tilt = this.cam === 'PLAN' ? 1.45 : 0.42;
      span = 46;
    } else if (this.cam === 'BELOW') {
      dist = 17;
      tilt = -0.32;
      span = 30;
    } else if (a.state === 'build') dist = 26 - a.buildup * 10;
    this.focus.lerp(to, cut ? 1 : 1 - Math.exp(-dt / (this.cam === 'TOWN' ? 0.8 : 0.28)));
    this.far = cut ? dist : lerp(this.far, dist, 1 - Math.exp(-dt / 0.4));
    const an = this.spin * 2 + (this.cam === 'BELOW' ? 2.4 : 0.8);
    c.fov = this.cam === 'BELOW' ? 48 : 26;
    c.position.set(Math.sin(an) * Math.cos(tilt), Math.sin(tilt), Math.cos(an) * Math.cos(tilt)).multiplyScalar(this.far).add(this.focus);
    c.aspect = aspect;
    c.lookAt(this.focus);
    c.updateProjectionMatrix();
    c.updateMatrixWorld();
    const s = this.sunCam;
    s.left = s.bottom = -span;
    s.right = s.top = span;
    s.position.copy(this.focus).addScaledVector(this.u.uSun.value, 120);
    s.lookAt(this.focus);
    s.updateProjectionMatrix();
    s.updateMatrixWorld();
    this.u.uSunMat.value.multiplyMatrices(s.projectionMatrix, s.matrixWorldInverse);
  }

  private uniforms(a: AudioFeatures, aspect: number, fg: THREE.Color, accent: THREE.Color, accent2: THREE.Color, opacity: number, safe: boolean) {
    const u = this.u, cream = new THREE.Color(0.97, 0.93, 0.87), ink = u.uInks.value as THREE.Color[], hsl = accent.getHSL({ h: 0, s: 0, l: 0 }), s = this.sky.u;
    ink[0].copy(cream).lerp(fg, 0.1);
    ink[1].setHSL((hsl.h + 0.72) % 1, 0.4, 0.24);
    ink[2].copy(accent);
    ink[3].copy(accent2);
    ink[4].setHSL((hsl.h + 0.5) % 1, 0.42, 0.5);
    u.uSkyA.value.setHSL((hsl.h + 0.55) % 1, 0.5, 0.6);
    u.uDeep.value.setHSL((hsl.h + 0.5) % 1, 0.36, 0.52);
    u.uSkyB.value.copy(accent).lerp(accent2, 0.6).lerp(cream, 0.6);
    u.uEye.value.copy(this.camera.position);
    u.uNight.value = this.night;
    u.uTime.value = this.time;
    u.uBase.value = this.path.town;
    u.uKick.value = a.kick * (safe ? 0.5 : 1);
    u.uHigh.value = this.high;
    this.camera.matrixWorld.extractBasis(s.uCamX.value, s.uCamY.value, s.uCamZ.value);
    s.uCamZ.value.negate();
    s.uTan.value = Math.tan((this.camera.fov * Math.PI) / 360);
    s.uAspect.value = aspect;
    this.comp.u.uFade.value = opacity;
  }

  render(r: THREE.WebGLRenderer, target: THREE.WebGLRenderTarget) {
    if (this.rt.width !== target.width || this.rt.height !== target.height) this.rt.setSize(target.width, target.height);
    const depth = this.u.tShadow.value;
    this.u.tShadow.value = null;
    r.setRenderTarget(this.shadow);
    r.clear();
    r.render(this.scene, this.sunCam);
    this.u.tShadow.value = depth;
    this.sky.render(r, this.rt);
    r.autoClear = false;
    r.render(this.scene, this.camera);
    this.comp.render(r, target, 0, false);
  }

  dispose() {
    for (const o of [this.sky, this.comp, this.rt, this.shadow]) o.dispose();
    for (const m of this.scene.children as THREE.Mesh[]) {
      m.geometry.dispose();
      (m.material as THREE.Material).dispose();
    }
  }
}
