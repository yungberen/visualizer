import * as THREE from 'three';
import type { AudioFeatures } from '../../audio/audioEngine';
import { clamp, lerp, smoothstep } from '../../util/math';
import { Pass, makeRT } from '../pass';
import { CHOIR_COMP } from './choirShaders';
import { ARGUS_FRAG, IRIS_FRAG, LASH_FRAG, LASH_VERT } from './irisShaders';
import { ResScaler } from './resScaler';

export const IRIS_CAMS = ['EYE', 'MACRO', 'PROFILE', 'ARGUS', 'DIVE'] as const;
export type IrisCam = (typeof IRIS_CAMS)[number];

const FREQ = 64, ROWS = 128, HZ = 30;
/** the reel: the last frames of one small eye, for the wall of late eyes */
const REEL = { x: 4, y: 5, w: 480, h: 360 };
const UPPER = 84, LOWER = 52;
/** half height of the picture in the frontal view the dive starts from and ends in */
const FRONT = { z: 5.2, tan: Math.tan((26 * Math.PI) / 360) };

export const lidUpper = (x: number, open: number) => {
  const s = clamp(x / 1.02, -1, 1);
  return -0.02 + lerp(-0.3, 0.6, open) * (1 - s * s) * (1 + 0.16 * s);
};
export const lidLower = (x: number, open: number) => {
  const s = clamp(x / 1.02, -1, 1);
  return -0.02 - lerp(0.3, 0.38, open) * (1 - s * s) * (1 - 0.14 * s);
};

/** where a ray of the frontal view lands on the iris, per unit of screen: the cornea magnifies */
export function irisPerScreen(): number {
  const u = 0.04, dir = new THREE.Vector3(0, u * FRONT.tan, -1).normalize(), o = new THREE.Vector3(0, 0, FRONT.z - 0.462);
  const b = o.dot(dir), t = -b - Math.sqrt(b * b - o.lengthSq() + 0.655 ** 2), p = o.addScaledVector(dir, t), n = p.clone().divideScalar(0.655);
  const eta = 1 / 1.336, c = -n.dot(dir), k = Math.sqrt(1 - eta * eta * (1 - c * c));
  const r = dir.multiplyScalar(eta).addScaledVector(n, eta * c - k);
  return (p.y + (r.y * (0.75 - (p.z + 0.462))) / r.z) / u;
}

/** IRIS: a giant eye that listens. The drop falls into the pupil, and there is another eye in there. */
export class Iris {
  cam: IrisCam = 'EYE';
  open = 0.8;
  /** how far into the pupil, 0..1; at 1 the inner eye fills the screen and takes over */
  dive = 0;
  /** eyes passed so far */
  level = 0;
  readonly res = new ResScaler(0.7);

  private K = irisPerScreen();
  private time = 0;
  private beat = 0;
  private camT = 0;
  private bars = 0;
  private side = 1;
  private blink = 0;
  private pupil = 0.17;
  private red = 0;
  private tear = 0;
  private gaze = new THREE.Vector2();
  private look = new THREE.Vector2();
  private saccades = 0;
  private hist = new THREE.DataTexture(new Uint8Array(FREQ * ROWS), FREQ, ROWS, THREE.RedFormat);
  private wave = new THREE.DataTexture(new Float32Array(256), 256, 1, THREE.RedFormat, THREE.FloatType);
  private head = 0;
  private clock = 0;
  private rt = makeRT(2, 2);
  private inner = makeRT(2, 2);
  private reel = makeRT(REEL.x * REEL.w, REEL.y * REEL.h);
  private frame = 0;
  private fresh = true;
  private argus = new Pass(ARGUS_FRAG, { tReel: { value: this.reel.texture }, uAspect: { value: 1 }, uWide: { value: 1 }, uNewest: { value: 0 }, uTurn: { value: 0 }, uTiles: { value: new THREE.Vector2(REEL.x, REEL.y) } });
  private camera = new THREE.PerspectiveCamera(26, 1, 0.1, 30);
  private scene = new THREE.Scene();
  private lash: THREE.InstancedMesh;
  private band = new THREE.InstancedBufferAttribute(new Float32Array(UPPER + LOWER), 1);
  private eye: Pass;
  private comp = new Pass(CHOIR_COMP, { tMap: { value: this.rt.texture } }, { blending: THREE.AdditiveBlending, transparent: true });

