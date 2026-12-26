import * as THREE from 'three';
import { SPECTRUM_BINS, type AudioFeatures } from '../../audio/audioEngine';
import { clamp, lerp, smoothstep } from '../../util/math';
import { Pass, makeRT } from '../pass';
import { ResScaler } from './resScaler';
import { CHOIR_COMP } from './choirShaders';
import { COLS, FLOORS, FLOOR_H, HALF, NEIGHBORS_FRAG } from './neighborsShaders';

export const NEIGHBORS_CAMS = ['STREET', 'FACADE', 'CLIMB', 'WINDOW', 'LONELY'] as const;
export type NeighborsCam = (typeof NEIGHBORS_CAMS)[number];
/** LONELY only belongs to breakdowns */
const CYCLE: NeighborsCam[] = ['FACADE', 'CLIMB', 'STREET', 'WINDOW'];
const TOP = FLOORS * FLOOR_H;
const QUARTER = Math.PI / 2;
const CW = (HALF * 2) / COLS;

/** NEIGHBORS: an apartment block that is a spectrum analyser. One band per floor, tenants dance, floors turn; build-ups wring the block, drops let go. */
export class Neighbors {
  cam: NeighborsCam = 'FACADE';
  /** radians per floor */
  readonly angle = new Float32Array(FLOORS);
  readonly level = new Float32Array(FLOORS);
  readonly wild = new Float32Array(FLOORS);
  readonly res = new ResScaler(0.6);
  readonly camera = new THREE.PerspectiveCamera(50, 16 / 9, 0.01, 300);
  readonly screen = { star: new THREE.Vector3() };
  /** the one window that never goes dark */
  star = { floor: 9, col: 5 };

  private time = 0;
  private camT = 0;
  private bars = 0;
  private side = 1;
  private beat = 0;
  private beats = 0;
  /** where each floor wants to be, in quarter turns */
  private target = new Float32Array(FLOORS);
  private vel = new Float32Array(FLOORS);
  private wring = 0;
  private sinceDrop = 99;
  private rt = makeRT(2, 2);
  private pass: Pass;
  private comp = new Pass(CHOIR_COMP, { tMap: { value: this.rt.texture } }, { blending: THREE.AdditiveBlending, transparent: true });

  constructor() {
    const f = (v = 0) => ({ value: v });
    const v3 = () => ({ value: new THREE.Vector3() });
    this.pass = new Pass(NEIGHBORS_FRAG, {
      uFloor: { value: Array.from({ length: FLOORS }, () => new THREE.Vector4(1, 0, 0, 0)) },
      uCamPos: v3(), uCamX: v3(), uCamY: v3(), uCamZ: v3(),
      uFg: { value: new THREE.Color() }, uAccent: { value: new THREE.Color() }, uAccent2: { value: new THREE.Color() },
      uRes: { value: new THREE.Vector2(2, 2) }, uStar: { value: new THREE.Vector2() },
      uTan: f(), uTime: f(), uBeat: f(), uBass: f(), uKick: f(), uHigh: f(), uDrop: f(), uTense: f(), uOpacity: f(1),
    });
  }

  /** total twist from street to roof, radians */
  get twist() {
    return this.angle[FLOORS - 1] - this.angle[0];
  }

