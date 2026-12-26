import * as THREE from 'three';
import type { AudioFeatures } from '../../audio/audioEngine';
import { GAP, PITCH, TAIL, TALL, THICK, WIDE, tiltTable } from '../../domino/chain';
import { COLS, PICTURES, ROWS, paint } from '../../domino/pictures';
import { clamp, lerp } from '../../util/math';
import { Pass, makeRT } from '../pass';
import { DOMINO_FRAG, DOMINO_VERT, FLOOR_VERT, GIANT_VERT } from './dominoShaders';
import { PRINT_COMP } from './popup';

export const DOMINO_CAMS = ['RIDER', 'EDGE', 'CORNER', 'ABOVE', 'TOP', 'GIANT'] as const;
export type DominoCam = (typeof DOMINO_CAMS)[number];
/** rows that stand between the falling and the rising front */
const HUGE = 60, SLAM = 0.3, LOOP = 4, BAND = 16, DEEP = (ROWS * GAP) / 2, HALF = (COLS * PITCH) / 2;

/**
 * DOMINO: 25 920 two-sided dominoes. The falling front is the spectrum; ahead of it the ones lying the other way
 * get up again, so a band of standing dominoes turns one picture into the next.
 */
export class Domino {
  cam: DominoCam = 'CORNER';
  night = 0;
  /** +1 / -1: which way this pass falls */
  dir = 1;
  /** falling and rising front per column, in rows */
  readonly fall = new Float32Array(COLS).fill(-TAIL - BAND);
  readonly rise = new Float32Array(COLS).fill(-TAIL);
  passes = 0;

  /** angle of the giant domino: 0 standing, PI/2 down on the floor */
  giant = Math.PI / 2;
  /** seconds since the drop */
  private since = 99;

  private main = -TAIL - BAND;
  private ahead = BAND;
  private leap = 0;
  private wedge = 0;
  private ring = 0;
  private ringAmp = 0;
  private shake = 0;
  private time = 0;
  private camT = 0;
  private bars = 0;
  private side = 1;
  private next = 2;
  private was = 'calm';
  private pics = [0, 1].map((i) => {
    const t = new THREE.DataTexture(new Uint8Array(COLS * ROWS), COLS, ROWS, THREE.RedFormat, THREE.UnsignedByteType);
    t.unpackAlignment = 1;
    paint(i, t.image.data as Uint8Array);
    t.needsUpdate = true;
    return t;
  });
  private big: THREE.Mesh;
  private front = new THREE.DataTexture(new Float32Array(COLS * 4), COLS, 1, THREE.RGBAFormat, THREE.FloatType);
  private tab: THREE.DataTexture;
  private scene = new THREE.Scene();
  private camera = new THREE.PerspectiveCamera(40, 1, 0.3, 900);
  private sunCam = new THREE.OrthographicCamera(-1, 1, 1, -1, 1, 500);
  private focus = new THREE.Vector3();
  private rt = makeRT(2, 2, { depth: true, samples: 4 });
  private shadow = makeRT(2048, 2048, { depth: true, type: THREE.UnsignedByteType });
  private comp = new Pass(PRINT_COMP, { tMap: { value: this.rt.texture }, uFade: { value: 1 } }, { blending: THREE.AdditiveBlending, transparent: true });
  private mat: THREE.ShaderMaterial;
  private room: THREE.Mesh[];
  /** the row the near cameras follow */
  private eye = 0;

