# 🌾 TarlaMetri — Kapsamlı Uygulama Geliştirme ve Mimari Planı

> **Amaç:** TKGM Parsel Sorgu uyumlu GeoJSON/KML parsel dosyalarını içe aktarabilen, uydu haritası üzerinde tarla sınırlarını ve kullanıcının anlık konumunu (**mavi nokta**) gösteren, tarla bazlı ürün, ekim, gübreleme, ilaçlama, hasat/verim ve toprak analizi geçmişini detaylı filtrelerle takip eden **%100 ücretsiz** bir tarla yönetim uygulaması geliştirmek.

---

## 1. Araştırma Bulguları ve Fizibilite: "Tamamen Ücretsiz Yapılabilir mi?"

**Evet, bu uygulamayı geliştirme, harita gösterimi, GPS konum takibi, veri saklama ve yayınlama dahil tamamen ücretsiz (0 TL maliyetle) yapabilirsiniz.**

### 1.1. Maliyet Kalemleri ve Ücretsiz Çözüm Tablosu

| Bileşen / İhtiyaç | Ücretli Alternatifler (Kaçınılacak) | TarlaMetri Ücretsiz Çözümü | Maliyet |
| :--- | :--- | :--- | :--- |
| **Geliştirme Çatısı** | Ücretli CBS SDK'ları | React + TypeScript + Vite + Tailwind CSS | **0 TL** |
| **Harita Motoru** | Google Maps JS API (Kredi kartı zorunlu) | **MapLibre GL JS** (veya Leaflet) — Açık kaynak | **0 TL** |
| **Uydu Harita Altlığı** | Google Satellite API | **Esri World Imagery** (ArcGIS Developer Ücretsiz Katman: Ayda 2 Milyon Tile) + **OpenStreetMap** etiket katmanı | **0 TL** |
| **Tarla Sınırları (Kadastro)** | Ücretli Kurumsal API'ler | Kullanıcının **TKGM Parsel Sorgu**'dan ücretsiz indirdiği **GeoJSON / KML** dosyaları + Harita üstü çizim aracı | **0 TL** |
| **Alan & Geometri Hesabı** | Sunucu tabanlı CBS motorları | **Turf.js** (Tarayıcı içinde anlık m² ve Dekar/Dönüm hesabı) | **0 TL** |
| **Canlı Konum (Mavi Nokta)** | Ücretli konum servisleri | Cihazın yerleşik GPS çipi (`Geolocation API` / Capacitor Geolocation) | **0 TL** |
| **Veritabanı (Çevrimdışı)** | Ücretli bulut veritabanları | **Dexie.js (IndexedDB)** — Cihazda sınırsız, internetsiz çalışır + JSON Yedekleme | **0 TL** |
| **Bulut Veritabanı & Senkronizasyon** | Ücretli bulut sunucular / RDS | **Firebase Spark Ücretsiz Plan** (1 GiB Cloud Firestore + Authentication + Güvenlik Kuralları) | **0 TL** |
| **Hava Durumu & İlaçlama Uyarısı** | Ücretli tarımsal hava API'leri | **Open-Meteo API** — Tamamen ücretsiz, API anahtarı ve kredi kartı gerektirmez | **0 TL** |
| **Yayınlama & Mobil Kullanım** | Sunucu kiralama + Mağaza aidatları | **Cloudflare Pages / Vercel** üzerinde **PWA** (Ana ekrana uygulama olarak eklenir) + **Capacitor ile ücretsiz Android APK** | **0 TL** *(Not: Yalnızca Google Play Store vitrinine koymak isterseniz Google tek seferlik 25$ ister; PWA veya doğrudan APK kurulumu tamamen ücretsizdir.)* |

---

### 1.2. TKGM Parsel Sorgu ve Harita Görünümü Hakkında Teknik Araştırma

1. **TKGM GeoJSON Veri Yapısı:**
   * `parselsorgu.tkgm.gov.tr` üzerinden bir parsel sorgulandığında **"İndir -> GeoJSON"** seçeneğiyle tamamen ücretsiz olarak indirilebilir.
   * İndirilen dosya uluslararası **WGS 84 (`EPSG:4326`)** koordinat sistemindedir (`[Boylam, Enlem]`). Dönüşüm gerektirmeden doğrudan modern web haritalarında (MapLibre / Leaflet) birebir doğru konumda açılır.
   * Dosya içindeki `properties` (öznitelik) alanında genellikle **`il`, `ilce`, `mahalle`, `ada`, `parsel`, `tapuAlan`, `nitelik` (Tarla, Bağ, Bahçe vb.) ve `mevkii`** bilgileri hazır bulunur. Uygulamamız GeoJSON yüklendiği anda bu bilgileri otomatik okuyup form alanlarını dolduracaktır.

2. **Yanındaki Tarlalar ve Parsel Sorgu Görünümü Nasıl Sağlanacak?**
   * **Uydu Görünümü:** Esri World Imagery yüksek çözünürlüklü uydu katmanı sayesinde haritada kendi tarlanızın yanındaki tüm komşu tarlalar, tarla sınır çizgileri (fiziksel sürüm izleri), yollar, kanallar ve ağaçlar tıpkı Parsel Sorgu'daki uydu görünümü gibi net biçimde görünecektir.
   * **Resmi Kadastro Çizgileri Hakkında Önemli Bilgi:** TKGM'nin tüm Türkiye parsel çizgilerini canlı yayınlayan **MEGSİS WMS/WFS** servisi yasal olarak yalnızca protokollü kamu kurumlarına ve yetkili kuruluşlara açıktır; bireysel/özel uygulamalara ücretsiz açık API olarak verilmemektedir.
   * **TarlaMetri'nin Akıllı Çözümü:**
     1. **Yüksek Çözünürlüklü Hibrit Uydu Haritası:** Uydu görüntüsü + köy/mahalle/yol isimleri katmanı birleştirilerek Parsel Sorgu deneyimi sunulur.
     2. **Kendi Tarlaların vs. Komşu/Referans Parseller:** Kullanıcı kendi tarlalarının GeoJSON dosyalarını yüklediğinde bu tarlalar **parlak renkli, etiketli ve seçilebilir ("Benim Tarlam")** olarak işaretlenir. Kullanıcı isterse sınır komşusu olan veya kiraladığı parsellerin de GeoJSON dosyasını yükleyip **"Komşu / Referans Parsel"** olarak (ince beyaz/gri kesikli çizgiyle) haritada sabit tutabilir.
     3. **Çoklu GeoJSON & Elle Çizim Desteği:** Tapuda tek parsel olup fiiliyatta ikiye bölünerek farklı ürün ekilen tarlalar için harita üzerinde **"Tarlayı Böl / Elle Sınır Çiz"** aracı da bulunacaktır.

---

## 2. Sistem Mimarisi ve Teknoloji Yığını

Tarlada çoğu zaman internet şebekesi zayıf olduğu için uygulama **"Offline-First" (Önce Çevrimdışı Çalışan)** mimariyle tasarlanacaktır.

