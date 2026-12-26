import { ARM, BODY, NODES } from '../../airhead/sim';
import { HASH } from '../glsl';

const LIGHT = /* glsl */ `
uniform vec3 uSun, uFg, uAccent, uAccent2, uSkyA, uSkyB;
uniform float uNight, uTime, uKick;
vec3 sky(vec3 d){
  float h = clamp(d.y, 0.0, 1.0), s = max(dot(d, uSun), 0.0);
  vec3 day = mix(uSkyB, uSkyA, pow(h, 0.55));
  day = mix(day, vec3(1.0, 0.98, 0.92), smoothstep(0.9965, 0.9975, s) + 0.35 * pow(s, 60.0) + 0.18 * pow(s, 6.0));
  vec3 night = mix(uSkyA * 0.16 + 0.012, uSkyA * 0.03, pow(h, 0.5));
  return mix(day, night, uNight);
}`;

export const FIELD_FRAG = /* glsl */ `
varying vec2 vUv;
uniform vec3 uCamPos, uCamX, uCamY, uCamZ;
uniform float uTan, uAspect;
${HASH}${LIGHT}
void main(){
  vec2 uv = (vUv * 2.0 - 1.0) * vec2(uAspect, 1.0) * uTan;
  vec3 rd = normalize(uCamZ + uv.x * uCamX + uv.y * uCamY);
  vec3 col = sky(rd);
  if (uNight > 0.01 && rd.y > 0.0) {
    vec2 q = floor(rd.xz / (rd.y + 0.25) * 190.0);
    col += uFg * step(0.9965, hash21(q)) * uNight * (0.35 + 0.65 * hash21(q + 5.0)) * smoothstep(0.02, 0.2, rd.y);
  }
  // flat paper clouds, cut by a hard edge
  if (rd.y > 0.02) {
    vec2 c = rd.xz / (rd.y + 0.12) * 0.9 + vec2(uTime * 0.006, 0.0);
    float n = 0.0, a = 0.6; vec2 q = c;
    for (int i = 0; i < 4; i++) { vec2 g = floor(q), f = fract(q); f = f * f * (3.0 - 2.0 * f); n += a * mix(mix(hash21(g), hash21(g + vec2(1, 0)), f.x), mix(hash21(g + vec2(0, 1)), hash21(g + vec2(1, 1)), f.x), f.y); q = q * 2.1 + 4.0; a *= 0.45; }
    float m = smoothstep(0.66, 0.70, n) * smoothstep(0.03, 0.14, rd.y);
    col = mix(col, mix(mix(uSkyB, vec3(1.0), 0.65), uSkyA * 0.1, uNight), m * (0.85 - 0.3 * smoothstep(0.70, 0.95, n)));
  }
  if (rd.y < 0.0) {
    float t = uCamPos.y / -rd.y; vec3 p = uCamPos + rd * t;
    vec3 g = mix(uAccent2, uSkyB, 0.45) * 0.92;
    float w = fwidth(p.x) + fwidth(p.z);
    // mown stripes and a little grain
    g *= 0.93 + 0.07 * mix(smoothstep(-0.05, 0.05, sin(p.x * 0.98)), 0.5, smoothstep(0.4, 2.0, w));
    g *= 0.95 + 0.1 * mix(hash21(floor(p.xz * 14.0)), 0.5, smoothstep(0.03, 0.12, w));
    // at night every fan lights a pool around itself
    float row = floor(-p.z / 4.2 + 0.5), shift = mod(row, 2.0) * 2.25;
    vec2 cell_ = vec2(mod(p.x - shift + 2.25, 4.5) - 2.25, p.z + row * 4.2);
    float pool = exp(-dot(cell_, cell_) * 0.45) * step(-0.5, row) * step(row, 29.5) * step(abs(p.x), 19.0 + row * 2.4);
    g = mix(g, g * 0.06 + mix(uAccent2, uFg, 0.4) * g * pool * (0.45 + 0.5 * uKick), uNight);
    col = mix(g, sky(normalize(vec3(rd.x, 0.004, rd.z))), 1.0 - exp(-t * t * 0.00011));
  }
  gl_FragColor = vec4(col, 1.0);
}`;

