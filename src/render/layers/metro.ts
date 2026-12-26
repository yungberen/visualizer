import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';
import type { AudioFeatures } from '../../audio/audioEngine';
import { GATES, LABEL_H, NAMES, along, buildMetro, wide } from '../../metro/map';
import { clamp, lerp, smoothstep } from '../../util/math';
import { Pass, makeRT } from '../pass';
import { CAR_FRAG, GROUND_FRAG, GROUND_VERT, LINE_FRAG, LINE_VERT, NAME_FRAG, NAME_VERT, SHADE_FRAG, SHADE_VERT, SIGN_FRAG, THING_FRAG, THING_VERT } from './metroShaders';
import { PRINT_COMP } from './popup';

export const METRO_CAMS = ['MAP', 'CLOSE', 'TILT', 'ARRIVE', 'RIDE', 'FAR'] as const;
export type MetroCam = (typeof METRO_CAMS)[number];
const LINES = 8, PAST = 128, TRAINS = 2, CARS = 4;
const TONES = ['#e4002b', '#0057b8', '#ffc20e', '#00843d', '#6a2c91', '#ff6a13', '#00a9ce', '#8c5a3c'];
const Y = new THREE.Vector3(0, 1, 0);

/** METRO: a printed metro map. At the drop its lines leave the paper and are a roller coaster, one station per beat. */
export class Metro {
  cam: MetroCam = 'MAP';
  /** 0 paper .. 1 in the air */
  lift = 0;
  /** where the ride is, in stations */
  ride = 0;

  private map = buildMetro();
  private time = 0;
  private beats = 0;
  private camT = 0;
  private bars = 0;
  private rideBeats = 0;
  private grow = 0;
  private dark = 0;
  private show = 0;
  private peak = 0.3;
  private bands = new Float32Array(LINES);
  private past = new Float32Array(LINES * PAST);
  private pastMap = new THREE.DataTexture(this.past, PAST, LINES, THREE.RedFormat, THREE.FloatType);
  private head = 0;
  private pastT = 0;
  private flash = new Float32Array(this.map.stations.length);
  private scene = new THREE.Scene();
  private camera = new THREE.PerspectiveCamera(45, 1, 0.05, 90);
  private rings: THREE.InstancedMesh;
  private discs: THREE.InstancedMesh;
  private cars: THREE.InstancedMesh;
  private names: THREE.InstancedMesh;
  private u: Record<string, THREE.IUniform>;
  private tones = TONES.map((c) => new THREE.Color(c));
  private signText = '';
  private signMap = canvas(832, 120);
  private sign: Pass;
  private out = makeRT(2, 2, { samples: 4, depth: true, type: THREE.UnsignedByteType });
  private comp = new Pass(PRINT_COMP, { tMap: { value: this.out.texture }, uFade: { value: 1 } }, { blending: THREE.AdditiveBlending, transparent: true });

