import * as THREE from 'three';
import type { AudioFeatures } from '../../audio/audioEngine';
import { BLUE, DOODLES, FORMULAS, GREEN, PINK, Pen, WHITE, YELLOW, cat, drummer, guitarist, mouthAt, singer, type Ears, type Pt } from '../../chalk/draw';
import { clamp, lerp, smoothstep } from '../../util/math';
import { Pass, Swap, makeRT } from '../pass';
import { BOARD_FRAG, DUST_FRAG, STROKE_FRAG, STROKE_VERT } from './chalkShaders';
import { PRINT_COMP } from './popup';

export const CHALK_CAMS = ['BOARD', 'STAGE', 'DIVE', 'MOON'] as const;
export type ChalkCam = (typeof CHALK_CAMS)[number];
const MAX = 9000, BANDS = 24, FAR = 95, GAP = 4;
/** beats from one mouth to the next */
const TRIP = 16;
const INKS = ['#f3f1e8', '#ffdd6b', '#ff8aa6', '#86ccff', '#a3ea8a'].map((c) => new THREE.Color(c));
const BOARDS = ['#3f8f6c', '#59606e', '#2264a3', '#a03c62'].map((c) => new THREE.Color(c)), MOONLIT = new THREE.Color('#2a4170');
const hash = (n: number) => Math.abs(Math.sin(n * 127.1 + 311.7) * 43758.5453) % 1;

/** CHALK: a band drawn on the blackboard; at the drop the camera flies into the singer's mouth, at night a sponge clears all. */
export class Chalk {
  cam: ChalkCam = 'BOARD';
  /** beats since the drop */
  trip = 0;
  /** the sponge: 0 starts, 1 all is clean, -1 not needed */
  wipe = -1;
  strokes = 0;

  private time = 0;
  private beats = 0;
  private bars = 0;
  private camT = 0;
  private next = 0;
  private seed = 0;
  private drawn = 0;
  private build = 0;
  private mode: 'board' | 'dive' | 'moon' = 'board';
  private rest = 0;
  private flown = 0;
  private night = 0;
  private peak = 0.3;
  private bands = new Float32Array(BANDS);
  private ears: Ears = { beat: 0, kick: 0, snare: 0, hat: 0, voice: 0, bass: 0, wave: new Float32Array(1024), bands: this.bands };
  private pen = new Pen();
  private scene = new THREE.Scene();
  private camera = new THREE.PerspectiveCamera(40, 1, 0.05, 400);
  private geo = new THREE.InstancedBufferGeometry();
  private a = new THREE.InstancedBufferAttribute(new Float32Array(MAX * 4), 4);
  private b = new THREE.InstancedBufferAttribute(new Float32Array(MAX * 4), 4);
  private c = new THREE.InstancedBufferAttribute(new Float32Array(MAX * 3), 3);
  private chalk: THREE.ShaderMaterial;
  private lines = makeRT(2, 2, { type: THREE.UnsignedByteType });
  private dust = new Swap(2, 2, { type: THREE.HalfFloatType });
  private out = makeRT(2, 2);
  private rub: Pass;
  private board: Pass;
  private comp = new Pass(PRINT_COMP, { tMap: { value: this.out.texture }, uFade: { value: 1 } }, { blending: THREE.AdditiveBlending, transparent: true });

  constructor() {
    this.geo.setAttribute('position', new THREE.Float32BufferAttribute([-1, -1, 0, 1, -1, 0, 1, 1, 0, -1, 1, 0], 3));
    this.geo.setIndex([0, 1, 2, 0, 2, 3]);
    this.geo.setAttribute('aA', this.a);
    this.geo.setAttribute('aB', this.b);
    this.geo.setAttribute('aC', this.c);
    this.chalk = new THREE.ShaderMaterial({
      vertexShader: STROKE_VERT, fragmentShader: STROKE_FRAG, depthTest: false, depthWrite: false, transparent: true, side: THREE.DoubleSide,
      blending: THREE.CustomBlending, blendEquation: THREE.MaxEquation, blendSrc: THREE.OneFactor, blendDst: THREE.OneFactor,
      uniforms: { uSeed: { value: 0 }, uAspect: { value: 1 }, uPulse: { value: 1 }, uNear: { value: 0.25 }, uFar: { value: FAR }, uThick: { value: 0.05 }, uCell: { value: 2 }, uWipe: { value: -1 }, uInk: { value: INKS } },
    });
    const m = new THREE.Mesh(this.geo, this.chalk);
    m.frustumCulled = false;
    this.scene.add(m);
    this.rub = new Pass(DUST_FRAG, { tOld: { value: null }, tNew: { value: this.lines.texture }, uPx: { value: new THREE.Vector2() }, uKeep: { value: 0.96 }, uAdd: { value: 0.5 }, uGrow: { value: 1 } });
    this.board = new Pass(BOARD_FRAG, { tChalk: { value: this.lines.texture }, tDust: { value: null }, uBoard: { value: BOARDS[0].clone() }, uEye: { value: this.camera.position }, uSponge: { value: new THREE.Vector3() }, uRay: { value: new THREE.Matrix4() }, uIn: { value: 0 }, uWipe: { value: -1 }, uDry: { value: 0 }, uKick: { value: 0 }, uCell: { value: 2 }, uTime: { value: 0 }, uNight: { value: 0 } });
  }

