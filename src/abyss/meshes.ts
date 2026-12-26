import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { ABYSS } from './swim';
import { KIND_HEIGHT, type buildReef } from './reef';
import { WATER, waterMaterial, type WaterUniforms } from './shaders';
import type { Schools } from './school';

/** period copies written into every instanceMatrix; k = 0 first so the layout's own copy is instance 0 */
export const COPIES = [0, -1, 1, 2];

const VERT = /* glsl */ `
${WATER}
attribute vec4 aInst; // hue, seed, phase, 0
uniform float uKind, uH;
varying vec3 vP, vN, vL;
varying vec2 vUv;
varying vec4 vInst;
void main(){
  mat4 m = modelMatrix * instanceMatrix;
  vec3 p = position;
  vL = position;
  vUv = uv;
  vInst = aInst;
  vN = normal;
  if (uKind > 3.5 && uKind < 4.5) { // rock: lumpy displacement
    p += normal * snoise(position * 1.3 + aInst.y * 0.001) * 0.28;
  }
  vec4 w = m * vec4(p, 1.0);
  if (uKind > 4.5) { // kelp: sway grows with height, leans downstream (-z) on bass
    float y01 = position.y;
    float hh = uH * length(instanceMatrix[1].xyz);
    w.x += sin(uTime * 1.4 + aInst.z + position.y * hh * 1.5) * 0.35 * y01 * y01;
    w.z += cos(uTime * 1.1 + aInst.z * 1.7 + position.y * hh) * 0.2 * y01 * y01 - 0.3 * uBass * y01 * y01 * min(hh, 3.0);
  }
  vN = normalize(mat3(m) * normal);
  vP = w.xyz;
  gl_Position = projectionMatrix * viewMatrix * w;
}
`;

const FRAG = /* glsl */ `
${WATER}
uniform float uKind, uH;
varying vec3 vP, vN, vL;
varying vec2 vUv;
varying vec4 vInst;
vec3 hsv(float h, float s, float v){
  vec3 k = clamp(abs(fract(h + vec3(0.0, 2.0 / 3.0, 1.0 / 3.0)) * 6.0 - 3.0) - 1.0, 0.0, 1.0);
  return v * mix(vec3(1.0), k, s);
}
void main(){
  vec3 N = normalize(vN);
  if (!gl_FrontFacing) N = -N;
  float h01 = clamp(vL.y / uH, 0.0, 1.0);
  vec3 albedo; float em = 0.0; vec3 emc = uAccent;
  if (uKind < 3.5) {
    if (uKind > 0.5 && uKind < 1.5) { // fan: perforated lattice
      vec2 g = fract(vUv * vec2(9.0, 11.0)) - 0.5;
      float hole = length(g) - (0.3 + 0.1 * hash21(floor(vUv * vec2(9.0, 11.0))));
      if (hole < 0.0 && vUv.y > 0.08) discard;
    }
    if (uKind > 1.5 && uKind < 2.5) { // brain: folds
      vec3 fold = snoiseVec3(vL * 7.0 + vInst.y);
      N = normalize(N + 0.45 * fold);
    }
    float hue = fract(0.93 + vInst.x * 0.32 + 0.5 * uWeird * sin(uTime * 0.2 + vInst.y));
    float lum = 0.3 + 0.12 * snoise(vL * 3.0 + vInst.y);
    albedo = hsv(hue, 0.5, lum);
    em = (0.2 + uBass) * smoothstep(0.8, 1.0, h01) * 0.3;
  } else if (uKind < 4.5) { // rock
    float n = snoise(vL * 2.2 + vInst.y * 0.001);
    N = normalize(N + 0.3 * snoiseVec3(vL * 3.5));
    albedo = vec3(0.2, 0.19, 0.18) * (0.7 + 0.3 * n) + vec3(0.02, 0.035, 0.02) * max(snoise(vL * 5.0), 0.0);
  } else { // kelp
    albedo = mix(vec3(0.07, 0.13, 0.05), vec3(0.2, 0.26, 0.08), h01) * (0.8 + 0.2 * hash21(vec2(vInst.z, 1.0)));
  }
  gl_FragColor = vec4(underwater(albedo, N, vP, em, emc), 1.0);
}
`;

