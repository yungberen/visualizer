import * as THREE from 'three';
import { COMMON } from './shaders';
import { HASH } from '../render/glsl';

/** add colour, keep the destination alpha (alpha marks figure pixels for the stylize pass) */
export const ADD: Partial<THREE.ShaderMaterialParameters> = {
  transparent: true,
  depthWrite: false,
  blending: THREE.CustomBlending,
  blendEquation: THREE.AddEquation,
  blendSrc: THREE.OneFactor,
  blendDst: THREE.OneFactor,
  blendSrcAlpha: THREE.ZeroFactor,
  blendDstAlpha: THREE.OneFactor,
};

/** Dust motes hanging in the air, wrapped around the camera; they light up under the lamps and in the flashlight beam. */
export function makeMotes(n: number, uniforms: Record<string, THREE.IUniform>) {
  const seed = new Float32Array(n * 3);
  for (let i = 0; i < seed.length; i++) seed[i] = Math.random();
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(seed, 3));
  const mat = new THREE.ShaderMaterial({
    ...ADD,
    uniforms,
    vertexShader: /* glsl */ `
${COMMON}
uniform vec3 uCam; uniform float uPx;
varying float vB;
void main(){
  vec3 S = vec3(70.0, 14.0, 70.0);
  vec3 P = position * S + vec3(0.35, -0.12, 0.22) * uTime + vec3(sin(uTime * 0.31 + position.y * 40.0), 0.0, cos(uTime * 0.27 + position.x * 40.0)) * 0.5;
  P.xz = uCam.xz + (fract((P.xz - uCam.xz) / S.xz + 0.5) - 0.5) * S.xz;
  P.y = fract(P.y / S.y) * S.y;
  float sp; float b = lamps(P, vec3(0.0, 1.0, 0.0), vec3(0.0, 1.0, 0.0), 0.0, sp);
  vec3 d = P - uSpotPos; float r = length(d);
  b += uSpotOn * smoothstep(0.95, 0.99, dot(d / max(r, 1e-3), uSpotDir)) * 8.0 / (1.0 + r * r * 0.04);
  vec4 mv = viewMatrix * vec4(P, 1.0);
  vB = b * (0.4 + 1.2 * fract(position.z * 91.7)) * (1.0 + uHigh * 0.8) * exp(-(-mv.z) * uFog);
  gl_Position = projectionMatrix * mv;
  gl_PointSize = clamp(uPx * 0.004 / max(-mv.z, 0.1), 1.0, 3.5);
}`,
    fragmentShader: /* glsl */ `
${COMMON}
varying float vB;
void main(){
  float a = smoothstep(0.5, 0.1, length(gl_PointCoord - 0.5));
  gl_FragColor = vec4((uLampCol * vB * 0.5 + uFg * 0.003) * a * uOpacity, 0.0);
}`,
  });
  const pts = new THREE.Points(geo, mat);
  pts.frustumCulled = false;
  return pts;
}

/** Flashlight beam: an open cone, brightest along its axis and near the lens. */
export function makeBeam(uniforms: Record<string, THREE.IUniform>) {
  const geo = new THREE.ConeGeometry(1, 1, 28, 1, true).translate(0, -0.5, 0).rotateX(-Math.PI / 2);
  const mat = new THREE.ShaderMaterial({
    ...ADD,
    side: THREE.DoubleSide,
    uniforms,
    vertexShader: /* glsl */ `
varying float vLen, vFace, vD; varying vec3 vW;
void main(){
  vLen = position.z;
  vec4 w = modelMatrix * vec4(position, 1.0); vW = w.xyz;
  vec3 N = normalize(mat3(modelMatrix) * normal);
  vFace = abs(dot(N, normalize(cameraPosition - w.xyz)));
  vec4 mv = viewMatrix * w; vD = -mv.z;
  gl_Position = projectionMatrix * mv;
}`,
    fragmentShader: /* glsl */ `
${COMMON}
varying float vLen, vFace, vD; varying vec3 vW;
void main(){
  float k = pow(1.0 - vLen, 1.6) * vFace * vFace * smoothstep(0.0, 0.08, vLen);
  float n = 0.75 + 0.5 * vnoise(vW.xz * 2.0 + vW.y * 1.3 + uTime * 0.4);
  gl_FragColor = vec4(fogged(uFg * k * n * 0.14 * uSpotOn, vD, vW.y) * uOpacity, 0.0);
}`,
  });
  const mesh = new THREE.Mesh(geo, mat);
  mesh.frustumCulled = false;
  return mesh;
}

