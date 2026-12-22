/**
 * Bilimsel ve akademik referanslara dayalı tarla bitkileri toprak uygunluk
 * ve bitki besleme standartları.
 *
 * Tüm eşik değerleri aşağıdaki hakemli ve resmi kaynaklardan derlenmiştir:
 * 1. Ülgen, N. & Yurtsever, N. (1995). Türkiye Gübre ve Gübreleme Rehberi (4. Baskı),
 *    T.C. Köy Hizmetleri Genel Müdürlüğü / TAGEM Toprak ve Gübre Araştırma Enstitüsü, Ankara.
 * 2. Maas, E. V. & Hoffman, G. J. (1977) / Ayers, R. S. & Westcot, D. W. (1985) —
 *    FAO Irrigation and Drainage Paper No. 29 (Rev. 1): Water Quality for Agriculture;
 *    Maas, E. V. & Grattan, S. R. (1999) Agronomy Monograph 38.
 * 3. Sys, C., Van Ranst, E., Debaveye, J. & Beernaert, F. (1993).
 *    Land Evaluation, Part III: Crop Requirements, GADC, Brussels.
 * 4. Lindsay, W. L. & Norvell, W. A. (1978). Development of a DTPA Soil Test for
 *    Zinc, Iron, Manganese, and Copper. Soil Sci. Soc. Am. J., 42(3), 421–428.
 * 5. Richards, L. A. (Ed.) (1954). Diagnosis and Improvement of Saline and Alkali Soils.
 *    USDA Agriculture Handbook No. 60.
 */

export type IrrigationMode = 'dry' | 'irrigated';
export type CropWaterRegime = 'dry_or_irrigated' | 'dry_preferred' | 'irrigated_required';
export type DrylandRainfallBand = 'semi_arid' | 'sub_humid';
export type ApplicationScheduleType = 'cereal_split' | 'row_crop_split' | 'legume_base';

export type TurkishClimateRegion =
  | 'marmara'
  | 'ege'
  | 'akdeniz'
  | 'ic_anadolu'
  | 'karadeniz'
  | 'dogu_anadolu'
  | 'guneydogu';

export interface TurkishRegionMeta {
  id: TurkishClimateRegion;
  label: string;
  climateSummary: string;
}

export interface TurkishProvinceMeta {
  name: string;
  region: TurkishClimateRegion;
  drylandRainfallBand: DrylandRainfallBand;
  /** İl merkezi yaklaşık GPS koordinatları (çevrimdışı otomatik il tespiti için) */
  lat: number;
  lng: number;
  microclimateNote?: string;
}

export const DRYLAND_RAINFALL_BAND_LABELS: Record<DrylandRainfallBand, string> = {
  semi_arid: 'Yarı Kurak Kuru (~300–450 mm/yıl)',
  sub_humid: 'Geçiş / Nemli Kuru (~550–750+ mm/yıl)',
};

export const TURKISH_CLIMATE_REGIONS: TurkishRegionMeta[] = [
  {
    id: 'marmara',
    label: 'Marmara & Trakya',
    climateSummary: 'Geçiş iklimi; ılıman kış, ılık yaz (yağlık ayçiçeği, buğday, kanola, çeltik havzası).',
  },
  {
    id: 'ege',
    label: 'Ege',
    climateSummary: 'Akdeniz–İç Ege iklimi; uzun vejetasyon ve yüksek sıcaklık toplamı.',
  },
  {
    id: 'akdeniz',
    label: 'Akdeniz',
    climateSummary: 'Ilıman kış, sıcak ve uzun yaz; yüksek GDD (pamuk, soya, mısır, erkenci ürünler).',
  },
  {
    id: 'ic_anadolu',
    label: 'İç Anadolu',
    climateSummary: 'Yarı kurak karasal iklim; soğuk kış, kuru yaz (tahıllar, şeker pancarı, nohut, mercimek).',
  },
  {
    id: 'karadeniz',
    label: 'Karadeniz',
    climateSummary: 'Kıyıda nemli-yağışlı, iç kesimlerde geçit iklimi (çeltik, mısır, iç kesimde tahıl/pancar).',
  },
  {
    id: 'dogu_anadolu',
    label: 'Doğu Anadolu',
    climateSummary: 'Yüksek rakım, sert kış, kısa ve serin yaz (arpa, çavdar, buğday, yonca, şeker pancarı).',
  },
  {
    id: 'guneydogu',
    label: 'Güneydoğu Anadolu',
    climateSummary: 'Kuru-sıcak yaz, yüksek sıcaklık toplamı (kırmızı mercimek, buğday, GAP sulu pamuk/mısır).',
  },
];

function normalizeTrKey(value: string): string {
  return value
    .trim()
    .toLocaleLowerCase('tr-TR')
    .replace(/ı/g, 'i')
    .replace(/ğ/g, 'g')
    .replace(/ü/g, 'u')
    .replace(/ş/g, 's')
    .replace(/ö/g, 'o')
    .replace(/ç/g, 'c')
    .replace(/\s+/g, ' ');
}

/**
 * Türkiye'nin 81 ilinin resmi coğrafi / tarım iklim bölgesi ve MGM 1991–2020
 * uzun yıllık yağış rejimine göre kuru tarım kuşağı sınıflandırması.
 * Kaynak: T.C. Tarım ve Orman Bakanlığı Tarım Havzaları Modeli & MGM 1991–2020 İklim Normalleri.
 */