const cyl = (r0: number, r1: number, len: number, open = false) => new THREE.CylinderGeometry(r1, r0, len, 7, 1, open).translate(0, len / 2, 0);

function branching() {
  const parts = [cyl(0.09, 0.04, 1.4)];
  for (let tier = 0; tier < 3; tier++) {
    for (let i = 0; i < 4; i++) {
      parts.push(cyl(0.05, 0.025, 0.45).rotateZ(0.6).rotateY(i * Math.PI * 0.5 + tier * 0.8).translate(0, 0.3 + tier * 0.33, 0));
    }
  }
  return mergeGeometries(parts)!;
}

function brain() {
  const g = new THREE.IcosahedronGeometry(1, 4).toNonIndexed();
  const p = g.attributes.position, keep: number[] = [];
  for (let i = 0; i < p.count; i += 3) {
    if (p.getY(i) + p.getY(i + 1) + p.getY(i + 2) >= 0) keep.push(i, i + 1, i + 2);
  }
  const out = new THREE.BufferGeometry();
  for (const name of ['position', 'normal', 'uv']) {
    const a = g.attributes[name], arr: number[] = [];
    for (const i of keep) for (let c = 0; c < a.itemSize; c++) arr.push(a.array[i * a.itemSize + c]);
    out.setAttribute(name, new THREE.Float32BufferAttribute(arr, a.itemSize));
  }
  return out.scale(1, KIND_HEIGHT[2], 1);
}

function tube() {
  const h = [1.1, 0.8, 0.95, 0.6, 0.75], at = [[0, 0], [0.22, 0.05], [-0.18, 0.15], [0.08, -0.22], [-0.1, -0.12]];
  return mergeGeometries(h.map((l, i) => cyl(0.12, 0.09, l, true).translate(at[i][0], 0, at[i][1])), false)!;
}

const GEO = [
  branching,
  () => new THREE.PlaneGeometry(1.3, 1.6).rotateX(-0.2).translate(0, 0.8, 0),
  brain,
  tube,
];

/** one instanced mesh per coral kind + kelp + rock = 6 draw calls; each writes its 4 period copies */
export function buildReefMeshes(reef: ReturnType<typeof buildReef>, water: WaterUniforms) {
  const o = new THREE.Object3D();
  const make = <T>(geo: THREE.BufferGeometry, kind: number, h: number, items: T[], place: (it: T, o: THREE.Object3D) => number[], side: THREE.Side = THREE.FrontSide) => {
    const n = items.length * COPIES.length;
    const mat = waterMaterial(water, VERT, FRAG, { uKind: { value: kind }, uH: { value: h } }, { side });
    const mesh = new THREE.InstancedMesh(geo, mat, n);
    const inst = new Float32Array(n * 4);
    items.forEach((it, i) => {
      o.position.set(0, 0, 0); o.rotation.set(0, 0, 0); o.scale.set(1, 1, 1);
      const a = place(it, o);
      COPIES.forEach((k, ki) => {
        const z = o.position.z;
        o.position.z = z + k * ABYSS.period;
        o.updateMatrix();
        mesh.setMatrixAt(i * COPIES.length + ki, o.matrix);
        o.position.z = z;
        inst.set(a, (i * COPIES.length + ki) * 4);
      });
    });
    geo.setAttribute('aInst', new THREE.InstancedBufferAttribute(inst, 4));
    mesh.instanceMatrix.needsUpdate = true;
    mesh.frustumCulled = false; // instances span 160 m
    return mesh;
  };
  const meshes: THREE.InstancedMesh[] = [0, 1, 2, 3].map((kind) =>
    make(GEO[kind](), kind, KIND_HEIGHT[kind], reef.corals.filter((c) => c.kind === kind), (c, ob) => {
      ob.position.set(c.x, c.y, c.z);
      ob.rotation.y = c.rot;
      ob.scale.setScalar(c.scale);
      return [c.hue, c.seed, 0, 0];
    }, kind === 1 ? THREE.DoubleSide : THREE.FrontSide));
  meshes.push(make(new THREE.IcosahedronGeometry(1, 3), 4, 1, reef.rocks, (r, ob) => {
    ob.position.set(r.x, r.y - r.r * 0.3, r.z);
    ob.scale.set(r.r, r.r * 0.75, r.r);
    return [0, r.seed, 0, 0];
  }));
  meshes.push(make(new THREE.PlaneGeometry(0.18, 1, 1, 16).translate(0, 0.5, 0), 5, 1, reef.kelp, (k, ob) => {
    ob.position.set(k.x, k.y, k.z);
    ob.rotation.y = k.phase;
    ob.scale.set(1, k.height, 1);
    return [0, 0, k.phase, 0];
  }, THREE.DoubleSide));

  return {
    meshes,
    /** no-op: time/bass/weird arrive through the shared water uniforms */
    update(_t: number, _bass: number, _weird: number) {},
    dispose() {
      for (const m of meshes) { m.geometry.dispose(); (m.material as THREE.Material).dispose(); m.dispose(); }
    },
  };
}

