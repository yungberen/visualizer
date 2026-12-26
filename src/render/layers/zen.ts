import * as THREE from 'three';
import type { AudioFeatures } from '../../audio/audioEngine';
import { KOI, School, Spray, buildKoi, buildRocks } from '../../zen/koi';
import { clamp, lerp, smoothstep } from '../../util/math';
import { Pass, Swap, makeRT } from '../pass';
import { PRINT_COMP } from './popup';
import { CAST_FRAG, HALF, HEIGHT_FRAG, KOI_CAST_VERT, KOI_FRAG, KOI_VERT, ROCK_CAST_VERT, ROCK_FRAG, ROCK_VERT, SAND_FRAG, SAND_VERT, SKY_FRAG, SPRAY_FRAG, SPRAY_VERT, STIR_FRAG } from './zenShaders';

export const ZEN_CAMS = ['TOP', 'LOW', 'FOLLOW', 'SPIRAL', 'LEAP', 'MOON'] as const;
export type ZenCam = (typeof ZEN_CAMS)[number];
const BANDS = 32, PAST = 128, MAP = 1280, GRAINS = 14000;

/** ZEN: a raked garden with koi inside the sand. The build rakes a spiral, at the drop they jump. */
export class Zen {
  cam: ZenCam = 'LOW';
  night = 0;
  school = new School();

  private spray = new Spray(GRAINS);
  private time = 0;
  private beats = 0;
  private camT = 0;
  private bars = 0;
  private dropBeats = 0;
  private spiral = 0;
  private rings = 0;
  private spin = 0;
  private sweep = -HALF;
  private peak = 0.3;
  private bands = new Float32Array(BANDS);
  private past = new Float32Array(BANDS * PAST);
  private pastMap = new THREE.DataTexture(this.past, PAST, BANDS, THREE.RedFormat, THREE.FloatType);
  private head = 0;
  private pastT = 0;
  private was = new Float32Array(KOI).fill(-1);
  private hits = Array.from({ length: 4 }, () => new THREE.Vector4());
  private hitN = 0;
  private waves = Array.from({ length: 4 }, () => new THREE.Vector2(99, 0));
  private waveN = 0;
  private stirred = new Swap(MAP, MAP);
  private height = makeRT(MAP, MAP);
  private shade = makeRT(1024, 1024, { type: THREE.UnsignedByteType });
  private out = makeRT(2, 2, { samples: 4, depth: true, type: THREE.UnsignedByteType });
  private stir: Pass;
  private lay: Pass;
  private sky: Pass;
  private comp = new Pass(PRINT_COMP, { tMap: { value: this.out.texture }, uFade: { value: 1 } }, { blending: THREE.AdditiveBlending, transparent: true });
  private u: Record<string, THREE.IUniform>;
  private scene = new THREE.Scene();
  private casts = new THREE.Scene();
  private camera = new THREE.PerspectiveCamera(45, 1, 0.05, 60);
  private place = new THREE.InstancedBufferAttribute(new Float32Array(KOI * 4), 4);
  private pose = new THREE.InstancedBufferAttribute(new Float32Array(KOI * 4), 4);
  private grains: THREE.BufferAttribute[];
  private fresh = true;

