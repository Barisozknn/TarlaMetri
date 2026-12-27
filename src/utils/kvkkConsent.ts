export const KVKK_CONSENT_STORAGE_KEY = 'tarlametri_kvkk_consent_v1';
export const KVKK_POLICY_VERSION = '2026.3';

export const DATA_CONTROLLER_NAME = 'Barış Özkan';
export const DATA_CONTROLLER_TITLE =
  'Barış Özkan (TarlaMetri Bireysel Geliştiricisi — Türkiye)';
export const SUPPORT_CONTACT_EMAIL = 'tarlametri@gmail.com';
export const LEGAL_PUBLIC_PRIVACY_PATH = '/gizlilik.html';
export const LEGAL_PUBLIC_TERMS_PATH = '/kullanim-kosullari.html';

export interface KvkkConsentRecord {
  version: string;
  acceptedAt: string;
}

export interface LegalSection {
  title: string;
  items: string[];
}

export type KvkkSection = LegalSection;

export const KVKK_DISCLOSURE_SECTIONS: LegalSection[] = [
  {
    title: '1. Veri Sorumlusunun Kimliği ve İletişim',
    items: [
      `6698 sayılı Kişisel Verilerin Korunması Kanunu (KVKK) kapsamında veri sorumlusu: ${DATA_CONTROLLER_TITLE}.`,
      `KVKK kapsamındaki tüm talepleriniz, bilgi başvurularınız ve teknik destek için iletişim e-posta adresi: ${SUPPORT_CONTACT_EMAIL}.`,
      'TarlaMetri; çiftçilerin kendi parsel sınırlarını, ekim sezonlarını, tarımsal işlemlerini, toprak analizlerini ve gelir-gider kayıtlarını takip edebilmesi amacıyla geliştirilmiş, ticari amaç gütmeyen ücretsiz bir uygulamadır.',
    ],
  },
  {
    title: '2. İşlenen Kişisel Veriler ve Toplama Yöntemi',
    items: [
      'Hesap ve Kimlik Doğrulama Verileri: Yalnızca isteğe bağlı hesap oluşturmanız veya giriş yapmanız hâlinde e-posta adresiniz ve tek yönlü şifrelenmiş parola kaydınız işlenir. Ad-soyad, telefon numarası, T.C. kimlik numarası veya açık ev adresi talep edilmez.',
      'Tarımsal ve İşletme Kayıtları: Kendi eklediğiniz parsel sınırları (TKGM / elle çizim), ekim dönemleri, gübreleme, ilaçlama, hasat, toprak analizi, gelir-gider, ÇKS destek, makine/bakım kayıtları ve isteğe bağlı eklediğiniz tarla fotoğrafları yalnızca kişisel tarla takibiniz için saklanır.',
      'Anlık Konum (GPS) Verisi: Yalnızca haritada veya hava ekranında konum butonuna dokunduğunuzda anlık konumunuz cihaz içinde tarla tespiti ve hava durumu sorgusu amacıyla kullanılır; geçmiş konum kaydı tutulmaz ve sunucuya kaydedilmez.',
      'Toplama Yöntemi: Veriler, web sitesi (tarla-metri.vercel.app), PWA veya Android uygulaması üzerindeki formlar aracılığıyla elektronik ortamda ve otomatik yollarla toplanır.',
    ],
  },
  {
    title: '3. İşleme Amaçları ve Hukuki Sebepler (KVKK m. 5)',
    items: [
      'Kullanıcı hesabının oluşturulması, oturum güvenliğinin sağlanması, cihazlar arası senkronizasyon ve yedekleme hizmetinin sunulması (KVKK m. 5/2-c: bir sözleşmenin kurulması veya ifasıyla doğrudan doğruya ilgili olması).',
      'Uygulamanın teknik güvenliğinin, hata gideriminin ve destek taleplerinin yürütülmesi (KVKK m. 5/2-f: ilgili kişinin temel hak ve özgürlüklerine zarar vermemek kaydıyla veri sorumlusunun meşru menfaati).',
      'Yetkili kamu kurum ve kuruluşlarından gelebilecek bağlayıcı yasal taleplerin karşılanması (KVKK m. 5/2-ç: veri sorumlusunun hukuki yükümlülüğünü yerine getirebilmesi).',
      'Bulut eşitleme tamamen isteğe bağlıdır; kayıt olmadan tüm temel özellikleri %100 kendi cihazınızda (bulut aktarımı olmadan) kullanabilirsiniz.',
    ],
  },
  {
    title: '4. Saklanma Yeri, Alıcı Grupları ve Yurt Dışı Hizmet Sağlayıcıları (KVKK m. 8 & m. 9)',
    items: [
      'Kayıt Olmadan Kullanım: Tüm verileriniz yalnızca kendi cihazınızda (tarayıcı/uygulama IndexedDB deposunda) tutulur; geliştiriciye veya yurt dışı bulut veritabanlarına aktarılmaz.',
      'Gönüllü Hesap ve Bulut Senkronizasyonu: Hesap bağladığınızda metin ve sayısal tarla kayıtlarınız Google LLC (Firebase Authentication ve Cloud Firestore — ABD/AB sunucuları), isteğe bağlı yüklediğiniz tarla fotoğrafları Cloudflare, Inc. (Cloudflare R2 & Workers — küresel/yurt dışı altyapı) üzerinde HTTPS/TLS şifrelemesiyle saklanır. Web uygulaması ve OTA güncellemeleri Vercel Inc. (ABD/küresel CDN) üzerinden sunulur.',
      'Anonim Harita, Hava ve Uydu Sorguları: Hava tahmini ve geçmiş iklim verisi için yalnızca parsel merkez koordinatı Open-Meteo servisine, yer adı çözümlemesi için OpenStreetMap Nominatim / BigDataCloud servislerine, Uydu NDVI katmanı açıldığında parsel kapsam geometrisi Microsoft Planetary Computer (Sentinel-2) servisine kimlik bilginiz iletilmeden gönderilir; harita altlıkları Esri ArcGIS ve OpenStreetMap sunucularından yüklenir.',
      'Veri Minimizasyonu Uyarısı: Tarla adlarına, not alanlarına veya yüklediğiniz fotoğraflara üçüncü kişilere ait T.C. kimlik numarası, telefon numarası, kimlik belgesi veya özel nitelikli kişisel veriler eklememeniz gerekir.',
    ],
  },
  {
    title: '5. Çerezler (Cookies) ve Zorunlu Yerel Depolama Bilgilendirmesi',
    items: [
      'TarlaMetri reklam, pazarlama, profilleme veya üçüncü taraf analitik/izleme çerezi (Google Analytics, Meta Pixel vb.) kullanmaz.',
      'Yalnızca uygulamanın çevrimdışı çalışabilmesi, tema tercihinizin (aydınlık/karanlık mod) hatırlanması, oturumun açık kalması ve harita karolarının önbelleklenmesi için zorunlu teknik depolama (IndexedDB, localStorage ve önbellek) kullanılır.',
      'KVKK Çerez Uygulamaları Rehberi uyarınca yalnızca hizmetin çalışması için kesinlikle gerekli teknik depolama kullanıldığından ayrıca pazarlama çerez onayı istenmemektedir; bu kayıtları dilediğiniz zaman tarayıcı veya uygulama ayarlarından temizleyebilirsiniz.',
    ],
  },
  {
    title: '6. Veri Saklama Süresi ve İmha',
    items: [
      'Cihaz içi yerel verileriniz siz silene veya uygulama verisini temizleyene kadar cihazınızda kalır.',
      'Bulut hesabınızdaki veriler hesabınız aktif olduğu sürece saklanır. Ayarlar & Bulut ekranındaki "Hesap Verilerimi Sil" veya "Hesabı Sil" seçeneklerini kullandığınızda Firestore kayıtlarınız, R2 fotoğraf dosyalarınız ve yerel verileriniz derhal ve kalıcı olarak silinir.',
    ],
  },
  {
    title: '7. KVKK Madde 11 Kapsamındaki Haklarınız ve Başvuru Usulü',
    items: [
      '6698 sayılı KVKK m. 11 uyarınca; kişisel verilerinizin işlenip işlenmediğini öğrenme, işlenmişse bilgi talep etme, işlenme amacını ve amacına uygun kullanılıp kullanılmadığını öğrenme, yurt içinde veya yurt dışında aktarıldığı üçüncü kişileri bilme, eksik/yanlış işlenmişse düzeltilmesini isteme, silinmesini/yok edilmesini talep etme ve kanuna aykırı işleme sebebiyle zarara uğramanız hâlinde zararın giderilmesini talep etme haklarına sahipsiniz.',
      'Verilerinize doğrudan erişmek, JSON/Excel/PDF olarak dışa aktarmak veya tüm verilerinizi/hesabınızı anında silmek için uygulama içindeki Ayarlar & Bulut ekranını kullanabilirsiniz.',
      `Diğer tüm KVKK m. 11 taleplerinizi Veri Sorumlusuna Başvuru Usul ve Esasları Hakkında Tebliğ'e uygun şekilde ${SUPPORT_CONTACT_EMAIL} adresine e-posta göndererek iletebilirsiniz; başvurularınız en geç 30 gün içinde ücretsiz olarak yanıtlanır.`,
    ],
  },
];

