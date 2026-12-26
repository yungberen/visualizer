import { HASH } from '../../render/glsl';

/**
 * SUCTION's own composite, before the engine's post chain: depth of field, anamorphic streaks, teal/orange grade,
 * letterbox, kick punch-in and drop shockwave for the cinematic cameras; monochrome noise, scanlines, rolling bar,
 * line jitter and the timestamp overlay for the security camera. tScene.a = hit distance / 20.
 */
export const COMP_FRAG = /* glsl */ `
varying vec2 vUv;
uniform sampler2D tScene, tPart, tStamp;
uniform vec2 uRes, uWave;
uniform float uTime, uOpacity, uCine, uCctv, uFocus, uAperture, uKick, uDrop, uWaveT, uHasStamp;
${HASH}

vec3 scene(vec2 uv){ return texture(tScene, uv).rgb + texture(tPart, uv).rgb; }

vec3 dof(vec2 uv, float coc){
  if (coc < 0.5) return scene(uv);
  vec3 acc = vec3(0.0); float w = 0.0;
  // golden-angle disc
  for (int i = 0; i < 16; i++) {
    float fi = float(i) + 0.5, r = sqrt(fi / 16.0) * coc, a = fi * 2.39996;
    vec2 o = vec2(cos(a), sin(a)) * r / uRes;
    acc += scene(uv + o); w += 1.0;
  }
  return acc / w;
}

void main(){
  vec2 uv = vUv;
  float aspect = uRes.x / uRes.y;
  if (uCctv > 0.5) {
    // tape line jitter, a stronger tear on the kick
    float line = floor(uv.y * uRes.y / 2.0);
    uv.x += (hash11(line + floor(uTime * 24.0) * 7.0) - 0.5) * (0.0015 + 0.01 * uKick * step(0.92, hash11(line * 0.37 + uTime)));
  } else {
    uv = (uv - 0.5) * (1.0 - 0.025 * uKick * uCine) + 0.5;
    if (uWaveT >= 0.0) { // drop shockwave from the nozzle
      vec2 d = (uv - uWave) * vec2(aspect, 1.0);
      float l = length(d), ring = uWaveT * 1.6;
      uv -= d / max(l, 1e-4) * 0.03 * exp(-abs(l - ring) * 18.0) * (1.0 - uWaveT) / vec2(aspect, 1.0);
    }
  }
  float depth = texture(tScene, uv).a * 20.0;
  float coc = uCine * uAperture * clamp(abs(depth - uFocus) / max(depth, 0.3), 0.0, 1.0) * uRes.y * 0.012;
  vec3 col = dof(uv, coc);
  // chromatic fringe toward the edges
  vec2 cd = (uv - 0.5) * (0.004 + 0.006 * uCctv + 0.006 * uDrop);
  col.r = mix(col.r, scene(uv + cd).r, 0.7);
  col.b = mix(col.b, scene(uv - cd).b, 0.7);
  float lum = luma(col);
  if (uCctv > 0.5) {
    float g = luma(col);
    g = pow(clamp(g * 1.4, 0.0, 1.0), 0.8);
    col = vec3(g) * vec3(0.78, 1.0, 0.82);
    col += (hash21(gl_FragCoord.xy + fract(uTime * 13.7) * 91.0) - 0.5) * 0.16;
    col *= 0.85 + 0.15 * sin(gl_FragCoord.y * 1.6);
    float bar = fract(uTime * 0.12);
    col *= 1.0 - 0.18 * smoothstep(0.08, 0.0, abs(vUv.y - (1.0 - bar)));
    vec2 q = vUv - 0.5;
    col *= 1.0 - dot(q, q) * 1.6;
    // corner brackets, inset from the frame edge
    vec2 e = min(vUv, 1.0 - vUv) * vec2(aspect, 1.0) - 0.03;
    bool inE = e.x > 0.0 && e.y > 0.0;
    float br = inE && ((e.x < 0.004 && e.y < 0.07) || (e.y < 0.004 && e.x < 0.07)) ? 1.0 : 0.0;
    col = mix(col, vec3(0.85, 1.0, 0.85), br * 0.85);
    if (uHasStamp > 0.5) {
      vec2 su = (vUv - vec2(0.04, 0.86)) / vec2(min(0.72 / aspect, 0.92), 0.09); // the stamp canvas is 8:1
      if (su.x > 0.0 && su.x < 1.0 && su.y > 0.0 && su.y < 1.0) { vec4 st = texture(tStamp, su); col = mix(col, st.rgb, st.a); }
    }
  } else {
    // anamorphic streak from hot pixels
    vec3 streak = vec3(0.0);
    for (int i = 1; i <= 8; i++) {
      float o = float(i) * 0.012;
      vec3 a = scene(uv + vec2(o, 0.0)), b = scene(uv - vec2(o, 0.0));
      streak += (max(a - 1.2, 0.0) + max(b - 1.2, 0.0)) * (1.0 - float(i) / 9.0);
    }
    col += streak * vec3(0.5, 0.7, 1.0) * 0.12 * uCine;
    // split tone: teal shadows, warm highlights
    col = mix(col, mix(col * vec3(0.82, 1.0, 1.12), col * vec3(1.12, 0.97, 0.82), smoothstep(0.05, 0.7, lum)), 0.6 * uCine);
    col += (hash21(gl_FragCoord.xy + fract(uTime * 7.3) * 57.0) - 0.5) * 0.035;
    // letterbox, capped so portrait screens keep their picture
    float bar = min(max(0.0, (1.0 - aspect / 2.39) * 0.5), 0.1) * uCine;
    col *= step(bar, vUv.y) * step(vUv.y, 1.0 - bar);
  }
  gl_FragColor = vec4(max(col, 0.0), uOpacity);
}
`;
