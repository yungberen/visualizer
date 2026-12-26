import * as THREE from 'three';
import { ABYSS } from './swim';
import { WATER, waterMaterial, type WaterUniforms } from './shaders';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { clamp } from '../util/math';

const FIN_LEN = 0.55;
/** body trim: horizontal, head 8° up */
const PITCH = THREE.MathUtils.degToRad(-8);
/** lamp tilt on the head mount: with the trim the beam points ~13.5° below the swim line */
const LAMP_TILT = 0.377;

/** material kinds, per vertex in `aMat` */
const K = { suit: 0, strap: 1, tank: 2, chrome: 3, lampBody: 4, glass: 5, lens: 6, rubber: 7, blade: 8 } as const;
type Kind = keyof typeof K;
/** albedo, then (spec, shininess) per kind */
const ALBEDO: [number, number, number][] = [
  [0.034, 0.037, 0.043], [0.028, 0.03, 0.034], [0.3, 0.29, 0.26], [0.5, 0.5, 0.52], [0.08, 0.085, 0.09],
  [0.004, 0.006, 0.008], [0.6, 0.6, 0.6], [0.03, 0.034, 0.038], [0.04, 0.045, 0.05],
];
const SPEC: [number, number][] = [[0.4, 22], [0.12, 10], [1.0, 70], [1.2, 140], [1.2, 60], [3, 200], [0, 1], [0.35, 24], [0.35, 24]];
/** bones: body, then per side shoulder, elbow, wrist, then per side hip, knee, ankle */
const BONES = 13;
const ANKLE_L = 9;

const DIVER_VERT = /* glsl */ `
uniform mat4 uBones[${BONES}];
uniform vec2 uPhase;
uniform float uFlex;
attribute float aBone, aMat;
varying vec3 vP, vN, vO, vT;
varying vec2 vUv;
varying float vMat;
void main(){
  vec3 p = position, n = normal;
  if (aMat > ${K.blade - 0.5}) {
    // the blade bends more toward the tip, a wave travelling root to tip
    float ph = aBone < ${ANKLE_L + 0.5} ? uPhase.x : uPhase.y;
    float u = uv.y, s = sin(ph - u * 2.2), c = cos(ph - u * 2.2);
    p.y += uFlex * u * u * s;
    float dydz = -uFlex * (2.0 * u * s - 2.2 * u * u * c) / ${FIN_LEN.toFixed(2)};
    n = normalize(vec3(n.x, n.y, -n.y * dydz));
  }
  mat4 M = modelMatrix * uBones[int(aBone + 0.5)];
  vec4 w = M * vec4(p, 1.0);
  vP = w.xyz;
  vN = normalize(mat3(M) * n);
  vT = normalize(mat3(M) * vec3(0.0, 0.0, 1.0));
  vO = p;
  vUv = uv;
  vMat = aMat;
  gl_Position = projectionMatrix * viewMatrix * w;
}
`;

