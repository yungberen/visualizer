import * as THREE from 'three';
import { HASH, NOISE } from '../render/glsl';
import { ABYSS } from './swim';

export interface WaterUniforms {
  /** per-channel absorption, 1/m: red dies first */
  uSigma: THREE.IUniform<THREE.Vector3>;
  /** turbidity multiplier on uSigma (calm 1, build thicker, drop clears) */
  uDensity: THREE.IUniform<number>;
  uLampPos: THREE.IUniform<THREE.Vector3>;
  uLampDir: THREE.IUniform<THREE.Vector3>;
  uLampCos: THREE.IUniform<number>;
  /** lamp colour × intensity */
  uLampPower: THREE.IUniform<THREE.Vector3>;
  uCaustic: THREE.IUniform<number>;
  uTime: THREE.IUniform<number>;
  uWaterCol: THREE.IUniform<THREE.Vector3>;
  uWeird: THREE.IUniform<number>;
  uBass: THREE.IUniform<number>;
  uAccent: THREE.IUniform<THREE.Color>;
  /** palette foreground: marine snow */
  uFg: THREE.IUniform<THREE.Color>;
  uOpacity: THREE.IUniform<number>;
}

export function createWaterUniforms(): WaterUniforms {
  return {
    uSigma: { value: new THREE.Vector3(...ABYSS.sigma) },
    uDensity: { value: ABYSS.fogCalm },
    uLampPos: { value: new THREE.Vector3() },
    uLampDir: { value: new THREE.Vector3(0, 0, 1) },
    uLampCos: { value: Math.cos((ABYSS.lampDeg * Math.PI) / 180) },
    uLampPower: { value: new THREE.Vector3(16, 15.2, 13.6) },
    uCaustic: { value: 0.03 },
    uTime: { value: 0 },
    uWaterCol: { value: new THREE.Vector3(0.02, 0.09, 0.11) },
    uWeird: { value: 0 },
    uBass: { value: 0 },
    uAccent: { value: new THREE.Color(1, 0, 0) },
    uFg: { value: new THREE.Color(1, 1, 1) },
    uOpacity: { value: 1 },
  };
}

// ≥9 significant digits: toFixed(6) drifted the GLSL period to 40.00009
const f = (n: number) => n.toPrecision(10);
const K = (2 * Math.PI) / ABYSS.period;

/** GLSL twin of axisX / floorY in swim.ts: keep identical. */
export const FLOOR_Y = /* glsl */ `
float axisX(float z){ return ${f(ABYSS.swayX)} * sin(${f(K)} * z); }
float wallF(float x, float z){ return smoothstep(${f(ABYSS.halfWidth - 1.5)}, ${f(ABYSS.halfWidth + 1)}, abs(x - axisX(z))); }
float floorY(float x, float z){
  return 0.25 * sin(0.9 * x + 3.0 * ${f(K)} * z) * cos(0.6 * x - 2.0 * ${f(K)} * z) + 7.0 * wallF(x, z);
}
`;

/**
 * Shared underwater lighting. Declares every WaterUniforms uniform and already contains HASH and NOISE:
 * materials include WATER instead of those (and must not redeclare the uniforms).
 */
