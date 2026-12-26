import * as THREE from 'three';
import type { AudioFeatures } from '../../audio/audioEngine';
import { Choreo, MICE, ROOM, type Mouse, type V3 } from '../../vacuum/choreo';
import { VACUUM_FRAG } from '../../vacuum/shaders';
import { COMP_FRAG } from '../../vacuum/shaders/post';
import { BURST, DUST, PART_FRAG, PART_VERT, VORTEX } from '../../vacuum/shaders/particles';
import { FlashGate } from '../../fx/flashGate';
import { Pass, makeRT } from '../pass';
import { clamp, lerp, rng, type Rng } from '../../util/math';

export type VacCam = 'TRACK' | 'CRANE' | 'PUSHIN' | 'OTS' | 'FACE' | 'PREY' | 'DOLLY' | 'SPIN' | 'CCTV';
export const VAC_CAMS: readonly VacCam[] = ['TRACK', 'CRANE', 'PUSHIN', 'OTS', 'FACE', 'PREY', 'DOLLY', 'SPIN', 'CCTV'];
/** how often each angle is picked at a cut */
const WEIGHT: Record<VacCam, number> = { TRACK: 1, CRANE: 1, PUSHIN: 1, OTS: 1, FACE: 1, PREY: 1, DOLLY: 0.8, SPIN: 0.6, CCTV: 1 };
/** angles a drop can cut to */
const DROP_CAMS: VacCam[] = ['SPIN', 'FACE', 'CCTV', 'PUSHIN'];
/** cinematic grade (letterbox, depth of field, streaks) per angle; the security camera has its own look */
const CINE: Record<VacCam, number> = { TRACK: 1, CRANE: 1, PUSHIN: 1, OTS: 1, FACE: 1, PREY: 0.6, DOLLY: 1, SPIN: 0.4, CCTV: 0 };
const APERTURE: Record<VacCam, number> = { TRACK: 0.5, CRANE: 0.4, PUSHIN: 0.9, OTS: 0.8, FACE: 1, PREY: 0.9, DOLLY: 0.5, SPIN: 0.2, CCTV: 0 };
/** follow stiffness (1/s): low = floaty camera operator, high = locked on */
const FOLLOW: Record<VacCam, number> = { TRACK: 3, CRANE: 3, PUSHIN: 4, OTS: 4, FACE: 5, PREY: 4, DOLLY: 30, SPIN: 30, CCTV: 1.4 };
/** ceiling corners for the security camera */
const CCTV_AT: V3[] = [[4.45, 3.0, 4.45], [-4.45, 3.0, 4.45], [4.45, 3.0, -4.45], [-4.45, 3.0, -4.45]];
const CCTV_FPS = 12;
const HEAD = 1.75;
const STATE_ID = { flee: 0, sucked: 1, binned: 2, spawn: 3 } as const;
const SCALE_MIN = 0.4;
const SCALE_MAX = 0.6;

const v = () => new THREE.Vector3();
const set = (out: THREE.Vector3, a: V3) => out.set(a[0], a[1], a[2]);
const ease = (s: number) => s * s * (3 - 2 * s);

interface Shot { pos: THREE.Vector3; tgt: THREE.Vector3; fov: number; roll: number }

/**
 * SUCTION: an upright cat sweeping a cordless stick vacuum through a dark room, sucking up fleeing mice.
 * Pure choreography in `Choreo`; this layer directs the camera (cinematic moves + a security camera), flickers the bulb,
 * drives the trip, raymarches at reduced resolution, adds procedural particles and composites with its own lens effects.
 */