export const TURKISH_PROVINCES: TurkishProvinceMeta[] = [
  { name: 'Adana', region: 'akdeniz', drylandRainfallBand: 'sub_humid', lat: 37.0, lng: 35.3213 },
  { name: 'Adıyaman', region: 'guneydogu', drylandRainfallBand: 'semi_arid', lat: 37.7648, lng: 38.2786 },
  { name: 'Afyonkarahisar', region: 'ege', drylandRainfallBand: 'semi_arid', lat: 38.7507, lng: 30.5567, microclimateNote: 'İç Ege geçit iklimi; kıyı Ege’ye göre daha serin ve karasal özellik taşır.' },
  { name: 'Ağrı', region: 'dogu_anadolu', drylandRainfallBand: 'semi_arid', lat: 39.7191, lng: 43.0503 },
  { name: 'Aksaray', region: 'ic_anadolu', drylandRainfallBand: 'semi_arid', lat: 38.3687, lng: 34.037 },
  { name: 'Amasya', region: 'karadeniz', drylandRainfallBand: 'semi_arid', lat: 40.6499, lng: 35.8353, microclimateNote: 'İç Karadeniz geçit iklimi; kıyıya göre daha kurak, vadi tabanlarında sulu tarım yaygındır.' },
  { name: 'Ankara', region: 'ic_anadolu', drylandRainfallBand: 'semi_arid', lat: 39.9334, lng: 32.8597 },
  { name: 'Antalya', region: 'akdeniz', drylandRainfallBand: 'sub_humid', lat: 36.8969, lng: 30.7133, microclimateNote: 'Sahil kuşağı ile Elmalı/Korkuteli yaylaları arasında belirgin sıcaklık ve rakım farkı bulunur.' },
  { name: 'Ardahan', region: 'dogu_anadolu', drylandRainfallBand: 'sub_humid', lat: 41.1105, lng: 42.7022 },
  { name: 'Artvin', region: 'karadeniz', drylandRainfallBand: 'sub_humid', lat: 41.1828, lng: 41.8183 },
  { name: 'Aydın', region: 'ege', drylandRainfallBand: 'sub_humid', lat: 37.856, lng: 27.8416 },
  { name: 'Balıkesir', region: 'marmara', drylandRainfallBand: 'sub_humid', lat: 39.6484, lng: 27.8826 },
  { name: 'Bartın', region: 'karadeniz', drylandRainfallBand: 'sub_humid', lat: 41.6344, lng: 32.3375 },
  { name: 'Batman', region: 'guneydogu', drylandRainfallBand: 'semi_arid', lat: 37.8812, lng: 41.1351 },
  { name: 'Bayburt', region: 'karadeniz', drylandRainfallBand: 'semi_arid', lat: 40.2552, lng: 40.2249, microclimateNote: 'Yüksek rakımlı Doğu Karadeniz iç geçit kuşağı.' },
  { name: 'Bilecik', region: 'marmara', drylandRainfallBand: 'semi_arid', lat: 40.1451, lng: 29.9799 },
  { name: 'Bingöl', region: 'dogu_anadolu', drylandRainfallBand: 'sub_humid', lat: 38.8855, lng: 40.4966 },
  { name: 'Bitlis', region: 'dogu_anadolu', drylandRainfallBand: 'sub_humid', lat: 38.4006, lng: 42.1095 },
  { name: 'Bolu', region: 'karadeniz', drylandRainfallBand: 'sub_humid', lat: 40.735, lng: 31.6061 },
  { name: 'Burdur', region: 'akdeniz', drylandRainfallBand: 'semi_arid', lat: 37.7203, lng: 30.2908, microclimateNote: 'Göller Yöresi iç kesim iklimi; sahil Akdeniz’e göre daha serin ve karasaldır.' },
  { name: 'Bursa', region: 'marmara', drylandRainfallBand: 'sub_humid', lat: 40.1885, lng: 29.061 },
  { name: 'Çanakkale', region: 'marmara', drylandRainfallBand: 'sub_humid', lat: 40.1553, lng: 26.4142 },
  { name: 'Çankırı', region: 'ic_anadolu', drylandRainfallBand: 'semi_arid', lat: 40.6013, lng: 33.6134 },
  { name: 'Çorum', region: 'karadeniz', drylandRainfallBand: 'semi_arid', lat: 40.5506, lng: 34.9556, microclimateNote: 'İç Karadeniz–İç Anadolu geçit kuşağı.' },
  { name: 'Denizli', region: 'ege', drylandRainfallBand: 'sub_humid', lat: 37.7765, lng: 29.0864 },
  { name: 'Diyarbakır', region: 'guneydogu', drylandRainfallBand: 'semi_arid', lat: 37.9144, lng: 40.2306 },
  { name: 'Düzce', region: 'karadeniz', drylandRainfallBand: 'sub_humid', lat: 40.8438, lng: 31.1565 },
  { name: 'Edirne', region: 'marmara', drylandRainfallBand: 'sub_humid', lat: 41.6771, lng: 26.5557, microclimateNote: 'Trakya (~600 mm/yıl): Meriç/Ergene tabanında çeltik ve sulu tarım, sırt arazilerde yüksek verimli kuru buğday ve ayçiçeği yaygındır.' },
  { name: 'Elazığ', region: 'dogu_anadolu', drylandRainfallBand: 'semi_arid', lat: 38.681, lng: 39.2264, microclimateNote: 'Baraj gölleri etkisiyle Doğu Anadolu ortalamasına göre daha ılıman vadi mikroklimaları vardır.' },
  { name: 'Erzincan', region: 'dogu_anadolu', drylandRainfallBand: 'semi_arid', lat: 39.75, lng: 39.5 },
  { name: 'Erzurum', region: 'dogu_anadolu', drylandRainfallBand: 'semi_arid', lat: 39.9043, lng: 41.2679 },
  { name: 'Eskişehir', region: 'ic_anadolu', drylandRainfallBand: 'semi_arid', lat: 39.7767, lng: 30.5206 },
  { name: 'Gaziantep', region: 'guneydogu', drylandRainfallBand: 'sub_humid', lat: 37.0662, lng: 37.3833 },
  { name: 'Giresun', region: 'karadeniz', drylandRainfallBand: 'sub_humid', lat: 40.9128, lng: 38.3895 },
  { name: 'Gümüşhane', region: 'karadeniz', drylandRainfallBand: 'semi_arid', lat: 40.4603, lng: 39.4814 },
  { name: 'Hakkari', region: 'dogu_anadolu', drylandRainfallBand: 'sub_humid', lat: 37.5833, lng: 43.7333 },
  { name: 'Hatay', region: 'akdeniz', drylandRainfallBand: 'sub_humid', lat: 36.2023, lng: 36.1613 },
  { name: 'Iğdır', region: 'dogu_anadolu', drylandRainfallBand: 'semi_arid', lat: 39.9167, lng: 44.0333, microclimateNote: 'Iğdır Ovası mikrokliması Doğu Anadolu ortalamasından belirgin biçimde daha sıcaktır (sulu şartlarda pamuk/mısır yetişebilen alçak ova).' },
  { name: 'Isparta', region: 'akdeniz', drylandRainfallBand: 'semi_arid', lat: 37.7648, lng: 30.5566, microclimateNote: 'Göller Yöresi yüksek rakımlı geçit iklimi.' },
  { name: 'İstanbul', region: 'marmara', drylandRainfallBand: 'sub_humid', lat: 41.0082, lng: 28.9784 },
  { name: 'İzmir', region: 'ege', drylandRainfallBand: 'sub_humid', lat: 38.4237, lng: 27.1428 },
  { name: 'Kahramanmaraş', region: 'akdeniz', drylandRainfallBand: 'sub_humid', lat: 37.5858, lng: 36.9371 },
  { name: 'Karabük', region: 'karadeniz', drylandRainfallBand: 'semi_arid', lat: 41.2061, lng: 32.6204 },
  { name: 'Karaman', region: 'ic_anadolu', drylandRainfallBand: 'semi_arid', lat: 37.1759, lng: 33.2287 },
  { name: 'Kars', region: 'dogu_anadolu', drylandRainfallBand: 'semi_arid', lat: 40.6013, lng: 43.0975 },
  { name: 'Kastamonu', region: 'karadeniz', drylandRainfallBand: 'semi_arid', lat: 41.3887, lng: 33.7827 },
  { name: 'Kayseri', region: 'ic_anadolu', drylandRainfallBand: 'semi_arid', lat: 38.7312, lng: 35.4787 },
  { name: 'Kırıkkale', region: 'ic_anadolu', drylandRainfallBand: 'semi_arid', lat: 39.8468, lng: 33.5153 },
  { name: 'Kırklareli', region: 'marmara', drylandRainfallBand: 'sub_humid', lat: 41.7333, lng: 27.2167, microclimateNote: 'Trakya (~600 mm/yıl): Yüksek verimli kuru buğday, ayçiçeği ve kanola kuşağı.' },
  { name: 'Kırşehir', region: 'ic_anadolu', drylandRainfallBand: 'semi_arid', lat: 39.1425, lng: 34.1709 },
  { name: 'Kilis', region: 'guneydogu', drylandRainfallBand: 'semi_arid', lat: 36.7184, lng: 37.1212 },
  { name: 'Kocaeli', region: 'marmara', drylandRainfallBand: 'sub_humid', lat: 40.7654, lng: 29.9408 },
  { name: 'Konya', region: 'ic_anadolu', drylandRainfallBand: 'semi_arid', lat: 37.8746, lng: 32.4932, microclimateNote: 'Konya Kapalı Havzası (~320 mm/yıl): Kuru şartlarda serin iklim tahılları ve nohut, suluda şeker pancarı/mısır öne çıkar.' },
  { name: 'Kütahya', region: 'ege', drylandRainfallBand: 'semi_arid', lat: 39.4167, lng: 29.9833, microclimateNote: 'İç Ege geçit iklimi.' },
  { name: 'Malatya', region: 'dogu_anadolu', drylandRainfallBand: 'semi_arid', lat: 38.3552, lng: 38.3095 },
  { name: 'Manisa', region: 'ege', drylandRainfallBand: 'sub_humid', lat: 38.6191, lng: 27.4289 },
  { name: 'Mardin', region: 'guneydogu', drylandRainfallBand: 'semi_arid', lat: 37.3212, lng: 40.7245 },
  { name: 'Mersin', region: 'akdeniz', drylandRainfallBand: 'sub_humid', lat: 36.8121, lng: 34.6415, microclimateNote: 'Sahil kuşağı ile Toros yaylaları arasında belirgin iklim farkı bulunur.' },
  { name: 'Muğla', region: 'ege', drylandRainfallBand: 'sub_humid', lat: 37.2153, lng: 28.3636 },
  { name: 'Muş', region: 'dogu_anadolu', drylandRainfallBand: 'sub_humid', lat: 38.7432, lng: 41.5064 },
  { name: 'Nevşehir', region: 'ic_anadolu', drylandRainfallBand: 'semi_arid', lat: 38.6244, lng: 34.7239 },
  { name: 'Niğde', region: 'ic_anadolu', drylandRainfallBand: 'semi_arid', lat: 37.9667, lng: 34.6833 },
  { name: 'Ordu', region: 'karadeniz', drylandRainfallBand: 'sub_humid', lat: 40.9839, lng: 37.8764 },
  { name: 'Osmaniye', region: 'akdeniz', drylandRainfallBand: 'sub_humid', lat: 37.0742, lng: 36.2478 },
  { name: 'Rize', region: 'karadeniz', drylandRainfallBand: 'sub_humid', lat: 41.0201, lng: 40.5234 },
  { name: 'Sakarya', region: 'marmara', drylandRainfallBand: 'sub_humid', lat: 40.7569, lng: 30.3781 },
  { name: 'Samsun', region: 'karadeniz', drylandRainfallBand: 'sub_humid', lat: 41.2867, lng: 36.33, microclimateNote: 'Bafra ve Çarşamba ovaları çeltik ve mısır üretimi için ana havzalardandır.' },
  { name: 'Siirt', region: 'guneydogu', drylandRainfallBand: 'sub_humid', lat: 37.9333, lng: 41.95 },
  { name: 'Sinop', region: 'karadeniz', drylandRainfallBand: 'sub_humid', lat: 42.0231, lng: 35.1531 },
  { name: 'Sivas', region: 'ic_anadolu', drylandRainfallBand: 'semi_arid', lat: 39.7477, lng: 37.0179 },
  { name: 'Şanlıurfa', region: 'guneydogu', drylandRainfallBand: 'semi_arid', lat: 37.1591, lng: 38.7969, microclimateNote: 'GAP sulama alanında pamuk ve mısır, kuru alanlarda kırmızı mercimek ve sert buğday ana desenlerdir.' },
  { name: 'Şırnak', region: 'guneydogu', drylandRainfallBand: 'sub_humid', lat: 37.5164, lng: 42.4611 },
  { name: 'Tekirdağ', region: 'marmara', drylandRainfallBand: 'sub_humid', lat: 40.9833, lng: 27.5167, microclimateNote: 'Trakya (~580 mm/yıl): Yağlık ayçiçeği, buğday ve kanola ana üretim kuşağı.' },
  { name: 'Tokat', region: 'karadeniz', drylandRainfallBand: 'semi_arid', lat: 40.3167, lng: 36.55 },
  { name: 'Trabzon', region: 'karadeniz', drylandRainfallBand: 'sub_humid', lat: 41.0027, lng: 39.7168 },
  { name: 'Tunceli', region: 'dogu_anadolu', drylandRainfallBand: 'sub_humid', lat: 39.1079, lng: 39.5401 },
  { name: 'Uşak', region: 'ege', drylandRainfallBand: 'semi_arid', lat: 38.6823, lng: 29.4082, microclimateNote: 'İç Ege geçit iklimi.' },
  { name: 'Van', region: 'dogu_anadolu', drylandRainfallBand: 'semi_arid', lat: 38.4891, lng: 43.4089 },
  { name: 'Yalova', region: 'marmara', drylandRainfallBand: 'sub_humid', lat: 40.65, lng: 29.2667 },
  { name: 'Yozgat', region: 'ic_anadolu', drylandRainfallBand: 'semi_arid', lat: 39.8181, lng: 34.8147 },
  { name: 'Zonguldak', region: 'karadeniz', drylandRainfallBand: 'sub_humid', lat: 41.4564, lng: 31.7987 },
];

