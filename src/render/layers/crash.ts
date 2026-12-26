import * as THREE from 'three';
import type { AudioFeatures } from '../../audio/audioEngine';
import { DIALOGS, Desk, H, W } from '../../crash/desk';
import { clamp, lerp, smoothstep } from '../../util/math';
import { Pass, makeRT } from '../pass';
import { PRINT_COMP } from './popup';
import { OUT_FRAG, OUT_VERT, SOLID_FRAG, SOLID_VERT, TUBE_FRAG, TUBE_VERT } from './crashShaders';

export const CRASH_CAMS = ['SCREEN', 'MACRO', 'ROOM', 'KEYS', 'OUT'] as const;
export type CrashCam = (typeof CRASH_CAMS)[number];
const KEYS = 15 * 5, FLYERS = 130;

/** CRASH: a desktop of 1995 plays the song, runs into errors, and at the drop they climb out of the monitor. */
export class Crash {
  cam: CrashCam = 'SCREEN';
  night = 0;
  /** 0 = every message is on the screen, 1 = they are all in the room */
  out = 0;
  readonly desk = new Desk();

  private time = 0;
  private beats = 0;
  private camT = 0;
  private bars = 0;
  private off = 0;
  private tear = 0;
  private peak = 0.3;
  private keys = new Float32Array(KEYS);
  private keyMap = new THREE.DataTexture(this.keys, KEYS, 1, THREE.RedFormat, THREE.FloatType);
  private screen: THREE.Texture;
  private sprites: THREE.Texture;
  private skin = { title: '', back: '', hot: '' };
  private scene = new THREE.Scene();
  private camera = new THREE.PerspectiveCamera(30, 1, 0.05, 100);
  private look = new THREE.Vector3();
  private spot = new THREE.Vector3();
  private flyers: THREE.Mesh;
  private rt = makeRT(2, 2, { samples: 4, depth: true });
  private comp = new Pass(PRINT_COMP, { tMap: { value: this.rt.texture }, uFade: { value: 1 } }, { blending: THREE.AdditiveBlending, transparent: true });
  private u: Record<string, THREE.IUniform>;
  private c = new THREE.Color();

