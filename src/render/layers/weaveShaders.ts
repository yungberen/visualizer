/** GLSL for the WEAVE layer. Slots: 0 active web, 1 falling web, 2..4 ghost webs. */

export const SLOTS = 5;
export const PLUCKS = 4;
/** subdivisions along every thread, so a pluck wave can bend it */
export const THREAD_SEGS = 16;

export const FOG = /* glsl */ `uniform float uFogNear, uFogFar; float fog(float d){ return 1.0 - smoothstep(uFogNear, uFogFar, d); }`;

/** transverse wave running outward from each recent pluck; glow = how much of it passes here */
export const PLUCK = /* glsl */ `
uniform vec4 uPluck[${PLUCKS}]; uniform float uPluckAmp[${PLUCKS}];
float pluck(vec3 p, out float glow){
  float off = 0.0; glow = 0.0;
  for (int i = 0; i < ${PLUCKS}; i++) {
    float age = uTime - uPluck[i].w;
    if (age < 0.0 || age > 3.0) continue;
    float d = distance(p, uPluck[i].xyz);
    float front = d - 5.0 * age;
    float env = exp(-front * front / 0.5) * exp(-1.4 * age) * uPluckAmp[i];
    off += env * sin(9.0 * d);
    glow += env;
  }
  return off;
}`;

/** web slots: build progress, fade, fall clock, plane normal */
export const SLOT_UNIFORMS = /* glsl */ `
uniform float uWork[${SLOTS}], uAlpha[${SLOTS}], uFall[${SLOTS}]; uniform vec3 uNormal[${SLOTS}]; uniform float uDecay;`;

/** where a thread point sits once built progress, pluck waves and the fall are applied */
export const THREAD_POINT = /* glsl */ `
vec3 threadPoint(vec3 A, vec3 B, int slot, float aR, float x, out float glow, out float fade){
  vec3 p = mix(A, B, x);
  glow = 0.0;
  // ghost webs hang still: parallax from the moving camera is enough
  if (slot < 2) p += uNormal[slot] * pluck(p, glow);
  float tf = uFall[slot] > 0.0 ? max(0.0, uFall[slot] - aR * 0.6 * uDecay) : 0.0;
  p.y -= 4.9 * tf * tf;
  fade = uAlpha[slot] * (1.0 - smoothstep(0.0, 1.2, tf));
  return p;
}`;

export const THREAD_VERT = /* glsl */ `
uniform float uTime, uWidth, uMinPx; uniform vec2 uRes;
${SLOT_UNIFORMS}
${PLUCK}
${THREAD_POINT}
attribute vec3 aA, aB; attribute vec4 aW; attribute float aR;
varying float vAcross, vAlong, vFade, vTip, vGlow, vD, vAW, vKind; varying vec3 vWorld, vN;
void main(){
  int slot = int(aW.z + 0.5);
  float w0 = aW.x, w1 = aW.y, work = uWork[slot];
  float frac = w1 > w0 ? clamp((work - w0) / (w1 - w0), 0.0, 1.0) : step(w0, work);
  vec3 B = mix(aA, aB, frac);
  float x = position.x;
  float dx = x < 0.999 ? 1.0 / ${THREAD_SEGS}.0 : -1.0 / ${THREAD_SEGS}.0;
  float glow, fade, g2, f2;
  vec3 p = threadPoint(aA, B, slot, aR, x, glow, fade);
  vec3 q = threadPoint(aA, B, slot, aR, x + dx, g2, f2);
  vec4 c0 = projectionMatrix * viewMatrix * vec4(p, 1.0);
  vec4 c1 = projectionMatrix * viewMatrix * vec4(q, 1.0);
  vec2 s0 = c0.xy / max(c0.w, 1e-4) * uRes * 0.5, s1 = c1.xy / max(c1.w, 1e-4) * uRes * 0.5;
  vec2 t = (s1 - s0) * sign(dx);
  t = length(t) > 1e-5 ? normalize(t) : vec2(1.0, 0.0);
  vec2 nrm = vec2(-t.y, t.x);
  // world width in pixels; thinner than minPx is drawn at minPx but fainter, so far silk stays fine instead of fat
  float pxW = uWidth * projectionMatrix[1][1] * uRes.y * 0.5 / max(c0.w, 1e-4);
  float px = clamp(pxW, uMinPx, 6.0); // a thread brushing the lens must not become a glowing rope
  c0.xy += nrm * position.y * px * 0.5 / (uRes * 0.5) * c0.w;
  gl_Position = frac > 0.0 ? c0 : vec4(0.0, 0.0, 2.0, 1.0);
  float len = distance(aA, aB);
  vAcross = position.y;
  vAlong = x * frac * len;
  vTip = frac < 1.0 ? exp(-(1.0 - x) * frac * len / 0.15) : 0.0;
  vFade = fade;
  vGlow = glow;
  vD = c0.w;
  vAW = mix(0.45, 1.0, min(1.0, pxW / uMinPx)); // far silk still catches the light
  vKind = aW.w;
  vWorld = p;
  vN = uNormal[slot];
}`;