export const WATER = /* glsl */ `
uniform vec3 uSigma, uLampPos, uLampDir, uLampPower, uWaterCol, uAccent, uFg;
uniform float uDensity, uLampCos, uCaustic, uTime, uWeird, uBass, uOpacity;
${HASH}
${NOISE}
// light from a sun far above, focused by the surface: two sliding ridged-noise layers
float caustic(vec3 p){
  vec2 q = p.xz * 0.35;
  float a = 1.0 - abs(snoise(vec3(q, uTime * 0.25)));
  float b = 1.0 - abs(snoise(vec3(q * 1.7 + vec2(uTime * 0.07, -uTime * 0.05), uTime * 0.31 + 4.0)));
  return pow(a, 6.0) * 0.6 + pow(b, 8.0) * 0.4;
}
vec3 underwater(vec3 albedo, vec3 N, vec3 Pw, float emissive, vec3 emissiveCol){
  vec3 Lv = uLampPos - Pw; float dl = length(Lv); Lv /= dl;
  float cone = smoothstep(uLampCos, mix(uLampCos, 1.0, 0.35), dot(-Lv, uLampDir));
  vec3 lamp = uLampPower * cone * max(dot(N, Lv), 0.0) / (1.0 + dl * dl) * exp(-uSigma * uDensity * dl);
  vec3 amb = uWaterCol * (0.025 + 0.03 * (N.y * 0.5 + 0.5)) + caustic(Pw) * uCaustic * max(N.y, 0.0);
  float dc = length(cameraPosition - Pw);
  vec3 T = exp(-uSigma * uDensity * dc);
  return (albedo * (lamp + amb) + emissiveCol * emissive) * T + uWaterCol * (1.0 - T) * 0.06;
}
`;

/** ShaderMaterial on the shared water uniforms: the {value} objects are shared, so one update reaches every material. */
export function waterMaterial(
  water: WaterUniforms,
  vertex: string,
  fragment: string,
  own: Record<string, THREE.IUniform> = {},
  opts: Partial<THREE.ShaderMaterialParameters> = {},
) {
  return new THREE.ShaderMaterial({ vertexShader: vertex, fragmentShader: fragment, uniforms: { ...water, ...own }, ...opts });
}

export const FLOOR_VERT = /* glsl */ `
uniform float uTime, uWeird;
varying vec3 vP, vN;
${FLOOR_Y}
float h(float x, float z){ return floorY(x, z) + 0.4 * uWeird * sin(uTime + z * 0.3) * wallF(x, z); }
void main(){
  vec4 w = modelMatrix * vec4(position, 1.0);
  // the strip follows the canyon axis, so both walls are always inside it
  w.x += axisX(w.z);
  w.y = h(w.x, w.z);
  const float e = 0.12;
  vN = normalize(vec3(h(w.x - e, w.z) - h(w.x + e, w.z), 2.0 * e, h(w.x, w.z - e) - h(w.x, w.z + e)));
  vP = w.xyz;
  gl_Position = projectionMatrix * viewMatrix * w;
}
`;

export const FLOOR_FRAG = /* glsl */ `
${WATER}
${FLOOR_Y}
varying vec3 vP, vN;
void main(){
  float wall = wallF(vP.x, vP.z);
  float n1 = snoise(vP * 0.9), n2 = snoise(vP * 4.3 + 7.1);
  // rock gets a coarse lumpy bump, sand fine ripples across the current
  vec3 bump = snoiseVec3(vP * mix(3.0, 1.6, wall)) * mix(0.12, 0.35, wall);
  float rip = sin(vP.z * 7.0 + vP.x * 1.3 + n1 * 3.0);
  vec3 N = normalize(vN + bump + vec3(0.0, 0.0, rip * 0.06 * (1.0 - wall)));
  float steep = 1.0 - smoothstep(0.55, 0.85, vN.y);
  vec3 sand = vec3(0.42, 0.38, 0.31) * (0.85 + 0.15 * n2);
  vec3 rock = vec3(0.2, 0.19, 0.18) * (0.65 + 0.35 * n1) + vec3(0.03, 0.05, 0.03) * max(n2, 0.0);
  float pebble = step(0.93, hash21(floor(vP.xz * 9.0))) * (1.0 - wall);
  vec3 albedo = mix(sand, rock, clamp(max(wall * 1.3, steep) + pebble * 0.6, 0.0, 1.0));
  gl_FragColor = vec4(underwater(albedo, N, vP, 0.0, vec3(0.0)), 1.0);
}
`;

const BEAM_LEN = 11;

