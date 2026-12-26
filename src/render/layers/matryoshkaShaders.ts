const BRUSH = /* glsl */ `
uniform float uTime, uBeat, uKick, uNight, uBands[24];
const float TAU = 6.2831853;
float hash11(float p){ p = fract(p * .1031); p *= p + 33.33; p *= p + p; return fract(p); }
float hash21(vec2 p){ vec3 p3 = fract(vec3(p.xyx) * .1031); p3 += dot(p3, p3.yzx + 33.33); return fract((p3.x + p3.y) * p3.z); }
float vn(vec2 p){ vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f); return mix(mix(hash21(i), hash21(i + vec2(1, 0)), f.x), mix(hash21(i + vec2(0, 1)), hash21(i + vec2(1, 1)), f.x), f.y); }
vec2 rot(vec2 p, float a){ float c = cos(a), s = sin(a); return vec2(c * p.x - s * p.y, s * p.x + c * p.y); }
/** a drop-shaped petal from 0 to l along +y */
float petal(vec2 p, float l, float w){ float t = clamp(p.y / l, 0.0, 1.0); return max(abs(p.x) - w * sin(3.1416 * pow(t, 0.72)), max(-p.y, p.y - l)) * 0.8; }
/** One Gzhel flower: x how much paint, y how dark. The brush is loaded on one side, so every petal goes from dark to light. */
vec2 bloom(vec2 p, float n, float r, float aa){
  vec2 o = vec2(0.0); float a = atan(p.x, p.y), k = TAU / n;
  for (int j = 0; j < 2; j++) { float off = j == 0 ? 0.0 : 0.5 * k, b = mod(a + off + 0.5 * k, k) - 0.5 * k, l = length(p); vec2 q = vec2(sin(b), cos(b)) * l; float R = j == 0 ? r : r * 0.66, w = R * 2.1 / n * 1.25, d = petal(q, R, w), m = smoothstep(aa, -aa, d); if (j == 1) o *= 1.0 - smoothstep(aa * 2.5, 0.0, d); float side = clamp(0.5 + 0.5 * q.x / w, 0.0, 1.0); o = mix(o, vec2(1.0, 0.12 + 0.88 * side * side + 0.25 * smoothstep(0.5, 0.0, l / R)), m); }
  float c = smoothstep(aa, -aa, length(p) - r * 0.15); return mix(o, vec2(1.0, 0.0), c * step(length(p), r * 0.10) ) ;
}
vec2 over(vec2 a, vec2 b){ return mix(a, vec2(max(a.x, b.x), b.y), b.x); }
vec2 leaf(vec2 p, float l, float w, float aa){ float m = smoothstep(aa, -aa, petal(p, l, w)); m *= smoothstep(0.0, aa * 1.5, abs(p.x) - 0.012 * l); return vec2(m, 0.25 + 0.7 * clamp(0.5 + 0.5 * p.x / w, 0.0, 1.0)); }`;

const STUDIO = /* glsl */ `
/** lacquer in a photo studio: two soft boxes and a white room */
vec3 gloss(vec3 c, vec3 n, vec3 v, float shine){
  vec3 r = reflect(-v, n), l = normalize(vec3(-0.5, 0.75, 0.7)); float nv = max(dot(n, v), 0.0), day = 1.0 - uNight;
  vec3 o = c * (mix(vec3(0.20, 0.28, 0.55), vec3(0.50, 0.53, 0.62), day) + mix(vec3(0.30, 0.42, 0.78), vec3(0.92, 0.86, 0.76), day) * (0.35 + 0.65 * max(dot(n, l), 0.0)) - 0.22 * day * max(-n.y, 0.0));
  float box = smoothstep(0.02, 0.05, 0.20 - abs(r.x + 0.55)) * smoothstep(0.02, 0.06, 0.34 - abs(r.y - 0.52)) * step(0.0, r.z), strip = smoothstep(0.02, 0.05, 0.05 - abs(r.x - 0.78)) * smoothstep(0.02, 0.1, 0.6 - abs(r.y - 0.25));
  return o + shine * (vec3(box * 0.62 + strip * 0.30) * mix(0.30, 1.0, day) + (0.05 + 0.5 * pow(1.0 - nv, 4.0)) * mix(vec3(0.10, 0.18, 0.45), vec3(0.75, 0.84, 1.0), day));
}`;

