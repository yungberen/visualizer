import * as THREE from 'three';

const dir = new THREE.Vector3();
const perp = new THREE.Vector3();

/**
 * Two-bone IK by the law of cosines. Writes `knee` and `foot`. The knee bends toward
 * the part of `pole` perpendicular to hip->target. Returns false when the target is out
 * of reach (foot is clamped onto the hip->target ray).
 */
export function solveTwoBone(
  hip: THREE.Vector3, target: THREE.Vector3, l1: number, l2: number,
  pole: THREE.Vector3, knee: THREE.Vector3, foot: THREE.Vector3,
): boolean {
  dir.subVectors(target, hip);
  const d = dir.length();
  if (d > 1e-9) dir.divideScalar(d);
  else dir.set(1, 0, 0); // degenerate: any axis works
  const lo = Math.abs(l1 - l2) + 1e-4, hi = l1 + l2 - 1e-4;
  const dd = Math.min(Math.max(d, lo), hi);

  perp.copy(pole).addScaledVector(dir, -pole.dot(dir));
  if (perp.lengthSq() < 1e-12) {
    // pole parallel to the leg: pick any perpendicular
    perp.set(0, 1, 0).addScaledVector(dir, -dir.y);
    if (perp.lengthSq() < 1e-12) perp.set(0, 0, 1);
  }
  perp.normalize();

  const a = (l1 * l1 - l2 * l2 + dd * dd) / (2 * dd);
  const h = Math.sqrt(Math.max(l1 * l1 - a * a, 0));
  knee.copy(hip).addScaledVector(dir, a).addScaledVector(perp, h);
  foot.copy(hip).addScaledVector(dir, dd);
  return d >= lo && d <= hi;
}