```
┌─────────────────────────────────────────────────────────────────┐
│                   KULLANICI ARAYÜZÜ (UI / UX)                   │
│         React 19 + TypeScript + Vite + Tailwind CSS             │
│  (Hem Masaüstü Hem Mobil Uyumlu • Açılır-Kapanır Sol Sidebar)   │
├──────────────────────────────┬──────────────────────────────────┤
│        HARİTA KATMANI        │         İŞ MANTIĞI KATMANI       │
│ • MapLibre GL JS             │ • GeoJSON / KML Okuyucu          │
│ • Esri Uydu + OSM Etiketler  │ • Turf.js (Dekar & Konum Hesabı) │
│ • Canlı GPS (Mavi Nokta)     │ • Filtreleme & Raporlama Motoru  │
│ • Poligon Çizim / Düzenleme  │ • Toprak & İlaçlama Danışmanı    │
├──────────────────────────────┴──────────────────────────────────┤
│                    VERİ VE DEPOLAMA KATMANI                     │
│ • Dexie.js (IndexedDB): Cihaz içi hızlı, ücretsiz, çevrimdışı   │
│ • Firebase (Cloud Firestore + Auth): Ücretsiz Spark bulut DB &  │
│   çoklu cihaz (masaüstü + telefon) anlık senkronizasyonu        │
│ • Yedekleme Modülü: Tek tıkla .json / .xlsx dışa ve içe aktarma │
└─────────────────────────────────────────────────────────────────┘
```

---

## 3. Detaylı Veritabanı ve Veri Modeli Tasarımı

Uygulamadaki tüm özelliklerin birbiriyle düzenli çalışması için 5 ana veri tablosu kurulacaktır:

### 3.1. `fields` (Tarlalar Tablosu)
* `id`: Benzersiz kimlik (UUID)
* `customName`: Kullanıcının verdiği özel isim *(Örn: "Dere Boyu Tarla", "Köy Önü Büyük Tarla")*
* `ownershipType`: `"own"` (Kendi Tarlam) | `"rented"` (Kiralık) | `"neighbor"` (Komşu/Referans)
* `color`: Haritada gösterilecek vurgu rengi *(Varsayılan: ekili ürüne göre otomatik veya kullanıcı seçimi)*
* `tkgmInfo`: GeoJSON'dan otomatik çekilen resmi bilgiler:
  * `il`, `ilce`, `mahalle`, `ada`, `parsel`, `mevkii`, `nitelik`, `tapuAlanM2`
* `calculatedAreaDekar`: Turf.js ile geometriden hesaplanan net alan (**Dekar / Dönüm**, `1 Dekar = 1.000 m²`)
* `geometry`: GeoJSON `Polygon` veya `MultiPolygon` koordinat verisi (`EPSG:4326`)
* `center`: `[Boylam, Enlem]` (Haritada tarlaya hızlı odaklanmak ve etiket koymak için merkez nokta)
* `notes`: Genel tarla notu *(Örn: "Kuzey tarafı taşlık, su kuyusu var")*
* `createdAt`, `updatedAt`

### 3.2. `crop_seasons` (Ekim Dönemleri / Ürün Geçmişi Tablosu)
Bir tarlaya her yıl/sezon farklı ürün ekilebileceği için sezon bazlı yapı kurulur:
* `id`: UUID
* `fieldId`: Bağlı olduğu tarla (`fields.id`)
* `seasonLabel`: Sezon etiketi *(Örn: "2026-2027 Sezonu")*
* `cropName`: Ekili ürün *(Örn: Buğday, Ayçiçeği, Mısır, Arpa, Pamuk, Nohut, Şeker Pancarı, Zeytin)*
* `variety`: Tohum / Fidan çeşidi *(Örn: "Espereria Buğday", "Pioneer P64LL129")*
* `plantingDate`: Ekim tarihi
* `seedAmountKgPerDekar`: Dekara atılan tohum miktarı (opsiyonel)
* `harvestDate`: Hasat tarihi *(Hasat edildiğinde girilir)*
* `totalYieldKg`: Toplam alınan verim (kg)
* `yieldPerDekarKg`: Dekar başına düşen verim (`totalYieldKg / calculatedAreaDekar` — otomatik hesaplanır)
* `moistureOrQuality`: Nem oranı / Kalite notu *(Örn: "%12.5 nem, 13 protein")*
* `status`: `"active"` (Şu an tarlada ekili) | `"harvested"` (Hasat edildi / Geçmiş sezon)

### 3.3. `field_activities` (Tarımsal İşlemler: Gübre, İlaç, Sulama, İşleme)
Tarih bazlı filtrelemenin kalbi olan tablodur:
* `id`: UUID
* `fieldId`: Bağlı olduğu tarla (`fields.id`)
* `seasonId`: Bağlı olduğu üretim sezonu (`crop_seasons.id`)
* `activityType`: `"fertilizer"` (Gübreleme) | `"pesticide"` (İlaçlama) | `"planting"` (Ekim) | `"harvest"` (Hasat) | `"irrigation"` (Sulama) | `"tillage"` (Toprak İşleme)
* `date`: İşlem tarihi ve saati
* **Gübreleme Detayları (`fertilizerDetails`):**
  * `fertilizerType`: Gübre çeşidi *(Örn: DAP 18-46-0, Üre %46, 20-20-0 Kompoze, Amonyum Sülfat, CAN %26, Potasyum Sülfat, Sıvı Humik Asit, Yanmış Hayvan Gübresi)*
  * `applicationStage`: Taban gübresi / Üst gübreleme / Yapraktan
  * `totalAmount`: Toplam atılan miktar
  * `unit`: `"kg"` | `"litre"` | `"ton"`
  * `amountPerDekar`: Dekara düşen miktar *(Otomatik hesaplanır: `totalAmount / dekar`)*
* **İlaçlama Detayları (`pesticideDetails`):**
  * `productName`: İlaç ticari adı
  * `category`: `"Herbisit (Yabancı Ot)"` | `"Fungusit (Mantar/Pas)"` | `"İnsektisit (Böcek/Zararlı)"` | `"Yaprak Gübresi / Gelişim Düzenleyici"`
  * `targetPest`: Hedef hastalık/zararlı *(Örn: Süne, Sarı Pas, Yabani Yulaf)*
  * `dosagePerDekar`: Dekara uygulanan doz *(Örn: "100 ml/da" veya "25 gr/da")*
  * `totalWaterLitre`: Kullanılan toplam su miktarı (lt)
  * `phiDays`: Son ilaçlama ile hasat arası zorunlu bekleme süresi (gün - opsiyonel uyarı için)
* `cost`: İşlem maliyeti (TL - opsiyonel, çiftçi isterse masraf takibi de yapabilir)
* `notes`: Açıklama / Hava durumu notu

### 3.4. `soil_analyses` (Toprak Analizi Değerleri Tablosu)
Türkiye Tarım ve Orman Bakanlığı standart toprak verimlilik analizi kriterlerine göre tasarlanmıştır:
* `id`: UUID
* `fieldId`: Bağlı olduğu tarla (`fields.id`)
* `analysisDate`: Analiz tarihi
* `labName`: Analizi yapan laboratuvar adı
* `sampleDepthCm`: Numune derinliği *(Örn: "0-30 cm")*
* **Analiz Parametreleri:**
  * `ph`: Toprak reaksiyonu (`pH` — Örn: `7.4`)
  * `organicMatterPercent`: Organik Madde (`%` — Örn: `1.45`)
  * `phosphorus`: Yarayışlı Fosfor (`P₂O₅ kg/da` veya `mg/kg`)
  * `potassium`: Alınabilir Potasyum (`K₂O kg/da` veya `mg/kg`)
  * `limePercent`: Kireç (`% CaCO₃` — Örn: `12.8`)
  * `salinityEc`: Tuzluluk / Elektriksel İletkenlik (`EC mS/cm` veya `dS/m` — Örn: `0.85`)
  * `texture`: Bünye / Tekstür *(Kumlu, Tınlı, Killi-Tınlı, Killi, Kumlu-Tınlı)*
  * `nitrogenPercent`: Toplam Azot (`% N` - varsa)
  * `microElements`: Mikro elementler (opsiyonel JSON: Demir `Fe`, Çinko `Zn`, Mangan `Mn`, Bakır `Cu`)