// ---- life: fish, marine snow, regulator bubbles ----

const LAMP = /* glsl */ `
vec3 lampAt(vec3 P, out float cone){
  vec3 Lv = uLampPos - P; float dl = length(Lv); Lv /= dl;
  cone = smoothstep(uLampCos, mix(uLampCos, 1.0, 0.35), dot(-Lv, uLampDir));
  return uLampPower * cone / (1.0 + dl * dl) * exp(-uSigma * uDensity * dl);
}`;

const FISH_VERT = /* glsl */ `
${WATER}
attribute vec2 aInst; // phase, school
varying vec3 vP, vN, vL;
varying vec2 vInst;
void main(){
  mat4 m = modelMatrix * instanceMatrix;
  vec3 p = position;
  // body wave travelling tail-ward, growing toward the tail
  p.x += sin(uTime * 9.0 + aInst.x - p.z * 4.0) * 0.22 * (1.0 - smoothstep(-1.9, 0.6, p.z));
  vL = position; vInst = aInst;
  vN = normalize(mat3(m) * normal);
  vec4 w = m * vec4(p, 1.0);
  vP = w.xyz;
  gl_Position = projectionMatrix * viewMatrix * w;
}
`;

const FISH_FRAG = /* glsl */ `
${WATER}
${LAMP}
varying vec3 vP, vN, vL;
varying vec2 vInst;
void main(){
  vec3 N = normalize(vN);
  if (!gl_FrontFacing) N = -N;
  float belly = 1.0 - smoothstep(-0.35, 0.1, vL.y); // 0 back .. 1 belly
  vec3 tint = vec3(0.9 + 0.1 * vInst.y, 1.0, 1.1 - 0.12 * vInst.y);
  vec3 albedo = mix(vec3(0.05, 0.06, 0.08), vec3(0.4, 0.4, 0.38), belly) * tint;
  vec2 ex = vec2(abs(vL.x) - 0.112, 0.0);
  float eye = 1.0 - smoothstep(0.03, 0.07, length(vec3(ex.x, vL.y - 0.15, vL.z - 0.85)));
  albedo *= 1.0 - 0.9 * eye;
  vec3 T = exp(-uSigma * uDensity * length(cameraPosition - vP));
  // faint sheen so schools read as silhouettes outside the lamp cone
  vec3 col = underwater(albedo, N, vP, 0.0, vec3(0.0)) + albedo * uWaterCol * (0.6 + 0.8 * N.y) * T;
  // tapetum: lamp light thrown straight back; water absorbs red, so lift it toward white
  float cone; vec3 lit = lampAt(vP, cone);
  vec3 Lv = normalize(uLampPos - vP);
  float g = pow(max(dot(N, Lv), 0.0), 30.0) * eye;
  col += mix(vec3(0.6), uAccent, 0.5) * lit * g * 0.6 * T;
  gl_FragColor = vec4(col, 1.0);
}
`;

