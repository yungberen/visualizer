# SUCTION Modu Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Kablosuz dikey süpürgeyle fareleri emen dev, dik duran bir kedinin olduğu, korkutucu-trippy, gerçekçi ışıklı, müziğe tepki veren 10. sahne (`SUCTION`, `0` tuşu).

**Architecture:** Saf TS koreografi modülü (`src/vacuum/choreo.ts`) her karede kedi/süpürge/fare durumunu hesaplar. Katman (`src/render/layers/vacuum.ts`) bunu uniform'lara paketler ve parçalardan birleşen tam ekran SDF raymarch shader'ını kendi düşük çözünürlüklü RT'sine çizer, sonra sceneRT'ye blit eder; mevcut post zinciri (bloom, feedback, glitch) üstüne biner. Her 3D model ayrı bir GLSL dosyasında, sabit imzalı tek fonksiyondur: modeller birbirinden bağımsız geliştirilir.

**Tech Stack:** TypeScript, three 0.187 (ShaderMaterial, WebGL2 GLSL ES 3.0), vitest.

**Spec:** `docs/superpowers/specs/2026-12-15-suction-mode-design.md`

## Model routing (kredi tasarrufu)

| Task | Model / effort | Neden |
|---|---|---|
| 1 Koreografi | Opus, xhigh | İskelet: tüm diğer task'lar bu arayüze bağlı |
| 2 Raymarch iskeleti + bağlantı | Opus, xhigh | İskelet: shader sözleşmesi, kamera, motor entegrasyonu |
| 3 Kedi modeli | Opus, xhigh | Sahnenin kalitesini belirleyen sanat işi, en zor SDF |
| 4 Fare modeli | Sonnet | Küçük, sınırlı SDF; imza sabit |
| 5 Süpürge modeli | Sonnet | Mekanik parçalar, ölçüler planda |
| 6 Korku/trippy efektleri | Sonnet | Formüller planda verilmiş |
| 7 Uyarlanır çözünürlük + doküman | Sonnet | Mekanik |

Task 1→2 sıralı. 3, 4, 5 birbirinden bağımsız (farklı dosyalar). 6, 2'den sonra; 7 en son.

## Global Constraints

- Yeni bağımlılık yok. Dış model, doku, görsel dosyası yok: her şey prosedürel.
- Orijinal tasarım: hiçbir mevcut karakterin, oyunun, markanın görünümü taklit edilmez. Süpürgede logo/marka yok.
- Kan/vahşet yok; korku ışık, ölçek, POV ve sesle gelir.
- Sahne id `vacuum`, ad `SUCTION`, enerji `['mid', 'high']`, tuş `0` = sahne indeksi 9.
- Oda: zemin y=0, `ROOM.half = 4.8`, `ROOM.ceiling = 3.2`. Kedi boyu 1,9 m. Fare gövdesi 0,22 m. `MICE = 12`.
- Raymarch render ölçeği 0,4–0,6 (varsayılan 0,5); march döngüsü en çok 96 adım, yansıma en çok 40 adım; tüm döngü sınırları sabit (WebGL2).
- `modes.safe` açıkken: ampul titreme genliği ≤ 0,3, tam karartma yok, drop flaşı `FlashGate.allow` üzerinden.
- Malzeme ID'leri (GLSL `float`): 0 zemin, 1 duvar/tavan, 2 kedi tüyü, 3 kedi gözü, 4 fare tüyü, 5 fare pembe (kulak/kuyruk/burun), 6 süpürge plastik, 7 süpürge metal, 8 hazne cam, 9 LED, 10 ampul.
- Kod yorumları ve identifier'lar İngilizce (mevcut kod gibi); dokümanlar Türkçe.

## Review Focus