  update(a: AudioFeatures, dt: number, aspect: number, _fg: THREE.Color, accent: THREE.Color, _accent2: THREE.Color, opacity: number, safe: boolean) {
    dt = Math.min(dt, 0.05);
    const ease = (from: number, to: number, tau: number) => lerp(from, to, 1 - Math.exp(-dt / tau)), beat = (dt * clamp(a.bpm || 120, 60, 200)) / 60, u = this.board.u, e = this.ears;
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
    Object.assign(e, { beat: this.beats, kick: a.kick * (safe ? 0.7 : 1), snare: a.snare, hat: a.hat, voice: ease(e.voice, clamp(a.mid * 1.6), 0.06), bass: a.bass, wave: a.waveL });

    const want = a.state === 'drop' ? 'dive' : a.state === 'breakdown' ? 'moon' : 'board';
    if (want !== this.mode) {
      if (want === 'dive') this.trip = this.flown = 0;
      if (want === 'moon') this.rest = 0;
      // after the night the band is drawn again
      if (want === 'board') this.drawn = 0;
      this.mode = want;
      this.next = 0;
    }
    if (a.dropHit) this.trip = this.flown = 0;
    this.drawn = Math.min(1, this.drawn + dt / 4);
    this.build = ease(this.build, a.state === 'build' ? a.buildup : 0, 0.1);
    this.night = ease(this.night, want === 'moon' ? 1 : 0, 0.7);
    if (want === 'dive') {
      this.trip += beat;
      this.flown += dt * (15 + 13 * e.kick + 10 * a.bass) * smoothstep(0.6, 2.2, this.trip);
    }
    if (want === 'moon') this.rest += beat;
    this.wipe = want === 'moon' ? clamp((this.rest - 0.5) / 4.5) : -1;

    if (a.barHit) this.bars++;
    if (want === 'dive') this.setCam('DIVE');
    else if (want === 'moon') this.setCam('MOON');
    else if (this.cam === 'DIVE' || this.cam === 'MOON') this.setCam('BOARD');
    else if (a.state === 'build' ? this.cam !== 'BOARD' : this.bars >= 4 && this.camT > 7) this.setCam(this.cam === 'BOARD' ? 'STAGE' : 'BOARD');

    // drawings are made anew twelve times a second, like in a film drawn by hand
    this.next -= dt;
    if (this.next <= 0) {
      this.next = Math.max(0, this.next + 1 / 12);
      this.seed = (this.seed + 0.618) % 7;
      this.draw();
    }
    this.aim(aspect);

    const s = this.chalk.uniforms;
    s.uSeed.value = this.seed;
    s.uAspect.value = aspect;
    s.uPulse.value = 1 + 0.45 * e.kick;
    s.uWipe.value = this.wipe;
    s.uThick.value = this.flown > 2 && this.mode === 'dive' ? 0.013 : 0.05;
    s.uNear.value = this.flown > 2 && this.mode === 'dive' ? 1.1 : 0.25;
    const inside = this.camera.position.z < 0.02, page = inside ? 1 + (Math.floor(this.trip / TRIP) % 3) : 0;
    (u.uBoard.value as THREE.Color).lerp(this.night > 0.5 ? MOONLIT : BOARDS[page], 1 - Math.exp(-dt / (inside ? 0.12 : 0.4))).lerp(accent, 0.004);
    u.uIn.value = inside ? 1 : 0;
    u.uNight.value = this.night;
    u.uWipe.value = this.wipe;
    u.uDry.value = want === 'moon' ? smoothstep(5, 14, this.rest) : 1;
    const w = this.wipe * 3, row = Math.min(2, Math.floor(w)), x = w - row;
    (u.uSponge.value as THREE.Vector3).set((row % 2 ? 1 - x : x) * 16 - 8, 3 - row * 3 + 0.25 * Math.sin(this.time * 17), this.wipe > 0 && this.wipe < 1 ? 1 : 0);
    this.rub.u.uKeep.value = inside ? 0.8 : 0.955;
    this.rub.u.uAdd.value = inside ? 0.35 : 0.5;
    this.rub.u.uGrow.value = inside ? 1.02 : 1;
    this.comp.u.uFade.value = opacity;
  }
  private fresh = true;
  private setCam(c: ChalkCam) {
    if (this.cam === c) return;
    this.cam = c;
    this.camT = 0;
    this.bars = 0;
    // an old picture from another place would be a ghost
    this.fresh = c !== 'DIVE';
  }

