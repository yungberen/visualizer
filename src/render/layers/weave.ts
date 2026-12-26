import * as THREE from 'three';
import type { AudioFeatures } from '../../audio/audioEngine';
import { buildWeb, spiderAt, type P3, type SpiderAt, type ThreadKind, type Web } from '../../weave/web';
import { BODY, SpiderRig, type RigPose } from '../../weave/spider';
import { clamp, rng } from '../../util/math';
import { CHITIN_FRAG, CHITIN_VERT, DEW_FRAG, DEW_VERT, EYE_FRAG, MOTE_FRAG, MOTE_VERT, PLUCKS, SETAE_FRAG, SETAE_VERT, SLOTS, THREAD_FRAG, THREAD_SEGS, THREAD_VERT } from './weaveShaders';

export const WEAVE_CAMS = ['WIDE', 'HERO', 'SIDE', 'FOLLOW', 'EYES'] as const;
export type WeaveCam = (typeof WEAVE_CAMS)[number];

export const WEAVE = {
  /** m/s at 120 BPM: walking, and spinning a thread; maxSpeed keeps the legs readable (about 4 body lengths a second) */
  travel: 3.2, lay: 2.2, maxSpeed: 4,
  holdBeats: 8, decayBeats: 4, ghosts: 3,
  threadCap: 4096, dewCap: 6144,
  width: 0.004, minPx: 2,
  fogNear: 10, fogFar: 45,
};

export type WeavePhase = 'build' | 'hold' | 'decay';

const KIND: Record<ThreadKind, number> = { anchor: 0, frame: 1, radius: 2, hub: 3, spiral: 4 };
const DRAG = 5;
const LEG_THICK = [0.028, 0.021, 0.014];

interface SlotWeb {
  web: Web;
  matrix: THREE.Matrix4;
  normal: THREE.Vector3;
}

const v = () => new THREE.Vector3();
const LEG_HAIRS = 12, LEG_SEGS = 24, BODY_HAIRS = 120, HAIRS = LEG_SEGS * LEG_HAIRS + BODY_HAIRS, MOTES = 600, DEW_PER = 3;

/** fixed-seed hair layout: position along the segment, angle round it, length; abdomen hairs get a direction on the unit sphere */
function hairData() {
  const r = rng(777);
  const t = new Float32Array(HAIRS), ang = new Float32Array(HAIRS), len = new Float32Array(HAIRS), dir = new Float32Array(BODY_HAIRS * 3);
  for (let h = 0; h < HAIRS; h++) {
    t[h] = ((h % LEG_HAIRS) + 0.2 + 0.6 * r()) / LEG_HAIRS;
    ang[h] = r() * Math.PI * 2;
    len[h] = 0.04 + r() * 0.03;
  }
  for (let j = 0; j < BODY_HAIRS; j++) {
    const z = r() * 2 - 1, a = r() * Math.PI * 2, k = Math.sqrt(1 - z * z);
    dir[j * 3] = k * Math.cos(a);
    dir[j * 3 + 1] = k * Math.sin(a);
    dir[j * 3 + 2] = z;
  }
  return { t, ang, len, dir };
}
const hash = (i: number, s: number) => {
  let h = Math.imul(i + 1, 374761393) ^ Math.imul(s + 7, 668265263);
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
};

function threadGeometry(cap: number) {
  const g = new THREE.InstancedBufferGeometry();
  const pos: number[] = [];
  const idx: number[] = [];
  for (let i = 0; i <= THREAD_SEGS; i++) {
    pos.push(i / THREAD_SEGS, -1, 0, i / THREAD_SEGS, 1, 0);
    if (i < THREAD_SEGS) idx.push(i * 2, i * 2 + 1, i * 2 + 2, i * 2 + 1, i * 2 + 3, i * 2 + 2);
  }
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setIndex(idx);
  g.setAttribute('aA', new THREE.InstancedBufferAttribute(new Float32Array(cap * 3), 3));
  g.setAttribute('aB', new THREE.InstancedBufferAttribute(new Float32Array(cap * 3), 3));
  g.setAttribute('aW', new THREE.InstancedBufferAttribute(new Float32Array(cap * 4), 4));
  g.setAttribute('aR', new THREE.InstancedBufferAttribute(new Float32Array(cap), 1));
  g.instanceCount = 0;
  return g;
}

function dewGeometry(cap: number) {
  const g = new THREE.InstancedBufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute([-1, -1, 0, 1, -1, 0, -1, 1, 0, 1, 1, 0], 3));
  g.setIndex([0, 1, 2, 1, 3, 2]);
  for (const [name, n] of [['aA', 3], ['aB', 3], ['aW', 4], ['aR', 1], ['aT', 1]] as const)
    g.setAttribute(name, new THREE.InstancedBufferAttribute(new Float32Array(cap * n), n));
  g.instanceCount = 0;
  return g;
}

