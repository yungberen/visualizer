import * as THREE from 'three';
import type { AudioFeatures } from '../../audio/audioEngine';
import { buildBird, sampleBird, sampleClef } from '../../starlings/bird';
import { type Bird, GAP, LINES, MAX_BIRDS, Score } from '../../starlings/score';
import { clamp, lerp, smoothstep } from '../../util/math';
import { Pass, makeRT } from '../pass';
import { PRINT_COMP } from './popup';
import { BIRD_FRAG, BIRD_VERT, FLOCK_FRAG, FLOCK_VERT, SKY_FRAG, WIRE_FRAG, WIRE_VERT } from './starlingsShaders';

export const STARLINGS_CAMS = ['SCORE', 'PORTRAIT', 'SKY', 'ALONG', 'UNDER'] as const;
export type StarlingsCam = (typeof STARLINGS_CAMS)[number];
export const SHAPES = { wires: 0, cloud: 1, giant: 2, clef: 3 } as const;
/** a fixed random number per bird and purpose */
const rnd = (b: Bird, k: number) => (b.seed * 97.13 * k) % 1;
const turned = (b: Bird) => rnd(b, 4) > 0.78;
const FLOCK = 128 * 112, SIZE = 0.66, EDGES = [0, 5, 14, 34, 70, 128];

/** STARLINGS: telephone wires are the stave, birds land on them as notes, and at the drop the whole score takes off. */
export class Starlings {
  cam: StarlingsCam = 'SCORE';
  night = 0;
  readonly score = new Score();
  /** what the flock is turning into */
  shape: number = SHAPES.cloud;

  private bands = new Float32Array(LINES);
  private peak = new Float32Array(LINES).fill(0.3);
  private time = 0;
  private flow = 0;
  private camT = 0;
  private bars = 0;
  private mix = 1;
  private show = 0.1;
  private near = 0;
  private stare = 0;
  private bob = 0;
  /** at night a loud wire wakes the birds that sleep on it */
  private wake = new Float32Array(LINES);
  private glance = 0;
  private wing = 0;
  private star: Bird | null = null;
  private scene = new THREE.Scene();
  private camera = new THREE.PerspectiveCamera(28, 1, 0.1, 400);
  private rt = makeRT(2, 2, { depth: true, samples: 4 });
  private comp = new Pass(PRINT_COMP, { tMap: { value: this.rt.texture }, uFade: { value: 1 } }, { blending: THREE.AdditiveBlending, transparent: true });
  private sky: Pass;
  private u: Record<string, THREE.IUniform>;
  private birds: THREE.InstancedBufferGeometry;
  private at = new THREE.InstancedBufferAttribute(new Float32Array(MAX_BIRDS * 4), 4);
  private pose = new THREE.InstancedBufferAttribute(new Float32Array(MAX_BIRDS * 4), 4);
  private head = new THREE.InstancedBufferAttribute(new Float32Array(MAX_BIRDS * 4), 4);
  private fly = new THREE.InstancedBufferAttribute(new Float32Array(MAX_BIRDS * 3), 3);

