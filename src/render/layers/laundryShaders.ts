import { HASH } from '../glsl';

const VN = /* glsl */ `${HASH}
float vn(vec2 p){ vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f); return mix(mix(hash21(i), hash21(i + vec2(1, 0)), f.x), mix(hash21(i + vec2(0, 1)), hash21(i + vec2(1, 1)), f.x), f.y); }
vec3 dye(float k){ k = mod(k, 8.0); return k < 1.0 ? vec3(0.90, 0.07, 0.10) : k < 2.0 ? vec3(1.0, 0.62, 0.03) : k < 3.0 ? vec3(0.03, 0.28, 0.75) : k < 4.0 ? vec3(0.93, 0.92, 0.88) : k < 5.0 ? vec3(0.02, 0.50, 0.38) : k < 6.0 ? vec3(0.92, 0.24, 0.48) : k < 7.0 ? vec3(0.30, 0.12, 0.55) : vec3(0.10, 0.62, 0.85); }`;

/** what is behind the round window: a real drum with depth, clothes, water, and in one of them a fish */
export const DRUM_VERT = /* glsl */ `
attribute vec4 aM; varying vec2 vP; varying vec3 vEye; varying vec4 vM; varying float vId;
void main(){ mat4 m = modelMatrix * instanceMatrix; vP = position.xy; vEye = transpose(mat3(m)) * (cameraPosition - m[3].xyz) / dot(m[0].xyz, m[0].xyz) - position; vM = aM; vId = float(gl_InstanceID); gl_Position = projectionMatrix * viewMatrix * m * vec4(position, 1.0); }`;
export const DRUM_FRAG = /* glsl */ `
varying vec2 vP; varying vec3 vEye; varying vec4 vM; varying float vId; uniform float uTime, uNight, uFade; ${VN}
mat2 rot(float a){ float c = cos(a), s = sin(a); return mat2(c, -s, s, c); }
void main(){
  float R = 1.0, turn = vM.x, fast = vM.y, fish = vM.z, lit = vM.w; vec2 p = vP / 0.8; float edge = length(p); if (edge > 1.0) discard;
  vec3 d = -normalize(vEye); d.z = min(d.z, -0.15);
  float b = dot(p, d.xy), a = max(dot(d.xy, d.xy), 1e-5), t1 = (-b + sqrt(max(b * b - a * (edge * edge - R), 0.0))) / a, t2 = -1.5 / d.z, t = min(t1, t2);
  vec3 h = vec3(p, 0.0) + d * t; vec3 c;
  float w = atan(h.y, h.x) - turn;
  if (t1 < t2) { vec2 g = vec2(w * 5.1, h.z * 8.0), f = fract(g) - 0.5; c = vec3(0.50, 0.53, 0.57) * (0.75 + 0.25 * sin(w * 3.0 + 1.0)) * (1.0 - 0.45 * smoothstep(0.24, 0.17, length(f))); c *= 1.0 + 0.5 * smoothstep(0.12, 0.05, abs(sin(w * 1.5)) ); }
  else { vec2 q = rot(-turn) * h.xy; float s = abs(sin(atan(q.y, q.x) * 1.5)); c = vec3(0.42, 0.45, 0.50) * (0.8 + 0.3 * smoothstep(0.3, 0.1, s)) * (1.0 - 0.4 * smoothstep(0.24, 0.17, length(fract(q * 7.0) - 0.5))); }
  c *= 0.35 + 0.65 * smoothstep(-1.6, 0.0, h.z);
  float level = -0.42 + 0.05 * sin(p.x * 4.0 + uTime * 5.0) * (1.0 + fast) + 0.06 * sin(turn);
  if (fish > 0.5) {
    c = mix(vec3(0.02, 0.16, 0.30), vec3(0.10, 0.62, 0.80), smoothstep(-1.0, 1.0, p.y)) * (0.8 + 0.25 * vn(p * 5.0 + uTime * 0.6));
    float way = cos(uTime * 0.5), s = way > 0.0 ? 1.0 : -1.0; vec2 q = p - vec2(0.45 * sin(uTime * 0.5), 0.12 * sin(uTime * 0.9)); q.x *= s / max(0.35, min(1.0, abs(way) * 2.5)); q.y += 0.04 * sin(q.x * 7.0 + uTime * 7.0) * smoothstep(0.1, -0.4, q.x);
    float body = length(q / vec2(0.33, 0.19)) - 1.0; vec2 k = q + vec2(0.42, 0.0); float tail = max(abs(k.y) - 0.10 - max(-k.x + 0.06, 0.0) * 1.1, abs(k.x) - 0.17) + 0.05 * smoothstep(0.05, -0.17, k.x) * (1.0 - smoothstep(0.0, 0.12, abs(k.y)));
    float fin = length((q - vec2(-0.02, 0.2)) / vec2(0.16, 0.10)) - 1.0;
    vec3 gold = mix(vec3(1.0, 0.20, 0.01), vec3(1.0, 0.62, 0.06), smoothstep(0.12, -0.2, q.y)) * (0.85 + 0.25 * sin(q.x * 40.0) * sin(q.y * 40.0 + q.x * 20.0));
    c = mix(c, vec3(1.0, 0.45, 0.10) * (0.7 + 0.3 * sin(k.y * 60.0)), smoothstep(0.01, -0.01, tail)); c = mix(c, vec3(1.0, 0.38, 0.05), smoothstep(0.06, -0.06, fin)); c = mix(c, gold, smoothstep(0.04, -0.04, body));
    float e = length(q - vec2(0.19, 0.05)); c = mix(c, vec3(1.0), smoothstep(0.052, 0.042, e)); c = mix(c, vec3(0.01), smoothstep(0.032, 0.024, e));
    for (int i = 0; i < 5; i++) { float n = float(i), u = fract(uTime * 0.22 + n * 0.21); vec2 o = p - vec2(0.55 * sin(n * 2.4) + 0.03 * sin(uTime * 3.0 + n), u * 2.2 - 1.1); float l = length(o); c += vec3(0.5, 0.8, 0.9) * smoothstep(0.015, 0.0, abs(l - 0.035)) * 0.6; }
  } else {
    for (int i = 5; i >= 0; i--) {
      float n = float(i), z = -0.18 - 0.2 * n, u = fract(turn * 0.12 + n * 0.37), lay = -z / -d.z; vec2 q = p + d.xy * lay;
      // up along the wall and down again; when it is fast nobody falls any more
      float w1 = -1.9 + min(u / 0.6, 1.0) * 2.9, f = max(u - 0.6, 0.0) / 0.4; vec2 slow = vec2(cos(w1), sin(w1)) * 0.6; slow = mix(slow, vec2(-0.25, -0.62), f); slow.y -= 0.35 * f * (f - 1.0) * -1.0;
      float w2 = turn + n * 1.047; vec2 o = q - mix(slow, vec2(cos(w2), sin(w2)) * 0.70, fast); float at = atan(o.y, o.x) + n, r = length(o * rot(w2 * fast));
      float rad = 0.36 + 0.07 * sin(at * 3.0 + turn * 1.3 + n * 2.0) + 0.04 * sin(at * 5.0 - turn), m = smoothstep(0.02, -0.02, r - rad);
      float fold = 0.55 + 0.6 * vn(vec2(at * 1.6 + n * 5.0, r * 9.0 + n)) + 0.25 * sin(r * 24.0 + at * 2.0);
      vec3 cloth = dye(n + vId * 3.0); if (mod(n + vId, 3.0) < 1.0) cloth = mix(cloth, vec3(0.95), step(0.5, fract(o.x * 6.0 + o.y * 2.0)));
      c = mix(c, cloth * fold * (1.0 - 0.1 * n), m);
    }
    float wet = smoothstep(level + 0.01, level - 0.01, p.y); c = mix(c, c * vec3(0.45, 0.75, 0.95) + vec3(0.02, 0.10, 0.16), wet * 0.8);
    vec2 g = p * 9.0 + vec2(turn * 0.6, 0.0); float foam = smoothstep(0.17, 0.02, abs(p.y - level - 0.02) + 0.09 * vn(g)); vec2 id = floor(g * 1.3), v = fract(g * 1.3) - 0.5; c = mix(c, vec3(0.90, 0.95, 1.0) * (0.75 + 0.35 * smoothstep(0.5, 0.0, length(v + 0.15))), foam);
  }
  c *= mix(1.0, mix(0.05, 1.35, lit), uNight);
  // the glass itself
  vec3 n = normalize(vec3(p * 0.75, 1.0)), r = reflect(d, n); float win = smoothstep(0.03, 0.0, abs(r.y - 0.62 - 0.1 * r.x) - 0.07) * smoothstep(0.75, 0.55, abs(r.x));
  c += (win * 0.55 + 0.25 * pow(edge, 6.0)) * mix(1.0, 0.12, uNight);
  c *= 1.0 - 0.6 * smoothstep(0.93, 1.0, edge);
  gl_FragColor = vec4(c * uFade, 1.0);
}`;