function partMesh(geo: THREE.BufferGeometry, mat: THREE.Material, count: number, part: number | number[]) {
  const parts = new Float32Array(count);
  for (let i = 0; i < count; i++) parts[i] = Array.isArray(part) ? part[i] : part;
  geo.setAttribute('aPart', new THREE.InstancedBufferAttribute(parts, 1));
  const m = new THREE.InstancedMesh(geo, mat, count);
  m.frustumCulled = false;
  return m;
}

/** An orb weaver spinning its web in the dark: the web builds in the order a real spider builds it, plucked by the kick. */
export class Weave {
  readonly scene = new THREE.Scene();
  readonly camera = new THREE.PerspectiveCamera(50, 16 / 9, 0.05, 200);
  /** HUD lock positions (0..1, y up); z = 2 when behind the camera */
  readonly screen = { spider: v(), hub: v() };
  cam: WeaveCam = 'WIDE';
  phase: WeavePhase = 'build';
  /** metres of silk laid in the current web */
  silk = 0;
  progress = 0;
  webSeed: number;
  /** dew drops currently strung on the threads */
  dewCount = 0;
  readonly ghostCount = WEAVE.ghosts;
  /** drop lunge 0..1: the spider throws itself at the lens */
  lunge = 0;

  protected r: () => number;
  protected slots: (SlotWeb | null)[] = new Array(SLOTS).fill(null);
  protected web: Web;
  protected work: number;
  protected time = 0;
  protected webMatrix: THREE.Matrix4;
  protected normal: THREE.Vector3;
  protected rig = new SpiderRig();
  protected pose: RigPose = {};
  protected plucks = Array.from({ length: PLUCKS }, () => ({ pos: v(), t0: -100, amp: 0 }));
  protected camPos = v();
  protected camTgt = v();
  protected camSnap = true;
  protected camT = 0;
  protected camFov = 50;
  private lungeT = 99;
  private lungeHold = false;
  private held = v();
  private push = 0;
  private rear = 0;
  private twitchT = 0;
  private twitchLeg = 0;
  private lifts: number[] = new Array(8).fill(0);
  private pushPos = v();
  private cw = v();
  private ct = v();
  private cu = v();
  private cs = v();
  private camPrev = v();
  protected fwd = v().set(0, -1, 0);
  protected posW = v();

  private pluckHead = 0;
  private phaseT = 0;
  private at: SpiderAt = { pos: { x: 0, y: 0, z: 0 }, dir: { x: 0, y: -1, z: 0 }, lay: -1, frac: 0 };
  private lastTip = v();
  private res = new THREE.Vector2(1920, 1080);
  private fullUpload = false;
  private threads: THREE.Mesh;
  private threadMat: THREE.ShaderMaterial;
  private dew: THREE.Mesh;
  private dewMat: THREE.ShaderMaterial;
  private setae: THREE.InstancedMesh;
  private setaeMat: THREE.ShaderMaterial;
  private motes: THREE.Points;
  private moteMat: THREE.ShaderMaterial;
  private hair = hairData();
  private hr = v();
  private ht = v();
  private hy = v();
  private hp = v();
  private hq = v();
  private hm = new THREE.Matrix4();
  private chitin: THREE.ShaderMaterial;
  private eyeMat: THREE.ShaderMaterial;
  private body: THREE.InstancedMesh;
  private legs: THREE.InstancedMesh;
  private joints: THREE.InstancedMesh;
  private eyes: THREE.InstancedMesh;
  private uniforms: Record<string, THREE.IUniform>;
  private m = new THREE.Matrix4();
  private q = new THREE.Quaternion();
  private s3 = v();
  private t0 = v();
  private t1 = v();
  private bx = v();
  private by = v();
  private bz = v();
  private basis = new THREE.Matrix4();

