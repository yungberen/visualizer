/**
 * Cat local space: feet centre at origin, +z forward, y up; bound box (±0.55, 0..2.1, ±0.55).
 * A lanky upright cat, 1.9 m: digitigrade legs, arms reaching forward to the vacuum grip (0, 1.05, 0.35),
 * long neck, wedge head with big ears, tail sweeping the floor behind.
 */
export const CAT_SDF = /* glsl */ `
float cat_leg(vec3 p, float sx, float sw){
  vec3 paw = vec3(0.11 * sx, 0.035, 0.06 + sw);
  vec3 hock = vec3(0.11 * sx, 0.36, -0.13 + sw * 0.5);
  vec3 knee = vec3(0.12 * sx, 0.76, 0.07 + sw * 0.25);
  vec3 hip = vec3(0.1 * sx, 1.0, -0.06);
  float d = sdEllipsoid(p - paw - vec3(0.0, 0.0, 0.04), vec3(0.055, 0.04, 0.1));
  d = smin(d, sdRoundCone(p, paw, hock, 0.04, 0.05), 0.04);
  d = smin(d, sdRoundCone(p, hock, knee, 0.05, 0.08), 0.04);
  return smin(d, sdRoundCone(p, knee, hip, 0.085, 0.13), 0.06);
}
float cat_arm(vec3 p, float sx){
  vec3 sh = vec3(0.16 * sx, 1.5, 0.04);
  vec3 el = vec3(0.2 * sx, 1.2, 0.1);
  vec3 paw = vec3(0.045 * sx, 1.06, 0.33);
  float d = sdRoundCone(p, sh, el, 0.065, 0.048);
  d = smin(d, sdRoundCone(p, el, paw, 0.046, 0.036), 0.03);
  return smin(d, sdEllipsoid(p - paw - vec3(0.0, 0.0, 0.02), vec3(0.04, 0.035, 0.05)), 0.02);
}
float cat_ear(vec3 p, float sx){
  vec3 a = vec3(0.065 * sx, 1.84, 0.1), b = vec3(0.12 * sx, 2.02, 0.07);
  float d = sdRoundCone(p, a, b, 0.05, 0.006);
  vec3 n = normalize(vec3(0.35 * sx, 0.0, 1.0));
  d = smax(d, abs(dot(p - a, n)) - 0.012, 0.012);
  return d;
}

vec2 sdCat(vec3 p, float stride){
  float sw = sin(stride) * 0.14, bob = abs(cos(stride)) * 0.025;
  p.y -= bob;
  // legs alternate with the stride
  float d = min(cat_leg(p, 1.0, sw), cat_leg(p, -1.0, -sw));
  // pelvis, belly, ribcage
  d = smin(d, sdEllipsoid(p - vec3(0.0, 1.0, -0.05), vec3(0.17, 0.13, 0.13)), 0.07);
  d = smin(d, sdRoundCone(p, vec3(0.0, 1.02, -0.03), vec3(0.0, 1.42, 0.05), 0.13, 0.16), 0.08);
  d = smin(d, sdEllipsoid(p - vec3(0.0, 1.42, 0.05), vec3(0.19, 0.15, 0.14)), 0.06);
  d = smin(d, min(cat_arm(p, 1.0), cat_arm(p, -1.0)), 0.05);
  // neck and head: the head tilts down toward the floor, sways with the walk
  d = smin(d, sdRoundCone(p, vec3(0.0, 1.52, 0.05), vec3(0.0, 1.72, 0.1), 0.09, 0.07), 0.05);
  vec3 hp = p - vec3(0.0, 1.78, 0.12);
  hp.xy = rot2(sw * 0.4) * hp.xy;
  hp.yz = rot2(-0.22) * hp.yz;
  vec3 hq = hp + vec3(0.0, 1.78, 0.12);
  float head = sdEllipsoid(hp, vec3(0.115, 0.1, 0.11));
  head = smin(head, sdEllipsoid(vec3(abs(hp.x), hp.yz) - vec3(0.055, -0.04, 0.04), vec3(0.07, 0.055, 0.07)), 0.03);
  head = smin(head, sdEllipsoid(hp - vec3(0.0, -0.05, 0.1), vec3(0.048, 0.038, 0.045)), 0.02);
  head = smin(head, min(cat_ear(hq, 1.0), cat_ear(hq, -1.0)), 0.025);
  vec3 eq = vec3(abs(hp.x), hp.yz) - vec3(0.047, 0.015, 0.085);
  head = smax(head, -sdSphere(eq, 0.03), 0.01); // eye sockets
  d = smin(d, head, 0.04);
  // tail: from the base down to the floor, then curling up, sweeping with time
  float tt = uTime * 1.3;
  vec3 t0 = vec3(0.0, 0.95, -0.15), t1 = vec3(0.05 * sin(tt), 0.6, -0.33);
  vec3 t2 = vec3(0.14 * sin(tt + 0.8), 0.1, -0.45), t3 = vec3(0.3 * sin(tt + 1.6), 0.06, -0.4), t4 = vec3(0.38 * sin(tt + 2.4), 0.3, -0.28);
  float tail = sdRoundCone(p, t0, t1, 0.05, 0.042);
  tail = smin(tail, sdRoundCone(p, t1, t2, 0.042, 0.035), 0.03);
  tail = smin(tail, sdRoundCone(p, t2, t3, 0.035, 0.03), 0.03);
  tail = smin(tail, sdRoundCone(p, t3, t4, 0.03, 0.018), 0.03);
  d = smin(d, tail, 0.04);
  vec2 r = vec2(d, 2.0);
  return opU(r, vec2(sdSphere(eq + vec3(0.0, 0.0, 0.006), 0.024), 3.0));
}

/** world -> cat local (shared with shading) */
vec3 catLocal(vec3 p){
  vec3 cp = p - vec3(uCat.x, 0.0, uCat.y);
  cp.xz = rot2(-uCat.z) * cp.xz;
  return cp;
}
/** eye-local position (eye centre at origin, +z out of the face), for the slit pupil */
vec3 catEye(vec3 pw){
  vec3 p = catLocal(pw);
  float sw = sin(uCat.w) * 0.14;
  p.y -= abs(cos(uCat.w)) * 0.025;
  vec3 hp = p - vec3(0.0, 1.78, 0.12);
  hp.xy = rot2(sw * 0.4) * hp.xy;
  hp.yz = rot2(-0.22) * hp.yz;
  return vec3(abs(hp.x), hp.yz) - vec3(0.047, 0.015, 0.079);
}
`;