export const TERMS_OF_USE_SECTIONS: LegalSection[] = [
  {
    title: '1. Taraflar ve Hizmetin Niteliği',
    items: [
      `TarlaMetri web sitesi, PWA ve Android uygulaması ${DATA_CONTROLLER_TITLE} tarafından çiftçilerin parsel ve tarımsal faaliyet kayıtlarını kişisel olarak takip edebilmesi amacıyla ücretsiz sunulan dijital bir yardımcı araçtır.`,
      'Uygulamayı kullanarak veya hesap oluşturarak işbu Kullanım Koşulları ve Sorumluluk Reddi metnini kabul etmiş sayılırsınız.',
    ],
  },
  {
    title: '2. Tarımsal Danışmanlık Değildir (Zirai Sorumluluk Reddi)',
    items: [
      'Uygulamadaki toprak değerlendirmesi, ürün uygunluğu, gübreleme reçetesi, saf NPK hesabı, ilaçlama hava penceresi, zirai don uyarısı, GDD fenoloji tahmini, uydu NDVI bitki sağlığı analizi ve hasat bekleme süresi (PHI) uyarıları akademik kaynaklara dayalı yalnızca bilgilendirme amaçlı hesaplamalardır.',
      'Hiçbir çıktı yetkili Ziraat Mühendisliği danışmanlığı, tarım il/ilçe müdürlüğü görüşü veya resmi reçete yerine geçmez. Tüm ekim, gübreleme ve bitki koruma uygulamalarında yetkili bir Ziraat Mühendisinin tavsiyesi ile kullanılan ürünün resmi etiket talimatları esas alınmalıdır.',
      'Yalnızca uygulama çıktılarına dayanılarak yapılan tarımsal uygulamalardan doğabilecek verim düşüşü, ürün kaybı, zirai ilaç kalıntısı veya doğrudan/dolaylı maddi zararlardan geliştirici sorumlu tutulamaz.',
    ],
  },
  {
    title: '3. Resmi Tapu, Kadastro ve Mali Beyan Değildir',
    items: [
      'Harita üzerindeki dekar/alan/kenar uzunluğu ölçümleri, TKGM dosya aktarımları ve parsel bölme/birleştirme çizimleri yaklaşıktır; resmi tapu, kadastro veya harita mühendisliği ölçümü yerine geçmez.',
      'Gelir-gider defteri, icar/ortakçılık hesabı, "Ne Eksem?" kârlılık simülasyonu ve ÇKS destek tutarları tahmini takip araçlarıdır; resmi muhasebe kaydı, vergi beyanı veya Tarım ve Orman Bakanlığı resmi destek taahhüdü niteliği taşımaz.',
    ],
  },
  {
    title: '4. "Olduğu Gibi" (AS-IS) Sunum ve Yedekleme Sorumluluğu',
    items: [
      'TarlaMetri ücretsiz olarak "olduğu gibi" (AS-IS) sunulur; kesintisiz çalışma, hatasızlık veya üçüncü taraf veri sağlayıcılarının (Open-Meteo, Microsoft Planetary Computer, Esri, OpenStreetMap, Firebase, Cloudflare, Vercel) sürekli erişilebilirliği garanti edilmez.',
      'Cihaz arızası, uygulama silinmesi, tarayıcı önbelleği temizlenmesi veya olası teknik kesintilere karşı verilerinizi Ayarlar & Bulut → "Yedeği İndir (.tarlametri.json)" üzerinden düzenli aralıklarla yedeklemek kullanıcının kendi sorumluluğundadır.',
    ],
  },
  {
    title: '5. Kullanıcı İçerikleri ve Hesap Güvenliği',
    items: [
      'Uygulamaya eklediğiniz parsel bilgileri, notlar, finans kayıtları ve fotoğrafların doğruluğundan ve hukuka uygunluğundan yalnızca kullanıcı sorumludur.',
      'Üçüncü kişilere ait kişisel verilerin (T.C. kimlik numarası, telefon, kimlik belgesi vb.), hukuka aykırı veya telif hakkı ihlali oluşturan içeriklerin yüklenmesi ve sistemin kötüye kullanılması (otomatik tarama, yetkisiz erişim denemesi vb.) yasaktır.',
      'Hesap şifrenizin gizliliğini korumak sizin sorumluluğunuzdadır.',
    ],
  },
  {
    title: '6. Fikri Mülkiyet ve Açık Veri / Harita Atıfları',
    items: [
      'TarlaMetri arayüz tasarımı, marka adı ve özgün yazılım kodları geliştiricisine aittir.',
      'Harita, uydu ve meteoroloji verileri ilgili sağlayıcıların lisans ve atıflarıyla sunulur: © OpenStreetMap contributors, Esri ArcGIS World Imagery, Microsoft Planetary Computer (Copernicus Sentinel-2), Open-Meteo (ECMWF / ICON / ERA5).',
    ],
  },
  {
    title: '7. Koşulların Güncellenmesi, İletişim ve Uygulanacak Hukuk',
    items: [
      'Geliştirici, işbu Kullanım Koşulları metnini mevzuat veya teknik gereksinimler doğrultusunda güncelleyebilir; güncel sürüme uygulama içindeki Ayarlar & Bulut ekranından ve tarla-metri.vercel.app/kullanim-kosullari.html adresinden her zaman erişilebilir.',
      `İşbu koşullar Türkiye Cumhuriyeti hukukuna tabidir. Her türlü soru, destek, hata bildirimi ve hukuki iletişim için: ${SUPPORT_CONTACT_EMAIL}.`,
    ],
  },
];