  constructor() {
    const f = (v = 0) => ({ value: v }), { lines, stations } = this.map;
    this.u = { tPast: { value: this.pastMap }, tNames: { value: atlas() }, uFrom: { value: lines.map((l) => l.from) }, uTone: { value: this.tones }, uEye: { value: new THREE.Vector3() }, uPaper: { value: new THREE.Color() }, uInk: { value: new THREE.Color() }, uLift: f(), uDark: f(), uFog: f(), uKick: f(), uTime: f(), uWidth: f(1), uHead: f(), uGrow: f() };
    const uniforms = this.u, mat = (vertexShader: string, fragmentShader: string, o: THREE.ShaderMaterialParameters = {}) => new THREE.ShaderMaterial({ vertexShader, fragmentShader, uniforms, side: THREE.DoubleSide, ...o });
    const add = <T extends THREE.Object3D>(o: T, order: number) => {
      o.frustumCulled = false;
      o.renderOrder = order;
      this.scene.add(o);
      return o;
    };
    add(new THREE.Mesh(new THREE.PlaneGeometry(220, 220).rotateX(-Math.PI / 2), mat(GROUND_VERT, GROUND_FRAG)), 0);
    const track = this.track();
    // equal depth twice is refused, so crossing shadows do not add up
    add(new THREE.Mesh(track, mat(SHADE_VERT, SHADE_FRAG, { transparent: true, depthFunc: THREE.LessDepth })), 1);
    add(new THREE.Mesh(track, mat(LINE_VERT, LINE_FRAG)), 0);
    const many = (g: THREE.BufferGeometry, m: THREE.Material, n: number, order = 0) => {
      const x = new THREE.InstancedMesh(g, m, n);
      g.setAttribute('iTone', new THREE.InstancedBufferAttribute(new Float32Array(n * 4), 4));
      return add(x, order);
    };
    this.rings = many(new THREE.TorusGeometry(1, 0.11, 10, 40), mat(THING_VERT, THING_FRAG), stations.length);
    this.discs = many(new THREE.CircleGeometry(1, 32), mat(THING_VERT, THING_FRAG), stations.length);
    this.cars = many(new RoundedBoxGeometry(0.25, 0.2, 0.66, 3, 0.07), mat(THING_VERT, CAR_FRAG), LINES * TRAINS * CARS);
    this.names = many(new THREE.PlaneGeometry(1, 1), mat(NAME_VERT, NAME_FRAG, { transparent: true, depthWrite: false }), stations.length, 2);
    const at = new Float32Array(stations.length * 4);
    stations.forEach((s, i) => {
      const k = Math.max(0, NAMES.indexOf(s.name)), w = (wide(s.name) / LABEL_H) * (64 / 1024);
      at.set([(k % 2) * 0.5, 1 - (Math.floor(k / 2) + 1) / 25, w, 1 / 25], i * 4);
    });
    this.names.geometry.setAttribute('iUv', new THREE.InstancedBufferAttribute(at, 4));
    this.sign = new Pass(SIGN_FRAG, { tSign: { value: this.signMap }, uAspect: f(1), uShow: f() });
  }

  /** all lines as boxes in one mesh; the shader bends them */
  private track() {
    const at: number[] = [], run: number[] = [], where: number[] = [], side: number[] = [], nor: number[] = [], index: number[] = [];
    const faces = [[-1, 1, 1, 1, 0, 1], [1, 1, 1, -1, 1, 0], [1, -1, -1, -1, 0, -1], [-1, -1, -1, 1, -1, 0]];
    this.map.lines.forEach((l, line) => {
      for (let i = 0; i < l.n; i++) {
        const a = Math.max(0, i - 1), b = Math.min(l.n - 1, i + 1), rise = (l.pos[b * 3 + 1] - l.pos[a * 3 + 1]) / (((b - a) * l.len) / (l.n - 1));
        for (const [x0, y0, x1, y1, nx, ny] of faces) for (const [x, y] of [[x0, y0], [x1, y1]]) {
          at.push(l.pos[i * 3], l.pos[i * 3 + 1], l.pos[i * 3 + 2]);
          run.push(l.dir[i * 2], l.dir[i * 2 + 1], rise, l.roll[i]);
          where.push((i / (l.n - 1)) * l.len, line);
          side.push(x, y);
          nor.push(nx, ny, 0);
        }
        if (i === l.n - 1) continue;
        const v = at.length / 3 - 8;
        for (let k = 0; k < 8; k += 2) index.push(v + k, v + k + 1, v + k + 8, v + k + 1, v + k + 9, v + k + 8);
      }
    });
    const g = new THREE.BufferGeometry(), put = (n: string, a: number[], s: number) => g.setAttribute(n, new THREE.Float32BufferAttribute(a, s));
    put('aAt', at, 3);
    put('aRun', run, 4);
    put('aWhere', where, 2);
    put('aSide', side, 2);
    put('normal', nor, 3);
    put('position', at, 3);
    g.setIndex(index);
    return g;
  }

