import * as THREE from 'three';
import type { AudioFeatures } from '../../audio/audioEngine';
import { clamp, lerp } from '../../util/math';
import { Pass, makeRT } from '../pass';
import { ResScaler } from './resScaler';
import { CHOIR_COMP } from './choirShaders';
import { COARSE_HZ, COARSE_N, DISC, DISC_FRAG, FINE_HZ, FINE_N, GROOVE_FRAG, REV, SPARKS } from './grooveShaders';

export const GROOVE_CAMS = ['TRENCH', 'NEEDLE', 'LAND', 'LAUNCH', 'DISC', 'DIVE'] as const;
export type GrooveCam = (typeof GROOVE_CAMS)[number];
/** where each shot goes when its bars are up */
const NEXT: Record<GrooveCam, GrooveCam> = { TRENCH: 'NEEDLE', NEEDLE: 'LAND', LAND: 'LAUNCH', LAUNCH: 'DISC', DISC: 'DIVE', DIVE: 'TRENCH' };
const LAUNCH_T = 1.1, DIVE_T = 1.6;
const MAX_TURNS = (DISC.outer - DISC.inner) / DISC.pitch;

const floatTex = (n: number) => {
  const t = new THREE.DataTexture(new Float32Array(n * 4), n, 1, THREE.RGBAFormat, THREE.FloatType);
  t.needsUpdate = true;
  return t;
};

interface Spark { p: THREE.Vector3; v: THREE.Vector3; life: number }

/** GROOVE: ride behind the diamond that is cutting the playing song into a record; the drop throws you out to see the whole side. */
export class Groove {
  cam: GrooveCam = 'TRENCH';
  /** turns of the record cut since the last flip */
  turns = 0;
  side = 0;
  readonly res = new ResScaler(0.5);
  readonly camera = new THREE.PerspectiveCamera(60, 16 / 9, 0.01, 200);
  readonly screen = { tip: new THREE.Vector3() };

  private time = 0;
  private camT = 0;
  private bars = 0;
  private flip = 1;
  private heat = 0.3;
  private tip = 0;
  private rise = 0;
  private peak = 0.05;
  private fineClock = 0;
  private coarseClock = 0;
  private wave = [0, 0, 0, 0];
  private sparks: Spark[] = Array.from({ length: SPARKS }, () => ({ p: new THREE.Vector3(), v: new THREE.Vector3(), life: 0 }));
  private nextSpark = 0;
  private fine = floatTex(FINE_N);
  private coarse = floatTex(COARSE_N);
  private label: THREE.CanvasTexture | null = null;
  private labelBpm = -1;
  private rt = makeRT(2, 2);
  private micro: Pass;
  private macro: Pass;
  private comp = new Pass(CHOIR_COMP, { tMap: { value: this.rt.texture } }, { blending: THREE.AdditiveBlending, transparent: true });

  constructor() {
    const f = (v = 0) => ({ value: v });
    const v3 = () => ({ value: new THREE.Vector3() });
    const shared = {
      uCamPos: v3(), uCamX: v3(), uCamY: v3(), uCamZ: v3(), uFg: { value: new THREE.Color() }, uAccent: { value: new THREE.Color() },
      uRes: { value: new THREE.Vector2(2, 2) }, uTan: f(), uTime: f(), uBass: f(), uKick: f(), uHigh: f(), uDrop: f(), uHeat: f(), uOpacity: f(1),
    };
    this.micro = new Pass(GROOVE_FRAG, {
      ...shared, tHist: { value: this.fine }, uFrac: f(), uTip: f(),
      uSpark: { value: this.sparks.map(() => new THREE.Vector4()) }, uSparkI: { value: this.sparks.map(() => 0) },
    });
    this.macro = new Pass(DISC_FRAG, { ...shared, tHist: { value: this.coarse }, uFrac: f(), tLabel: { value: null }, uCut: f(DISC.outer), uTurns: f(), uRise: f(), uShock: f() });
  }

  /** the disc view and the groove view are two shaders; both look at the same moment of the song */
  get wide() {
    return this.cam === 'DISC' || (this.cam === 'DIVE' && this.camT < DIVE_T * 0.75);
  }

