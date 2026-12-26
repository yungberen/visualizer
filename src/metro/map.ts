import { clamp, smoothstep } from '../util/math';

type P = [number, number];
/** Corners of the lines on the paper. Only 0, 45 and 90 degrees, as on every metro map. The first one is the ring we ride. */
const ROUTES: P[][] = [
  [[-8, -3], [-5, -6], [4, -6], [8, -2], [8, 3], [5, 6], [-4, 6], [-8, 2]],
  [[-17, -7], [-9, -7], [-3, -1], [4, -1], [10, 5], [17, 5]],
  [[-17, 4], [-7, 4], [1, -4], [1, -12]],
  [[-10, 12], [-10, 1], [-3, -6], [-3, -12]],
  [[-17, 0], [-2, 0], [5, 7], [5, 12]],
  [[17, -8], [9, -8], [-1, 2], [-1, 12]],
  [[17, 1], [4, 1], [-3, 8], [-17, 8]],
  [[12, -12], [12, 4], [7, 9], [7, 12]],
];
export const STEP = 0.1, GATES = 24;
export interface Line {
  n: number;
  len: number;
  closed: boolean;
  /** x, height when lifted, z */
  pos: Float32Array;
  /** direction on the paper */
  dir: Float32Array;
  /** twist of the lifted track */
  roll: Float32Array;
  /** where on it the sound starts: next to the middle of the map */
  from: number;
}
export interface Station { line: number; s: number; big: boolean; name: string; label?: { x: number; z: number; tilt: number; w: number } }

function trace(route: P[], closed: boolean): Line {
  const out: P[] = [], N = route.length, at = (i: number) => route[(i + N) % N];
  for (let i = 0; i < N; i++) {
    const v = at(i);
    if (!closed && (i === 0 || i === N - 1)) {
      out.push(v);
      continue;
    }
    const a = at(i - 1), b = at(i + 1), la = Math.hypot(a[0] - v[0], a[1] - v[1]), lb = Math.hypot(b[0] - v[0], b[1] - v[1]), r = Math.min(1.3, la * 0.49, lb * 0.49);
    const p = [v[0] + ((a[0] - v[0]) / la) * r, v[1] + ((a[1] - v[1]) / la) * r], q = [v[0] + ((b[0] - v[0]) / lb) * r, v[1] + ((b[1] - v[1]) / lb) * r];
    for (let k = 0; k <= 16; k++) {
      const t = k / 16, x = (1 - t) ** 2, y = 2 * t * (1 - t), z = t * t;
      out.push([p[0] * x + v[0] * y + q[0] * z, p[1] * x + v[1] * y + q[1] * z]);
    }
  }
  if (closed) out.push(out[0]);
  const sum = [0];
  for (let i = 1; i < out.length; i++) sum.push(sum[i - 1] + Math.hypot(out[i][0] - out[i - 1][0], out[i][1] - out[i - 1][1]));
  const len = sum[sum.length - 1], n = Math.round(len / STEP) + 1, pos = new Float32Array(n * 3), dir = new Float32Array(n * 2);
  let near = 1e9, from = 0;
  for (let i = 0, j = 1; i < n; i++) {
    const s = (i / (n - 1)) * len;
    while (j < out.length - 1 && sum[j] < s) j++;
    const t = (s - sum[j - 1]) / Math.max(1e-9, sum[j] - sum[j - 1]), x = out[j - 1][0] + (out[j][0] - out[j - 1][0]) * t, z = out[j - 1][1] + (out[j][1] - out[j - 1][1]) * t;
    pos.set([x, 0, z], i * 3);
    if (Math.hypot(x, z) < near) {
      near = Math.hypot(x, z);
      from = s;
    }
  }
  for (let i = 0; i < n; i++) {
    const a = closed ? (i - 1 + n - 1) % (n - 1) : Math.max(0, i - 1), b = closed ? (i + 1) % (n - 1) : Math.min(n - 1, i + 1), x = pos[b * 3] - pos[a * 3], z = pos[b * 3 + 2] - pos[a * 3 + 2], l = Math.hypot(x, z);
    dir.set([x / l, z / l], i * 2);
  }
  return { n, len, closed, pos, dir, roll: new Float32Array(n), from };
}