* `recommendations`: Laboratuvarın gübre tavsiyesi notu

### 3.5. `financial_records` (Gelir - Gider ve Kârlılık Tablosu)
Tarla ve sezon bazlı tüm tarımsal harcamaların ve ürün satış/destek gelirlerinin izlendiği tablodur:
* `id`: UUID
* `fieldId`: Bağlı olduğu tarla (`fields.id` — veya genel işletme gideri ise opsiyonel)
* `seasonId`: Bağlı olduğu üretim sezonu (`crop_seasons.id` - opsiyonel)
* `activityId`: Varsa gübre/ilaç/hasat işlemine otomatik bağlantı (`field_activities.id`)
* `recordType`: `"expense"` (Gider) | `"income"` (Gelir)
* `category`:
  * *Gider Kategorileri:* `"Mazot / Yakıt"`, `"Tohum / Fidan"`, `"Gübre"`, `"İlaç"`, `"Sulama / Elektrik"`, `"İşçilik / Biçerdöver"`, `"Kira (İcar)"`, `"Sigorta / TARSİM"`, `"Diğer Gider"`
  * *Gelir Kategorileri:* `"Ürün Satışı"`, `"Devlet Desteği (Mazot/Gübre/Fark Ödemesi)"`, `"Saman / Yan Ürün Satışı"`, `"Diğer Gelir"`
* `date`: İşlem tarihi
* `amountTry`: Toplam tutar (TL)
* `quantity` & `unitPriceTry`: Varsa miktar (kg, litre, dekar) ve birim fiyat (TL) *(Örn: `18.500 kg × 11,20 TL/kg`)*
* `counterparty`: Tüccar / TMO / Kooperatif / Bayi adı (opsiyonel)
* `notes`: Açıklama / Fiş-fatura notu

---

## 4. Aşama Aşama ve Adım Adım Geliştirme Planı

Uygulamayı karmaşaya düşmeden, her aşamanın sonunda çalışan ve doğrulanmış bir çıktı görecek şekilde **11 Aşamada (Fazda)** geliştireceğiz.

> **🔒 Aşama Geçiş Kuralı (Test & Doğrulama Kapısı):** Her aşama tamamlandığında bir sonraki aşamaya geçmeden önce o aşamaya ait **otomatik birim/entegrasyon testleri (`Vitest`)**, **TypeScript/derleme kontrolü (`tsc` + `npm run build`)** ve **tarayıcı/mobil arayüz doğrulaması** eksiksiz çalıştırılıp onaylanacaktır.

---

### AŞAMA 1: Proje Kurulumu ve İskelet Mimari
**Hedef:** Geliştirme ortamının sıfır maliyetli modern araçlarla kurulması ve mobil-masaüstü uyumlu arayüz iskeletinin hazırlanması.

* **Adım 1.1:** `TarlaMetri` klasörü içinde Vite + React + TypeScript projesinin oluşturulması (`npm create vite@latest`).
* **Adım 1.2:** Tasarım için `Tailwind CSS` ve ikon seti için `Lucide React` kütüphanelerinin kurulması.
* **Adım 1.3:** Harita, geometri, yerel veritabanı ve test paketlerinin kurulması:
  * `maplibre-gl` (Harita motoru)
  * `@turf/area`, `@turf/centroid`, `@turf/bbox`, `@turf/boolean-point-in-polygon` (Alan ve konum hesaplamaları)
  * `dexie` ve `dexie-react-hooks` (Çevrimdışı IndexedDB veritabanı)
  * `@tmcw/togeojson` (TKGM'den GeoJSON yerine KML indirilirse onu da otomatik GeoJSON'a çevirmek için)
  * `vitest`, `@testing-library/react`, `jsdom` (Otomatik birim ve bileşen testleri için — %100 ücretsiz)
* **Adım 1.4:** **Hem Masaüstü Hem Mobil Uyumlu (Responsive) Çok Sekmeli Arayüz ve Açılır-Kapanır Sol Sidebar:**
  * **Açılır-Kapanır Sol Sidebar (Collapsible Navigation):**
    * **Masaüstünde:** Solda sabit duran, tek tıkla **geniş (ikon + sekme adı)** veya **dar (sadece ikon)** moda geçebilen açılır-kapanır yan menü. Harita görünümünde sidebar daraltılarak ekrana maksimum alan kazandırılabilir.
    * **Mobilde:** Sol üst menü (☰) butonuna dokunulduğunda soldan yumuşakça kayarak açılan (ve dışarı dokununca veya sekme seçince otomatik kapanan) **çekmece (drawer) Sol Sidebar**.
  * **Sekmeler Arası Geçiş Yapısı:**
    1. 🗺️ **Harita:** Tam ekran uydu haritası, parsel sınırları ve canlı konum (mavi nokta).
    2. 🌾 **Tarlalarım:** Kayıtlı tarlaların kart/tablo listesi, GeoJSON/KML yükleme ve ekili ürün yönetimi.
    3. 📋 **İşlemler & Geçmiş:** Gübreleme, ilaçlama, ekim ve hasat kayıtları + gelişmiş tarih filtreleme.
    4. 🧪 **Toprak Analizleri:** Laboratuvar sonuçları, otomatik değerlendirme ve yıllar arası karşılaştırma.
    5. 🌤️ **Hava Durumu & İlaçlama:** Tarlaya özel saatlik/7 günlük tahmin ve ilaçlama uygunluk uyarıları.
    6. 📊 **Raporlar & İstatistik:** Verim karşılaştırması, toplam gübre tüketimi ve PDF/Excel dışa aktarım.
    7. ⚙️ **Ayarlar & Bulut (Supabase):** Hesap/senkronizasyon durumu ve yerel JSON yedekleme.
  * Tüm formlar, paneller ve tablolar masaüstünde geniş ızgara (grid), mobilde tek sütunlu parmak dostu yapıda responsive olarak tasarlanır.
* **✅ Testler ve Doğrulama (Aşama 1):**
  * `npm run build` ve `npx tsc --noEmit` komutlarının sıfır hata ile geçtiğinin doğrulanması.
  * `npm run test` (Vitest) test altyapısının örnek bir duman (smoke) testiyle çalıştığının doğrulanması.
  * Masaüstü (1280px+) ekranında sol sidebar'ın açılıp kapandığı (dar/geniş mod), mobil (375px) ekranında çekmece (drawer) olarak açılıp sekmeler arası geçişte kapandığı ve hiçbir ekranda yatay taşma olmadığı doğrulanır.

---

### AŞAMA 2: Uydu Haritası, Kontroller ve Canlı Konum (Mavi Nokta)
**Hedef:** Parsel Sorgu kalitesinde yakınlaştırılabilir/kaydırılabilir uydu haritasının ve canlı GPS takibinin devreye alınması.

* **Adım 2.1:** MapLibre GL JS bileşeninin tam ekran olarak entegre edilmesi; Türkiye genel görünümüyle açılış ayarının yapılması.
* **Adım 2.2:** Harita Katman Seçicisinin (Layer Switcher) eklenmesi:
  1. **Uydu + Etiketler (Hibrit - Varsayılan):** Esri World Imagery uydu görüntüsü üzerinde il, ilçe, köy ve yol isimleri.
  2. **Saf Uydu:** Yalnızca tarla ve arazi dokusu.
  3. **Sokak / Topoğrafya Haritası:** OpenStreetMap katmanı (arazi yolları ve eğim takibi için).
