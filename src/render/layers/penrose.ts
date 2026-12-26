import * as THREE from 'three';
import type { AudioFeatures } from '../../audio/audioEngine';
import { MAGIC, STEP_OUT, TURN, walk } from '../../penrose/stairs';
import { clamp, lerp, smoothstep } from '../../util/math';
import { Pass, makeRT } from '../pass';
import { MONK_FRAG, MONK_VERT, SKY_FRAG, STONE_FRAG, STONE_VERT } from './penroseShaders';
import { PRINT_COMP } from './popup';

export const PENROSE_CAMS = ['RING', 'TUNNEL', 'SPIRAL', 'CLIMB'] as const;
export type PenroseCam = (typeof PENROSE_CAMS)[number];
const TURNS = 34;

/** where the camera is, relative to the ring: direction, field of view in degrees, half the height it sees, what it looks at */
interface View { dir: THREE.Vector3; fov: number; size: number; at: THREE.Vector3; roll?: number }

/** PENROSE: an engraving of stairs that always climb and never get higher. At the drop the trick is given away. */
export class Penrose {
  cam: PenroseCam = 'RING';
  night = 0;
  /** 1 = the drawing works, 0 = one sees what it really is */
  trick = 1;
  /** steps climbed so far */
  climb = 0;

  private view: View = { dir: new THREE.Vector3(...MAGIC), fov: 0.2, size: 4, at: new THREE.Vector3(), roll: 0 };
  private from: View = { ...this.view };
  private time = 0;
  private camT = 9;
  private bars = 0;
  private beats = 0;
  private hop = 0;
  private hopV = 0;
  private wave = 0;
  private waveAt = 99;
  private stretch = 1;
  private spin = 0;
  private level = 0;
  private keys = new Float32Array(TURN * 4);
  private keyMap = new THREE.DataTexture(this.keys, TURN, 1, THREE.RGBAFormat, THREE.FloatType);
  private scene = new THREE.Scene();
  private camera = new THREE.PerspectiveCamera(30, 1, 0.1, 100);
  private sunCam = new THREE.OrthographicCamera(-9, 9, 9, -9, 1, 120);
  private rt = makeRT(2, 2, { depth: true, samples: 4 });
  private shadow = makeRT(2048, 2048, { depth: true, type: THREE.UnsignedByteType });
  private comp = new Pass(PRINT_COMP, { tMap: { value: this.rt.texture }, uFade: { value: 1 } }, { blending: THREE.AdditiveBlending, transparent: true });
  private sky: Pass;
  private u: Record<string, THREE.IUniform>;

  constructor() {
    const f = (v = 0) => ({ value: v }), v3 = () => ({ value: new THREE.Vector3() }), col = () => ({ value: new THREE.Color() });
    this.shadow.depthTexture = new THREE.DepthTexture(2048, 2048);
    this.u = {
      uPaper: col(), uInk: col(), uSpot: col(), uSpot2: col(), uEye: v3(), uNight: f(), uFar: f(), uTime: f(), uStretch: f(1), uFirst: f(), uLast: f(), uWaves: { value: new THREE.Vector4() }, tKeys: { value: this.keyMap },
      uClimb: f(), uHop: f(), uKick: f(), uSun: { value: new THREE.Vector3(0.62, 0.7, 0.28).normalize() }, tShadow: { value: this.shadow.depthTexture }, uSunMat: { value: new THREE.Matrix4() },
    };
    this.sky = new Pass(SKY_FRAG, { ...this.u, uAspect: f(), uSunSize: f(), uSunAt: { value: new THREE.Vector2() }, uLevel: f(), uSpin: f() });
    const add = (g: THREE.BufferGeometry, vertexShader: string, fragmentShader: string, at: Record<string, THREE.InstancedBufferAttribute>, count: number) => {
      const out = new THREE.InstancedBufferGeometry();
      out.index = g.index;
      for (const k in g.attributes) out.setAttribute(k, g.getAttribute(k));
      for (const k in at) out.setAttribute(k, at[k]);
      out.instanceCount = count;
      const mesh = new THREE.Mesh(out, new THREE.ShaderMaterial({ vertexShader, fragmentShader, uniforms: this.u }));
      mesh.frustumCulled = false;
      this.scene.add(mesh);
    };
    const all = Array.from({ length: (2 * TURNS + 1) * TURN }, (_, i) => i - TURNS * TURN);
    add(new THREE.BoxGeometry(1, 1, 1).translate(0, -0.5, 0), STONE_VERT, STONE_FRAG, { aK: new THREE.InstancedBufferAttribute(new Float32Array(all), 1) }, all.length);
    const who = all.filter((k) => k % 2 === 0).flatMap((k) => [k / 2, 1, k / 2, -1]);
    add(monk(), MONK_VERT, MONK_FRAG, { aWho: new THREE.InstancedBufferAttribute(new Float32Array(who), 2) }, who.length / 2);
  }