export const DOLL_VERT = /* glsl */ `
attribute vec4 aD; attribute float aWood; varying vec2 vQ; varying float vWood, vR; varying vec3 vN, vW; varying vec4 vD;
void main(){
  vQ = vec2(uv.x, position.y); vR = length(position.xz); vWood = aWood; vD = aD; vec4 w = modelMatrix * instanceMatrix * vec4(position, 1.0); vW = w.xyz;
  mat3 m = mat3(modelMatrix) * mat3(instanceMatrix); vec3 s = vec3(dot(m[0], m[0]), dot(m[1], m[1]), dot(m[2], m[2])); vN = m * (normal / s); gl_Position = projectionMatrix * viewMatrix * w;
}`;

export const DOLL_FRAG = /* glsl */ `
varying vec2 vQ; varying float vWood, vR; varying vec3 vN, vW; varying vec4 vD; uniform float uFade, uMirror; ${BRUSH} ${STUDIO}
float aa; void ink(inout vec3 c, float d, vec3 k){ c = mix(c, k, smoothstep(aa, -aa, d)); }
float oval(vec2 p, vec2 r){ float k = length(p / r); return (k - 1.0) * min(r.x, r.y); }
float box(vec2 p, vec2 b, float r){ vec2 q = abs(p) - b + r; return length(max(q, 0.0)) + min(max(q.x, q.y), 0.0) - r; }
float seg(vec2 p, vec2 a, vec2 b, float r){ vec2 k = p - a, l = b - a; return length(k - l * clamp(dot(k, l) / dot(l, l), 0.0, 1.0)) - r; }
const vec3 GOLD = vec3(0.95, 0.55, 0.10), BLACK = vec3(0.015, 0.012, 0.02), WHITE = vec3(0.92, 0.88, 0.80), ROSE = vec3(0.85, 0.05, 0.09), LEAF = vec3(0.04, 0.34, 0.12);
void rose(inout vec3 c, vec2 p, float r, vec3 k){
  float a = atan(p.x, p.y), l = length(p); ink(c, l - r * (0.93 + 0.09 * abs(sin(a * 4.0))), k * 0.55); ink(c, l - r * (0.80 + 0.08 * abs(sin(a * 3.5 + 1.0))), k); ink(c, length(p - vec2(0.0, 0.06 * r)) - r * (0.52 + 0.05 * abs(sin(a * 3.0))), k * 0.55); ink(c, length(p - vec2(0.0, 0.10 * r)) - r * 0.42, mix(k, vec3(1.0), 0.35)); ink(c, length(p - vec2(0.0, 0.14 * r)) - r * 0.17, GOLD);
  vec2 q = vec2(abs(fract(a / TAU * 8.0) - 0.5) / 8.0 * TAU * l, l - r * 0.68); ink(c, length(q * vec2(1.0, 0.45)) - r * 0.035, WHITE);
}
void leaves(inout vec3 c, vec2 p, float r, float n, vec3 k){ float a = atan(p.x, p.y), t = TAU / n, b = mod(a + 0.5 * t, t) - 0.5 * t, l = length(p); vec2 q = vec2(sin(b), cos(b)) * l; float d = petal(q - vec2(0.0, r * 0.75), r * 0.95, r * 0.26); ink(c, d, k); ink(c, max(d, abs(q.x) - 0.005), mix(k, GOLD, 0.8)); }
void eye(inout vec3 c, vec2 g, float shut, vec3 iris){
  float h = mix(0.052, 0.004, shut); ink(c, oval(g, vec2(0.075, h + 0.008)), BLACK); ink(c, oval(g + vec2(0.0, 0.008), vec2(0.066, h)), WHITE);
  if (shut < 0.7) { ink(c, max(length(g) - 0.042, oval(g + vec2(0.0, 0.008), vec2(0.066, h))), iris); ink(c, max(length(g) - 0.023, abs(g.y) - h), BLACK); ink(c, length(g - vec2(-0.012, 0.014)) - 0.009, vec3(1.0)); }
  for (int i = 0; i < 3; i++) { float s = -0.03 + 0.045 * float(i); vec2 b = vec2(s, mix(h * sqrt(max(0.0, 1.0 - s * s / 0.0056)), -0.004, shut)); ink(c, seg(g, b, b + vec2(0.018 + s * 0.35, mix(0.035, -0.032, shut)), 0.004), BLACK); }
}
void mouth(inout vec3 c, vec2 p, float open, float w, vec3 lip){ vec2 r = vec2(w * (1.0 - 0.25 * open), 0.022 + 0.085 * open); float d = oval(p, r); ink(c, d, lip); float e = oval(p, r - vec2(0.02, 0.017)); ink(c, e, vec3(0.10, 0.005, 0.015)); if (open > 0.12) { ink(c, max(e, 0.55 * r.y - p.y), WHITE); ink(c, max(e, length(p + vec2(0.0, r.y)) - 0.6 * w * 0.9), vec3(0.85, 0.16, 0.17)); } }
vec3 cloth(float s){ return s < 0.17 ? vec3(0.80, 0.03, 0.05) : s < 0.34 ? vec3(0.95, 0.42, 0.02) : s < 0.51 ? vec3(0.02, 0.33, 0.24) : s < 0.68 ? vec3(0.62, 0.04, 0.32) : s < 0.85 ? vec3(0.95, 0.65, 0.05) : vec3(0.05, 0.17, 0.62); }
void main(){
  vec3 n = normalize(vN), v = normalize(cameraPosition - vW), c; if (dot(n, v) < 0.0) n = -n;
  float shine = 1.0;
  if (vWood > 0.5) { float g = vn(vec2(vQ.x * 9.0, vQ.y * 3.0)) + 0.4 * vn(vec2(vQ.x * 60.0, vQ.y * 4.0)); c = mix(vec3(0.72, 0.42, 0.18), vec3(0.90, 0.62, 0.32), g); shine = 0.12; }
  else {
    float a = (vQ.x - 0.5) * TAU, y = vQ.y, kind = floor(vD.x + 0.5), seed = vD.y, sing = clamp(vD.z, 0.0, 1.0); vec2 p = vec2(a * max(vR, 0.2), y), g = vec2(abs(p.x), y);
    aa = max(fwidth(y), fwidth(p.x)) * 0.8 + 0.0008;
    float wink = step(0.965, fract(uTime * 0.21 + seed * 7.3)), shut = max(wink, uNight * (1.0 - vD.w)); vec2 f = vec2(a * 0.5, y - 1.62), h = vec2(abs(f.x) , f.y); float nap = uNight * (1.0 - vD.w); sing *= 1.0 - 0.8 * nap;
    if (kind < 0.5) { // babushka
      vec3 dress = cloth(seed), scarf = cloth(fract(seed + 0.37)); c = dress; float b = 6.0;
      { float s = floor(a / TAU * b + 0.5); vec2 q = vec2((a / TAU * b - s) * TAU / b * vR, y - 0.70); if (abs(s) > 0.5) { leaves(c, q, 0.13, 5.0, LEAF); rose(c, q, 0.15, scarf); } }
      float ap = oval(p - vec2(0.0, 0.66), vec2(0.42, 0.50)); ink(c, ap - 0.03, GOLD); ink(c, ap, WHITE); if (ap < 0.0) { vec2 q = p - vec2(0.0, 0.68); leaves(c, q, 0.22, 7.0, LEAF); rose(c, q, 0.225 + 0.02 * uKick, dress); vec2 d = g - vec2(0.24, 0.34); rose(c, d, 0.07, scarf); d = g - vec2(0.22, 1.0); rose(c, d, 0.055, scarf); }
      if (y > 1.24) { c = scarf; vec2 q = vec2(a * 5.0, (y - 1.24) * 9.0); q.x += 0.5 * mod(floor(q.y), 2.0); q = fract(q) - 0.5; ink(c, (length(q) - 0.17) * 0.1, WHITE); ink(c, (length(q) - 0.08) * 0.1, GOLD); }
      ink(c, max(abs(y - 1.24) - 0.018, 0.12 - g.x), GOLD); vec2 k = g - vec2(0.0, 1.245); ink(c, petal(rot(k, 2.25), 0.27, 0.075) - 0.012, GOLD); ink(c, petal(rot(k, 2.25), 0.27, 0.075), scarf); ink(c, length(k) - 0.05, GOLD);
      float face = oval(f, vec2(0.36, 0.31)); ink(c, face - 0.028, GOLD); ink(c, face, vec3(0.96, 0.63, 0.43));
      if (face < 0.0) { ink(c, max(face, -oval(h - vec2(0.0, -0.19), vec2(0.42, 0.36))), vec3(0.28, 0.09, 0.02)); ink(c, max(face, seg(f, vec2(0.0, 0.17), vec2(0.0, 0.40), 0.004)), vec3(0.6, 0.25, 0.08)); c = mix(c, vec3(0.93, 0.16, 0.13), 0.75 * smoothstep(0.085, 0.02, length(h - vec2(0.215, -0.09)))); }
      eye(c, h - vec2(0.13, 0.025), shut, vec3(0.05, 0.28, 0.62)); ink(c, min(seg(h, vec2(0.065, 0.118 + 0.03 * sing), vec2(0.13, 0.135 + 0.03 * sing), 0.007), seg(h, vec2(0.13, 0.135 + 0.03 * sing), vec2(0.195, 0.108 + 0.02 * sing), 0.006)), vec3(0.25, 0.08, 0.02)); ink(c, seg(h, vec2(0.0, -0.075), vec2(0.018, -0.07), 0.006), vec3(0.80, 0.33, 0.20)); mouth(c, f - vec2(0.0, -0.17), sing, 0.075, ROSE);
    } else if (kind < 1.5) { // cat
      vec3 fur = vec3(0.98, 0.42, 0.06), dark = vec3(0.62, 0.17, 0.02); c = fur; float w = abs(fract(y * 6.5 + 0.10 * cos(a * 2.0)) - 0.5); if (g.x > 0.33 || y > 1.85) ink(c, (0.32 - w) * 0.12, dark);
      ink(c, oval(p - vec2(0.0, 0.62), vec2(0.36, 0.50)), WHITE); vec2 q = rot(p - vec2(0.0, 0.62), -0.5); ink(c, min(oval(q, vec2(0.16, 0.075)), max(abs(q.x + 0.20) - 0.06, abs(q.y) - 0.09 * smoothstep(-0.14, -0.27, q.x))), vec3(0.05, 0.35, 0.72)); ink(c, length(q - vec2(0.10, 0.015)) - 0.013, WHITE); ink(c, max(abs(fract(q.x * 14.0) - 0.5) / 14.0 - 0.006, oval(q, vec2(0.09, 0.055))), WHITE);
      vec2 e = rot(h - vec2(0.27, 0.20), -0.45); ink(c, max(abs(e.x) * 1.7 + e.y - 0.17, -e.y - 0.05) * 0.6, dark); ink(c, max(abs(e.x) * 1.7 + e.y - 0.10, -e.y - 0.03) * 0.6, vec3(0.98, 0.45, 0.45));
      ink(c, oval(h - vec2(0.075, -0.14), vec2(0.115, 0.095)), WHITE); if (sing > 0.1) mouth(c, f - vec2(0.0, -0.21), sing, 0.07, vec3(0.45, 0.05, 0.05)); else ink(c, abs(length(h - vec2(0.045, -0.145)) - 0.045) - 0.006 + step(-0.145, h.y), dark); ink(c, max(abs(f.x) * 0.8 - f.y - 0.12, f.y + 0.065) * 0.7, vec3(0.90, 0.20, 0.25));
      for (int i = 0; i < 3; i++) { float k = float(i) - 1.0; ink(c, seg(h, vec2(0.13, -0.13 + k * 0.03), vec2(0.36, -0.12 + k * 0.075 + 0.02 * sin(uTime * 5.0 + k)), 0.004), BLACK); }
      vec2 z = h - vec2(0.15, 0.04); float s = mix(0.075, 0.006, shut); ink(c, oval(z, vec2(0.085, s)) - 0.012, BLACK); ink(c, oval(z, vec2(0.085, s)), vec3(0.72, 0.88, 0.10)); if (shut < 0.5) { ink(c, oval(z, vec2(0.016 + 0.03 * uKick, 0.066)), BLACK); ink(c, length(z - vec2(-0.02, 0.025)) - 0.011, vec3(1.0)); }
      ink(c, abs(y - 1.25) - 0.045, vec3(0.03, 0.24, 0.62)); ink(c, length(p - vec2(0.0, 1.18)) - 0.075, GOLD); ink(c, min(length(p - vec2(0.0, 1.16)) - 0.016, seg(p, vec2(0.0, 1.10), vec2(0.0, 1.16), 0.006)), BLACK);
    } else if (kind < 2.5) { // astronaut
      c = vec3(0.86, 0.88, 0.90); ink(c, abs(g.x - 0.62) - 0.05, vec3(0.95, 0.33, 0.03)); ink(c, abs(y - 1.27) - 0.05, vec3(0.45, 0.50, 0.56)); ink(c, abs(y - 1.27) - 0.012, vec3(0.95, 0.33, 0.03));
      float d = box(f - vec2(0.0, -0.01), vec2(0.37, 0.25), 0.2); ink(c, d - 0.045, vec3(0.50, 0.55, 0.60)); ink(c, d, vec3(0.012, 0.025, 0.10)); if (d < 0.0) { c += 0.6 * step(0.985, hash21(floor(f * 60.0) + floor(uTime * 0.5))) * vec3(1.0); float s = f.y + 0.11 + 0.11 * sing * sin(f.x * 26.0 + uTime * 9.0) * cos(f.x * 4.0); ink(c, max(abs(s) - 0.009, d + 0.05), vec3(0.15, 0.95, 0.75)); vec2 z = h - vec2(0.13, 0.06); ink(c, shut > 0.5 ? seg(z, vec2(-0.05, 0.0), vec2(0.05, 0.0), 0.009) : oval(z, vec2(0.04, 0.062)), vec3(0.15, 0.95, 0.75)); }
      float b = box(p - vec2(0.0, 0.78), vec2(0.30, 0.21), 0.05); ink(c, b, vec3(0.32, 0.37, 0.44)); if (b < 0.0) { vec2 q = (p - vec2(0.0, 0.78)) / 0.115, i = floor(q + 0.5); ink(c, (length(q - i) - 0.33) * 0.115, abs(i.x) < 2.5 && abs(i.y) < 1.5 ? (hash21(i + floor(uBeat * 2.0)) > 0.5 ? cloth(hash21(i + 3.0)) * 1.3 : vec3(0.08)) : c); }
      ink(c, min(abs(length(g - vec2(0.30, 0.42)) - 0.16) - 0.03, 1.0), vec3(0.45, 0.50, 0.56)); ink(c, abs(y - 0.13) - 0.05, vec3(0.05, 0.17, 0.62));
    } else if (kind < 3.5) { // skeleton
      c = BLACK * 1.5 + vec3(0.02, 0.0, 0.03); { float s = floor(a / TAU * 7.0 + 0.5); vec2 q = vec2((a / TAU * 7.0 - s) * TAU / 7.0 * vR, y - 0.28); leaves(c, q, 0.10, 5.0, LEAF * 1.6); rose(c, q, 0.115, cloth(fract(s * 0.37 + 0.2)) * 1.1); }
      ink(c, seg(p, vec2(0.0, 0.5), vec2(0.0, 1.3), 0.03), WHITE); { float s = y - 0.25 * g.x * g.x + 0.02 * uKick, k = floor(s * 8.0); float d = abs(fract(s * 8.0) - 0.5) / 8.0 - 0.024; if (k > 4.5 && k < 9.5) ink(c, max(d, g.x - 0.16 - 0.055 * (k - 3.0) * step(k, 7.5) - 0.18 * step(7.5, k)), WHITE); }
      float jaw = 0.10 * sing; float s = min(oval(f - vec2(0.0, 0.07), vec2(0.36, 0.27)), box(f - vec2(0.0, -0.15), vec2(0.19, 0.09), 0.06)); ink(c, s, WHITE); ink(c, box(f - vec2(0.0, -0.265 - jaw * 0.6), vec2(0.165, 0.035 + 0.01), 0.03), WHITE); ink(c, box(f - vec2(0.0, -0.225 - jaw * 0.25), vec2(0.15, 0.006 + jaw * 0.42), 0.005), BLACK); ink(c, max(abs(fract(f.x * 17.0) - 0.5) / 17.0 - 0.003, box(f - vec2(0.0, -0.18), vec2(0.15, 0.035), 0.0)), BLACK);
      vec2 z = h - vec2(0.155, 0.045); float t = atan(z.x, z.y); ink(c, length(z) - 0.115 - 0.014 * abs(sin(t * 5.0)), cloth(fract(seed + 0.1)) * 1.1); ink(c, length(z) - 0.085, BLACK); if (shut < 0.5) ink(c, length(z) - 0.026 - 0.02 * uKick, vec3(1.0, 0.55, 0.05)); ink(c, max(h.x * 0.9 + f.y + 0.045, -f.y - 0.125) * 0.7, BLACK); rose(c, f - vec2(0.0, 0.245), 0.075, ROSE); ink(c, petal(rot(h - vec2(0.05, 0.25), -1.3), 0.13, 0.03), LEAF * 1.4);
    } else if (kind < 4.5) { // robot
      c = vec3(0.08, 0.48, 0.50) * (0.92 + 0.1 * vn(p * vec2(3.0, 40.0))); ink(c, abs(abs(y - 0.66) - 0.42) - 0.012, vec3(0.03, 0.18, 0.20)); { float s = fract(a * 4.0) - 0.5; ink(c, length(vec2(s / 4.0 * vR, abs(y - 0.66) - 0.36)) - 0.022, GOLD); ink(c, length(vec2(s / 4.0 * vR, y - 1.27)) - 0.022, GOLD); }
      float d = box(f - vec2(0.0, -0.01), vec2(0.38, 0.27), 0.05); ink(c, d, vec3(0.62, 0.68, 0.68)); ink(c, abs(d + 0.02) - 0.004, vec3(0.2, 0.26, 0.26)); vec2 z = h - vec2(0.165, 0.085); ink(c, box(z, vec2(0.10, 0.085), 0.02), BLACK); vec2 i = floor(z * 62.0); if (box(z, vec2(0.085, 0.07), 0.0) < 0.0) { float on = shut > 0.5 ? step(abs(i.y), 0.5) : step(length((i + 0.5) / 62.0), 0.052 + 0.02 * uKick); c = mix(c, vec3(1.0, 0.30, 0.02), on * step(length(fract(z * 62.0) - 0.5), 0.42)); }
      vec2 m = f - vec2(0.0, -0.155); ink(c, box(m, vec2(0.26, 0.075), 0.015), BLACK); if (box(m, vec2(0.24, 0.06), 0.0) < 0.0) { float x = (m.x + 0.24) / 0.48 * 12.0; float b = uBands[int(clamp(floor(x), 0.0, 11.0)) * 2] * (1.0 - nap); vec2 q = abs(fract(vec2(x, (m.y + 0.06) / 0.12 * 6.0)) - 0.5); if (max(q.x, q.y) < 0.40 && (m.y + 0.06) / 0.12 < 0.12 + b) c = mix(vec3(0.1, 0.9, 0.3), vec3(1.0, 0.25, 0.02), (m.y + 0.06) / 0.12) * 1.1; }
      vec2 q = p - vec2(0.0, 0.70); ink(c, length(q) - 0.235, GOLD); ink(c, length(q) - 0.20, WHITE); float t = atan(q.x, q.y); ink(c, max(abs(fract(t * 3.0) - 0.5) / 3.0 * length(q) - 0.007, abs(length(q) - 0.165) - 0.02), BLACK); float r = -1.9 + 3.8 * sing; ink(c, seg(q, vec2(0.0), 0.15 * vec2(sin(r), cos(r)), 0.012), ROSE); ink(c, length(q) - 0.028, BLACK);
    } else { // alien
      c = vec3(0.22, 0.75, 0.14); { vec2 q = vec2(a * 3.0, y * 5.0), i = floor(q); vec2 o = q - i - 0.3 - 0.4 * vec2(hash21(i), hash21(i + 9.0)); ink(c, (length(o) - 0.10 - 0.16 * hash21(i + 4.0)) * 0.2, vec3(0.08, 0.48, 0.12)); }
      ink(c, y - 0.98 - 0.05 * sin(a * 8.0 + uBeat * 3.1416), vec3(0.42, 0.06, 0.62)); for (int k = 0; k < 2; k++) { float s = float(k); vec2 q = p - vec2(0.0, 0.62); float r = length(q), t = atan(q.y, q.x) + s * 3.1416; float w = abs(fract((t - log(max(r, 0.02)) * 3.2 + uTime * 1.2) / TAU) - 0.5) * TAU * r / 3.4; ink(c, max(0.55 * r + 0.0 - w * 0.0 - 0.9, max(w - r * 0.16, r - 0.36)), k == 0 ? vec3(0.98, 0.45, 0.85) : vec3(1.0, 0.75, 0.10)); }
      vec3 iris = vec3(0.92, 0.10, 0.40); for (int k = 0; k < 3; k++) { vec2 o = k == 0 ? vec2(0.0, 0.16) : vec2(k == 1 ? -0.17 : 0.17, 0.0); vec2 z = f - o; float R = 0.115 - 0.012 * float(k); ink(c, length(z) - R - 0.014, vec3(0.05, 0.26, 0.06)); ink(c, length(z) - R, shut > 0.5 ? vec3(0.13, 0.55, 0.10) : WHITE); if (shut > 0.5) ink(c, abs(length(z - vec2(0.0, 0.07)) - 0.11) - 0.007 + step(0.0, z.y), BLACK); else { vec2 w = z - 0.035 * vec2(sin(uBeat * 1.57), cos(uBeat * 0.785)); ink(c, length(w) - 0.055, iris); ink(c, length(w) - 0.03, BLACK); ink(c, length(w - vec2(-0.015, 0.018)) - 0.011, vec3(1.0)); } }
      mouth(c, f - vec2(0.0, -0.185), 0.25 + 0.75 * sing, 0.15, vec3(0.42, 0.06, 0.62));
    }
    ink(c, y - 0.055, BLACK); ink(c, abs(y - 0.075) - 0.012, GOLD);
  }
  c = gloss(c, n, v, shine); if (vWood > 0.5) c *= 0.55 + 0.45 * smoothstep(0.0, 0.9, vQ.y);
  // the one that cannot sleep holds the warm light
  if (vD.w > 0.5) c += uNight * (vWood > 0.5 ? 0.0 : 1.0) * c * vec3(2.3, 1.3, 0.45);
  if (uMirror > 0.5) c = mix(vec3(0.60, 0.70, 0.90) * mix(1.0, 0.12, uNight), c, 0.35 * smoothstep(-1.8, 0.0, vW.y));
  gl_FragColor = vec4(c * uFade, 1.0);
}`;

