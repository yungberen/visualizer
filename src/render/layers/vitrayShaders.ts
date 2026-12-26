import { HASH } from '../glsl';

const NOISE = /* glsl */ `
float vn(vec2 p){ vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f); return mix(mix(hash21(i), hash21(i + vec2(1.0, 0.0)), f.x), mix(hash21(i + vec2(0.0, 1.0)), hash21(i + 1.0), f.x), f.y); }
float fbm(vec2 p){ return 0.55 * vn(p) + 0.3 * vn(p * 2.1 + 7.0) + 0.15 * vn(p * 4.3 + 3.0); }`;

/** the window seen from any place in the church, along the sun */
export const SUN = /* glsl */ `
uniform sampler2D tWindow; uniform vec3 uSun;
vec3 sunAt(vec3 p, float lod){ vec2 q = (p - uSun * (p.z / uSun.z)).xy; vec2 u = (q - vec2(-4.0, 2.0)) / vec2(8.0, 12.0); vec2 e = step(vec2(0.0), u) * step(u, vec2(1.0)); return p.z > 0.0 ? textureLod(tWindow, u, lod).rgb * e.x * e.y : vec3(0.0); }`;

const PALETTE = /* glsl */ `
uniform vec3 uTintA, uTintB;
vec3 glass(float id){
  int i = int(id + 0.5); vec3 c = vec3(0.05, 0.12, 0.55);
  if (i == 0) c = mix(vec3(0.03, 0.08, 0.50), uTintB, 0.25); else if (i == 1) c = mix(vec3(0.05, 0.42, 0.85), uTintB, 0.2); else if (i == 2) c = vec3(0.85, 0.02, 0.05); else if (i == 3) c = vec3(1.0, 0.52, 0.03);
  else if (i == 4) c = vec3(0.04, 0.60, 0.20); else if (i == 5) c = vec3(0.42, 0.06, 0.72); else if (i == 6) c = vec3(0.88, 0.92, 0.80); else if (i == 7) c = vec3(0.035, 0.03, 0.06); else if (i == 8) c = vec3(1.0, 0.36, 0.05); else if (i == 9) c = mix(vec3(1.0, 0.70, 0.12), uTintA, 0.45);
  return c;
}`;

/**
 * One shard has three lives: in the lead of the window, blown into the air, and as a scale of the dragon.
 */
