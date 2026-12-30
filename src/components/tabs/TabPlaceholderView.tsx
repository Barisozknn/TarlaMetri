import {
  MapPin,
  Upload,
  Layers,
  Navigation,
  Sprout,
  Droplets,
  FlaskConical,
  CloudSun,
  BarChart3,
  Database,
  CheckCircle2,
} from 'lucide-react';
import { NAV_ITEMS } from '../../constants/navigation';
import type { TabId } from '../../types';

interface TabPlaceholderViewProps {
  tabId: TabId;
  searchQuery: string;
  onNavigate: (tab: TabId) => void;
}

const TAB_DETAILS: Record<
  TabId,
  {
    badge: string;
    headline: string;
    summary: string;
    features: { title: string; detail: string }[];
  }
> = {
  map: {
    badge: 'Aşama 2 & 3 Hazırlığı',
    headline: 'Uydu Haritası, Parsel Sınırları ve Canlı Konum (Mavi Nokta)',
    summary:
      'Aşama 2 itibarıyla burada Esri Uydu + Hibrit haritası, yakınlaştırma/kaydırma kontrolleri, canlı GPS mavi noktası ve TKGM GeoJSON parsel sınırlarınız tam ekran görünecek.',
    features: [
      {
        title: 'Hibrit Uydu Görünümü',
        detail: 'Esri World Imagery + OpenStreetMap köy/yol etiketleri ile ücretsiz uydu altlığı.',
      },
      {
        title: 'Anlık GPS Mavi Nokta',
        detail: 'Tarlaya girdiğinizde konumunuzu canlı gösterir ve hangi tarlada olduğunuzu algılar.',
      },
      {
        title: 'İşaretli Kendi Tarlalarınız',
        detail: 'TKGM GeoJSON yüklediğinizde tarlalarınız renkli, isimli ve dekar etiketli görünür.',
      },
    ],
  },
  fields: {
    badge: 'Aşama 3 & 4 Hazırlığı',
    headline: 'Tarlalarım ve TKGM GeoJSON / KML Yönetimi',
    summary:
      'Parsel Sorgu üzerinden indirdiğiniz GeoJSON veya KML dosyalarını sürükleyip bırakarak tarlalarınızı otomatik ada/parsel ve dekar hesabıyla ekleyeceksiniz.',
    features: [
      {
        title: 'Otomatik TKGM Okuma',
        detail: 'İl, ilçe, mahalle, ada, parsel ve tapu alanı GeoJSON dosyasından otomatik alınır.',
      },
      {
        title: 'Özel İsim ve Sahiplik Tipi',
        detail: 'Kendi tarlanız, kiralık veya komşu/referans parsel ayrımı yapılabilir.',
      },
      {
        title: 'Sezonluk Ürün Seçimi',
        detail: 'Buğday, ayçiçeği, mısır, yonca ve özel ürün tanımlama desteği.',
      },
    ],
  },
  activities: {
    badge: 'Aşama 5 & 7 Hazırlığı',
    headline: 'Gübre, İlaç, Ekim ve Hasat İşlem Geçmişi',
    summary:
      'Her tarlanıza uyguladığınız gübre çeşidi/miktarı, ilaçlama zamanı, ekim ve hasat verim kayıtlarını tarih aralığına göre filtreleyip kronolojik olarak izleyeceksiniz.',
    features: [
      {
        title: 'Çift Yönlü Gübre Hesabı',
        detail: 'Toplam kg veya dekar başına kg girdiğinizde diğer değer otomatik hesaplanır.',
      },
      {
        title: 'İlaçlama & Bekleme Süresi',
        detail: 'İlaç çeşidi, doz, hedef zararlı ve hasat bekleme (PHI) günü takibi.',
      },
      {
        title: 'Tarih Aralığı Filtresi',
        detail: 'Son 30 gün, bu yıl, geçmiş sezonlar veya özel iki tarih arasında anlık süzme.',
      },
    ],
  },
  soil: {
    badge: 'Aşama 6 Hazırlığı',
    headline: 'Toprak Analizi Değerleri ve Otomatik Yorumlama',
    summary:
      'Tarlanıza yaptırdığınız laboratuvar sonuçlarını girerek pH, organik madde, fosfor, potasyum, kireç ve tuzluluk değerlerini Türkiye standartlarına göre takip edeceksiniz.',
    features: [
      {
        title: '7 Temel Türkiye Parametresi',
        detail: 'pH, Organik Madde, Fosfor, Potasyum, Kireç, Tuzluluk (EC) ve Bünye.',
      },
      {
        title: 'Renkli Durum Etiketleri',
        detail: 'Düşük, ideal ve yüksek değerler anında anlaşılır uyarılarla gösterilir.',
      },
      {
        title: 'Yıllar Arası Karşılaştırma',
        detail: 'Aynı tarlanın geçmiş ve yeni analizlerini yan yana kıyaslama.',
      },
    ],
  },
  satellite: {
    badge: 'Faz 6',
    headline: 'Uydu & Bitki Sağlığı (Sentinel-2 L2A)',
    summary:
      'Ücretsiz Sentinel-2 uydu verileriyle NDVI, Su Stresi (NDMI), Azot (NDRE) ve Gerçek Uydu (RGB) katmanlarını takip edin.',
    features: [
      {
        title: 'Tek Tıkla Toplu Sağlık Taraması',
        detail: 'Tüm tarlaları zayıftan güçlüye sıralar ve ani düşüş alarmlarını öne çıkarır.',
      },
      {
        title: 'Bulut & Kenar Pikseli Koruması',
        detail: 'SCL bandı ve -8m iç tampon ile sahte düşük skorları engeller.',
      },
      {
        title: 'İki Tarih Kıyaslama & İşlem Trendi',
        detail: 'Gübreleme/sulama öncesi ve sonrası değişimi tek grafikte kıyaslar.',
      },
    ],
  },
  weather: {
    badge: 'Aşama 9 Hazırlığı',
    headline: 'Ücretsiz Tarla Hava Durumu & İlaçlama Uyarısı',
    summary:
      'Open-Meteo ücretsiz API ile her tarlanızın kendi GPS koordinatına göre saatlik rüzgar, yağış, sıcaklık ve en uygun ilaçlama saatlerini göreceksiniz.',
    features: [
      {
        title: 'İlaçlama Uygunluk Skoru',
        detail: 'Rüzgar hızı ve yaklaşan yağmura göre yeşil/turuncu/kırmızı ilaçlama uyarısı.',
      },
      {
        title: '48 Saatlik En Uygun Pencere',
        detail: 'Önümüzdeki 2 gün içinde ilaçlama için en sakin saat aralıkları.',
      },
      {
        title: 'Çevrimdışı Önbellek',
        detail: 'Son güncellenen tahmin tarlada internet yokken de cihazda görüntülenir.',
      },
    ],
  },
  finance: {
    badge: 'Aşama 11 Hazırlığı',
    headline: 'Gelir - Gider ve Tarla Kârlılık Analizi',
    summary:
      'Mazot, tohum, gübre, ilaç giderleri ile ürün satış gelirlerini karşılaştırıp dekar başına net kazanç ve 1 kg başabaş üretim maliyetini izleyin.',
    features: [
      {
        title: 'Dekar Başı Net Kazanç',
        detail: 'Her tarlanın toplam gelir, gider ve dekar başına kârlılık sıralaması.',
      },
      {
        title: 'Ortak Gider Dağıtımı',
        detail: 'Toplu mazot veya genel masrafları seçili tarlalara dekar oranında bölün.',
      },
      {
        title: '1 kg Başabaş Maliyet',
        detail: 'Hasat verimine göre ürününüzün kilogram başı üretim maliyetini görün.',
      },
    ],
  },
  machinery: {
    badge: 'Faz 5 Hazırlığı',
    headline: 'Traktör & Makine Bakım ve Yakıt Defteri',
    summary:
      'Traktör ve ekipmanların çalışma saatini, yağ-filtre bakım periyotlarını, arıza/tamir masraflarını ve dekar başına ortalama mazot tüketimini takip edin.',
    features: [
      {
        title: 'Bakım Hatırlatıcı',
        detail: 'Çalışma saatine göre yaklaşan ve geciken yağ-filtre bakımlarını anında görün.',
      },
      {
        title: 'Dekara Mazot (L/da)',
        detail: 'Yakıt kayıtlarından sezonluk dekar başı ve saat başı mazot ortalamasını izleyin.',
      },
      {
        title: 'Finans Entegrasyonu',
        detail: 'Yakıt ve tamir masraflarını tek tıkla Gelir & Gider defterine yansıtın.',
      },
    ],
  },
  reports: {
    badge: 'Aşama 7 Hazırlığı',
    headline: 'Verim Karşılaştırması, Gübre Özeti ve Raporlama',
    summary:
      'Seçilen tarih aralığındaki toplam gübre tüketimini, tarlaların dekar başı verim performansını ve ürün rotasyonunu grafiklerle inceleyip PDF/Excel çıktısı alacaksınız.',
    features: [
      {
        title: 'Dekara Verim Sıralaması',
        detail: 'Hangi tarlanın dekar başına en yüksek verimi verdiğini tek bakışta görün.',
      },
      {
        title: 'Toplam Gübre & İlaç Özeti',
        detail: 'Sezon boyunca çeşide göre ne kadar gübre kullanıldığını otomatik toplar.',
      },
      {
        title: 'Ücretsiz PDF & Excel İndirme',
        detail: 'Türkçe karakter destekli CSV/Excel ve yazdırılabilir PDF tarla raporu.',
      },
    ],
  },
  settings: {
    badge: 'Aşama 8 & 10 Hazırlığı',
    headline: 'Yedekleme, PWA Kurulumu ve Supabase Bulut Bağlantısı',
    summary:
      'Verilerinizi cihazda ücretsiz saklayabilir, tek tıkla JSON yedeği alabilir ve Aşama 10 ile ücretsiz Supabase veritabanına bağlayarak telefon + bilgisayar arasında eşitleyebilirsiniz.',
    features: [
      {
        title: 'Supabase PostgreSQL & RLS',
        detail: 'Hazır SQL şeması ile güvenli kullanıcı girişi ve çoklu cihaz senkronizasyonu.',
      },
      {
        title: 'Tek Tıkla JSON Yedekleme',
        detail: 'Tüm tarla geometrilerini ve geçmiş kayıtları cihazınıza yedekleyip geri yükleyin.',
      },
      {
        title: 'PWA Telefona Kurulum',
        detail: 'Android ve iPhone ana ekranına eklenerek uygulama gibi çevrimdışı çalışır.',
      },
    ],
  },
};