  update(a: AudioFeatures, dt: number, aspect: number, fg: THREE.Color, accent: THREE.Color, accent2: THREE.Color, opacity: number, safe: boolean) {
    dt = Math.min(dt, 0.05);
    const ease = (from: number, to: number, tau: number) => lerp(from, to, 1 - Math.exp(-dt / tau)), bpm = clamp(a.bpm || 120, 60, 200), build = a.state === 'build', drop = a.state === 'drop', rest = a.state === 'breakdown';
    this.time += dt;
    this.camT += dt;
    this.level = ease(this.level, a.level, 0.1);
    // a step on every beat: they wait on it, then go
    const pace = rest ? 0.5 : drop || (build && a.buildup > 0.5) ? 2 : 1, before = Math.floor(this.beats);
    this.beats += (dt * bpm * pace) / 60;
    const n = Math.floor(this.beats);
    this.climb = n + smoothstep(0.25, 1, this.beats - n);
    for (let i = 0; i < TURN; i++) {
      // low notes at the bottom of the ring; up and down again so that the ring has no seam
      const b = Math.round(Math.abs(((i + 0.5) / TURN) * 2 - 1) * 70) + 1, v = clamp(a.spectrum[b] * 1.1);
      this.keys[i * 4] = ease(this.keys[i * 4], v, v > this.keys[i * 4] ? 0.03 : 0.18);
      this.keys[i * 4 + 1] *= Math.exp(-dt / 0.16);
      // the tiles somebody has just stepped on
      if (n !== before && (i + n) % 2 === 0) this.keys[i * 4 + 1] = Math.min(1, 0.35 + this.keys[i * 4] * 1.2);
    }
    this.keyMap.needsUpdate = true;
    if (a.kickHit) {
      this.hopV = Math.max(this.hopV, (drop ? 3.4 : 1.1) * (safe ? 0.8 : 1));
      if (drop) Object.assign(this, { wave: 0.55, waveAt: 0 });
    }
    if (a.dropHit) Object.assign(this, { wave: 1.6, waveAt: 0, hopV: 7 });
    this.hopV -= 15 * dt;
    this.hop = Math.max(0, this.hop + this.hopV * dt);
    if (this.hop === 0) this.hopV = Math.max(0, this.hopV);
    this.waveAt += (dt * bpm) / 60 * 14;
    this.wave = ease(this.wave, 0, 0.5);
    this.stretch = ease(this.stretch, drop && this.cam === 'SPIRAL' ? 1.35 + 0.25 * a.kick : 1, 0.25);
    this.night = ease(this.night, rest ? 1 : 0, rest ? 0.9 : 0.25);
    this.spin += dt * (0.02 + 0.1 * this.level);
    this.direct(a);
    this.place(a, aspect);
    this.uniforms(a, aspect, fg, accent, accent2, opacity, safe);
  }

  private direct(a: AudioFeatures) {
    if (a.barHit) this.bars++;
    if (a.dropHit) return this.setCam('TUNNEL');
    if (a.state === 'build') {
      if (this.cam !== 'RING') this.setCam('RING');
    } else if (this.bars >= 4 && this.camT > 6 && a.barHit) this.setCam(PENROSE_CAMS[(PENROSE_CAMS.indexOf(this.cam) + 1) % PENROSE_CAMS.length]);
  }