function fishGeometry() {
  const body = new THREE.SphereGeometry(0.5, 12, 9).scale(0.35, 1, 2.4);
  const tail = new THREE.ConeGeometry(0.5, 0.9, 4).rotateX(-Math.PI / 2).scale(0.12, 1.4, 1).translate(0, 0, -1.45);
  return mergeGeometries([body, tail])!;
}

const _d = new THREE.Vector3(), _r = new THREE.Vector3(), _u = new THREE.Vector3(), _s = new THREE.Vector3();

/** all fish in one InstancedMesh: the school sim writes position + heading, the shader does the swimming */
export function buildFishMesh(water: WaterUniforms) {
  const N = 360;
  const geo = fishGeometry();
  const inst = new Float32Array(N * 2);
  for (let i = 0; i < N; i++) { inst[i * 2] = i * 1.7; inst[i * 2 + 1] = i % 3; }
  geo.setAttribute('aInst', new THREE.InstancedBufferAttribute(inst, 2));
  const mat = waterMaterial(water, FISH_VERT, FISH_FRAG, {}, { side: THREE.DoubleSide });
  const mesh = new THREE.InstancedMesh(geo, mat, N);
  mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
  mesh.frustumCulled = false;
  const m = new THREE.Matrix4();
  return {
    mesh,
    sync(s: Schools, _t: number) {
      mesh.count = s.active;
      for (let i = 0; i < s.active; i++) {
        const f = s.fish[i];
        _d.set(f.dx, f.dy, f.dz);
        // explicit basis keeps the belly down: right = up x d
        if (Math.abs(_d.y) > 0.99) _r.set(1, 0, 0); else _r.set(_d.z, 0, -_d.x).normalize();
        _u.crossVectors(_d, _r);
        m.makeBasis(_r, _u, _d).scale(_s.setScalar(f.size)).setPosition(f.x, f.y, f.z);
        m.toArray(mesh.instanceMatrix.array, i * 16);
      }
      mesh.instanceMatrix.needsUpdate = true;
    },
    dispose() { geo.dispose(); mat.dispose(); mesh.dispose(); },
  };
}

const SNOW_VERT = /* glsl */ `
${WATER}
${LAMP}
uniform float uHigh;
varying vec3 vC;
void main(){
  vec4 w = modelMatrix * vec4(position + 0.05 * vec3(sin(uTime * 0.7 + position.y * 3.0), 0.0, cos(uTime * 0.6 + position.x * 3.0)), 1.0);
  float dc = length(cameraPosition - w.xyz);
  float cone; vec3 lit = lampAt(w.xyz, cone);
  vec3 T = exp(-uSigma * uDensity * dc);
  vC = (uWaterCol * 0.3 + uFg * dot(lit, vec3(0.3333)) * 0.2 * (0.25 + uHigh)) * T;
  gl_PointSize = clamp(60.0 / dc, 1.5, 4.0);
  gl_Position = projectionMatrix * viewMatrix * w;
}
`;

const SNOW_FRAG = /* glsl */ `
varying vec3 vC;
void main(){
  float r = length(gl_PointCoord - 0.5);
  if (r > 0.5) discard;
  gl_FragColor = vec4(vC * (1.0 - r * 1.6), 1.0);
}
`;

const wrap12 = (x: number) => x - 12 * Math.floor(x / 12 + 0.5); // [-6, 6)