export const SHARD_VERT = /* glsl */ `
attribute vec4 aCell; attribute vec3 aGlass;  // middle, number, chance; colour, band, distance to the lead
uniform sampler2D tBands; uniform float uTime, uOut, uBurst, uFly, uFlap, uVoice, uLoose, uKick, uRing;
varying vec3 vP, vN, vGlass; varying vec2 vWin; varying float vIn, vLoud, vChance; varying vec3 vSkin;
vec3 path(float s){ return vec3(1.7 * sin(s), 7.6 + 2.2 * sin(s * 0.73 + 0.8), 11.0 + 6.0 * sin(s * 0.47)); }
mat3 frame(float s){ vec3 t = normalize(path(s + 0.04) - path(s - 0.04)), r = normalize(cross(t, vec3(0.0, 1.0, 0.0))); return mat3(t, cross(r, t), r); }  // forward, up, right
mat3 tumble(vec3 a, float w){ float c = cos(w), s = sin(w), k = 1.0 - c; a = normalize(a); return mat3(a.x * a.x * k + c, a.x * a.y * k + a.z * s, a.x * a.z * k - a.y * s, a.x * a.y * k - a.z * s, a.y * a.y * k + c, a.y * a.z * k + a.x * s, a.x * a.z * k + a.y * s, a.y * a.z * k - a.x * s, a.z * a.z * k + c); }
/** where a scale belongs on the animal; m = right, up and outward of the shard */
vec3 dragon(float id, float h, out mat3 m, out float size){
  float kind = fract(id * 377.0 + 0.31), a = h * 6.28318, t = fract(id * 89.0 + h), s = uFly - 0.15 - t * 3.6; size = 1.15;
  if (kind < 0.52) {
    mat3 f = frame(s); float r = mix(0.42, 0.92, smoothstep(0.0, 0.22, t)) * pow(1.0 - t, 0.75) + 0.05; r *= 1.0 + 0.16 * sin(t * 26.0 - uTime * 5.0) * uKick; vec3 o = cos(a) * f[2] + sin(a) * f[1]; m = mat3(f[0], cross(o, f[0]), o); size = 0.75 + 0.75 * r; return path(s) + o * r;
  }
  if (kind < 0.70) {
    // the head: two jaws that open with the voice, and two horns
    mat3 f = frame(uFly); float u = t, side = h < 0.5 ? -1.0 : 1.0, up = fract(h * 7.0); vec3 o; vec3 p = path(uFly - 0.1);
    // two eyes, each a handful of hot splinters
    if (kind > 0.68) { o = normalize(f[2] * side + 0.6 * f[1]); m = mat3(f[0], cross(o, f[0]), o); size = 0.42; return p + f[0] * (0.75 + 0.12 * cos(a * 5.0)) + f[1] * (0.62 + 0.10 * sin(a * 5.0)) + f[2] * side * 0.52; }
    if (up > 0.82) { float w = fract(h * 31.0); o = f[2] * side; m = mat3(f[1], -f[0], o); size = 1.0 - 0.6 * w; return p + f[1] * (0.6 + 1.7 * w) - f[0] * (0.2 + 1.9 * w * w) + o * (0.3 + 0.25 * w); }
    float b = fract(h * 13.0) * 3.14159, jaw = up < 0.5 ? 1.0 : -1.0, r = 0.80 * (1.0 - 0.62 * u) + 0.14 * smoothstep(0.75, 1.0, u); o = normalize(cos(b) * f[2] + jaw * sin(b) * f[1] * 0.75); m = mat3(f[0], cross(o, f[0]), o); size = 0.8; return p + f[0] * u * 2.7 + o * r + f[1] * jaw * u * (0.15 + 1.1 * uVoice);
  }
  if (kind < 0.93) {
    float w = pow(t, 0.75), side = h < 0.5 ? -1.0 : 1.0, c = fract(h * 11.0); mat3 f = frame(uFly - 0.62); float lift = uFlap * (w * w * 2.6 + 0.2) - 0.2;
    vec3 o = normalize(f[1] - f[2] * side * uFlap * w * 0.9); m = mat3(f[0], cross(o, f[0]), o); size = 1.6; float edge = 1.0 - 0.55 * w + 0.22 * abs(sin(w * 9.4)); return path(uFly - 0.62) + f[2] * side * (0.5 + 5.0 * w) + f[1] * (lift + 0.45) + f[0] * (0.9 * w - 2.1 * c * edge);
  }
  mat3 f = frame(s); float r = mix(0.42, 0.92, smoothstep(0.0, 0.22, t)) * pow(1.0 - t, 0.75) + 0.05; m = mat3(f[0], f[1], f[2]); size = 0.9; return path(s) + f[1] * (r + 0.28);
}
void main(){
  float loud = texelFetch(tBands, ivec2(int(clamp(aGlass.y, 0.0, 23.0)), 0), 0).r; vGlass = aGlass; vChance = aCell.w; vWin = aCell.xy + position.xy; vec3 q = position;
  float h = aCell.w, far = length(aCell.xy - vec2(0.0, 6.0)); vLoud = loud + 0.9 * exp(-abs(far - uRing) * 1.8) * exp(-uRing * 0.22) * uKick;
  // in the lead: the drums rattle it, more and more
  vec3 home = vec3(aCell.xy + vec2(0.0, 2.0), 0.0), dir = normalize(vec3(aCell.x * 0.55, (aCell.y - 5.0) * 0.45, 2.5 + 6.0 * h)); vec3 axis = vec3(h - 0.5, fract(h * 17.0) - 0.5, fract(h * 53.0) - 0.4);
  float shake = uLoose * uLoose; vec3 p0 = home + vec3(0.0, 0.0, shake * (0.25 * h + 0.35 * loud)); mat3 m0 = tumble(axis, shake * 0.35 * sin(uTime * 31.0 + h * 90.0));
  float e = 1.0 - exp(-uBurst * 1.5); vec3 air = home + dir * e * (5.0 + 15.0 * fract(h * 7.7)) - vec3(0.0, 0.25 * uBurst * uBurst, 0.0); air.y = max(air.y, 0.4); air.x = clamp(air.x, -6.0, 6.0); mat3 m1 = tumble(axis, (3.0 + 7.0 * h) * (1.0 - exp(-uBurst * 0.8)) * 2.0);
  mat3 md; float size; vec3 fly = dragon(aCell.z, h, md, size); float g = smoothstep(0.55 + h * 0.8, 1.7 + h * 0.8, uBurst), o = smoothstep(h * 0.6, h * 0.6 + 0.4, uOut);
  // in flight the colours sort themselves: fire on the back, sky in the wings
  float kind = fract(aCell.z * 377.0 + 0.31), along = fract(aCell.z * 89.0 + h); vSkin = vec3(kind < 0.52 ? 0.0 : kind < 0.68 ? 1.0 : kind < 0.70 ? 4.0 : kind < 0.93 ? 2.0 : 3.0, along, g * o);
  vec3 a = mix(air, fly, g); a.y += 1.6 * sin(3.14159 * g) * (h - 0.4); vec3 p = mix(p0, a, o); p.z += 2.5 * sin(3.14159 * o) * step(uOut, 0.999) * h;
  mat3 m; for (int i = 0; i < 3; i++) m[i] = normalize(mix(m0[i], mix(m1[i], md[i], g) + 0.001, o));
  q *= mix(1.0 - 0.16 * shake, mix(1.0, size, g), o); vIn = 1.0 - o; vP = p + m * q; vN = m * normal; gl_Position = projectionMatrix * viewMatrix * vec4(vP, 1.0);
}`;
/** uFlat: the picture that the sun throws into the church; otherwise what the camera sees */
export const SHARD_FRAG = /* glsl */ `
varying vec3 vP, vN, vGlass; varying vec2 vWin; varying float vIn, vLoud, vChance; varying vec3 vSkin; uniform vec3 uEye; uniform float uFlat, uDay, uNight, uTime;
${HASH}
${NOISE}
${PALETTE}
${SUN}
void main(){
  vec3 c = glass(floor(vGlass.x + 0.5)); c = pow(c, vec3(1.0 + 0.5 * (vChance - 0.5))) * (0.8 + 0.4 * fract(vChance * 9.0));
  int part = int(vSkin.x + 0.5); vec3 skin = part == 0 ? mix(vec3(1.0, 0.45, 0.03), vec3(0.85, 0.02, 0.10), smoothstep(0.0, 0.7, vSkin.y + 0.4 * (vChance - 0.5))) : part == 1 ? mix(vec3(1.0, 0.62, 0.05), vec3(1.0, 0.25, 0.02), vChance) : part == 2 ? mix(mix(vec3(0.04, 0.35, 0.95), uTintB, 0.3), vec3(0.50, 0.05, 0.85), vSkin.y) : part == 4 ? vec3(0.5, 1.0, 0.75) : vec3(0.95, 0.9, 0.6);
  c = mix(c, mix(c, skin, 0.78), vSkin.z);
  // mouth-blown: streaks and bubbles
  float s = fbm(vWin * vec2(1.3, 5.0) + vChance * 40.0); c *= 0.72 + 0.55 * s; float lead = vGlass.z < 0.0 ? 1.0 : smoothstep(0.024, 0.042, vGlass.z); float paint = vGlass.z < 0.0 ? 1.0 : 0.66 + 0.34 * smoothstep(0.03, 0.16, vGlass.z);
  float sun = uDay * (0.46 + 1.35 * vLoud); vec3 lit = c * paint * sun;
  if (uFlat > 0.5) { gl_FragColor = vec4(lit * lead * 1.5, 1.0); return; }
  vec3 v = normalize(uEye - vP), n = normalize(vN); if (dot(n, v) < 0.0) n = -n;
  vec3 w = vec3(0.0, 8.0, -1.0) - vP; float near = 1.0 / (1.0 + 0.012 * dot(w, w)); w = normalize(w);
  // in the air it is lit from behind, and flashes when it turns the right way
  float through = pow(max(dot(-v, w), 0.0), 2.0), glint = pow(max(dot(reflect(-w, n), v), 0.0), 28.0) + 0.35 * pow(max(dot(reflect(-uSun, n), v), 0.0), 60.0), rim = pow(1.0 - abs(dot(n, v)), 3.0);
  vec3 air = c * (0.16 + 0.9 * abs(dot(n, w)) * near + 1.5 * through * near + 1.1 * vLoud) * mix(1.0, 0.6, uNight) + (glint * 1.6 + rim * 0.25) * mix(vec3(1.0, 0.95, 0.85), c, 0.35) * near; if (vGlass.z < 0.0) air = air * 1.5 + c * 0.35; if (part == 4) air += c * 2.2 * vSkin.z;
  vec3 col = mix(air * mix(1.0, lead, 0.8), lit * lead + vec3(0.012, 0.011, 0.014) * (1.0 - lead), smoothstep(0.75, 1.0, vIn));
  gl_FragColor = vec4(col, 1.0);
}`;

