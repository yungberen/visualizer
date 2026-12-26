import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';
import type { AudioFeatures } from '../../audio/audioEngine';
import { CLOUDS, COUNT, KERNEL_R, KINDS, POP_R, Pan, buildCorn } from '../../popcorn/pan';
import { clamp, lerp, smoothstep } from '../../util/math';
import { Pass, makeRT } from '../pass';
import { BACK_FRAG, CORN_FRAG, CORN_VERT, FLAME_FRAG, FLAME_VERT, HEIGHT_FRAG, THING_FRAG, THING_VERT } from './popcornShaders';
import { PRINT_COMP } from './popup';

export const POPCORN_CAMS = ['PAN', 'LOW', 'TOP', 'FLAME', 'BURST', 'RING', 'CLOUDS'] as const;
export type PopcornCam = (typeof POPCORN_CAMS)[number];
const BANDS = 24, TONGUES = 56, EACH = COUNT / KINDS;

/** POPCORN: corn in a copper pan. The build takes the light away and heats it, the drop pops all of it. */
export class Popcorn {
  cam: PopcornCam = 'PAN';
  night = 0;
  pan = new Pan();

  private time = 0;
  private beats = 0;
  private camT = 0;
  private bars = 0;
  private dropBeats = 0;
  private angle = 0.6;
  private heat = 0;
  private day = 0.8;
  private peak = 0.3;
  private bands = new Float32Array(BANDS);
  private bandMap = new THREE.DataTexture(this.bands, BANDS, 1, THREE.RedFormat, THREE.FloatType);
  private lift = new Float32Array(CLOUDS);
  private scene = new THREE.Scene();
  private corn = new THREE.Scene();
  private things = new THREE.Group();
  private camera = new THREE.PerspectiveCamera(40, 1, 0.05, 60);
  private above = new THREE.OrthographicCamera(-3.5, 3.5, 3.5, -3.5, 0.1, 20);
  private butter: THREE.Mesh;
  private attrs: THREE.InstancedBufferAttribute[] = [];
  private u: Record<string, THREE.IUniform>;
  private height = makeRT(256, 256, { depth: true });
  // colours are already what the screen shows, 8 bits are enough
  private out = makeRT(2, 2, { samples: 4, depth: true, type: THREE.UnsignedByteType });
  private heightMat: THREE.ShaderMaterial;
  private back: Pass;
  private comp = new Pass(PRINT_COMP, { tMap: { value: this.out.texture }, uFade: { value: 1 } }, { blending: THREE.AdditiveBlending, transparent: true });