  constructor() {
    const f = (v = 0) => ({ value: v }), v3 = () => ({ value: new THREE.Vector3() }), tex = (c: HTMLCanvasElement | null) => (c ? new THREE.CanvasTexture(c) : new THREE.Texture());
    this.screen = tex(this.desk.canvas);
    this.screen.magFilter = THREE.LinearFilter;
    this.screen.minFilter = THREE.LinearMipmapLinearFilter;
    this.screen.generateMipmaps = true;
    this.sprites = tex(this.desk.sprites);
    this.sprites.anisotropy = 8;
    this.sprites.magFilter = THREE.NearestFilter;
    this.u = { tScreen: { value: this.screen }, tSprites: { value: this.sprites }, tKeys: { value: this.keyMap }, uKinds: f(DIALOGS), uEye: v3(), uCamX: v3(), uCamY: v3(), uTime: f(), uBeat: f(), uKick: f(), uGlow: f(1), uNight: f(), uOff: f(), uTear: f(), uOut: f(), uWarp: f(), uClear: f(), uHot: { value: new THREE.Color() } };
    const solid = (g: THREE.BufferGeometry, color: number, shine: number) => {
      if (!g.getAttribute('aKey')) g.setAttribute('aKey', new THREE.Float32BufferAttribute(new Float32Array(g.getAttribute('position').count).fill(-1), 1));
      return this.add(g, new THREE.ShaderMaterial({ vertexShader: SOLID_VERT, fragmentShader: SOLID_FRAG, uniforms: { ...this.u, uColor: { value: new THREE.Color(color) }, uShine: f(shine) } }));
    };
    // the case: a front with a hole, a box that gets narrower towards the back
    const front = rounded(5.1, 4.25, 0.28);
    front.holes.push(rounded(3.96, 2.96, 0.2, 0.12));
    solid(new THREE.ExtrudeGeometry(front, { depth: 0.42, bevelEnabled: true, bevelSize: 0.07, bevelThickness: 0.09, bevelSegments: 4, curveSegments: 8 }).translate(0, -0.12, -0.16), 0xcfc4a6, 0.12);
    const back = new THREE.BoxGeometry(5.0, 4.15, 2.9, 1, 1, 6).translate(0, -0.12, -1.62), bp = back.getAttribute('position');
    for (let i = 0; i < bp.count; i++) {
      const s = 1 - 0.42 * smoothstep(-0.7, -3.1, bp.getZ(i));
      bp.setXY(i, bp.getX(i) * s, (bp.getY(i) + 0.12) * s - 0.12);
    }
    back.computeVertexNormals();
    solid(back, 0xc4b998, 0);
    solid(new THREE.CylinderGeometry(0.9, 1.25, 0.42, 40).translate(0, -2.43, -1.2), 0xb8ad8c, 0.05);
    solid(new THREE.CylinderGeometry(0.06, 0.06, 0.06, 16).rotateX(Math.PI / 2).translate(2.1, -2.0, 0.36), 0x50ff70, 0);
    solid(new THREE.PlaneGeometry(40, 30).rotateX(-Math.PI / 2).translate(0, -2.64, 0), 0x4a2f24, 0.5);
    solid(new THREE.PlaneGeometry(60, 30).translate(0, 8, -9), 0x3a3550, 0);
    const base = new THREE.BoxGeometry(5.5, 0.16, 2.1).translate(0, -2.54, 2.9);
    solid(base, 0xc4b998, 0.1);
    const keys = new THREE.BoxGeometry(1, 1, 1), pos: number[] = [], nor: number[] = [], id: number[] = [], kp = keys.toNonIndexed().getAttribute('position'), kn = keys.toNonIndexed().getAttribute('normal');
    for (let k = 0; k < KEYS; k++) for (let i = 0; i < kp.count; i++) {
      const top = kp.getY(i) > 0 ? 0.8 : 1;
      pos.push(((k % 15) - 7) * 0.35 + kp.getX(i) * 0.31 * top, -2.38 + kp.getY(i) * 0.17 - 0.03 * (Math.floor(k / 15) - 2), 2.12 + Math.floor(k / 15) * 0.385 + kp.getZ(i) * 0.34 * top);
      nor.push(kn.getX(i), kn.getY(i), kn.getZ(i));
      id.push(k);
    }
    keys.dispose();
    const board = new THREE.BufferGeometry();
    board.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    board.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
    board.setAttribute('aKey', new THREE.Float32BufferAttribute(id, 1));
    solid(board, 0xe2dac2, 0.18);
    // the glass bulges
    const glass = new THREE.PlaneGeometry(4, 3, 40, 30), gp = glass.getAttribute('position');
    for (let i = 0; i < gp.count; i++) gp.setZ(i, bulge(gp.getX(i), gp.getY(i)));
    glass.computeVertexNormals();
    this.add(glass, new THREE.ShaderMaterial({ vertexShader: TUBE_VERT, fragmentShader: TUBE_FRAG, uniforms: this.u }));
    const quad = new THREE.InstancedBufferGeometry().copy(new THREE.PlaneGeometry(1, 1) as unknown as THREE.InstancedBufferGeometry);
    quad.setAttribute('aSeed', new THREE.InstancedBufferAttribute(Float32Array.from({ length: FLYERS * 4 }, (_, i) => ((Math.floor(i / 4) + 1) * [0.618, 0.7549, 0.5698, 0.8191][i % 4]) % 1), 4));
    quad.instanceCount = FLYERS;
    this.flyers = this.add(quad, new THREE.ShaderMaterial({ vertexShader: OUT_VERT, fragmentShader: OUT_FRAG, uniforms: this.u, side: THREE.DoubleSide }));
  }
  private add(g: THREE.BufferGeometry, m: THREE.Material) {
    const mesh = new THREE.Mesh(g, m);
    mesh.frustumCulled = false;
    this.scene.add(mesh);
    return mesh;
  }

