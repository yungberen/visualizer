import { HOLES } from '../choreo';

const holes = HOLES.map(([x, z]) => `vec2(${x.toFixed(2)}, ${z.toFixed(2)})`).join(', ');

/**
 * World space room: floor (mat 0), papered walls / ceiling / bulb cord (mat 1), neon strip on the back wall (mat 9), bulb (mat 10).
 * The walls breathe in with the build-up and swell with the trip; arched mouse holes are cut at the base.
 */
export const ROOM_SDF = /* glsl */ `
const vec2 ROOM_HOLES[${HOLES.length}] = vec2[](${holes});
float roomHalf(){ return ROOM_H * (1.0 - 0.04 * uBuild * (0.5 + 0.5 * sin(uTime * 4.0))); }
vec3 neonA(){ float h = roomHalf(); return vec3(-1.6, 2.25, -h + 0.05); }
vec3 neonB(){ float h = roomHalf(); return vec3(1.6, 2.25, -h + 0.05); }

vec2 sdRoom(vec3 p){
  float h = roomHalf();
  float wall = min(h - abs(p.x), h - abs(p.z));
  // trip swells the walls; faded in by distance so the field stays continuous
  float swell = smoothstep(0.35, 0.8, uTrip) * smoothstep(0.6, 0.1, wall);
  if (swell > 0.0) wall -= snoise(p * 1.2 + vec3(0.0, uTime * 0.3, 0.0)) * 0.08 * swell;
  // arched holes at the wall base: empty where inside the tunnel, only on the hole's own wall
  for (int i = 0; i < ${HOLES.length}; i++) {
    vec2 c = ROOM_HOLES[i];
    bool onX = abs(c.x) > abs(c.y);
    vec2 q = onX ? vec2(p.z - c.y, p.y) : vec2(p.x - c.x, p.y);
    float side = onX ? p.x * sign(c.x) : p.z * sign(c.y);
    if (side > 0.0) wall = max(wall, 0.085 - length(q));
  }
  float ceil = ROOM_C - p.y;
  vec2 r = p.y < min(wall, ceil) ? vec2(p.y, 0.0) : vec2(min(wall, ceil), 1.0);
  r = opU(r, vec2(sdCapsule(p, vec3(0.0, ROOM_C, 0.0), uLamp + vec3(0.0, 0.06, 0.0), 0.006), 1.0));
  r = opU(r, vec2(sdCapsule(p, neonA(), neonB(), 0.018), 9.0));
  return opU(r, vec2(sdSphere(p - uLamp, 0.06), 10.0));
}
`;
