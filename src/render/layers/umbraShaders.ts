import { HASH, NOISE } from '../glsl';

/** Two parallel lights: A shines along -z on the back wall, B along -x on the side wall */
const STAGE = /* glsl */ `
uniform sampler2D tShadowA, tShadowB; uniform vec3 uLampA, uLampB, uAmb, uWall, uEye; uniform vec2 uOn; uniform float uSoft, uTime, uShift;
const float W = 3.1, SPAN = 4.2, MID = 2.0, DEEP = 7.0;  // walls, half the width of a light, its height, its reach
float lit(sampler2D t, vec2 q, float z, float soft){
  vec2 u = vec2(q.x, q.y - MID) / SPAN * 0.5 + 0.5; if (any(greaterThan(abs(u - 0.5), vec2(0.499)))) return 1.0;
  float l = 0.0, px = soft / (2.0 * SPAN); for (int i = 0; i < 16; i++) { float a = float(i) * 2.39996, r = sqrt((float(i) + 0.5) / 16.0); l += step(z, texture2D(t, u + vec2(cos(a), sin(a)) * r * px).r); }
  return l / 16.0;
}
float litA(vec3 p, float soft){ return lit(tShadowA, p.xy, (DEEP - p.z) / (2.0 * DEEP) - 0.0025, soft); }
float litB(vec3 p, float soft){ return lit(tShadowB, vec2(-p.z, p.y), (DEEP - p.x) / (2.0 * DEEP) - 0.0025, soft); }
// a round pool of light, brighter in the middle
float pool(vec2 q){ float r = length((q - vec2(0.0, 1.85)) / vec2(1.0, 1.0)); return smoothstep(2.85, 2.7, r) * (1.0 - 0.28 * smoothstep(0.0, 2.8, r)); }`;

export const ROOM_FRAG = /* glsl */ `
varying vec2 vUv; uniform vec3 uCamX, uCamY, uCamZ; uniform float uTan, uAspect;
${HASH}${NOISE}${STAGE}
vec3 wall(vec3 p, bool back, float soft){
  vec2 q = back ? p.xy : vec2(p.z, p.y); float n = snoise(vec3(q * 1.3, back ? 1.0 : 5.0)) * 0.5 + snoise(vec3(q * 7.0, back ? 2.0 : 6.0)) * 0.25 + snoise(vec3(q * 34.0, 3.0)) * 0.2;
  vec3 base = uWall * (1.0 + 0.07 * n); float l = back ? litA(p, soft) * uOn.x : litB(p, soft) * uOn.y;
  vec3 c = base * uAmb * (1.0 - 0.35 * smoothstep(1.2, 0.0, min(p.y, (back ? p.x : p.z) + W)));
  c += base * (back ? uLampA : uLampB) * pool(back ? q : q - vec2(uShift, 0.0)) * l;
  // the lit wall colours the other one near the corner
  float near = exp(-(back ? p.x + W : p.z + W) * 0.9); c += base * (back ? uLampB * uOn.y : uLampA * uOn.x) * near * 0.16;
  float skirt = smoothstep(0.01, 0.0, abs(p.y - 0.17) - 0.008); return c * (1.0 - 0.45 * skirt) * mix(0.82, 1.0, step(0.17, p.y));
}
void main(){
  vec2 uv = (vUv * 2.0 - 1.0) * vec2(uAspect, 1.0) * uTan; vec3 d = normalize(uCamZ + uv.x * uCamX + uv.y * uCamY), o = uEye;
  float a = d.z < 0.0 ? (-W - o.z) / d.z : 1e5, b = d.x < 0.0 ? (-W - o.x) / d.x : 1e5, f = d.y < 0.0 ? -o.y / d.y : 1e5; vec3 c;
  if (f < min(a, b)) {
    // a waxed floor: boards, and the walls upside down in it
    vec3 p = o + d * f, r = vec3(d.x, -d.y, d.z); vec2 g = vec2(p.x * 3.2, p.z * 0.45 + 0.37 * floor(p.x * 3.2)); float h = hash21(floor(g)), seam = min(abs(fract(g.x) - 0.5), 0.5) ;
    r = normalize(r + 0.012 * vec3(snoise(vec3(p.xz * 6.0, 1.0)), 0.0, snoise(vec3(p.xz * 6.0, 8.0))));
    vec3 wood = uWall * vec3(0.34, 0.25, 0.2) * (0.75 + 0.4 * h + 0.12 * snoise(vec3(p.x * 22.0, p.z * 1.5, h * 9.0))) * smoothstep(0.5, 0.47, seam);
    c = wood * (uAmb * 0.9 + (uLampA * uOn.x * exp(-(p.z + W) * 0.55) + uLampB * uOn.y * exp(-(p.x + W) * 0.55)) * 0.35);
    float ra = r.z < 0.0 ? (-W - p.z) / r.z : 1e5, rb = r.x < 0.0 ? (-W - p.x) / r.x : 1e5, t = min(ra, rb), k = 0.08 + 0.55 * pow(1.0 - max(r.y, 0.0), 3.0);
    if (t < 1e4) c += wall(p + r * t, ra < rb, 0.05 + 0.05 * t) * k * smoothstep(0.5, 0.46, seam);
  } else if (min(a, b) < 1e4) c = wall(o + d * min(a, b), a < b, uSoft); else c = uWall * uAmb * 0.5;
  gl_FragColor = vec4(c, 1.0);
}`;

export const JUNK_VERT = /* glsl */ `
attribute vec4 aPos;   // place, size
attribute vec4 aSpin;  // axis, angle
attribute float aHue; attribute float aPaint;
varying vec3 vP, vN; flat varying float vHue; varying float vPaint;
void main(){
  float c = cos(aSpin.w), s = sin(aSpin.w); vec3 k = aSpin.xyz, p = position * aPos.w, n = normal;
  p = p * c + cross(k, p) * s + k * dot(k, p) * (1.0 - c); n = n * c + cross(k, n) * s + k * dot(k, n) * (1.0 - c);
  vP = p + aPos.xyz; vN = n; vHue = aHue; vPaint = aPaint; gl_Position = projectionMatrix * viewMatrix * vec4(vP, 1.0);
}`;
export const JUNK_FRAG = /* glsl */ `
varying vec3 vP, vN; flat varying float vHue; varying float vPaint; uniform vec3 uInks[6];
${STAGE}
void main(){
  vec3 n = normalize(vN), V = normalize(uEye - vP), base = vPaint > 0.5 ? uInks[int(vHue * 5.99) == 5 ? 0 : 5] : uInks[int(vHue * 5.99)];
  float la = max(n.z, 0.0) * litA(vP + n * 0.03, 0.015) * uOn.x, lb = max(n.x, 0.0) * litB(vP + n * 0.03, 0.015) * uOn.y, f = pow(1.0 - max(dot(n, V), 0.0), 4.0);
  vec3 r = reflect(-V, n); vec3 c = base * (uAmb * (0.75 + 0.35 * n.y) + uLampA * la * 0.95 + uLampB * lb * 0.95);
  // light that comes back from the walls
  c += base * (uLampA * uOn.x * max(-n.z, 0.0) + uLampB * uOn.y * max(-n.x, 0.0)) * 0.16;
  c += (uLampA * pow(max(r.z, 0.0), 60.0) * step(0.001, la) + uLampB * pow(max(r.x, 0.0), 60.0) * step(0.001, lb)) * 0.55 + uAmb * f * 0.5;
  gl_FragColor = vec4(c, 1.0);
}`;