  update(a: AudioFeatures, dt: number, aspect: number, _fg: THREE.Color, accent: THREE.Color, _accent2: THREE.Color, opacity: number, safe: boolean) {
    dt = Math.min(dt, 0.05);
    const ease = (from: number, to: number, tau: number) => lerp(from, to, 1 - Math.exp(-dt / tau)), bpm = clamp(a.bpm || 120, 60, 200), build = a.state === 'build' ? a.buildup : 0, drop = a.state === 'drop', rest = a.state === 'breakdown', beat = (dt * bpm) / 60;
    this.time += dt;
    this.camT += dt;
    this.beats += beat;
    this.peak = Math.max(this.peak * Math.exp(-dt / 6), 0.25);
    for (let i = 0; i < LINES; i++) {
      let s = 0;
      for (let k = Math.floor(90 * (i / LINES) ** 1.6); k <= Math.floor(90 * ((i + 1) / LINES) ** 1.6); k++) s = Math.max(s, a.spectrum[k]);
      this.peak = Math.max(this.peak, s);
      const v = smoothstep(0.25, 1, s / this.peak);
      this.bands[i] = ease(this.bands[i], v, v > this.bands[i] ? 0.02 : 0.12);
    }
    // the sound leaves the middle of the map and travels along the lines
    for (this.pastT += dt; this.pastT > 1 / 60; this.pastT -= 1 / 60) {
      this.head = (this.head + 1) % PAST;
      for (let i = 0; i < LINES; i++) this.past[i * PAST + this.head] = this.bands[i];
      this.pastMap.needsUpdate = true;
    }
    if (a.dropHit) {
      this.rideBeats = 0;
      this.ride = 0.5;
    }
    if (drop) {
      this.rideBeats += beat;
      // stations stand at halves: pull the ride so that it passes one exactly on the beat
      const off = ((this.ride - 0.5 - a.beatPhase + 0.5) % 1 + 1) % 1 - 0.5;
      this.ride += beat - off * Math.min(1, dt * 3);
    } else this.ride += beat * 0.25;
    this.lift = ease(this.lift, drop ? 1 : rest ? 0.34 : 0, drop ? 0.32 : 0.7);
    // eight beats on white, eight on black
    this.dark = ease(this.dark, rest || (drop && this.rideBeats % 16 > 8) ? 1 : 0, rest ? 0.7 : safe ? 0.3 : 0.05);
    this.grow = rest || drop ? 60 : this.grow > 59.9 && a.state === 'calm' && this.wasUp ? 0 : Math.min(60, this.grow + dt * (4 + this.grow * 0.35));
    this.wasUp = drop || rest;
    this.show = ease(this.show, build > 0.08 ? 1 : 0, 0.18);
    if (build) this.write(build > 0.93 ? 'DROP  geliyor' : `M1  DROP   ${Math.max(1, Math.ceil((1 - build) * 4))} dk`);
    this.direct(a);
    const u = this.u;
    this.tones[0].copy(accent);
    u.uPaper.value.setRGB(lerp(0.955, 0.012, this.dark), lerp(0.95, 0.018, this.dark), lerp(0.93, 0.055, this.dark));
    u.uInk.value.setRGB(lerp(0.012, 0.93, this.dark), lerp(0.012, 0.95, this.dark), lerp(0.02, 1, this.dark));
    u.uLift.value = this.lift;
    u.uDark.value = this.dark;
    u.uKick.value = a.kick * (safe ? 0.6 : 1);
    u.uTime.value = this.time;
    u.uWidth.value = lerp(1 + 0.12 * a.kick, rest ? 0.7 : 1.35, this.lift);
    u.uHead.value = this.head;
    u.uGrow.value = this.grow;
    this.place(rest);
    this.aim(aspect, build);
    this.sign.u.uAspect.value = aspect;
    this.sign.u.uShow.value = this.show;
    this.comp.u.uFade.value = opacity;
  }
  private wasUp = true;