  constructor() {
    const f = (v = 0) => ({ value: v }), v3 = () => ({ value: new THREE.Vector3() }), col = () => ({ value: new THREE.Color() });
    const shapes = new Float32Array(FLOCK * 8);
    shapes.set(sampleBird(FLOCK));
    shapes.set(sampleClef(FLOCK), FLOCK * 4);
    const map = new THREE.DataTexture(shapes, 128, FLOCK / 64, THREE.RGBAFormat, THREE.FloatType);
    map.needsUpdate = true;
    this.u = {
      uTop: col(), uMid: col(), uLow: col(), uInk: col(), uSheen: col(), uBeak: col(), uSun: { value: new THREE.Vector3(-0.3, 0.2, -1).normalize() }, uEye: v3(), uNight: f(), uTime: f(), uPen: f(),
      uSag: f(), uFrom: f(), uWave: { value: Array.from({ length: LINES }, () => new THREE.Vector3()) }, uLoud: { value: this.bands },
      tBird: { value: map }, uFlow: f(), uMix: f(1), uShape: { value: [0, 1] }, uWing: f(), uSize: f(0.4), uBeat: f(), uShow: f(1), uCentre: v3(), uGiantAt: v3(), uGiant: { value: new THREE.Matrix3() },
    };
    this.sky = new Pass(SKY_FRAG, { ...this.u, uCamX: v3(), uCamY: v3(), uCamZ: v3(), uTan: f(), uAspect: f() });
    const add = (g: THREE.InstancedBufferGeometry, vertexShader: string, fragmentShader: string, extra = {}) => {
      const mesh = new THREE.Mesh(g, new THREE.ShaderMaterial({ vertexShader, fragmentShader, uniforms: { ...this.u, ...extra }, side: THREE.DoubleSide }));
      mesh.frustumCulled = false;
      this.scene.add(mesh);
    };
    const inst = (g: THREE.BufferGeometry, count: number, at: Record<string, THREE.InstancedBufferAttribute>) => {
      const out = new THREE.InstancedBufferGeometry();
      out.index = g.index;
      for (const k in g.attributes) out.setAttribute(k, g.getAttribute(k));
      for (const k in at) out.setAttribute(k, at[k]);
      out.instanceCount = count;
      return out;
    };
    const ids = (a: number[]) => ({ aId: new THREE.InstancedBufferAttribute(new Float32Array(a), 1) });
    const wire = new THREE.CylinderGeometry(0.02, 0.02, 90, 7, 900, true).rotateZ(Math.PI / 2);
    add(inst(wire, LINES, ids([0, 1, 2, 3, 4])), WIRE_VERT, WIRE_FRAG, { uPart: f(0) });
    // a pole with one arm and one insulator for every wire
    const parts: THREE.BufferGeometry[] = [new THREE.CylinderGeometry(0.1, 0.17, 14, 14).translate(0, LINES * GAP + 0.1 - 7, -0.32)];
    for (let i = 0; i < LINES; i++) parts.push(new THREE.BoxGeometry(0.9 - (i % 2) * 0.2, 0.09, 0.09).translate(0, i * GAP - 0.17, -0.2), new THREE.CylinderGeometry(0.05, 0.075, 0.17, 10).translate(0, i * GAP - 0.06, -0.02), new THREE.BoxGeometry(0.07, 0.07, 0.3).translate(0, i * GAP - 0.17, -0.1));
    add(inst(merge(parts), 13, ids(Array.from({ length: 13 }, (_, i) => i - 5))), WIRE_VERT, WIRE_FRAG, { uPart: f(1) });
    this.birds = inst(buildBird(), 0, { aAt: this.at, aPose: this.pose, aHead: this.head, aFly: this.fly });
    add(this.birds, BIRD_VERT, BIRD_FRAG);
    const seed = new Float32Array(FLOCK * 4);
    for (let i = 0; i < seed.length; i++) seed[i] = Math.random();
    // a body and two wings, four triangles in all
    const v = [0, 0, 0.5, -0.08, 0, 0.05, 0, 0, -0.5, 0, 0, 0.5, 0, 0, -0.5, 0.08, 0, 0.05, -0.05, 0, 0.22, -0.8, 0, -0.12, -0.05, 0, -0.14, 0.05, 0, 0.22, 0.05, 0, -0.14, 0.8, 0, -0.12];
    const low = new THREE.BufferGeometry();
    low.setAttribute('position', new THREE.Float32BufferAttribute(v, 3));
    low.setAttribute('aTip', new THREE.Float32BufferAttribute(v.filter((_, i) => i % 3 === 0).map((x) => (Math.abs(x) > 0.5 ? 1 : 0)), 1));
    add(inst(low, FLOCK, { aSeed: new THREE.InstancedBufferAttribute(seed, 4) }), FLOCK_VERT, FLOCK_FRAG);
  }