export function readKvkkConsent(): KvkkConsentRecord | null {
  if (typeof window === 'undefined' || !window.localStorage) return null;
  try {
    const raw = window.localStorage.getItem(KVKK_CONSENT_STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<KvkkConsentRecord>;
    if (
      parsed &&
      parsed.version === KVKK_POLICY_VERSION &&
      typeof parsed.acceptedAt === 'string' &&
      parsed.acceptedAt.length > 0
    ) {
      return {
        version: parsed.version,
        acceptedAt: parsed.acceptedAt,
      };
    }
    return null;
  } catch {
    return null;
  }
}

export function hasAcceptedKvkkConsent(): boolean {
  return readKvkkConsent() !== null;
}

export function saveKvkkConsent(
  acceptedAt: string = new Date().toISOString(),
): KvkkConsentRecord {
  const record: KvkkConsentRecord = {
    version: KVKK_POLICY_VERSION,
    acceptedAt,
  };
  if (typeof window !== 'undefined' && window.localStorage) {
    try {
      window.localStorage.setItem(KVKK_CONSENT_STORAGE_KEY, JSON.stringify(record));
    } catch {
      // Depolama kısıtlıysa akışı kesme
    }
  }
  return record;
}

export function clearKvkkConsent(): void {
  if (typeof window === 'undefined' || !window.localStorage) return;
  try {
    window.localStorage.removeItem(KVKK_CONSENT_STORAGE_KEY);
  } catch {
    // Sessiz geç
  }
}
