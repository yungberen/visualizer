import * as THREE from 'three';
import type { AudioFeatures } from '../../audio/audioEngine';
import { Avoider, CITY, GRAVITY, Route, lateral, type Obstacle, type Pose, type Turn } from '../../chase/route';
import { blockBoxes, streetBoxes, M, type Box } from '../../chase/city';
import { BOX_FRAG, BOX_VERT, GROUND_FRAG, GROUND_VERT, SKY_FRAG, SKY_VERT } from '../../chase/shaders';
import { Capsules, FM } from '../../chase/figures';
import { STYLIZE_FRAG, Sparks, makeBeam, makeMotes } from '../../chase/fx';
import { Pass } from '../pass';
import { clamp, lerp, rng } from '../../util/math';

const SPAN = 4; // blocks drawn each side of the runner
/** the Avoider is tested to clear every obstacle up to this speed */
const MAX_SPEED = 24;
/** city boxes for (2·SPAN+2)² blocks and their street furniture; the worst case measured is ~19k */
const CITY_CAP = 26000;
const CYL_CAP = 6000;
const OBST_CAP = 400;

type V3 = THREE.Vector3;
const v = () => new THREE.Vector3();

const CAMS = ['CHASE', 'LOW', 'FRONT', 'SIDE', 'TOP'] as const;
export type ChaseCam = (typeof CAMS)[number];
const GLIDE = new Set(['CHASE>LOW', 'LOW>CHASE', 'CHASE>TOP', 'TOP>CHASE', 'LOW>TOP', 'TOP>LOW', 'SIDE>TOP', 'TOP>SIDE']);

const JOINTS = ['pelvis', 'chest', 'neck', 'head', 'shF', 'shB', 'elF', 'elB', 'hdF', 'hdB', 'hipF', 'hipB', 'knF', 'knB', 'anF', 'anB', 'toF', 'toB', 'heF', 'heB'] as const;
type Joints = Record<(typeof JOINTS)[number], V3>;
const joints = () => Object.fromEntries(JOINTS.map((n) => [n, v()])) as Joints;

const easeOutBack = (t: number) => 1 + 2.7 * (t - 1) ** 3 + 1.7 * (t - 1) ** 2;

/** Night city chase: a skateboarder runs from a pursuer through an endless street grid; the music steers it. */
export class Chase {
  readonly scene = new THREE.Scene();
  readonly camera = new THREE.PerspectiveCamera(62, 16 / 9, 0.1, 400);
  /** screen positions for the HUD locks (0..1, y up); z = depth, used to hide off-screen ones */
  readonly screen = { runner: v(), pursuer: v() };
  cam: ChaseCam = 'CHASE';
  speed = 0;
  gap = 0;

  private route: Route;
  private kid: Avoider;
  private cop: Avoider;
  private s = 0;
  private sP = -9;
  private r = rng(91);
  private u: Record<string, THREE.IUniform>;
  private ground: THREE.Mesh;
  private sky: THREE.Mesh;
  private boxMat: THREE.ShaderMaterial;
  private city: THREE.InstancedMesh;
  private cityInfo: THREE.InstancedBufferAttribute;
  private cyl: THREE.InstancedMesh;
  private cylInfo: THREE.InstancedBufferAttribute;
  private obst: THREE.InstancedMesh;
  private obstInfo: THREE.InstancedBufferAttribute;
  private figs: Capsules;
  private motes: THREE.Points;
  private beam: THREE.Mesh;
  private sparks: Sparks;
  private rt: THREE.WebGLRenderTarget;
  private stylize: Pass;
  private kj = joints();
  private cj = joints();
  private cityKey = '';
  private camPos = v();
  private camTgt = v();
  private camUp = v().set(0, 1, 0);
  private camT = 0;
  private camSnap = true;
  private camSide = 1;
  private push = 0;
  private pushAmt = 0;
  private stride = 0;
  private boardTilt = 0;
  private trick: 'flip' | 'shove' | null = null;
  private trickT = 0;
  private trickDur = 0.5;
  private wasAir = false;
  private lean = 0;
  private leanP = 0;
  private weaveT = 0;
  private spawnBeat = -1;
  private time = 0;
  private pose: Pose = { x: 0, z: 0, hx: 0, hz: 1, curve: 0 };
  private poseP: Pose = { x: 0, z: 0, hx: 0, hz: 1, curve: 0 };
  private tmpPose: Pose = { x: 0, z: 0, hx: 0, hz: 1, curve: 0 };
  private m = new THREE.Matrix4();
  private q = new THREE.Quaternion();
  private q2 = new THREE.Quaternion();
  private col = new THREE.Color();
  private up = new THREE.Vector3(0, 1, 0);
  private tmpV = v();
  private tmpS = v();
  private tA = v();
  private tB = v();
  private side = v();
  private aim = v();
  private lens = v();

