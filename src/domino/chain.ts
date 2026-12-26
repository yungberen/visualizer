/** One domino: height, thickness, width; distance between two in a row, and between two rows. */
export const TALL = 2, THICK = 0.3, WIDE = 1, GAP = 0.85, PITCH = 1.1;
export const TAIL = 28, FINE = 16;

/** Angle of a domino that rests its top edge on the back of the next one, which is tilted by `next`. */
export const lean = (next: number) => next + Math.asin(Math.min(1, (GAP * Math.cos(next) - THICK) / TALL));

/**
 * Angle of a domino by its distance behind the falling front, in dominoes. Everything behind the front is
 * geometry: each one lies on the next. So one table describes a wave of any shape and speed.
 */
export function tilt(behind: number) {
  if (behind <= 0) return 0;
  const steps = Math.floor(Math.min(behind, TAIL)), u = Math.min(behind, TAIL) - steps;
  let a = lean(0) * (0.55 * u + 0.45 * u * u);
  for (let i = 0; i < steps; i++) a = lean(a);
  return a;
}

export const tiltTable = () => Float32Array.from({ length: TAIL * FINE + 1 }, (_, i) => tilt(i / FINE));