export interface Cross { a: number; b: number; sa: number; sb: number; x: number; z: number }
function crossings(lines: Line[]) {
  const out: Cross[] = [];
  for (let a = 0; a < lines.length; a++) for (let b = a + 1; b < lines.length; b++) {
    const A = lines[a], B = lines[b];
    for (let i = 0; i < A.n; i++) for (let j = 0; j < B.n; j++) {
      const x = A.pos[i * 3], z = A.pos[i * 3 + 2];
      if (Math.abs(x - B.pos[j * 3]) > 0.08 || Math.abs(z - B.pos[j * 3 + 2]) > 0.08) continue;
      if (!out.some((c) => c.a === a && c.b === b && Math.hypot(c.x - x, c.z - z) < 1)) out.push({ a, b, sa: i * STEP, sb: j * STEP, x, z });
    }
  }
  return out;
}

/** The names of real stations, after they have heard too much music. */
export const NAMES = ['DROP', 'Beatiktaş', 'Kickilitaş', 'Bassiktaş', 'Synthaneler', 'Davulpaşa', 'Tizburnu', 'Faderbahçe', 'Kadansköy', 'Ritimköy', 'Eminör', 'Nakarat', 'Yankıtepe', 'Reverbent', 'Masterlak', 'Solo Evleri', 'Pikapçılar', 'Plakçılar', 'Kulaklık', 'Sessizevler', 'Trampet', 'Zilkapı', 'Hi-Hatçılar', 'Karaoköy', 'Taksim', 'Tempolu', 'Kaskartal', 'Bemol', 'Diyezli', 'Oktavşehir', 'Senkop', 'Mikserler', 'Subbasin', 'Remixköy', 'Bostempo', 'Gürültü Mah.', 'Akortsuz', 'Ampliköy', 'Distorsiyon', 'Dokuzsekiz', 'Vokaliçeşme', 'Koro', 'Metronom', 'Uzun Hava', 'Kemençe', 'Sazlıdere', 'Neyzenler', 'Zurnapark', 'Loopkapı', 'Fade Out'];
export const LABEL_H = 0.42;
/** width of a name on the paper; the text is drawn to fit */
export const wide = (name: string) => name.length * 0.205 + 0.1;

