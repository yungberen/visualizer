# WEAVE Modu Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Ağ ören, korkutucu ve trippy, yüksek kaliteli bir 3D örümcek sahnesi (`WEAVE`, 10. sahne, `0` tuşu).

**Architecture:** Saf mantık `src/weave/` altında: ağ geometrisi + kurulum yolu (`web.ts`), IK (`ik.ts`), yürüyüş (`gait.ts`), örümcek iskeleti (`spider.ts`). Katman (`src/render/layers/weave.ts`) CHASE gibi kendi `scene` + `camera` çiftini tutar; ipler tek bir instanced şerit çizimi, kurulum ilerlemesi ve titreşim GPU'da uniform'larla hesaplanır, böylece her kare yalnızca uniform ve örümcek matrisleri güncellenir. Motor katmanı CHASE ile aynı yerde, derinlik temizlenerek çizer.

**Tech Stack:** TypeScript, three 0.187 (ShaderMaterial, InstancedBufferGeometry), vitest.

**Spec:** `docs/superpowers/specs/2026-12-15-weave-mode-design.md`

**Model dağılımı (kullanıcı isteği, kredi tasarrufu):** Task 1, 3, 4 ve son doğrulama Opus (iskelet ve görünümü belirleyen kısımlar). Task 2, 5, 6, 7, 8 Sonnet alt ajanı. Task 2, Task 1 ile paralel koşabilir (farklı dosyalar). Task 6, 7, 8 aynı dosyaya dokunur: sırayla.

## Global Constraints

