import * as THREE from 'three';
import type { AudioFeatures } from '../../audio/audioEngine';
import { NODES, TubeMan } from '../../airhead/sim';
import { clamp, lerp } from '../../util/math';
import { Pass, makeRT } from '../pass';
import { FIELD_FRAG, TUBE_FRAG, TUBE_VERT } from './airheadShaders';
import { PRINT_COMP } from './popup';

export const AIRHEAD_CAMS = ['HERO', 'FIELD', 'FEET', 'DRONE', 'GIANT'] as const;
export type AirheadCam = (typeof AIRHEAD_CAMS)[number];
const BANDS = 6, SIMS = BANDS + 1, ROWS = 96;
/** the crowd is a spectrogram: columns are bands (low in the middle), rows are time */
const GRID = { rows: 30, cols: 15, dx: 4.5, dz: 4.2 };

/** One tube man: body, two arms, streamers, fan. Vertices only carry (part, along, around). */
function buildMan(far: boolean) {
  const part: number[] = [], pos: number[] = [], nor: number[] = [], idx: number[] = [];
  const tube = (id: number, rings: number, around: number) => {
    const o = part.length / 3;
    for (let i = 0; i <= rings; i++) for (let j = 0; j <= around; j++) {
      // the crown is round, so rings crowd towards it
      const u = id === 0 && i > rings - 5 ? 0.95 + 0.05 * Math.sin(((i - rings + 5) / 5) * Math.PI * 0.5) : (i / (id === 0 ? rings - 5 : rings)) * (id === 0 ? 0.95 : 1);
      part.push(id, u, (j / around) * Math.PI * 2 - Math.PI);
      pos.push(0, 0, 0);
      nor.push(0, 1, 0);
    }
    for (let i = 0; i < rings; i++) for (let j = 0; j < around; j++) {
      const a = o + i * (around + 1) + j, b = a + around + 1;
      idx.push(a, a + 1, b, b, a + 1, b + 1);
    }
  };
  tube(0, far ? 23 : 53, far ? 7 : 14);
  for (const id of [1, 2]) tube(id, far ? 6 : 16, far ? 4 : 8);
  const hairs = far ? 4 : 9, bits = far ? 3 : 6, wide = far ? 0.12 : 0.07;
  for (let s = 0; s < hairs; s++) {
    const o = part.length / 3, an = (s / hairs) * Math.PI * 2;
    for (let i = 0; i <= bits; i++) for (const w of [-wide, wide]) {
      part.push(3, i / bits, an);
      pos.push(w, 0, 0);
      nor.push(0, 1, 0);
    }
    for (let i = 0; i < bits; i++) idx.push(o + i * 2, o + i * 2 + 1, o + i * 2 + 2, o + i * 2 + 2, o + i * 2 + 1, o + i * 2 + 3);
  }
  const fan = new THREE.CylinderGeometry(0.5, 0.62, 0.42, 16).translate(0, 0.21, 0), o = part.length / 3, p = fan.getAttribute('position'), n = fan.getAttribute('normal');
  for (let i = 0; i < p.count; i++) {
    part.push(4, 0, 0);
    pos.push(p.getX(i), p.getY(i), p.getZ(i));
    nor.push(n.getX(i), n.getY(i), n.getZ(i));
  }
  for (const i of fan.index!.array) idx.push(o + i);
  const g = new THREE.InstancedBufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
  g.setAttribute('aPart', new THREE.Float32BufferAttribute(part, 3));
  g.setIndex(idx);
  return g;
}

/** AIRHEAD: a field of inflatable tube men. The fans play the kick; the crowd passes it on. */
export class Airhead {
  cam: AirheadCam = 'HERO';
  /** 0 = day, 1 = night with lamps in the fans */
  night = 0;
  readonly men = Array.from({ length: SIMS }, (_, i) => new TubeMan(i + 1));
  readonly count: number;