export interface Metro { lines: Line[]; stations: Station[] }
export function buildMetro(): Metro {
  const lines = ROUTES.map((r, i) => trace(r, i === 0)), ring = lines[0], cross = crossings(lines);
  // the ring goes up and down, and turns over twice
  for (let i = 0; i < ring.n; i++) {
    const u = i / (ring.n - 1), w = 6.28318 * u;
    ring.pos[i * 3 + 1] = 3.3 + 1.5 * Math.sin(2 * w + 0.5) + 0.8 * Math.sin(5 * w + 1);
    let bend = 0;
    for (let k = -14; k < 14; k++) {
      const a = (i + k + ring.n - 1) % (ring.n - 1), b = (a + 1) % (ring.n - 1);
      bend += ring.dir[a * 2] * ring.dir[b * 2 + 1] - ring.dir[a * 2 + 1] * ring.dir[b * 2];
    }
    ring.roll[i] = -0.75 * bend + 6.28318 * (smoothstep(0.34, 0.45, u) - smoothstep(0.8, 0.91, u));
  }
  // the others go over and under it, never through
  lines.forEach((l, k) => {
    if (!k) return;
    const fix = cross.filter((c) => c.a === 0 && c.b === k).sort((p, q) => p.sb - q.sb).map((c, i) => {
      const y = ring.pos[Math.round(c.sa / STEP) * 3 + 1], up = (i + k) % 2 === 0 || y < 2.4;
      return { s: c.sb, y: y + (up ? 1.7 : -1.7) };
    });
    fix.unshift({ s: 0, y: 0.6 + k * 0.4 });
    fix.push({ s: l.len, y: 4.5 - k * 0.4 });
    for (let i = 0, j = 1; i < l.n; i++) {
      const s = i * STEP;
      while (j < fix.length - 1 && fix[j].s < s) j++;
      const t = smoothstep(0, 1, clamp((s - fix[j - 1].s) / Math.max(0.01, fix[j].s - fix[j - 1].s)));
      l.pos[i * 3 + 1] = fix[j - 1].y + (fix[j].y - fix[j - 1].y) * t;
    }
  });
  // stations: gates at even distances on the ring, elsewhere wherever there is room
  const stations: Station[] = [], put = (line: number, s: number, big: boolean) => stations.push({ line, s, big, name: '' });
  for (let i = 0; i < GATES; i++) put(0, ((i + 0.5) / GATES) * ring.len, i === 0);
  for (const c of cross) if (c.a > 0) put(c.a, c.sa, true);
  lines.forEach((l, k) => {
    if (k) for (let s = 1; s < l.len - 0.5; s += 1.9) if (!cross.some((c) => (c.a === k && Math.abs(c.sa - s) < 0.9) || (c.b === k && Math.abs(c.sb - s) < 0.9))) put(k, s, false);
  });
  // names: beside the station, where they cover the least
  const boxes: { x: number; z: number; r: number }[] = [];
  let next = 0;
  for (const st of stations) {
    if (next >= NAMES.length) break;
    const l = lines[st.line], i = Math.round(st.s / STEP) * 3, x = l.pos[i], z = l.pos[i + 2], w = wide(NAMES[next]);
    let best = 6, pick: { x: number; z: number; tilt: number; w: number } | undefined, dots: typeof boxes = [];
    for (const [side, tilt] of [[1, 0], [-1, 0], [1, 0.7854], [-1, 0.7854], [1, -0.7854], [-1, -0.7854]]) {
      const c = Math.cos(tilt), s = -Math.sin(tilt), far = side * (w / 2 + 0.38), here: typeof boxes = [];
      for (let t = -w / 2 + 0.15; t < w / 2; t += 0.25) here.push({ x: x + c * (far + t), z: z + s * (far + t), r: 0.24 });
      let cost = Math.abs(tilt) * 1.2 + (Math.abs(x + c * far * 2) > 15 ? 9 : 0);
      for (const h of here) {
        for (const b of boxes) if (Math.hypot(b.x - h.x, b.z - h.z) < h.r + b.r) cost += 3;
        for (const o of stations) {
          const k = Math.round(o.s / STEP) * 3, m = lines[o.line].pos;
          if (o !== st && Math.hypot(m[k] - h.x, m[k + 2] - h.z) < 0.45) cost += 3;
        }
        for (const o of lines) for (let k = 0; k < o.n; k += 4) if (Math.hypot(o.pos[k * 3] - h.x, o.pos[k * 3 + 2] - h.z) < 0.34) cost += 0.5;
      }
      if (cost < best) {
        best = cost;
        dots = here;
        pick = { x: x + c * far, z: z + s * far, tilt, w };
      }
    }
    // every gate of the ring needs a name for the ride, even if there is no room for it on the paper
    if (!pick && st.line) continue;
    st.name = NAMES[next++];
    st.label = pick;
    boxes.push(...dots);
  }
  return { lines, stations };
}

/** place, direction and twist somewhere along a line; `lift` 0 is the paper, 1 the roller coaster */
export function along(l: Line, s: number, lift: number) {
  s = l.closed ? ((s % l.len) + l.len) % l.len : clamp(s, 0, l.len);
  const f = Math.min((s / l.len) * (l.n - 1), l.n - 1.001), i = Math.floor(f), t = f - i, mix = (a: Float32Array, k: number, o: number) => a[i * k + o] + (a[(i + 1) * k + o] - a[i * k + o]) * t, rise = ((l.pos[i * 3 + 4] - l.pos[i * 3 + 1]) / STEP) * lift, dx = mix(l.dir, 2, 0), dz = mix(l.dir, 2, 1), m = Math.hypot(dx, dz, rise);
  return { x: mix(l.pos, 3, 0), y: mix(l.pos, 3, 1) * lift, z: mix(l.pos, 3, 2), dx: dx / m, dy: rise / m, dz: dz / m, roll: mix(l.roll, 1, 0) * lift };
}