/** shirts, socks, shorts, towels: one square, cut out and printed in the fragment shader */
export const CLOTH_VERT = /* glsl */ `
attribute vec3 aK; uniform float uTime; varying vec2 vP; varying vec3 vN, vW, vK; varying float vS;
void main(){
  vec3 q = position; float s = aK.z * 40.0, z = 0.0; vP = q.xy;
  float a = q.x * 2.4 + uTime * 7.0 + s, b = q.y * 3.1 - uTime * 5.3 + s * 1.7; q.z += 0.17 * sin(a) + 0.15 * sin(b) + 0.25 * q.x * q.y; q.xy *= 0.93;
  vec3 n = normalize(vec3(-0.17 * 2.4 * cos(a) - 0.25 * q.y, -0.15 * 3.1 * cos(b) - 0.25 * q.x, 1.0));
  vec4 p = modelMatrix * instanceMatrix * vec4(q, 1.0); vW = p.xyz; vN = mat3(modelMatrix * instanceMatrix) * n; vK = aK; vS = sin(a) + sin(b); gl_Position = projectionMatrix * viewMatrix * p;
}`;
export const CLOTH_FRAG = /* glsl */ `
varying vec2 vP; varying vec3 vN, vW, vK; varying float vS; uniform float uFade, uNight; ${VN}
float box(vec2 p, vec2 b){ vec2 q = abs(p) - b; return length(max(q, 0.0)) + min(max(q.x, q.y), 0.0); }
float seg(vec2 p, vec2 a, vec2 b, float r){ vec2 k = p - a, l = b - a; return length(k - l * clamp(dot(k, l) / dot(l, l), 0.0, 1.0)) - r; }
void main(){
  vec2 p = vP; float k = floor(vK.x), d;
  if (k < 1.0) { d = min(box(p + vec2(0, 0.12), vec2(0.46, 0.72)), min(seg(p, vec2(-0.4, 0.48), vec2(-0.78, 0.1), 0.19), seg(p, vec2(0.4, 0.48), vec2(0.78, 0.1), 0.19))); d = max(d, 0.24 - length(p - vec2(0.0, 0.68))); }
  else if (k < 2.0) d = min(seg(p, vec2(-0.18, 0.72), vec2(-0.18, -0.35), 0.25), seg(p, vec2(-0.14, -0.5), vec2(0.42, -0.62), 0.24));
  else if (k < 3.0) { d = box(p - vec2(0.0, 0.05), vec2(0.72, 0.58)); d = max(d, -max(abs(p.x) - 0.05 - max(-p.y, 0.0) * 0.16, p.y + 0.08)); }
  else d = box(p, vec2(0.62, 0.92));
  if (d > 0.0) discard;
  vec3 c = dye(vK.y), e = dye(vK.y + 3.0); float s = mod(vK.y * 1.7 + k, 4.0);
  if (k > 0.5 && k < 1.5) c = p.y > 0.55 || length(p - vec2(0.52, -0.62)) < 0.22 || length(p - vec2(-0.3, -0.6)) < 0.2 ? e : mix(c, e, step(0.5, fract(p.y * 3.0)) * step(2.0, s));
  else if (s < 1.0) c = mix(c, e, step(0.5, fract(p.y * 4.0)));
  else if (s < 2.0) c = mix(c, e, step(length(fract(p * 3.2 + 0.5) - 0.5), 0.23));
  else if (s < 3.0 && k < 1.0) { vec2 q = (p - vec2(0.0, -0.02)) * 3.2; q.y -= 0.6 * sqrt(abs(q.x)); c = mix(c, e, step(length(q * vec2(0.9, 1.0)), 0.75)); }
  c = mix(c * 0.72, c, smoothstep(-0.015, -0.05, d)); vec3 n = normalize(vN); if (!gl_FrontFacing) n = -n;
  c *= 0.42 + 0.62 * max(dot(n, normalize(vec3(0.3, 0.8, 0.6))), 0.0) + 0.16 * vS * 0.5;
  gl_FragColor = vec4(c * mix(1.0, 0.12, uNight) * uFade, 1.0);
}`;

