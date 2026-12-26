import * as THREE from 'three';
import type { AudioFeatures } from '../../audio/audioEngine';
import { clamp, lerp } from '../../util/math';
import { buildBone, type BoneKind } from '../../marrow/bones';
import { FOLD, MOVES, OPEN, Rig, mirror, type Pose } from '../../marrow/rig';

export const MARROW_CAMS = ['FULL', 'CAGE', 'SKULL', 'FLOOR', 'MACABRE'] as const;
export type MarrowCam = (typeof MARROW_CAMS)[number];
const CYCLE: MarrowCam[] = ['FULL', 'SKULL', 'MACABRE', 'CAGE', 'FLOOR'];
/** dancers in the ring around the soloist, and how far each one trails the previous */
export const CROWD = 8;
const LAG = 0.11;
const PAST = 128;
const PULSES = 6;

const VERT = /* glsl */ `
attribute vec4 aInfo; // path from the heart, seed, brightness of its dancer, heart = 1 / flesh = 2
varying vec3 vN, vV, vO; varying vec4 vI; varying float vY;
void main(){
  mat4 m = modelMatrix * instanceMatrix;
  vec4 w = m * vec4(position, 1.0);
  vN = normalize(mat3(m) * (normal / vec3(dot(instanceMatrix[0].xyz, instanceMatrix[0].xyz), dot(instanceMatrix[1].xyz, instanceMatrix[1].xyz), dot(instanceMatrix[2].xyz, instanceMatrix[2].xyz))));
  vV = cameraPosition - w.xyz; vO = position; vI = aInfo; vY = w.y;
  gl_Position = projectionMatrix * viewMatrix * w;
}`;
const FRAG = /* glsl */ `
varying vec3 vN, vV, vO; varying vec4 vI; varying float vY;
uniform vec3 uFg, uAccent, uAccent2; uniform float uPulse[${PULSES}]; uniform float uBass, uHigh, uKick, uDim, uTime, uOpacity;
void main(){
  float dist = length(vV), f = 1.0 - abs(dot(normalize(vN), vV / dist));
  float near = smoothstep(0.12, 0.6, dist); // the camera may pass through bone
  // each beat leaves the heart and walks out along the skeleton
  float along = vI.x + (vI.w < 0.5 ? -vO.y * 0.35 : 0.0), light = 0.0;
  for (int i = 0; i < ${PULSES}; i++){ float d = uPulse[i] - along; light += exp(-d * d * (d > 0.0 ? 7.0 : 60.0)) * exp(-uPulse[i] * 0.55) * step(0.0, uPulse[i]); }
  vec3 c;
  if (vI.w > 1.5) c = mix(uFg, uAccent, 0.5) * pow(f, 3.0) * 0.17 + uAccent * light * pow(f, 2.0) * 0.10;
  else if (vI.w > 0.5){
    float vein = pow(abs(sin(vO.x * 7.0 + 3.0 * sin(vO.y * 4.0) + vO.z * 5.0)), 14.0);
    c = uAccent * (0.35 + 1.5 * uKick) * (0.35 + f * f) + uFg * vein * (0.15 + 0.7 * uKick);
  } else {
    float edge = pow(f, 1.8);
    float grain = 0.85 + 0.15 * sin(vO.y * 90.0 + vI.y * 40.0) * sin(vO.x * 60.0);
    c = uFg * (0.045 + 0.46 * edge) * grain * (1.0 - 0.6 * min(light, 1.0)) + (uAccent * 1.25 + uFg * 0.06) * light * (0.10 + 0.6 * edge);
    c += uAccent2 * uHigh * smoothstep(1.55, 1.8, vI.x) * step(vI.x, 1.9) * edge * 0.4; // fingertips crackle with the hats
  }
  gl_FragColor = vec4(c * vI.z * near * uDim * uOpacity, 1.0);
}`;
const FLOOR_VERT = /* glsl */ `varying vec3 vP; void main(){ vec4 w = modelMatrix * vec4(position, 1.0); vP = w.xyz; gl_Position = projectionMatrix * viewMatrix * w; }`;
const FLOOR_FRAG = /* glsl */ `
varying vec3 vP; uniform vec3 uFg, uAccent; uniform float uPulse[${PULSES}]; uniform float uBass, uOpacity;
void main(){
  float r = length(vP.xz), c = 0.0;
  for (int i = 0; i < ${PULSES}; i++){ float d = r - (uPulse[i] - 2.4) * 2.6; c += exp(-d * d * 14.0) * exp(-uPulse[i] * 0.45) * step(2.4, uPulse[i]); } // the beat leaves through the soles
  float tick = smoothstep(0.012, 0.0, 0.5 - max(abs(fract(vP.x) - 0.5), abs(fract(vP.z) - 0.5))) * 0.05;
  gl_FragColor = vec4((uAccent * c * 1.1 + uFg * tick * (0.5 + uBass)) * exp(-r * 0.16) * uOpacity, 1.0);
}`;