  constructor(seed = 13) {
    this.r = rng(seed);
    this.webSeed = seed;
    this.web = buildWeb(seed);
    this.webMatrix = new THREE.Matrix4().makeTranslation(0, 1.5, 0);
    this.normal = new THREE.Vector3(0, 0, 1);
    this.slots[0] = { web: this.web, matrix: this.webMatrix, normal: this.normal };
    // the first visit opens on the most beautiful stage
    this.work = this.web.stage.spiral;

    this.uniforms = {
      uWork: { value: new Array(SLOTS).fill(0) },
      uAlpha: { value: [1, 1, 0.35, 0.35, 0.35] },
      uFall: { value: new Array(SLOTS).fill(0) },
      uNormal: { value: Array.from({ length: SLOTS }, () => new THREE.Vector3(0, 0, 1)) },
      uDecay: { value: 2 },
      uPluck: { value: Array.from({ length: PLUCKS }, () => new THREE.Vector4(0, 0, 0, -100)) },
      uPluckAmp: { value: new Array(PLUCKS).fill(0) },
      uTime: { value: 0 },
      uWidth: { value: WEAVE.width },
      uMinPx: { value: WEAVE.minPx },
      uRes: { value: this.res },
      uFg: { value: new THREE.Color() },
      uAccent: { value: new THREE.Color() },
      uAccent2: { value: new THREE.Color() },
      uOpacity: { value: 1 },
      uBass: { value: 0 },
      uHigh: { value: 0 },
      uFogNear: { value: WEAVE.fogNear },
      uFogFar: { value: WEAVE.fogFar },
    };
    const u = this.uniforms;
    this.threadMat = new THREE.ShaderMaterial({
      vertexShader: THREAD_VERT, fragmentShader: THREAD_FRAG, uniforms: u,
      blending: THREE.AdditiveBlending, transparent: true, depthWrite: false, depthTest: true, side: THREE.DoubleSide,
    });
    this.threads = new THREE.Mesh(threadGeometry(WEAVE.threadCap), this.threadMat);
    this.threads.frustumCulled = false;
    this.threads.renderOrder = 2;

    this.chitin = new THREE.ShaderMaterial({ vertexShader: CHITIN_VERT, fragmentShader: CHITIN_FRAG, uniforms: u });
    this.eyeMat = new THREE.ShaderMaterial({ vertexShader: CHITIN_VERT, fragmentShader: EYE_FRAG, uniforms: u });
    this.body = partMesh(new THREE.SphereGeometry(1, 48, 32), this.chitin, 3, [0, 1, 0]);
    // 8 legs × 3 segments, 2 palps × 2, 2 chelicerae
    this.legs = partMesh(new THREE.CylinderGeometry(1, 1, 1, 12, 6).translate(0, 0.5, 0), this.chitin, 30, Array.from({ length: 30 }, (_, i) => (i < 24 ? 2 : 4)));
    this.joints = partMesh(new THREE.SphereGeometry(1, 12, 8), this.chitin, 28, 3);
    this.eyes = partMesh(new THREE.SphereGeometry(1, 16, 12), this.eyeMat, 8, 5);

    this.dewMat = new THREE.ShaderMaterial({
      vertexShader: DEW_VERT, fragmentShader: DEW_FRAG, uniforms: u,
      blending: THREE.AdditiveBlending, transparent: true, depthWrite: false, depthTest: true, side: THREE.DoubleSide,
    });
    this.dew = new THREE.Mesh(dewGeometry(WEAVE.dewCap), this.dewMat);
    this.dew.frustumCulled = false;
    this.dew.renderOrder = 3;

    this.setaeMat = new THREE.ShaderMaterial({ vertexShader: SETAE_VERT, fragmentShader: SETAE_FRAG, uniforms: u });
    this.setae = new THREE.InstancedMesh(new THREE.BoxGeometry(1, 1, 1).translate(0, 0.5, 0), this.setaeMat, HAIRS);
    this.setae.frustumCulled = false;

    const sp = new Float32Array(MOTES * 3), mr = rng(4242);
    for (let i = 0; i < sp.length; i++) sp[i] = mr();
    const mg = new THREE.BufferGeometry();
    mg.setAttribute('position', new THREE.BufferAttribute(sp, 3));
    this.moteMat = new THREE.ShaderMaterial({
      vertexShader: MOTE_VERT, fragmentShader: MOTE_FRAG, uniforms: u,
      blending: THREE.AdditiveBlending, transparent: true, depthWrite: false,
    });
    this.motes = new THREE.Points(mg, this.moteMat);
    this.motes.frustumCulled = false;
    this.scene.add(this.body, this.legs, this.joints, this.eyes, this.setae, this.threads, this.dew, this.motes);

    // ghost webs: far behind, fully built, dim and still
    const gr = rng(seed + 977);
    for (let i = 0; i < WEAVE.ghosts; i++) {
      const web = buildWeb(seed + 100 + i);
      const matrix = new THREE.Matrix4().compose(
        new THREE.Vector3((gr() * 2 - 1) * 12, 0.5 + gr() * 2, -14 - gr() * 14),
        new THREE.Quaternion().setFromEuler(new THREE.Euler(0, (gr() * 2 - 1) * 1.2, 0)),
        new THREE.Vector3(1, 1, 1),
      );
      this.slots[2 + i] = { web, matrix, normal: new THREE.Vector3(0, 0, 1).transformDirection(matrix) };
      (u.uWork.value as number[])[2 + i] = web.total;
    }

    this.writeThreads();
    this.spiderPose(0);
    this.rig.place(this.posW, this.fwd, this.normal);
    this.silk = this.work;
    this.progress = this.work / this.web.total;
  }

  /** drawing-buffer size in pixels: threads keep a minimum on-screen width */
  setSize(w: number, h: number) {
    this.res.set(w, h);
  }

