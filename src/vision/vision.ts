import type { Hand, VisionFrame } from '../state';
import { Tracker, type Det } from './tracker';
import { clamp } from '../util/math';
import type { FromWorker, Task, ToWorker } from './worker';

const TASKS: Task[] = ['seg', 'hands', 'objects'];

// Models are fetched from Google's MediaPipe bucket unless copied into public/models (offline venues).
const MODELS = {
  seg: 'selfie_segmenter.tflite',
  hands: 'hand_landmarker.task',
  objects: 'efficientdet_lite0.tflite',
};
const REMOTE = {
  seg: 'https://storage.googleapis.com/mediapipe-models/image_segmenter/selfie_segmenter/float16/latest/selfie_segmenter.tflite',
  hands: 'https://storage.googleapis.com/mediapipe-models/hand_landmarker/hand_landmarker/float16/latest/hand_landmarker.task',
  objects: 'https://storage.googleapis.com/mediapipe-models/object_detector/efficientdet_lite0/float16/latest/efficientdet_lite0.tflite',
};

async function modelUrl(k: keyof typeof MODELS) {
  const local = `${import.meta.env.BASE_URL}models/${MODELS[k]}`;
  try {
    const r = await fetch(local, { method: 'HEAD' });
    if (r.ok && !(r.headers.get('content-type') ?? '').includes('text/html')) return local;
  } catch {
    /* fall through to remote */
  }
  return REMOTE[k];
}

export class Vision {
  readonly frame: VisionFrame = {
    active: false,
    video: null,
    videoW: 0,
    videoH: 0,
    mask: null,
    maskW: 0,
    maskH: 0,
    maskVersion: 0,
    hands: [],
    tracks: [],
    persons: 0,
  };
  enabled: Record<Task, boolean> = { seg: true, hands: true, objects: true };
  status = 'kapalı';
  private video: HTMLVideoElement;
  private stream: MediaStream | null = null;
  private workers: Partial<Record<Task, Worker>> = {};
  private busy: Record<Task, boolean> = { seg: false, hands: false, objects: false };
  private aspect = 16 / 9;
  private mirror = true;
  private t = 0;
  private lastObjT = 0;
  private counts: Record<Task, number> = { seg: 0, hands: 0, objects: 0 };
  private rateT = 0;
  private loading: Promise<void> | null = null;
  private tracker = new Tracker();
  private last: Record<Task, number> = { seg: 0, hands: 0, objects: 0 };
  private interval: Record<Task, number> = { seg: 33, hands: 50, objects: 120 };
  private lastTs = 0;
  private personHist: number[] = [];
  private handSmooth = new Map<string, Hand>();

  constructor() {
    this.video = document.createElement('video');
    this.video.muted = true;
    this.video.playsInline = true;
  }

  async listCameras() {
    return (await navigator.mediaDevices.enumerateDevices()).filter((d) => d.kind === 'videoinput');
  }

  async start(deviceId?: string) {
    this.stop();
    this.status = 'kamera açılıyor';
    this.stream = await navigator.mediaDevices.getUserMedia({
      video: { deviceId: deviceId ? { exact: deviceId } : undefined, width: { ideal: 1280 }, height: { ideal: 720 }, frameRate: { ideal: 30 } },
      audio: false,
    });
    this.video.srcObject = this.stream;
    await this.video.play();
    this.frame.video = this.video;
    this.frame.videoW = this.video.videoWidth;
    this.frame.videoH = this.video.videoHeight;
    this.frame.active = true;
    this.loading ??= this.loadModels();
    await this.loading;
  }

  stop() {
    this.stream?.getTracks().forEach((t) => t.stop());
    this.stream = null;
    this.video.srcObject = null;
    Object.assign(this.frame, { active: false, video: null, mask: null, hands: [], tracks: [], persons: 0 });
    this.tracker.tracks = [];
    this.busy = { seg: false, hands: false, objects: false }; // a lost in-flight frame must not block the next start
    this.status = 'kapalı';
  }

  private async loadModels() {
    this.status = 'modeller yükleniyor';
    const abs = (u: string) => new URL(u, location.href).href;
    const wasm = abs(`${import.meta.env.BASE_URL}mediapipe/wasm`);
    const spawn = async (task: Task) => {
      const model = abs(await modelUrl(task));
      const w = new Worker(new URL('./worker.ts', import.meta.url), { type: 'module' });
      const ok = await new Promise<boolean>((resolve) => {
        w.onmessage = (e: MessageEvent<FromWorker>) => {
          if (e.data.type === 'ready') resolve(true);
          else if (e.data.type === 'error') {
            console.error('vision worker', task, e.data.message);
            resolve(false);
          }
        };
        w.onerror = (e) => {
          console.error('vision worker', task, e.message);
          resolve(false);
        };
        const msg: ToWorker = { type: 'init', wasm, task, model };
        w.postMessage(msg);
      });
      if (!ok) {
        w.terminate();
        return null;
      }
      w.onmessage = (e: MessageEvent<FromWorker>) => this.onResult(task, e.data);
      return w;
    };
    const ws = await Promise.all(TASKS.map(spawn));
    TASKS.forEach((k, i) => ws[i] && (this.workers[k] = ws[i]));
    if (!ws.some(Boolean)) {
      this.loading = null; // allow a retry on the next camera start
      this.status = 'model yüklenemedi (internet?)';
      return;
    }
    this.status = 'aktif';
  }