const DIVER_FRAG = /* glsl */ `
${WATER}
uniform vec3 uAlb[9];
uniform vec2 uSS[9];
varying vec3 vP, vN, vO, vT;
varying vec2 vUv;
varying float vMat;
void main(){
  int k = int(vMat + 0.5);
  vec3 N = normalize(vN);
  if (!gl_FrontFacing) N = -N;
  vec3 V = normalize(cameraPosition - vP);
  // the ghost swims whole periods ahead in the same pose: its own lamp is the main lamp shifted by those periods
  float lap = floor((vP.z - uLampPos.z) / ${ABYSS.period.toFixed(1)} + 0.5);
  vec3 lp = uLampPos + vec3(0.0, 0.0, lap * ${ABYSS.period.toFixed(1)});
  vec3 albedo = uAlb[k];
  if (k == ${K.suit}) {
    // neoprene: fine pitted rubber, slightly uneven dye
    N = normalize(N + snoiseVec3(vO * 60.0) * 0.03);
    albedo *= 0.92 + 0.08 * snoise(vO * 7.0);
  } else if (k == ${K.strap}) {
    N = normalize(N + snoiseVec3(vO * 30.0) * 0.04);
  } else if (k == ${K.blade}) {
    // stiff lighter side rails on a dark rubber blade
    albedo = mix(albedo, vec3(0.32, 0.34, 0.33), smoothstep(0.82, 0.9, abs(vUv.x - 0.5) * 2.0));
  }
  // silt lit by the beam scatters light back: a soft source just ahead of the lamp is the diver's main light
  vec3 F = lp + uLampDir * 1.0;
  vec3 Lf = F - vP; float df = length(Lf); Lf /= df;
  vec3 att = uLampPower * uDensity * 0.05 * exp(-uSigma * uDensity * df) / (1.0 + df * df);
  vec3 H = normalize(Lf + V);
  float sp = uSS[k].x, sh = uSS[k].y;
  float spec = pow(max(dot(N, H), 0.0), sh) * sp;
  if (k >= ${K.tank} && k <= ${K.lampBody}) {
    // brushed metal: the highlight is a band across the cylinder axis (Kajiya-Kay), plus the faint sky from above
    vec3 T = normalize(vT);
    float th = dot(T, H), ts = dot(T, normalize(vec3(0.0, 1.0, 0.0) + V));
    spec = pow(sqrt(max(1.0 - th * th, 0.0)), sh) * sp;
    spec += pow(sqrt(max(1.0 - ts * ts, 0.0)), sh * 0.5) * sp * 0.04 * max(N.y, 0.0);
  }
  vec3 c = att * (albedo * max(dot(N, Lf) * 0.6 + 0.4, 0.0) + spec);
  vec3 emit = vec3(0.0);
  if (k == ${K.glass}) {
    // tempered mask glass: dark, but mirrors the lit silt in front of it
    float fres = 0.04 + 0.96 * pow(1.0 - max(dot(N, V), 0.0), 5.0);
    float refl = pow(max(dot(reflect(-V, N), Lf), 0.0), 6.0);
    emit = uLampPower * 0.004 * fres * (0.25 + 0.75 * refl) * exp(-uSigma * uDensity * df);
    // faint glow of the far diver's own lamp on its glass: reads as a face at 40 m in clear water
    emit += vec3(0.3, 0.75, 1.0) * 0.006 * step(0.5, abs(lap));
  } else if (k == ${K.lens}) {
    emit = uLampPower * 0.02 * (0.3 + 0.7 * max(dot(N, V), 0.0));
  }
  vec3 Tc = exp(-uSigma * uDensity * length(cameraPosition - vP));
  gl_FragColor = vec4(underwater(albedo, N, vP, 0.0, vec3(0.0)) + (c + emit) * Tc, 1.0);
}
`;

/** y-axis primitive turned onto the swim axis (+z) */
const Z = <G extends THREE.BufferGeometry>(g: G) => g.rotateX(Math.PI / 2);

function lathe(pts: [number, number][], segs = 32, phiStart = 0, phiLength = Math.PI * 2) {
  const curve = new THREE.SplineCurve(pts.map(([r, y]) => new THREE.Vector2(r, y)));
  return Z(new THREE.LatheGeometry(curve.getPoints(48), segs, phiStart, phiLength));
}

function hose(pts: [number, number, number][], r = 0.011) {
  return new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts.map((p) => new THREE.Vector3(...p))), 32, r, 8);
}

/** blade lying in xz, root at z=0 growing to −z; uv.y runs root→tip for the bend */
function finBlade() {
  const g = new THREE.PlaneGeometry(1, 1, 6, 16);
  const p = g.attributes.position;
  for (let i = 0; i < p.count; i++) {
    const u = p.getY(i) + 0.5;
    const w = 0.085 + 0.14 * Math.pow(u, 0.7);
    const x = p.getX(i) * 2 * w;
    // shallow channel down the middle, the tip trimmed into a soft curve
    p.setXYZ(i, x, Math.abs(x) * 0.3, -u * FIN_LEN + 0.06 * (x / 0.225) ** 2 * u);
  }
  g.computeVertexNormals();
  return g;
}

// torso profile (radius, along-body), shoulders at the top
const TORSO: [number, number][] = [
  [0.0, 0.07], [0.07, 0.06], [0.15, 0.035], [0.2, 0.0], [0.205, -0.1], [0.185, -0.25], [0.155, -0.38],
  [0.165, -0.5], [0.155, -0.6], [0.09, -0.665], [0.0, -0.68],
];

/** shared GPU side: two merged meshes (closed parts, and thin double-sided ones) and their bone palette */
function makeRes(water: WaterUniforms) {
  const own = {
    uAlb: { value: ALBEDO.map((a) => new THREE.Vector3(...a)) },
    uSS: { value: SPEC.map(([a, b]) => new THREE.Vector2(a, b)) },
    uBones: { value: Array.from({ length: BONES }, () => new THREE.Matrix4()) },
    uPhase: { value: new THREE.Vector2() },
    uFlex: { value: 0 },
  };
  return {
    own,
    solidMat: waterMaterial(water, DIVER_VERT, DIVER_FRAG, own),
    thinMat: waterMaterial(water, DIVER_VERT, DIVER_FRAG, own, { side: THREE.DoubleSide }),
    solid: new THREE.BufferGeometry(),
    thin: new THREE.BufferGeometry(),
  };
}
type Res = ReturnType<typeof makeRes>;