  update(a: AudioFeatures, dt: number, aspect: number, fg: THREE.Color, accent: THREE.Color, accent2: THREE.Color, opacity: number) {
    dt = Math.min(dt, 0.05);
    this.time += dt;
    const beat = 60 / (a.bpm || 120);
    this.advance(a, dt, beat);

    this.spiderPose(dt);
    this.fear(a, dt);
    this.rig.update(this.pushPos, this.fwd, this.normal, dt, this.pose);
    if (a.kickHit) this.pluck(this.posW, 0.05 + 0.05 * a.kick);

    if (a.dropHit) this.nextCam(true, 'EYES');
    else if ((a.barHit && a.barIndex % 2 === 0 && this.camT > 2) || this.camT > 12) this.nextCam(this.r() < 0.6);
    this.moveCamera(dt, a, aspect);
    this.drawSpider(a);
    this.drawSetae();
    this.drawDragline();

    const u = this.uniforms;
    for (let s = 0; s < SLOTS; s++) {
      const sl = this.slots[s];
      (u.uWork.value as number[])[s] = sl ? (s === 0 ? this.work : sl.web.total) : 0;
      if (sl) (u.uNormal.value as THREE.Vector3[])[s].copy(sl.normal);
    }
    u.uDecay.value = WEAVE.decayBeats * beat;
    u.uTime.value = this.time;
    (u.uFg.value as THREE.Color).copy(fg);
    (u.uAccent.value as THREE.Color).copy(accent);
    (u.uAccent2.value as THREE.Color).copy(accent2);
    u.uOpacity.value = opacity;
    u.uBass.value = a.bass;
    u.uHigh.value = a.high;
    this.motes.position.copy(this.toWorld(this.slots[0]!.web.hub, this.slots[0]!.matrix, this.t0));
    this.silk = this.work;
    this.progress = this.work / this.web.total;
    this.project();
    this.fullUpload = false;
  }

  /** switch camera angle; snap = hard cut, else a fast glide */
  nextCam(snap: boolean, force?: WeaveCam) {
    const opts = WEAVE_CAMS.filter((c) => c !== this.cam);
    this.cam = force ?? opts[Math.floor(this.r() * opts.length)];
    this.camSnap = snap;
    this.camT = 0;
  }

  protected speed(a: AudioFeatures, laying: boolean) {
    const tempo = clamp((a.bpm || 120) / 120, 0.7, 1.5);
    if (a.state === 'breakdown') return 0;
    return Math.min(WEAVE.maxSpeed, (laying ? WEAVE.lay : WEAVE.travel) * tempo * (0.75 + 0.5 * a.level) * (a.state === 'drop' ? 1.5 : 1));
  }

  protected pluck(pos: THREE.Vector3, amp: number) {
    const i = this.pluckHead;
    this.pluckHead = (i + 1) % PLUCKS;
    const p = this.plucks[i];
    p.pos.copy(pos);
    p.t0 = this.time;
    p.amp = amp;
    (this.uniforms.uPluck.value as THREE.Vector4[])[i].set(pos.x, pos.y, pos.z, this.time);
    (this.uniforms.uPluckAmp.value as number[])[i] = amp;
  }

  private advance(a: AudioFeatures, dt: number, beat: number) {
    this.phaseT += dt;
    if (this.phase !== 'hold' && this.work < this.web.total) {
      spiderAt(this.web, this.work, this.at);
      this.work = Math.min(this.web.total, this.work + this.speed(a, this.at.lay >= 0) * dt);
    }
    const fall = this.uniforms.uFall.value as number[];
    if (this.phase === 'decay') {
      fall[1] = this.phaseT;
      if (this.phaseT >= WEAVE.decayBeats * beat) {
        this.slots[1] = null;
        fall[1] = 0;
        this.writeThreads();
        this.phase = 'build';
        this.phaseT = 0;
      }
    }
    if (this.phase === 'build' && this.work >= this.web.total) {
      this.phase = 'hold';
      this.phaseT = 0;
    } else if (this.phase === 'hold' && this.phaseT >= WEAVE.holdBeats * beat) this.newWeb();
  }

  /** the finished web falls apart in the background while a new one starts elsewhere; the hard cut hides the jump */
  private newWeb() {
    this.slots[1] = this.slots[0];
    this.webSeed++;
    this.web = buildWeb(this.webSeed);
    const r = this.r;
    this.webMatrix = new THREE.Matrix4().compose(
      new THREE.Vector3((r() * 2 - 1) * 4, 0.5 + r() * 2, (r() * 2 - 1) * 3),
      new THREE.Quaternion().setFromEuler(new THREE.Euler((r() * 2 - 1) * 0.25, (r() * 2 - 1) * 0.6, 0, 'YXZ')),
      new THREE.Vector3(1, 1, 1),
    );
    this.normal = new THREE.Vector3(0, 0, 1).transformDirection(this.webMatrix);
    this.slots[0] = { web: this.web, matrix: this.webMatrix, normal: this.normal };
    this.work = 0;
    (this.uniforms.uFall.value as number[])[1] = 1e-6;
    this.phase = 'decay';
    this.phaseT = 0;
    this.writeThreads();
    this.spiderPose(0);
    this.rig.place(this.posW, this.fwd, this.normal);
    this.nextCam(true, 'WIDE');
  }

