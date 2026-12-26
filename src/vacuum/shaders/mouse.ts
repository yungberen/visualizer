/**
 * Mouse local: belly on the floor at origin, +z forward; bound sphere r = 0.2 * stretch.
 * mat 4 fur, mat 5 pink (ears, nose, tail). Stretch samples z squashed and scales the distance back (keeps it a lower bound).
 */
export const MOUSE_SDF = /* glsl */ `
vec2 sdMouse(vec3 p, float stretch){
  p.z /= stretch;
  float k = min(1.0, 1.0 / stretch);
  float body = sdEllipsoid(p - vec3(0.0, 0.045, 0.0), vec3(0.05, 0.045, 0.09));
  body = smin(body, sdEllipsoid(p - vec3(0.0, 0.05, 0.1), vec3(0.035, 0.03, 0.045)), 0.02);
  vec3 q = vec3(abs(p.x), p.yz);
  vec3 ec = q - vec3(0.03, 0.085, 0.085);
  float ear = max(length(ec) - 0.022, abs(ec.z) - 0.004);
  float nose = sdSphere(p - vec3(0.0, 0.048, 0.145), 0.007);
  float wig = sin(uTime * 14.0 + p.z * 30.0) * 0.015;
  float tail = sdCapsule(p, vec3(0.0, 0.03, -0.08), vec3(wig, 0.02, -0.13), 0.006);
  tail = min(tail, sdCapsule(p, vec3(wig, 0.02, -0.13), vec3(-wig, 0.015, -0.18), 0.0045));
  tail = min(tail, sdCapsule(p, vec3(-wig, 0.015, -0.18), vec3(wig * 1.5, 0.02, -0.22), 0.003));
  vec2 r = vec2(body, 4.0);
  r = opU(r, vec2(min(min(ear, nose), tail), 5.0));
  r = opU(r, vec2(sdSphere(q - vec3(0.018, 0.062, 0.125), 0.006), 3.0)); // beady eyes catch the light
  r.x *= k;
  return r;
}
`;