  constructor(seed = 7) {
    this.route = new Route(seed);
    this.kid = new Avoider(rng(seed + 1));
    this.cop = new Avoider(rng(seed + 2), 7);
    this.route.ensure(32, false);

    this.u = {
      uFg: { value: new THREE.Color(1, 1, 1) }, uAccent: { value: new THREE.Color(1, 0, 0) }, uLampCol: { value: new THREE.Color(1, 1, 1) },
      uLampGain: { value: 1 }, uTime: { value: 0 }, uOpacity: { value: 1 }, uFog: { value: 0.017 },
      uBass: { value: 0 }, uKick: { value: 0 }, uHigh: { value: 0 },
      uSpotPos: { value: v() }, uSpotDir: { value: v().set(0, 0, 1) }, uSpotOn: { value: 1 },
      uCam: { value: v() }, uPx: { value: 1080 },
    };
    const mat = (vert: string, frag: string, o: Partial<THREE.ShaderMaterialParameters> = {}) =>
      new THREE.ShaderMaterial({ vertexShader: vert, fragmentShader: frag, uniforms: this.u, ...o });

    this.ground = new THREE.Mesh(new THREE.PlaneGeometry(440, 440).rotateX(-Math.PI / 2), mat(GROUND_VERT, GROUND_FRAG));
    this.ground.frustumCulled = false;
    this.sky = new THREE.Mesh(new THREE.SphereGeometry(300, 32, 16), mat(SKY_VERT, SKY_FRAG, { side: THREE.BackSide, depthWrite: false }));
    this.sky.frustumCulled = false;
    this.sky.renderOrder = -1;

    this.boxMat = mat(BOX_VERT, BOX_FRAG);
    const instanced = (geo: THREE.BufferGeometry, cap: number): [THREE.InstancedMesh, THREE.InstancedBufferAttribute] => {
      const info = new THREE.InstancedBufferAttribute(new Float32Array(cap * 4), 4);
      geo.setAttribute('aInfo', info);
      const mesh = new THREE.InstancedMesh(geo, this.boxMat, cap);
      mesh.count = 0;
      mesh.frustumCulled = false;
      return [mesh, info];
    };
    [this.city, this.cityInfo] = instanced(new THREE.BoxGeometry(1, 1, 1), CITY_CAP);
    [this.cyl, this.cylInfo] = instanced(new THREE.CylinderGeometry(0.5, 0.5, 1, 16), CYL_CAP);
    [this.obst, this.obstInfo] = instanced(new THREE.BoxGeometry(1, 1, 1), OBST_CAP);

    this.figs = new Capsules(96, this.u);
    this.motes = makeMotes(3500, this.u);
    this.beam = makeBeam(this.u);
    this.sparks = new Sparks(900, this.u);
    this.scene.add(this.sky, this.ground, this.city, this.cyl, this.obst, this.figs.mesh, this.motes, this.beam, this.sparks.points);

    this.rt = new THREE.WebGLRenderTarget(2, 2, {
      type: THREE.HalfFloatType, depthBuffer: true, depthTexture: new THREE.DepthTexture(2, 2),
      minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter,
    });
    this.stylize = new Pass(STYLIZE_FRAG, {
      tScene: { value: this.rt.texture }, tDepth: { value: this.rt.depthTexture }, uRes: { value: new THREE.Vector2(2, 2) },
      uCell: { value: 4 }, uTime: this.u.uTime, uKick: this.u.uKick, uHigh: this.u.uHigh, uOpacity: { value: 1 },
      uNear: { value: this.camera.near }, uFar: { value: this.camera.far }, uMix: { value: 0.6 }, uGrain: { value: 1 }, uFg: this.u.uFg,
    }, { blending: THREE.AdditiveBlending, transparent: true });
  }

  setSize(w: number, h: number) {
    this.rt.setSize(w, h);
    this.stylize.u.uRes.value.set(w, h);
    this.stylize.u.uCell.value = Math.max(4, Math.round(h / 140));
    this.u.uPx.value = h;
  }

  /** draw the chase into its own target, then add it, redrawn as a particle mosaic, onto `target` */
  render(r: THREE.WebGLRenderer, target: THREE.WebGLRenderTarget) {
    const alpha = r.getClearAlpha();
    r.setRenderTarget(this.rt);
    r.setClearColor(0x000000, 0);
    r.clear(true, true, true);
    r.render(this.scene, this.camera);
    r.setClearColor(0x000000, alpha);
    this.stylize.render(r, target, 0, false);
  }

  update(a: AudioFeatures, dt: number, aspect: number, fg: THREE.Color, accent: THREE.Color, opacity: number) {
    dt = Math.min(dt, 0.05);
    this.time += dt;
    const drop = a.state === 'drop';
    const beat = 60 / (a.bpm || 120);
    const target = Math.min(MAX_SPEED, 12 + a.level * 6 + (drop ? 6 : 0) + a.drop * 4);
    this.speed = lerp(this.speed || target, target, clamp(dt * 1.5));
    const wantGap = drop ? 16 : a.state === 'build' ? lerp(9, 4, a.buildup) : a.state === 'breakdown' ? 13 : 9;

    this.steer(a, beat, drop, dt);
    this.kid.boost = a.kick;
    this.kid.update(this.s, this.speed, dt, this.route.obstacles);
    this.s += this.speed * dt;
    // pursuer: closes or loses distance toward the music's tension
    this.gap = this.s - this.sP;
    const speedP = clamp(this.speed + (this.gap - wantGap) * 0.8, this.speed * 0.5, MAX_SPEED);
    this.cop.update(this.sP, speedP, dt, this.route.obstacles);
    this.sP += speedP * dt;
    this.route.prune(Math.min(this.sP, this.s) - 40);

    // camera: hard cut on the drop; on the bar, every bar when the music is hot, every 2 bars otherwise
    const hot = drop || (a.state === 'build' && a.buildup > 0.8);
    if (a.dropHit) this.nextCam(true, 'FRONT');
    else if ((a.barHit && this.camT > 1.5 && (hot || a.barIndex % 2 === 0)) || this.camT > 12) this.nextCam(hot || this.r() < 0.6);
    else if (drop && a.snareHit && this.camT > 1.5 && this.r() < 0.25) this.nextCam(true);

    this.route.pose(this.s, this.pose);
    this.route.pose(this.sP, this.poseP);
    this.buildCity();
    this.placeObstacles();
    this.poseFigures(dt, a, fg, accent);
    if (a.dropHit) this.burst(this.kj.anB, 70, 1, 6, 3);
    this.moveCamera(dt, a, aspect);
    this.ground.position.set(this.pose.x, 0, this.pose.z);
    this.sky.position.copy(this.camera.position);
    this.sparks.update(dt);

    const u = this.u;
    u.uFg.value.copy(fg);
    u.uAccent.value.copy(accent);
    u.uLampCol.value.copy(fg).lerp(accent, 0.22);
    u.uLampGain.value = 0.9 + a.kick * 0.25 + a.bass * 0.15;
    u.uTime.value = this.time;
    u.uBass.value = a.bass;
    u.uKick.value = a.kick;
    u.uHigh.value = a.high;
    u.uCam.value.copy(this.camera.position);
    this.stylize.u.uOpacity.value = opacity;
    this.stylize.u.uMix.value = clamp(0.78 + a.drop * 0.15 + a.buildup * 0.1, 0, 0.95);
    this.project();
  }