  private toWorld(p: P3, m: THREE.Matrix4, out: THREE.Vector3) {
    return out.set(p.x, p.y, p.z).applyMatrix4(m);
  }

  /** rewrite every thread instance: only when a web appears or is cleared */
  private writeThreads() {
    const g = this.threads.geometry as THREE.InstancedBufferGeometry;
    const A = g.getAttribute('aA') as THREE.InstancedBufferAttribute;
    const B = g.getAttribute('aB') as THREE.InstancedBufferAttribute;
    const W = g.getAttribute('aW') as THREE.InstancedBufferAttribute;
    const R = g.getAttribute('aR') as THREE.InstancedBufferAttribute;
    const D = this.dew.geometry as THREE.InstancedBufferGeometry;
    const dA = D.getAttribute('aA') as THREE.InstancedBufferAttribute;
    const dB = D.getAttribute('aB') as THREE.InstancedBufferAttribute;
    const dW = D.getAttribute('aW') as THREE.InstancedBufferAttribute;
    const dR = D.getAttribute('aR') as THREE.InstancedBufferAttribute;
    const dT = D.getAttribute('aT') as THREE.InstancedBufferAttribute;
    let d = 0;
    let n = 1; // instance 0: the dragline
    W.setXYZW(0, 0, 0, 0, DRAG);
    for (let s = 0; s < SLOTS; s++) {
      const sl = this.slots[s];
      if (!sl) continue;
      sl.web.threads.forEach((t, i) => {
        if (n >= WEAVE.threadCap) return;
        this.toWorld(t.a, sl.matrix, this.t0);
        this.toWorld(t.b, sl.matrix, this.t1);
        A.setXYZ(n, this.t0.x, this.t0.y, this.t0.z);
        B.setXYZ(n, this.t1.x, this.t1.y, this.t1.z);
        W.setXYZW(n, t.w0, t.w1, s, KIND[t.kind]);
        const rr = hash(i, sl.web.seed);
        R.setX(n, rr);
        if (t.kind === 'spiral' && d + DEW_PER <= WEAVE.dewCap)
          for (let k = 0; k < DEW_PER; k++) {
            dA.setXYZ(d, this.t0.x, this.t0.y, this.t0.z);
            dB.setXYZ(d, this.t1.x, this.t1.y, this.t1.z);
            dW.setXYZW(d, t.w0, t.w1, s, KIND[t.kind]);
            dR.setX(d, rr);
            dT.setX(d, (k + 0.2 + 0.6 * ((rr * 7.31 + k * 0.37) % 1)) / DEW_PER);
            d++;
          }
        n++;
      });
    }
    g.instanceCount = n;
    D.instanceCount = this.dewCount = d;
    for (const at of [A, B, W, R, dA, dB, dW, dR, dT]) {
      at.clearUpdateRanges();
      at.needsUpdate = true;
    }
    this.fullUpload = true;
  }

  /** where the spider stands on the active web and which way it heads */
  private spiderPose(dt: number) {
    const sa = spiderAt(this.web, this.work, this.at);
    this.toWorld(sa.pos, this.webMatrix, this.posW);
    // waiting at the hub, head down like a real orb weaver
    const local = this.phase === 'hold' || this.work >= this.web.total ? this.t0.set(0, -1, 0) : this.t0.set(sa.dir.x, sa.dir.y, 0);
    const want = local.transformDirection(this.webMatrix);
    if (dt <= 0) this.fwd.copy(want);
    else {
      // a U-turn would pass through zero: swing it round sideways
      if (this.fwd.dot(want) < -0.9) this.fwd.addScaledVector(this.t1.crossVectors(this.normal, this.fwd), 0.4);
      this.fwd.lerp(want, 1 - Math.exp(-dt / 0.08)).normalize();
    }
    if (sa.lay >= 0) {
      const t = this.web.threads[sa.lay];
      this.toWorld({ x: t.a.x + (t.b.x - t.a.x) * sa.frac, y: t.a.y + (t.b.y - t.a.y) * sa.frac, z: t.a.z + (t.b.z - t.a.z) * sa.frac }, this.webMatrix, this.lastTip);
    } else if (dt <= 0) this.lastTip.copy(this.posW);
  }

  /** camera distance factor: the build-up closes in */
  private distMul(a: AudioFeatures) {
    return this.cam === 'WIDE' ? 1 - 0.25 * a.buildup : 1 - 0.45 * a.buildup;
  }

