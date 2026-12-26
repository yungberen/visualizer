import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import type { AudioFeatures } from '../../audio/audioEngine';
import { FOLK, GRIP, HEAD_UP, HEART, SMALL, Snow, TURN, buildWorld, dive, ground, type Pose } from '../../globe/world';
import { clamp, lerp, smoothstep } from '../../util/math';
import { Pass, makeRT } from '../pass';
import { BALL_FRAG, BALL_VERT, COVER_FRAG, FOLK_FRAG, FOLK_VERT, ROOM_FRAG, SNOW_FRAG, SNOW_VERT } from './globeShaders';
import { PRINT_COMP } from './popup';

export const GLOBE_CAMS = ['FRONT', 'BAND', 'SIDE', 'DIVE'] as const;
export type GlobeCam = (typeof GLOBE_CAMS)[number];
const BANDS = 24, LEVELS = 4;

/** GLOBE: a snowman holds a snow globe with the same snowman inside. The drop falls into it, and never arrives. */
export class Globe {
  cam: GlobeCam = 'FRONT';
  night = 0;
  /** how many balls deep we are */
  depth = 0;
  /** beats of the head throwing; whole numbers = everybody has a head again */
  toss = 0;

  private time = 0;
  private beats = 0;
  private camT = 0;
  private bars = 0;
  private rate = 0;
  private swirl = 0;
  private peak = 0.3;
  private bands = new Float32Array(BANDS);
  private bandMap = new THREE.DataTexture(this.bands, BANDS, 1, THREE.RedFormat, THREE.FloatType);
  private snow = new Snow(3200);
  private snowAt = new THREE.BufferAttribute(this.snow.pos, 3);
  private scene = new THREE.Scene();
  private camera = new THREE.PerspectiveCamera(58, 1, 0.02, 30);
  private ball: THREE.Mesh;
  // colours are already what the screen shows, so 8 bits are enough and half as heavy; only the two middle worlds have edges one can see
  private rts = Array.from({ length: LEVELS }, (_, k) => makeRT(2, 2, { samples: k === 1 || k === 2 ? 4 : 0, depth: true, type: THREE.UnsignedByteType }));
  private out = makeRT(2, 2);
  private u: Record<string, THREE.IUniform>;
  private cover = new Pass(COVER_FRAG, { tNext: { value: null } });
  private room: Pass;
  private comp = new Pass(PRINT_COMP, { tMap: { value: this.out.texture }, uFade: { value: 1 } }, { blending: THREE.AdditiveBlending, transparent: true });
  private pose: Pose = { at: new THREE.Vector3(), turn: new THREE.Quaternion() };

  constructor() {
    const f = (v = 0) => ({ value: v }), v4 = () => ({ value: FOLK.map(() => new THREE.Vector4()) }), col = () => ({ value: new THREE.Color() });
    this.u = { tBands: { value: this.bandMap }, uBody: v4(), uBodyS: v4(), uHead: v4(), uHeadS: v4(), uVoice: { value: FOLK.map(() => 0) }, uEye: { value: new THREE.Vector3() }, uGrip: { value: GRIP }, uAccent: col(), uAccent2: col(), uNight: f(), uTime: f(), uKick: f(), uLamp: f(1), uHaze: f(), uSize: f(), uNear: f(), tNext: { value: null }, uPx: { value: new THREE.Vector2() }, uDeep: f(), uBend: f(), uSmall: f(SMALL), uZoom: f(1) };
    const add = (o: THREE.Object3D) => {
      o.frustumCulled = false;
      this.scene.add(o);
      return o;
    };
    add(new THREE.Mesh(buildWorld(), new THREE.ShaderMaterial({ vertexShader: FOLK_VERT, fragmentShader: FOLK_FRAG, uniforms: this.u, side: THREE.DoubleSide })));
    const over = { transparent: true, depthWrite: false, blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor, blendSrcAlpha: THREE.OneFactor, blendDstAlpha: THREE.OneMinusSrcAlphaFactor };
    // the ball and the foot under it, as one window into the next world
    const hull = mergeGeometries([new THREE.SphereGeometry(1.0, 64, 40, 0, Math.PI * 2, 0, 2.28).toNonIndexed(), new THREE.CylinderGeometry(0.76, 1.0, 0.45, 48, 1, true).translate(0, -0.93, 0).toNonIndexed()]);
    hull.rotateY(TURN).scale(SMALL, SMALL, SMALL).translate(GRIP.x, GRIP.y, GRIP.z);
    this.ball = add(new THREE.Mesh(hull, new THREE.ShaderMaterial({ vertexShader: BALL_VERT, fragmentShader: BALL_FRAG, uniforms: this.u, ...over }))) as THREE.Mesh;
    this.ball.renderOrder = 1;
    const flakes = new THREE.BufferGeometry();
    flakes.setAttribute('position', this.snowAt);
    add(new THREE.Points(flakes, new THREE.ShaderMaterial({ vertexShader: SNOW_VERT, fragmentShader: SNOW_FRAG, uniforms: this.u, ...over }))).renderOrder = 2;
    this.room = new Pass(ROOM_FRAG, { ...this.u, tMap: { value: this.rts[0].texture }, uAspect: f(1), uTilt: f() });
  }