  constructor() {
    const f = (v = 0) => ({ value: v }), col = () => ({ value: new THREE.Color() }), v3 = () => ({ value: new THREE.Vector3() });
    this.pastMap.minFilter = this.pastMap.magFilter = THREE.LinearFilter;
    this.pastMap.wrapS = THREE.RepeatWrapping;
    this.u = { tHeight: { value: this.height.texture }, tShade: { value: this.shade.texture }, uAccent: col(), uAccent2: col(), uEye: v3(), uSun: { value: new THREE.Vector3(0.72, 0.3, -0.62).normalize() }, uNight: f(), uTime: f(), uKick: f(), uNow: f(), uPx: f() };
    this.stir = new Pass(STIR_FRAG, { tOld: { value: null }, uKoi: { value: Array.from({ length: KOI }, () => new THREE.Vector4()) }, uWay: { value: Array.from({ length: KOI }, () => new THREE.Vector2(0, 1)) }, uHit: { value: this.hits }, uDt: f(), uSweep: f(), uHeal: f(0.1) });
    this.lay = new Pass(HEIGHT_FRAG, { tStir: { value: null }, tPast: { value: this.pastMap }, uHead: f(), uSpiral: f(), uRings: f(), uSpin: f(), uTime: this.u.uTime, uWave: { value: this.waves } });
    this.sky = new Pass(SKY_FRAG, { ...this.u, uRight: v3(), uUp: v3(), uFore: v3(), uLens: { value: new THREE.Vector2() }, uDisc: f(0.2) });
    const uniforms = this.u, add = (to: THREE.Scene, g: THREE.BufferGeometry, vertexShader: string, fragmentShader: string, o: THREE.ShaderMaterialParameters = {}) => {
      const m = new THREE.Mesh(g, new THREE.ShaderMaterial({ vertexShader, fragmentShader, uniforms, side: THREE.DoubleSide, ...o }));
      m.frustumCulled = false;
      to.add(m);
    };
    const koi = buildKoi(), stones = buildRocks();
    koi.instanceCount = KOI;
    koi.setAttribute('iPos', this.place.setUsage(THREE.DynamicDrawUsage));
    koi.setAttribute('iRot', this.pose.setUsage(THREE.DynamicDrawUsage));
    add(this.scene, koi, KOI_VERT, KOI_FRAG);
    add(this.scene, stones, ROCK_VERT, ROCK_FRAG);
    add(this.scene, new THREE.PlaneGeometry(HALF * 2, HALF * 2, 480, 480).rotateX(-Math.PI / 2), SAND_VERT, SAND_FRAG);
    const flat = { depthTest: false, depthWrite: false };
    add(this.casts, koi, KOI_CAST_VERT, CAST_FRAG, flat);
    add(this.casts, stones, ROCK_CAST_VERT, CAST_FRAG, flat);
    const g = new THREE.BufferGeometry();
    this.grains = [new THREE.BufferAttribute(this.spray.from, 4), new THREE.BufferAttribute(this.spray.speed, 3)];
    g.setAttribute('iFrom', this.grains[0]);
    g.setAttribute('position1', this.grains[1]);
    g.setDrawRange(0, GRAINS);
    const dust = new THREE.Points(g, new THREE.ShaderMaterial({ vertexShader: SPRAY_VERT, fragmentShader: SPRAY_FRAG, uniforms, transparent: true, depthWrite: false }));
    dust.frustumCulled = false;
    this.scene.add(dust);
  }