/** soap bubbles: a thin film, thicker below */
export const BUBBLE_VERT = /* glsl */ `
attribute vec4 aS; uniform float uTime, uMany, uKick, uHigh; varying vec2 vU; varying float vA, vSeed;
void main(){
  float t = fract(aS.w + uTime * (0.045 + 0.06 * aS.z)), s = (0.10 + 0.42 * aS.z * aS.z * aS.z) * (1.0 + 0.18 * uKick);
  vec3 p = vec3((aS.x - 0.5) * 26.0 + 1.2 * sin(uTime * 0.7 + aS.y * 30.0), -0.5 + t * uHigh, 1.5 + aS.y * 12.0 + 0.8 * cos(uTime * 0.6 + aS.x * 30.0));
  float on = step(aS.z * 0.3 + fract(aS.x * 91.7) * 0.7, uMany); vA = smoothstep(0.0, 0.08, t) * on; if (t > 0.94) s *= 1.0 + (t - 0.94) * 6.0; vA *= smoothstep(1.0, 0.97, t);
  vec4 q = viewMatrix * vec4(p, 1.0); q.xy += position.xy * s * step(0.001, vA); vU = position.xy; vSeed = aS.y * 20.0; gl_Position = projectionMatrix * q;
}`;
export const BUBBLE_FRAG = /* glsl */ `
varying vec2 vU; varying float vA, vSeed; uniform float uTime, uFade, uNight; ${VN}
void main(){
  float r = length(vU); if (r > 1.0) discard; float z = sqrt(1.0 - r * r), rim = pow(1.0 - z, 1.6);
  float film = 2.2 * z + vU.y * 0.9 + 1.4 * vn(vU * 1.8 + vec2(vSeed, uTime * 0.3)); vec3 c = 0.5 + 0.5 * cos(6.2832 * (film * vec3(1.0, 1.25, 1.5) * 0.7 + vec3(0.0, 0.33, 0.67)));
  float hi = smoothstep(0.16, 0.1, length((vU - vec2(-0.42, 0.48)) * vec2(1.0, 1.5))) + 0.5 * smoothstep(0.10, 0.05, length((vU - vec2(0.45, -0.52)) * vec2(1.4, 1.0)));
  float a = rim * 0.85 + 0.05; gl_FragColor = vec4((c * a + hi) * vA * mix(1.0, 0.4, uNight) * uFade, a * 0.45 * vA);
}`;

