# WEAVE modu — tasarım

Durum: plan yazıldı · kararlar benim (kullanıcı yalnızca yönü verdi) · Tarih: 2026-12-15

## İstek

"Estetik, sanatsal, ağ ören bir örümcek; korkutucu ve trippy olmalı, 3D olmalı, yüksek kaliteli olmalı."

## Kararlarım

| Soru | Karar | Neden |
|---|---|---|
| Sahne mi, oyun mu? | 10. sahne `WEAVE`, `0` tuşu; yönetmen her enerjide seçebilir | CHASE gibi kendi kendine akan bir sahne |
| Ağ nasıl kurulur? | Gerçek bir bahçe örümceğinin sırası: dayanak ipleri (hazır), çerçeve çokgeni, karşılıklı sırayla ışınlar, göbek sarmalı, boş bölge, dıştan içe yakalama sarmalı | Ağın kurulduğunu izlemek sahnenin kendisi; doğru sıra onu inandırıcı yapar |
| Örümcek? | Prosedürel 3D: göğüs + karın elipsoidi, 8 bacak (uyluk, kaval, tarsus), kafaya yakın 8 göz, palp ve keliser; bacaklar iki kemikli IK ve dört bacaklık çapraz yürüyüşle (tetrapod) ağın üstüne basar; karın dönüşlerde gecikir | Kaliteyi model ayrıntısı değil hareket taşır |
| Görünüm? | Kitin: koyu gövde, fresnel kenar ışığı, parlak nokta; karının sırtında bas ile nefes alan simetrik desen; gözler vurgu renginde parlar; bacaklarda ince kıllar | Siyah zeminde okunur, mevcut monokrom + vurgu dilinde kalır |
| İpek? | Ekrana bakan ince şeritler, en az 1,25 px; ince film yanardönerliği paletin üç renginden üretilir; taze ipeğin ucu parlar; sarmalda çiy damlaları örümceğin gözlerini (vurgu noktası) yansıtır | "Trippy" ama paletten kopmayan |
| 3D derinlik? | Ağ hafifçe kamera yönüne şişer; dayanak ipleri sise uzanır; arkada 3 soluk eski ağ; havada süzülen spor parçacıkları | Kamera dönünce paralaks |
| Korku? | Gözle göz teması (EYES açısı); build-up'ta kamera örümceğe yaklaşır, bacaklar seğirir; breakdown'da örümcek tehdit duruşuna kalkar (göğüs kalkar, ön bacaklar havada); drop'ta kameraya atılır | Korku sıçrama flaşından değil yakınlık ve duruştan gelir: flaş güvenli kalır |
| Müzik bağı? | Hız BPM ve seviye ile; kick ipte örümcekten yayılan titreşim dalgası; bas gözler ve karın deseni; tiz çiy parıltısı | Audio-reactive |
| Ağın döngüsü? | Kurulum → 8 vuruş bekleme (örümcek göbekte, baş aşağı) → yeni ağ: kamera sert keser, eski ağın ipleri 4 vuruş içinde kopup sise düşer | Sonsuz akış; kesme ışınlanmayı gizler |
| Sahneye ilk giriş | İlk ağ yakalama sarmalının başından başlar | İlk ziyaret en güzel aşamayı görsün |
| Kamera? | 5 açı: WIDE (bütün ağ), MACRO (yakın), EYES (yüz yüze), BEHIND (sırtın üstünden ileri), ORBIT (örümceğin çevresinde dönen, yatan kamera); 2 barda bir değişir (%60 kesme, %40 kayma); drop'ta EYES'a kesme | CHASE'in kanıtlanmış ritmi |

## Hedef dışı

- Kullanıcı kontrolü, oyun mekaniği.
- Mevcut bir film, oyun ya da karakterin örümceğini taklit etmek: tasarım orijinal.
- Fiziksel ip simülasyonu (yay-kütle). Titreşim shader'da analitik dalga.

## Parçalar

- `src/weave/web.ts`: saf mantık. Ağ geometrisi, kurulum yolu, örümceğin yoldaki konumu.
- `src/weave/ik.ts`, `src/weave/gait.ts`: iki kemikli IK, tetrapod yürüyüş.
- `src/weave/spider.ts`: örümcek iskeleti (eklemler) IK + yürüyüşten.
- `src/render/layers/weave.ts`, `src/render/layers/weaveShaders.ts`: katman ve shader'lar.
- Bağlantı: `state.ts`, `scenes.ts`, `director.ts`, `engine.ts`, `app.ts`, `hud.ts`, `index.html`.
