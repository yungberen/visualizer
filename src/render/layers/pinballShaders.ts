import { INSERTS } from '../../pinball/art';
import { BUMPERS, HALF, LONG } from '../../pinball/table';

export const BALLS = 12;
/** the lit wood; the chrome balls look at the same function */
const FIELD = /* glsl */ `
uniform sampler2D tArt; uniform vec4 uIns[${INSERTS.length}]; uniform vec2 uLamp[${INSERTS.length}]; uniform vec4 uBump[${BUMPERS.length}]; uniform vec4 uBall[${BALLS}]; uniform float uGlow, uDark, uKick, uTime;
vec3 hue(float h){ return clamp(abs(fract(h + vec3(0.0, 0.667, 0.333)) * 6.0 - 3.0) - 1.0, 0.0, 1.0); }
vec3 field(vec2 p, float full){
  vec3 art = texture2D(tArt, vec2(p.x / ${2 * HALF}.0 + 0.5, p.y / ${LONG}.0)).rgb, light = vec3(0.10, 0.12, 0.24) * mix(1.0, 0.25, uDark) + vec3(1.0, 0.86, 0.70) * uGlow, add = vec3(0.0);
  for (int i = 0; i < ${BUMPERS.length}; i++) { vec2 q = p - uBump[i].xy; light += hue(uBump[i].z) * uBump[i].w * 2.2 / (1.0 + dot(q, q) * 0.9); }
  for (int i = 0; i < ${INSERTS.length}; i++) { vec2 q = p - uIns[i].xy; float r = uIns[i].z, d = uIns[i].w > 0.5 ? max(abs(q.x) * 1.35 + q.y - 0.52, -q.y - 0.45) : length(q) - r, on = uLamp[i].y; if (dot(q, q) > 5.0) continue; vec3 k = mix(hue(uLamp[i].x), vec3(1.0), 0.12); float w = atan(q.y, q.x); float facet = 0.80 + 0.20 * cos(w * 12.0) * smoothstep(0.0, r, length(q)); if (d < 0.0 && full > 0.5) art = k * mix(0.20, 0.10, uDark); add += k * on * (d < 0.0 ? (1.25 + 0.9 * smoothstep(-0.05, -r, d)) * facet : 0.55 * exp(-d * 4.5)); }
  if (full > 0.5) for (int i = 0; i < ${BALLS}; i++) if (uBall[i].w > 0.5) { vec2 q = p - uBall[i].xy; light *= 1.0 - 0.75 * smoothstep(0.46, 0.10, length(q - vec2(0.03, -0.05))); }
  return art * light + add;
}`;
export const FIELD_VERT = /* glsl */ `varying vec3 vW; void main(){ vec4 w = modelMatrix * vec4(position, 1.0); vW = w.xyz; gl_Position = projectionMatrix * viewMatrix * w; }`;
export const FIELD_FRAG = /* glsl */ `varying vec3 vW; uniform sampler2D tDots; ${FIELD}
void main(){ vec2 p = vec2(vW.x, ${LONG / 2}.0 - vW.z); vec3 c = field(p, 1.0), v = normalize(cameraPosition - vW); float f = 0.03 + 0.55 * pow(1.0 - max(v.y, 0.0), 4.0);
  // thick lacquer: the display stands in it upside down
  vec3 r = vec3(-v.x, v.y, -v.z); float t = (-10.95 - vW.z) / min(r.z, -0.001); vec2 h = vec2(vW.x + r.x * t, r.y * t); float dots = texture2D(tDots, vec2(h.x / 9.0 + 0.5, (h.y - 1.95) / 2.25)).r; if (abs(h.x) < 4.5 && h.y > 1.95 && h.y < 4.2) c += vec3(1.0, 0.33, 0.03) * dots * f * 1.6; c += f * mix(vec3(0.10, 0.09, 0.22), vec3(0.02, 0.03, 0.09), uDark); gl_FragColor = vec4(c, 1.0); }`;
export const BALL_VERT = /* glsl */ `varying vec3 vW, vN; void main(){ vec4 w = modelMatrix * instanceMatrix * vec4(position, 1.0); vW = w.xyz; vN = normal; gl_Position = projectionMatrix * viewMatrix * w; }`;
export const BALL_FRAG = /* glsl */ `varying vec3 vW, vN; ${FIELD}
void main(){ vec3 v = normalize(cameraPosition - vW), n = normalize(vN), r = reflect(-v, n), c; if (r.y < -0.02) { vec3 h = vW - r * (vW.y / r.y); vec2 p = vec2(h.x, ${LONG / 2}.0 - h.z); c = abs(p.x) < ${HALF}.0 && p.y > 0.0 && p.y < ${LONG}.0 ? field(p, 0.0) : vec3(0.05, 0.025, 0.02); } else { float s = smoothstep(0.02, 0.0, abs(abs(r.x) - 0.42) - 0.10) * smoothstep(0.35, 0.6, r.y); c = mix(vec3(0.20, 0.15, 0.32), vec3(0.42, 0.42, 0.62), r.y) * mix(1.0, 0.45, uDark) + s * vec3(1.0, 0.95, 0.9) * mix(1.5, 0.25, uDark); }
  c = c * vec3(0.90, 0.93, 1.0) + pow(max(dot(r, normalize(vec3(0.2, 0.9, 0.4))), 0.0), 90.0) * mix(2.0, 0.5, uDark); gl_FragColor = vec4(c, 1.0); }`;
export const DOTS_FRAG = /* glsl */ `varying vec2 vUv; uniform sampler2D tDots; void main(){ vec2 g = vUv * vec2(128.0, 32.0), f = fract(g) - 0.5; float px = fwidth(g.x), v = texture2D(tDots, (floor(g) + 0.5) / vec2(128.0, 32.0)).r, near = 0.0; for (int i = -1; i <= 1; i++) for (int j = -1; j <= 1; j++) near += texture2D(tDots, (floor(g) + 0.5 + vec2(i, j)) / vec2(128.0, 32.0)).r; float m = mix(smoothstep(0.46, 0.38, length(f)), 0.6, smoothstep(0.5, 1.2, px)); vec3 c = mix(vec3(0.045, 0.016, 0.004), vec3(1.0, 0.31, 0.02) * (1.0 + 0.4 * smoothstep(0.35, 0.0, length(f))), v) * m + vec3(0.30, 0.07, 0.0) * near / 9.0 * 0.45; gl_FragColor = vec4(c, 1.0); }`;
export const DOTS_VERT = /* glsl */ `varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`;