export const TUBE_VERT = /* glsl */ `
#define NODES ${NODES}
uniform sampler2D tMoves;
uniform float uHead, uRows, uSims, uFat, uShadow, uRipple, uGiant;
uniform vec3 uSun2;
attribute vec4 aWho;   // x, z, yaw, size
attribute vec4 aKind;  // sim, delay in rows, mirror, colour
attribute vec3 aPart;  // part (0 body, 1 left, 2 right, 3 hair, 4 fan), along, around
varying vec3 vP, vN, vPart; varying float vAir, vColor, vMirror;
vec4 cell(int n, float late, int k){
  float row = aKind.x * uRows + mod(uHead - late + uRows * 4.0, uRows);
  return texelFetch(tMoves, ivec2(n * 2 + k, int(row)), 0);
}
vec4 cat(vec4 a, vec4 b, vec4 c, vec4 d, float t){ return 0.5 * (2.0 * b + (c - a) * t + (2.0 * a - 5.0 * b + 4.0 * c - d) * t * t + (3.0 * b - a - 3.0 * c + d) * t * t * t); }
void main(){
  float part = aPart.x, u = aPart.y, an = aPart.z, late = min(floor(aKind.y * uRipple), uRows - 14.0);
  vec3 p, n; float air = 1.0;
  if (part > 3.5) { p = position; n = normal; }
  else {
    bool arm = part > 0.5 && part < 2.5;
    float hairLag = part > 2.5 ? floor(u * 8.0) : 0.0;
    float f = part > 2.5 ? ${(BODY - 1).toFixed(1)} : arm ? u * ${ARM.toFixed(1)} : u * ${(BODY - 1).toFixed(1)};
    int base = arm ? (part < 1.5 ? ${BODY} : ${BODY + ARM}) : 0, count = arm ? ${ARM} : ${BODY};
    if (arm) f -= 1.0;
    float i0 = floor(min(f, float(count) - 1.001)); float t = f - i0; int i = int(i0);
    #define N(k) (arm && (k) < 0 ? cell(${9}, late, 0) : cell(base + clamp(k, 0, count - 1), late + hairLag, 0))
    vec4 a = N(i - 1), b = N(i), c = N(i + 1), d = N(i + 2), m = cat(a, b, c, d, t), m2 = cat(a, b, c, d, t + 0.05);
    vec3 T = normalize(m2.xyz - m.xyz + vec3(0.0, 1e-4, 0.0));
    if (i0 >= float(count) - 2.0 && t > 0.9) T = normalize(c.xyz - b.xyz + vec3(0.0, 1e-4, 0.0));
    vec3 F = normalize(mix(cell(base + max(i, 0), late + hairLag, 1).xyz, cell(base + clamp(i + 1, 0, count - 1), late + hairLag, 1).xyz, t));
    F = normalize(F - T * dot(F, T)); vec3 S = cross(T, F);
    air = clamp(m.w, 0.0, 1.0);
    if (part > 2.5) { // streamers from the crown: they trail where the head was a moment ago
      vec3 out_ = S * sin(an) + F * cos(an), tip = cell(${BODY - 1}, late, 0).xyz;
      float w = position.x;
      p = mix(tip, m.xyz, 0.75) + T * (0.1 + u * 0.55) + out_ * (0.24 + u * 0.4) - vec3(0.0, u * u * 0.5, 0.0) + normalize(cross(out_, T)) * w * (1.0 - u * 0.7);
      n = out_;
    } else {
      float r = arm ? 0.17 * (0.9 + 0.25 * u) : mix(0.44, 0.36, u);
      // half-empty cloth wrinkles across the tube
      float slack = 1.0 - air, wr = sin(u * (arm ? 40.0 : 74.0) + sin(an * 2.0) * 1.3) * slack;
      r *= (0.72 + 0.28 * smoothstep(0.0, 0.5, air)) * uFat * (1.0 + 0.09 * wr);
      float cap = 0.0;
      if (!arm) { float e = clamp((u - 0.95) / 0.05, 0.0, 1.0); r *= sqrt(max(1.0 - e * e, 0.0)); cap = e * e; }
      vec3 out_ = S * sin(an) + F * cos(an) * mix(0.72, 1.0, smoothstep(0.0, 0.6, air));
      p = m.xyz + out_ * r;
      n = normalize(mix(normalize(S * sin(an) * 0.8 + F * cos(an)) - T * cos(u * (arm ? 40.0 : 74.0) + sin(an * 2.0) * 1.3) * slack * 0.45, T, cap));
    }
  }
  p.x *= aKind.z; n.x *= aKind.z;
  float cs = cos(aWho.z), sn = sin(aWho.z);
  p.xz = mat2(cs, -sn, sn, cs) * p.xz; n.xz = mat2(cs, -sn, sn, cs) * n.xz;
  if (aKind.w > 1.5) p *= uGiant;
  p *= aWho.w; p.xz += aWho.xy;
  if (uShadow > 0.5) { p -= uSun2 * (p.y / max(uSun2.y, 0.05)); p.y = 0.01; }
  vP = p; vN = n; vPart = aPart; vAir = air; vColor = aKind.w; vMirror = aKind.z;
  gl_Position = projectionMatrix * viewMatrix * vec4(p, 1.0);
}`;

