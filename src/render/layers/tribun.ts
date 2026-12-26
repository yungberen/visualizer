import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import type { AudioFeatures } from '../../audio/audioEngine';
import type { Ears } from '../../chalk/draw';
import { H, Picture, SHOWS, Tifo, W, count } from '../../tribun/tifo';
import { clamp, lerp, rng, smoothstep } from '../../util/math';
import { Pass, makeRT } from '../pass';
import { PRINT_COMP } from './popup';
import { FAN_FRAG, FAN_VERT, PAPER_FRAG, PAPER_VERT, PHONE_FRAG, PHONE_VERT, PITCH_FRAG, PITCH_VERT, SKY_FRAG, SMOKE_FRAG, SMOKE_VERT, STAND_FRAG, STAND_VERT } from './tribunShaders';

export const TRIBUN_CAMS = ['WIDE', 'ROW', 'CRANE', 'LIGHTS'] as const;
export type TribunCam = (typeof TRIBUN_CAMS)[number];
const BANDS = 24, V = THREE.Vector3;
const CALM = ['stripes', 'eyes', 'bars', 'pong', 'band', 'heart'], PARTY = ['gol', 'bars', 'band', 'zipla', 'eyes', 'gol', 'heart', 'zipla'];
/** the same places as in the shader */
const seat = (col: number, row: number) => {
  const up = row >= 26 ? 1 : 0, r = 40 + row * 0.85 + up * 4, a = (col / W - 0.5) * 3.3;
  return new V(Math.sin(a) * r, 3.4 + row * 0.5 + row * row * 0.0062 + up * 5, -Math.cos(a) * r);
};

/** TRIBUN: sixteen thousand fans in a stadium at night hold up cards, and the cards are the picture. */
export class Tribun {
  cam: TribunCam = 'WIDE';
  show = 'stripes';
  flare = 0;

  private tifo = new Tifo(rng(7));
  private cards = new THREE.DataTexture(this.tifo.data, W, H, THREE.RGBAFormat, THREE.UnsignedByteType);
  private pic = new Picture();
  private ears: Ears;
  private bands = new Float32Array(BANDS);
  private peak = 0.3;
  private time = 0;
  private beats = 0;
  private bars = 0;
  private camT = 0;
  private dropBeats = -1;
  private next = 0;
  private u: Record<string, THREE.IUniform>;
  private scene = new THREE.Scene();
  private camera = new THREE.PerspectiveCamera(40, 1, 0.3, 400);
  private out = makeRT(2, 2, { samples: 4, depth: true, type: THREE.UnsignedByteType });
  private phones: THREE.Mesh;
  private smoke: THREE.Mesh;
  private paper: THREE.Mesh;
  private comp = new Pass(PRINT_COMP, { tMap: { value: this.out.texture }, uFade: { value: 1 } }, { blending: THREE.AdditiveBlending, transparent: true });