const PROVINCE_ALIASES: Record<string, string> = {
  afyon: 'afyonkarahisar',
  icel: 'mersin',
  urfa: 'sanliurfa',
  maras: 'kahramanmaras',
  antep: 'gaziantep',
};

const PROVINCE_LOOKUP = new Map<string, TurkishProvinceMeta>(
  TURKISH_PROVINCES.map((p) => [normalizeTrKey(p.name), p]),
);

export function findTurkishProvince(
  provinceName?: string | null,
): TurkishProvinceMeta | null {
  if (!provinceName?.trim()) return null;
  const norm = normalizeTrKey(provinceName);
  const aliased = PROVINCE_ALIASES[norm] ?? norm;
  const exact = PROVINCE_LOOKUP.get(aliased);
  if (exact) return exact;

  for (const [key, meta] of PROVINCE_LOOKUP.entries()) {
    if (norm.includes(key)) return meta;
  }
  return null;
}

export function detectTurkishRegionFromProvince(
  provinceName?: string,
): TurkishClimateRegion | null {
  return findTurkishProvince(provinceName)?.region ?? null;
}

/**
 * Türkiye sınırları içindeki bir GPS koordinatından (enlem, boylam)
 * Haversine mesafesiyle en yakın ili çevrimdışı ve anında tespit eder.
 */
export function findNearestTurkishProvince(
  latitude: number,
  longitude: number,
): TurkishProvinceMeta | null {
  if (!Number.isFinite(latitude) || !Number.isFinite(longitude)) {
    return null;
  }
  // Türkiye coğrafi sınır kutusu kontrolü (yurt dışı koordinatlar için tahmin yapma)
  if (latitude < 35.5 || latitude > 42.5 || longitude < 25.5 || longitude > 45.0) {
    return null;
  }

  const toRad = (deg: number) => (deg * Math.PI) / 180;
  let nearest: TurkishProvinceMeta | null = null;
  let bestDistSq = Infinity;

  for (const prov of TURKISH_PROVINCES) {
    const dLat = toRad(prov.lat - latitude);
    const dLng = toRad(prov.lng - longitude);
    const a =
      Math.sin(dLat / 2) ** 2 +
      Math.cos(toRad(latitude)) *
        Math.cos(toRad(prov.lat)) *
        Math.sin(dLng / 2) ** 2;
    if (a < bestDistSq) {
      bestDistSq = a;
      nearest = prov;
    }
  }

  return nearest;
}

export function getTurkishRegionLabel(region: TurkishClimateRegion): string {
  return TURKISH_CLIMATE_REGIONS.find((r) => r.id === region)?.label ?? region;
}

export interface CommercialFertilizerSpec {
  id: string;
  name: string;
  formulaLabel: string;
  nPercent: number;
  pPercent: number;
  kPercent: number;
  reactionEffect: 'acidifying' | 'alkalizing' | 'neutral';
  typicalRoles: ('taban' | 'ust' | 'potasyum')[];
  shortNote: string;
}

/**
 * Türkiye tarımında yaygın ticari gübrelerin saf besin (N-P₂O₅-K₂O) içerikleri.
 * Kaynak: Ülgen & Yurtsever (1995) — TAGEM & T.C. Tarım ve Orman Bakanlığı Gübre Yönetmeliği.
 */
