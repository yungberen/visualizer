# CHASE modu — tasarım

Durum: uygulandı · kullanıcı /goal ile istedi, kararlar benim · Tarih: 2026-12-14

## İstek

"Kaykaylı bir çocuk kaçsın, sürekli birisi kovalasın, sağa sola dönsün, kamera açısı değişsin, karşısına engeller çıksın, bir şehrin içinde olsun."

## Kararlarım

| Soru | Karar | Neden |
|---|---|---|
| Oyun mu, sahne mi? | Otomatik oynayan bir sahne (`CHASE`, 9. sahne, `9` tuşu); yönetmen orta/yüksek enerjide kendisi de seçebilir | Visualizer kontrolsüz akar; seyirci izler |
| Görünüm? | Gece şehri: siyah binalar, ince kenar çizgileri, yanıp sönen pencereler, sokak şeritleri; çocuk vurgu renginde, kovalayan ön plan renginde, ikisi de HUD kutusuyla işaretli (`RUNNER`, `PURSUER`) | Mevcut monokrom + tek vurgu dili; orijinal tasarım, hiçbir oyunun karakter, mekân ya da görünümünü taklit etmez |
| Şehir? | Sonsuz ızgara: 40 birimlik bloklar, 3 şeritli sokaklar, bloklarda hash'ten türeyen 1–4 bina; koşucunun çevresindeki 9×9 blok tek instanced draw call | Ucuz, her yöne sonsuz |
| Rota? | Kavşaklarda %50 düz, %25 sola, %25 sağa; dönüşler 6 birim yarıçaplı yay | "Sağa sola dönsün" |
| Engeller? | Düz yollarda: alçak bariyer (üstünden ollie) ve yüksek blok (şerit değiştirerek kaçınma); kavşak ve yaylarda yok; aynı noktada tek engel | Her engel aşılabilir olmalı |
| Kovalayan? | Aynı rotada arkada koşan figür; build-up'ta mesafe kapanır, drop'ta çocuk hızlanıp açılır; kovalayan da engellerden kaçınır | Gerilim müziğe bağlanır |
| Kamera? | 5 açı: CHASE (kovalayanın arkasından, ikisi aynı karede), LOW (çocuğun arkasında yerde, geniş), FRONT (önden geriye bakan), SIDE (yandan, hep çocuğun uzak tarafından), TOP (ikisinin ortasının üstünden); her 2 barda bir değişir (%60 sert kesme, %40 hızlı kayma), drop'ta FRONT'a sert kesme; takip açıları dönüşlerde yatar, kick'te sarsılır | "Kamera açısı değişsin" |
| Müzik bağı? | Hız seviye ve BPM ile, pencereler bas ile, şerit çizgileri kick ile parlar; ollie yüksekliği kick ile | Audio-reactive |

## Hedef dışı

- Kullanıcı kontrolü, skor, oyun mekaniği.
- Gerçekçi model / doku.

## Parçalar

- `src/chase/route.ts`: saf mantık — rota (çizgi + yay parçaları), engel üretimi, kaçınma (şerit + zıplama). Birim testli.
- `src/render/layers/chase.ts`: şehir, zemin, engeller, figürler, kamera.
- `src/director/scenes.ts`, `src/state.ts`, `src/director/director.ts`: `chase` parametresi ve sahne.
- `src/render/engine.ts`, `src/hud/hud.ts`: katmanı çizme, HUD hedefleri.

## Uygulamada verdiğim kararlar