  constructor() {
    this.ears = { beat: 0, kick: 0, snare: 0, hat: 0, voice: 0, bass: 0, wave: new Float32Array(1024), bands: this.bands };
    const n = (value: unknown) => ({ value }), random = rng(3);
    this.u = {
      tCards: n(this.cards), uBeat: n(0), uJump: n(0), uTime: n(0), uKick: n(0), uNight: n(0), uFlare: n(0), uCards: n(1), uFade: n(1), uAspect: n(1), uShot: n(-1), uShout: n(0), uBands: n(this.bands),
      uTorch: n(new THREE.Color('#ff2a12')), uPal: n(['#f6f4ee', '#0c1330', '#e8203a', '#1f7bff', '#e01020', '#ffc814', '#12a150', '#1758d8'].map((c) => new THREE.Color(c))),
    };
    const add = (g: THREE.BufferGeometry, vertexShader: string, fragmentShader: string, o: THREE.ShaderMaterialParameters = {}) => {
      const m = new THREE.Mesh(g, new THREE.ShaderMaterial({ vertexShader, fragmentShader, uniforms: this.u, side: THREE.DoubleSide, ...o }));
      m.frustumCulled = false;
      this.scene.add(m);
      return m;
    };
    add(new THREE.PlaneGeometry(2, 2), `varying vec2 vUv; void main(){ vUv = uv; gl_Position = vec4(position.xy, 0.9999, 1.0); }`, SKY_FRAG, { depthWrite: false, depthTest: false }).renderOrder = -9;
    add(new THREE.PlaneGeometry(240, 160).rotateX(-Math.PI / 2), PITCH_VERT, PITCH_FRAG).renderOrder = -8;
    add(stand(), STAND_VERT, STAND_FRAG);
    const all: number[] = [], some: number[] = [];
    for (let row = 0; row < H; row++) for (let col = 0; col < W; col++) {
      const s = [col, row, random(), random()];
      // stairs between the blocks
      if (col % 40 === 0) continue;
      all.push(...s);
      if (random() < 0.62) some.push(...s);
    }
    add(many(fan(), all), FAN_VERT, FAN_FRAG);
    const quad = new THREE.PlaneGeometry(2, 2), glow: THREE.ShaderMaterialParameters = { transparent: true, depthWrite: false, blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor };
    this.phones = add(many(quad, some), PHONE_VERT, PHONE_FRAG, glow);
    this.smoke = add(many(quad, Array.from({ length: 260 }, () => {
      // torches stand together in a few places
      const k = Math.floor(random() * 9);
      return [24 + k * 34 + random() * 16, 2 + ((k * 13) % 34) + random() * 7, random(), random()];
    }).flat()), SMOKE_VERT, SMOKE_FRAG, glow);
    this.smoke.renderOrder = 3;
    this.paper = add(many(quad, Array.from({ length: 2600 }, () => [0, 0, random(), random()]).flat()), PAPER_VERT, PAPER_FRAG);
  }

