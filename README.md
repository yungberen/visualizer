# Visualizer

Müziğe tepki veren, tarayıcıda çalışan WebGL görselleştirici.

**Canlı site:** https://yungberen.github.io/visualizer/

"Demo ritim"e bas ya da mikrofon veya ses dosyası seç. `?` tüm kısayolları gösterir, `Tab` paneli gizler.

> Işığa duyarlı epilepsi uyarısı: görüntüler hızlı yanıp sönebilir. Flaş güvenli mod açık başlar.

## Bilgisayarında çalıştırma

[Node.js](https://nodejs.org) 24 gerekir.

```bash
git clone https://github.com/yungberen/visualizer.git
cd visualizer
npm install
npm run dev
```

Sonra http://localhost:5199 adresini aç.

`npm test` testleri çalıştırır, `npm run build` yayın sürümünü `dist/` içine üretir.