  update(a: AudioFeatures, dt: number, aspect: number, fg: THREE.Color, accent: THREE.Color, accent2: THREE.Color, opacity: number, safe: boolean) {
    dt = Math.min(dt, 0.05);
    const ease = (from: number, to: number, tau: number) => lerp(from, to, 1 - Math.exp(-dt / tau)), S = this.score, bpm = clamp(a.bpm || 120, 60, 200), build = a.state === 'build', drop = a.state === 'drop', rest = a.state === 'breakdown';
    this.time += dt;
    this.camT += dt;
    for (let i = 0; i < LINES; i++) {
      let s = 0;
      for (let k = EDGES[i]; k < EDGES[i + 1]; k++) s = Math.max(s, a.spectrum[k]);
      this.peak[i] = Math.max(this.peak[i] * Math.exp(-dt / 8), s, 0.12);
      this.bands[i] = ease(this.bands[i], s / this.peak[i], 0.03);
      const loud = this.bands[i] > 0.75 ? 1 : 0;
      this.wake[i] = ease(this.wake[i], loud, loud ? 0.04 : 0.5);
    }
    // the last breath before the drop: nobody lands, nobody moves
    const hush = build && a.buildup > 0.93;
    S.sag = ease(S.sag, build ? 0.42 * a.buildup : 0, 0.5);
    S.step(dt, bpm, hush ? [0, 0, 0, 0, 0] : this.bands, a.barHit, build);
    if (!hush) for (let i = 0; i < LINES; i++) if ([a.kickHit, a.kickHit, a.snareHit, a.snareHit, a.hatHit][i]) S.pluck(i, 0.28);
    if (a.snareHit) this.glance = (this.glance + 0.37) % 1;
    if (a.dropHit) {
      S.scatter();
      this.become(SHAPES.wires, 0);
      this.become(SHAPES.cloud);
    }
    this.bob = hush ? ease(this.bob, 0, 0.05) : Math.max(a.kick * (safe ? 0.7 : 1), this.bob * Math.exp(-dt / 0.12));
    this.stare = ease(this.stare, build ? smoothstep(0.35, 0.8, a.buildup) : 0, 0.25);
    this.night = ease(this.night, rest ? 1 : 0, rest ? 1.8 : 0.5);
    this.show = ease(this.show, drop ? 1.1 : rest ? 0.45 : build ? 0 : 0.22, drop ? 0.1 : 1);
    this.near = ease(this.near, drop ? 1 : rest ? 0.45 : 0, drop ? 0.35 : 1.4);
    this.mix = Math.min(1, this.mix + (dt * bpm) / 60 / 2.6);
    this.flow += dt * (0.7 + a.level * (rest ? 0.4 : 1.1) + a.kick * 0.5);
    // the giant beats its wings with the music
    this.wing += dt * (bpm / 60) * Math.PI;
    this.direct(a);
    this.flock();
    this.place(aspect, a);
    this.uniforms(aspect, fg, accent, accent2, opacity);
  }

  private become(to: number, mix = 0) {
    const s = this.u.uShape.value as number[];
    s[0] = to === SHAPES.wires ? to : this.shape;
    s[1] = to;
    this.shape = to;
    this.mix = mix;
  }

  private direct(a: AudioFeatures) {
    if (a.barHit) this.bars++;
    if (a.dropHit) return this.setCam('SKY');
    if (a.state === 'build') {
      if (this.cam !== 'SCORE') this.setCam('SCORE');
      return;
    }
    if (a.barHit && a.state === 'drop' && this.bars % 2 === 0) {
      const order = [SHAPES.cloud, SHAPES.giant, SHAPES.clef];
      this.become(order[(order.indexOf(this.shape as 1) + 1) % 3]);
    } else if (a.state !== 'drop' && this.shape !== SHAPES.cloud) this.become(SHAPES.cloud);
    // the flock is the show during a drop
    const next = a.state === 'drop' ? (['SKY', 'UNDER'] as const) : STARLINGS_CAMS;
    if (this.bars >= (a.state === 'drop' ? 6 : 4) && this.camT > 6) this.setCam(next[((next as readonly string[]).indexOf(this.cam) + 1) % next.length]);
  }

  private setCam(c: StarlingsCam) {
    this.cam = c;
    this.camT = 0;
    this.bars = 0;
    // the last bird that has room in front of it sings to us
    const sitting = this.score.birds.filter((b) => b.off === Infinity && b.x > this.score.x - 7 && !turned(b));
    this.star = sitting.find((b) => b.line === 2) ?? sitting[0] ?? null;
  }

