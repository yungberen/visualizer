/** CPU-built morph targets: xyz per particle in a Float32Array (RGBA). */
export const SHAPES = ['SPHERE', 'TORUS', 'LATTICE', 'RINGS', 'TEXT', 'GRID'] as const;

export function buildShape(id: number, count: number, aspect: number, word = 'SIGNAL'): Float32Array {
  const out = new Float32Array(count * 4);
  const r = Math.random;
  const set = (i: number, x: number, y: number, z: number) => {
    out[i * 4] = x;
    out[i * 4 + 1] = y;
    out[i * 4 + 2] = z;
    out[i * 4 + 3] = 1;
  };
  const golden = Math.PI * (3 - Math.sqrt(5));
  switch (SHAPES[id]) {
    case 'SPHERE':
      for (let i = 0; i < count; i++) {
        const y = 1 - (i / (count - 1)) * 2;
        const rad = Math.sqrt(1 - y * y);
        const th = golden * i;
        const s = 0.85 + (r() - 0.5) * 0.03;
        set(i, Math.cos(th) * rad * s, y * s, Math.sin(th) * rad * s);
      }
      break;
    case 'TORUS':
      for (let i = 0; i < count; i++) {
        const u = r() * Math.PI * 2;
        const v = r() * Math.PI * 2;
        const R = 0.72;
        const rr = 0.24 + (r() - 0.5) * 0.02;
        set(i, (R + rr * Math.cos(v)) * Math.cos(u), rr * Math.sin(v), (R + rr * Math.cos(v)) * Math.sin(u));
      }
      break;
    case 'LATTICE': {
      const n = 6;
      for (let i = 0; i < count; i++) {
        const axis = i % 3;
        const a = (Math.floor(r() * (n + 1)) / n) * 2 - 1;
        const b = (Math.floor(r() * (n + 1)) / n) * 2 - 1;
        const c = r() * 2 - 1;
        const p = axis === 0 ? [c, a, b] : axis === 1 ? [a, c, b] : [a, b, c];
        set(i, p[0] * 0.75, p[1] * 0.75, p[2] * 0.75);
      }
      break;
    }
    case 'RINGS':
      for (let i = 0; i < count; i++) {
        const ring = i % 7;
        const a = r() * Math.PI * 2;
        const rad = 0.25 + ring * 0.13;
        const tilt = ring * 0.45;
        const x = Math.cos(a) * rad;
        const z = Math.sin(a) * rad;
        set(i, x, z * Math.sin(tilt) + (r() - 0.5) * 0.01, z * Math.cos(tilt));
      }
      break;
    case 'TEXT':
      return buildText(word, count, aspect);
    case 'GRID':
    default: {
      const cols = Math.ceil(Math.sqrt(count * aspect));
      const rows = Math.ceil(count / cols);
      for (let i = 0; i < count; i++) {
        const cx = i % cols;
        const cy = Math.floor(i / cols);
        set(i, ((cx / cols) * 2 - 1) * aspect * 0.92, ((cy / rows) * 2 - 1) * 0.9, 0);
      }
    }
  }
  return out;
}

export function buildText(word: string, count: number, aspect: number): Float32Array {
  const W = 1024;
  const H = Math.round(W / Math.max(1, aspect));
  const c = document.createElement('canvas');
  c.width = W;
  c.height = H;
  const g = c.getContext('2d', { willReadFrequently: true })!;
  g.fillStyle = '#fff';
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  let size = H * 0.55;
  g.font = `${size}px Anton, Impact, sans-serif`;
  const tw = g.measureText(word).width;
  if (tw > W * 0.9) size *= (W * 0.9) / tw;
  g.font = `${size}px Anton, Impact, sans-serif`;
  g.fillText(word, W / 2, H / 2);
  const data = g.getImageData(0, 0, W, H).data;
  const pts: number[] = [];
  for (let y = 0; y < H; y += 2) for (let x = 0; x < W; x += 2) if (data[(y * W + x) * 4] > 128) pts.push(x, y);
  const out = new Float32Array(count * 4);
  const n = pts.length / 2;
  for (let i = 0; i < count; i++) {
    const k = n ? Math.floor(Math.random() * n) : 0;
    const x = n ? pts[k * 2] + Math.random() * 2 : W / 2;
    const y = n ? pts[k * 2 + 1] + Math.random() * 2 : H / 2;
    out[i * 4] = (x / W) * 2 * aspect - aspect;
    out[i * 4 + 1] = 1 - (y / H) * 2;
    out[i * 4 + 2] = (Math.random() - 0.5) * 0.04;
    out[i * 4 + 3] = 1;
  }
  return out;
}