  update(a: AudioFeatures, dt: number, aspect: number, _fg: THREE.Color, accent: THREE.Color, accent2: THREE.Color, opacity: number, safe: boolean) {
    dt = Math.min(dt, 0.05);
    const ease = (from: number, to: number, tau: number) => lerp(from, to, 1 - Math.exp(-dt / tau)), bpm = clamp(a.bpm || 120, 60, 200), build = a.state === 'build' ? a.buildup : 0, drop = a.state === 'drop', rest = a.state === 'breakdown', soft = safe ? 0.6 : 1;
    this.time += dt;
    this.camT += dt;
    this.beats += (dt * bpm) / 60;
    this.peak = Math.max(this.peak * Math.exp(-dt / 6), 0.25);
    for (let i = 0; i < BANDS; i++) {
      const s = a.spectrum[Math.floor(100 * (i / BANDS) ** 1.5)];
      this.peak = Math.max(this.peak, s);
      const v = smoothstep(0.2, 1, s / this.peak);
      this.bands[i] = ease(this.bands[i], v, v > this.bands[i] ? 0.03 : 0.2);
    }
    this.bandMap.needsUpdate = true;
    this.night = ease(this.night, rest ? 1 : 0, rest ? 0.9 : 0.35);
    this.swirl = ease(this.swirl, drop ? 0.9 : build * 0.8, 0.5);
    this.snow.update(dt, a.dropHit ? 1.7 : a.kickHit ? (drop ? 0.75 : 0.35 + 0.6 * build) * (0.5 + 0.5 * a.bass) : 0, this.swirl);
    this.snowAt.needsUpdate = true;
    // in on the beat; a held breath backwards before it, and slowly out again at night
    const beat = this.beats % 1, step = 0.35 + 1.3 * (1 - beat) ** 2;
    this.rate = ease(this.rate, drop ? (bpm / 60 / 7) * step : rest ? -0.045 : build ? -0.05 * build : 0.02, drop ? 0.08 : 0.5);
    this.depth += this.rate * dt;
    // the heads only fly while it drops, and always land
    const land = Math.ceil(this.toss);
    if (drop) this.toss += (dt * bpm) / 60 / 2;
    else this.toss = Math.min(land, this.toss + (dt * bpm) / 60 / 2);
    this.people(a, build, rest);
    this.direct(a);
    this.aim(aspect);
    const u = this.u;
    u.uAccent.value.copy(accent);
    u.uAccent2.value.copy(accent2);
    u.uNight.value = this.night;
    u.uTime.value = this.time;
    u.uKick.value = a.kick * soft;
    u.uLamp.value = 0.5 + 0.9 * this.night + 0.5 * (drop ? 1 : 0);
    this.room.u.uAspect.value = aspect;
    this.comp.u.uFade.value = opacity;
  }