  update(a: AudioFeatures, dt: number, aspect: number, _fg: THREE.Color, accent: THREE.Color, accent2: THREE.Color, opacity: number, safe: boolean) {
    dt = Math.min(dt, 0.05);
    const ease = (from: number, to: number, tau: number) => lerp(from, to, 1 - Math.exp(-dt / tau)), bpm = clamp(a.bpm || 120, 60, 200), build = a.state === 'build' ? a.buildup : 0, drop = a.state === 'drop', rest = a.state === 'breakdown', beat = (dt * bpm) / 60, s = this.school, second = 60 / bpm;
    this.time += dt;
    this.camT += dt;
    const bar = Math.floor((this.beats + beat) / 4) !== Math.floor(this.beats / 4);
    this.beats += beat;
    this.peak = Math.max(this.peak * Math.exp(-dt / 6), 0.25);
    for (let i = 0; i < BANDS; i++) {
      const x = a.spectrum[Math.floor(100 * (i / BANDS) ** 1.5)];
      this.peak = Math.max(this.peak, x);
      const v = smoothstep(0.2, 1, x / this.peak);
      this.bands[i] = ease(this.bands[i], v, v > this.bands[i] ? 0.11 : 0.16);
    }
    for (this.pastT += dt; this.pastT > 1 / 60; this.pastT -= 1 / 60) {
      this.head = (this.head + 1) % PAST;
      for (let i = 0; i < BANDS; i++) this.past[i * PAST + this.head] = this.bands[i];
      this.pastMap.needsUpdate = true;
    }
    this.night = ease(this.night, rest ? 1 : 0, rest ? 0.9 : 0.35);
    this.spiral = ease(this.spiral, build > 0.05 ? 1 : 0, 0.6);
    this.rings = ease(this.rings, drop ? 1 : 0, drop ? 0.1 : 0.8);
    this.spin += beat * (drop ? 0.5 : 0.4 + 2.2 * build);
    this.sweep = ((((this.beats / 8) % 1) + 1) % 1) * (HALF * 2 + 1) - HALF - 0.5;

    if (a.dropHit) {
      this.dropBeats = 0;
      s.jump(0, 4.4, second * 4, 3.3);
    } else if (drop) {
      this.dropBeats += beat;
      if (this.dropBeats > 16) {
        this.dropBeats -= 16;
        s.jump(0, 4.4, second * 4, 3.3);
      }
      if (a.kickHit) s.jumpNext(1.6 + 1.1 * a.bass, second * 2, 1.45);
      if (a.snareHit) s.jumpNext(2.6, second * 2.3, 1.7);
    } else if (rest && bar) s.jumpNext(2.3, second * 4, 1.7);
    else if (bar && build > 0.5) s.jumpNext(0.9, second * 1.6);
    if ((a.kickHit && (drop || build > 0.3)) || a.dropHit) {
      this.waves[this.waveN].set(0, a.dropHit ? 1.6 : (drop ? 0.75 : 0.3) * (safe ? 0.8 : 1));
      this.waveN = (this.waveN + 1) % 4;
    }
    for (const w of this.waves) w.x += dt;
    s.update(dt, drop ? 0.75 : clamp(build * 2.5), drop ? 1.9 : rest ? 0.45 : 0.8 + 2.4 * build, rest ? 0.35 : 0.3 + 0.7 * a.bass);
    this.splash(dt, rest);
    this.direct(a);
    this.aim(aspect);

    const u = this.u, k = this.stir.u;
    s.fish.forEach((x, i) => {
      this.place.setXYZW(i, x.x, x.y, x.z, x.size);
      this.pose.setXYZW(i, x.yaw, x.pitch, x.phase, i);
      k.uKoi.value[i].set(x.x, x.z, x.y, x.size);
      k.uWay.value[i].set(Math.sin(x.yaw), Math.cos(x.yaw));
    });
    this.place.needsUpdate = this.pose.needsUpdate = true;
    if (this.spray.dirty) for (const g of this.grains) g.needsUpdate = true;
    this.spray.dirty = false;
    k.uDt.value = dt;
    k.uSweep.value = this.sweep;
    k.uHeal.value = drop ? 0.5 : 0.09;
    const l = this.lay.u;
    l.uHead.value = this.head;
    l.uSpiral.value = this.spiral;
    l.uRings.value = this.rings;
    l.uSpin.value = this.spin;
    u.uAccent.value.copy(accent);
    u.uAccent2.value.copy(accent2);
    u.uNight.value = this.night;
    u.uTime.value = u.uNow.value = this.time;
    u.uKick.value = a.kick * (safe ? 0.6 : 1);
    this.sky.u.uDisc.value = 0.205 + 0.03 * u.uKick.value * (1 - this.night);
    this.comp.u.uFade.value = opacity;
  }

  /** sand flies where a fish breaks through, and falls off it in the air */
  private splash(dt: number, rest: boolean) {
    this.school.fish.forEach((f, i) => {
      const was = this.was[i], g = f.size, vx = Math.sin(f.yaw), vz = Math.cos(f.yaw);
      if ((was < 0) !== (f.y < 0) && f.leap >= 0 || (was > 0 && f.y <= 0)) {
        this.hits[this.hitN++ % 4].set(f.x, f.z, 0.17 * g, 0.62 * g);
        this.spray.add(Math.round((rest ? 120 : 420) * g), this.time, f.x, 0.03, f.z, 0.4 * g, 2.3 + 1.1 * g, vx * 1.2, vz * 1.2);
      } else if (f.y > 0) this.spray.add(Math.round(dt * 900 * g), this.time, f.x - vx * 0.4 * g, f.y - 0.1 * g, f.z - vz * 0.4 * g, 0.3 * g, 0.35, vx * 1.6, vz * 1.6);
      this.was[i] = f.y;
    });
  }

  private direct(a: AudioFeatures) {
    if (a.barHit) this.bars++;
    if (a.dropHit) return this.setCam('LEAP');
    const next: readonly ZenCam[] = a.state === 'drop' ? ['LEAP', 'TOP'] : a.state === 'build' ? ['SPIRAL'] : a.state === 'breakdown' ? ['MOON', 'FOLLOW'] : ['LOW', 'TOP', 'FOLLOW'];
    if (!next.includes(this.cam)) this.setCam(next[0]);
    else if (this.bars >= (this.cam === 'LEAP' ? 8 : 4) && this.camT > 6) this.setCam(next[(next.indexOf(this.cam) + 1) % next.length]);
  }
  private setCam(c: ZenCam) {
    this.cam = c;
    this.camT = 0;
    this.bars = 0;
  }