export const COMMERCIAL_FERTILIZER_CATALOG: CommercialFertilizerSpec[] = [
  {
    id: '20-20-0',
    name: '20-20-0 (Kompoze)',
    formulaLabel: '%20 N · %20 P₂O₅',
    nPercent: 20,
    pPercent: 20,
    kPercent: 0,
    reactionEffect: 'neutral',
    typicalRoles: ['taban'],
    shortNote: 'Dengeli azot + fosfor sağlar; Trakya ve geçit bölgelerinde tahıl taban gübresi olarak yaygındır.',
  },
  {
    id: '20-20-0-zn',
    name: '20-20-0 + Zn (Çinkolu Kompoze)',
    formulaLabel: '%20 N · %20 P₂O₅ · %1 Zn',
    nPercent: 20,
    pPercent: 20,
    kPercent: 0,
    reactionEffect: 'neutral',
    typicalRoles: ['taban'],
    shortNote: 'DTPA çinkosu düşük (< 0,8 ppm) topraklarda tabanda çinko takviyesiyle birlikte N+P sağlar.',
  },
  {
    id: 'dap',
    name: 'DAP (18-46-0)',
    formulaLabel: '%18 N · %46 P₂O₅',
    nPercent: 18,
    pPercent: 46,
    kPercent: 0,
    reactionEffect: 'neutral',
    typicalRoles: ['taban'],
    shortNote: 'Yüksek fosfor yoğunluğuyla düşük fosforlu topraklarda daha az fiziksel ağırlıkla P₂O₅ sağlar.',
  },
  {
    id: '15-15-15',
    name: '15-15-15 (Üçlü Kompoze)',
    formulaLabel: '%15 N · %15 P₂O₅ · %15 K₂O',
    nPercent: 15,
    pPercent: 15,
    kPercent: 15,
    reactionEffect: 'neutral',
    typicalRoles: ['taban', 'potasyum'],
    shortNote: 'N, P₂O₅ ve K₂O’yu tek seferde verir; potasyum ihtiyacı da olan taban uygulamalarına uygundur.',
  },
  {
    id: 'map',
    name: 'MAP (12-61-0)',
    formulaLabel: '%12 N · %61 P₂O₅',
    nPercent: 12,
    pPercent: 61,
    kPercent: 0,
    reactionEffect: 'acidifying',
    typicalRoles: ['taban'],
    shortNote: 'Yüksek fosfor ve hafif asidik reaksiyonuyla kireçli/alkali topraklarda fosfor alımını destekler.',
  },
  {
    id: 'tsp',
    name: 'TSP (%43 P₂O₅)',
    formulaLabel: '%43 P₂O₅ (Azotsuz)',
    nPercent: 0,
    pPercent: 43,
    kPercent: 0,
    reactionEffect: 'neutral',
    typicalRoles: ['taban'],
    shortNote: 'Yalnızca fosfor sağlar; azot eklemeden fosfor takviyesi istenen baklagillerde veya tabanda uygundur.',
  },
  {
    id: 'ure',
    name: 'Üre (%46 N)',
    formulaLabel: '%46 N',
    nPercent: 46,
    pPercent: 0,
    kPercent: 0,
    reactionEffect: 'neutral',
    typicalRoles: ['ust'],
    shortNote: 'En yoğun azot kaynağıdır; serin dönemde (Şubat–Mart kardeşlenme) yağış öncesinde etkilidir.',
  },
  {
    id: 'can-26',
    name: 'CAN / Amonyum Nitrat (%26 N)',
    formulaLabel: '%26 N · Kalsiyumlu',
    nPercent: 26,
    pPercent: 0,
    kPercent: 0,
    reactionEffect: 'alkalizing',
    typicalRoles: ['ust'],
    shortNote: 'Nitrat + amonyum dengesiyle hızlı etkilidir (Nisan sapa kalkma); asit topraklarda (pH < 6) güvenlidir.',
  },
  {
    id: 'amonyum-sulfat',
    name: 'Amonyum Sülfat (%21 N)',
    formulaLabel: '%21 N · %24 S (Asidik Karakterli)',
    nPercent: 21,
    pPercent: 0,
    kPercent: 0,
    reactionEffect: 'acidifying',
    typicalRoles: ['ust'],
    shortNote: 'Asidik karakteri ve kükürt içeriğiyle yüksek pH (> 7,5) ve kireçli topraklarda besin alımını iyileştirir.',
  },
  {
    id: 'an-33',
    name: 'Amonyum Nitrat (%33 N)',
    formulaLabel: '%33 N',
    nPercent: 33,
    pPercent: 0,
    kPercent: 0,
    reactionEffect: 'neutral',
    typicalRoles: ['ust'],
    shortNote: 'Hızlı etkili üst gübre azot kaynağıdır.',
  },
  {
    id: 'potasyum-sulfat',
    name: 'Potasyum Sülfat (%50 K₂O)',
    formulaLabel: '%50 K₂O · %18 S (Klorsuz)',
    nPercent: 0,
    pPercent: 0,
    kPercent: 50,
    reactionEffect: 'neutral',
    typicalRoles: ['potasyum'],
    shortNote: 'Klorsuz ve sülfatlı formuyla tuzluluk riskini artırmadan saf K₂O sağlar.',
  },
];

export function findCommercialFertilizer(
  id?: string,
): CommercialFertilizerSpec | undefined {
  if (!id) return undefined;
  return COMMERCIAL_FERTILIZER_CATALOG.find((f) => f.id === id);
}

export interface AgronomicReference {
  id: string;
  shortCite: string;
  fullCitation: string;
  scope: string;
}

export const AGRONOMIC_REFERENCES: AgronomicReference[] = [
  {
    id: 'ulgen-yurtsever-1995',
    shortCite: 'Ülgen & Yurtsever (1995) — TAGEM',
    fullCitation:
      'Ülgen, N. & Yurtsever, N. (1995). Türkiye Gübre ve Gübreleme Rehberi (4. Baskı). T.C. Köy Hizmetleri Genel Müdürlüğü / TAGEM Toprak ve Gübre Araştırma Enstitüsü, Ankara.',
    scope:
      'Toprak analiz sınıfları (pH, Organik Madde, Kireç, Olsen P₂O₅, K₂O), kuru/sulu saf NPK tavsiye aralıkları ve ticari gübre dönüşüm katsayıları.',
  },
  {
    id: 'fao-29-maas-hoffman',
    shortCite: 'FAO-29 / Maas & Hoffman (1977)',
    fullCitation:
      'Maas, E. V. & Hoffman, G. J. (1977); Ayers, R. S. & Westcot, D. W. (1985). Water Quality for Agriculture, FAO Irrigation and Drainage Paper No. 29 (Rev. 1); Maas & Grattan (1999).',
    scope:
      'Ürün bazlı toprak tuzluluğu (ECe, dS/m) eşik değerleri (a) ve verim kaybı eğimleri (b).',
  },
  {
    id: 'sys-et-al-1993',
    shortCite: 'Sys et al. (1993) — Land Evaluation Part III',
    fullCitation:
      'Sys, C., Van Ranst, E., Debaveye, J. & Beernaert, F. (1993). Land Evaluation — Part III: Crop Requirements. General Administration for Development Cooperation (GADC), Brussels.',
    scope:
      'Ürün bazlı pH, kireç (% CaCO₃) ve toprak bünyesi uygunluk aralıkları ile Karekök (Square Root) parametrik uygunluk indeksi.',
  },
  {
    id: 'lindsay-norvell-1978',
    shortCite: 'Lindsay & Norvell (1978)',
    fullCitation:
      'Lindsay, W. L. & Norvell, W. A. (1978). Development of a DTPA Soil Test for Zinc, Iron, Manganese, and Copper. Soil Science Society of America Journal, 42(3), 421–428.',
    scope:
      'Kalkerli ve nötr topraklarda DTPA alınabilir mikro element (Fe, Zn, Mn, Cu) kritik eksiklik sınırları.',
  },
  {
    id: 'usda-handbook-60',
    shortCite: 'Richards (1954) — USDA Handbook 60',
    fullCitation:
      'Richards, L. A. (Ed.) (1954). Diagnosis and Improvement of Saline and Alkali Soils. United States Department of Agriculture Handbook No. 60.',
    scope: 'Tuzlu (EC > 4 dS/m) ve alkali (pH > 8.5) toprakların sınıflandırılması ve ıslah ilkeleri.',
  },
  {
    id: 'tarim-havzalari-ecocrop',
    shortCite: 'T.C. Tarım ve Orman Bakanlığı Tarım Havzaları & FAO EcoCrop',
    fullCitation:
      'T.C. Tarım ve Orman Bakanlığı Türkiye Tarım Havzaları Üretim ve Destekleme Modeli; TÜİK Bitkisel Üretim İstatistikleri; FAO EcoCrop Crop Ecological Requirements Database.',
    scope:
      'Türkiye 7 tarım iklim bölgesinde ürün bazlı sıcaklık toplamı (GDD), don riski ve bölgesel ekolojik uygunluk sınıfları.',
  },
  {
    id: 'ttae-mgm',
    shortCite: 'TTAE (TAGEM) & MGM (1991–2020) İklim Normalleri',
    fullCitation:
      'Trakya Tarımsal Araştırma Enstitüsü (TAGEM) Buğday/Ayçiçeği Gübreleme Esasları; Meteoroloji Genel Müdürlüğü (MGM) 1991–2020 Uzun Yıllık İl Yağış Normalleri.',
    scope:
      'İllerin yarı kurak vs nemli/geçiş kuru yağış kuşağı sınıfları, hedef verime göre saf azot ölçeklemesi ve 3 dönemli bölünmüş tahıl gübreleme takvimi.',
  },
];

export interface NutrientRange {
  min: number;
  max: number;
}

export interface CropNutrientBaseline {
  /** Standart (Az/Orta toprak sınıfı bazlı) saf Azot aralığı (kg/da N) */
  nitrogen: NutrientRange;
  /** Standart (Az fosforlu toprak sınıfı bazlı) saf Fosfor aralığı (kg/da P₂O₅) */
  phosphorus: NutrientRange;
  /** Standart (Az potasyumlu toprak sınıfı bazlı) saf Potasyum aralığı (kg/da K₂O) */
  potassium: NutrientRange;
}

