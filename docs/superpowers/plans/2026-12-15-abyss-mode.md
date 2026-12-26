# ABYSS Mode Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Kanyon gibi sonsuz tekrar eden bir deniz dibinde akıntıya karşı ilerlemeye çalışan dalgıç; karşısından balık sürüleri, yanından mercanlar geçer, her turda dünya biraz daha bozulur.

**Architecture:** Saf mantık (`src/abyss/*.ts`: yüzme/akıntı, resif yerleşimi, sürüler, yılan-balığı) birim testli ve WebGL'siz. `Abyss` katmanı (CHASE gibi) kendi three.js sahnesini kendi MSAA render target'ına çizer; ortak `WATER` GLSL parçası her malzemede kanal başına sönüm + kafa feneri + kostik hesaplar; son olarak bir efekt pass'i (kırılma, kromatik sapma, fener huzmesi, vinyet, gren) sonucu sceneRT'ye yazar. Dünya z'de `L = 40 m` periyotlu; içerik `k·L` kopyalarıyla çizilir.

**Tech Stack:** TypeScript, three 0.187 (ShaderMaterial, InstancedMesh), vitest.

**Spec:** `docs/superpowers/specs/2026-12-15-abyss-mode-design.md`

**Model dağılımı (kullanıcı isteği: kredi tasarrufu):** Her task başlığında `Model:` yazar. `opus` = iskelet, ortak arayüz, görsel kalite kararı; `sonnet` = arayüzü belli, testi tanımlı mekanik iş. Subagent dispatch'te bu model verilir.

## Global Constraints