/** CPU particle pool for bursts: obstacle pops, landings, drop sparks. */
export class Sparks {
  readonly points: THREE.Points;
  private pos: Float32Array;
  private vel: Float32Array;
  private life: Float32Array;
  private rate: Float32Array;
  private kind: Float32Array;
  private next = 0;

  constructor(readonly cap: number, uniforms: Record<string, THREE.IUniform>) {
    this.pos = new Float32Array(cap * 3);
    this.vel = new Float32Array(cap * 3);
    this.life = new Float32Array(cap);
    this.rate = new Float32Array(cap);
    this.kind = new Float32Array(cap);
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(this.pos, 3).setUsage(THREE.DynamicDrawUsage));
    geo.setAttribute('aLife', new THREE.BufferAttribute(this.life, 1).setUsage(THREE.DynamicDrawUsage));
    geo.setAttribute('aKind', new THREE.BufferAttribute(this.kind, 1).setUsage(THREE.DynamicDrawUsage));
    const mat = new THREE.ShaderMaterial({
      ...ADD,
      uniforms,
      vertexShader: /* glsl */ `
uniform float uPx, uFog;
attribute float aLife, aKind; varying float vLife, vKind, vF;
void main(){
  vLife = aLife; vKind = aKind;
  vec4 mv = viewMatrix * vec4(position, 1.0);
  vF = exp(-(-mv.z) * uFog);
  gl_Position = aLife > 0.0 ? projectionMatrix * mv : vec4(2.0, 2.0, 2.0, 1.0);
  float sz = aKind > 0.5 ? 0.02 : 0.22 * (1.6 - aLife);
  gl_PointSize = clamp(uPx * sz / max(-mv.z, 0.1), 1.0, 40.0);
}`,
      fragmentShader: /* glsl */ `
uniform vec3 uFg, uAccent, uLampCol; uniform float uOpacity;
varying float vLife, vKind, vF;
void main(){
  float d = length(gl_PointCoord - 0.5);
  vec3 c;
  if (vKind > 0.5) c = mix(uAccent, uFg, vLife * vLife) * 2.5 * vLife * smoothstep(0.5, 0.0, d);
  else c = uLampCol * 0.012 * vLife * exp(-d * d * 18.0);
  gl_FragColor = vec4(c * vF * uOpacity, 0.0);
}`,
    });
    this.points = new THREE.Points(geo, mat);
    this.points.frustumCulled = false;
  }

  /** kind 0: dust (slow, rises, fades), 1: spark (fast, falls) */
  emit(x: number, y: number, z: number, n: number, kind: 0 | 1, speed: number, up: number, life = 1) {
    for (let k = 0; k < n; k++) {
      const i = this.next;
      this.next = (this.next + 1) % this.cap;
      const a = Math.random() * Math.PI * 2, s = speed * (0.3 + Math.random() * 0.7);
      this.pos.set([x, y, z], i * 3);
      this.vel.set([Math.cos(a) * s, up * (0.4 + Math.random() * 0.8), Math.sin(a) * s], i * 3);
      this.life[i] = 1;
      this.rate[i] = 1 / (life * (0.5 + Math.random() * 0.8));
      this.kind[i] = kind;
    }
  }

  update(dt: number) {
    for (let i = 0; i < this.cap; i++) {
      if (this.life[i] <= 0) continue;
      const spark = this.kind[i] > 0.5;
      const drag = Math.exp(-dt * (spark ? 0.6 : 3));
      const j = i * 3;
      this.vel[j] *= drag;
      this.vel[j + 2] *= drag;
      this.vel[j + 1] = this.vel[j + 1] * drag + (spark ? -9.8 : 0.4) * dt;
      for (let c = 0; c < 3; c++) this.pos[j + c] += this.vel[j + c] * dt;
      if (spark && this.pos[j + 1] < 0.02) {
        // bounce off the asphalt
        this.pos[j + 1] = 0.02;
        this.vel[j + 1] *= -0.35;
      }
      this.life[i] = Math.max(0, this.life[i] - dt * this.rate[i]);
    }
    const g = this.points.geometry;
    for (const k of ['position', 'aLife', 'aKind']) g.getAttribute(k).needsUpdate = true;
  }

  get alive() {
    let n = 0;
    for (let i = 0; i < this.cap; i++) if (this.life[i] > 0) n++;
    return n;
  }
}

