# SUCTION modu — tasarım

Durum: plan yazıldı · kullanıcı istedi, ayrıntı kararları benim · Tarih: 2026-12-15

## İstek

"Estetik, sanatsal; fareleri elektrikli kablosuz süpürgeyle çeken bir kedi. Korkutucu, trippy olmalı. 3D, yüksek kaliteli, gerçekçi, efektli."

## Kararlarım

| Soru | Karar | Neden |
|---|---|---|
| Ne tür sahne? | Otomatik oynayan 10. sahne `SUCTION` (`0` tuşu); yönetmen orta/yüksek enerjide kendisi de seçer | CHASE ile aynı model: seyirci izler |
| Nasıl çizilir? | Tam ekran **SDF raymarch** shader'ı (kendi render target'ında, ölçek 0,4–0,6), sonra sceneRT'ye kopya | Dış model/doku yok; SDF + smooth-min organik, pürüzsüz şekil verir, kutu/primitif görünümünden kaçar. Yumuşak gölge, AO, yansıma tek shader'da |
| Kedi? | Arka ayakları üstünde dik duran, ~1,9 m boyunda, ince uzun bir kedi. Kısa tüy (fbm yüzey + anizotropik parlama + rim ışık), kulaklarda arkadan ışık geçişi, gözler vurgu renginde parlayan tapetum | Tekinsiz ölçek = korku; orijinal tasarım, hiçbir karakteri taklit etmez |
| Süpürge? | Dikey şarjlı süpürge: tutamak + motor + şeffaf siklon hazne (içinde dönen fareler) + metal boru + yer başlığı + LED halkası | "Elektrikli kablosuz süpürge" |
| Fareler? | 12 fare; durumlar: kaçış → emilme (uzayarak, spiralle başlığa) → hazne (dönerek) → duvar deliğinden yeniden doğma | Sürekli döngü, sonsuz akar |
| Mekân? | Karanlık oda 9,6 × 9,6 m, tavan 3,2 m; parlak ıslak zemin (tek sekmeli yansıma), sallanan tek çıplak ampul, hacimsel sis konisi, duvar dibinde 4 fare deliği | Korku ışığı: tek kaynak, uzun gölgeler |
| Trippy? | Build-up'ta duvarlar nefes alır, uzay hafifçe bükülür; drop'ta 2 bar boyunca 6 dilimli kaleydoskop, emme yarıçapı ×3, toplu emilim; mevcut feedback/bloom post zinciri iz bırakır | Müziğe bağlı halüsinasyon |
| Kamera? | 4 açı: LOW (fare gözü, yerden kediye bakar), ORBIT, NOZZLE (emilen farenin bakışı: başlıktan kedinin yüzüne), TOP; her 2 barda değişir, drop'ta LOW'a sert kesme | Korku POV'u + çeşitlilik |
| Müzik bağı? | bas+level → emme gücü; kick → motor darbesi, LED; high/hat → ampul titremesi; buildup → duvar nefesi, sis yoğunluğu; drop → kaleydoskop + toplu emme | Audio-reactive |
| Işık güvenliği | `modes.safe` açıkken titreme genliği ≤ 0,3, tam karartma yok | Mevcut fotosensitif koruma |

## Hedef dışı

- Kullanıcı kontrolü, skor.
- Dış 3D model, doku, yeni bağımlılık.
- Kan, şiddet: korku atmosferden gelir (ışık, ölçek, POV), vahşetten değil.

## Parçalar

- `src/vacuum/choreo.ts`: saf mantık (kedi yolu, süpürge pozu, fare durum makinesi). Birim testli.
- `src/vacuum/shaders/*.ts`: GLSL parçaları (ortak SDF, oda, kedi, fare, süpürge, efekt, march).
- `src/render/layers/vacuum.ts`: katman: uniform'lar, kamera yönetmeni, kendi RT'si.
- Bağlantı: `state.ts`, `director/scenes.ts`, `director/director.ts`, `render/engine.ts`, `app.ts`, `hud/hud.ts`.