* **Adım 2.3:** Harita kontrollerinin eklenmesi:
  * Parmağı kıstırarak veya `+ / -` butonlarıyla yakınlaştırma-uzaklaştırma.
  * Sağa, sola, yukarı, aşağı akıcı kaydırma ve pusula (kuzeye sıfırlama) butonu.
* **Adım 2.4:** **Anlık Konum Takibi (Mavi Nokta) Modülü:**
  * `navigator.geolocation.watchPosition` ile yüksek doğruluklu (`enableHighAccuracy: true`) canlı GPS takibi.
  * Harita üzerinde etrafında GPS hata payı (hassasiyet) halkası bulunan **parlayan mavi nokta** gösterimi.
  * **"Konumuma Odaklan"** butonu (tıklandığında kamerayı kullanıcının bulunduğu noktaya uçurur ve takip modunu açar).
* **Adım 2.5:** **"Hangi Tarlamdayım?" Akıllı Algılama:**
  * Kullanıcının anlık GPS koordinatı, `Turf.booleanPointInPolygon` ile kayıtlı tarlalarla karşılaştırılır.
  * Çiftçi tarlasının içine girdiğinde ekranın üstünde otomatik olarak **"📍 Şu an [Dere Boyu Tarla] içindesiniz — Hızlı İşlem Ekle"** bildirimi çıkar.
* **✅ Testler ve Doğrulama (Aşama 2):**
  * **Birim Testleri:** Sahte GPS koordinatlarıyla noktanın tarla içinde / dışında / sınırında olması senaryolarının `booleanPointInPolygon` için test edilmesi.
  * **Tarayıcı & Harita Doğrulaması:** Uydu, Hibrit ve Sokak katmanları arasında geçiş yapıldığında harita karolarının (tiles) sorunsuz yüklendiğinin, yakınlaştırma/uzaklaştırma/kaydırma ve pusula sıfırlamanın çalıştığının görsel olarak doğrulanması.
  * **Konum Simülasyonu:** Tarayıcı DevTools *Sensors* (sahte GPS konumu) ile mavi noktanın, hassasiyet halkasının ve konum izni reddedildiğinde çıkan uyarı mesajının test edilmesi.

---

### AŞAMA 3: TKGM GeoJSON / KML Yükleme ve Tarla Sınırlarını Haritada Gösterme
**Hedef:** Parsel Sorgu'dan indirilen dosyaların tek tıkla yüklenmesi, kendi tarlalarının haritada işaretli görünmesi ve isimlendirilmesi.

* **Adım 3.1:** **"Tarla Ekle" Sihirbazı ve Yardım Rehberi:**
  * Uygulama içinde kullanıcıya TKGM Parsel Sorgu'dan 3 adımda nasıl GeoJSON indirileceğini gösteren mini görsel rehber eklenmesi.
  * Çoklu dosya seçme / sürükle-bırak yükleme alanı (`.geojson`, `.json`, `.kml` uzantılarını destekler).
* **Adım 3.2:** **Otomatik Veri Ayıklama (Parser):**
  * Yüklenen GeoJSON dosyasının koordinat ve geometri doğrulamasının yapılması.
  * Dosya içindeki `il`, `ilce`, `mahalle`, `ada`, `parsel`, `mevkii`, `tapuAlan` değerlerinin otomatik okunması.
  * `Turf.area()` ile poligonun gerçek alanının m² ve **Dekar (Dönüm)** cinsinden otomatik hesaplanması.
* **Adım 3.3:** **Tarla Özelleştirme Formu:**
  * Kullanıcı yükleme esnasında tarlasına özel bir isim verir *(Örn: "Çeşme Yanı Tarla" - boş bırakırsa otomatik "105 Ada / 12 Parsel" atanır)*.
  * Tarla tipini seçer: **Kendi Tarlam**, **Kiralık Tarla** veya **Komşu/Referans Parsel**.
  * Şu an ekili bir ürün varsa hızlıca seçebilir.
* **Adım 3.4:** **Harita Üzerinde Vektörel Çizim ve Etiketleme:**
  * Kullanıcının kendi tarlaları belirgin dış sınır çizgisi (örn. sarı/turuncu/yeşil) ve yarı saydam iç dolgu ile haritada işaretlenir (alttaki uydu görüntüsü kapanmaz, tarlanın içi görünmeye devam eder).
  * Her tarlanın ortasında yakınlaştırma seviyesine duyarlı etiket görünür:
    * `Çeşme Yanı Tarla`
    * `Buğday • 42.5 Dekar`
  * Haritada herhangi bir tarlaya tıklandığında kamera o tarlaya yumuşakça yaklaşır (`fitBounds`) ve Tarla Detay Paneli açılır.
* **Adım 3.5:** **Elle Tarla Çizme / Bölme Aracı (Ekstra Kolaylık):**
  * GeoJSON dosyası olmasa bile harita üzerinden köşe noktalarına dokunarak tarla sınırı çizme veya mevcut bir parseli iki ayrı ekim alanına bölme özelliği.
* **✅ Testler ve Doğrulama (Aşama 3):**
  * **Birim Testleri (`tkgmParser.test.ts` & `geoCalculations.test.ts`):** Örnek TKGM GeoJSON (`Polygon` ve `MultiPolygon`) ve KML dosyalarının hatasız ayrıştırıldığı, il/ilçe/mahalle/ada/parsel bilgilerinin doğru okunduğu, bozuk/eksik dosyada anlaşılır Türkçe hata mesajı döndüğü ve bilinen bir parselin dekar (dönüm) hesabının doğru yapıldığının test edilmesi.
  * **Etkileşim Doğrulaması:** Örnek parsel dosyası yüklendiğinde haritanın o parsele otomatik odaklandığı, özel tarla isminin ve dekar etiketinin poligon ortasında göründüğü, komşu/referans parselin kesikli çizgiyle ayrıştığının doğrulanması.

---

### AŞAMA 4: Yerel Veritabanı ve Ürün / Ekim Dönemi Yönetimi
**Hedef:** Tarlalara sezon bazlı ekili ürün tanımlanması ve aktif/geçmiş sezonların yönetilmesi.

* **Adım 4.1:** Dexie.js veritabanı şemasının (`fields`, `crop_seasons`, `field_activities`, `soil_analyses`) oluşturulması.
* **Adım 4.2:** Türkiye'de yaygın ekilen ürünler kataloğunun (ikon ve harita renkleriyle birlikte) tanımlanması:
  * *Tahıllar:* Buğday (Altın Sarısı), Arpa, Mısır, Çeltik, Yulaf.
  * *Endüstri & Yağlı Tohum:* Ayçiçeği (Canlı Sarı), Pamuk (Beyaz/Turkuaz), Şeker Pancarı, Kanola, Soya.
  * *Baklagil & Yem:* Nohut, Mercimek, Fasulye, Yonca (Yeşil), Fiğ, Silajlık Mısır.
  * *Bahçe & Çok Yıllık:* Zeytin, Fındık, Ceviz, Antep Fıstığı, Bağ (Üzüm), Elma, Kayısı, Nadas (Kahverengi) + **"Özel Ürün Ekle"** seçeneği.
* **Adım 4.3:** Harita görünüm modunun eklenmesi:
  * Haritadaki tarlaları **"Ürüne Göre Renklendir"** modu (Örn: Buğday ekili tüm tarlalar altın rengi, ayçiçeği ekililer sarı, yoncalar yeşil görünür; üstte renk lejandı yer alır).
