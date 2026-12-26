import * as THREE from 'three';
import type { AudioFeatures } from '../../audio/audioEngine';
import { clamp, lerp, rng, smoothstep } from '../../util/math';
import { Pass, makeRT } from '../pass';
import { GROUND_FRAG, PICTURE_FRAG, STROKE_FRAG, STROKE_VERT } from './museumShaders';
import { PRINT_COMP } from './popup';

/** the order is the number in the shader */
export const PICTURES = ['STARRY', 'SCREAM', 'WAVE', 'SUNFLOWERS', 'VORTEX', 'LILIES'] as const;
export type Picture = (typeof PICTURES)[number];
const BANDS = 24, BIG = 8000, FINE = 37000, SHOW: Picture[] = ['SCREAM', 'WAVE', 'SUNFLOWERS', 'VORTEX'];
/** where one looks at the night from close by: x (in half widths), y, zoom */
const DETAILS: [number, number, number][] = [[0, 0, 1], [0.7, 0.27, 2.3], [0, 0, 1], [-0.1, 0.15, 2.0], [0, 0, 1], [0.15, -0.26, 2.5]];

/** MUSEUM: famous paintings, painted again and again by 45000 thick strokes that hear the music. */
export class Museum {
  cam: Picture = 'STARRY';
  /** how far the strokes have gone over to the new painting */
  turn = 1;

  private time = 0;
  private beats = 0;
  private bars = 0;
  private camT = 0;
  private dropBeats = -1;
  private detail = 0;
  private burst = 0;
  private mouth = 0;
  private peak = 0.3;
  private bands = new Float32Array(BANDS);
  private wave = new Float32Array(64);
  private view = new THREE.Vector3(0, 0, 1);
  private u: Record<string, THREE.IUniform>;
  private pics = [0, 1].map(() => makeRT(800, 450, { type: THREE.HalfFloatType, filter: THREE.NearestFilter }));
  private now = 0;
  private scene = new THREE.Scene();
  private camera = new THREE.OrthographicCamera();
  private paint: Pass;
  private ground: Pass;
  private rt = makeRT(2, 2, { type: THREE.UnsignedByteType });
  private comp = new Pass(PRINT_COMP, { tMap: { value: this.rt.texture }, uFade: { value: 1 } }, { blending: THREE.AdditiveBlending, transparent: true });

  constructor() {
    const n = (value: unknown) => ({ value }), R = rng(1889), g = new THREE.InstancedBufferGeometry(), quad = new THREE.PlaneGeometry(2, 2, 2, 1), many = BIG + FINE;
    this.u = { tPic: n(null), tOld: n(null), uAspect: n(16 / 9), uTime: n(0), uBeat: n(0), uKick: n(0), uBass: n(0), uLevel: n(0), uBuild: n(0), uMouth: n(0), uTurn: n(1), uBurst: n(0), uRough: n(0), uView: n(this.view), uFade: n(1), uWhat: n(0), uBands: n(this.bands), uWave: n(this.wave) };
    g.index = quad.index;
    g.setAttribute('position', quad.getAttribute('position'));
    g.setAttribute('aS', new THREE.InstancedBufferAttribute(new Float32Array(Array.from({ length: many * 4 }, () => R())), 4));
    // first the broad brush, on top of it the fine one
    g.setAttribute('aBig', new THREE.InstancedBufferAttribute(new Float32Array(Array.from({ length: many }, (_, i) => (i < BIG ? 0.45 + 0.55 * (1 - i / BIG) : 0.30 * (1 - (i - BIG) / FINE)))), 1));
    g.instanceCount = many;
    const strokes = new THREE.Mesh(g, new THREE.ShaderMaterial({ vertexShader: STROKE_VERT, fragmentShader: STROKE_FRAG, uniforms: this.u, depthTest: false, depthWrite: false, side: THREE.DoubleSide }));
    strokes.frustumCulled = false;
    this.scene.add(strokes);
    this.paint = new Pass(PICTURE_FRAG, this.u, { blending: THREE.NoBlending });
    this.ground = new Pass(GROUND_FRAG, this.u);
  }