/** petals that burst out of the seam when a doll opens */
export const PETAL_VERT = /* glsl */ `
attribute vec4 aS; uniform float uBurst, uTurn; varying vec2 vP; varying float vK, vL;
void main(){
  float t = uBurst, a = aS.x * 6.2831853, s = fract(aS.w + uTurn * 0.618); vec3 d = vec3(cos(a), 0.15 + 0.9 * aS.y, sin(a)) * (1.5 + 4.5 * s), c = vec3(0.0, 1.5, 0.0) + d * (1.0 - exp(-3.2 * t)) + vec3(0.0, -2.6 * t * t, 0.0);
  float w = a * 3.0 + t * (6.0 + 9.0 * aS.z), k = t * (5.0 + 8.0 * s) + a; mat3 m = mat3(cos(w), sin(w), 0.0, -sin(w), cos(w), 0.0, 0.0, 0.0, 1.0) * mat3(1.0, 0.0, 0.0, 0.0, cos(k), sin(k), 0.0, -sin(k), cos(k));
  vP = position.xy; vK = aS.z; vL = 0.55 + 0.45 * abs(cos(k)); gl_Position = projectionMatrix * viewMatrix * vec4(c + m * position * (0.13 + 0.12 * aS.w) * smoothstep(1.0, 0.75, t) * step(0.001, t), 1.0);
}`;
export const PETAL_FRAG = /* glsl */ `varying vec2 vP; varying float vK, vL; uniform float uFade; void main(){ float t = 0.5 + 0.5 * vP.y; if (abs(vP.x) > 0.62 * sin(3.1416 * pow(t, 0.7))) discard; vec3 c = vK < 0.5 ? mix(vec3(0.02, 0.10, 0.60), vec3(0.45, 0.65, 1.0), 0.5 + 0.8 * vP.x) : vK < 0.75 ? vec3(0.85, 0.05, 0.09) : vec3(0.98, 0.62, 0.10); gl_FragColor = vec4(c * vL * uFade, 1.0); }`;