  update(a: AudioFeatures, dt: number, aspect: number, _fg: THREE.Color, accent: THREE.Color, accent2: THREE.Color, opacity: number, safe: boolean) {
    dt = Math.min(dt, 0.05);
    const ease = (from: number, to: number, tau: number) => lerp(from, to, 1 - Math.exp(-dt / tau)), beat = (dt * clamp(a.bpm || 120, 60, 200)) / 60, build = a.state === 'build' ? a.buildup : 0, drop = a.state === 'drop', rest = a.state === 'breakdown', kick = a.kick * (safe ? 0.6 : 1), u = this.u, e = this.ears;
    this.time += dt;
    this.camT += dt;
    this.beats += beat;
    this.peak = Math.max(this.peak * Math.exp(-dt / 6), 0.25);
    for (let i = 0; i < BANDS; i++) {
      const s = a.spectrum[Math.floor(100 * (i / BANDS) ** 1.5)];
      this.peak = Math.max(this.peak, s);
      const v = smoothstep(0.2, 1, s / this.peak);
      this.bands[i] = ease(this.bands[i], v, v > this.bands[i] ? 0.03 : 0.2);
    }
    Object.assign(e, { beat: this.beats, kick, snare: a.snare, hat: a.hat, voice: ease(e.voice, clamp(a.mid * 1.6), 0.08), bass: a.bass, wave: a.waveL });
    if (a.dropHit || (drop && this.dropBeats < 0)) {
      this.dropBeats = 0;
      u.uShot.value = 0;
    } else if (drop) this.dropBeats += beat;
    else this.dropBeats = -1;
    u.uShot.value = u.uShot.value < 0 ? -1 : u.uShot.value + dt * (rest ? 5 : 1);
    // more paper every 16 beats
    if (drop && u.uShot.value > 8 && this.dropBeats % 16 < beat) u.uShot.value = 0;

    // the caller of the crowd has a new picture ready every 16 beats, in the drop every 8
    this.next -= dt;
    if (this.next <= 0) {
      this.next = 1 / 20;
      const p = this.pic;
      if (build > 0.62) {
        this.show = 'count';
        const left = (1 - build) / 0.38 * 3;
        count(p, Math.max(1, Math.ceil(left)), 1 - (left % 1));
      } else {
        this.show = drop ? PARTY[Math.floor(this.dropBeats / 8) % PARTY.length] : rest ? 'night' : build > 0.05 ? 'zipla' : CALM[Math.floor(this.beats / 16) % CALM.length];
        // flashes of the whole stand stay slow
        const t = drop ? this.dropBeats : this.beats;
        SHOWS[this.show](p, e, safe && (this.show === 'gol' || this.show === 'zipla') ? t / 2 : t);
      }
    }
    this.tifo.step(dt, this.pic.px);
    this.cards.needsUpdate = true;

    this.flare = ease(this.flare, drop ? 1 : build > 0.8 ? 0.25 : 0, drop ? 0.25 : 1.2);
    u.uFlare.value = this.flare;
    u.uTime.value = this.time;
    u.uBeat.value = this.beats;
    u.uKick.value = kick;
    u.uJump.value = ease(u.uJump.value, drop ? 1 : 0.08 + 0.7 * build + (rest ? -0.08 : 0), 0.2);
    u.uNight.value = ease(u.uNight.value, rest ? 1 : 0, rest ? 0.6 : 0.25);
    u.uCards.value = 1 - smoothstep(0.1, 0.7, u.uNight.value);
    u.uShout.value = drop && this.dropBeats < 8 ? 1 : 0;
    u.uAspect.value = aspect;
    const pal = u.uPal.value as THREE.Color[];
    pal[2].lerp(accent, 0.03);
    pal[3].lerp(accent2, 0.03);
    this.phones.visible = u.uNight.value > 0.02;
    this.smoke.visible = this.flare > 0.02;
    this.paper.visible = u.uShot.value >= 0 && u.uShot.value < 14;
    this.comp.u.uFade.value = opacity;

    if (a.barHit) this.bars++;
    const cams: readonly TribunCam[] = drop ? ['WIDE', 'CRANE'] : rest ? ['LIGHTS'] : build ? ['WIDE'] : ['WIDE', 'ROW'];
    if (a.dropHit) this.setCam('WIDE');
    else if (!cams.includes(this.cam)) this.setCam(cams[0]);
    else if (cams.length > 1 && this.bars >= (drop || this.cam === 'ROW' ? 2 : 6) && this.camT > 3.5) this.setCam(cams[(cams.indexOf(this.cam) + 1) % cams.length]);
    this.aim(aspect, build, drop, kick);
  }
  private setCam(c: TribunCam) {
    this.cam = c;
    this.camT = 0;
    this.bars = 0;
  }
  private aim(aspect: number, build: number, drop: boolean, kick: number) {
    const c = this.camera, t = this.camT, look = new V(0, 23, -60);
    let fov = 40;
    if (this.cam === 'ROW') {
      // along the rows, where the cards are thin and the people are seen
      const col = W / 2 - 40 + t * 1.8, p = seat(col, 11);
      c.position.copy(p).setY(p.y + 3.1);
      look.copy(seat(col + 24, 12.5)).add(new V(0, 1.2, 0));
      fov = 48;
    } else if (this.cam === 'CRANE') {
      const k = smoothstep(0, 9, t), a = lerp(-0.75, 0.75, k), r = 33 + 5 * Math.sin(k * Math.PI);
      c.position.set(Math.sin(a) * r, 5 + 15 * k, -Math.cos(a) * r);
      look.copy(seat(W / 2 + (a / 3.3) * W + 46, 17 + 10 * k));
      fov = 58;
    } else if (this.cam === 'LIGHTS') {
      c.position.set(5 * Math.sin(t * 0.08), 14, 34 - Math.min(t, 20) * 0.4);
    } else {
      c.position.set(9 * Math.sin(this.time * 0.11), 15, 33 - 13 * build + (drop ? -6 * Math.exp(-t * 1.5) - kick : 0));
      look.y = 24 - 2 * build;
    }
    c.fov = Math.min(85, (Math.atan(Math.tan((fov * Math.PI) / 360) * Math.max(1, 1.5 / aspect)) * 360) / Math.PI);
    c.aspect = aspect;
    c.updateProjectionMatrix();
    c.lookAt(look);
    c.updateMatrixWorld();
  }