  update(a: AudioFeatures, dt: number, aspect: number, _fg: THREE.Color, accent: THREE.Color, accent2: THREE.Color, opacity: number, safe: boolean) {
    dt = Math.min(dt, 0.05);
    const ease = (from: number, to: number, tau: number) => lerp(from, to, 1 - Math.exp(-dt / tau)), css = (c: THREE.Color, k: number) => `#${this.c.copy(c).multiplyScalar(k).getHexString()}`, drop = a.state === 'drop', rest = a.state === 'breakdown';
    this.time += dt;
    this.camT += dt;
    this.beats += (dt * clamp(a.bpm || 120, 60, 200)) / 60;
    this.peak = Math.max(this.peak * Math.exp(-dt / 6), 0.25);
    for (let i = 0; i < KEYS; i++) {
      // the keyboard types the song: low notes on the left
      const s = a.spectrum[Math.floor(((i % 15) / 15) ** 1.4 * 90) + Math.floor(i / 15)];
      this.peak = Math.max(this.peak, s);
      const v = smoothstep(0.45, 0.9, s / this.peak) * (Math.floor(i * 0.618 * 8 + this.beats * 2) % 3 === 0 ? 1 : 0.15);
      this.keys[i] = ease(this.keys[i], v, v > this.keys[i] ? 0.02 : 0.1);
    }
    this.keyMap.needsUpdate = true;
    if (rest && this.night < 0.05 && this.off === 0) this.off = 0.001;
    if (this.off > 0) this.off += dt / 0.7;
    if (this.off > 1.5 || !rest) this.off = 0;
    this.tear = a.dropHit ? (safe ? 0.6 : 1) : Math.max(this.tear * Math.exp(-dt / 0.2), a.state === 'build' ? 0.35 * a.buildup ** 4 : 0);
    this.night = ease(this.night, rest ? 1 : 0, rest ? 0.5 : 0.2);
    this.out = ease(this.out, drop ? 1.02 : 0, drop ? 0.55 : 0.28);
    if (this.out < 0.002) this.out = 0;
    Object.assign(this.skin, { title: css(accent, 0.62), back: css(accent2, 0.6), hot: css(accent, 1) });
    this.desk.update(a, dt, this.skin);
    this.screen.needsUpdate = this.sprites.needsUpdate = !!this.desk.canvas;
    this.direct(a);
    this.place(aspect);
    const u = this.u;
    u.uEye.value.copy(this.camera.position);
    this.camera.matrixWorld.extractBasis(u.uCamX.value, u.uCamY.value, new THREE.Vector3());
    u.uTime.value = this.time;
    u.uBeat.value = this.beats;
    u.uKick.value = a.kick * (safe ? 0.6 : 1);
    u.uGlow.value = (this.off > 0.6 ? 0.1 : 1) * (0.85 + 0.3 * a.kick * (safe ? 0.5 : 1));
    u.uNight.value = this.night;
    u.uOff.value = this.off > 1 ? Math.max(0, 1 - (this.off - 1) * 2) : this.off;
    u.uTear.value = this.tear;
    u.uOut.value = this.out;
    u.uWarp.value = 0.5 - 0.5 * Math.cos((this.beats * Math.PI) / 16);
    // the picture on the glass has to stay readable when the camera looks at it
    u.uClear.value = ease(u.uClear.value, this.cam === 'SCREEN' && this.out > 0.9 ? 1 : 0, 0.25);
    u.uHot.value.copy(accent);
    this.flyers.visible = this.out > 0;
    this.comp.u.uFade.value = opacity;
  }