1. **Arka plana atılan sekme / dt sıçraması (dt=0,5 sn):** fareler duvardan çıkmamalı, NaN olmamalı → Task 1 `survives dt spikes` testi.
2. **Sessizlik (level 0, bpm 0):** kedi yine yürür, fareler yine emilir, sıfıra bölme yok → Task 1 `keeps moving in silence` testi.
3. **Dikey ekran (9:16):** her kamera açısı kedinin başını kadrajda tutmalı → Task 2 `portrait framing` testi.
4. **Shader parçası değiştirilirken çift tanım / eksik fonksiyon:** derleme hatası siyah ekran verir → Task 2 `frag defines each contract function once` testi (her model task'ında tekrar koşulur).
5. **Fotosensitif mod:** titreme ve drop flaşı sınırı → Task 6 `flicker respects safe mode` testi.

---

### Task 1: Koreografi (saf mantık) — Opus xhigh

**Files:**
- Create: `src/vacuum/choreo.ts`
- Test: `src/vacuum/choreo.test.ts`

**Interfaces:**
- Consumes: `clamp, lerp, rng` from `src/util/math.ts`; `MusicState` from `src/audio/drop.ts`.
- Produces:

```ts
export const ROOM = { half: 4.8, ceiling: 3.2 } as const;
export const MICE = 12;
/** wall-base mouse holes, world xz */
export const HOLES: readonly [number, number][] = [[-4.75, -2], [4.75, 1.5], [1, -4.75], [-2.5, 4.75]];
export type MouseState = 'flee' | 'sucked' | 'binned' | 'spawn';
export interface Mouse { x: number; y: number; z: number; heading: number; state: MouseState; t: number; stretch: number; sx: number; sz: number }
export interface CatPose { x: number; z: number; heading: number; stride: number }
export type V3 = [number, number, number];
export interface VacPose { grip: V3; bin: V3; nozzle: V3; right: V3 }
export interface ChoreoInput { dt: number; level: number; bass: number; kick: number; drop: number; state: MusicState; bpm: number }
export class Choreo {
  constructor(seed?: number);
  readonly mice: Mouse[];      // length MICE
  cat: CatPose; vac: VacPose;
  suck: number;                // 0..1 suction strength
  caught: number;              // total mice sucked since start
  dropT: number;               // seconds of drop boost left
  update(i: ChoreoInput): void;
  suckRadius(): number;
}
```

Sabitler (spec'ten türetilmiş, testler bunlara dayanır):
- `dt` içeride `Math.min(dt, 0.05)` ile kırpılır; `bpm || 120`.
- Kedi yolu: lemniskat `x = a·cos s / (1+sin² s)`, `z = a·sin s·cos s / (1+sin² s)`, `a = 2.6`; hız `0.5 + 0.5·level` m/sn, `state==='drop'` ise ×1,6. `heading` yol türevinden. `stride` += hız·dt·4.
- Süpürge: `forward=(sin h, cos h)`, `right=(cos h, -sin h)`; `grip = cat + forward·0.35 + y 1.05`; süpürme `sweep = 0.45·sin(π·beats/2)` (2 vuruşta bir gidiş-geliş, beats bpm'den birikir); `nozzle = cat + forward·1.0 + right·sweep`, y 0.03; `bin = lerp(grip, nozzle, 0.3)`.
- `suck = clamp(0.35 + bass·0.5 + kick·0.3)`. Drop: `drop > 0.5` ilk kez görülünce `dropT = 1.5`. `suckRadius() = (0.5 + 0.6·suck) · (dropT > 0 ? 3 : 1)`.
- flee: nozzle'a < 2,5 m ise 1,8 m/sn ondan uzağa (+ küçük rng sapma), değilse 0,6 m/sn gezinme; `|x|,|z| ≤ half − 0.2` sınırından yansır. nozzle'a mesafe < suckRadius → `sucked`, `sx,sz` kaydedilir, `t=0`.
- sucked: `t += dt/0.6`; konum `lerp(start, nozzle, t²)` + spiral sapma `0.15·(1−t)` yarıçap, `y = 0.05 + 0.1·t`; `stretch = 1 + 2.5·t`; `t≥1` → `binned`, `caught++`.
- binned: konum hazne içinde `bin + (0.06·cos(6τ+i), 0.04·sin(3τ), 0.06·sin(6τ+i))`; 4 sn sonra `spawn` (rastgele `HOLES` noktasında).
- spawn: 0,8 sn yerinde, `t` 0→1 (shader belirginleşme), sonra `flee`.

- [ ] **Step 1: Write the failing tests** — `src/vacuum/choreo.test.ts`:

```ts
const input = (o: Partial<ChoreoInput> = {}): ChoreoInput => ({ dt: 1 / 60, level: 0.5, bass: 0.4, kick: 0, drop: 0, state: 'calm', bpm: 128, ...o });
const run = (c: Choreo, sec: number, f: (t: number) => Partial<ChoreoInput> = () => ({})) => { for (let t = 0; t < sec; t += 1 / 60) c.update(input(f(t))); };

it('cat and every mouse stay inside the room', ...)        // 120 s: |cat.x|,|cat.z| < ROOM.half-0.5; every mouse |x|,|z| <= ROOM.half
it('mice cycle flee -> sucked -> binned -> spawn -> flee', ...) // 90 s calm: caught >= 3; every state seen; mice.length === MICE always
it('a sucked mouse closes on the nozzle every frame', ...)  // track one sucked mouse: dist to nozzle non-increasing (tolerance 0.02), stretch rises to >= 3.4
it('drop sucks a crowd', ...)                                // 20 s calm, then one frame drop:1 state:'drop': caught rises by >= 4 within 2 s; suckRadius() >= 3x calm value while dropT > 0
it('survives dt spikes', ...)                                // dt alternating 0.5 and 1/60 for 60 s: no NaN anywhere, all inside room
it('keeps moving in silence', ...)                           // level 0, bass 0, bpm 0 for 60 s: cat travels > 10 m total, caught >= 1, no NaN
it('is deterministic per seed', ...)                         // two Choreo(3) runs, 30 s: identical mice positions
```

- [ ] **Step 2: Run** `npx vitest run src/vacuum/choreo.test.ts` — Expected: FAIL (module not found).
- [ ] **Step 3: Implement `Choreo`** per the Interfaces block and constants above.
- [ ] **Step 4: Run** `npx vitest run src/vacuum/choreo.test.ts` — Expected: 7 PASS.
- [ ] **Step 5: Commit**

```bash
git add src/vacuum/choreo.ts src/vacuum/choreo.test.ts docs/superpowers
git commit -m "feat(suction): choreography for cat, stick vacuum and mice"
```

---

### Task 2: Raymarch iskeleti, katman ve bağlantı — Opus xhigh

**Files:**
- Create: `src/vacuum/shaders/common.ts`, `room.ts`, `cat.ts`, `mouse.ts`, `stickvac.ts`, `fx.ts`, `march.ts`, `index.ts`
- Create: `src/render/layers/vacuum.ts`
- Test: `src/render/layers/vacuum.test.ts`
- Modify: `src/state.ts` (SceneParams'a `vacuum: number`), `src/director/scenes.ts` (BASE `vacuum: 0` + sahne), `src/director/director.ts:10` (LAYER_PARAMS'a `'vacuum'`), `src/render/engine.ts` (update/render/HUD lock/dispose, CHASE bloğunun yanına), `src/app.ts:335` (`'0'` → `d.select(9, …)`), `src/hud/hud.ts:70` (`fs.scene.chase < 0.5 && fs.scene.vacuum < 0.5`)

**Interfaces:**
- Consumes: Task 1 `Choreo`, `ROOM`, `MICE`, `VacPose`; `Pass`, `makeRT` from `src/render/pass.ts`; `HASH`, `NOISE`, `ACES` from `src/render/glsl.ts`; `AudioFeatures`.
- Produces — GLSL sözleşmesi (her dosya tam olarak bu fonksiyonu tanımlar; Task 3–6 yalnızca gövdeyi değiştirir):

| Dosya | Export | GLSL imza | Koordinat |
|---|---|---|---|
| `common.ts` | `SDF_LIB` | `sdSphere, sdCapsule(p,a,b,r), sdRoundCone(p,a,b,r1,r2), sdEllipsoid(p,r), sdRoundBox(p,b,r), sdCappedCylinder(p,h,r), smin(a,b,k), smax(a,b,k), rot2(a)→mat2, opU(vec2,vec2)→vec2` | — |
| `room.ts` | `ROOM_SDF` | `vec2 sdRoom(vec3 p)` | dünya |
| `cat.ts` | `CAT_SDF` | `vec2 sdCat(vec3 p, float stride)` | kedi yerel: ayak ortası orijin, +z ileri, y yukarı; sınır kutusu `(±0.55, 0..2.0, ±0.55)` |
| `mouse.ts` | `MOUSE_SDF` | `vec2 sdMouse(vec3 p, float stretch)` | fare yerel: göbek orijin, +z ileri; sınır küresi r = `0.2·stretch` |
| `stickvac.ts` | `VAC_SDF` | `vec2 sdVac(vec3 p)` | dünya; `uGrip, uBin, uNozzle, uRight` uniform'larını okur |
| `fx.ts` | `FX` | `void warpRay(inout vec3 ro, inout vec3 rd)`, `vec3 applyFog(vec3 col, vec3 ro, vec3 rd, float t)`, `float lampFlicker()` | — |
| `march.ts` | `MARCH` | `vec2 map(vec3 p)`, `vec3 calcNormal(vec3 p)`, `float softShadow(vec3 ro, vec3 rd, float k)`, `float calcAO(vec3 p, vec3 n)`, `vec3 shade(vec3 p, vec3 n, vec3 rd, float mat)`, `void main()` | — |
| `index.ts` | `VACUUM_FRAG` | `[HEADER, HASH, NOISE, ACES, SDF_LIB, ROOM_SDF, CAT_SDF, MOUSE_SDF, VAC_SDF, FX, MARCH].join('\n')` | — |

Uniform'lar (HEADER içinde): `uRes vec2, uTime, uOpacity, uCamPos vec3, uCamMat mat3, uFov, uCat vec4 (x,z,heading,stride), uGrip/uBin/uNozzle/uRight vec3, uMice[12] vec4 (x,y,z,heading), uMiceS[12] vec4 (stateId 0 flee/1 sucked/2 binned/3 spawn, t, stretch, visible), uSuck, uKick, uBass, uHigh, uBuild, uDrop, uTrip, uFlicker, uSafe, uFg vec3, uAccent vec3, uLamp vec3`.

- `map`: oda ∪ (kedi sınır kutusu içindeyse `sdCat(rotY(p−cat), stride)`) ∪ (her fare için sınır küresi içindeyse `sdMouse`) ∪ `sdVac`. Sınır dışındayken sınır mesafesini döndür (early-out).
- `shade` iskeleti: tek nokta ışık `uLamp` (sallanan ampul: `(0.6·sin(0.7τ), 2.75, 0.6·cos(0.5τ))`, layer hesaplar), Lambert + GGX speküler, `softShadow`, `calcAO`; zemin (mat 0) için tek sekmeli yansıma; ACES; mat 3/9/10 emissive vurgu renkli.
- Task 2'de model gövdeleri **yer tutucu**: kedi = iki kapsül + küre, fare = elipsoid, süpürge = kapsül boru + kutu başlık. Efektler: `warpRay` boş, `applyFog` doğrusal, `lampFlicker` 1.0.

Katman:

```ts
export type VacCam = 'LOW' | 'ORBIT' | 'NOZZLE' | 'TOP';
export class Vacuum {
  readonly camera: THREE.PerspectiveCamera;          // drives uCamPos/uCamMat/uFov; used for HUD projection
  readonly screen: { cat: THREE.Vector3; prey: THREE.Vector3 }; // 0..1, y up, z for off-screen test (like Chase.screen)
  cam: VacCam; scale: number;                        // render scale, default 0.5
  get caught(): number;
  constructor(seed?: number);
  nextCam(hard: boolean, force?: VacCam): void;
  update(a: AudioFeatures, dt: number, aspect: number, fg: THREE.Color, accent: THREE.Color, opacity: number, safe: boolean): void;
  render(r: THREE.WebGLRenderer, target: THREE.WebGLRenderTarget, w: number, h: number): void; // own RT at w·scale × h·scale, then additive-free blit onto target (clear=false)
  dispose(): void;
}
```

Kamera açıları (kedi başı = `cat + (0, 1.75, 0)`):
- LOW: kedinin önünde 2,2 m, y 0,12, hedef baş; FOV 70.
- ORBIT: yarıçap 4,5, y 1,6, açı += 0,15 rad/sn, hedef göğüs (y 1,2); FOV 50.
- NOZZLE: `nozzle + forward·0.6`, y 0,1, hedef baş; FOV 75.
- TOP: kedinin üstünde y 6, z −1,5 kaydırma, hedef kedi ayakları; FOV 55.
- `barHit && barIndex % 2 === 0` → sıradaki açı (%60 sert kesme, %40 0,6 sn kayma); drop başlangıcında LOW'a sert kesme. Konum oda içine (`half−0.3`, tavan−0,2) kırpılır.
- HUD: engine `lock(screen.cat, 0, ['HUNTER', `SUCK ${(suck*100)|0}%  CAM ${cam}`])`, `lock(screen.prey, 1, ['PREY', `CAUGHT ${caught}`])`; prey = sucked durumdaki fare, yoksa nozzle'a en yakın flee faresi.

Sahne: `{ id: 'vacuum', name: 'SUCTION', energy: ['mid','high'], params: { vacuum: 1, particles: 0, feedback: 0.55, fbZoom: 0.04, fbRotate: 0, fbWarp: 0.15, bloom: 1.15, shake: 0 } }` — SCENES dizisinin sonuna (indeks 9).

- [ ] **Step 1: Write the failing tests** — `src/render/layers/vacuum.test.ts` (Chase testindeki `framed` deseniyle, renderer olmadan yalnızca `update` + `screen`):

```ts
for (const cam of ['LOW', 'ORBIT', 'NOZZLE', 'TOP'] as const)
  it(`${cam} keeps the cat's head in frame`, ...)   // 60 s, 16/9: screen.cat inside frame > 0.97 of frames (skip first 60)
it('portrait framing', ...)                           // same for every cam at aspect 9/16: > 0.95
it('camera never leaves the room', ...)               // all cams 60 s: |camera.position.x|,|z| < ROOM.half, 0 < y < ROOM.ceiling
it('packs choreography into uniforms', ...)           // after update: uMice.value.length === MICE, uMiceS stateId in {0,1,2,3}, uCat.x === choreo cat x
it('frag defines each contract function once', ...)   // for each name in ['sdRoom','sdCat','sdMouse','sdVac','warpRay','applyFog','lampFlicker','map','calcNormal','softShadow','calcAO','shade']:
                                                      //   VACUUM_FRAG.match(new RegExp(`\\b(?:vec2|vec3|float|void)\\s+${name}\\s*\\(`, 'g')).length === 1
```

Test'e erişim için `Vacuum` içinde `readonly u` (uniform kaydı) ve `readonly choreo` public olsun.

- [ ] **Step 2: Run** `npx vitest run src/render/layers/vacuum.test.ts` — Expected: FAIL (module not found).
- [ ] **Step 3: Implement** shader parçaları (yer tutucu modellerle), `Vacuum` katmanı ve bağlantı dosyaları yukarıdaki sözleşmeyle.
- [ ] **Step 4: Run** `npm test && npm run typecheck` — Expected: tüm testler PASS, tip hatası yok.
- [ ] **Step 5: Browser check** — `preview_start {name: "visualizer"}`, başlat, `0` tuşuna bas. `read_console_messages {onlyErrors: true}`: shader/WebGL hatası yok. Ekran görüntüsü: oda, ampul ışığı, yer tutucu kedi, süpürge, kaçan/emilen fareler görünür; HUD'da HUNTER/PREY.
- [ ] **Step 6: Commit**

```bash
git add src/vacuum src/render/layers/vacuum.ts src/render/layers/vacuum.test.ts src/state.ts src/director src/render/engine.ts src/app.ts src/hud/hud.ts
git commit -m "feat(suction): raymarch skeleton, layer, cameras and scene wiring"
```

---

### Task 3: Kedi modeli — Opus xhigh

**Files:**
- Modify: `src/vacuum/shaders/cat.ts` (yalnızca `sdCat` gövdesi + yardımcıları `cat_` önekli)
- Modify: `src/vacuum/shaders/march.ts` (`shade` içinde mat 2/3 dalı)

**Interfaces:**
- Consumes: `SDF_LIB`, `NOISE`; imza `vec2 sdCat(vec3 p, float stride)` değişmez.
- Produces: mat 2 (tüy), 3 (göz).

Anatomi (yerel, metre): ayaklar y 0, boy 1,9; ince uzun gövde (göğüs 0,26 genişlik, bel 0,18), dik duruş, hafif öne eğik omuz; uzun arka bacaklar dijitigrad (topuk y≈0,35); kollar öne uzanmış, pençeler `grip` yüksekliğinde (y 1,05, z 0,35) — süpürgeyi tutuyor gibi; uzun boyun, üçgen kafa, büyük sivri kulaklar; kuyruk arkada yere değip `sin(time)` ile kıvrılır; yürüyüşte `stride` ile bacak/kalça salınımı. Parçalar `smin` k 0,03–0,08 ile birleşir.

Gerçekçilik kuralları: tüy = `fbm(p·60)` ile ±0,004 yüzey sapması (yalnızca yüzeye 0,02 yakınken hesapla); `shade` mat 2: koyu kömür alt renk, anizotropik Kajiya-Kay parlaması, güçlü rim ışığı (`pow(1−n·v, 3)`), kulaklarda arka ışık (ince yerde `uLamp` yönünde kırmızımsı geçiş). Göz (mat 3): yarık göz bebeği, `uAccent` ile parlayan tapetum, `uKick` ile hafif nabız; bloom'a yetecek emisyon (×4).

- [ ] **Step 1: Run** `npx vitest run src/render/layers/vacuum.test.ts` — contract testi PASS kalmalı (değişiklikten önce taban).
- [ ] **Step 2: Implement** yukarıdaki anatomi ve malzeme.
- [ ] **Step 3: Run** `npm test && npm run typecheck` — Expected: PASS.
- [ ] **Step 4: Browser check** — `0` sahnesi, LOW ve ORBIT açılarında ekran görüntüsü: kedi siluet olarak okunuyor (kulak, kuyruk, kollar süpürgede), gözler parlıyor, konsolda hata yok, kare süresi Task 2'ye göre ≤ +4 ms (`javascript_tool` ile 120 kare `performance.now()` ortalaması).
- [ ] **Step 5: Commit** — `git commit -am "feat(suction): realistic upright cat model and fur shading"`

---

### Task 4: Fare modeli — Sonnet

**Files:**
- Modify: `src/vacuum/shaders/mouse.ts` (yalnızca `sdMouse` gövdesi + `mouse_` önekli yardımcılar)
- Modify: `src/vacuum/shaders/march.ts` (`shade` içinde mat 4/5)

**Interfaces:**
- Consumes: `SDF_LIB`; imza `vec2 sdMouse(vec3 p, float stretch)` değişmez.

Şekil (stretch 1'de): gövde elipsoid `(0.05, 0.045, 0.09)`, baş elipsoid `(0.035,0.03,0.045)` z +0,1'de `smin` k 0,02; iki yuvarlak kulak (disk, r 0,022, mat 5); burun küre r 0,007 (mat 5); kuyruk 3 kapsül zinciri arkaya 0,14 m, r 0,006→0,003 (mat 5), `sin` ile dalgalı. Uzama: `p.z /= stretch` ile örnekle, dönen mesafeyi `* min(1.0, 1.0/stretch)` çarpanıyla küçült (Lipschitz). Malzeme: mat 4 sıcak gri-kahve, ince tüy fbm, kenar parlaması; mat 5 pembe, hafif subsurface (`0.3·max(0,−n·l)`).

- [ ] **Step 1: Run** `npx vitest run src/render/layers/vacuum.test.ts` — PASS (taban).
- [ ] **Step 2: Implement** şekil ve malzeme.
- [ ] **Step 3: Run** `npm test && npm run typecheck` — PASS.
- [ ] **Step 4: Browser check** — LOW açısında fareler kulak ve kuyrukla okunuyor; emilirken uzuyor; konsol temiz.
- [ ] **Step 5: Commit** — `git commit -am "feat(suction): mouse model with suction stretch"`

---

### Task 5: Dikey kablosuz süpürge modeli — Sonnet

**Files:**
- Modify: `src/vacuum/shaders/stickvac.ts` (yalnızca `sdVac` gövdesi + `vac_` önekli yardımcılar)
- Modify: `src/vacuum/shaders/march.ts` (`shade` içinde mat 6/7/8/9)

**Interfaces:**
- Consumes: uniform'lar `uGrip, uBin, uNozzle, uRight, uMice/uMiceS (binned olanlar), uKick, uSuck`; imza `vec2 sdVac(vec3 p)` değişmez.

Parçalar (eksen `d = normalize(uNozzle − uGrip)`):
- Tutamak: `uGrip`'te halka tutamak, kapsül r 0,02, uzunluk 0,16, mat 6 (mat siyah plastik).
- Motor: `uGrip`'ten 0,12 m `d` yönünde, `sdRoundBox (0.05,0.06,0.09)` r 0,015, mat 6; üstünde LED halkası (torus r 0,04 kalınlık 0,004, mat 9, parlaklık `0.5 + uKick + uSuck`).
- Hazne: `uBin` merkezli dikey silindir r 0,055 h 0,09, mat 8 (cam: Fresnel + iç kısma bakınca arkadaki binned fareler zaten `map`'te var; cam yalnızca ince kabuk `abs(d)−0.003`).
- Boru: `uBin`'den `uNozzle + up·0.06`'ya kapsül r 0,016, mat 7 (anodize metal, GGX roughness 0,25, `uAccent` tonlu).
- Başlık: `uNozzle`'da `sdRoundBox (0.14, 0.025, 0.05)` r 0,01, `uRight` ile hizalı, mat 6; alt kenarda ince LED şerit mat 9.

- [ ] **Step 1: Run** `npx vitest run src/render/layers/vacuum.test.ts` — PASS (taban).
- [ ] **Step 2: Implement** parçalar ve malzemeler.
- [ ] **Step 3: Run** `npm test && npm run typecheck` — PASS.
- [ ] **Step 4: Browser check** — NOZZLE ve ORBIT açılarında süpürge parçaları seçiliyor, haznede dönen fareler görünüyor, LED kick ile atıyor; konsol temiz.
- [ ] **Step 5: Commit** — `git commit -am "feat(suction): cordless stick vacuum model"`

---

### Task 6: Korku + trippy efektleri — Sonnet

**Files:**
- Modify: `src/vacuum/shaders/fx.ts` (üç fonksiyonun gövdesi)
- Modify: `src/render/layers/vacuum.ts` (`uFlicker`, `uTrip` hesabı)
- Modify: `src/vacuum/shaders/room.ts` (duvar nefesi)
- Test: `src/render/layers/vacuum.test.ts` (yeni testler)

**Interfaces:**
- Consumes: `FlashGate` from `src/fx/flashGate.ts`; uniform'lar Task 2'deki gibi.
- Produces: `Vacuum` üzerinde `readonly flickerAmp: number` (test için, son karedeki titreme genliği).

Formüller:
- Titreme (TS): hedef `amp = clamp(0.15 + a.high·0.5 + a.buildup·0.4)`; `safe` ise `min(amp, 0.3)`. Her kare `rng() < amp·dt·8` ise kısa düşüş başlar (60–120 ms) — düşüş derinliği `amp` (safe değilse `>0.9` derinlikte tam karartma yalnız `FlashGate.allow(t, safe)` true dönerse). `uFlicker = 1 − düşüş`. `lampFlicker()` GLSL: `uFlicker * (0.92 + 0.08·sin(uTime·120))` (elektrik vızıltısı).
- Sis (`applyFog`): ampulden aşağı koni içinde 16 adımlık hacimsel saçılma (`t` boyunca eşit adım, her adım `softShadow` yerine ucuz yoğunluk `exp(−dist(lamp)·1.2)`), yoğunluk `0.04 + uBuild·0.06`, renk `uFg·0.6`; uzak mesafede siyaha kayış.
- Emme girdabı: `applyFog` içinde nozzle çevresinde r < suckRadius konisinde toz şeritleri: `fbm(vec3(atan, r·8 − uTime·6·uSuck, y))`, açık gri, yoğunluk `uSuck·0.5`.
- Trip (`warpRay`): `uTrip = clamp(a.buildup·0.6 + dropBoost)` (TS; `dropBoost` drop'ta 1, 2 bar sürede 0'a). `rd.xz *= rot2(sin(uTime·0.7 + length(rd.xy)·3.0)·0.08·uTrip)`; `uTrip > 0.5` iken ekran uzayında 6 dilimli kaleydoskop: `a = atan(uv.y,uv.x); a = abs(mod(a, PI/3) − PI/6)`, ray'i bu açıdan yeniden kur; geçiş `smoothstep(0.5, 0.8, uTrip)` ile karıştır.
- Duvar nefesi (`sdRoom`): `half' = half · (1 − 0.12·uBuild·(0.5+0.5·sin(uTime·4)))`, duvar yüzeyine `fbm(p·2 + uTime·0.3)·0.05·uTrip` kabarma.

- [ ] **Step 1: Write the failing tests**:

```ts
it('flicker respects safe mode', ...)   // build state, high 1, buildup 1, 30 s, safe=true: flickerAmp <= 0.3 every frame and u.uFlicker.value >= 0.7 every frame
it('flicker can black out when not safe, but rate-limited', ...) // same with safe=false: some frame uFlicker < 0.1; count of blackout starts per any 1 s window <= 8
it('trip rises in build-up and peaks on drop', ...) // calm 5 s: uTrip < 0.1; build buildup 1: uTrip >= 0.55; drop frame: uTrip >= 0.95, decays below 0.3 within 2 bars
```

- [ ] **Step 2: Run** `npx vitest run src/render/layers/vacuum.test.ts` — Expected: 3 yeni test FAIL.
- [ ] **Step 3: Implement** formülleri.
- [ ] **Step 4: Run** `npm test && npm run typecheck` — PASS.
- [ ] **Step 5: Browser check** — demo parçasında build-up ve drop'u izle: ampul titriyor, sis konisi görünüyor, nozzle'da girdap, drop'ta kaleydoskop; Safe Mode panelden açıkken tam karartma yok; konsol temiz.
- [ ] **Step 6: Commit** — `git commit -am "feat(suction): flicker, volumetric fog, vortex and trip warp"`

---

### Task 7: Uyarlanır çözünürlük + doküman — Sonnet

**Files:**
- Modify: `src/render/layers/vacuum.ts`
- Modify: `docs/superpowers/specs/2026-12-15-suction-mode-design.md` (Durum: uygulandı; "Uygulamada verdiğim kararlar" ve "Testler" bölümleri, CHASE spec'i gibi)
- Test: `src/render/layers/vacuum.test.ts`

**Interfaces:**
- Produces: `Vacuum.adapt(frameMs: number): void` — `render` başında engine'in `fs.dt·1000` değeriyle çağrılır.

Kural: 30 karelik EMA; EMA > 20 ms ise `scale −= 0.05`, < 14 ms ise `scale += 0.05`; sınır `[0.4, 0.6]`; değişiklikler en az 1 sn arayla; RT yalnızca boyut gerçekten değişince yeniden ayrılır.

- [ ] **Step 1: Write the failing test** — `it('adapts render scale within bounds', ...)`: 300 kez `adapt(30)` → `scale === 0.4`; 300 kez `adapt(8)` (zaman ilerletilerek) → `scale === 0.6`; hiçbir an sınır dışı değil.
- [ ] **Step 2: Run** — FAIL.
- [ ] **Step 3: Implement** `adapt`, engine çağrısını ekle.
- [ ] **Step 4: Run** `npm test && npm run typecheck && npm run build` — PASS.
- [ ] **Step 5: Spec'i güncelle** (uygulanan kararlar + test listesi).
- [ ] **Step 6: Commit** — `git commit -am "feat(suction): adaptive render scale; docs"`

---

## Son kontrol (tüm branch)

- `npm test && npm run typecheck && npm run build` yeşil.
- Tarayıcıda `0` sahnesi 4 kamera açısında ekran görüntüsü; konsolda hata yok; otomatik yönetmen (`L` kilidi kapalı) orta/yüksek enerjide SUCTION'a geçebiliyor ve diğer sahnelere geri dönüş temiz (vacuum=0'da katman çizilmiyor).