  private scene = new THREE.Scene();
  private camera = new THREE.PerspectiveCamera(40, 1, 0.1, 400);
  private moves = new THREE.DataTexture(new Float32Array(NODES * 2 * SIMS * ROWS * 4), NODES * 2, SIMS * ROWS, THREE.RGBAFormat, THREE.FloatType);
  private rows = 0;
  private clock = 0;
  private time = 0;
  private camT = 0;
  private bars = 0;
  private side = 1;
  private fat = 1;
  private burst = 0;
  /** the colossus behind the horizon: 0 = not there, 1 = standing */
  giant = 0;
  private lid = 1;
  private field: Pass;
  private mat: THREE.ShaderMaterial;
  private shade: THREE.ShaderMaterial;
  private rt = makeRT(2, 2, { depth: true, samples: 4 });
  private comp = new Pass(PRINT_COMP, { tMap: { value: this.rt.texture }, uFade: { value: 1 } }, { blending: THREE.AdditiveBlending, transparent: true });

  constructor() {
    const f = (v = 0) => ({ value: v }), v3 = () => ({ value: new THREE.Vector3() }), col = () => ({ value: new THREE.Color() });
    this.moves.minFilter = this.moves.magFilter = THREE.NearestFilter;
    const light = { uSun: v3(), uFg: col(), uAccent: col(), uAccent2: col(), uSkyA: col(), uSkyB: col(), uNight: f(), uTime: f(), uKick: f() };
    this.field = new Pass(FIELD_FRAG, { ...light, uCamPos: v3(), uCamX: v3(), uCamY: v3(), uCamZ: v3(), uTan: f(), uAspect: f() });
    const shared = { ...light, tMoves: { value: this.moves }, uHead: f(), uRows: f(ROWS), uSims: f(SIMS), uFat: f(1), uRipple: f(1), uSun2: light.uSun, uEye: v3(), uMouth: f(), uBlink: f(1), uGiant: f() };
    this.mat = new THREE.ShaderMaterial({ vertexShader: TUBE_VERT, fragmentShader: TUBE_FRAG, uniforms: { ...shared, uShadow: f(0) }, side: THREE.DoubleSide });
    this.shade = new THREE.ShaderMaterial({
      vertexShader: TUBE_VERT, fragmentShader: TUBE_FRAG, uniforms: { ...shared, uShadow: f(1) }, side: THREE.DoubleSide,
      depthTest: false, depthWrite: false, transparent: true, blending: THREE.CustomBlending, blendEquation: THREE.MinEquation, blendSrc: THREE.OneFactor, blendDst: THREE.OneFactor,
    });
    const who: number[][] = [[], []], kind: number[][] = [[], []];
    const rnd = (i: number) => Math.abs(Math.sin(i * 91.17) * 4375.85) % 1;
    let n = 0;
    for (let r = 0; r < GRID.rows; r++) for (let c = -GRID.cols; c <= GRID.cols; c++) {
      const x = c * GRID.dx + (r % 2) * GRID.dx * 0.5 + (r ? (rnd(n * 3 + 1) - 0.5) * 0.7 : 0), z = -r * GRID.dz + (r ? (rnd(n * 3 + 2) - 0.5) * 0.7 : 0), hero = r === 0 && c === 0;
      if (Math.abs(x) > 17 + r * 2.4) continue;
      const band = Math.min(BANDS - 1, Math.floor((Math.abs(x) + 1.2) / 5.4)), shade = rnd(n * 13), lod = r < 7 ? 0 : 1;
      who[lod].push(hero ? 0 : x, z, hero ? 0 : (rnd(n * 7) - 0.5) * 0.9, hero ? 1.12 : 0.85 + rnd(n * 5) * 0.3);
      // a band keeps its colour, with a stray here and there
      kind[lod].push(band, r * 2.7, x < 0 ? -1 : 1, hero ? 0.1 : shade < 0.14 ? shade * 7 : [0.1, 0.5, 0.7, 0.9, 0.1, 0.5][band]);
      n++;
    }
    this.count = n;
    who[0].push(0, -118, 0, 13);
    kind[0].push(SIMS - 1, 0, 1, 2);
    // MIN blending needs the shadows drawn before the opaque men, so both go through the sorted list
    this.mat.transparent = true;
    this.mat.blending = THREE.NoBlending;
    for (const lod of [0, 1]) {
      const g = buildMan(lod === 1);
      g.setAttribute('aWho', new THREE.InstancedBufferAttribute(new Float32Array(who[lod]), 4));
      g.setAttribute('aKind', new THREE.InstancedBufferAttribute(new Float32Array(kind[lod]), 4));
      g.instanceCount = who[lod].length / 4;
      for (const mat of [this.shade, this.mat]) {
        const m = new THREE.Mesh(g, mat);
        m.renderOrder = mat === this.shade ? -1 : 0;
        m.frustumCulled = false;
        this.scene.add(m);
      }
    }
  }