  private eyesAt(out: THREE.Vector3, a: AudioFeatures) {
    const b = this.rig.body;
    out.copy(b.head).addScaledVector(b.fwd, 1.8).addScaledVector(b.up, 0.55);
    return out.sub(b.thorax).multiplyScalar(this.distMul(a)).add(b.thorax);
  }

  /** music-driven fear: leg twitches, rearing in breakdowns, the drop lunge; fills pose and pushPos */
  private fear(a: AudioFeatures, dt: number) {
    if (a.dropHit) {
      this.nextCam(true, 'EYES');
      this.lungeT = 0;
      this.lungeHold = true;
      this.eyesAt(this.held, a); // where the EYES cut will sit, from last frame's body
    }
    this.lungeT += dt;
    const t = this.lungeT;
    const k = clamp((t - 0.25) / 1.5);
    this.lunge = t >= 1.75 ? 0 : t < 0.25 ? 1 : 1 - k * k * (3 - 2 * k);
    if (this.lunge === 0) this.lungeHold = false;
    this.rear += ((a.state === 'breakdown' ? 1 : 0) - this.rear) * (1 - Math.exp(-dt / 0.4));
    if (a.barHit && this.r() < 0.35 + 0.5 * a.buildup) {
      this.twitchT = 0.3;
      this.twitchLeg = Math.floor(this.r() * 8);
    }
    this.lifts.fill(0);
    if (this.twitchT > 0) {
      this.lifts[this.twitchLeg] = Math.sin((Math.PI * this.twitchT) / 0.3) * 0.7;
      this.twitchT -= dt;
    }
    this.pose.rear = this.rear;
    this.pose.reach = this.lunge;
    this.pose.lift = this.lifts;
    this.push += (this.lunge - this.push) * clamp(dt * 30);
    if (this.lunge === 0 && this.push < 1e-3) this.push = 0;
    const tgt = this.lungeHold ? this.held : this.camPos;
    const dir = this.cs.subVectors(tgt, this.posW);
    const dist = dir.length();
    this.pushPos.copy(this.posW);
    if (this.push > 0 && dist > 1e-4) this.pushPos.addScaledVector(dir, Math.min(2 * this.push, 0.7 * dist) / dist);
  }

  private moveCamera(dt: number, a: AudioFeatures, aspect: number) {
    const b = this.rig.body, n = this.normal, P = this.cw, T = this.ct, U = this.cu;
    const sl = this.slots[0]!;
    let fov = 50;
    U.copy(n);
    switch (this.cam) {
      case 'WIDE': {
        // the web around the spider: aimed between hub and spider, close enough that the spider reads
        const hub = this.toWorld(sl.web.hub, sl.matrix, T).lerp(b.thorax, 0.45);
        const d = (sl.web.rOuter / Math.tan(((fov / 2) * Math.PI) / 180) / Math.min(1, aspect)) * 0.8;
        U.set(0, 1, 0).transformDirection(sl.matrix);
        P.copy(n).multiplyScalar(d).applyAxisAngle(U, 0.3 * Math.sin(this.time * 0.1)).add(hub);
        break;
      }
      case 'HERO':
        // three-quarter view from the front and above: body, legs and the thread behind it
        fov = 45;
        P.copy(b.thorax).addScaledVector(b.fwd, 1.9).addScaledVector(b.side, 1.3).addScaledVector(n, 1.5);
        T.copy(b.thorax).addScaledVector(b.fwd, 0.2);
        break;
      case 'SIDE':
        // grazing the web plane: the spider in profile, threads running into the distance
        fov = 42;
        P.copy(b.thorax).addScaledVector(b.side, 3).addScaledVector(n, 0.9).addScaledVector(b.fwd, -0.4);
        T.copy(b.thorax);
        break;
      case 'FOLLOW':
        // behind and above: the silk leaving the spinnerets as it walks
        fov = 50;
        P.copy(b.thorax).addScaledVector(b.fwd, -2.4).addScaledVector(n, 1.7);
        T.copy(b.thorax).addScaledVector(b.fwd, 1);
        break;
      case 'EYES':
        fov = 42;
        P.copy(b.head).addScaledVector(b.fwd, 1.8).addScaledVector(b.up, 0.55);
        T.copy(b.head);
        break;
    }
    const dm = this.distMul(a);
    if (dm !== 1) {
      const pivot = this.cam === 'WIDE' ? T : b.thorax;
      P.sub(pivot).multiplyScalar(dm).add(pivot);
    }
    if (this.lungeHold && this.cam !== 'EYES') this.lungeHold = false;
    this.camT += dt;
    if (this.lungeHold) {
      // the lens stays where it was at the drop: the spider closes the gap
      this.camPos.copy(this.held);
      this.camTgt.copy(T);
      this.camSnap = false;
      this.camFov = fov;
    } else if (this.camSnap) {
      this.camPos.copy(P);
      this.camTgt.copy(T);
      this.camSnap = false;
      this.camFov = fov;
    } else {
      const k = clamp(dt * (this.cam === 'WIDE' ? 2 : this.camT < 1.2 ? 3 : 7));
      if (this.cam !== 'WIDE') {
        // ride along with the spider first, so smoothing only softens cuts and turns instead of lagging behind at speed
        this.cs.subVectors(b.thorax, this.camPrev);
        this.camPos.add(this.cs);
        this.camTgt.add(this.cs);
      }
      this.camPos.lerp(P, k);
      this.camTgt.lerp(T, k);
    }
    this.camPrev.copy(b.thorax);
    this.camFov += (fov + a.drop * 10 - this.camFov) * clamp(dt * 4);
    const c = this.camera;
    c.position.copy(this.camPos);
    c.up.copy(U);
    c.lookAt(this.camTgt);
    c.fov = this.camFov;
    c.aspect = aspect;
    c.updateProjectionMatrix();
    c.updateMatrixWorld();
  }

