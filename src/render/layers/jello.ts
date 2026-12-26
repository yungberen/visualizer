import * as THREE from 'three';
import type { AudioFeatures } from '../../audio/audioEngine';
import { TIERS, Tower } from '../../jello/sim';
import { clamp, lerp } from '../../util/math';
import { Pass, makeRT } from '../pass';
import { JELLO_FRAG } from './jelloShaders';
import { PRINT_COMP } from './popup';
import { ResScaler } from './resScaler';

export const JELLO_CAMS = ['HERO', 'FISH', 'LOW', 'INSIDE', 'ABOVE', 'CHERRY'] as const;
export type JelloCam = (typeof JELLO_CAMS)[number];

/** JELLO: a tower of jelly on a cake stand. Kicks squeeze it, snares slap it, the drop makes it jump apart. */
export class Jello {
  cam: JelloCam = 'HERO';
  night = 0;
  readonly tower = new Tower();
  readonly res = new ResScaler(0.7);

  private time = 0;
  private swim = 0;
  private camT = 0;
  private bars = 0;
  private side = 1;
  private slapSide = 1;
  private high = 0;
  /** seconds since the fish left the jelly */
  private out = 99;
  private camera = new THREE.PerspectiveCamera(30, 1, 0.1, 50);
  private look = new THREE.Vector3(0, 2, 0);
  private rt = makeRT(2, 2);
  private pass: Pass;
  private comp = new Pass(PRINT_COMP, { tMap: { value: this.rt.texture }, uFade: { value: 1 } }, { blending: THREE.AdditiveBlending, transparent: true });

  constructor() {
    const f = (v = 0) => ({ value: v }), v3 = () => ({ value: new THREE.Vector3() }), v4s = () => ({ value: TIERS.map(() => new THREE.Vector4()) });
    this.pass = new Pass(JELLO_FRAG, {
      uCamPos: v3(), uCamX: v3(), uCamY: v3(), uCamZ: v3(), uSun: { value: new THREE.Vector3(-0.55, 0.62, 0.56).normalize() }, uInks: { value: Array.from({ length: 5 }, () => new THREE.Color()) },
      uTan: f(), uAspect: f(), uTime: f(), uKick: f(), uHigh: f(), uNight: f(), uSwim: f(), uTop: f(), uInside: f(),
      uFoot: v4s(), uHead: v4s(), uWide: { value: TIERS.map(() => new THREE.Vector2()) }, uLeap: v3(), uCherry: { value: new THREE.Vector4() },
    });
  }

  update(a: AudioFeatures, dt: number, aspect: number, fg: THREE.Color, accent: THREE.Color, accent2: THREE.Color, opacity: number, safe: boolean) {
    dt = Math.min(dt, 0.05);
    this.time += dt;
    this.camT += dt;
    this.swim += dt * (0.35 + a.mid * 0.9);
    const ease = (from: number, to: number, tau: number) => lerp(from, to, 1 - Math.exp(-dt / tau));
    const night = a.state === 'breakdown', build = a.state === 'build', soft = night ? 0.35 : 1;
    this.out += dt;
    if (a.dropHit) {
      this.tower.jump();
      this.out = 0;
    } else {
      if (a.kickHit) this.tower.kick((0.75 + a.bass * 0.6) * soft * (build ? 0.45 : 1));
      if (a.snareHit) {
        this.slapSide = -this.slapSide;
        this.tower.slap(this.slapSide * 1.5 * soft, 0.5 * soft, this.slapSide * 2.4 * soft);
      }
      // in a drop it cannot keep still: a small hop every bar
      if (a.barHit && a.state === 'drop' && !this.tower.flying) this.tower.jump(3.6);
    }
    // a build-up presses it down and makes it shiver
    if (build) {
      const s = a.buildup * a.buildup * 34 * dt;
      this.tower.slap(Math.sin(this.time * 47) * s, Math.cos(this.time * 41) * s, Math.sin(this.time * 37) * s * 2);
    }
    this.tower.update(dt, build ? a.buildup : 0);
    this.high = ease(this.high, a.high, 0.08);
    this.night = ease(this.night, night ? 1 : 0, night ? 1.4 : 0.2);
    this.direct(a);
    this.place(aspect, dt);
    this.uniforms(a, aspect, fg, accent, accent2, opacity, safe);
  }

  private direct(a: AudioFeatures) {
    if (a.barHit) this.bars++;
    if (a.dropHit) this.setCam('LOW');
    else if (a.state === 'build') {
      if (this.cam !== 'HERO' && a.buildup > 0.4) this.setCam('HERO');
    } else if (this.bars >= 2 && this.camT > 4) this.setCam(JELLO_CAMS[(JELLO_CAMS.indexOf(this.cam) + 1) % JELLO_CAMS.length]);
  }

  private setCam(c: JelloCam) {
    this.cam = c;
    this.camT = 0;
    this.bars = 0;
    this.side = -this.side;
  }

