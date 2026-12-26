# ABYSS modu — tasarım

Durum: plan yazıldı · kullanıcı istedi, ayrıntı kararları benim · Tarih: 2026-12-15

## İstek

"Estetik, sanatsal; suyun altında bir dalgıç ilerlemeye çalışıyor ama loop şeklinde ilerliyor; karşısına balıklar, mercanlar çıkıyor. Korkutucu, trippy olmalı. 3D, yüksek kaliteli, gerçekçi, efektli."

## Kararlarım

| Soru | Karar | Neden |
|---|---|---|
| Ne tür sahne? | Otomatik oynayan sahne `ABYSS` (`-` tuşu, sahne sırasından bağımsız: `SCENES.findIndex(id === 'abyss')`); yönetmen düşük/orta enerjide seçer | CHASE/SUCTION modeli; korku sakin bölümlere oturur. `0` SUCTION'a ayrıldı |
| Nasıl çizilir? | three.js raster sahne (CHASE gibi), kendi MSAA render target'ı, sonra su efekti pass'i ile sceneRT'ye | Yüzlerce instanced balık ve mercan raymarch'ta pahalı; raster derinliği doğal verir. Dış model/doku yok: tüm geometri prosedürel |
| Loop? | Dünya z ekseninde **L = 40 m** periyotla tekrar eder: kanyon ekseni, zemin, mercan, yosun, kaya hep `z mod L`. Dalgıç ileri yüzer ama akıntı onu geri iter; net ilerleme yavaş, bazen geri kayar. Her `L` geçişi `lap++` | "İlerlemeye çalışıyor ama loop": aynı kemer, aynı mercan tekrar gelir, ama her turda biraz bozulmuş |
| Turdan tura bozulma | `weird = min(1, lap / 6)`: mercan renkleri kayar, kanyon duvarları nefes alır, balık sürüleri yoğunlaşır, su daha bulanık | Trippy, yavaş tırmanan tekinsizlik |
| Hayalet | Dalgıcın birebir kopyası `L` metre önde yüzer (aynı poz). Sakinde sis onu gizler; drop'ta su 1,5 sn berraklaşır, fener uzar: seyirci dalgıcın kendi sırtını önde görür | Loop'un görsel kanıtı; korku anı |
| Dalgıç? | Prosedürel: neopren gövde, sırt tüpü, BCD, maske camı (fener yansıması), regülatör, yüzgeçler (bükülen vertex shader), flutter kick 1,1 Hz × çaba; kafada fener | Gerçekçi siluet; bulanık suda ayrıntı az görünür, siluet ve ışık önemli |
| Su gerçekçiliği | Kanal başına sönüm `σ = (0,42, 0,085, 0,06) × yoğunluk` (kırmızı önce ölür), tek ışık kaynağı kafa feneri (koni 24°, ters kare), zayıf yüzey kostikleri, hacimsel fener konisi, deniz karı (3000 nokta), regülatörden kabarcık | Fiziksel su rengi ve karanlık; tek kaynak = korku ışığı |
| Balıklar? | 3 sürü (toplam 360 balık), kanyon boyunca dalgıca doğru gelir, onun çevresinden ayrılarak geçer (≥ 0,9 m). Gözler fenerde parlar (tapetum, vurgu renginde) | "Karşısına balıklar çıkıyor" |
| Mercanlar? | Her periyotta 90 mercan (dallı, yelpaze, beyin, tüp) + 40 yosun şeridi; dalgıcın koridorunu kapatmaz. Biyolüminesans uçlar vurgu renginde, bas ile nabız atar | "Mercanlar" |
| Korku? | Build-up'ta uzun yılan-balığı benzeri bir siluet (40 segment) fener sınırında kanyon duvarı boyunca geçer, dalgıca ≥ 3 m'den yakın olmaz; HUD onu `UNKNOWN` diye kilitler | Görülmeyen ama sezilen tehdit; vahşet yok |
| Kamera? | 5 açı: FOLLOW (arka-üst), SIDE, FACE (önden, maskeye bakar, arkası karanlık), POV (maskeden, fenerle ileri), ABOVE; her 2 barda değişir, drop'ta POV'a sert kesme (hayaleti göstermek için) | Korku POV'u + çeşitlilik |
| Müzik bağı? | bas → akıntı gücü + biyolüminesans; kick → yüzgeç vuruşu, kabarcık; high → deniz karı parlaması; buildup → bulanıklık, yılan-balığı; drop → akıntı tersine döner (ileri fırlama), berraklaşma, fener flaşı | Audio-reactive |
| Efekt pass'i | Kırılma dalgası (UV bozulma), kromatik sapma, fenerden radyal ışık huzmesi, vinyet, film grenli; mevcut feedback/bloom/glitch zinciri üstüne | Gerçekçi + trippy |
| Işık güvenliği | `modes.safe` açıkken fener flaşı genliği ≤ 0,3, berraklaşma 1,5 sn'den hızlı değil | Mevcut fotosensitif koruma |

## Hedef dışı

- Kullanıcı kontrolü, skor.
- Dış 3D model, doku, yeni bağımlılık.
- Kan, şiddet, saldırı sahnesi: korku ışıktan, sesten, tekrardan gelir.
- Belirli bir oyunun/filmin yaratığını, karakterini taklit etmek.

## Parçalar

- `src/abyss/swim.ts`: saf mantık — kanyon ekseni, zemin, yüzme/akıntı/tur.
- `src/abyss/reef.ts`: saf mantık — mercan/yosun/kaya yerleşimi (periyodik, koridor açık).
- `src/abyss/school.ts`: saf mantık — balık sürüleri, kaçınma.
- `src/abyss/eel.ts`: saf mantık — yılan-balığı yolu.
- `src/abyss/shaders.ts`: ortak GLSL (su sönümü, fener, kostik) + malzemeler.
- `src/abyss/diver.ts`, `src/abyss/meshes.ts`: geometri.
- `src/render/layers/abyss.ts`: katman, kamera yönetmeni, RT, efekt pass'i.
- Bağlantı: `state.ts`, `director/scenes.ts`, `director/director.ts`, `render/engine.ts`, `app.ts`, `hud/hud.ts`, `index.html`.
