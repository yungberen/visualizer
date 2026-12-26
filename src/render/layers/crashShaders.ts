import { HASH } from '../glsl';

const GLOW = /* glsl */ `
uniform sampler2D tScreen; uniform vec3 uEye; uniform float uGlow, uNight;
/** light of the tube: soft everywhere, a blurred picture where a surface mirrors it */
vec3 tube(vec3 p, vec3 n, float shine){
  vec3 d = vec3(0.0, 0.0, 0.1) - p; float r2 = dot(d, d); d /= sqrt(r2);
  vec3 c = textureLod(tScreen, vec2(0.5), 7.0).rgb * max(dot(n, d) * 0.8 + 0.2, 0.0) * max(d.z * -1.0 + 0.15, 0.0) * 9.0 / (2.0 + r2);
  vec3 r = reflect(normalize(p - uEye), n); if (r.z < -0.02) { float t = (0.1 - p.z) / r.z; vec2 q = (p + r * t).xy / vec2(4.0, 3.0) + 0.5, e = smoothstep(vec2(-0.12), vec2(0.1), q) * smoothstep(vec2(1.12), vec2(0.9), q); if (t > 0.0) c += textureLod(tScreen, clamp(q, 0.02, 0.98), 2.2 + t * 0.35).rgb * e.x * e.y * shine; }
  return c * uGlow;
}`;

export const SOLID_VERT = /* glsl */ `
attribute float aKey; varying vec3 vP, vN; varying float vKey; uniform sampler2D tKeys;
void main(){ vec3 p = position; vKey = 0.0; if (aKey >= 0.0) { vKey = texelFetch(tKeys, ivec2(int(aKey + 0.5), 0), 0).r; p.y -= 0.085 * vKey; } vP = p; vN = normal; gl_Position = projectionMatrix * viewMatrix * vec4(p, 1.0); }`;
export const SOLID_FRAG = /* glsl */ `
varying vec3 vP, vN; varying float vKey; uniform vec3 uColor, uHot; uniform float uShine;
${GLOW}
${HASH}
void main(){
  vec3 n = normalize(vN), v = normalize(uEye - vP); float sky = 0.5 + 0.5 * n.y, lamp = max(dot(n, normalize(vec3(-0.5, 0.8, 0.45))), 0.0);
  vec3 base = uColor * (0.96 + 0.04 * hash21(floor(vP.xy * 90.0 + vP.z * 70.0)));
  vec3 c = base * (mix(vec3(0.17, 0.15, 0.2), vec3(0.30, 0.29, 0.34), sky) + lamp * vec3(0.46, 0.38, 0.29)) * mix(1.0, 0.16, uNight);
  // contact shadow under the monitor and at the edge of the room
  if (n.y > 0.9 && vP.y < -2.55) c *= mix(0.35, 1.0, smoothstep(0.0, 1.6, length(max(abs(vP.xz - vec2(0.0, -1.2)) - vec2(1.3, 1.0), 0.0)))) * exp(-0.012 * dot(vP.xz, vP.xz));
  c += tube(vP, n, uShine) * mix(base, vec3(1.0), 0.25) + uHot * vKey * vKey * 0.7 * step(0.5, n.y);
  gl_FragColor = vec4(c, 1.0);
}`;