export const THREAD_FRAG = /* glsl */ `
uniform vec3 uFg, uAccent, uAccent2; uniform float uOpacity, uTime;
${FOG}
varying float vAcross, vAlong, vFade, vTip, vGlow, vD, vAW, vKind; varying vec3 vWorld, vN;
void main(){
  float prof = exp(-vAcross * vAcross * 4.0);
  float kb = vKind < 0.5 ? 0.5 : vKind < 1.5 ? 0.8 : vKind < 2.5 ? 0.7 : vKind < 3.5 ? 0.6 : vKind < 4.5 ? 1.0 : 0.45;
  // thin-film sheen built from the palette: the colour slides with the viewing angle and along the thread
  vec3 V = normalize(cameraPosition - vWorld);
  float ph = 6.0 * (1.0 - abs(dot(V, vN))) + 3.0 * vAlong + 0.4 * uTime;
  vec3 w = 0.5 + 0.5 * cos(ph + vec3(0.0, 2.09, 4.19));
  vec3 irid = (uFg * w.x + uAccent * w.y + uAccent2 * w.z) / (w.x + w.y + w.z);
  vec3 col = mix(uFg, irid, 0.35) * kb;
  col += uAccent * (vTip * 1.5 + vGlow * 12.0);
  gl_FragColor = vec4(col * prof * vAW * vFade * fog(vD) * uOpacity * 0.85, 1.0);
}`;

/** body, legs, joints: dark chitin, rim light so the shape reads on black, a dorsal pattern that breathes with the bass */
export const CHITIN_VERT = /* glsl */ `
attribute float aPart; // 0 thorax, 1 abdomen, 2 leg, 3 joint, 4 palp / chelicera
varying vec3 vN, vW, vL; varying float vPart, vD;
vec3 shape(vec3 p){
  // unit primitives into body parts: a pear-shaped carapace, an egg-shaped abdomen with shoulders, spindle leg segments
  if (aPart < 0.5) { p.xy *= 1.0 - 0.3 * max(p.z, 0.0); p.y *= p.y < 0.0 ? 0.7 : 1.0; }
  else if (aPart < 1.5) { p.xy *= 1.0 + 0.18 * p.z; p.y *= p.y < 0.0 ? 0.8 : 1.0; }
  else if (aPart > 1.5 && aPart < 2.5 || aPart > 3.5) p.xz *= mix(1.0, 0.6, p.y) * (0.82 + 0.22 * sin(3.14159 * p.y));
  return p;
}
void main(){
  vL = position; vPart = aPart;
  vec3 s = vec3(length(instanceMatrix[0].xyz), length(instanceMatrix[1].xyz), length(instanceMatrix[2].xyz));
  vN = normalize(mat3(modelMatrix) * (mat3(instanceMatrix) * (normal / (s * s))));
  vec4 w = modelMatrix * instanceMatrix * vec4(shape(position), 1.0);
  vW = w.xyz;
  vec4 mv = viewMatrix * w;
  vD = -mv.z;
  gl_Position = projectionMatrix * mv;
}`;