  /** screen uv (y up) from a normalized video coordinate (y down) using the engine's cover mapping. */
  private toScreen(nx: number, ny: number): [number, number] {
    const ca = this.video.videoWidth / Math.max(1, this.video.videoHeight);
    const sa = this.aspect;
    const [sx, sy] = sa > ca ? [1, ca / sa] : [sa / ca, 1];
    let cx = nx;
    if (this.mirror) cx = 1 - cx;
    const cy = 1 - ny;
    return [(cx - 0.5) / sx + 0.5, (cy - 0.5) / sy + 0.5];
  }

  update(t: number, dt: number, screenAspect: number, mirror: boolean) {
    const f = this.frame;
    this.aspect = screenAspect;
    this.mirror = mirror;
    this.t = t;
    if (!this.enabled.seg) f.mask = null;
    if (!this.enabled.hands) f.hands = [];
    if (!this.enabled.objects && f.tracks.length) f.tracks = this.tracker.update([], t, dt);
    if (Object.keys(this.workers).length && f.active && t - this.rateT >= 1) {
      // live model rates in the panel: the first thing to check when tracking feels sluggish
      const c = this.counts;
      this.status = `aktif · maske ${c.seg}/sn · el ${c.hands}/sn · nesne ${c.objects}/sn`;
      this.counts = { seg: 0, hands: 0, objects: 0 };
      this.rateT = t;
    }
    if (!f.active || this.video.readyState < 2) return;
    const now = performance.now();
    // each task has its own worker: one frame in flight per task, at most once per interval
    for (const k of TASKS) {
      const w = this.workers[k];
      if (!w || this.busy[k] || !this.enabled[k] || now - this.last[k] < this.interval[k]) continue;
      this.send(k, w, now);
    }
  }

  private send(task: Task, worker: Worker, now: number) {
    this.last[task] = now;
    this.busy[task] = true;
    const ts = (this.lastTs = Math.max(this.lastTs + 1, Math.round(now)));
    const v = this.video;
    // segmenter works at 144p; hands / detector at 640 wide keeps the transfer small
    const h = task === 'seg' ? 144 : Math.round((640 * v.videoHeight) / v.videoWidth);
    const w = Math.round((h * v.videoWidth) / v.videoHeight);
    createImageBitmap(v, { resizeWidth: w, resizeHeight: h, resizeQuality: 'low' })
      .then((bitmap) => {
        const msg: ToWorker = { type: 'run', task, bitmap, ts };
        worker.postMessage(msg, [bitmap]);
      })
      .catch(() => (this.busy[task] = false));
  }

  private onResult(task: Task, m: FromWorker) {
    this.busy[task] = false;
    const f = this.frame;
    if (!f.active) return; // camera stopped while the frame was in flight
    if (m.type !== 'ready' && m.type !== 'error' && m.type !== 'fail') this.counts[m.type]++;
    if (m.type === 'fail') console.warn('vision', m.task, m.message);
    else if (m.type === 'seg' && this.enabled.seg) {
      f.mask = m.mask;
      f.maskW = m.w;
      f.maskH = m.h;
      f.maskVersion++;
    } else if (m.type === 'hands' && this.enabled.hands) this.applyHands(m.hands);
    else if (m.type === 'objects' && this.enabled.objects) this.applyObjects(m.dets);
  }

  private applyHands(raw: { lm: number[]; side: string }[]) {
    const out: Hand[] = [];
    raw.forEach(({ lm, side: name }, i) => {
      const X = (j: number) => lm[j * 2];
      const Y = (j: number) => lm[j * 2 + 1];
      let px = 0;
      let py = 0;
      for (const j of [0, 5, 9, 13, 17]) {
        px += X(j) / 5;
        py += Y(j) / 5;
      }
      const size = Math.hypot(X(9) - X(0), Y(9) - Y(0)) + 1e-4;
      let tips = 0;
      for (const j of [8, 12, 16, 20]) tips += Math.hypot(X(j) - X(0), Y(j) - Y(0)) / 4;
      const open = clamp((tips / size - 1.05) / 0.7);
      const side = (name?.[0] ?? (i ? 'R' : 'L')) as 'L' | 'R';
      const [x, y] = this.toScreen(px, py);
      const prev = this.handSmooth.get(side);
      const hnd: Hand = prev
        ? { side, x: prev.x + (x - prev.x) * 0.6, y: prev.y + (y - prev.y) * 0.6, open: prev.open + (open - prev.open) * 0.4 }
        : { side, x, y, open };
      this.handSmooth.set(side, hnd);
      out.push(hnd);
    });
    if (!out.length) this.handSmooth.clear();
    this.frame.hands = out;
  }

  private applyObjects(raw: { label: string; score: number; x: number; y: number; w: number; h: number }[]) {
    const dets: Det[] = raw.map((d) => {
      const [x1, y1] = this.toScreen(d.x, d.y + d.h);
      const [x2, y2] = this.toScreen(d.x + d.w, d.y);
      return { label: d.label, score: d.score, x: Math.min(x1, x2), y: Math.min(y1, y2), w: Math.abs(x2 - x1), h: Math.abs(y2 - y1) };
    });
    const f = this.frame;
    const dt = this.lastObjT ? Math.min(0.5, this.t - this.lastObjT) : 0.12;
    this.lastObjT = this.t;
    f.tracks = this.tracker.update(dets, this.t, dt);
    const persons = dets.filter((d) => d.label === 'person').length;
    this.personHist.push(persons);
    if (this.personHist.length > 16) this.personHist.shift();
    const sorted = [...this.personHist].sort((a, b) => a - b);
    f.persons = sorted[Math.floor(sorted.length / 2)];
  }
}