export function TabPlaceholderView({
  tabId,
  searchQuery,
  onNavigate,
}: TabPlaceholderViewProps) {
  const navItem = NAV_ITEMS.find((i) => i.id === tabId) ?? NAV_ITEMS[0];
  const detail = TAB_DETAILS[tabId];
  const Icon = navItem.icon;

  if (tabId === 'map') {
    return (
      <div className="relative flex h-full w-full flex-col items-center justify-center overflow-hidden bg-gradient-to-br from-emerald-950 via-emerald-900 to-stone-900 p-4 text-white sm:p-8">
        {/* Arka Plan Harita Izgara Dokusu */}
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-0 opacity-15"
          style={{
            backgroundImage:
              'linear-gradient(to right, rgba(255,255,255,0.2) 1px, transparent 1px), linear-gradient(to bottom, rgba(255,255,255,0.2) 1px, transparent 1px)',
            backgroundSize: '40px 40px',
          }}
        />

        {/* Örnek Harita Kontrolleri Önizleme */}
        <div className="pointer-events-none absolute right-4 top-4 hidden flex-col gap-2 sm:flex">
          <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-white/10 text-emerald-100 backdrop-blur">
            <Layers className="h-5 w-5" />
          </div>
          <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-blue-500/30 text-blue-200 ring-1 ring-blue-400/50 backdrop-blur">
            <Navigation className="h-5 w-5" />
          </div>
        </div>

        <div className="relative z-10 w-full max-w-2xl rounded-3xl border border-white/15 bg-emerald-950/75 p-5 shadow-2xl backdrop-blur-md sm:p-8">
          <div className="mb-4 inline-flex items-center gap-2 rounded-full bg-emerald-500/20 px-3 py-1 text-xs font-semibold text-emerald-200 ring-1 ring-emerald-400/30">
            <MapPin className="h-3.5 w-3.5 text-amber-300" />
            <span>{detail.badge}</span>
          </div>

          <h2 className="text-xl font-bold tracking-tight text-white sm:text-2xl">
            {detail.headline}
          </h2>
          <p className="mt-2 text-sm leading-relaxed text-emerald-100/80">
            {detail.summary}
          </p>

          <div className="mt-5 grid grid-cols-1 gap-3 sm:grid-cols-3">
            {detail.features.map((feat) => (
              <div
                key={feat.title}
                className="rounded-2xl border border-white/10 bg-white/5 p-3.5"
              >
                <p className="text-xs font-semibold text-amber-300">{feat.title}</p>
                <p className="mt-1 text-xs leading-relaxed text-emerald-100/75">
                  {feat.detail}
                </p>
              </div>
            ))}
          </div>

          <div className="mt-6 flex flex-wrap items-center gap-2.5">
            <button
              type="button"
              onClick={() => onNavigate('fields')}
              className="inline-flex items-center gap-2 rounded-xl bg-amber-400 px-4 py-2.5 text-sm font-semibold text-emerald-950 shadow-sm transition hover:bg-amber-300"
            >
              <Upload className="h-4 w-4" />
              Tarlalarım Sekmesine Geç
            </button>
            <button
              type="button"
              onClick={() => onNavigate('settings')}
              className="inline-flex items-center gap-2 rounded-xl border border-white/20 bg-white/10 px-4 py-2.5 text-sm font-medium text-white transition hover:bg-white/15"
            >
              <Database className="h-4 w-4" />
              Bulut & Yedekleme
            </button>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="mx-auto max-w-5xl space-y-5">
      {searchQuery.trim() && (
        <div className="rounded-xl border border-amber-200 bg-amber-50 px-4 py-2.5 text-sm text-amber-900">
          Arama filtresi aktif: <strong className="font-semibold">"{searchQuery}"</strong>
        </div>
      )}

      {/* Üst Özet Kartı */}
      <section className="rounded-2xl border border-stone-200 bg-white p-5 shadow-xs sm:p-6">
        <div className="flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between">
          <div className="flex items-start gap-3.5">
            <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl bg-emerald-100 text-emerald-800">
              <Icon className="h-6 w-6" aria-hidden="true" />
            </div>
            <div>
              <span className="inline-flex items-center rounded-full bg-emerald-50 px-2.5 py-0.5 text-xs font-semibold text-emerald-700 ring-1 ring-emerald-200">
                {detail.badge}
              </span>
              <h2 className="mt-1.5 text-lg font-bold tracking-tight text-stone-900 sm:text-xl">
                {detail.headline}
              </h2>
              <p className="mt-1 text-sm leading-relaxed text-stone-600">
                {detail.summary}
              </p>
            </div>
          </div>
        </div>
      </section>

      {/* Modül Özellik Kartları */}
      <section className="grid grid-cols-1 gap-4 md:grid-cols-3">
        {detail.features.map((feat) => (
          <article
            key={feat.title}
            className="rounded-2xl border border-stone-200 bg-white p-5 shadow-xs transition hover:border-emerald-300"
          >
            <div className="flex items-center gap-2 text-emerald-700">
              <CheckCircle2 className="h-4 w-4 shrink-0" aria-hidden="true" />
              <h3 className="text-sm font-semibold text-stone-900">{feat.title}</h3>
            </div>
            <p className="mt-2 text-sm leading-relaxed text-stone-600">{feat.detail}</p>
          </article>
        ))}
      </section>

      {/* Hızlı Geçiş Kartları */}
      <section className="rounded-2xl border border-stone-200 bg-stone-100/70 p-4 sm:p-5">
        <p className="text-xs font-semibold uppercase tracking-wider text-stone-500">
          Diğer Sekmelere Hızlı Geçiş
        </p>
        <div className="mt-3 grid grid-cols-2 gap-2 sm:grid-cols-4">
          {[
            { id: 'map' as TabId, label: 'Uydu Haritası', icon: MapPin },
            { id: 'fields' as TabId, label: 'Tarlalarım', icon: Sprout },
            { id: 'activities' as TabId, label: 'Gübre & İlaç', icon: Droplets },
            { id: 'soil' as TabId, label: 'Toprak Analizi', icon: FlaskConical },
            { id: 'weather' as TabId, label: 'Hava & İlaçlama', icon: CloudSun },
            { id: 'reports' as TabId, label: 'Verim Raporu', icon: BarChart3 },
            { id: 'settings' as TabId, label: 'Supabase & Yedek', icon: Database },
          ]
            .filter((item) => item.id !== tabId)
            .slice(0, 4)
            .map((shortcut) => {
              const ShortcutIcon = shortcut.icon;
              return (
                <button
                  key={shortcut.id}
                  type="button"
                  onClick={() => onNavigate(shortcut.id)}
                  className="flex items-center gap-2 rounded-xl border border-stone-200 bg-white px-3 py-2.5 text-left text-xs font-medium text-stone-700 transition hover:border-emerald-400 hover:text-emerald-800"
                >
                  <ShortcutIcon className="h-4 w-4 shrink-0 text-emerald-700" />
                  <span className="truncate">{shortcut.label}</span>
                </button>
              );
            })}
        </div>
      </section>
    </div>
  );
}