const ECG_VERT = /* glsl */ `attribute float aAt; varying float vAt, vD; void main(){ vAt = aAt; vec4 v = modelViewMatrix * vec4(position, 1.0); vD = -v.z; gl_Position = projectionMatrix * v; }`;
const ECG_FRAG = /* glsl */ `
varying float vAt, vD; uniform vec3 uFg, uAccent; uniform float uHead, uOpacity;
void main(){ float age = fract(uHead - vAt); gl_FragColor = vec4((uAccent * 0.9 * pow(1.0 - age, 1.6) + uFg * 1.4 * exp(-age * 60.0)) * smoothstep(5.0, 8.0, vD) * uOpacity, 1.0); }`;
/** heartbeat trace since the last kick: P is skipped, then QRS spike and T hump */
export const ecg = (t: number) => Math.exp(-(((t - 0.05) / 0.012) ** 2)) * 1.5 - Math.exp(-(((t - 0.085) / 0.014) ** 2)) * 0.55 - Math.exp(-(((t - 0.02) / 0.01) ** 2)) * 0.2 + Math.exp(-(((t - 0.27) / 0.045) ** 2)) * 0.32;
const ECG_N = 1200, ECG_LAP = 9, ECG_R = 7.5, ECG_Y = 1.9;

interface Batch { mesh: THREE.InstancedMesh; ids: number[] }

/** MARROW: a live X-ray of a dancing skeleton. The kick is its heartbeat; the drop blows it apart and it dances itself back together. */
export class Marrow {
  cam: MarrowCam = 'FULL';
  readonly scene = new THREE.Scene();
  readonly camera = new THREE.PerspectiveCamera(40, 16 / 9, 0.02, 100);
  readonly rig = new Rig();
  readonly screen = { heart: new THREE.Vector3(), skull: new THREE.Vector3() };
  /** 0 = whole, 1 = bones at their farthest */
  burst = 0;
  crowd = 0;

  private vel = 0;
  private batches: Batch[] = [];
  private mats: THREE.ShaderMaterial[] = [];
  private past: Float32Array;
  private times = new Float32Array(PAST).fill(-1);
  private headAt = 0;
  private pulses = new Array(PULSES).fill(99) as number[];
  private nextPulse = 0;
  private dir: THREE.Vector3[] = [];
  private axis: THREE.Vector3[] = [];
  private time = 0;
  private camT = 0;
  private bars = 0;
  private beats = 0;
  private side = 1;
  private kick = 0;
  private pose: Pose = MOVES[0];
  private trace = new THREE.BufferAttribute(new Float32Array(ECG_N * 3), 3).setUsage(THREE.DynamicDrawUsage);
  private sinceKick = 9;
  private ecgAt = 0;