export interface CropTargetYields {
  /** Yarı kurak kuru şartlarda (~300–450 mm) referans hedef verim (kg/da) */
  drySemiArid?: number;
  /** Geçiş / nemli kuru şartlarda (~550–750 mm, ör. Trakya) referans hedef verim (kg/da) */
  drySubHumid?: number;
  /** Sulu şartlarda referans hedef verim (kg/da) */
  irrigated: number;
}

export interface CropAgronomicProfile {
  /** TarlaMetri crops.ts ile eşleşen id */
  id: string;
  /** Ürün adı (CROP_OPTIONS.name ile birebir) */
  name: string;
  emoji: string;
  category: 'Tahıllar' | 'Endüstri & Yağlı Tohum' | 'Baklagil & Yem';
  /** Su rejimi gereksinimi */
  waterRegime: CropWaterRegime;
  /** Biyolojik azot fiksasyonu yapan baklagil mi? */
  isLegume: boolean;
  /** Ürün grubuna göre gübreleme dönem takvimi */
  applicationScheduleType: ApplicationScheduleType;
  /** Yağış kuşağı ve sulama durumuna göre TÜİK / TAGEM / TTAE referans hedef verimleri (kg/da) */
  targetYieldKgPerDekar: CropTargetYields;
  /**
   * Sys et al. (1993) pH uygunluk aralıkları:
   * [optMin, optMax] -> S1 (100)
   * [accMin, accMax] -> S2 (80)
   * [margMin, margMax] -> S3 (55)
   * dışı -> N (25)
   */
  ph: {
    optMin: number;
    optMax: number;
    accMin: number;
    accMax: number;
    margMin: number;
    margMax: number;
  };
  /**
   * FAO-29 / Maas & Hoffman (1977) & Maas & Grattan (1999) tuzluluk modeli:
   * Yr = 100 - slopePercentPerDsM * max(0, ECe - thresholdEc)
   */
  salinity: {
    thresholdEc: number;
    slopePercentPerDsM: number;
  };
  /**
   * Sys et al. (1993) & TAGEM kireç (% CaCO₃) tolerans eşikleri:
   * <= optMax -> S1 (100)
   * <= accMax -> S2 (80)
   * <= margMax -> S3 (55)
   * > margMax -> N (30)
   */
  lime: {
    optMax: number;
    accMax: number;
    margMax: number;
  };
  /**
   * Sys et al. (1993) bünye uygunluk puanları (0–100).
   * Anahtarlar soilEvaluator.ts SOIL_TEXTURES ile birebir eşleşir.
   */
  textureScores: Record<string, number>;
  /**
   * Türkiye'nin 7 coğrafi / tarım iklim bölgesine göre ekolojik uygunluk puanları (0–100).
   * Kaynak: FAO EcoCrop sıcaklık/GDD eşikleri & T.C. Tarım ve Orman Bakanlığı Tarım Havzaları Modeli.
   */
  regionScores: Record<TurkishClimateRegion, number>;
  /**
   * Ülgen & Yurtsever (1995) — TAGEM & TTAE kuru (yarı kurak / nemli) ve sulu saf besin taban aralıkları (kg/da).
   * Toprak analiz sınıfına göre (OM, Olsen P₂O₅, K₂O) ve hedef verime göre kademeli ayarlanır.
   */
  npkBaseline: {
    dry?: CropNutrientBaseline;
    drySubHumid?: CropNutrientBaseline;
    irrigated: CropNutrientBaseline;
  };
  /** Kısa agronomik özet notu */
  agronomyNote: string;
}