  private aim(aspect: number) {
    const t = this.camT, c = this.camera, at = c.position, look = new THREE.Vector3(), wide = Math.max(0, 1.6 - aspect) * 0.4, sun = this.u.uSun.value as THREE.Vector3, sx = sun.x / Math.hypot(sun.x, sun.z), sz = sun.z / Math.hypot(sun.x, sun.z);
    let fov = 42;
    c.up.set(0, 1, 0);
    // most cameras look towards the sun: then every line has a shadow
    const from = (back: number, side: number, y: number) => at.set(-sx * back - sz * side, y, -sz * back + sx * side);
    if (this.cam === 'TOP') {
      at.set(0, 13.2 - 0.1 * t, 0.01);
      c.up.set(Math.sin(t * 0.03), 0, -Math.cos(t * 0.03));
    } else if (this.cam === 'FOLLOW') {
      if (t < 0.05) this.seenFish = this.school.fish.reduce((p, q) => (Math.hypot(q.x, q.z) < Math.hypot(p.x, p.z) ? q : p));
      const f = this.seenFish, k = t < 0.05 ? 1 : 0.06;
      this.seen.lerp(look.set(f.x, 0, f.z), k);
      at.set(this.seen.x - sx * 2.6 - sz * 0.6, 1.15, this.seen.z - sz * 2.6 + sx * 0.6);
      look.copy(this.seen);
      fov = 46;
    } else if (this.cam === 'SPIRAL') {
      const w = t * 0.12;
      at.set(Math.sin(w + 2.4) * 5.6, 6.6 - 0.25 * Math.min(t, 8), Math.cos(w + 2.4) * 5.6);
    } else if (this.cam === 'LEAP') {
      from(6.7 - 0.02 * t, 1.6 * Math.sin(t * 0.13), 0.75);
      look.set(sx * 1.5, 1.7, sz * 1.5);
      fov = 58;
    } else if (this.cam === 'MOON') {
      from(6.6, -1.2 + 0.08 * t, 1.25);
      look.set(sx * 2, 1.75, sz * 2);
      fov = 50;
    } else {
      from(5.6, 1.5 - 0.1 * t, 0.95);
      look.set(sx * 0.5, 0.55, sz * 0.5);
    }
    c.fov = Math.min(95, fov * (1 + wide));
    c.aspect = aspect;
    c.updateProjectionMatrix();
    c.lookAt(look);
    c.updateMatrixWorld();
    this.u.uEye.value.copy(at);
    const s = this.sky.u, h = Math.tan((c.fov * Math.PI) / 360);
    c.matrixWorld.extractBasis(s.uRight.value, s.uUp.value, s.uFore.value);
    s.uFore.value.negate();
    s.uLens.value.set(h * aspect, h);
  }
  private seen = new THREE.Vector3();
  private seenFish = this.school.fish[0];

  render(r: THREE.WebGLRenderer, target: THREE.WebGLRenderTarget) {
    if (this.out.width !== target.width || this.out.height !== target.height) this.out.setSize(target.width, target.height);
    const old = r.getClearColor(new THREE.Color()), alpha = r.getClearAlpha();
    if (this.fresh) {
      // first of all the garden is freshly raked everywhere
      r.setClearColor(new THREE.Color(0, 1, 0), 1);
      r.setRenderTarget(this.stirred.read);
      r.clear();
      this.fresh = false;
    }
    this.stir.u.tOld.value = this.stirred.read.texture;
    this.stir.render(r, this.stirred.write);
    this.stirred.swap();
    // a crater is made once
    for (const h of this.hits) h.w = 0;
    this.lay.u.tStir.value = this.stirred.read.texture;
    this.lay.render(r, this.height);
    r.autoClear = false;
    r.setClearColor(0x000000, 1);
    r.setRenderTarget(this.shade);
    r.clear();
    r.render(this.casts, this.camera);
    r.setClearColor(old, alpha);
    this.u.uPx.value = target.height / (2 * Math.tan((this.camera.fov * Math.PI) / 360));
    r.setRenderTarget(this.out);
    r.clear();
    this.sky.render(r, this.out, 0, false);
    r.autoClear = false;
    r.render(this.scene, this.camera);
    this.comp.render(r, target, 0, false);
  }

  dispose() {
    for (const o of [this.stir, this.lay, this.sky, this.comp, this.stirred.a, this.stirred.b, this.height, this.shade, this.out, this.pastMap]) o.dispose();
    for (const m of [...this.scene.children, ...this.casts.children] as THREE.Mesh[]) {
      m.geometry.dispose();
      (m.material as THREE.Material).dispose();
    }
  }
}
