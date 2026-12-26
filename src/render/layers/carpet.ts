import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import type { AudioFeatures } from '../../audio/audioEngine';
import { H, Kilim, W, WOOL, wave } from '../../carpet/kilim';
import { clamp, lerp, rng, smoothstep } from '../../util/math';
import { Pass, makeRT } from '../pass';
import { BALLOON_FRAG, BALLOON_VERT, CARPET_FRAG, CARPET_VERT, CHIMNEY_FRAG, CHIMNEY_VERT, LAND_FRAG, LAND_VERT, MIST_FRAG, MIST_VERT, PUFF_FRAG, PUFF_VERT, SKY_FRAG, THING_FRAG, THING_VERT } from './carpetShaders';
import { kitty, paint } from './doner';
import { PRINT_COMP } from './popup';

export const CARPET_CAMS = ['LOOM', 'CLOSE', 'CHASE', 'FRONT', 'ABOVE', 'SIDE', 'NIGHT'] as const;
export type CarpetCam = (typeof CARPET_CAMS)[number];
const BANDS = 24, FLEET = 7, UP = 9, FLOOR = 5.45, V = THREE.Vector3, SHOTS: CarpetCam[] = ['CHASE', 'FRONT', 'ABOVE', 'SIDE'];

/** CARPET: a kilim is woven from the music in Cappadocia; the drop tears it off the loom, and a cat in a fez flies it. */
export class Carpet {
  cam: CarpetCam = 'LOOM';
  woven = 0.3;
  /** metres flown */
  dist = 0;
  speed = 0;
  fleet = 1;

  private time = 0;
  private beats = 0;
  private bars = 0;
  private camT = 0;
  private dropBeats = -1;
  private flap = 0;
  private roll = 0;
  private peak = 0.3;
  private bands = new Float32Array(BANDS);
  private kilim = new Kilim();
  private knots = new THREE.DataTexture(new Uint8Array(W * H * 4), W, H);
  private u: Record<string, THREE.IUniform>;
  private scene = new THREE.Scene();
  private camera = new THREE.PerspectiveCamera(40, 1, 0.1, 400);
  private rug: THREE.Mesh;
  private fly: THREE.InstancedBufferAttribute;
  private loom = new THREE.Group();
  private bar: THREE.Mesh;
  private body: THREE.Mesh;
  private head: THREE.Mesh;
  private tea: THREE.Mesh;
  private rider = new THREE.Group();
  private friends: THREE.Group[] = [];
  private rt = makeRT(2, 2, { samples: 4, depth: true, type: THREE.UnsignedByteType });
  private sky: Pass;
  private comp = new Pass(PRINT_COMP, { tMap: { value: this.rt.texture }, uFade: { value: 1 } }, { blending: THREE.AdditiveBlending, transparent: true });

