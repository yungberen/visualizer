import * as THREE from 'three';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import type { AudioFeatures } from '../../audio/audioEngine';
import { INSERTS, arcade, display, playfield } from '../../pinball/art';
import { BUMPERS, FLIP, HALF, LANES, LONG, PIVOT, R, SLINGS, Table } from '../../pinball/table';
import { clamp, lerp, rng, smoothstep } from '../../util/math';
import { Pass, makeRT } from '../pass';
import { kitty } from './doner';
import { BALLS, BALL_FRAG, BALL_VERT, DOTS_FRAG, DOTS_VERT, FIELD_FRAG, FIELD_VERT } from './pinballShaders';
import { PRINT_COMP } from './popup';

export const PINBALL_CAMS = ['PLAYER', 'GLIDE', 'BALL', 'TOP', 'MATRIX', 'TILT'] as const;
export type PinballCam = (typeof PINBALL_CAMS)[number];
const BANDS = 24, V = THREE.Vector3, SHOTS: PinballCam[] = ['BALL', 'TOP', 'MATRIX', 'PLAYER'], HUES = [0.93, 0.52, 0.13, 0.33, 0.75];
/** from the table to the world: x stays, y goes away from the player */
const at = (x: number, y: number, h = 0) => new V(x, h, LONG / 2 - y);

/** PINBALL: "KOZMİK KEDİ", a machine with real balls whose bumpers and lamps are the band. */
export class Pinball {
  cam: PinballCam = 'PLAYER';
  table = new Table(rng(8));

  private time = 0;
  private beats = 0;
  private bars = 0;
  private camT = 0;
  private dropBeats = -1;
  private dark = 0;
  private peak = 0.3;
  private bands = new Float32Array(BANDS);
  private follow = new V(0, 0, 0);
  private lamps = INSERTS.map((i) => new THREE.Vector2(i.hue, 0));
  private bump = BUMPERS.map(([x, y], i) => new THREE.Vector4(x, y, HUES[i], 0));
  private spots = Array.from({ length: BALLS }, () => new THREE.Vector4());
  private u: Record<string, THREE.IUniform>;
  private scene = new THREE.Scene();
  private camera = new THREE.PerspectiveCamera(40, 1, 0.05, 120);
  private balls: THREE.InstancedMesh;
  private caps: THREE.Mesh<THREE.BufferGeometry, THREE.MeshStandardMaterial>[] = [];
  private slings: THREE.Mesh<THREE.BufferGeometry, THREE.MeshStandardMaterial>[] = [];
  private flips: THREE.Mesh[] = [];
  private glows: THREE.PointLight[] = [];
  private cat: THREE.Mesh<THREE.BufferGeometry, THREE.MeshStandardMaterial>;
  private paw = new THREE.Group();
  private arm!: THREE.Mesh;
  private reach = 0;
  private sky = new THREE.HemisphereLight(0xffffff, 0x7a3a9a, 0.8);
  private art: THREE.Texture;
  private hall: THREE.MeshBasicMaterial;
  private screen: CanvasRenderingContext2D | null = null;
  private dots: THREE.Texture;
  private rt = makeRT(2, 2, { samples: 4, depth: true, type: THREE.UnsignedByteType });
  private comp = new Pass(PRINT_COMP, { tMap: { value: this.rt.texture }, uFade: { value: 1 } }, { blending: THREE.AdditiveBlending, transparent: true });

