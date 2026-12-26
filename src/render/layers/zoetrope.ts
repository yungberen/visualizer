import * as THREE from 'three';
import type { AudioFeatures } from '../../audio/audioEngine';
import { clamp, lerp, smoothstep } from '../../util/math';
import { FLASHES, STOREY, sculpt, type Tier } from '../../zoetrope/sculpture';
import { Pass, Swap, makeRT } from '../pass';
import { CHOIR_COMP } from './choirShaders';

export const ZOETROPE_CAMS = ['WHOLE', 'HORSES', 'SHADOW', 'HANDS', 'FISH', 'BLOOM', 'TOWER'] as const;
export type ZoetropeCam = (typeof ZOETROPE_CAMS)[number];
const STOREYS = 3;

const PERSIST = /* glsl */ `
varying vec2 vUv; uniform sampler2D tNow, tOld; uniform float uKeep;
void main(){ gl_FragColor = vec4(mix(texture(tNow, vUv).rgb, texture(tOld, vUv).rgb, uKeep), 1.0); }`;

/**
 * ZOETROPE: nothing in this sculpture moves except that it spins. A strobe locked to the beat makes it live:
 * at each flash every figure stands where its neighbour stood, one pose further.
 */
export class Zoetrope {
  cam: ZoetropeCam = 'WHOLE';
  /** 1 = strobe locked (figures live), 0 = steady light (the eye sees the smear or the bare turntable) */
  lock = 1;
  /** speed of the motor, 1 = one slot per flash */
  motor = 1;
  readonly scene = new THREE.Scene();
  readonly camera = new THREE.PerspectiveCamera(35, 16 / 9, 0.1, 120);

  private work: ReturnType<typeof sculpt> | null = sculpt();
  private tiers: { t: Tier; mesh: THREE.InstancedMesh[]; lift: number }[] = [];
  private beat = 0;
  private flash = 0;
  /** turn of the motor in slots */
  private turn = 0;
  private stack = 0;
  private boom = 0;
  private time = 0;
  private camT = 0;
  private bars = 0;
  private side = 1;
  private cut = true;
  private clay = new THREE.MeshStandardMaterial({ roughness: 0.42, metalness: 0 });
  private ink = new THREE.MeshStandardMaterial({ roughness: 0.3, metalness: 0.1, side: THREE.DoubleSide });
  private key = new THREE.SpotLight(0xffffff, 1, 0, 0.5, 0.25, 0);
  private rim = new THREE.DirectionalLight(0xffffff, 1);
  private rim2 = new THREE.DirectionalLight(0xffffff, 1);
  private fill = new THREE.HemisphereLight(0xffffff, 0x000000, 0.2);
  /** a round wall far behind: the running figures throw a shadow play on it */
  private wall = new THREE.Mesh(new THREE.CylinderGeometry(24, 24, 120, 96, 1, true), new THREE.MeshLambertMaterial({ side: THREE.BackSide }));
  private rt = makeRT(2, 2, { depth: true, samples: 4 });
  private film = new Swap(2, 2);
  private persist = new Pass(PERSIST, { tNow: { value: this.rt.texture }, tOld: { value: null }, uKeep: { value: 0 } });
  private comp = new Pass(CHOIR_COMP, { tMap: { value: null } }, { blending: THREE.AdditiveBlending, transparent: true });

  constructor() {
    this.key.castShadow = true;
    this.key.shadow.mapSize.set(2048, 2048);
    this.key.shadow.camera.near = 6;
    this.key.shadow.camera.far = 60;
    this.key.shadow.bias = -0.0006;
    this.key.shadow.normalBias = 0.03;
    this.wall.receiveShadow = true;
    this.scene.add(this.wall, this.key, this.key.target, this.rim, this.rim.target, this.rim2, this.rim2.target, this.fill);
  }

  /** model one more figure; call every frame until it returns true */
  warm(): boolean {
    if (!this.work) return true;
    const r = this.work.next();
    if (!r.done) return false;
    this.work = null;
    this.tiers = r.value.map((t) => {
      const mesh = [t.clay, t.ink].map((g, i) => {
        const m = new THREE.InstancedMesh(g, i ? this.ink : this.clay, STOREYS);
        m.castShadow = m.receiveShadow = true;
        m.frustumCulled = false;
        this.scene.add(m);
        return m;
      });
      return { t, mesh, lift: 0 };
    });
    return true;
  }