  constructor() {
    const n = (value: unknown) => ({ value }), R = rng(38);
    this.u = { uTime: n(0), uNight: n(0), uFade: n(1), uKick: n(0), uDist: n(0), uBands: n(this.bands), uSun: n(new V(0, 1, 0)), uRight: n(new V()), uUp: n(new V()), uFwd: n(new V()), uRug: n(new THREE.Vector2()), uAmp: n(0), uWave: n(0), uWoven: n(0.3), tKnots: n(this.knots) };
    const mat = (vertexShader: string, fragmentShader: string, o: THREE.ShaderMaterialParameters = {}) => new THREE.ShaderMaterial({ vertexShader, fragmentShader, uniforms: this.u, ...o });
    const add = <T extends THREE.Object3D>(x: T, to: THREE.Object3D = this.scene) => {
      x.frustumCulled = false;
      to.add(x);
      return x;
    };
    /** one shape many times, placed in its own vertex shader */
    const many = (g: THREE.BufferGeometry, m: THREE.Material, count: number, attrs: Record<string, (i: number) => number[]>) => {
      const x = new THREE.InstancedBufferGeometry();
      x.index = g.index;
      for (const k of Object.keys(g.attributes)) x.setAttribute(k, g.getAttribute(k));
      for (const k of Object.keys(attrs)) x.setAttribute(k, new THREE.InstancedBufferAttribute(new Float32Array(Array.from({ length: count }, (_, i) => attrs[k](i)).flat()), 4));
      x.instanceCount = count;
      return add(new THREE.Mesh(x, m));
    };
    add(new THREE.Mesh(new THREE.PlaneGeometry(260, 220, 150, 130).rotateX(-Math.PI / 2).translate(0, 0, 50), mat(LAND_VERT, LAND_FRAG)));
    const lathe = (line: number[][], seg: number) => new THREE.LatheGeometry(line.map(([x, y]) => new THREE.Vector2(x, y)), seg), side = () => (R() < 0.5 ? -1 : 1);
    const spire = lathe([[0.30, 0], [0.25, 0.15], [0.21, 0.3], [0.165, 0.45], [0.135, 0.6], [0.10, 0.74], [0.075, 0.84], [0.075, 0.862], [0.165, 0.868], [0.17, 0.9], [0.12, 0.96], [0.05, 1.02], [0, 1.035]], 20);
    many(spire, mat(CHIMNEY_VERT, CHIMNEY_FRAG), 230, { aI: (i) => {
      // the near ones stay below the carpet and the cameras
      const x = 7 + 58 * R() ** 1.3;
      return [side() * x, -1.5, (i / 230) * 200, x < 19 ? 4 + 2.6 * R() : 7 + 10 * R()];
    }, aS: () => [R(), R(), 6 + 6 * R(), 0] });
    const skin = lathe([[0.17, 0.12], [0.30, 0.34], [0.52, 0.62], [0.72, 0.90], [0.80, 1.15], [0.77, 1.42], [0.60, 1.68], [0.33, 1.84], [0, 1.9]], 32), basket = new THREE.BoxGeometry(0.24, 0.17, 0.24).translate(0, -0.1, 0), rope = [-1, 1].flatMap((a) => [-1, 1].map((b) => new THREE.CylinderGeometry(0.008, 0.008, 0.26, 4).translate(a * 0.12, 0.06, b * 0.12)));
    const part = (g: THREE.BufferGeometry, k: number) => g.setAttribute('aPart', new THREE.Float32BufferAttribute(new Float32Array(g.getAttribute('position').count).fill(k), 1));
    many(mergeGeometries([part(skin, 0), part(basket, 1), ...rope.map((g) => part(g, 1))]), mat(BALLOON_VERT, BALLOON_FRAG, { side: THREE.DoubleSide }), 64, { aI: (i) => [side() * (7 + 48 * R()), 7 + 22 * R(), ((i + R()) / 64) * 200, 2.6 + 1.9 * R()], aS: () => [R(), R(), R(), 0] });

    const clear = { transparent: true, depthWrite: false };
    for (const y of [0.6, 2.2]) add(new THREE.Mesh(new THREE.PlaneGeometry(260, 220).rotateX(-Math.PI / 2).translate(0, y, 50), mat(MIST_VERT, MIST_FRAG, clear))).renderOrder = 4;
    many(new THREE.PlaneGeometry(2, 2), mat(PUFF_VERT, PUFF_FRAG, clear), 34, { aI: (i) => [side() * (4 + 26 * R()), 4 + 16 * R(), (i / 34) * 120, 3 + 4 * R()] }).renderOrder = 5;

    const cloth = new THREE.PlaneGeometry(3, 5.7, 36, 76).rotateX(-Math.PI / 2), g = new THREE.InstancedBufferGeometry();
    g.index = cloth.index;
    g.setAttribute('position', cloth.getAttribute('position'));
    this.fly = new THREE.InstancedBufferAttribute(new Float32Array(FLEET * 4), 4);
    g.setAttribute('aFly', this.fly);
    this.rug = add(new THREE.Mesh(g, mat(CARPET_VERT, CARPET_FRAG, { side: THREE.DoubleSide })));

    const thing = mat(THING_VERT, THING_FRAG, { side: THREE.DoubleSide }), wood = [0.40, 0.19, 0.075, 1], beam = (x: number, y: number, z: number, w: number, h: number, d: number) => paint(new THREE.BoxGeometry(w, h, d).translate(x, y, z), wood), log = (y: number) => paint(new THREE.CylinderGeometry(0.17, 0.17, 4.2, 14).rotateZ(Math.PI / 2).translate(0, y, 0.12), [0.52, 0.27, 0.11, 1]);
    const dyes = [2, 4, 3, 5, 6, 1, 7], balls = dyes.map((c, i) => paint(new THREE.SphereGeometry(0.27 + 0.07 * ((i * 5) % 3), 18, 12).translate(-3.1 - 0.52 * (i % 4) + (i > 3 ? 0.25 : 0), FLOOR + 0.27 + (i > 3 ? 0.42 : 0), -0.9 - 0.33 * ((i * 3) % 4)), [...WOOL[c], 1]));
    const table = paint(new THREE.CylinderGeometry(7.5, 9.5, 9, 48).translate(0, FLOOR - 4.5, 1), [0.82, 0.58, 0.40, 1]);
    add(this.loom);
    add(new THREE.Mesh(mergeGeometries([beam(-1.95, FLOOR + 3.3, 0.12, 0.26, 6.7, 0.3), beam(1.95, FLOOR + 3.3, 0.12, 0.26, 6.7, 0.3), beam(-1.95, FLOOR + 0.12, 0.1, 0.4, 0.24, 1.9), beam(1.95, FLOOR + 0.12, 0.1, 0.4, 0.24, 1.9), log(FLOOR + 0.62), log(FLOOR + 6.3), table, ...balls]), thing), this.loom);
    this.bar = add(new THREE.Mesh(mergeGeometries([paint(new THREE.CylinderGeometry(0.06, 0.06, 3.5, 10).rotateZ(Math.PI / 2), [0.75, 0.48, 0.22, 1]), ...Array.from({ length: 30 }, (_, i) => paint(new THREE.BoxGeometry(0.022, 0.2, 0.03).translate(-1.45 + i * 0.1, -0.1, 0), [0.85, 0.62, 0.34, 1]))]), thing), this.loom);

    // a white cat of Van: one eye blue, one amber
    const cat = kitty([0.86, 0.80, 0.74, 0.05]), c = cat.head.getAttribute('aC') as THREE.BufferAttribute, p = cat.head.getAttribute('position');
    for (let i = 0; i < c.count; i++) if (c.getW(i) > 1.5 && c.getX(i) > 0.1) c.setXYZ(i, ...((p.getX(i) > 0 ? [0.10, 0.50, 1.1] : [1.1, 0.55, 0.05]) as [number, number, number]));
    // and an orange tail and forehead
    const orange = [0.86, 0.30, 0.06] as const, tail = cat.body.getAttribute('aC') as THREE.BufferAttribute, q = cat.body.getAttribute('position');
    for (let i = 0; i < c.count; i++) if (c.getW(i) < 1 && p.getY(i) > 0.34 && Math.abs(p.getX(i)) > 0.1) c.setXYZ(i, ...orange);
    for (let i = 0; i < tail.count; i++) if (q.getX(i) < -0.55 && q.getY(i) < 1.1 && q.getZ(i) < 0.6) tail.setXYZ(i, ...orange);
    const fez = [paint(new THREE.CylinderGeometry(0.27, 0.37, 0.46, 24).rotateZ(-0.12).translate(0.04, 0.88, 0), [0.72, 0.02, 0.03, 1]), paint(new THREE.CylinderGeometry(0.012, 0.012, 0.36, 5).rotateZ(1.2).translate(0.2, 1.1, 0), [0.05, 0.03, 0.03, 1]), paint(new THREE.CylinderGeometry(0.03, 0.06, 0.24, 8).translate(0.37, 0.92, 0), [0.05, 0.03, 0.03, 1])], nose = paint(new THREE.SphereGeometry(0.06, 10, 8).scale(1.2, 0.8, 1).translate(0, -0.04, 0.73), [0.85, 0.25, 0.28, 1]);
    this.body = add(new THREE.Mesh(cat.body, thing), this.rider);
    this.head = add(new THREE.Mesh(mergeGeometries([cat.head, ...fez, nose]), thing), this.rider);
    this.tea = add(new THREE.Mesh(mergeGeometries([
      paint(new THREE.CylinderGeometry(0.42, 0.34, 0.05, 28).translate(0, 0.05, 0), [0.92, 0.90, 0.86, 1]),
      paint(lathe([[0, 0.09], [0.17, 0.09], [0.2, 0.2], [0.14, 0.36], [0.19, 0.5]], 24), [0.72, 0.11, 0.015, 1]),
      paint(lathe([[0.195, 0.5], [0.22, 0.62], [0.205, 0.62], [0.185, 0.5]], 24), [0.75, 0.80, 0.85, 1]),
      paint(new THREE.CircleGeometry(0.19, 20).rotateX(-Math.PI / 2).translate(0, 0.5, 0), [0.95, 0.24, 0.03, 1]),
    ]), thing), this.rider);
    add(this.rider);
    for (const fur of [[0.05, 0.045, 0.06], [0.95, 0.38, 0.08], [0.30, 0.32, 0.38], [0.36, 0.17, 0.08], [0.88, 0.66, 0.42], [0.05, 0.045, 0.06]]) {
      const k = kitty([...fur, 0.05]), g = new THREE.Group();
      for (const x of [k.body, mergeGeometries([k.head, ...fez]).translate(0, 2.75, 0.25)]) add(new THREE.Mesh(x, thing), g);
      this.friends.push(add(g));
    }
    this.sky = new Pass(SKY_FRAG, this.u);
  }

