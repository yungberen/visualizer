import { HASH } from '../glsl';
import { INKS, MAX_STROKES } from '../../ebru/bath';

const NOISE = /* glsl */ `
float vn(vec2 p){ vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f); return mix(mix(hash21(i), hash21(i + vec2(1.0, 0.0)), f.x), mix(hash21(i + vec2(0.0, 1.0)), hash21(i + 1.0), f.x), f.y); }`;
/**
 * Where was this ink before the strokes? Every stroke is undone, the newest first, until the point
 * lies inside a drop. That keeps all lines sharp at any size. The bath is 4 x 4 and mirrors at its edges.
 */
const MARBLE = /* glsl */ `
uniform vec4 uA[${MAX_STROKES}], uB[${MAX_STROKES}]; uniform int uCount; uniform sampler2D tBase; uniform vec3 uInk[${INKS}]; uniform vec4 uSway;
vec2 fold(vec2 p){ return abs(mod(p + 2.0, 8.0) - 4.0) - 2.0; }
vec3 marble(vec2 p, float px){
  p = fold(p); vec3 sum = vec3(0.0); float rest = 1.0;
  for (int i = uCount - 1; i >= 0; i--) {
    vec4 a = uA[i], b = uB[i]; vec2 d = p - a.yz; float k = a.x;
    if (k < 0.5) { float r = a.w, l = length(d), in1 = clamp((r - l) / px + 0.5, 0.0, 1.0); if (in1 > 0.0) { sum += rest * in1 * uInk[int(b.w + 0.5)]; rest *= 1.0 - in1; if (rest < 0.01) return sum; } l = max(l, r * 1.0005 + 1e-5); p = a.yz + normalize(d + 1e-6) * sqrt(max(l * l - r * r, 0.0)); }
    else if (k < 1.5) { float s = dot(d, vec2(-b.y, b.x)); s = abs(mod(s + 0.5 * a.w, a.w) - 0.5 * a.w); p -= b.xy * b.z * exp(-s / b.w); }
    else if (k < 2.5) { float l = length(d), w = b.z * exp(-l * l / (a.w * a.w)), c = cos(w), s = sin(w); p = a.yz + vec2(c * d.x + s * d.y, c * d.y - s * d.x); }
    else { float s = dot(d, vec2(-b.y, b.x)) / b.w, t = dot(d, b.xy) / a.w; p -= b.xy * b.z * exp(-s * s - t * t); }
  }
  return sum + rest * texture2D(tBase, (p + 2.0) * 0.25).rgb;
}
/** the bath is never quite still */
vec2 sway(vec2 p){ return p + uSway.x * vec2(sin(p.y * 5.0 + uSway.z), sin(p.x * 4.0 + uSway.z * 0.8)) + uSway.y * vec2(sin(p.y * 17.0 - uSway.z * 3.0), cos(p.x * 15.0 + uSway.z * 2.6)); }`;

export const BAKE_FRAG = /* glsl */ `varying vec2 vUv; ${MARBLE} void main(){ gl_FragColor = vec4(marble(vUv * 4.0 - 2.0, 0.0022), 1.0); }`;
/** the living picture for everything that is made of paper: petals, sky */
export const LIVE_FRAG = /* glsl */ `varying vec2 vUv; ${MARBLE} void main(){ gl_FragColor = vec4(marble(sway(vUv * 4.0 - 2.0), 0.005), 1.0); }`;

