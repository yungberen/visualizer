import { SPECTRUM_BINS } from '../../audio/audioEngine';

export const HIST_N = 256;
/** sea history samples per second, and how fast a wave crosses the sea (units / s) */
export const HIST_HZ = 40;
export const WAVE_SPEED = 3.5;
export const CELL = 3.6;

/**
 * Liquid-metal sea with an endless grid of singing heads.
 * tSpec: SPECTRUM_BINS x 1 (one bin per head); tHist: HIST_N x 1, x = age, (bass, mid, high) swing.
 */
export const CHOIR_FRAG = /* glsl */ `
varying vec2 vUv;
uniform sampler2D tSpec, tHist;
uniform vec3 uCamPos, uCamX, uCamY, uCamZ, uFg, uAccent;
uniform vec2 uRes;
uniform vec2 uMode;
uniform float uTan, uTime, uSolo, uChoir, uMouth, uEyes, uKick, uBass, uHigh, uDrop, uSway, uMelt, uHistFrac, uOpacity;

const float CELL = ${CELL.toFixed(2)};
const vec3 EYE = vec3(0.27, 0.14, 0.6);
const vec3 MOUTH = vec3(0.0, -0.42, 0.66);

float hash(vec2 p){ p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }
mat2 rot(float a){ float c = cos(a), s = sin(a); return mat2(c, -s, s, c); }
float smin(float a, float b, float k){ float h = max(k - abs(a - b), 0.0) / k; return min(a, b) - h * h * k * 0.25; }
float smax(float a, float b, float k){ return -smin(-a, -b, k); }
float ell(vec3 p, vec3 r){ float k0 = length(p / r), k1 = length(p / (r * r)); return k0 * (k0 - 1.0) / max(k1, 1e-4); }
float seg(vec3 p, vec3 a, vec3 b, float ra, float rb){
  vec3 pa = p - a, ba = b - a; float h = clamp(dot(pa, ba) / dot(ba, ba), 0.0, 1.0);
  return length(pa - ba * h) - mix(ra, rb, h);
}
vec3 histAt(float age){
  float x = age * ${HIST_HZ.toFixed(1)} + uHistFrac;
  float i = floor(x), f = x - i; f = f * f * (3.0 - 2.0 * f);
  int n = ${HIST_N - 1};
  return mix(texelFetch(tHist, ivec2(clamp(int(i), 0, n), 0), 0).rgb, texelFetch(tHist, ivec2(clamp(int(i) + 1, 0, n), 0), 0).rgb, f);
}
float chladni(vec2 p, vec2 nm){
  p *= 3.14159;
  return cos(nm.x * p.x) * cos(nm.y * p.y) - cos(nm.y * p.x) * cos(nm.x * p.y);
}

// the head that owns the current cell; refreshed by locate()
vec2 gId = vec2(1e5); float gRise, gMouth, gEyes; vec3 gOff, gQ; mat2 gYaw, gRoll, gPitch;
void locate(vec2 xz){
  float row = floor(xz.y / CELL + 0.5);
  float stag = mod(abs(row), 2.0) * 0.5;
  float col = floor(xz.x / CELL - stag + 0.5);
  if (gId == vec2(col, row)) return;
  gId = vec2(col, row);
  bool solo = col == 0.0 && row == 0.0;
  float h = hash(gId + 7.1), ring = length(gId);
  // low voices close to the soloist, high voices out at the edge
  float bin = clamp(floor(4.0 + ring * 9.0 + h * 14.0), 0.0, ${(SPECTRUM_BINS - 1).toFixed(1)});
  float voice = texelFetch(tSpec, ivec2(int(bin), 0), 0).r;
  gRise = solo ? uSolo : smoothstep(0.0, 1.0, clamp(uChoir * 2.2 - ring * 0.13 - h * 0.25, 0.0, 1.0));
  // canon: the soloist's wave lifts a head and opens its mouth when it gets there
  vec3 wave = solo ? vec3(0.0) : histAt(length(vec2(col + stag, row)) * CELL / ${WAVE_SPEED.toFixed(1)});
  gMouth = solo ? uMouth : clamp(voice * 0.95 - 0.12 + max(wave.x, wave.y) * 0.9 + uDrop * 0.6, 0.0, 1.0);
  gEyes = solo ? uEyes : clamp(uEyes * 1.4 - h * 0.4, 0.0, 1.0);
  float ph = h * 6.28 * 0.25;
  gOff = vec3((col + stag) * CELL, mix(-1.9, 1.12, gRise) + gRise * (0.05 * sin(uTime * 0.7 + h * 6.28) + 0.3 * wave.x), row * CELL);
  // every head turns to follow the camera, each at its own pace; the soloist only glances
  vec3 toCam = uCamPos - gOff;
  float gaze = solo ? 0.35 : 0.9 - 0.35 * h;
  float yaw = clamp(atan(toCam.x, max(toCam.z, 0.2)), -1.2, 1.2) * gaze;
  float up = clamp(atan(toCam.y, length(toCam.xz)), -0.1, 0.55) * gaze;
  gYaw = rot(yaw + 0.08 * sin(uSway * 0.5 + ph));
  gRoll = rot(0.09 * sin(uSway + ph));
  gPitch = rot(-0.1 - up - gMouth * 0.16 + uKick * 0.05);
}
vec3 toHead(vec3 p){
  p -= gOff; p.xz = gYaw * p.xz; p.xy = gRoll * p.xy;
  p.y += 0.9; p.yz = gPitch * p.yz; p.y -= 0.9; // nod around the neck
  return p;
}
float eyeball(vec3 q){ return length(vec3(abs(q.x), q.yz) - EYE) - 0.15; }

float head(vec3 q){
  q.y += uMelt * 0.13 * sin(q.x * 9.0 + 1.3) * smoothstep(0.5, -0.7, q.y);
  float o = gMouth; vec3 s = vec3(abs(q.x), q.yz);
  float drop = o * 0.3;
  float d = ell(q - vec3(0.0, 0.32, -0.12), vec3(0.7, 0.78, 0.82));
  d = smin(d, ell(q - vec3(0.0, -0.36 - drop * 0.55, 0.14), vec3(0.46, 0.52 + drop * 0.35, 0.5)), 0.34);
  float neck = seg(q, vec3(0.0, -0.5, -0.12), vec3(0.0, -2.4, -0.35), 0.33, 0.5);
  if (d > 0.45 || q.z < -0.1) return smin(d, neck, 0.25); // the face only exists up front
  d = smin(d, ell(q - vec3(0.0, -0.72 - drop, 0.42), vec3(0.17, 0.13, 0.15)), 0.22);          // chin
  d = smin(d, ell(s - vec3(0.4, -0.08, 0.42), vec3(0.17, 0.14, 0.17)), 0.2);                   // cheekbones
  d = smax(d, -(length(s - vec3(0.27, 0.13, 0.84)) - 0.17), 0.16);                             // sockets
  d = smin(d, seg(s, vec3(0.1, 0.3, 0.71), vec3(0.42, 0.33, 0.54), 0.05, 0.035), 0.12);        // brow
  d = smin(d, seg(q, vec3(0.0, 0.24, 0.7), vec3(0.0, -0.1, 0.89), 0.045, 0.075), 0.1);         // nose
  d = smin(d, length(s - vec3(0.075, -0.13, 0.8)) - 0.05, 0.06);
  d = smin(d, eyeball(q), 0.035);
  // mouth: lips are a ring that follows the opening, the cavity is carved through it
  vec3 m = q - vec3(0.0, -0.42 - drop * 0.45, 0.0);
  vec2 r = vec2(0.2 - 0.05 * o, 0.012 + 0.25 * o);
  float e = (length(m.xy / r) - 1.0) * min(r.x, r.y + 0.05);
  float bow = 0.02 * cos(m.x * 16.0) * step(0.0, m.y);
  float lips = length(vec2(max(abs(e) - 0.01, 0.0), m.z - 0.655 + m.x * m.x * 1.4)) - 0.052 - bow * 0.5;
  d = smin(d, lips, 0.07);
  d = smax(d, -max(e + 0.012, 0.05 - m.z), 0.04);
  return smin(d, neck, 0.25);
}

float sea(vec2 p){
  float r = length(p);
  vec3 h = histAt(r / ${WAVE_SPEED.toFixed(1)});
  float fall = 1.0 / (1.0 + r * 0.09);
  float y = (h.x * 0.2 + h.y * 0.08) * fall * smoothstep(0.2, 1.4, r);
  y += chladni(p / (CELL * 2.0), uMode) * (0.012 + 0.05 * uBass);
  return y + 0.012 * sin(p.x * 2.3 + uTime) * sin(p.y * 1.9 - uTime * 0.8);
}

float map(vec3 p){
  locate(p.xz);
  float s = p.y > 0.7 ? p.y - 0.42 : (p.y - sea(p.xz)) * 0.85;
  if (gRise < 0.01) return s;
  vec3 q = gQ = toHead(p);
  float b = length(q - vec3(0.0, -0.25, 0.0)) - 1.4;
  return b > 0.4 ? min(b, s) : smin(head(q), s, 0.4);
}
// never step over a neighbouring cell without looking at its head
float border(vec3 p){
  vec2 l = abs(p.xz - gOff.xz);
  return max(CELL * 0.5 - max(l.x, l.y), 0.0) + 0.25;
}
vec3 normal(vec3 p, float e){
  vec2 k = vec2(1.0, -1.0);
  return normalize(k.xyy * map(p + k.xyy * e) + k.yyx * map(p + k.yyx * e) + k.yxy * map(p + k.yxy * e) + k.xxx * map(p + k.xxx * e));
}
// what the camera sees behind the heads: horizon only, the lamps exist just in reflections
vec3 sky(vec3 d){
  return uFg * 0.012 + mix(uAccent, uFg, 0.35) * exp(-abs(d.y - 0.03) * 26.0) * (0.1 + 0.16 * uBass);
}
// dark studio: two softboxes, a horizon band and a halo ring overhead
vec3 env(vec3 d){
  float hor = exp(-abs(d.y - 0.03) * 26.0);
  vec3 c = uFg * 0.02 + mix(uAccent, uFg, 0.35) * hor * (0.3 + 0.5 * uBass) + uAccent * 0.02 * exp(-max(d.y, 0.0) * 4.0);
  float a = atan(d.x, d.z);
  float box = smoothstep(0.34, 0.26, abs(abs(a) - 1.25)) * smoothstep(-0.05, 0.1, d.y) * smoothstep(0.95, 0.6, d.y);
  c += uFg * box * (0.75 + 0.5 * uHigh);
  float back = smoothstep(0.5, 0.2, abs(abs(a) - 2.7)) * smoothstep(0.0, 0.5, d.y);
  c += uAccent * back * 0.55;
  float halo = smoothstep(0.05, 0.0, abs(length(d.xz) - 0.42)) * step(0.0, d.y);
  return c + uFg * halo * (0.8 + uKick * 0.8);
}

void main(){
  vec2 uv = (vUv * 2.0 - 1.0) * vec2(uRes.x / uRes.y, 1.0) * uTan;
  vec3 ro = uCamPos, rd = normalize(uCamX * uv.x + uCamY * uv.y - uCamZ);
  float t = 0.02, d = 0.0; vec3 glow = vec3(0.0); bool hit = false;
  for (int i = 0; i < 72; i++){
    vec3 p = ro + rd * t;
    d = map(p);
    if (d < 0.0006 + 0.0013 * t){ hit = true; break; }
    if (t > 42.0 || (p.y > 3.2 && rd.y > 0.0)) break;
    float stp = min(d * 0.9, border(p));
    if (gRise > 0.3){ // the voice leaves the mouth as a cone of light
      vec3 hq = gQ, q = hq - MOUTH; float ax = max(q.z, 0.0);
      vec2 cl = abs(p.xz - gOff.xz);
      float in1 = smoothstep(CELL * 0.5, CELL * 0.28, max(cl.x, cl.y)) * stp; // light ends before the cell does
      float w = 0.1 + ax * 0.32;
      glow += uAccent * gMouth * gMouth * exp(-dot(q.xy, q.xy) / (w * w)) * exp(-ax * 1.1) * step(0.0, q.z) * in1 * 0.55;
      vec2 ey = vec2(abs(hq.x) - EYE.x, hq.y - EYE.y); // on the drop every eye fires
      glow += mix(uFg, uAccent, 0.4) * uDrop * gEyes * exp(-dot(ey, ey) * 260.0) * exp(-max(hq.z, 0.0) * 0.45) * step(EYE.z, hq.z) * in1 * 0.9;
    }
    t += stp;
  }
  vec3 col = sky(rd);
  if (hit){
    vec3 p = ro + rd * t;
    vec3 n = normal(p, 0.0015 + t * 0.0012);
    float ao = clamp(0.35 + 0.65 * (map(p + n * 0.22) / 0.2), 0.0, 1.0);
    locate(p.xz);
    vec3 q = toHead(p);
    vec3 rf = reflect(rd, n);
    float fr = pow(1.0 - max(dot(n, -rd), 0.0), 4.0);
    float onHead = smoothstep(0.08, 0.35, p.y - sea(p.xz)) * step(0.01, gRise);
    col = env(rf) * mix(vec3(0.75) + 0.25 * uFg, vec3(1.15), fr) * ao;
    col += uFg * 0.05 * max(n.y, 0.0) * ao * onHead;

    // kintsugi: Chladni nodal lines burn through the skin with the bass
    vec2 cp = vec2(atan(q.x, q.z) * 0.75, q.y * 0.8);
    float c = chladni(cp, uMode);
    float line = 1.0 - smoothstep(0.0, 1.4, abs(c) / (fwidth(c) + 0.03));
    col += uAccent * line * onHead * (0.1 + 1.3 * uBass * uBass + uDrop * 0.6) * smoothstep(0.95, 0.2, q.y) / (1.0 + t * t * 0.02);
    // same figure, faint, on the sea
    vec3 h = histAt(length(p.xz) / ${WAVE_SPEED.toFixed(1)});
    col += mix(uFg, uAccent, 0.6) * (1.0 - onHead) * smoothstep(0.15, 0.7, h.z + h.y * 0.5) * 0.16 / (1.0 + t * 0.06);

    // eyes: lids part, light behind them
    float eb = eyeball(q);
    float lid = smoothstep(0.02, -0.02, abs(q.y - EYE.y) - 0.1 * gEyes * sqrt(max(1.0 - pow((abs(q.x) - EYE.x) / 0.15, 2.0), 0.0)));
    float iris = smoothstep(0.05, 0.04, length(vec2(abs(q.x) - EYE.x, q.y - EYE.y)));
    float eye = smoothstep(0.03, 0.005, eb) * lid * step(0.02, gEyes) * onHead;
    col = mix(col, mix(uFg, uAccent, 0.35) * (1.3 + uDrop) * (1.0 - iris * 0.92), eye);
    // throat
    float o = gMouth;
    vec2 mr = vec2(0.2 - 0.05 * o, 0.012 + 0.25 * o);
    float in_ = smoothstep(1.02, 0.8, length((q.xy - vec2(0.0, -0.42 - o * 0.135)) / mr)) * smoothstep(0.62, 0.3, q.z) * step(0.0, q.z) * onHead;
    col = mix(col, uAccent * (0.35 + 1.1 * o) * (0.6 + 0.4 * sin(q.z * 40.0 + uTime * 9.0)), in_);
    // each voice lights the metal in front of it
    vec3 toM = q - MOUTH - vec3(0.0, 0.0, 0.5);
    col += uAccent * gMouth * gRise * 0.16 / (0.25 + dot(toM, toM)) * ao;
    col = mix(col, sky(vec3(rd.x, 0.02, rd.z)), 1.0 - exp(-t * t * 0.0022));
  }
  col += glow;
  gl_FragColor = vec4(col * uOpacity, 1.0);
}`;

export const CHOIR_COMP = /* glsl */ `
varying vec2 vUv; uniform sampler2D tMap;
void main(){ gl_FragColor = vec4(texture(tMap, vUv).rgb, 1.0); }`;
