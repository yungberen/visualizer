/** flat ink on paper; `uDark` turns the map into its night version */
const PRINT = /* glsl */ `
uniform vec3 uEye, uPaper, uInk; uniform float uLift, uDark, uFog, uKick, uTime;
vec3 air(vec3 c, vec3 p){ float d = distance(p, uEye) * uFog; return mix(uPaper, c, exp(-d * d)); }`;
const TRACK = /* glsl */ `
attribute vec3 aAt; attribute vec4 aRun; attribute vec2 aWhere, aSide; uniform float uLift, uWidth, uHead, uGrow; uniform sampler2D tPast; uniform float uFrom[8]; varying vec3 vP, vN; varying vec4 vS; flat varying float vLine;
float past(float line, float age){ age = clamp(age, 0.0, 126.0); float i = floor(age); int h = int(uHead) + 256; float a = texelFetch(tPast, ivec2((h - int(i)) % 128, int(line)), 0).r, b = texelFetch(tPast, ivec2((h - int(i) - 1) % 128, int(line)), 0).r; return mix(a, b, age - i); }
/** aRun: direction x z, rise, twist; aWhere: place on the line, line; aSide: corner */
void track(out vec3 p, out vec3 n, out vec3 side){
  float s = aWhere.x, line = aWhere.y, d = abs(s - uFrom[int(line)]), b = past(line, d * 5.0); vec3 t = normalize(vec3(aRun.x, aRun.z * uLift, aRun.y)), u = normalize(vec3(0.0, 1.0, 0.0) - t * t.y), r = cross(t, u); float a = aRun.w * uLift, c = cos(a), k = sin(a); vec3 up = u * c + r * k; side = r * c - u * k;
  float w = uWidth * (0.13 + 0.20 * b * b), h = mix(0.004, 0.05, uLift); p = vec3(aAt.x, aAt.y * uLift + (8.0 - line) * 0.004 * (1.0 - uLift), aAt.z) + side * aSide.x * w + up * (aSide.y - 1.0) * h; n = normal.x * side + normal.y * up; vS = vec4(s, aSide.x, d - uGrow, b); vLine = line; vP = p; vN = n;
}`;
export const LINE_VERT = `${TRACK} void main(){ vec3 p, n, s; track(p, n, s); gl_Position = projectionMatrix * viewMatrix * vec4(p, 1.0); }`;
/** only the top face, the others would lie in the same place; the shadow falls straight onto the paper, away from the sun */
export const SHADE_VERT = `${TRACK} void main(){ vec3 p, n, s; track(p, n, s); p = vec3(p.x - 0.45 * p.y, 0.001 + 0.03 * uLift, p.z + 0.3 * p.y); vP = p; gl_Position = normal.y > 0.5 ? projectionMatrix * viewMatrix * vec4(p, 1.0) : vec4(2.0, 2.0, 2.0, 1.0); }`;
export const SHADE_FRAG = /* glsl */ `varying vec3 vP; varying vec4 vS; ${PRINT} void main(){ if (vS.z > 0.0) discard; float d = distance(vP, uEye) * uFog; gl_FragColor = vec4(uInk * 0.25, 0.17 * uLift * exp(-d * d) * (1.0 - 0.8 * uDark)); }`;
export const LINE_FRAG = /* glsl */ `
varying vec3 vP, vN; varying vec4 vS; flat varying float vLine; uniform vec3 uTone[8];
${PRINT}
void main(){
  if (vS.z + 0.14 * vS.y * vS.y > 0.0) discard; vec3 c = uTone[int(vLine)]; float x = abs(vS.y);
  // on the paper one flat colour, in the air a track with rails and ties
  float lit = 0.80 + 0.20 * dot(normalize(vN), normalize(vec3(0.35, 0.9, -0.25))); vec3 t = c * mix(1.0, lit, uLift);
  float aa = fwidth(vS.y) + 1e-4, rail = smoothstep(0.09 + aa, 0.09, abs(x - 0.62)), tie = smoothstep(0.13, 0.10, abs(fract(vS.x * 3.2) - 0.5)) * step(x, 0.8) * clamp(1.0 - fwidth(vS.x * 3.2) * 2.0, 0.0, 1.0); t = mix(t, vec3(1.0), clamp(rail * 0.95 + tie * 0.45, 0.0, 1.0) * uLift * step(x, 0.985)); t += c * uDark * (0.15 + 0.9 * vS.w * vS.w); gl_FragColor = vec4(air(t, vP), 1.0);
}`;
/** paper: water, a grid like a map has */
export const GROUND_VERT = /* glsl */ `varying vec3 vP; void main(){ vP = position; gl_Position = projectionMatrix * viewMatrix * vec4(position, 1.0); }`;
export const GROUND_FRAG = /* glsl */ `
varying vec3 vP;
${PRINT}
float hash(vec2 p){ vec3 q = fract(vec3(p.xyx) * 0.1031); q += dot(q, q.yzx + 33.33); return fract((q.x + q.y) * q.z); }
void main(){
  vec2 p = vP.xz; float bend = p.y > 2.5 ? p.x + 0.0 : p.y > -4.5 ? p.x + (p.y - 2.5) : p.x - 7.0; float sea = abs(bend - 6.2) - 1.05, a = fwidth(sea); vec3 blue = mix(vec3(0.46, 0.74, 0.90), vec3(0.02, 0.05, 0.16), uDark), c = mix(blue, uPaper, smoothstep(-a, a, sea));
  vec2 g = abs(fract(p / 2.0) - 0.5) * 2.0, w = fwidth(p) * 1.2; float grid = max(smoothstep(w.x, 0.0, g.x), smoothstep(w.y, 0.0, g.y)); c = mix(c, uInk, 0.07 * grid);
  // night: windows of the city
  vec2 q = p * 3.0, i = floor(q), o = fract(q) - 0.5; float h = hash(i); c += uDark * step(0.80, h) * smoothstep(0.10, 0.04, max(abs(o.x), abs(o.y))) * smoothstep(a, 3.0 * a + 0.2, sea) * mix(vec3(1.0, 0.75, 0.35), vec3(0.6, 0.8, 1.0), fract(h * 17.0)) * (0.25 + 0.3 * sin(uTime * 0.7 + h * 90.0)) * clamp(1.4 - length(w) * 6.0, 0.0, 1.0);
  gl_FragColor = vec4(air(c, vP), 1.0);
}`;
export const THING_VERT = /* glsl */ `attribute vec4 iTone; varying vec3 vP, vN, vL; varying vec4 vTone; void main(){ vec4 p = instanceMatrix * vec4(position, 1.0); vP = p.xyz; vL = position; vN = normalize(mat3(instanceMatrix) * normal); vTone = iTone; gl_Position = projectionMatrix * viewMatrix * p; }`;
export const THING_FRAG = /* glsl */ `varying vec3 vP, vN; varying vec4 vTone; ${PRINT} void main(){ float l = mix(1.0, 0.78 + 0.22 * dot(normalize(vN), normalize(vec3(0.35, 0.9, -0.25))), uLift); gl_FragColor = vec4(air(vTone.rgb * l + vTone.rgb * vTone.a, vP), 1.0); }`;
export const CAR_FRAG = /* glsl */ `
varying vec3 vP, vN, vL; varying vec4 vTone;
${PRINT}
void main(){
  vec3 c = mix(vec3(0.022, 0.025, 0.04), vec3(0.8), uDark * 0.85), n = normalize(vN); float roof = smoothstep(0.075, 0.085, vL.y); c = mix(c, vTone.rgb, roof * step(abs(vL.x), 0.07)); float win = step(-0.02, vL.y) * step(vL.y, 0.055) * step(0.16, abs(fract(vL.z * 6.0) - 0.5) + 0.02) * (1.0 - roof); c = mix(c, vec3(1.0, 0.86, 0.45) * (0.75 + 0.5 * uKick), win); c *= 0.8 + 0.2 * n.y; gl_FragColor = vec4(air(c, vP), 1.0);
}`;
export const NAME_VERT = /* glsl */ `attribute vec4 iUv, iTone; varying vec2 vUv, vQ; varying vec3 vP; varying vec4 vTone; void main(){ vec4 p = instanceMatrix * vec4(position, 1.0); vP = p.xyz; vQ = uv; vUv = iUv.xy + uv * iUv.zw; vTone = iTone; gl_Position = projectionMatrix * viewMatrix * p; }`;
export const NAME_FRAG = /* glsl */ `varying vec2 vUv, vQ; varying vec3 vP; varying vec4 vTone; uniform sampler2D tNames; ${PRINT} void main(){ float t = smoothstep(0.35, 0.65, texture2D(tNames, vUv).r), board = vTone.a; vec3 c = mix(uInk, mix(vTone.rgb, vec3(1.0), t), board); float a = mix(t, 1.0, board); if (a < 0.02) discard; float d = distance(vP, uEye) * uFog; gl_FragColor = vec4(c, a * exp(-d * d)); }`;
/** the sign on the platform, over the picture */
export const SIGN_FRAG = /* glsl */ `
varying vec2 vUv; uniform sampler2D tSign; uniform float uAspect, uShow;
void main(){
  vec2 p = (vUv - vec2(0.5, 0.155 - 0.25 * (1.0 - uShow))) * vec2(uAspect, 1.0), h = vec2(0.52, 0.075); vec2 q = abs(p) - h; if (q.x > 0.012 || q.y > 0.012) discard; vec3 c = vec3(0.09, 0.09, 0.10); if (q.x < 0.0 && q.y < 0.0) { vec2 u = p / h * 0.5 + 0.5, n = vec2(208.0, 30.0), i = (floor(u * n) + 0.5) / n, f = fract(u * n) - 0.5; float on = step(0.45, texture2D(tSign, i).r); c = mix(vec3(0.045), vec3(1.0, 0.62, 0.05) * 1.1, on * 0.95 + 0.05) * mix(0.35, 1.0, smoothstep(0.5, 0.3, length(f))); }
  gl_FragColor = vec4(c, 1.0);
}`;
