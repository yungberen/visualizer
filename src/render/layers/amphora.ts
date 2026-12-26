import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { KINDS, LIMBS, person } from '../../amphora/figures';
import { smash } from '../../amphora/sherds';
import type { AudioFeatures } from '../../audio/audioEngine';
import { clamp, lerp, rng, smoothstep } from '../../util/math';
import { Pass, makeRT } from '../pass';
import { HALL_FRAG, STONE_FRAG, STONE_VERT, VASE_FRAG, VASE_VERT } from './amphoraShaders';
import { PRINT_COMP } from './popup';

export const AMPHORA_CAMS = ['HALL', 'FRIEZE', 'SHERDS', 'GOLD'] as const;
export type AmphoraCam = (typeof AMPHORA_CAMS)[number];
const BANDS = 24, TEX = LIMBS * 2 + 2, V = THREE.Vector3, Q = THREE.Quaternion;

/** AMPHORA: a painted vase whose people dance; the drop breaks it, and the quiet part mends it with gold. */
export class Amphora {
  cam: AmphoraCam = 'HALL';
  /** 0 whole, 1 all pieces in the air */
  apart = 0;
  gold = 0;

  private time = 0;
  private beats = 0;
  private bars = 0;
  private camT = 0;
  private dropBeats = -1;
  private turn = 0;
  private orbit = 0;
  private peak = 0.3;
  private bands = new Float32Array(BANDS);
  private wave = new Float32Array(64);
  private folk = new THREE.DataTexture(new Float32Array(TEX * KINDS.length * 4), TEX, KINDS.length, THREE.RGBAFormat, THREE.FloatType);
  private bits: { mid: THREE.Vector3; out: THREE.Vector3; axis: THREE.Vector3; speed: number; band: number }[] = [];
  private u: Record<string, THREE.IUniform>;
  private scene = new THREE.Scene();
  private camera = new THREE.PerspectiveCamera(32, 1, 0.1, 200);
  private ears: THREE.Mesh[] = [];
  private rt = makeRT(2, 2, { samples: 4, depth: true, type: THREE.UnsignedByteType });
  private hall: Pass;
  private comp = new Pass(PRINT_COMP, { tMap: { value: this.rt.texture }, uFade: { value: 1 } }, { blending: THREE.AdditiveBlending, transparent: true });

  constructor() {
    const n = (value: unknown) => ({ value }), s = smash(), R = rng(4), g = new THREE.InstancedBufferGeometry(), set = (k: string, v: number[], w: number) => g.setAttribute(k, new THREE.Float32BufferAttribute(v, w));
    set('aQ', s.pos, 4);
    set('position', s.pos.flatMap((_, i) => (i % 4 === 0 ? [s.pos[i], s.pos[i + 2], 0] : [])), 3);
    set('aN', s.nor, 2);
    set('aOwn', s.own, 3);
    s.rival.forEach((r, i) => set(`aR${i}`, r, 4));
    g.setIndex(s.index);
    // the same skin six times, one below the other: that is how thick the clay is
    g.instanceCount = 6;
    for (const m of s.middle) {
      const mid = new V(...(m as [number, number, number])), flat = new V(mid.x, 0, mid.z);
      if (flat.lengthSq() < 0.05) flat.set(R() - 0.5, 0, R() - 0.5);
      flat.normalize();
      this.bits.push({ mid, out: flat.multiplyScalar(2.2 + 4.2 * R()).setY((mid.y - 5) * 0.55 + (R() - 0.5) * 2), axis: new V(R() - 0.5, R() - 0.5, R() - 0.5).normalize(), speed: 0.4 + 1.1 * R(), band: Math.floor(R() * BANDS) });
    }
    this.u = {
      tFolk: n(this.folk), uBeat: n(0), uKick: n(0), uTime: n(0), uTurn: n(0), uNight: n(0), uGlow: n(0), uGold: n(0), uCrack: n(0), uOpen: n(0), uAspect: n(1), uFade: n(1), uBands: n(this.bands), uWave: n(this.wave),
      uRot: n(this.bits.map(() => new THREE.Vector4(0, 0, 0, 1))), uOff: n(this.bits.map(() => new V())), uMid: n(this.bits.map((b) => b.mid)),
    };
    const add = (geo: THREE.BufferGeometry, vertexShader: string, fragmentShader: string) => {
      const m = new THREE.Mesh(geo, new THREE.ShaderMaterial({ vertexShader, fragmentShader, uniforms: this.u, side: THREE.DoubleSide }));
      m.frustumCulled = false;
      this.scene.add(m);
      return m;
    };
    add(g, VASE_VERT, VASE_FRAG);
    for (const k of [1, -1]) {
      const curve = new THREE.CatmullRomCurve3([[1.12, 8.95], [1.7, 9.15], [2.25, 8.8], [2.45, 8.1], [2.35, 7.4], [2.02, 7.0]].map(([x, y]) => new V((x - 1.9) * k, y - 8, 0)));
      this.ears.push(add(tint(new THREE.TubeGeometry(curve, 40, 0.2, 12).scale(1, 1, 1.5), '#26201f'), STONE_VERT, STONE_FRAG));
    }
    const shaft = new THREE.CylinderGeometry(2.15, 2.35, 12, 160, 1, true), p = shaft.getAttribute('position');
    for (let i = 0; i < p.count; i++) {
      const w = Math.atan2(p.getZ(i), p.getX(i)), k = 1 - 0.055 * Math.abs(Math.sin(w * 10)) ** 0.6;
      p.setXYZ(i, p.getX(i) * k, p.getY(i), p.getZ(i) * k);
    }
    shaft.computeVertexNormals();
    add(mergeGeometries([
      tint(shaft.translate(0, -7.6, 0), '#a39c90'),
      tint(new THREE.CylinderGeometry(3.05, 2.2, 0.85, 64).translate(0, -1.17, 0), '#a39c90'),
      tint(new THREE.BoxGeometry(6.3, 0.75, 6.3).translate(0, -0.38, 0), '#a8a196'),
    ]), STONE_VERT, STONE_FRAG);
    this.hall = new Pass(HALL_FRAG, this.u);
  }