  constructor() {
    const n = this.rig.bones.length, total = CROWD + 1;
    this.past = new Float32Array(PAST * n * 16);
    const f = (v = 0) => ({ value: v });
    const shared = { uFg: { value: new THREE.Color() }, uAccent: { value: new THREE.Color() }, uAccent2: { value: new THREE.Color() }, uPulse: { value: this.pulses }, uBass: f(), uHigh: f(), uKick: f(), uTime: f(), uOpacity: f(1), uHead: f() };
    const xray = { transparent: true, depthTest: false, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide };
    const mat = (dim: number) => new THREE.ShaderMaterial({ vertexShader: VERT, fragmentShader: FRAG, uniforms: { ...shared, uDim: f(dim) }, ...xray });
    const real = mat(1), ghost = mat(0.3);
    const floor = new THREE.ShaderMaterial({ vertexShader: FLOOR_VERT, fragmentShader: FLOOR_FRAG, uniforms: shared, ...xray });
    this.mats = [real, ghost, floor];
    const body = new THREE.Group(), glass = new THREE.Group();
    glass.scale.y = -1; // reflection in the light table under the dancers
    const kinds = [...new Set(this.rig.bones.map((b) => b.kind))];
    let seed = 1;
    const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
    for (const kind of kinds as BoneKind[]) {
      const ids = this.rig.bones.flatMap((b, i) => (b.kind === kind ? [i] : []));
      const geo = buildBone[kind](), info = new Float32Array(ids.length * total * 4);
      for (let d = 0; d < total; d++) ids.forEach((id, k) => info.set([this.rig.bones[id].far, rnd(), 1, kind === 'heart' ? 1 : kind === 'flesh' ? 2 : 0], (d * ids.length + k) * 4));
      geo.setAttribute('aInfo', new THREE.InstancedBufferAttribute(info, 4).setUsage(THREE.DynamicDrawUsage));
      const mesh = new THREE.InstancedMesh(geo, real, ids.length * total);
      mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
      const refl = new THREE.InstancedMesh(geo, ghost, ids.length * total);
      refl.instanceMatrix = mesh.instanceMatrix;
      mesh.frustumCulled = refl.frustumCulled = false;
      body.add(mesh);
      glass.add(refl);
      this.batches.push({ mesh, ids });
    }
    const table = new THREE.Mesh(new THREE.PlaneGeometry(40, 40).rotateX(-Math.PI / 2), floor);
    const wire = new THREE.ShaderMaterial({ vertexShader: ECG_VERT, fragmentShader: ECG_FRAG, uniforms: shared, ...xray });
    this.mats.push(wire);
    const at = new Float32Array(ECG_N).map((_, i) => i / (ECG_N - 1));
    const geo = new THREE.BufferGeometry().setAttribute('position', this.trace).setAttribute('aAt', new THREE.BufferAttribute(at, 1));
    at.forEach((k, i) => this.trace.setXYZ(i, Math.sin(k * Math.PI * 2) * ECG_R, ECG_Y, Math.cos(k * Math.PI * 2) * ECG_R));
    this.scene.add(body, glass, table);
    for (const y of [-0.012, 0, 0.012]) {
      const line = new THREE.Line(geo, wire);
      line.position.y = y;
      line.frustumCulled = false;
      this.scene.add(line);
    }
    for (let i = 0; i < n; i++) {
      this.dir.push(new THREE.Vector3(rnd() - 0.5, rnd() * 0.6 - 0.1, rnd() - 0.5).multiplyScalar(2));
      this.axis.push(new THREE.Vector3(rnd() - 0.5, rnd() - 0.5, rnd() - 0.5).normalize());
    }
  }