  /** everybody hops, bows, sings; at the drop six heads go round */
  private people(a: AudioFeatures, build: number, rest: boolean) {
    const u = this.u, six = FOLK.length - 1, whole = Math.floor(this.toss + 1e-6), f = this.toss - whole > 1e-4 ? this.toss - whole : 0;
    const seat = (i: number) => {
      const p = FOLK[i], phase = this.beats * Math.PI + (i % 2) * Math.PI * 0.5, up = rest ? 0 : Math.abs(Math.sin(phase)) * (i ? 0.45 : 0.08) * (0.35 + 0.65 * a.level + 0.4 * build), squash = 1 - 0.13 * (1 - Math.abs(Math.sin(phase))) * (rest ? 0.2 : 1) - 0.08 * a.kick, lean = 0.16 * Math.sin(this.beats * Math.PI * 0.5 + i) * (i ? 1 : 0.35), y = ground(p.x, p.z) + up * p.s;
      return { p, y, squash, lean, head: new THREE.Vector3(p.x + Math.cos(p.a) * lean * 0.7 * p.s, y + HEAD_UP * squash * p.s, p.z - Math.sin(p.a) * lean * 0.7 * p.s) };
    };
    const seats = FOLK.map((_, i) => seat(i));
    seats.forEach(({ p, y, squash, lean }, i) => {
      u.uBody.value[i].set(p.x, y, p.z, p.a);
      u.uBodyS.value[i].set(p.s, squash, lean, 0);
      // band by band: the big one sings the voice
      const band = i ? 2 + i * 3 : 9;
      u.uVoice.value[i] = rest ? 0.12 : smoothstep(0.25, 0.9, this.bands[band]) * (i % 2 === Math.floor(this.beats / 2) % 2 || !i ? 1 : 0.35);
    });
    for (let i = 0; i <= six; i++) {
      const from = i ? seats[1 + ((i - 1 + whole) % six)] : seats[0], to = i ? seats[1 + ((i + whole) % six)] : seats[0], k = i ? f * f * (3 - 2 * f) : 0, h = from.head.clone().lerp(to.head, k), fly = Math.sin(Math.PI * k), far = from.p.x * to.p.x < 0 ? 0.42 : 0.24;
      h.y += far * fly;
      // the big one lifts its head and lets it spin
      const own = i ? 0 : Math.sin(Math.PI * clamp(f, 0, 1)) * 0.1;
      h.y += own;
      u.uHead.value[i].set(h.x, h.y, h.z, lerp(from.p.a, to.p.a, k) + (i ? 0 : f * Math.PI * 2));
      u.uHeadS.value[i].set(lerp(from.p.s, to.p.s, k), i ? k * Math.PI * 2 : 0, (rest ? 0.12 : 0.1) * Math.sin(this.beats * Math.PI * (rest ? 0.25 : 1) + i) * (1 - fly), 0);
    }
  }

  private direct(a: AudioFeatures) {
    if (a.barHit) this.bars++;
    if (a.dropHit) return this.setCam('DIVE');
    const next: readonly GlobeCam[] = a.state === 'drop' ? ['DIVE'] : a.state === 'build' ? ['FRONT'] : a.state === 'breakdown' ? ['FRONT', 'SIDE'] : ['FRONT', 'BAND', 'SIDE'];
    if (!next.includes(this.cam)) this.setCam(next[0]);
    else if (this.bars >= 4 && this.camT > 6) this.setCam(next[(next.indexOf(this.cam) + 1) % next.length]);
  }
  private setCam(c: GlobeCam) {
    this.cam = c;
    this.camT = 0;
    this.bars = 0;
    // a cut may also start at the surface of a ball again
    this.depth = Math.floor(this.depth) + (c === 'DIVE' ? this.depth - Math.floor(this.depth) : 0.02);
  }

