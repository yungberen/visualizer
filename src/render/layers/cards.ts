import * as THREE from 'three';
import type { AudioFeatures } from '../../audio/audioEngine';
import { COLS, JOKER, ROWS, drawPack, singing } from '../../cards/art';
import { HIGH, HOUSE, TALL, hop } from '../../cards/house';
import { clamp, lerp, rng, smoothstep } from '../../util/math';
import { Pass, makeRT } from '../pass';
import { PRINT_COMP } from './popup';

export const CARDS_CAMS = ['QUARTET', 'STACKS', 'HOUSE', 'STORM', 'CASCADE', 'WALL', 'TUNNEL', 'LEAVES'] as const;
export type CardsCam = (typeof CARDS_CAMS)[number];
const BANDS = 24, N = 520, FACE = HOUSE.length, STACK = 16, WX = 30, RING = 20, V = THREE.Vector3, Q = THREE.Quaternion, TAU = Math.PI * 2, SHOTS: CardsCam[] = ['STORM', 'CASCADE', 'WALL', 'TUNNEL'];
/** king of hearts, queen of spades, joker, jack of diamonds */
const BAND = [25, 11, JOKER, 49];
const FELT = new THREE.Color('#1fa86a'), DARK = new THREE.Color('#0b1a3a');

/** CARDS: one pack in ever new formations: a singing quartet, a house, and after the drop everything a card can do. */
export class Cards {
  cam: CardsCam = 'QUARTET';
  /** cards of the house that stand */
  standing = 0;
  pos = Array.from({ length: N }, () => new V());

  private time = 0;
  private beats = 0;
  private bars = 0;
  private camT = 0;
  private since = 9;
  private dropBeats = -1;
  private night = 0;
  private burst = false;
  private peak = 0.3;
  private bands = new Float32Array(BANDS);
  private kick = 0;
  private quat = Array.from({ length: N }, () => new Q());
  private size = new Float32Array(N).fill(1);
  private from = { pos: Array.from({ length: N }, () => new V()), quat: Array.from({ length: N }, () => new Q()), size: new Float32Array(N).fill(1) };
  private seed = Array.from({ length: N }, ((r) => () => r())(rng(52)));
  private flip = new Float32Array(N);
  /** cell of the picture, and how much the card is bent */
  private look = new THREE.InstancedBufferAttribute(new Float32Array(N * 2), 2);
  private mesh: THREE.InstancedMesh;
  private scene = new THREE.Scene();
  private camera = new THREE.PerspectiveCamera(36, 1, 0.1, 200);
  private floor: THREE.Mesh<THREE.PlaneGeometry, THREE.MeshStandardMaterial>;
  private sun = new THREE.DirectionalLight(0xffffff, 2.6);
  private sky = new THREE.HemisphereLight(0xffffff, 0x9fc4ae, 1.5);
  private candle = new THREE.PointLight(0xffa04a, 0, 40, 1.4);
  private wax: THREE.Group;
  private pack: THREE.Texture;
  private back = new THREE.Color();
  private rt = makeRT(2, 2, { samples: 4, depth: true, type: THREE.UnsignedByteType });
  private comp = new Pass(PRINT_COMP, { tMap: { value: this.rt.texture }, uFade: { value: 1 } }, { blending: THREE.AdditiveBlending, transparent: true });

