import type { Palette } from '../state';

/** Monochrome + one accent. Edit freely: values are linear 0..1 RGB. */
export const PALETTES: Palette[] = [
  { name: 'MONO/RED', fg: [0.92, 0.93, 0.95], accent: [1.0, 0.16, 0.12], accent2: [1.0, 0.55, 0.2] },
  { name: 'MONO/ACID', fg: [0.9, 0.93, 0.9], accent: [0.62, 1.0, 0.1], accent2: [0.2, 0.9, 0.7] },
  { name: 'MONO/CYAN', fg: [0.88, 0.92, 1.0], accent: [0.1, 0.85, 1.0], accent2: [0.5, 0.4, 1.0] },
  { name: 'MONO/AMBER', fg: [1.0, 0.95, 0.88], accent: [1.0, 0.6, 0.08], accent2: [1.0, 0.28, 0.1] },
  { name: 'ICE', fg: [0.72, 0.82, 1.0], accent: [1.0, 1.0, 1.0], accent2: [0.4, 0.6, 1.0] },
  { name: 'MONO/MAGENTA', fg: [0.93, 0.92, 0.95], accent: [1.0, 0.12, 0.55], accent2: [0.55, 0.2, 1.0] },
];