  update(a: AudioFeatures, dt: number, aspect: number, _fg: THREE.Color, _accent: THREE.Color, _accent2: THREE.Color, opacity: number, safe: boolean) {
    dt = Math.min(dt, 0.05);
    const ease = (from: number, to: number, tau: number) => lerp(from, to, 1 - Math.exp(-dt / tau)), beat = (dt * clamp(a.bpm || 120, 60, 200)) / 60, build = a.state === 'build' ? a.buildup : 0, drop = a.state === 'drop', rest = a.state === 'breakdown', kick = a.kick * (safe ? 0.7 : 1), u = this.u;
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

    if (a.barHit) this.bars++;
    if (drop) this.setCam(SHOTS[Math.floor(this.dropBeats / 8) % 4]);
    else if (rest) this.setCam('NIGHT');
    else if (build) this.setCam('LOOM');
    else if (this.cam !== 'LOOM' && this.cam !== 'CLOSE') {
      this.setCam('LOOM');
      this.woven = 0.3;
    } else if (this.bars >= 4 && this.camT > 7) this.setCam(this.cam === 'LOOM' ? 'CLOSE' : 'LOOM');
    const flying = drop || rest;
    // the weaver has to be done when the drop comes
    this.woven = flying ? 1 : Math.min(1, Math.max(this.woven + dt * 0.012 * (1 + a.level), build > 0 ? Math.min(this.woven + dt * 0.35, lerp(0.3, 1, smoothstep(0, 0.95, build))) : 0));
    this.speed = flying ? ease(this.speed, drop ? 26 + 10 * a.bass : 4.5, drop ? 0.15 : 1.2) : 0;
    this.dist += this.speed * dt;
    this.flap += dt * (drop ? 1.1 + 0.5 * a.bass : rest ? 0.38 : 0.3);
    this.fleet = drop && this.dropBeats >= 16 ? FLEET : 1;

    this.kilim.draw(this.beats, this.bands, kick);
    const px = this.knots.image.data as unknown as Uint8Array;
    this.kilim.cells.forEach((c, i) => {
      for (let k = 0; k < 3; k++) px[i * 4 + k] = 255 * WOOL[c][k];
    });
    this.knots.needsUpdate = true;

    u.uTime.value = this.time;
    u.uKick.value = kick;
    u.uRug.value.set(this.rug.position.x, 0);
    u.uDist.value = this.dist;
    u.uNight.value = ease(u.uNight.value, rest ? 1 : 0, drop ? 0.05 : 0.8);
    u.uAmp.value = flying ? (drop ? 1 + 0.7 * a.bass : 0.8) : 0.10 + 0.5 * build * a.bass;
    u.uWave.value = this.flap;
    u.uWoven.value = this.woven;
    // on the loom the sun is behind us, in the air in front of us
    (u.uSun.value as THREE.Vector3).set(...((flying ? (rest ? [-0.35, 0.42, 0.8] : [0.5, 0.40, 0.75]) : [0.55, 0.62, -0.7]) as [number, number, number])).normalize();
    this.comp.u.uFade.value = opacity;
    this.loom.visible = !flying;
    this.pose(flying, drop, kick, build);
    this.aim(aspect, build);
  }
  private setCam(c: CarpetCam) {
    if (this.cam === c) return;
    this.cam = c;
    this.camT = 0;
    this.bars = 0;
  }

