import * as THREE from 'three';
import type { AudioFeatures } from '../../audio/audioEngine';
import { clamp, lerp } from '../../util/math';
import { COURSES, Knitter, WALES } from '../../yarn/knit';
import { type Press, SHEET_H, SHEET_W, Sheet } from '../../yarn/relief';
import { Pass, makeRT } from '../pass';
import { PRINT_COMP } from './popup';
import { BODY_FRAG, BODY_VERT, KNIT_FRAG, KNIT_VERT, NEEDLE_FRAG, NEEDLE_VERT } from './yarnShaders';

export const YARN_CAMS = ['FACE', 'MACRO', 'WIDE', 'SIDE', 'NEEDLE'] as const;
export type YarnCam = (typeof YARN_CAMS)[number];
const TOP = 34;

/** YARN: the music knits a sweater, something behind it sings along, and the drop pulls the thread. */
export class Yarn {
  cam: YarnCam = 'FACE';
  night = 0;
  /** courses hanging from the needles */
  length = COURSES;
  /** 0 = whole, 1 = every loop is pulled out */
  rip = 0;
  readonly knitter = new Knitter();

  private frac = 0;
  private open = 0;
  private push = 0.2;
  private time = 0;
  private camT = 0;
  private bars = 0;
  private side = 1;
  private chase = 0;
  private jab = 0;
  private scene = new THREE.Scene();
  private camera = new THREE.PerspectiveCamera(40, 1, 0.5, 600);
  private ink = new THREE.DataTexture(new Uint8Array(WALES * COURSES), WALES, COURSES, THREE.RedFormat, THREE.UnsignedByteType);
  private sheet = new Sheet();
  private relief = new THREE.DataTexture(this.sheet.data, SHEET_W, SHEET_H, THREE.RGBAFormat, THREE.FloatType);
  /** who presses now: the face, then hands */
  readonly crowd: Press[] = Array.from({ length: 5 }, (_, i) => ({ kind: i === 0 ? 0 : i % 2 ? 1 : 2, x: 0, y: 0, size: 32, push: 0, roll: 0, turn: 0, open: 0 }));
  private look = 0;
  private lids = 0;
  private rt = makeRT(2, 2, { depth: true, samples: 4 });
  private comp = new Pass(PRINT_COMP, { tMap: { value: this.rt.texture }, uFade: { value: 1 } }, { blending: THREE.AdditiveBlending, transparent: true });
  private needles: THREE.Mesh[];
  private u: Record<string, THREE.IUniform>;

  constructor() {
    const f = (v = 0) => ({ value: v }), v3 = () => ({ value: new THREE.Vector3() });
    this.relief.minFilter = this.relief.magFilter = THREE.LinearFilter;
    this.u = {
      tSheet: { value: this.relief }, tInk: { value: this.ink }, uTime: f(),
      uHead: f(), uFrac: f(), uLen: f(COURSES), uRip: f(), uTop: f(TOP), uThick: f(0.235), uKey: v3(), uEye: v3(), uInks: { value: Array.from({ length: 5 }, () => new THREE.Color()) },
      uWall: { value: new THREE.Color() }, uNight: f(), uKick: f(), uChase: f(), uFace: { value: new THREE.Vector4() }, uGaze: v3(), uOpen: f(),
    };
    const mat = (vertexShader: string, fragmentShader: string) => new THREE.ShaderMaterial({ vertexShader, fragmentShader, uniforms: this.u });
    const SEG = 18, RING = 6, pos: number[] = [], idx: number[] = [], at: number[] = [];
    for (let i = 0; i <= SEG; i++) for (let j = 0; j < RING; j++) pos.push(i / SEG, (j / RING) * Math.PI * 2, 0);
    for (let i = 0; i < SEG; i++) for (let j = 0; j < RING; j++) {
      const a = i * RING + j, b = i * RING + ((j + 1) % RING);
      idx.push(a, b, a + RING, b, b + RING, a + RING);
    }
    for (let k = 0; k < COURSES; k++) for (let c = 0; c < WALES; c++) at.push(c, k);
    const g = new THREE.InstancedBufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    g.setIndex(idx);
    g.setAttribute('aStitch', new THREE.InstancedBufferAttribute(new Float32Array(at), 2));
    g.instanceCount = WALES * COURSES;
    const cloth = new THREE.Mesh(g, mat(KNIT_VERT, KNIT_FRAG));
    (cloth.material as THREE.ShaderMaterial).side = THREE.DoubleSide;
    const body = new THREE.Mesh(new THREE.PlaneGeometry(240, 150, 240, 150), mat(BODY_VERT, BODY_FRAG));
    const stick = new THREE.CapsuleGeometry(0.85, 120, 6, 20).rotateZ(Math.PI / 2), nm = mat(NEEDLE_VERT, NEEDLE_FRAG);
    this.needles = [0, 1].map(() => new THREE.Mesh(stick, nm));
    for (const m of [cloth, body, ...this.needles]) {
      m.frustumCulled = false;
      this.scene.add(m);
    }
    for (let i = 0; i < COURSES; i++) this.course();
  }