  /** runs in every scene: by the time the disc is shown it holds everything played since the app started */
  listen(a: AudioFeatures, dt: number) {
    dt = Math.min(dt, 0.05);
    this.cutSong(a, dt);
    this.turns += dt / REV;
    if (this.turns >= MAX_TURNS) {
      this.turns -= MAX_TURNS;
      this.side = 1 - this.side; // out of lacquer: start the other side
      this.labelBpm = -1;
    }
  }

  update(a: AudioFeatures, dt: number, aspect: number, fg: THREE.Color, accent: THREE.Color, opacity: number, safe: boolean) {
    dt = Math.min(dt, 0.05);
    this.time += dt;
    this.camT += dt;
    this.direct(a);
    const ease = (from: number, to: number, tau: number) => lerp(from, to, 1 - Math.exp(-dt / tau));
    const hot = a.state === 'breakdown' ? 0.15 : clamp(0.35 + a.level * 0.35 + a.buildup * 0.5 + a.drop * 0.5 + a.kick * 0.2, 0, 1.2);
    this.heat = ease(this.heat, hot, hot > this.heat ? 0.05 : 0.35);
    this.rise = ease(this.rise, this.cam === 'DISC' ? 1.1 + a.level * 0.5 + (a.state === 'drop' ? 0.8 : 0) : 0, 0.7);
    this.tip = ease(this.tip, (this.wave[1] - this.wave[0]) * 0.22, 0.02);

    this.place(a, aspect);
    this.fly(a, dt);

    const u = this.micro.u, m = this.macro.u;
    this.camera.matrixWorld.extractBasis(u.uCamX.value, u.uCamY.value, u.uCamZ.value);
    u.uCamPos.value.copy(this.camera.position);
    u.uTan.value = Math.tan((this.camera.fov * Math.PI) / 360);
    u.uFg.value.copy(fg);
    u.uAccent.value.copy(accent);
    u.uTime.value = this.time;
    u.uBass.value = a.bass;
    u.uKick.value = a.kick * (safe ? 0.5 : 1);
    u.uHigh.value = a.high;
    u.uDrop.value = a.drop * (safe ? 0.4 : 1);
    u.uHeat.value = this.heat;
    u.uOpacity.value = opacity;
    u.uTip.value = this.tip;
    u.uFrac.value = this.fineClock * FINE_HZ;
    m.uFrac.value = this.coarseClock * COARSE_HZ;
    m.uCut.value = this.cutRadius;
    m.uTurns.value = this.turns;
    m.uRise.value = this.rise;
    m.uShock.value = this.cam === 'DISC' ? 1 - Math.exp(-this.camT * 1.5) : 1;
    if (this.wide) this.drawLabel(a.bpm);
  }

  get cutRadius() {
    return DISC.outer - this.turns * DISC.pitch;
  }

  private direct(a: AudioFeatures) {
    if (a.barHit) this.bars++;
    if (a.dropHit) return this.setCam('LAUNCH');
    if (this.cam === 'LAUNCH') {
      if (this.camT >= LAUNCH_T) this.setCam('DISC');
    } else if (this.cam === 'DIVE') {
      if (this.camT >= DIVE_T) this.setCam('TRENCH');
    } else if (a.state === 'build' || a.state === 'breakdown') {
      // tension belongs in the groove; come back down before the drop
      if (this.cam === 'DISC') this.setCam('DIVE');
      else if (this.cam === 'LAND') this.setCam('TRENCH');
    } else if (this.bars >= 4 && this.camT > 5) this.setCam(NEXT[this.cam]);
  }

  private setCam(c: GrooveCam) {
    this.cam = c;
    this.camT = 0;
    this.bars = 0;
    this.flip = -this.flip;
  }