/** the sky behind the glass; once the glass is gone every part of the music sends its own beam */
export const SKY_FRAG = /* glsl */ `
varying vec3 vP; uniform float uDay, uNight, uOut, uKick; uniform sampler2D tBands;
${PALETTE}
void main(){
  vec3 sky = mix(vec3(1.0, 0.86, 0.62), vec3(0.25, 0.42, 0.9), uNight) * (0.75 + 0.35 * smoothstep(2.0, 14.0, vP.y));
  float a = atan(vP.x, vP.y - 7.6) / 6.28318 + 0.5, r = length(vP.xy - vec2(0.0, 7.6)), k = a * 24.0, loud = texelFetch(tBands, ivec2(int(mod(k, 24.0)), 0), 0).r; float gap = smoothstep(0.02, 0.10, min(fract(k), 1.0 - fract(k)));
  vec3 beam = glass(mod(floor(k) * 5.0, 7.0)) * (0.10 + 2.6 * loud * loud) * gap * smoothstep(0.9, 1.1, r) + vec3(1.0, 0.85, 0.6) * smoothstep(1.02 + 0.5 * uKick, 0.8 + 0.5 * uKick, r) * 1.8;
  gl_FragColor = vec4(mix(sky, beam, uOut * (1.0 - uNight)) * uDay, 1.0);
}`;