interface Part { slot: THREE.Object3D; geo: THREE.BufferGeometry; kind: Kind; thin: boolean }

/** Procedural scuba diver in horizontal trim; x right, y up, +z forward, origin at the head. */
export class DiverRig {
  readonly mesh = new THREE.Group();
  readonly lampLocal = { pos: new THREE.Vector3(), dir: new THREE.Vector3() };
  readonly maskLocal = new THREE.Vector3();

  private res: Res;
  private owner: boolean;
  private body = new THREE.Group();
  /** parent-first; arms[i*3 + 0..2] = shoulder, elbow, wrist; legs likewise hip, knee, ankle */
  private bones: THREE.Object3D[] = [this.body];
  private parent: number[] = [-1];
  private arms: THREE.Object3D[] = [];
  private legs: THREE.Object3D[] = [];
  private phase = 0;
  private lastT = NaN;

  constructor(water: WaterUniforms, shared?: DiverRig) {
    this.owner = !shared;
    this.res = shared ? shared.res : makeRes(water);
    const b = this.body;
    b.rotation.x = PITCH;
    this.mesh.add(b);
    const bone = (parentIdx: number, x: number, y: number, z: number, list: THREE.Object3D[]) => {
      const o = new THREE.Group();
      o.position.set(x, y, z);
      this.bones[parentIdx].add(o);
      this.parent.push(parentIdx);
      list.push(o);
      return this.bones.push(o) - 1;
    };
    for (const side of [-1, 1]) {
      const sh = bone(0, 0.19 * side, -0.01, -0.03, this.arms);
      bone(bone(sh, 0, 0, 0.27, this.arms), 0, 0, 0.25, this.arms);
    }
    for (const side of [-1, 1]) {
      const hip = bone(0, 0.09 * side, -0.01, -0.62, this.legs);
      this.bones[hip].rotation.y = -0.06 * side;
      const ankle = bone(bone(hip, 0, 0, -0.42, this.legs), 0, 0, -0.38, this.legs);
      this.bones[ankle].name = side < 0 ? 'finL' : 'finR';
    }

    const solid = new THREE.Mesh(this.res.solid, this.res.solidMat);
    const thin = new THREE.Mesh(this.res.thin, this.res.thinMat);
    this.mesh.add(solid, thin);
    this.update(0, 0, 0);
    if (shared) {
      this.lampLocal.pos.copy(shared.lampLocal.pos);
      this.lampLocal.dir.copy(shared.lampLocal.dir);
      this.maskLocal.copy(shared.maskLocal);
    } else this.build();
    this.lastT = NaN;
  }

