import * as THREE from 'three';
import { COMMON } from './shaders';

/** figure surface ids, read by the capsule shader */
export const FM = { SKIN: 0, CLOTH: 1, DENIM: 2, SHOE: 3, DECK: 4, METAL: 5, WHEEL: 6, VEST: 7, LENS: 8 } as const;

const VERT = /* glsl */ `
attribute vec3 aA, aB, aS; attribute vec4 aR, aC;
varying vec3 vW, vN, vNl; varying vec4 vC; varying float vD, vT;
void main(){
  vec3 ax = aB - aA; float len = length(ax);
  vec3 Y = len > 1e-5 ? ax / len : vec3(0.0, 1.0, 0.0);
  vec3 X = aS - Y * dot(aS, Y);
  X = dot(X, X) > 1e-8 ? normalize(X) : normalize(cross(Y, abs(Y.y) < 0.9 ? vec3(0.0, 1.0, 0.0) : vec3(1.0, 0.0, 0.0)));
  vec3 Z = cross(X, Y);
  float y = position.y, end = step(0.0, y);
  float r = mix(aR.x, aR.y, end);
  vec3 l = vec3(position.x * aR.z, y - sign(y) * 0.5, position.z * aR.w) * 2.0 * r;
  vec3 P = mix(aA, aB, end) + X * l.x + Y * l.y + Z * l.z;
  vNl = normalize(vec3(normal.x / aR.z, normal.y, normal.z / aR.w));
  vN = X * vNl.x + Y * vNl.y + Z * vNl.z;
  vT = end + (y - sign(y) * 0.5) * 2.0 * r / max(len, 1e-3);
  vC = aC; vW = P;
  vec4 mv = viewMatrix * vec4(P, 1.0); vD = -mv.z;
  gl_Position = projectionMatrix * mv;
}`;

const FRAG = /* glsl */ `
${COMMON}
varying vec3 vW, vN, vNl; varying vec4 vC; varying float vD, vT;
void main(){
  float m = floor(vC.w + 0.5);
  vec3 N = normalize(vN), V = normalize(cameraPosition - vW);
  vec3 alb = vC.rgb, emit = vec3(0.0);
  float gloss = 6.0;
  if (m == 0.0) gloss = 18.0;
  else if (m == 1.0) alb *= 0.8 + 0.35 * vnoise(vec2(vT * 60.0, atan(vNl.x, vNl.z) * 8.0)); // knit
  else if (m == 2.0) alb *= 0.85 + 0.25 * step(0.5, fract((vT + vNl.x * 0.1) * 90.0));      // denim twill
  else if (m == 4.0) {                                                                         // deck: grip tape on top, graphic below
    if (vNl.z > 0.2) { alb = uFg * 0.025 * (0.7 + 0.6 * hash12(floor(vW.xz * 400.0))); gloss = 0.0; }
    else gloss = 40.0;
  }
  else if (m == 5.0) gloss = 70.0;
  else if (m == 6.0) gloss = 30.0;
  else if (m == 7.0) {                                                                         // vest with reflective bands
    float band = step(abs(vT - 0.42), 0.05) + step(abs(vT - 0.72), 0.05);
    alb = mix(alb, uFg * 0.6, band); gloss = mix(6.0, 220.0, band);
    emit = uFg * band * max(dot(N, V), 0.0) * 0.08;
  }
  else if (m == 8.0) emit = uFg * 6.0;
  vec3 specC; vec3 Lc = light(vW, N, V, gloss, specC);
  float rim = pow(1.0 - max(dot(N, V), 0.0), 3.0);
  vec3 col = alb * (Lc + uFg * 0.04) + specC * 0.35 + emit + rim * (uFg * 0.07 + uLampCol * 0.08);
  gl_FragColor = vec4(fogged(col, vD, vW.y) * uOpacity, 1.0); // alpha 1 marks figure pixels for the stylize pass
}`;

/**
 * Rounded limbs, heads, shoes and board parts, all one instanced capsule. Each capsule runs from A to B, with its own
 * radius at each end and flattening across its two other axes; aS picks which way the X axis points.
 */
export class Capsules {
  readonly mesh: THREE.Mesh;
  private geo: THREE.InstancedBufferGeometry;
  private a: Float32Array;
  private b: Float32Array;
  private s: Float32Array;
  private r: Float32Array;
  private c: Float32Array;
  private n = 0;

  constructor(readonly cap: number, uniforms: Record<string, THREE.IUniform>) {
    const base = new THREE.CapsuleGeometry(0.5, 1, 4, 10);
    this.geo = new THREE.InstancedBufferGeometry();
    this.geo.index = base.index;
    for (const k of ['position', 'normal']) this.geo.setAttribute(k, base.getAttribute(k));
    const attr = (name: string, size: number) => {
      const arr = new Float32Array(cap * size);
      this.geo.setAttribute(name, new THREE.InstancedBufferAttribute(arr, size).setUsage(THREE.DynamicDrawUsage));
      return arr;
    };
    this.a = attr('aA', 3);
    this.b = attr('aB', 3);
    this.s = attr('aS', 3);
    this.r = attr('aR', 4);
    this.c = attr('aC', 4);
    this.mesh = new THREE.Mesh(this.geo, new THREE.ShaderMaterial({ vertexShader: VERT, fragmentShader: FRAG, uniforms }));
    this.mesh.frustumCulled = false;
  }

  get count() {
    return this.n;
  }

  begin() {
    this.n = 0;
  }

  add(a: THREE.Vector3, b: THREE.Vector3, rA: number, rB: number, side: THREE.Vector3, col: THREE.Color, mat: number, sx = 1, sz = 1) {
    if (this.n >= this.cap) return;
    const i = this.n++;
    this.a.set([a.x, a.y, a.z], i * 3);
    this.b.set([b.x, b.y, b.z], i * 3);
    this.s.set([side.x, side.y, side.z], i * 3);
    this.r.set([rA, rB, sx, sz], i * 4);
    this.c.set([col.r, col.g, col.b, mat], i * 4);
  }

  end() {
    this.geo.instanceCount = this.n;
    for (const k of ['aA', 'aB', 'aS', 'aR', 'aC']) (this.geo.getAttribute(k) as THREE.InstancedBufferAttribute).needsUpdate = true;
  }

  dispose() {
    this.geo.dispose();
    (this.mesh.material as THREE.Material).dispose();
  }
}