  constructor() {
    const f = (v = 0) => ({ value: v }), v3 = () => ({ value: new THREE.Vector3() });
    const half = Uint16Array.from(tiltTable(), (v) => THREE.DataUtils.toHalfFloat(v));
    this.tab = new THREE.DataTexture(half, half.length, 1, THREE.RedFormat, THREE.HalfFloatType);
    this.tab.minFilter = this.tab.magFilter = THREE.LinearFilter;
    this.tab.needsUpdate = true;
    this.shadow.depthTexture = new THREE.DepthTexture(2048, 2048);
    const uniforms = {
      tFront: { value: this.front }, tTilt: { value: this.tab }, tPicA: { value: this.pics[0] }, tPicB: { value: this.pics[1] }, tShadow: { value: this.shadow.depthTexture },
      uDir: f(1), uShake: f(), uRing: f(), uRingAmp: f(), uLeap: f(), uTime: f(), uSunMat: { value: new THREE.Matrix4() }, uSun: v3(), uEye: v3(), uSpot: v3(),
      uInks: { value: Array.from({ length: 5 }, () => new THREE.Color()) }, uWall: { value: new THREE.Color() }, uNight: f(), uKick: f(), uSpan: f(1), uPips: f(6),
    };
    this.mat = new THREE.ShaderMaterial({ vertexShader: DOMINO_VERT, fragmentShader: DOMINO_FRAG, uniforms });
    const g = new THREE.InstancedBufferGeometry(), box = new THREE.BoxGeometry(WIDE, TALL, THICK).translate(0, TALL / 2, 0), cell = new Float32Array(COLS * ROWS * 2);
    for (let i = 0; i < COLS * ROWS; i++) cell.set([i % COLS, Math.floor(i / COLS)], i * 2);
    g.index = box.index;
    g.setAttribute('position', box.getAttribute('position'));
    g.setAttribute('normal', box.getAttribute('normal'));
    g.setAttribute('aCell', new THREE.InstancedBufferAttribute(cell, 2));
    g.instanceCount = COLS * ROWS;
    const mesh = new THREE.Mesh(g, this.mat);
    const wall = new THREE.ShaderMaterial({ vertexShader: FLOOR_VERT, fragmentShader: DOMINO_FRAG, uniforms, side: THREE.DoubleSide });
    this.room = [new THREE.PlaneGeometry(1400, 1400).rotateX(-Math.PI / 2), new THREE.SphereGeometry(690, 24, 16)].map((q) => new THREE.Mesh(q, wall));
    this.big = new THREE.Mesh(new THREE.BoxGeometry(HUGE / 2, HUGE, HUGE * 0.14).translate(0, HUGE / 2, -HUGE * 0.07), new THREE.ShaderMaterial({ vertexShader: GIANT_VERT, fragmentShader: DOMINO_FRAG, uniforms }));
    this.big.visible = false;
    for (const m of [mesh, this.big, ...this.room]) {
      m.frustumCulled = false;
      this.scene.add(m);
    }
  }

  /** 0 = the picture is only starting to turn, 1 = finished */
  get progress() {
    return clamp((this.main + BAND) / (ROWS + BAND));
  }

  update(a: AudioFeatures, dt: number, aspect: number, fg: THREE.Color, accent: THREE.Color, accent2: THREE.Color, opacity: number, safe: boolean) {
    dt = Math.min(dt, 0.05);
    this.time += dt;
    this.camT += dt;
    const ease = (from: number, to: number, tau: number) => lerp(from, to, 1 - Math.exp(-dt / tau));
    const beat = (a.bpm || 120) / 60, build = a.state === 'build', drop = a.state === 'drop';
    this.since += dt;
    if (a.dropHit) this.since = 0;
    this.colossus(a, build);
    this.fronts(a, dt, beat, build);
    this.leap = ease(this.leap, 0, 1.1);
    if (!drop) this.leap = ease(this.leap, 0, 0.3);
    this.ahead = ease(this.ahead, BAND + a.kick * 5 + (drop ? 8 : 0), 0.12);
    if (a.kickHit) {
      this.ring = 0;
      this.ringAmp = safe ? 0.8 : 1.1;
    }
    this.ring += dt * beat * 52;
    this.ringAmp = ease(this.ringAmp, 0, 0.55 / beat);
    this.shake = ease(this.shake, build ? 0.15 + a.buildup * 0.85 + a.snare * 0.3 : a.kick * 0.35, 0.05);
    this.night = ease(this.night, a.state === 'breakdown' ? 1 : 0, a.state === 'breakdown' ? 1.6 : 0.2);
    this.direct(a);
    this.was = a.state;
    this.place(aspect);
    this.uniforms(a, fg, accent, accent2, opacity, safe);
  }