  /** model every part on its bone, then bake them into the two merged geometries */
  private build() {
    const parts: Part[] = [];
    const add = (parent: THREE.Object3D, geo: THREE.BufferGeometry, kind: Kind, x = 0, y = 0, z = 0, thin = false) => {
      const slot = new THREE.Object3D();
      slot.position.set(x, y, z);
      parent.add(slot);
      parts.push({ slot, geo, kind, thin });
      return slot;
    };
    const b = this.body;
    const torso = lathe(TORSO).scale(1.05, 0.7, 1);
    add(b, torso, 'suit');
    // inflatable jacket: wraps back and sides, open at the chest
    add(b, lathe(TORSO.slice(1, 7).map(([r, y]) => [r * 1.12, y] as [number, number]), 32, Math.PI - 1.9, 3.8).scale(1.05, 0.72, 1), 'strap', 0, 0, 0, true);
    add(b, Z(new THREE.CapsuleGeometry(0.065, 0.06, 4, 16)), 'suit', 0, 0.03, 0.06).rotation.x = -0.4;
    add(b, new THREE.TorusGeometry(0.21, 0.022, 6, 40).scale(1.05, 0.72, 1), 'strap', 0, 0, -0.13);
    add(b, new THREE.TorusGeometry(0.168, 0.02, 6, 40).scale(1.05, 0.72, 1), 'strap', 0, 0, -0.5);
    for (const x of [-0.12, 0.12]) add(b, new THREE.BoxGeometry(0.07, 0.04, 0.05), 'strap', x, -0.07, -0.5).rotation.z = x > 0 ? 0.5 : -0.5;
    for (const x of [-0.13, 0.13]) add(b, new THREE.TorusGeometry(0.11, 0.017, 6, 24, Math.PI).rotateY(Math.PI / 2), 'strap', x, 0.03, -0.05);

    // tank on the back, valve and first stage just behind the head
    add(b, Z(new THREE.CapsuleGeometry(0.085, 0.5, 8, 28)), 'tank', 0, 0.215, -0.25);
    for (const z of [-0.14, -0.36]) add(b, new THREE.TorusGeometry(0.089, 0.012, 6, 32), 'strap', 0, 0.215, z);
    add(b, Z(new THREE.CylinderGeometry(0.022, 0.026, 0.07, 12)), 'chrome', 0, 0.215, 0.105);
    add(b, new THREE.CylinderGeometry(0.026, 0.026, 0.09, 14).rotateZ(Math.PI / 2), 'chrome', 0, 0.215, 0.13);
    add(b, hose([[0.05, 0.2, 0.13], [0.16, 0.14, 0.12], [0.14, 0.0, 0.18], [0.04, -0.03, 0.235]]), 'strap');
    add(b, hose([[-0.05, 0.2, 0.12], [-0.17, 0.15, 0.04], [-0.22, 0.03, -0.05], [-0.2, -0.07, -0.13]]), 'strap');
    add(b, hose([[0.05, 0.2, 0.11], [0.2, 0.16, -0.02], [0.24, 0.02, -0.22], [0.2, -0.1, -0.42]]), 'strap');
    add(b, Z(new THREE.CapsuleGeometry(0.035, 0.08, 4, 12)), 'lampBody', 0.2, -0.12, -0.46);

    // hooded head with mask, regulator and the lamp on top
    const head = new THREE.Group();
    head.position.set(0, 0.06, 0.12);
    b.add(head);
    const strap = new THREE.TorusGeometry(0.118, 0.011, 6, 40);
    add(head, new THREE.SphereGeometry(0.125, 32, 24).scale(0.88, 1, 1.0), 'suit');
    add(head, strap, 'strap', 0, 0.005, 0);
    add(head, strap, 'strap', 0, 0.02, -0.005).rotation.x = Math.PI / 2 - 0.3;
    add(head, Z(new THREE.CylinderGeometry(0.056, 0.064, 0.022, 32)).scale(1.45, 0.8, 1), 'strap', 0, 0.015, 0.115);
    const glass = add(head, new THREE.CircleGeometry(0.05, 32).scale(1.45, 0.8, 1), 'glass', 0, 0.015, 0.125);
    add(head, Z(new THREE.CylinderGeometry(0.032, 0.03, 0.045, 20)), 'strap', 0, -0.08, 0.115);
    add(head, new THREE.CircleGeometry(0.022, 16), 'chrome', 0, -0.08, 0.139);
    const lamp = new THREE.Group();
    lamp.position.set(0, 0.13, 0.0);
    lamp.rotation.x = LAMP_TILT;
    head.add(lamp);
    add(lamp, Z(new THREE.CylinderGeometry(0.028, 0.033, 0.13, 20)), 'lampBody');
    const lens = add(lamp, new THREE.CircleGeometry(0.026, 20), 'lens', 0, 0, 0.066);

    const upperArm = Z(new THREE.CapsuleGeometry(0.052, 0.22, 4, 14)).translate(0, 0, 0.13);
    const foreArm = Z(new THREE.CapsuleGeometry(0.045, 0.2, 4, 14)).translate(0, 0, 0.12);
    const hand = Z(new THREE.CapsuleGeometry(0.04, 0.07, 4, 10)).scale(1.15, 0.6, 1).translate(0, 0, 0.06);
    const thigh = Z(new THREE.CapsuleGeometry(0.076, 0.3, 4, 16)).translate(0, 0, -0.2);
    const shin = Z(new THREE.CapsuleGeometry(0.06, 0.3, 4, 16)).translate(0, 0, -0.19);
    const foot = Z(new THREE.CapsuleGeometry(0.05, 0.14, 4, 12)).scale(1.25, 0.75, 1).translate(0, -0.01, -0.09);
    const blade = finBlade().translate(0, 0, -0.12);
    for (let i = 0; i < 6; i += 3) {
      add(this.arms[i], upperArm, 'suit');
      add(this.arms[i + 1], foreArm, 'suit');
      add(this.arms[i + 2], hand, 'suit');
      add(this.legs[i], thigh, 'suit');
      add(this.legs[i + 1], shin, 'suit');
      add(this.legs[i + 2], foot, 'rubber');
      add(this.legs[i + 2], blade, 'blade', 0, 0, 0, true);
    }

    this.mesh.updateMatrixWorld(true);
    lens.getWorldPosition(this.lampLocal.pos);
    lens.getWorldDirection(this.lampLocal.dir);
    glass.getWorldPosition(this.maskLocal);

    const solid: THREE.BufferGeometry[] = [], thin: THREE.BufferGeometry[] = [];
    const rel = new THREE.Matrix4();
    const sources = new Set<THREE.BufferGeometry>();
    for (const p of parts) {
      // slot transform relative to its bone; the vertex shader applies the bone
      rel.identity();
      let o: THREE.Object3D = p.slot, bi = -1;
      while ((bi = this.bones.indexOf(o)) < 0) {
        o.updateMatrix();
        rel.premultiply(o.matrix);
        o = o.parent!;
      }
      p.slot.removeFromParent();
      const g = p.geo.clone().applyMatrix4(rel);
      const n = g.attributes.position.count;
      g.setAttribute('aBone', new THREE.Float32BufferAttribute(new Float32Array(n).fill(bi), 1));
      g.setAttribute('aMat', new THREE.Float32BufferAttribute(new Float32Array(n).fill(K[p.kind]), 1));
      (p.thin ? thin : solid).push(g);
      sources.add(p.geo);
    }
    head.removeFromParent();
    const merge = (dst: THREE.BufferGeometry, src: THREE.BufferGeometry[]) => {
      const m = mergeGeometries(src)!;
      for (const k of Object.keys(m.attributes)) dst.setAttribute(k, m.attributes[k]);
      dst.setIndex(m.index);
      // vertices sit in bone space and move on the GPU: bound the whole swimming diver instead
      dst.boundingSphere = new THREE.Sphere(new THREE.Vector3(0, 0, -0.9), 1.7);
      for (const g of src) g.dispose();
    };
    merge(this.res.solid, solid);
    merge(this.res.thin, thin);
    for (const g of sources) g.dispose();
  }