  private direct(a: AudioFeatures) {
    if (a.barHit) this.bars++;
    if (a.dropHit) return this.setCam('OUT');
    const next: readonly CrashCam[] = a.state === 'drop' ? ['OUT', 'SCREEN', 'ROOM'] : a.state === 'breakdown' ? ['ROOM', 'SCREEN', 'KEYS'] : ['SCREEN', 'MACRO', 'ROOM', 'KEYS'];
    if (a.state === 'build') {
      if (this.cam !== 'SCREEN') this.setCam('SCREEN');
    } else if (!next.includes(this.cam)) this.setCam(next[0]);
    else if (this.bars >= 4 && this.camT > 6) this.setCam(next[(next.indexOf(this.cam) + 1) % next.length]);
  }
  private setCam(c: CrashCam) {
    this.cam = c;
    this.camT = 0;
    this.bars = 0;
    this.spot.copy(this.mouse());
  }
  /** where the pointer is on the glass */
  private mouse() {
    const x = (this.desk.cursor.x / W - 0.5) * 4, y = (0.5 - this.desk.cursor.y / H) * 3;
    return new THREE.Vector3(x, y, bulge(x, y));
  }

  private place(aspect: number) {
    const c = this.camera, t = this.camT, L = this.look, wide = Math.max(1, 1.45 / aspect);
    let fov = 30;
    L.set(0, -0.08, 0);
    if (this.cam === 'SCREEN') c.position.set(0.22 * Math.sin(t * 0.3), 0.08, (6.7 - 0.5 * smoothstep(0, 8, t)) * wide);
    else if (this.cam === 'MACRO') {
      // near enough to count the phosphors
      this.spot.lerp(this.mouse(), 0.03);
      L.copy(this.spot);
      c.position.set(L.x * 0.8 + 0.5 * Math.sin(t * 0.4), L.y - 0.35, 1.9);
    } else if (this.cam === 'ROOM') {
      const an = 0.62 * Math.cos(t * 0.13);
      fov = 34;
      L.set(0, -0.6, 0.4);
      c.position.set(Math.sin(an) * 10.5 * wide, 1.5 + 0.4 * Math.sin(t * 0.2), Math.cos(an) * 10.5 * wide);
    } else if (this.cam === 'KEYS') {
      fov = 44;
      L.set(0.3 * Math.sin(t * 0.2), -1.15, 0);
      c.position.set(1.7 * Math.sin(t * 0.17 + 0.6), -1.55, 5.1 * wide);
    } else {
      const an = -0.35 + 0.16 * t;
      fov = 46;
      L.set(0, 0.2, 0);
      c.position.set(Math.sin(an) * 9.2, 0.5 + 0.8 * Math.sin(t * 0.3), Math.cos(an * 0.8) * 9.2 * wide);
    }
    c.fov = fov;
    c.aspect = aspect;
    c.lookAt(L);
    c.updateProjectionMatrix();
    c.updateMatrixWorld();
  }

  render(r: THREE.WebGLRenderer, target: THREE.WebGLRenderTarget) {
    if (this.rt.width !== target.width || this.rt.height !== target.height) this.rt.setSize(target.width, target.height);
    r.setRenderTarget(this.rt);
    r.clear();
    r.render(this.scene, this.camera);
    this.comp.render(r, target, 0, false);
  }

  dispose() {
    for (const o of [this.comp, this.rt, this.keyMap, this.screen, this.sprites]) o.dispose();
    for (const m of this.scene.children as THREE.Mesh[]) {
      m.geometry.dispose();
      (m.material as THREE.Material).dispose();
    }
  }
}

const bulge = (x: number, y: number) => 0.17 - 0.026 * x * x - 0.03 * y * y;
function rounded(w: number, h: number, r: number, up = 0) {
  const s = new THREE.Shape(), x = w / 2, y = up + h / 2, b = up - h / 2;
  s.moveTo(-x + r, b).lineTo(x - r, b).quadraticCurveTo(x, b, x, b + r).lineTo(x, y - r).quadraticCurveTo(x, y, x - r, y).lineTo(-x + r, y).quadraticCurveTo(-x, y, -x, y - r).lineTo(-x, b + r).quadraticCurveTo(-x, b, -x + r, b);
  return s;
}
