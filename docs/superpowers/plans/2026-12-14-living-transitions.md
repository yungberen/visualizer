# Living Transitions Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Scene changes become an organic morph: the new scene grows out of a melting snapshot of the old one.

**Architecture:** The director owns transition state (`living: { p, start, seed } | null`). Post snapshots the previous displayed frame on `start`, advects it every frame (MELT pass) and composites old→new through a noise/luma field mask with a glowing seam (LIVING pass) between comp and history.

**Tech Stack:** TypeScript, three 0.187 GLSL, vitest.

**Spec:** `docs/superpowers/specs/2026-12-14-living-transitions-design.md`

## Global Constraints

- Phrase change: 4 beats living (75%) or cut (25%); manual select: 2 beats living; drop: cut.
- Layer opacity params (`particles, fluid, terrain, scope, cloud, camera, echo, fossil`) jump at living start; all other numeric params tween over the duration.
- Living sets `cut = 0` (no camera azimuth jump).
- No full-screen flash.

## Review Focus

1. Manual select during a running transition: snapshot must be the displayed (half-morphed) frame.
2. Drop mid-transition: living ends immediately (`null`).
3. `start` set by `select()` outside `update()` must survive to the next frame's FrameState.
4. Window resize mid-transition: post targets are rebuilt; transition must not read a disposed target.
5. ASCII/dither on: morph works on the stylized image.

---

### Task 1: Director transition state

**Files:** Modify `src/director/director.ts`, `src/state.ts`, `src/app.ts`; Test `src/director/director.test.ts`

**Interfaces:** Produces `Director.living: { p: number; start: boolean; seed: number } | null`, `Transition = 'cut' | 'living'`, `FrameState.living` (same type).

- [ ] Tests (`describe('Director living transitions')`):
  - `select starts a 2-beat living transition`: `select(3, 0, 120)`, `update(1/60…)` → `living.start === true` on the first update only; `living.p` ≈ 0.5 at t=0.5 s; `living === null` after 1.1 s.
  - `layers switch at once, camera glides`: from FLUX select TERRAIN → after first update `params.terrain === 1`; `params.radius` strictly between old and new at 0.5 s.
  - `living does not jump the camera`: `cut === 0` after select.
  - `drop cuts a running transition`: select, update 0.3 s, update with `dropHit` → `living === null`, `cut === 1`.
- [ ] Run → FAIL. Implement. Run → PASS. `npx tsc --noEmit` clean (FrameState wired in app).

### Task 2: Post MELT + LIVING passes

**Files:** Modify `src/render/post.ts`

**Interfaces:** Consumes `fs.living`.

- [ ] `from: Swap` (full-res LDR) and `living: RT`. On `fs.living.start`: copy previous displayed frame (`living` RT if a transition was showing last frame, else `comp` before it is overwritten) into `from.read`.
- [ ] MELT: `from.write = texture(from.read, uv - curl(uv, t).xy * (0.0025 + bass * 0.006) * k) * 0.996`.
- [ ] LIVING: field by `floor(seed * 3)`: 0 luma-led `luma*0.55 + n*0.45`, 1 radial `(1 - r/0.9)*0.7 + n*0.3`, 2 sweep along angle `seed*2π` `* 0.7 + n*0.3`; `edge = 0.1 + kick*0.08`; `thr = mix(1 + edge, -edge, p)`; `m = smoothstep(thr, thr + edge, field)`; seam `m(1-m)*4` in accent `× (0.5 + bass)`; old side within 0.25 of the front breaks into a drifting dot grid.
- [ ] History and glitch read the LIVING output while a transition runs.
- [ ] Preview: each of the 3 shapes captured mid-transition (stretch duration from JS); no console errors; FPS unchanged.
