export const SAILOR_FRAG = /* glsl */ `
varying vec2 vUv; uniform float uAspect, uTime, uBeat, uKick, uMouth, uDark, uWorld, uSleep, uFov, uBuild; uniform vec2 uPump; uniform vec3 uEye, uAt; uniform sampler2D tInk, tWall, tFly;
float h2(vec2 p){ vec3 q = fract(vec3(p.xyx) * .1031); q += dot(q, q.yzx + 33.33); return fract((q.x + q.y) * q.z); }
float vn(vec2 p){ vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f); return mix(mix(h2(i), h2(i + vec2(1, 0)), f.x), mix(h2(i + vec2(0, 1)), h2(i + vec2(1, 1)), f.x), f.y); }
float smin(float a, float b, float k){ float h = max(k - abs(a - b), 0.0) / k; return min(a, b) - h * h * k * 0.25; }
float ell(vec3 p, vec3 r){ float k = length(p / r); return k * (k - 1.0) / max(length(p / (r * r)), 1e-3); }
float cap(vec3 p, vec3 a, vec3 b, float ra, float rb){ vec3 k = p - a, l = b - a; float h = clamp(dot(k, l) / dot(l, l), 0.0, 1.0); return length(k - l * h) - mix(ra, rb, h); }
float box(vec3 p, vec3 b, float r){ vec3 q = abs(p) - b + r; return length(max(q, 0.0)) + min(max(q.x, max(q.y, q.z)), 0.0) - r; }
vec2 rot(vec2 p, float a){ float c = cos(a), s = sin(a); return vec2(c * p.x - s * p.y, s * p.x + c * p.y); }
float arm(vec3 q, float u){
  float far = box(q - vec3(1.75, 0.35, 0.05), vec3(1.0, 1.35, 0.75), 0.1); if (far > 0.35) return far;
  float d = ell(q - vec3(1.12, -0.32, 0.0), vec3(0.50, 0.44, 0.42)); d = smin(d, cap(q, vec3(1.1, -0.35, 0.0), vec3(2.12, -0.30, 0.02), 0.27, 0.23), 0.14);
  d = smin(d, ell(q - vec3(1.62, -0.10 + 0.17 * u, 0.06), vec3(0.40 + 0.05 * u, 0.25 + 0.30 * u, 0.27 + 0.20 * u)), 0.08); d = smin(d, ell(q - vec3(1.60, -0.50 - 0.05 * u, -0.02), vec3(0.42, 0.20 + 0.10 * u, 0.24)), 0.12);
  d = smin(d, cap(q, vec3(2.14, -0.25, 0.04), vec3(1.98, 1.02, 0.16), 0.25, 0.155), 0.12); d = smin(d, ell(q - vec3(2.16, 0.18, 0.10), vec3(0.25 + 0.04 * u, 0.42, 0.24 + 0.04 * u)), 0.12);
  vec3 f = q - vec3(1.96, 1.28, 0.18); d = smin(d, box(f, vec3(0.225, 0.18, 0.15), 0.09), 0.07); float i = clamp(floor(f.x / 0.115) + 0.5, -1.5, 1.5); vec3 g = f - vec3(i * 0.115, 0.0, 0.16); g.y -= clamp(g.y, -0.085, 0.085); d = smin(d, length(g) - 0.060, 0.016); return smin(d, cap(f, vec3(-0.21, -0.13, 0.14), vec3(0.09, -0.175, 0.22), 0.07, 0.058), 0.02);
}
vec3 headOf(vec3 p){ vec3 h = p - vec3(0.0, 0.62 + 0.03 * uKick - 0.10 * uSleep, 0.08); h.xy = rot(h.xy, 0.09 * sin(uBeat * 3.14159) * (1.0 - uSleep) + 0.16 * uSleep); h.yz = rot(h.yz, -0.06 * uKick + 0.22 * uSleep); return h; }
/** x distance, y what it is: 0 body, 1 hair, 2 hat */
vec2 map(vec3 p){
  vec3 q = vec3(abs(p.x), p.yz); float br = 0.03 * sin(uBeat * 0.785);
  float d = ell(p - vec3(0.0, -1.30, 0.0), vec3(0.98 + br, 1.10, 0.56 + br)); d = smin(d, cap(p, vec3(0.0, -1.3, 0.0), vec3(0.0, -4.0, 0.0), 0.72, 0.80), 0.3); d = smin(d, ell(q - vec3(0.42, -0.74, 0.34), vec3(0.47, 0.33, 0.25 + br)), 0.10); d = smin(d, cap(q, vec3(0.0, -0.08, -0.10), vec3(0.95, -0.28, -0.04), 0.22, 0.22), 0.20); d = smin(d, cap(p, vec3(0.0, -0.4, -0.04), vec3(0.0, 0.25, 0.02), 0.34, 0.29), 0.14); d = smin(d, arm(q, p.x > 0.0 ? uPump.y : uPump.x), 0.10);
  vec3 h = headOf(p), a = vec3(abs(h.x), h.yz); float far = length(h - vec3(0.0, 0.05, 0.0)) - 0.78; if (far > 0.2) return vec2(min(d, far), 0.0);
  float s = ell(h, vec3(0.40, 0.50, 0.43)); s = smin(s, ell(h - vec3(0.0, -0.26 - 0.05 * uMouth, 0.07), vec3(0.35, 0.28, 0.35)), 0.12); s = smin(s, ell(a - vec3(0.41, 0.0, -0.02), vec3(0.07, 0.13, 0.09)), 0.04); s = smin(s, ell(h - vec3(0.0, -0.03, 0.46), vec3(0.09, 0.11, 0.12)), 0.05); d = smin(d, s, 0.05); vec2 r = vec2(d, 0.0);
  float w = 0.03 * sin(uBeat * 6.2832) * (1.0 - uSleep), m = smin(cap(a, vec3(0.03, -0.17, 0.47), vec3(0.22, -0.21, 0.41), 0.075, 0.062), cap(a, vec3(0.22, -0.21, 0.41), vec3(0.42, -0.04 + w, 0.30), 0.060, 0.012), 0.05); m = min(m, cap(a, vec3(0.07, 0.17 + 0.05 * uKick, 0.42), vec3(0.26, 0.20 + 0.06 * uKick, 0.33), 0.038, 0.022)); m = min(m, max(ell(h, vec3(0.415, 0.515, 0.445)), max(0.05 - h.y, h.z - 0.10))); if (m < r.x) r = vec2(m, 1.0);
  vec3 c = h - vec3(0.02, 0.38 + 0.05 * uKick, -0.02); c.xy = rot(c.xy, 0.16); float t = ell(c - vec3(0.0, 0.05, 0.0), vec3(0.43, 0.24, 0.44)); t = max(t, -c.y); float l = length(c.xz); t = min(t, max(abs(l - 0.455 - 0.12 * c.y) - 0.028, abs(c.y - 0.04) - 0.095) - 0.015); if (t < r.x) r = vec2(t, 2.0); return r;
}
/** old ink sinks into the skin; under the black light it does the opposite */
vec3 tattoo(vec3 skin, vec4 k, out vec3 glow){ float a = k.a; vec3 c = a > 0.01 ? k.rgb / max(a, 0.01) : vec3(0.0); glow = (pow(c, vec3(1.3)) * vec3(2.6, 3.0, 3.4) + vec3(0.02, 0.30, 0.55) * (1.0 - smoothstep(0.0, 0.10, dot(c, vec3(0.33))))) * a; return mix(skin, c * mix(vec3(1.0), skin * 1.5, 0.35), a * 0.93); }
vec3 skinOf(vec2 p){ float f = vn(p * 9.0), s = vn(p * 46.0); return mix(vec3(0.74, 0.40, 0.26), vec3(0.86, 0.52, 0.35), f) * (0.95 + 0.08 * s) * (1.0 - 0.10 * smoothstep(0.55, 0.95, vn(p * 60.0 + 7.0))); }
void main(){
  vec2 s = (vUv - 0.5) * vec2(uAspect, 1.0) * 2.0; vec3 c = vec3(0.0), glow = vec3(0.0);
  if (uWorld > 0.5) {
    // so close that the skin is a landscape: it breathes, and the kick runs through it
    float r = length(s); vec2 p = s * (0.94 - 0.03 * sin(uBeat * 0.785)); p -= s / (r + 0.1) * 0.05 * uKick * sin(r * 6.0 - uTime * 14.0) * exp(-r); vec2 u = vec2(p.x / max(uAspect, 1.5), p.y) * 0.5 + 0.5; vec2 e = vec2(0.012, 0.0), g = p * 1.3 + uTime * 0.03; float b0 = vn(g), bx = vn(g + e.xy) - b0, by = vn(g + e.yx) - b0; vec2 po = p * 34.0, id = floor(po), f = fract(po) - 0.5 - 0.5 * (vec2(h2(id), h2(id + 9.0)) - 0.5); float pore = smoothstep(0.16, 0.05, length(f)); vec2 cr = abs(fract(rot(p, 0.6) * vec2(19.0, 26.0) + 0.4 * vn(p * 14.0)) - 0.5);
    vec3 n = normalize(vec3(-vec2(bx, by) * 26.0 - f * pore * 1.2, 1.0)); float l = dot(n, normalize(vec3(-0.5, 0.6, 0.7))), line = smoothstep(0.06, 0.0, min(cr.x, cr.y)); vec4 k = texture2D(tInk, u + n.xy * 0.004); c = tattoo(skinOf(p * 0.7) * (1.0 - 0.10 * line - 0.22 * pore), k, glow); c *= 0.72 + 0.90 * max(l, 0.0); c += vec3(1.0, 0.85, 0.75) * 0.16 * pow(max(dot(n, normalize(vec3(-0.35, 0.45, 1.0))), 0.0), 40.0) * (0.4 + vn(p * 50.0)); c *= 1.0 - 0.28 * r * r * 0.4;
  } else {
    vec3 w = normalize(uAt - uEye), x = normalize(cross(w, vec3(0, 1, 0))), y = cross(x, w), d = normalize(w * uFov + x * s.x + y * s.y); float t = 0.0, m = -1.0; vec2 r;
    // start at the slab the man stands in
    t = max(0.0, (1.15 - uEye.z) / min(d.z, -0.01)); for (int i = 0; i < 72; i++) { r = map(uEye + d * t); if (r.x < 0.0012 * t) { m = r.y; break; } t += r.x * 0.9; if ((uEye + d * t).z < -1.0) break; }
    vec3 L = normalize(vec3(-0.45, 0.65, 0.75));
    if (m > -0.5) {
      vec3 p = uEye + d * t; vec2 e = vec2(1.0, -1.0) * 0.0016; vec3 n = normalize(e.xyy * map(p + e.xyy).x + e.yyx * map(p + e.yyx).x + e.yxy * map(p + e.yxy).x + e.xxx * map(p + e.xxx).x), h = headOf(p); float sh = 1.0, k = 0.03; for (int i = 0; i < 14; i++) { float q = map(p + n * 0.01 + L * k).x; sh = min(sh, 9.0 * q / k); k += clamp(q, 0.03, 0.2); if (sh < 0.01 || k > 2.2) break; } sh = clamp(sh, 0.0, 1.0); float ao = clamp(0.5 + 0.5 * map(p + n * 0.10).x / 0.10, 0.0, 1.0) * clamp(0.4 + 0.6 * map(p + n * 0.30).x / 0.30, 0.0, 1.0), nl = dot(n, L), oil = 0.0; vec3 a; float ax = abs(p.x);
      if (m > 1.5) a = vec3(0.92, 0.92, 0.88) * (h.y < 0.36 ? 0.9 : 1.0);
      else if (m > 0.5) a = vec3(0.055, 0.030, 0.022) * (0.7 + 0.8 * vn(vec2(h.x * 14.0, h.y * 70.0)));
      else {
        float shirt = max(ax - 0.74 + 0.22 * smoothstep(-1.0, -0.25, p.y), max(p.y + 0.22, -(length(vec2(p.x * 0.95, p.y + 0.02)) - 0.50))); bool isHead = length(h - vec3(0.0, -0.05, 0.05)) < 0.62 && h.y > -0.56; a = skinOf(p.xy * 1.3 + p.z); oil = 1.0;
        if (shirt < 0.0 && !isHead) { a = mix(vec3(0.90, 0.88, 0.82), vec3(0.035, 0.09, 0.26), smoothstep(-0.12, 0.12, sin(p.y * 27.0 + 2.0 * p.z))); a = mix(vec3(0.035, 0.09, 0.26), a, smoothstep(0.0, -0.035, shirt)); oil = 0.1; }
        else if (isHead) { vec2 f = vec2(abs(h.x) - 0.155, h.y - 0.065); if (h.z > 0.0) { a = mix(a, vec3(0.82, 0.24, 0.17), 0.45 * smoothstep(0.17, 0.02, length(vec2(abs(h.x) - 0.25, h.y + 0.08)))); a = mix(a, vec3(0.80, 0.27, 0.19), 0.5 * smoothstep(0.14, 0.04, length(h.xy - vec2(0.0, -0.05)))); a = mix(a, vec3(0.42, 0.30, 0.25), 0.40 * smoothstep(-0.10, -0.30, h.y)); float lid = mix(0.062 + 0.02 * uKick, 0.003, uSleep), E = length(f / vec2(0.080, lid)) - 1.0; a = mix(a, vec3(0.05, 0.02, 0.02), smoothstep(0.35, 0.2, E)); a = mix(a, vec3(0.95), smoothstep(0.05, -0.05, E)); vec2 lk = f - vec2(0.0, 0.0) - vec2(sign(h.x) * 0.030 * sin(uBeat * 0.785), 0.0); a = mix(a, vec3(0.02, 0.05, 0.08), smoothstep(0.034, 0.028, length(lk)) * step(E, 0.0)); float M = length((h.xy - vec2(0.0, -0.325 - 0.03 * uMouth)) / vec2(0.09 + 0.05 * uMouth, 0.018 + 0.10 * uMouth)) - 1.0; a = mix(a, vec3(0.55, 0.13, 0.11), smoothstep(0.30, 0.15, M)); a = mix(a, vec3(0.07, 0.01, 0.015), smoothstep(0.04, -0.04, M)); a = mix(a, vec3(0.95, 0.93, 0.85), smoothstep(0.02, -0.02, M) * step(-0.30 - 0.0 * uMouth, h.y)); } }
        else if (ax > 0.9 && n.z > -0.15) { vec2 u = vec2((p.x < 0.0 ? p.x + 2.7 : p.x - 0.9) / 3.6 + (p.x < 0.0 ? 0.0 : 0.5), (p.y + 0.9) / 2.4); if (ax < 2.7 && u.y > 0.0 && u.y < 1.0) a = tattoo(a, texture2D(tInk, u) * smoothstep(-0.15, 0.10, n.z), glow); }
      }
      vec3 wrap = clamp(vec3(nl * 0.75 + 0.25, nl * 0.88 + 0.12, nl), 0.0, 1.0); c = a * (wrap * mix(0.25, 1.0, sh) * vec3(1.45, 1.32, 1.12) + ao * vec3(0.26, 0.32, 0.36) * (0.6 + 0.4 * n.y)); c += a * vec3(0.10, 0.42, 0.46) * pow(clamp(1.0 + dot(n, d), 0.0, 1.0), 2.5) * ao * 1.6; vec3 H = normalize(L - d); c += vec3(1.0, 0.92, 0.80) * sh * (oil * (0.26 * pow(max(dot(n, H), 0.0), 26.0) + 0.24 * pow(max(dot(n, H), 0.0), 130.0)));
    } else { float q = (-2.4 - uEye.z) / min(d.z, -0.01); vec3 p = uEye + d * q; vec2 u = vec2(p.x / 10.6 + 0.5, (p.y + 2.35) / 5.3); c = texture2D(tWall, u).rgb * (0.95 + 0.55 * exp(-dot(p.xy - vec2(-1.0, 1.0), p.xy - vec2(-1.0, 1.0)) * 0.12)); c *= 1.0 - 0.45 * smoothstep(1.6, 0.4, length((p.xy - vec2(0.5, -0.8)) * vec2(0.6, 0.8))); glow = vec3(0.0); }
  }
  if (uDark > 0.01 && uWorld < 0.5) { vec4 k = texture2D(tFly, vUv); vec3 g; tattoo(c, k, g); glow = mix(glow, g, k.a); c = mix(c, c * 0.3, k.a); vec3 far = textureLod(tFly, vUv, 5.0).rgb; glow += far * 0.35; }
  vec3 night = c * vec3(0.17, 0.09, 0.46) + glow * vec3(1.0, 1.1, 1.0) * (0.85 + 0.35 * uKick) + vec3(0.004, 0.001, 0.014); c = mix(c * (1.0 + 0.10 * uKick), night, uDark); gl_FragColor = vec4(c, 1.0);
}`;