  constructor() {
    const f = (v = 0) => ({ value: v }), col = () => ({ value: new THREE.Color() });
    this.bandMap.minFilter = this.bandMap.magFilter = THREE.LinearFilter;
    this.u = { tBands: { value: this.bandMap }, tHeight: { value: this.height.texture }, uAccent: col(), uAccent2: col(), uWall: col(), uSun: { value: new THREE.Vector3() }, uEye: { value: new THREE.Vector3() }, uMoon: { value: new THREE.Vector3() }, uDay: f(1), uHeat: f(), uNight: f(), uTime: f(), uKick: f(), uSize: { value: new THREE.Vector2(KERNEL_R, POP_R) }, uSwell: f(), uGas: f(1) };
    const uniforms = this.u, mat = new THREE.ShaderMaterial({ vertexShader: CORN_VERT, fragmentShader: CORN_FRAG, uniforms });
    this.heightMat = new THREE.ShaderMaterial({ vertexShader: CORN_VERT, fragmentShader: HEIGHT_FRAG, uniforms });
    for (let k = 0; k < KINDS; k++) {
      const g = buildCorn(k), from = k * EACH;
      for (const [name, a, s] of [['iPos', this.pan.pos, 3], ['iQuat', this.pan.quat, 4], ['iForm', this.pan.form, 2]] as const) {
        const at = new THREE.InstancedBufferAttribute(a.subarray(from * s, (from + EACH) * s), s);
        at.setUsage(THREE.DynamicDrawUsage);
        g.setAttribute(name, at);
        this.attrs.push(at);
      }
      g.instanceCount = EACH;
      const m = new THREE.Mesh(g, mat);
      m.frustumCulled = false;
      this.corn.add(m);
    }
    const thing = (g: THREE.BufferGeometry, uMat: number, x = 0, y = 0, z = 0, rx = 0, rz = 0) => {
      const m = new THREE.Mesh(g, new THREE.ShaderMaterial({ vertexShader: THING_VERT, fragmentShader: THING_FRAG, uniforms: { ...uniforms, uMat: { value: uMat } }, side: THREE.DoubleSide, transparent: uMat === 2, depthWrite: uMat !== 2 }));
      m.position.set(x, y, z);
      m.rotation.set(rx, 0, rz);
      m.frustumCulled = false;
      this.things.add(m);
      return m;
    };
    const p = (a: number[][]) => a.map(([x, y]) => new THREE.Vector2(x, y));
    thing(new THREE.LatheGeometry(p([[0, 0], [1.94, 0], [2.02, 0.03], [2.06, 0.1], [2.3, 0.8], [2.33, 0.83], [2.36, 0.8], [2.12, 0.06], [2.05, -0.03], [1.95, -0.06], [0, -0.06]]), 96), 0);
    // handle, three rivets
    thing(new RoundedBoxGeometry(2.6, 0.09, 0.34, 4, 0.045), 1, 3.55, 0.86, 0, 0, 0.12);
    thing(new THREE.BoxGeometry(0.5, 0.05, 0.22), 1, 2.3, 0.62, 0, 0, 0.75);
    thing(new THREE.CylinderGeometry(1.12, 1.3, 0.3, 48), 1, 0, -1.18);
    for (let i = 0; i < 4; i++) {
      const a = (i + 0.5) * Math.PI * 0.5;
      thing(new THREE.BoxGeometry(1.5, 0.09, 0.09), 1, Math.cos(a) * 1.75, -0.12, Math.sin(a) * 1.75).rotation.y = -a;
      thing(new THREE.CylinderGeometry(0.05, 0.05, 1.25, 8), 1, Math.cos(a) * 2.45, -0.73, Math.sin(a) * 2.45);
    }
    thing(new THREE.CircleGeometry(18, 64), 2, 0, -1.34, 0, -Math.PI / 2);
    this.butter = thing(new RoundedBoxGeometry(1.5, 1.05, 0.5, 6, 0.16).scale(1.25, 1.25, 1.25), 3);
    this.scene.add(this.things);
    const g = new THREE.InstancedBufferGeometry(), q = new THREE.PlaneGeometry(2, 1, 1, 8).translate(0, 0.5, 0);
    g.index = q.index;
    g.setAttribute('position', q.getAttribute('position'));
    g.setAttribute('iAt', new THREE.InstancedBufferAttribute(Float32Array.from({ length: TONGUES }, (_, i) => (i + 0.5) / TONGUES), 1));
    g.instanceCount = TONGUES;
    const gas = new THREE.Mesh(g, new THREE.ShaderMaterial({ vertexShader: FLAME_VERT, fragmentShader: FLAME_FRAG, uniforms, blending: THREE.AdditiveBlending, transparent: true, depthWrite: false }));
    gas.frustumCulled = false;
    this.scene.add(gas);
    this.above.position.y = 12;
    this.above.up.set(0, 0, -1);
    this.above.lookAt(0, 0, 0);
    this.back = new Pass(BACK_FRAG, { ...uniforms, uAspect: f(1), uTilt: f() });
    // let the kernels settle, so that the first picture is not a rain
    for (let i = 0; i < 240; i++) this.pan.step(1 / 90, 0, 0, this.lift);
  }