  /** music → direction, obstacles, jumps and lane changes */
  private steer(a: AudioFeatures, beat: number, drop: boolean, dt: number) {
    this.route.ensure(this.s + 32, false);
    const j = this.route.junction;
    if (j !== null) {
      const d = j - this.s;
      // decide the next corner on a beat once it is close (forced when it is about to arrive)
      if (d < Math.max(12, this.speed * beat) || (a.beatHit && d < this.speed * beat * 2)) {
        const pTurn = clamp(0.3 + 0.35 * a.level + (drop || a.state === 'build' ? 0.15 : 0) + a.snare * 0.25, 0, 0.92);
        const turn: Turn = this.r() < pTurn ? (this.r() < 0.5 ? 1 : -1) : 0;
        this.route.decide(turn);
        if (turn !== 0 && this.camT > 1.5 && this.r() < 0.35) this.nextCam(true, (['TOP', 'SIDE', 'FRONT'] as const)[Math.floor(this.r() * 3)]);
      }
    }
    // kick: an obstacle pops up in the runner's lane, placed so the jump lands on a later beat; or a small ollie
    if (a.kickHit && a.beatIndex !== this.spawnBeat) {
      this.spawnBeat = a.beatIndex;
      const pSpawn = drop ? 0.6 : a.state === 'build' ? 0.5 : 0.35;
      if (this.r() < pSpawn) {
        const step = this.speed * beat;
        const o = this.route.spawn(this.s + Math.ceil(15 / step) * step, this.kid.lane as -1 | 0 | 1, this.r() < 0.75 ? 'low' : 'tall');
        if (o) {
          o.born = this.time;
          const p = this.route.pose(o.s, this.tmpPose), l = lateral(p.hx, p.hz), lat = o.lane * CITY.lane;
          this.tmpV.set(p.x + l.x * lat, 0.1, p.z + l.z * lat);
          this.burst(this.tmpV, 36, 0, 3.5, 0.8);
          this.burst(this.tmpV, 24, 1, 4, 4);
        }
      } else this.kid.hop(this.s, this.speed, this.route.obstacles, 0.55 + a.kick * 0.3);
    }
    // snare: swerve to another lane (refused when an obstacle is close); a slow fallback keeps it moving without drums
    this.weaveT -= dt;
    if ((a.snareHit && this.r() < 0.5) || this.weaveT <= 0) {
      this.weaveT = beat * 16;
      this.kid.weave(this.s, this.route.obstacles);
    }
  }

  /** switch camera angle; snap = hard cut, else a fast glide */
  nextCam(snap: boolean, force?: ChaseCam) {
    const opts = CAMS.filter((c) => c !== this.cam);
    const from = this.cam;
    this.cam = force ?? opts[Math.floor(this.r() * opts.length)];
    // glide only between angles whose straight path clears the runner (FRONT sits ahead, SIDE beside: cut to those)
    this.camSnap = snap || !GLIDE.has(`${from}>${this.cam}`);
    this.camT = 0;
    this.camSide = this.r() < 0.5 ? -1 : 1;
    // side shot from the far side of the runner's lane: a jump close to the lens leaves the frame
    if (this.cam === 'SIDE' && this.kid.lat !== 0) this.camSide = -Math.sign(this.kid.lat);
  }

  private burst(at: V3, n: number, kind: 0 | 1, speed: number, up: number) {
    this.sparks.emit(at.x, Math.max(at.y, 0.05), at.z, n, kind, speed, up, kind ? 0.8 : 1.4);
  }

  private buildCity() {
    const B = CITY.block;
    const ci = Math.round(this.pose.x / B), cj = Math.round(this.pose.z / B);
    const key = `${ci},${cj}`;
    if (key === this.cityKey) return;
    this.cityKey = key;
    const boxes: Box[] = [], cyl: Box[] = [];
    for (let i = ci - SPAN - 1; i <= ci + SPAN; i++) for (let j = cj - SPAN - 1; j <= cj + SPAN; j++) blockBoxes(i, j, boxes, cyl);
    for (let i = ci - SPAN - 1; i <= ci + SPAN + 1; i++) for (let j = cj - SPAN - 1; j <= cj + SPAN + 1; j++) streetBoxes(i, j, boxes, cyl);
    this.writeBoxes(this.city, this.cityInfo, boxes);
    this.writeBoxes(this.cyl, this.cylInfo, cyl);
  }