  update(a: AudioFeatures, dt: number, aspect: number, fg: THREE.Color, accent: THREE.Color, accent2: THREE.Color, opacity: number, safe: boolean) {
    dt = Math.min(dt, 0.05);
    this.time += dt;
    this.camT += dt;
    const ease = (from: number, to: number, tau: number) => lerp(from, to, 1 - Math.exp(-dt / tau));
    const before = this.beat;
    this.beat += (dt * a.bpm) / 60;
    const err = a.beatPhase - (this.beat % 1);
    this.beat += (err - Math.round(err)) * Math.min(1, dt * 4);
    this.direct(a);

    // build-up: the strobe loses the motor; breakdown: steady light and the motor runs down
    const build = a.state === 'build' ? smoothstep(0.15, 0.85, a.buildup) : 0, rest = a.state === 'breakdown';
    if (a.dropHit) this.lock = this.motor = 1;
    else {
      this.lock = ease(this.lock, rest ? 0 : 1 - build, rest ? 0.25 : 0.3);
      this.motor = ease(this.motor, rest ? 0.018 : 1 + build * 0.9, rest ? 0.9 : 0.5);
    }
    this.turn += (this.beat - before) * FLASHES * this.motor;
    this.flash = Math.floor(this.beat * FLASHES);

    this.stack = ease(this.stack, a.state === 'drop' ? 1 : 0, a.state === 'drop' ? 0.35 : 1.2);
    this.boom = a.dropHit ? 1 : ease(this.boom, 0, 0.4);
    this.pose(a, dt);

    const kick = a.kick * (safe ? 0.35 : 1);
    this.clay.color.copy(fg).lerp(new THREE.Color(0.95, 0.93, 0.9), 0.5).multiplyScalar(0.95);
    this.wall.material.color.copy(accent).lerp(fg, 0.12).multiplyScalar(this.cam === 'SHADOW' ? 0.6 : 0.3);
    this.ink.color.copy(accent);
    this.ink.emissive.copy(accent).multiplyScalar(0.12 + kick * 0.25);
    this.key.color.copy(fg).lerp(new THREE.Color(1, 0.97, 0.92), 0.5);
    this.key.intensity = opacity * (4.4 + kick * 1.1 + this.boom * (safe ? 0.4 : 1.6)) * lerp(0.62, 1, this.lock) * (this.cam === 'BLOOM' ? 0.55 : 1);
    this.rim.color.copy(accent);
    this.rim.intensity = opacity * (2.2 + a.bass * 1.8);
    this.rim2.color.copy(accent2);
    this.rim2.intensity = opacity * (0.7 + a.snare * 1.2);
    this.fill.color.copy(accent).lerp(fg, 0.6);
    this.fill.intensity = opacity * 0.5;
    // steady light: the eye integrates; strobe: each flash is one clean picture with a trace of the last
    this.persist.u.uKeep.value = this.cut ? 0 : lerp(clamp(0.9 * Math.min(1, this.motor * 3)), 0.12, smoothstep(0.35, 0.95, this.lock));
    this.cut = false;
    this.place(aspect);
  }

  /** turn of a tier in radians */
  private angle(slot: number) {
    // locked: whole slots only, plus a slow drift so the ring wanders; loose: wherever the motor is
    const drift = this.beat * 0.035;
    if (this.lock > 0.9) return (this.flash % 1e6) * slot + drift;
    const loose = this.turn + (this.motor > 0.2 ? Math.random() * this.motor * 1.2 : 0);
    // half-lost lock: flashes still catch it, each a little further off
    if (this.lock > 0.35) return (this.flash + (Math.random() - 0.5) * (1 - this.lock) * 1.6 + this.flash * (1 - this.lock) * 0.12) * slot + drift;
    return loose * Math.min(slot, 0.3) + drift;
  }

  private pose(a: AudioFeatures, dt: number) {
    const m = new THREE.Matrix4(), s = new THREE.Vector3(), q = new THREE.Quaternion(), up = new THREE.Vector3(0, 1, 0), p = new THREE.Vector3();
    const bands = [a.bass, a.mid, a.mid * 0.5 + a.high * 0.5, a.high, a.level];
    this.tiers.forEach((o, i) => {
      o.lift = lerp(o.lift, bands[i], 1 - Math.exp(-dt / 0.08));
      const base = this.angle(o.t.slot), wide = 1 + o.lift * 0.05 + this.boom * 0.12;
      for (let k = 0; k < STOREYS; k++) {
        const storey = k === 0 ? 0 : k === 1 ? 1 : -1;
        const grow = storey ? smoothstep(0, 1, this.stack) : 1;
        // tiers bounce on their own band; the first rests on the turntable
        p.set(0, storey * STOREY + o.t.y + (i ? o.lift * 0.22 + this.boom * 0.5 * i : 0) + (storey ? storey * (1 - grow) * 14 : 0), 0);
        s.set(wide, 1 + o.lift * (i ? 0.16 : 0.1), wide).multiplyScalar(storey && grow < 0.02 ? 0 : 1);
        m.compose(p, q.setFromAxisAngle(up, base + storey * 0.26), s);
        for (const x of o.mesh) x.setMatrixAt(k, m);
      }
      for (const x of o.mesh) {
        x.count = this.stack > 0.02 ? STOREYS : 1;
        x.instanceMatrix.needsUpdate = true;
      }
    });
  }