  /** write the newest audio into both histories (x = age) */
  private cutSong(a: AudioFeatures, dt: number) {
    const n = a.waveL.length;
    let pk = 0;
    for (let i = 0; i < n; i += 4) pk = Math.max(pk, Math.abs(a.waveL[i]), Math.abs(a.waveR[i]));
    this.peak = Math.max(0.02, pk, this.peak * Math.exp(-dt / 3)); // quiet inputs still cut a deep groove
    this.fineClock += dt;
    const count = Math.floor(this.fineClock * FINE_HZ);
    if (count > 0) {
      this.fineClock -= count / FINE_HZ;
      const h = this.fine.image.data as Float32Array;
      h.copyWithin(count * 4, 0, (FINE_N - count) * 4);
      const box = 48;
      for (let s = 0; s < count; s++) {
        // s = 0 is the newest; spread the samples over the captured window
        const at = Math.floor((n - box) * (1 - s / count));
        let l = 0, r = 0, e = 0, d = 0;
        for (let i = at; i < at + box; i++) {
          l += a.waveL[i];
          r += a.waveR[i];
          e += a.waveL[i] * a.waveL[i];
          if (i > at) d += Math.abs(a.waveL[i] - a.waveL[i - 1]);
        }
        const g = 1 / this.peak;
        const w = [clamp((l / box) * g, -1, 1), clamp((r / box) * g, -1, 1), clamp(Math.sqrt(e / box) * g * 1.3), clamp((d / box) * g * 4)];
        for (let c = 0; c < 4; c++) h[s * 4 + c] = w[c];
        if (s === 0) this.wave = w;
      }
      this.fine.needsUpdate = true;
    }
    this.coarseClock += dt;
    if (this.coarseClock >= 1 / COARSE_HZ) {
      this.coarseClock = Math.min(this.coarseClock - 1 / COARSE_HZ, 1 / COARSE_HZ);
      const h = this.coarse.image.data as Float32Array;
      h.copyWithin(4, 0, (COARSE_N - 1) * 4);
      h.set([Math.max(a.kick, a.snare * 0.6) * 0.85 + a.bass * 0.15, a.mid, a.high, a.level]); // hits, not sustained bass: beats must read one by one
      this.coarse.needsUpdate = true;
    }
  }

  /** hats and snares throw sparks out of the cut */
  private fly(a: AudioFeatures, dt: number) {
    const emit = (a.snareHit ? 8 : 0) + (a.hatHit ? 3 : 0) + (a.kickHit ? 4 : 0) + (a.dropHit ? SPARKS : 0);
    for (let i = 0; i < emit; i++) {
      const s = this.sparks[this.nextSpark++ % SPARKS];
      const side = Math.random() * 2 - 1;
      s.p.set(this.tip, -0.6, -0.1);
      s.v.set(side * 3.2, 2.5 + Math.random() * 4, -2 - Math.random() * 6);
      s.life = 1;
    }
    const pos = this.micro.u.uSpark.value as THREE.Vector4[], lit = this.micro.u.uSparkI.value as number[];
    const v = new THREE.Vector3(), b = new THREE.Vector3();
    this.sparks.forEach((s, i) => {
      if (s.life > 0) {
        s.life -= dt / 0.8;
        s.v.y -= 9 * dt;
        s.p.addScaledVector(s.v, dt);
        if (s.p.y < 0.02 && s.v.y < 0 && Math.abs(s.p.x) > 0.8) s.v.y *= -0.45;
      }
      v.copy(s.p).applyMatrix4(this.camera.matrixWorldInverse);
      const front = v.z < -0.1;
      v.copy(s.p).project(this.camera);
      b.copy(s.p).addScaledVector(s.v, -0.03).project(this.camera);
      pos[i].set(v.x * 0.5 + 0.5, v.y * 0.5 + 0.5, b.x * 0.5 + 0.5, b.y * 0.5 + 0.5);
      lit[i] = front ? Math.max(0, s.life) : 0;
    });
  }

