import { FINE, GAP, PITCH, TAIL, TALL, THICK } from '../../domino/chain';
import { COLS, ROWS } from '../../domino/pictures';

const n = (v: number) => v.toFixed(4);

export const DOMINO_VERT = /* glsl */ `
uniform sampler2D tFront, tTilt, tPicA, tPicB;
uniform float uDir, uShake, uRing, uRingAmp, uLeap, uTime;
attribute vec2 aCell;  // column, row
varying vec3 vP, vN; varying float vUp, vBack; flat varying int vInk;
float tab(float d){ return texture2D(tTilt, vec2((min(d, ${n(TAIL)}) * ${n(FINE)} + 0.5) / ${n(TAIL * FINE + 1)}, 0.5)).r; }
float rnd(float i){ return fract(sin(aCell.x * 12.99 + aCell.y * 78.23 + i * 37.7) * 43758.5); }
void main(){
  float q = uDir > 0.0 ? aCell.y : ${n(ROWS - 1)} - aCell.y;
  vec4 f = texelFetch(tFront, ivec2(int(aCell.x), 0), 0);   // falling front, rising front
  float a = f.x > q ? tab(f.x - q) : q > f.y ? -tab(q - f.y) : 0.0, rest = abs(a) / 1.21;
  vec2 mid = vec2((aCell.x - ${n((COLS - 1) / 2)}) * ${n(PITCH)}, (aCell.y - ${n((ROWS - 1) / 2)}) * ${n(GAP)});
  // a kick runs through the lying ones as a ring that lifts them; the standing ones only tremble
  float ring = exp(-pow((length(mid) - uRing) / 6.0, 2.0)) * uRingAmp;
  a *= 1.0 - 0.34 * ring * smoothstep(0.75, 1.0, rest);
  a += (1.0 - smoothstep(0.0, 0.08, rest)) * uShake * sin(uTime * (31.0 + 9.0 * rnd(1.0)) + rnd(2.0) * 6.3) * 0.07;
  float s = a < 0.0 ? -1.0 : 1.0;
  vec3 p = position, nn = normal;
  float x = clamp((f.x - q) / 34.0, 0.0, 1.0), up = uLeap * 4.0 * x * (1.0 - x) * (0.25 + 0.75 * rnd(3.0) * rnd(3.0));
  // tilt about the lower edge on the falling side
  p.z -= s * ${n(THICK / 2)};
  float c = cos(a), sn = sin(a);
  p.yz = vec2(p.y * c - p.z * sn, p.z * c + p.y * sn);
  nn.yz = vec2(nn.y * c - nn.z * sn, nn.z * c + nn.y * sn);
  p.z += s * ${n(THICK / 2)};
  if (up > 0.001) { // thrown by the drop: turns over in the air and lands where it belongs
    float t = 6.2832 * floor(1.0 + 2.0 * rnd(4.0)) * x * x * (3.0 - 2.0 * x), ct = cos(t), st = sin(t);
    vec3 o = vec3(0.0, 0.8, 0.0); p -= o;
    p.yz = vec2(p.y * ct - p.z * st, p.z * ct + p.y * st); nn.yz = vec2(nn.y * ct - nn.z * st, nn.z * ct + nn.y * st);
    p += o; p.y += up * 13.0;
  }
  vUp = position.y / ${n(TALL)};
  float side = normal.z * uDir;
  ivec2 cell = ivec2(aCell);
  vInk = abs(normal.z) < 0.5 ? 9 : int((side > 0.0 ? texelFetch(tPicB, cell, 0).r : texelFetch(tPicA, cell, 0).r) * 255.0 + 0.5);
  vBack = rnd(5.0);
  p.xz *= uDir; nn.xz *= uDir;  // the other pass is the same thing turned half around
  p.xz += mid;
  vP = p; vN = nn;
  gl_Position = projectionMatrix * viewMatrix * vec4(p, 1.0);
}`;

export const FLOOR_VERT = /* glsl */ `
varying vec3 vP, vN; varying float vUp, vBack; flat varying int vInk;
void main(){ vP = position; vN = vec3(0.0, 1.0, 0.0); vUp = 1.0; vBack = 0.0; vInk = 10; gl_Position = projectionMatrix * viewMatrix * vec4(position, 1.0); }`;

