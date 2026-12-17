<div align="center">

# 🌾 TarlaMetri

### Akıllı Tarla, Parsel, Tarımsal İşlem ve Çiftlik Yönetim Sistemi

**TKGM Parsel Sorgu (GeoJSON / KML / SHAPE) uyumlu etkileşimli uydu haritası, münavebe analizi,  
ortaklık/icar hesaplayıcı, tarla koordinatına özel hava & sezonluk yağış takibi ve çevrimdışı (Offline-First)  
bulut senkronizasyonu ile çalışan modern tarım yönetim uygulaması.**

<br/>

![React](https://img.shields.io/badge/REACT-19-61DAFB?style=for-the-badge&logo=react&logoColor=black)
![TypeScript](https://img.shields.io/badge/TYPESCRIPT-5.8-3178C6?style=for-the-badge&logo=typescript&logoColor=white)
![Vite](https://img.shields.io/badge/VITE-6.3-646CFF?style=for-the-badge&logo=vite&logoColor=white)
![Tailwind CSS](https://img.shields.io/badge/TAILWIND_CSS-4.1-06B6D4?style=for-the-badge&logo=tailwindcss&logoColor=white)
![MapLibre GL](https://img.shields.io/badge/MAPLIBRE_GL-5.5-396CB2?style=for-the-badge&logo=maplibre&logoColor=white)
<br/>
![Firebase](https://img.shields.io/badge/FIREBASE-AUTH_&_FIRESTORE-FFCA28?style=for-the-badge&logo=firebase&logoColor=black)
![Dexie](https://img.shields.io/badge/INDEXEDDB-DEXIE_4-10B981?style=for-the-badge&logo=databricks&logoColor=white)
![Vitest](https://img.shields.io/badge/VITEST-128_PASSED-6E9F18?style=for-the-badge&logo=vitest&logoColor=white)
![PWA](https://img.shields.io/badge/PWA-READY-5A0FC8?style=for-the-badge&logo=pwa&logoColor=white)
![Vercel](https://img.shields.io/badge/VERCEL-DEPLOYED-000000?style=for-the-badge&logo=vercel&logoColor=white)

<br/>

[🌐 Canlı Kullanım: tarla-metri.vercel.app →](https://tarla-metri.vercel.app)

</div>

---

<!--
## 📸 Ekran Görüntüleri
docs/screenshots/ klasörüne ekran görüntülerinizi ekledikten sonra bu yorum bloğunu açabilirsiniz:

<table>
  <tr>
    <th align="center">🗺️ Etkileşimli Uydu Haritası & Parseller</th>
    <th align="center">🚜 İşlemler, Fotoğraf Günlüğü & Geçmiş</th>
  </tr>
  <tr>
    <td><img src="docs/screenshots/01_harita.png" alt="Harita" width="100%"/></td>
    <td><img src="docs/screenshots/02_islemler.png" alt="İşlemler" width="100%"/></td>
  </tr>
  <tr>
    <th align="center">🌦️ Hava Durumu, İlaçlama & Sezonluk Yağış</th>
    <th align="center">💰 Gelir-Gider, Ortaklık & Kârlılık Analizi</th>
  </tr>
  <tr>
    <td><img src="docs/screenshots/03_hava.png" alt="Hava ve İlaçlama" width="100%"/></td>
    <td><img src="docs/screenshots/04_finans.png" alt="Gelir ve Gider" width="100%"/></td>
  </tr>
</table>
-->

## ✨ Temel Özellikler

### 🗺️ Etkileşimli Uydu Haritası & TKGM Parsel Yönetimi
- **Çoklu Katman Desteği:** Esri **Hibrit Uydu** (yerleşim etiketli), **Saf Uydu** ve **OpenStreetMap Sokak & Arazi** katmanları arasında tek tıkla geçiş.
- **TKGM Parsel Sorgu Entegrasyonu:** `parselsorgu.tkgm.gov.tr` üzerinden indirilen **GeoJSON**, **JSON**, **KML** ve **SHAPE (.zip)** dosyalarını çoklu yükleme, doğrudan metin yapıştırma ve tapu alan/ada/parsel bilgilerini otomatik okuma.
- **Gelişmiş Elle Çizim & Parsel Bölme:**
  - Harita üzerinde dokunarak sınır çizme, **canlı dekar (dönüm)**, **kenar uzunlukları (metre)** ve **toplam çevre** ölçümü,
  - Mobil ve masaüstünde **köşeleri sürükleyerek** ince ayar yapma,
  - Mevcut bir parseli çizgiyle **2 alt parsele bölme**.
- **Köy / Mahalle / İlçe Arama & Poligon Etiketleri:** Ücretsiz OpenStreetMap Nominatim ile Türkiye içi yerleşim arama, tarla poligonları üzerinde ürün/dekar etiketi gösterme/gizleme ve canlı **Ürün Renk Lejandı**.
- **Canlı GPS Konum & "Hangi Tarlamdayım?" Tespiti:** Mavi konum noktası, GPS doğruluk halkası ve kullanıcının o an içinde bulunduğu tarlayı otomatik algılayarak hızlı işlem açma.

### 🌱 Arazi Kullanımı, Ekim Sezonları & Münavebe (Ekim Nöbeti)
- **Tarla / Çayır / Mera Ayrımı:** Yüklenen veya çizilen parselleri **Tarla (Ürün Ekimi)**, **Çayır** veya **Mera** olarak işaretleme; TKGM tapu niteliğinden (*Çayır, Mera, Otlak*) otomatik algılama.
- **Zengin Ürün Kataloğu & Özel Ürün:** Tahıllar (*Buğday, Arpa, Mısır, Çeltik, Yulaf, Tritikale, Çavdar*), Yağlı Tohumlar, Baklagil & Yem, Bahçe & Çok Yıllık kategorileri ve sınırsız özel ürün ekleme.
- **Münavebe (Ekim Nöbeti) Uyarı Motoru:** Aynı tarlaya üst üste aynı ürün veya aynı botanik aile (tahıl üstüne tahıl, ayçiçeği üstüne ayçiçeği vb.) ekildiğinde hastalık/verim düşüşü riski için otomatik bilgi ve öneri uyarısı.

### 🚜 Tarımsal İşlem Takibi & Fotoğraf / Gözlem Günlüğü
- **Tüm Tarımsal Operasyonlar:** **Ekim**, **Gübreleme** (dekara/toplam çift yönlü hesaplama ve çoklu tarlaya toplu uygulama), **İlaçlama** (PHI hasat bekleme süresi geri sayımı ve anlık hava notu ekleme), **Hasat & Verim** (kg/ton, kg satış fiyatı, otomatik gelir kaydı), **Sulama**, **Toprak İşleme** (opsiyonel kullanılan alet/ekipman seçimi: *Pulluk, Kazayağı, Diskaro, Rotovatör vb.*) ve **Gözlem & Fotoğraf**.
- **Tarla Fotoğraf Günlüğü & Sezon Kıyaslama:** Telefon kamerasından veya galeriden fotoğraf ekleme (otomatik istemci sıkıştırma), etiketleme (*Çıkış Durumu, Hastalık/Zararlı, Don/Dolu Hasarı, Hasat*) ve sezonlar arası **yan yana görsel kıyaslama**.
- **İşlem Detayı, Düzenleme & Silme Koruması:** Her kaydın detay penceresi, not görüntüleme, tam düzenleme ve tüm silme işlemlerinde yanlışlıkla silmeyi önleyen **onay penceresi**.

### 🧪 Toprak Verimlilik Analizleri
- Laboratuvar sonuçları için **pH, Organik Madde, Fosfor, Potasyum, Kireç, Tuzluluk (EC), Azot ve Bünye** değerlerinin Türkiye tarımsal standartlarına göre otomatik skorlanması (*İdeal / Dikkat / Kritik*).
- Aynı tarlanın farklı yıllardaki analizleri için otomatik **Yıllar Arası Karşılaştırma** tablosu.

### 🌦️ Tarla Koordinatına Özel Hava Durumu, İlaçlama & Sezonluk Yağış
- **Open-Meteo (ECMWF & ICON) Entegrasyonu:** Her tarlanın tam koordinatına özel saatlik ve 7 günlük hava tahmini, rüzgâr hızı/yönü, nem ve **zirai don uyarısı**.
- **İlaçlama Uygunluk Analizi:** Rüzgâr, yağış olasılığı ve sıcaklığa göre saatlik ilaçlama uygunluk pencereleri.
- **Sezonluk Toplam Yağış (mm) Takibi:** Open-Meteo ERA5 geçmiş hava arşiviyle ekim tarihinden bugüne kadar tarlanın aldığı toplam yağış, son 30 gün yağışı, yağışlı gün sayısı ve aylık yağış dağılımı grafiği.

### 💰 Gelir-Gider, Ortaklık / İcar Hesaplayıcı & Kârlılık Analizi
- **Kiralık Tarlalarda Ortaklık & İcar Hesaplayıcı:** Sabit kira (*TL/yıl* veya *TL/da*) ya da ürün paylaşım oranı (*%25, %33, %50 gibi*) tanımlandığında hasat sırasında tarla sahibinin payını ve çiftçinin net kazancını otomatik hesaplama ve **Kira (İcar)** giderini Gelir & Gider'e işleme.
- **Kârlılık & Başabaş Analizi:** Tarla bazlı toplam gelir, toplam gider, net kâr/zarar, **dekar başı net kazanç (TL/da)** ve **1 kg başabaş üretim maliyeti (TL/kg)**.

### 📊 Raporlama, Saf NPK, Sezon Kıyaslama & PDF Çıktıları
- **Saf NPK Gübre Bütçesi:** Sezon içinde atılan standart ve özel formüllü gübrelerden verilen **Saf Azot ($N$), Fosfor ($P_2O_5$) ve Potasyum ($K_2O$)** miktarlarını `kg/da` ve toplam `kg` olarak tarla detayında ve raporlarda otomatik hesaplar.
- **Sezonlar Arası Yan Yana Kıyaslama:** Aynı tarlanın iki farklı sezonundaki verim (`kg/da`), toplam yağış (`mm`), saf gübre, maliyet ve net kâr değerlerini artış/azalış yüzdeleriyle tek tabloda karşılaştırır.
- Tarih aralığı, tarla, işlem türü, ürün ve arama kelimesine göre gelişmiş filtreleme.
- Türkçe karakter (UTF-8 BOM, `;` ayırıcılı) uyumlu **Excel/CSV** dışa aktarma.
- **İşlemler & Geçmiş**, **Raporlar & İstatistik** ve **Gelir & Gider** sekmelerinden aktif filtrelere göre yazdırılabilir **A4 PDF Raporu** oluşturma.

### ☁️ Çevrimdışı Öncelikli (Offline-First) Mimari, Bulut Eşitleme, Karanlık Mod & PWA
- **🌙 Karanlık Mod (Dark Mode):** Üst çubuktan ve Ayarlar sekmesinden tek dokunuşla geçiş yapılan, akşam kullanımında göz yormayan kalıcı koyu tema desteği.
- **IndexedDB (Dexie 4):** Tüm veriler cihazda yerel olarak saklanır; internetin çekmediği tarlalarda kesintisiz çalışır.
- **Otomatik Firebase Bulut Eşitleme:** Hesap bağlandığında değişiklikler (ekleme, düzenleme ve silme dahil) otomatik olarak Firestore ile çift yönlü (`Last-Write-Wins`) senkronize edilir. İlk açılışta isteğe bağlı giriş/kayıt veya *Kayıt Olmadan Devam Et* seçeneği sunar.
- **PWA & Sürüm Güncelleme Bildirimi:** Telefona ve bilgisayara uygulama olarak kurulabilir; yeni sürüm yayınlandığında sağ altta tek tıkla **Yenile** bildirimi gösterir.
- **Taşınabilir Yedekleme:** Tüm çiftlik verisini tek `.tarlametri.json` dosyası olarak dışa/içe aktarma.

---

## 🏗️ Sistem Mimarisi

```text
TarlaMetri
├── UI Katmanı (React 19 + TypeScript + Tailwind CSS 4)
│   ├── layout/      → AppShell, Sidebar, PwaUpdatePrompt
│   ├── map/         → FarmMap (MapLibre GL), LayerSwitcher, MapPlaceSearch,
│   │                  PolygonDrawer (canlı kenar & sürüklenebilir köşe), LiveLocationControl
│   ├── fields/      → FieldList, FieldDetailSheet, GeoJsonImportModal,
│   │                  CropSeasonModal, LeaseConfigFields
│   ├── activities/  → ActivityTimeline, ActivityFormModal, ActivityDetailModal,
│   │                  PhotoPickerField, PhotoCompareModal
│   ├── soil/        → SoilAnalysisView, SoilAnalysisForm, SoilScoreCard
│   ├── weather/     → FieldWeatherCard (7 günlük tahmin, ilaçlama & sezonluk yağış)
│   ├── finance/     → FinanceDashboard, FinanceFormModal
│   ├── reports/     → ReportsDashboard, FilterBar, BackupManager
│   ├── auth/        → AuthModal (Giriş, Kayıt, Şifre Sıfırlama, İlk Açılış)
│   └── common/      → ConfirmDeleteModal (Silme Onay Penceresi)
├── Alan & Hesaplama Motoru (src/utils/)
│   ├── geoCalculations.ts      → Alan (dekar), merkez, kenar uzunluğu, parsel bölme, GPS nokta testi
│   ├── tkgmParser.ts           → GeoJSON, KML ve SHAPE (.zip) parsel ayrıştırıcı
│   ├── rotationAdvisor.ts      → Münavebe (ekim nöbeti) risk ve aile analizi
│   ├── leaseCalculator.ts      → Sabit icar ve yüzdeli ortaklık payı hesaplayıcı
│   ├── activityCalculations.ts → Gübre doz/toplam dağıtımı, verim, PHI geri sayımı
│   ├── soilEvaluator.ts        → Türkiye standartları toprak skoru ve yıllar arası fark
│   ├── sprayingAdvisor.ts      → Saatlik ilaçlama uygunluk ve don uyarısı motoru
│   ├── profitCalculator.ts     → Tarla kârlılığı ve 1 kg başabaş maliyet analizi
│   ├── historyFilter.ts        → Birleşik kronolojik akış, filtreleme ve rapor özetleri
│   ├── exportReports.ts        → Türkçe uyumlu Excel/CSV ve A4 PDF rapor üreticisi
│   └── imageCompressor.ts      → Tarla fotoğrafları için istemci tarafı sıkıştırma
├── Servis & Harici API Katmanı (src/services/)
│   ├── weatherService.ts       → Open-Meteo Forecast & ERA5 Archive (30 dk/6 sa önbellekli)
│   ├── geocodingService.ts     → OpenStreetMap Nominatim (köy/ilçe arama & ters geocode)
│   └── syncService.ts          → Firebase Auth + Firestore çift yönlü senkronizasyon & silme kuyruğu
└── Yerel Veritabanı Katmanı (src/db/)
    └── database.ts             → Dexie 4 (IndexedDB): fields, crop_seasons, field_activities,
                                  soil_analyses, financial_records, weather_cache, sync_deletions
```

---

## 🛠️ Teknoloji Yığını

| Alan | Kullanılan Teknolojiler |
| --- | --- |
| **Frontend Çekirdeği** | [React 19](https://react.dev/), [TypeScript 5.8](https://www.typescriptlang.org/), [Tailwind CSS 4](https://tailwindcss.com/) |
| **Derleme & PWA** | [Vite 6](https://vite.dev/) & [vite-plugin-pwa](https://vite-pwa-org.netlify.app/) (Workbox Service Worker) |
| **Harita & Coğrafi Analiz** | [MapLibre GL JS 5](https://maplibre.org/), [Turf.js](https://turfjs.org/), `@tmcw/togeojson`, `shpjs` |
| **Yerel Veritabanı (Offline)** | [Dexie 4](https://dexie.org/) (`dexie-react-hooks`) — IndexedDB |
| **Bulut & Kimlik Doğrulama** | [Firebase 13](https://firebase.google.com/) (Email/Password Auth & Cloud Firestore) |
| **Hava & Konum Verisi** | [Open-Meteo API](https://open-meteo.com/) (Forecast + ERA5 Historical) & OpenStreetMap Nominatim |
| **İkonlar** | [Lucide React](https://lucide.dev/) |
| **Test Altyapısı** | [Vitest 3](https://vitest.dev/), React Testing Library, `fake-indexeddb`, `jsdom` (**34 test dosyası / 128 test**) |
| **Barındırma (Hosting)** | [Vercel](https://vercel.com/) (`vercel.json` PWA & SPA yönlendirme yapılandırması) |

---

## 🚀 Kurulum ve Geliştirme

### 1. Projeyi Klonlayın ve Bağımlılıkları Yükleyin

```bash
git clone https://github.com/Barisozknn/TarlaMetri.git
cd TarlaMetri
npm install
```

### 2. Ortam Değişkenlerini Ayarlayın (Opsiyonel — Bulut Eşitleme İçin)

Uygulama Firebase olmadan da **%100 çevrimdışı (yerel IndexedDB)** olarak çalışır. Bulut senkronizasyonu ve hesap girişi için `.env.example` dosyasını `.env.local` olarak kopyalayıp kendi Firebase Web App bilgilerinizi girin:

```env
VITE_FIREBASE_API_KEY=your_api_key
VITE_FIREBASE_AUTH_DOMAIN=your-project.firebaseapp.com
VITE_FIREBASE_PROJECT_ID=your-project
VITE_FIREBASE_STORAGE_BUCKET=your-project.firebasestorage.app
VITE_FIREBASE_MESSAGING_SENDER_ID=your_sender_id
VITE_FIREBASE_APP_ID=your_app_id
```

### 3. Geliştirme, Test ve Derleme Komutları

```bash
# Geliştirme sunucusunu başlat (http://localhost:5173)
npm run dev

# Tüm birim ve bileşen testlerini çalıştır (128 test)
npm test

# TypeScript tip kontrolü
npm run typecheck

# Üretim derlemesi (TypeScript + Vite + PWA Service Worker)
npm run build

# Üretim paketini yerelde önizle
npm run preview
```

---

## ☁️ Vercel & Firebase Yayınlama

1. **Vercel Ortam Değişkenleri:** Project Settings → Environment Variables bölümüne `.env.local` içindeki 6 adet `VITE_FIREBASE_*` değişkenini ekleyin.
2. **Firestore Güvenlik Kuralları:** Proje içindeki [firebase/firestore.rules](firebase/firestore.rules) kurallarını Firebase Console → Firestore Database → Rules alanına yapıştırıp yayınlayın.
3. **Yetkili Alan Adı:** Firebase Console → Authentication → Settings → Authorized domains listesine Vercel alan adınızı ekleyin.

---

<div align="center">
  <sub>Türkiye çiftçileri için modern, hızlı ve çevrimdışı öncelikli tarım yönetimi — <strong>TarlaMetri</strong></sub>
</div>