  update(a: AudioFeatures, dt: number, aspect: number, fg: THREE.Color, accent: THREE.Color, accent2: THREE.Color, opacity: number, safe: boolean) {
    dt = Math.min(dt, 0.05);
    this.time += dt;
    this.camT += dt;
    this.direct(a);
    const ease = (from: number, to: number, tau: number) => lerp(from, to, 1 - Math.exp(-dt / tau));

    if (a.beatHit) {
      this.beats++;
      const m = MOVES[this.beats % MOVES.length];
      this.pose = Math.floor(this.beats / MOVES.length) % 2 ? mirror(m) : m;
    }
    const rig = this.rig, quiet = a.state === 'breakdown', build = a.state === 'build';
    // half way to the next beat the knees give: the bounce between two hits
    const dip = Math.sin(a.beatPhase * Math.PI) * 0.25;
    let p = quiet ? FOLD : build && a.buildup > 0.3 ? OPEN : this.pose;
    // in its close-up the skull keeps staring into the lens, whatever the body does
    if (this.cam === 'SKULL') p = { ...p, nod: 0, look: clamp(Math.atan2(this.camera.position.x, this.camera.position.z) - p.turn - p.twist, -1.3, 1.3) };
    rig.cage = ease(rig.cage, build ? clamp((a.buildup - 0.2) * 1.4) : this.cam === 'CAGE' ? 0.35 : 0, 0.3);
    rig.jaw = ease(rig.jaw, clamp(a.mid * 1.2 - 0.25 + a.drop), 0.05);
    rig.breath = ease(rig.breath, a.bass, 0.08);
    rig.spread = ease(rig.spread, a.high, 0.05);
    rig.update({ ...p, kneeL: p.kneeL + dip, kneeR: p.kneeR + dip, legL: [p.legL[0] + dip * 0.5, p.legL[1]], legR: [p.legR[0] + dip * 0.5, p.legR[1]] }, dt, quiet ? 14 : build ? 30 : 170);

    if (a.dropHit) this.vel = 9;
    // a spring holds the skeleton together: blown apart, it hangs, then snaps back
    this.vel += (-this.burst * 11 - this.vel * 2.6) * dt;
    this.burst += this.vel * dt;
    if (this.burst < 0) {
      this.burst = 0;
      this.vel = 0;
    }
    this.crowd = ease(this.crowd, a.state === 'drop' || this.cam === 'MACABRE' ? 1 : 0, 0.5);

    this.kick = Math.max(a.kick, this.kick * Math.exp(-dt / 0.18));
    if (a.kickHit) this.pulses[this.nextPulse++ % PULSES] = 0;
    for (let i = 0; i < PULSES; i++) this.pulses[i] += dt * 3.4;

    // the monitor sweeps round the stage, writing the kicks as heartbeats
    if (a.kickHit) this.sinceKick = 0;
    const from = Math.floor(this.ecgAt * ECG_N), before = this.sinceKick;
    this.ecgAt += dt / ECG_LAP;
    this.sinceKick += dt;
    const to = Math.floor(this.ecgAt * ECG_N);
    for (let i = from; i < to; i++) this.trace.setY(i % ECG_N, ECG_Y + ecg(lerp(before, this.sinceKick, (i - from) / (to - from))) * 1.1);
    this.trace.needsUpdate = true;
    this.ecgAt %= 1;

    this.remember();
    this.fill();
    this.place(aspect);

    const u = this.mats[0].uniforms;
    u.uFg.value.copy(fg);
    u.uAccent.value.copy(accent);
    u.uAccent2.value.copy(accent2);
    u.uBass.value = a.bass;
    u.uHigh.value = a.high;
    u.uKick.value = this.kick * (safe ? 0.6 : 1);
    u.uTime.value = this.time;
    u.uOpacity.value = opacity;
    u.uHead.value = this.ecgAt;
  }

  /** store this frame's bones: the ring of dancers replays them late, a canon without extra rigs */
  private remember() {
    this.headAt = (this.headAt + 1) % PAST;
    this.times[this.headAt] = this.time;
    const n = this.rig.bones.length, m = new THREE.Matrix4(), s = new THREE.Matrix4();
    this.rig.bones.forEach((b, i) => {
      m.copy(b.node.matrixWorld);
      if (b.kind === 'heart') m.multiply(s.makeScale(1 + this.kick * 0.35, 1 + this.kick * 0.28, 1 + this.kick * 0.35));
      m.toArray(this.past, (this.headAt * n + i) * 16);
    });
  }

  private frameAt(ago: number) {
    const want = this.time - ago;
    let i = this.headAt;
    for (let k = 0; k < PAST - 1; k++) {
      if (this.times[i] <= want) break;
      const j = (i - 1 + PAST) % PAST;
      if (this.times[j] < 0 || this.times[j] > this.times[i]) break;
      i = j;
    }
    return i;
  }

  private fill() {
    const n = this.rig.bones.length, m = new THREE.Matrix4(), place = new THREE.Matrix4(), spin = new THREE.Matrix4(), pos = new THREE.Vector3(), c = new THREE.Vector3();
    const show = this.crowd > 0.01 ? CROWD + 1 : 1;
    for (let d = 0; d < show; d++) {
      const an = ((d - 1) / CROWD) * Math.PI * 2 + this.time * 0.12, R = 3.6;
      if (d === 0) place.identity();
      else place.makeRotationY(an + Math.PI).setPosition(Math.sin(an) * R, 0, Math.cos(an) * R);
      const base = (d === 0 ? this.headAt : this.frameAt(d * LAG)) * n * 16;
      const burst = this.burst * (d === 0 ? 1 : 0.55), lit = d === 0 ? 1 : this.crowd * 0.6;
      for (const b of this.batches) {
        const info = b.mesh.geometry.getAttribute('aInfo') as THREE.InstancedBufferAttribute;
        b.ids.forEach((id, k) => {
          m.fromArray(this.past, base + id * 16);
          if (burst > 0.001) {
            pos.setFromMatrixPosition(m);
            c.set(0, 2.2, 0).sub(pos).multiplyScalar(-0.55).add(this.dir[id]).multiplyScalar(burst);
            const heart = b.ids.length === 1 && this.rig.bones[id].kind === 'heart'; // the heart stays and keeps beating
            if (!heart) {
              spin.makeRotationAxis(this.axis[id], burst * (2.5 + (id % 5)));
              m.setPosition(0, 0, 0).premultiply(spin).setPosition(pos.x + c.x, Math.max(0.05, pos.y + c.y), pos.z + c.z);
            }
          }
          m.premultiply(place);
          const at = d * b.ids.length + k;
          m.toArray(b.mesh.instanceMatrix.array, at * 16);
          (info.array as Float32Array)[at * 4 + 2] = lit;
        });
      }
    }
    for (const b of this.batches) {
      b.mesh.count = b.ids.length * show;
      b.mesh.instanceMatrix.needsUpdate = true;
      b.mesh.geometry.getAttribute('aInfo').needsUpdate = true;
    }
    this.scene.children[1].children.forEach((r, i) => ((r as THREE.InstancedMesh).count = this.batches[i].mesh.count));
  }

