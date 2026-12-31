<div align="center">

# 🌾 TarlaMetri

### Akıllı Tarla, Parsel, Tarımsal İşlem ve Çiftlik Yönetim Sistemi

**TKGM Parsel Sorgu (GeoJSON / KML / SHAPE) uyumlu etkileşimli uydu haritası, 4 katmanlı Sentinel-2 Uydu & Bitki Sağlığı merkezi (NDVI / NDMI / NDRE / RGB + GDD sıcaklık bazlı fenoloji),  
"Ne Eksem?" kârlılık simülatörü, toprak bazlı ürün uygunluğu & gübre danışmanı, sezonluk GDD & yağış takibi,  
ÇKS destekleri, makine/bakım defteri ve çevrimdışı (Offline-First) bulut senkronizasyonu ile çalışan modern tarım yönetim uygulaması.**

<br/>

![React](https://img.shields.io/badge/REACT-19-61DAFB?style=for-the-badge&logo=react&logoColor=black)
![TypeScript](https://img.shields.io/badge/TYPESCRIPT-5.8-3178C6?style=for-the-badge&logo=typescript&logoColor=white)
![Vite](https://img.shields.io/badge/VITE-6.3-646CFF?style=for-the-badge&logo=vite&logoColor=white)
![Tailwind CSS](https://img.shields.io/badge/TAILWIND_CSS-4.1-06B6D4?style=for-the-badge&logo=tailwindcss&logoColor=white)
![MapLibre GL](https://img.shields.io/badge/MAPLIBRE_GL-5.5-396CB2?style=for-the-badge&logo=maplibre&logoColor=white)
<br/>
![Firebase](https://img.shields.io/badge/FIREBASE-AUTH_&_FIRESTORE-FFCA28?style=for-the-badge&logo=firebase&logoColor=black)
![Cloudflare R2](https://img.shields.io/badge/CLOUDFLARE-R2_WORKERS-F38020?style=for-the-badge&logo=cloudflare&logoColor=white)
![Dexie](https://img.shields.io/badge/INDEXEDDB-DEXIE_4-10B981?style=for-the-badge&logo=databricks&logoColor=white)
![Capacitor](https://img.shields.io/badge/ANDROID_APK-CAPACITOR_9-3DDC84?style=for-the-badge&logo=android&logoColor=white)
![Vitest](https://img.shields.io/badge/VITEST-365_PASSED-6E9F18?style=for-the-badge&logo=vitest&logoColor=white)
![PWA](https://img.shields.io/badge/PWA-READY-5A0FC8?style=for-the-badge&logo=pwa&logoColor=white)
![Vercel](https://img.shields.io/badge/VERCEL-DEPLOYED-000000?style=for-the-badge&logo=vercel&logoColor=white)

<br/>

[🌐 Canlı Kullanım: tarla-metri.vercel.app →](https://tarla-metri.vercel.app) &nbsp;·&nbsp; [📱 Android Uygulaması (APK) İndir →](https://github.com/Barisozknn/TarlaMetri/releases/latest/download/TarlaMetri.apk)

</div>

---

<!--
## 📸 Ekran Görüntüleri
docs/screenshots/ klasörüne ekran görüntülerinizi ekledikten sonra bu yorum bloğunu açabilirsiniz:

<table>
  <tr>
    <th align="center">🗺️ Etkileşimli Uydu Haritası & NDVI</th>
    <th align="center">🚜 İşlemler, Fotoğraf Günlüğü & Geçmiş</th>
  </tr>
  <tr>
    <td><img src="docs/screenshots/01_harita.png" alt="Harita" width="100%"/></td>
    <td><img src="docs/screenshots/02_islemler.png" alt="İşlemler" width="100%"/></td>
  </tr>
  <tr>
    <th align="center">🌦️ Hava Durumu, GDD & Sezonluk Yağış</th>
    <th align="center">💰 Gelir-Gider, ÇKS & Ne Eksem? Simülatörü</th>
  </tr>
  <tr>
    <td><img src="docs/screenshots/03_hava.png" alt="Hava ve İlaçlama" width="100%"/></td>
    <td><img src="docs/screenshots/04_finans.png" alt="Gelir ve Gider" width="100%"/></td>
  </tr>
</table>
-->

## ✨ Temel Özellikler

### 🗺️ Etkileşimli Uydu Haritası & TKGM Parsel Yönetimi
- **Çoklu Harita Katmanları:** Esri **Hibrit Uydu** (yerleşim etiketli), **Saf Uydu** ve **OpenStreetMap Sokak & Arazi** katmanları arasında tek tıkla geçiş ve haritayı kuzeye hizalayan **pusula kontrolü**.
- **Harita Üzeri Canlı Uydu Katmanı (4 Katman + Sezon Filmi + Parsel Odak Maskesi):**
  - Harita üstünde tek tıkla **NDVI (Bitki Canlılığı)**, **Su & Nem Stresi (NDMI)**, **Azot & Klorofil (NDRE)** ve **Gerçek Uydu (RGB)** katmanlarına geçme, şeffaflık ayarı ve **A/B iki tarih görsel kıyaslama**,
  - Bir sonraki uydu karesini arka planda önden yükleyen (`N+1` önyükleme) **yükleme-duyarlı sezon filmi oynatıcısı** ve yalnızca kendi parsellerini netleştirip çevreyi karartan **üçgenlemeli parsel odak maskesi**,
  - Mobilde haritayı kapatmayan ince alt kontrol çubuğu + genişletilebilir ayar çekmecesi.
- **TKGM Parsel Sorgu Entegrasyonu:** `parselsorgu.tkgm.gov.tr` üzerinden indirilen **GeoJSON**, **JSON**, **KML** ve **SHAPE (.zip)** dosyalarını çoklu yükleme, doğrudan metin yapıştırma ve tapu alan/ada/parsel bilgilerini otomatik okuma.
- **Gelişmiş Elle Çizim, Parsel Bölme & Yeniden Birleştirme:**
  - Harita üzerinde dokunarak sınır çizme, **canlı dekar (dönüm)**, **kenar uzunlukları (metre)** ve **toplam çevre** ölçümü,
  - Mobil ve masaüstünde **köşeleri sürükleyerek** ince ayar yapma,
  - Mevcut bir parseli çizgiyle **2 alt parsele bölme** ve bölünmüş parçaları tüm sezon, işlem, toprak analizi ve finans kayıtlarını koruyarak tek tıkla **yeniden birleştirme**.
- **Yerleşim Arama & Performanslı Poligon Etiketleri:** Ücretsiz OpenStreetMap Nominatim ile Türkiye içi köy/mahalle/ilçe arama, 60+ parselde görünür alan bazlı akıllı DOM etiketleme ve canlı **Ürün Renk Lejandı**.
- **Canlı GPS Konum, Yön Oku & "Hangi Tarlamdayım?" Tespiti:** Sabit dururken GPS titremesini (jitter) engelleyen dinamik filtreleme, yürüyüş/traktör hareketinde pürüzsüz dönen **canlı yön oku (heading/bearing)**, doğruluk halkası ve içinde bulunulan tarlayı otomatik algılayarak hızlı işlem açma.

### 🛰️ Uydu & Bitki Sağlığı Komuta Merkezi (Sentinel-2 L2A + GDD Fenoloji)
- **4 Ücretsiz Sentinel-2 L2A Katmanı (Planetary Computer STAC & TiTiler):** **Bitki Canlılığı (NDVI — 10m)**, **Su & Nem Stresi (NDMI — 20m)**, **Azot & Klorofil (NDRE — 20m)** ve gözle doğrulama için **Gerçek Uydu (RGB — 10m)**; tüm sayısal ve görsel sorgularda ESA **Processing Baseline 04.00+ (`-1000` DN)** radyometrik ofset düzeltmesi otomatik uygulanır.
- **Parsel Üstü Bulut/Gölge Koruması (SCL) & Akıllı 10 Geçiş Sınırı:** Bölgesel bulut sınırı kış geçişlerini kaçırmamak için `%55` (yedek `%75`) tutulur; gerçek eleme ESA Sen2Cor **`SCL` sınıf histogramı** ile tam parsel içinde yapılır. Bulutlu geçişler kıyaslama/alarmlardan otomatik dışlanır, son geçiş bulutluysa **Son Temiz (Bulutsuz) Geçiş** ayrıca sunulur, grafiğe **Bulutlu geçişleri gizle** filtresi eklenir ve cihaz önbelleğinde tarla başına en güncel **10 uydu geçişi** tutulup eskiler otomatik temizlenir.
- **GDD (Büyüme Derece Günü) Sıcaklık Bazlı Fenoloji Yorumu:** Open-Meteo arşiv günlük sıcaklıklarıyla uydu geçiş tarihine kadar biriken gerçek GDD (`Miller et al. / Zadoks`, `USDA / Abendroth`, `BBCH`, `FAO`) hesaplanarak her tarla ekim dönemindeki biyolojik evresine göre değerlendirilir (*Aralık'ta yeni çıkış vs Mayıs'ta başaklanma* ayrımı; hasat sonrası, nadas ve doğal sararma dönemlerinde yalancı düşüş alarmı bastırılır).
- **Seyrek Örtü `NDMI` Koruması & Küçük Parsel 20m Hassasiyeti:** Bitki örtüsü seyrekken (`NDVI < 0,30` veya nadas/erken çıkış) `NDMI` için şeffaf toprak yüzey nemi şerhi gösterilir; `10m` bantta `-8m`, küçük parsellerin (`< 8 da`) `20m` bantlarında `-4m` / tam parsel akıllı kenar koruması ve `< 15 piksel` düşük piksel güvenilirlik notu uygulanır.
- **Tek Tıkla Tüm Tarlalar Taraması, İşlem Trendi & A/B Kıyaslama:** Tüm aktif tarlaları risk/düşüş sırasına göre tarama, ani düşüş alarm bandı, tarla seçimi için `Ürüne Göre` ve `Köy / Mevkii` filtreli **aramalı tarla seçici**, gübreleme/sulama/ilaçlama işaretçili birleşik gelişim grafiği ve iki tarih (Önce A / Sonra B) metrik fark kartları.

### 🌱 Arazi Kullanımı, Ekim Sezonları, Nadas & Münavebe
- **Tarla / Çayır / Mera Ayrımı & Nadas Desteği:** Parselleri **Tarla (Ürün Ekimi)**, **Çayır** veya **Mera** olarak sınıflandırma (TKGM tapu niteliğinden otomatik algılama); **Nadas** kaydı, geçmiş sezon (*hasat edilmiş*) ekleme ve ekimle birlikte tek adımda **taban gübresi** işleme.
- **Zengin Ürün Kataloğu & Özel Ürün:** Tahıllar (*Buğday, Arpa, Mısır, Çeltik, Yulaf, Tritikale, Çavdar*), Endüstri & Yağlı Tohumlar (*Ayçiçeği, Pamuk, Şeker Pancarı, Kanola, Soya, Aspir, Patates, Kuru Soğan, Sanayi Domatesi*), Baklagil & Yem (*Nohut, Mercimek, Fasulye, Yonca, Korunga, Fiğ, Yem Bezelyesi, Silajlık Mısır*), Bahçe & Çok Yıllık (*Zeytin, Fındık, Ceviz, Antep Fıstığı, Bağ, Elma, Kayısı*), **Nadas** ve sınırsız özel ürün ekleme.
- **Münavebe (Ekim Nöbeti) Uyarı Motoru:** Aynı tarlaya üst üste aynı ürün veya aynı botanik aile ekildiğinde hastalık/verim düşüşü risk uyarısı ve baklagil/nadas sonrası sonraki sezona **önceki ürün azot kredisi** hesabı.

### 🧭 "Ne Eksem?" Kârlılık & Ürün Karşılaştırma Simülatörü
- **Tarlaya Özel Çoklu Ürün Senaryoları:** `Tarlalarım` sekmesindeki `Ne Eksem? Simülatör` panelinde bir tarla için birden fazla ürünü aynı anda kıyaslama.
- **Agronomi + Ekonomi Birleşimi:** Toprak analizi (varsa), 81 il iklim/yağış kuşağı, **Kuru / Sulu tarım** tercihi, münavebe geçmişi, kiralık/ortakçılık şartları (tarla sahibi girdi masrafı katılım payı dahil) ve **ÇKS desteklerini** tek modelde birleştirir.
- **Çiftçinin Kendi Geçmişinden Akıllı İpuçları:** Geçmiş sezonlardaki kendi verim (`kg/da`), satış fiyatı (`TL/kg`) ve kategori bazlı dekar gider ortalamalarını tek tıkla simülasyona uygulama.
- **Duyarlılık & Risk Bandı Analizi:** Her ürün için **Kötü** (*Verim -%20, Fiyat -%15*), **Normal** ve **İyi** (*Verim +%15, Fiyat +%10*) senaryolarında dayanıklılık sınıfı, 1 kg başabaş satış fiyatı, kâr marjı ve Agronomi (%45) + Kârlılık (%55) bileşik denge skoru.

### 🧪 Toprak Verimlilik Analizleri, Ürün Uygunluğu & Gübre Danışmanı
- **Çoklu Laboratuvar Birim Dönüştürücü:** Farklı laboratuvar raporlarındaki Fosfor (`kg P₂O₅/da`, `ppm P₂O₅`, `ppm P`), Potasyum (`kg K₂O/da`, `ppm K₂O`, `ppm K`, `meq/100g`) ve Tuzluluk (`ECe mS/cm`, `µS/cm`, `1:1`, `1:2,5`, `% Toplam Tuz`) değerlerini otomatik TAGEM/FAO standartlarına dönüştürme; analiz eskilik ve tutarlılık uyarıları.
- **Kapsamlı Toprak Parametreleri & Yıllar Arası Karşılaştırma:** pH, organik madde, fosfor, potasyum, kireç, tuzluluk (EC), azot, yarayışlı kükürt (SO₄-S), mikro elementler (*Fe, Zn, Mn, Cu, B vb.*), bünye, etkili kök derinliği, drenaj ve eğim sınıflarının otomatik skorlanması (*İdeal / Dikkat / Kritik*) ve farklı yıllar için otomatik **Yıllar Arası Karşılaştırma** tablosu.
- **Bilimsel Ürün Uygunluk Motoru (Sys et al., 1993):** Toprak analizi, 81 il iklim/yağış kuşağı ve münavebe geçmişine göre tarla bitkileri ve çok yıllık bahçe ürünleri için şeffaf parametre kırılımlı **S1 / S2 / S3 / N** uygunluk sınıflandırması ve seçilen ürünü tek tıkla **"Ne Eksem?" Simülatörüne** aktarma.
- **Aşamalı Gübreleme Danışmanı & Reçete:** Hedef verim, kuru/sulu mod ve önceki ürün azot kredisine göre saf NPK ihtiyacı, her adımda ticari gübre seçilebilir **Taban / 1. Üst / 2. Üst / Potasyum** uygulama takvimi, 50 kg çuval adedi, toprak ıslah uyarıları, **yazdırılabilir A4 Gübreleme Reçetesi** ve önerilen adımı tek tıkla **İşlemler'e Gübreleme olarak kaydetme**.

### 🚜 Tarımsal İşlem Takibi & Fotoğraf / Gözlem Günlüğü
- **Tüm Tarımsal Operasyonlar:** **Ekim**, **Gübreleme** (dekara/toplam çift yönlü hesaplama ve çoklu tarlaya toplu uygulama), **İlaçlama** (PHI hasat bekleme süresi geri sayımı ve anlık hava notu ekleme), **Hasat & Verim** (kg/ton, kg satış fiyatı, otomatik gelir & ortaklık paylaşımı), **Sulama**, **Toprak İşleme** (ekipman seçimi: *Pulluk, Kazayağı, Diskaro, Rotovatör vb.*) ve **Gözlem & Fotoğraf**.
- **Tarla Fotoğraf Günlüğü & Sezon Kıyaslama:** Kamera veya galeriden otomatik sıkıştırmalı fotoğraf ekleme, etiketleme (*Çıkış Durumu, Hastalık/Zararlı, Don/Dolu Hasarı, Genel Gözlem, Hasat*), sezonlar arası **yan yana görsel kıyaslama**, düşük RAM tüketimli ayrıştırılmış depolama (`activity_photos`) ve isteğe bağlı **Cloudflare R2** harici bulut fotoğraf barındırma.
- **İşlem Detayı, Hızlı Tarla Arama & Silme Koruması:** Çok sayıda tarlada aranabilir tarla seçici, her kaydın detay/düzenleme ekranı ve tüm silme işlemlerinde **onay penceresi**.

### 🌦️ Hava Durumu, İlaçlama Uygunluğu & Sezonluk GDD / Yağış Analizi
- **Open-Meteo (ECMWF & ICON) Entegrasyonu:** Her tarlanın tam koordinatına özel saatlik ve 7 günlük hava tahmini, rüzgâr hızı/yönü, nem ve **zirai don uyarısı**.
- **İlaçlama Uygunluk Analizi:** Rüzgâr, yağış olasılığı ve sıcaklığa göre saatlik ilaçlama uygunluk pencereleri ve tek tıkla hava notuyla ilaçlama kaydı başlatma.
- **Sezonluk GDD (Büyüme Derece Günü) & Fenoloji Takibi:** Open-Meteo ERA5 geçmiş hava arşiviyle ürün bazlı kümülatif GDD hesabı, anlık fenolojik evre (*Çıkış, Kardeşlenme, Sapa Kalkma, Başaklanma, Tane Dolumu, Hasat*), olgunlaşmaya tahmini kalan gün ve evreye özel tarla tavsiyeleri.
- **Sezonluk Yağış & Kümülatif İklim Grafiği:** Ekim tarihinden (veya son 90 günden) bugüne toplam yağış (`mm`), son 30 gün yağışı, yağışlı gün sayısı, aylık dağılım ve çift eksenli **SVG kümülatif GDD & yağış eğrisi**.

### 💰 Gelir-Gider, Ortaklık / İcar & Tarım Destekleri (ÇKS)
- **Tarım Destekleri (ÇKS) Yönetimi:** `Gelir & Gider` sekmesindeki `Tarım Destekleri (ÇKS)` alt-sekmesinde *Temel Destek (Mazot & Gübre), Planlı Üretim, Fark Ödemesi (Prim), Sertifikalı Tohum, Organik/İTU* kayıtları, tüm uygun tarlalara toplu destek oluşturma, durum takibi (*Planlandı → Başvuruldu → Onaylandı → Ödendi*) ve ödeme alındığında tek tıkla **Gelir & Gider defterine aktarma**.
- **Kiralık Tarlalarda Ortaklık & İcar Hesaplayıcı:** Sabit kira (*TL/yıl* veya *TL/da*) ya da ürün paylaşım oranı (*%25, %33, %50 gibi*) tanımlandığında hasatta tarla sahibinin payını ve çiftçinin net kazancını otomatik hesaplama ve **Kira (İcar)** giderini Gelir & Gider'e işleme.
- **Kârlılık & Başabaş Analizi:** Tarla ve sezon bazlı toplam gelir, toplam gider, net kâr/zarar, **dekar başı net kazanç (TL/da)** ve **1 kg başabaş üretim maliyeti (TL/kg)**.

### 🚜 Makine, Traktör & Bakım Defteri
- **Makine Parkı, Traktör Rengi & Periyodik Bakım Hatırlatıcı:** Traktör (opsiyonel özel **traktör renk seçimi** ve renkli simge gösterimiyle), biçerdöver, pülverizatör, mibzer, sulama pompası ve ekipmanlar için `saat` / `km` / `yıl` (traktör ve biçerdöver dışındaki ekipmanlar için yıllık bakım periyodu) sayaç takibi ve **Yaklaşan / Gecikmiş Yağ-Filtre Bakım Uyarıları**.
- **Mazot, Bakım & Onarım Günlüğü:** Litre ve birim fiyatlı yakıt, bakım ve arıza kayıtları; tarla bağlantısıyla **tarla başı ve dekar başı mazot tüketimi (L/da)**, saat başı ortalama tüketim (L/saat) ve tek tıkla **Gelir & Gider'e otomatik gider kaydı**.

### 📊 Raporlama, Saf NPK, Sezon Kıyaslama, Excel (.xlsx) & PDF Çıktıları
- **Saf NPK Gübre Bütçesi:** Standart ve özel formüllü gübrelerden verilen **Saf Azot (N), Fosfor (P₂O₅) ve Potasyum (K₂O)** miktarlarını `kg/da` ve toplam `kg` olarak tarla detayında ve raporlarda otomatik hesaplar.
- **Sezonlar Arası Yan Yana Kıyaslama:** Aynı tarlanın iki farklı sezonundaki verim (`kg/da`), toplam yağış (`mm`), saf gübre, maliyet ve net kâr değerlerini artış/azalış yüzdeleriyle tek tabloda karşılaştırır.
- **Özelleştirilebilir Rapor Dışa Aktarma Merkezi:** İşletme adı ve rapor bölümleri seçilerek;
  - **Çok Sayfalı Biçimlendirilmiş Excel (`.xlsx`)** (`ExcelJS` — özet, kârlılık, aylık nakit akışı, NPK ve detaylı listeler),
  - **Doğrudan İndirilebilir Vektör Grafikli PDF** (`pdfmake` — Türkçe tam uyumlu, KPI kartları ve çubuk grafikler),
  - Türkçe karakter (UTF-8 BOM, `;` ayırıcılı) uyumlu **CSV** ve yazdırılabilir **A4 Rapor** üretimi.
- **Büyük Veri & Filtreleme:** Tarih aralığı, tarla, işlem türü, ürün ve metin aramasına göre filtreleme; yüksek kayıt sayılarında aşamalı listeleme ve akıcı kaydırma desteği.

### ☁️ Çevrimdışı Öncelikli Mimari, Artımlı Bulut Eşitleme, KVKK & Güvenlik
- **🌙 Karanlık Mod (Dark Mode):** Üst çubuktan ve Ayarlar sekmesinden tek dokunuşla geçiş yapılan, `theme-init.js` ile açılış parlamasını önleyen kalıcı koyu tema.
- **IndexedDB (Dexie 4 — v7) & Depolama Sağlığı:** Tüm veriler cihazda yerel olarak saklanır; internetin çekmediği tarlalarda kesintisiz çalışır. Fotoğraflar ayrı blob tablosunda tutulur, kalıcı depolama (`navigator.storage.persist`) istenir ve Ayarlar'da doluluk göstergesi sunulur.
- **Kota Dostu Artımlı (Delta) Firebase Senkronizasyonu:** 8 veri koleksiyonu (`fields`, `crop_seasons`, `field_activities`, `soil_analyses`, `financial_records`, `subsidy_records`, `machines`, `machine_logs`) `updatedAt` imleciyle artımlı, çift yönlü (`Last-Write-Wins`) eşitlenir; silmeler tombstone kaydıyla tüm cihazlara aktarılır.
- **Cloudflare R2 Fotoğraf Depolama (Opsiyonel):** Firebase Auth ID Token (RS256/JWKS) doğrulamalı, dosya başlığı (magic-byte) kontrollü, kullanıcı izolasyonlu (`users/{uid}/...`) ve kullanıcı kota korumalı harici fotoğraf servisi.
- **KVKK Aydınlatma, Kullanım Koşulları & Güvenlik Sertleştirmesi:** 6698 sayılı KVKK kapsamında ilk açılış/giriş aydınlatma ve onay akışı, erişilebilir `gizlilik.html` ve `kullanim-kosullari.html` yasal sayfaları, Ayarlar ekranında doğrudan destek/başvuru e-postası (`tarlametri@gmail.com`); yerel önbelleği, bulut verilerini veya kullanıcı hesabını tek yerden kalıcı silme hakları; sıkılaştırılmış **CSP / HSTS** başlıkları (`vercel.json`), şema doğrulamalı **Firestore güvenlik kuralları** (`firebase/firestore.rules`) ve güvenli taşınabilir yedekleme (`.tarlametri.json` v3).
- **PWA & Sürüm Güncelleme Bildirimi:** Harita karoları için Workbox önbellekleme, telefon/bilgisayara kurulum ve yeni sürüm yayınlandığında tek tıkla **Yenile** bildirimi.

### 📱 Android Mobil Uygulaması (Capacitor 9 APK & Ücretsiz OTA Güncelleme)
- **Bağımsız Android Uygulaması (`com.tarlametri.app` — v1.1.0):** Mevcut React/Vite kod tabanı üzerine kurulu Capacitor 9 Android uygulaması; Chrome'a bağlı kalmadan tam ekran çalışır, kurulduğu andan itibaren çevrimdışı (IndexedDB + yerel varlıklar) açılır ve yumuşatılmış köşeli/adaptif yeni **Altın Başak & Neon Tarla** uygulama ikonu ile koyu orman yeşili açılış ekranı sunar.
- **Native Donanım, Güvenli Alan & Paylaşım Köprüleri:** Android yerel GPS izin ve konum takibi (`@capacitor/geolocation`), yerel kamera ve galeri seçici (`@capacitor/camera`), PDF / Excel / CSV / HTML rapor ve `.tarlametri.json` yedekleri için yerel **Kaydet & WhatsApp Paylaş** menüsü (`@capacitor/filesystem` + `@capacitor/share`), çentik/durum çubuğu (safe-area) uyumlu üst bar ve tarla arama pencereleri (`@capacitor/status-bar`) ve Android donanım/kaydırma **Geri tuşu** desteği (`@capacitor/app`).
- **Ücretsiz Otomatik Canlı Güncelleme (Self-Hosted OTA):** Her `git push` sonrası Vercel `npm run build:ota` ile SHA-256 doğrulamalı `/ota/manifest.json` ve `/ota/bundle.zip` üretir. Kurulu Android APK'ları `@capgo/capacitor-updater` ile **eski APK'yı silmeden / yeni APK indirmeden** arka planda güncellenir (`builtinMinimum` sürüm uyumlu, hatalı güncellemede otomatik geri alma korumalı; Ayarlar'dan manuel *Güncellemeleri Denetle* destekli).
- **Cihaza Duyarlı İndirme & Bulut APK Derleme:** Web sitesindeki *Android APK İndir* butonları yalnızca Android mobil tarayıcılarda görünür (bilgisayar ve iOS'ta gizli; kurulu APK içindeyse yerini sürüm ve güncelleme kontrol paneline bırakır). İmzalı Release APK'lar `.github/workflows/android-apk.yml` üzerinden otomatik derlenip GitHub Releases üzerinde yayınlanır.

---

## 🏗️ Sistem Mimarisi

```text
TarlaMetri
├── UI Katmanı (React 19 + TypeScript + Tailwind CSS 4)
│   ├── layout/      → AppShell, Sidebar, PwaUpdatePrompt, NativeUpdatePrompt
│   ├── map/         → FarmMap (MapLibre GL), LayerSwitcher, MapPlaceSearch,
│   │                  NdviOverlayControl, PolygonDrawer, LiveLocationControl
│   ├── fields/      → FieldsTabContainer, FieldList, FieldDetailSheet, FieldNdviCard,
│   │                  CropProfitSimulatorPanel ("Ne Eksem?"), GeoJsonImportModal,
│   │                  CropSeasonModal, LeaseConfigFields
│   ├── activities/  → ActivityTimeline, ActivityFormModal, ActivityDetailModal,
│   │                  PhotoPickerField, PhotoCompareModal
│   ├── soil/        → SoilAnalysisView, SoilAnalysisForm, SoilScoreCard,
│   │                  SoilComparisonPanel, SoilAgronomyAdvisorPanel
│   ├── satellite/   → SatelliteHealthDashboard (4 katman, toplu tarama, GDD fenoloji, A/B kıyaslama)
│   ├── weather/     → FieldWeatherCard, SeasonalClimatePanel (GDD & Yağış),
│   │                  SprayingAlertBanner
│   ├── finance/     → FinanceTabContainer, FinanceDashboard, FinanceFormModal,
│   │                  SubsidyDashboard (ÇKS), SubsidyFormModal
│   ├── machinery/   → MachineryDashboard, MachineFormModal, MachineLogModal
│   ├── reports/     → ReportsDashboard, FilterBar, SeasonComparisonPanel,
│   │                  ReportExportModal (PDF/XLSX/CSV/Yazdır), BackupManager
│   ├── auth/        → AuthModal (Giriş, Kayıt, Şifre Sıfırlama, KVKK Onayı)
│   └── common/      → ConfirmDeleteModal, KvkkInfoModal, SearchableFieldPicker,
│                      AppErrorBoundary
├── Alan & Hesaplama Motoru (src/utils/)
│   ├── geoCalculations.ts       → Alan (dekar), merkez, kenar uzunluğu, parsel bölme/birleştirme, -8m/-4m iç tampon
│   ├── maskTriangulator.ts      → Harita parsel odak maskesi için deliksiz üçgenleme (earcut)
│   ├── gpsTracking.ts           → GPS titreme filtresi, hız/histerezis ve yön oku (bearing) motoru
│   ├── tkgmParser.ts            → GeoJSON, KML ve SHAPE (.zip) parsel ayrıştırıcı
│   ├── rotationAdvisor.ts       → Münavebe risk analizi ve önceki ürün azot kredisi
│   ├── leaseCalculator.ts       → Sabit icar ve yüzdeli ortaklık payı hesaplayıcı
│   ├── activityCalculations.ts  → Gübre doz/toplam dağıtımı, verim, PHI geri sayımı
│   ├── npkCalculator.ts         → Saf N / P₂O₅ / K₂O gübre bütçesi hesaplayıcı
│   ├── soilEvaluator.ts         → Türkiye standartları toprak skoru, mikro elementler & yıllar arası fark
│   ├── soilUnitConverters.ts    → Laboratuvar P, K ve EC birim dönüştürücü & tutarlılık kontrolleri
│   ├── cropSuitabilityEngine.ts → Sys et al. (1993) toprak + il iklimi + münavebe ürün uygunluk motoru
│   ├── fertilizerAdvisor.ts     → Aşamalı gübreleme takvimi, çuval hesabı ve toprak ıslah uyarıları
│   ├── cropProfitSimulator.ts   → "Ne Eksem?" kârlılık, maliyet, destek ve duyarlılık simülatörü
│   ├── gddCalculator.ts         → Ürün bazlı büyüme derece günü (GDD) ve fenolojik evre motoru
│   ├── satelliteAgronomy.ts     → GDD sıcaklık bazlı uydu fenoloji değerlendirmesi & seyrek örtü NDMI koruması
│   ├── sprayingAdvisor.ts       → Saatlik ilaçlama uygunluk ve zirai don uyarısı motoru
│   ├── profitCalculator.ts      → Tarla kârlılığı ve 1 kg başabaş maliyet analizi
│   ├── machineryCalculator.ts   → Bakım periyodu uyarıları, L/da ve L/saat yakıt analitiği
│   ├── seasonComparator.ts      → Sezonlar arası yan yana verim/iklim/kâr karşılaştırıcı
│   ├── historyFilter.ts         → Birleşik kronolojik akış, filtreleme ve rapor özetleri
│   ├── excelExportService.ts    → Çok sayfalı biçimlendirilmiş Excel (.xlsx) üreticisi (ExcelJS)
│   ├── pdfExportService.ts      → Vektör grafikli doğrudan indirilebilir PDF üreticisi (pdfmake)
│   ├── exportReports.ts         → CSV, A4 yazdırma ve gübreleme reçetesi üreticisi
│   ├── imageCompressor.ts       → Tarla fotoğrafları için istemci tarafı sıkıştırma
│   ├── backupService.ts         → Güvenli sürümlü (.tarlametri.json v3) yedekleme ve geri yükleme
│   ├── cloudSchemaLimits.ts     → İstemci/bulut alan sınırları ve kayıt sanitizasyonu
│   ├── kvkkConsent.ts           → KVKK aydınlatma metni ve onay yönetimi
│   ├── nativePlatform.ts        → Capacitor native GPS/kamera/paylaşım/Geri tuşu & Android tarayıcı köprüsü
│   └── storageHealth.ts         → Tarayıcı kalıcı depolama (persist) ve kota sağlığı
├── Servis & Harici API Katmanı (src/services/)
│   ├── weatherService.ts        → Open-Meteo Forecast & ERA5 Archive (önbellekli)
│   ├── ndviService.ts           → Microsoft Planetary Computer Sentinel-2 L2A (NDVI/NDMI/NDRE/RGB, Baseline 04.00+ ofset, SCL bulut)
│   ├── geocodingService.ts      → OpenStreetMap Nominatim (köy/ilçe arama & ters geocode)
│   ├── photoStorageService.ts   → Opsiyonel Cloudflare R2 fotoğraf yükleme/okuma/silme istemcisi
│   ├── nativeOtaUpdater.ts      → Capacitor APK için Vercel tabanlı SHA-256 doğrulamalı OTA güncelleyici
│   └── syncService.ts           → Firebase Auth + Firestore artımlı (delta) senkronizasyon & hesap silme
├── Yerel Veritabanı Katmanı (src/db/)
│   └── database.ts              → Dexie 4 (IndexedDB v7): fields, crop_seasons, field_activities,
│                                  activity_photos, soil_analyses, financial_records, subsidy_records,
│                                  machines, machine_logs, weather_cache, sync_deletions, sync_meta
├── Android Mobil & OTA Katmanı
│   ├── capacitor.config.ts      → Capacitor 9 yapılandırması (com.tarlametri.app, StatusBar, OTA ayarları)
│   ├── android/                 → Native Android Gradle projesi, izinler, ikonlar ve açılış ekranları
│   ├── scripts/generate-ota-bundle.mjs → Vercel build sonrası SHA-256 doğrulamalı OTA ZIP & manifest üreticisi
│   └── .github/workflows/android-apk.yml → GitHub Actions otomatik imzalı Release APK & Releases yayını
└── Bulut Altyapı & Güvenlik
    ├── firebase/firestore.rules → 8 koleksiyon için şema/tip/sınır doğrulamalı güvenlik kuralları
    └── cloudflare/r2-photo-worker/ → Firebase JWT (RS256) doğrulamalı R2 fotoğraf Worker'ı
```

---

## 🛠️ Teknoloji Yığını

| Alan | Kullanılan Teknolojiler |
| --- | --- |
| **Frontend Çekirdeği** | [React 19](https://react.dev/), [TypeScript 5.8](https://www.typescriptlang.org/), [Tailwind CSS 4](https://tailwindcss.com/) |
| **Derleme & PWA** | [Vite 6](https://vite.dev/) & [vite-plugin-pwa 2](https://vite-pwa-org.netlify.app/) (Workbox Service Worker) |
| **Android Mobil & OTA** | [Capacitor 9](https://capacitorjs.com/) (`android`, `app`, `camera`, `filesystem`, `geolocation`, `share`, `status-bar`) & [`@capgo/capacitor-updater`](https://github.com/Cap-go/capacitor-updater) (Self-Hosted OTA) |
| **Harita & Coğrafi Analiz** | [MapLibre GL JS 5](https://maplibre.org/), [Turf.js](https://turfjs.org/), `@tmcw/togeojson`, `shpjs` |
| **Uydu, Hava & Konum** | [Microsoft Planetary Computer](https://planetarycomputer.microsoft.com/) (Sentinel-2 L2A NDVI/NDMI/NDRE/RGB/SCL), [Open-Meteo API](https://open-meteo.com/) (Forecast + ERA5 GDD), OpenStreetMap Nominatim |
| **Rapor & Belge Üretimi** | [ExcelJS 4](https://github.com/exceljs/exceljs) (`.xlsx`), [pdfmake 0.3](http://pdfmake.org/) (PDF) |
| **Yerel Veritabanı (Offline)** | [Dexie 4](https://dexie.org/) (`dexie-react-hooks`) — IndexedDB (v7) |
| **Bulut & Kimlik Doğrulama** | [Firebase 13](https://firebase.google.com/) (Email/Password Auth & Cloud Firestore) |
| **Harici Fotoğraf Depolama** | [Cloudflare Workers & R2](https://developers.cloudflare.com/r2/) (`cloudflare/r2-photo-worker`, opsiyonel) |
| **İkonlar** | [Lucide React](https://lucide.dev/) |
| **Test Altyapısı** | [Vitest 5](https://vitest.dev/), React Testing Library, `fake-indexeddb`, `jsdom` (**59 test dosyası / 365 test**) |
| **Barındırma, CI & Güvenlik** | [Vercel](https://vercel.com/) (`vercel.json` CSP, HSTS, OTA CORS & PWA önbellek yapılandırması) & GitHub Actions / Releases (imzalı Android APK) |

---

## 🚀 Kurulum ve Geliştirme

### 1. Projeyi Klonlayın ve Bağımlılıkları Yükleyin

```bash
git clone https://github.com/Barisozknn/TarlaMetri.git
cd TarlaMetri
npm install
```

### 2. Ortam Değişkenlerini Ayarlayın (Opsiyonel — Bulut Eşitleme ve R2 İçin)

Uygulama Firebase ve R2 olmadan da **%100 çevrimdışı (yerel IndexedDB)** olarak çalışır. Bulut senkronizasyonu ve isteğe bağlı R2 fotoğraf depolaması için `.env.example` dosyasını `.env.local` olarak kopyalayıp değerlerinizi girin:

```env
VITE_FIREBASE_API_KEY=your_api_key
VITE_FIREBASE_AUTH_DOMAIN=your-project.firebaseapp.com
VITE_FIREBASE_PROJECT_ID=your-project
VITE_FIREBASE_STORAGE_BUCKET=your-project.firebasestorage.app
VITE_FIREBASE_MESSAGING_SENDER_ID=your_sender_id
VITE_FIREBASE_APP_ID=your_app_id

# Opsiyonel — Harici bulut fotoğraf deposu (Cloudflare R2 Worker)
VITE_PHOTO_UPLOAD_ENDPOINT=https://tarlametri-photos.your-subdomain.workers.dev/upload
```

### 3. Geliştirme, Test ve Derleme Komutları

```bash
# Geliştirme sunucusunu başlat (http://localhost:5173)
npm run dev

# Tüm birim, bileşen ve güvenlik testlerini çalıştır (59 dosya / 365 test)
npm test

# TypeScript tip kontrolü
npm run typecheck

# Üretim derlemesi (TypeScript + Vite + PWA Service Worker)
npm run build

# Üretim derlemesi + Android OTA canlı güncelleme paketi (dist/ota/manifest.json & bundle.zip)
npm run build:ota

# Güncel web çıktısını Capacitor Android projesine senkronize et
npm run cap:sync

# Üretim paketini yerelde önizle
npm run preview
```

---

## ☁️ Vercel, Firebase, Cloudflare R2 & Android APK Yayınlama

1. **Vercel Ortam Değişkenleri & OTA:** Project Settings → Environment Variables bölümüne `.env.local` içindeki 6 adet `VITE_FIREBASE_*` değişkenini (ve kullanıyorsanız `VITE_PHOTO_UPLOAD_ENDPOINT` adresini) ekleyin. `vercel.json` içindeki `npm run build:ota` komutu her yayında hem web/PWA sürümünü hem de Android OTA güncelleme paketini (`/ota/manifest.json` + `/ota/bundle.zip`) otomatik yayınlar.
2. **Firestore Güvenlik Kuralları:** Proje içindeki [firebase/firestore.rules](firebase/firestore.rules) dosyasındaki şema doğrulamalı kuralları Firebase Console → Firestore Database → Rules alanına yapıştırıp yayınlayın (veya `firebase deploy --only firestore:rules`).
3. **Yetkili Alan Adı & API Anahtarı Kısıtlamaları:** Firebase Console → Authentication → Settings → Authorized domains listesine Vercel alan adınızı ekleyin. Google Cloud Console → APIs & Services → Credentials üzerinde Firebase Web API anahtarınız için HTTP yönlendirici (Website restrictions) kısıtlaması kullanıyorsanız Android APK giriş/senkronizasyonu için `https://localhost/*` ve `https://localhost` adreslerini izinli listeye ekleyin.
4. **Cloudflare R2 Fotoğraf Worker'ı (Opsiyonel):** Fotoğrafları Firestore dışında R2 nesne deposunda barındırmak isterseniz `cloudflare/r2-photo-worker/wrangler.jsonc` içindeki `FIREBASE_PROJECT_ID`, `ALLOWED_ORIGINS` (Android APK için `https://localhost` dahil) ve R2 bucket ayarlarını güncelleyip `wrangler deploy` ile yayınlayın.
5. **Android Release APK (GitHub Actions):** Depo ayarlarında (`Settings → Secrets and variables → Actions`) 4 imzalama sırrını (`ANDROID_KEYSTORE_BASE64`, `ANDROID_KEYSTORE_PASSWORD`, `ANDROID_KEY_ALIAS`, `ANDROID_KEY_PASSWORD`) ve `VITE_*` ortam değişkenlerini tanımlayın. Yeni bir `v*` etiketi gönderildiğinde veya **Android APK Derle ve Yayınla** iş akışı manuel çalıştırıldığında imzalı `TarlaMetri.apk` otomatik derlenip GitHub Releases üzerinde yayınlanır; sonraki web değişiklikleri ise yeni APK gerektirmeden Vercel OTA üzerinden otomatik dağıtılır.

---

<div align="center">
  <sub>Türkiye çiftçileri için modern, hızlı ve çevrimdışı öncelikli tarım yönetimi — <strong>TarlaMetri</strong></sub>
</div>