  private pose(flying: boolean, drop: boolean, kick: number, build: number) {
    const t = this.time, b = this.dropBeats, r = this.rug, amp = this.u.uAmp.value as number;
    this.bar.position.set(0, FLOOR + 0.95 + 5 * this.woven + 0.22 * (1 - kick), -0.12);
    if (flying) {
      // it shoots up through the mist, and on the 13th beat of 16 it rolls over once
      const rise = drop ? 1 - Math.exp(-b * 1.6) : 1, spin = drop ? smoothstep(12.5, 14.5, b % 16) * Math.PI * 2 : 0;
      this.roll = 0.22 * Math.sin(t * 0.9) + spin;
      r.position.set(1.6 * Math.sin(t * 0.55), lerp(1, UP, rise) + 0.35 * Math.sin(t * 1.3) + 0.25 * kick, 0);
      r.rotation.set(-0.10 - 0.5 * (1 - rise) + 0.05 * Math.sin(t * 0.8), 0.18 * Math.cos(t * 0.55), this.roll);
    } else {
      r.position.set(0, FLOOR + 3.45, 0);
      r.rotation.set(-Math.PI / 2, 0, 0);
    }
    r.updateMatrixWorld();
    const f = this.fly, home = [[0, 0, 0], [-6, -1.6, -3.5], [6, -1.4, -4], [-9.5, 1.8, 4], [9.5, 1.4, 5], [-4, 3.6, 13], [5, 3, 15]];
    home.forEach(([x, y, z], i) => f.setXYZW(i, x + (i ? 0.7 * Math.sin(t * 0.8 + i) : 0), y + (i ? 0.6 * Math.sin(t * 1.1 + i * 2) : 0), z, i * 1.7));
    f.needsUpdate = true;
    this.friends.forEach((g, i) => {
      g.visible = this.fleet > 1;
      const p = new V(0, wave(0, 0.35, this.flap + (i + 1) * 1.7, amp), 0.35).applyQuaternion(r.quaternion);
      g.position.set(f.getX(i + 1), f.getY(i + 1), f.getZ(i + 1)).add(r.position).add(p);
      g.quaternion.copy(r.quaternion);
      g.rotateZ(0.10 * Math.sin(this.beats * Math.PI + i));
      g.scale.setScalar(0.52);
    });
    (r.geometry as THREE.InstancedBufferGeometry).instanceCount = this.fleet;

    const nod = 0.12 * Math.sin(this.beats * Math.PI * 2), on = (x: number, z: number, to: THREE.Object3D, s: number) => {
      const y = wave(x, z, this.flap, amp), e = 0.05, up = new V(y - wave(x + e, z, this.flap, amp), e, y - wave(x, z + e, this.flap, amp)).normalize();
      to.position.set(x, y, z);
      to.quaternion.setFromUnitVectors(new V(0, 1, 0), up);
      to.scale.setScalar(s);
    };
    if (flying) {
      this.rider.position.copy(r.position);
      this.rider.quaternion.copy(r.quaternion);
      on(0, 0.35, this.body, 0.62);
      // the tea slides, but it never falls
      on(0.85 + 0.25 * Math.sin(t * 1.7), 1.35 + 0.2 * Math.sin(t * 1.1), this.tea, 0.85);
    } else {
      this.rider.position.set(3.35, FLOOR, -0.9);
      this.rider.rotation.set(0, Math.PI + 0.55, 0);
      this.body.position.set(0, 0, 0);
      this.body.rotation.set(0, 0, 0);
      this.body.scale.setScalar(0.72);
      this.tea.position.set(1.0, 0, 0.6);
      this.tea.rotation.set(0, 0, 0);
      this.tea.scale.setScalar(1);
    }
    const s = this.body.scale.x;
    this.head.scale.setScalar(s);
    this.head.quaternion.copy(this.body.quaternion).multiply(new THREE.Quaternion().setFromEuler(new THREE.Euler(nod - 0.05, 0.25 * Math.sin(t * 0.7) + 0.2 * build, 0.14 * Math.sin(this.beats * Math.PI))));
    this.head.position.set(0, 2.75 * s, 0.25 * s).applyQuaternion(this.body.quaternion).add(this.body.position);
  }