/** drifting particles that live in a 12 m cube following the camera */
export function buildSnow(water: WaterUniforms, count = 3000) {
  const base = new Float32Array(count * 3);
  for (let i = 0; i < base.length; i++) base[i] = Math.random() * 12;
  const pos = new Float32Array(count * 3);
  const geo = new THREE.BufferGeometry();
  const attr = new THREE.BufferAttribute(pos, 3).setUsage(THREE.DynamicDrawUsage);
  geo.setAttribute('position', attr);
  const hi = { value: 0 };
  const mat = waterMaterial(water, SNOW_VERT, SNOW_FRAG, { uHigh: hi }, { blending: THREE.AdditiveBlending, transparent: true, depthWrite: false });
  const points = new THREE.Points(geo, mat);
  points.frustumCulled = false;
  return {
    points,
    update(t: number, c: THREE.Vector3, high: number) {
      hi.value = high;
      for (let i = 0; i < count; i++) {
        const j = i * 3;
        pos[j] = c.x + wrap12(base[j] - c.x);
        pos[j + 1] = c.y + wrap12(base[j + 1] - 0.05 * t - c.y);
        pos[j + 2] = c.z + wrap12(base[j + 2] - c.z);
      }
      attr.needsUpdate = true;
    },
    dispose() { geo.dispose(); mat.dispose(); },
  };
}

const BUBBLE_LIFE = 10;

const BUB_VERT = /* glsl */ `
${WATER}
${LAMP}
attribute float aAge;
varying vec3 vC;
varying float vA;
void main(){
  vA = 1.0 - step(1.0, aAge);
  vec3 p = position + 0.08 * vec3(sin(uTime * 5.0 + position.y * 4.0), 0.0, cos(uTime * 4.3 + position.y * 3.0)) * min(aAge * 8.0, 1.0);
  vec4 w = modelMatrix * vec4(p, 1.0);
  float dc = length(cameraPosition - w.xyz);
  float cone; vec3 lit = lampAt(w.xyz, cone);
  vec3 T = exp(-uSigma * uDensity * dc);
  vC = (uWaterCol * 0.15 + lit * 0.12) * T;
  gl_PointSize = vA * clamp(70.0 / dc, 2.0, 14.0) * (0.6 + 0.8 * aAge);
  gl_Position = projectionMatrix * viewMatrix * w;
}
`;

const BUB_FRAG = /* glsl */ `
varying vec3 vC;
varying float vA;
void main(){
  vec2 q = gl_PointCoord - 0.5;
  float r = length(q);
  if (vA < 0.5 || r > 0.5) discard;
  float rim = smoothstep(0.25, 0.48, r) * (1.0 - smoothstep(0.48, 0.5, r));
  float spec = 1.0 - smoothstep(0.0, 0.12, length(q - vec2(-0.14, 0.14)));
  gl_FragColor = vec4(vC * (0.15 + rim * 1.2 + spec * 1.5), 1.0);
}
`;

/** ring buffer of point bubbles: CPU only rises them, the shader wobbles */
export function buildBubbles(water: WaterUniforms, count = 200) {
  const pos = new Float32Array(count * 3);
  const age = new Float32Array(count).fill(1);
  const geo = new THREE.BufferGeometry();
  const pa = new THREE.BufferAttribute(pos, 3).setUsage(THREE.DynamicDrawUsage);
  const aa = new THREE.BufferAttribute(age, 1).setUsage(THREE.DynamicDrawUsage);
  geo.setAttribute('position', pa);
  geo.setAttribute('aAge', aa);
  const mat = waterMaterial(water, BUB_VERT, BUB_FRAG, {}, { blending: THREE.AdditiveBlending, transparent: true, depthWrite: false });
  const points = new THREE.Points(geo, mat);
  points.frustumCulled = false;
  let head = 0;
  return {
    points,
    emit(at: THREE.Vector3, n: number) {
      for (let k = 0; k < n; k++) {
        const j = head * 3;
        pos[j] = at.x + (Math.random() - 0.5) * 0.12;
        pos[j + 1] = at.y + Math.random() * 0.1;
        pos[j + 2] = at.z + (Math.random() - 0.5) * 0.12;
        age[head] = 0;
        head = (head + 1) % count;
      }
      pa.needsUpdate = aa.needsUpdate = true;
    },
    update(dt: number) {
      for (let i = 0; i < count; i++) {
        if (age[i] >= 1) continue;
        age[i] += dt / BUBBLE_LIFE;
        pos[i * 3 + 1] += (0.9 + 0.3 * age[i]) * dt;
      }
      pa.needsUpdate = aa.needsUpdate = true;
    },
    dispose() { geo.dispose(); mat.dispose(); },
  };
}
