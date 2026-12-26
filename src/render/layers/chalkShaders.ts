import { HASH } from '../glsl';

/** One piece of a stroke, widened on the screen. The hand is never still: points move with uSeed. */
export const STROKE_VERT = /* glsl */ `
attribute vec4 aA, aB; // xyz, width
attribute vec3 aC; // colour, how much it trembles, 1 = old drawing that the sponge takes
uniform float uSeed, uAspect, uPulse, uNear, uFar, uThick;
varying vec2 vL; varying vec3 vP; varying float vLen, vW, vFade; varying vec2 vC;
${HASH}
vec3 hand(vec3 p, float k){ return p + (hash33(floor(p * 40.0 + 0.5) * 0.37 + uSeed) - 0.5) * 0.075 * k; }
void main(){
  vec3 a = hand(aA.xyz, aC.y), b = hand(aB.xyz, aC.y);
  vec4 va = modelViewMatrix * vec4(a, 1.0), vb = modelViewMatrix * vec4(b, 1.0);
  gl_Position = vec4(2.0, 2.0, 2.0, 1.0);
  if (va.z > -uNear && vb.z > -uNear) return;
  // the part behind the eye goes away
  if (va.z > -uNear) { float t = (-uNear - va.z) / (vb.z - va.z); va = mix(va, vb, t); a = mix(a, b, t); }
  else if (vb.z > -uNear) { float t = (-uNear - vb.z) / (va.z - vb.z); vb = mix(vb, va, t); b = mix(b, a, t); }
  vec4 ca = projectionMatrix * va, cb = projectionMatrix * vb;
  vec2 k = vec2(uAspect, 1.0), sa = ca.xy / ca.w * k, sb = cb.xy / cb.w * k, d = sb - sa;
  float l = length(d), q = position.x * 0.5 + 0.5;
  d = l > 1e-5 ? d / l : vec2(1.0, 0.0);
  float w = clamp(aA.w * uPulse * projectionMatrix[1][1] / mix(ca.w, cb.w, q) , 0.0026, uThick);
  vec2 p = mix(sa, sb, q) + d * position.x * w * 1.3 + vec2(-d.y, d.x) * position.y * w * 1.3;
  vL = vec2(dot(p - sa, d), dot(p - sa, vec2(-d.y, d.x)));
  vLen = l; vW = w; vP = mix(a, b, q); vC = aC.xz;
  float z = -mix(va.z, vb.z, q);
  vFade = smoothstep(uFar, uFar * 0.35, z) * smoothstep(uNear, uNear * 3.0, z);
  gl_Position = vec4(p / k, 0.0, 1.0);
}`;
/** The chalk only touches the high points of the board. */
export const STROKE_FRAG = /* glsl */ `
varying vec2 vL; varying vec3 vP; varying float vLen, vW, vFade; varying vec2 vC;
uniform float uSeed, uCell, uWipe; uniform vec3 uInk[5];
${HASH}
float vn(vec2 p){ vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f); return mix(mix(hash21(i), hash21(i + vec2(1, 0)), f.x), mix(hash21(i + vec2(0, 1)), hash21(i + vec2(1, 1)), f.x), f.y); }
void main(){
  float d = length(vec2(vL.x - clamp(vL.x, 0.0, vLen), vL.y)) / vW;
  vec2 g = gl_FragCoord.xy / uCell;
  float rough = vn(g) * 0.6 + vn(g * 2.3 + 7.0) * 0.4, press = 0.75 + 0.35 * vn(g * 0.13 + uSeed);
  float a = smoothstep(rough - 0.14, rough + 0.14, (1.22 - d * d * 1.05) * press) * step(d, 1.25) * vFade;
  if (vC.y > 0.5 && uWipe >= 0.0) {
    // three rows, there and back, as in school
    float row = clamp(floor((4.5 - vP.y) / 3.0), 0.0, 2.0), x = (vP.x + 8.0) / 16.0;
    a *= step(uWipe * 3.0 - row, mod(row, 2.0) < 0.5 ? x : 1.0 - x);
  }
  if (a < 0.01) discard;
  gl_FragColor = vec4(uInk[int(vC.x + 0.5)] * a, a);
}`;
/** what was rubbed out never goes away completely */
export const DUST_FRAG = /* glsl */ `
varying vec2 vUv; uniform sampler2D tOld, tNew; uniform vec2 uPx; uniform float uKeep, uAdd, uGrow;
void main(){
  vec2 u = (vUv - 0.5) / uGrow + 0.5;
  vec4 o = texture2D(tOld, u) * 0.4 + (texture2D(tOld, u + uPx * vec2(1.6, 0.4)) + texture2D(tOld, u - uPx * vec2(1.6, 0.4)) + texture2D(tOld, u + uPx * vec2(-0.4, 1.2)) + texture2D(tOld, u - uPx * vec2(-0.4, 1.2))) * 0.15;
  gl_FragColor = max(o * uKeep - 0.0015, texture2D(tNew, vUv) * uAdd);
}`;
/** The wall, the frame, the board with its old smears, and the chalk on it. */
export const BOARD_FRAG = /* glsl */ `
varying vec2 vUv; uniform sampler2D tChalk, tDust; uniform vec3 uBoard, uEye, uSponge; uniform mat4 uRay; uniform float uIn, uWipe, uDry, uKick, uCell, uTime, uNight;
${HASH}
float vn(vec2 p){ vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f); return mix(mix(hash21(i), hash21(i + vec2(1, 0)), f.x), mix(hash21(i + vec2(0, 1)), hash21(i + vec2(1, 1)), f.x), f.y); }
float fbm(vec2 p){ return vn(p) * 0.5 + vn(p * 2.1 + 3.1) * 0.3 + vn(p * 4.3 + 9.2) * 0.2; }
float slab(vec2 p, vec2 b){ vec2 q = abs(p) - b; return length(max(q, 0.0)) + min(max(q.x, q.y), 0.0); }
void main(){
  vec4 h = uRay * vec4(vUv * 2.0 - 1.0, 1.0, 1.0);
  vec3 rd = normalize(h.xyz / h.w - uEye);
  vec2 p = uEye.xy + rd.xy * (-uEye.z / min(rd.z, -1e-3));
  if (uEye.z < 0.02) p = rd.xy / -min(rd.z, -0.2) * 6.0;
  float smear = fbm(vec2(p.x * 0.35 + p.y * 0.12, p.y * 1.3)) * 0.6 + fbm(p * vec2(0.9, 5.0) + 4.0) * 0.4, grain = vn(gl_FragCoord.xy / uCell);
  vec3 dust = vec3(0.93, 0.95, 0.9), c = uBoard * (0.86 + 0.22 * grain * 0.6) + dust * (smoothstep(0.42, 0.85, smear) * 0.055 + 0.012);
  // where the wet sponge has been
  if (uWipe >= 0.0) {
    float row = clamp(floor((4.5 - p.y) / 3.0), 0.0, 2.0), x = clamp((p.x + 8.0) / 16.0, 0.0, 1.0), at = (row + (mod(row, 2.0) < 0.5 ? x : 1.0 - x)) / 3.0, wet = step(at, uWipe) * (1.0 - uDry * (0.75 + 0.5 * fbm(p * 0.8)));
    c *= 1.0 - 0.42 * clamp(wet, 0.0, 1.0);
    c += dust * 0.03 * step(at, uWipe) * smoothstep(0.45, 0.8, vn(vec2(p.x * 0.3, p.y * 9.0)));
  }
  vec4 k = texture2D(tChalk, vUv), g = texture2D(tDust, vUv);
  c += g.rgb * 0.3 * (0.6 + 0.8 * grain);
  c = c * (1.0 - k.a * 0.9) + k.rgb;
  float edge = slab(p, vec2(8.0, 4.5));
  if (uEye.z > 0.02 && edge > 0.0) {
    // oak frame, tray with chalk, and the wall of the class
    float up = step(8.0, abs(p.x)), wood = fbm(up > 0.5 ? p.yx * vec2(0.8, 14.0) : p * vec2(0.8, 14.0));
    vec3 oak = mix(vec3(0.34, 0.17, 0.07), vec3(0.66, 0.4, 0.18), wood) * (0.72 + 0.5 * smoothstep(0.0, 0.12, edge) * smoothstep(0.5, 0.36, edge));
    vec3 wall = vec3(0.80, 0.74, 0.60) * (0.9 + 0.1 * fbm(p * 7.0)) * (0.55 + 0.45 * smoothstep(0.4, 1.6, slab(p + vec2(-0.12, 0.35), vec2(8.5, 5.0)) + 0.5));
    vec3 o = mix(oak, wall, step(0.5, edge));
    vec2 t = p - vec2(0.0, -5.12);
    if (slab(t, vec2(8.7, 0.16)) < 0.0) o = vec3(0.5, 0.29, 0.12) * (0.8 + 0.4 * wood) * (t.y > 0.08 ? 1.25 : 0.85);
    for (int i = 0; i < 5; i++) {
      float s = float(i); vec2 q = p - vec2(-4.6 + s * 1.15 + 0.3 * sin(s * 4.0), -4.88);
      float d = slab(q, vec2(0.34 - 0.05 * mod(s, 3.0), 0.03)) - 0.05;
      if (d < 0.0) o = (i == 0 ? vec3(0.95) : i == 1 ? vec3(1.0, 0.82, 0.35) : i == 2 ? vec3(1.0, 0.5, 0.6) : i == 3 ? vec3(0.45, 0.75, 1.0) : vec3(0.55, 0.85, 0.5)) * (0.75 + 3.0 * (q.y + 0.05));
    }
    c = mix(o, o * vec3(0.16, 0.2, 0.36), uNight);
  }
  if (uSponge.z > 0.5) {
    vec2 q = p - uSponge.xy, q2 = p - uSponge.xy - vec2(0.18, -0.22);
    c *= 1.0 - 0.35 * smoothstep(0.25, -0.1, slab(q2, vec2(0.8, 1.3)));
    float d = slab(q, vec2(0.7, 1.2)) - 0.16 - 0.05 * vn(q * 6.0);
    if (d < 0.0) { float hole = 0.7 * smoothstep(0.55, 0.85, vn(q * 7.0 + 3.0)) + 0.6 * smoothstep(0.66, 0.75, vn(q * 15.0)); c = mix(vec3(1.0, 0.76, 0.24), vec3(0.72, 0.42, 0.08), clamp(hole, 0.0, 1.0)) * (0.8 + 0.25 * smoothstep(0.0, -0.25, d)) * mix(1.0, 0.6, uNight); }
  }
  vec2 v = vUv - 0.5;
  c *= 1.0 - dot(v, v) * mix(0.45, 0.8, uIn);
  gl_FragColor = vec4(c, 1.0);
}`;