  constructor() {
    const f = (v = 0) => ({ value: v }), v3 = () => ({ value: new THREE.Vector3() }), col = () => ({ value: new THREE.Color() });
    for (const t of [this.hist, this.wave]) t.minFilter = t.magFilter = THREE.LinearFilter;
    this.hist.wrapT = THREE.RepeatWrapping;
    this.wave.minFilter = this.wave.magFilter = THREE.NearestFilter;
    this.eye = new Pass(IRIS_FRAG, {
      tHist: { value: this.hist }, tInner: { value: null }, tWave: { value: this.wave },
      uRes: { value: new THREE.Vector2() }, uZoomAt: { value: new THREE.Vector2() },
      uCamPos: v3(), uCamX: v3(), uCamY: v3(), uCamZ: v3(), uGaze: v3(), uFg: col(), uAccent: col(), uAccent2: col(),
      uTan: f(), uAspect: f(1), uZoom: f(1), uTime: f(), uOpen: f(), uPupil: f(), uHead: f(), uKick: f(), uBass: f(), uMid: f(), uHigh: f(),
      uRed: f(), uBeat: f(), uTear: f(), uInside: f(), uCorner: f(), uGlow: f(), uParty: f(), uSkin: f(),
    });
    // one lash: a tapered hair, y along its length, curling towards +z
    const g = new THREE.CylinderGeometry(0.1, 1, 1, 6, 10, true).translate(0, 0.5, 0), p = g.getAttribute('position');
    for (let i = 0; i < p.count; i++) {
      const y = p.getY(i);
      p.setXYZ(i, p.getX(i) * 0.034, y, p.getZ(i) * 0.034 - 0.55 * y * y);
    }
    g.computeVertexNormals();
    g.setAttribute('aBand', this.band);
    this.lash = new THREE.InstancedMesh(g, new THREE.ShaderMaterial({ vertexShader: LASH_VERT, fragmentShader: LASH_FRAG, uniforms: { uFg: col(), uAccent: col() }, side: THREE.DoubleSide }), UPPER + LOWER);
    this.lash.frustumCulled = false;
    this.scene.add(this.lash);
  }

