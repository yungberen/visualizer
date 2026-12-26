# Human Fossils Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Hareketin izini kalıcı, taşlaşan, drop'ta kırılan bir katman olarak ekrana işlemek.

**Architecture:** CPU'da 256×144'lük bir iz alanı (`FossilField`) maskenin hareket eden kısmını biriktirir, yaşlandırır, aşındırır. Her kare RGBA float DataTexture olarak GPU'ya gider; `FossilLayer` bunu kabartma + kontur olarak sahne buffer'ına çizer. Yönetmen `fossil` parametresini sahne ve müzik durumuna göre sürer; drop'ta genç izler kırılır ve parçacıklar o hücrelerden doğar.

**Tech Stack:** TypeScript, three 0.187 (GLSL3 ShaderMaterial), vitest.

**Spec:** `docs/superpowers/specs/2026-12-14-human-fossils-design.md`

## Global Constraints

- Hareket eşiği 0,25; birikim `thick += hareket × 0,08`; karşılaştırma 3 maske güncellemesi önceki maskeyle.
- Yaş eşikleri: taze 0–2 sn, sertleşme 2–30 sn, fosil 30–240 sn, 240 sn sonrası aşınma.
- Kaplama sınırı: `thick > 0,03` (görünen) hücreler toplamın %30'u. (İlk sürüm 0,15 idi; önizlemede ince izler sınırı aşıp ekranı doldurdu.)
- Drop'ta yalnızca yaşı < 30 sn olan hücreler kırılır; kırılma 0,5 sn sürer.
- Katman opaklığı ≤ 0,7; parçacıklardan önce çizilir.
- Kamera kapalıyken birikim yok; Fossil görünmezken yaşlanma durur (gizli tabaka korunur).
- FPS 60 korunur. Commit yalnızca kullanıcı isterse.

## Review Focus

1. Kamera değişince maske boyutu değişir (ör. 4:3 kamera → 192×144): alan hatasız yeniden boyutlanmalı.
2. Kamera kapalı/açık geçişi: gizli tabaka silinmemeli, yaşlanmamalı.
3. Drop Fossil görünmezken gelirse: hiçbir şey kırılmamalı.
4. Hiç kimse yokken maske boş: alan değişmemeli, çizim siyah kalmalı.
5. Kalabalık sürekli hareket: kaplama %30 civarında dengelenmeli, ekran dolmamalı.

---

### Task 1: FossilField (CPU simülasyonu)

**Files:**
- Create: `src/vision/fossil.ts`
- Test: `src/vision/fossil.test.ts`

**Interfaces:**
- Produces:
  - `class FossilField { constructor(w: number, h: number); readonly w; readonly h; readonly thick: Float32Array; readonly age: Float32Array; readonly breaking: Uint8Array; coverage: number; shatterProgress: number /* -1 = yok, 0..1 */; deposit(mask: Float32Array, w: number, h: number): void; step(dt: number): void; shatter(): number /* kırılacak hücre sayısı */; packRGBA(out: Float32Array): void /* R=thick, G=min(age/240,1), B=breaking, A=0 */ }`
  - `export const FOSSIL = { motion: 0.25, gain: 0.08, lag: 3, fresh: 2, harden: 30, erode: 240, cap: 0.3, capThick: 0.15, shatterDur: 0.5 }`

- [ ] **Step 1: Testleri yaz** (`describe('FossilField')`)
  - `static mask deposits nothing`: aynı dolu maske 10 kez `deposit` → tüm `thick` 0.
  - `moving mask deposits along the motion`: 10×10'luk blok her `deposit`'te 2 hücre sağa kayar (8 kez) → süpürülen sütunlarda `thick > 0`, bloğun hiç geçmediği köşede 0.
  - `ages deposited cells only while stepped`: birikimden sonra `step(10)` → birikmiş hücrede `age ≈ 10` (±0,01).
  - `erodes fossils after 240 s`: birikim, sonra 300 sn boyunca `step(0.1)` → tüm `thick` 0.
  - `coverage cap keeps the frame clear`: alanın tamamına birikim yap (coverage > 0,3), 20 sn `step(0.1)` → `coverage ≤ 0.32`.
  - `cap erodes oldest first`: sol yarı yaş 200, sağ yarı yaş 1, ikisi de kalın, coverage > 0,3; 3 sn step → sol yarı ortalama `thick` sağdan düşük.
  - `shatter breaks only young cells`: A hücresi yaş 100, B hücresi yaş 5 → `shatter()` 1 döner; `step(0.6)` → A `thick` değişmez, B 0, `shatterProgress` -1.
  - `resizes when mask size changes`: 256×144 alana 192×144 maske ile `deposit` → hata yok, `w === 192`.
- [ ] **Step 2:** `npx vitest run src/vision/fossil.test.ts` → FAIL (modül yok).
- [ ] **Step 3:** `src/vision/fossil.ts` uygula.
  - Maske geçmişi: son `lag+1` maskenin halka tamponu; `hareket = |mask − mask[lag önce]|`, eşik altı yok sayılır, `thick = min(1, thick + hareket × gain)`, `age = 0`.
  - `step`: `age += dt`; `age > erode` ise `thick -= dt × 0.05 × (0.5 + hash(i))`; coverage hesaplanır; `coverage > cap` ise `thick -= dt × (0.4 + fazla × 4) × (age / maxAge)`; kırılma sürüyorsa `breaking` hücrelerinde `hash(i) < progress` olanlar sıfırlanır, `progress ≥ 1` → `breaking` temizlenir, `shatterProgress = -1`.