export const TUBE_VERT = /* glsl */ `varying vec2 vUv; varying vec3 vP, vN; void main(){ vUv = uv; vP = position; vN = normal; gl_Position = projectionMatrix * viewMatrix * vec4(position, 1.0); }`;
/** the glass: beam, shadow mask, and the way a tube switches off */
export const TUBE_FRAG = /* glsl */ `
varying vec2 vUv; varying vec3 vP, vN; uniform sampler2D tScreen; uniform vec3 uEye; uniform float uTime, uKick, uOff, uTear;
${HASH}
void main(){
  vec2 u = vUv - 0.5; u *= 1.05 - 0.03 * uKick * (1.0 - dot(u, u) * 2.0);
  float row = floor(vUv.y * 60.0); u.x += uTear * 0.09 * (hash21(vec2(row, floor(uTime * 20.0))) - 0.5) * step(0.6, hash21(vec2(row, floor(uTime * 20.0) + 5.0)));
  // off: first a line, then a point
  float a = 1.0 - smoothstep(0.0, 0.45, uOff) * 0.985, b = 1.0 - smoothstep(0.35, 0.9, uOff) * 0.99; u /= vec2(b, a); vec2 q = u + 0.5;
  vec2 px = q * vec2(400.0, 300.0), f = fract(px) - 0.5, w = fwidth(vUv) * vec2(400.0, 300.0);
  float big = 1.0 - smoothstep(0.11, 0.27, max(w.x, w.y));
  vec2 e = (floor(px) + 0.5) / vec2(400.0, 300.0), seam = floor(px + 0.5); e = (seam + clamp((px - seam) / max(w, 0.001), -0.5, 0.5)) / vec2(400.0, 300.0); vec3 c = mix(textureLod(tScreen, q, max(0.0, log2(max(w.x, w.y)))).rgb, textureLod(tScreen, e, 0.0).rgb, smoothstep(1.0, 0.5, max(w.x, w.y)));
  c *= step(abs(u.x), 0.5) * step(abs(u.y), 0.5); c += c * uOff * 3.0;
  // close up you see the beam and the three phosphors
  float beam = exp(-f.y * f.y * 5.0) * 1.25; float s = fract(px.x) * 3.0; vec3 mask = vec3(smoothstep(1.0, 0.6, abs(s - 0.5)), smoothstep(1.0, 0.6, abs(s - 1.5)), smoothstep(1.0, 0.6, abs(s - 2.5))) * 2.3;
  c *= mix(vec3(1.0), beam * mask, big * 0.85); c *= 0.94 + 0.06 * sin(vUv.y * 9.0 - uTime * 5.0);
  c = max(c, 0.0) * 0.98 + vec3(0.012, 0.014, 0.016); vec3 n = normalize(vN), v = normalize(uEye - vP); c += vec3(0.35, 0.36, 0.4) * pow(1.0 - max(dot(n, v), 0.0), 4.0) * 0.5;
  vec2 g = vUv * (1.0 - vUv); c *= smoothstep(0.0, 0.03, g.x) * smoothstep(0.0, 0.03, g.y);
  gl_FragColor = vec4(c, 1.0);
}`;

/** Error messages that have left the screen and fly round the room */
export const OUT_VERT = /* glsl */ `
attribute vec4 aSeed; varying vec2 vUv; varying float vFar, vLight; flat varying float vKind; uniform float uOut, uTime, uBeat, uKick, uWarp, uClear; uniform vec3 uEye, uCamX, uCamY;
void main(){
  vUv = uv; vKind = floor(aSeed.x * 7.99); float k = smoothstep(aSeed.w * 0.55, aSeed.w * 0.55 + 0.45, uOut);
  vec3 from = vec3((aSeed.y - 0.5) * 3.3, (aSeed.z - 0.5) * 2.4, 0.16); float a = aSeed.y * 6.2832 + uTime * mix(0.35, 0.75, aSeed.w), R = mix(3.2, 6.4, fract(aSeed.w * 7.3));
  // a ring, a wave or a staircase: the shape changes with the music
  float h = mix((aSeed.z - 0.5) * 5.6, 1.7 * sin(a * 3.0 - uTime) + (aSeed.z - 0.5) * 1.6, uWarp); vec3 to = vec3(cos(a) * R, h + 0.35 + 0.28 * uKick * (mod(vKind, 2.0) * 2.0 - 1.0), sin(a) * R * 0.9);
  vec3 p = mix(from, to, k * k * (3.0 - 2.0 * k)); p.z += 2.4 * sin(3.14159 * k) * (1.0 - k); float d = distance(p, uEye), s = k * mix(0.75, 1.15, aSeed.x) * smoothstep(1.2, 3.4, d) * (1.0 - uClear * smoothstep(-0.6, 0.6, p.z) * (1.0 - smoothstep(2.3, 3.0, max(abs(p.x), abs(p.y) * 1.3)))); float r = 0.16 * sin(aSeed.w * 40.0 + uBeat * 1.5708);
  vec2 q = position.xy * vec2(1.52, 0.58) * s; q = vec2(cos(r) * q.x - sin(r) * q.y, sin(r) * q.x + cos(r) * q.y); p += uCamX * q.x + uCamY * q.y; vFar = d; vLight = smoothstep(-6.0, 3.0, p.z);
  gl_Position = projectionMatrix * viewMatrix * vec4(p, 1.0);
}`;
export const OUT_FRAG = /* glsl */ `
varying vec2 vUv; varying float vFar, vLight; flat varying float vKind; uniform sampler2D tSprites; uniform float uKinds;
void main(){ vec3 c = texture2D(tSprites, vec2(vUv.x, 1.0 - (vKind + 1.0 - vUv.y) / uKinds)).rgb; gl_FragColor = vec4(c * mix(0.38, 0.98, vLight), 1.0); }`;