  private direct(a: AudioFeatures) {
    if (a.barHit) this.bars++;
    if (a.dropHit) this.setCam('TOWER');
    else if (a.state === 'build' || a.state === 'breakdown') {
      if (this.cam === 'TOWER') this.setCam('WHOLE');
    } else if (this.bars >= (this.cam === 'TOWER' ? 6 : 4) && this.camT > 5) {
      const n = a.state === 'drop' ? ZOETROPE_CAMS.length : ZOETROPE_CAMS.length - 1;
      this.setCam(ZOETROPE_CAMS[(ZOETROPE_CAMS.indexOf(this.cam) + 1) % n]);
    }
  }

  private setCam(c: ZoetropeCam) {
    this.cam = c;
    this.camT = 0;
    this.cut = true;
    this.bars = 0;
    this.side = -this.side;
  }

  private place(aspect: number) {
    const c = this.camera, t = this.camT, s = this.side, look = new THREE.Vector3();
    const orbit = (an: number, r: number, y: number) => c.position.set(Math.sin(an) * r, y, Math.cos(an) * r);
    if (this.cam === 'WHOLE') {
      c.fov = 34;
      orbit(s * (0.5 - t * 0.03), 19.5 - t * 0.25, 7.5 - t * 0.1);
      look.set(0, 3.9, 0);
    } else if (this.cam === 'HORSES') {
      c.fov = 38;
      orbit(s * (0.12 + t * 0.03), 8.6 - t * 0.08, 1.5);
      look.set(s * -0.8, 1.0, 2.2);
    } else if (this.cam === 'HANDS') {
      c.fov = 34;
      orbit(s * (0.6 - t * 0.05), 7.6 - t * 0.05, 6.6);
      look.set(0, 5.15, 0.6);
    } else if (this.cam === 'SHADOW') {
      // from inside the shade, out to the wall: the whole sculpture dances there, three storeys tall
      c.fov = 50;
      orbit(s * (0.3 - t * 0.05), 5.6, 3);
      look.set(0, 4.6, 0);
    } else if (this.cam === 'FISH') {
      c.fov = 36;
      orbit(s * (0.2 + t * 0.03), 8.2 - t * 0.06, 3.9);
      look.set(0, 2.95, 1.6);
    } else if (this.cam === 'BLOOM') {
      c.fov = 34;
      orbit(s * t * 0.06, 2.6 - t * 0.12, 13.4 - t * 0.12);
      look.set(0, 7.4, 0);
    } else {
      // the crane climbs through the storeys that just appeared
      c.fov = 46;
      orbit(s * (0.9 + t * 0.1), 13.5, -3 + t * 1.5);
      look.set(0, 2.5 + t * 1.15, 0);
    }
    c.aspect = aspect;
    c.updateProjectionMatrix();
    if (this.cam === 'SHADOW') c.lookAt(c.position.x * 4, look.y, c.position.z * 4);
    else c.lookAt(look);
    c.updateMatrixWorld();
    // the lamp walks with the camera, off to one side and low enough to reach under the discs
    const shadow = this.cam === 'SHADOW', an = Math.atan2(c.position.x, c.position.z) + (shadow ? Math.PI : -s * 0.75), low = shadow ? -1.2 : this.cam === 'WHOLE' || this.cam === 'BLOOM' ? 11 : 4.5;
    this.key.position.set(Math.sin(an) * 17, look.y + low, Math.cos(an) * 17);
    this.key.target.position.copy(look).setZ(0).setX(0);
    this.rim.position.set(Math.sin(an + 3.6) * 9, look.y + 1.2, Math.cos(an + 3.6) * 9);
    this.rim2.position.set(Math.sin(an + 2.2) * 9, look.y + 0.4, Math.cos(an + 2.2) * 9);
    for (const l of [this.rim, this.rim2]) l.target.position.set(0, look.y, 0);
  }

  render(r: THREE.WebGLRenderer, target: THREE.WebGLRenderTarget) {
    const { width: w, height: h } = target;
    if (this.rt.width !== w || this.rt.height !== h) for (const t of [this.rt, this.film.a, this.film.b]) t.setSize(w, h);
    const was = r.shadowMap.enabled, type = r.shadowMap.type;
    r.shadowMap.enabled = true;
    r.shadowMap.type = THREE.PCFShadowMap;
    r.setRenderTarget(this.rt);
    r.clear();
    r.render(this.scene, this.camera);
    r.shadowMap.enabled = was;
    r.shadowMap.type = type;
    this.persist.u.tOld.value = this.film.read.texture;
    this.persist.render(r, this.film.write);
    this.film.swap();
    this.comp.u.tMap.value = this.film.read.texture;
    this.comp.render(r, target, 0, false);
  }

  dispose() {
    for (const o of this.tiers) for (const m of o.mesh) {
      m.geometry.dispose();
      m.dispose();
    }
    this.wall.geometry.dispose();
    this.wall.material.dispose();
    this.clay.dispose();
    this.ink.dispose();
    this.key.dispose();
    this.rt.dispose();
    this.film.dispose();
    this.persist.dispose();
    this.comp.dispose();
  }
}