export const CROP_AGRONOMIC_PROFILES: CropAgronomicProfile[] = [
  // ==================== TAHILLAR ====================
  {
    id: 'bugday',
    name: 'Buğday',
    emoji: '🌾',
    category: 'Tahıllar',
    waterRegime: 'dry_or_irrigated',
    isLegume: false,
    applicationScheduleType: 'cereal_split',
    targetYieldKgPerDekar: { drySemiArid: 320, drySubHumid: 500, irrigated: 650 },
    ph: { optMin: 6.0, optMax: 7.5, accMin: 5.5, accMax: 8.2, margMin: 5.0, margMax: 8.5 },
    salinity: { thresholdEc: 6.0, slopePercentPerDsM: 7.1 },
    lime: { optMax: 15, accMax: 25, margMax: 35 },
    textureScores: {
      Kumlu: 55,
      'Kumlu-Tınlı': 80,
      Tınlı: 100,
      'Siltli-Tınlı': 100,
      'Killi-Tınlı': 100,
      Killi: 85,
    },
    regionScores: {
      marmara: 100,
      ege: 100,
      akdeniz: 100,
      ic_anadolu: 100,
      karadeniz: 90,
      dogu_anadolu: 90,
      guneydogu: 100,
    },
    npkBaseline: {
      dry: {
        nitrogen: { min: 6, max: 10 },
        phosphorus: { min: 4, max: 6 },
        potassium: { min: 0, max: 4 },
      },
      drySubHumid: {
        nitrogen: { min: 11, max: 14 },
        phosphorus: { min: 4, max: 6 },
        potassium: { min: 0, max: 4 },
      },
      irrigated: {
        nitrogen: { min: 12, max: 17 },
        phosphorus: { min: 6, max: 9 },
        potassium: { min: 0, max: 6 },
      },
    },
    agronomyNote: 'Geniş toprak adaptasyonuna sahip; orta-tuza dayanıklı temel serin iklim tahılı.',
  },
  {
    id: 'arpa',
    name: 'Arpa',
    emoji: '🌾',
    category: 'Tahıllar',
    waterRegime: 'dry_or_irrigated',
    isLegume: false,
    applicationScheduleType: 'cereal_split',
    targetYieldKgPerDekar: { drySemiArid: 340, drySubHumid: 500, irrigated: 600 },
    ph: { optMin: 6.0, optMax: 8.0, accMin: 5.5, accMax: 8.5, margMin: 5.0, margMax: 8.7 },
    salinity: { thresholdEc: 8.0, slopePercentPerDsM: 5.0 },
    lime: { optMax: 20, accMax: 30, margMax: 40 },
    textureScores: {
      Kumlu: 60,
      'Kumlu-Tınlı': 85,
      Tınlı: 100,
      'Siltli-Tınlı': 100,
      'Killi-Tınlı': 95,
      Killi: 80,
    },
    regionScores: {
      marmara: 100,
      ege: 100,
      akdeniz: 100,
      ic_anadolu: 100,
      karadeniz: 90,
      dogu_anadolu: 100,
      guneydogu: 100,
    },
    npkBaseline: {
      dry: {
        nitrogen: { min: 6, max: 9 },
        phosphorus: { min: 4, max: 6 },
        potassium: { min: 0, max: 4 },
      },
      drySubHumid: {
        nitrogen: { min: 9, max: 12 },
        phosphorus: { min: 4, max: 6 },
        potassium: { min: 0, max: 4 },
      },
      irrigated: {
        nitrogen: { min: 10, max: 14 },
        phosphorus: { min: 5, max: 8 },
        potassium: { min: 0, max: 5 },
      },
    },
    agronomyNote: 'Tuzluluğa (8 dS/m) ve yüksek kirece en dayanıklı serin iklim tahılıdır.',
  },
  {
    id: 'tritikale',
    name: 'Tritikale',
    emoji: '🌾',
    category: 'Tahıllar',
    waterRegime: 'dry_or_irrigated',
    isLegume: false,
    applicationScheduleType: 'cereal_split',
    targetYieldKgPerDekar: { drySemiArid: 330, drySubHumid: 480, irrigated: 580 },
    ph: { optMin: 5.5, optMax: 7.5, accMin: 5.0, accMax: 8.2, margMin: 4.5, margMax: 8.5 },
    salinity: { thresholdEc: 6.1, slopePercentPerDsM: 2.5 },
    lime: { optMax: 15, accMax: 25, margMax: 35 },
    textureScores: {
      Kumlu: 70,
      'Kumlu-Tınlı': 90,
      Tınlı: 100,
      'Siltli-Tınlı': 100,
      'Killi-Tınlı': 95,
      Killi: 80,
    },
    regionScores: {
      marmara: 100,
      ege: 95,
      akdeniz: 90,
      ic_anadolu: 100,
      karadeniz: 95,
      dogu_anadolu: 100,
      guneydogu: 95,
    },
    npkBaseline: {
      dry: {
        nitrogen: { min: 6, max: 10 },
        phosphorus: { min: 4, max: 6 },
        potassium: { min: 0, max: 4 },
      },
      drySubHumid: {
        nitrogen: { min: 9, max: 13 },
        phosphorus: { min: 4, max: 6 },
        potassium: { min: 0, max: 4 },
      },
      irrigated: {
        nitrogen: { min: 10, max: 15 },
        phosphorus: { min: 5, max: 8 },
        potassium: { min: 0, max: 5 },
      },
    },
    agronomyNote: 'Asit, marjinal ve verimi düşük topraklarda buğdaydan daha toleranslıdır.',
  },
  {
    id: 'cavdar',
    name: 'Çavdar',
    emoji: '🌾',
    category: 'Tahıllar',
    waterRegime: 'dry_or_irrigated',
    isLegume: false,
    applicationScheduleType: 'cereal_split',
    targetYieldKgPerDekar: { drySemiArid: 260, drySubHumid: 360, irrigated: 450 },
    ph: { optMin: 5.2, optMax: 7.2, accMin: 4.7, accMax: 8.0, margMin: 4.5, margMax: 8.4 },
    salinity: { thresholdEc: 11.4, slopePercentPerDsM: 10.8 },
    lime: { optMax: 12, accMax: 20, margMax: 30 },
    textureScores: {
      Kumlu: 85,
      'Kumlu-Tınlı': 100,
      Tınlı: 100,
      'Siltli-Tınlı': 95,
      'Killi-Tınlı': 85,
      Killi: 65,
    },
    regionScores: {
      marmara: 95,
      ege: 85,
      akdeniz: 75,
      ic_anadolu: 100,
      karadeniz: 90,
      dogu_anadolu: 100,
      guneydogu: 80,
    },
    npkBaseline: {
      dry: {
        nitrogen: { min: 5, max: 8 },
        phosphorus: { min: 3, max: 5 },
        potassium: { min: 0, max: 3 },
      },
      drySubHumid: {
        nitrogen: { min: 7, max: 10 },
        phosphorus: { min: 4, max: 6 },
        potassium: { min: 0, max: 4 },
      },
      irrigated: {
        nitrogen: { min: 8, max: 12 },
        phosphorus: { min: 4, max: 7 },
        potassium: { min: 0, max: 4 },
      },
    },
    agronomyNote: 'Kumlu, asit ve kıraç topraklara en yüksek uyumu gösteren tahıldır.',
  },
  {
    id: 'yulaf',
    name: 'Yulaf',
    emoji: '🌾',
    category: 'Tahıllar',
    waterRegime: 'dry_or_irrigated',
    isLegume: false,
    applicationScheduleType: 'cereal_split',
    targetYieldKgPerDekar: { drySemiArid: 280, drySubHumid: 400, irrigated: 500 },
    ph: { optMin: 5.5, optMax: 7.5, accMin: 5.0, accMax: 8.0, margMin: 4.5, margMax: 8.3 },
    salinity: { thresholdEc: 4.0, slopePercentPerDsM: 7.0 },
    lime: { optMax: 12, accMax: 20, margMax: 30 },
    textureScores: {
      Kumlu: 70,
      'Kumlu-Tınlı': 90,
      Tınlı: 100,
      'Siltli-Tınlı': 100,
      'Killi-Tınlı': 90,
      Killi: 75,
    },
    regionScores: {
      marmara: 100,
      ege: 95,
      akdeniz: 90,
      ic_anadolu: 95,
      karadeniz: 95,
      dogu_anadolu: 90,
      guneydogu: 85,
    },
    npkBaseline: {
      dry: {
        nitrogen: { min: 5, max: 9 },
        phosphorus: { min: 4, max: 6 },
        potassium: { min: 0, max: 4 },
      },
      drySubHumid: {
        nitrogen: { min: 8, max: 11 },
        phosphorus: { min: 4, max: 6 },
        potassium: { min: 0, max: 4 },
      },
      irrigated: {
        nitrogen: { min: 9, max: 13 },
        phosphorus: { min: 5, max: 8 },
        potassium: { min: 0, max: 5 },
      },
    },
    agronomyNote: 'Hafif asit topraklara dayanıklı, kök hastalıklarına karşı iyi bir münavebe tahılıdır.',
  },
  {
    id: 'misir',
    name: 'Mısır',
    emoji: '🌽',
    category: 'Tahıllar',
    waterRegime: 'irrigated_required',
    isLegume: false,
    applicationScheduleType: 'row_crop_split',
    targetYieldKgPerDekar: { irrigated: 1100 },
    ph: { optMin: 5.8, optMax: 7.5, accMin: 5.2, accMax: 8.0, margMin: 4.8, margMax: 8.3 },
    salinity: { thresholdEc: 1.7, slopePercentPerDsM: 12.0 },
    lime: { optMax: 10, accMax: 18, margMax: 25 },
    textureScores: {
      Kumlu: 55,
      'Kumlu-Tınlı': 85,
      Tınlı: 100,
      'Siltli-Tınlı': 100,
      'Killi-Tınlı': 95,
      Killi: 70,
    },
    regionScores: {
      marmara: 100,
      ege: 100,
      akdeniz: 100,
      ic_anadolu: 95,
      karadeniz: 100,
      dogu_anadolu: 55,
      guneydogu: 100,
    },
    npkBaseline: {
      irrigated: {
        nitrogen: { min: 16, max: 22 },
        phosphorus: { min: 8, max: 12 },
        potassium: { min: 8, max: 15 },
      },
    },
    agronomyNote: 'Tuzluluğa ve yüksek kirece duyarlıdır; düzenli sulama ve yüksek azot ister.',
  },
  {
    id: 'silajlik-misir',
    name: 'Silajlık Mısır',
    emoji: '🌽',
    category: 'Baklagil & Yem',
    waterRegime: 'irrigated_required',
    isLegume: false,
    applicationScheduleType: 'row_crop_split',
    targetYieldKgPerDekar: { irrigated: 5500 },
    ph: { optMin: 5.8, optMax: 7.5, accMin: 5.2, accMax: 8.0, margMin: 4.8, margMax: 8.3 },
    salinity: { thresholdEc: 1.8, slopePercentPerDsM: 7.4 },
    lime: { optMax: 10, accMax: 18, margMax: 25 },
    textureScores: {
      Kumlu: 55,
      'Kumlu-Tınlı': 85,
      Tınlı: 100,
      'Siltli-Tınlı': 100,
      'Killi-Tınlı': 95,
      Killi: 70,
    },
    regionScores: {
      marmara: 100,
      ege: 100,
      akdeniz: 100,
      ic_anadolu: 100,
      karadeniz: 100,
      dogu_anadolu: 80,
      guneydogu: 100,
    },
    npkBaseline: {
      irrigated: {
        nitrogen: { min: 15, max: 20 },
        phosphorus: { min: 7, max: 11 },
        potassium: { min: 10, max: 16 },
      },
    },
    agronomyNote: 'Tüm yeşil aksam hasat edildiği için yüksek azot ve potasyum kaldırır; sulama şarttır.',
  },
  {
    id: 'celtik',
    name: 'Çeltik',
    emoji: '🌾',
    category: 'Tahıllar',
    waterRegime: 'irrigated_required',
    isLegume: false,
    applicationScheduleType: 'row_crop_split',
    targetYieldKgPerDekar: { irrigated: 800 },
    ph: { optMin: 5.5, optMax: 7.0, accMin: 5.0, accMax: 7.8, margMin: 4.5, margMax: 8.2 },
    salinity: { thresholdEc: 3.0, slopePercentPerDsM: 12.0 },
    lime: { optMax: 8, accMax: 15, margMax: 22 },
    textureScores: {
      Kumlu: 25,
      'Kumlu-Tınlı': 50,
      Tınlı: 80,
      'Siltli-Tınlı': 85,
      'Killi-Tınlı': 100,
      Killi: 100,
    },
    regionScores: {
      marmara: 100,
      ege: 85,
      akdeniz: 85,
      ic_anadolu: 55,
      karadeniz: 100,
      dogu_anadolu: 20,
      guneydogu: 80,
    },
    npkBaseline: {
      irrigated: {
        nitrogen: { min: 14, max: 18 },
        phosphorus: { min: 6, max: 9 },
        potassium: { min: 5, max: 10 },
      },
    },
    agronomyNote: 'Tava suyu tutabilen ağır killi / killi-tınlı toprakları ve bol suyu sever.',
  },

  // ==================== ENDÜSTRİ & YAĞLI TOHUM ====================
  {
    id: 'aycicegi',
    name: 'Ayçiçeği',
    emoji: '🌻',
    category: 'Endüstri & Yağlı Tohum',
    waterRegime: 'dry_or_irrigated',
    isLegume: false,
    applicationScheduleType: 'row_crop_split',
    targetYieldKgPerDekar: { drySemiArid: 170, drySubHumid: 240, irrigated: 350 },
    ph: { optMin: 6.0, optMax: 7.5, accMin: 5.5, accMax: 8.2, margMin: 5.0, margMax: 8.5 },
    salinity: { thresholdEc: 4.8, slopePercentPerDsM: 5.0 },
    lime: { optMax: 15, accMax: 22, margMax: 30 },
    textureScores: {
      Kumlu: 60,
      'Kumlu-Tınlı': 85,
      Tınlı: 100,
      'Siltli-Tınlı': 100,
      'Killi-Tınlı': 95,
      Killi: 75,
    },
    regionScores: {
      marmara: 100,
      ege: 95,
      akdeniz: 100,
      ic_anadolu: 100,
      karadeniz: 90,
      dogu_anadolu: 60,
      guneydogu: 85,
    },
    npkBaseline: {
      dry: {
        nitrogen: { min: 6, max: 9 },
        phosphorus: { min: 4, max: 7 },
        potassium: { min: 4, max: 8 },
      },
      drySubHumid: {
        nitrogen: { min: 8, max: 11 },
        phosphorus: { min: 5, max: 8 },
        potassium: { min: 5, max: 9 },
      },
      irrigated: {
        nitrogen: { min: 9, max: 13 },
        phosphorus: { min: 6, max: 9 },
        potassium: { min: 6, max: 12 },
      },
    },
    agronomyNote: 'Derin kazık köküyle kuru şartlarda dayanıklıdır; orobanş için en az 3–4 yıl münavebe gerekir.',
  },
  {
    id: 'seker-pancari',
    name: 'Şeker Pancarı',
    emoji: '🌱',
    category: 'Endüstri & Yağlı Tohum',
    waterRegime: 'irrigated_required',
    isLegume: false,
    applicationScheduleType: 'row_crop_split',
    targetYieldKgPerDekar: { irrigated: 6500 },
    ph: { optMin: 6.5, optMax: 8.0, accMin: 6.0, accMax: 8.4, margMin: 5.5, margMax: 8.6 },
    salinity: { thresholdEc: 7.0, slopePercentPerDsM: 5.9 },
    lime: { optMax: 20, accMax: 30, margMax: 40 },
    textureScores: {
      Kumlu: 55,
      'Kumlu-Tınlı': 85,
      Tınlı: 100,
      'Siltli-Tınlı': 100,
      'Killi-Tınlı': 90,
      Killi: 60,
    },
    regionScores: {
      marmara: 100,
      ege: 85,
      akdeniz: 55,
      ic_anadolu: 100,
      karadeniz: 95,
      dogu_anadolu: 90,
      guneydogu: 55,
    },
    npkBaseline: {
      irrigated: {
        nitrogen: { min: 12, max: 18 },
        phosphorus: { min: 7, max: 12 },
        potassium: { min: 10, max: 18 },
      },
    },
    agronomyNote: 'Tuzlu ve kireçli topraklara dayanıklıdır; nematod riski nedeniyle 4 yıllık münavebe zorunludur.',
  },
  {
    id: 'pamuk',
    name: 'Pamuk',
    emoji: '☁️',
    category: 'Endüstri & Yağlı Tohum',
    waterRegime: 'irrigated_required',
    isLegume: false,
    applicationScheduleType: 'row_crop_split',
    targetYieldKgPerDekar: { irrigated: 500 },
    ph: { optMin: 6.0, optMax: 8.0, accMin: 5.5, accMax: 8.4, margMin: 5.2, margMax: 8.6 },
    salinity: { thresholdEc: 7.7, slopePercentPerDsM: 5.2 },
    lime: { optMax: 18, accMax: 28, margMax: 35 },
    textureScores: {
      Kumlu: 55,
      'Kumlu-Tınlı': 85,
      Tınlı: 100,
      'Siltli-Tınlı': 100,
      'Killi-Tınlı': 100,
      Killi: 80,
    },
    regionScores: {
      marmara: 50,
      ege: 100,
      akdeniz: 100,
      ic_anadolu: 20,
      karadeniz: 20,
      dogu_anadolu: 20,
      guneydogu: 100,
    },
    npkBaseline: {
      irrigated: {
        nitrogen: { min: 10, max: 15 },
        phosphorus: { min: 6, max: 9 },
        potassium: { min: 6, max: 12 },
      },
    },
    agronomyNote: 'Sıcak iklimlerde tuza en dayanıklı endüstri bitkilerindendir (eşik 7.7 dS/m).',
  },
  {
    id: 'kanola',
    name: 'Kanola',
    emoji: '🌼',
    category: 'Endüstri & Yağlı Tohum',
    waterRegime: 'dry_or_irrigated',
    isLegume: false,
    applicationScheduleType: 'cereal_split',
    targetYieldKgPerDekar: { drySemiArid: 240, drySubHumid: 340, irrigated: 420 },
    ph: { optMin: 6.0, optMax: 7.5, accMin: 5.5, accMax: 8.0, margMin: 5.2, margMax: 8.3 },
    salinity: { thresholdEc: 2.0, slopePercentPerDsM: 10.0 },
    lime: { optMax: 12, accMax: 20, margMax: 28 },
    textureScores: {
      Kumlu: 55,
      'Kumlu-Tınlı': 85,
      Tınlı: 100,
      'Siltli-Tınlı': 100,
      'Killi-Tınlı': 95,
      Killi: 75,
    },
    regionScores: {
      marmara: 100,
      ege: 95,
      akdeniz: 90,
      ic_anadolu: 80,
      karadeniz: 85,
      dogu_anadolu: 55,
      guneydogu: 75,
    },
    npkBaseline: {
      dry: {
        nitrogen: { min: 10, max: 14 },
        phosphorus: { min: 5, max: 8 },
        potassium: { min: 4, max: 8 },
      },
      drySubHumid: {
        nitrogen: { min: 12, max: 16 },
        phosphorus: { min: 5, max: 8 },
        potassium: { min: 4, max: 8 },
      },
      irrigated: {
        nitrogen: { min: 14, max: 18 },
        phosphorus: { min: 6, max: 10 },
        potassium: { min: 6, max: 12 },
      },
    },
    agronomyNote: 'Tahıllarla mükemmel münavebe bitkisi; yüksek azot ve kükürt ister, kuvvetli asitliği sevmez.',
  },
  {
    id: 'soya',
    name: 'Soya',
    emoji: '🫛',
    category: 'Endüstri & Yağlı Tohum',
    waterRegime: 'irrigated_required',
    isLegume: true,
    applicationScheduleType: 'legume_base',
    targetYieldKgPerDekar: { irrigated: 400 },
    ph: { optMin: 6.0, optMax: 7.0, accMin: 5.5, accMax: 7.8, margMin: 5.2, margMax: 8.1 },
    salinity: { thresholdEc: 5.0, slopePercentPerDsM: 20.0 },
    lime: { optMax: 10, accMax: 16, margMax: 22 },
    textureScores: {
      Kumlu: 60,
      'Kumlu-Tınlı': 90,
      Tınlı: 100,
      'Siltli-Tınlı': 100,
      'Killi-Tınlı': 90,
      Killi: 65,
    },
    regionScores: {
      marmara: 80,
      ege: 95,
      akdeniz: 100,
      ic_anadolu: 55,
      karadeniz: 85,
      dogu_anadolu: 25,
      guneydogu: 90,
    },
    npkBaseline: {
      irrigated: {
        nitrogen: { min: 3, max: 6 },
        phosphorus: { min: 6, max: 9 },
        potassium: { min: 6, max: 10 },
      },
    },
    agronomyNote: 'Bakteri aşılamasıyla azot bağlar; yüksek kireç ve pH > 7.8 koşullarında demir klorozuna duyarlıdır.',
  },

  // ==================== BAKLAGİL & YEM ====================
  {
    id: 'nohut',
    name: 'Nohut',
    emoji: '🫘',
    category: 'Baklagil & Yem',
    waterRegime: 'dry_preferred',
    isLegume: true,
    applicationScheduleType: 'legume_base',
    targetYieldKgPerDekar: { drySemiArid: 140, drySubHumid: 180, irrigated: 220 },
    ph: { optMin: 6.0, optMax: 8.0, accMin: 5.5, accMax: 8.4, margMin: 5.2, margMax: 8.6 },
    salinity: { thresholdEc: 1.3, slopePercentPerDsM: 15.0 },
    lime: { optMax: 20, accMax: 30, margMax: 40 },
    textureScores: {
      Kumlu: 65,
      'Kumlu-Tınlı': 95,
      Tınlı: 100,
      'Siltli-Tınlı': 95,
      'Killi-Tınlı': 85,
      Killi: 55,
    },
    regionScores: {
      marmara: 90,
      ege: 95,
      akdeniz: 90,
      ic_anadolu: 100,
      karadeniz: 80,
      dogu_anadolu: 80,
      guneydogu: 100,
    },
    npkBaseline: {
      dry: {
        nitrogen: { min: 2, max: 4 },
        phosphorus: { min: 4, max: 6 },
        potassium: { min: 0, max: 4 },
      },
      irrigated: {
        nitrogen: { min: 2, max: 4 },
        phosphorus: { min: 5, max: 7 },
        potassium: { min: 0, max: 5 },
      },
    },
    agronomyNote: 'Kireçli ve kıraç topraklara çok uyumludur; tuzluluğa ve taban suyuna hassastır.',
  },
  {
    id: 'mercimek',
    name: 'Mercimek',
    emoji: '🫘',
    category: 'Baklagil & Yem',
    waterRegime: 'dry_preferred',
    isLegume: true,
    applicationScheduleType: 'legume_base',
    targetYieldKgPerDekar: { drySemiArid: 130, drySubHumid: 165, irrigated: 200 },
    ph: { optMin: 6.0, optMax: 7.5, accMin: 5.5, accMax: 8.2, margMin: 5.2, margMax: 8.5 },
    salinity: { thresholdEc: 1.5, slopePercentPerDsM: 14.0 },
    lime: { optMax: 18, accMax: 25, margMax: 35 },
    textureScores: {
      Kumlu: 60,
      'Kumlu-Tınlı': 90,
      Tınlı: 100,
      'Siltli-Tınlı': 95,
      'Killi-Tınlı': 85,
      Killi: 60,
    },
    regionScores: {
      marmara: 80,
      ege: 85,
      akdeniz: 80,
      ic_anadolu: 100,
      karadeniz: 75,
      dogu_anadolu: 80,
      guneydogu: 100,
    },
    npkBaseline: {
      dry: {
        nitrogen: { min: 2, max: 4 },
        phosphorus: { min: 4, max: 6 },
        potassium: { min: 0, max: 4 },
      },
      irrigated: {
        nitrogen: { min: 2, max: 4 },
        phosphorus: { min: 4, max: 7 },
        potassium: { min: 0, max: 4 },
      },
    },
    agronomyNote: 'Kuru tarımda tahıllarla ideal münavebe baklagilidir; tuzluluk ve drenaj bozukluğundan etkilenir.',
  },
  {
    id: 'fasulye',
    name: 'Fasulye',
    emoji: '🫘',
    category: 'Baklagil & Yem',
    waterRegime: 'irrigated_required',
    isLegume: true,
    applicationScheduleType: 'legume_base',
    targetYieldKgPerDekar: { irrigated: 280 },
    ph: { optMin: 6.0, optMax: 7.2, accMin: 5.5, accMax: 7.8, margMin: 5.2, margMax: 8.1 },
    salinity: { thresholdEc: 1.0, slopePercentPerDsM: 19.0 },
    lime: { optMax: 8, accMax: 15, margMax: 22 },
    textureScores: {
      Kumlu: 65,
      'Kumlu-Tınlı': 95,
      Tınlı: 100,
      'Siltli-Tınlı': 95,
      'Killi-Tınlı': 85,
      Killi: 55,
    },
    regionScores: {
      marmara: 95,
      ege: 95,
      akdeniz: 90,
      ic_anadolu: 100,
      karadeniz: 100,
      dogu_anadolu: 85,
      guneydogu: 70,
    },
    npkBaseline: {
      irrigated: {
        nitrogen: { min: 3, max: 5 },
        phosphorus: { min: 5, max: 8 },
        potassium: { min: 4, max: 8 },
      },
    },
    agronomyNote: 'Tuzluluğa en hassas tarla bitkilerindendir (eşik 1.0 dS/m); gevşek, iyi drenajlı tınlı toprak ister.',
  },
  {
    id: 'yonca',
    name: 'Yonca',
    emoji: '🍀',
    category: 'Baklagil & Yem',
    waterRegime: 'irrigated_required',
    isLegume: true,
    applicationScheduleType: 'legume_base',
    targetYieldKgPerDekar: { irrigated: 1400 },
    ph: { optMin: 6.5, optMax: 8.0, accMin: 6.0, accMax: 8.4, margMin: 5.8, margMax: 8.6 },
    salinity: { thresholdEc: 2.0, slopePercentPerDsM: 7.3 },
    lime: { optMax: 25, accMax: 35, margMax: 45 },
    textureScores: {
      Kumlu: 60,
      'Kumlu-Tınlı': 90,
      Tınlı: 100,
      'Siltli-Tınlı': 100,
      'Killi-Tınlı': 90,
      Killi: 65,
    },
    regionScores: {
      marmara: 100,
      ege: 100,
      akdeniz: 95,
      ic_anadolu: 100,
      karadeniz: 95,
      dogu_anadolu: 100,
      guneydogu: 95,
    },
    npkBaseline: {
      irrigated: {
        nitrogen: { min: 3, max: 6 },
        phosphorus: { min: 7, max: 11 },
        potassium: { min: 6, max: 12 },
      },
    },
    agronomyNote: 'Kireçli ve alkali toprakları çok iyi değerlendirir; asit topraklara (pH < 6.0) çok hassastır.',
  },
  {
    id: 'fig',
    name: 'Fiğ',
    emoji: '🌿',
    category: 'Baklagil & Yem',
    waterRegime: 'dry_or_irrigated',
    isLegume: true,
    applicationScheduleType: 'legume_base',
    targetYieldKgPerDekar: { drySemiArid: 400, drySubHumid: 550, irrigated: 700 },
    ph: { optMin: 6.0, optMax: 7.8, accMin: 5.5, accMax: 8.2, margMin: 5.0, margMax: 8.5 },
    salinity: { thresholdEc: 3.0, slopePercentPerDsM: 11.0 },
    lime: { optMax: 18, accMax: 25, margMax: 35 },
    textureScores: {
      Kumlu: 65,
      'Kumlu-Tınlı': 90,
      Tınlı: 100,
      'Siltli-Tınlı': 100,
      'Killi-Tınlı': 95,
      Killi: 75,
    },
    regionScores: {
      marmara: 100,
      ege: 100,
      akdeniz: 100,
      ic_anadolu: 100,
      karadeniz: 100,
      dogu_anadolu: 95,
      guneydogu: 100,
    },
    npkBaseline: {
      dry: {
        nitrogen: { min: 2, max: 4 },
        phosphorus: { min: 4, max: 6 },
        potassium: { min: 0, max: 4 },
      },
      irrigated: {
        nitrogen: { min: 3, max: 5 },
        phosphorus: { min: 5, max: 8 },
        potassium: { min: 0, max: 6 },
      },
    },
    agronomyNote: 'Toprağa organik madde ve azot kazandıran, tahıllarla uyumlu yem ve yeşil gübre bitkisidir.',
  },
];

export function findAgronomicProfile(cropName?: string): CropAgronomicProfile | undefined {
  if (!cropName) return undefined;
  const norm = cropName.trim().toLocaleLowerCase('tr-TR');
  return CROP_AGRONOMIC_PROFILES.find(
    (p) => p.name.toLocaleLowerCase('tr-TR') === norm,
  );
}