  update(a: AudioFeatures, dt: number, aspect: number, fg: THREE.Color, accent: THREE.Color, accent2: THREE.Color, opacity: number, safe: boolean) {
    dt = Math.min(dt, 0.05);
    this.time += dt;
    this.camT += dt;
    const ease = (from: number, to: number, tau: number) => lerp(from, to, 1 - Math.exp(-dt / tau));
    this.direct(a);
    if (a.dropHit) this.burst = 1;
    this.burst = ease(this.burst, 0, 0.9);

    // the fans: kick by kick in a groove, dying in a build-up, all in at the drop, a slow breath in a breakdown
    let blow = clamp(0.36 + a.level * 0.22 + a.kick * 0.62 + a.snare * 0.12), wild = 0.75 + a.mid * 0.7;
    if (a.state === 'build') {
      blow *= Math.max(0, 1 - a.buildup * 1.7);
      blow += a.snare * 0.22 * a.buildup;
      wild = 0.35 + a.buildup * 0.5;
    } else if (a.state === 'breakdown') {
      blow = 0.62 + 0.16 * Math.sin(this.time * 0.9);
      wild = 0.35;
    } else if (a.state === 'drop') {
      blow = clamp(blow + 0.12 + this.burst * 0.6);
      wild += 0.35;
    }
    const live = a.state === 'calm' || a.state === 'drop';
    const up = a.state === 'drop';
    this.giant = ease(this.giant, up ? 1 : 0, up ? 0.7 : 0.5);
    this.men.forEach((m, i) => {
      // the giant is slow, as anything that size
      if (i === BANDS) return m.update(up ? clamp(0.55 + a.kick * 0.5) : 0, 0.8, dt * 0.42);
      // the middle dances to the kick; further out each man has his own band
      let e = 0;
      for (let k = 0; k < 8; k++) e += a.spectrum[Math.min(127, Math.round(4 * 1.75 ** i) + k * (i + 1))] / 8;
      const own = i && live ? lerp(blow, (up ? 0.42 : 0.22) + e * 0.85 + this.burst * 0.8, 0.65) : blow;
      m.update(clamp(own + Math.sin(this.time * 1.7 + i * 2) * 0.04), wild, dt);
    });
    this.record(dt);
    this.fat = ease(this.fat, 1 + a.kick * 0.09 + this.burst * 0.25, 0.04);
    this.night = ease(this.night, a.state === 'breakdown' ? 1 : 0, a.state === 'breakdown' ? 1.8 : 0.25);
    this.lid = ease(this.lid, a.state === 'build' ? 1 - a.buildup * 0.85 : a.snare > 0.75 ? 0.15 : 1, 0.05);
    this.place(aspect);
    this.uniforms(a, aspect, fg, accent, accent2, opacity, safe);
  }

  /** 60 poses a second; far men replay older ones */
  private record(dt: number) {
    this.clock += dt * 60;
    if (this.clock < 1) return;
    const d = this.moves.image.data as Float32Array;
    while (this.clock >= 1) {
      this.clock -= 1;
      this.rows = (this.rows + 1) % ROWS;
      this.men.forEach((m, s) => {
        let o = (s * ROWS + this.rows) * NODES * 8;
        for (let i = 0; i < NODES; i++) {
          d[o++] = m.p[i * 3];
          d[o++] = m.p[i * 3 + 1];
          d[o++] = m.p[i * 3 + 2];
          d[o++] = m.air[i];
          d[o++] = m.front[i * 3];
          d[o++] = m.front[i * 3 + 1];
          d[o++] = m.front[i * 3 + 2];
          o++;
        }
      });
    }
    this.moves.needsUpdate = true;
  }