- `ABYSS = { period: 40, halfWidth: 6, swayX: 2.5, swayY: 0.6, diverY: 1.8, corridor: 2.2, lampDeg: 24, sigma: [0.42, 0.085, 0.06], fogCalm: 1, fogBuild: 1.7, fogClear: 0.3, minFishGap: 0.9, minEelGap: 3 }` tek kaynak: `src/abyss/swim.ts`.
- Tüm dünya içeriği z'de `period` ile periyodik; `axisX(z + L) === axisX(z)` vb.
- Dış model/doku/yeni bağımlılık yok. Belirli bir oyun/film yaratığını taklit yok. Kan/şiddet yok.
- Renk: su renkleri gerçekçi (koyu camgöbeği-siyah); palet `accent` yalnızca biyolüminesans (balık gözü, mercan uçları, yılan-balığı benekleri), `fg` deniz karı ve HUD.
- `modes.safe` açıkken: fener flaşı genliği ≤ 0,3; berraklaşma süresi ≥ 1,5 sn.
- Bütçe: katman ≤ 20 draw call, balık ≤ 360, deniz karı 3000 nokta; 1080p'de 60 FPS hedefi.
- Sahne tuşu `-`; `0` SUCTION'a ayrılmış. Sahne indeksine sabit sayı yazılmaz: `SCENES.findIndex(s => s.id === 'abyss')`.
- Commit yalnızca kullanıcı isterse (repo henüz commit'siz). Task sonu: `npm test` + `npm run typecheck` yeşil.

## Review Focus

1. Akıntı dalgıcı tur sınırının gerisine iterse (`s` 40'tan 39'a düşer): `lap` düşebilir ama `peakLap` ve `weird` asla düşmemeli; mercanlar zıplamamalı (Task 1, Task 4 testleri).
2. Çok büyük `dt` (sekme arka planda kaldı, 0,5 sn kare): balıklar dalgıcın içinden geçmemeli, `s` patlamamalı (Task 1, Task 3 testleri).
3. Katman görünmezken (`opacity ≤ 0.01`) `update` çağrılmaz; geri dönüşte ilk kare kamera sıçrayarak oturmalı, uzun bir kayma göstermemeli (Task 4 testi: `camSnap`).
4. Pencere boyutu değişince (çıkış penceresi taşınır) kendi RT'si yeniden boyutlanmalı; 1×1 RT ile siyah ekran kalmamalı (Task 4 testi: `setSize`).
5. Drop sırasında POV kamerası: hayalet dalgıç kadrajın önünde olmalı, dalgıcın kendi gövdesi kamerayı kesmemeli (near plane maske önünde) (Task 8 testi).

---

### Task 1: Yüzme, akıntı, kanyon ekseni (saf mantık)

**Model:** opus

**Files:**
- Create: `src/abyss/swim.ts`
- Test: `src/abyss/swim.test.ts`

**Interfaces:**
- Produces:
  - `export const ABYSS` (Global Constraints'teki nesne, `as const`)
  - `export function axisX(z: number): number` — `swayX · sin(2πz/L)`
  - `export function axisY(z: number): number` — `diverY + swayY · sin(4πz/L + 1)`
  - `export function floorY(x: number, z: number): number` — taban `0.25·sin(0.9x + 2πz/L·3)·cos(...)` türü periyodik dalga + duvar `7 · smoothstep(halfWidth − 1.5, halfWidth + 1, |x − axisX(z)|)`; z'de periyodik.
  - `export interface SwimInput { level: number; bass: number; kick: number; buildup: number; drop: number }`
  - `export class Swim { s: number; speed: number; effort: number; current: number; get lap(): number /* floor(s/L) */; peakLap: number; get weird(): number /* min(1, peakLap/6) */; update(a: SwimInput, dt: number): void }`

- [ ] **Step 1: Testleri yaz** (`describe('Swim')`, `describe('canyon')`)
  - `axis and floor are periodic`: 200 rastgele `(x, z)` için `axisX(z+40)`, `axisY(z+40)`, `floorY(x, z+40)` farkı `< 1e-9`.
  - `floor rises into walls`: `floorY(axisX(z) + 7.5, z) > 5` ve `floorY(axisX(z), z) < 0.6` (20 z için).
  - `calm: slow net progress`: `{level .5, bass .4, kick 0, buildup 0, drop 0}`, 60 sn @ 1/60 → `10 < s < 30`.
  - `build-up: current wins`: `{level .5, bass .8, buildup 1}` 60 sn → `s < calm s` ve en az bir karede `speed < 0`.
  - `drop: surge forward`: `drop: 1` 3 sn → `speed > 2`.
  - `lap counts boundary crossings, weird never falls`: `s = 39.9`, ileri sür → `lap === 1`, `peakLap === 1`; sonra build-up ile geri it → `lap === 0`, `peakLap === 1`, `weird` önceki değerden düşük değil.
  - `huge dt is clamped`: tek `update(a, 0.5)` → `|Δs| < 0.5 · 5`; `Number.isFinite(s)`.
- [ ] **Step 2: Çalıştır, fail gör** — `npx vitest run src/abyss/swim.test.ts` → FAIL (modül yok).
- [ ] **Step 3: Uygula.** Kurallar:
  - `dt = min(dt, 0.1)`.
  - `effort = 0.55 + 0.45·level + 0.3·kick`; itiş `= 1.5·effort`.
  - `current = 0.55 + 0.7·bass + 0.5·buildup`; `drop > 0.05` iken `current = −3.5·drop` (akıntı ters döner).
  - `speed = approach(speed, itiş − current, dt, 0.6)` (`util/math` `approach`); `s += speed·dt`; `peakLap = max(peakLap, lap)`.
- [ ] **Step 4: Testler geçer** — aynı komut → PASS.

---

### Task 2: Resif yerleşimi (saf mantık)

**Model:** sonnet

**Files:**
- Create: `src/abyss/reef.ts`
- Test: `src/abyss/reef.test.ts`

**Interfaces:**
- Consumes: `ABYSS, axisX, axisY, floorY` (Task 1); `rng` (`src/util/math.ts`).
- Produces:
  - `export const KIND_HEIGHT = [1.4, 1.6, 0.6, 1.1]` (0 dallı, 1 yelpaze, 2 beyin, 3 tüp; × scale)
  - `export interface Coral { kind: 0 | 1 | 2 | 3; x: number; y: number; z: number; scale: number /* 0.5..1.6 */; rot: number; hue: number /* 0..1 */; seed: number }`
  - `export interface Kelp { x: number; y: number; z: number; height: number /* 2.5..5 */; phase: number }`
  - `export interface Rock { x: number; y: number; z: number; r: number /* 0.6..2.2 */; seed: number }`
  - `export function buildReef(seed: number): { corals: Coral[]; kelp: Kelp[]; rocks: Rock[] }` — tek periyot, `z ∈ [0, L)`.

- [ ] **Step 1: Testleri yaz** (`describe('buildReef')`)
  - `counts`: 90 mercan, 40 yosun, 24 kaya.
  - `deterministic`: aynı seed → `toEqual`; farklı seed → farklı.
  - `inside one period and the trench`: her öğe `0 ≤ z < 40`, `1.0 ≤ |x − axisX(z)| ≤ halfWidth + 0.5`.
  - `sits on the floor`: `|y − floorY(x, z)| < 1e-6`.
  - `corridor stays open`: mercan için `|x − axisX(z)| > corridor` **veya** `y + scale·KIND_HEIGHT[kind] < axisY(z) − 0.9`; yosun ve kaya için `|x − axisX(z)| > corridor + 0.4`.
- [ ] **Step 2: Fail gör** — `npx vitest run src/abyss/reef.test.ts`.
- [ ] **Step 3: Uygula.** Ret örnekleme: aday üret, kısıtı tutmayanı at, sayıya ulaşana dek (en fazla 20 000 deneme, aşılırsa `throw`).
- [ ] **Step 4: PASS gör.**

---

### Task 3: Balık sürüleri (saf mantık)

**Model:** sonnet

**Files:**
- Create: `src/abyss/school.ts`
- Test: `src/abyss/school.test.ts`

**Interfaces:**
- Consumes: `ABYSS, axisX, axisY, floorY, Swim` (Task 1); `rng, approach` (`util/math`).
- Produces:
  - `export interface Fish { x: number; y: number; z: number; dx: number; dy: number; dz: number /* birim yön */; size: number /* 0.12..0.35 */; school: 0 | 1 | 2 }`
  - `export class Schools { readonly fish: Fish[] /* 360 */; active: number; constructor(seed: number); update(t: number, dt: number, diver: { x: number; y: number; z: number }, weird: number): void; centerZ(k: number): number }`

- [ ] **Step 1: Testleri yaz** (`describe('Schools')`; dalgıç Task 1 `Swim` ile calm girdiyle sürülür, konumu `(axisX(s), axisY(s), s)`)
  - `never touches the diver`: 60 sn @ 1/60 ve ayrıca her 7. karede `dt = 0.5` → ilk `active` balığın dalgıca mesafesi her karede `≥ minFishGap` (0,9).
  - `stays in the trench`: `|x − axisX(z)| < halfWidth − 0.5`, `floorY(x,z) + 0.3 < y < 7`.
  - `schools come at the diver`: her sürü merkezi 60 sn içinde en az bir kez dalgıcın önünden (`centerZ − diver.z > 10`) arkasına (`< −5`) geçer.
  - `weird thickens schools`: `weird 0 → active === 200`, `weird 1 → active === 360`.
- [ ] **Step 2: Fail gör.**
- [ ] **Step 3: Uygula.** Algoritma:
  - Sürü `k` merkezi: `cz = diver.z + 30 − ((t·v_k + off_k) mod 60)`, `v_k ∈ {2.2, 3.0, 2.6}`; `cx = axisX(cz) + 1.2·sin(0.3t + k)`, `cy = axisY(cz) + 0.8·sin(0.21t + 2k)`.
  - Balık hedefi = merkez + elipsoid ofset (2.5 × 1.2 × 3 m, `0.15t` ile yavaş dönen faz).
  - Kaçınma: `d = hedef − dalgıç`, `|d| < 1.8` ise `hedef += norm(d)·(1.8 − |d|)·1.6`.
  - Konum `approach(…, dt, 0.25)`; sonra kanyon sınırına kenetle; en son `|p − dalgıç| < 0.9` ise 0,9 küresine projekte et (büyük `dt` güvencesi).
  - Yön = hız normalize; hız ≈ 0 ise `(0, 0, −1)`.
- [ ] **Step 4: PASS gör.**

---

### Task 4: Katman iskeleti, su shader'ı, kamera, sahne bağlantısı

**Model:** opus

**Files:**
- Create: `src/abyss/shaders.ts`, `src/render/layers/abyss.ts`
- Test: `src/render/layers/abyss.test.ts`
- Modify: `src/state.ts` (`SceneParams.abyss: number`, CHASE alanının yanına), `src/director/scenes.ts` (`BASE.abyss = 0` + sahne), `src/director/director.ts:10` (`LAYER_PARAMS` += `'abyss'`), `src/render/engine.ts` (alan, `setSize:100`, update `:351`, render `:386`, HUD hedefleri `:392`, parçacık hedef koşulu `:403`, `dispose`), `src/hud/hud.ts:70` (`&& fs.scene.abyss < 0.5`), `src/app.ts:335` (`-` tuşu), `index.html` help (`<dt>-</dt><dd>ABYSS</dd>`)
- Test (modify): `src/director/director.test.ts`

**Interfaces:**
- Consumes: Task 1 (`Swim`, eksen fonksiyonları), `Pass`, `makeRT` (`src/render/pass.ts`), `HASH`, `NOISE` (`src/render/glsl.ts`).
- Produces:
  - `shaders.ts`:
    - `export interface WaterUniforms { uSigma; uDensity; uLampPos; uLampDir; uLampCos; uLampPower; uCaustic; uTime; uWaterCol; uWeird; uBass; uAccent; uOpacity /* hepsi THREE.IUniform */ }`
    - `export function createWaterUniforms(): WaterUniforms`
    - `export const WATER: string` — GLSL: `vec3 underwater(vec3 albedo, vec3 N, vec3 Pw, float emissive, vec3 emissiveCol)`; `cameraPosition` kullanır.
    - `export function waterMaterial(water: WaterUniforms, vertex: string, fragment: string, own?: Record<string, THREE.IUniform>, opts?: Partial<THREE.ShaderMaterialParameters>): THREE.ShaderMaterial` — uniform nesnesi `{ ...water, ...own }`: `{value}` nesneleri paylaşılır, tek güncelleme tüm malzemelere yayılır.
    - `export const FX_FRAG: string` — efekt pass'i (`tScene`, `uTime`, `uWarp`, `uCA`, `uLampScreen: vec2`, `uShaft`, `uGrain`, `uOpacity`).
  - `abyss.ts`:
    - `export const ABYSS_CAMS = ['FOLLOW', 'SIDE', 'FACE', 'POV', 'ABOVE'] as const; export type AbyssCam = (typeof ABYSS_CAMS)[number]`
    - `export class Abyss { readonly scene: THREE.Scene; readonly camera: THREE.PerspectiveCamera /* fov 58, near 0.05, far 120 */; cam: AbyssCam; readonly screen: { diver: THREE.Vector3; eel: THREE.Vector3 }; eelVis: number; depth: number; readonly swim: Swim; readonly water: WaterUniforms; constructor(seed?: number); update(a: AudioFeatures, dt: number, aspect: number, fg: THREE.Color, accent: THREE.Color, opacity: number, safe: boolean): void; nextCam(snap: boolean, force?: AbyssCam): void; render(r: THREE.WebGLRenderer, target: THREE.WebGLRenderTarget): void; setSize(w: number, h: number): void; dispose(): void; protected diverPos: THREE.Vector3; protected lamp: { pos: THREE.Vector3; dir: THREE.Vector3 } }`
    - Sonraki task'ların takıldığı kancalar: `protected readonly periodic: THREE.Group` + `protected addPeriodic(obj: THREE.Object3D): void` (obj'yi `periodic`'e ekler; katman her kare `periodic.position.z = Math.floor(s / L) · L` yapar). Periyodik içerik üreten her builder `k ∈ {−1, 0, 1, 2}` kopyasını **kendisi** yazar (InstancedMesh'te `instanceMatrix`'e `k·L` ofseti; zemin `4·L` uzunluğunda) → dalgıcın en az 40 m arkası, 80 m önü dolu. `protected onUpdate: ((t: number, dt: number, a: AudioFeatures) => void)[]`.

- [ ] **Step 1: Testleri yaz** (`describe('Abyss')`; `audio()` yardımcısı `chase.test.ts:7` ile aynı biçim)
  - `FOLLOW, SIDE, FACE, ABOVE keep the diver in frame`: her açı 90 sn, ilk 60 kare atlanır → `screen.diver` kadrajda `> 0.97`.
  - `POV looks ahead`: POV'da `camera.getWorldDirection().z > 0.9` her karede.
  - `switches every 2 bars, cuts to POV on drop`: `barHit` her 2 sn'de; 8 bar sonra en az 3 farklı `cam`; `dropHit: true` karesinden sonra `cam === 'POV'`.
  - `snaps after being hidden`: 5 sn sür, `swim.s += 30`, `update` → kamera–dalgıç mesafesi tek karede açının hedef mesafesine (±0,5 m) oturur.
  - `setSize reallocates`: `setSize(1920, 1080)` → iç RT `width === 1920`.
  - `water clears on drop`: `dropHit` sonrası `water.uDensity.value` 1,5 sn içinde `fogClear + 0.05` altına iner, 6 sn sonra `fogCalm`'a döner.
  - `periodic shift is seamless` (Review Focus 1): `swim.s` 39,9 → 40,1 → 39,9 sürülürken her karede `periodic.position.z === Math.floor(s / 40) · 40`; zemin mesh'inin dünya z aralığı her karede `[s − 40, s + 80]`'i kapsar.
  - `director.test.ts`: `select(SCENES.findIndex(s => s.id === 'abyss'))` → yeterli süre sonra `params.abyss === 1`, `params.chase === 0`.
- [ ] **Step 2: Fail gör** — `npx vitest run src/render/layers/abyss.test.ts src/director/director.test.ts`.
- [ ] **Step 3: `shaders.ts`'i uygula.** `underwater` formülü (gerçekçiliğin özü, birebir):
  ```glsl
  vec3 Lv = uLampPos - Pw; float dl = length(Lv); Lv /= dl;
  float cone = smoothstep(uLampCos, mix(uLampCos, 1.0, 0.35), dot(-Lv, uLampDir));
  vec3 lamp = uLampPower * cone * max(dot(N, Lv), 0.0) / (1.0 + dl * dl) * exp(-uSigma * uDensity * dl);
  vec3 amb = uWaterCol * (0.025 + 0.03 * (N.y * 0.5 + 0.5)) + caustic(Pw) * uCaustic * max(N.y, 0.0);
  float dc = length(cameraPosition - Pw);
  vec3 T = exp(-uSigma * uDensity * dc);
  return (albedo * (lamp + amb) + emissiveCol * emissive) * T + uWaterCol * (1.0 - T) * 0.06;
  ```
  `caustic` = iki katman kayan `NOISE` ridge'i, `uTime` ile. `uWaterCol = (0.02, 0.09, 0.11)`. `FX_FRAG`: UV'ye `uWarp · 0.004 · sin(uv·40 + t)` dalga, R/B `uCA` ofseti, `uLampScreen`'e doğru 24 örnekli radyal huzme (`uShaft`), vinyet, hash gren.
- [ ] **Step 4: `abyss.ts`'i uygula.**
  - Zemin: `PlaneGeometry(16, 4·L, 96, 384)`, vertex shader `floorY` ile yer değiştirir (GLSL eşi Task 1 formülünün birebir kopyası) ve `uWeird`'le duvar nefesi `0.4·weird·sin(t + z·0.3)`; albedo kum/kaya karışımı hash'ten.
  - Fener: dalgıç kafasında, `dir` dalgıç yönü + küçük salınım; `uLampCos = cos(lampDeg°)`. Hacimsel koni: `ConeGeometry` additive, kenarı yumuşak, `NOISE` ile toz; `depthWrite: false`.
  - Dalgıç yer tutucusu: `CapsuleGeometry(0.25, 1.2)` yatay (Task 5 değiştirir); `diverPos = (axisX(s), axisY(s) + 0.15·sin(1.3t), s)`.
  - Kamera: CHASE'deki gibi önce dalgıçla taşı, sonra yumuşat (`chase.ts` `moveCamera` deseni). Ofsetler (dalgıç yerel ekseninde): FOLLOW `(0, 1.2, −3.6)`, SIDE `(±3.2, 0.4, 0.6)`, FACE `(0, 0.25, 2.2)` geri bakar, POV maske önü `(0, 0.12, 0.35)` ileri bakar, ABOVE `(0, 5.5, −0.5)`. `barHit`'te 2 barda bir `nextCam`; `dropHit` → `nextCam(true, 'POV')`.
  - Su durumu: `uDensity` hedefi calm `fogCalm`, build-up `mix(fogCalm, fogBuild, buildup)`, drop'tan sonra 1,5 sn `fogClear` (sonra geri); `approach` ile, `safe` iken tau ≥ 0,5.
  - `render`: kendi RT (`makeRT(w, h, { depth: true, samples: 4 })`) temizle `0x000000`, sahneyi çiz, `FX` pass'ini `target`'a `clear = false` ile `uOpacity = opacity` çiz. `uLampScreen` = fener ucunun ekran projeksiyonu.
  - `depth = 38 + 3·swim.peakLap − (diverPos.y − diverY)`.
- [ ] **Step 5: Bağlantıyı yap.** Sahne: `{ id: 'abyss', name: 'ABYSS', energy: ['low', 'mid'], params: { abyss: 1, particles: 0, feedback: 0.55, fbZoom: 0, fbRotate: 0, fbWarp: 0.12, bloom: 1.15, shake: 0 } }` — `SCENES` sonuna. Engine: `sp.abyss > 0.01` iken `update(…, fs.modes.safe)` ve `render(r, this.sceneRT)` (CHASE render bloğundan sonra); `sp.abyss > 0.05` iken HUD hedefleri `lock(screen.diver, 0, ['DIVER', \`DEPTH ${depth.toFixed(1)}M  LAP ${swim.peakLap}  CAM ${cam}\`])`, `eelVis > 0.3` ise `lock(screen.eel, 1, ['UNKNOWN', 'SIGNAL —'])`; parçacık hedef koşuluna `&& sp.abyss <= 0.05`.
- [ ] **Step 6: Testler + typecheck** — `npm test && npm run typecheck` → hepsi PASS.
- [ ] **Step 7: Önizleme.** `preview_start {name: 'visualizer'}`, demo sesi başlat, `-` bas; `read_console_messages {onlyErrors: true}` boş; ekran görüntüsü: fener konisi, kanyon, sis görünür.

---

### Task 5: Dalgıç modeli ve hayalet

**Model:** opus

**Files:**
- Create: `src/abyss/diver.ts`
- Test: `src/abyss/diver.test.ts`
- Modify: `src/render/layers/abyss.ts` (yer tutucuyu kaldır, iki `DiverRig`: asıl + `period` önde hayalet)

**Interfaces:**
- Consumes: `waterMaterial, WATER, WaterUniforms` (Task 4).
- Produces:
  - `export class DiverRig { readonly mesh: THREE.Group; readonly lampLocal: { pos: THREE.Vector3; dir: THREE.Vector3 }; readonly maskLocal: THREE.Vector3; constructor(water: WaterUniforms, shared?: DiverRig /* geometri+malzeme paylaşımı */); update(t: number, effort: number, kick: number): void; dispose(): void }`

- [ ] **Step 1: Testleri yaz** (`describe('DiverRig')`)
  - `fins flutter with effort`: `effort 1` ile 2 sn boyunca sol yüzgeç kemik açısının tepe-tepe genliği `effort 0.3`'tekinden büyük; frekans ≈ `1.1 · effort` Hz (sıfır geçiş sayımı ±20%).
  - `ghost shares GPU resources`: `new DiverRig(w, a)` → tüm `Mesh` geometri ve malzemeleri `a` ile aynı referans.
  - `lamp sits on the head, pointing forward`: `lampLocal.dir.z > 0.95`, `lampLocal.pos.y > 0.15`.
  - `mask ahead of POV near plane`: `maskLocal.z + 0.05 < 0.35` (POV ofseti; Review Focus 5).
- [ ] **Step 2: Fail gör.**
- [ ] **Step 3: Uygula.** Parçalar (`LatheGeometry`/`CapsuleGeometry`/`CylinderGeometry`, tümü `waterMaterial`): neopren gövde (koyu, ince pürüz `NOISE`), sırt tüpü (metal, anizotrop parlama), BCD kayışları, başlık, maske camı (fener yansımasını taklit eden `fresnel · uLampPower` parlaması), regülatör, kollar (yavaş yüzme süpürmesi), bacaklar + yüzgeçler (yüzgeç vertex shader'da uca doğru artan bükülme `sin(phase − u·2.2)`). Yatay yüzme duruşu, gövde 8° baş yukarı. Hayalet: aynı `t` ile `update`, konum `diverPos + (0, 0, period)` — sisle kendiliğinden gizlenir. 40 m'de asıl fener onu aydınlatamaz; bu yüzden hayaletin **kendi fener konisi** (Task 4 koni mesh'inin kopyası) ve maske camında zayıf öz-parlama vardır: berrak suda uzakta bir ışık ve onun önündeki siluet okunur.
- [ ] **Step 4: PASS + typecheck.**

---

### Task 6: Mercan, yosun, kaya meshleri

**Model:** sonnet

**Files:**
- Create: `src/abyss/meshes.ts`
- Test: `src/abyss/meshes.test.ts`
- Modify: `src/render/layers/abyss.ts` (constructor'da `buildReef(seed)` + `buildReefMeshes` + `addPeriodic`)

**Interfaces:**
- Consumes: `buildReef, Coral, Kelp, Rock, KIND_HEIGHT` (Task 2); `waterMaterial, WaterUniforms` (Task 4); `addPeriodic` (Task 4).
- Produces: `export function buildReefMeshes(reef: ReturnType<typeof buildReef>, water: WaterUniforms): { meshes: THREE.InstancedMesh[] /* ≤ 6 */; update(t: number, bass: number, weird: number): void; dispose(): void }`

- [ ] **Step 1: Testleri yaz**
  - `one instanced mesh per kind`: mercan türü başına 1 + yosun 1 + kaya 1 → `meshes.length ≤ 6`; örnek sayıları toplamı `90 + 40 + 24` × 4 periyot kopyası.
  - `instances match the layout`: her mercan türünün ilk örneğinin `instanceMatrix` konumu (`k = 0` kopyası) `Coral.x/y/z` ile eşit (1e-6).
- [ ] **Step 2: Fail gör.**
- [ ] **Step 3: Uygula.** Geometri: dallı = birleştirilmiş 3 kuşak `CylinderGeometry` dal (tek `BufferGeometry`'de `mergeGeometries`, `three/examples/jsm/utils/BufferGeometryUtils.js`), yelpaze = delikli (fragment'te hash maskeli `discard`) eğik düzlem, beyin = `IcosahedronGeometry(1, 4)` üst yarı + kıvrım normal bozulması, tüp = 5 `CylinderGeometry` demeti. Albedo `hue`'dan soluk mercan tonları (su onları maviye çeker); uçlarda `emissive = (0.2 + bass)·smoothstep(0.8, 1.0, yükseklik)` vurgu renginde; `weird` ile hue kayması `+0.5·weird·sin(t·0.2 + seed)`. Yosun: `PlaneGeometry(0.18, 1, 1, 16)`, vertex shader'da yükseklikle artan salınım `sin(t·1.4 + phase + y)`, akıntı yönüne (−z) eğim `0.3·bass`. Kaya: `IcosahedronGeometry(1, 3)` + vertex `NOISE` bozulması.
- [ ] **Step 4: PASS + typecheck.**

---

### Task 7: Balık meshi, deniz karı, kabarcıklar

**Model:** sonnet

**Files:**
- Modify: `src/abyss/meshes.ts` (`buildFishMesh`, `buildSnow`, `buildBubbles` ekle), `src/render/layers/abyss.ts` (constructor'da ekle, `onUpdate`'e bağla)
- Test: `src/abyss/meshes.test.ts`

**Interfaces:**
- Consumes: `Schools, Fish` (Task 3); `waterMaterial` (Task 4); `diverPos`, `lamp`, `onUpdate` (Task 4); `DiverRig.maskLocal` (Task 5, kabarcık kaynağı).
- Produces:
  - `export function buildFishMesh(water: WaterUniforms): { mesh: THREE.InstancedMesh /* 360 */; sync(s: Schools, t: number): void; dispose(): void }`
  - `export function buildSnow(water: WaterUniforms, count = 3000): { points: THREE.Points; update(t: number, center: THREE.Vector3, high: number): void; dispose(): void }`
  - `export function buildBubbles(water: WaterUniforms, count = 120): { points: THREE.Points; emit(at: THREE.Vector3, n: number): void; update(dt: number): void; dispose(): void }`

- [ ] **Step 1: Testleri yaz**
  - `fish instances follow the school`: `sync` sonrası `mesh.count === s.active`; örnek 0 konumu `s.fish[0]` ile eşit, yön `+z` ekseni `fish.d` ile hizalı (dot > 0.99).
  - `snow wraps around the camera`: `update` ile merkez 100 m ilerlet → tüm noktalar merkezin 12 m küpü içinde.
  - `bubbles rise and recycle`: `emit` 10, 5 sn `update(1/60)` → canlı her kabarcık `y` başlangıçtan yüksek; 30 sn sonra canlı sayısı 0.
- [ ] **Step 2: Fail gör.**
- [ ] **Step 3: Uygula.** Balık: yanal basık `SphereGeometry` (ölçek 0.35 × 1 × 2.4 z'de) + kuyruk üçgeni, vertex shader'da `sin(t·9 + instanceId − z·4)` gövde dalgası, sırt koyu/karın açık; göz: fragment'te göz konumunda `pow(max(dot(N, Lv), 0), 30) · cone` ile tapetum parlaması vurgu renginde (fener kaynaklı, `underwater` dışında eklenir ama `T` ile söner). Deniz karı: `gl_PointSize` mesafeyle, fener konisinde parlar (`fg · (0.25 + high)`), mod 12 m sarma. Kabarcık: `kick` > 0,6'da 6, her 2,5 sn'de nefes 14 kabarcık; yükselme 0,9 m/sn + titreşim, yuvarlak `discard` noktası, kenar parlaması.
- [ ] **Step 4: PASS + typecheck.**

---

### Task 8: Yılan-balığı, drop anı, tur bozulması

**Model:** opus

**Files:**
- Create: `src/abyss/eel.ts`
- Test: `src/abyss/eel.test.ts`, `src/render/layers/abyss.test.ts` (ekle)
- Modify: `src/render/layers/abyss.ts`

**Interfaces:**
- Consumes: Task 1 eksenleri, `ABYSS.minEelGap`; Task 4 kancaları; Task 5 hayalet.
- Produces:
  - `export const EEL_SEGMENTS = 40`
  - `export function eelPoints(t: number, s: number, out: Float32Array /* 40·3 */): void`
  - `export function eelVisibility(buildup: number, drop: number, state: string): number` — `max(smoothstep(0.3, 0.8, buildup), drop · 0.6)`; `state === 'calm'` iken build-up olmadan 0.

- [ ] **Step 1: Testleri yaz**
  - `eel keeps its distance`: 120 sn, `s` Task 1 `Swim` ile → her segmentin dalgıca mesafesi `≥ minEelGap`.
  - `eel hugs a wall`: her segment `|x − axisX(z)| > halfWidth − 1.5`.
  - `hidden when calm`: `eelVisibility(0, 0, 'calm') === 0`; `eelVisibility(1, 0, 'build') === 1`.
  - (abyss.test) `drop reveals the ghost in POV`: drop karesinden 1,5 sn sonra hayalet gövdenin ekran projeksiyonu kadrajda ve `z < 1`; `uDensity ≤ fogClear + 0.05`.
  - (abyss.test) `drop flash respects safe`: `dropHit` sonrası tepe `uLampPower` `safe=false` → ≈ 1,8× taban, `safe=true` → `≤ 1.3×` taban.
- [ ] **Step 2: Fail gör.**
- [ ] **Step 3: Uygula.** Yol: baş parametresi `u = 14 sn döngü`, `z = s + 25 − 40·(u/14)`, `x = axisX(z) ± (halfWidth − 0.8)` (her döngüde taraf değişir), `y = 2.6 + 0.8·sin(z·0.4)`; segment `i` baş yolunda `u − i·0.45 m` geride. Çizim: 40 örnekli `InstancedMesh(SphereGeometry)`, segment ölçeği başta 0,45'ten kuyrukta 0,08'e; çok koyu albedo, sırtında `accent` benekleri `0.6·eelVis`; `screen.eel` = baş projeksiyonu. Drop: `dropHit`'te fener flaşı (`uLampPower` 1,8× , `safe` → 1,3×) 0,4 sn azalan, `FX` `uCA` darbesi, akıntı ters dönüşü (Task 1). Tur bozulması: `uWeird = swim.weird` → zemin nefesi, mercan hue, `FX.uWarp = 0.6 + 1.4·weird`.
- [ ] **Step 4: PASS + typecheck.**

---

### Task 9: Son görsel doğrulama ve bütçe

**Model:** sonnet (uygulama) → opus (tek son inceleme, `superpowers:requesting-code-review`)

**Files:**
- Modify: yalnızca bulunan kusurlar için ilgili dosya.

- [ ] **Step 1: Önizleme aç** — `preview_start {name: 'visualizer'}`, demo sesi, `-`.
- [ ] **Step 2: Hata yok** — `read_console_messages {onlyErrors: true}` boş; shader derleme uyarısı yok.
- [ ] **Step 3: Bütçe** — `javascript_tool` ile engine renderer'ın `info.render.calls` katman açıkken ≤ 20 (sahne başına toplam ≤ 30); 5 sn `requestAnimationFrame` sayımı ≥ 55 FPS.
- [ ] **Step 4: 5 kamera ekran görüntüsü** — her açıyı katmanın `nextCam(true, X)`'ini `javascript_tool` ile çağırarak zorla (gerekirse `window.__abyss` geçici debug referansı; iş bitince kaldır); her görüntüde dalgıç (POV hariç), fener konisi, en az bir mercan veya balık görünür.
- [ ] **Step 5: Drop anı** — demo parçasının drop'unu bekle (`D` tuşu dither'dır, kullanma); ekran görüntüsünde su berraklaşmış ve önde hayalet dalgıç görünür.
- [ ] **Step 6: Son kod incelemesi (opus)** ve `npm test && npm run typecheck && npm run build` → PASS.