  private draw() {
    const p = this.pen, e = this.ears;
    p.strokes = [];
    let old = 0;
    if (this.mode === 'dive') {
      if (this.trip < 2.4) this.band(p, 1);
      if (this.trip > 0.4) this.inside(p, e);
    } else if (this.mode === 'moon') {
      if (this.wipe < 1) this.leftovers(p);
      old = p.strokes.length;
      if (this.rest > 5) this.moon(p, e);
    } else this.band(p, this.drawn);
    let n = 0;
    p.strokes.forEach((s, i) => {
      for (let k = 1; k < s.p.length && n < MAX; k++, n++) {
        const [x, y, z = 0] = s.p[k - 1], [u, v, w = 0] = s.p[k];
        this.a.setXYZW(n, x, y, z, s.w);
        this.b.setXYZW(n, u, v, w, s.w);
        this.c.setXYZ(n, s.c, s.shake, i < old ? 1 : 0);
      }
    });
    this.geo.instanceCount = this.strokes = n;
    for (const x of [this.a, this.b, this.c]) x.needsUpdate = true;
  }

  /** the whole class: band, formulas, and more and more of them */
  private band(p: Pen, done: number) {
    const e = this.ears, b = this.build, start = p.strokes.length;
    p.at(0, 0, 0, 1).line([[-7.6, -3.25], [-2, -3.32], [3, -3.22], [7.6, -3.3]], WHITE, 0.07);
    drummer(p.at(-4.4, -3.2, 0, 1.4), e);
    singer(p.at(0, -3.2, 0, 1.45), e, clamp(0.15 + 0.9 * e.voice + b * 0.6), b);
    guitarist(p.at(3.7, -3.2, 0, 1.4), e);
    cat(p.at(6.5, -3.2, 0, 0.95), e);
    p.cut(start, done * 1.15);
    // the sound is the line that the teacher drew
    p.at(0, 3.35);
    p.line(Array.from({ length: 97 }, (_, i) => [-7.2 + i * 0.15, clamp((e.wave[i * 10] ?? 0) * 1.5, -0.8, 0.8) * Math.sin((i / 96) * Math.PI)] as Pt), YELLOW, 0.075, 0.6);
    // notes come out of the mouth
    for (let i = 0; i < 4; i++) {
      const t = (this.beats * 0.5 + i / 4) % 1;
      DOODLES[2](p.at((i % 2 ? 1 : -1) * (0.9 + t * 1.6), 1.4 + t * 1.4 + 0.2 * Math.sin(t * 9), 0, 0.12 + 0.3 * t * (1 - b * 0.4), 0.3 * Math.sin(t * 7)), e);
    }
    const spots: Pt[] = [[-7.3, 1.7], [4.7, 1.7], [-7.3, 0.6], [5.2, 0.5], [-2.7, 2.2], [1.55, 2.35], [-6.9, -4.2], [1.0, -4.2], [-2.6, -4.15], [4.9, -4.2], [-7.4, 2.5], [4.6, 2.5]];
    const turn = Math.floor(this.beats / 32);
    spots.forEach(([x, y], i) => {
      const from = p.strokes.length, show = i < 3 ? ((this.beats / 32) % 1) * 5 - i * 0.6 : (b * 1.15 - i * 0.06) * 6;
      if (show <= 0) return;
      const t = FORMULAS[(i + turn * 3) % FORMULAS.length], h = Math.min(0.42 + 0.05 * (i % 3), 2.9 / (t.length * 0.9));
      p.at(x, y).text(t, 0, 0, h, [WHITE, BLUE, PINK, GREEN, YELLOW][i % 5], 0.045);
      p.cut(from, show);
    });
    if (b > 0.55) {
      const from = p.strokes.length, left = Math.max(1, Math.ceil((1 - b) / 0.15)), t = ((1 - b) / 0.15) % 1;
      p.at(0, 0, 0, 1).text(String(left), -1.1, -1.4, 4.6, YELLOW, 0.2);
      p.cut(from, (1 - t) * 3);
    }
  }