  update(a: AudioFeatures, dt: number, aspect: number, fg: THREE.Color, accent: THREE.Color, accent2: THREE.Color, opacity: number, safe: boolean) {
    dt = Math.min(dt, 0.05);
    this.time += dt;
    this.camT += dt;
    this.beat += (dt * a.bpm) / 60;
    const err = a.beatPhase - (this.beat % 1);
    this.beat += (err - Math.round(err)) * Math.min(1, dt * 4);
    const ease = (from: number, to: number, tau: number) => lerp(from, to, 1 - Math.exp(-dt / tau));
    this.listen(a, dt);
    this.direct(a);

    const build = a.state === 'build' ? smoothstep(0.05, 0.95, a.buildup) : 0, rest = a.state === 'breakdown';
    this.blink = Math.max(0, this.blink - dt / 0.22);
    const want = this.cam === 'DIVE' ? 1.04 : rest ? 0.58 : 0.84 + a.level * 0.12 - build * 0.86 + build * Math.sin(this.time * 41) * 0.035;
    this.open = a.dropHit ? 0.02 : ease(this.open, want, this.cam === 'DIVE' ? 0.07 : 0.16);
    this.red = ease(this.red, build, 0.6);
    this.tear = rest ? Math.min(1, this.tear + dt / 9) : 0;
    if (rest && this.tear >= 1) this.tear = 0.001;
    this.pupil = ease(this.pupil, this.cam === 'DIVE' ? 0.2 : rest ? 0.3 : 0.2 - a.kick * 0.05 + a.bass * 0.04 - build * 0.1, 0.07);

    // the eye darts on the beat, and holds still for the dive
    if (a.snareHit || (a.beatHit && Math.floor(this.beat) % 4 === 0)) {
      const an = this.saccades++ * 2.4, r = this.cam === 'MACRO' ? 0.1 : 0.24;
      this.look.set(Math.cos(an) * r, Math.sin(an) * r * 0.55);
    }
    if (this.cam === 'DIVE') this.look.set(0, 0);
    if (this.cam === 'ARGUS') this.look.multiplyScalar(1.02).clampLength(0, 0.3);
    if (rest) this.look.set(0.05, -0.2 + Math.sin(this.time * 0.5) * 0.05);
    this.gaze.lerp(this.look, 1 - Math.exp(-dt / 0.035));

    if (this.cam === 'DIVE') {
      // one eye per bar, pulled along by the kick
      this.dive += ((dt * a.bpm) / 60 / 4) * (0.7 + a.kick * 0.9);
      if (this.dive >= 1) {
        this.dive -= 1;
        this.level++;
      }
    }
    this.lashes(a);
    this.uniforms(a, aspect, fg, accent, accent2, opacity, safe);
  }

  private listen(a: AudioFeatures, dt: number) {
    this.clock += dt * HZ;
    const d = this.hist.image.data as Uint8Array;
    while (this.clock >= 1) {
      this.clock -= 1;
      this.head = (this.head + 1) % ROWS;
      for (let i = 0; i < FREQ; i++) d[this.head * FREQ + i] = clamp((a.spectrum[i * 2] + a.spectrum[i * 2 + 1]) * 0.5) * 255;
    }
    this.hist.needsUpdate = true;
    const w = this.wave.image.data as Float32Array;
    for (let i = 0; i < 256; i++) w[i] = a.waveL[i * 4];
    this.wave.needsUpdate = true;
  }

  private direct(a: AudioFeatures) {
    if (a.barHit) this.bars++;
    if (a.dropHit) {
      this.setCam('DIVE');
      return;
    }
    if (a.state === 'build') {
      if (this.cam !== 'EYE') this.setCam('EYE');
      return;
    }
    if (a.state === 'breakdown') {
      if (this.cam === 'DIVE' || this.cam === 'MACRO') this.setCam('EYE');
    }
    if (this.cam === 'ARGUS' ? a.snareHit : a.barHit && this.bars % 3 === 2 && this.cam !== 'DIVE') this.blink = 1;
    if (this.bars >= (this.cam === 'DIVE' ? 8 : 4) && this.camT > 5) {
      const n = a.state === 'drop' ? 5 : 4;
      this.setCam(IRIS_CAMS[(IRIS_CAMS.indexOf(this.cam) + 1) % n]);
    }
  }

  private setCam(c: IrisCam) {
    this.cam = c;
    this.camT = 0;
    this.bars = 0;
    this.dive = 0;
    this.fresh = true;
    this.side = -this.side;
  }