/** white porcelain with cobalt flowers: a wall, and in the dive a tunnel */
export const WALL_FRAG = /* glsl */ `
varying vec2 vUv; uniform float uAspect, uDive, uZoom, uFade; ${BRUSH}
vec2 pattern(vec2 p, float aa, float drift){
  vec2 o = vec2(0.0);
  for (int j = 0; j < 2; j++) { vec2 q = p + (j == 0 ? vec2(0.0) : vec2(0.5)), i = floor(q), f = fract(q) - 0.5; float h = hash21(i + float(j) * 17.0), b = uBands[int(h * 23.0)], s = (j == 0 ? 0.36 : 0.20) * (0.72 + 0.42 * b), t = (h - 0.5) * 1.4 + drift * (h > 0.5 ? 1.0 : -1.0);
    for (int k = 0; k < 4; k++) { float w = float(k) * 1.5708 + 0.785 + (h - 0.5) * 0.5 + 0.12 * sin(uTime * 0.7 + h * 9.0 + float(k)); vec2 l = rot(f, w); l.x += 0.55 * l.y * l.y; o = over(o, leaf(l - vec2(0.0, s * 0.72), 0.30 * (j == 0 ? 1.0 : 0.6), 0.06, aa)); vec2 c = l - vec2(0.10, s * 1.05); float r = length(c); o = over(o, vec2(smoothstep(aa, -aa, max(abs(r - 0.055 - 0.012 * atan(c.y, c.x)) - 0.008, r - 0.11)) * 0.9, 0.7)); }
    o = over(o, bloom(rot(f, t), j == 0 ? 8.0 : 6.0, s, aa)); }
  return o;
}
void main(){
  vec2 p = (vUv - 0.5) * vec2(uAspect, 1.0); vec3 white = vec3(0.80, 0.86, 0.95), blue = vec3(0.008, 0.045, 0.42); vec2 m;
  float r = length(p + 1e-4);
  if (uDive > 0.5) { float a = atan(p.x, p.y) / TAU * 10.0; vec2 q = vec2(a, log(r) * 1.59 - uZoom); m = pattern(q, 0.012, uTime * 0.3); }
  else m = pattern(p * 3.3 + vec2(uTime * 0.03, 0.2), 0.006, uTime * 0.12);
  vec3 c = mix(white, mix(vec3(0.20, 0.42, 0.90), blue, clamp(m.y, 0.0, 1.0)), m.x * (0.80 + 0.2 * vn(p * 30.0))); c *= 1.0 - 0.28 * smoothstep(0.35, 1.1, r); c *= uDive > 0.5 ? 0.92 + 0.12 * uKick : 1.0;
  if (uDive < 0.5) c = mix(c, white, 0.35 * smoothstep(0.1, -0.35, p.y));
  vec3 night = mix(vec3(0.010, 0.030, 0.16), vec3(0.16, 0.32, 0.80), m.x * (1.0 - 0.6 * m.y)); vec2 mo = p - vec2(0.42 * min(uAspect, 1.6), 0.30); float moon = smoothstep(0.004, -0.004, length(mo) - 0.085) * smoothstep(-0.004, 0.004, length(mo - vec2(0.038, 0.02)) - 0.075); night += vec3(0.95, 0.85, 0.55) * moon + vec3(0.25, 0.32, 0.6) * exp(-length(mo) * 9.0) * 0.5;
  for (int k = 0; k < 3; k++) { float s = 9.0 + 7.0 * float(k); vec2 q = p * s + vec2(sin(uTime * 0.4 + float(k)) * 0.6, uTime * (0.9 + 0.3 * float(k))), i = floor(q); vec2 w = fract(q) - 0.5 - 0.7 * (vec2(hash21(i), hash21(i + 5.0)) - 0.5); night += 0.7 * smoothstep(0.09, 0.02, length(w)) * step(0.55, hash21(i + 2.0)); }
  gl_FragColor = vec4(mix(c, night, uNight) * uFade, 1.0);
}`;