  update(a: AudioFeatures, dt: number, aspect: number, _fg: THREE.Color, _accent: THREE.Color, _accent2: THREE.Color, opacity: number, safe: boolean) {
    dt = Math.min(dt, 0.05);
    const ease = (from: number, to: number, tau: number) => lerp(from, to, 1 - Math.exp(-dt / tau)), beat = (dt * clamp(a.bpm || 120, 60, 200)) / 60, build = a.state === 'build' ? a.buildup : 0, drop = a.state === 'drop', rest = a.state === 'breakdown', kick = a.kick * (safe ? 0.7 : 1), u = this.u;
    this.time += dt;
    this.camT += dt;
    this.beats += beat;
    this.peak = Math.max(this.peak * Math.exp(-dt / 6), 0.25);
    for (let i = 0; i < BANDS; i++) {
      const s = a.spectrum[Math.floor(100 * (i / BANDS) ** 1.5)];
      this.peak = Math.max(this.peak, s);
      const v = smoothstep(0.2, 1, s / this.peak);
      this.bands[i] = ease(this.bands[i], v, v > this.bands[i] ? 0.03 : 0.18);
    }
    for (let i = 0; i < 64; i++) this.wave[i] = clamp(a.waveL[i * 8], -1, 1);
    if (a.dropHit || (drop && this.dropBeats < 0)) this.dropBeats = 0;
    else if (drop) this.dropBeats += beat;
    else this.dropBeats = -1;

    // it breaks on the first beat, and every 8 beats it is whole again for a moment
    const t = this.dropBeats % 8, open = drop ? (1 - Math.exp(-t * 2.6)) * (1 - smoothstep(6.6, 7.85, t)) : 0;
    this.apart = drop ? open : Math.max(0, this.apart - dt * 0.9);
    this.gold = drop ? Math.max(0, this.gold - dt * 3) : ease(this.gold, rest ? 1 : this.gold > 0.5 ? 0.62 : this.gold, rest ? 1.4 : 2);
    this.turn += dt * (0.22 + 0.25 * a.level + 5.5 * build ** 3 + (rest ? -0.1 : 0));
    this.orbit += dt * (0.35 + 0.5 * a.bass) * (drop ? 1 : 0);
    this.pieces(build, kick);

    u.uTime.value = this.time;
    u.uBeat.value = this.beats;
    u.uKick.value = kick;
    u.uTurn.value = this.turn + this.orbit;
    u.uNight.value = ease(u.uNight.value, rest ? 1 : 0, 0.6);
    u.uGlow.value = ease(u.uGlow.value, rest ? 0.35 + 0.8 * a.bass + 0.4 * kick : 0, 0.08);
    u.uGold.value = this.gold;
    u.uCrack.value = drop ? 1 - this.apart : build;
    u.uOpen.value = drop ? clamp(u.uOpen.value + dt * 1.7) : ease(u.uOpen.value, 0, 0.25);
    u.uAspect.value = aspect;
    this.comp.u.uFade.value = opacity;
    this.paint(kick, a.snare);

    if (a.barHit) this.bars++;
    if (drop) this.setCam('SHERDS');
    else if (rest) this.setCam('GOLD');
    else if (build) this.setCam('HALL');
    else if (this.cam === 'SHERDS' || this.cam === 'GOLD') this.setCam('HALL');
    else if (this.bars >= 4 && this.camT > 7) this.setCam(this.cam === 'HALL' ? 'FRIEZE' : 'HALL');
    this.aim(aspect, build);
  }
  private setCam(c: AmphoraCam) {
    if (this.cam === c) return;
    this.cam = c;
    this.camT = 0;
    this.bars = 0;
  }