  update(a: AudioFeatures, dt: number, aspect: number, _fg: THREE.Color, accent: THREE.Color, accent2: THREE.Color, opacity: number, safe: boolean) {
    dt = Math.min(dt, 0.05);
    const ease = (from: number, to: number, tau: number) => lerp(from, to, 1 - Math.exp(-dt / tau)), bpm = clamp(a.bpm || 120, 60, 200), build = a.state === 'build' ? a.buildup : 0, drop = a.state === 'drop', rest = a.state === 'breakdown', soft = safe ? 0.6 : 1, pan = this.pan, beat = (dt * bpm) / 60;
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
    this.bandMap.needsUpdate = true;
    for (let i = 0; i < CLOUDS; i++) this.lift[i] = this.bands[1 + i * 2];
    this.night = ease(this.night, rest ? 1 : 0, rest ? 0.8 : 0.3);
    this.heat = ease(this.heat, drop ? 0.35 : build ? 0.25 + 0.95 * build : rest ? 0 : 0.12, 0.3);
    // the lamps come back at once, but in safe mode not as a flash
    this.day = ease(this.day, drop ? 1 : rest ? 0 : build ? lerp(0.7, 0.06, build ** 0.6) : 0.85, drop ? (safe ? 0.35 : 0.05) : 0.4);

    if (a.dropHit) {
      this.dropBeats = 0;
      pan.burst();
      pan.kick(3);
    } else if (drop) this.dropBeats += beat;
    if (a.kickHit && !a.dropHit) {
      if (drop) {
        pan.popSome(60, 6);
        pan.kick(2.2, 7.2);
      } else if (!rest) {
        pan.kick(0.7 + 1.1 * a.bass + 0.8 * build);
        pan.popSome(build > 0.6 ? 1 : 3, 4.6);
      }
    }
    const phase = this.dropBeats % 16, ring = drop && phase > 7.9 && phase < 14.6;
    this.ring = ease(this.ring, ring ? 1 : 0, ring ? 0.25 : 0.04);
    pan.turn += dt * 0.35;
    if (rest || ring) pan.popSome(4, 1.5, 99);
    else if (!drop) pan.tidy(build ? 6 : 26);
    // bullet time: once in four bars the fountain hangs in the air for two beats while the camera walks on
    const slow = drop && phase > 4.7 && phase < 7.2 ? 0.13 : drop && this.dropBeats < 1.6 && this.dropBeats > 0.55 ? 0.22 : 1, pace = (this.pace = ease(this.pace, slow, slow < 1 ? 0.07 : 0.12));
    this.direct(a);
    this.aim(dt, aspect, pace);
    const steps = 2, h = (dt * pace * (drop ? 1.25 : 1)) / steps;
    for (let i = 0; i < steps; i++) pan.step(h, 0.05 * a.level + 0.35 * build + 0.12 * a.hat, this.night, this.lift, this.ring < 0.01 ? 0 : this.ring, this.bands);
    for (const x of this.attrs) x.needsUpdate = true;

    const u = this.u;
    u.uAccent.value.copy(accent);
    u.uAccent2.value.copy(accent2);
    // copper and corn are orange, so the wall never is: take the other accent, or teal
    const c = [accent, accent2].map((k) => k.getHSL({ h: 0, s: 0, l: 0 })).find((k) => k.s > 0.25 && k.h > 0.2 && k.h < 0.9)?.h ?? 0.49, now = this.hue;
    this.hue = ease(now, c, 0.6);
    u.uWall.value.setHSL(this.hue, 0.66, 0.44);
    u.uDay.value = this.day;
    u.uHeat.value = this.heat;
    u.uNight.value = this.night;
    u.uTime.value = this.time;
    u.uKick.value = a.kick * soft;
    u.uSwell.value = 0.22 * build * (0.8 + 0.2 * Math.sin(this.time * 60));
    u.uGas.value = ease(u.uGas.value, rest ? 0 : 0.6 + 0.55 * build + (drop ? 0.4 : 0), 0.3);
    this.butter.position.set(1.3 + 0.15 * Math.sin(this.time * 0.3), lerp(13, 6.3, smoothstep(0, 1, this.night)), -1.6);
    this.butter.rotation.set(0.12 * Math.sin(this.time * 0.4), 0.45 + 0.2 * Math.sin(this.time * 0.23), 0.16);
    this.butter.visible = this.night > 0.02;
    u.uMoon.value.copy(this.butter.position);
    this.back.u.uAspect.value = aspect;
    this.comp.u.uFade.value = opacity;
  }
  private pace = 1;
  private ring = 0;
  private hue = 0.49;

  private direct(a: AudioFeatures) {
    if (a.barHit) this.bars++;
    if (a.dropHit) return this.setCam('BURST');
    const four = this.dropBeats / 16, drop: PopcornCam = four % 1 > 0.49 ? 'RING' : Math.floor(four) % 2 ? 'TOP' : 'BURST';
    const next: readonly PopcornCam[] = a.state === 'drop' ? [drop] : a.state === 'build' ? ['FLAME', 'LOW'] : a.state === 'breakdown' ? ['CLOUDS'] : ['PAN', 'LOW', 'TOP', 'FLAME'];
    if (!next.includes(this.cam)) this.setCam(next[0]);
    else if (next.length > 1 && this.bars >= 4 && this.camT > 6) this.setCam(next[(next.indexOf(this.cam) + 1) % next.length]);
  }
  private setCam(c: PopcornCam) {
    this.cam = c;
    this.camT = 0;
    this.bars = 0;
  }