  /** the world behind the board: a throat of rings, and everything that was ever drawn */
  private inside(p: Pen, e: Ears) {
    const z0 = -this.flown, first = Math.floor(this.flown / GAP), leg = Math.floor(this.trip / TRIP), left = TRIP - (this.trip % TRIP), city = leg % 2 === 1;
    for (let i = 0; i < 22; i++) {
      const k = first + i, z = -k * GAP - 3, c = [WHITE, BLUE, PINK, YELLOW, GREEN][k % 5], turn = hash(k) * 6.28;
      if (!city) {
        // a ring that is the spectrum, twice, so that it closes
        p.at(0, 0, z, 1).line(Array.from({ length: 49 }, (_, j) => {
          const w = (j / 48) * 6.2832, q = Math.abs(((j / 24) % 2) - 1) * (BANDS - 1.01), f = Math.floor(q), r = 6.4 + 0.5 * Math.sin(w * 3 + k) - 3.4 * lerp(this.bands[f], this.bands[f + 1], q - f) * (0.4 + 0.6 * hash(k * 3.3));
          return [Math.cos(w + 1.571) * r * 1.25, Math.sin(w + 1.571) * r] as Pt;
        }), c, 0.09);
        if (k % 2) for (let j = 0; j < 6; j++) {
          const w = turn + j * 1.047;
          p.line([[Math.cos(w) * 8.2, Math.sin(w) * 6.6], [Math.cos(w + 0.08) * 8.2, Math.sin(w + 0.08) * 6.6, -GAP * 0.8]], WHITE, 0.05);
        }
      } else {
        // a street; its houses are the equaliser
        for (const s of [-1, 1]) {
          const v = this.bands[(k * 5 + (s > 0 ? 3 : 0)) % BANDS], h = 1.6 + 8 * v, x = s * 5, w = s * 3, d = -GAP * 0.72;
          p.at(x, -3.2, z).line([[0, 0], [0, h], [w, h], [w, 0]], c, 0.09).line([[0, h], [0, h, d], [0, 0, d]], c, 0.07).line([[0, h], [w / 2, h + 1.1], [w, h]], YELLOW, 0.08);
          for (let f = 1; f < h - 0.6; f += 1.3) p.line([[0, f, d * 0.3], [0, f + 0.6, d * 0.3], [0, f + 0.6, d * 0.65], [0, f, d * 0.65], [0, f, d * 0.3]], YELLOW, 0.05);
        }
        p.at(0, -3.2, z).line([[0, 0], [0, 0, -GAP * 0.5]], WHITE, 0.12).line([[-3.8, 0], [-3.8, 0, -GAP]], WHITE, 0.06).line([[3.8, 0], [3.8, 0, -GAP]], WHITE, 0.06);
      }
      // in the street only what is near, above the houses, or it is a tangle
      if (k > 3 && (!city || i < 9)) {
        const x = (hash(k * 1.7) - 0.5) * 8, y = (hash(k * 2.9) - 0.5) * 5 + (city ? 5.5 : 0), near = Math.max(0, 1.6 - Math.hypot(x, y)), o = p.at(x + Math.sign(x) * near, y, z - 1.5, 0.95 + 0.4 * e.kick, 0.5 * Math.sin(this.beats * 0.7 + k));
        if (k % 4 === 3) o.text(FORMULAS[k % FORMULAS.length], -2, -0.3, 0.9, c, 0.08);
        else DOODLES[Math.floor(hash(k * 5.1) * DOODLES.length)](o, e);
      }
    }
    // band members as giants beside the road
    if (city) {
      const o = [drummer, guitarist][Math.floor(this.beats / 4) % 2];
      o(p.at(0, -3.2, z0 - 30, 3.6), e);
    }
    // the next mouth
    if (left < 7) {
      const s = 0.4 + 3.4 * (1 - left / 7) ** 2, z = z0 - 5 - left * 5, open = clamp(1.3 - left / 5) * 0.75 + 0.25 * e.voice, sing = 1 + 0.06 * e.kick;
      p.at(0, 0.9 * s, z, s * 2 * sing).round(0, 0.25, 1.5, 1.6, WHITE, 0.09).round(0, -0.45, 0.22 + 0.6 * open, 0.06 + 0.66 * open, PINK, 0.12);
      for (const k of [-1, 1]) p.round(k * 0.5, 0.75, 0.24, 0.32, WHITE, 0.08).round(k * 0.5, 0.7, 0.1, 0.14, BLUE, 0.1).bow([k * 0.75, 1.35], [k * 0.25, 1.3], k * 0.25, YELLOW, 0.09);
      p.line([[-0.4, -0.2 + 0.2 * open], [-0.15, -0.38 + 0.4 * open], [0.15, -0.38 + 0.4 * open], [0.4, -0.2 + 0.2 * open]], WHITE, 0.05);
    }
  }

