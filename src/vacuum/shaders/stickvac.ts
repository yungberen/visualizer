/**
 * Cordless stick vacuum, world space, reads uGrip/uBin/uNozzle/uRight.
 * Handle loop (6), motor pod with LED ring (6/9), glass bin shell (8), anodised tube (7), floor head with LED strip (6/9).
 */
export const VAC_SDF = /* glsl */ `
float vac_torus(vec3 p, float R, float r){ return length(vec2(length(p.xz) - R, p.y)) - r; }

vec2 sdVac(vec3 p){
  float bound = sdCapsule(p, uGrip, uNozzle, 0.22);
  if (bound > 0.3) return vec2(bound, 6.0);
  vec3 ax = normalize(uNozzle - uGrip), rt = uRight, up = normalize(cross(rt, ax));
  // tube frame: x = right, y = "up" across the tube, z = along the tube toward the nozzle
  vec3 g = p - uGrip, l = vec3(dot(g, rt), dot(g, up), dot(g, ax));
  float handle = vac_torus(vec3(l.x, l.z + 0.02, l.y - 0.07).xzy, 0.07, 0.016);
  handle = max(handle, -(l.y - 0.02)); // open on the tube side
  vec2 r = vec2(min(handle, sdCapsule(l, vec3(0.0), vec3(0.0, 0.0, 0.1), 0.02)), 6.0);
  r = opU(r, vec2(sdRoundBox(l - vec3(0.0, 0.0, 0.17), vec3(0.05, 0.06, 0.09), 0.015), 6.0));
  r = opU(r, vec2(vac_torus((l - vec3(0.0, 0.0, 0.27)).xzy, 0.045, 0.006), 9.0));
  // bin: glass shell around the cylinder axis along the tube
  vec3 b = p - uBin, lb = vec3(dot(b, rt), dot(b, ax), dot(b, up));
  r = opU(r, vec2(abs(sdCappedCylinder(lb, 0.09, 0.055)) - 0.003, 8.0));
  r = opU(r, vec2(sdCapsule(p, uBin + ax * 0.09, uNozzle + vec3(0.0, 0.06, 0.0), 0.016), 7.0));
  // floor head, aligned with uRight
  vec3 fw = normalize(cross(rt, vec3(0.0, 1.0, 0.0))), h = p - uNozzle;
  vec3 lh = vec3(dot(h, rt), h.y, dot(h, fw));
  r = opU(r, vec2(sdRoundBox(lh - vec3(0.0, 0.0, 0.0), vec3(0.14, 0.025, 0.05), 0.01), 6.0));
  r = opU(r, vec2(sdRoundBox(lh - vec3(0.0, -0.018, 0.05), vec3(0.13, 0.004, 0.004), 0.002), 9.0));
  return r;
}
`;
