import * as THREE from 'three';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import type { AudioFeatures } from '../../audio/audioEngine';
import { HEX, LAYER, PART, buildModels, type Brick } from '../../bricks/models';
import { clamp, lerp, rng, smoothstep } from '../../util/math';
import { Pass, makeRT } from '../pass';
import { PRINT_COMP } from './popup';

export const BRICKS_CAMS = ['MANUAL', 'MACRO', 'DANCE', 'HERO', 'NIGHT'] as const;
export type BricksCam = (typeof BRICKS_CAMS)[number];
const BANDS = 24, HIGH = 10, STEPS = 48, V = THREE.Vector3;
/** the colour of the box each model came in */
const BOX = ['#ffc21a', '#ff5a36', '#19a8e0', '#a57bea'], PAGE = '#cfe4ee', ROOM = '#0b1022';
/** over the page: number of the step, and the parts it needs */
const PAGE_FRAG = /* glsl */ `varying vec2 vUv; uniform sampler2D tPage; uniform float uAspect, uShow; void main(){ vec2 u = (vUv - vec2(0.03, 0.55)) * vec2(uAspect, 1.0) / vec2(0.8, 0.4); if (any(lessThan(u, vec2(0.0))) || any(greaterThan(u, vec2(1.0)))) discard; vec4 c = texture2D(tPage, u); gl_FragColor = vec4(c.rgb, c.a * uShow); }`;

/** one place in the instanced meshes; it is another brick in every model */
interface Slot { len: number; at: number; of: (Brick & { order: number } | undefined)[]; floor: { p: THREE.Vector3; q: THREE.Quaternion }; placed: number; late: number }

/** BRICKS: a model grows step by step as in its manual, dances at the drop, and at night a sock steps on what is left. */
export class Bricks {
  cam: BricksCam = 'MANUAL';
  night = 0;
  model = 0;
  /** how much of the model stands, 0..1 */
  built = 0.1;
  /** the sock: 0 up, 1 on the floor */
  step = 0;

  private models = buildModels();
  private phase: 'build' | 'live' | 'floor' = 'build';
  private from = -1;
  private to = 0;
  private morph = 1;
  private morphTime = 1;
  private shown = 0;
  private time = 0;
  private beats = 0;
  private camT = 0;
  private bars = 0;
  private liveBeats = 0;
  private restBeats = 0;
  private pain = 0;
  private energy = 0;
  private peak = 0.3;
  private bands = new Float32Array(BANDS);
  private slots: Slot[] = [];
  private scene = new THREE.Scene();
  private camera = new THREE.PerspectiveCamera(30, 1, 1, 400);
  private meshes: THREE.InstancedMesh[] = [];
  private ring: THREE.InstancedMesh;
  private sun = new THREE.DirectionalLight(0xffffff, 2.2);
  private shadow = new THREE.ShadowMaterial({ opacity: 0.2 });
  private wood: THREE.MeshStandardMaterial;
  private planks: THREE.Mesh;
  private sock: THREE.Mesh;
  private back = new THREE.Color(PAGE);
  private page = canvas(1024, 512);
  private pageStep = -1;
  private sheet: Pass;
  private out = makeRT(2, 2, { samples: 4, depth: true });
  private comp = new Pass(PRINT_COMP, { tMap: { value: this.out.texture }, uFade: { value: 1 } }, { blending: THREE.AdditiveBlending, transparent: true });