  render(r: THREE.WebGLRenderer, target: THREE.WebGLRenderTarget) {
    if (this.out.width !== target.width || this.out.height !== target.height) this.out.setSize(target.width, target.height);
    r.setRenderTarget(this.out);
    r.clear();
    r.render(this.scene, this.camera);
    this.comp.render(r, target, 0, false);
  }

  dispose() {
    for (const o of [this.cards, this.out, this.comp]) o.dispose();
    this.scene.traverse((o) => {
      if (!(o instanceof THREE.Mesh)) return;
      o.geometry.dispose();
      (o.material as THREE.Material).dispose();
    });
  }
}

function many(g: THREE.BufferGeometry, seats: number[]) {
  const x = new THREE.InstancedBufferGeometry();
  x.index = g.index;
  for (const [k, v] of Object.entries(g.attributes)) x.setAttribute(k, v);
  x.setAttribute('aS', new THREE.InstancedBufferAttribute(new Float32Array(seats), 4));
  x.instanceCount = seats.length / 4;
  return x;
}
/** body, head, arms, card */
function fan() {
  const part = (g: THREE.BufferGeometry, k: number) => {
    const x = g.index ? g.toNonIndexed() : g;
    x.setAttribute('aPart', new THREE.Float32BufferAttribute(new Array(x.getAttribute('position').count).fill(k), 1));
    return x;
  };
  return mergeGeometries([
    part(new THREE.CylinderGeometry(0.26, 0.2, 0.85, 5, 1, true).scale(1, 1, 0.65).translate(0, 0.72, 0), 0),
    part(new THREE.IcosahedronGeometry(0.17, 0).scale(1, 1.2, 1).translate(0, 1.34, 0.02), 1),
    ...[-1, 1].map((s) => part(new THREE.CylinderGeometry(0.05, 0.07, 0.7, 4, 1, true).rotateZ(s * 0.12).translate(s * 0.27, 1.32, 0.1), 2)),
    part(new THREE.PlaneGeometry(0.64, 0.96), 3),
  ]);
}
/** kind 0 steps, 1 light band, 2 roof */
function stand() {
  const list: THREE.BufferGeometry[] = [], N = 120;
  const sweep = (kind: number, line: [number, number][]) => {
    const g = new THREE.PlaneGeometry(1, 1, N, line.length - 1), p = g.getAttribute('position'), u = g.getAttribute('uv');
    for (let i = 0; i < p.count; i++) {
      const j = line.length - 1 - Math.floor(i / (N + 1)), a = (u.getX(i) - 0.5) * 3.34, [r, y] = line[j];
      p.setXYZ(i, Math.sin(a) * r, y, -Math.cos(a) * r);
    }
    g.setAttribute('aKind', new THREE.Float32BufferAttribute(new Array(p.count).fill(kind), 1));
    list.push(g);
  };
  const row = (k: number, d = 0): [number, number] => {
    const p = seat(W / 2, k);
    return [Math.hypot(p.x, p.z) + d, p.y - 0.05];
  };
  sweep(0, Array.from({ length: 26 }, (_, i) => row(i, i === 25 ? 1 : 0)));
  sweep(0, Array.from({ length: 27 }, (_, i) => row(25.999 + i + 0.001, i === 26 ? 2 : 0)));
  sweep(0, [[39.4, 0], [39.4, 1.2]]);
  sweep(1, [[39.3, 1.2], [39.3, 3.1]]);
  const a = row(26);
  sweep(0, [[a[0] - 0.8, a[1] - 6.5], [a[0] - 1.0, a[1] - 2.4]]);
  sweep(1, [[a[0] - 1.1, a[1] - 2.4], [a[0] - 1.1, a[1] + 0.2]]);
  sweep(2, [[72, 59], [98, 55]]);
  return mergeGeometries(list);
}