  private setCam(c: PenroseCam) {
    this.from = { dir: this.view.dir.clone(), fov: this.view.fov, size: this.view.size, at: this.view.at.clone(), roll: this.view.roll };
    this.cam = c;
    this.camT = 0;
    this.bars = 0;
  }

  /** the view a camera wants now */
  private aim(a: AudioFeatures): View {
    const t = this.camT, out = new THREE.Vector3(...STEP_OUT), dir = new THREE.Vector3(...MAGIC), mid = new THREE.Vector3(3.3, 1.5, 2.3), at = (x: number) => mid.clone().addScaledVector(out, x);
    if (this.cam === 'TUNNEL') {
      // straight along the axis of the spiral, sinking into it
      const sink = -(t * 0.42 + 0.35 * Math.sin(t * 0.5));
      return { dir: dir.applyAxisAngle(new THREE.Vector3(0, 1, 0), 0.05 * Math.sin(t * 0.9)), fov: 88, size: 6.4, at: at((sink % 6) - 0.2), roll: 0.16 * t };
    }
    if (this.cam === 'SPIRAL') {
      const an = 2.2 + t * 0.12;
      return { dir: new THREE.Vector3(Math.sin(an), -0.12, Math.cos(an)).normalize(), fov: 62, size: 5.6, at: at(0.4) };
    }
    if (this.cam === 'CLIMB') {
      const w = walk(-1 + this.climb % TURN), b = walk(3 + this.climb % TURN), back = new THREE.Vector3(w.p[0] - b.p[0], 0, w.p[2] - b.p[2]).normalize();
      return { dir: back.setY(0.42).normalize(), fov: 58, size: 1.5, at: new THREE.Vector3(...w.p).lerp(new THREE.Vector3(...b.p), 0.35).add(new THREE.Vector3(0, 0.75, 0)) };
    }
    // the drawing starts to slip before the drop: every beat it comes loose a little and snaps back
    const slip = a.state === 'build' ? a.buildup ** 2 * 0.16 * Math.sin((a.beatPhase || 0) * Math.PI) : 0;
    dir.applyAxisAngle(new THREE.Vector3(0, 1, 0), slip).applyAxisAngle(new THREE.Vector3(1, 0, -1).normalize(), slip * 0.5);
    return { dir, fov: 0.2, size: 4 - (a.state === 'build' ? a.buildup * 0.5 : 0), at: at(0).add(new THREE.Vector3(0, -0.45, 0)) };
  }

  private place(a: AudioFeatures, aspect: number) {
    const v = this.view, to = this.aim(a), f = this.from, secs = this.cam === 'CLIMB' ? 1.6 : 1.15, k = smoothstep(0, 1, this.camT / secs), c = this.camera;
    // no cuts: the camera really swings from the lie to the truth
    v.dir.copy(f.dir).lerp(to.dir, k).normalize();
    v.fov = Math.exp(lerp(Math.log(f.fov), Math.log(to.fov), k));
    v.size = lerp(f.size, to.size, k);
    v.at.copy(f.at).lerp(to.at, k);
    v.roll = lerp((f.roll ?? 0) % (Math.PI * 2), to.roll ?? 0, k);
    if (this.cam === 'CLIMB' && k >= 1) this.from.at.copy(to.at);
    const dist = v.size / Math.tan((v.fov * Math.PI) / 360);
    this.trick = clamp(1 - v.fov / 6) * smoothstep(0.985, 0.999, v.dir.dot(new THREE.Vector3(...MAGIC)));
    c.fov = v.fov;
    c.aspect = aspect;
    c.near = Math.max(0.12, dist - 60);
    c.far = dist + 130;
    c.position.copy(v.at).addScaledVector(v.dir, dist);
    c.up.set(0, 1, 0);
    c.lookAt(v.at);
    c.rotateZ(v.roll);
    c.updateProjectionMatrix();
    c.updateMatrixWorld();
    const s = this.sunCam;
    s.position.copy(v.at).addScaledVector(this.u.uSun.value, 50);
    s.lookAt(v.at);
    s.updateProjectionMatrix();
    s.updateMatrixWorld();
    this.u.uSunMat.value.multiplyMatrices(s.projectionMatrix, s.matrixWorldInverse);
  }