  private leftovers(p: Pen) {
    const e = this.ears;
    DOODLES.forEach((d, i) => d(p.at(-6.6 + (i % 5) * 3.3, 2.6 - Math.floor(i / 5) * 4.6 + 0.5 * hash(i), 0, 1, hash(i * 3) - 0.5), e));
    p.at(0, 0).text('DROP!', -3.4, -1, 1.8, YELLOW, 0.12);
    FORMULAS.slice(0, 6).forEach((f, i) => p.at(-7.2 + (i % 3) * 5.2, i < 3 ? 1.0 : -4.1).text(f, 0, 0, 0.42, [WHITE, BLUE, PINK][i % 3], 0.05));
  }

  private moon(p: Pen, e: Ears) {
    const t = this.rest - 5, draw = (from: number, start: number, beats: number) => p.cut(from, (t - start) / beats);
    let from = p.strokes.length;
    // a moon that is the bed of the cat
    p.at(1.6, 0.9, 0, 1, 0.06 * Math.sin(this.beats * 0.4)).line(Array.from({ length: 45 }, (_, i) => {
      const w = 2.6 + (i / 44) * 4.3;
      return [Math.cos(w) * 2.5, Math.sin(w) * 2.5] as Pt;
    }), YELLOW, 0.1).line(Array.from({ length: 33 }, (_, i) => {
      const w = 2.6 + (i / 32) * 4.3, c = 1 - Math.sin((i / 32) * Math.PI) * 0.28;
      return [Math.cos(w) * 2.5 * c, Math.sin(w) * 2.5 * c + 0.0] as Pt;
    }), YELLOW, 0.07);
    for (let i = 5; i < 28; i++) {
      const w = 2.6 + (i / 32) * 4.3, c = 1 - Math.sin((i / 32) * Math.PI) * 0.25;
      p.line([[Math.cos(w) * 2.42, Math.sin(w) * 2.42], [Math.cos(w + 0.06) * 2.5 * c, Math.sin(w + 0.06) * 2.5 * c]], YELLOW, 0.045);
    }
    draw(from, 0, 3);
    from = p.strokes.length;
    cat(p.at(1.5, -0.95, 0, 1.15), e, true);
    draw(from, 2.5, 2.5);
    // stars, one for every note of the spectrum
    for (let i = 0; i < 26; i++) {
      const x = -7.4 + hash(i * 1.3) * 14.8, y = -0.4 + hash(i * 2.7) * 4.5, s = 0.1 + 0.34 * this.bands[(i * 7) % BANDS] + 0.05 * hash(i);
      if (t < 1 + i * 0.25 || Math.hypot(x - 1.6, y - 0.9) < 3) continue;
      if (i % 3) p.at(x, y, 0, 1).line([[-s, 0], [s, 0]], WHITE, 0.05).line([[0, -s], [0, s]], WHITE, 0.05);
      else DOODLES[0](p.at(x, y, 0, s * 1.2, hash(i) * 2), e);
    }
    // the sea is the sound, line behind line, and a small boat
    from = p.strokes.length;
    for (let r = 0; r < 6; r++) p.at(0, -2.1 - r * 0.42).line(Array.from({ length: 65 }, (_, i) => [-7.8 + i * 0.244, (0.16 + r * 0.05) * Math.sin(i * 0.4 + r * 1.9 + this.beats * 0.6 * (r % 2 ? 1 : -1)) + clamp((e.wave[(i * 14 + r * 90) % 1000] ?? 0) * 0.9, -0.4, 0.4)] as Pt), r % 3 ? BLUE : WHITE, 0.06);
    draw(from, 1, 4);
    from = p.strokes.length;
    const bx = -4.6 + 0.8 * Math.sin(this.beats * 0.09);
    p.at(bx, -2.0 + 0.14 * Math.sin(this.beats * 0.6), 0, 1, 0.1 * Math.sin(this.beats * 0.5)).line([[-1, 0.35], [-0.7, -0.15], [0.7, -0.15], [1, 0.35], [-1, 0.35]], PINK, 0.08).line([[0, 0.35], [0, 2]]).line([[0.08, 1.9], [0.95, 0.55], [0.08, 0.55]], WHITE).line([[-0.08, 1.6], [-0.7, 0.55], [-0.08, 0.55]], WHITE);
    draw(from, 4, 3);
  }