  /** flutter kick at 1.1 Hz × effort, kick punches it up; arms scull slowly */
  update(t: number, effort: number, kick: number) {
    const dt = Number.isNaN(this.lastT) ? 0 : clamp(t - this.lastT, 0, 0.1);
    this.lastT = t;
    this.phase += 2 * Math.PI * 1.1 * effort * dt;
    const ph = this.phase;
    const A = (0.08 + 0.17 * clamp(effort, 0, 1.4)) * (1 + 0.35 * clamp(kick));
    const L = this.legs, R = this.arms;
    for (let i = 0; i < 2; i++) {
      const p = ph + i * Math.PI, side = i ? 1 : -1, s = Math.sin(t * 0.9 + i * 0.6);
      L[i * 3].rotation.x = 0.1 + A * Math.sin(p);
      L[i * 3 + 1].rotation.x = 0.25 + 0.5 * A * (0.5 + 0.5 * Math.sin(p - 1.2));
      L[i * 3 + 2].rotation.x = -0.1 + 0.7 * A * Math.sin(p - 1.6);
      R[i * 3].rotation.set(2.45 + 0.08 * s, 0.3 * side + 0.06 * s * side, 0);
      R[i * 3 + 1].rotation.set(-2.3, -1.1 * side, 0);
      R[i * 3 + 2].rotation.set(0.2, -0.3 * side, 0);
    }
    // the kick rocks the body a little around its axis
    this.body.rotation.z = 0.025 * Math.sin(ph);

    // bone palette and fin bend are shared with the ghost: valid because both rigs are updated with the same t, effort, kick
    const u = this.res.own;
    u.uPhase.value.set(ph - 2.2, ph + Math.PI - 2.2);
    u.uFlex.value = 0.5 * A;
    const M = u.uBones.value;
    for (let i = 0; i < BONES; i++) {
      const bo = this.bones[i];
      bo.updateMatrix();
      if (this.parent[i] < 0) M[i].copy(bo.matrix);
      else M[i].multiplyMatrices(M[this.parent[i]], bo.matrix);
    }
  }

  dispose() {
    if (!this.owner) return;
    const r = this.res;
    r.solid.dispose();
    r.thin.dispose();
    r.solidMat.dispose();
    r.thinMat.dispose();
  }
}