- [ ] **Step 4:** `npx vitest run` → tümü PASS.

### Task 2: FossilLayer (çizim) ve motor bağlantısı

**Files:**
- Create: `src/render/layers/fossilLayer.ts`
- Modify: `src/state.ts` (`SceneParams.fossil: number`), `src/director/scenes.ts` (`BASE.fossil = 0`), `src/render/engine.ts`

**Interfaces:**
- Consumes: `FossilField` (Task 1).
- Produces: `class FossilLayer { readonly pass: Pass; get u(); upload(field: FossilField): void; dispose(): void }`; uniforms `tFossil, uCamMap, uOpacity, uTime, uBuild, uCrack, uFg, uAccent`.

- [ ] **Step 1:** `FossilLayer` uygula. Shader: `camUV(vUv, true)` ile örnekle; `thick` gradyanından normal + tek yönlü sert ışık; `fract(thick × 7)` eş-yükseltisinden ince kontur; yaşla artan taş gürültüsü; renk `mix(uAccent, uFg × 0.35, smoothstep(fresh, harden, yaş))`; `breaking` hücreleri vurgu rengiyle parlar; yaşlı hücreler `uCrack` ile kısa beyaz çatlak parlaması; build titremesi `uBuild × 0.004` UV kayması; çıktı `× min(uOpacity, 0.7)`, additive.
- [ ] **Step 2:** Engine:
  - `field = new FossilField(256, 144)`, `fossilLayer = new FossilLayer()`.
  - `updateMask`: yeni maske ve `sp.fossil > 0.01` → `field.deposit(mask, w, h)`.
  - `render`: `sp.fossil > 0.01` → `field.step(dt)`, `fossilLayer.upload(field)`, sahne buffer'ına kamera katmanından sonra, parçacıklardan önce çiz.
  - `a.dropHit && sp.fossil > 0.01` → `field.shatter()`; `uCrack` 1'den 0'a 0,4 sn'de söner.
- [ ] **Step 3:** `npx tsc --noEmit` temiz; önizlemede sahte kamerayla SILHOUETTE'te `params.fossil = 1` iken iz oluşuyor, konsolda shader hatası yok.

### Task 3: Yönetmen kuralları

**Files:**
- Modify: `src/director/scenes.ts` (SILHOUETTE ve POINTCLOUD `fossil: 1`), `src/director/director.ts`
- Test: `src/director/director.test.ts`

**Interfaces:**
- Produces: `Director.params.fossil` her kare sürülür (0..1, 0,5 sn zaman sabitiyle yumuşar).

- [ ] **Step 1: Testleri yaz** (`describe('Director fossil')`)
  - `on in silhouette with camera`: `select(2)`, kamera açık, `state: 'calm'`, 2 sn güncelle → `params.fossil > 0.9`.
  - `off without camera`: aynı, kamera kapalı → `params.fossil < 0.05`.
  - `drop keeps it 0.8 s then hides it`: `dropHit` sonrası 0,3 sn → `> 0.5`; 3 sn sonra (`state: 'drop'`) → `< 0.05`.
  - `extra fossil only in calm/breakdown with camera`: kilitli FLUX sahnesi, kamera açık, `fossilExtra` zorla 1, `state: 'build'` → hedef 0.
- [ ] **Step 2:** FAIL doğrula.
- [ ] **Step 3:** Uygula: hedef = `max(sahne.fossil, fossilExtra)`; kamera kapalı → 0; `state === 'drop'` ve dropHit'ten sonra > 0,8 sn → 0. `fossilExtra` her sahne değişiminde kamera açık ve state calm/breakdown ise `%40` olasılıkla 1. Kilitli modda sahne değişmez, `fossilExtra` korunur.
- [ ] **Step 4:** `npx vitest run` → PASS.

### Task 4: Kırılmada parçacık doğumu

**Files:**
- Modify: `src/render/particles.ts`, `src/render/engine.ts`

**Interfaces:**
- Consumes: `fossilLayer` texture (Task 2), `field.shatterProgress`.
- Produces: particle uniforms `tFossil`, `uShatter` (0..1).

- [ ] **Step 1:** `spawn()`: `uShatter > 0.0` iken 12 denemeyle `B > 0.5` olan fossil hücresi ara → oradan doğ. Pozisyon geçişinde `uShatter > 0` iken `hash(seed + floor(uTime × 10)) < 0.06` olan parçacıkların ömrünü bitir (kırılmada yeterince parçacık yeniden doğsun).
- [ ] **Step 2:** Engine `uShatter = field.shatterProgress >= 0 ? 1 - progress : 0`.
- [ ] **Step 3:** Önizleme: sahte kamera + elle `dropHit` tetikle → genç izlerden parçacık patlaması, yaşlı izler kalıyor, FPS ≥ 55.

### Task 5: Uçtan uca doğrulama

- [ ] Önizlemede sahte kamera: iz birikimi, 30 sn'de griye dönüş, kaplama sınırı, drop kırılması, sahne değişiminde açılıp kapanma.
- [ ] Chrome'da gerçek kamera (izin hâlâ geçerliyse): yürüyüp çıkınca iz kalıyor, FPS 60.
- [ ] `npx tsc --noEmit` ve `npx vitest run` temiz.
