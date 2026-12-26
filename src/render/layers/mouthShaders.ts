/** distance from one mouth to the one behind it */
export const DEEP = 4.6;
export const MOUTH_FRAG = /* glsl */ `
varying vec2 vUv; uniform float uAspect, uTime, uBeat, uKick, uOpen, uWall, uGlow, uBubble, uDark, uFov, uBands[24]; uniform vec3 uEye, uAt; uniform float uRoll;
const float P = ${DEEP.toFixed(1)};
float h1(float p){ p = fract(p * .1031); p *= p + 33.33; p *= p + p; return fract(p); }
float h2(vec2 p){ vec3 q = fract(vec3(p.xyx) * .1031); q += dot(q, q.yzx + 33.33); return fract((q.x + q.y) * q.z); }
float vn(vec2 p){ vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f); return mix(mix(h2(i), h2(i + vec2(1, 0)), f.x), mix(h2(i + vec2(0, 1)), h2(i + vec2(1, 1)), f.x), f.y); }
float smin(float a, float b, float k){ float h = max(k - abs(a - b), 0.0) / k; return min(a, b) - h * h * k * 0.25; }
float ell(vec3 p, vec3 r){ float k = length(p / r); return k * (k - 1.0) / max(length(p / (r * r)), 1e-3); }
float box(vec3 p, vec3 b, float r){ vec3 q = abs(p) - b + r; return length(max(q, 0.0)) + min(max(q.x, max(q.y, q.z)), 0.0) - r; }
vec2 rot(vec2 p, float a){ float c = cos(a), s = sin(a); return vec2(c * p.x - s * p.y, s * p.x + c * p.y); }
vec3 hue(float h){ return clamp(abs(fract(h + vec3(0.0, 0.667, 0.333)) * 6.0 - 3.0) - 1.0, 0.0, 1.0); }
/** which kind of mouth lives in this cell, and the place inside the cell */
float kindOf(vec3 p, out vec3 q){
  if (uWall > 0.5) { vec2 g = vec2(2.75, 2.05), i = floor(p.xy / g + 0.5); q = vec3(p.xy - i * g, p.z); return mod(i.x + 2.0 * i.y + 60.0, 6.0) + 8.0 * mod(i.x * 5.0 + i.y * 3.0 + 80.0, 8.0) * 0.0; }
  float n = max(0.0, floor((-p.z + 0.6) / P)); q = vec3(p.xy, p.z + n * P); q.xy = rot(q.xy, 0.25 * sin(n * 2.4) * step(0.5, n)); return mod(n, 6.0);
}
float openOf(float k){ return uWall > 0.5 ? clamp(0.10 + 1.1 * uBands[int(k * 3.0 + 2.0)] + 0.10 * uKick, 0.04, 0.95) : uOpen; }
/** x distance; y what: 0 skin, 1 lip, 2 tooth, 3 gum, 4 tongue, 5 throat, 6 braces, 7 gum bubble */
vec2 map(vec3 p){
  vec3 q; float k = kindOf(p, q), o = openOf(k), a = 0.94 - 0.20 * o + 0.05 * sin(k * 3.0), b = 0.035 + 0.64 * o; vec2 r = vec2(9.0, 0.0), e = q.xy; e.y -= 0.05 * o; float ed = (length(e / vec2(a, b)) - 1.0) * min(a, b) * mix(1.0, 1.5, smoothstep(0.0, 1.0, abs(e.x) / a) * (1.0 - o)); ed = max(ed, abs(e.x) - a); 
  float front = q.z - 0.05 + 0.10 * dot(q.xy, q.xy) * step(uWall, 0.5) * step(-0.6, p.z);
  // skin with a hole in it, and two lips round the hole
  float skin = max(max(front, -q.z - 0.22), 0.08 - ed), up = step(0.0, e.y), bow = up * (0.045 * smoothstep(0.30, 0.10, abs(e.x)) - 0.075 * exp(-e.x * e.x * 160.0)), fat = 0.150 + 0.030 * (1.0 - up) + 0.6 * bow - 0.09 * smoothstep(0.55, 1.0, abs(e.x) / a); float lip = length(vec2(ed - 0.10 - 0.5 * bow, (q.z - 0.06) * 0.85)) - fat; float s = smin(skin, lip, 0.13); r = vec2(s, lip < skin + 0.015 ? 1.0 : 0.0);
  if (p.z > -0.6 && uWall < 0.5) { float nose = smin(ell(q - vec3(0.0, 1.42, 0.30), vec3(0.34, 0.32, 0.36)), ell(vec3(abs(q.x) - 0.30, q.y - 1.38, q.z - 0.18), vec3(0.22, 0.22, 0.24)), 0.16); nose = max(nose, -ell(vec3(abs(q.x) - 0.20, q.y - 1.15, q.z - 0.26), vec3(0.10, 0.12, 0.13))); s = smin(r.x, nose, 0.18); s = smin(s, ell(q - vec3(0.0, -1.55, 0.05), vec3(0.62, 0.46, 0.36)), 0.30); if (s < r.x) r.x = s; float mole = length(q - vec3(0.95, 0.62, 0.02)) - 0.055; if (mole < r.x) r = vec2(mole, 1.0); }
  if (q.z < 0.25) {
    // the keys
    float w = 0.172, i = clamp(floor(q.x / w + 0.5), -5.0, 5.0), row = -0.30 - 0.40 * i * i * w * w, arc = -0.30 - 0.40 * q.x * q.x, fang = k == 4.0 ? step(1.5, abs(i)) * step(abs(i), 2.5) : 0.0;
    for (int j = 0; j < 2; j++) { float sg = j == 0 ? 1.0 : -1.0, v = uBands[int(i + 5.0) * 2 + j], y0 = sg * (b * 0.74 + 0.075) + 0.05 * o - sg * 0.13 * v * smoothstep(0.1, 0.5, o); vec3 t = q - vec3(i * w, y0, row); t.xz = rot(t.xz, 0.8 * i * w); t.y *= sg; float len = 0.175 + 0.10 * fang * float(j == 0), pt = k == 1.0 ? 0.9 : fang * float(j == 0) * 0.8; t.y += len - 0.175; float th = smoothstep(0.12, -0.26, t.y) * pt; t.x /= max(0.25, 1.0 - th); float d = box(t, vec3(0.080, len, 0.062), 0.05) * (pt > 0.0 ? 0.6 : 1.0); if (d < r.x) r = vec2(d, 2.0);
      if (k == 3.0) { float br = min(box(t - vec3(0.0, 0.02, 0.068), vec3(0.032, 0.034, 0.022), 0.01), length(vec2(q.y - y0 - sg * 0.02, q.z - arc - 0.095)) - 0.011); if (br < r.x) r = vec2(br, 6.0); }
      float gy = sg * (b * 0.74 + 0.075) + 0.05 * o + sg * 0.215; float g = length(vec2((q.y - gy) * 0.8, q.z - arc + 0.03)) - 0.115 - 0.018 * cos(q.x / w * 6.2831853); g = max(g, abs(q.x) - 0.98); if (g < r.x) r = vec2(g, 3.0); }
    // the tongue licks the beat
    vec3 t = q - vec3(0.0, -b * 0.62 - 0.10, -0.92); float tip = smoothstep(-0.2, 0.55, t.z); t.y -= tip * (0.10 + 0.13 * sin(uBeat * 3.14159 + k)) * o + 0.03 * sin(t.z * 9.0 + uTime * 5.0) * o; float tg = ell(t, vec3(0.50 - 0.10 * tip, 0.15 + 0.03 * o, 0.62)) + 0.035 * exp(-t.x * t.x * 180.0); if (tg < r.x) r = vec2(tg, 4.0);
    // the throat, and what hangs in it
    float ring = uBands[int(clamp(-q.z / P, 0.0, 0.99) * 23.0)], R = 1.18 - 0.16 * smoothstep(-1.2, -2.2, q.z) - 0.055 * sin(q.z * 9.0 + uTime * 2.0) - 0.22 * ring * uGlow + 0.05 * sin(atan(q.y, q.x) * 5.0 + q.z * 2.0), th = R - length(q.xy); if (p.z < 0.0 || uWall < 0.5 && p.z < -0.1) { th = q.z < -0.12 || p.z < -1.0 ? th : max(th, q.z); if (p.z < -0.12 && th < r.x) r = vec2(th, 5.0); }
    vec3 l = q - vec3(0.0, 1.0, -2.0); l.xy = rot(l.xy, 0.5 * sin(uBeat * 3.14159)); float uv = smin(length(l + vec3(0.0, clamp(-l.y, 0.0, 0.42), 0.0)) - 0.075, length(l + vec3(0.0, 0.50, 0.0)) - 0.125, 0.08); if (uWall < 0.5 && uv < r.x) r = vec2(uv, 5.0);
  }
  if (uBubble > 0.01 && uWall < 0.5) { float R = 0.72 * uBubble, d = length(p - vec3(0.0, 0.0, 0.16 + R)) - R - 0.012 * sin(p.y * 9.0 + uTime * 3.0) * uBubble; if (d < r.x) r = vec2(d, 7.0); }
  if (uWall < 0.5) r.x = min(r.x, q.z + P - 0.6 + 0.10); return r;
}
void look(float k, out vec3 skin, out vec3 lip, out vec3 tooth, out vec3 meat){
  skin = vec3(0.86, 0.50, 0.36); lip = vec3(0.80, 0.03, 0.07); tooth = vec3(0.96, 0.92, 0.80); meat = vec3(0.80, 0.20, 0.22);
  if (k > 4.5) { skin = vec3(0.98, 0.62, 0.78); lip = vec3(0.98, 0.32, 0.02); meat = vec3(0.92, 0.22, 0.55); } else if (k > 3.5) { skin = vec3(0.62, 0.62, 0.74); lip = vec3(0.045, 0.02, 0.05); meat = vec3(0.60, 0.02, 0.06); } else if (k > 2.5) { skin = vec3(0.10, 0.34, 0.82); lip = vec3(0.98, 0.72, 0.03); meat = vec3(0.30, 0.16, 0.70); } else if (k > 1.5) { skin = vec3(0.30, 0.15, 0.08); lip = vec3(0.62, 0.05, 0.32); tooth = vec3(1.0, 0.64, 0.12); meat = vec3(0.66, 0.16, 0.20); } else if (k > 0.5) { skin = vec3(0.22, 0.60, 0.16); lip = vec3(0.40, 0.06, 0.62); tooth = vec3(0.90, 0.95, 0.62); meat = vec3(0.14, 0.52, 0.42); }
}
void main(){
  vec2 s = rot((vUv - 0.5) * vec2(uAspect, 1.0) * 2.0, uRoll); vec3 w = normalize(uAt - uEye), x = normalize(cross(w, vec3(0, 1, 0))), y = cross(x, w), d = normalize(w * uFov + x * s.x + y * s.y), c = vec3(0.0); float t = 0.0, m = -1.0; vec2 r; bool inside = uEye.z < 0.3 && uWall < 0.5;
  for (int i = 0; i < 90; i++) { r = map(uEye + d * t); if (r.x < 0.0015 * t + 0.0004) { m = r.y; break; } t += r.x * 0.82; if (t > 16.0) break; }
  vec3 p = uEye + d * t; vec3 fog = mix(vec3(0.05, 0.004, 0.010), vec3(0.09, 0.035, 0.03), step(0.0, p.z));
  if (m > -0.5) {
    vec2 e = vec2(1.0, -1.0) * 0.0018; vec3 n = normalize(e.xyy * map(p + e.xyy).x + e.yyx * map(p + e.yyx).x + e.yxy * map(p + e.yxy).x + e.xxx * map(p + e.xxx).x), q, skin, lip, tooth, meat; float k = kindOf(p, q), o = openOf(k); look(k, skin, lip, tooth, meat);
    float ao = clamp(0.35 + 0.65 * map(p + n * 0.08).x / 0.08, 0.0, 1.0) * clamp(0.35 + 0.65 * map(p + n * 0.25).x / 0.25, 0.0, 1.0); vec3 L = inside ? normalize(uEye + vec3(0.0, 0.25, 0.3) - p) : normalize(vec3(-0.45, 0.65, 0.95)); float sh = 1.0;
    if (!inside) { float z = 0.04; for (int i = 0; i < 12; i++) { float g = map(p + n * 0.012 + L * z).x; sh = min(sh, 8.0 * g / z); z += clamp(g, 0.03, 0.22); if (sh < 0.02 || z > 2.0) break; } sh = clamp(sh, 0.0, 1.0); }
    float nl = max(dot(n, L), 0.0), fall = inside ? 1.0 / (1.0 + 0.09 * t * t) : 1.0, wet = 0.8, i = clamp(floor(q.x / 0.172 + 0.5), -5.0, 5.0), key = uBands[int(i + 5.0) * 2 + int(q.y < 0.0)]; vec3 a = skin, glow = vec3(0.0), kc = hue(0.95 - (i + 5.0) * 0.085);
    if (m < 0.5) { a *= 0.90 + 0.16 * vn(p.xy * 22.0); a = mix(a, a * vec3(0.72, 0.50, 0.42), 0.55 * smoothstep(0.72, 0.86, vn(p.xy * 13.0 + 3.0)) * step(k, 0.5)); float pore = vn(p.xy * 70.0); n = normalize(n + 0.05 * (pore - 0.5)); wet = 0.16; if (q.y < -0.9 && k < 0.5) a = mix(a, vec3(0.32, 0.24, 0.22), 0.35 * step(0.62, vn(p.xy * 60.0))); }
    else if (m < 1.5) { float cr = sin(atan(q.y, q.x) * 46.0 + 3.0 * vn(q.xy * 6.0)); a = lip * (0.86 + 0.14 * cr); n = normalize(n + 0.05 * cr * vec3(q.y, -q.x, 0.0)); wet = 1.0; if (length(q - vec3(0.95, 0.62, 0.02)) < 0.09) { a = vec3(0.10, 0.04, 0.03); wet = 0.2; } }
    else if (m < 2.5) { a = tooth; if (k < 0.5 && i == 3.0 && q.y > 0.0) a = vec3(1.0, 0.60, 0.10); if (k > 4.5) a = mix(vec3(1.0), hue(i * 0.17), 0.65); a = mix(a, a * vec3(0.90, 0.72, 0.42), 0.4 * smoothstep(0.35, 0.60, abs(q.y))); a = mix(a, mix(vec3(1.0), kc, 0.75), uGlow * smoothstep(0.1, 0.5, key)); glow = kc * key * key * (0.18 + 1.25 * uGlow); }
    else if (m < 3.5) a = meat * vec3(1.05, 0.95, 1.0); else if (m < 4.5) { a = meat * (0.92 + 0.35 * vn(q.xz * 40.0)); n = normalize(n + 0.10 * (vn(q.xz * 60.0) - 0.5)); } else if (m < 5.5) { a = meat * mix(0.75, 0.40, smoothstep(-0.5, -3.0, q.z)) * (0.8 + 0.4 * vn(vec2(atan(q.y, q.x) * 6.0, q.z * 5.0))); glow = hue(0.95 + q.z * 0.18) * pow(uBands[int(clamp(-q.z / P, 0.0, 0.99) * 23.0)], 2.0) * 0.55 * uGlow; } else if (m < 6.5) a = vec3(0.75, 0.78, 0.82); else { a = vec3(1.0, 0.22, 0.52); wet = 1.2; }
    if (m > 1.5 && m < 4.5 && q.z > -1.2) glow += kc * key * key * uGlow * 0.18;
    float dim = !inside && q.z < -0.10 && m < 6.5 ? mix(1.0, 0.30, smoothstep(-0.25, -1.4, q.z)) : 1.0; vec3 H = normalize(L - d); float sp = pow(max(dot(n, H), 0.0), 60.0) + 0.35 * pow(max(dot(n, H), 0.0), 14.0), fr = pow(clamp(1.0 + dot(n, d), 0.0, 1.0), 4.0);
    // light goes into flesh and comes out red
    vec3 wrap = mix(vec3(nl), clamp(vec3(dot(n, L) * 0.6 + 0.4, dot(n, L) * 0.85 + 0.15, dot(n, L) * 0.9 + 0.1), 0.0, 1.0), 0.8); c = a * (wrap * mix(vec3(0.42, 0.20, 0.18), vec3(1.0), sh) * vec3(1.45, 1.36, 1.25) * fall + ao * vec3(0.30, 0.25, 0.28) * (inside ? 0.45 : 0.8)); c += wet * (sp * sh * 0.75 * fall + fr * 0.30 * ao) * vec3(1.0, 0.96, 0.94); if (m > 6.5) c = mix(c, a * 1.3, 0.25) + fr * vec3(1.0, 0.6, 0.8) * 0.6; c = c * dim * mix(0.55, 1.0, ao) * mix(1.0, 0.30, uDark) * mix(vec3(1.0), vec3(0.55, 0.62, 1.15), uDark) + glow; c = mix(c, fog, 1.0 - exp(-max(t - 2.0, 0.0) * (inside ? 0.16 : 0.03)));
  } else c = fog;
  gl_FragColor = vec4(c * (1.0 + 0.12 * uKick), 1.0);
}`;