export class Vacuum {
  /** drives uCamPos/uCamMat/uFov; used for HUD projection */
  readonly camera = new THREE.PerspectiveCamera(50, 16 / 9, 0.05, 30);
  /** 0..1, y up; z > 1 = behind the camera */
  readonly screen = { cat: v(), prey: v() };
  readonly choreo: Choreo;
  readonly u: Record<string, THREE.IUniform>;
  cam: VacCam = 'TRACK';
  /** render scale of the raymarch target */
  scale = 0.5;
  /** flicker amplitude of the last frame (tests) */
  flickerAmp = 0;
  /** fisheye half-angle in use (0 = rectilinear) */
  fish = 0;
  private march: Pass;
  private comp: Pass;
  private rt = makeRT(2, 2);
  private rtPart = makeRT(2, 2);
  private parts: THREE.Points;
  private partScene = new THREE.Scene();
  private pu: Record<string, THREE.IUniform>;
  private stamp: { canvas: HTMLCanvasElement; tex: THREE.CanvasTexture; key: string } | null = null;
  private r: Rng;
  private gate = new FlashGate();
  private time = 0;
  private camT = 1e9;
  private shotLen = 8;
  private side = 1;
  private ang0 = 0;
  private corner = 0;
  private snap = true;
  private cur: Shot = { pos: v(), tgt: v(), fov: 50, roll: 0 };
  private shot: Shot = { pos: v(), tgt: v(), fov: 50, roll: 0 };
  private preyPos = v();
  private prey: Mouse | undefined;
  private cine = 0;
  private dip = 0;
  private dipDepth = 0;
  private dipGap = 0;
  private dropBoost = 0;
  private waveT = -1;
  private burstT = -1;
  private lastMarch = -1e9;
  private ema = 16;
  private clock = 0;
  private lastAdapt = -1e9;
  private tmp = v();