  /** the frame of the track, the same as in the shader */
  private frame(line: number, s: number) {
    const q = along(this.map.lines[line], s, this.lift), t = new THREE.Vector3(q.dx, q.dy, q.dz), u = Y.clone().addScaledVector(t, -t.y).normalize(), r = t.clone().cross(u), c = Math.cos(q.roll), k = Math.sin(q.roll);
    return { p: new THREE.Vector3(q.x, q.y, q.z), t, up: u.clone().multiplyScalar(c).addScaledVector(r, k), side: r.multiplyScalar(c).addScaledVector(u, -k) };
  }

  private place(rest: boolean) {
    const { lines, stations } = this.map, m = new THREE.Matrix4(), q = new THREE.Quaternion(), q2 = new THREE.Quaternion(), one = new THREE.Vector3(1, 1, 1), ink = this.u.uInk.value as THREE.Color, paper = this.u.uPaper.value as THREE.Color, L = this.lift, flat = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(1, 0, 0), -Math.PI / 2);
    const tone = (x: THREE.InstancedMesh) => x.geometry.getAttribute('iTone') as THREE.InstancedBufferAttribute, [rt, dt, ct, nt] = [this.rings, this.discs, this.cars, this.names].map(tone);
    const now = ((this.ride % GATES) + GATES) % GATES;
    stations.forEach((s, i) => {
      const { p, t, up, side } = this.frame(s.line, s.s), l = lines[s.line], gate = s.line === 0, born = smoothstep(0, 1.2, this.grow - Math.abs(s.s - l.from)), age = Math.abs(s.s - l.from) * 5;
      const hit = this.past[s.line * PAST + ((this.head - Math.min(126, Math.round(age)) + PAST) % PAST)], passed = gate && L > 0.5 && Math.floor(now - 0.5 + GATES) % GATES === i;
      this.flash[i] = Math.max(this.flash[i] * 0.93, passed && now % 1 > 0.5 && now % 1 < 0.7 ? 1 : 0);
      // lying on the paper, or standing across the track as a gate
      q2.setFromRotationMatrix(m.makeBasis(side, up, t.clone().negate()));
      const small = (s.big ? 0.36 : 0.23) * (1 + 0.45 * hit), open = gate ? L : 0;
      q.copy(flat).slerp(q2, open);
      p.y += 0.045 * (1 - open);
      const size = lerp(small, 0.9 + 0.12 * this.flash[i] + 0.3 * hit * hit, open) * born;
      this.rings.setMatrixAt(i, m.compose(p, q, one.setScalar(Math.max(1e-4, size))));
      const c = this.tones[(i * 3 + 1) % LINES];
      rt.setXYZW(i, lerp(ink.r, c.r, open), lerp(ink.g, c.g, open), lerp(ink.b, c.b, open), this.flash[i] * 0.8 + (rest ? 0.4 * hit : 0));
      p.y += 0.004;
      this.discs.setMatrixAt(i, m.compose(p, q, one.setScalar(Math.max(1e-4, size * (1 - open)))));
      if (rest) dt.setXYZW(i, 1, 0.95, 0.8, hit);
      else dt.setXYZW(i, paper.r, paper.g, paper.b, 0);
      // its name: ink beside it, or a board over the gate
      const w = s.name ? wide(s.name) : 0, b = s.label;
      if (open > 0.5 && w) {
        p.addScaledVector(up, 1.32).addScaledVector(t, -0.05);
        this.names.setMatrixAt(i, m.compose(p, q2, one.set(w * 1.05, LABEL_H * 1.05, 1).multiplyScalar(smoothstep(0.6, 1, open))));
        nt.setXYZW(i, c.r, c.g, c.b, 1);
      } else {
        // at night only the crossings keep their names
        const on = b ? born * (rest && s.big ? 1 : 1 - smoothstep(0.05, 0.3, L)) : 0;
        if (rest && L > 0.05) q.copy(this.camera.quaternion);
        else q.setFromAxisAngle(Y, b?.tilt ?? 0).multiply(flat);
        this.names.setMatrixAt(i, m.compose(b ? new THREE.Vector3(b.x, p.y + 0.01 + (rest ? L * 0.6 : 0), b.z) : p, q, one.set(w * on + 1e-4, LABEL_H * on + 1e-4, 1)));
        nt.setXYZW(i, 0, 0, 0, 0);
      }
    });
    // trains move from beat to beat
    const go = Math.floor(this.beats) + smoothstep(0, 0.8, this.beats % 1);
    let n = 0;
    lines.forEach((l, k) => {
      for (let i = 0; i < TRAINS; i++) for (let j = 0; j < CARS; j++, n++) {
        const back = k % 2 === 1 ? -1 : 1, own = k === 0 && i === 0, s = own ? (this.ride / GATES) * l.len + 5.2 - j * 0.72 : (((go * 0.95 * (k ? 1 : 1.3) + (i * l.len) / TRAINS + k * 5) % l.len) * back + l.len) % l.len - j * 0.72 * back;
        const { p, t, up, side } = this.frame(k, s), out = !l.closed && (s < 0.1 || s > l.len - 0.1) || Math.abs(s - l.from) > this.grow;
        p.addScaledVector(up, 0.13);
        q.setFromRotationMatrix(m.makeBasis(side, up, t.negate()));
        this.cars.setMatrixAt(n, m.compose(p, q, one.setScalar(out ? 1e-4 : 1)));
        const c = this.tones[k];
        ct.setXYZW(n, c.r, c.g, c.b, 0);
      }
    });
    for (const x of [this.rings, this.discs, this.cars, this.names]) {
      x.instanceMatrix.needsUpdate = true;
      tone(x).needsUpdate = true;
    }
  }

  private direct(a: AudioFeatures) {
    if (a.barHit) this.bars++;
    if (a.dropHit) return this.setCam('RIDE');
    const drop: MetroCam = this.rideBeats % 32 > 24 ? 'FAR' : 'RIDE', next: readonly MetroCam[] = a.state === 'drop' ? [drop] : a.state === 'build' ? ['ARRIVE'] : a.state === 'breakdown' ? ['FAR', 'TILT'] : ['MAP', 'CLOSE', 'TILT'];
    if (!next.includes(this.cam)) this.setCam(next[0]);
    else if (next.length > 1 && this.bars >= 4 && this.camT > 6) this.setCam(next[(next.indexOf(this.cam) + 1) % next.length]);
  }
  private setCam(c: MetroCam) {
    this.cam = c;
    this.camT = 0;
    this.bars = 0;
  }

  private aim(aspect: number, build: number) {
    const t = this.camT, c = this.camera, at = c.position, look = new THREE.Vector3(), wide1 = Math.max(0, 1.6 - aspect) * 0.35, ring = this.map.lines[0];
    let fov = 45, fog = 0;
    c.up.copy(Y);
    if (this.cam === 'RIDE') {
      const s = (this.ride / GATES) * ring.len, a = this.frame(0, s), b = this.frame(0, s + 2.6);
      // on the paper the eye is above the station, then it sinks onto the track
      const high = lerp(2.4, 0.72, smoothstep(0.1, 0.8, this.lift));
      at.copy(a.p).addScaledVector(a.up, high);
      look.copy(b.p).addScaledVector(b.up, 0.42);
      c.up.copy(a.up);
      fov = 82 + 7 * this.u.uKick.value * this.lift;
      fog = 0.052;
    } else if (this.cam === 'FAR') {
      const w = 0.5 + t * 0.1;
      at.set(Math.sin(w) * 15, lerp(6, 8, this.lift), Math.cos(w) * 15);
      look.set(0, 1.6 * this.lift - 0.6, 0);
      fov = 46;
      fog = 0.028;
    } else if (this.cam === 'CLOSE') {
      // like a navigator: the map turns with the train, but never so far that one cannot read it
      const l = 1 + (Math.floor(this.time / 9) % (LINES - 1)), len = this.map.lines[l].len, s = len * (0.25 + (0.5 * (t % 12)) / 12), a = this.frame(l, s);
      if (a.t.z > 0) a.t.negate();
      this.ahead.lerp(a.t.multiplyScalar(0.7).add(new THREE.Vector3(0, 0, -0.6)).normalize(), t < 0.1 ? 1 : 0.03).normalize();
      at.copy(a.p).setY(5.6);
      look.copy(a.p);
      c.up.copy(this.ahead);
      fov = 50;
    } else if (this.cam === 'TILT') {
      at.set(-7 + t * 0.35, 5.2, 9.5);
      look.set(-2 + t * 0.3, 0, 0.5);
      fog = 0.03;
    } else if (this.cam === 'ARRIVE') {
      const drop = this.frame(0, this.map.stations[0].s).p, k = smoothstep(0, 1, build), w = -0.3 * k * k;
      at.set(lerp(0, drop.x, Math.sqrt(k)), lerp(17, 2.6, k), lerp(0, drop.z, Math.sqrt(k)));
      look.copy(at).setY(0);
      c.up.set(Math.sin(w), 0, -Math.cos(w));
    } else {
      at.set(1.2 * Math.sin(this.time * 0.11), 17.2 - 0.12 * t, 0.7 * Math.cos(this.time * 0.13));
      look.copy(at).setY(0);
      c.up.set(0.04 * Math.sin(this.time * 0.2), 0, -1);
    }
    c.fov = Math.min(110, fov * (1 + wide1));
    c.aspect = aspect;
    c.near = this.cam === 'RIDE' ? 0.05 : 0.5;
    c.updateProjectionMatrix();
    c.lookAt(look);
    c.updateMatrixWorld();
    this.u.uEye.value.copy(at);
    this.u.uFog.value = fog;
  }
  private ahead = new THREE.Vector3(1, 0, 0);

  private write(text: string) {
    if (text === this.signText) return;
    this.signText = text;
    const g = (this.signMap.image as HTMLCanvasElement | undefined)?.getContext?.('2d');
    if (!g) return;
    g.fillStyle = '#000';
    g.fillRect(0, 0, 832, 120);
    g.fillStyle = '#fff';
    g.font = '700 84px "Courier New", monospace';
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    g.fillText(text, 416, 64, 800);
    this.signMap.needsUpdate = true;
  }

  render(r: THREE.WebGLRenderer, target: THREE.WebGLRenderTarget) {
    if (this.out.width !== target.width || this.out.height !== target.height) this.out.setSize(target.width, target.height);
    const old = r.getClearColor(new THREE.Color()), alpha = r.getClearAlpha(), p = this.u.uPaper.value as THREE.Color;
    r.setClearColor(p, 1);
    r.setRenderTarget(this.out);
    r.clear();
    r.setClearColor(old, alpha);
    r.render(this.scene, this.camera);
    if (this.show > 0.01) this.sign.render(r, this.out, 0, false);
    r.autoClear = false;
    this.comp.render(r, target, 0, false);
  }

  dispose() {
    for (const o of [this.sign, this.comp, this.out, this.pastMap, this.signMap, this.u.tNames.value]) o.dispose();
    for (const m of this.scene.children as THREE.Mesh[]) {
      m.geometry.dispose();
      (m.material as THREE.Material).dispose();
    }
  }
}

function canvas(w: number, h: number, draw?: (g: CanvasRenderingContext2D) => void) {
  if (typeof document === 'undefined') return new THREE.Texture();
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  draw?.(c.getContext('2d')!);
  const t = new THREE.CanvasTexture(c);
  t.anisotropy = 8;
  return t;
}
/** two columns with 25 names each; every name exactly as wide as the map planned for it */
const atlas = () => canvas(1024, 1600, (g) => {
  g.fillStyle = '#fff';
  g.textBaseline = 'middle';
  NAMES.forEach((name, i) => {
    const w = (wide(name) / LABEL_H) * 64;
    g.save();
    g.translate((i % 2) * 512 + w / 2, Math.floor(i / 2) * 64 + 34);
    g.font = '700 46px "Helvetica Neue", Helvetica, Arial, sans-serif';
    g.scale(Math.min(1.12, (w - 14) / g.measureText(name).width), 1);
    g.textAlign = 'center';
    g.fillText(name, 0, 0);
    g.restore();
  });
});