  private writeBoxes(mesh: THREE.InstancedMesh, info: THREE.InstancedBufferAttribute, list: Box[]) {
    const n = Math.min(list.length, info.count);
    for (let i = 0; i < n; i++) {
      const b = list[i];
      if (b.axis === 'x') this.q.setFromAxisAngle(this.tmpS.set(0, 0, 1), Math.PI / 2);
      else if (b.axis === 'z') this.q.setFromAxisAngle(this.tmpS.set(1, 0, 0), Math.PI / 2);
      else this.q.identity();
      mesh.setMatrixAt(i, this.m.compose(this.tmpV.set(b.x, b.y, b.z), this.q, this.tmpS.set(b.sx, b.sy, b.sz)));
      info.setXYZW(i, b.m, b.seed, 0, 0);
    }
    mesh.count = n;
    mesh.instanceMatrix.needsUpdate = true;
    info.needsUpdate = true;
  }

  private placeObstacles() {
    let n = 0;
    const part = (o: Obstacle, p: Pose, pop: number, flash: number, lx: number, ly: number, lz: number, sx: number, sy: number, sz: number, mat: number, seed: number, tilt = 0) => {
      if (n >= OBST_CAP) return;
      // local frame: x = left across the street, y up, z along the route
      const l = lateral(p.hx, p.hz), lat = o.lane * CITY.lane + lx;
      this.q.setFromAxisAngle(this.up, Math.atan2(p.hx, p.hz));
      if (tilt) this.q.multiply(this.q2.setFromAxisAngle(this.tmpS.set(1, 0, 0), tilt));
      this.m.compose(this.tmpV.set(p.x + l.x * lat + p.hx * lz, ly * pop, p.z + l.z * lat + p.hz * lz), this.q, this.tmpS.set(sx, sy * pop, sz));
      this.obst.setMatrixAt(n, this.m);
      this.obstInfo.setXYZW(n, mat, seed, flash, 0);
      n++;
    };
    for (const o of this.route.obstacles) {
      if (o.s < this.sP - 20 || o.s > this.s + 170) continue;
      o.born ??= this.time; // ones laid with the route rise as they come into range
      const age = this.time - o.born;
      const pop = Math.max(0.02, easeOutBack(clamp(age / 0.35)));
      const flash = Math.exp(-age * 5);
      const p = this.route.pose(o.s, this.tmpPose);
      const seed = (o.id * 0.618) % 1;
      if (o.kind === 'low') {
        // sawhorse barricade: two striped planks on splayed legs, a blinking lamp on top
        part(o, p, pop, flash, 0, 0.74, 0, 2.4, 0.2, 0.05, M.LOW, seed);
        part(o, p, pop, flash, 0, 0.44, 0, 2.4, 0.14, 0.05, M.LOW, seed);
        for (const x of [-1.02, 1.02]) for (const z of [-0.11, 0.11]) part(o, p, pop, 0, x, 0.43, z, 0.06, 0.86, 0.06, M.METAL, 0.5, z * 1.6);
        part(o, p, pop, 0, 1.0, 0.89, 0, 0.12, 0.1, 0.08, M.EMIT, 2.5);
      } else {
        // dumpster on casters with its lid half open
        part(o, p, pop, flash, 0, 0.8, 0, 2.3, 1.3, 1.25, M.TALL, seed);
        part(o, p, pop, flash, 0, 1.52, -0.12, 2.36, 0.06, 1.3, M.TALL, seed, -0.22);
        part(o, p, pop, 0, 0, 1.2, 0.65, 2.36, 0.08, 0.05, M.METAL, 0.5);
        for (const x of [-0.95, 0.95]) for (const z of [-0.45, 0.45]) part(o, p, pop, 0, x, 0.075, z, 0.12, 0.15, 0.12, M.METAL, 0.2);
      }
    }
    this.obst.count = n;
    this.obst.instanceMatrix.needsUpdate = true;
    this.obstInfo.needsUpdate = true;
  }

  /** point in a figure's frame: u forward, w left, y up, rolled by lean around the forward axis */
  private local(p: Pose, lat: number, u: number, w: number, y: number, lean: number, out: V3, fwdLean = 0) {
    const l = lateral(p.hx, p.hz);
    const cl = Math.cos(lean), sl = Math.sin(lean);
    const ww = w * cl - y * sl, yy = w * sl + y * cl;
    const uu = u + yy * fwdLean * 0.25;
    out.set(p.x + p.hx * uu + l.x * (lat + ww), Math.max(0, yy), p.z + p.hz * uu + l.z * (lat + ww));
    return out;
  }

