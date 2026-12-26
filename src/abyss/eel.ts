import * as THREE from 'three';
import { ABYSS, axisX } from './swim';
import { WATER, waterMaterial, type WaterUniforms } from './shaders';
import { lerp, smoothstep } from '../util/math';

export const EEL_SEGMENTS = 40;
const LOOP = 14;
const GAP = 0.45;
const R0 = 0.45, R1 = 0.08;

/**
 * Head runs a 14 s loop from 25 m ahead of the diver to 15 m behind, skimming one wall (the other next loop);
 * segment i trails i·0.45 m behind it on the same path.
 */
export function eelPoints(t: number, s: number, out: Float32Array) {
  const u = ((t % LOOP) + LOOP) % LOOP;
  const side = Math.floor(t / LOOP) % 2 ? -1 : 1;
  const head = s + 25 - 40 * (u / LOOP);
  for (let i = 0; i < EEL_SEGMENTS; i++) {
    const z = head + i * GAP;
    out[i * 3] = axisX(z) + side * (ABYSS.halfWidth - 0.8);
    out[i * 3 + 1] = 2.6 + 0.8 * Math.sin(z * 0.4);
    out[i * 3 + 2] = z;
  }
}

/** only the build-up (and the drop's tail) lets it near the light */
export function eelVisibility(buildup: number, drop: number, state: string) {
  const b = smoothstep(0.3, 0.8, buildup);
  return state === 'calm' ? b : Math.max(b, drop * 0.6);
}

const VERT = /* glsl */ `
${WATER}
attribute float aSeg; // 0 head .. 1 tail
varying vec3 vP, vN, vL;
varying float vSeg;
void main(){
  mat4 m = modelMatrix * instanceMatrix;
  vL = position; vSeg = aSeg;
  // tube normals (local z is the body axis) so the overlapping beads shade as one skin, not a spine
  vN = normalize(mat3(m) * vec3(normal.xy, normal.z * (aSeg < 0.01 ? 1.0 : 0.15)));
  vec4 w = m * vec4(position, 1.0);
  vP = w.xyz;
  gl_Position = projectionMatrix * viewMatrix * w;
}
`;

const FRAG = /* glsl */ `
${WATER}
uniform float uVis;
varying vec3 vP, vN, vL;
varying float vSeg;
void main(){
  // screen-door fade: it seeps out of the dark instead of popping in
  if (hash21(gl_FragCoord.xy + fract(uTime * 13.0) * 37.0) > uVis) discard;
  vec3 N = normalize(vN);
  vec3 albedo = vec3(0.018, 0.02, 0.017);
  vec3 V = normalize(cameraPosition - vP);
  // out of the cone it is lit only by the silt glowing in the beam: a soft source a few metres down the lamp
  vec3 F = uLampPos + uLampDir * 3.0;
  vec3 Lf = F - vP; float df = length(Lf); Lf /= df;
  vec3 glow = uLampPower * uDensity * 0.12 * exp(-uSigma * uDensity * df) / (1.0 + 0.3 * df * df);
  // wet skin: a slick highlight and a haze-lit rim are all that give the shape away
  float sheen = pow(max(dot(N, normalize(Lf + V)), 0.0), 24.0) * 1.5;
  float rim = pow(1.0 - max(dot(N, V), 0.0), 3.0) * 0.22;
  vec3 c = glow * (albedo * max(dot(N, Lf), 0.0) + sheen + rim);
  // freckles along the back glow faintly in the accent; a little blue-green so the water does not eat them whole
  float spot = smoothstep(0.45, 0.7, snoise(vL * 3.0 + vSeg * 61.0)) * smoothstep(0.1, 0.5, vL.y);
  vec3 em = mix(uAccent, vec3(0.2, 0.9, 0.8), 0.3) * spot * 0.6 * uVis * 0.3;
  // eyeshine: the lamp caught in two eyes
  if (vSeg < 0.01) {
    vec3 d = normalize(vL);
    float eye = smoothstep(0.97, 0.99, max(dot(d, normalize(vec3(0.55, 0.35, 0.75))), dot(d, normalize(vec3(-0.55, 0.35, 0.75)))));
    em += vec3(0.55, 0.9, 0.7) * eye * 0.6 * uVis;
  }
  vec3 Tc = exp(-uSigma * uDensity * length(cameraPosition - vP));
  gl_FragColor = vec4(underwater(albedo, N, vP, 1.0, em) + c * Tc, 1.0);
}
`;

/** one InstancedMesh of 40 stretched spheres tapering head to tail */
export function buildEel(water: WaterUniforms) {
  const geo = new THREE.SphereGeometry(1, 16, 12);
  geo.setAttribute('aSeg', new THREE.InstancedBufferAttribute(Float32Array.from({ length: EEL_SEGMENTS }, (_, i) => i / (EEL_SEGMENTS - 1)), 1));
  const vis = { value: 0 };
  const mat = waterMaterial(water, VERT, FRAG, { uVis: vis });
  const mesh = new THREE.InstancedMesh(geo, mat, EEL_SEGMENTS);
  mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
  mesh.frustumCulled = false;
  const pts = new Float32Array(EEL_SEGMENTS * 3);
  const o = new THREE.Object3D(), a = new THREE.Vector3(), b = new THREE.Vector3();
  return {
    mesh,
    /** head position after the last sync */
    head: new THREE.Vector3(),
    sync(t: number, s: number, visibility: number) {
      vis.value = visibility;
      mesh.visible = visibility > 0.01;
      if (!mesh.visible) return;
      eelPoints(t, s, pts);
      this.head.fromArray(pts);
      for (let i = 0; i < EEL_SEGMENTS; i++) {
        a.fromArray(pts, i * 3);
        // face toward the head; the head faces away from its first follower
        if (i === 0) b.fromArray(pts, 3).sub(a).negate().add(a);
        else b.fromArray(pts, (i - 1) * 3);
        const r = lerp(R0, R1, i / (EEL_SEGMENTS - 1));
        o.position.copy(a);
        o.lookAt(b);
        // laterally flattened, stretched along the body so the beads read as one skin
        o.scale.set(r * 0.75, r, Math.max(r * 1.6, GAP) + (i === 0 ? 0.25 : 0));
        o.updateMatrix();
        mesh.setMatrixAt(i, o.matrix);
      }
      mesh.instanceMatrix.needsUpdate = true;
    },
    dispose() { geo.dispose(); mat.dispose(); mesh.dispose(); },
  };
}
