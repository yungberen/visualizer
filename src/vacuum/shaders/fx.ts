/** horror / trip effects: lamp flicker with mains hum, volumetric bulb haze + suction vortex, swirl and kaleidoscope ray warp */
export const FX = /* glsl */ `
float lampFlicker(){ return uFlicker * (0.92 + 0.08 * sin(uTime * 120.0)); }

void warpRay(inout vec3 ro, inout vec3 rd){
  // camera-space direction -> screen plane
  vec3 c = transpose(uCamMat) * rd;
  vec2 uv = c.xy / -c.z;
  float sw = sin(uTime * 0.7 + length(uv) * 3.0) * 0.08 * uTrip;
  uv = rot2(sw + 0.3 * smoothstep(0.3, 1.0, uTrip) * length(uv)) * uv;
  float k = smoothstep(0.5, 0.8, uTrip);
  if (k > 0.0) {
    float a = atan(uv.y, uv.x) + uTime * 0.2, rr = length(uv);
    a = abs(mod(a, PI / 3.0) - PI / 6.0);
    vec2 kv = vec2(cos(a), sin(a)) * rr;
    uv = mix(uv, kv, k);
  }
  rd = normalize(uCamMat * vec3(uv, -1.0));
}

float fx_fbm(vec3 p){ return 0.5 * snoise(p) + 0.25 * snoise(p * 2.1) + 0.125 * snoise(p * 4.3); }

vec3 applyFog(vec3 col, vec3 ro, vec3 rd, float t){
  float tm = min(t, 12.0), dt = tm / 16.0;
  float dens = 0.05 + uBuild * 0.08;
  vec3 haze = vec3(0.0);
  float R = (0.5 + 0.6 * uSuck) * (uDrop > 0.5 ? 3.0 : 1.0);
  // per-pixel jitter: fixed sample depths band the haze into rings
  float jit = hash21(gl_FragCoord.xy + fract(uTime * 7.31) * 113.0);
  for (int i = 0; i < 16; i++) {
    vec3 p = ro + rd * (dt * (float(i) + jit));
    // light shaft under the bulb: a cone widening to the floor
    vec3 lp = p - uLamp;
    float cone = smoothstep(0.1, -0.25, length(lp.xz) - 0.25 - max(-lp.y, 0.0) * 0.55) * step(lp.y, 0.1);
    float glow = exp(-length(lp) * 2.6);
    float dust = 0.6 + 0.4 * snoise(p * 3.0 + vec3(0.0, uTime * 0.2, uTime * 0.1));
    haze += vec3(1.0, 0.82, 0.6) * lampFlicker() * (glow * 1.2 + cone * 0.6) * dust * dens * dt * 6.0;
    // suction vortex: dust streaks spiralling into the nozzle
    vec3 v = p - uNozzle;
    float r = length(v.xz);
    if (r < R && v.y < 0.6) {
      float sw = fx_fbm(vec3(atan(v.z, v.x) * 1.5, r * 8.0 - uTime * 6.0 * uSuck, v.y * 4.0));
      haze += vec3(0.75) * max(sw, 0.0) * uSuck * 0.5 * (1.0 - r / R) * dt * 4.0;
    }
  }
  col = mix(col, vec3(0.0), clamp((t - 6.0) / 14.0, 0.0, 0.85));
  return col + haze;
}
`;