  private fronts(a: AudioFeatures, dt: number, beat: number, build: boolean) {
    const waiting = build && this.main < 0;
    // a build-up first finishes the picture, then every domino gets up and the front waits for the drop
    let pace = beat * (3 + a.kick * 9 + a.level * 3);
    if (this.main < -2 || this.main > ROWS) pace *= 2.2;
    if (a.state === 'breakdown') pace = beat * 3.2;
    if (a.state === 'drop') pace *= 1.5;
    if (this.wedge > 0.5) pace = beat * 62;
    if (build) pace = waiting ? 0 : ROWS / 1.3;
    if (this.since < SLAM) pace = 0;
    this.main += pace * dt;
    const rushing = waiting ? (ROWS + TAIL + BAND) * clamp(a.buildup * 1.35) : 0;
    let least = Infinity;
    for (let c = 0; c < COLS; c++) {
      const out = Math.abs(c - (COLS - 1) / 2) / (COLS / 2), bin = 2 + out * out * 60 + out * 14, lo = Math.floor(bin);
      const e = lerp(a.spectrum[lo] ?? 0, a.spectrum[lo + 1] ?? 0, bin - lo);
      const push = build ? 0 : (e * 17 - 5) * clamp((this.main + TAIL) / TAIL) * (a.state === 'breakdown' ? 0.5 : 1);
      const v = this.main + push - out * 74 * this.wedge;
      // dominoes do not get up again behind the front: it only moves forward
      this.fall[c] = Math.max(this.fall[c], Math.min(v, this.fall[c] + dt * beat * 90));
      this.rise[c] = Math.max(this.rise[c], this.fall[c] + this.ahead, -TAIL + rushing);
      least = Math.min(least, this.fall[c]);
    }
    if (least > ROWS + TAIL * 0.5) this.turn();
  }

  /** It gets up in a build-up, sways, and starts the drop by hitting the first row */
  private colossus(a: AudioFeatures, build: boolean) {
    if (build && this.main < 0) {
      const up = clamp(a.buildup * 2.4);
      this.giant = (Math.PI / 2) * (1 - up * up * (3 - 2 * up)) + clamp(a.buildup * 2.4 - 1.4) * (0.07 + 0.05 * Math.sin(this.time * 2.1));
      this.big.visible = true;
      this.mat.uniforms.uPips.value = clamp(Math.ceil((1 - a.buildup) * 7), 1, 6);
    } else if (this.since < 4) {
      const t = clamp(this.since / SLAM), hop = Math.max(0, this.since - SLAM);
      this.giant = lerp(Math.min(this.giant, 1.5), Math.PI / 2, t * t) - 0.05 * Math.abs(Math.sin(hop * 11)) * Math.exp(-hop * 6) * (hop > 0 ? 1 : 0);
      if (t >= 1 && this.wedge === 0 && this.main < 0) {
        this.leap = 1;
        this.wedge = 1;
        this.main = -2;
        this.fall.fill(-2);
        this.setCam('CORNER');
      }
    }
    this.big.position.set(0, 0, -this.dir * (DEEP + HUGE + 1));
    this.big.rotation.set(this.giant, 0, 0);
    this.big.scale.z = this.dir;
    this.big.rotation.x *= this.dir;
  }

  /** The picture is complete: fall back the other way, with a new one on the hidden faces */
  private turn() {
    this.dir = -this.dir;
    this.passes++;
    this.main = -TAIL - BAND;
    this.fall.fill(-TAIL - BAND);
    this.rise.fill(-TAIL);
    this.wedge = 0;
    this.leap = 0;
    this.big.visible = false;
    const t = this.pics[this.dir > 0 ? 0 : 1];
    paint(this.next, t.image.data as Uint8Array);
    this.next = (this.next + 1) % PICTURES.length;
    t.needsUpdate = true;
  }