  constructor() {
    this.pack = typeof document === 'undefined' ? new THREE.Texture() : new THREE.CanvasTexture(drawPack());
    this.pack.colorSpace = THREE.SRGBColorSpace;
    this.pack.anisotropy = 8;
    const g = new THREE.PlaneGeometry(1, TALL, 2, 10), m = new THREE.MeshStandardMaterial({ side: THREE.DoubleSide, roughness: 0.5 });
    g.setAttribute('aLook', this.look);
    m.onBeforeCompile = (s) => {
      s.uniforms.tPack = { value: this.pack };
      s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nattribute vec2 aLook; varying vec2 vC; varying float vCell;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvC = uv; vCell = aLook.x; transformed.z += aLook.y * position.y * position.y;');
      s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nuniform sampler2D tPack; varying vec2 vC; varying float vCell;').replace('#include <map_fragment>', `
        { vec2 p = (vC - 0.5) * vec2(1.0, ${TALL}), q = abs(p) - vec2(0.5, ${TALL / 2}) + 0.07; float edge = length(max(q, 0.0)) - 0.07; if (edge > 0.0) discard;
          if (gl_FrontFacing) { float cell = floor(vCell + 0.5); vec2 at = (vec2(mod(cell, ${COLS}.0), floor(cell / ${COLS}.0)) + vec2(vC.x, 1.0 - vC.y)) / vec2(${COLS}.0, ${ROWS}.0); vec2 a = vC / vec2(${COLS}.0, ${ROWS}.0); diffuseColor.rgb = textureGrad(tPack, vec2(at.x, 1.0 - at.y), dFdx(a), dFdy(a)).rgb; diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.05, 0.04, 0.06), 0.75 * smoothstep(-0.014, -0.007, edge)); }
          else { // the back: a red lattice with an eye in the middle
            vec3 red = vec3(0.60, 0.012, 0.03), paper = vec3(0.93, 0.88, 0.78); float aa = fwidth(p.y) * 1.2 + 0.001; vec2 k = abs(fract(vec2(p.x + p.y, p.x - p.y) * 5.0) - 0.5); float l = min(k.x, k.y) / 5.0; vec3 c = mix(paper, red, smoothstep(0.012 - aa, 0.012 + aa, l)); c = mix(c, paper, smoothstep(aa, -aa, length(k - 0.5) / 5.0 - 0.03));
            float e = length(p); c = mix(c, red, smoothstep(aa, -aa, e - 0.27)); c = mix(c, paper, smoothstep(aa, -aa, abs(e - 0.22) - 0.012)); c = mix(c, paper, smoothstep(aa, -aa, max(length(p - vec2(0.0, 0.10)), length(p + vec2(0.0, 0.10))) - 0.18)); c = mix(c, red, smoothstep(aa, -aa, e - 0.06)); diffuseColor.rgb = mix(paper, c, smoothstep(-0.045 + aa, -0.045 - aa, edge)); } }`);
    };
    this.mesh = new THREE.InstancedMesh(g, m, N);
    this.mesh.frustumCulled = false;
    this.mesh.castShadow = this.mesh.receiveShadow = true;
    this.floor = new THREE.Mesh(new THREE.PlaneGeometry(240, 240).rotateX(-Math.PI / 2), new THREE.MeshStandardMaterial({ color: FELT, roughness: 1 }));
    this.floor.receiveShadow = true;
    this.floor.material.onBeforeCompile = (s) => {
      s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nvarying vec2 vF;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvF = position.xz;');
      s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec2 vF; float fh(vec2 p){ vec3 q = fract(vec3(p.xyx) * .1031); q += dot(q, q.yzx + 33.33); return fract((q.x + q.y) * q.z); }').replace('#include <map_fragment>', 'diffuseColor.rgb *= 0.90 + 0.20 * fh(floor(vF * 70.0)) * smoothstep(0.06, 0.01, fwidth(vF.x));');
    };
    const stick = new THREE.Mesh(new THREE.CylinderGeometry(0.22, 0.24, 1.5, 24).translate(0, 0.75, 0), new THREE.MeshStandardMaterial({ color: '#fff1d6', emissive: '#ff9a3c', emissiveIntensity: 0.35, roughness: 0.6 })), flame = new THREE.Mesh(new THREE.SphereGeometry(0.15, 16, 12).scale(0.75, 2, 0.75).translate(0, 1.85, 0), new THREE.MeshBasicMaterial({ color: new THREE.Color(1, 0.75, 0.3) }));
    this.wax = new THREE.Group().add(stick, flame);
    this.wax.position.set(2.4, 0, 0.6);
    this.scene.add(this.mesh, this.floor, this.sun, this.sun.target, this.sky, this.candle, this.wax);
    this.scene.fog = new THREE.Fog(0, 24, 70);
    this.sun.castShadow = true;
    this.sun.shadow.mapSize.set(2048, 2048);
    this.sun.shadow.normalBias = 0.02;
    this.sun.shadow.bias = -0.0006;
    this.sun.shadow.radius = 5;
    Object.assign(this.sun.shadow.camera, { left: -15, right: 15, top: 16, bottom: -8, near: 1, far: 60 });
    this.place(0, 0);
  }

  update(a: AudioFeatures, dt: number, aspect: number, _fg: THREE.Color, _accent: THREE.Color, _accent2: THREE.Color, opacity: number, safe: boolean) {
    dt = Math.min(dt, 0.05);
    const ease = (from: number, to: number, tau: number) => lerp(from, to, 1 - Math.exp(-dt / tau)), beat = (dt * clamp(a.bpm || 120, 60, 200)) / 60, build = a.state === 'build' ? a.buildup : 0, drop = a.state === 'drop', rest = a.state === 'breakdown';
    this.kick = a.kick * (safe ? 0.7 : 1);
    this.time += dt;
    this.camT += dt;
    this.beats += beat;
    this.since += beat;
    this.peak = Math.max(this.peak * Math.exp(-dt / 6), 0.25);
    for (let i = 0; i < BANDS; i++) {
      const s = a.spectrum[Math.floor(100 * (i / BANDS) ** 1.5)];
      this.peak = Math.max(this.peak, s);
      const v = smoothstep(0.2, 1, s / this.peak);
      this.bands[i] = ease(this.bands[i], v, v > this.bands[i] ? 0.03 : 0.18);
    }
    if (a.dropHit || (drop && this.dropBeats < 0)) this.dropBeats = 0;
    else if (drop) this.dropBeats += beat;
    else this.dropBeats = -1;
    this.standing = build ? Math.max(this.standing, FACE * smoothstep(0, 0.94, build)) : drop || rest ? 0 : Math.max(0, this.standing - dt * 60);

    if (a.barHit) this.bars++;
    if (drop) this.setCam(SHOTS[Math.floor(this.dropBeats / 8) % 4]);
    else if (rest) this.setCam('LEAVES');
    else if (build) this.setCam('HOUSE');
    else if (this.cam !== 'QUARTET' && this.cam !== 'STACKS') this.setCam('QUARTET');
    else if (this.bars >= 4 && this.camT > 7) this.setCam(this.cam === 'QUARTET' ? 'STACKS' : 'QUARTET');
    this.place(a.bass, dt);

    this.night = ease(this.night, rest ? 1 : 0, drop ? 0.1 : 0.6);
    const n = this.night, open = this.cam === 'WALL' || this.cam === 'TUNNEL' || this.cam === 'CASCADE';
    this.floor.visible = !open;
    this.back.copy(FELT).lerp(DARK, n).multiplyScalar(open ? 0.75 : lerp(1.05, 0.5, n));
    if (this.cam === 'TUNNEL') this.back.multiplyScalar(0.35);
    (this.scene.fog as THREE.Fog).color.copy(this.back);
    (this.scene.fog as THREE.Fog).far = this.cam === 'TUNNEL' ? 42 : 70;
    this.floor.material.color.copy(FELT).lerp(DARK, n);
    this.sun.intensity = open ? 2.0 : lerp(this.cam === 'STORM' ? 3.4 : 2.7, 0.3, n);
    this.sky.intensity = open ? 1.3 : lerp(this.cam === 'STORM' ? 2.6 : 1.8, 0.5, n);
    this.sun.castShadow = !open;
    // in front of the wall the light comes from us
    if (open) this.sun.position.set(3, 4, 14);
    else this.sun.position.set(-7, 15, 10);
    this.candle.intensity = n * 60 * (0.8 + 0.3 * Math.sin(this.time * 11) * Math.sin(this.time * 7.3) + 0.6 * a.bass);
    this.candle.position.set(2.4, 2.3, 0.9);
    this.wax.visible = n > 0.05;
    this.comp.u.uFade.value = opacity;
    this.aim(aspect);
  }
  private setCam(c: CardsCam) {
    if (this.cam === c) return;
    this.pos.forEach((p, i) => {
      this.from.pos[i].copy(p);
      this.from.quat[i].copy(this.quat[i]);
    });
    this.from.size.set(this.size);
    this.burst = this.cam === 'HOUSE' && c === 'STORM';
    this.since = (c === 'QUARTET' && this.cam === 'STACKS') || c === 'STACKS' ? 9 : 0;
    this.cam = c;
    this.camT = 0;
    this.bars = 0;
  }

  /** every card to its place in the present formation, on the way there from the last one */
  private place(bass: number, dt: number) {
    const e = smoothstep(0, this.burst ? 2.2 : 1.3, this.since), p = new V(), q = new Q(), r = new THREE.Euler(), m = new THREE.Matrix4(), s = new V();
    for (let i = 0; i < N; i++) {
      p.set(0, 0, 0);
      r.set(0, 0, 0, 'XYZ');
      const seed = this.seed[i], out = { size: 1, cell: i % 52, bend: 0 };
      if (this.cam === 'STORM') this.storm(i, seed, p, r, out);
      else if (this.cam === 'CASCADE') this.cascade(i, p, r, out);
      else if (this.cam === 'WALL') this.wall(i, p, r, out, dt);
      else if (this.cam === 'TUNNEL') this.tunnel(i, p, r, out);
      else if (this.cam === 'LEAVES') this.leaves(i, seed, p, r, out);
      else this.table(i, seed, p, r, out, bass);
      q.setFromEuler(r);
      if (e < 1) {
        const a = this.from.pos[i];
        q.copy(this.quat[i].copy(this.from.quat[i]).slerp(q, e));
        p.lerpVectors(a, p, e);
        if (this.burst) {
          const k = Math.sin(Math.PI * Math.min(1, e * 1.0)) * 5;
          p.x += (a.x + (seed - 0.5) * 3) * 0.35 * k;
          p.y += (0.4 + seed) * k * 0.6;
          p.z += (((seed * 13) % 1) - 0.4) * 2.2 * k;
        }
        out.size = lerp(this.from.size[i], out.size, e);
      }
      this.pos[i].copy(p);
      this.quat[i].copy(q);
      this.size[i] = out.size;
      this.mesh.setMatrixAt(i, m.compose(p, q, s.setScalar(out.size)));
      this.look.setXY(i, out.cell, out.bend);
    }
    this.mesh.instanceMatrix.needsUpdate = this.look.needsUpdate = true;
  }

  private table(i: number, seed: number, p: THREE.Vector3, r: THREE.Euler, out: { size: number; cell: number; bend: number }, bass: number) {
    const t = this.beats, up = this.cam === 'HOUSE' || this.standing > 0;
    if (i < FACE) {
      // the pack waits at the side, until each card has its turn
      const h = HOUSE[i], w = smoothstep(0, 1, clamp((this.standing - i) / 7 + 0.001)), sway = 0.02 * h.y * h.y * 0.16 * Math.sin(t * Math.PI * 0.5) * (0.5 + bass);
      p.set(lerp(-7.2, h.x + sway, w), lerp(0.02 + i * 0.013, h.y + 0.02, w) + 3.4 * Math.sin(Math.PI * w), lerp(2.2, 0, w));
      r.set(lerp(Math.PI / 2, 0, w), lerp(0, Math.PI / 2, w) + Math.sin(Math.PI * w) * 2, 0, 'ZYX');
      r.z = -h.tilt * w - sway * 0.1;
      out.cell = (i * 7) % 52;
    } else if (i < FACE + 4) {
      const k = i - FACE, v = this.bands[[2, 9, 15, 20][k]], hopY = Math.abs(Math.sin(Math.PI * (t + (k % 2) * 0.5))) * 0.55 * (0.25 + v), side = up ? 1 : 0, x = [-4.4, -1.5, 1.45, 4.35][k];
      out.size = lerp(2.5, 1.9, side);
      p.set(lerp(x, x < 0 ? x - 2.4 : x + 2.4, side), (out.size * TALL) / 2 + hopY, lerp(1.4, 3.2, side));
      r.set(-0.07, 0.28 * Math.sin(t * Math.PI * 0.25 + k) - x * 0.05 * (1 + side * 1.5), 0.10 * Math.sin(Math.PI * (t + k * 0.5)) * (0.4 + v));
      out.cell = v > 0.42 || this.kick * (k ? 0 : 1) > 0.5 ? singing(BAND[k]) : BAND[k];
      out.bend = 0.10 * Math.sin(Math.PI * 2 * (t + k * 0.25)) * (0.3 + v);
    } else if (i < FACE + 4 + BANDS * STACK) {
      // an accordion of cards for every band
      const k = i - FACE - 4, b = Math.floor(k / STACK), j = k % STACK, v = this.bands[b];
      p.set((b - 11.5) * 1.12, 0.03 + j * (0.02 + 0.27 * v), -4.2 + 0.05 * Math.sin(j * 2 + b));
      r.set(-Math.PI / 2 + 0.55, 0, 0.10 * Math.sin(j * 1.3 + b * 2 + t) * v);
      out.cell = (b * 13 + j * 5) % 52;
    } else {
      const k = i - FACE - 4 - BANDS * STACK;
      p.set(7.4 + 0.02 * seed, 0.02 + k * 0.013, 2.4);
      r.set(Math.PI / 2, 0, 0.3 + 0.05 * seed);
    }
  }

  private storm(i: number, seed: number, p: THREE.Vector3, r: THREE.Euler, out: { size: number; cell: number }) {
    const t = this.time, y = (((i / N) * 15 + t * (1.2 + seed)) % 15 + 15) % 15, wide = 1.2 + 0.42 * y + 1.6 * seed + 0.8 * this.bands[i % BANDS], w = seed * TAU * 5 + t * (4.6 - 0.16 * y), star = i % 37 === 0;
    p.set(Math.sin(w) * wide + 0.8 * Math.sin(y * 0.5 + t), y - 1, Math.cos(w) * wide);
    r.set(0.5 * Math.sin(t * 5 + i), w + 0.4, 0.6 * Math.sin(t * 3.1 + i * 2), 'YXZ');
    if (star) {
      const k = (i / 37) % 4 | 0;
      out.size = 2.2;
      out.cell = this.kick > 0.4 ? singing(BAND[k]) : BAND[k];
      r.set(0, w, 0.2 * Math.sin(t * 3));
    }
  }

  /** everybody knows it, nobody has seen it dance */
  private cascade(i: number, p: THREE.Vector3, _r: THREE.Euler, out: { size: number; cell: number }) {
    const many = 65, h = Math.floor(i / many), j = i % many, b = this.dropBeats % 8, start = h * 0.75, T = ((b - start) / 2.1), t = Math.min(j * 0.036, Math.max(0, T)), seed = this.seed[h * 11 + 3], x0 = (h % 4) * 2.6 - 3.9, k = hop(h % 2 ? 0.5 + seed / 2 : seed / 2, t, -3.6, 4.0, 4.2);
    p.set(x0 + k.x, k.y, h * 0.8 + j * 0.008 - 3);
    out.size = 1.75;
    const card = [25, 11, 49, 38, 12, 24, 36, 51][h];
    out.cell = Math.floor(this.beats * 2 + h) % 2 ? singing(card) : card;
  }

  private wall(i: number, p: THREE.Vector3, r: THREE.Euler, out: { cell: number }, dt: number) {
    const x = i % WX, y = Math.floor(i / WX), cx = x - (WX - 1) / 2, cy = y - 8, b = this.dropBeats % 8, mode = b < 3 ? 0 : b < 5.5 ? 1 : 2;
    let on = false;
    if (mode === 0) on = Math.abs(cy) <= 8.5 * this.bands[Math.min(BANDS - 1, Math.floor(Math.abs(cx) * 1.6))];
    else if (mode === 1) {
      const s = 5.4 + 1.3 * this.kick, u = Math.abs(cx * 1.06) / s, w = (cy * 1.47 + 1.4) / s;
      on = u * u + (w - 1.15 * Math.sqrt(u)) ** 2 < 1;
    } else on = Math.sin(Math.hypot(cx, cy * 1.4) * 0.95 - this.beats * Math.PI) > 0.1;
    this.flip[i] += ((on ? 1 : 0) - this.flip[i]) * (1 - Math.exp(-dt / 0.055));
    const f = this.flip[i];
    p.set(cx * 1.06, cy * 1.47, 0.9 * Math.sin(Math.PI * f) + 0.5 * Math.sin(cx * 0.35 + this.time * 2) * 0.6);
    r.set(0, Math.PI * (1 - f), 0);
    // faces of the pack in order: a row is a suit
    out.cell = (x + (y % 4) * 13) % 52;
  }

  private tunnel(i: number, p: THREE.Vector3, r: THREE.Euler, out: { cell: number; size: number; bend: number }) {
    const ring = Math.floor(i / RING), k = i % RING, z = (((ring * 1.6 - this.time * 13) % 41.6) + 41.6) % 41.6, id = Math.round((z + this.time * 13) / 1.6), w = (k / RING) * TAU + id * 0.09 + 0.35 * Math.sin(this.time * 0.8), v = this.bands[(id * 5 + (k % 2) * 7) % BANDS], R = 3.9 - 0.9 * v, wave = smoothstep(0.55, 1, Math.sin(id * 0.7 + this.beats * Math.PI + k * TAU / RING));
    p.set(Math.sin(w) * R + 1.5 * Math.sin(z * 0.07 + this.time * 0.7), Math.cos(w) * R + 1.2 * Math.cos(z * 0.06 + this.time * 0.6), 6 - z);
    r.set(0, 0, -w + Math.PI, 'ZYX');
    r.x = -Math.PI / 2 + 0.75;
    r.y = Math.PI * wave;
    out.size = 1.12;
    out.cell = id % 4 === 0 ? (k % 4 === 0 && this.kick > 0.4 ? singing(BAND[(k / 4) % 4 | 0]) : BAND[k % 4]) : (id * 13 + k) % 52;
  }

  private leaves(i: number, seed: number, p: THREE.Vector3, r: THREE.Euler, out: { size: number; cell: number; bend: number }) {
    const t = this.time;
    if (i === FACE + 2) {
      // the joker is the last one at the table
      out.size = 2.3;
      p.set(0.2, (2.3 * TALL) / 2 + 0.01, 0);
      r.set(-0.08, 0.25 + 0.2 * Math.sin(t * 0.5), 0.05 * Math.sin(this.beats * Math.PI * 0.5));
      out.cell = this.bands[6] > 0.45 ? singing(JOKER) : JOKER;
      return;
    }
    const lie = i % 3 === 0, w = seed * TAU * 9, d = 3 + 13 * ((seed * 31) % 1);
    p.set(Math.sin(w) * d, 0.012 + (i % 40) * 0.0012, Math.cos(w) * d * 0.8 - 3);
    r.set(lie ? Math.PI / 2 : -Math.PI / 2, 0, seed * 40);
    if (i % 5 === 1) {
      const fall = ((seed * 9 - t * 0.55) % 9 + 9) % 9;
      if (fall > 0.3) {
        p.y = fall;
        p.x += 1.1 * Math.sin(t * 1.2 + i);
        r.set(-Math.PI / 2 + 0.7 * Math.sin(t * 1.2 + i + 1.2), 0.5 * Math.sin(t * 0.9 + i), seed * 40 + t * 0.4);
        out.bend = 0.12;
      }
    }
  }

  private aim(aspect: number) {
    const c = this.camera, t = this.camT, look = new V(0, 1.7, 0), p = c.position, min = this.cam === 'WALL' || this.cam === 'CASCADE' ? 1.5 : 1.35;
    let fov = 36;
    if (this.cam === 'STACKS') {
      p.set(lerp(-9, 8, smoothstep(0, 9, t)), 2.7, 0.5);
      look.set(lerp(-4.5, 3.5, smoothstep(0, 9, t)), 1.15, -4.2);
      fov = 44;
    } else if (this.cam === 'HOUSE') {
      const h = (this.standing / FACE) * HIGH, w = 1.0 - 0.07 * t;
      p.set(Math.sin(w) * lerp(9, 17, h / HIGH), 1.6 + h * 0.62, Math.cos(w) * lerp(9, 17, h / HIGH));
      look.set(0, Math.max(1.3, h * 0.52), 0);
      fov = 40;
    } else if (this.cam === 'STORM') {
      const w = 0.5 + 0.35 * t;
      p.set(Math.sin(w) * 18, 2.2 + 0.8 * t, Math.cos(w) * 18);
      look.set(0, 5.2, 0);
      fov = 48;
    } else if (this.cam === 'CASCADE') {
      p.set(0, 0.3, 19);
      look.set(0, 0.3, 0);
      fov = 30;
    } else if (this.cam === 'WALL') {
      p.set(5 * Math.sin(t * 0.5), 2.5 * Math.sin(t * 0.37), 25 - 0.7 * t);
      look.set(0, 0, 0);
      fov = 44;
    } else if (this.cam === 'TUNNEL') {
      p.set(1.5 * Math.sin(this.time * 0.7), 1.2 * Math.cos(this.time * 0.6), 6);
      look.set(1.5 * Math.sin(0.9 + this.time * 0.7), 1.2 * Math.cos(0.8 + this.time * 0.6), -7);
      fov = 70;
    } else if (this.cam === 'LEAVES') {
      p.set(2.5 * Math.sin(t * 0.13), 2.6 + 0.04 * t, 10.5 - 0.1 * t);
      look.set(0.7, 1.7, 0);
      fov = 40;
    } else {
      p.set(1.6 * Math.sin(this.time * 0.23), 3.1, 14.6);
      look.set(0, 2.1, 0);
    }
    c.fov = Math.min(92, (Math.atan(Math.tan((fov * Math.PI) / 360) * Math.max(1, min / aspect)) * 360) / Math.PI);
    c.aspect = aspect;
    c.updateProjectionMatrix();
    c.lookAt(look);
    if (this.cam === 'TUNNEL') c.rotateZ(0.5 * Math.sin(this.time * 0.6));
    c.updateMatrixWorld();
  }

  render(r: THREE.WebGLRenderer, target: THREE.WebGLRenderTarget) {
    if (this.rt.width !== target.width || this.rt.height !== target.height) this.rt.setSize(target.width, target.height);
    const old = r.getClearColor(new THREE.Color()), alpha = r.getClearAlpha(), was = r.shadowMap.enabled, type = r.shadowMap.type;
    r.shadowMap.enabled = true;
    r.shadowMap.type = THREE.PCFShadowMap;
    r.setRenderTarget(this.rt);
    r.setClearColor(this.back, 1);
    r.clear();
    r.render(this.scene, this.camera);
    r.setClearColor(old, alpha);
    r.shadowMap.enabled = was;
    r.shadowMap.type = type;
    this.comp.render(r, target, 0, false);
  }

  dispose() {
    for (const o of [this.rt, this.comp, this.pack, this.sun]) o.dispose();
    this.scene.traverse((o) => {
      if (!(o instanceof THREE.Mesh)) return;
      o.geometry.dispose();
      (o.material as THREE.Material).dispose();
    });
  }
}