  private aim(dt: number, aspect: number, pace: number) {
    const t = this.camT, c = this.camera, at = c.position, look = new THREE.Vector3(), wide = Math.max(0, 1.5 - aspect) * 0.5;
    this.angle += dt * (this.cam === 'BURST' ? 0.16 + 0.75 * (1 - pace) : 0.07);
    const x = Math.sin(this.angle), z = Math.cos(this.angle);
    c.up.set(0, 1, 0);
    c.fov = 40;
    if (this.cam === 'LOW') {
      at.set(x * 1.55, 0.62, z * 1.55);
      look.set(-x * 0.6, 0.12, -z * 0.6);
      c.fov = 58;
    } else if (this.cam === 'TOP') {
      at.set(0, 7.4 - 0.05 * t, 0.01);
      c.up.set(Math.sin(this.angle * 1.5), 0, -Math.cos(this.angle * 1.5));
    } else if (this.cam === 'FLAME') {
      at.set(x * 6.3, -0.55, z * 6.3);
      look.set(0, -0.1, 0);
      c.fov = 38;
    } else if (this.cam === 'BURST') {
      at.set(x * 5.4, 0.95, z * 5.4);
      look.set(0, 1.75, 0);
      c.fov = 56;
    } else if (this.cam === 'RING') {
      at.set(x * 9.6, 4.2, z * 9.6);
      look.set(0, 1.35, 0);
      c.fov = 50;
    } else if (this.cam === 'CLOUDS') {
      const w = 0.35 * Math.sin(t * 0.12);
      at.set(w * 5, 1.15 + 0.02 * t, 7.4);
      look.set(0, 3.05, 0);
      c.fov = 50;
    } else {
      at.set(x * 5.6, 4.1, z * 5.6);
      look.set(0, 0.15, 0);
    }
    c.fov = Math.min(95, c.fov * (1 + wide));
    c.aspect = aspect;
    c.updateProjectionMatrix();
    c.lookAt(look);
    c.updateMatrixWorld();
    this.pan.eye.copy(this.cam === 'LOW' ? at : look.set(0, 99, 0));
    this.u.uEye.value.copy(at);
    // the key lamp stands beside the camera, as in a studio
    const k = this.cam === 'TOP' ? 0.9 : this.angle + 0.95;
    this.u.uSun.value.set(Math.sin(k) * 0.62, 0.78, Math.cos(k) * 0.62).normalize();
    this.back.u.uTilt.value = new THREE.Vector3(0, 0, -1).applyQuaternion(c.quaternion).y;
  }

  render(r: THREE.WebGLRenderer, target: THREE.WebGLRenderTarget) {
    if (this.out.width !== target.width || this.out.height !== target.height) this.out.setSize(target.width, target.height);
    const old = r.getClearColor(new THREE.Color()), alpha = r.getClearAlpha();
    // how high the corn stands, seen from above: enough for soft shadows
    this.u.tHeight.value = null;
    this.corn.overrideMaterial = this.heightMat;
    r.setClearColor(new THREE.Color(-9, -9, -9), 1);
    r.setRenderTarget(this.height);
    r.clear();
    r.render(this.corn, this.above);
    this.corn.overrideMaterial = null;
    this.u.tHeight.value = this.height.texture;
    r.setClearColor(old, alpha);
    r.setRenderTarget(this.out);
    r.clear();
    this.back.render(r, this.out, 0, false);
    r.autoClear = false;
    r.render(this.corn, this.camera);
    r.render(this.scene, this.camera);
    this.comp.render(r, target, 0, false);
  }

  dispose() {
    for (const o of [this.back, this.comp, this.height, this.out, this.bandMap, this.heightMat]) o.dispose();
    for (const s of [this.scene, this.corn]) s.traverse((o) => {
      if (!(o instanceof THREE.Mesh)) return;
      o.geometry.dispose();
      (o.material as THREE.Material).dispose();
    });
  }
}