  private place(a: AudioFeatures, aspect: number) {
    const c = this.camera, t = this.camT, s = this.flip;
    const look = new THREE.Vector3(0, 0, 0);
    let fov = 60;
    const wob = Math.sin(this.time * 0.7) * 0.12;
    if (this.cam === 'TRENCH') {
      // creep up on the cutter while the build-up rises
      c.position.set(wob, 0.05 + wob * 0.4 + t * 0.02, -7.5 + Math.min(t * 0.16, 2) + a.buildup * 3);
      look.set(0, 0.0, 0);
      fov = 68 - a.buildup * 14;
    } else if (this.cam === 'NEEDLE') {
      const an = s * (0.32 + t * 0.05);
      c.position.set(Math.sin(an) * 3.9, 1.5 + t * 0.05, -Math.cos(an) * 3.9);
      look.set(0, -0.25, -0.3);
      fov = 46;
    } else if (this.cam === 'LAND') {
      c.position.set(3.4 - t * 0.08, 2.6 + t * 0.06, -8.5 + t * 0.2);
      look.set(1.0, -0.4, 1.5);
      fov = 55;
    } else if (this.cam === 'LAUNCH') {
      const k = clamp(t / LAUNCH_T), h = 1.2 * Math.pow(38, k * k);
      c.position.set(0.3 * h * 0.3, h, -5 - h * 0.35);
      look.set(0, 0, k * 2);
      fov = lerp(60, 85, k);
    } else {
      const dive = this.cam === 'DIVE' ? clamp(t / (DIVE_T * 0.75)) : 0;
      const k = dive * dive * dive, out = this.cam === 'DISC' ? 1 - Math.exp(-t * 1.6) : 1;
      const an = -0.9 + (this.cam === 'DISC' ? t : 0) * 0.07 * s;
      const r = lerp(5, 16, out), h = lerp(1.2, 10.5, out);
      c.position.set(Math.sin(an) * r, h, -Math.cos(an) * r).lerp(new THREE.Vector3(this.cutRadius, 0.12, -0.5), k);
      look.set(0, -0.6, 0).lerp(new THREE.Vector3(this.cutRadius, 0, 0.1), Math.min(1, dive * 1.6));
      fov = 50;
      if (this.cam === 'DIVE' && !this.wide) {
        // arrive in the groove from above
        const q = (t / DIVE_T - 0.75) / 0.25;
        c.position.set(0, lerp(9, 0.05, q), -7.5);
        look.set(0, 0, 0);
        fov = 68;
      }
    }
    c.fov = fov;
    c.aspect = aspect;
    c.updateProjectionMatrix();
    c.lookAt(look);
    c.updateMatrixWorld();
    const p = this.screen.tip;
    if (this.wide) p.set(this.cutRadius, 0.05, 0);
    else p.set(this.tip, -0.5, 0);
    p.project(c);
    p.x = p.x * 0.5 + 0.5;
    p.y = p.y * 0.5 + 0.5;
  }

  /** black ink on the accent-coloured paper label */
  private drawLabel(bpm: number) {
    const b = Math.round(bpm);
    if (b === this.labelBpm || typeof document === 'undefined') return;
    this.labelBpm = b;
    if (!this.label) {
      const cv = document.createElement('canvas');
      cv.width = cv.height = 512;
      this.label = new THREE.CanvasTexture(cv);
      this.macro.u.tLabel.value = this.label;
    }
    const cv = this.label.image as HTMLCanvasElement, g = cv.getContext('2d')!;
    g.fillStyle = '#000';
    g.fillRect(0, 0, 512, 512);
    g.fillStyle = g.strokeStyle = '#fff';
    g.textAlign = 'center';
    g.font = '96px Anton, sans-serif';
    g.fillText('GROOVE', 256, 165);
    g.font = '700 26px "JetBrains Mono", monospace';
    g.fillText(`SIDE ${this.side ? 'B' : 'A'}`, 110, 266);
    g.fillText(`${b} BPM`, 402, 266);
    g.font = '20px "JetBrains Mono", monospace';
    g.fillText('CUT LIVE · 33⅓ RPM', 256, 370);
    g.lineWidth = 5;
    for (const r of [246, 60]) {
      g.beginPath();
      g.arc(256, 256, r, 0, Math.PI * 2);
      g.stroke();
    }
    this.label.needsUpdate = true;
  }

  render(r: THREE.WebGLRenderer, target: THREE.WebGLRenderTarget, w: number, h: number) {
    const rw = Math.max(2, Math.round(w * this.res.scale)), rh = Math.max(2, Math.round(h * this.res.scale));
    if (this.rt.width !== rw || this.rt.height !== rh) this.rt.setSize(rw, rh);
    (this.micro.u.uRes.value as THREE.Vector2).set(rw, rh);
    (this.wide ? this.macro : this.micro).render(r, this.rt);
    this.comp.render(r, target, 0, false);
  }

  dispose() {
    this.micro.dispose();
    this.macro.dispose();
    this.comp.dispose();
    this.rt.dispose();
    this.fine.dispose();
    this.coarse.dispose();
    this.label?.dispose();
  }
}