  update(a: AudioFeatures, dt: number, aspect: number, _fg: THREE.Color, _accent: THREE.Color, _accent2: THREE.Color, opacity: number, safe: boolean) {
    dt = Math.min(dt, 0.05);
    const ease = (from: number, to: number, tau: number) => lerp(from, to, 1 - Math.exp(-dt / tau)), beat = (dt * clamp(a.bpm || 120, 60, 200)) / 60, build = a.state === 'build' ? a.buildup : 0, drop = a.state === 'drop', rest = a.state === 'breakdown', kick = a.kick * (safe ? 0.7 : 1), u = this.u;
    this.time += dt * (1 + 1.4 * build * build + (drop ? 0.5 : 0) - (rest ? 0.35 : 0));
    this.camT += dt;
    this.beats += beat;
    this.peak = Math.max(this.peak * Math.exp(-dt / 6), 0.25);
    for (let i = 0; i < BANDS; i++) {
      const s = a.spectrum[Math.floor(100 * (i / BANDS) ** 1.5)];
      this.peak = Math.max(this.peak, s);
      const v = smoothstep(0.2, 1, s / this.peak);
      this.bands[i] = ease(this.bands[i], v, v > this.bands[i] ? 0.03 : 0.2);
    }
    for (let i = 0; i < 64; i++) this.wave[i] = ease(this.wave[i], clamp(a.waveL[i * 8], -1, 1), 0.05);
    if (a.dropHit || (drop && this.dropBeats < 0)) this.dropBeats = 0;
    else if (drop) this.dropBeats += beat;
    else this.dropBeats = -1;
    this.mouth = ease(this.mouth, clamp(0.25 + 0.6 * a.mid + 0.5 * a.snare), 0.06);
    this.burst = this.burst * Math.exp(-dt / 0.28);

    if (a.barHit) this.bars++;
    if (drop) this.hang(SHOW[Math.floor(this.dropBeats / 8) % 4]);
    else this.hang(rest ? 'LILIES' : 'STARRY');
    if (this.cam === 'STARRY' && !build && this.bars >= 4) {
      this.bars = 0;
      this.detail = (this.detail + 1) % DETAILS.length;
    }
    if (build) this.detail = 0;
    this.turn = Math.min(1, this.turn + dt / (rest ? 1.8 : 0.45));

    // slowly closer, and always inside the canvas
    const [x, y, z] = this.cam === 'STARRY' ? DETAILS[this.detail] : [0, 0, 1], zoom = z * (1.03 + (this.cam === 'STARRY' ? 0.22 * build * build : 0.05 * Math.sin(this.camT * 0.4) ** 2) + 0.012 * kick), room = 0.5 - 0.5 / zoom;
    this.view.z = ease(this.view.z, zoom, z > 1 || this.view.z > 1.3 ? 1.1 : 0.12);
    this.view.x = ease(this.view.x, clamp((x * aspect) / 2, -room * aspect, room * aspect), 1.1);
    this.view.y = ease(this.view.y, clamp(y, -room, room), 1.1);

    Object.entries({ uTime: this.time, uBeat: this.beats, uKick: kick, uBass: a.bass, uLevel: a.level, uBuild: build, uMouth: this.mouth, uTurn: this.turn, uBurst: this.burst, uRough: 1.1 * build * build, uAspect: aspect, uWhat: PICTURES.indexOf(this.cam) }).forEach(([k, v]) => (u[k].value = v));
    this.comp.u.uFade.value = opacity;
  }
  /** the old painting stays for a moment, until every stroke has moved over */
  private hang(p: Picture) {
    if (this.cam === p) return;
    this.burst = this.cam === 'LILIES' || p === 'LILIES' ? 0 : 1;
    this.cam = p;
    this.camT = 0;
    this.bars = 0;
    this.turn = 0;
    this.now = 1 - this.now;
  }

  render(r: THREE.WebGLRenderer, target: THREE.WebGLRenderTarget) {
    if (this.rt.width !== target.width || this.rt.height !== target.height) this.rt.setSize(target.width, target.height);
    this.u.tPic.value = this.u.tOld.value = null;
    this.paint.render(r, this.pics[this.now], 0, false);
    this.u.tPic.value = this.pics[this.now].texture;
    this.u.tOld.value = this.pics[1 - this.now].texture;
    r.setRenderTarget(this.rt);
    r.clear();
    this.ground.render(r, this.rt, 0, false);
    r.autoClear = false;
    r.render(this.scene, this.camera);
    this.comp.render(r, target, 0, false);
  }

  dispose() {
    for (const o of [this.rt, this.comp, this.paint, this.ground, ...this.pics]) o.dispose();
    this.scene.traverse((o) => {
      if (!(o instanceof THREE.Mesh)) return;
      o.geometry.dispose();
      (o.material as THREE.Material).dispose();
    });
  }
}