/**
 * Particle mosaic: the frame is redrawn as a grid of glowing dots, one per cell, sized by the light there; where depth or
 * light breaks (building edges, window frames, the figures' outlines) the cell draws a short stroke along the edge
 * instead. Then film grain. The figures (alpha 1) keep more of the clean image so they stay readable.
 */
export const STYLIZE_FRAG = /* glsl */ `
uniform sampler2D tScene, tDepth;
uniform vec2 uRes; uniform float uCell, uTime, uKick, uHigh, uOpacity, uNear, uFar, uMix, uGrain;
uniform vec3 uFg;
varying vec2 vUv;
${HASH}
float lin(vec2 uv){ float z = texture2D(tDepth, uv).x * 2.0 - 1.0; return 2.0 * uNear * uFar / (uFar + uNear - z * (uFar - uNear)); }
float lu(vec2 uv){ return luma(texture2D(tScene, uv).rgb); }
void main(){
  vec2 px = vUv * uRes;
  vec2 cell = floor(px / uCell);
  vec2 cc = (cell + 0.5) * uCell;
  vec2 cuv = cc / uRes, e = vec2(uCell * 0.5, 0.0) / uRes, f = vec2(0.0, uCell * 0.5) / uRes;
  vec3 c = (texture2D(tScene, cuv).rgb * 2.0 + texture2D(tScene, cuv + e * 0.5).rgb + texture2D(tScene, cuv - e * 0.5).rgb
          + texture2D(tScene, cuv + f * 0.5).rgb + texture2D(tScene, cuv - f * 0.5).rgb) / 6.0;
  float L = luma(c);
  float dC = lin(cuv);
  vec2 gD = vec2(lin(cuv + e) - lin(cuv - e), lin(cuv + f) - lin(cuv - f)) / max(dC, 0.3);
  vec2 gL = vec2(lu(cuv + e) - lu(cuv - e), lu(cuv + f) - lu(cuv - f)) / max(L, 0.03);
  vec2 g = gD * 2.0 + gL * 0.12;
  float edge = length(g);
  vec2 q = (px - cc) / uCell;
  vec2 j = (hash22(cell + floor(uTime * 12.0) * 0.37) - 0.5) * (0.08 + uHigh * 0.3);
  float aa = 1.2 / uCell;
  float cov = clamp(L * 5.0, 0.0, 1.0);
  vec3 mosaic;
  if (edge > 0.35 && dC < uFar * 0.95) {
    vec2 t = normalize(vec2(-g.y, g.x));
    vec2 o = q - j * 0.3;
    float along = dot(o, t), across = dot(o, vec2(-t.y, t.x));
    float ink = (1.0 - smoothstep(0.06, 0.06 + aa, abs(across))) * (1.0 - smoothstep(0.4, 0.4 + aa, abs(along)));
    mosaic = (c * 4.0 + uFg * 0.02 * (1.0 + uKick * 1.5)) * ink;
  } else if (L * 5.0 > 1.2) {
    // hot cells (lamps, signs, lit windows): a small four-point glint instead of a filled square
    vec2 o = abs(q - j * 0.5);
    float arm = (1.0 - smoothstep(0.07, 0.07 + aa, min(o.x, o.y))) * (1.0 - smoothstep(0.3, 0.48, max(o.x, o.y)));
    float core = 1.0 - smoothstep(0.16, 0.16 + aa, length(o));
    mosaic = c * max(arm, core) * 2.2;
  } else {
    float r = 0.56 * sqrt(cov) * (1.0 + uKick * 0.25);
    float ink = 1.0 - smoothstep(r - aa, r + aa, length(q - j));
    mosaic = c / max(cov, 0.04) * ink;
  }
  vec4 src = texture2D(tScene, vUv);
  float k = uMix * mix(1.0, 0.35, step(0.5, src.a));
  vec3 col = mix(src.rgb, mosaic, k);
  float n = hash21(px + fract(uTime * 7.13) * 917.0) - 0.5;
  float n2 = hash21(px * 1.37 + fract(uTime * 3.7) * 331.0) - 0.5;
  col += (vec3(n) + vec3(n2, -n2, n2) * 0.3) * uGrain * (0.012 + sqrt(luma(col)) * 0.22);
  gl_FragColor = vec4(max(col, 0.0) * uOpacity, 1.0);
}`;