  private course() {
    this.knitter.course(this.ink.image.data as Uint8Array, (this.knitter.n % COURSES) * WALES);
    this.ink.needsUpdate = true;
  }

  update(a: AudioFeatures, dt: number, aspect: number, fg: THREE.Color, accent: THREE.Color, accent2: THREE.Color, opacity: number, safe: boolean) {
    dt = Math.min(dt, 0.05);
    this.time += dt;
    this.camT += dt;
    const ease = (from: number, to: number, tau: number) => lerp(from, to, 1 - Math.exp(-dt / tau));
    const beat = (a.bpm || 120) / 60, build = a.state === 'build', night = a.state === 'breakdown';
    this.knitter.listen(a.spectrum);
    if (a.dropHit) this.rip = 1e-4;
    if (this.rip > 0) {
      this.rip += dt * beat * 0.42;
      if (this.rip > 1.1) {
        this.rip = 0;
        this.length = 0;
      }
    } else {
      // four courses a beat; after a drop the cloth comes down again faster, over the bare face
      const pace = beat * (night ? 1.5 : 2.4 + a.kick * 4) * (this.length < COURSES ? 1.9 : 1) * (build ? 1 + a.buildup * 2.5 : 1);
      this.frac += pace * dt;
      while (this.frac >= 1) {
        this.frac -= 1;
        this.length = Math.min(COURSES, this.length + 1);
        this.course();
      }
    }
    if (a.beatHit) {
      this.chase = (this.chase + 1) % 4;
      this.jab = 1;
    }
    this.jab = ease(this.jab, 0, 0.12);
    this.open = ease(this.open, clamp(a.mid * 0.75 + a.snare * 0.45 - 0.15) * (build ? 1 - a.buildup * 0.8 : 1), 0.07);
    const strain = build ? 0.5 + a.buildup * 0.42 + a.kick * 0.06 : night ? 0.56 + 0.05 * Math.sin(this.time) : 0.5 + a.kick * (safe ? 0.12 : 0.17);
    this.push = ease(this.push, this.rip > 0 ? 0.8 : strain, 0.06);
    this.night = ease(this.night, night ? 1 : 0, night ? 1.5 : 0.2);
    this.press(a, dt);
    this.direct(a);
    this.place(aspect);
    this.uniforms(a, fg, accent, accent2, opacity, safe);
  }

  /** The face sings and looks about; hands feel their way along the cloth on the beat and gather in a build-up */
  private press(a: AudioFeatures, dt: number) {
    const [face, ...hands] = this.crowd, to = (from: number, v: number, tau: number) => lerp(from, v, 1 - Math.exp(-dt / tau));
    if (a.barHit) this.look = this.look > 0 ? -0.42 : 0.42;
    face.turn = to(face.turn, a.state === 'build' ? 0 : this.look * (0.6 + 0.4 * Math.sin(this.time)), 0.18);
    face.roll = Math.sin(this.time * 0.7) * 0.09;
    face.x = Math.sin(this.time * 0.5) * 2;
    face.open = this.open;
    this.lids = to(this.lids, a.snare > 0.8 ? 0.05 : 1, 0.05);
    face.push = this.push;
    const out = this.length < COURSES || this.rip > 0, many = out ? 0 : a.state === 'build' ? 1 + Math.floor(a.buildup * 3.99) : 2;
    hands.forEach((h, i) => {
      const s = i % 2 ? -1 : 1, up = i > 1;
      // a new place while it is away from the cloth
      if (h.push < 0.03) {
        const r = Math.abs(Math.sin((this.time + i) * 91.7));
        h.x = s * (up ? 34 + r * 6 : 40 + r * 9);
        h.y = up ? 16 + r * 6 : -18 + r * 16;
        h.roll = -s * (0.15 + r * 0.35);
        h.size = 19 + r * 4;
      }
      const beat = (this.chase + i * 2) % 4 < 3 || a.state === 'build';
      h.push = to(h.push, i < many && beat ? 0.62 + a.kick * 0.3 : 0, i < many && beat ? 0.09 : 0.07);
    });
    this.sheet.update(this.crowd, this.time, a.kick * 0.85);
    this.relief.needsUpdate = true;
  }