- Yeni bağımlılık yok. three 0.187, mevcut GLSL stili (`ShaderMaterial`, `gl_FragColor`), `THREE.ColorManagement.enabled = false`.
- Renk yalnızca paletten: `fg`, `accent`, `accent2`. Siyah zemin.
- 60 FPS korunur: WEAVE katmanı ≤ 10 draw call; her kare GPU'ya yalnızca uniform'lar, örümcek instance matrisleri ve dragline instance'ı gider.
- Katman kendi saatini tutar (`time += dt`), `dt` her güncellemede `Math.min(dt, 0.05)` ile kırpılır; gizliyken (`sp.weave ≤ 0.01`) `update` çağrılmaz, durum donar.
- `bpm` için her yerde `a.bpm || 120`; tempo çarpanı `clamp(bpm / 120, 0.7, 1.5)`.
- Hız (m/sn, 120 BPM'de): yol `7`, ip örerken `5`; çarpan `tempo × (0.75 + 0.5 × level)`, drop durumunda ayrıca `× 1.5`; breakdown'da `0`.
- Döngü: kurulum → `HOLD_BEATS = 8` bekleme → yeni ağ + eski ağın `DECAY_BEATS = 4` içinde düşmesi.
- Flaş yok: drop atılması parlama üretmez; göz parlaklığı `≤ 1.6 × accent`.
- HUD etiketleri İngilizce büyük harf (mevcut dil). Panel/yardım metinleri Türkçe.
- Tasarım orijinal: hiçbir film/oyun örümceğinin adı, görünüşü ya da sahnesi taklit edilmez.
- Commit yalnızca kullanıcı isterse (depoda henüz commit yok). Görev sonu kontrolü: `npx vitest run` ve `npx tsc --noEmit` temiz.

## Review Focus

1. BPM 0 / beat yok (mikrofon sessiz): hız ve bekleme süresi NaN olmamalı, örümcek donmamalı. Test: Task 4 `survives bpm 0 and 2 s frame spikes`.
2. Sekme arka planda kalıp dönünce dev `dt` (2 sn): ayaklar ışınlanmamalı, iplik buffer'ında NaN olmamalı. Test: aynı Task 4 testi.
3. Sahneden yeni ağın düşüşü sırasında çıkıp dakikalar sonra dönmek: düşüş kaldığı yerden bitmeli (katman saati, global `t` değil). Test: Task 4 `decay resumes on the layer clock after the scene was hidden`.
4. Drop, bekleme ya da düşüş sırasında gelirse: atılma yine olmalı, ağ ışınlanmamalı. Test: Task 8 `lunge works during hold and decay`.
5. Dikey çıktı (9:16): WIDE bütün ağı ve örümceği kadrajda tutmalı. Test: Task 6 `WIDE frames hub and spider at 9:16`.

---

### Task 1: Ağ geometrisi ve kurulum yolu — **Model: Opus**

**Files:**
- Create: `src/weave/web.ts`
- Test: `src/weave/web.test.ts`

**Interfaces:**
- Produces:
  - `type P3 = { x: number; y: number; z: number }` (ağın yerel düzlemi x,y; z = şişme)
  - `type ThreadKind = 'anchor' | 'frame' | 'radius' | 'hub' | 'spiral'`
  - `interface Thread { a: P3; b: P3; kind: ThreadKind; w0: number; w1: number }`: `a`'dan `b`'ye örülür; `w0..w1` iş (metre) aralığı; anchor için `w0 = w1 = 0`.
  - `interface PathSeg { from: P3; to: P3; w0: number; w1: number; lay: number }`: `lay` = örülen ipin indeksi, yürüyüşte `-1`.
  - `interface Web { seed: number; hub: P3; frame: P3[]; radii: number; rOuter: number; threads: Thread[]; path: PathSeg[]; total: number; stage: { radius: number; hub: number; spiral: number } }`
  - `interface SpiderAt { pos: P3; dir: P3; lay: number; frac: number }` (`dir` düzlemde birim, `z = 0`)
  - `const WEB = { sidesMin: 4, sidesMax: 6, frameRMin: 5.5, frameRMax: 7.5, radiiMin: 24, radiiMax: 30, hubR0: 0.15, hubR1: 0.6, hubTurns: 3, freeR: 1.0, spiralOuter: 0.92, spiralGap: 0.35, billow: 0.35, anchorScale: 2.2, anchorZ: 3 }`
  - `buildWeb(seed: number): Web`
  - `spiderAt(web: Web, work: number, out?: SpiderAt): SpiderAt`
  - `threadFrac(t: Thread, work: number): number`

Algoritma (test belirlemediği kısımlar):
- Göbek `(0,0)`. Çerçeve: `sides` köşe, açılar eşit aralık + `±0.25` rad sapma, yarıçap `[frameRMin, frameRMax]`. `rOuter` = en uzak köşe.
- Anchor: her köşeden dışa, köşe × `anchorScale`, `z` `±anchorZ` rastgele. Örülmez, baştan vardır.
- Işınlar: açılar eşit aralık + `±0.3 × adım` sapma; uç = göbekten ışının çerçeve çokgenini kestiği nokta. Örme sırası karşılıklı: `i0, i0+N/2, i0+1, i0+1+N/2, …`. Her ışın için yol: göbekten çerçeve ucuna yürü, uçtan göbeğe ör (`a` = çerçeve ucu, `b` = göbek).
- Göbek sarmalı: ışın kesişimleri arasında, `hubR1`'den `hubR0`'a `hubTurns` turda doğrusal küçülen yarıçap.
- Yakalama sarmalı: `T = round((ortalama(spiralOuter × ışınBoyu) − freeR) / spiralGap)` tur; ışın `k` üzerindeki yarıçap `r_k(s) = freeR + (spiralOuter × boy_k − freeR) × (1 − s)`, `s` 0→1 her ışın geçişinde `1/(T×N)` artar; her parça komşu iki ışındaki kesişimi bağlar; dönüş yönü seed'den `±1`. Önce göbekten sarmalın dış başlangıcına yürü, sonunda göbeğe yürü.
- Şişme (uygulamada değişti): çerçeve `z = 0`, göbek `z = billow`; ışın ve sarmal noktaları göbek→ışın ucu 3D doğrusu üstünde. Böylece sarmal kesişimleri tam olarak ışın ipinin üstünde kalır (parabolik profil ipleri birbirinden 9 cm'e kadar ayırıyordu). Sarmal aralığı testi bu yüzden `0.1–0.6`.
- İş = 3D yol uzunluğu. Yol sürekli: `path[i].to === path[i+1].from` (değer olarak), `w` de sürekli.

- [ ] **Step 1: Write the failing tests** (`src/weave/web.test.ts`, seed'ler 1..20 üzerinde döngü)

```ts
it('frame has 4–6 corners at 5.5–7.5 from the hub', ...)          // frame.length ∈ [4,6]; |corner| ∈ [5.5,7.5]
it('24–30 radii, each from the frame polygon to the hub', ...)     // radius.b at hub (<1e-6); radius.a on a frame edge (<1e-4)
it('stages are built in order: frame, radii, hub, spiral', ...)    // max frame.w1 ≤ stage.radius ≤ min radius.w0; max radius.w1 ≤ stage.hub ≤ min hub.w0; max hub.w1 ≤ stage.spiral ≤ min spiral.w0
it('capture spiral sits on the radii between the free zone and 0.92 of each radius', ...) // endpoints on a radius line (<1e-4); r ≥ 1.0−1e-6; r ≤ 0.92·len+1e-6
it('spiral crossings on each radius are 0.15–0.6 apart', ...)
it('leaves a free zone between hub and spiral', ...)               // no hub/spiral endpoint with r ∈ (0.6+1e-6, 1.0−1e-6)
it('path is continuous in space and work', ...)                    // to==from, w1==next w0, path[0].w0==0, last w1==total, w1−w0 == 3D length (1e-6)
it('spiderAt moves no faster than the work it is given', ...)      // sampling every 0.05 work: |Δpos| ≤ 0.05+1e-6; dir unit, dir.z == 0
it('threadFrac: anchors full at 0, others 0 before w0, 1 after w1, monotone', ...)
it('is deterministic per seed and budgeted', ...)                  // same seed → same total; seeds differ → totals differ; total ∈ [300, 900]; threads.length ≤ 900
```

- [ ] **Step 2: Run to verify fail** — `npx vitest run src/weave/web.test.ts` → FAIL "Cannot find module './web'".
- [ ] **Step 3: Implement** `src/weave/web.ts` (yukarıdaki arayüz ve algoritma; `rng` `src/util/math.ts`'den).
- [ ] **Step 4: Run to verify pass** — aynı komut → PASS.

---

### Task 2: İki kemikli IK ve tetrapod yürüyüş — **Model: Sonnet** (Task 1 ile paralel)

**Files:**
- Create: `src/weave/ik.ts`, `src/weave/gait.ts`
- Test: `src/weave/ik.test.ts`, `src/weave/gait.test.ts`

**Interfaces:**
- Produces:
  - `solveTwoBone(hip: Vector3, target: Vector3, l1: number, l2: number, pole: Vector3, knee: Vector3, foot: Vector3): boolean` — `knee`, `foot` çıktıdır; ulaşılamazsa ayak hip→target doğrultusunda `l1 + l2 − 1e-4`'e konur ve `false` döner. Diz, `pole`'un hip→target'a dik bileşeni yönünde bükülür.
  - `const GAIT = { trigger: 0.28, stepTime: 0.09, lift: 0.12, lead: 1.0, snap: 1.5 }`
  - `const GROUP_A = [0, 5, 2, 7]`, `const GROUP_B = [4, 1, 6, 3]` (indeks 0..3 = L1..L4, 4..7 = R1..R4)
  - `class Gait { readonly feet: Vector3[]; readonly swing: number[]; constructor(n = 8); reset(targets: Vector3[]): void; update(targets: Vector3[], velocity: Vector3, up: Vector3, dt: number, lift?: number[]): void }` — `swing[i]` 0 = basılı, (0,1] = adım fazı. Bir grup, bacaklarından biri hedefinden `trigger`'dan uzaksa ve öbür grup tamamen basılıysa adım atar; adım `stepTime` sürer, ayak kalkış noktasından `target + velocity × stepTime × lead`'e `up × lift × sin(πp)` yayıyla gider. Herhangi bir ayak hedefinden `snap`'ten uzaksa hepsi `reset`. `lift[i] > 0` (seğirme/tehdit) o ayağı hedefin `up × lift[i] × 0.6` üstüne taşır, gruptan bağımsız.

- [ ] **Step 1: Write the failing tests**

```ts
// ik.test.ts
it('keeps bone lengths', ...)                 // |knee−hip| = l1, |foot−knee| = l2 (1e-5), several random targets
it('reaches a reachable target', ...)          // foot == target (1e-5), returns true
it('bends the knee toward the pole', ...)      // (knee−hip)·poleperp > 0
it('stretches toward an unreachable target', ...) // returns false; foot on hip→target ray at l1+l2−1e-4
it('target at the hip gives no NaN', ...)
// gait.test.ts
it('reset plants every foot on its target', ...)
it('never swings both groups at once while walking at 6 m/s', ...) // 5 s, 60 fps and alternating 1/30–1/90 dt
it('planted feet do not slide', ...)            // swing==0 on two frames → same position
it('keeps feet within 0.6 of their targets at 6 m/s', ...)
it('settles: stationary targets → no swings after 1 s', ...)
it('snaps when targets teleport 10 m', ...)     // one update → all feet at targets
it('lift raises a foot above its target regardless of group', ...) // lift[0]=1 → (feet[0]−target)·up ≈ 0.6
```

- [ ] **Step 2: Run** `npx vitest run src/weave/ik.test.ts src/weave/gait.test.ts` → FAIL (modül yok).
- [ ] **Step 3: Implement** `ik.ts` (kosinüs teoremi) ve `gait.ts`.
- [ ] **Step 4: Run** aynı komut → PASS.

---

### Task 3: Örümcek iskeleti — **Model: Opus**

**Files:**
- Create: `src/weave/spider.ts`
- Test: `src/weave/spider.test.ts`

**Interfaces:**
- Consumes: `solveTwoBone`, `Gait`, `GAIT` (Task 2).
- Produces:
  - `const LEG = { hipAngle: [35, 70, 110, 150], femur: [0.75, 0.65, 0.45, 0.6], tibia: [0.95, 0.8, 0.55, 0.75], reach: 0.75, ankleAt: 0.62, ankleBend: 0.08 }` (açı derece, ileriden; bacak 1 en uzun)
  - `const BODY = { thoraxL: 0.34, thoraxW: 0.28, thoraxH: 0.14, abdL: 0.55, abdW: 0.42, abdH: 0.36, height: 0.12, abdLag: 0.12 }`
  - `interface RigPose { rear?: number; reach?: number; lift?: number[] }` — `rear` 0..1 göğsü `up`'a doğru 50°'ye kadar kaldırır (tehdit), `reach` 0..1 ön iki bacağın hedefini ileri-yukarı uzatır (atılma), `lift` Gait'e geçer.
  - `class SpiderRig { readonly gait: Gait; readonly hips, knees, ankles, feet: Vector3[] /*8*/; readonly palps: { base: Vector3; mid: Vector3; tip: Vector3 }[] /*2*/; readonly body: { thorax: Vector3; head: Vector3; abdomen: Vector3; spinneret: Vector3; fwd: Vector3; up: Vector3; side: Vector3; abdFwd: Vector3 }; constructor(); place(pos: Vector3, fwd: Vector3, up: Vector3): void; update(pos: Vector3, fwd: Vector3, up: Vector3, dt: number, pose?: RigPose): void }`
  - Kurallar: `pos` ağ düzlemindeki nokta; göğüs `pos + up × height`. `side = up × fwd` (sol). Kalça `i`: göğüs merkezinden `thoraxW/2` yarıçapta, `fwd`'den `hipAngle[k]` açıyla (sol +, sağ −). Dinlenme hedefi: kalça + dışa yön × `reach × (femur + tibia)`, sonra düzleme indirilmiş (`− up × height`). Diz kutbu `up + dışa × 0.3`. IK hip→foot (`femur`, `tibia`); bilek diz→ayak doğrusunda `ankleAt` noktasında, kutba doğru `ankleBend × tibia` kaydırılmış. Karın yönü `abdFwd`, `fwd`'yi `abdLag` sn zaman sabitiyle izler; karın merkezi `thorax − abdFwd × (thoraxL/2 + abdL/2 + 0.03) + up × 0.06`; ağız ucu `spinneret = abdomen − abdFwd × abdL/2`. `place` gait'i dinlenme hedeflerine resetler.

- [ ] **Step 1: Write the failing tests**

```ts
it('feet land on rest targets after place()', ...)
it('preserves femur and tibia lengths while walking a circle for 300 frames', ...) // |knee−hip|=femur, |foot−knee|=tibia (1e-4) when reachable
it('knees stay above the web plane', ...)          // (knee − pos)·up > 0 for every leg every frame
it('spinneret is behind the thorax, head in front', ...)
it('abdomen lags behind a 90° turn, then catches up', ...) // right after: abdFwd·fwd < 0.9; after 1 s: > 0.99
it('rear lifts the thorax toward up and the front legs off the web', ...) // rear=1: fwd'·up > 0.5 (body.fwd), feet[0],feet[4] above plane by > 0.3
it('no NaN with dt = 0 and with dt = 0.05', ...)
```

- [ ] **Step 2: Run** `npx vitest run src/weave/spider.test.ts` → FAIL.
- [ ] **Step 3: Implement** `src/weave/spider.ts`.
- [ ] **Step 4: Run** → PASS.

---

### Task 4: Katman iskeleti — ipler, örümcek, döngü, WIDE kamera — **Model: Opus**

**Files:**
- Create: `src/render/layers/weave.ts`, `src/render/layers/weaveShaders.ts`
- Test: `src/render/layers/weave.test.ts`

**Interfaces:**
- Consumes: `buildWeb`, `spiderAt`, `Web`, `WEB` (Task 1); `SpiderRig`, `BODY`, `LEG` (Task 3).
- Produces:
  - `const WEAVE_CAMS = ['WIDE', 'MACRO', 'EYES', 'BEHIND', 'ORBIT'] as const; type WeaveCam`
  - `const WEAVE = { travel: 7, lay: 5, holdBeats: 8, decayBeats: 4, ghosts: 3, threadCap: 4096, dewCap: 6144, width: 0.012, minPx: 2, fogNear: 10, fogFar: 45 }`
  - `class Weave { readonly scene: THREE.Scene; readonly camera: THREE.PerspectiveCamera; readonly screen: { spider: Vector3; hub: Vector3 }; cam: WeaveCam; phase: 'build' | 'hold' | 'decay'; silk: number; progress: number; webSeed: number; constructor(seed = 13); setSize(w: number, h: number): void /*çizim buffer'ı px, ipin en az genişliği için*/; update(a: AudioFeatures, dt: number, aspect: number, fg: Color, accent: Color, accent2: Color, opacity: number): void; nextCam(snap: boolean, force?: WeaveCam): void; dispose(): void }` — `screen` CHASE ile aynı biçim (0..1, y yukarı, arkadaysa `z = 2`). Task 4'te yalnızca `WIDE` uygulanır; `nextCam` öbür açıları kabul eder ama WIDE gibi davranır (Task 6 doldurur).
  - Korunan iç alanlar (Task 6–8 kullanır): `rig: SpiderRig`, `web: Web`, `work: number`, `time: number`, `webMatrix: Matrix4` (yerel → dünya), `normal: Vector3` (ağ normali, kameraya bakan yüz), `pose: RigPose`, `plucks: { pos: Vector3; t0: number; amp: number }[]` (halka, 4), `pluck(pos: Vector3, amp: number): void`, `camPos`, `camTgt: Vector3`.

İp çizimi:
- `THREE.InstancedBufferGeometry` (2 üçgenli şerit, `position.x` boyunca 0..1, `position.y` enine −1..1) + `THREE.Mesh`, `instanceCount` = dolu instance. Instance attribute'ları: `aA: vec3`, `aB: vec3` (dünya), `aW: vec4 = (w0, w1, slot, kind)`, `aR: float` (0..1 rastgele). `kind`: 0 anchor, 1 frame, 2 radius, 3 hub, 4 spiral, 5 dragline.
- Slot: 0 etkin ağ, 1 düşen ağ, 2..4 hayalet ağ (Task 7 doldurur; Task 4'te boş). Instance 0 her zaman dragline: her kare yalnızca o instance'ın `aA` (ağ ucu) / `aB` (spinneret) değerleri `addUpdateRange` ile yüklenir.
- Uniform dizileri: `uWork[5]`, `uAlpha[5]`, `uFall[5]` (düşüş başından beri sn, 0 = düşmüyor), `uNormal[5]`, `uPluck[4]` (vec4: xyz, t0), `uPluckAmp[4]`; ayrıca `uTime, uFg, uAccent, uAccent2, uOpacity, uFogNear, uFogFar, uRes (vec2 px)`.
- Vertex: `frac = w1 > w0 ? clamp((uWork[slot] − w0)/(w1 − w0)) : step(w0, uWork[slot])`; şerit A'dan `mix(A, B, frac)`'a; titreşim, slot normali boyunca: her pluck için `age = uTime − t0`, `d = |p − pluck.xyz|`, `env = exp(−(d − 5·age)² / 0.5) · exp(−1.4·age)`, `disp += amp · env · sin(9·d)`. Düşüş: `tf = max(0, uFall[slot] − aR · 0.6 · decaySec)`, `p.y −= 4.9 · tf²`. Genişlik dünyada `width`, ekranda en az `minPx` (1,25 px alt-piksel kesik çizgi üretti, 2 px) (uç noktaları clip'e izdüşürüp ekran-dik yönde genişlet); `minPx`'ten ince kalan çizginin alfası oranla düşer.
- Fragment: profil `exp(−y²·4)`; tür parlaklığı anchor 0.5, frame 0.8, radius 0.7, hub 0.6, spiral 1.0, dragline 0.9; yanardönerlik `w = 0.5 + 0.5·cos(phase + vec3(0, 2.09, 4.19))`, `phase = 6·(1 − |dot(viewDir, uNormal[slot])|) + 3·along + 0.4·uTime`, renk `normalize(w)·(fg, accent, accent2)` ağırlıklı ve `fg` ile `0.35` oranında karışık; taze uç (uca 0.15 m kala) `accent` ile parlar; pluck `env·amp·12·accent` ekler; sis `1 − smoothstep(fogNear, fogFar, derinlik)`; `AdditiveBlending`, `depthWrite: false`, `depthTest: true`.

Örümcek çizimi (`CHITIN` shader ortak, instance attribute `aPart`: 0 göğüs, 1 karın, 2 bacak, 3 eklem, 4 keliser/palp):
- Gövde: `InstancedMesh(SphereGeometry(1, 48, 32))`, göğüs + karın (+ göğüste küçük kafa tümseği) elipsoid ölçekleriyle (`BODY`).
- Bacak: `InstancedMesh(CylinderGeometry(0.6, 1, 1, 8, 1))`, tabanı orijinde +y boyunca; 8 × 3 parça (uyluk, kaval, tarsus) + 2 palp × 2 + 2 keliser = 30. Kalınlık uylukta 0.045'ten tarsusta 0.02'ye.
- Eklem: `InstancedMesh(SphereGeometry(1, 12, 8))`, diz + bilek ×8 + palp ekleri.
- Göz: `InstancedMesh(SphereGeometry(1, 16, 12))`, 8 göz (2 büyük ön orta `r = 0.035`, 6 küçük `r = 0.02`, kafanın önünde iki sıra), `EYE` shader: siyah cam + parlak nokta + `accent × (0.6 + bass)`, üst sınır 1.6.
- Kitin: taban `fg × 0.04`; fresnel kenar `pow(1 − n·v, 3) × fg × 0.9`; sabit anahtar ışık `(0.4, 0.8, 0.6)` Blinn-Phong üssü 60; karın sırtında (nesne-yerel `u` boyunca, `|v|` simetrik) chevron + benek deseni `accent × 0.6 × (0.6 + 0.8·bass)`, `uTime × 0.05` ile yavaşça kayar; bacak parçalarının uca yakın %15'inde `accent2 × 0.25` halka.

Döngü ve hareket:
- Yapıcı: `web = buildWeb(seed)`, `work = web.stage.spiral` (ilk ağ sarmal başından), etkin ağ dünyaya `webMatrix` ile (merkez `(0, 1.5, 0)`, sapma yok), `rig.place(...)`.
- `build`: `work += hız × dt` (Global Constraints'teki hız; `spiderAt(...).lay ≥ 0` ise `lay`, değilse `travel`). `work ≥ total` → `hold`; örümcek göbekte, `dir = (0, −1, 0)` yerel (baş aşağı).
- `hold`: `holdBeats × 60/bpm` sn sonra → yeni ağ: eski ağın instance'ları slot 1'e (buffer bir kez yeniden yazılır), `uFall[1]` sayar, `webSeed++`, yeni `webMatrix` (merkez x `±4`, y `0.5..2.5`, z `±3`; yaw `±0.6`, tilt `±0.25` rad), `work = 0`, örümcek yeni yolun başına `place`, `nextCam(true, 'WIDE')` (kesme ışınlanmayı gizler), `phase = 'decay'`.
- `decay`: `decayBeats × 60/bpm` sn sonra slot 1 boşaltılır (buffer yeniden yazılır), `phase = 'build'`. Decay sırasında örümcek yeni ağı örmeye devam eder.
- Kick: `a.kickHit` → `pluck(örümcek konumu, 0.05 + 0.05·kick)`.
- WIDE kamera: hedef göbek; konum `hub + normal × d`, `d = rOuter / tan(fov/2) / min(1, aspect) × 1.15`, normal ekseni çevresinde `0.25·sin(time·0.05)` rad salınım; fov 50.

- [ ] **Step 1: Write the failing tests** (`weave.test.ts`; `audio()` yardımcısı chase.test.ts'teki gibi, `kickHit`, `bpm` alanlarıyla)

```ts
it('first web starts at the capture spiral', ...)                 // progress ≥ web.stage.spiral / web.total − 1e-9
it('runs 240 s on uneven frames: build → hold → decay → build, new seed', ...) // level 1, kick every beat; phases seen in that order; webSeed increased; no NaN in aA/aB/instanceMatrix
it('spider stays on the web plane', ...)                          // |(thorax − hubWorld)·normal − BODY.height − billow| < 0.5
it('WIDE keeps the spider and hub in frame', ...)                 // >99% of frames, aspect 16/9
it('kick plucks the web at the spider', ...)                      // kickHit → newest pluck t0 == layer time, pos within 0.5 of spider
it('survives bpm 0 and 2 s frame spikes', ...)                    // bpm 0, dt 2 every 30 frames: work advances, no NaN
it('decay resumes on the layer clock after the scene was hidden', ...) // enter decay, stop calling update, then 1 more update with dt 1/60: uFall[1] advanced by ≤ 0.05
```

- [ ] **Step 2: Run** `npx vitest run src/render/layers/weave.test.ts` → FAIL.
- [ ] **Step 3: Implement** `weaveShaders.ts` (GLSL dizeleri: `THREAD_VERT/FRAG`, `CHITIN_VERT/FRAG`, `EYE_FRAG`, ortak `FOG`, `PLUCK`) ve `weave.ts`.
- [ ] **Step 4: Run** → PASS; `npx tsc --noEmit` temiz.

---

### Task 5: Sahneye bağlama — **Model: Sonnet**

**Files:**
- Modify: `src/state.ts` (`SceneParams`'a `chase`'in altına `weave: number` + tek satır yorum)
- Modify: `src/director/scenes.ts` (`BASE.weave = 0`; SCENES sonuna 10. sahne)
- Modify: `src/director/director.ts:10` (`LAYER_PARAMS`'a `'weave'`)
- Modify: `src/render/engine.ts` (oluştur, güncelle, çiz, HUD hedefleri, dispose)
- Modify: `src/app.ts` (`0` tuşu, panel düğmesi etiketi)
- Modify: `src/hud/hud.ts:70`
- Modify: `index.html:117` (yardım)
- Test: `src/director/director.test.ts`

**Dikkat:** Aynı klasörde başka oturumlar da yeni sahne ekliyor. Her düzenlemeden hemen önce dosyayı yeniden oku, küçük `Edit`'ler yap, sahne indeksini sabit kodlama: `SCENES.findIndex((s) => s.id === 'weave')`.

**Interfaces:**
- Consumes: `Weave` (Task 4): `setSize(w, h)` (motorun `setSize`'ında `this.weave.setSize(w, h)`), `update(a, dt, aspect, fg, accent, accent2, opacity)`, `scene`, `camera`, `screen.spider/hub`, `silk`, `progress`, `phase`, `cam`, `dispose()`.
- Sahne tanımı (aynen):

```ts
{
  // own camera and world; feedback rotation smears the silk into a slow spiral
  id: 'weave', name: 'WEAVE', energy: ['low', 'mid', 'high'],
  params: { weave: 1, particles: 0, feedback: 0.7, fbZoom: 0.05, fbRotate: 0.08, fbWarp: 0.15, bloom: 1.2, shake: 0 },
  vary: (p, r) => { p.fbRotate *= sign(r); },
},
```

- Motor: `private weave = new Weave()`; `if (sp.weave > 0.01) this.weave.update(a, fs.dt, this.w / this.h, this.fg, this.accent, this.accent2, sp.weave)`; çizim CHASE bloğunun hemen ardından aynı kalıpla (`r.clearDepth(); r.render(this.weave.scene, this.weave.camera)`); hedefler `sp.weave > 0.05` iken CHASE'teki `lock` ile: örümcek `id 0`, `['ARANEUS', `SILK ${w.silk.toFixed(0)}M  CAM ${w.cam}`]`; göbek `id 1`, `['WEB', `${Math.round(w.progress * 100)}%  ${w.phase.toUpperCase()}`]`; parçacık hedefleri koşulu `sp.chase <= 0.05 && sp.weave <= 0.05`.
- `app.ts`: `k >= '1' && k <= '9'` satırının yanına `else if (k === '0') d.select(9, this.lastT, bpm)` (10. sahne hangisiyse; başka oturum zaten eklediyse dokunma); panel düğmesi `<kbd>${(i + 1) % 10}</kbd>` (yalnızca ilk 10 düğmede kbd).
- `hud.ts:70`: `fs.scene.chase < 0.5 && fs.scene.weave < 0.5`.
- `index.html:117`: `<dt>1–9, 0</dt><dd>Sahne seç</dd>`.

- [ ] **Step 1: Write the failing test** (director.test.ts)

```ts
it('WEAVE is a scene and select() brings it in with a living transition', () => {
  const d = new Director();
  d.select(SCENES.findIndex((s) => s.id === 'weave'), 0, 120);
  expect(d.current.id).toBe('weave');
  d.update(1 / 60, 1 / 60, audio('calm'), false);
  expect(d.living).not.toBeNull();
  expect(d.params.weave).toBe(1); // layer params jump at a living transition
  expect(d.params.particles).toBe(0);
});
```

- [ ] **Step 2: Run** `npx vitest run src/director/director.test.ts` → FAIL.
- [ ] **Step 3: Implement** yukarıdaki değişiklikler.
- [ ] **Step 4: Run** `npx vitest run && npx tsc --noEmit` → hepsi PASS, tip hatası yok.

---

### Task 6: Kamera açıları — **Model: Sonnet**

**Files:**
- Modify: `src/render/layers/weave.ts` (kamera bölümü, `nextCam`)
- Test: `src/render/layers/weave.test.ts`

**Interfaces:**
- Consumes: Task 4 iç alanları (`rig.body`, `normal`, `webMatrix`, `camPos`, `camTgt`, `time`).
- Açılar (`b = rig.body`):
  - `WIDE`: Task 4'teki.
  - `MACRO`: örümcekten 1.6 m, ağ düzleminden 35° yükseklikte, `b.side` yönünde kaymış; hedef göğüs; fov 40; el kamerası sürüklenmesi `±0.03` (iki sin).
  - `EYES`: `b.head + b.fwd × 1.1 + b.up × 0.35`, hedef kafa; fov 45.
  - `BEHIND`: `b.thorax − b.fwd × 1.4 + b.up × 0.9`, hedef `b.thorax + b.fwd × 1.5`; fov 60.
  - `ORBIT`: örümcek çevresinde `b.up` ekseninde 3 m yarıçap, açı `time × 0.35`, `b.up` boyunca 1.2 m; kamera `up` vektörü `time × 0.3` ile yatar (roll); fov 55.
- Değişim: `a.dropHit` → `nextCam(true, 'EYES')`; aksi halde `a.barHit && a.barIndex % 2 === 0 && camT > 2` ya da `camT > 12` → `nextCam(r() < 0.6)`. Kayma: CHASE'teki gibi önce örümcekle birlikte taşı, sonra `camT < 1.2` iken `clamp(dt·3)`, sonra `clamp(dt·7)` ile yumuşat. `fov` `lerp(fov, hedef + a.drop × 10, clamp(dt·4))`.

- [ ] **Step 1: Write the failing tests**

```ts
for (const cam of WEAVE_CAMS) it(`${cam} keeps the spider in frame`, ...)   // >97% of frames over 60 s, chase.test.ts framed() kalıbı
it('EYES looks the spider in the face', ...)        // dot(b.fwd, normalize(camPos − b.head)) > 0.5 in >95% of frames
it('WIDE frames hub and spider at 9:16', ...)       // aspect 9/16: both >97%
it('drop hit cuts to EYES', ...)
it('changes angle every 2 bars', ...)               // barHit with barIndex 0,2,4… over 16 bars → ≥ 5 distinct changes
```

- [ ] **Step 2: Run** → FAIL. - [ ] **Step 3: Implement.** - [ ] **Step 4: Run** `npx vitest run && npx tsc --noEmit` → PASS.

---

### Task 7: Ayrıntılar — çiy, kıllar, sporlar, hayalet ağlar — **Model: Sonnet**

**Files:**
- Modify: `src/render/layers/weave.ts`, `src/render/layers/weaveShaders.ts`
- Test: `src/render/layers/weave.test.ts`

**Interfaces:**
- Consumes: Task 4 ip buffer'ı ve slot uniform'ları, `PLUCK` GLSL parçası (çiy aynı titreşimi ve düşüşü kullanır).
- Produces: `dewCount: number`, `ghostCount: number` (test için okunur alan).
- Çiy: slot 0..4'teki her spiral ipe 3 damla, ip boyunca `aR`'dan türeyen konumlarda; instance attribute'ları ip ile aynı (`aA`, `aB`, `aW`) + `aT` (ip üzerindeki 0..1); damla `frac ≥ aT` olunca görünür. Kamera yüzlü sprite, dünyada çap `0.025..0.05`; radyal gradyan + kenar halkası + merkezden kayık küçük `accent` noktası (gözlerin yansıması); tiz ile parıltı `uHigh`. `dewCap` aşılmaz.
- Kıllar: ince kutu `InstancedMesh`, 8 bacak × 3 parça × 12 + karın 120; her kare iskeletten yerleştirilir, parçaya dışa doğru rastgele (sabit seed) açı, boy 0.04..0.07, renk `fg × 0.35`.
- Sporlar: 600 nokta, ağ merkezli 30 m kutuda, `sin` tabanlı yavaş sürüklenme, boyut uzaklıkla azalır, renk `fg × 0.25`, sisli.
- Hayalet ağlar: `buildWeb(seed + 100 + i)`, `i < ghosts`, tamamen örülmüş (`uWork = total`), slot `2 + i`, `uAlpha = 0.35`; konum `z ∈ [−28, −14]`, `x ∈ [−12, 12]`, yaw `±1.2` rad; durağan (sallanma yok: kamera hareketi paralaksı zaten verir).

- [ ] **Step 1: Write the failing tests**

```ts
it('three ghost webs, dim and fully built', ...)          // ghostCount == 3; uAlpha[2..4] ≤ 0.4; uWork[2+i] ≥ ghost total
it('3 dew drops per spiral thread, within the cap', ...)  // dewCount == 3 × spiral threads in slots 0..4; ≤ WEAVE.dewCap
it('setae follow the legs', ...)                          // every hair's root within 0.06 of its leg segment line
it('details keep buffers NaN-free over 60 s', ...)
```

- [ ] **Step 2: Run** → FAIL. - [ ] **Step 3: Implement.** - [ ] **Step 4: Run** `npx vitest run && npx tsc --noEmit` → PASS.

---

### Task 8: Müzikle korku davranışları — **Model: Sonnet**

**Files:**
- Modify: `src/render/layers/weave.ts`
- Test: `src/render/layers/weave.test.ts`

**Interfaces:**
- Consumes: `RigPose` (Task 3), kamera hedefi (Task 6), `Gait.update(..., lift)`.
- Produces: `lunge: number` (0..1, test okur).
- Build-up: tüm açıların örümceğe uzaklığı `× lerp(1, 0.55, a.buildup)` (WIDE hariç: WIDE `× lerp(1, 0.75, buildup)`); seğirme olasılığı her barda `0.35 + 0.5·buildup`: rastgele bir bacağa 0.15 sn `lift = 1`.
- Breakdown: hız 0 (Global Constraints), `pose.rear` 0→1 (`τ = 0.4 sn`), ön iki bacak `lift = 1`; çıkınca 0'a döner.
- Drop (`a.dropHit`, faz ne olursa olsun): `lunge = 1`; göğüs kameraya doğru normal boyunca `2 × lunge` öne, `pose.reach = lunge`; `lunge` 0.25 sn'de tepeye çıkar (zaten 1), sonra 1.5 sn'de `0`'a iner (`smoothstep`). Kamera EYES'a kesilir (Task 6). Ağ ve faz değişmez.
- Hız: `drop` durumunda `× 1.5` (Global Constraints) burada uygulanır.

- [ ] **Step 1: Write the failing tests**

```ts
it('build-up pulls the camera in', ...)            // mean |camPos − thorax| with buildup 1 < 0.8 × with buildup 0 (MACRO held)
it('breakdown freezes the weaving and rears up', ...) // work unchanged over 3 s; after 2 s rig.body.fwd·normal > 0.5
it('drop lunges at the lens, then settles', ...)   // 0.3 s after dropHit: |cam − thorax| ≤ 0.6 × before; 3 s later within 10% of before
it('lunge works during hold and decay', ...)       // force phase hold, then decay: lunge > 0.9 right after dropHit, phase and webSeed unchanged
it('weaves faster in a drop than in calm', ...)    // work gained over 5 s: drop > 1.3 × calm
it('legs twitch during a build-up', ...)           // 16 bars, buildup 1: some gait lift > 0 at least once
```

- [ ] **Step 2: Run** → FAIL. - [ ] **Step 3: Implement.** - [ ] **Step 4: Run** `npx vitest run && npx tsc --noEmit` → PASS.

---

### Son doğrulama — **Model: Opus**

- [ ] `npx vitest run` ve `npx tsc --noEmit` temiz.
- [ ] Tarayıcı önizlemesi (`.claude/launch.json` ile dev server): Demo ritim → `0` tuşu; konsolda hata yok; ekran görüntüsü: WIDE (ağ + örümcek), EYES, drop atılması.
- [ ] FPS: `performance.now()` ile 300 kare ortalaması ≥ 55 (önizleme penceresinde).
- [ ] Tüm dalın gözden geçirilmesi (Global Constraints ve Review Focus'a karşı).