export const STONE_VERT = /* glsl */ `varying vec3 vP, vN; void main(){ vP = position; vN = normal; gl_Position = projectionMatrix * viewMatrix * vec4(position, 1.0); }`;
export const STONE_FRAG = /* glsl */ `
varying vec3 vP, vN; uniform vec3 uEye; uniform float uCandle, uHole, uTime, uDay, uNight;
${HASH}
${NOISE}
${SUN}
void main(){
  vec3 n = normalize(vN); vec2 q = abs(n.y) > 0.7 ? vP.xz : abs(n.x) > abs(n.z) ? vP.zy : vP.xy;
  // blocks: a different grey for each, dark joints
  vec2 b = abs(n.y) > 0.7 ? vec2(1.3, 1.3) : vec2(1.5, 0.75); vec2 g = q / b; g.x += 0.5 * mod(floor(g.y), 2.0); vec2 f = min(fract(g), 1.0 - fract(g)) * b; float joint = smoothstep(0.0, 0.035, min(f.x, f.y)), tone = 0.75 + 0.35 * hash21(floor(g)), grain = 0.8 + 0.4 * fbm(q * 5.0);
  vec3 base = vec3(0.50, 0.46, 0.42) * tone * grain * mix(0.45, 1.0, joint);
  // the coloured picture on the floor, sharp near the window
  float lod = clamp(1.2 + vP.z * 0.09, 0.0, 4.0); vec3 c = base * sunAt(vP + n * 0.02, lod) * max(dot(n, -uSun), 0.0) * 4.2;
  vec3 w = vec3(0.0, 8.0, 0.4) - vP; float d2 = dot(w, w); vec3 glow = textureLod(tWindow, vec2(0.5), 8.0).rgb; c += base * glow * max(dot(n, normalize(w)) * 0.7 + 0.3, 0.0) * 22.0 / (12.0 + d2);
  // polished floor
  if (n.y > 0.9 && vP.y < 3.0) { vec3 r = reflect(normalize(vP - uEye), n); if (r.z < 0.0) { vec3 h = vP + r * (vP.z / -r.z); vec2 u = (h.xy - vec2(-4.0, 2.0)) / vec2(8.0, 12.0) + (fbm(vP.xz * 2.2) - 0.5) * 0.03; vec2 e = smoothstep(vec2(0.0), vec2(0.05), u) * smoothstep(vec2(1.0), vec2(0.95), u); c += e.x * e.y * textureLod(tWindow, clamp(u, 0.0, 1.0), 2.5).rgb * (0.10 + 0.55 * pow(1.0 - max(dot(-normalize(vP - uEye), n), 0.0), 4.0)) * joint; }
  }
  vec3 k = vec3(clamp(vP.x, -4.2, 4.2), 1.75, 2.2) - vP; float kd = dot(k, k); c += base * vec3(1.0, 0.48, 0.14) * uCandle * (0.5 + 0.5 * max(dot(n, normalize(k)), 0.0)) * 5.0 / (1.0 + kd) * (0.94 + 0.06 * sin(uTime * 11.0 + vP.x));
  c += base * mix(vec3(0.010, 0.011, 0.018), vec3(0.008, 0.012, 0.03), uNight);
  gl_FragColor = vec4(c, 1.0);
}`;