  private direct(a: AudioFeatures) {
    if (a.barHit) this.bars++;
    if (a.dropHit) this.setCam('WIDE');
    else if (this.rip === 0 && this.bars >= 2 && this.camT > 4 && a.state !== 'build') this.setCam(YARN_CAMS[(YARN_CAMS.indexOf(this.cam) + 1) % YARN_CAMS.length]);
    else if (a.state === 'build' && this.camT > 4 && this.cam !== 'FACE') this.setCam('FACE');
  }

  private setCam(c: YarnCam) {
    this.cam = c;
    this.camT = 0;
    this.bars = 0;
    this.side = -this.side;
  }

  private place(aspect: number) {
    const c = this.camera, t = this.camT, s = this.side, look = new THREE.Vector3();
    if (this.cam === 'FACE') {
      c.fov = 34;
      c.position.set(s * (16 - t * 1.2), 3, 88 - t * 0.8);
      look.set(0, -1, 8);
    } else if (this.cam === 'MACRO') {
      c.fov = 36;
      c.position.set(s * (13 - t * 1.4), -9 + t * 0.4, 37);
      look.set(s * (6 - t * 1.4), -12, 19);
    } else if (this.cam === 'SIDE') {
      c.fov = 32;
      c.position.set(s * (66 - t * 0.6), -6, 48);
      look.set(s * 4, -1, 12);
    } else if (this.cam === 'NEEDLE') {
      c.fov = 42;
      c.position.set(s * (22 - t), 30, 34);
      look.set(s * 4, 26, 0);
    } else {
      c.fov = 38;
      c.position.set(s * (10 - t), -4, 116 - t);
      look.set(0, 2, 0);
    }
    c.aspect = aspect;
    c.lookAt(look);
    c.updateProjectionMatrix();
    c.updateMatrixWorld();
    this.needles.forEach((m, i) => {
      const d = i ? 1 : -1;
      m.position.set(d * 40, TOP + 1.2 + (i ? this.jab * 2.4 : 0), 1.2 + i * 1.9);
      m.rotation.set(0, d * -0.1, d * (0.09 + (i ? this.jab * 0.07 : 0)));
    });
  }

  private uniforms(a: AudioFeatures, fg: THREE.Color, accent: THREE.Color, accent2: THREE.Color, opacity: number, safe: boolean) {
    const u = this.u, cream = new THREE.Color(0.95, 0.91, 0.83), ink = u.uInks.value as THREE.Color[], hsl = accent.getHSL({ h: 0, s: 0, l: 0 });
    ink[0].copy(cream).lerp(fg, 0.2);
    ink[1].setHSL((hsl.h + 0.6) % 1, 0.4, 0.13);
    ink[2].copy(accent);
    ink[3].copy(accent2).lerp(cream, 0.05);
    ink[4].setHSL((hsl.h + 0.42) % 1, 0.5, 0.3);
    u.uWall.value.copy(ink[3]);
    const [face] = this.crowd;
    u.uFace.value.set(face.x, face.y, face.roll, face.size);
    u.uGaze.value.set(face.turn, this.lids, a.kick);
    u.uOpen.value = face.open;
    u.uTime.value = this.time;
    u.uHead.value = this.knitter.n;
    u.uFrac.value = this.frac;
    u.uLen.value = this.length;
    u.uRip.value = this.rip;
    u.uKey.value.set(-0.62, 0.5, 0.6).normalize();
    u.uEye.value.copy(this.camera.position);
    u.uNight.value = this.night;
    u.uKick.value = a.kick * (safe ? 0.5 : 1);
    u.uChase.value = this.chase;
    this.comp.u.uFade.value = opacity;
  }

  render(r: THREE.WebGLRenderer, target: THREE.WebGLRenderTarget) {
    if (this.rt.width !== target.width || this.rt.height !== target.height) this.rt.setSize(target.width, target.height);
    r.setRenderTarget(this.rt);
    r.clear();
    r.render(this.scene, this.camera);
    this.comp.render(r, target, 0, false);
  }

  dispose() {
    for (const o of [this.comp, this.rt, this.ink, this.relief]) o.dispose();
    for (const m of this.scene.children as THREE.Mesh[]) {
      m.geometry.dispose();
      (m.material as THREE.Material).dispose();
    }
  }
}