export const CHITIN_FRAG = /* glsl */ `
uniform vec3 uFg, uAccent, uAccent2; uniform float uOpacity, uBass, uTime;
${FOG}
varying vec3 vN, vW, vL; varying float vPart, vD;
void main(){
  vec3 N = normalize(vN), V = normalize(cameraPosition - vW);
  if (dot(N, V) < 0.0) N = -N;
  // a key light from above the lens so the form reads in the dark, plus a cold rim from behind
  vec3 L = normalize(V + vec3(0.0, 0.9, 0.0)), H = normalize(L + V);
  float ndv = clamp(dot(N, V), 0.0, 1.0);
  float diff = max(dot(N, L), 0.0), spec = pow(max(dot(N, H), 0.0), 40.0);
  vec3 dark = vec3(0.045, 0.03, 0.02), tanC = vec3(0.32, 0.22, 0.12), cream = vec3(0.75, 0.66, 0.5);
  vec3 alb = dark;
  vec3 glow = vec3(0.0);
  if (vPart < 0.5) {
    alb = mix(tanC * 0.6, dark, smoothstep(0.12, 0.3, abs(vL.x))); // pale midline on the carapace
  } else if (vPart < 1.5) {
    // abdomen, local x = side, y = up, z = forward: a dark leaf (folium) on ochre, a pale cross of spots, faint chevrons
    float u = vL.z, v = abs(vL.x);
    float dorsal = smoothstep(-0.1, 0.4, vL.y);
    float leaf = smoothstep(0.02, 0.0, v - (0.42 - 0.25 * u * u)) * dorsal;
    alb = mix(vec3(0.2, 0.12, 0.05), vec3(0.07, 0.045, 0.025), leaf);
    float band = abs(fract(u * 2.2 + v * 1.4 - uTime * 0.03) - 0.5) * 2.0;
    float chev = (1.0 - smoothstep(0.08, 0.2, band)) * (1.0 - smoothstep(0.15, 0.6, v)) * leaf;
    float crs = (1.0 - smoothstep(0.03, 0.06, length(vec2(v, u - 0.35)))) + (1.0 - smoothstep(0.025, 0.05, length(vec2(v - 0.16, u - 0.35))))
                + (1.0 - smoothstep(0.025, 0.05, length(vec2(v, u - 0.12)))) + (1.0 - smoothstep(0.025, 0.05, length(vec2(v, u - 0.58))));
    alb = mix(alb, cream, clamp(crs * dorsal + chev * 0.35, 0.0, 1.0));
    glow = uAccent * chev * 0.12 * uBass; // the only trace of the palette: a faint pulse along the chevrons
  } else if (vPart < 2.5 || vPart > 3.5) {
    float ring = 1.0 - smoothstep(0.06, 0.16, vL.y) + smoothstep(0.78, 0.94, vL.y);
    alb = mix(tanC * 0.45, dark, clamp(ring, 0.0, 1.0)); // brown segments darkening into each joint, like an Araneus leg
  }
  vec3 col = alb * (0.18 + 1.1 * diff) + vec3(1.0, 0.95, 0.88) * spec * 0.25 + mix(uFg, uAccent2, 0.3) * pow(1.0 - ndv, 4.0) * 0.2 + glow;
  gl_FragColor = vec4(col * fog(vD) * uOpacity, 1.0);
}`;

/** eyes: black glass, a pinpoint highlight, an accent glow capped at 1.6 */
export const EYE_FRAG = /* glsl */ `
uniform vec3 uFg, uAccent; uniform float uOpacity, uBass;
${FOG}
varying vec3 vN, vW, vL; varying float vPart, vD;
void main(){
  vec3 N = normalize(vN), V = normalize(cameraPosition - vW);
  float ndv = clamp(dot(N, V), 0.0, 1.0);
  float spec = pow(max(dot(reflect(-V, N), normalize(vec3(0.4, 0.8, 0.6))), 0.0), 120.0);
  vec3 col = vec3(0.01) + uAccent * min(1.0, 0.12 + 0.5 * uBass) * pow(ndv, 3.0) + uFg * spec * 1.2; // black glass, a deep red glint inside
  gl_FragColor = vec4(col * fog(vD) * uOpacity, 1.0);
}`;


