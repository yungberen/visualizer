import { HASH } from '../glsl';

const SKY = /* glsl */ `
uniform vec3 uAccent, uAccent2; uniform float uNight, uTime;
vec3 skyAt(float y){ vec3 low = mix(vec3(0.98, 0.72, 0.66), uAccent, 0.22), high = mix(vec3(0.26, 0.34, 0.66), uAccent2, 0.25); vec3 day = mix(low, high, smoothstep(-0.15, 0.75, y)); return mix(day, mix(vec3(0.07, 0.08, 0.17), vec3(0.012, 0.018, 0.05), smoothstep(-0.1, 0.7, y)), uNight); }`;

export const FOLK_VERT = /* glsl */ `
attribute vec2 aMat, aJoint; uniform vec4 uBody[7], uBodyS[7], uHead[7], uHeadS[7]; uniform float uVoice[7]; varying vec3 vP, vN, vL; flat varying vec2 vMat;
mat2 rot(float a){ float c = cos(a), s = sin(a); return mat2(c, -s, s, c); }
void main(){
  vec3 p = position, n = normal; int j = int(aJoint.x + 0.5), w = int(aJoint.y + 0.5); vL = p;
  if (j == 1) {
    // squash and lean, feet stay in the snow
    vec4 b = uBody[w], s = uBodyS[w]; p.y *= s.y; p.xz *= 1.0 / sqrt(s.y); p.x += s.z * p.y * p.y * 0.35; p.xz = rot(b.w) * p.xz; n.xz = rot(b.w) * n.xz; p = p * s.x + b.xyz;
  } else if (j > 1) {
    vec4 h = uHead[w], s = uHeadS[w]; p.y -= 1.47; if (j == 3) { vec3 c = vec3(0.0, -0.125, 0.232); float v = uVoice[w]; p = c + (p - c) * vec3(0.75 + 0.35 * v, 0.14 + 1.05 * v, 0.55); }
    p.yz = rot(s.y) * p.yz; n.yz = rot(s.y) * n.yz; p.xy = rot(s.z) * p.xy; n.xy = rot(s.z) * n.xy; p.xz = rot(h.w) * p.xz; n.xz = rot(h.w) * n.xz; p = p * s.x + h.xyz;
  }
  vP = p; vN = n; vMat = aMat; gl_Position = projectionMatrix * viewMatrix * vec4(p, 1.0);
}`;
export const FOLK_FRAG = /* glsl */ `
varying vec3 vP, vN, vL; flat varying vec2 vMat; uniform sampler2D tBands; uniform vec3 uEye, uGrip; uniform float uHaze, uKick, uLamp;
${HASH}
${SKY}
vec3 hue(float h){ return clamp(abs(fract(h + vec3(0.0, 0.667, 0.333)) * 6.0 - 3.0) - 1.0, 0.0, 1.0); }
void main(){
  vec3 n = normalize(vN), v = normalize(uEye - vP), l = normalize(vec3(0.5, 0.75, 0.45)); if (dot(n, v) < 0.0 && vMat.x > 0.5) n = -n; int m = int(vMat.x + 0.5); vec3 c; float glow = 0.0;
  if (m == 0) c = vec3(0.95, 0.96, 1.0); else if (m == 1) c = vec3(0.035, 0.03, 0.04); else if (m == 2) c = vec3(1.0, 0.42, 0.06); else if (m == 3) { float k = fract(vMat.y * 0.381); c = k < 0.33 ? mix(vec3(0.86, 0.10, 0.14), uAccent, 0.5) : k < 0.66 ? mix(vec3(0.10, 0.50, 0.52), uAccent2, 0.4) : vec3(0.95, 0.72, 0.20); c *= 0.75 + 0.35 * step(0.5, fract(vL.y * 11.0 + vL.x * 3.0)); }
  else if (m == 4) c = vec3(0.09, 0.08, 0.13); else if (m == 5) c = vec3(0.33, 0.18, 0.10); else if (m == 6) c = mix(vec3(0.05, 0.27, 0.20), vec3(0.93, 0.96, 1.0), smoothstep(0.25, 0.6, n.y + 0.35 * hash21(floor(vP.xz * 160.0)))); else if (m == 8) c = vec3(0.95, 0.70, 0.25); else c = vec3(1.0);
  float d = dot(n, l), sun = smoothstep(-0.35, 1.0, d), sky = 0.5 + 0.5 * n.y; vec3 amb = mix(vec3(0.44, 0.47, 0.74), vec3(0.72, 0.74, 0.95), sky), key = vec3(1.0, 0.86, 0.72); if (uNight > 0.0) { amb = mix(amb, vec3(0.045, 0.06, 0.15) * (0.6 + sky), uNight); key = mix(key, vec3(0.20, 0.27, 0.48), uNight); }
  vec3 col = c * (amb * 0.52 + key * sun * 0.50);
  // the little ball shines on whoever holds it
  vec3 g = uGrip - vP; float r2 = dot(g, g); col += c * mix(vec3(1.0, 0.72, 0.40), uAccent, 0.35) * uLamp * (0.35 + 0.65 * max(dot(n, normalize(g)), 0.0)) * 0.035 / (0.02 + r2) * (0.6 + 0.8 * uKick);
  // and the trees on the snow around them
  if (m == 0) {
    float a = atan(vP.x, vP.z); if (a < 0.0) a += 6.28318; float k = (a - 1.35) / 3.6 * 16.0; if (k > -1.0 && k < 17.0) { float b = texelFetch(tBands, ivec2(int(clamp(k, 0.0, 16.0)), 0), 0).r; col += c * hue(floor(clamp(k + 0.5, 0.0, 16.0)) * 0.0625) * b * b * 0.55 * exp(-pow((length(vP.xz) - 0.62) * 6.0, 2.0)) * smoothstep(0.35, -0.3, vP.y) * (0.45 + uNight); }
    float spark = hash21(floor(vP.xz * 420.0) + floor(vP.y * 420.0)); col += step(0.9965, spark) * pow(max(dot(reflect(-l, normalize(n + 0.6 * (vec3(hash21(vP.xy * 91.0), hash21(vP.yz * 77.0), hash21(vP.zx * 83.0)) - 0.5))), v), 0.0), 6.0) * 1.2;
    col += vec3(0.30, 0.42, 0.75) * pow(1.0 - max(dot(n, v), 0.0), 3.0) * 0.22 * (1.0 - 0.6 * uNight);
  }
  if (m == 7) { float t = fract(vMat.y), b = texelFetch(tBands, ivec2(int(vMat.y), 0), 0).r, on = smoothstep(t - 0.12, t, b * 1.05); col = hue(floor(vMat.y) * 0.0625) * (0.55 + 1.8 * on) + on * 0.5; }
  if (m == 1 || m == 8 || m == 4) col += pow(max(dot(reflect(-l, n), v), 0.0), 40.0) * 0.6;
  col = mix(col, skyAt(0.25), uHaze); gl_FragColor = vec4(col, 1.0);
}`;