  update(a: AudioFeatures, dt: number, aspect: number, fg: THREE.Color, accent: THREE.Color, accent2: THREE.Color, opacity: number, safe: boolean) {
    dt = Math.min(dt, 0.05);
    this.time += dt;
    this.camT += dt;
    this.sinceDrop += dt;
    if (a.beatHit) this.beats++;
    this.beat += (dt * a.bpm) / 60;
    // stay on the tracked beat without jumping
    const err = a.beatPhase - (this.beat % 1);
    this.beat += (err - Math.round(err)) * Math.min(1, dt * 4);
    this.direct(a);
    this.turnFloors(a, dt);

    const u = this.pass.u;
    const floors = u.uFloor.value as THREE.Vector4[];
    const dark = a.state === 'build' ? a.buildup : a.state === 'breakdown' ? 0.92 : 0;
    for (let i = 0; i < FLOORS; i++) {
      const bin = Math.round(Math.pow(i / (FLOORS - 1), 0.9) * (SPECTRUM_BINS - 24)) + 4;
      const lv = Math.max(a.spectrum[bin], a.spectrum[bin + 2], a.spectrum[bin - 2]);
      // lights go out from the top down while the tension rises, the drop switches them on floor by floor
      const alive = smoothstep(-0.12, 0.12, 1 - dark * 1.15 - i / FLOORS + 0.05);
      const wave = this.sinceDrop < 3 ? smoothstep(0, 0.15, this.sinceDrop * 1.6 - i / FLOORS) * Math.exp(-this.sinceDrop * 0.5) : 0;
      const want = Math.max(lv * alive, wave);
      this.level[i] = lerp(this.level[i], want, 1 - Math.exp(-dt / (want > this.level[i] ? 0.03 : 0.22)));
      const wild = clamp(0.25 + lv * 0.9 + a.kick * 0.25) * (a.state === 'breakdown' ? 0.3 : 1);
      this.wild[i] = lerp(this.wild[i], wild, 1 - Math.exp(-dt / 0.15));
      floors[i].set(Math.cos(this.angle[i]), Math.sin(this.angle[i]), this.level[i], this.wild[i]);
    }

    this.place(aspect);
    this.camera.matrixWorld.extractBasis(u.uCamX.value, u.uCamY.value, u.uCamZ.value);
    u.uCamPos.value.copy(this.camera.position);
    u.uTan.value = Math.tan((this.camera.fov * Math.PI) / 360);
    u.uFg.value.copy(fg);
    u.uAccent.value.copy(accent);
    u.uAccent2.value.copy(accent2);
    u.uStar.value.set(this.star.floor, this.star.col);
    u.uTime.value = this.time;
    u.uBeat.value = this.beat;
    u.uBass.value = a.bass;
    u.uKick.value = a.kick * (safe ? 0.5 : 1);
    u.uHigh.value = a.high;
    u.uDrop.value = a.drop * (safe ? 0.4 : 1);
    u.uTense.value = this.wring;
    u.uOpacity.value = opacity;
  }

  /** floors are heavy: springs with overshoot chasing quarter turns, plus the wringing of a build-up */
  private turnFloors(a: AudioFeatures, dt: number) {
    if (a.dropHit) {
      this.sinceDrop = 0;
      for (let i = 0; i < FLOORS; i++) this.target[i] += (i % 2 ? 1 : -1) * 4; // a full spin, neighbours in opposite directions
    } else if (a.beatHit && a.state !== 'build' && a.state !== 'breakdown') {
      if (this.beats % 4 === 0) {
        // Rubik move: one slab of floors turns a quarter
        const at = Math.floor(Math.random() * (FLOORS - 4)), n = 2 + Math.floor(Math.random() * 5), dir = Math.random() < 0.5 ? -1 : 1;
        for (let i = at; i < Math.min(FLOORS, at + n); i++) this.target[i] += dir;
      }
    }
    if (a.state === 'breakdown') for (let i = 0; i < FLOORS; i++) this.target[i] = Math.round(this.angle[0] / QUARTER);
    this.wring = lerp(this.wring, a.state === 'build' ? a.buildup : 0, 1 - Math.exp(-dt / (a.state === 'build' ? 0.6 : 0.12)));
    for (let i = 0; i < FLOORS; i++) {
      const h = i / (FLOORS - 1);
      const sway = Math.sin(this.beat * Math.PI - h * 2.4) * 0.10 * a.bass * h; // the block dances from the hips up
      const goal = this.target[i] * QUARTER + this.wring * h * Math.PI * 1.25 + sway;
      const loose = this.sinceDrop < 2.5 ? 26 : 70;
      this.vel[i] += ((goal - this.angle[i]) * loose - this.vel[i] * 9) * dt;
      this.angle[i] += this.vel[i] * dt;
    }
  }

  private direct(a: AudioFeatures) {
    if (a.barHit) this.bars++;
    if (a.dropHit) this.setCam('FACADE');
    else if (a.state === 'breakdown') {
      if (this.cam !== 'LONELY') this.setCam('LONELY');
    } else if (this.cam === 'LONELY') this.setCam('FACADE');
    else if (a.state === 'build') {
      if (this.cam === 'WINDOW') this.setCam('STREET');
    } else if (this.bars >= 4 && this.camT > 5) this.setCam(CYCLE[(CYCLE.indexOf(this.cam) + 1) % CYCLE.length]);
  }

