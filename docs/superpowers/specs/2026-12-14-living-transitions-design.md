# Living Transitions — tasarım

Durum: uygulandı · kullanıcı /goal ile karar yetkisi verdi ("bana sorma, kendin cevapla") · Tarih: 2026-12-14 · Sıra: 19 özellikten 3.

## Ne ve neden

Sahne değişimi bugün bir çapraz geçiş: `blend` 4 vuruşta tüm ayarları kaydırıyor, katmanlar (arazi, osiloskop, nokta bulutu, sıvı) yalnızca solup beliriyor, iki sahne yarı saydam üst üste biniyor. Living Transition'da eski sahne yeni sahneye **dönüşür**: yeni sahne eski görüntünün içinden büyür, eski görüntü akıp erir, dönüşüm cephesi müzikle nabız atar.

## Kendime sorduklarım ve cevaplarım

| Soru | Karar | Neden |
|---|---|---|
| Köprü parçacıklarla mı, görüntüyle mi kurulur? | Görüntüyle (post-process geçiş katmanı); parçacıklar zaten iki sahnede de yaşıyor ve davranışları kayarak değişiyor | Parçacıkları eski görüntüden 3B'de doğurmak yörüngeli kamerada konumu tutturamaz; ekran uzayı her sahne çiftinde doğru çalışır |
| Eski sahne nereden gelir? | Geçişin ilk karesinde, önceki karenin son görüntüsü bir buffer'a alınır | İki sahneyi aynı anda çizmek maliyeti ikiye katlar ve motoru yeniden yazdırır |
| Eski görüntü donuk mu kalır? | Hayır: her karede curl gürültüsüyle akar (bas ile hızlanır), hafifçe söner | "Living": eski sahne erir, fotoğraf gibi durmaz |
| Yeni sahne nereden büyür? | Üç büyüme deseni, her geçişte rastgele: (a) eski görüntünün parlak yapılarından, (b) merkezden dışa, (c) rastgele yönden organik süpürme | Varyasyon istendi; maliyeti sıfır |
| Cephe nasıl görünür? | İnce vurgu renkli dikiş + eski tarafta cepheye yakın pikseller noktalara ayrışıp kayar | Dönüşüm "parçalanıp yeniden kurulma" gibi okunur, düz maske gibi değil |
| Müzikle bağ? | Kick cephenin genişliğini kabartır, bas dikişi parlatır ve erimeyi hızlandırır | Geçiş de müziğe tepki vermeli |
| Katmanlar geçişte kayar mı? | Katman opaklıkları anında yeni sahneye geçer (yeni sahne maskenin altında tam hâliyle durur); kamera ve davranış ayarları süre boyunca kayar | Maske zaten karışımı yapıyor; opaklık da kayarsa yarı saydam yığın geri gelir. Kamera kayarak sürekliliği taşır |
| Süre? | Faz değişiminde 4 vuruş, elle seçimde 2 vuruş | 4 vuruş eski `blend` ile aynı ritim; operatör için daha çevik |
| Drop? | Drop her zaman `cut` (anlık) | Drop'un vuruşu dönüşümle yumuşamamalı |
| Eski geçiş tipleri? | `blend` ve `dissolve` kalkar; faz değişiminde %75 living, %25 cut | Çapraz geçiş özelliğin karşıtı; ara sıra sert kesme yine tempo verir |
| Geçiş sürerken yeni geçiş? | Yeni geçiş, ekranda o an görünen (yarı dönüşmüş) kareyi eski görüntü olarak alır | Yarı dönüşmüş kısım bir anda kaybolmasın |
| Flaş güvenli mod? | Etkilenmez: tam ekran parlama yok, yalnızca ince dikiş | — |

## Hedef dışı

- Parçacıkların eski görüntüden 3B'de doğması.
- Sahne çiftine özel el yapımı geçişler.

## Dokunulacak yerler

- `src/director/director.ts`: `Transition = 'cut' | 'living'`, geçiş durumu (`living` ilerleme, başlangıç bayrağı, seed).
- `src/state.ts`, `src/app.ts`: FrameState'e `living`.
- `src/render/post.ts`: MELT (eski görüntüyü akıtma) ve LIVING (birleştirme) geçişleri; comp'tan sonra, history ve glitch'ten önce.

## Doğrulama

- Birim: ilerleme 0→1 süre içinde, başlangıç bayrağı tek kare, drop geçişi keser, opaklıklar anında / kamera kayarak.
- Önizleme: üç büyüme deseninde ara kareler; FPS düşüşü yok.