  private lashes(a: AudioFeatures) {
    const m = new THREE.Matrix4(), x = new THREE.Vector3(), y = new THREE.Vector3(), z = new THREE.Vector3(), p = new THREE.Vector3();
    const total = UPPER + LOWER, open = this.lidOpen();
    for (let i = 0; i < total; i++) {
      const up = i < UPPER, n = up ? UPPER : LOWER, j = up ? i : i - UPPER, u = (j + 0.5) / n, jit = Math.sin(i * 78.233) * 0.5;
      const px = (u * 2 - 1) * (up ? 0.97 : 0.9) + jit * 0.012, edge = up ? lidUpper(px, open) + 0.035 : lidLower(px, open) - 0.03;
      const v = a.spectrum[Math.min(127, Math.floor((up ? u : 1 - u) * 118) + 2)];
      this.band.array[i] = lerp(this.band.array[i], v, 0.35);
      const len = (up ? 0.34 : 0.17) * (0.75 + 0.25 * Math.sin(u * Math.PI)) * (1 + jit * 0.3) * (0.72 + this.band.array[i] * (up ? 1.0 : 0.8));
      p.set(px, edge, Math.sqrt(Math.max(0.12, 1.12 ** 2 - px * px - edge * edge)));
      // lashes leave the lid forwards and fan out; closing lids tip them down
      y.set(px * 0.75 + jit * 0.16, up ? lerp(-0.75, 0.42, clamp(open)) : -0.5, 0.85).normalize();
      z.set(0, up ? -1 : 1, 0.15);
      x.crossVectors(y, z).normalize();
      z.crossVectors(x, y);
      m.makeBasis(x, y, z).scale(z.set(len, len, len));
      m.setPosition(p);
      this.lash.setMatrixAt(i, m);
    }
    this.lash.instanceMatrix.needsUpdate = true;
    this.band.needsUpdate = true;
  }

  private uniforms(a: AudioFeatures, aspect: number, fg: THREE.Color, accent: THREE.Color, accent2: THREE.Color, opacity: number, safe: boolean) {
    const u = this.eye.u, s = this.side, t = this.camT, c = this.camera;
    let zoom = 1;
    c.fov = 26;
    const look = new THREE.Vector3(0, 0.02, 0);
    if (this.cam === 'EYE') c.position.set(s * (0.7 - t * 0.05), 0.25, 6.4 - t * 0.12);
    else if (this.cam === 'MACRO') {
      c.position.set(s * (0.5 - t * 0.06), 0.35, 5.2);
      c.fov = 11.5 - t * 0.12;
      look.set(s * -0.06, 0.02, 0.8);
    } else if (this.cam === 'PROFILE') {
      const an = s * (1.02 - t * 0.03);
      c.position.set(Math.sin(an) * 4.6, 0.3, Math.cos(an) * 4.6);
      look.set(0, 0, 0.62);
    } else {
      c.position.set(0, 0, FRONT.z);
      look.set(0, 0, 0);
    }
    const corner = Math.hypot(aspect, 1), t2 = Math.min(1, t / 9);
    // pull back from one eye to a wall of them
    this.argus.u.uWide.value = 0.72 + 5.2 * t2 * t2 * (3 - 2 * t2) + a.kick * 0.05;
    this.argus.u.uTurn.value = s * 0.12 * t2;
    this.argus.u.uAspect.value = aspect;
    if (this.cam === 'DIVE') zoom = Math.exp(this.dive * Math.log(this.pupil / (this.K * corner)));
    c.aspect = aspect;
    c.zoom = 1;
    c.lookAt(look);
    c.updateProjectionMatrix();
    c.updateMatrixWorld();
    c.matrixWorld.extractBasis(u.uCamX.value, u.uCamY.value, u.uCamZ.value);
    u.uCamZ.value.negate();
    u.uCamPos.value.copy(c.position);
    u.uTan.value = Math.tan((c.fov * Math.PI) / 360);
    u.uAspect.value = aspect;
    u.uZoom.value = zoom;
    const odd = this.level % 2 === 1;
    u.uFg.value.copy(fg).multiplyScalar(opacity);
    u.uAccent.value.copy(odd ? accent2 : accent).multiplyScalar(opacity);
    u.uAccent2.value.copy(odd ? accent : accent2).multiplyScalar(opacity);
    u.uGaze.value.set(this.gaze.x, this.gaze.y, 1);
    u.uTime.value = this.time;
    u.uOpen.value = this.lidOpen();
    u.uPupil.value = this.pupil;
    u.uHead.value = (this.head + 0.5) / ROWS;
    u.uKick.value = a.kick * (safe ? 0.5 : 1);
    u.uBass.value = a.bass;
    u.uMid.value = a.mid;
    u.uHigh.value = a.high;
    u.uRed.value = this.red;
    u.uBeat.value = this.beat;
    u.uTear.value = this.tear;
    u.uInside.value = this.cam === 'DIVE' ? smoothstep(0.02, 0.3, this.dive) : 0;
    u.uCorner.value = corner;
    u.uGlow.value = 1 + this.red * 1.2;
    u.uParty.value = 1.6;
    u.uSkin.value = 0.2;
    const l = (this.lash.material as THREE.ShaderMaterial).uniforms;
    l.uFg.value.copy(u.uFg.value);
    l.uAccent.value.copy(u.uAccent.value);
  }