/** Light that hangs in the air: adds up the window along every line of sight */
export const SHAFT_FRAG = /* glsl */ `
varying vec2 vUv; uniform sampler2D tDepth; uniform mat4 uInv; uniform vec3 uEye; uniform float uSeed, uDust, uTime;
${HASH}
${SUN}
void main(){
  float z = texture2D(tDepth, vUv).r; vec4 h = uInv * vec4(vUv * 2.0 - 1.0, z * 2.0 - 1.0, 1.0); vec3 to = h.xyz / h.w, d = to - uEye; float len = min(length(d), 46.0); d = normalize(d);
  float jitter = fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(0.06711056, 0.00583715))) + uSeed); vec3 sum = vec3(0.0); const int N = 26; float st = len / float(N);
  for (int i = 0; i < N; i++) { vec3 p = uEye + d * st * (float(i) + jitter); float smoke = 0.75 + 0.25 * sin(p.x * 1.1 + uTime * 0.3 + 2.0 * sin(p.y * 0.6 + p.z * 0.35 - uTime * 0.2)); sum += sunAt(p, 1.6 + p.z * 0.07) * smoke * exp(-p.z * 0.035); }
  float phase = 0.55 + 1.3 * pow(max(dot(d, -uSun), 0.0), 3.0);
  gl_FragColor = vec4(sum * st * 0.052 * phase * uDust, 1.0);
}`;
export const MERGE_FRAG = /* glsl */ `varying vec2 vUv; uniform sampler2D tBase, tShaft; void main(){ vec3 c = texture2D(tBase, vUv).rgb + texture2D(tShaft, vUv).rgb; gl_FragColor = vec4(1.0 - exp(-c * 1.5), 1.0); }`;

export const DUST_VERT = /* glsl */ `
attribute vec3 aAt; uniform float uTime, uSize; varying vec3 vC;
${SUN}
void main(){ vec3 p = vec3(mod(aAt.x * 14.0 + uTime * 0.12 + sin(uTime * 0.3 + aAt.y * 20.0) * 0.4, 14.0) - 7.0, mod(aAt.y * 13.0 - uTime * 0.09, 13.0) + 0.4, aAt.z * 26.0 + 0.8); vC = sunAt(p, 1.0); gl_Position = projectionMatrix * viewMatrix * vec4(p, 1.0); gl_PointSize = clamp(uSize * 0.03 / gl_Position.w, 1.0, 9.0); }`;
export const DUST_FRAG = /* glsl */ `varying vec3 vC; void main(){ float d = length(gl_PointCoord - 0.5); gl_FragColor = vec4(vC * 0.9 * smoothstep(0.5, 0.1, d), 1.0); }`;

/** a row of candles that is an equaliser: every flame is one part of the music */
export const FLAME_VERT = /* glsl */ `
attribute vec4 aCandle; uniform sampler2D tBands; uniform float uCandle, uTime; uniform vec3 uCamX; varying vec2 vQ; varying float vH;
void main(){ float loud = texelFetch(tBands, ivec2(int(aCandle.w), 0), 0).r; vH = uCandle; float t = position.y + 0.5; vec3 p = aCandle.xyz + uCamX * position.x * (0.30 + 0.14 * loud) + vec3(0.0, t * (0.32 + 1.35 * loud) * uCandle, 0.0); p.x += 0.10 * t * t * sin(uTime * 7.0 + aCandle.x * 5.0); vQ = position.xy + vec2(0.0, 0.5); gl_Position = projectionMatrix * viewMatrix * vec4(p, 1.0); }`;
export const FLAME_FRAG = /* glsl */ `varying vec2 vQ; varying float vH; void main(){ float w = 0.42 * sin(pow(clamp(vQ.y, 0.0, 1.0), 0.6) * 3.14159) * (1.0 - 0.35 * vQ.y), a = smoothstep(w, w * 0.25, abs(vQ.x)); vec3 c = mix(vec3(1.0, 0.82, 0.45) * 2.6, vec3(1.0, 0.30, 0.04) * 1.5, vQ.y); c = mix(vec3(0.15, 0.3, 1.0), c, smoothstep(0.0, 0.22, vQ.y)); gl_FragColor = vec4(c * a * vH, 1.0); }`;