  constructor(seed = 1) {
    this.choreo = new Choreo(seed);
    this.r = rng(seed * 7 + 3);
    const vec4s = () => Array.from({ length: MICE }, () => new THREE.Vector4());
    const f = (value = 0) => ({ value });
    this.u = {
      uRes: { value: new THREE.Vector2(2, 2) }, uTime: f(), uOpacity: f(1), uFov: f(1), uFish: f(),
      uCamPos: { value: v() }, uCamMat: { value: new THREE.Matrix3() },
      uCat: { value: new THREE.Vector4() },
      uGrip: { value: v() }, uBin: { value: v() }, uNozzle: { value: v() }, uRight: { value: v() },
      uMice: { value: vec4s() }, uMiceS: { value: vec4s() },
      uSuck: f(), uKick: f(), uBass: f(), uHigh: f(), uBuild: f(), uDrop: f(), uTrip: f(), uFlicker: f(1), uSafe: f(1),
      uFg: { value: new THREE.Color() }, uAccent: { value: new THREE.Color() }, uLamp: { value: v() },
    };
    this.march = new Pass(VACUUM_FRAG, this.u);
    this.comp = new Pass(COMP_FRAG, {
      tScene: { value: this.rt.texture }, tPart: { value: this.rtPart.texture }, tStamp: { value: null },
      uRes: this.u.uRes, uTime: this.u.uTime, uOpacity: this.u.uOpacity, uKick: this.u.uKick, uDrop: this.u.uDrop,
      uCine: f(), uCctv: f(), uFocus: f(3), uAperture: f(), uWave: { value: new THREE.Vector2(0.5, 0.5) }, uWaveT: f(-1), uHasStamp: f(),
    }, { transparent: true, blending: THREE.NormalBlending });

    // particles: position.x = index (picks the kind), seed = 4 randoms
    const n = DUST + VORTEX + BURST, pos = new Float32Array(n * 3), sd = new Float32Array(n * 4), pr = rng(seed * 13 + 5);
    for (let i = 0; i < n; i++) {
      pos[i * 3] = i;
      for (let j = 0; j < 4; j++) sd[i * 4 + j] = pr();
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    g.setAttribute('seed', new THREE.BufferAttribute(sd, 4));
    this.pu = {
      uTime: this.u.uTime, uSuck: this.u.uSuck, uNozzle: this.u.uNozzle, uBin: this.u.uBin, uLamp: this.u.uLamp, uFish: this.u.uFish, uFov: this.u.uFov,
      uR: f(1), uBurstT: f(-1), uPx: f(1), uAspect: f(1), uKind0: f(DUST), uKind1: f(DUST + VORTEX),
      tDepth: { value: this.rt.texture }, uRes: this.u.uRes,
    };
    this.parts = new THREE.Points(g, new THREE.ShaderMaterial({
      vertexShader: PART_VERT, fragmentShader: PART_FRAG, uniforms: this.pu,
      transparent: true, depthTest: false, depthWrite: false, blending: THREE.AdditiveBlending,
    }));
    this.parts.frustumCulled = false;
    this.partScene.add(this.parts);
  }

  get caught() {
    return this.choreo.caught;
  }

  /** switch camera angle; hard = cut, else the operator swings over (SPIN and CCTV always cut: up vector / lens change) */
  nextCam(hard: boolean, force?: VacCam) {
    const prev = this.cam;
    if (force) this.cam = force;
    else {
      const opts = VAC_CAMS.filter((c) => c !== prev);
      let x = this.r() * opts.reduce((s, c) => s + WEIGHT[c], 0);
      this.cam = opts.find((c) => (x -= WEIGHT[c]) <= 0) ?? opts[0];
    }
    this.snap = hard || [prev, this.cam].some((c) => c === 'SPIN' || c === 'CCTV');
    this.camT = 0;
    this.side = this.r() < 0.5 ? -1 : 1;
    this.ang0 = this.r() * Math.PI * 2;
    this.corner = Math.floor(this.r() * CCTV_AT.length);
  }

  /** feed the last frame time; keeps the raymarch inside the frame budget */
  adapt(frameMs: number) {
    if (!Number.isFinite(frameMs) || frameMs <= 0) return;
    this.clock += frameMs / 1000;
    this.ema += (Math.min(frameMs, 100) - this.ema) / 30;
    if (this.clock - this.lastAdapt < 1) return;
    const next = this.ema > 20 ? this.scale - 0.05 : this.ema < 14 ? this.scale + 0.05 : this.scale;
    const s = Math.round(clamp(next, SCALE_MIN, SCALE_MAX) * 100) / 100;
    if (s !== this.scale) {
      this.scale = s;
      this.lastAdapt = this.clock;
    }
  }

  update(a: AudioFeatures, dt: number, aspect: number, fg: THREE.Color, accent: THREE.Color, opacity: number, safe: boolean) {
    dt = Math.min(dt, 0.05);
    this.time += dt;
    const c = this.choreo;
    c.update({ dt, level: a.level, bass: a.bass, kick: a.kick, drop: a.drop, state: a.state, bpm: a.bpm });

    // cuts: long holds while calm, quicker as the music heats up, hard cut on the drop
    const drop = a.state === 'drop', build = a.state === 'build';
    const every = drop ? 1 : build ? 2 : 4;
    // security footage is an interjection: short holds
    const maxHold = this.cam === 'CCTV' ? 6 : 14;
    if (this.camT > 1e8) this.nextCam(true, 'CRANE'); // opening shot
    else if (a.dropHit) this.nextCam(true, DROP_CAMS[Math.floor(this.r() * DROP_CAMS.length)]);
    else if ((a.barHit && a.barIndex % every === 0 && this.camT > (drop ? 1.5 : 3)) || this.camT > maxHold) this.nextCam(this.r() < 0.75);
    if (this.camT === 0) this.shotLen = clamp((every * 4 * 60) / (a.bpm || 120), 4, 12);
    this.camT += dt;
    this.pickPrey();
    this.updateCamera(a, aspect, dt);
    this.updateFx(a, dt, safe);

    const u = this.u, cat = c.cat, n = c.vac.nozzle;
    u.uTime.value = this.time;
    u.uOpacity.value = opacity;
    u.uFov.value = (this.camera.fov * Math.PI) / 180;
    u.uFish.value = this.fish;
    (u.uCamPos.value as THREE.Vector3).copy(this.camera.position);
    (u.uCamMat.value as THREE.Matrix3).setFromMatrix4(this.camera.matrixWorld);
    (u.uCat.value as THREE.Vector4).set(cat.x, cat.z, cat.heading, cat.stride);
    set(u.uGrip.value, c.vac.grip);
    set(u.uBin.value, c.vac.bin);
    set(u.uNozzle.value, n);
    set(u.uRight.value, c.vac.right);
    const mice = u.uMice.value as THREE.Vector4[], ms = u.uMiceS.value as THREE.Vector4[];
    c.mice.forEach((m, i) => {
      // sucked mice stretch along the airflow, so they face the nozzle
      const h = m.state === 'sucked' ? Math.atan2(n[0] - m.x, n[2] - m.z) : m.heading;
      mice[i].set(m.x, m.y, m.z, h);
      ms[i].set(STATE_ID[m.state], m.t, m.stretch, 1);
    });
    u.uSuck.value = c.suck;
    u.uKick.value = a.kick;
    u.uBass.value = a.bass;
    u.uHigh.value = a.high;
    u.uBuild.value = a.buildup;
    u.uDrop.value = c.dropT > 0 ? 1 : 0;
    u.uSafe.value = safe ? 1 : 0;
    (u.uFg.value as THREE.Color).copy(fg);
    (u.uAccent.value as THREE.Color).copy(accent);
    (u.uLamp.value as THREE.Vector3).set(0.6 * Math.sin(0.7 * this.time), 2.75, 0.6 * Math.cos(0.5 * this.time));
    this.project();

    // composite + particle state
    const cu = this.comp.u;
    this.cine = this.snap && this.camT <= dt * 1.5 ? CINE[this.cam] : lerp(this.cine, CINE[this.cam], clamp(dt * 3));
    cu.uCine.value = this.cine;
    cu.uCctv.value = this.cam === 'CCTV' ? 1 : 0;
    cu.uAperture.value = APERTURE[this.cam];
    cu.uFocus.value = this.tmp.set(cat.x, HEAD, cat.z).distanceTo(this.camera.position);
    if (a.dropHit) {
      this.waveT = 0;
      this.burstT = 0;
      this.tmp.set(n[0], n[1], n[2]).project(this.camera);
      (cu.uWave.value as THREE.Vector2).set(this.tmp.x * 0.5 + 0.5, this.tmp.y * 0.5 + 0.5);
    }
    if (this.waveT >= 0) this.waveT = this.waveT + dt / 0.9 > 1 ? -1 : this.waveT + dt / 0.9;
    if (this.burstT >= 0) this.burstT = this.burstT + dt > 2.5 ? -1 : this.burstT + dt;
    cu.uWaveT.value = this.waveT;
    this.pu.uBurstT.value = this.burstT;
    this.pu.uR.value = c.suckRadius() * 1.3;
    this.pu.uAspect.value = aspect;
  }

  /** bulb flicker (rate-limited blackouts, capped in safe mode) and the trip amount */
  private updateFx(a: AudioFeatures, dt: number, safe: boolean) {
    let amp = clamp(0.15 + a.high * 0.5 + a.buildup * 0.4);
    if (safe) amp = Math.min(amp, 0.3);
    this.flickerAmp = amp;
    this.dip -= dt;
    this.dipGap -= dt;
    if (this.dip <= 0 && this.dipGap <= 0 && this.r() < amp * dt * 8) {
      this.dip = 0.06 + this.r() * 0.06;
      this.dipGap = 0.125;
      // a full blackout is a full-frame flash: it has to pass the gate, otherwise it stays a dip
      this.dipDepth = !safe && amp > 0.9 && this.gate.allow(this.time, safe) ? 1 : Math.min(amp, 0.85);
    }
    this.u.uFlicker.value = this.dip > 0 ? 1 - this.dipDepth : 1;

    const bar = (4 * 60) / (a.bpm || 120);
    if (a.dropHit) this.dropBoost = 1;
    else this.dropBoost = Math.max(0, this.dropBoost - dt / (2 * bar));
    this.u.uTrip.value = clamp(0.08 + 0.12 * a.level + a.buildup * 0.6 + this.dropBoost);
  }

  /** the mouse being sucked, else the fleeing one nearest the nozzle */
  private pickPrey() {
    const c = this.choreo, n = c.vac.nozzle;
    let prey = c.mice.find((m) => m.state === 'sucked');
    if (!prey) {
      let best = Infinity;
      for (const m of c.mice) {
        const d = m.state === 'flee' ? Math.hypot(m.x - n[0], m.z - n[2]) : Infinity;
        if (d < best) {
          best = d;
          prey = m;
        }
      }
    }
    this.prey = prey;
  }

  /** where the current angle wants the camera this frame */
  private frame(a: AudioFeatures, aspect: number, dt: number): Shot {
    const c = this.choreo, cat = c.cat, n = c.vac.nozzle, s = this.shot;
    const fx = Math.sin(cat.heading), fz = Math.cos(cat.heading), rx = fz, rz = -fx;
    const t = this.time, k = ease(clamp(this.camT / this.shotLen));
    // narrow screens lose horizontal room: pull lateral offsets in
    const wide = clamp(aspect / 1.78, 0.3, 1);
    s.roll = 0;
    this.fish = 0;
    switch (this.cam) {
      case 'TRACK': {
        // side-on dolly that slowly creeps in, lead room ahead of the cat
        const d = lerp(3.4, 2.7, k), lead = 0.55 * wide;
        s.pos.set(cat.x + rx * this.side * d + fx * 0.6, 1.15, cat.z + rz * this.side * d + fz * 0.6);
        s.tgt.set(cat.x + fx * lead, 1.35, cat.z + fz * lead);
        s.fov = 36;
        break;
      }
      case 'CRANE': {
        // rises from the floor to the ceiling while swinging round
        const ang = this.ang0 + k * 0.9 * this.side;
        s.pos.set(cat.x + Math.sin(ang) * 3, lerp(0.25, 2.9, k), cat.z + Math.cos(ang) * 3);
        s.tgt.set(cat.x, lerp(1.5, 1.1, k), cat.z);
        s.fov = 45;
        break;
      }
      case 'PUSHIN': {
        // slow push from a low wide into the face
        const d = lerp(3.2, 1.0, k);
        s.pos.set(cat.x + fx * d + rx * 0.15, lerp(0.9, 1.55, k), cat.z + fz * d + rz * 0.15);
        s.tgt.set(cat.x, HEAD, cat.z);
        s.fov = lerp(30, 42, k);
        break;
      }
      case 'OTS': {
        // over the shoulder, down onto the nozzle and the fleeing mice
        const off = 0.38 * wide * this.side;
        s.pos.set(cat.x - fx * 0.75 + rx * off, 2.05, cat.z - fz * 0.75 + rz * off);
        s.tgt.set(cat.x + fx * 2, 0.1, cat.z + fz * 2);
        s.fov = 62;
        break;
      }
      case 'FACE': {
        // tight close-up, drifting round the face from under the chin
        const ang = Math.sin(t * 0.3) * 0.35 * this.side, ca = Math.cos(ang), sa = Math.sin(ang);
        const ox = fx * ca + rx * sa, oz = fz * ca + rz * sa;
        s.pos.set(cat.x + ox * 0.85, HEAD - 0.18, cat.z + oz * 0.85);
        s.tgt.set(cat.x, HEAD + 0.02, cat.z);
        s.fov = 34;
        s.roll = -0.2 * this.side + 0.04 * Math.sin(t * 1.3);
        break;
      }
      case 'PREY': {
        // the hunted mouse's eye line, looking back up at the cat
        const m = this.prey;
        const mx = m ? m.x : n[0], mz = m ? m.z : n[2];
        let dx = mx - cat.x, dz = mz - cat.z;
        const d = Math.hypot(dx, dz) || 1;
        dx /= d;
        dz /= d;
        this.preyPos.lerp(this.tmp.set(mx + dx * 0.35, 0.07, mz + dz * 0.35), this.camT < dt * 1.5 ? 1 : clamp(dt * 4));
        s.pos.copy(this.preyPos);
        s.tgt.set(cat.x, HEAD, cat.z);
        s.fov = 80;
        s.roll = 0.08 * Math.sin(t * 7) * (0.3 + a.kick);
        break;
      }
      case 'DOLLY': {
        // vertigo: the lens zooms while the camera tracks back to hold the cat's size
        const fov = 52 + 22 * Math.sin(t * 0.9) * (0.35 + 0.65 * clamp(a.buildup + this.dropBoost));
        const dist = 1.2 / Math.tan((fov * Math.PI) / 360);
        s.pos.set(cat.x + rx * dist * this.side, 1.3, cat.z + rz * dist * this.side);
        s.tgt.set(cat.x, 1.3, cat.z);
        s.fov = fov;
        break;
      }
      case 'SPIN':
        // under the bulb, so it does not blow out the middle of the frame
        s.pos.set(cat.x, 2.6, cat.z);
        s.tgt.set(cat.x, 0, cat.z);
        s.fov = 80;
        s.roll = t * 0.5 + this.dropBoost * 2;
        break;
      case 'CCTV': {
        // fixed ceiling-corner dome, a slow servo keeps the cat in view
        const p = CCTV_AT[this.corner];
        s.pos.set(p[0], p[1], p[2]);
        s.tgt.set(cat.x, 1.2, cat.z);
        s.fov = 100;
        this.fish = 0.8 / Math.max(aspect, 1);
        break;
      }
    }
    if (this.cam === 'PREY' || this.cam === 'FACE') { // handheld kick shake
      const kk = a.kick * 0.02;
      s.pos.x += Math.sin(t * 37) * kk;
      s.pos.y += Math.sin(t * 41 + 1) * kk;
    }
    const lim = ROOM.half - 0.3;
    s.pos.set(clamp(s.pos.x, -lim, lim), clamp(s.pos.y, 0.06, ROOM.ceiling - 0.2), clamp(s.pos.z, -lim, lim));
    return s;
  }

  private updateCamera(a: AudioFeatures, aspect: number, dt: number) {
    const s = this.frame(a, aspect, dt), cur = this.cur;
    if (this.snap && this.camT <= dt * 1.5) {
      cur.pos.copy(s.pos);
      cur.tgt.copy(s.tgt);
      cur.fov = s.fov;
      cur.roll = s.roll;
    } else {
      const f = clamp(1 - Math.exp(-dt * FOLLOW[this.cam]));
      cur.pos.lerp(s.pos, this.cam === 'CCTV' ? 1 : f); // the dome itself does not move, only its aim
      cur.tgt.lerp(s.tgt, f);
      cur.fov = lerp(cur.fov, s.fov, f);
      cur.roll = this.cam === 'SPIN' ? s.roll : lerp(cur.roll, s.roll, f);
    }
    const cam = this.camera;
    cam.position.copy(cur.pos);
    // straight down needs a horizontal up vector
    if (this.cam === 'SPIN') cam.up.set(0, 0, 1);
    else cam.up.set(0, 1, 0);
    cam.lookAt(cur.tgt);
    cam.rotateZ(cur.roll);
    cam.fov = cur.fov;
    cam.aspect = aspect;
    cam.updateProjectionMatrix();
    cam.updateMatrixWorld();
  }

  private project() {
    const c = this.choreo, prey = this.prey, cam = this.camera;
    this.screen.cat.set(c.cat.x, HEAD, c.cat.z);
    if (prey) this.screen.prey.set(prey.x, prey.y + 0.05, prey.z);
    else this.screen.prey.set(0, -100, 0);
    for (const out of [this.screen.cat, this.screen.prey]) {
      if (this.fish > 0) {
        // same equidistant mapping as the shader
        out.applyMatrix4(cam.matrixWorldInverse);
        const len = out.length() || 1, th = Math.acos(clamp(-out.z / len, -1, 1)), xy = Math.hypot(out.x, out.y) || 1;
        const r = th / this.fish;
        out.set(((out.x / xy) * r) / cam.aspect * 0.5 + 0.5, (out.y / xy) * r * 0.5 + 0.5, th > 1.55 ? 2 : 0.5);
      } else {
        out.project(cam);
        out.set(out.x * 0.5 + 0.5, out.y * 0.5 + 0.5, out.z > 1 ? 2 : out.z);
      }
    }
  }

  /** security-camera burn-in: camera id, timestamp, blinking REC */
  private updateStamp() {
    if (typeof document === 'undefined') return;
    if (!this.stamp) {
      const canvas = document.createElement('canvas');
      canvas.width = 1024;
      canvas.height = 128;
      const tex = new THREE.CanvasTexture(canvas);
      tex.minFilter = THREE.LinearFilter;
      tex.generateMipmaps = false;
      this.stamp = { canvas, tex, key: '' };
      this.comp.u.tStamp.value = tex;
      this.comp.u.uHasStamp.value = 1;
    }
    const d = new Date(), p2 = (x: number) => String(x).padStart(2, '0');
    const stamp = `${d.getFullYear()}-${p2(d.getMonth() + 1)}-${p2(d.getDate())}  ${p2(d.getHours())}:${p2(d.getMinutes())}:${p2(d.getSeconds())}`;
    const rec = Math.floor(this.time * 2) % 2 === 0;
    const key = `${this.corner}|${stamp}|${rec}`;
    if (key === this.stamp.key) return;
    this.stamp.key = key;
    const g = this.stamp.canvas.getContext('2d')!;
    g.clearRect(0, 0, 1024, 128);
    g.font = '600 44px "JetBrains Mono", Menlo, monospace';
    g.textBaseline = 'middle';
    g.fillStyle = 'rgba(0,0,0,0.45)';
    g.fillRect(0, 8, 1024, 112);
    g.fillStyle = '#e8ffe8';
    g.fillText(`CAM 0${this.corner + 1}  UTILITY RM`, 70, 40);
    g.fillText(stamp, 70, 92);
    if (rec) {
      g.fillStyle = '#ff3030';
      g.beginPath();
      g.arc(34, 40, 14, 0, Math.PI * 2);
      g.fill();
    }
    g.fillStyle = '#e8ffe8';
    g.fillText('REC', 820, 40);
    this.stamp.tex.needsUpdate = true;
  }

  /** raymarch + particles into reduced-resolution targets, then composite over `target` */
  render(r: THREE.WebGLRenderer, target: THREE.WebGLRenderTarget, w: number, h: number) {
    const rw = Math.max(2, Math.round(w * this.scale)), rh = Math.max(2, Math.round(h * this.scale));
    const resized = this.rt.width !== rw || this.rt.height !== rh;
    if (resized) {
      this.rt.setSize(rw, rh);
      this.rtPart.setSize(rw, rh);
    }
    (this.u.uRes.value as THREE.Vector2).set(rw, rh);
    const cctv = this.cam === 'CCTV';
    if (cctv) this.updateStamp();
    // the security camera records at a low frame rate: hold the frame, keep the noise moving
    const hold = cctv && !resized && this.camT > 0.1 && this.time - this.lastMarch < 1 / CCTV_FPS;
    if (!hold) {
      this.lastMarch = this.time;
      this.march.render(r, this.rt);
      this.pu.uPx.value = rh / 2;
      const alpha = r.getClearAlpha();
      r.setRenderTarget(this.rtPart);
      r.setClearColor(0x000000, 0);
      r.clear(true, false, false);
      r.render(this.partScene, this.camera);
      r.setClearColor(0x000000, alpha);
    }
    this.comp.render(r, target, 0, false);
  }

  dispose() {
    this.march.dispose();
    this.comp.dispose();
    this.rt.dispose();
    this.rtPart.dispose();
    this.parts.geometry.dispose();
    (this.parts.material as THREE.Material).dispose();
    this.stamp?.tex.dispose();
  }
}