  constructor() {
    const random = rng(11), plastic = new THREE.MeshStandardMaterial({ roughness: 0.24 });
    for (let len = 1; len <= 4; len++) {
      const lists = this.models.map((m) => m.bricks.map((b, i) => ({ ...b, order: i / m.bricks.length })).filter((b) => b.len === len)), n = Math.max(...lists.map((l) => l.length));
      this.meshes.push(this.many(brick(len), plastic, n));
      for (let i = 0; i < n; i++) {
        const a = random() * 6.283, d = 5 + 34 * Math.sqrt(random()), lie = random(), q = new THREE.Quaternion().setFromAxisAngle(new V(0, 1, 0), random() * 6.283);
        // some lie on their side, a few with the studs down
        if (lie > 0.5) q.multiply(new THREE.Quaternion().setFromAxisAngle(new V(1, 0, 0), lie > 0.85 ? Math.PI : Math.PI / 2));
        this.slots.push({ len, at: i, of: lists.map((l) => l[i]), floor: { p: new V(Math.cos(a) * d, lie > 0.5 && lie <= 0.85 ? 0.5 : 0.6, Math.sin(a) * d), q }, placed: 0, late: random() });
      }
    }
    this.ring = this.many(brick(2), plastic, BANDS * HIGH);
    this.scene.add(this.sun, this.sun.target);
    this.sun.castShadow = true;
    this.sun.shadow.mapSize.set(2048, 2048);
    this.sun.shadow.bias = -0.0006;
    this.sun.shadow.normalBias = 0.06;
    this.sun.shadow.radius = 3;
    const c = this.sun.shadow.camera;
    Object.assign(c, { left: -42, right: 42, top: 46, bottom: -40, near: 10, far: 190 });
    const floor = (m: THREE.Material, y: number) => {
      const x = new THREE.Mesh(new THREE.PlaneGeometry(400, 400).rotateX(-Math.PI / 2), m);
      x.position.y = y;
      x.receiveShadow = true;
      this.scene.add(x);
      return x;
    };
    floor(this.shadow, 0.01);
    const boards = canvas(1024, 1024, (g) => {
      for (let i = 0; i < 8; i++) for (let j = 0; j < 3; j++) {
        const l = 30 + 9 * ((i * 5 + j * 3) % 4);
        g.fillStyle = `hsl(24 45% ${l}%)`;
        g.fillRect(i * 128 + 2, ((j * 341 + i * 190) % 1024) - 0, 124, 338);
        g.fillRect(i * 128 + 2, ((j * 341 + i * 190) % 1024) - 1024, 124, 338);
        g.strokeStyle = 'rgba(0,0,0,.13)';
        for (let k = 0; k < 9; k++) {
          g.beginPath();
          g.moveTo(i * 128 + 8 + k * 13, 0);
          g.bezierCurveTo(i * 128 + 14 + k * 12, 300, i * 128 + 2 + k * 14, 700, i * 128 + 8 + k * 13, 1024);
          g.stroke();
        }
      }
    });
    boards.wrapS = boards.wrapT = THREE.RepeatWrapping;
    boards.repeat.set(6, 6);
    boards.colorSpace = THREE.SRGBColorSpace;
    this.wood = new THREE.MeshStandardMaterial({ map: boards, roughness: 0.5, transparent: true });
    this.planks = floor(this.wood, 0);
    this.sock = new THREE.Mesh(sockShape(), new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.95 }));
    this.sock.castShadow = this.sock.receiveShadow = true;
    this.sock.frustumCulled = false;
    this.scene.add(this.sock);
    this.sheet = new Pass(PAGE_FRAG, { tPage: { value: this.page }, uAspect: { value: 1 }, uShow: { value: 0 } }, { transparent: true });
  }
  private many(g: THREE.BufferGeometry, m: THREE.Material, n: number) {
    const x = new THREE.InstancedMesh(g, m, n);
    x.castShadow = x.receiveShadow = true;
    x.frustumCulled = false;
    x.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(n * 3).fill(1), 3);
    this.scene.add(x);
    return x;
  }

  private go(to: number, seconds: number) {
    this.from = this.to;
    this.to = to;
    this.morph = 0;
    this.morphTime = seconds;
  }

  update(a: AudioFeatures, dt: number, aspect: number, _fg: THREE.Color, accent: THREE.Color, accent2: THREE.Color, opacity: number, safe: boolean) {
    dt = Math.min(dt, 0.05);
    const ease = (from: number, to: number, tau: number) => lerp(from, to, 1 - Math.exp(-dt / tau)), bpm = clamp(a.bpm || 120, 60, 200), build = a.state === 'build' ? a.buildup : 0, drop = a.state === 'drop', rest = a.state === 'breakdown', beat = (dt * bpm) / 60, tick = Math.floor(this.beats + beat) !== Math.floor(this.beats);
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
    const N = this.models.length, want = drop ? 'live' : rest ? 'floor' : 'build';
    if (want !== this.phase) {
      if (want === 'live') {
        // whatever is still missing comes now
        if (this.phase === 'floor') this.go(this.model, 0.7);
        this.built = 1;
        this.liveBeats = 0;
      } else if (want === 'floor') {
        this.go(-1, 1.1);
        this.restBeats = 0;
      } else if (this.phase === 'floor' || this.built >= 1) this.start((this.model + 1) % N);
      this.phase = want;
    }
    if (this.phase === 'live') {
      const was = Math.floor(this.liveBeats / 16);
      this.liveBeats += beat;
      if (Math.floor(this.liveBeats / 16) !== was) {
        this.model = (this.model + 1) % N;
        this.go(this.model, (2.4 * 60) / bpm);
      }
    } else if (this.phase === 'build') {
      if (tick) this.built = Math.min(1.4, this.built + 1 / 44);
      if (build) this.built = Math.max(this.built, Math.min(1, build * 1.04));
      // built long ago and still no drop: turn the page
      if (this.built >= 1.4) this.start((this.model + 1) % N);
    } else this.restBeats += beat;
    this.shown = this.phase === 'live' ? 1.01 : Math.min(this.built + 0.01, ease(this.shown, this.built + 0.01, 0.12));
    this.morph = Math.min(1, this.morph + dt / this.morphTime);
    this.night = ease(this.night, rest ? 1 : 0, rest ? 0.6 : 0.25);
    this.energy = ease(this.energy, drop ? 1 : this.built >= 1 ? 0.35 + 0.4 * build : 0, 0.2);
    this.pain = Math.max(0, this.pain - dt / 1.5);

    // the sock comes down on the last of eight beats
    const s = this.restBeats % 8, down = rest && this.restBeats > 2 ? smoothstep(6.6, 7, s) : 0, before = this.step;
    this.step = s < 0.25 && this.restBeats > 4 && rest ? 1 : down ** 2;
    if (before < 0.98 && this.step >= 0.98) this.pain = 1;

    this.direct(a);
    this.bricks(a, safe);
    this.lights(rest, accent, accent2, ease);
    this.aim(aspect);
    this.sheet.u.uAspect.value = aspect;
    this.sheet.u.uShow.value = ease(this.sheet.u.uShow.value, this.phase === 'build' && this.cam === 'MANUAL' && build < 0.95 ? 1 : 0, 0.1);
    this.write();
    this.comp.u.uFade.value = opacity;
  }
  private start(model: number) {
    this.model = model;
    this.go(model, 0.6);
    this.built = 0.06;
    this.shown = 0;
    for (const s of this.slots) s.placed = 0;
  }

  /** the turning parts of a model, as matrices and as turns */
  private pose(m: number, a: AudioFeatures, safe: boolean) {
    const b = this.beats, e = this.energy, kick = a.kick * (safe ? 0.7 : 1), side = m === 0, sin = (beats: number, off = 0) => Math.sin((Math.PI * b) / beats + off), mid = smoothstep(0.15, 0.8, this.bands[9]), model = this.models[m];
    const nod = (v: number, yaw = 0, roll = 0) => (side ? new THREE.Euler(roll, yaw, -v) : new THREE.Euler(v, yaw, roll));
    const turn: Record<number, THREE.Euler> = {
      [PART.head]: nod((0.1 + 0.22 * kick) * e, 0.28 * e * sin(2), 0.12 * e * sin(1)),
      [PART.jaw]: nod(side ? 0.08 + 0.55 * mid * (0.3 + 0.7 * e) + (this.phase === 'live' && this.liveBeats < 2 ? 0.3 : 0) : 0),
      [PART.armL]: nod((side ? 0.5 * sin(0.5) : -1.7 - 0.9 * sin(1)) * e),
      [PART.armR]: nod((side ? -0.5 * sin(0.5) : -1.7 + 0.9 * sin(1)) * e),
      [PART.tail]: side ? new THREE.Euler(0, 0.4 * e * sin(2, 1), 0.12 * e * sin(1)) : new THREE.Euler(0, 0, 0.16 * e * sin(1)),
    };
    const fly = m === 2 ? e * (5 + 2.5 * sin(4)) : 0, root = new THREE.Matrix4().compose(new V(0, fly + e * 2.1 * Math.abs(sin(1)) * (m === 2 ? 0.2 : 1), 0), new THREE.Quaternion().setFromEuler(new THREE.Euler(0.06 * e * sin(2), (0.42 * sin(4) + (m === 2 ? this.time * 0.8 : 0)) * e, 0.07 * e * sin(1))), new V(1, 1 - 0.05 * e * kick, 1));
    return Object.values(PART).map((part) => {
      const p = model.pivot[part], x = root.clone();
      if (p) x.multiply(new THREE.Matrix4().makeTranslation(p[0], p[1] * LAYER, p[2])).multiply(new THREE.Matrix4().makeRotationFromEuler(turn[part])).multiply(new THREE.Matrix4().makeScale(1, m === 2 ? 1 + e * (0.3 + 0.9 * this.bands[2]) : 1, 1)).multiply(new THREE.Matrix4().makeTranslation(-p[0], -p[1] * LAYER, -p[2]));
      return { x, q: new THREE.Quaternion().setFromRotationMatrix(new THREE.Matrix4().extractRotation(x)) };
    });
  }

  private bricks(a: AudioFeatures, safe: boolean) {
    const poses = new Map<number, ReturnType<Bricks['pose']>>(), of = (m: number) => {
      if (!poses.has(m)) poses.set(m, this.pose(m, a, safe));
      return poses.get(m)!;
    };
    const quarter = new THREE.Quaternion().setFromAxisAngle(new V(0, 1, 0), Math.PI / 2), m4 = new THREE.Matrix4(), one = new V(), A = { p: new V(), q: new THREE.Quaternion(), s: 1, c: 0 }, B = { p: new V(), q: new THREE.Quaternion(), s: 1, c: 0 }, spin = new THREE.Quaternion(), axis = new V(), col = new THREE.Color();
    const building = this.phase === 'build', jump = this.pain > 0.75 ? Math.sin(((1 - this.pain) / 0.25) * Math.PI) : 0;
    const find = (s: Slot, layout: number, o: typeof A, hide: boolean) => {
      const b = layout < 0 ? undefined : s.of[layout];
      if (!b) {
        // not needed: it lies on the floor, but not on a page of the manual
        o.p.copy(s.floor.p);
        o.p.y += jump * (1 + 2 * s.late) * Math.exp(-(((s.floor.p.x - 4) ** 2 + (s.floor.p.z - 6) ** 2) / 260));
        o.q.copy(s.floor.q);
        o.s = hide ? 0 : 1;
        o.c = s.of.find((x) => x)?.color ?? 0;
        return;
      }
      const g = of(layout)[b.part], fall = (1 - Math.min(1, s.placed)) ** 2;
      o.p.set(b.x, (b.y + 0.5) * LAYER + fall * 9, b.z).applyMatrix4(g.x);
      o.q.copy(g.q);
      if (b.turn) o.q.multiply(quarter);
      o.s = Math.min(1, s.placed * 5);
      o.c = b.color;
    };
    for (const s of this.slots) {
      const next = s.of[this.to];
      if (building) {
        if (next && next.order < this.shown && this.morph > 0.6) s.placed = Math.min(1, s.placed + 0.075);
      } else s.placed = Math.min(1, s.placed + 0.12);
      find(s, this.to, B, building);
      const k = this.morph >= 1 ? 1 : clamp(this.morph * 1.7 - s.late * 0.7);
      if (k < 1) {
        const placed = s.placed;
        s.placed = 1;
        find(s, this.from, A, false);
        s.placed = placed;
        const down = this.to < 0, e = down ? k * k : k * k * (3 - 2 * k), arc = Math.sin(Math.PI * k);
        // it flies around the middle, not through it
        if (!down) {
          A.p.applyAxisAngle(axis.set(0, 1, 0), e * 2.2 * (1 - e));
          axis.copy(A.p).lerp(B.p, 0.5).setY(0).normalize();
          B.p.addScaledVector(axis, arc * 13 * (0.3 + s.late)).setY(B.p.y + arc * 7 * s.late);
        }
        if (building) A.s = 1 - k;
        else B.s = 1;
        B.p.lerpVectors(A.p, B.p, e);
        B.s = building ? (k > 0.95 ? B.s : A.s) : lerp(A.s, B.s, e);
        B.q.slerpQuaternions(A.q, B.q, e);
        B.q.multiply(spin.setFromAxisAngle(axis.set(1, 0.5, 0.3).normalize(), arc * (2 + 4 * s.late)));
        if (k < 0.5) B.c = A.c;
      }
      const mesh = this.meshes[s.len - 1];
      mesh.setMatrixAt(s.at, m4.compose(B.p, B.q, one.setScalar(Math.max(1e-4, B.s))));
      mesh.setColorAt(s.at, this.inks[B.c]);
    }
    // the equaliser is a wall of towers behind the stage; it turns with the camera and never hides the dancer
    const eye = Math.atan2(this.camera.position.z, this.camera.position.x);
    for (let i = 0; i < BANDS; i++) {
      const w = eye + Math.PI + ((i + 0.5) / BANDS - 0.5) * 4.1, band = this.bands[i < BANDS / 2 ? i * 2 : (BANDS - 1 - i) * 2];
      spin.setFromAxisAngle(axis.set(0, 1, 0), -w + Math.PI / 2);
      for (let j = 0; j < HIGH; j++) {
        const on = this.phase === 'live' ? clamp(band * HIGH * 1.1 - j + 0.4) * smoothstep(0, 2, this.liveBeats) : 0;
        this.ring.setMatrixAt(i * HIGH + j, m4.compose(B.p.set(Math.cos(w) * 25, (j + 0.5) * LAYER * 1.9 + (1 - on) * 1.5, Math.sin(w) * 25), spin, one.setScalar(on > 0.02 ? 1.9 * smoothstep(0, 0.6, on) : 1e-4)));
        this.ring.setColorAt(i * HIGH + j, col.copy(this.inks[(i % 3) + (j > 5 ? 4 : 1)]));
      }
    }
    for (const x of [...this.meshes, this.ring]) {
      x.instanceMatrix.needsUpdate = true;
      x.instanceColor!.needsUpdate = true;
    }
  }
  private inks = HEX.map((h) => new THREE.Color(h));

  private lights(rest: boolean, accent: THREE.Color, _accent2: THREE.Color, ease: (a: number, b: number, t: number) => number) {
    const n = this.night, to = new THREE.Color(rest ? ROOM : this.phase === 'live' ? BOX[this.model] : PAGE);
    if (this.phase === 'live') to.lerp(accent, 0.12);
    for (const k of ['r', 'g', 'b'] as const) this.back[k] = ease(this.back[k], to[k], 0.16);
    this.sun.position.set(lerp(38, -42, n), lerp(78, 46, n), lerp(30, 44, n));
    this.sun.color.setRGB(lerp(1, 0.45, n), lerp(0.97, 0.62, n), lerp(0.92, 1.25, n));
    this.sun.intensity = lerp(2.3, 3.1, n);
    this.scene.environmentIntensity = lerp(0.62, 0.16, n);
    this.shadow.opacity = 0.24 * (1 - n);
    this.wood.opacity = n;
    this.planks.visible = n > 0.01;
    // up, down on the brick, and up again much faster
    const hurt = this.pain, shake = hurt > 0 ? Math.sin(this.time * 55) * hurt * hurt * 1.1 : 0, up = 13 + 2 * Math.sin(this.time * 1.3) + (hurt > 0.05 && this.step < 0.9 ? 7 * smoothstep(0, 0.7, hurt) : 0);
    this.sock.visible = n > 0.05;
    this.sock.position.set(4 + shake, lerp(up, 1.0, this.step) + (1 - n) * 40, 4);
    this.sock.rotation.set(0.05 * shake, -0.65 + 0.05 * Math.sin(this.time * 0.7), lerp(0.22, 0, this.step) + (hurt > 0 ? 0.3 * hurt * (1 - this.step) : 0));
  }

  private direct(a: AudioFeatures) {
    if (a.barHit) this.bars++;
    if (a.dropHit) return this.setCam('HERO');
    const next: readonly BricksCam[] = a.state === 'drop' ? ['HERO', 'DANCE'] : a.state === 'build' ? ['MANUAL', 'MACRO'] : a.state === 'breakdown' ? ['NIGHT'] : ['MANUAL', 'MACRO'];
    if (!next.includes(this.cam)) this.setCam(next[0]);
    else if (this.bars >= 4 && this.camT > 6) this.setCam(next[(next.indexOf(this.cam) + 1) % next.length]);
  }
  private setCam(c: BricksCam) {
    this.cam = c;
    this.camT = 0;
    this.bars = 0;
  }

  private aim(aspect: number) {
    const t = this.camT, c = this.camera, look = new V(), wide = Math.max(0, 1.5 - aspect) * 0.5, orbit = (angle: number, far: number, y: number) => c.position.set(Math.sin(angle) * far, y, Math.cos(angle) * far), swing = 0.72 + 0.5 * Math.sin(this.time * 0.13);
    let fov = 24;
    if (this.cam === 'MACRO') {
      const y = clamp(this.shown) * this.models[this.model].top * LAYER;
      this.level = lerp(this.level, y, t < 0.05 ? 1 : 0.03);
      orbit(0.8 + t * 0.09, 34, this.level + 13);
      look.set(0, this.level - 1.5, 0);
      fov = 34;
    } else if (this.cam === 'HERO') {
      orbit(swing, 47 - Math.min(t, 8) * 0.5, 4);
      look.set(0, 15.5, 0);
      fov = 50;
    } else if (this.cam === 'DANCE') {
      orbit(swing + t * 0.05, 84, 40);
      look.set(0, 12, 0);
      fov = 36;
    } else if (this.cam === 'NIGHT') {
      orbit(0.25 + 0.1 * Math.sin(t * 0.15), 50, 6.5);
      look.set(3, 9.5, 0);
      fov = 40;
    } else {
      orbit(0.76, 82, 62);
      look.set(aspect > 1.2 ? -3 : 0, 14, aspect > 1.2 ? 3 : 0);
    }
    c.fov = Math.min(80, fov * (1 + wide));
    c.aspect = aspect;
    c.updateProjectionMatrix();
    c.lookAt(look);
    c.updateMatrixWorld();
  }
  private level = 0;

  /** the printed part of the page */
  private write() {
    const all = this.models[this.model].bricks, n = Math.floor(clamp(this.shown, 0, 0.999) * STEPS), key = this.model * 100 + n;
    if (key === this.pageStep) return;
    this.pageStep = key;
    const g = (this.page.image as HTMLCanvasElement | undefined)?.getContext?.('2d');
    if (!g) return;
    const count = new Map<string, { b: Brick; n: number }>();
    for (const b of all.slice(Math.floor((n / STEPS) * all.length), Math.floor(((n + 1) / STEPS) * all.length))) {
      const k = `${b.len},${b.color}`, e = count.get(k);
      if (e) e.n++;
      else count.set(k, { b, n: 1 });
    }
    const parts = [...count.values()].sort((p, q) => q.n - p.n).slice(0, 3);
    g.clearRect(0, 0, 1024, 512);
    g.fillStyle = '#eef6fa';
    g.strokeStyle = '#17324a';
    g.lineWidth = 6;
    g.beginPath();
    g.roundRect(6, 6, 60 + parts.length * 235, 230, 26);
    g.fill();
    g.stroke();
    parts.forEach(({ b, n: k }, i) => {
      const x = 60 + i * 235, y = 130, u = 34;
      // the brick as a drawing: right side, left side, top, studs
      const p = (a: number, h: number, c: number): [number, number] => [x + 14 + (a + c) * u * 0.8, y + (c - a) * u * 0.42 - h * u * 0.9];
      const face = (pts: [number, number][], shade: number) => {
        const c = this.inks[b.color].clone().multiplyScalar(shade);
        g.fillStyle = `#${c.getHexString()}`;
        g.strokeStyle = '#17324a';
        g.lineWidth = 3;
        g.beginPath();
        pts.forEach((q, j) => (j ? g.lineTo(...q) : g.moveTo(...q)));
        g.closePath();
        g.fill();
        g.stroke();
      };
      const l = b.len;
      face([p(0, 0, 0), p(0, 0, 1), p(0, 1.2, 1), p(0, 1.2, 0)], 0.6);
      face([p(0, 0, 1), p(l, 0, 1), p(l, 1.2, 1), p(0, 1.2, 1)], 0.8);
      face([p(0, 1.2, 0), p(0, 1.2, 1), p(l, 1.2, 1), p(l, 1.2, 0)], 1);
      for (let j = l - 1; j >= 0; j--) {
        const [cx, cy] = p(j + 0.5, 1.2, 0.5);
        g.beginPath();
        g.ellipse(cx, cy - 6, 14, 8, 0, 0, 7);
        g.fill();
        g.stroke();
      }
      g.fillStyle = '#17324a';
      g.font = '700 52px "Helvetica Neue", Arial, sans-serif';
      g.fillText(`${k}x`, x - 4, 212);
    });
    g.font = '800 230px "Helvetica Neue", Arial, sans-serif';
    g.fillText(String(n + 1), 0, 462);
    this.page.needsUpdate = true;
  }

  render(r: THREE.WebGLRenderer, target: THREE.WebGLRenderTarget) {
    if (!this.scene.environment) {
      const auto = r.autoClear, make = new THREE.PMREMGenerator(r);
      this.scene.environment = make.fromScene(new RoomEnvironment(), 0.03).texture;
      make.dispose();
      r.autoClear = auto;
    }
    if (this.out.width !== target.width || this.out.height !== target.height) this.out.setSize(target.width, target.height);
    const was = r.shadowMap.enabled, type = r.shadowMap.type, old = r.getClearColor(new THREE.Color()), alpha = r.getClearAlpha();
    r.shadowMap.enabled = true;
    r.shadowMap.type = THREE.PCFShadowMap;
    r.setClearColor(this.back, 1);
    r.setRenderTarget(this.out);
    r.clear();
    r.render(this.scene, this.camera);
    r.setClearColor(old, alpha);
    r.shadowMap.enabled = was;
    r.shadowMap.type = type;
    if (this.sheet.u.uShow.value > 0.01) this.sheet.render(r, this.out, 0, false);
    r.autoClear = false;
    this.comp.render(r, target, 0, false);
  }

  dispose() {
    for (const o of [this.sheet, this.comp, this.out, this.page, this.wood.map!, this.sun]) o.dispose();
    this.scene.environment?.dispose();
    this.scene.traverse((o) => {
      if (!(o instanceof THREE.Mesh)) return;
      o.geometry.dispose();
      (o.material as THREE.Material).dispose();
    });
  }
}