  private poseFigures(dt: number, a: AudioFeatures, fg: THREE.Color, accent: THREE.Color) {
    const k = this.kj, c = this.cj;
    const p = this.pose, pp = this.poseP;
    // lean into the turn: v²·κ, clamped
    this.lean = lerp(this.lean, clamp(p.curve * this.speed * this.speed * 0.015, -0.5, 0.5), clamp(dt * 8));
    this.leanP = lerp(this.leanP, clamp(pp.curve * this.speed * this.speed * 0.012, -0.45, 0.45), clamp(dt * 8));

    // takeoff and landing: tricks on hot takeoffs, dust where the board lands
    const air = this.kid.airborne;
    if (air && !this.wasAir) {
      this.trickT = 0;
      this.trickDur = Math.max(0.3, (2 * this.kid.vy) / GRAVITY);
      this.trick = a.state === 'drop' || a.kick > 0.6 || this.r() < 0.25 ? (this.r() < 0.6 ? 'flip' : 'shove') : null;
    }
    if (!air && this.wasAir) {
      this.trick = null;
      this.burst(k.anB, 16, 0, 1.8, 0.35);
      if (a.state === 'drop') this.burst(k.anF, 14, 1, 3, 1.5);
    }
    this.wasAir = air;
    this.trickT += dt;

    // skater, regular stance: left foot forward, chest to the right of travel (−w), head toward travel.
    // On straights it pushes with the back foot every two beats (not at drop speed).
    const beat = 60 / (a.bpm || 120);
    this.push = air ? 0 : (this.push + dt / (beat * 2)) % 1;
    const canPush = !air && Math.abs(p.curve) < 1e-3 && a.state !== 'drop' && this.speed < 20;
    this.pushAmt = lerp(this.pushAmt, canPush && this.push < 0.5 ? 1 : 0, clamp(dt * 9));
    const P = this.pushAmt, ph = clamp(this.push / 0.5);
    const crouch = (air ? 0.3 : 0.1 + a.bass * 0.06 + a.kick * 0.05) * (1 - P * 0.5);
    this.boardTilt = lerp(this.boardTilt, air ? (this.kid.y < 0.5 && this.kid.vy > 0 ? 0.42 : 0.04) : 0, clamp(dt * 14));
    const T = 0.12; // deck top
    const K = (u: number, w: number, y: number, out: V3) => this.local(p, this.kid.lat, u, w, y + this.kid.y, this.lean, out);
    const L = lerp;
    const hipY = T + 0.84 - crouch, chestY = T + 1.28 - crouch * 0.8;
    K(L(0.1, 0, P), L(-0.03, 0.1, P), hipY, k.hipF);
    K(L(-0.1, 0, P), L(0, -0.1, P), hipY, k.hipB);
    K(0, L(-0.02, 0, P), hipY + 0.04, k.pelvis);
    K(L(0.05, 0.09, P), L(-0.1, -0.01, P), chestY, k.chest);
    K(L(0.07, 0.1, P), L(-0.12, -0.02, P), chestY + 0.14, k.neck);
    K(L(0.1, 0.13, P), L(-0.12, -0.02, P), chestY + 0.27, k.head);
    const shY = chestY + 0.08;
    K(L(0.16, 0.07, P), L(-0.05, 0.17, P), shY, k.shF);
    K(L(-0.12, 0.07, P), L(-0.17, -0.19, P), shY, k.shB);
    // arms: out for balance, up in the air, swinging against the pushing leg
    const sw = Math.sin(this.time * 2.6) * 0.06 + (air ? 0.25 : 0);
    const swing = Math.sin(ph * Math.PI * 2) * 0.25 * P;
    K(L(0.34, 0.07 - swing, P), L(-0.12, 0.26, P) - (air ? 0.1 : 0), shY - 0.22 + sw * 0.5, k.elF);
    K(L(0.48, 0.12 - swing * 1.6, P), L(-0.06, 0.3, P), shY - 0.44 + sw, k.hdF);
    K(L(-0.3, 0.07 + swing, P), L(-0.2, -0.28, P) - (air ? 0.1 : 0), shY - 0.22 + sw * 0.5, k.elB);
    K(L(-0.42, 0.12 + swing * 1.6, P), L(-0.1, -0.32, P), shY - 0.44 + sw, k.hdB);
    // front foot on the nose bolts, turned forward while pushing
    const fu = L(0.5, 1, P), fw = L(-0.87, -0.12, P);
    K(0.2, 0, T + 0.06, k.anF);
    K(0.2 - fu * 0.07, -fw * 0.07, T + 0.04, k.heF);
    K(0.2 + fu * 0.18, fw * 0.18, T + 0.035, k.toF);
    K(L(0.25, 0.26, P), L(-0.14, -0.08, P), T + 0.47 - crouch * 0.7, k.knF);
    // back foot: on the tail, or planted on the asphalt sweeping back, then lifted forward again
    const planted = ph < 0.7;
    const bu = L(-0.26, planted ? 0.15 - (ph / 0.7) * 0.75 : -0.6 + ((ph - 0.7) / 0.3) * 0.5, P);
    const bw = L(0.02, -0.25, P);
    const by = L(T + 0.06, planted ? 0.08 - this.kid.y : 0.08 + Math.sin(((ph - 0.7) / 0.3) * Math.PI) * 0.14, P);
    const bdu = L(0.05, 1, P), bdw = L(-1, -0.15, P);
    K(bu, bw, by, k.anB);
    K(bu - bdu * 0.07, bw - bdw * 0.07, by - 0.02, k.heB);
    K(bu + bdu * 0.18, bw + bdw * 0.18, by - 0.025, k.toB);
    K(L(-0.2, (bu + 0) / 2 + 0.12, P), L(-0.13, -0.17, P), L(T + 0.47 - crouch * 0.7, (hipY + by) / 2 + 0.06, P), k.knB);

    // pursuer (security guard with a flashlight): running cycle by distance
    this.stride += (this.speed * dt) / 3.2;
    const phase = this.stride * Math.PI * 2;
    const airP = this.cop.airborne;
    const bob = this.cop.y + Math.abs(Math.sin(phase)) * 0.08;
    const C = (u: number, w: number, y: number, out: V3) => this.local(pp, this.cop.lat, u, w, y + bob, this.leanP, out, 0.25);
    C(0, 0, 1.0, c.pelvis);
    C(0.18, 0, 1.52, c.chest);
    C(0.22, 0, 1.66, c.neck);
    C(0.26, 0, 1.84, c.head);
    C(0.18, 0.24, 1.52, c.shF);
    C(0.18, -0.24, 1.52, c.shB);
    C(0, 0.12, 0.98, c.hipF);
    C(0, -0.12, 0.98, c.hipB);
    const leg = (side: number, ph0: number, knee: V3, ankle: V3, heel: V3, toe: V3) => {
      const s = Math.sin(ph0), lift = Math.max(0, Math.cos(ph0));
      const tuck = airP ? 0.5 : 0;
      C(s * 0.45 + 0.1 + tuck * 0.3, side * 0.12, 0.55 + lift * 0.18 + tuck * 0.2, knee);
      const au = s * 0.75 - lift * 0.2 + tuck * 0.1, ay = 0.09 + lift * 0.35 + tuck * 0.4;
      C(au, side * 0.12, ay, ankle);
      C(au - 0.06, side * 0.12, ay - 0.04, heel);
      C(au + 0.2, side * 0.12, ay - 0.06 + lift * 0.06, toe);
    };
    leg(1, phase, c.knF, c.anF, c.heF, c.toF);
    leg(-1, phase + Math.PI, c.knB, c.anB, c.heB, c.toB);
    // left arm swings; the right holds the flashlight out toward the runner
    const s = -Math.sin(phase);
    C(0.18 + s * 0.3, 0.3, 1.25, c.elF);
    C(0.3 + s * 0.45, 0.28, 1.05 + Math.max(0, s) * 0.3, c.hdF);
    C(0.42, -0.27, 1.32, c.elB);
    C(0.66, -0.2, 1.4, c.hdB);

    // flashlight aimed at the runner's hips
    const aim = this.aim.copy(k.pelvis).sub(c.hdB).normalize();
    const lens = this.lens.copy(c.hdB).addScaledVector(aim, 0.24);
    this.u.uSpotPos.value.copy(lens);
    this.u.uSpotDir.value.copy(aim);
    const reach = Math.min(22, k.pelvis.distanceTo(lens) * 1.5 + 2);
    this.beam.position.copy(lens);
    this.beam.lookAt(this.tmpV.copy(lens).add(aim));
    this.beam.scale.set(reach * 0.3, reach * 0.3, reach);

    this.drawFigures(fg, accent, lens);
  }