  private lidOpen() {
    return this.open * (1 - Math.sin(this.blink * Math.PI) * 0.98);
  }

  private draw(r: THREE.WebGLRenderer, to: THREE.WebGLRenderTarget) {
    this.eye.render(r, to);
    r.setRenderTarget(to);
    r.autoClear = false;
    r.render(this.scene, this.camera);
    r.autoClear = true;
  }

  render(r: THREE.WebGLRenderer, target: THREE.WebGLRenderTarget, w: number, h: number) {
    const W = Math.round(w * this.res.scale), H = Math.round(h * this.res.scale), u = this.eye.u;
    if (this.rt.width !== W || this.rt.height !== H) for (const t of [this.rt, this.inner]) t.setSize(W, H);
    if (this.cam === 'ARGUS') {
      this.film(r);
      this.comp.render(r, target, 0, false);
      return;
    }
    if (this.cam === 'DIVE') {
      // first the eye behind the pupil: same picture, unzoomed, inks swapped
      const zoom = u.uZoom.value, inside = u.uInside.value, l = (this.lash.material as THREE.ShaderMaterial).uniforms;
      const swap = () => {
        const t = u.uAccent.value;
        u.uAccent.value = u.uAccent2.value;
        u.uAccent2.value = t;
        l.uAccent.value.copy(u.uAccent.value);
      };
      swap();
      u.uZoom.value = 1;
      u.uInside.value = 0;
      this.draw(r, this.inner);
      swap();
      u.uZoom.value = zoom;
      u.uInside.value = inside;
      u.tInner.value = this.inner.texture;
      this.camera.zoom = 1 / zoom;
      this.camera.updateProjectionMatrix();
    }
    this.draw(r, this.rt);
    u.tInner.value = null;
    this.comp.render(r, target, 0, false);
  }

  /** put the current eye on the reel, then show the wall */
  private film(r: THREE.WebGLRenderer) {
    const n = REEL.x * REEL.y, u = this.eye.u, was = u.uAspect.value, shoot = (tile: number) => {
      this.reel.viewport.set((tile % REEL.x) * REEL.w, Math.floor(tile / REEL.x) * REEL.h, REEL.w, REEL.h);
      this.reel.scissor.copy(this.reel.viewport);
      this.reel.scissorTest = true;
      this.draw(r, this.reel);
    };
    u.uAspect.value = this.camera.aspect = REEL.w / REEL.h;
    this.camera.updateProjectionMatrix();
    // a new shot starts with a reel full of the same frame
    if (this.fresh) for (let i = 0; i < n; i++) shoot(i);
    else if (this.frame++ % 2 === 0) {
      this.argus.u.uNewest.value = (this.argus.u.uNewest.value + 1) % n;
      shoot(this.argus.u.uNewest.value);
    }
    this.fresh = false;
    u.uAspect.value = was;
    this.argus.render(r, this.rt);
  }

  dispose() {
    this.argus.dispose();
    this.reel.dispose();
    this.eye.dispose();
    this.comp.dispose();
    this.rt.dispose();
    this.inner.dispose();
    this.hist.dispose();
    this.wave.dispose();
    this.lash.geometry.dispose();
    (this.lash.material as THREE.Material).dispose();
    this.lash.dispose();
  }
}