  private aim(aspect: number, build: number) {
    const c = this.camera, t = this.camT, o = this.rug.position, look = new V(), p = c.position, wide = this.fleet > 1 ? 1.45 : 1;
    let fov = 42;
    c.up.set(0, 1, 0);
    if (this.cam === 'CHASE') {
      p.set(o.x * 0.5 + 1.2 * Math.sin(t * 0.8), UP + 2.7 * wide, -8.6 * wide);
      look.set(o.x, UP + 0.6, 5);
      fov = 52;
    } else if (this.cam === 'FRONT') {
      p.set(o.x + 2.6 * Math.cos(t * 0.35), o.y + 1.1, 6.6 * wide);
      look.set(o.x, o.y + 0.75, 0);
      fov = 44;
    } else if (this.cam === 'ABOVE') {
      p.set(o.x * 0.5, UP + 8.5 * wide, -4.2);
      look.set(o.x, UP, 0.6);
      fov = 50;
    } else if (this.cam === 'SIDE') {
      p.set(-7.5 * wide + 1.5 * Math.sin(t * 0.4), UP - 1.2 + 0.4 * t, 4.2);
      look.set(o.x, o.y + 0.6, 0.3);
      fov = 46;
    } else if (this.cam === 'NIGHT') {
      const w = -2.6 + 0.10 * t;
      p.set(o.x + Math.sin(w) * 8.2, UP + 1.9, Math.cos(w) * 8.2);
      look.set(o.x, UP + 1.0, 0);
      fov = 50;
    } else if (this.cam === 'CLOSE') {
      p.set(1.7 - 0.12 * t, FLOOR + 0.9 + 5 * this.woven - 0.6, -4.2);
      look.set(0.1, FLOOR + 0.55 + 5 * this.woven - 0.5, 0);
    } else {
      p.set(1.6 * Math.sin(this.time * 0.17), FLOOR + 3.3, lerp(-11.5, -8.6, build ** 2));
      look.set(0, FLOOR + 3.2, 0);
    }
    c.fov = Math.min(88, (Math.atan(Math.tan((fov * Math.PI) / 360) * Math.max(1, 1.2 / aspect)) * 360) / Math.PI);
    c.aspect = aspect;
    c.updateProjectionMatrix();
    c.lookAt(look);
    c.updateMatrixWorld();
    const k = Math.tan((c.fov * Math.PI) / 360), u = this.u;
    u.uRight.value.setFromMatrixColumn(c.matrixWorld, 0).multiplyScalar(k * aspect);
    u.uUp.value.setFromMatrixColumn(c.matrixWorld, 1).multiplyScalar(k);
    u.uFwd.value.setFromMatrixColumn(c.matrixWorld, 2).negate();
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
    for (const o of [this.rt, this.comp, this.sky, this.knots]) o.dispose();
    this.scene.traverse((o) => {
      if (!(o instanceof THREE.Mesh)) return;
      o.geometry.dispose();
      (o.material as THREE.Material).dispose();
    });
  }
}
