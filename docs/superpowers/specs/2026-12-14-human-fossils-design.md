# Human Fossils — tasarım

Durum: onaylandı (kullanıcı /goal ile karar yetkisi verdi) · uygulandı · Tarih: 2026-12-14 · Sıra: 19 özellikten 2. (Visual Memory iptal edildi)

## Ne ve neden

Kameranın önünde hareket eden insanlar ekrana iz bırakır. İz zamanla taşlaşır, kişi gittikten sonra da kalır.
Bugünkü "zaman yankısı" yalnızca son 1–1,5 saniyeyi gösterip siliniyor; Fossil dakikalar ölçeğinde bir hafıza.
Yönetmen Fossil'i sahneye ve müziğe göre otomatik açıp kapatır.

## Hedefler

- Hareketin izi kalır, yaşlandıkça canlı renkten taşa döner.
- Kalabalıkta en çok geçilen yerler en kalın iz olur.
- Kapalıyken iz silinmez; tekrar açıldığında gece boyu biriken tabaka geri gelir.
- Müziğe bağlı: build'de titrer, drop'ta kırılıp parçacık olur.

## Karşı hedef (kullanıcının şartı)

**Karmaşık görünmemeli.** Bunu karşılayan kurallar:

1. Yalnızca **hareket** iz bırakır. Duran kişi leke bırakmaz.
2. İz dolgu olarak değil, **kabartma + ince kontur çizgisi** olarak çizilir.
3. **Kaplama sınırı:** görünen (çizgisi çizilen, kalınlık > 0,03) izli alan ekranın %30'unu geçerse en eski izler hızla aşınır. Aşınma tek hücrelerde değil, ~12 hücrelik yamalar hâlinde olur.
4. Fossil katmanı parçacıkların **altında** çizilir; ana görsel her zaman üstte kalır.
5. Katmanın toplam opaklığı en fazla 0,7.

## Hedef dışı

- Elle açma/kapama kontrolü (istenmedi; yalnızca otomatik).
- Sayfa yenilemeden sonra izlerin korunması.
- 3B uzayda iz (A yolu ekran katmanıdır).

## Seçilen yol: A — ekranda biriken iz katmanı

Değerlendirilen yollar:

- **A. İz katmanı (seçildi):** maskenin hareket eden kısmı bir katmana işlenir; kabartma + kontur olarak çizilir. Vücut izini korur, karmaşıklığı en iyi kontrol eder, en ucuzu.
- B. Yol çizgileri: tracker merkez noktasından çizgi. Temiz ama vücut şekli kaybolur, 5/sn güncellemeyle köşeli.
- C. Donan parçacıklar: görsel dile uygun ama diğer parçacıklarla karışıp kalabalık görünme riski en yüksek.

## Nasıl çalışır

### Veri (CPU)

- 256×144 hücrelik iki dizi, kamera maskesiyle aynı çözünürlük ve aynı kamera koordinatları (ayna ve ekran oranı mevcut `camUV` eşlemesiyle çözülür).
  - `thick` 0..1: iz kalınlığı.
  - `age` saniye: son birikimden bu yana geçen süre.
- Her maske güncellemesinde (~20/sn): `hareket = |maske_şimdi − maske_3_güncelleme_önce|`. Eşik 0,25 üstü hücreler birikim alır: `thick += hareket × 0,08`, `age` sıfıra çekilir.
- CPU'da tutulma nedeni: kaplama sınırı ve kırılma için GPU'dan geri okuma gerekmez; 37 bin hücre JS için önemsiz (<1 ms).
- GPU'ya küçük bir DataTexture olarak yüklenir.

### Yaşlanma zaman çizelgesi

| Yaş | Görünüm |
|---|---|
| 0–2 sn | Taze: palet vurgu rengi, parlak kenar |
| 2–30 sn | Sertleşme: renk griye kayar, taş dokusu ve kontur çizgileri belirir |
| 30 sn – 4 dk | Fosil: hareketsiz gri kabartma |
| 4 dk sonrası | Aşınma: gürültü desenli ufalanmayla `thick` azalır, iz kaybolur |

Kaplama sınırı aşılırsa aşınma yaştan bağımsız olarak en eski hücrelerden başlar.

### Çizim (GPU)

- Kamera katmanı gibi ekran-uzayı bir geçiş, sahne buffer'ına parçacıklardan **önce** çizilir.
- Kabartma: `thick` gradyanından normal, tek yönlü sert ışık.
- Kontur: `thick` eş-yükseltisi ince çizgiler (topografya gibi).
- Taş dokusu: yaşla artan ince gürültü.
- Renk: taze = vurgu rengi, eski = ön plan renginin %60'ı (%35 post kontrast eğrisinden sonra görünmüyordu).

### Yönetmen ve müzik

- `SceneParams` içine `fossil` (0..1) eklenir.
- Açık sahneler: SILHOUETTE ve POINTCLOUD. Diğer sahnelerde kamera açıkken sakin ve breakdown bölümlerinde %40 olasılıkla açılır.
- Kamera kapalıyken Fossil kapalı; birikim durur, veri korunur.
- Build: katman `buildup` oranında titrer (küçük UV sarsıntısı).
- Drop: kırılma (aşağıda), ardından drop bölümü boyunca (16 sn) kapalı kalır.

### Drop'ta kırılma

- **Benim kararım:** yalnızca **genç izler** (yaş < 30 sn) kırılır. Fosilleşmiş eski tabaka bir çatlak parlamasıyla yerinde kalır.
- Neden: drop'lar birkaç dakikada bir gelir. Her drop tüm katmanı silerse "gece boyu kalınlaşan tabaka" hiç oluşmaz. Senin onayladığın iki madde (drop'ta kırılma ve gece boyu birikim) bu şekilde birlikte çalışıyor.
- Kırılan hücrelerden parçacıklar doğar ve drop'un mevcut dışa itmesiyle dağılır. Hücreler 0,5 sn'de gürültü desenli bir süpürmeyle sıfırlanır.

## Dokunulacak yerler

- Yeni: `src/vision/fossil.ts` (CPU simülasyonu), `src/render/layers/fossilLayer.ts` (çizim).
- `src/state.ts` (`fossil` parametresi), `src/director/scenes.ts`, `src/director/director.ts` (açma/kapama kuralları).
- `src/render/engine.ts` (katmanı bağlama), `src/render/particles.ts` (kırılmada fossil hücrelerinden doğma).

## Doğrulama

- Birim testleri: yalnızca hareketin birikmesi, yaşlanma, kaplama sınırı, drop'ta yalnızca genç izlerin kırılması.
- Sahte kamerayla önizleme, ardından Chrome'da gerçek kamerayla: iz bırakma, taşlaşma, drop kırılması; FPS 60 korunmalı.

## Kurucuya kalanlar

- Kabartma ışığının yönü ve kontur aralığı gibi ince ayarlar, ekranda görülerek yapılır.