  private drawFigures(fg: THREE.Color, accent: THREE.Color, lens: V3) {
    const f = this.figs, k = this.kj, c = this.cj;
    const col = this.col;
    const tint = (r: number, g: number, b: number) => col.setRGB(fg.r * r, fg.g * g, fg.b * b);
    const skin = () => tint(0.5, 0.38, 0.32);
    f.begin();
    const figure = (j: Joints, p: Pose, kid: boolean) => {
      const l = lateral(p.hx, p.hz);
      const side = this.side.set(l.x, 0, l.z);
      const fwd = this.tmpS.set(p.hx, 0, p.hz);
      const upv = this.up;
      const pants = () => (kid ? tint(0.09, 0.11, 0.16) : tint(0.08, 0.08, 0.09));
      const top = () => (kid ? col.copy(accent).multiplyScalar(0.5) : tint(0.26, 0.27, 0.28)); // guard: pale vest, reflective bands
      const topMat = kid ? FM.CLOTH : FM.VEST;
      const sc = kid ? 1 : 1.12;
      // legs
      for (const [hip, knee, ankle, heel, toe] of [[j.hipF, j.knF, j.anF, j.heF, j.toF], [j.hipB, j.knB, j.anB, j.heB, j.toB]] as const) {
        f.add(hip, knee, 0.075 * sc, 0.06 * sc, side, pants(), FM.DENIM);
        f.add(knee, ankle, 0.058 * sc, 0.045 * sc, side, pants(), FM.DENIM);
        f.add(heel, toe, 0.05 * sc, 0.045 * sc, upv, kid ? tint(0.3, 0.3, 0.3) : tint(0.03, 0.03, 0.03), FM.SHOE, 0.62);
      }
      f.add(j.hipF, j.hipB, 0.12 * sc, 0.12 * sc, upv, pants(), FM.DENIM);
      // torso, flattened front to back, across the shoulders
      const across = this.tA.subVectors(j.shF, j.shB).normalize();
      f.add(j.pelvis, j.chest, 0.14 * sc, 0.165 * sc, across, top(), topMat, 1, 0.72);
      f.add(j.chest, j.neck, 0.05 * sc, 0.048 * sc, side, skin(), FM.SKIN);
      // arms
      for (const [sh, el, hd] of [[j.shF, j.elF, j.hdF], [j.shB, j.elB, j.hdB]] as const) {
        f.add(sh, el, 0.052 * sc, 0.045 * sc, side, top(), FM.CLOTH);
        f.add(el, hd, 0.045 * sc, 0.038 * sc, side, top(), FM.CLOTH);
        f.add(hd, hd, 0.042 * sc, 0.042 * sc, side, skin(), FM.SKIN);
      }
      const head = j.head;
      if (kid) {
        // hood up over the head, face showing; backpack on the back (+w: the kid faces −w)
        f.add(this.tB.copy(head).addScaledVector(fwd, -0.03).addScaledVector(upv, 0.02), this.tB, 0.125, 0.125, side, top(), FM.CLOTH);
        f.add(this.tB.copy(head).addScaledVector(fwd, 0.03), this.tB, 0.1, 0.1, side, skin(), FM.SKIN);
        const back = this.tA.copy(j.chest).addScaledVector(side, 0.17).addScaledVector(upv, -0.16);
        f.add(back, this.tB.copy(back).addScaledVector(upv, 0.22), 0.13, 0.12, fwd, tint(0.05, 0.05, 0.06), FM.CLOTH, 1.1, 0.55);
      } else {
        f.add(head, head, 0.115, 0.115, side, skin(), FM.SKIN);
        // cap and brim
        const capA = this.tA.copy(head).addScaledVector(upv, 0.07).addScaledVector(fwd, -0.01);
        f.add(capA, this.tB.copy(capA).addScaledVector(fwd, 0.02), 0.125, 0.125, upv, tint(0.06, 0.07, 0.09), FM.CLOTH, 0.45);
        const brim = this.tA.copy(head).addScaledVector(upv, 0.05).addScaledVector(fwd, 0.1);
        f.add(brim, this.tB.copy(brim).addScaledVector(fwd, 0.05), 0.07, 0.07, upv, tint(0.05, 0.05, 0.06), FM.CLOTH, 0.14);
      }
    };
    figure(k, this.pose, true);
    figure(c, this.poseP, false);
    // flashlight
    f.add(c.hdB, lens, 0.026, 0.032, this.up, tint(0.25, 0.25, 0.25), FM.METAL);
    f.add(lens, lens, 0.03, 0.03, this.up, col, FM.LENS, 1, 0.4);
    this.drawBoard(fg, accent);
    f.end();
  }