export const SNOW_VERT = /* glsl */ `uniform float uSize, uNear; varying float vA; void main(){ vec4 q = viewMatrix * vec4(position, 1.0); float d = -q.z; gl_Position = projectionMatrix * q; float s = uSize * 0.0052 / d; gl_PointSize = clamp(s, 1.0, 38.0); vA = min(1.0, s) * smoothstep(uNear * 2.0, uNear * 7.0, d) * (1.0 - 0.75 * smoothstep(12.0, 38.0, s)); }`;
export const SNOW_FRAG = /* glsl */ `varying float vA; uniform float uHaze; ${SKY} void main(){ float d = length(gl_PointCoord - 0.5), a = smoothstep(0.5, 0.18, d) * vA * (1.0 - uHaze); vec3 c = mix(vec3(1.0), vec3(0.62, 0.70, 0.98), uNight); gl_FragColor = vec4(c * a, a); }`;

/** the little ball: a hole to the next world, with glass in it */
export const BALL_VERT = /* glsl */ `varying vec3 vP, vN; varying vec3 vC; uniform vec3 uGrip; void main(){ vP = position; vN = normal; vC = (viewMatrix * vec4(uGrip, 1.0)).xyz; gl_Position = projectionMatrix * viewMatrix * vec4(position, 1.0); }`;
export const BALL_FRAG = /* glsl */ `
varying vec3 vP, vN, vC; uniform sampler2D tNext; uniform vec3 uEye, uGrip; uniform vec2 uPx; uniform float uDeep, uBend, uSmall, uZoom, uKick, uHaze;
${SKY}
void main(){
  vec2 u = gl_FragCoord.xy * uPx; vec3 d = (vP - uGrip) / uSmall; float ball = step(-0.705, d.y) * step(length(d), 1.02), glass = ball * uBend; vec3 n = normalize(d), v = normalize(uEye - vP), nv = normalize((viewMatrix * vec4(n, 0.0)).xyz); float f = 1.0 - max(dot(n, v), 0.0);
  // near the rim the picture is squeezed, as in a ball of water
  u -= nv.xy * f * f * f * 0.4 * glass * uSmall / max(-vC.z, 0.05) * uZoom * vec2(uPx.x / uPx.y, 1.0); vec4 c = texture2D(tNext, u); if (uDeep > 0.5) c = vec4(mix(vec3(1.0, 0.9, 0.8), uAccent, 0.4) * ball, ball);
  float rim = pow(f, 4.0); vec3 l = normalize(vec3(0.5, 0.75, 0.45)), h = normalize(l + v); vec3 add = (mix(vec3(0.75, 0.85, 1.0), skyAt(0.6), 0.4) * rim * 0.75 + pow(max(dot(n, h), 0.0), 260.0) * 1.4 + 0.35 * pow(max(dot(n, normalize(normalize(vec3(-0.7, 0.4, 0.5)) + v)), 0.0), 60.0)) * glass * (1.0 - 0.6 * uNight);
  c.a = max(c.a, glass * 0.10); gl_FragColor = vec4((c.rgb + add) * (1.0 - uHaze) + skyAt(0.25) * uHaze * c.a, c.a);
}`;
/** when the eye goes through the glass, the next world covers everything */
export const COVER_FRAG = /* glsl */ `varying vec2 vUv; uniform sampler2D tNext; void main(){ gl_FragColor = texture2D(tNext, vUv); }`;
/** what is behind the outermost ball: a warm room, out of focus, with a lamp for every band */
export const ROOM_FRAG = /* glsl */ `
varying vec2 vUv; uniform sampler2D tMap, tBands; uniform float uAspect, uTilt;
${HASH}
${SKY}
void main(){
  vec2 p = (vUv - 0.5) * vec2(uAspect, 1.0); vec3 c = skyAt(p.y + uTilt);
  for (int i = 0; i < 24; i++) { vec2 h = hash22(vec2(float(i), 3.7)); vec2 q = vec2((h.x - 0.5) * 2.2 * uAspect * 0.6, (h.y - 0.5) * 1.1) + 0.02 * vec2(sin(uTime * 0.2 + h.y * 9.0), cos(uTime * 0.17 + h.x * 9.0)); float b = texelFetch(tBands, ivec2(i, 0), 0).r, r = 0.045 + 0.05 * h.x + 0.02 * b, d = length(p - q); vec3 k = mix(mix(vec3(1.0, 0.75, 0.4), uAccent, step(0.5, h.x)), uAccent2 + 0.2, step(0.75, h.y)); c += k * (smoothstep(r, r - 0.008, d) * 0.5 + 0.35 * smoothstep(0.012, 0.0, abs(d - r + 0.008))) * (0.06 + 0.5 * b * b) * mix(0.6, 1.2, uNight); }
  vec4 t = texture2D(tMap, vUv); gl_FragColor = vec4(c * (1.0 - t.a) + t.rgb, 1.0);
}`;