  private direct(a: AudioFeatures) {
    if (a.barHit) this.bars++;
    if (a.dropHit) this.setCam('MACABRE');
    else if (a.state === 'build') {
      if (a.buildup > 0.45 && this.cam !== 'CAGE') this.setCam('CAGE');
    } else if (a.state === 'breakdown') {
      if (this.cam !== 'FULL') this.setCam('FULL');
    } else if (this.bars >= 4 && this.camT > 5) this.setCam(CYCLE[(CYCLE.indexOf(this.cam) + 1) % CYCLE.length]);
  }

  private setCam(c: MarrowCam) {
    this.cam = c;
    this.camT = 0;
    this.bars = 0;
    this.side = -this.side;
  }

  private place(aspect: number) {
    const c = this.camera, t = this.camT, s = this.side, look = new THREE.Vector3(0, 1.75, 0);
    const heart = new THREE.Vector3().setFromMatrixPosition(this.rig.heart.matrixWorld), skull = new THREE.Vector3().setFromMatrixPosition(this.rig.head.matrixWorld);
    let fov = 40, roll = 0;
    if (this.cam === 'FULL') {
      const an = s * (0.7 - t * 0.12);
      c.position.set(Math.sin(an) * 6.9, 1.7 + t * 0.03, Math.cos(an) * 6.9);
      look.y = 1.85;
    } else if (this.cam === 'CAGE') {
      const an = s * (0.5 - t * 0.09), r = lerp(1.9, 0.85, 1 - Math.exp(-t * 0.35));
      c.position.set(heart.x + Math.sin(an) * r, heart.y + 0.05, heart.z + Math.cos(an) * r);
      look.copy(heart);
      fov = 55;
      roll = s * t * 0.02;
    } else if (this.cam === 'SKULL') {
      const an = s * (0.9 - t * 0.16);
      c.position.set(skull.x * 0.6 + Math.sin(an) * 1.7, 3.1, skull.z * 0.6 + Math.cos(an) * 1.7);
      look.lerpVectors(new THREE.Vector3(0, 3.0, 0), skull, 0.7);
      fov = 42;
    } else if (this.cam === 'FLOOR') {
      const an = s * (0.4 + t * 0.08);
      c.position.set(Math.sin(an) * 2.6, 0.18, Math.cos(an) * 2.6);
      look.set(0, 1.7, 0);
      fov = 74;
    } else {
      const an = s * (0.3 + t * 0.1), r = 10.4 - Math.min(t, 10) * 0.12;
      c.position.set(Math.sin(an) * r, 3.4 - Math.min(t, 10) * 0.17, Math.cos(an) * r);
      look.set(0, 1.6, 0);
      fov = 46;
    }
    c.fov = fov;
    c.aspect = aspect;
    c.updateProjectionMatrix();
    c.up.set(Math.sin(roll), Math.cos(roll), 0);
    c.lookAt(look);
    c.updateMatrixWorld();
    for (const [out, p] of [[this.screen.heart, heart], [this.screen.skull, skull]] as const) {
      out.copy(p).project(c);
      out.x = out.x * 0.5 + 0.5;
      out.y = out.y * 0.5 + 0.5;
    }
  }

  dispose() {
    for (const b of this.batches) {
      b.mesh.geometry.dispose();
      b.mesh.dispose();
    }
    for (const m of this.mats) m.dispose();
    for (const o of this.scene.children.slice(2)) (o as THREE.Mesh).geometry.dispose();
  }
}