  /** deck with kicktails, two trucks, four wheels; ollie pitch, kickflip roll, shove-it spin */
  private drawBoard(fg: THREE.Color, accent: THREE.Color) {
    const p = this.pose;
    const t = clamp(this.trickT / this.trickDur), e = t * t * (3 - 2 * t);
    const roll = this.trick === 'flip' ? e * Math.PI * 2 : 0;
    const yaw = this.trick === 'shove' ? e * Math.PI : 0;
    const pitch = this.boardTilt;
    const cy = 0.105 + (this.kid.airborne ? 0.02 : 0);
    const cr = Math.cos(roll), sr = Math.sin(roll), cyw = Math.cos(yaw), syw = Math.sin(yaw), cp = Math.cos(pitch), sp = Math.sin(pitch);
    // board point (u forward, w left, y up) → world
    const B = (u: number, w: number, y: number, out: V3) => {
      const w1 = w * cr - y * sr, y1 = w * sr + y * cr;
      const u2 = u * cyw - w1 * syw, w2 = u * syw + w1 * cyw;
      const u3 = u2 * cp - y1 * sp, y3 = u2 * sp + y1 * cp;
      return this.local(p, this.kid.lat, u3, w2, cy + y3 + this.kid.y, this.lean, out);
    };
    const f = this.figs, col = this.col;
    const o = B(0, 0, 0, v());
    const right = B(0, -1, 0, v()).sub(o).normalize(); // deck X axis: makes the capsule's Z the deck's up
    const upAx = B(0, 0, 1, v()).sub(o).normalize();
    const deck = col.copy(accent).multiplyScalar(0.6);
    const a = v(), b = v();
    f.add(B(-0.29, 0, 0, a), B(0.29, 0, 0, b), 0.1, 0.1, right, deck, FM.DECK, 1, 0.13);
    f.add(B(-0.29, 0, 0, a), B(-0.4, 0, 0.05, b), 0.1, 0.095, right, deck, FM.DECK, 1, 0.13);
    f.add(B(0.29, 0, 0, a), B(0.4, 0, 0.05, b), 0.1, 0.095, right, deck, FM.DECK, 1, 0.13);
    const metal = col.setRGB(fg.r * 0.35, fg.g * 0.35, fg.b * 0.35).clone();
    const wheel = col.setRGB(fg.r * 0.7, fg.g * 0.68, fg.b * 0.62).clone();
    for (const tu of [-0.22, 0.22]) {
      f.add(B(tu, 0, -0.015, a), B(tu, 0, -0.045, b), 0.026, 0.02, right, metal, FM.METAL);
      f.add(B(tu, -0.1, -0.05, a), B(tu, 0.1, -0.05, b), 0.016, 0.016, upAx, metal, FM.METAL);
      for (const tw of [-0.115, 0.115]) f.add(B(tu, tw - 0.01, -0.06, a), B(tu, tw + 0.01, -0.06, b), 0.028, 0.028, upAx, wheel, FM.WHEEL);
    }
  }

