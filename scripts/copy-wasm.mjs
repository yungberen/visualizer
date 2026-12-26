// Copies MediaPipe wasm files into public/ so the app works offline at venues.
import { cpSync, existsSync } from 'node:fs';
const src = 'node_modules/@mediapipe/tasks-vision/wasm';
if (existsSync(src)) cpSync(src, 'public/mediapipe/wasm', { recursive: true });