  private direct(a: AudioFeatures) {
    if (a.barHit) this.bars++;
    if (this.since < SLAM) {
      if (this.big.visible && this.cam !== 'GIANT') this.setCam('GIANT');
      return;
    }
    if (a.state === 'build') {
      if (this.was !== 'build') this.setCam('TOP');
      else if (a.buildup > 0.45 && this.cam === 'TOP' && this.main < 0) this.setCam('GIANT');
      return;
    }
    if (this.cam === 'GIANT') return this.setCam('CORNER');
    // the finished picture is always seen from above
    if (this.main > ROWS * 0.86 && this.cam !== 'TOP') return this.setCam('TOP');
    if (this.cam === 'TOP' && (this.main > ROWS * 0.8 || this.main < 8)) return;
    if (this.bars >= 2 && this.camT > 3.5) this.setCam(DOMINO_CAMS[(DOMINO_CAMS.indexOf(this.cam) + 1) % LOOP]);
  }

  private setCam(c: DominoCam) {
    this.cam = c;
    this.camT = 0;
    this.bars = 0;
    this.side = -this.side;
  }

  /** where row `q` of this pass is in the world */
  private z(q: number) {
    return this.dir * (q - (ROWS - 1) / 2) * GAP;
  }

  private place(aspect: number) {
    const c = this.camera, t = this.camT, s = this.side, look = new THREE.Vector3(), edge = this.cam === 'EDGE';
    // columns in view: the middle ones, or the outermost for the profile shot
    const first = edge ? (s > 0 ? COLS - 10 : 0) : COLS / 2 - 12, wide = edge ? 10 : 24;
    let mean = 0;
    for (let i = 0; i < wide; i++) mean += this.fall[first + i] / wide;
    this.eye = t < 0.03 ? mean : lerp(this.eye, mean, 0.12);
    const at = clamp(this.eye, -4, ROWS + 4);
    let span = 60;
    if (this.cam === 'RIDER') {
      c.fov = 46;
      c.position.set(s * (22 - t * 0.9), 8, this.z(at - 11));
      look.set(s * -1, 0, this.z(at + 5));
      span = 46;
    } else if (this.cam === 'ABOVE') {
      c.fov = 44;
      c.position.set(s * (10 - t * 1.6), 27 - t * 0.6, this.z(at + 3) + 9);
      look.set(s * (10 - t * 1.6), 0, this.z(at + 3));
      span = 40;
    } else if (this.cam === 'EDGE') {
      c.fov = 32;
      c.position.set(s * (HALF + 8.5 - t * 0.3), 1.5, this.z(at + 1 - t * 0.5));
      look.set(s * HALF, 1.25, this.z(at - 1));
      span = 44;
    } else if (this.cam === 'CORNER') {
      c.fov = 38;
      const an = s * (0.5 + t * 0.025);
      c.position.set(Math.sin(an) * 118, 74 - t * 1.2, Math.cos(an) * 118);
      look.set(0, 0, 6);
      span = 118;
    } else if (this.cam === 'GIANT') {
      const hit = this.since < 1 ? Math.exp(-this.since * 5) * Math.sin(this.since * 60) * 0.4 : 0;
      c.fov = 62;
      c.position.set(s * (11 - t * 0.5), 2.9 + hit, this.z(9));
      look.set(s * 2, 22 + hit, this.z(-HUGE / GAP));
      span = 100;
    } else {
      c.fov = 30;
      const h = (Math.max(DEEP, HALF / aspect) * (1.07 - Math.min(t, 8) * 0.006)) / Math.tan((c.fov * Math.PI) / 360);
      c.position.set(0, h, 0.01 + h * 0.03);
      span = 118;
    }
    if (this.since > SLAM && this.since < SLAM + 0.8) c.position.y += Math.exp(-(this.since - SLAM) * 5) * Math.sin(this.since * 55) * 1.2;
    c.aspect = aspect;
    c.up.set(0, 1, 0);
    c.lookAt(look);
    c.updateProjectionMatrix();
    c.updateMatrixWorld();
    this.focus.copy(this.cam === 'TOP' || this.cam === 'CORNER' ? new THREE.Vector3() : look);
    this.sun(span);
  }