/** dew: camera-facing drops strung on the spiral threads; they ride the same pluck wave and fall as the thread they sit on */
export const DEW_VERT = /* glsl */ `
uniform float uTime; uniform vec2 uRes;
${SLOT_UNIFORMS}
${PLUCK}
${THREAD_POINT}
attribute vec3 aA, aB; attribute vec4 aW; attribute float aR, aT;
varying vec2 vUv; varying float vFade, vAW, vD;
void main(){
  int slot = int(aW.z + 0.5);
  float w0 = aW.x, w1 = aW.y, work = uWork[slot];
  float frac = w1 > w0 ? clamp((work - w0) / (w1 - w0), 0.0, 1.0) : step(w0, work);
  float glow, fade;
  // same point the thread draws: x runs along the part of the thread that is built so far
  vec3 p = threadPoint(aA, mix(aA, aB, frac), slot, aR, aT / max(frac, 1e-4), glow, fade);
  float rw = mix(0.0125, 0.025, fract(aR * 13.7 + 0.31));
  vec4 mv = viewMatrix * vec4(p, 1.0);
  float d = -mv.z;
  float pxR = rw * projectionMatrix[1][1] * uRes.y * 0.5 / max(d, 1e-3);
  mv.xy += position.xy * rw * max(pxR, 1.2) / max(pxR, 1e-4);
  gl_Position = (frac >= aT && d > 0.05) ? projectionMatrix * mv : vec4(0.0, 0.0, 2.0, 1.0);
  vUv = position.xy;
  vFade = fade;
  vAW = min(1.0, pxR / 1.2);
  vD = d;
}`;

export const DEW_FRAG = /* glsl */ `
uniform vec3 uFg, uAccent; uniform float uOpacity, uHigh;
${FOG}
varying vec2 vUv; varying float vFade, vAW, vD;
void main(){
  float d = length(vUv);
  if (d > 1.0) discard;
  float body = (1.0 - d * d) * 0.10;
  float ring = smoothstep(0.62, 0.86, d) * (1.0 - smoothstep(0.88, 1.0, d));
  // the lamp-glint: a tiny accent point off centre, like an eye reflected in the drop; the highs make it sparkle
  float glint = 1.0 - smoothstep(0.07, 0.2, length(vUv - vec2(0.28, -0.22)));
  vec3 col = uFg * (body + ring * 0.55) + uAccent * glint * (0.6 + uHigh);
  gl_FragColor = vec4(col * vAW * vFade * fog(vD) * uOpacity, 1.0);
}`;

/** setae: fine dark hairs on legs and abdomen */
export const SETAE_VERT = /* glsl */ `
varying float vD;
void main(){
  vec4 mv = viewMatrix * modelMatrix * instanceMatrix * vec4(position, 1.0);
  vD = -mv.z;
  gl_Position = projectionMatrix * mv;
}`;

export const SETAE_FRAG = /* glsl */ `
uniform vec3 uFg; uniform float uOpacity;
${FOG}
varying float vD;
void main(){ gl_FragColor = vec4(uFg * 0.2 * fog(vD) * uOpacity, 1.0); }`;

/** spores: dust in the air, slow sine drift; position holds the 0..1 seed of each mote */
export const MOTE_VERT = /* glsl */ `
uniform float uTime; uniform vec2 uRes;
varying float vD;
void main(){
  vec3 p = (position - 0.5) * 30.0;
  p += vec3(sin(uTime * 0.07 + position.y * 40.0), sin(uTime * 0.05 + position.z * 31.0), sin(uTime * 0.06 + position.x * 27.0)) * 1.5;
  vec4 mv = modelViewMatrix * vec4(p, 1.0);
  vD = -mv.z;
  gl_Position = projectionMatrix * mv;
  gl_PointSize = clamp(0.03 * projectionMatrix[1][1] * uRes.y * 0.5 / max(vD, 0.1), 1.0, 4.0);
}`;

export const MOTE_FRAG = /* glsl */ `
uniform vec3 uFg; uniform float uOpacity;
${FOG}
varying float vD;
void main(){
  float a = 1.0 - smoothstep(0.2, 0.5, length(gl_PointCoord - 0.5));
  gl_FragColor = vec4(uFg * 0.25 * a * fog(vD) * uOpacity, 1.0);
}`;