const LIGHT = /* glsl */ `
uniform vec3 uEye, uPaper, uAccent; uniform float uNight, uTime, uFlood; uniform sampler2D tLive;
/** a room with one tall window; later the sky is marbled too */
vec3 room(vec3 r){
  vec2 q = r.xy / max(-r.z + 0.35, 0.05); vec2 w = abs(q - vec2(-0.35, 1.15)) - vec2(0.55, 0.75); float pane = smoothstep(0.04, -0.04, max(w.x, w.y)) * smoothstep(0.0, 0.03, abs(q.x + 0.35) - 0.015) * smoothstep(0.0, 0.03, abs(q.y - 1.15) - 0.015) * step(r.z, 0.3);
  vec3 day = uPaper * mix(0.55, 0.9, r.y) + pane * vec3(3.4, 3.2, 2.9) * (1.0 - uFlood); vec3 sky = mix(uPaper, texture2D(tLive, r.xz / (r.y + 0.55) * 0.22 + 0.5).rgb, 0.55 * smoothstep(0.0, 0.35, r.y)); vec3 c = mix(day, sky, uFlood);
  float moon = smoothstep(0.9965, 0.9975, dot(r, normalize(vec3(0.25, 0.42, -0.85)))); return mix(c, vec3(0.012, 0.016, 0.035) + moon * vec3(1.0, 0.92, 0.7) + 0.10 * pow(max(dot(r, normalize(vec3(0.25, 0.42, -0.85))), 0.0), 24.0) * vec3(1.0, 0.85, 0.55), uNight);
}`;

export const SKY_FRAG = /* glsl */ `varying vec2 vUv; uniform mat4 uInv; ${LIGHT} void main(){ vec4 h = uInv * vec4(vUv * 2.0 - 1.0, 1.0, 1.0); vec3 d = normalize(h.xyz / h.w - uEye); vec3 c = room(vec3(d.x, max(d.y, 0.0), d.z)); if (d.y < 0.0) c = mix(c, mix(vec3(0.30, 0.20, 0.13), vec3(0.015), uNight), (1.0 - uFlood) * smoothstep(0.0, -0.05, d.y)); gl_FragColor = vec4(c, 1.0); }`;

export const WATER_VERT = /* glsl */ `varying vec3 vP; void main(){ vP = position; gl_Position = projectionMatrix * viewMatrix * vec4(position, 1.0); }`;
export const WATER_FRAG = /* glsl */ `
varying vec3 vP; uniform vec3 uRing[4]; uniform vec2 uEdge; uniform float uKick;
${HASH}
${NOISE}
${MARBLE}
${LIGHT}
void main(){
  if (abs(vP.x) > uEdge.x || abs(vP.z) > uEdge.y) discard;
  vec2 p = vec2(vP.x, -vP.z); float far = distance(vP, uEye), px = max(max(length(dFdx(p)), length(dFdy(p))), 1e-4);
  // rings of the last drops
  vec2 g = vec2(0.0); for (int i = 0; i < 4; i++) { vec2 d = p - uRing[i].xy; float l = length(d) + 1e-4, t = uRing[i].z, x = l - t * 0.9; g += d / l * cos(x * 38.0) * exp(-x * x * 26.0) * exp(-t * 1.6) * 0.16; }
  g += (vec2(vn(p * 3.0 + uTime * 0.2), vn(p * 3.0 + 9.0 - uTime * 0.17)) - 0.5) * 0.035;
  vec3 ink = far > 7.0 ? texture2D(tLive, (sway(fold(p + g * 0.05)) + 2.0) * 0.25).rgb : marble(sway(p + g * 0.05), px * 1.2);
  // pigment: fine grain, a little deeper where it has gathered
  ink *= 0.94 + 0.12 * hash21(floor(p * 420.0)) * smoothstep(0.004, 0.0015, px) + 0.05 * vn(p * 40.0); vec3 n = normalize(vec3(-g.x, 1.0, g.y)), v = normalize(uEye - vP), r = reflect(-v, n); r.y = abs(r.y); float f = 0.055 + 0.7 * pow(1.0 - max(dot(n, v), 0.0), 5.0);
  float gold = clamp((ink.r - ink.b) * 1.6, 0.0, 1.0); vec3 c = mix(ink, ink * vec3(0.10, 0.14, 0.30) + gold * vec3(1.0, 0.66, 0.20) * (0.95 + 0.7 * uKick), uNight); c = mix(c, room(r), f); float s = pow(max(dot(r, normalize(vec3(-0.45, 0.75, -0.5))), 0.0), 220.0); c += s * 0.5 * (1.0 - uNight);
  // shade of the frame on the water
  c *= mix(0.55 + 0.45 * smoothstep(0.0, 0.16, uEdge.x - vP.x) * smoothstep(0.0, 0.16, uEdge.y - abs(vP.z)) * smoothstep(0.0, 0.3, uEdge.x + vP.x), 1.0, uFlood);
  c = mix(c, room(normalize(vec3(-v.x, 0.02, -v.z))), uFlood * smoothstep(5.0, 24.0, far)); gl_FragColor = vec4(c, 1.0);
}`;