  private sun(span: number) {
    const u = this.mat.uniforms, s = this.sunCam, low = lerp(1, 0.55, this.night);
    // from the top of the picture, so the lying faces of either pass catch it at a slant
    if (this.cam === 'GIANT') u.uSun.value.set(-0.5, 0.6, this.dir * 0.65).normalize(); // light its face
    else u.uSun.value.set(-0.62, 0.78 * low, -0.12 * this.dir - 0.08).normalize();
    s.left = s.bottom = -span;
    s.right = s.top = span;
    s.position.copy(this.focus).addScaledVector(u.uSun.value, 240);
    s.lookAt(this.focus);
    s.updateProjectionMatrix();
    s.updateMatrixWorld();
    u.uSunMat.value.multiplyMatrices(s.projectionMatrix, s.matrixWorldInverse);
    u.uSpan.value = span;
  }

  private uniforms(a: AudioFeatures, fg: THREE.Color, accent: THREE.Color, accent2: THREE.Color, opacity: number, safe: boolean) {
    const u = this.mat.uniforms, d = this.front.image.data as Float32Array, cream = new THREE.Color(0.95, 0.92, 0.85), ink = u.uInks.value as THREE.Color[];
    for (let c = 0; c < COLS; c++) {
      d[c * 4] = this.fall[c];
      d[c * 4 + 1] = this.rise[c];
    }
    this.front.needsUpdate = true;
    const hsl = accent.getHSL({ h: 0, s: 0, l: 0 });
    ink[0].copy(cream).lerp(fg, 0.2);
    ink[1].setHSL((hsl.h + 0.6) % 1, 0.45, 0.1);
    ink[2].copy(accent);
    ink[3].copy(accent2).lerp(cream, 0.05);
    ink[4].setHSL((hsl.h + 0.5) % 1, 0.6, 0.46);
    u.uWall.value.copy(ink[3]).lerp(cream, 0.6);
    u.uDir.value = this.dir;
    u.uShake.value = this.shake;
    u.uRing.value = this.ring;
    u.uRingAmp.value = this.ringAmp;
    u.uLeap.value = this.leap;
    u.uTime.value = this.time;
    u.uNight.value = this.night;
    u.uKick.value = a.kick * (safe ? 0.5 : 1);
    u.uEye.value.copy(this.camera.position);
    const wide = this.cam === 'TOP' || this.cam === 'CORNER';
    u.uSpot.value.set(Math.sin(this.time * 0.5) * (wide ? 38 : 6), wide ? Math.sin(this.time * 0.37 + 1) * 36 : this.focus.z, wide ? 42 : 24);
    this.comp.u.uFade.value = opacity;
  }

  render(r: THREE.WebGLRenderer, target: THREE.WebGLRenderTarget) {
    if (this.rt.width !== target.width || this.rt.height !== target.height) this.rt.setSize(target.width, target.height);
    // the shadow map cannot be read while it is being written
    const u = this.mat.uniforms, depth = u.tShadow.value;
    u.tShadow.value = null;
    for (const m of this.room) m.visible = false;
    r.setRenderTarget(this.shadow);
    r.clear();
    r.render(this.scene, this.sunCam);
    for (const m of this.room) m.visible = true;
    u.tShadow.value = depth;
    r.setRenderTarget(this.rt);
    r.clear();
    r.render(this.scene, this.camera);
    this.comp.render(r, target, 0, false);
  }

  dispose() {
    for (const o of [this.comp, this.rt, this.shadow, this.front, this.tab, ...this.pics]) o.dispose();
    for (const m of this.scene.children as THREE.Mesh[]) {
      m.geometry.dispose();
      (m.material as THREE.Material).dispose();
    }
  }
}