  private aim(aspect: number) {
    const t = this.camT, at = new THREE.Vector3(), look = new THREE.Vector3(), wide = Math.max(0, 1.4 - aspect) * 0.4;
    let fov = 56;
    if (this.cam === 'BAND') {
      at.set(-0.12 + 0.012 * t, -0.3, 0.84);
      look.set(-0.5 + 0.01 * t, -0.33, 0.36);
      fov = 58;
    } else if (this.cam === 'SIDE') {
      const an = 1.15 + 0.05 * t;
      at.set(Math.sin(an) * 0.86, -0.02, Math.cos(an) * 0.86);
      look.set(0, -0.14, 0.14);
    } else if (this.cam === 'DIVE') {
      at.set(0.16 * Math.sin(this.time * 0.35), 0.1, 0.99);
      look.copy(HEART);
      fov = 62;
    } else {
      at.set(0.18 * Math.sin(t * 0.18 + 0.3), 0.02, 0.985 + wide);
      look.set(0, -0.1, 0);
    }
    this.camera.fov = Math.min(100, fov * (1 + wide));
    this.camera.aspect = aspect;
    this.pose = { at, turn: new THREE.Quaternion().setFromRotationMatrix(new THREE.Matrix4().lookAt(at, look, new THREE.Vector3(0, 1, 0))) };
  }

  render(r: THREE.WebGLRenderer, target: THREE.WebGLRenderTarget) {
    if (this.out.width !== target.width || this.out.height !== target.height) for (const t of [...this.rts, this.out]) t.setSize(target.width, target.height);
    const f = this.depth - Math.floor(this.depth), u = this.u, c = this.camera, old = r.getClearColor(new THREE.Color()), alpha = r.getClearAlpha(), ball = this.ball.material as THREE.ShaderMaterial;
    u.uPx.value.set(1 / target.width, 1 / target.height);
    u.uZoom.value = 0.5 / Math.tan((c.fov * Math.PI) / 360);
    r.setClearColor(0x000000, 0);
    // from the smallest world to the one we have just left
    for (let k = LEVELS - 1; k >= 0; k--) {
      const n = f + 1 - k, p = dive(this.pose, n), s = SMALL ** n, away = p.at.distanceTo(GRIP) / SMALL;
      c.position.copy(p.at);
      c.quaternion.copy(p.turn);
      c.near = 0.018 * s;
      c.far = 9 * Math.max(1, s);
      c.updateProjectionMatrix();
      c.updateMatrixWorld();
      u.uEye.value.copy(p.at);
      u.uNear.value = c.near;
      u.uSize.value = target.height * u.uZoom.value * 2;
      // the oldest world fades before it is forgotten
      u.uHaze.value = k ? 0 : smoothstep(0.25, 1, f);
      u.uDeep.value = k === LEVELS - 1 ? 1 : 0;
      u.uBend.value = smoothstep(1.05, 1.9, away);
      const inside = away < 1.07;
      this.ball.visible = !inside;
      ball.side = THREE.FrontSide;
      u.tNext.value = k < LEVELS - 1 ? this.rts[k + 1].texture : null;
      r.setRenderTarget(this.rts[k]);
      r.clear();
      r.render(this.scene, c);
      if (inside && k < LEVELS - 1) {
        const m = this.cover.material;
        m.transparent = true;
        m.blending = THREE.CustomBlending;
        m.blendSrc = THREE.OneFactor;
        m.blendDst = THREE.OneMinusSrcAlphaFactor;
        this.cover.u.tNext.value = this.rts[k + 1].texture;
        this.cover.render(r, this.rts[k], 0, false);
        r.autoClear = false;
      }
    }
    r.setClearColor(old, alpha);
    this.room.u.uTilt.value = new THREE.Vector3(0, 0, -1).applyQuaternion(this.pose.turn).y;
    this.room.render(r, this.out);
    this.comp.render(r, target, 0, false);
  }

  dispose() {
    for (const o of [this.cover, this.room, this.comp, ...this.rts, this.out, this.bandMap]) o.dispose();
    for (const m of this.scene.children as THREE.Mesh[]) {
      m.geometry.dispose();
      (m.material as THREE.Material).dispose();
    }
  }
}