export const WOOD_VERT = /* glsl */ `varying vec3 vP, vN; uniform mat4 uMove; void main(){ vP = (uMove * vec4(position, 1.0)).xyz; vN = mat3(uMove) * normal; gl_Position = projectionMatrix * viewMatrix * vec4(vP, 1.0); }`;
export const WOOD_FRAG = /* glsl */ `
varying vec3 vP, vN; uniform vec3 uWood;
${HASH}
${NOISE}
${LIGHT}
void main(){ vec3 n = normalize(vN), l = normalize(vec3(-0.45, 0.75, -0.3)); vec2 q = abs(n.x) > 0.7 ? vP.zy : vP.xz; float g = vn(vec2(q.x * 3.0 + 0.5 * vn(q * 2.0), q.y * 38.0)); vec3 c = uWood * (0.72 + 0.45 * g) * (0.42 + 0.75 * max(dot(n, l), 0.0)); c += pow(max(dot(reflect(-normalize(uEye - vP), n), l), 0.0), 24.0) * 0.12; gl_FragColor = vec4(c * mix(vec3(1.0), vec3(0.13, 0.15, 0.24), uNight), 1.0); }`;

/** petals, leaves and stems all come from the same little sheet */
export const TULIP_VERT = /* glsl */ `
attribute vec4 aRoot; attribute vec2 aPart;  // place, size, chance; angle, what it is: 0 inner petal, 1 outer petal, 2 leaf, 3 stem
uniform sampler2D tBands; uniform float uTime, uGrow, uKick, uFlood, uNight; varying vec3 vP, vN; varying vec2 vQ; varying float vPart, vLoud, vChance;
vec3 stem(float t, float tall, float lean){ return vec3(lean * t * t * 0.35, tall * t, 0.12 * lean * sin(t * 3.0)); }
vec3 place(vec2 q, float grow, float loud){
  float u = q.x, v = q.y, tall = (0.75 + 0.75 * aRoot.w) * grow, lean = sin(aRoot.w * 40.0) * 0.7 + 0.35 * sin(uTime * 1.3 + aRoot.x) + 0.3 * loud; vec3 top = stem(1.0, tall, lean), p;
  float c = cos(aPart.x), s = sin(aPart.x);
  if (aPart.y > 2.5) { float a = u * 3.14159; p = stem(v, tall, lean) + vec3(cos(a), 0.0, sin(a)) * mix(0.03, 0.019, v) * min(grow * 2.0, 1.0); return p; }
  if (aPart.y > 1.5) { float w = 0.09 * pow(sin(3.14159 * pow(v, 0.7)), 0.8), o = 0.1 + 0.42 * v * v + 0.1 * sin(uTime + aRoot.w * 9.0) * v; p = vec3(o, v * tall * 0.95 - 0.35 * v * v * v * tall, u * w * 1.3); p.x -= 0.4 * u * u * w; p *= vec3(grow, 1.0, grow); }
  else {
    // slim, with a point like a dagger, as on the old tiles
    float open = clamp(0.2 + 0.85 * loud + 0.3 * uKick, 0.0, 1.0) * (aPart.y > 0.5 ? 1.0 : 0.55) * (1.0 - 0.9 * uNight), w = 0.185 * pow(sin(3.14159 * pow(v, 0.62)), 0.75) * (1.0 - 0.25 * v), bell = 0.17 * sin(3.14159 * min(v * 0.85 + 0.05, 1.0)); float o = bell + open * 0.55 * v * v; p = vec3(o - u * u * w * 0.75, v * 0.85 - open * 0.38 * v * v * v, u * w);
    p.x += 0.09 * v * v * v * sin(uTime * 2.0 + aPart.x) * open; p *= smoothstep(0.45, 1.0, grow) * (0.9 + 0.35 * aRoot.w); p = vec3(c * p.x - s * p.z, p.y, s * p.x + c * p.z); return top + p;
  }
  return vec3(c * p.x - s * p.z, p.y, s * p.x + c * p.z);
}
void main(){
  vLoud = texelFetch(tBands, ivec2(int(fract(aRoot.w * 7.13) * 23.9), 0), 0).r; float delay = length(aRoot.xy) * 0.075, grow = smoothstep(delay, delay + 0.45, uGrow); grow *= 1.0 + 0.25 * sin(3.14159 * grow); vec2 q = position.xy;
  vec3 p = place(q, grow, vLoud), e = place(q + vec2(0.02, 0.0), grow, vLoud) - p, f = place(q + vec2(0.0, 0.02), grow, vLoud) - p; vN = normalize(cross(f, e) + 1e-7); vP = p * aRoot.z + vec3(aRoot.x, 0.0, aRoot.y); vQ = q; vPart = aPart.y; vChance = aRoot.w; gl_Position = projectionMatrix * viewMatrix * vec4(vP, grow < 0.002 ? 0.0 : 1.0);
}`;
export const TULIP_FRAG = /* glsl */ `
varying vec3 vP, vN; varying vec2 vQ; varying float vPart, vLoud, vChance; uniform vec3 uInk2[${INKS}];
${HASH}
${LIGHT}
void main(){
  vec3 n = normalize(vN), v = normalize(uEye - vP), l = normalize(vec3(-0.45, 0.75, -0.3)); if (dot(n, v) < 0.0) n = -n;
  vec2 q = vec2(vQ.x * 0.075, vQ.y * 0.22) + vec2(fract(vChance * 7.7), fract(vChance * 3.3)); vec3 ink = textureLod(tLive, q, 0.6).rgb, base;
  int i = int(mod(vChance * 97.0, 3.0)); vec3 own = i == 0 ? uInk2[1] : i == 1 ? uInk2[0] : uInk2[2];
  if (vPart < 1.5) { base = mix(ink, own, 0.5); base = mix(vec3(0.95, 0.72, 0.18), base, smoothstep(0.02, 0.24, vQ.y)); base *= 0.82 + 0.3 * smoothstep(0.0, 0.12, abs(vQ.x)); base = mix(base, uPaper, 0.75 * smoothstep(0.86, 1.0, abs(vQ.x))); } else base = mix(ink, vec3(0.10, 0.36, 0.17), vPart > 2.5 ? 0.92 : 0.6);
  float d = dot(n, l), back = max(-d, 0.0); vec3 c = base * (0.62 + 0.62 * max(d, 0.0) + 0.55 * back * step(vPart, 1.5)) + 0.25 * base * pow(1.0 - max(dot(n, v), 0.0), 3.0); c *= mix(0.45, 1.0, smoothstep(0.0, 0.35, vP.y)); c *= 1.0 + 0.35 * vLoud;
  c = mix(c, base * vec3(0.16, 0.18, 0.30) + vec3(1.0, 0.78, 0.35) * pow(1.0 - max(dot(n, v), 0.0), 2.5) * 0.7 * (0.3 + vLoud), uNight);
  c = mix(c, room(normalize(vec3(-v.x, 0.05, -v.z))), smoothstep(6.0, 24.0, distance(vP, uEye))); gl_FragColor = vec4(c, 1.0);
}`;
