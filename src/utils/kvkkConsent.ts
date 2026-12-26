export const KVKK_CONSENT_STORAGE_KEY = 'tarlametri_kvkk_consent_v1';
export const KVKK_POLICY_VERSION = '2026.2';

export interface KvkkConsentRecord {
  version: string;
  acceptedAt: string;
}

export interface KvkkSection {
  title: string;
  items: string[];
}

export const KVKK_DISCLOSURE_SECTIONS: KvkkSection[] = [
  {
    title: '1. Uygulamanın Niteliği ve Kapsamı',
    items: [
      'TarlaMetri, çiftçilerin kendi tarla sınırlarını, ekim dönemlerini, tarımsal işlemlerini, toprak analizlerini ve gelir-gider kayıtlarını takip edebilmesi amacıyla geliştirilmiş, ticari amaç gütmeyen bir tarım yönetim uygulamasıdır.',
      '6698 sayılı Kişisel Verilerin Korunması Kanunu (KVKK) kapsamında kişisel verilerinizin işlenmesine ilişkin şeffaf bilgilendirme aşağıda sunulmaktadır.',
    ],
  },
  {
    title: '2. İşlenen Veriler ve İşleme Amaçları',
    items: [
      'Hesap Bilgileri: Giriş yapmanız veya kayıt olmanız hâlinde yalnızca e-posta adresiniz ve şifrelenmiş kimlik doğrulama kaydınız, oturum açma ve cihazlar arası senkronizasyon amacıyla işlenir.',
      'Tarımsal ve Parsel Verileri: Kendi eklediğiniz parsel sınırları (TKGM / elle çizim), ekim sezonları, gübreleme/ilaçlama/hasat kayıtları, toprak analizleri, gelir-gider kayıtları ve isteğe bağlı eklediğiniz tarla fotoğrafları yalnızca kişisel tarla takibiniz için saklanır.',
      'Konum (GPS) Verisi: Yalnızca haritada veya hava ekranında "Konumumu Kullan" butonuna bastığınızda anlık konumunuz cihaz içinde tarla tespiti ve hava durumu sorgusu için kullanılır; konum geçmişiniz depolanmaz.',
      'Zorunlu Teknik Depolama: Uygulama reklam, profilleme veya üçüncü taraf izleme çerezi kullanmaz; yalnızca çevrimdışı çalışma ve tema/oturum tercihi için tarayıcı yerel depolaması (IndexedDB / localStorage) kullanılır.',
    ],
  },
  {
    title: '3. Verilerin Saklanma Yeri ve Yurt Dışı Aktarım (KVKK m. 9)',
    items: [
      'Kayıt olmadan kullanımda tüm verileriniz yalnızca kendi cihazınızda (tarayıcı IndexedDB alanında) saklanır.',
      'Hesap bağladığınızda cihazlar arası yedekleme ve eşitleme amacıyla metin/sayısal kayıtlarınız Google Firebase (Authentication ve Cloud Firestore), eklediğiniz fotoğraflar ise Cloudflare R2 bulut altyapısında (yurt dışı sunucularda) şifreli bağlantı (HTTPS/TLS) üzerinden saklanır.',
      'Hava durumu ve köy/ilçe adı çözümlemesi için yalnızca tarla merkez koordinatı Open-Meteo ve OpenStreetMap Nominatim / BigDataCloud servislerine kimlik bilginiz olmadan iletilir.',
      'Uydu Bitki Sağlığı (NDVI) katmanı veya parsel sağlık analizi açıldığında, seçili tarlanın sınır geometrisi/kapsam alanı kimlik bilginiz olmadan Microsoft Planetary Computer (Sentinel-2) servisine iletilir; harita altlıkları Esri ArcGIS ve OpenStreetMap sunucularından yüklenir.',
    ],
  },
  {
    title: '4. Haklarınız ve Verilerin Silinmesi (KVKK m. 11)',
    items: [
      'Verilerinize istediğiniz zaman erişebilir, Ayarlar & Bulut sekmesinden tüm kayıtlarınızı JSON veya Excel/CSV olarak dışa aktarabilirsiniz.',
      'Aynı ekrandan buluta dokunmadan yalnızca cihaz önbelleğini temizleyebilir, "Hesap Verilerimi Sil" ile tüm bulut ve yerel verilerinizi kaldırabilir veya "Hesabı Sil" ile hesabınızı ve tüm ilişkili verilerinizi kalıcı olarak silebilirsiniz.',
    ],
  },
  {
    title: '5. Tarımsal Bilgilendirme ve Sorumluluk Reddi',
    items: [
      'Uygulamadaki ürün uygunluğu, gübreleme reçetesi, ilaçlama hava penceresi, zirai don ve hasat bekleme süresi (PHI) uyarıları akademik kaynaklara dayalı bilgilendirme amaçlıdır.',
      'Nihai tarımsal uygulamalarda yetkili bir Ziraat Mühendisinin görüşü ve kullanılan bitki koruma/gübre ürününün resmi etiket talimatları esas alınmalıdır.',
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