  private flock() {
    const S = this.score, now = S.now, at = this.at.array as Float32Array, pose = this.pose.array as Float32Array, head = this.head.array as Float32Array, fly = this.fly.array as Float32Array;
    let n = 0;
    const put = (b: Bird, queue: number) => {
      const r = (k: number) => rnd(b, k), flap = this.time * (15 + 4 * r(1)) + r(2) * 6;
      // where it waits: a loose line just ahead of the pen
      const wait = (q: number) => [S.x + 1.1 + q * 0.95 + 0.2 * Math.sin(this.time * 1.7 + b.seed * 40), 4.5 + 0.35 * Math.sin(this.time * 2.3 + b.seed * 30) + q * 0.16, 0.25 * Math.sin(this.time * 1.3 + b.seed * 20)];
      let p: number[], sit = 0, yaw = -Math.PI / 2, crouch = 0, swing = 0.85, pitch = 0.15, bank = 0;
      let hy = (r(5) - 0.5) * 0.5, hp = 0, beak = 0, lid = 0;
      if (queue >= 0) p = wait(queue);
      else {
        const age = now - b.born, k = clamp(age / 0.13), y = S.wireY(b.line, b.x), from = [b.x + 0.7, 4.4, 0.1];
        p = [lerp(from[0], b.x, k), lerp(from[1], y + 0.02, k * k), lerp(from[2], 0, k)];
        sit = smoothstep(0.7, 1, k);
        const facing = (r(3) - 0.5) * 1.1 + (turned(b) ? Math.PI : 0);
        yaw = lerp(yaw, facing * (1 - this.stare), k);
        crouch = Math.exp(-Math.max(age - 0.13, 0) * 9) * Math.cos(Math.max(age - 0.13, 0) * 22) + this.bob * 0.55 * (0.7 + 0.6 * r(6));
        // they look about on the snare, all at one another, and all at us before the drop
        hy = lerp(Math.sin((this.glance + r(7)) * Math.PI * 2) * 1.1, 0, this.stare);
        hp = -0.12 * this.bob + 0.12 * this.stare;
        beak = this.stare > 0.5 ? 0 : clamp((this.bands[b.line] - 0.35) * 1.5) * (1 - this.night);
        const wake = this.wake[b.line] * (r(12) > 0.45 ? 1 : 0);
        lid = this.night * (1 - wake);
        if (this.night > 0.01) {
          hp = lerp(hp, 0.75 - 0.75 * wake, this.night);
          hy *= 1 - this.night;
          crouch = lerp(crouch, 0.4 + 0.12 * Math.sin(this.time * 1.4 + r(2) * 6), this.night);
        }
        const gone = now - b.off;
        if (gone > 0) {
          const out = [(r(8) - 0.5) * 9, 3.5 + 6 * r(9), 5 * (r(10) - 0.25)], e = gone * gone * 0.9 + gone * 0.5;
          sit *= 1 - smoothstep(0, 0.12, gone);
          p = p.map((v, i) => v + out[i] * e);
          yaw = Math.atan2(-out[0], out[2]) * smoothstep(0, 0.2, gone) + yaw * (1 - smoothstep(0, 0.2, gone));
          pitch = 0.6;
          bank = 0.5 * Math.sin(b.seed * 90);
          swing = 1.15;
          if (gone > 2.2) return;
        }
      }
      at.set([...p, yaw], n * 4);
      pose.set([sit, flap, swing, crouch], n * 4);
      head.set([hy, hp, beak - 2 * Math.round(lid * 50), b.seed], n * 4);
      fly.set([pitch * (1 - sit), bank, SIZE * (0.92 + 0.16 * r(11))], n * 3);
      n++;
    };
    for (const b of S.birds) put(b, -1);
    S.waiting.forEach((b, i) => put(b, i));
    this.birds.instanceCount = n;
    for (const g of [this.at, this.pose, this.head, this.fly]) g.needsUpdate = true;
  }