  private setCam(c: NeighborsCam) {
    this.cam = c;
    this.camT = 0;
    this.bars = 0;
    this.side = -this.side;
    if (c === 'WINDOW' || c === 'LONELY') this.star = { floor: 5 + Math.floor(Math.random() * 10), col: Math.floor(Math.random() * COLS * 4) };
  }

  /** centre of a window and the way it faces, following its floor as it turns */
  private windowAt(floor: number, col: number) {
    const face = Math.floor(col / COLS), u = -HALF + ((col % COLS) + 0.5) * CW;
    const sgn = face < 2 ? 1 : -1, xf = face % 2 === 0;
    const l = xf ? [HALF * sgn, -u * sgn] : [u * sgn, HALF * sgn];
    const n = xf ? [sgn, 0] : [0, sgn];
    const c = Math.cos(this.angle[floor]), s = Math.sin(this.angle[floor]);
    // inverse of the shader's world-to-floor turn
    const back = (v: number[], y: number) => new THREE.Vector3(c * v[0] - s * v[1], y, s * v[0] + c * v[1]);
    return { p: back(l, (floor + 0.5) * FLOOR_H), n: back(n, 0) };
  }

  private place(aspect: number) {
    const c = this.camera, t = this.camT, s = this.side;
    const look = new THREE.Vector3(0, TOP * 0.5, 0);
    let fov = 50;
    if (this.cam === 'STREET') {
      const an = s * (0.32 - t * 0.03);
      c.position.set(Math.sin(an) * 13, 0.7 + t * 0.03, Math.cos(an) * 13);
      look.set(0, 7.2, 0);
      fov = 74;
    } else if (this.cam === 'FACADE') {
      const an = s * (0.38 - t * 0.05), r = 25 + Math.min(t, 10) * 0.35;
      c.position.set(Math.sin(an) * r, 8 + t * 0.15, Math.cos(an) * r);
      look.set(0, TOP * 0.44, 0);
      fov = 56;
    } else if (this.cam === 'CLIMB') {
      const an = s * (0.3 + t * 0.22), y = 2 + t * 1.35;
      c.position.set(Math.sin(an) * 9.5, y, Math.cos(an) * 9.5);
      look.set(0, y + 2.2, 0);
      fov = 58;
    } else {
      const { p, n } = this.windowAt(this.star.floor, this.star.col);
      const lonely = this.cam === 'LONELY';
      const d = lonely ? lerp(15, 2.6, 1 - Math.exp(-t * 0.22)) : 3.6 - Math.min(t, 8) * 0.12;
      const side = new THREE.Vector3(-n.z, 0, n.x).multiplyScalar(s * (lonely ? 0.5 : 1.1 - t * 0.12));
      c.position.copy(p).addScaledVector(n, d).add(side);
      c.position.y += lonely ? 0.3 : 0.15;
      look.copy(p);
      fov = lonely ? 40 : 52;
    }
    c.fov = fov;
    c.aspect = aspect;
    c.updateProjectionMatrix();
    c.lookAt(look);
    c.updateMatrixWorld();
    this.screen.star.copy(this.windowAt(this.star.floor, this.star.col).p);
    this.screen.star.y += FLOOR_H * 0.55; // label above the window, not over the dancer
    this.screen.star.project(c);
    this.screen.star.x = this.screen.star.x * 0.5 + 0.5;
    this.screen.star.y = this.screen.star.y * 0.5 + 0.5;
  }

  render(r: THREE.WebGLRenderer, target: THREE.WebGLRenderTarget, w: number, h: number) {
    const rw = Math.max(2, Math.round(w * this.res.scale)), rh = Math.max(2, Math.round(h * this.res.scale));
    if (this.rt.width !== rw || this.rt.height !== rh) this.rt.setSize(rw, rh);
    (this.pass.u.uRes.value as THREE.Vector2).set(rw, rh);
    this.pass.render(r, this.rt);
    this.comp.render(r, target, 0, false);
  }

  dispose() {
    this.pass.dispose();
    this.comp.dispose();
    this.rt.dispose();
  }
}
