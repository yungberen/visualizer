import { HASH } from '../glsl';

/** light of a food commercial; when the lamps go down, the gas under the pan is what is left */
const STUDIO = /* glsl */ `
uniform vec3 uAccent, uAccent2, uEye, uWall, uSun; uniform float uDay, uHeat, uNight, uTime, uKick; uniform sampler2D tHeight;
#define L uSun
float top(vec2 p){ return texture2D(tHeight, p / 7.0 + 0.5).r; }
/** x: open sky, y: sun */
vec2 shade(vec3 p){
  float o = 0.0; for (int i = 0; i < 10; i++) { float a = float(i) * 2.4, r = 0.07 + 0.055 * float(i); float h = top(p.xz + vec2(cos(a), sin(a)) * r) - p.y; o += smoothstep(0.02, 0.35, h) * (1.0 - smoothstep(0.7, 1.2, h)); }
  float s = 0.0; for (int i = 1; i < 9; i++) { vec3 q = p + L * (0.05 * float(i) + 0.02); float h = top(q.xz) - q.y; s = max(s, smoothstep(0.0, 0.10, h) * (1.0 - smoothstep(0.35, 0.6, h))); }
  return vec2(1.0 - 0.085 * o, 1.0 - s);
}
vec3 wall(){ return uWall; }
/** what a shiny thing sees: two soft boxes and the coloured wall */
vec3 room(vec3 d){ vec3 c = wall() * mix(0.25, 0.7, smoothstep(-0.4, 0.6, d.y)); vec2 b = d.xz / max(d.y, 0.05); c += step(0.0, d.y) * vec3(2.6, 2.35, 2.0) * smoothstep(0.75, 0.55, abs(b.x - 0.55)) * smoothstep(0.5, 0.35, abs(b.y - 0.45)); c += vec3(1.1) * smoothstep(0.13, 0.05, abs(d.x + 0.75)) * smoothstep(0.75, 0.5, abs(d.y - 0.35)); return c * uDay + mix(vec3(0.02, 0.03, 0.07), uAccent2 * 0.25, 0.4) * (1.0 - uDay); }
vec3 fire(){ return vec3(1.0, 0.33, 0.05) * uHeat; }
`;
export const CORN_VERT = /* glsl */ `
attribute vec3 aBlown, aBlownN, iPos; attribute float aCrease; attribute vec4 iQuat; attribute vec2 iForm; uniform vec2 uSize; uniform float uSwell; varying vec3 vP, vN, vL; varying vec2 vPop;
vec3 turn(vec4 q, vec3 v){ return v + 2.0 * cross(q.xyz, cross(q.xyz, v) + q.w * v); }
void main(){
  float k = clamp(iForm.x, 0.0, 1.3), m = min(k, 1.0), r = mix(uSize.x * (1.0 + uSwell), uSize.y, k) * iForm.y;
  vec3 p = mix(position, aBlown, m); vL = p; vN = turn(iQuat, normalize(mix(normal, aBlownN, m))); vP = iPos + turn(iQuat, p) * r; vPop = vec2(m, aCrease); gl_Position = projectionMatrix * viewMatrix * vec4(vP, 1.0);
}`;
export const HEIGHT_FRAG = /* glsl */ `varying vec3 vP; void main(){ gl_FragColor = vec4(vP.y); }`;
export const CORN_FRAG = /* glsl */ `
varying vec3 vP, vN, vL; varying vec2 vPop; uniform vec3 uMoon;
${HASH}
${STUDIO}
void main(){
  vec3 n = normalize(vN), v = normalize(uEye - vP), l = L; vec2 s = shade(vP + n * 0.03); float m = smoothstep(0.15, 0.6, vPop.x), d = dot(n, l), f = pow(1.0 - max(dot(n, v), 0.0), 3.0);
  // kernel: amber with a light inside, pale at the tip
  vec3 amber = mix(vec3(1.0, 0.56, 0.05), vec3(1.0, 0.90, 0.66), smoothstep(-0.55, -1.0, vL.y)); amber *= 0.85 + 0.3 * smoothstep(-0.2, 0.7, vL.y);
  float in1 = pow(max(dot(-v, normalize(l + n * 0.4)), 0.0), 2.0); vec3 k = amber * (0.42 * s.x + 0.95 * max(d, 0.0) * s.y + 0.4 * in1 * s.x) * mix(vec3(1.0), wall() + 0.4, 0.25); vec3 h = normalize(l + v);
  vec3 kc = k * uDay + room(reflect(-v, n)) * (0.06 + 0.5 * f) * s.x + pow(max(dot(n, h), 0.0), 90.0) * 0.9 * s.y * uDay; kc += amber * fire() * (0.35 + 0.65 * max(-n.y, 0.0) + 0.5 * f) * (0.75 + 0.35 * uKick);
  // popped: cream, soft, yellow in the folds, a rest of the shell
  float shell = smoothstep(0.62, 0.42, length(vL)); vec3 cream = mix(vec3(1.0, 0.72, 0.24), vec3(1.0, 0.95, 0.80), smoothstep(0.0, 0.75, vPop.y)); cream = mix(cream, vec3(0.62, 0.27, 0.05), shell * 0.8); float fold = mix(0.62, 1.05, smoothstep(0.0, 0.5, vPop.y)), wrap = max((d + 0.45) / 1.45, 0.0);
  float grain = 0.96 + 0.08 * hash21(floor(vL.xy * 60.0) + floor(vL.z * 60.0)); vec3 pc = cream * grain * fold * ((mix(vec3(0.56, 0.50, 0.47), wall(), 0.10) * (0.65 + 0.35 * n.y) + 0.12) * s.x + vec3(0.82, 0.76, 0.68) * wrap * mix(0.25, 1.0, s.y)) * uDay; pc += pow(max(dot(n, h), 0.0), 24.0) * 0.10 * uDay * s.y + cream * fire() * 0.75 * (0.45 + 0.55 * max(-n.y, 0.0));
  // night: the butter moon lights the clouds
  vec3 t = uMoon - vP; float w = max((dot(n, normalize(t)) + 0.35) / 1.35, 0.0); pc += uNight * cream * fold * (vec3(0.42, 0.50, 0.98) * (0.60 + 0.40 * n.y) + vec3(1.0, 0.70, 0.28) * w * w * 44.0 / (8.0 + dot(t, t)) + mix(uAccent2, vec3(0.3, 0.4, 0.9), 0.5) * f * 0.35);
  kc += uNight * amber * vec3(0.10, 0.10, 0.18);
  gl_FragColor = vec4(mix(kc, pc, m), 1.0);
}`;