* **Adım 4.4:** Yeni Ekim Dönemi Başlatma ve Ekim Zamanı kaydı ekranı (Ekim tarihi, ürün, tohum çeşidi, dekara atılan tohum miktarı).
* **✅ Testler ve Doğrulama (Aşama 4):**
  * **Veritabanı Entegrasyon Testleri:** IndexedDB (Dexie.js) üzerinde tarla ekleme, güncelleme, silme ve sezon/ürün bağlama işlemlerinin veri kaybı olmadan çalıştığının test edilmesi.
  * **Kalıcılık (Persistence) Doğrulaması:** Sayfa yenilendiğinde (F5) veya internet kesildiğinde (Offline modu) kayıtlı tarlaların, ekili ürünlerin ve haritadaki ürüne göre renklendirme lejandının aynen korunduğunun doğrulanması.

---

### AŞAMA 5: Gübreleme, İlaçlama ve Hasat / Verim Modülleri
**Hedef:** Tarlaya uygulanan her işlemin miktar, çeşit ve zaman bilgileriyle eksiksiz kaydedilmesi.

* **Adım 5.1:** **Hızlı İşlem Ekleme Formu (Tek Ekrandan Pratik Giriş):**
  * Çiftçinin tarlada kolayca kullanabilmesi için büyük butonlu ve hazır listeli form tasarımı.
* **Adım 5.2:** **Gübre Takip Modülü:**
  * Hazır gübre listesi (Üre, DAP, 20-20-0, 15-15-15, Amonyum Sülfat, Amonyum Nitrat/CAN, MAP, Potasyum Sülfat, Organik/Hayvan Gübresi + Özel Gübre).
  * Kullanıcı ister **"Toplam 1.200 kg attım"** yazar (uygulama tarlanın dekarına bölüp *"Dekara 28.2 kg düştü"* diye hesaplar), ister **"Dekara 25 kg attım"** yazar (uygulama toplam kullanılan gübreyi otomatik hesaplar).
  * Gübre atım tarihi ve uygulama şekli (Taban / Üst / Damla sulama / Yaprak) kaydı.
* **Adım 5.3:** **İlaçlama Takip Modülü:**
  * İlaç adı, ilaç kategorisi (Yabancı Ot İlacı / Mantar İlacı / Böcek İlacı / Yaprak Gübresi), hedef zararlı, dekara atılan doz, ilaç atım tarihi ve saati.
  * **Hasat Bekleme Süresi (İlaç Kalıntı Uyarısı):** İlacın bekleme süresi (örn. 14 gün) girilirse, süre dolana kadar tarla kartında *"Hasada uygunluk için kalan gün"* bilgisi gösterilir.
* **Adım 5.4:** **Hasat ve Verim Modülü:**
  * Hasat tarihi, toplam alınan ürün miktarı (kg veya ton).
  * Otomatik **Dekar Başına Verim (`kg/da`)** hesaplaması.
  * Hasat kaydedildiğinde ilgili sezonun `"Hasat Edildi"` durumuna çekilip verim özetinin arşivlenmesi.
* **Adım 5.5:** **Çoklu Tarlaya Toplu İşlem Girme:**
  * Çiftçi aynı gün 4 farklı buğday tarlasına aynı üre gübresini veya pas ilacını attıysa, 4 tarlayı birden seçip tek seferde işlem girebilme özelliği (dekara düşen miktar her tarlanın kendi alanına göre otomatik dağıtılır).
* **✅ Testler ve Doğrulama (Aşama 5):**
  * **Hesaplama Birim Testleri:** Toplam gübre <-> dekara düşen gübre çift yönlü hesaplamasının, dekar başına verim (`kg/da`) hesabının, çoklu tarla toplu işlem dağıtımının ve ilaç hasat bekleme süresi (PHI kalan gün) hesabının uç değerlerle (sıfır, ondalıklı dekar vb.) test edilmesi.
  * **Uçtan Uca Form Doğrulaması:** Bir tarlaya sırasıyla Ekim -> Gübreleme -> İlaçlama -> Hasat kaydı girildiğinde sezonun otomatik `"Hasat Edildi"` durumuna geçtiği ve verim özetinin doğru listelendiğinin kontrol edilmesi.

---

### AŞAMA 6: Toprak Analizi Modülü ve Akıllı Değerlendirme
**Hedef:** Tarlaya yaptırılan toprak analiz sonuçlarının kaydedilmesi, yorumlanması ve yıllar içindeki değişiminin izlenmesi.

* **Adım 6.1:** Toprak Analizi Giriş Formu:
  * Analiz tarihi, laboratuvar adı, derinlik (`0-30 cm` vb.).
  * Değerler: **pH**, **Organik Madde (%)**, **Fosfor (P)**, **Potasyum (K)**, **Kireç (%)**, **Tuzluluk (EC)**, **Bünye (Tekstür)** ve opsiyonel mikro elementler (`Fe, Zn, Mn, Cu`).
* **Adım 6.2:** **Otomatik Referans Değerlendirme Kartları:**
  * Türkiye toprak standartlarına göre girilen her değerin yanında renkli durum etiketi gösterilir:
    * *Örn: Organik Madde `%1.1` -> 🔴 **Düşük** (Organik madde takviyesi önerilir)*
    * *Örn: pH `7.1` -> 🟢 **İdeal / Nötr***
    * *Örn: Kireç `%22` -> 🟠 **Fazla Kireçli** (Fosfor ve mikro element alımına dikkat)*