  private direct(a: AudioFeatures) {
    if (a.barHit) this.bars++;
    const n = AIRHEAD_CAMS.length - (a.state === 'drop' ? 0 : 1);
    if (a.dropHit) this.setCam('GIANT');
    else if (this.cam === 'GIANT' && a.state !== 'drop') this.setCam('FIELD');
    else if (this.bars >= 4 && this.camT > 5) this.setCam(AIRHEAD_CAMS[(AIRHEAD_CAMS.indexOf(this.cam) + 1) % n]);
  }

  private setCam(c: AirheadCam) {
    this.cam = c;
    this.camT = 0;
    this.bars = 0;
    this.side = -this.side;
  }

  private place(aspect: number) {
    const c = this.camera, t = this.camT, s = this.side, look = new THREE.Vector3();
    if (this.cam === 'HERO') {
      c.fov = 42;
      c.position.set(s * (2.2 - t * 0.25), 3.2, 9.4 - t * 0.2);
      look.set(0, 3.7, 0);
    } else if (this.cam === 'FIELD') {
      c.fov = 30;
      c.position.set(s * (5 - t * 0.6), 2.1, 19);
      look.set(s * 0.5, 5.2, -10);
    } else if (this.cam === 'FEET') {
      c.fov = 72;
      c.position.set(s * 1.5, 0.35, 2.6 - t * 0.06);
      look.set(s * -0.2, 5.4, -1.6);
    } else if (this.cam === 'GIANT') {
      c.fov = 52;
      c.position.set(s * (6 - t * 0.5), 2.4 + t * 0.15, 21);
      look.set(0, 19, -40);
    } else {
      c.fov = 44;
      c.position.set(s * (3 - t * 0.5), 17 + t * 1.1, 19 + t * 0.5);
      look.set(0, 0.5, -16);
    }
    c.aspect = aspect;
    c.lookAt(look);
    c.updateProjectionMatrix();
    c.updateMatrixWorld();
  }

  private uniforms(a: AudioFeatures, aspect: number, fg: THREE.Color, accent: THREE.Color, accent2: THREE.Color, opacity: number, safe: boolean) {
    const u = this.mat.uniforms, g = this.field.u, cream = new THREE.Color(0.96, 0.93, 0.86);
    // sky opposite the accent, so the men stand out in any palette
    const hsl = accent.getHSL({ h: 0, s: 0, l: 0 }), sky = new THREE.Color().setHSL((hsl.h + 0.5) % 1, 0.62, 0.52);
    u.uSkyA.value.copy(sky);
    u.uSkyB.value.copy(sky).lerp(cream, 0.72);
    u.uFg.value.copy(cream).lerp(fg, 0.3);
    u.uAccent.value.copy(accent);
    u.uAccent2.value.copy(accent2).lerp(cream, 0.08);
    u.uSun.value.set(-0.45, 0.5, -0.62).normalize();
    u.uNight.value = this.night;
    u.uTime.value = this.time;
    u.uKick.value = a.kick * (safe ? 0.5 : 1);
    u.uHead.value = this.rows;
    u.uFat.value = this.fat;
    u.uGiant.value = this.giant;
    u.uMouth.value = clamp(a.mid * 1.1 + this.burst);
    u.uBlink.value = Math.max(0.06, this.lid);
    u.uEye.value.copy(this.camera.position);
    this.camera.matrixWorld.extractBasis(g.uCamX.value, g.uCamY.value, g.uCamZ.value);
    g.uCamZ.value.negate();
    g.uCamPos.value.copy(this.camera.position);
    g.uTan.value = Math.tan((this.camera.fov * Math.PI) / 360);
    g.uAspect.value = aspect;
    this.comp.u.uFade.value = opacity;
  }

  render(r: THREE.WebGLRenderer, target: THREE.WebGLRenderTarget) {
    if (this.rt.width !== target.width || this.rt.height !== target.height) this.rt.setSize(target.width, target.height);
    this.field.render(r, this.rt);
    r.autoClear = false;
    r.render(this.scene, this.camera);
    r.autoClear = true;
    this.comp.render(r, target, 0, false);
  }

  dispose() {
    this.field.dispose();
    this.comp.dispose();
    this.rt.dispose();
    this.moves.dispose();
    this.mat.dispose();
    this.shade.dispose();
    for (const m of this.scene.children) (m as THREE.Mesh).geometry.dispose();
  }
}