export const FLOOR_VERT = /* glsl */ `varying vec3 vW; void main(){ vec4 w = modelMatrix * vec4(position, 1.0); vW = w.xyz; gl_Position = projectionMatrix * viewMatrix * w; }`;
export const FLOOR_FRAG = /* glsl */ `
varying vec3 vW; uniform float uFade; ${BRUSH}
void main(){
  vec2 p = vW.xz - vec2(0.0, 1.0); float r = length(p), aa = fwidth(r) * 0.8 + 0.002; vec3 blue = vec3(0.010, 0.055, 0.45), c = mix(vec3(0.76, 0.83, 0.94), vec3(0.02, 0.05, 0.20), uNight); float m = 0.0;
  for (int k = 0; k < 4; k++) { float R = 3.2 + 3.1 * float(k), n = 14.0 + 12.0 * float(k), a = atan(p.x, p.y) / TAU * n + uTime * 0.05 * (k % 2 == 0 ? 1.0 : -1.0), i = floor(a); vec2 q = vec2((fract(a) - 0.5) * TAU * R / n, r - R); vec2 b = bloom(q, 8.0, 0.55 + 0.25 * uBands[int(mod(i * 5.0, 24.0))], aa); m = max(m, b.x * (0.35 + 0.65 * clamp(b.y, 0.0, 1.0))); m = max(m, smoothstep(aa, -aa, abs(abs(r - R) - 0.95) - 0.035)); }
  c = mix(c, mix(blue, vec3(0.12, 0.25, 0.65), uNight), m * 0.85); float far = smoothstep(9.0, 24.0, length(vW.xz)); gl_FragColor = vec4(c * uFade, mix(0.72, 0.0, far));
}`;
export const SHADE_VERT = /* glsl */ `varying vec2 vP; void main(){ vP = position.xz; gl_Position = projectionMatrix * modelViewMatrix * instanceMatrix * vec4(position, 1.0); }`;
export const SHADE_FRAG = /* glsl */ `varying vec2 vP; uniform float uFade; void main(){ float r = length(vP); gl_FragColor = vec4(vec3(0.02, 0.05, 0.22) * uFade, 0.62 * smoothstep(1.0, 0.25, r)); }`;