/** The giant: vUp and vBack carry the place on its face */
export const GIANT_VERT = /* glsl */ `
varying vec3 vP, vN; varying float vUp, vBack; flat varying int vInk;
void main(){
  vec4 w = modelMatrix * vec4(position, 1.0);
  vP = w.xyz; vN = mat3(modelMatrix) * normal; vUp = uv.y; vBack = uv.x - 0.5; vInk = abs(normal.z) > 0.5 ? 11 : 9;
  gl_Position = projectionMatrix * viewMatrix * w;
}`;

export const DOMINO_FRAG = /* glsl */ `
varying vec3 vP, vN; varying float vUp, vBack; flat varying int vInk;
uniform sampler2D tShadow;
uniform mat4 uSunMat;
uniform vec3 uSun, uEye, uInks[5], uWall;
uniform float uNight, uKick, uSpan;
uniform vec3 uSpot; // x, z, radius
uniform float uPips;
float pip(vec2 p, float k){ // the k-pattern of a die, 1..6
  float d = 9.0; vec2 q = abs(p); float s = p.x * p.y;
  if (mod(k, 2.0) > 0.5) d = length(p);
  if (k > 3.5 || (k > 1.5 && s > 0.0)) d = min(d, length(q - 0.27));
  if (k > 5.5) d = min(d, length(q - vec2(0.27, 0.0)));
  return smoothstep(0.012, 0.0, d - 0.085);
}
void main(){
  vec3 n = normalize(vN), V = normalize(uEye - vP);
  vec3 body = mix(uInks[0], uWall, 0.12) * (0.94 + 0.06 * vBack);
  vec3 base = vInk == 10 ? uWall : vInk == 9 ? body : uInks[clamp(vInk, 0, 4)] * (0.93 + 0.07 * vBack);
  if (vInk == 11) {
    vec2 p = vec2(vBack, fract(vUp * 2.0) - 0.5);
    base = mix(uInks[2], uInks[0], max(pip(p, uPips), step(abs(vUp - 0.5), 0.004) * step(abs(vBack), 0.42)));
  }
  // sun, through a small blurred shadow map
  vec4 h = uSunMat * vec4(vP + n * uSpan * 0.0016, 1.0); vec3 s = h.xyz * 0.5 + 0.5;
  float lit = 0.0; vec2 px = 1.0 / vec2(textureSize(tShadow, 0));
  for (int i = 0; i < 9; i++) { vec2 o = vec2(i % 3 - 1, i / 3 - 1) * px * 1.1; lit += step(s.z - 0.0012, texture2D(tShadow, s.xy + o).r); }
  lit = any(greaterThan(abs(s - 0.5), vec3(0.499))) ? 1.0 : lit / 9.0;
  float sun = max(dot(n, uSun), 0.0) * lit;
  // between standing dominoes little sky gets down to the floor
  float open = vInk >= 10 ? 1.0 : mix(0.38, 1.0, smoothstep(-0.2, 1.3, vP.y));
  if (vInk == 10 && abs(vP.x) < ${n((COLS * PITCH) / 2)} && abs(vP.z) < ${n((ROWS * GAP) / 2)}) open = 0.45;
  vec3 col = base * ((0.36 + 0.2 * n.y) * open + 0.72 * sun);
  // glossy plastic under two long softboxes
  vec3 r = reflect(-V, n);
  float strip = smoothstep(0.05, 0.0, abs(r.x * 0.35 + r.z * 0.8 - 0.42 * r.y) - 0.07) * step(0.0, r.y), fr = 0.05 + 0.5 * pow(1.0 - max(dot(n, V), 0.0), 5.0);
  if (vInk < 9) col += (strip * 0.16 + fr * 0.35) * open * mix(1.0, 0.25, uNight);
  // night: a single warm spotlight searches the field
  float d = length(vP.xz - uSpot.xy) / uSpot.z, beam = smoothstep(1.0, 0.72, d) * (0.85 + 0.3 * uKick);
  vec3 dark = base * (0.1 + 0.12 * max(n.y, 0.0) + 0.3 * sun) * mix(uInks[4], vec3(0.6), 0.4) + base * vec3(1.0, 0.93, 0.8) * beam * (0.3 * open + 1.3 * sun);
  col = mix(col, dark, uNight);
  float far = length(uEye - vP);
  if (vInk == 10) { // the floor runs into the wall without an edge
    float e = vP.y > 0.5 ? 1.0 : smoothstep(90.0, 330.0, length(vP.xz));
    col = mix(col, uWall * mix(1.0, 0.05, uNight), e);
  }
  gl_FragColor = vec4(col, 1.0);
}`;