export const THING_VERT = /* glsl */ `varying vec3 vP, vN; void main(){ vec4 p = modelMatrix * vec4(position, 1.0); vP = p.xyz; vN = mat3(modelMatrix) * normal; gl_Position = projectionMatrix * viewMatrix * p; }`;
/** uMat 0 copper, 1 iron, 2 table, 3 butter */
export const THING_FRAG = /* glsl */ `
varying vec3 vP, vN; uniform int uMat; uniform sampler2D tBands;
${HASH}
${STUDIO}
float ring(float a){ return texture2D(tBands, vec2(abs(fract(a / 6.28318 + 0.25) * 2.0 - 1.0) * 0.98 + 0.01, 0.5)).r; }
void main(){
  float alpha = 1.0; vec3 n = normalize(vN), v = normalize(uEye - vP); if (dot(n, v) < 0.0) n = -n; vec2 s = shade(vP + n * 0.02); float d = max(dot(n, L), 0.0), r = length(vP.xz); vec3 c;
  if (uMat == 0) {
    bool inside = vP.y > -0.01 && dot(n.xz, vP.xz) <= 0.001 * r + 0.0;
    // hammered by hand
    vec2 q = n.y > 0.8 ? vP.xz * 5.0 : vec2(atan(vP.x, vP.z) * 11.0, vP.y * 5.0); vec2 g = floor(q), o = fract(q) - 0.5; vec2 j = (hash22(g) - 0.5) * 0.3; vec2 b = (o - j) * 0.22 * smoothstep(0.6, 0.3, length(o - j)); vec3 m = normalize(n + (n.y > 0.8 ? vec3(b.x, 0.0, b.y) : vec3(b.x * n.z, b.y, -b.x * n.x)));
    vec3 cu = mix(vec3(0.98, 0.50, 0.30), vec3(0.80, 0.30, 0.16), hash21(g) * 0.4), e = room(reflect(-v, m)); c = cu * (e * 0.8 + 0.16 * uDay + 0.45 * d * s.y * uDay) * mix(0.35, 1.0, s.x);
    if (inside) c += cu * fire() * (0.55 + 0.6 * uKick) * exp(-r * r * 0.22) * mix(0.4, 1.0, s.x) + pow(max(dot(m, normalize(L + v)), 0.0), 60.0) * 0.7 * s.y * uDay;
    else { float b1 = ring(atan(vP.x, vP.z)); c += (vec3(0.10, 0.30, 1.0) * 0.8 + vec3(0.9, 0.35, 0.1) * b1) * (0.25 + b1) * smoothstep(0.9, -0.1, vP.y) * (0.25 + 0.9 * max(-n.y, 0.0)) * (0.35 + uHeat) * (1.0 - uNight); }
    c += uNight * cu * vec3(0.10, 0.12, 0.22) * (0.5 + 0.5 * n.y);
  } else if (uMat == 1) {
    float b1 = ring(atan(vP.x, vP.z)); c = vec3(0.13, 0.12, 0.13) * (0.4 + d) * uDay + room(reflect(-v, n)) * 0.14 + vec3(0.08, 0.25, 1.0) * (0.10 + 0.7 * b1) * smoothstep(0.0, -0.3, vP.y) * exp(-pow(max(r - 1.2, 0.0), 2.0) * 1.5) * (1.0 - uNight);
  } else if (uMat == 2) {
    float fall = exp(-r * r * 0.012), under = smoothstep(1.2, 4.4, length(vP.xz + L.xz * 1.6)); c = wall() * (0.55 + 0.30 * fall) * uDay * mix(0.45, 1.0, under) + mix(vec3(0.012, 0.018, 0.05), wall() * 0.05, 0.4); c += (vec3(0.06, 0.18, 0.75) * (0.4 + uKick) + fire() * 0.3) * exp(-r * r * 0.20) * (1.0 - 0.75 * uDay) * (1.0 - uNight);
    // no edge between table and wall, as on a paper roll
    alpha = 1.0 - smoothstep(4.5, 13.0, r);
  } else {
    float e = pow(1.0 - max(dot(n, v), 0.0), 2.0); c = mix(vec3(1.0, 0.80, 0.34), vec3(1.0, 0.93, 0.66), 0.5 + 0.5 * n.y) * (0.80 + 0.25 * max(dot(n, normalize(vec3(0.4, 0.5, 0.8))), 0.0) + 0.12 * uKick) + vec3(1.0, 0.7, 0.25) * e * 0.35;
  }
  gl_FragColor = vec4(c, alpha);
}`;
export const BACK_FRAG = /* glsl */ `
varying vec2 vUv; uniform float uAspect, uTilt;
${HASH}
${STUDIO}
void main(){
  vec2 p = (vUv - 0.5) * vec2(uAspect, 1.0); vec3 c = wall() * mix(1.02, 0.50, smoothstep(0.0, 1.05, length(p - vec2(0.12, -0.05)))) * uDay + mix(mix(vec3(0.030, 0.038, 0.11), vec3(0.008, 0.012, 0.045), clamp(p.y + 0.5 + uTilt, 0.0, 1.0)), wall() * 0.05, 0.3) * (1.0 - uDay);
  // grains of salt for stars
  vec2 q = p * 26.0 + vec2(uTime * 0.05, 0.0), g = floor(q); float h = hash21(g); vec2 o = fract(q) - 0.5 - (hash22(g) - 0.5) * 0.7; c += uNight * step(0.72, h) * smoothstep(0.075, 0.03, max(abs(o.x), abs(o.y))) * vec3(0.8, 0.85, 1.0) * (0.35 + 0.65 * abs(sin(h * 90.0 + uTime * 1.3)));
  gl_FragColor = vec4(c, 1.0);
}`;
/** gas: one tongue for every place on the ring, as high as its band */
export const FLAME_VERT = /* glsl */ `
attribute float iAt; uniform sampler2D tBands; uniform float uTime, uGas; varying vec2 vQ; varying float vB;
void main(){
  float a = iAt * 6.28318, b = texture2D(tBands, vec2(abs(iAt * 2.0 - 1.0) * 0.98 + 0.01, 0.5)).r; vec3 c = vec3(cos(a), 0.0, sin(a)); vB = b; vQ = position.xy; float h = (0.20 + 0.85 * b) * uGas * (0.92 + 0.08 * sin(uTime * 23.0 + iAt * 91.0));
  vec3 p = c * (1.05 + 0.55 * position.y * position.y * (0.4 + b)) + vec3(0.0, -1.0 + position.y * h, 0.0); vec4 q = viewMatrix * vec4(p, 1.0); q.x += position.x * 0.085; gl_Position = projectionMatrix * q;
}`;
export const FLAME_FRAG = /* glsl */ `
varying vec2 vQ; varying float vB; uniform float uDay, uGas;
void main(){ float y = vQ.y, w = mix(0.9, 0.05, y * y), e = smoothstep(w, w * 0.35, abs(vQ.x)); vec3 c = mix(vec3(0.05, 0.25, 1.0), vec3(0.45, 0.35, 1.0), y); c = mix(c, vec3(1.0, 0.45, 0.10), smoothstep(0.55, 1.0, y) * vB); c += vec3(0.4, 0.8, 1.0) * smoothstep(0.35, 0.0, y) * smoothstep(0.5, 0.0, abs(vQ.x)); gl_FragColor = vec4(c * e * smoothstep(1.0, 0.7, y) * (1.1 - 0.35 * uDay) * min(1.0, uGas), 1.0); }`;