  private place(aspect: number, dt: number) {
    const c = this.camera, t = this.camT, s = this.side, feet = this.tower.feet(), top = feet[TIERS.length], look = new THREE.Vector3();
    const orbit = (an: number, r: number, y: number) => c.position.set(Math.sin(an) * r, y, Math.cos(an) * r);
    if (this.cam === 'HERO') {
      c.fov = 30;
      orbit(s * (0.35 - t * 0.03), 12.2, 2.6);
      look.set(0, 1.95, 0);
    } else if (this.cam === 'FISH') {
      c.fov = 26;
      orbit(s * (0.5 - t * 0.09), 5.4, 0.95);
      look.set(0, 0.62, 0);
    } else if (this.cam === 'LOW') {
      c.fov = 50;
      orbit(s * (0.3 + t * 0.04), 7.4, 0.25);
      look.set(0, 0.7 + top * 0.42, 0);
    } else if (this.cam === 'INSIDE') {
      // slowly turning round in the middle of the lowest tier, a little off centre
      const an = s * (t * 0.22 - 0.5);
      c.fov = 74;
      c.position.set(Math.sin(an) * -0.5, feet[0] + 0.5 * TIERS[0].h * (1 + this.tower.tiers[0].squash), Math.cos(an) * -0.5);
      look.set(Math.sin(an) * 4, 0.75, Math.cos(an) * 4);
    } else if (this.cam === 'ABOVE') {
      c.fov = 36;
      orbit(s * (0.4 + t * 0.07), 6.6, 8.6);
      look.set(0, 2.1, 0);
    } else {
      c.fov = 30;
      orbit(s * (0.6 - t * 0.06), 5, 4.9);
      look.set(0, 3.6 + (top - 4.3) * 0.7, 0);
    }
    this.look.lerp(look, t < 0.03 ? 1 : 1 - Math.exp(-dt / 0.12));
    c.aspect = aspect;
    c.lookAt(this.look);
    c.updateMatrixWorld();
  }

  private uniforms(a: AudioFeatures, aspect: number, fg: THREE.Color, accent: THREE.Color, accent2: THREE.Color, opacity: number, safe: boolean) {
    const u = this.pass.u, T = this.tower.tiers, feet = this.tower.feet(), cream = new THREE.Color(0.96, 0.92, 0.83), ink = u.uInks.value as THREE.Color[], hsl = accent.getHSL({ h: 0, s: 0, l: 0 });
    ink[0].copy(cream).lerp(fg, 0.15);
    ink[1].setHSL((hsl.h + 0.97) % 1, 0.6, 0.2);
    ink[2].copy(accent);
    ink[3].copy(accent2).lerp(cream, 0.05);
    ink[4].setHSL((hsl.h + 0.46) % 1, 0.55, 0.42);
    T.forEach((t, i) => {
      const below = T[i - 1], joined = i > 0 && t.lift - below.lift < 0.02, sq = 1 + t.squash;
      u.uFoot.value[i].set(joined ? below.x : t.x * 0.3, joined ? below.z : t.z * 0.3, feet[i] - (joined ? 0.05 : 0), TIERS[i].h * sq + (joined ? 0.05 : 0));
      u.uHead.value[i].set(t.x, t.z, joined ? below.twist : t.twist * 0.3, t.twist);
      const wide = 1 / Math.sqrt(Math.max(0.35, sq));
      u.uWide.value[i].set(TIERS[i].r * (0.45 + 0.55 * wide), clamp(-t.squash, -0.3, 0.5) * 0.22);
    });
    const last = T[T.length - 1], top = feet[TIERS.length];
    u.uCherry.value.set(last.x * 1.1, top + 0.17 + this.tower.cherry, last.z * 1.1, clamp(-last.vx * 0.12 + 0.35, -0.8, 1));
    // up and back into the lowest tier in 1.15 seconds
    const k = this.out / 1.15, up = k < 1 ? 4 * k * (1 - k) : 0;
    u.uLeap.value.set(up, up * 3.9, Math.atan2(1 - 2 * k, 0.45));
    u.uTop.value = top + this.tower.cherry * 0.2;
    u.uInside.value = this.cam === 'INSIDE' ? 1 : 0;
    u.uTime.value = this.time;
    u.uSwim.value = this.swim;
    u.uKick.value = a.kick * (safe ? 0.6 : 1);
    u.uHigh.value = this.high;
    u.uNight.value = this.night;
    this.camera.matrixWorld.extractBasis(u.uCamX.value, u.uCamY.value, u.uCamZ.value);
    u.uCamZ.value.negate();
    u.uCamPos.value.copy(this.camera.position);
    u.uTan.value = Math.tan((this.camera.fov * Math.PI) / 360);
    u.uAspect.value = aspect;
    this.comp.u.uFade.value = opacity;
  }

  render(r: THREE.WebGLRenderer, target: THREE.WebGLRenderTarget) {
    const W = Math.round(target.width * this.res.scale), H = Math.round(target.height * this.res.scale);
    if (this.rt.width !== W || this.rt.height !== H) this.rt.setSize(W, H);
    this.pass.render(r, this.rt);
    this.comp.render(r, target, 0, false);
  }

  dispose() {
    this.pass.dispose();
    this.comp.dispose();
    this.rt.dispose();
  }
}