  private aim(aspect: number) {
    const c = this.camera, t = this.camT, k = c.position, tan = Math.tan((c.fov * Math.PI) / 360), full = Math.max(5.35 / tan, 9.0 / tan / aspect), look = new THREE.Vector3();
    c.up.set(0, 1, 0);
    if (this.cam === 'STAGE') {
      const x = 4.2 * Math.sin(t * 0.32);
      k.set(x * 1.25, -0.9, full * 0.62);
      look.set(x, -1.0, 0);
    } else if (this.cam === 'DIVE') {
      const [mx, my] = mouthAt(this.ears, 1), go = clamp(this.trip / 1.6), y = -3.2 + my * 1.45, x = mx * 1.45, q = go ** 3;
      if (this.flown < 0.01 || go < 1) {
        k.set(lerp(0, x, go), lerp(0, y, go), lerp(full * 0.96, -0.4, q));
        look.set(k.x, k.y, k.z - 10);
        this.enter.set(k.x, k.y);
      } else {
        const m = this.flown, calm = smoothstep(0, 25, m) * smoothstep(0, 5, TRIP - (this.trip % TRIP));
        k.set(lerp(this.enter.x, 1.3 * Math.sin(m * 0.045), smoothstep(0, 20, m)) * (calm * 0.8 + 0.2), lerp(this.enter.y, 0.8 * Math.sin(m * 0.033), smoothstep(0, 20, m)), -0.4 - m);
        look.set(k.x + 1.6 * calm * Math.sin(m * 0.045 + 0.7), k.y * 0.6, k.z - 14);
        c.up.set(Math.sin(this.time * 0.35) * 0.35 * calm, 1, 0);
      }
    } else {
      const push = this.cam === 'BOARD' ? 1 - 0.1 * this.build : 1.0;
      k.set(0.25 * Math.sin(this.time * 0.21), -0.12 + 0.1 * Math.sin(this.time * 0.17), full * push);
      look.set(0, -0.12, 0);
    }
    c.aspect = aspect;
    c.updateProjectionMatrix();
    c.lookAt(look);
    c.updateMatrixWorld();
    (this.board.u.uRay.value as THREE.Matrix4).copy(c.matrixWorld).multiply(c.projectionMatrixInverse);
  }
  private enter = new THREE.Vector2();

  render(r: THREE.WebGLRenderer, target: THREE.WebGLRenderTarget) {
    const w = target.width, h = target.height;
    if (this.out.width !== w || this.out.height !== h) {
      this.out.setSize(w, h);
      this.lines.setSize(w, h);
      this.dust.a.setSize(w >> 1, h >> 1);
      this.dust.b.setSize(w >> 1, h >> 1);
      this.rub.u.uPx.value.set(2 / w, 2 / h);
    }
    this.chalk.uniforms.uCell.value = this.board.u.uCell.value = Math.max(1.2, h / 480);
    const old = r.getClearColor(new THREE.Color()), alpha = r.getClearAlpha();
    r.setClearColor(0, 0);
    r.setRenderTarget(this.lines);
    r.clear();
    r.render(this.scene, this.camera);
    r.setClearColor(old, alpha);
    this.rub.u.tOld.value = this.dust.read.texture;
    const keep = this.rub.u.uKeep.value;
    if (this.fresh) this.rub.u.uKeep.value = 0;
    this.fresh = false;
    this.rub.render(r, this.dust.write, 0, false);
    this.rub.u.uKeep.value = keep;
    this.dust.swap();
    this.board.u.tDust.value = this.dust.read.texture;
    this.board.render(r, this.out, 0, false);
    r.autoClear = false;
    this.comp.render(r, target, 0, false);
  }

  dispose() {
    for (const o of [this.rub, this.board, this.comp, this.lines, this.dust, this.out, this.geo, this.chalk]) o.dispose();
  }
}