export const BEAM_VERT = /* glsl */ `
varying vec3 vP, vN;
varying float vAlong;
void main(){
  vAlong = -position.y / ${f(BEAM_LEN)};
  vec4 w = modelMatrix * vec4(position, 1.0);
  vP = w.xyz;
  vN = normalize(mat3(modelMatrix) * normal);
  gl_Position = projectionMatrix * viewMatrix * w;
}
`;

export const BEAM_FRAG = /* glsl */ `
${WATER}
varying vec3 vP, vN;
varying float vAlong;
void main(){
  vec3 V = normalize(cameraPosition - vP);
  // light scattered by suspended silt: soft edges, more silt scatters more, absorbed along the beam and on the way to the eye
  float edge = pow(abs(dot(normalize(vN), V)), 1.6);
  float fade = smoothstep(0.0, 0.06, vAlong) * (1.0 - vAlong) * (1.0 - vAlong);
  float dust = 0.55 + 0.45 * snoise(vP * 1.4 + vec3(uTime * 0.05, uTime * 0.12, -uTime * 0.03));
  vec3 along = exp(-uSigma * uDensity * vAlong * ${f(BEAM_LEN)});
  vec3 T = exp(-uSigma * uDensity * length(cameraPosition - vP));
  vec3 c = uLampPower * 0.005 * uDensity * edge * fade * dust * along * T;
  gl_FragColor = vec4(c, 1.0);
}
`;

/** volumetric headlamp cone, apex at the origin opening along local −y; orient with quaternion. Task 5 copies it for the ghost. */
export function makeBeam(water: WaterUniforms) {
  const r = BEAM_LEN * Math.tan((ABYSS.lampDeg * Math.PI) / 180);
  const g = new THREE.ConeGeometry(r, BEAM_LEN, 48, 16, true).translate(0, -BEAM_LEN / 2, 0);
  const m = waterMaterial(water, BEAM_VERT, BEAM_FRAG, {}, {
    blending: THREE.AdditiveBlending, transparent: true, depthWrite: false, side: THREE.DoubleSide,
  });
  const mesh = new THREE.Mesh(g, m);
  mesh.frustumCulled = false;
  return mesh;
}

/** final pass: lens refraction wobble, chromatic aberration, light shafts from the lamp, mask vignette, grain */
export const FX_FRAG = /* glsl */ `
uniform sampler2D tScene;
uniform float uTime, uWarp, uCA, uShaft, uGrain, uOpacity;
uniform vec2 uLampScreen;
varying vec2 vUv;
${HASH}
// camera exposure: the water model is in physical units (lit sand ~0.03), post's pow + ACES would crush that to black
const float EXPOSURE = 15.0;
void main(){
  vec2 uv = vUv + uWarp * 0.004 * sin(vUv.yx * 40.0 + uTime * vec2(1.3, 1.7));
  vec2 d = uv - 0.5;
  vec3 c = vec3(texture2D(tScene, uv + d * uCA).r, texture2D(tScene, uv).g, texture2D(tScene, uv - d * uCA).b) * EXPOSURE;
  vec2 st = (uLampScreen - uv) / 24.0;
  vec2 p = uv;
  float w = 1.0;
  vec3 acc = vec3(0.0);
  for (int i = 0; i < 24; i++){
    p += st;
    acc += max(texture2D(tScene, p).rgb * EXPOSURE - 0.6, 0.0) * w;
    w *= 0.93;
  }
  c += acc / 24.0 * uShaft;
  // soft shoulder: darks stay linear, the lamp pool right under the lens keeps its texture through bloom
  c = c / (1.0 + 0.45 * c);
  float vig = 1.0 - smoothstep(0.3, 0.95, length(d * vec2(1.0, 0.8)));
  c *= mix(0.18, 1.0, vig);
  c += (hash21(vUv * vec2(1733.0, 977.0) + fract(uTime * 7.0) * 91.0) - 0.5) * 0.03 * uGrain;
  gl_FragColor = vec4(max(c, 0.0), uOpacity);
}
`;