  /** orthonormal basis from a forward axis and an up hint: local x = side, y = up, z = forward */
  private frameMatrix(center: THREE.Vector3, fwd: THREE.Vector3, upHint: THREE.Vector3, sx: number, sy: number, sz: number) {
    this.bz.copy(fwd).normalize();
    this.bx.crossVectors(upHint, this.bz).normalize();
    this.by.crossVectors(this.bz, this.bx);
    this.q.setFromRotationMatrix(this.basis.makeBasis(this.bx, this.by, this.bz));
    return this.m.compose(center, this.q, this.s3.set(sx, sy, sz));
  }

  /** tapered cylinder from a to b (base radius w at a) */
  private segment(mesh: THREE.InstancedMesh, i: number, a: THREE.Vector3, b: THREE.Vector3, w: number) {
    const y = this.by.subVectors(b, a);
    const len = y.length() || 1e-4;
    y.divideScalar(len);
    this.bx.copy(Math.abs(y.dot(this.normal)) < 0.9 ? this.normal : this.rig.body.fwd).cross(y).normalize();
    this.bz.crossVectors(this.bx, y);
    this.q.setFromRotationMatrix(this.basis.makeBasis(this.bx, y, this.bz));
    mesh.setMatrixAt(i, this.m.compose(a, this.q, this.s3.set(w, len, w)));
  }

  private sphere(mesh: THREE.InstancedMesh, i: number, c: THREE.Vector3, r: number) {
    mesh.setMatrixAt(i, this.m.compose(c, this.q.identity(), this.s3.set(r, r, r)));
  }

  private drawSpider(a: AudioFeatures) {
    const rig = this.rig, b = rig.body;
    const breathe = 1 + 0.03 * a.bass;
    this.body.setMatrixAt(0, this.frameMatrix(b.thorax, b.fwd, b.up, BODY.thoraxW / 2, BODY.thoraxH / 2, BODY.thoraxL / 2));
    this.body.setMatrixAt(1, this.frameMatrix(b.abdomen, b.abdFwd, this.normal, (BODY.abdW / 2) * breathe, (BODY.abdH / 2) * breathe, BODY.abdL / 2));
    const hump = this.t0.copy(b.head).addScaledVector(b.fwd, -0.04).addScaledVector(b.up, 0.03);
    this.body.setMatrixAt(2, this.frameMatrix(hump, b.fwd, b.up, 0.09, 0.07, 0.08));

    let n = 0, j = 0;
    for (let i = 0; i < 8; i++) {
      this.segment(this.legs, n++, rig.hips[i], rig.knees[i], LEG_THICK[0]);
      this.segment(this.legs, n++, rig.knees[i], rig.ankles[i], LEG_THICK[1]);
      this.segment(this.legs, n++, rig.ankles[i], rig.feet[i], LEG_THICK[2]);
      this.sphere(this.joints, j++, rig.hips[i], 0.025);
      this.sphere(this.joints, j++, rig.knees[i], 0.02);
      this.sphere(this.joints, j++, rig.ankles[i], 0.013);
    }
    for (const p of rig.palps) {
      this.segment(this.legs, n++, p.base, p.mid, 0.02);
      this.segment(this.legs, n++, p.mid, p.tip, 0.016);
      this.sphere(this.joints, j++, p.mid, 0.02);
    }
    // chelicerae: thick jaws under the eyes, fangs pointing down and back
    for (const s of [1, -1]) {
      const base = this.t0.copy(b.head).addScaledVector(b.up, -0.04).addScaledVector(b.side, s * 0.035);
      const tip = this.t1.copy(base).addScaledVector(b.fwd, 0.06).addScaledVector(b.up, -0.07).addScaledVector(b.side, -s * 0.01);
      this.segment(this.legs, n++, base, tip, 0.03);
      this.sphere(this.joints, j++, tip, 0.012);
    }
    // eight eyes in two rows: the big front pair stares straight ahead
    const eyeBase = this.t0.copy(b.head).addScaledVector(b.fwd, 0.06).addScaledVector(b.up, 0.05);
    const eyes: [number, number, number, number][] = [
      [0, 0.03, 0.01, 0.02], [-0.01, 0.07, 0, 0.013], [-0.04, 0.03, 0.03, 0.015], [-0.05, 0.075, 0.01, 0.013],
    ];
    let e = 0;
    for (const [f, s, up, r] of eyes)
      for (const sd of [1, -1]) {
        const c = this.t1.copy(eyeBase).addScaledVector(b.fwd, f).addScaledVector(b.side, s * sd).addScaledVector(b.up, up);
        this.sphere(this.eyes, e++, c, r);
      }
    for (const m of [this.body, this.legs, this.joints, this.eyes]) m.instanceMatrix.needsUpdate = true;
    this.joints.count = j;
  }