  private pieces(build: number, kick: number) {
    const q = new Q(), off = this.u.uOff.value as THREE.Vector3[], rot = this.u.uRot.value as THREE.Vector4[], x = this.apart, up = new V(0, 1, 0);
    this.bits.forEach((b, i) => {
      const w = this.orbit * (b.speed - 0.8) * x, float = 0.35 * Math.sin(this.time * b.speed * 1.4 + i), hit = 1 + 0.4 * this.bands[b.band];
      // where it flies to, seen from the middle of the vase
      off[i].copy(b.out).multiplyScalar(x * hit).add(new V(b.mid.x, 0, b.mid.z).applyAxisAngle(up, w)).sub(new V(b.mid.x, 0, b.mid.z));
      off[i].y += float * x + (1 - x) * 0;
      const shake = build > 0.5 ? (build - 0.5) * 0.09 * Math.sin(this.time * 60 + i * 3) : 0;
      off[i].addScaledVector(b.out, shake * 0.25 + (build * 0.012 + 0.006 * kick * build));
      q.setFromAxisAngle(b.axis, x * (Math.sin(this.time * b.speed + i) * 0.9 + 0.5) + shake * 0.12);
      rot[i].set(q.x, q.y, q.z, q.w);
    });
    const c = this.u.uTurn.value as number;
    this.ears.forEach((m, i) => {
      const k = i ? -1 : 1;
      m.position.set(k * (1.9 + 3.6 * x), 8 + 1.3 * x * Math.sin(this.time + i), 0).applyAxisAngle(up, c);
      m.rotation.set(x * 1.2 * Math.sin(this.time * 0.8 + i), c, x * 1.5 * Math.sin(this.time * 0.7 + i * 2), 'YXZ');
    });
  }

  private paint(kick: number, snare: number) {
    const d = this.folk.image.data as unknown as Float32Array;
    d.fill(0);
    KINDS.forEach((k, row) => {
      const p = person(k, this.beats + row * 0.02, kick, snare), at = (x: number, v: number[]) => d.set(v, (row * TEX + x) * 4);
      p.limbs.forEach((l, i) => {
        at(i * 2, l.slice(0, 4));
        at(i * 2 + 1, l.slice(4));
      });
      at(LIMBS * 2, [...p.head, ...p.chest]);
      at(LIMBS * 2 + 1, [...p.hand, p.limbs[2][0], p.limbs[2][1]]);
    });
    this.folk.needsUpdate = true;
  }

  private aim(aspect: number, build: number) {
    const c = this.camera, t = this.camT, look = new V(0, 4.6, 0), p = c.position;
    let fov = 32;
    if (this.cam === 'FRIEZE') {
      p.set(1.2 * Math.sin(t * 0.2), 5.4 - 0.05 * t, 10.6);
      look.set(0, 4.75, 0);
      fov = 34;
    } else if (this.cam === 'SHERDS') {
      const w = 0.6 * Math.sin(t * 0.23), far = 17 + 2.5 * Math.cos(t * 0.31);
      p.set(Math.sin(w) * far, 5 + 2.2 * Math.sin(t * 0.37), Math.cos(w) * far);
      look.set(0, 5, 0);
      fov = 44;
    } else if (this.cam === 'GOLD') {
      const k = smoothstep(0, 16, t);
      p.set(lerp(2.5, -3, k), lerp(8.4, 4.6, k), lerp(9.5, 15, k));
      look.set(0, lerp(6.4, 4.9, k), 0);
      fov = 36;
    } else p.set(1.5 * Math.sin(this.time * 0.13), 5.6, 22.5 - 6 * build);
    c.fov = Math.min(85, (Math.atan(Math.tan((fov * Math.PI) / 360) * Math.max(1, 1 / aspect)) * 360) / Math.PI);
    c.aspect = aspect;
    c.updateProjectionMatrix();
    c.lookAt(look);
    c.updateMatrixWorld();
  }

  render(r: THREE.WebGLRenderer, target: THREE.WebGLRenderTarget) {
    if (this.rt.width !== target.width || this.rt.height !== target.height) this.rt.setSize(target.width, target.height);
    r.setRenderTarget(this.rt);
    r.clear();
    this.hall.render(r, this.rt, 0, false);
    r.autoClear = false;
    r.render(this.scene, this.camera);
    this.comp.render(r, target, 0, false);
  }

  dispose() {
    for (const o of [this.rt, this.comp, this.hall, this.folk]) o.dispose();
    this.scene.traverse((o) => {
      if (!(o instanceof THREE.Mesh)) return;
      o.geometry.dispose();
      (o.material as THREE.Material).dispose();
    });
  }
}

function tint(g: THREE.BufferGeometry, color: string) {
  const x = g.index ? g.toNonIndexed() : g, c = new THREE.Color(color).toArray();
  x.deleteAttribute('uv');
  x.setAttribute('aTint', new THREE.Float32BufferAttribute(Array.from({ length: x.getAttribute('position').count }, () => c).flat(), 3));
  return x;
}