  private place(aspect: number, a: AudioFeatures) {
    const c = this.camera, x = this.score.x, t = this.camT, u = this.u, far = 1 - this.near;
    const centre = u.uCentre.value as THREE.Vector3, w = this.flow * 0.35;
    centre.set(x - 3 + Math.sin(w) * 7, 10.5 + Math.sin(w * 1.7) * 1.6 + far * 6, -26 - far * 42 + Math.cos(w * 1.3) * 4);
    // the giant flies a wide curve towards us
    const an = Math.sin(this.time * 0.35) * 0.75, G = new THREE.Matrix4().makeRotationFromEuler(new THREE.Euler(-0.95 + 0.2 * Math.sin(this.time * 0.6), an, an * 0.5, 'YXZ'));
    (u.uGiant.value as THREE.Matrix3).setFromMatrix4(G).multiplyScalar(15);
    (u.uGiantAt.value as THREE.Vector3).set(x - 3 + Math.sin(this.time * 0.35) * 5, 11 + 0.9 * Math.sin((a.beatPhase || 0) * Math.PI * 2), -20);
    const go = (fov: number, px: number, py: number, pz: number, lx: number, ly: number, lz: number) => {
      c.fov = fov;
      c.position.set(px, py, pz);
      c.lookAt(lx, ly, lz);
    };
    if (this.cam === 'PORTRAIT' && this.star) {
      const s = this.star, y = this.score.wireY(s.line, s.x) + 0.3;
      go(24, s.x + 0.9 - t * 0.05, y + 0.18, 2.5 - t * 0.04, s.x + 0.12, y - 0.02, 0);
    } else if (this.cam === 'SKY') go(50 - Math.min(t, 8) * 0.5, x - 3, 0.2, 13.5, x - 3, 9.2, -20);
    else if (this.cam === 'ALONG') go(38, x - 8.5, 3.3, 1.7, x + 3, 1.5, -0.5);
    else if (this.cam === 'UNDER') go(52, x - 4 + Math.sin(t * 0.2), -2.6, 4.2, x - 2, 3.6, -3);
    else {
      const push = a.state === 'build' ? a.buildup * 4.4 : 0;
      go(27, x - 3 - push * 0.2, 1.7 + Math.sin(t * 0.3) * 0.2, 12.5 - push, x - 3 - push * 0.1, 1.95, 0);
    }
    c.aspect = aspect;
    c.updateProjectionMatrix();
    c.updateMatrixWorld();
  }

  private uniforms(aspect: number, fg: THREE.Color, accent: THREE.Color, accent2: THREE.Color, opacity: number) {
    const u = this.u, S = this.score, h = accent.getHSL({ h: 0, s: 0, l: 0 }).h, cream = new THREE.Color(1, 0.95, 0.86), s = this.sky.u, wave = u.uWave.value as THREE.Vector3[];
    u.uTop.value.setHSL((h + 0.7) % 1, 0.42, 0.62);
    u.uMid.value.copy(accent).lerp(cream, 0.34);
    u.uLow.value.copy(accent2).lerp(cream, 0.42).lerp(fg, 0.05);
    u.uInk.value.setHSL((h + 0.68) % 1, 0.42, 0.1);
    u.uSheen.value.setHSL((h + 0.45) % 1, 0.75, 0.42);
    u.uBeak.value.copy(accent2);
    u.uEye.value.copy(this.camera.position);
    u.uNight.value = this.night;
    u.uTime.value = this.time;
    u.uPen.value = S.x;
    u.uSag.value = S.sag;
    u.uFrom.value = S.x + 5;
    wave.forEach((v, i) => v.fromArray(S.wave, i * 3));
    u.uFlow.value = this.flow;
    u.uMix.value = this.mix;
    u.uWing.value = this.wing;
    u.uBeat.value = this.bob;
    u.uShow.value = this.show;
    u.uSize.value = 0.38 + 0.08 * (1 - this.near);
    this.camera.matrixWorld.extractBasis(s.uCamX.value, s.uCamY.value, s.uCamZ.value);
    s.uCamZ.value.negate();
    s.uTan.value = Math.tan((this.camera.fov * Math.PI) / 360);
    s.uAspect.value = aspect;
    this.comp.u.uFade.value = opacity;
  }

  render(r: THREE.WebGLRenderer, target: THREE.WebGLRenderTarget) {
    if (this.rt.width !== target.width || this.rt.height !== target.height) this.rt.setSize(target.width, target.height);
    r.setRenderTarget(this.rt);
    r.clear();
    this.sky.render(r, this.rt, 0, false);
    r.autoClear = false;
    r.render(this.scene, this.camera);
    this.comp.render(r, target, 0, false);
  }

  dispose() {
    for (const o of [this.sky, this.comp, this.rt, this.u.tBird.value]) o.dispose();
    for (const m of this.scene.children as THREE.Mesh[]) {
      m.geometry.dispose();
      (m.material as THREE.Material).dispose();
    }
  }
}

function merge(parts: THREE.BufferGeometry[]) {
  const g = new THREE.BufferGeometry(), index: number[] = [], out: Record<string, number[]> = { position: [], normal: [] };
  for (const p of parts) {
    const base = out.position.length / 3;
    for (const k in out) for (const v of p.getAttribute(k).array) out[k].push(v);
    for (const i of p.index!.array) index.push(base + i);
    p.dispose();
  }
  for (const k in out) g.setAttribute(k, new THREE.Float32BufferAttribute(out[k], 3));
  g.setIndex(index);
  return g;
}