  /** hairs ride the skeleton: legs get 12 per segment, the abdomen 120 on its surface */
  private drawSetae() {
    const rig = this.rig, H = this.hair, n = this.normal;
    const root = this.hr, tip = this.ht, y = this.hy, p = this.hp;
    for (let i = 0; i < 8; i++)
      for (let m = 0; m < 3; m++) {
        const a = m === 0 ? rig.hips[i] : m === 1 ? rig.knees[i] : rig.ankles[i];
        const b = m === 0 ? rig.knees[i] : m === 1 ? rig.ankles[i] : rig.feet[i];
        y.subVectors(b, a);
        const len = y.length() || 1e-4;
        y.divideScalar(len);
        p.crossVectors(y, n);
        if (p.lengthSq() < 1e-6) p.crossVectors(y, rig.body.fwd);
        p.normalize();
        const q = this.hq.crossVectors(y, p); // second axis round the segment
        for (let j = 0; j < LEG_HAIRS; j++) {
          const h = (i * 3 + m) * LEG_HAIRS + j;
          root.lerpVectors(a, b, H.t[h]);
          // outward round the leg, flaring toward the tip
          tip.copy(p).multiplyScalar(Math.cos(H.ang[h])).addScaledVector(q, Math.sin(H.ang[h])).addScaledVector(y, 0.5).normalize().multiplyScalar(H.len[h]).add(root);
          this.segment(this.setae, h, root, tip, 0.0018);
        }
      }
    this.body.getMatrixAt(1, this.hm);
    for (let j = 0; j < BODY_HAIRS; j++) {
      const h = LEG_SEGS * LEG_HAIRS + j;
      // same egg shape as the abdomen shader, so the hairs sit on its surface
      const z = H.dir[j * 3 + 2], wide = 1 + 0.18 * z, y = H.dir[j * 3 + 1];
      root.set(H.dir[j * 3] * wide, y * wide * (y < 0 ? 0.8 : 1), z).applyMatrix4(this.hm);
      tip.subVectors(root, rig.body.abdomen).normalize().multiplyScalar(H.len[h]).add(root);
      this.segment(this.setae, h, root, tip, 0.0018);
    }
    this.setae.instanceMatrix.needsUpdate = true;
  }

  /** the silk line from the spinnerets to where it is attached */
  private drawDragline() {
    const g = this.threads.geometry as THREE.InstancedBufferGeometry;
    const A = g.getAttribute('aA') as THREE.InstancedBufferAttribute;
    const B = g.getAttribute('aB') as THREE.InstancedBufferAttribute;
    const sp = this.rig.body.spinneret;
    A.setXYZ(0, this.lastTip.x, this.lastTip.y, this.lastTip.z);
    B.setXYZ(0, sp.x, sp.y, sp.z);
    for (const at of [A, B]) {
      if (!this.fullUpload) at.addUpdateRange(0, 3);
      at.needsUpdate = true;
    }
  }

  private project() {
    const sl = this.slots[0]!;
    this.toWorld(sl.web.hub, sl.matrix, this.t0);
    for (const [src, out] of [[this.rig.body.thorax, this.screen.spider], [this.t0, this.screen.hub]] as const) {
      out.copy(src).project(this.camera);
      out.set(out.x * 0.5 + 0.5, out.y * 0.5 + 0.5, out.z > 1 ? 2 : out.z);
    }
  }

  dispose() {
    this.threads.geometry.dispose();
    this.threadMat.dispose();
    this.chitin.dispose();
    this.eyeMat.dispose();
    this.dew.geometry.dispose();
    this.dewMat.dispose();
    this.setae.geometry.dispose();
    this.setaeMat.dispose();
    this.motes.geometry.dispose();
    this.moteMat.dispose();
    for (const m of [this.body, this.legs, this.joints, this.eyes]) m.geometry.dispose();
  }
}