  private uniforms(a: AudioFeatures, aspect: number, fg: THREE.Color, accent: THREE.Color, accent2: THREE.Color, opacity: number, safe: boolean) {
    const u = this.u, s = this.sky.u, h = accent.getHSL({ h: 0, s: 0, l: 0 }).h, loose = 1 - this.trick;
    const paper = new THREE.Color(0.95, 0.91, 0.82).lerp(fg, 0.08), ink = new THREE.Color().setHSL((h + 0.62) % 1, 0.5, 0.13);
    u.uPaper.value.copy(paper).lerp(ink.clone().multiplyScalar(0.55), this.night);
    u.uInk.value.copy(ink).lerp(paper, this.night);
    u.uSpot.value.copy(accent);
    u.uSpot2.value.copy(accent2);
    u.uEye.value.copy(this.camera.position);
    u.uNight.value = this.night;
    // only where there is depth does the ink get lighter with it
    u.uFar.value = smoothstep(4, 30, this.view.fov);
    u.uTime.value = this.time;
    u.uStretch.value = this.stretch;
    // while the trick holds a few turns are enough, more would peep out behind each other
    u.uFirst.value = -TURN * lerp(2, TURNS, loose > 0.02 ? 1 : 0);
    u.uLast.value = TURN * (1 + (TURNS - 1) * smoothstep(0.25, 1, loose)) - 1;
    u.uWaves.value.set(TURN / 2, this.waveAt, this.trick > 0.5 ? 0 : this.wave * (safe ? 0.7 : 1), 0);
    u.uClimb.value = this.climb;
    u.uHop.value = this.hop;
    u.uKick.value = a.kick * (safe ? 0.5 : 1);
    s.uAspect.value = aspect;
    s.uSunSize.value = 0.5 + 0.05 * a.kick + 0.12 * a.buildup * (a.state === 'build' ? 1 : 0);
    s.uSunAt.value.set(0.1 * aspect, 0.12);
    s.uLevel.value = this.level;
    s.uSpin.value = this.spin;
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
    r.setRenderTarget(this.rt);
    r.clear();
    this.sky.render(r, this.rt, 0, false);
    r.autoClear = false;
    r.render(this.scene, this.camera);
    this.comp.render(r, target, 0, false);
  }

  dispose() {
    for (const o of [this.sky, this.comp, this.rt, this.shadow, this.keyMap]) o.dispose();
    for (const m of this.scene.children as THREE.Mesh[]) {
      m.geometry.dispose();
      (m.material as THREE.Material).dispose();
    }
  }
}

/** a cloak with a hood (kind 0), a lantern (1) and two feet (2); looks along +z, 0.78 high */
function monk() {
  const cloak = [[0.0, 0.05], [0.175, 0.05], [0.165, 0.2], [0.135, 0.38], [0.1, 0.49], [0.068, 0.53], [0.092, 0.58], [0.1, 0.635], [0.08, 0.7], [0.035, 0.76], [0.0, 0.79]].map(([x, y]) => new THREE.Vector2(x, y));
  const parts: [THREE.BufferGeometry, number][] = [
    [new THREE.LatheGeometry(new THREE.SplineCurve(cloak).getPoints(30), 18), 0],
    [new THREE.SphereGeometry(0.045, 10, 8).translate(0.17, 0.3, 0.13), 1],
    [new THREE.SphereGeometry(0.055, 8, 6).scale(0.8, 0.6, 1.5).translate(0.07, 0.03, 0.03), 2],
    [new THREE.SphereGeometry(0.055, 8, 6).scale(0.8, 0.6, 1.5).translate(-0.07, 0.03, 0.03), 2],
  ];
  const pos: number[] = [], nor: number[] = [], kind: number[] = [], index: number[] = [];
  for (const [g, k] of parts) {
    const base = pos.length / 3;
    for (const v of g.getAttribute('position').array) pos.push(v);
    for (const v of g.getAttribute('normal').array) nor.push(v);
    for (const i of g.index!.array) index.push(base + i);
    while (kind.length < pos.length / 3) kind.push(k);
    g.dispose();
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
  g.setAttribute('aKind', new THREE.Float32BufferAttribute(kind, 1));
  g.setIndex(index);
  return g;
}