- Kameralar rotanın üstünde durur; köşede görüş hattı binaya girmesin diye CHASE ve FRONT, çocuğun bulunduğu sokakta kalacak kadar yaklaşır. Bu yüzden CHASE köşelerde kovalayanı birkaç an kadrajdan düşürür (karelerin ~%25'i).
- Kamera önce çocukla birlikte taşınır, sonra yumuşatılır: hızda geride kalma olmaz, yalnızca kesmeler, şerit değişimi ve virajlar yumuşar.
- Ollie tepe yüksekliği ~1,35 m (bariyer 0,9 m). Hız üst sınırı 24 birim/sn: kaçınma mantığı bu hıza kadar test edildi.
- Aradaki mesafe hedefi: sakin 9, build-up'ta 4'e iner, breakdown 13, drop 16.

## Testler

- `src/chase/route.test.ts`: rota sürekli ve hep sokakta, iki yöne dönüyor, engeller kavşak dışında ve aralıklı, bellek sınırlı; koşucu 14 ve 24 hızda hiçbir engele çarpmıyor.
- `src/render/layers/chase.test.ts`: 5 açının her biri çocuğu karelerin >%97'sinde kadrajda tutuyor; FRONT ve TOP kovalayanı >%90 gösteriyor; düzensiz kare süresi ve kick'le iki figür de çarpmıyor; mesafe müziği izliyor; şehir her blok geçişinde eksiksiz yeniden kuruluyor.

## v2 — görsel elden geçirme ve sese bağlı olaylar (2026-12-15)

Kullanıcı geri bildirimi: mantık iyi, görsel çok basit; daha gerçekçi, partiküllü/grainli, gerçek binaya benzeyen, ASCII efekti gibi ama farklı; sese göre zıplama, engel, yön ve kamera değişimi.

- **Sese bağlı rota** (`route.ts`): rota artık kavşakta durur (`ensure(s, false)`), karar `decide(turn)` ile verilir. Kavşak yaklaşınca beat'te karar: dönüş olasılığı `0.3 + 0.35·level (+0.15 build/drop) + 0.25·snare`. Kick'te (beat başına en çok bir) koşucunun şeridine engel çıkar, atlayış bir sonraki beat'e denk gelecek mesafeye (`spawn`); çıkmazsa küçük ollie (`hop`). Snare'de şerit değiştirme. Engel ancak kavşaktan uzak ve diğerlerinden ≥10 m ötedeyse kabul edilir.
- **Kamera**: drop'ta FRONT'a kesme; drop/sıcak build'de her bar, sakinde 2 barda bir; drop'ta snare'de ek kesme; dönüşte %35 TOP/SIDE/FRONT. Glide yalnızca yolu koşucunun içinden geçmeyen açı çiftlerinde, gerisi kesme.
- **Şehir** (`city.ts`, deterministik): cam kule (kademeli, anten, uyarı lambası), ofis (şerit pencere), tuğla apartman (pencere, denizlik, su deposu, parapet), dükkan (vitrin, tabela, çatı reklam panosu). Kaldırım, sokak lambası (20 m'de bir; ışık gölgelendiricide aynı sabitlerle hesaplanıyor), trafik ışığı, park etmiş araba (stop/far), çöp kutusu. Asfalt: grain, yama, çatlak, aşınmış şerit çizgisi, yaya geçidi, rögar, lambayı yansıtan su birikintisi. Gökyüzü: şehir ışığı ufuk, aşağıdan aydınlanan bulut.
- **Figürler** (`figures.ts`): kapsül uzuvlar. Çocuk: kapüşonlu (accent), kot, beyaz ayakkabı, sırt çantası, regular duruş (sol ayak önde, göğüs sağa), düzlükte arka ayakla itme. Kaykay: kicktail'li tahta (üst grip, alt grafik), truck, 4 teker; ollie eğimi, sıcak kalkışta kickflip ya da shove-it. Kovalayan: güvenlik görevlisi, açık renk yelek + yansıtıcı bant, şapka, fener (koşucuyu aydınlatan spot + görünür ışık konisi).
- **Partikül mozaik** (`fx.ts`): sahne kendi hedefine çizilir, sonra her hücre ışığa göre boyutlanan bir nokta olarak yeniden çizilir; derinlik/ışık kırılan hücrelerde kenar yönünde kısa çizgi, çok parlak hücrelerde dört kollu parıltı; üstüne film grain. Figürler daha temiz kalır. Hücre boyu ekran yüksekliğinin 1/140'ı; mozaik oranı drop ve build'le artar. Havada toz zerreleri (lamba ve fener altında parlar), engel çıkışında toz + kıvılcım, inişte toz, drop'ta kıvılcım.

Testler: `src/chase/city.test.ts` (binalar parsel içinde, siluet çeşitli, lamba başları gölgelendiriciyle aynı yerde, arabalar koşu şeritleri ve kavşak dışında, deterministik); `route.test.ts` müzik koşuları (4 hız/tohum, 0 çarpma); `chase.test.ts` müzik testi (kick'le >30 engel, >40 zıplama, iki yöne dönüş) ve şehir kapasite testi.