function brick(len: number) {
  const parts: THREE.BufferGeometry[] = [new RoundedBoxGeometry(len - 0.03, LAYER - 0.02, 0.97, 2, 0.055).toNonIndexed()];
  for (let i = 0; i < len; i++) parts.push(new THREE.CylinderGeometry(0.3, 0.3, 0.24, 14).translate(i - (len - 1) / 2, LAYER / 2 + 0.09, 0).toNonIndexed());
  return mergeGeometries(parts);
}

/** leg, heel, sole and toes as one bent tube; stripes like on the socks of a grandfather */
function sockShape() {
  // along the middle: x, y, half height, half width
  const line = [[-8, 74, 5.2, 5.2], [-8, 40, 5.2, 5.2], [-8.2, 18, 4.6, 4.4], [-8.4, 10.5, 5, 4.3], [-6, 5.6, 5.3, 4.2], [0, 4.6, 4.4, 4], [7, 3.7, 3.6, 4.6], [13, 3, 2.9, 4.8], [16.6, 2.6, 2.1, 3.7], [18.4, 2.4, 0.05, 0.05]];
  const at = (k: number) => new THREE.CatmullRomCurve3(line.map((l, i) => new V(i, l[k], 0)), false, 'centripetal'), curves = [0, 1, 2, 3].map(at), pos: number[] = [], col: number[] = [], index: number[] = [], N = 150, S = 36;
  const read = (k: number, t: number) => curves[k].getPoint(t).y;
  const red = new THREE.Color('#d6203a'), cream = new THREE.Color('#f3e9d6'), navy = new THREE.Color('#1c2f66');
  for (let i = 0; i <= N; i++) {
    const t = i / N, e = 0.004, x = read(0, t), y = read(1, t), dx = read(0, Math.min(1, t + e)) - read(0, Math.max(0, t - e)), dy = read(1, Math.min(1, t + e)) - read(1, Math.max(0, t - e)), l = Math.hypot(dx, dy) || 1, c = t > 0.86 || (t > 0.33 && t < 0.47 && x < -7) ? navy : Math.floor(t < 0.25 ? y / 3.2 : i / 5) % 2 ? red : cream;
    for (let j = 0; j <= S; j++) {
      const w = (j / S) * 6.2832, u = Math.cos(w) * Math.max(0.03, read(2, t)), v = Math.sin(w) * Math.max(0.03, read(3, t));
      // the sole is flat
      pos.push(x - (dy / l) * u, Math.max(0, y + (dx / l) * u), v);
      col.push(c.r, c.g, c.b);
      if (i < N && j < S) {
        const k = i * (S + 1) + j;
        index.push(k, k + 1, k + S + 1, k + 1, k + S + 2, k + S + 1);
      }
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  g.setIndex(index);
  g.computeVertexNormals();
  return g;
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