* **Adım 6.3:** Aynı tarlaya farklı yıllarda yapılan toprak analizlerini yan yana karşılaştırma tablosu (toprağın organik maddesi veya pH'ı yıllar içinde iyileşmiş mi görme imkanı).
* **✅ Testler ve Doğrulama (Aşama 6):**
  * **Birim Testleri (`soilEvaluator.test.ts`):** pH, Organik Madde, Fosfor, Potasyum, Kireç ve Tuzluluk (EC) sınır değerlerinin Türkiye standartlarına göre doğru sınıfı (Düşük / İdeal / Yüksek) ve doğru uyarı rengini ürettiğinin test edilmesi.
  * **Arayüz Doğrulaması:** Aynı tarlaya 2 farklı yıl için toprak analizi girildiğinde karşılaştırma tablosunda artış/azalış yönlerinin doğru gösterildiğinin kontrol edilmesi.

---

### AŞAMA 7: Gelişmiş Tarih Filtreleme, Tarla Geçmişi ve Raporlama
**Hedef:** Kullanıcının istediği tarih aralığında veya kriterde tarlasının tüm geçmişini süzebilmesi ve analiz edebilmesi.

* **Adım 7.1:** **Çok Boyutlu Filtreleme Motoru:**
  * **Tarih Aralığı Filtresi:** Başlangıç Tarihi – Bitiş Tarihi seçici + Hızlı butonlar (*Son 30 Gün*, *Bu Yıl*, *Geçen Sezon*, *Son 3 Yıl*, *Tüm Zamanlar*).
  * **Tarla Filtresi:** Tek bir tarla, birden fazla tarla veya tüm tarlalar.
  * **İşlem Türü Filtresi:** Sadece Gübrelemeler, Sadece İlaçlamalar, Sadece Hasat/Verim, Sadece Toprak Analizleri.
  * **Ürün Filtresi:** Örn. *"Sadece Buğday ektiğim sezonları göster"*.
  * **Kelime Arama:** Örn. *"Üre"* veya *"Pas ilacı"* yazarak geçmişte hangi tarlaya ne zaman atıldığını anında bulma.
* **Adım 7.2:** **Görsel Zaman Çizelgesi (Timeline):**
  * Seçilen filtreye göre tarlanın geçmişinin kronolojik kartlar halinde (Ekim -> Taban Gübresi -> Üst Gübre -> Ot İlacı -> Hasat) akıcı bir zaman çizelgesinde listelenmesi.
* **Adım 7.3:** **Özet İstatistik ve Karşılaştırma Paneli:**
  * Seçilen tarih aralığında toplam kullanılan gübre miktarı (çeşit bazında toplam kg).
  * Tarlaların dekar başına verim karşılaştırma grafiği (*"Hangi tarlam dekara daha çok buğday verdi?"*).
  * Ürün rotasyonu (münavebe) özeti (*"Son 4 yılda bu tarlaya sırasıyla ne ekildi?"*).
* **Adım 7.4:** Filtrelenen geçmişi **PDF Raporu** veya **Excel / CSV** tablosu olarak ücretsiz indirme / yazdırma.
* **✅ Testler ve Doğrulama (Aşama 7):**
  * **Filtreleme Birim Testleri:** Tarih aralığı, tek/çoklu tarla, işlem türü, ürün ve arama kelimesinin birlikte (kombinasyonlu) uygulandığında yalnızca eşleşen kayıtları döndürdüğü ve boş sonuç durumunda kullanıcıya uygun ekran gösterildiğinin test edilmesi.
  * **Rapor & Dışa Aktarım Doğrulaması:** Toplam gübre ve dekar başı verim özetlerinin ham kayıtlarla birebir tuttuğunun; indirilen CSV/Excel dosyasının Türkçe karakter (`ğ, ş, ı, İ, ö, ü, ç`) bozulması olmadan açıldığının doğrulanması.

---

### AŞAMA 8: Yedekleme, PWA (Telefona Kurulum) ve Ücretsiz Yayınlama
**Hedef:** Uygulamanın telefonlarda gerçek bir mobil uygulama gibi çalışması ve veri kaybı riskinin sıfırlanması.

* **Adım 8.1:** **Veri Yedekleme ve Geri Yükleme Sistemi:**
  * Veriler cihazda ücretsiz saklandığı için telefon değiştirme ihtimaline karşı **"Yedeği İndir (.tarlametri.json)"** ve **"Yedekten Geri Yükle"** butonlarının eklenmesi (WhatsApp, Google Drive veya e-postaya tek tıkla gönderilebilir).
* **Adım 8.2:** **PWA (Progressive Web App) Yapılandırması:**
  * `vite-plugin-pwa` ile manifest ve Service Worker kurulumu.
  * Uygulama simgesi (ikon), açılış ekranı (splash screen) ve çevrimdışı önbellekleme ayarları.
  * Android ve iPhone'da tarayıcıdan **"Ana Ekrana Ekle"** dendiğinde adres çubuğu olmadan tam ekran yerel uygulama gibi çalışması.
* **Adım 8.3:** **Ücretsiz HTTPS Yayınlama (Hosting):**
  * Projenin GitHub deposuna bağlanarak **Cloudflare Pages** veya **Vercel** üzerinden `tarlametri.pages.dev` (veya benzeri ücretsiz alt alan adı) ile 0 TL maliyetle yayına alınması *(Canlı GPS takibinin mobilde çalışması için gereken HTTPS sertifikası otomatik ve ücretsiz sağlanır)*.
* **Adım 8.4:** **(İsteğe Bağlı) Capacitor ile Android `.apk` Çıktısı:**
  * İstenirse `Capacitor` eklenerek doğrudan Android telefonlara kurulabilen `.apk` paketinin ücretsiz üretilmesi.
* **✅ Testler ve Doğrulama (Aşama 8):**
  * **Yedekleme Bütünlük Testi:** Veritabanı `.tarlametri.json` olarak dışa aktarılıp tüm veriler silindikten sonra geri yüklendiğinde tüm tarla geometrileri, işlemler ve toprak analizlerinin %100 eksiksiz geri geldiğinin test edilmesi; bozuk yedek dosyasının mevcut veriyi bozmadan reddedildiğinin doğrulanması.
  * **PWA & Çevrimdışı Doğrulaması:** Üretim derlemesinde (`npm run build && npm run preview`) Service Worker kaydının aktif olduğu, Lighthouse PWA kontrolünün geçtiği ve tarayıcı "Offline" moduna alındığında uygulamanın hatasız açıldığının doğrulanması.

---

### AŞAMA 9: Ücretsiz Tarla Hava Durumu & İlaçlama Uyarısı
**Hedef:** Her tarlanın kendi tam GPS koordinatına özel saatlik/günlük hava durumunun ücretsiz çekilmesi ve rüzgar, yağış, sıcaklık ile nem verilerine göre otomatik **ilaçlama uygunluk uyarısı** verilmesi.

* **Adım 9.1:** **Open-Meteo API Entegrasyonu (`0 TL`, API Anahtarsız):**
  * Seçili tarlanın merkez koordinatları (`field.center` -> `[Boylam, Enlem]`) kullanılarak `api.open-meteo.com` üzerinden saatlik ve 7 günlük verilerin çekilmesi:
    * Sıcaklık (`temperature_2m`), Bağıl Nem (`relative_humidity_2m`), Rüzgar Hızı ve Yönü (`wind_speed_10m`, `wind_direction_10m`), Yağış Miktarı ve İhtimali (`precipitation`, `precipitation_probability`), Toprak Sıcaklığı (`soil_temperature_0cm` - ekim zamanı için) ve Toprak Nemi.
* **Adım 9.2:** **Akıllı İlaçlama Uygunluk Motoru (`sprayingAdvisor.ts`):**
  * Tarımsal ilaçlama standartlarına göre anlık ve saatlik uygunluk durumunun hesaplanması:
    * 🟢 **İlaçlamaya Uygun:** Rüzgar `< 12 km/s`, yağış ihtimali `< %20`, sıcaklık `10°C – 28°C` ve nem `%40 – %85` aralığında.
    * 🟠 **Dikkatli / Sınırda:** Rüzgar `12 – 18 km/s` (sürüklenme/drift riski) veya sıcaklık `28°C – 32°C` (buharlaşma riski).
    * 🔴 **İlaçlamaya Uygun Değil:** Rüzgar `> 18 km/s`, önümüzdeki 3-4 saat içinde yağış beklentisi (ilacın yıkanma riski) veya don/aşırı sıcak (`< 5°C` / `> 32°C`).
  * Her saat dilimi için sebep açıklaması gösterilir *(Örn: "Rüzgar 22 km/s — Sürüklenme riski nedeniyle şu an ilaçlama önerilmez")*.
* **Adım 9.3:** **"En Uygun İlaçlama Saatleri" Zaman Penceresi:**
  * Önümüzdeki 48 saat taranarak çiftçiye en ideal zaman aralıklarının otomatik önerilmesi *(Örn: "Yarın 06:00 – 09:30 arası rüzgar 6 km/s, ilaçlama için ideal")*.
* **Adım 9.4:** **Tarla Kartı ve İlaçlama Formu Entegrasyonu:**
  * Tarla Detay Paneli'nde anlık tarla hava durumu şeridi + 7 günlük özet ve **Zirai Don / Şiddetli Yağış** uyarı rozeti.
  * Kullanıcı yeni bir ilaçlama kaydı girerken o anki hava durumu (sıcaklık, rüzgar, nem) tek tıkla işlem notuna otomatik eklenebilir.
* **Adım 9.5:** **Çevrimdışı Önbellekleme (Offline Cache):**
  * Çekilen son hava durumu tahmini cihazdaki IndexedDB veritabanında önbelleğe alınır; çiftçi internetsiz tarlaya gittiğinde en son güncellenen 48 saatlik tahmini ve ilaçlama saatlerini çevrimdışı görebilir.
* **✅ Testler ve Doğrulama (Aşama 9):**
  * **İlaçlama Motoru Birim Testleri (`sprayingAdvisor.test.ts`):** Rüzgar (örn. 8, 15, 22 km/s), yaklaşan yağmur, düşük/yüksek sıcaklık ve nem kombinasyonlarında doğru uygunluk seviyesinin (🟢/🟠/🔴) ve 48 saatlik "En Uygun İlaçlama Saatleri" penceresinin doğru hesaplandığının test edilmesi.
  * **API & Çevrimdışı Doğrulaması:** Open-Meteo API yanıtının doğru işlendiği; internet kesildiğinde veya API yanıt vermediğinde uygulamanın çökmeden önbellekteki son tahmini ("Son güncelleme saati" bilgisiyle) gösterdiğinin doğrulanması.

---

### AŞAMA 10: Firebase Veritabanı Kurulumu (Firestore & Auth), Bulut Senkronizasyonu ve Hesap Yönetimi
**Hedef:** Ücretsiz **Firebase Spark Planı (Cloud Firestore + Authentication)** veritabanının kurulması; böylece kullanıcının hem bilgisayardan hem cep telefonundan aynı hesaba girerek tüm tarla, işlem, analiz ve finans verilerini güvenle ve anlık senkronize şekilde kullanabilmesi.

* **Adım 10.1:** **Firestore Güvenlik Kurallarının Hazırlanması (`firebase/firestore.rules`):**
  * **Firebase Console -> Firestore Database -> Rules** sekmesine yapıştırılıp yayınlanacak kurallar dosyası hazırlanır.
  * Her kullanıcının verileri `users/{uid}/{koleksiyon}/{belgeId}` altında izole edilir (`fields`, `crop_seasons`, `field_activities`, `soil_analyses`, `financial_records`); yalnızca `request.auth.uid == userId` olan hesap kendi verilerini okuyup yazabilir.
  * *Teknik Detay:* Cloud Firestore iç içe dizileri doğrudan desteklemediği için tarla GeoJSON geometrileri (`Polygon`/`MultiPolygon`) güvenli biçimde `geometryJson` olarak saklanıp okunurken tekrar GeoJSON nesnesine dönüştürülür.
* **Adım 10.2:** **Firebase İstemci Bağlantısı (`firebase` modüler SDK):**
  * `.env.example` şablonu üzerinden `.env.local` dosyasına `VITE_FIREBASE_API_KEY`, `VITE_FIREBASE_AUTH_DOMAIN`, `VITE_FIREBASE_PROJECT_ID`, `VITE_FIREBASE_APP_ID` değerlerinin tanımlanması.
  * `src/lib/firebaseClient.ts` bağlantı modülünün oluşturulması.
* **Adım 10.3:** **Kullanıcı Giriş & Kayıt Ekranı (Firebase Auth):**
  * E-posta ve şifre ile ücretsiz hesap oluşturma, giriş yapma ve şifre sıfırlama (`AuthModal.tsx`).
  * **Misafir / Çevrimdışı Mod Desteği:** Kullanıcı giriş yapmadan da cihaz içi (IndexedDB) kullanmaya devam edebilir; hesap açıp giriş yaptığında cihazdaki mevcut veriler buluta eşitlenir.
* **Adım 10.4:** **Çift Yönlü Çevrimdışı-Bulut Senkronizasyonu (`syncService.ts`):**
  * Tarlada internet yokken yapılan kayıtlar önce yerel IndexedDB'ye yazılır; bağlantı geldiğinde `updatedAt` öncelikli (*Last-Write-Wins*) toplu `writeBatch` işlemiyle Firestore ile eşitlenir.
* **Adım 10.5:** **Bulut Hesap Veri Yönetimi — "Hesap Verilerimi Sil" ve "Hesabı Sil" Butonları:**
  * Kullanıcı Firebase hesabına giriş yaptığında **Ayarlar & Bulut** ekranındaki Tehlikeli İşlemler bölümünde iki güvenli çift onaylı buton aktifleşir:
    * **Hesap Verilerimi Sil:** Firebase hesabını kapatmadan kullanıcının Firestore altındaki 5 koleksiyonunu ve yerel verilerini temizler.
    * **Hesabı Sil:** Kullanıcının tüm Firestore belgelerini, yerel verilerini ve `deleteUser()` ile Firebase Auth hesabını kalıcı olarak siler.
* **✅ Testler ve Doğrulama (Aşama 10):**
  * **Geometri & Senkronizasyon Birim Testleri (`syncService.test.ts`):** `Polygon`/`MultiPolygon` geometrilerinin Firestore'a iç içe dizi olmadan serileştirildiği, çakışma durumunda en güncel `updatedAt` kaydının korunduğu ve çevrimdışı kayıtların buluta aktarıldığının test edilmesi.
  * **Hesap Silme & Veri Temizleme Doğrulaması:** **"Hesap Verilerimi Sil"** ve **"Hesabı Sil"** (yakın giriş kontrolü dahil) akışlarının çift onayla çalıştığının doğrulanması.

---

### AŞAMA 11: Gelir - Gider ve Kârlılık Hesabı (Tarla & Dekar Başına Net Kazanç Analizi)
**Hedef:** Mazot, tohum, gübre, ilaç, işçilik/biçerdöver ve kira gibi tüm giderler ile ürün satışı ve tarımsal destek gelirlerini takip ederek her tarlanın, sezonun ve ürünün **dekar başına net kâr/zarar** analizini çıkarmak.

* **Adım 11.1:** **Finans Veritabanı & Otomatik İşlem Maliyeti Bağlantısı:**
  * Dexie.js (`financial_records`) ve Supabase şemasına gelir-gider kayıtlarının entegre edilmesi.
  * Aşama 5'te gübreleme, ilaçlama veya hasat girilirken yazılan opsiyonel maliyet/satış tutarlarının finans ekranına otomatik yansıtılması (çift giriş zahmetini sıfırlar).
* **Adım 11.2:** **Pratik Gelir & Gider Giriş Ekranı (`FinanceFormModal.tsx`):**
  * **Gider Girişi:** Mazot/Yakıt, Tohum, Gübre, İlaç, Sulama/Elektrik, Biçerdöver/İşçilik, Tarla Kirası, TARSİM Sigorta ve Diğer kategorileri.
  * **Gelir Girişi:** Ürün Satışı (Hasat edilen kg × Birim satış fiyatı `TL/kg` ile otomatik toplam hesaplama), TMO/Tüccar satışı, Mazot-Gübre / Fark Ödemesi destekleri ve saman/yan ürün satışı.
  * Çoklu tarlaya ortak gider bölüştürme *(Örn: "30.000 TL mazot aldım, seçtiğim 3 tarlaya dekar oranına göre dağıt")*.
* **Adım 11.3:** **Kârlılık Hesaplama Motoru (`profitCalculator.ts`):**
  * Tarla, sezon ve ürün bazlı finansal metriklerin otomatik hesaplanması:
    * **Toplam Gelir (TL)**, **Toplam Gider (TL)**, **Net Kâr / Zarar (TL)** ve **Kâr Marjı (%)**.
    * **Dekar Başına Maliyet (`TL/da`)**, **Dekar Başına Gelir (`TL/da`)** ve **Dekar Başına Net Kazanç (`TL/da`)**.
    * **1 kg Ürünün Üretim Maliyeti (`TL/kg`)** *(Toplam Gider / Toplam Hasat kg — çiftçinin başabaş satış fiyatını görmesini sağlar!)*.
* **Adım 11.4:** **Finans & Kârlılık Paneli (Sol Sidebar "Gelir & Gider" Sekmesi / Raporlar Entegrasyonu):**
  * Kategori bazlı gider dağılımı (Mazot %32, Gübre %28, İlaç %15 vb.).
  * Tarlaların dekar başına net kazanç sıralama tablosu (*"Hangi tarlam ve hangi ürün dekara en çok kâr bıraktı?"*).
  * Tarih aralığı, sezon, tarla ve kategori bazlı filtreleme + Excel/CSV ve PDF kârlılık raporu dışa aktarımı.
* **✅ Testler ve Doğrulama (Aşama 11):**
  * **Kârlılık Motoru Birim Testleri (`profitCalculator.test.ts`):** Dekar başı gider/gelir/net kâr, kâr marjı, 1 kg başabaş üretim maliyeti, sıfır hasat/sıfır gider uç durumları ve ortak giderin birden fazla tarlaya dekar oranına göre dağıtımının matematiksel olarak test edilmesi.
  * **Entegrasyon & Arayüz Doğrulaması:** Gübre/ilaç maliyetlerinin ve ürün satış gelirinin finans özetini anlık güncellediği, tarih/tarla filtresiyle toplamların birebir tuttuğu ve CSV/PDF dışa aktarımının Türkçe karakterlerle sorunsuz çalıştığının doğrulanması.

---

## 5. Önerilen Proje Klasör Yapısı

Geliştirmeye başladığımızda `TarlaMetri` klasörü aşağıdaki temiz ve modüler yapıda oluşturulacaktır:

```text
TarlaMetri/
├── public/
│   ├── icons/                   # Uygulama ve PWA ikonları
│   └── sample-parsel.geojson    # Test için örnek TKGM parsel dosyası
├── firebase/
│   └── firestore.rules          # Firebase Firestore Güvenlik Kuralları (users/{uid}/...)
├── src/
│   ├── components/
│   │   ├── layout/
│   │   │   ├── AppShell.tsx           # Masaüstü & mobil uyumlu ana yerleşim
│   │   │   └── Sidebar.tsx            # Açılır-kapanır sol sidebar & sekme menüsü
│   │   ├── auth/
│   │   │   └── AuthModal.tsx          # Supabase giriş / kayıt ekranı
│   │   ├── map/
│   │   │   ├── FarmMap.tsx            # Ana uydu haritası & parsel çizimleri
│   │   │   ├── LiveLocationControl.tsx# Canlı mavi nokta & "Hangi tarladayım"
│   │   │   ├── LayerSwitcher.tsx      # Uydu / Hibrit / Sokak katman seçici
│   │   │   └── PolygonDrawer.tsx      # Elle sınır çizme / bölme aracı
│   │   ├── fields/
│   │   │   ├── GeoJsonImportModal.tsx # TKGM GeoJSON/KML yükleme sihirbazı
│   │   │   ├── FieldDetailSheet.tsx   # Seçili tarla detay çekmecesi
│   │   │   └── FieldList.tsx          # Kayıtlı tarlalar listesi
│   │   ├── activities/
│   │   │   ├── ActivityFormModal.tsx  # Gübre, İlaç, Ekim, Hasat giriş formu
│   │   │   └── ActivityTimeline.tsx   # Tarih filtreli geçmiş zaman çizelgesi
│   │   ├── soil/
│   │   │   ├── SoilAnalysisForm.tsx   # Toprak analizi giriş ekranı
│   │   │   └── SoilScoreCard.tsx      # pH, Organik madde vb. otomatik yorumlama
│   │   ├── weather/
│   │   │   ├── FieldWeatherCard.tsx   # Tarlaya özel anlık & 7 günlük hava durumu
│   │   │   └── SprayingAlertBanner.tsx# İlaçlama uygunluk & en iyi saatler uyarısı
│   │   ├── finance/
│   │   │   ├── FinanceDashboard.tsx   # Gelir-gider özeti ve tarla/dekar kârlılık analizi
│   │   │   └── FinanceFormModal.tsx   # Mazot, tohum, gübre, ilaç gideri & satış geliri girişi
│   │   └── reports/
│   │       ├── FilterBar.tsx          # Tarih aralığı, ürün, işlem tipi filtreleri
│   │       ├── YieldComparison.tsx    # Verim ve gübre istatistikleri
│   │       └── BackupManager.tsx      # JSON/Excel yedek alma ve geri yükleme
│   ├── db/
│   │   └── database.ts                # Dexie.js (IndexedDB) yerel veritabanı
│   ├── lib/
│   │   └── firebaseClient.ts          # Firebase App, Auth & Cloud Firestore bağlantısı
│   ├── services/
│   │   ├── weatherService.ts          # Open-Meteo ücretsiz hava durumu & önbellek
│   │   └── syncService.ts             # IndexedDB <-> Firestore çevrimdışı senkronizasyon
│   ├── utils/
│   │   ├── tkgmParser.ts              # TKGM GeoJSON & KML ayrıştırıcı
│   │   ├── geoCalculations.ts         # Turf.js dekar ve konum hesaplamaları
│   │   ├── soilEvaluator.ts           # Türkiye standartları toprak analizi yorumlayıcı
│   │   ├── sprayingAdvisor.ts         # Rüzgar/yağış/sıcaklık ilaçlama uygunluk motoru
│   │   └── profitCalculator.ts        # Tarla/dekar net kâr & kg başabaş maliyet motoru
│   ├── constants/
│   │   ├── crops.ts                   # Ürün listesi ve harita renkleri
│   │   └── fertilizers.ts             # Standart gübre ve ilaç kategorileri
│   ├── types/
│   │   └── index.ts                   # TypeScript veri tipleri
│   ├── App.tsx
│   └── main.tsx
├── UYGULAMA_PLANI.md
├── package.json
└── vite.config.ts
```

---

## 6. Kullanıcı İş Akışı (Uygulama Nasıl Kullanılacak?)

1. **Parseli İndir:** Kullanıcı `parselsorgu.tkgm.gov.tr` adresinden tarlasını bulur ve **GeoJSON** olarak telefonuna/bilgisayarına indirir.
2. **Uygulamaya Yükle:** TarlaMetri'de **"+ Tarla Ekle"** butonuna basıp dosyayı seçer. Ada, parsel, mahalle ve **Dekar (Dönüm)** bilgisi otomatik gelir; tarlasına *"Dere Boyu Tarla"* adını verir.
3. **Haritada Gör ve Sahada Gez:** Uydu haritasında etraftaki tüm tarlalar görünürken kendi tarlaları renkli ve isimli olarak parlar. Tarlaya gittiğinde **mavi nokta** ile tarlanın neresinde olduğunu canlı görür.
4. **Kayıt Tut:** Ekim yaptığında ürünü, gübre attığında çeşidini ve kilosunu, ilaç attığında ilacı ve zamanını, toprak analizi yaptırdığında değerlerini, hasat yaptığında verimini saniyeler içinde kaydeder.
5. **Geçmişi Sorgula:** İster 6 ay sonra ister 3 yıl sonra tarih aralığı seçerek *"Bu tarlaya geçen sezon hangi tarihte ne kadar üre gübresi ve hangi ot ilacını atmıştım, dekara kaç kilo verim almıştım?"* sorusunun cevabını tek ekranda görür.

---

## 7. İlerleyen Dönemde Eklenebilecek Ücretsiz Bonus Özellikler (Vizyon)

Temel 11 aşama tamamlandıktan sonra yine **0 TL maliyetle** şu özellikler de eklenebilir:
* **Fotoğraflı Tarla Gözlem Notları:** Tarlanın belirli bir GPS noktasında hastalık veya yabancı ot görüldüğünde fotoğraf çekip harita üzerine iğneleme.