  constructor() {
    const n = (value: unknown) => ({ value }), web = typeof document !== 'undefined';
    this.art = web ? new THREE.CanvasTexture(playfield()) : new THREE.Texture();
    this.art.colorSpace = THREE.SRGBColorSpace;
    this.art.anisotropy = 8;
    if (web) {
      const c = document.createElement('canvas');
      c.width = 128;
      c.height = 32;
      this.screen = c.getContext('2d', { willReadFrequently: true });
      this.dots = new THREE.CanvasTexture(c);
    } else this.dots = new THREE.Texture();
    this.dots.generateMipmaps = false;
    this.dots.minFilter = THREE.LinearFilter;
    this.u = { tArt: n(this.art), tDots: n(this.dots), uIns: n(INSERTS.map((i) => new THREE.Vector4(i.x, i.y, i.r, i.arrow))), uLamp: n(this.lamps), uBump: n(this.bump), uBall: n(this.spots), uGlow: n(0.6), uDark: n(0), uKick: n(0), uTime: n(0) };
    const mat = (vertexShader: string, fragmentShader: string) => new THREE.ShaderMaterial({ vertexShader, fragmentShader, uniforms: this.u }), std = (o: THREE.MeshStandardMaterialParameters) => new THREE.MeshStandardMaterial(o);
    const add = <T extends THREE.Object3D>(x: T, p?: THREE.Vector3) => {
      if (p) x.position.copy(p);
      this.scene.add(x);
      return x;
    };
    add(new THREE.Mesh(new THREE.PlaneGeometry(2 * HALF, LONG).rotateX(-Math.PI / 2), mat(FIELD_VERT, FIELD_FRAG)));
    this.balls = add(new THREE.InstancedMesh(new THREE.SphereGeometry(R, 32, 24), mat(BALL_VERT, BALL_FRAG), BALLS));
    this.balls.frustumCulled = false;

    const chrome = std({ color: '#e8ecf2', metalness: 1, roughness: 0.14 }), wood = std({ color: '#2a0d3a', roughness: 0.3 }), rubber = std({ color: '#f4efe6', roughness: 0.55 }), red = std({ color: '#e0162b', roughness: 0.25 });
    // rails: steel along the arch and the lanes
    for (const l of LANES) for (const h of [0.12, 0.42]) add(new THREE.Mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(l.length > 4 ? l.map(([x, y]) => at(x, y, h)) : l.flatMap(([x, y], i) => (i ? [at((l[i - 1][0] + x) / 2, (l[i - 1][1] + y) / 2, h), at(x, y, h)] : [at(x, y, h)])), false, 'catmullrom', 0.02), l.length > 4 ? 90 : 16, 0.055, 8), chrome));
    for (const [x, y] of [...LANES.slice(3).flat(), ...SLINGS.flatMap((s) => s.slice(0, 3))]) {
      add(new THREE.Mesh(new THREE.CylinderGeometry(0.10, 0.12, 0.62, 14), rubber), at(x, y, 0.31));
      add(new THREE.Mesh(new THREE.SphereGeometry(0.11, 14, 10), red), at(x, y, 0.66));
    }
    // cabinet
    for (const s of [-1, 1]) add(new THREE.Mesh(new THREE.BoxGeometry(0.7, 1.7, LONG + 1.6), wood), new V(s * (HALF + 0.42), 0.1, 0));
    for (const s of [-1, 1]) add(new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.10, LONG + 1.6), chrome), new V(s * (HALF + 0.42), 0.98, 0));
    add(new THREE.Mesh(new THREE.BoxGeometry(12, 1.7, 0.6), wood), new V(0, 0.1, LONG / 2 + 0.6));
    const corner = new THREE.Shape([new THREE.Vector2(-HALF, 15), new THREE.Vector2(-HALF, LONG + 0.8), new THREE.Vector2(HALF, LONG + 0.8), new THREE.Vector2(HALF, 15), ...LANES[2].slice().reverse().map(([x, y]) => new THREE.Vector2(x, y))]);
    add(new THREE.Mesh(new THREE.ExtrudeGeometry(corner, { depth: 0.85, bevelEnabled: false }).rotateX(-Math.PI / 2).translate(0, 0, LONG / 2), std({ color: '#5b1a86', roughness: 0.3, side: THREE.DoubleSide })));
    // the head: display between two loudspeakers
    add(new THREE.Mesh(new THREE.BoxGeometry(12, 5.4, 1.4), wood), new V(0, 2.6, -11.9));
    add(new THREE.Mesh(new THREE.PlaneGeometry(9, 2.25), mat(DOTS_VERT, DOTS_FRAG)), new V(0, 3.08, -11.17));
    for (const s of [-1, 1]) {
      add(new THREE.Mesh(new THREE.TorusGeometry(0.5, 0.07, 10, 32), chrome), new V(s * 5.25, 3.05, -11.15));
      add(new THREE.Mesh(new THREE.CircleGeometry(0.5, 32), std({ color: '#15121c', roughness: 0.9 })), new V(s * 5.25, 3.05, -11.18));
    }

    BUMPERS.forEach(([x, y, r], i) => {
      const color = new THREE.Color().setHSL((1.0 - HUES[i] + 1) % 1, 1, 0.5);
      add(new THREE.Mesh(new THREE.CylinderGeometry(r * 0.82, r, 0.55, 40), std({ color: '#fff4e2', roughness: 0.35 })), at(x, y, 0.28));
      add(new THREE.Mesh(new THREE.TorusGeometry(r * 0.98, 0.06, 10, 44).rotateX(Math.PI / 2), chrome), at(x, y, 0.42));
      this.caps.push(add(new THREE.Mesh(cap(r), std({ color, emissive: color, emissiveIntensity: 0.2, roughness: 0.2, vertexColors: true })), at(x, y, 0.62)));
      if (i < 3) this.glows.push(add(new THREE.PointLight(color, 0, 9, 1.6), at(x, y, 1.7)));
    });
    for (const s of SLINGS) {
      const g = new THREE.ExtrudeGeometry(new THREE.Shape(s.slice(0, 3).map(([x, y]) => new THREE.Vector2(x, y))), { depth: 0.1, bevelEnabled: true, bevelSize: 0.08, bevelThickness: 0.04 }).rotateX(-Math.PI / 2).translate(0, 0.62, LONG / 2);
      this.slings.push(add(new THREE.Mesh(g, std({ color: '#ff5a1e', emissive: '#ff5a1e', roughness: 0.2, transparent: true, opacity: 0.9 }))));
    }
    const bat = new THREE.Shape();
    bat.absarc(0, 0, 0.30, Math.PI / 2, (3 * Math.PI) / 2, false);
    bat.absarc(FLIP, 0, 0.17, -Math.PI / 2, Math.PI / 2, false);
    for (const s of [0, 1]) {
      const g = new THREE.Group(), blade = new THREE.ExtrudeGeometry(bat, { depth: 0.34, bevelEnabled: true, bevelSize: 0.03, bevelThickness: 0.03, curveSegments: 16 }).rotateX(-Math.PI / 2);
      const m = new THREE.Mesh(blade, std({ color: '#ffe23c', roughness: 0.25 }));
      g.add(m, new THREE.Mesh(new THREE.CylinderGeometry(0.13, 0.13, 0.12, 20).translate(0, 0.42, 0), red));
      add(g, at(s ? PIVOT : -PIVOT, 2.6, 0.12));
      this.flips.push(g as unknown as THREE.Mesh);
    }
    // two steel ramps that cross over the middle
    for (const s of [-1, 1]) {
      const way = new THREE.CatmullRomCurve3([at(s * 1.2, 10.4, 0.1), at(s * 0.7, 13.4, 1.5), at(-s * 1.4, 17.0, 2.2), at(-s * 3.9, 15.6, 2.2), at(-s * 4.45, 11.0, 1.7), at(-s * 4.45, 7.4, 1.2), at(-s * 4.42, 5.9, 0.75)]);
      for (const o of [-0.26, 0.26]) add(new THREE.Mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(way.getPoints(40).map((p, i) => {
        const d = way.getTangent(i / 40);
        return p.clone().add(new V(-d.z, 0, d.x).normalize().multiplyScalar(o));
      })), 120, 0.045, 8), chrome));
    }
    // the cat herself looks over the edge
    const head = kitty([1.0, 0.36, 0.05, 0.05]).head, c = head.getAttribute('aC');
    head.setAttribute('color', new THREE.Float32BufferAttribute(Array.from({ length: c.count }, (_, i) => [c.getX(i), c.getY(i), c.getZ(i)]).flat(), 3));
    this.cat = add(new THREE.Mesh(head, std({ vertexColors: true, roughness: 0.4 })), new V(0, 1.3, -9.6));
    this.cat.scale.setScalar(1.05);
    const glass = add(new THREE.Mesh(new THREE.SphereGeometry(1.25, 32, 20), std({ color: '#8ff4ff', roughness: 0.03, transparent: true, opacity: 0.16, metalness: 0.3 })), new V(0, 1.45, -9.6));
    glass.renderOrder = 3;
    // her paw, as big as a bumper; it hits the balls for real
    const fur = std({ color: '#c23c04', roughness: 0.8 }), white = std({ color: '#d8c4a4', roughness: 0.7 }), dark = std({ color: '#4a1002', roughness: 0.7 });
    this.arm = new THREE.Mesh(new THREE.CylinderGeometry(1.0, 0.72, 1, 28).translate(0, 0.5, 0).rotateX(Math.PI / 2), fur);
    for (let i = 0; i < 3; i++) this.arm.add(new THREE.Mesh(new THREE.CylinderGeometry(0.80 + 0.06 * i, 0.83 + 0.06 * i, 0.055, 28).translate(0, 0.22 + 0.16 * i, 0).rotateX(Math.PI / 2), dark));
    this.paw.add(this.arm, new THREE.Mesh(new THREE.SphereGeometry(1.15, 28, 20).scale(1, 0.62, 0.95), white));
    for (let i = 0; i < 4; i++) this.paw.add(new THREE.Mesh(new THREE.SphereGeometry(0.36, 18, 14).translate(0.54 * (i - 1.5), -0.05, -0.72 - 0.16 * Number(i === 1 || i === 2)), white));
    add(this.paw);
    // the arcade behind the machine, out of focus
    const far = web ? new THREE.CanvasTexture(arcade()) : new THREE.Texture();
    far.colorSpace = THREE.SRGBColorSpace;
    this.hall = new THREE.MeshBasicMaterial({ map: far, side: THREE.BackSide, depthWrite: false });
    add(new THREE.Mesh(new THREE.CylinderGeometry(48, 48, 52, 48, 1, true), this.hall), new V(0, 2, 0)).renderOrder = -1;
    add(this.sky);
    this.table.launch();
  }

  update(a: AudioFeatures, dt: number, aspect: number, _fg: THREE.Color, _accent: THREE.Color, _accent2: THREE.Color, opacity: number, safe: boolean) {
    dt = Math.min(dt, 0.05);
    const ease = (from: number, to: number, tau: number) => lerp(from, to, 1 - Math.exp(-dt / tau)), beat = (dt * clamp(a.bpm || 120, 60, 200)) / 60, build = a.state === 'build' ? a.buildup : 0, drop = a.state === 'drop', rest = a.state === 'breakdown', kick = a.kick * (safe ? 0.7 : 1), u = this.u, T = this.table;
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
    if (a.dropHit || (drop && this.dropBeats < 0)) this.dropBeats = 0;
    else if (drop) this.dropBeats += beat;
    else this.dropBeats = -1;

    // how many balls play: one, three, all, and none after a tilt
    const want = drop ? BALLS : rest ? 0 : build > 0.4 ? 3 : 1;
    T.tilt = rest;
    // she reaches in while the camera is above, and swats left and right on the beat
    this.reach = ease(this.reach, drop && this.dropBeats % 32 > 8.5 && this.dropBeats % 32 < 15.5 ? 1 : 0, 0.16);
    const swat = Math.sin(this.beats * Math.PI);
    T.paw = { x: 2.9 * Math.sign(swat) * Math.abs(swat) ** 0.4, y: 11.2 + 1.5 * Math.sin(this.beats * 0.9), r: this.reach > 0.6 ? 1.1 : 0 };
    if (T.balls.length < want) T.launch(drop ? T.balls.length * 0.16 : 0.2);
    T.step(dt * (rest ? 0.6 : 1), clamp(0.3 + a.level));
    if (T.balls.length > want) {
      const i = T.balls.findIndex((b) => !b.live);
      if (i >= 0) T.balls.splice(i, 1);
    }

    if (a.barHit) this.bars++;
    if (drop) this.setCam(SHOTS[Math.floor(this.dropBeats / 8) % 4]);
    else if (rest) this.setCam('TILT');
    else if (build) this.setCam('PLAYER');
    else if (this.cam !== 'PLAYER' && this.cam !== 'GLIDE') this.setCam('PLAYER');
    else if (this.bars >= 4 && this.camT > 7) this.setCam(this.cam === 'PLAYER' ? 'GLIDE' : 'PLAYER');

    this.dark = ease(this.dark, rest ? 1 : 0, rest ? 0.12 : 0.3);
    this.lights(kick, build, drop, rest);
    u.uTime.value = this.time;
    u.uKick.value = kick;
    u.uDark.value = this.dark;
    u.uGlow.value = (0.62 + 0.30 * kick) * (1 - this.dark);
    this.comp.u.uFade.value = opacity;
    if (this.screen) {
      const b = this.dropBeats % 16, words = ['ÇOKLU TOP!', 'MİYAV!', 'JACKPOT', 'KEDİ!'];
      display(this.screen, rest ? 'tilt' : drop ? (b % 8 < 5 ? words[Math.floor(this.dropBeats / 2) % 4] : 'run') : build > 0.55 ? 'HAZIR OL' : this.beats % 32 < 22 ? 'score' : 'run', T.score, this.beats, this.bands, kick);
      this.dots.needsUpdate = true;
    }
    this.move(kick);
    this.aim(aspect, dt, build);
  }
  private setCam(c: PinballCam) {
    if (this.cam === c) return;
    this.cam = c;
    this.camT = 0;
    this.bars = 0;
  }

  private lights(kick: number, build: number, drop: boolean, rest: boolean) {
    const step = Math.floor(this.beats * 4);
    INSERTS.forEach((ins, i) => {
      const v = this.bands[ins.band];
      let on = i < 24 ? v : ins.arrow ? Number((step + i) % 4 < 2) * 0.8 : smoothstep(0.35, 0.6, v);
      if (build) on = Math.max(on * (1 - build), Number((step * 2 + i) % 6 < 6 * build) * build);
      if (drop) on = Math.max(on, 0.9 * Number((i + step) % 3 === 0));
      this.lamps[i].y = rest ? (i === Math.floor(this.beats) % 24 ? 0.5 : 0) : on;
    });
    this.table.bumpers.forEach((b, i) => {
      const on = (Math.max(b.hit, 0.5 * kick) + 0.12) * (1 - this.dark);
      this.bump[i].w = on;
      this.caps[i].material.emissiveIntensity = 0.08 + 0.55 * on;
      this.caps[i].position.y = 0.62 - 0.14 * b.hit;
      if (this.glows[i]) this.glows[i].intensity = 24 * on;
    });
    const w = this.table.walls.filter((x) => x.kick);
    this.slings.forEach((s, i) => (s.material.emissiveIntensity = (0.1 + 1.2 * Math.max(w[i].hit, 0.4 * kick)) * (1 - 0.9 * this.dark)));
    this.sky.intensity = lerp(0.8, 0.28, this.dark);
    this.scene.environmentIntensity = lerp(0.55, 0.22, this.dark);
    this.hall.color.setScalar(lerp(1.7 + 0.8 * kick, 0.8, this.dark));
    // in the dark one still sees her eyes
    this.cat.material.emissive.setRGB(0.35, 0.7, 0.08);
    this.cat.material.emissiveIntensity = 0.03 + 0.10 * this.dark;
  }

  private move(kick: number) {
    const m = new THREE.Matrix4();
    for (let i = 0; i < BALLS; i++) {
      const b = this.table.balls[i], live = !!b?.live;
      this.spots[i].set(live ? b.x : 0, live ? b.y : -99, 0, live ? 1 : 0);
      this.balls.setMatrixAt(i, live ? m.makeTranslation(at(b.x, b.y, R)) : m.makeScale(0, 0, 0));
    }
    this.balls.instanceMatrix.needsUpdate = true;
    this.flips.forEach((f, s) => {
      const w = -0.52 + 1.08 * this.table.up[s];
      f.rotation.y = s ? Math.PI - w : w;
    });
    const q = this.table.paw, from = new V(11, 6, 3), to = at(q.x, q.y, 0.75);
    this.paw.visible = this.reach > 0.01;
    this.paw.position.lerpVectors(from, to, this.reach);
    this.paw.lookAt(this.paw.position.clone().multiplyScalar(2).sub(from));
    this.paw.rotateY(Math.PI);
    this.arm.scale.z = this.paw.position.distanceTo(from) + 4;
    const first = this.table.balls.find((b) => b.live), look = first ? clamp(first.x / HALF, -1, 1) : Math.sin(this.time * 0.6);
    this.cat.rotation.set(0.25 + 0.12 * kick, 0.6 * look, 0.12 * Math.sin(this.beats * Math.PI));
  }

  private aim(aspect: number, dt: number, build: number) {
    const c = this.camera, t = this.camT, look = new V(), p = c.position;
    let fov = 40, min = 1.2;
    c.up.set(0, 1, 0);
    if (this.cam === 'BALL') {
      // stay with the lowest ball that is still going up, or with any
      const L = this.table.balls.filter((b) => b.live), b = L[0];
      if (b) this.follow.lerp(at(b.x, b.y, 0), 1 - Math.exp(-dt / 0.14));
      p.copy(this.follow).add(new V(-this.follow.x * 0.35, 2.0, 3.1));
      // not behind the flippers
      p.z = Math.min(p.z, 6.6);
      p.y = 2.0 + 0.5 * Math.max(0, this.follow.z + 3.1 - p.z);
      look.copy(this.follow).add(new V(0, 0.25, -1.8));
      fov = 62;
    } else if (this.cam === 'TOP') {
      c.up.set(-Math.cos(0.12 * t), 0, -Math.sin(0.12 * t));
      p.set(0.5, 15 - 0.4 * t, -0.8);
      look.set(0.5, 0, -0.8);
      fov = 46;
      min = 1.6;
    } else if (this.cam === 'MATRIX') {
      p.set(1.5 * Math.sin(t * 0.8), 2.9 + 0.3 * Math.sin(t * 0.5), -2.0 - 0.3 * t);
      look.set(0.2 * Math.sin(t * 0.8), 2.75, -11.2);
      fov = 50;
      min = 1.7;
    } else if (this.cam === 'GLIDE') {
      const k = smoothstep(0, 13, t);
      p.set(2.6 * Math.sin(t * 0.35), 1.7, lerp(8, -4.4, k));
      look.set(0.8 * Math.sin(t * 0.35 + 0.7), 0.5, p.z - 5);
      fov = 58;
    } else if (this.cam === 'TILT') {
      p.set(1.6 * Math.sin(t * 0.15), 3.0, 1.5 - 0.14 * t);
      look.set(0, 1.9, -10.5);
      fov = 48;
    } else {
      p.set(0.8 * Math.sin(this.time * 0.25), 9.6 - 2.2 * build, 16.2 - 4 * build);
      look.set(0, 0, 0.2 - 1.6 * build);
      fov = 42;
    }
    c.fov = Math.min(95, (Math.atan(Math.tan((fov * Math.PI) / 360) * Math.max(1, min / aspect)) * 360) / Math.PI);
    c.aspect = aspect;
    c.updateProjectionMatrix();
    c.lookAt(look);
    c.updateMatrixWorld();
  }

  render(r: THREE.WebGLRenderer, target: THREE.WebGLRenderTarget) {
    if (!this.scene.environment) {
      const auto = r.autoClear, make = new THREE.PMREMGenerator(r);
      this.scene.environment = make.fromScene(new RoomEnvironment(), 0.03).texture;
      make.dispose();
      r.autoClear = auto;
    }
    if (this.rt.width !== target.width || this.rt.height !== target.height) this.rt.setSize(target.width, target.height);
    const old = r.getClearColor(new THREE.Color()), alpha = r.getClearAlpha();
    r.setClearColor(new THREE.Color(0.018, 0.008, 0.035), 1);
    r.setRenderTarget(this.rt);
    r.clear();
    r.render(this.scene, this.camera);
    r.setClearColor(old, alpha);
    this.comp.render(r, target, 0, false);
  }

  dispose() {
    for (const o of [this.rt, this.comp, this.art, this.dots, this.hall.map!]) o.dispose();
    this.scene.environment?.dispose();
    this.scene.traverse((o) => {
      if (!(o instanceof THREE.Mesh)) return;
      o.geometry.dispose();
      (o.material as THREE.Material).dispose();
    });
  }
}

/** the cap of a bumper: a disc with a white star */
function cap(r: number) {
  const disc = new THREE.CylinderGeometry(r * 0.92, r * 0.98, 0.14, 40), star = new THREE.Shape(Array.from({ length: 10 }, (_, i) => {
    const w = (i / 10) * Math.PI * 2, q = r * (i % 2 ? 0.30 : 0.72);
    return new THREE.Vector2(Math.sin(w) * q, Math.cos(w) * q);
  }));
  const top = new THREE.ShapeGeometry(star).rotateX(-Math.PI / 2).translate(0, 0.085, 0), tint = (g: THREE.BufferGeometry, c: number) => {
    const x = g.toNonIndexed();
    x.setAttribute('color', new THREE.Float32BufferAttribute(new Float32Array(x.getAttribute('position').count * 3).fill(c), 3));
    return x;
  };
  return mergeGeometries([tint(disc, 1), tint(top, 6)]);
}