  private moveCamera(dt: number, a: AudioFeatures, aspect: number) {
    const p = this.pose;
    const lk = lateral(p.hx, p.hz);
    const kidPos = this.tmpV2.set(p.x + lk.x * this.kid.lat, 1 + this.kid.y * 0.5, p.z + lk.z * this.kid.lat);
    const pos = this.tmpV3, tgt = this.tmpV4;
    // camera positions ride the route itself (relative to the runner), so they never sit inside a building
    const at = (ds: number, lat: number, y: number, out: V3) => {
      const q = this.route.pose(Math.max(this.sP - 30, this.s + ds), this.tmpPose);
      const l = lateral(q.hx, q.hz);
      return out.set(q.x + l.x * lat, y, q.z + l.z * lat);
    };
    // furthest offset (from `far` toward `near`) still on the runner's street: around a corner the line of sight would cross a building
    const onStreet = (far: number, near: number) => {
      const step = far > near ? -1.5 : 1.5;
      for (let ds = far; step < 0 ? ds > near : ds < near; ds += step) {
        const q = this.route.pose(Math.max(this.sP - 30, this.s + ds), this.tmpPose);
        if (q.hx * p.hx + q.hz * p.hz > 0.95) return ds;
      }
      return near;
    };
    let fov = 62;
    switch (this.cam) {
      case 'CHASE': // behind the pursuer: both in frame
        at(onStreet(-this.gap - 6, -4), this.cop.lat * 0.5, 3.2, pos);
        at(4, this.kid.lat * 0.5, 1.1, tgt);
        break;
      case 'LOW': {
        // in the runner's own frame, so the shot holds through the turn; kept out of the parking lane
        const lat = clamp(this.kid.lat + 1.1 * this.camSide, -3.8, 3.8) - this.kid.lat;
        pos.set(kidPos.x - p.hx * 2.4 + lk.x * lat, 0.45, kidPos.z - p.hz * 2.4 + lk.z * lat);
        tgt.set(kidPos.x + p.hx * 9, 1.3 + this.kid.y * 0.6, kidPos.z + p.hz * 9);
        fov = 78;
        break;
      }
      case 'FRONT': {
        // ahead, looking back: runner near the centre, pursuer behind over its shoulder
        // close in (and into the runner's lane) at corners; the pursuer joins the framing only on a straight
        const ds = onStreet(9, 5);
        at(ds, lerp(this.kid.lat, this.kid.lat * 0.4, (ds - 5) / 4), 2.2, pos);
        const pp = this.poseP, lp = lateral(pp.hx, pp.hz), w = 0.3 * ((ds - 5) / 4);
        tgt.set(lerp(kidPos.x, pp.x + lp.x * this.cop.lat, w), 1.1, lerp(kidPos.z, pp.z + lp.z * this.cop.lat, w));
        fov = 58;
        break;
      }
      case 'SIDE':
        // over the parked cars' roofs
        at(1.5, 5.5 * this.camSide, 2.3, pos);
        tgt.copy(kidPos).setY(1.0);
        fov = 70;
        break;
      case 'TOP':
        // nearly straight down over the midpoint: runner and pursuer both in frame
        at(-this.gap * 0.5 - 3, 0, 26, pos);
        at(-this.gap * 0.5, 0, 0, tgt);
        fov = 58;
        break;
    }
    // lift over obstacles the camera would pass through
    if (this.cam === 'LOW' || this.cam === 'CHASE') {
      const camS = this.cam === 'LOW' ? this.s - 2.4 : this.s + onStreet(-this.gap - 6, -4);
      if (this.route.obstacles.some((o) => Math.abs(o.s - camS) < 2.5)) pos.y = Math.max(pos.y, 2.4);
    }
    // kick shake
    const sh = a.kick * 0.06;
    pos.x += (Math.random() - 0.5) * sh;
    pos.y += (Math.random() - 0.5) * sh;
    this.camT += dt;
    const k = this.camSnap ? 1 : clamp(dt * (this.camT < 1.2 ? 3 : 7));
    const follow = clamp(dt * 7);
    if (this.camSnap) {
      this.camPos.copy(pos);
      this.camTgt.copy(tgt);
      this.camSnap = false;
    } else {
      // ride along with the runner first, so smoothing only softens cuts, lane changes and corners instead of lagging behind at speed
      this.camPos.x += p.x - this.prevX;
      this.camPos.z += p.z - this.prevZ;
      this.camTgt.x += p.x - this.prevX;
      this.camTgt.z += p.z - this.prevZ;
      this.camPos.lerp(pos, this.camT < 1.2 ? k : follow);
      this.camTgt.lerp(tgt, this.camT < 1.2 ? k : follow * 1.4);
    }
    this.prevX = p.x;
    this.prevZ = p.z;
    const c = this.camera;
    c.position.copy(this.camPos);
    // bank into turns
    const fwd = this.tmpS.subVectors(this.camTgt, this.camPos).normalize();
    const bank = this.cam === 'CHASE' || this.cam === 'LOW' ? this.lean * 0.35 : 0;
    this.camUp.set(0, 1, 0).applyAxisAngle(fwd, bank);
    c.up.copy(this.camUp);
    c.lookAt(this.camTgt);
    // the build narrows the lens, the drop throws it wide
    c.fov = lerp(c.fov, fov + a.drop * 10 - a.buildup * 6, clamp(dt * 4));
    c.aspect = aspect;
    c.updateProjectionMatrix();
  }

  private prevX = 0;
  private prevZ = 0;
  private tmpV2 = v();
  private tmpV3 = v();
  private tmpV4 = v();

  private project() {
    const k = this.kj.chest, c = this.cj.chest;
    for (const [src, out] of [[k, this.screen.runner], [c, this.screen.pursuer]] as const) {
      out.copy(src).project(this.camera);
      const behind = out.z > 1;
      out.set(out.x * 0.5 + 0.5, out.y * 0.5 + 0.5, behind ? 2 : out.z);
    }
  }

  dispose() {
    for (const o of [this.ground, this.sky, this.city, this.cyl, this.obst, this.motes, this.beam, this.sparks.points]) {
      o.geometry.dispose();
      (o.material as THREE.Material).dispose();
    }
    this.figs.dispose();
    this.rt.depthTexture?.dispose();
    this.rt.dispose();
    this.stylize.dispose();
  }
}