/** the inside of the big drum */
export const TUBE_VERT = /* glsl */ `varying vec3 vP; void main(){ vP = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`;
export const TUBE_FRAG = /* glsl */ `
varying vec3 vP; uniform float uFade, uKick, uTime, uBands[24]; ${VN}
void main(){
  float w = atan(vP.y, vP.x), k = w / 6.2832 * 24.0, r = length(vP.xy); vec3 c;
  if (vP.z < -23.9) {
    // the front with the round window, seen from inside
    if (r < 5.6) discard; float ring = smoothstep(5.6, 5.8, r) * smoothstep(6.6, 6.4, r); c = mix(vec3(0.30, 0.33, 0.37), vec3(0.055, 0.06, 0.07), ring) * (0.8 + 0.3 * sin(w * 2.0 + r)); c += vec3(1.0, 0.72, 0.74) * 0.35 * smoothstep(7.4, 6.5, r) * smoothstep(6.2, 6.7, r);
  } else {
    vec2 g = vec2(w / 6.2832 * 60.0, vP.z * 1.05), id = floor(g), f = fract(g) - 0.5; float hole = smoothstep(0.30, 0.24, length(f)), b = uBands[int(mod(id.x, 24.0))], on = step((-vP.z) / 24.0, b * 1.15);
    c = vec3(0.40, 0.44, 0.49) * (0.65 + 0.35 * sin(w * 3.0 + vP.z * 0.2)) * (0.9 + 0.2 * vn(vec2(w * 60.0, vP.z)));
    vec3 lamp = 0.5 + 0.5 * cos(6.2832 * (id.x / 24.0 + vec3(0.0, 0.33, 0.67))); c = mix(c, vec3(0.02) + lamp * on * (1.0 + 0.8 * uKick), hole);
    c *= 0.4 + 0.75 * smoothstep(2.0, -20.0, vP.z);
  }
  gl_FragColor = vec4(c * uFade, 1.0);
}`;
/** the cat outside, and the light of the shop behind it */
export const PEEK_VERT = /* glsl */ `attribute vec4 aC; varying vec3 vN, vW; varying vec4 vC; void main(){ vec4 p = modelMatrix * vec4(position, 1.0); vW = p.xyz; vN = mat3(modelMatrix) * normal; vC = aC; gl_Position = projectionMatrix * viewMatrix * p; }`;
export const PEEK_FRAG = /* glsl */ `varying vec3 vN, vW; varying vec4 vC; uniform float uFade; ${VN}
void main(){ vec3 n = normalize(vN), v = normalize(cameraPosition - vW); float f = pow(1.0 - max(dot(n, v), 0.0), 2.5); vec3 c = vC.rgb; if (vC.a < 1.5) { c *= (0.35 + 0.75 * max(dot(n, normalize(vec3(-0.3, 0.6, 0.7))), 0.0)) * (0.8 + 0.35 * vn(vW.xy * vec2(9.0, 3.0))); c = mix(c, c * 0.45, step(0.62, vn(vec2(vW.x * 1.5, vW.y * 0.55 + abs(vW.x) * 0.3)))); c += vec3(1.0, 0.6, 0.55) * f * 0.6; } gl_FragColor = vec4(c * uFade, 1.0); }`;
