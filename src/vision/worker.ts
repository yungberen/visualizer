/// <reference lib="webworker" />
// MediaPipe inference off the render thread, one worker per task so the three run on separate cores.
// CPU delegate on purpose: the GPU delegate syncs with the GPU many times per call and queues behind
// the visual's own frames (measured: hands 250-340 ms on GPU vs ~75 ms on CPU while rendering).
import { FilesetResolver, HandLandmarker, ImageSegmenter, ObjectDetector } from '@mediapipe/tasks-vision';

export type Task = 'seg' | 'hands' | 'objects';

export type ToWorker =
  | { type: 'init'; wasm: string; task: Task; model: string }
  | { type: 'run'; task: Task; bitmap: ImageBitmap; ts: number };

export type FromWorker =
  | { type: 'ready' }
  | { type: 'error'; message: string }
  | { type: 'fail'; task: Task; message: string }
  | { type: 'seg'; mask: Float32Array; w: number; h: number }
  /** lm: 21 landmarks as x,y pairs normalized to the frame (y down) */
  | { type: 'hands'; hands: { lm: number[]; side: string }[] }
  /** boxes normalized to the frame (y down) */
  | { type: 'objects'; dets: { label: string; score: number; x: number; y: number; w: number; h: number }[] };

const ctx = self as unknown as DedicatedWorkerGlobalScope;
let seg: ImageSegmenter | null = null;
let hands: HandLandmarker | null = null;
let det: ObjectDetector | null = null;

const send = (m: FromWorker, transfer: Transferable[] = []) => ctx.postMessage(m, transfer);

async function init(wasm: string, task: Task, model: string) {
  // module build: the classic loader relies on importScripts, which module workers lack
  const fs = await FilesetResolver.forVisionTasks(wasm, true);
  const baseOptions = { modelAssetPath: model, delegate: 'CPU' as const };
  if (task === 'seg') seg = await ImageSegmenter.createFromOptions(fs, { baseOptions, runningMode: 'VIDEO', outputConfidenceMasks: true, outputCategoryMask: false });
  if (task === 'hands') hands = await HandLandmarker.createFromOptions(fs, { baseOptions, runningMode: 'VIDEO', numHands: 2 });
  if (task === 'objects') det = await ObjectDetector.createFromOptions(fs, { baseOptions, runningMode: 'VIDEO', scoreThreshold: 0.35, maxResults: 12 });
}

function run(task: Task, bmp: ImageBitmap, ts: number) {
  if (task === 'seg' && seg) {
    let out: FromWorker | null = null;
    seg.segmentForVideo(bmp, ts, (res) => {
      const masks = res.confidenceMasks;
      if (!masks?.length) return;
      const data = masks[0].getAsFloat32Array();
      const mask = new Float32Array(data.length);
      if (masks.length > 1) for (let i = 0; i < data.length; i++) mask[i] = 1 - data[i]; // channel 0 = background
      else mask.set(data);
      out = { type: 'seg', mask, w: masks[0].width, h: masks[0].height };
    });
    if (out) send(out, [(out as { mask: Float32Array }).mask.buffer]);
    else send({ type: 'fail', task, message: 'no mask' });
  } else if (task === 'hands' && hands) {
    const res = hands.detectForVideo(bmp, ts);
    send({
      type: 'hands',
      hands: res.landmarks.map((lm, i) => ({
        lm: lm.flatMap((p) => [p.x, p.y]),
        side: res.handedness[i]?.[0]?.categoryName ?? (i ? 'Right' : 'Left'),
      })),
    });
  } else if (task === 'objects' && det) {
    const res = det.detectForVideo(bmp, ts);
    const W = bmp.width;
    const H = bmp.height;
    const dets: { label: string; score: number; x: number; y: number; w: number; h: number }[] = [];
    for (const d of res.detections) {
      const b = d.boundingBox;
      const c = d.categories[0];
      if (!b || !c) continue;
      dets.push({ label: c.categoryName || 'object', score: c.score, x: b.originX / W, y: b.originY / H, w: b.width / W, h: b.height / H });
    }
    send({ type: 'objects', dets });
  } else send({ type: 'fail', task, message: 'task not loaded' });
}

ctx.onmessage = async (e: MessageEvent<ToWorker>) => {
  const m = e.data;
  if (m.type === 'init') {
    try {
      await init(m.wasm, m.task, m.model);
      send({ type: 'ready' });
    } catch (err) {
      send({ type: 'error', message: String(err) });
    }
    return;
  }
  try {
    run(m.task, m.bitmap, m.ts);
  } catch (err) {
    send({ type: 'fail', task: m.task, message: String(err) });
  } finally {
    m.bitmap.close();
  }
};