export const TUBE_FRAG = /* glsl */ `
varying vec3 vP, vN, vPart; varying float vAir, vColor, vMirror;
uniform vec3 uEye; uniform float uMouth, uShadow, uBlink;
${LIGHT}
float ell(vec2 p, vec2 r){ return (length(p / r) - 1.0) * min(r.x, r.y); }
void main(){
  vec3 V = normalize(uEye - vP), n = normalize(vN);
  float dist = length(uEye - vP), haze = (1.0 - exp(-dist * dist * 0.00011)) * (vColor > 1.5 ? 0.5 : 1.0);
  vec3 air = sky(normalize(vec3(-V.x, 0.004, -V.z)));
  if (uShadow > 0.5) { // drawn with MIN blending, so overlapping shadows do not add up
    vec3 g = mix(uAccent2, uSkyB, 0.45) * vec3(0.42, 0.42, 0.5);
    gl_FragColor = vec4(mix(mix(g, air, haze), vec3(9.0), uNight), 1.0);
    return;
  }
  if (dot(n, V) < 0.0) n = -n;
  float c = vColor, part = vPart.x, u = vPart.y;
  vec3 base = c > 1.5 ? uAccent : c < 0.34 ? uAccent : c < 0.60 ? uFg : c < 0.82 ? uAccent2 : mix(uAccent, uSkyA, 0.7);
  vec3 trim = c > 1.5 ? uFg : c < 0.34 ? uFg : c < 0.60 ? uAccent : c < 0.82 ? uFg : uAccent2, ink = uAccent * 0.08 + 0.02;
  if (part > 2.5 && part < 3.5) base = trim;
  if (part > 0.5 && part < 2.5 && u > 0.86) base = trim;
  if (part < 0.5) {
    if (abs(u - 0.60) < 0.012 || abs(u - 0.57) < 0.006) base = trim;
    float an = atan(sin(vPart.z), cos(vPart.z));
    vec2 q = vec2(an * 0.42, (u - 0.87) * 6.0);          // the printed face, in units of the tube
    if (abs(an) < 1.5) {
      float aa = fwidth(q.x) + fwidth(q.y), side = abs(q.x);
      float eye = ell(vec2(side - 0.17, q.y - 0.16), vec2(0.12, 0.16 * uBlink));
      base = mix(base, vec3(0.97), smoothstep(aa, 0.0, eye));
      base = mix(base, ink, smoothstep(aa, 0.0, max(eye, length(vec2(side - 0.15, q.y - 0.13)) - 0.065)));
      float open = 0.05 + uMouth * 0.2, my = q.y + 0.16 - side * side * 1.1;
      float mouth = max(ell(vec2(q.x, my + open * 0.4), vec2(0.27, open + 0.06)), my - 0.02);
      base = mix(base, ink, smoothstep(aa, 0.0, mouth));
      base = mix(base, uAccent * 0.9 + 0.06, smoothstep(aa, 0.0, max(mouth, ell(vec2(q.x, my + open * 0.95), vec2(0.15, 0.09)))));
    }
  }
  if (part > 3.5) base = ink + 0.05;
  float sun = dot(n, uSun), lit = max(sun, 0.0), through = max(-sun, 0.0) * step(part, 3.5);
  float soft = 0.5 + 0.5 * n.y;
  vec3 col = base * (0.34 + 0.22 * soft + 0.62 * lit) + base * base * through * 0.62;   // nylon: the sun shines through it
  vec3 h = normalize(uSun + V);
  col += vec3(1.0, 0.97, 0.9) * pow(max(dot(n, h), 0.0), 40.0) * 0.28;
  col = mix(col, air, pow(1.0 - max(dot(n, V), 0.0), 4.0) * 0.35);
  // night: a lamp in every fan, brighter with the air that passes
  float lamp = part > 3.5 ? 0.1 : (0.35 + 1.25 * exp(-u * (part > 0.5 ? 0.4 : 1.6))) * (0.35 + 0.75 * vAir) * (0.8 + 0.5 * uKick);
  vec3 dark = base * (lamp * (0.65 + 0.35 * max(dot(n, V), 0.0)) + 0.03);
  col = mix(col, dark, uNight);
  gl_FragColor = vec4(mix(col, air, haze), 1.0);
}`;
