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

import type {
  SoilDepthClass,
  SoilDrainageClass,
  SoilSlopeClass,
} from '../types';

export type IrrigationMode = 'dry' | 'irrigated';
export type CropWaterRegime = 'dry_or_irrigated' | 'dry_preferred' | 'irrigated_required';
export type DrylandRainfallBand = 'semi_arid' | 'sub_humid';
export type ApplicationScheduleType =
  | 'cereal_split'
  | 'canola_split'
  | 'paddy_rice_split'
  | 'maize_split'
  | 'beet_split'
  | 'cotton_split'
  | 'sunflower_split'
  | 'potato_split'
  | 'vegetable_split'
  | 'legume_base'
  | 'perennial_legume'
  | 'orchard_perennial';

export type TurkishClimateRegion =
  | 'marmara'
  | 'ege'
  | 'akdeniz'
  | 'ic_anadolu'
  | 'karadeniz'
  | 'dogu_anadolu'
  | 'guneydogu';

/**
 * 7 kaba coğrafi bölge yerine il bazlı rakım, geçit iklimi ve mikroklima
 * gerçekliğini yansıtan 13 Türkiye tarım ekolojik zonu.
 */
export type TurkishAgroClimateZone =
  | 'trakya_marmara'
  | 'guney_marmara'
  | 'kiyi_ege'
  | 'ic_ege_gecit'
  | 'sahil_akdeniz'
  | 'goller_yoresi'
  | 'ic_anadolu'
  | 'kiyi_karadeniz'
  | 'ic_karadeniz_gecit'
  | 'yuksek_dogu_yayla'
  | 'dogu_vadi_gecit'
  | 'igdir_ovasi'
  | 'guneydogu_gap';

export interface TurkishRegionMeta {
  id: TurkishClimateRegion;
  label: string;
  climateSummary: string;
}

export interface TurkishAgroZoneMeta {
  id: TurkishAgroClimateZone;
  label: string;
  parentRegion: TurkishClimateRegion;
  climateSummary: string;
}

export interface TurkishProvinceMeta {
  name: string;
  region: TurkishClimateRegion;
  agroZone: TurkishAgroClimateZone;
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

export const TURKISH_AGRO_ZONES: TurkishAgroZoneMeta[] = [
  {
    id: 'trakya_marmara',
    label: 'Trakya & Kuzey Marmara',
    parentRegion: 'marmara',
    climateSummary: 'Geçiş/nemli iklim (~600 mm/yıl); yüksek verimli kuru buğday, yağlık ayçiçeği, kanola ve tabanda çeltik kuşağı.',
  },
  {
    id: 'guney_marmara',
    label: 'Güney Marmara',
    parentRegion: 'marmara',
    climateSummary: 'Ilıman Marmara–Ege geçişi; buğday, ayçiçeği, mısır, çeltik, kanola ve sulu sanayi bitkileri.',
  },
  {
    id: 'kiyi_ege',
    label: 'Kıyı & Alçak Ege',
    parentRegion: 'ege',
    climateSummary: 'Akdeniz iklimi ve yüksek sıcaklık toplamı (GDD); pamuk, mısır, soya ve buğday havzası.',
  },
  {
    id: 'ic_ege_gecit',
    label: 'İç Ege Geçit Kuşağı',
    parentRegion: 'ege',
    climateSummary: 'Yüksek rakımlı karasal geçit (800–1100 m); tahıllar, şeker pancarı, nohut, haşhaş ve yem bitkileri (pamuk/soya için soğuk).',
  },
  {
    id: 'sahil_akdeniz',
    label: 'Sahil Akdeniz & Çukurova',
    parentRegion: 'akdeniz',
    climateSummary: 'Ilıman kış, çok sıcak/uzun yaz; pamuk, soya, mısır, erkenci buğday ve çift ürün kuşağı.',
  },
  {
    id: 'goller_yoresi',
    label: 'Göller Yöresi (İç Akdeniz Geçit)',
    parentRegion: 'akdeniz',
    climateSummary: '950–1050 m karasal geçit; tahıllar, şeker pancarı, nohut, yonca ve silajlık mısır (pamuk için uygun değil).',
  },
  {
    id: 'ic_anadolu',
    label: 'İç Anadolu Step Kuşağı',
    parentRegion: 'ic_anadolu',
    climateSummary: 'Yarı kurak karasal (~320–420 mm/yıl); kuru tahıllar, nohut, mercimek; suluda şeker pancarı ve mısır.',
  },
  {
    id: 'kiyi_karadeniz',
    label: 'Kıyı Karadeniz (Nemli)',
    parentRegion: 'karadeniz',
    climateSummary: 'Bol yağışlı ve nemli iklim; delta ovalarında çeltik, mısır, fasulye ve soya (kuru baklagilde nem/hastalık baskısı).',
  },
  {
    id: 'ic_karadeniz_gecit',
    label: 'İç Karadeniz Geçit & Vadiler',
    parentRegion: 'karadeniz',
    climateSummary: 'Geçit iklimi ve vadi tabanları; tahıl, şeker pancarı, ayçiçeği, mısır ve vadi tabanlarında çeltik (Tosya/Osmancık).',
  },
  {
    id: 'yuksek_dogu_yayla',
    label: 'Yüksek Doğu & Kuzeydoğu Yaylası',
    parentRegion: 'dogu_anadolu',
    climateSummary: '1400–2000 m yüksek rakım, sert kış, kısa yaz; arpa, çavdar, tritikale, buğday, yonca, fiğ ve şeker pancarı.',
  },
  {
    id: 'dogu_vadi_gecit',
    label: 'Doğu Anadolu Alçak Vadi Geçidi',
    parentRegion: 'dogu_anadolu',
    climateSummary: 'Baraj ve vadi etkisiyle daha ılıman Doğu Anadolu ovaları; tahıl, şeker pancarı, fasulye, mısır ve yonca.',
  },
  {
    id: 'igdir_ovasi',
    label: 'Iğdır Ovası Mikrokliması',
    parentRegion: 'dogu_anadolu',
    climateSummary: '850 m rakımlı sıcak mikroklima ovası; sulu şartlarda pamuk, mısır, şeker pancarı, çeltik ve tahıllar yetişebilir.',
  },
  {
    id: 'guneydogu_gap',
    label: 'Güneydoğu Anadolu & GAP',
    parentRegion: 'guneydogu',
    climateSummary: 'Yüksek sıcaklık toplamı; kuru alanlarda kırmızı mercimek ve makarnalık buğday, GAP suluda pamuk ve mısır.',
  },
];

export function getTurkishAgroZoneLabel(zone: TurkishAgroClimateZone): string {
  return TURKISH_AGRO_ZONES.find((z) => z.id === zone)?.label ?? zone;
}

/**
 * Türkiye'nin 81 ilinin resmi coğrafi / tarım iklim bölgesi, 13 alt ekolojik zonu
 * ve MGM 1991–2020 uzun yıllık yağış rejimine göre kuru tarım kuşağı sınıflandırması.
 * Kaynak: T.C. Tarım ve Orman Bakanlığı Tarım Havzaları Modeli & MGM 1991–2020 İklim Normalleri.
 */
export const TURKISH_PROVINCES: TurkishProvinceMeta[] = [
  { name: 'Adana', region: 'akdeniz', agroZone: 'sahil_akdeniz', drylandRainfallBand: 'sub_humid', lat: 37.0, lng: 35.3213 },
  { name: 'Adıyaman', region: 'guneydogu', agroZone: 'guneydogu_gap', drylandRainfallBand: 'semi_arid', lat: 37.7648, lng: 38.2786 },
  { name: 'Afyonkarahisar', region: 'ege', agroZone: 'ic_ege_gecit', drylandRainfallBand: 'semi_arid', lat: 38.7507, lng: 30.5567, microclimateNote: 'İç Ege geçit iklimi (~1020 m); kıyı Ege’ye göre daha serin ve karasaldır (pamuk/soya için soğuk, tahıl ve pancar için idealdir).' },
  { name: 'Ağrı', region: 'dogu_anadolu', agroZone: 'yuksek_dogu_yayla', drylandRainfallBand: 'semi_arid', lat: 39.7191, lng: 43.0503 },
  { name: 'Aksaray', region: 'ic_anadolu', agroZone: 'ic_anadolu', drylandRainfallBand: 'semi_arid', lat: 38.3687, lng: 34.037 },
  { name: 'Amasya', region: 'karadeniz', agroZone: 'ic_karadeniz_gecit', drylandRainfallBand: 'semi_arid', lat: 40.6499, lng: 35.8353, microclimateNote: 'İç Karadeniz geçit iklimi; kıyıya göre daha kurak, vadi tabanlarında sulu tarım yaygındır.' },
  { name: 'Ankara', region: 'ic_anadolu', agroZone: 'ic_anadolu', drylandRainfallBand: 'semi_arid', lat: 39.9334, lng: 32.8597 },
  { name: 'Antalya', region: 'akdeniz', agroZone: 'sahil_akdeniz', drylandRainfallBand: 'sub_humid', lat: 36.8969, lng: 30.7133, microclimateNote: 'Sahil kuşağı ile Elmalı/Korkuteli yaylaları arasında belirgin sıcaklık ve rakım farkı bulunur.' },
  { name: 'Ardahan', region: 'dogu_anadolu', agroZone: 'yuksek_dogu_yayla', drylandRainfallBand: 'sub_humid', lat: 41.1105, lng: 42.7022 },
  { name: 'Artvin', region: 'karadeniz', agroZone: 'kiyi_karadeniz', drylandRainfallBand: 'sub_humid', lat: 41.1828, lng: 41.8183 },
  { name: 'Aydın', region: 'ege', agroZone: 'kiyi_ege', drylandRainfallBand: 'sub_humid', lat: 37.856, lng: 27.8416 },
  { name: 'Balıkesir', region: 'marmara', agroZone: 'guney_marmara', drylandRainfallBand: 'sub_humid', lat: 39.6484, lng: 27.8826 },
  { name: 'Bartın', region: 'karadeniz', agroZone: 'kiyi_karadeniz', drylandRainfallBand: 'sub_humid', lat: 41.6344, lng: 32.3375 },
  { name: 'Batman', region: 'guneydogu', agroZone: 'guneydogu_gap', drylandRainfallBand: 'semi_arid', lat: 37.8812, lng: 41.1351 },
  { name: 'Bayburt', region: 'karadeniz', agroZone: 'yuksek_dogu_yayla', drylandRainfallBand: 'semi_arid', lat: 40.2552, lng: 40.2249, microclimateNote: 'Yüksek rakımlı (~1550 m) Kuzeydoğu geçit/yayla iklimi; serin iklim tahılları ve yem bitkileri öne çıkar.' },
  { name: 'Bilecik', region: 'marmara', agroZone: 'ic_ege_gecit', drylandRainfallBand: 'semi_arid', lat: 40.1451, lng: 29.9799, microclimateNote: 'Marmara–İç Ege geçit iklimi.' },
  { name: 'Bingöl', region: 'dogu_anadolu', agroZone: 'yuksek_dogu_yayla', drylandRainfallBand: 'sub_humid', lat: 38.8855, lng: 40.4966 },
  { name: 'Bitlis', region: 'dogu_anadolu', agroZone: 'yuksek_dogu_yayla', drylandRainfallBand: 'sub_humid', lat: 38.4006, lng: 42.1095 },
  { name: 'Bolu', region: 'karadeniz', agroZone: 'kiyi_karadeniz', drylandRainfallBand: 'sub_humid', lat: 40.735, lng: 31.6061 },
  { name: 'Burdur', region: 'akdeniz', agroZone: 'goller_yoresi', drylandRainfallBand: 'semi_arid', lat: 37.7203, lng: 30.2908, microclimateNote: 'Göller Yöresi (~960 m) iç kesim iklimi; sahil Akdeniz’e göre daha serin ve karasaldır.' },
  { name: 'Bursa', region: 'marmara', agroZone: 'guney_marmara', drylandRainfallBand: 'sub_humid', lat: 40.1885, lng: 29.061 },
  { name: 'Çanakkale', region: 'marmara', agroZone: 'guney_marmara', drylandRainfallBand: 'sub_humid', lat: 40.1553, lng: 26.4142 },
  { name: 'Çankırı', region: 'ic_anadolu', agroZone: 'ic_anadolu', drylandRainfallBand: 'semi_arid', lat: 40.6013, lng: 33.6134 },
  { name: 'Çorum', region: 'karadeniz', agroZone: 'ic_karadeniz_gecit', drylandRainfallBand: 'semi_arid', lat: 40.5506, lng: 34.9556, microclimateNote: 'İç Karadeniz–İç Anadolu geçit kuşağı; Kızılırmak vadisinde (Osmancık/Kargı) çeltik yaygındır.' },
  { name: 'Denizli', region: 'ege', agroZone: 'kiyi_ege', drylandRainfallBand: 'sub_humid', lat: 37.7765, lng: 29.0864 },
  { name: 'Diyarbakır', region: 'guneydogu', agroZone: 'guneydogu_gap', drylandRainfallBand: 'semi_arid', lat: 37.9144, lng: 40.2306 },
  { name: 'Düzce', region: 'karadeniz', agroZone: 'kiyi_karadeniz', drylandRainfallBand: 'sub_humid', lat: 40.8438, lng: 31.1565 },
  { name: 'Edirne', region: 'marmara', agroZone: 'trakya_marmara', drylandRainfallBand: 'sub_humid', lat: 41.6771, lng: 26.5557, microclimateNote: 'Trakya (~600 mm/yıl): Meriç/Ergene tabanında çeltik ve sulu tarım, sırt arazilerde yüksek verimli kuru buğday, ayçiçeği ve kanola yaygındır.' },
  { name: 'Elazığ', region: 'dogu_anadolu', agroZone: 'dogu_vadi_gecit', drylandRainfallBand: 'semi_arid', lat: 38.681, lng: 39.2264, microclimateNote: 'Baraj gölleri etkisiyle Doğu Anadolu ortalamasına göre daha ılıman vadi mikroklimaları vardır.' },
  { name: 'Erzincan', region: 'dogu_anadolu', agroZone: 'dogu_vadi_gecit', drylandRainfallBand: 'semi_arid', lat: 39.75, lng: 39.5 },
  { name: 'Erzurum', region: 'dogu_anadolu', agroZone: 'yuksek_dogu_yayla', drylandRainfallBand: 'semi_arid', lat: 39.9043, lng: 41.2679 },
  { name: 'Eskişehir', region: 'ic_anadolu', agroZone: 'ic_anadolu', drylandRainfallBand: 'semi_arid', lat: 39.7767, lng: 30.5206 },
  { name: 'Gaziantep', region: 'guneydogu', agroZone: 'guneydogu_gap', drylandRainfallBand: 'sub_humid', lat: 37.0662, lng: 37.3833 },
  { name: 'Giresun', region: 'karadeniz', agroZone: 'kiyi_karadeniz', drylandRainfallBand: 'sub_humid', lat: 40.9128, lng: 38.3895 },
  { name: 'Gümüşhane', region: 'karadeniz', agroZone: 'yuksek_dogu_yayla', drylandRainfallBand: 'semi_arid', lat: 40.4603, lng: 39.4814, microclimateNote: 'Yüksek rakımlı iç geçit iklimi; serin iklim tahılları ve yem bitkileri öne çıkar.' },
  { name: 'Hakkari', region: 'dogu_anadolu', agroZone: 'yuksek_dogu_yayla', drylandRainfallBand: 'sub_humid', lat: 37.5833, lng: 43.7333 },
  { name: 'Hatay', region: 'akdeniz', agroZone: 'sahil_akdeniz', drylandRainfallBand: 'sub_humid', lat: 36.2023, lng: 36.1613 },
  { name: 'Iğdır', region: 'dogu_anadolu', agroZone: 'igdir_ovasi', drylandRainfallBand: 'semi_arid', lat: 39.9167, lng: 44.0333, microclimateNote: 'Iğdır Ovası mikrokliması (~850 m) Doğu Anadolu ortalamasından belirgin biçimde daha sıcaktır; sulu şartlarda pamuk ve mısır yetişebilir.' },
  { name: 'Isparta', region: 'akdeniz', agroZone: 'goller_yoresi', drylandRainfallBand: 'semi_arid', lat: 37.7648, lng: 30.5566, microclimateNote: 'Göller Yöresi (~1035 m) yüksek rakımlı karasal geçit iklimi.' },
  { name: 'İstanbul', region: 'marmara', agroZone: 'trakya_marmara', drylandRainfallBand: 'sub_humid', lat: 41.0082, lng: 28.9784 },
  { name: 'İzmir', region: 'ege', agroZone: 'kiyi_ege', drylandRainfallBand: 'sub_humid', lat: 38.4237, lng: 27.1428 },
  { name: 'Kahramanmaraş', region: 'akdeniz', agroZone: 'sahil_akdeniz', drylandRainfallBand: 'sub_humid', lat: 37.5858, lng: 36.9371 },
  { name: 'Karabük', region: 'karadeniz', agroZone: 'ic_karadeniz_gecit', drylandRainfallBand: 'semi_arid', lat: 41.2061, lng: 32.6204 },
  { name: 'Karaman', region: 'ic_anadolu', agroZone: 'ic_anadolu', drylandRainfallBand: 'semi_arid', lat: 37.1759, lng: 33.2287 },
  { name: 'Kars', region: 'dogu_anadolu', agroZone: 'yuksek_dogu_yayla', drylandRainfallBand: 'semi_arid', lat: 40.6013, lng: 43.0975 },
  { name: 'Kastamonu', region: 'karadeniz', agroZone: 'ic_karadeniz_gecit', drylandRainfallBand: 'semi_arid', lat: 41.3887, lng: 33.7827, microclimateNote: 'İç Karadeniz geçit iklimi; Tosya vadisinde çeltik, yaylalarda tahıl ve yem bitkileri yaygındır.' },
  { name: 'Kayseri', region: 'ic_anadolu', agroZone: 'ic_anadolu', drylandRainfallBand: 'semi_arid', lat: 38.7312, lng: 35.4787 },
  { name: 'Kırıkkale', region: 'ic_anadolu', agroZone: 'ic_anadolu', drylandRainfallBand: 'semi_arid', lat: 39.8468, lng: 33.5153 },
  { name: 'Kırklareli', region: 'marmara', agroZone: 'trakya_marmara', drylandRainfallBand: 'sub_humid', lat: 41.7333, lng: 27.2167, microclimateNote: 'Trakya (~600 mm/yıl): Yüksek verimli kuru buğday, ayçiçeği ve kanola kuşağı.' },
  { name: 'Kırşehir', region: 'ic_anadolu', agroZone: 'ic_anadolu', drylandRainfallBand: 'semi_arid', lat: 39.1425, lng: 34.1709 },
  { name: 'Kilis', region: 'guneydogu', agroZone: 'guneydogu_gap', drylandRainfallBand: 'semi_arid', lat: 36.7184, lng: 37.1212 },
  { name: 'Kocaeli', region: 'marmara', agroZone: 'trakya_marmara', drylandRainfallBand: 'sub_humid', lat: 40.7654, lng: 29.9408 },
  { name: 'Konya', region: 'ic_anadolu', agroZone: 'ic_anadolu', drylandRainfallBand: 'semi_arid', lat: 37.8746, lng: 32.4932, microclimateNote: 'Konya Kapalı Havzası (~320 mm/yıl): Kuru şartlarda serin iklim tahılları ve nohut, suluda şeker pancarı/mısır öne çıkar.' },
  { name: 'Kütahya', region: 'ege', agroZone: 'ic_ege_gecit', drylandRainfallBand: 'semi_arid', lat: 39.4167, lng: 29.9833, microclimateNote: 'İç Ege geçit iklimi (~970 m).' },
  { name: 'Malatya', region: 'dogu_anadolu', agroZone: 'dogu_vadi_gecit', drylandRainfallBand: 'semi_arid', lat: 38.3552, lng: 38.3095 },
  { name: 'Manisa', region: 'ege', agroZone: 'kiyi_ege', drylandRainfallBand: 'sub_humid', lat: 38.6191, lng: 27.4289 },
  { name: 'Mardin', region: 'guneydogu', agroZone: 'guneydogu_gap', drylandRainfallBand: 'semi_arid', lat: 37.3212, lng: 40.7245 },
  { name: 'Mersin', region: 'akdeniz', agroZone: 'sahil_akdeniz', drylandRainfallBand: 'sub_humid', lat: 36.8121, lng: 34.6415, microclimateNote: 'Sahil kuşağı ile Toros yaylaları arasında belirgin iklim farkı bulunur.' },
  { name: 'Muğla', region: 'ege', agroZone: 'kiyi_ege', drylandRainfallBand: 'sub_humid', lat: 37.2153, lng: 28.3636 },
  { name: 'Muş', region: 'dogu_anadolu', agroZone: 'yuksek_dogu_yayla', drylandRainfallBand: 'sub_humid', lat: 38.7432, lng: 41.5064 },
  { name: 'Nevşehir', region: 'ic_anadolu', agroZone: 'ic_anadolu', drylandRainfallBand: 'semi_arid', lat: 38.6244, lng: 34.7239 },
  { name: 'Niğde', region: 'ic_anadolu', agroZone: 'ic_anadolu', drylandRainfallBand: 'semi_arid', lat: 37.9667, lng: 34.6833 },
  { name: 'Ordu', region: 'karadeniz', agroZone: 'kiyi_karadeniz', drylandRainfallBand: 'sub_humid', lat: 40.9839, lng: 37.8764 },
  { name: 'Osmaniye', region: 'akdeniz', agroZone: 'sahil_akdeniz', drylandRainfallBand: 'sub_humid', lat: 37.0742, lng: 36.2478 },
  { name: 'Rize', region: 'karadeniz', agroZone: 'kiyi_karadeniz', drylandRainfallBand: 'sub_humid', lat: 41.0201, lng: 40.5234 },
  { name: 'Sakarya', region: 'marmara', agroZone: 'trakya_marmara', drylandRainfallBand: 'sub_humid', lat: 40.7569, lng: 30.3781 },
  { name: 'Samsun', region: 'karadeniz', agroZone: 'kiyi_karadeniz', drylandRainfallBand: 'sub_humid', lat: 41.2867, lng: 36.33, microclimateNote: 'Bafra ve Çarşamba ovaları çeltik ve mısır üretimi için ana havzalardandır.' },
  { name: 'Siirt', region: 'guneydogu', agroZone: 'guneydogu_gap', drylandRainfallBand: 'sub_humid', lat: 37.9333, lng: 41.95 },
  { name: 'Sinop', region: 'karadeniz', agroZone: 'kiyi_karadeniz', drylandRainfallBand: 'sub_humid', lat: 42.0231, lng: 35.1531 },
  { name: 'Sivas', region: 'ic_anadolu', agroZone: 'ic_anadolu', drylandRainfallBand: 'semi_arid', lat: 39.7477, lng: 37.0179 },
  { name: 'Şanlıurfa', region: 'guneydogu', agroZone: 'guneydogu_gap', drylandRainfallBand: 'semi_arid', lat: 37.1591, lng: 38.7969, microclimateNote: 'GAP sulama alanında pamuk ve mısır, kuru alanlarda kırmızı mercimek ve sert buğday ana desenlerdir.' },
  { name: 'Şırnak', region: 'guneydogu', agroZone: 'guneydogu_gap', drylandRainfallBand: 'sub_humid', lat: 37.5164, lng: 42.4611 },
  { name: 'Tekirdağ', region: 'marmara', agroZone: 'trakya_marmara', drylandRainfallBand: 'sub_humid', lat: 40.9833, lng: 27.5167, microclimateNote: 'Trakya (~580 mm/yıl): Yağlık ayçiçeği, buğday ve kanola ana üretim kuşağı.' },
  { name: 'Tokat', region: 'karadeniz', agroZone: 'ic_karadeniz_gecit', drylandRainfallBand: 'semi_arid', lat: 40.3167, lng: 36.55 },
  { name: 'Trabzon', region: 'karadeniz', agroZone: 'kiyi_karadeniz', drylandRainfallBand: 'sub_humid', lat: 41.0027, lng: 39.7168 },
  { name: 'Tunceli', region: 'dogu_anadolu', agroZone: 'dogu_vadi_gecit', drylandRainfallBand: 'sub_humid', lat: 39.1079, lng: 39.5401 },
  { name: 'Uşak', region: 'ege', agroZone: 'ic_ege_gecit', drylandRainfallBand: 'semi_arid', lat: 38.6823, lng: 29.4082, microclimateNote: 'İç Ege geçit iklimi (~910 m).' },
  { name: 'Van', region: 'dogu_anadolu', agroZone: 'yuksek_dogu_yayla', drylandRainfallBand: 'semi_arid', lat: 38.4891, lng: 43.4089 },
  { name: 'Yalova', region: 'marmara', agroZone: 'trakya_marmara', drylandRainfallBand: 'sub_humid', lat: 40.65, lng: 29.2667 },
  { name: 'Yozgat', region: 'ic_anadolu', agroZone: 'ic_anadolu', drylandRainfallBand: 'semi_arid', lat: 39.8181, lng: 34.8147 },
  { name: 'Zonguldak', region: 'karadeniz', agroZone: 'kiyi_karadeniz', drylandRainfallBand: 'sub_humid', lat: 41.4564, lng: 31.7987 },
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
  /** Saf kükürt (S) yüzdesi (varsa) */
  sulfurPercent?: number;
  /** Nitrat (NO₃⁻) formu içeriyor mu? (Çeltik denitrifikasyon kontrolü için) */
  containsNitrate?: boolean;
  /** Klorür (Cl⁻) içeriyor mu? (Patates, Bağ, Domates, Fındık gibi klora hassas ürünler için) */
  containsChloride?: boolean;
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
    id: '20-20-0-so3',
    name: '20-20-0 + SO₃ (Kükürtlü Kompoze)',
    formulaLabel: '%20 N · %20 P₂O₅ · %10 S',
    nPercent: 20,
    pPercent: 20,
    kPercent: 0,
    sulfurPercent: 10,
    reactionEffect: 'acidifying',
    typicalRoles: ['taban'],
    shortNote: 'Kükürt (S) içeriğiyle kanola, buğday ve soğan taban gübrelemesinde N+P+S desteği sağlar.',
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
    id: '15-15-15-zn',
    name: '15-15-15 + Zn (Çinkolu Üçlü Kompoze)',
    formulaLabel: '%15 N · %15 P₂O₅ · %15 K₂O · %1 Zn',
    nPercent: 15,
    pPercent: 15,
    kPercent: 15,
    reactionEffect: 'neutral',
    typicalRoles: ['taban', 'potasyum'],
    shortNote: 'Dengeli NPK yanında çinko takviyesi sağlar; mısır, patates, bahçe ve sebze tabanına uygundur.',
  },
  {
    id: '13-24-12',
    name: '13-24-12 + SO₃ + Zn (Süper Kompoze)',
    formulaLabel: '%13 N · %24 P₂O₅ · %12 K₂O · %4 S',
    nPercent: 13,
    pPercent: 24,
    kPercent: 12,
    sulfurPercent: 4,
    reactionEffect: 'neutral',
    typicalRoles: ['taban', 'potasyum'],
    shortNote: 'Türkiye tarımında yaygın süper kompoze; mısır, ayçiçeği, pancar ve patates tabanına uygundur.',
  },
  {
    id: '10-25-10',
    name: '10-25-10 + Zn (Yüksek Fosforlu Kompoze)',
    formulaLabel: '%10 N · %25 P₂O₅ · %10 K₂O · %1 Zn',
    nPercent: 10,
    pPercent: 25,
    kPercent: 10,
    reactionEffect: 'neutral',
    typicalRoles: ['taban', 'potasyum'],
    shortNote: 'Yüksek fosfor ve dengeli potasyum/çinko yapısıyla düşük fosforlu topraklarda taban için idealdir.',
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
    containsNitrate: true,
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
    sulfurPercent: 24,
    reactionEffect: 'acidifying',
    typicalRoles: ['ust'],
    shortNote: 'Asidik karakteri ve kükürt içeriğiyle yüksek pH (> 7,5), kireçli topraklar, çeltik ve kanola için öncelikli azot kaynağıdır.',
  },
  {
    id: 'an-33',
    name: 'Amonyum Nitrat (%33 N)',
    formulaLabel: '%33 N',
    nPercent: 33,
    pPercent: 0,
    kPercent: 0,
    containsNitrate: true,
    reactionEffect: 'neutral',
    typicalRoles: ['ust'],
    shortNote: 'Hızlı etkili üst gübre azot kaynağıdır.',
  },
  {
    id: 'uan-32',
    name: 'UAN-32 (Sıvı Azot %32 N)',
    formulaLabel: '%32 N (Üre + Amonyum + Nitrat)',
    nPercent: 32,
    pPercent: 0,
    kPercent: 0,
    containsNitrate: true,
    reactionEffect: 'neutral',
    typicalRoles: ['ust'],
    shortNote: 'Damla sulama (fertigasyon) ve sıvı pülverizasyon için yoğun sıvı azot kaynağıdır (1 L ≈ 1,32 kg).',
  },
  {
    id: 'kalsiyum-nitrat',
    name: 'Kalsiyum Nitrat (%15,5 N · %26 CaO)',
    formulaLabel: '%15,5 N · %26 CaO (Suda Çözünür)',
    nPercent: 15.5,
    pPercent: 0,
    kPercent: 0,
    containsNitrate: true,
    reactionEffect: 'alkalizing',
    typicalRoles: ['ust'],
    shortNote: 'Kalsiyum desteğiyle elma (acı benek), domates (çiçek burnu çürüklüğü) ve asit topraklarda etkilidir.',
  },
  {
    id: 'potasyum-sulfat',
    name: 'Potasyum Sülfat (%50 K₂O)',
    formulaLabel: '%50 K₂O · %18 S (Klorsuz)',
    nPercent: 0,
    pPercent: 0,
    kPercent: 50,
    sulfurPercent: 18,
    reactionEffect: 'neutral',
    typicalRoles: ['potasyum'],
    shortNote: 'Klorsuz ve sülfatlı formuyla tuzluluk riskini artırmadan saf K₂O sağlar.',
  },
  {
    id: 'potasyum-klorur',
    name: 'Potasyum Klorür / MOP (%60 K₂O)',
    formulaLabel: '%60 K₂O · Klorlu',
    nPercent: 0,
    pPercent: 0,
    kPercent: 60,
    containsChloride: true,
    reactionEffect: 'neutral',
    typicalRoles: ['potasyum'],
    shortNote: 'Ekonomik yoğun potasyum kaynağıdır; ancak patates, bağ, domates, fasulye ve fındık gibi klora hassas ürünlerde önerilmez.',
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
  category: 'Tahıllar' | 'Endüstri & Yağlı Tohum' | 'Baklagil & Yem' | 'Bahçe & Çok Yıllık';
  /** Su rejimi gereksinimi */
  waterRegime: CropWaterRegime;
  /** Biyolojik azot fiksasyonu yapan baklagil mi? */
  isLegume: boolean;
  /** Çok yıllık (bahçe/ağaç/çok yıllık yem) ürün mü? */
  isPerennial?: boolean;
  /** Klorüre (KCl / MOP) hassas ürün mü? (Patates, Bağ, Domates, Fasulye, Fındık) */
  chlorideSensitive?: boolean;
  /** Organik maddece zengin toprak talebi yüksek mi? (Mısır, Pancar, Patates, Domates, Fındık) */
  highOrganicMatterDemand?: boolean;
  /** Arazi fiziksel özellikleri (Derinlik, Drenaj, Eğim) için ürün bazlı uygunluk puanları (0–100) */
  siteFactors?: {
    depth?: Record<SoilDepthClass, number>;
    drainage?: Record<SoilDrainageClass, number>;
    slope?: Record<SoilSlopeClass, number>;
  };
  /** Ürün grubuna göre gübreleme dönem takvimi */
  applicationScheduleType: ApplicationScheduleType;
  /** Hedef verim birim açıklaması (ör. "kg/da tane", "kg/da kuru ot", "kg/da kök") */
  yieldUnitLabel: string;
  /** Yağış kuşağı ve sulama durumuna göre TÜİK / TAGEM / TTAE referans hedef verimleri (kg/da) */
  targetYieldKgPerDekar: CropTargetYields;
  /**
   * Hedef verim yüksek girildiğinde yatma, polar (şeker) kaybı veya kuraklık yanmasını önlemek için
   * agronomik üst saf azot tavanı (kg/da N).
   */
  maxSafeNitrogenKgPerDekar?: {
    dry?: number;
    drySubHumid?: number;
    irrigated?: number;
  };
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
    /** Resmi FAO-29 / Maas & Grattan dışı tahmini değerlerde dürüst kaynak etiketi */
    source?: string;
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
   * İl bilinmediğinde (yalnızca bölge verildiğinde) yedek olarak kullanılır.
   */
  regionScores: Record<TurkishClimateRegion, number>;
  /**
   * Türkiye'nin 13 alt tarım ekolojik zonuna (rakım, geçit iklimi, mikroklima)
   * göre ürün bazlı ekolojik uygunluk puanları (0–100).
   */
  agroZoneScores: Record<TurkishAgroClimateZone, number>;
  /**
   * Kuru tarım modunda yarı kurak (~300–450 mm) vs nemli/geçiş (~550–750 mm)
   * yağış kuşağı uygunluk puanları (0–100). Yalnızca kuru tarım değerlendirmesinde kullanılır.
   */
  drylandRainfallScores?: Record<DrylandRainfallBand, number>;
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
    yieldUnitLabel: 'kg/da tane',
    targetYieldKgPerDekar: { drySemiArid: 320, drySubHumid: 500, irrigated: 650 },
    maxSafeNitrogenKgPerDekar: { dry: 13, drySubHumid: 18, irrigated: 22 },
    ph: { optMin: 6.0, optMax: 7.5, accMin: 5.5, accMax: 8.2, margMin: 5.0, margMax: 8.5 },
    salinity: { thresholdEc: 6.0, slopePercentPerDsM: 7.1 },
    lime: { optMax: 15, accMax: 25, margMax: 35 },
    textureScores: {
      Kumlu: 55,
      'Tınlı-Kum': 68,
      'Kumlu-Tınlı': 80,
      Tınlı: 100,
      'Siltli-Tınlı': 100,
      'Kumlu-Killi-Tınlı': 95,
      'Killi-Tınlı': 100,
      'Siltli-Killi-Tınlı': 95,
      'Siltli-Kil': 85,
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
    agroZoneScores: {
      trakya_marmara: 100,
      guney_marmara: 100,
      kiyi_ege: 100,
      ic_ege_gecit: 100,
      sahil_akdeniz: 100,
      goller_yoresi: 100,
      ic_anadolu: 100,
      kiyi_karadeniz: 80,
      ic_karadeniz_gecit: 100,
      yuksek_dogu_yayla: 90,
      dogu_vadi_gecit: 100,
      igdir_ovasi: 100,
      guneydogu_gap: 100,
    },
    drylandRainfallScores: { semi_arid: 95, sub_humid: 100 },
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
    yieldUnitLabel: 'kg/da tane',
    targetYieldKgPerDekar: { drySemiArid: 340, drySubHumid: 500, irrigated: 600 },
    maxSafeNitrogenKgPerDekar: { dry: 11, drySubHumid: 15, irrigated: 18 },
    ph: { optMin: 6.0, optMax: 8.0, accMin: 5.5, accMax: 8.5, margMin: 5.0, margMax: 8.7 },
    salinity: { thresholdEc: 8.0, slopePercentPerDsM: 5.0 },
    lime: { optMax: 20, accMax: 30, margMax: 40 },
    textureScores: {
      Kumlu: 60,
      'Tınlı-Kum': 72,
      'Kumlu-Tınlı': 85,
      Tınlı: 100,
      'Siltli-Tınlı': 100,
      'Kumlu-Killi-Tınlı': 95,
      'Killi-Tınlı': 95,
      'Siltli-Killi-Tınlı': 90,
      'Siltli-Kil': 80,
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
    agroZoneScores: {
      trakya_marmara: 95,
      guney_marmara: 100,
      kiyi_ege: 100,
      ic_ege_gecit: 100,
      sahil_akdeniz: 95,
      goller_yoresi: 100,
      ic_anadolu: 100,
      kiyi_karadeniz: 75,
      ic_karadeniz_gecit: 100,
      yuksek_dogu_yayla: 100,
      dogu_vadi_gecit: 100,
      igdir_ovasi: 100,
      guneydogu_gap: 100,
    },
    drylandRainfallScores: { semi_arid: 100, sub_humid: 95 },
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
    yieldUnitLabel: 'kg/da tane',
    targetYieldKgPerDekar: { drySemiArid: 330, drySubHumid: 480, irrigated: 580 },
    maxSafeNitrogenKgPerDekar: { dry: 12, drySubHumid: 16, irrigated: 19 },
    ph: { optMin: 5.5, optMax: 7.5, accMin: 5.0, accMax: 8.2, margMin: 4.5, margMax: 8.5 },
    salinity: { thresholdEc: 6.1, slopePercentPerDsM: 2.5, source: 'Maas & Grattan (1999) / FAO-29' },
    lime: { optMax: 15, accMax: 25, margMax: 35 },
    textureScores: {
      Kumlu: 70,
      'Tınlı-Kum': 80,
      'Kumlu-Tınlı': 90,
      Tınlı: 100,
      'Siltli-Tınlı': 100,
      'Kumlu-Killi-Tınlı': 95,
      'Killi-Tınlı': 95,
      'Siltli-Killi-Tınlı': 90,
      'Siltli-Kil': 80,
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
    agroZoneScores: {
      trakya_marmara: 95,
      guney_marmara: 95,
      kiyi_ege: 90,
      ic_ege_gecit: 100,
      sahil_akdeniz: 85,
      goller_yoresi: 100,
      ic_anadolu: 100,
      kiyi_karadeniz: 85,
      ic_karadeniz_gecit: 100,
      yuksek_dogu_yayla: 100,
      dogu_vadi_gecit: 100,
      igdir_ovasi: 95,
      guneydogu_gap: 90,
    },
    drylandRainfallScores: { semi_arid: 100, sub_humid: 95 },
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
    yieldUnitLabel: 'kg/da tane',
    targetYieldKgPerDekar: { drySemiArid: 260, drySubHumid: 360, irrigated: 450 },
    maxSafeNitrogenKgPerDekar: { dry: 10, drySubHumid: 13, irrigated: 15 },
    ph: { optMin: 5.2, optMax: 7.2, accMin: 4.7, accMax: 8.0, margMin: 4.5, margMax: 8.4 },
    salinity: { thresholdEc: 11.4, slopePercentPerDsM: 10.8, source: 'Maas & Grattan (1999) / FAO-29' },
    lime: { optMax: 12, accMax: 20, margMax: 30 },
    textureScores: {
      Kumlu: 85,
      'Tınlı-Kum': 95,
      'Kumlu-Tınlı': 100,
      Tınlı: 100,
      'Siltli-Tınlı': 95,
      'Kumlu-Killi-Tınlı': 90,
      'Killi-Tınlı': 85,
      'Siltli-Killi-Tınlı': 80,
      'Siltli-Kil': 68,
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
    agroZoneScores: {
      trakya_marmara: 90,
      guney_marmara: 90,
      kiyi_ege: 75,
      ic_ege_gecit: 100,
      sahil_akdeniz: 65,
      goller_yoresi: 95,
      ic_anadolu: 100,
      kiyi_karadeniz: 80,
      ic_karadeniz_gecit: 95,
      yuksek_dogu_yayla: 100,
      dogu_vadi_gecit: 95,
      igdir_ovasi: 85,
      guneydogu_gap: 75,
    },
    drylandRainfallScores: { semi_arid: 100, sub_humid: 90 },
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
    yieldUnitLabel: 'kg/da tane',
    targetYieldKgPerDekar: { drySemiArid: 280, drySubHumid: 400, irrigated: 500 },
    maxSafeNitrogenKgPerDekar: { dry: 11, drySubHumid: 14, irrigated: 16 },
    ph: { optMin: 5.5, optMax: 7.5, accMin: 5.0, accMax: 8.0, margMin: 4.5, margMax: 8.3 },
    salinity: {
      thresholdEc: 4.0,
      slopePercentPerDsM: 7.0,
      source: 'Literatür Tahmini (Maas & Grattan, 1999 — Niteliksel MT/MS)',
    },
    lime: { optMax: 12, accMax: 20, margMax: 30 },
    textureScores: {
      Kumlu: 70,
      'Tınlı-Kum': 80,
      'Kumlu-Tınlı': 90,
      Tınlı: 100,
      'Siltli-Tınlı': 100,
      'Kumlu-Killi-Tınlı': 92,
      'Killi-Tınlı': 90,
      'Siltli-Killi-Tınlı': 88,
      'Siltli-Kil': 78,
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
    agroZoneScores: {
      trakya_marmara: 100,
      guney_marmara: 100,
      kiyi_ege: 95,
      ic_ege_gecit: 95,
      sahil_akdeniz: 85,
      goller_yoresi: 95,
      ic_anadolu: 90,
      kiyi_karadeniz: 90,
      ic_karadeniz_gecit: 95,
      yuksek_dogu_yayla: 85,
      dogu_vadi_gecit: 90,
      igdir_ovasi: 85,
      guneydogu_gap: 80,
    },
    drylandRainfallScores: { semi_arid: 90, sub_humid: 100 },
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
    highOrganicMatterDemand: true,
    siteFactors: {
      depth: { shallow: 50, medium: 90, deep: 100 },
      drainage: { good: 100, moderate: 85, poor: 35 },
      slope: { flat: 100, gentle: 85, steep: 40 },
    },
    applicationScheduleType: 'maize_split',
    yieldUnitLabel: 'kg/da tane',
    targetYieldKgPerDekar: { irrigated: 1100 },
    ph: { optMin: 5.8, optMax: 7.5, accMin: 5.2, accMax: 8.0, margMin: 4.8, margMax: 8.3 },
    salinity: { thresholdEc: 1.7, slopePercentPerDsM: 12.0 },
    lime: { optMax: 10, accMax: 18, margMax: 25 },
    textureScores: {
      Kumlu: 55,
      'Tınlı-Kum': 70,
      'Kumlu-Tınlı': 85,
      Tınlı: 100,
      'Siltli-Tınlı': 100,
      'Kumlu-Killi-Tınlı': 95,
      'Killi-Tınlı': 95,
      'Siltli-Killi-Tınlı': 90,
      'Siltli-Kil': 75,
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
    agroZoneScores: {
      trakya_marmara: 100,
      guney_marmara: 100,
      kiyi_ege: 100,
      ic_ege_gecit: 85,
      sahil_akdeniz: 100,
      goller_yoresi: 85,
      ic_anadolu: 95,
      kiyi_karadeniz: 100,
      ic_karadeniz_gecit: 95,
      yuksek_dogu_yayla: 35,
      dogu_vadi_gecit: 85,
      igdir_ovasi: 95,
      guneydogu_gap: 100,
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
    highOrganicMatterDemand: true,
    siteFactors: {
      depth: { shallow: 55, medium: 90, deep: 100 },
      drainage: { good: 100, moderate: 85, poor: 40 },
      slope: { flat: 100, gentle: 85, steep: 45 },
    },
    applicationScheduleType: 'maize_split',
    yieldUnitLabel: 'kg/da yeşil silaj',
    targetYieldKgPerDekar: { irrigated: 5500 },
    ph: { optMin: 5.8, optMax: 7.5, accMin: 5.2, accMax: 8.0, margMin: 4.8, margMax: 8.3 },
    salinity: { thresholdEc: 1.8, slopePercentPerDsM: 7.4 },
    lime: { optMax: 10, accMax: 18, margMax: 25 },
    textureScores: {
      Kumlu: 55,
      'Tınlı-Kum': 70,
      'Kumlu-Tınlı': 85,
      Tınlı: 100,
      'Siltli-Tınlı': 100,
      'Kumlu-Killi-Tınlı': 95,
      'Killi-Tınlı': 95,
      'Siltli-Killi-Tınlı': 90,
      'Siltli-Kil': 75,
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
    agroZoneScores: {
      trakya_marmara: 100,
      guney_marmara: 100,
      kiyi_ege: 100,
      ic_ege_gecit: 100,
      sahil_akdeniz: 100,
      goller_yoresi: 100,
      ic_anadolu: 100,
      kiyi_karadeniz: 100,
      ic_karadeniz_gecit: 100,
      yuksek_dogu_yayla: 75,
      dogu_vadi_gecit: 95,
      igdir_ovasi: 100,
      guneydogu_gap: 100,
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
    siteFactors: {
      depth: { shallow: 75, medium: 95, deep: 100 },
      drainage: { good: 65, moderate: 90, poor: 100 },
      slope: { flat: 100, gentle: 45, steep: 15 },
    },
    applicationScheduleType: 'paddy_rice_split',
    yieldUnitLabel: 'kg/da çeltik',
    targetYieldKgPerDekar: { irrigated: 800 },
    maxSafeNitrogenKgPerDekar: { irrigated: 21 },
    ph: { optMin: 5.5, optMax: 7.0, accMin: 5.0, accMax: 7.8, margMin: 4.5, margMax: 8.2 },
    salinity: { thresholdEc: 3.0, slopePercentPerDsM: 12.0 },
    lime: { optMax: 8, accMax: 15, margMax: 22 },
    textureScores: {
      Kumlu: 25,
      'Tınlı-Kum': 35,
      'Kumlu-Tınlı': 50,
      Tınlı: 80,
      'Siltli-Tınlı': 85,
      'Kumlu-Killi-Tınlı': 85,
      'Killi-Tınlı': 100,
      'Siltli-Killi-Tınlı': 100,
      'Siltli-Kil': 100,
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
    agroZoneScores: {
      trakya_marmara: 100,
      guney_marmara: 100,
      kiyi_ege: 80,
      ic_ege_gecit: 30,
      sahil_akdeniz: 85,
      goller_yoresi: 30,
      ic_anadolu: 45,
      kiyi_karadeniz: 100,
      ic_karadeniz_gecit: 85,
      yuksek_dogu_yayla: 20,
      dogu_vadi_gecit: 55,
      igdir_ovasi: 80,
      guneydogu_gap: 80,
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
    siteFactors: {
      depth: { shallow: 45, medium: 85, deep: 100 },
      drainage: { good: 100, moderate: 85, poor: 35 },
      slope: { flat: 100, gentle: 95, steep: 65 },
    },
    applicationScheduleType: 'sunflower_split',
    yieldUnitLabel: 'kg/da tane',
    targetYieldKgPerDekar: { drySemiArid: 170, drySubHumid: 240, irrigated: 350 },
    ph: { optMin: 6.0, optMax: 7.5, accMin: 5.5, accMax: 8.2, margMin: 5.0, margMax: 8.5 },
    salinity: { thresholdEc: 4.8, slopePercentPerDsM: 5.0, source: 'Maas & Grattan (1999) / FAO-29' },
    lime: { optMax: 15, accMax: 22, margMax: 30 },
    textureScores: {
      Kumlu: 60,
      'Tınlı-Kum': 72,
      'Kumlu-Tınlı': 85,
      Tınlı: 100,
      'Siltli-Tınlı': 100,
      'Kumlu-Killi-Tınlı': 95,
      'Killi-Tınlı': 95,
      'Siltli-Killi-Tınlı': 90,
      'Siltli-Kil': 78,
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
    agroZoneScores: {
      trakya_marmara: 100,
      guney_marmara: 100,
      kiyi_ege: 95,
      ic_ege_gecit: 95,
      sahil_akdeniz: 100,
      goller_yoresi: 95,
      ic_anadolu: 95,
      kiyi_karadeniz: 80,
      ic_karadeniz_gecit: 100,
      yuksek_dogu_yayla: 55,
      dogu_vadi_gecit: 85,
      igdir_ovasi: 95,
      guneydogu_gap: 85,
    },
    drylandRainfallScores: { semi_arid: 68, sub_humid: 100 },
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
    highOrganicMatterDemand: true,
    siteFactors: {
      depth: { shallow: 35, medium: 80, deep: 100 },
      drainage: { good: 100, moderate: 80, poor: 30 },
      slope: { flat: 100, gentle: 80, steep: 35 },
    },
    applicationScheduleType: 'beet_split',
    yieldUnitLabel: 'kg/da kök',
    targetYieldKgPerDekar: { irrigated: 6500 },
    maxSafeNitrogenKgPerDekar: { irrigated: 20 },
    ph: { optMin: 6.5, optMax: 8.0, accMin: 6.0, accMax: 8.4, margMin: 5.5, margMax: 8.6 },
    salinity: { thresholdEc: 7.0, slopePercentPerDsM: 5.9 },
    lime: { optMax: 20, accMax: 30, margMax: 40 },
    textureScores: {
      Kumlu: 55,
      'Tınlı-Kum': 70,
      'Kumlu-Tınlı': 85,
      Tınlı: 100,
      'Siltli-Tınlı': 100,
      'Kumlu-Killi-Tınlı': 92,
      'Killi-Tınlı': 90,
      'Siltli-Killi-Tınlı': 85,
      'Siltli-Kil': 65,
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
    agroZoneScores: {
      trakya_marmara: 100,
      guney_marmara: 95,
      kiyi_ege: 70,
      ic_ege_gecit: 100,
      sahil_akdeniz: 45,
      goller_yoresi: 100,
      ic_anadolu: 100,
      kiyi_karadeniz: 80,
      ic_karadeniz_gecit: 100,
      yuksek_dogu_yayla: 85,
      dogu_vadi_gecit: 95,
      igdir_ovasi: 95,
      guneydogu_gap: 45,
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
    siteFactors: {
      depth: { shallow: 45, medium: 85, deep: 100 },
      drainage: { good: 100, moderate: 85, poor: 35 },
      slope: { flat: 100, gentle: 85, steep: 40 },
    },
    applicationScheduleType: 'cotton_split',
    yieldUnitLabel: 'kg/da kütlü',
    targetYieldKgPerDekar: { irrigated: 500 },
    ph: { optMin: 6.0, optMax: 8.0, accMin: 5.5, accMax: 8.4, margMin: 5.2, margMax: 8.6 },
    salinity: { thresholdEc: 7.7, slopePercentPerDsM: 5.2 },
    lime: { optMax: 18, accMax: 28, margMax: 35 },
    textureScores: {
      Kumlu: 55,
      'Tınlı-Kum': 70,
      'Kumlu-Tınlı': 85,
      Tınlı: 100,
      'Siltli-Tınlı': 100,
      'Kumlu-Killi-Tınlı': 95,
      'Killi-Tınlı': 100,
      'Siltli-Killi-Tınlı': 95,
      'Siltli-Kil': 82,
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
    agroZoneScores: {
      trakya_marmara: 35,
      guney_marmara: 60,
      kiyi_ege: 100,
      ic_ege_gecit: 20,
      sahil_akdeniz: 100,
      goller_yoresi: 20,
      ic_anadolu: 20,
      kiyi_karadeniz: 20,
      ic_karadeniz_gecit: 20,
      yuksek_dogu_yayla: 15,
      dogu_vadi_gecit: 45,
      igdir_ovasi: 90,
      guneydogu_gap: 100,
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
    applicationScheduleType: 'canola_split',
    yieldUnitLabel: 'kg/da tane',
    targetYieldKgPerDekar: { drySemiArid: 240, drySubHumid: 340, irrigated: 420 },
    ph: { optMin: 6.0, optMax: 7.5, accMin: 5.5, accMax: 8.0, margMin: 5.2, margMax: 8.3 },
    // Maas & Grattan (1999) Agronomy Monograph 38 — Brassica napus (Tolerant)
    salinity: { thresholdEc: 11.0, slopePercentPerDsM: 13.0, source: 'Maas & Grattan (1999) / FAO-29' },
    lime: { optMax: 12, accMax: 20, margMax: 28 },
    textureScores: {
      Kumlu: 55,
      'Tınlı-Kum': 70,
      'Kumlu-Tınlı': 85,
      Tınlı: 100,
      'Siltli-Tınlı': 100,
      'Kumlu-Killi-Tınlı': 95,
      'Killi-Tınlı': 95,
      'Siltli-Killi-Tınlı': 90,
      'Siltli-Kil': 78,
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
    agroZoneScores: {
      trakya_marmara: 100,
      guney_marmara: 100,
      kiyi_ege: 95,
      ic_ege_gecit: 85,
      sahil_akdeniz: 90,
      goller_yoresi: 80,
      ic_anadolu: 80,
      kiyi_karadeniz: 85,
      ic_karadeniz_gecit: 85,
      yuksek_dogu_yayla: 45,
      dogu_vadi_gecit: 70,
      igdir_ovasi: 80,
      guneydogu_gap: 75,
    },
    drylandRainfallScores: { semi_arid: 65, sub_humid: 100 },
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
    yieldUnitLabel: 'kg/da tane',
    targetYieldKgPerDekar: { irrigated: 400 },
    ph: { optMin: 6.0, optMax: 7.0, accMin: 5.5, accMax: 7.8, margMin: 5.2, margMax: 8.1 },
    salinity: { thresholdEc: 5.0, slopePercentPerDsM: 20.0 },
    lime: { optMax: 10, accMax: 16, margMax: 22 },
    textureScores: {
      Kumlu: 60,
      'Tınlı-Kum': 75,
      'Kumlu-Tınlı': 90,
      Tınlı: 100,
      'Siltli-Tınlı': 100,
      'Kumlu-Killi-Tınlı': 92,
      'Killi-Tınlı': 90,
      'Siltli-Killi-Tınlı': 85,
      'Siltli-Kil': 68,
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
    agroZoneScores: {
      trakya_marmara: 75,
      guney_marmara: 85,
      kiyi_ege: 95,
      ic_ege_gecit: 40,
      sahil_akdeniz: 100,
      goller_yoresi: 45,
      ic_anadolu: 50,
      kiyi_karadeniz: 90,
      ic_karadeniz_gecit: 70,
      yuksek_dogu_yayla: 20,
      dogu_vadi_gecit: 55,
      igdir_ovasi: 80,
      guneydogu_gap: 90,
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
    siteFactors: {
      depth: { shallow: 75, medium: 95, deep: 100 },
      drainage: { good: 100, moderate: 75, poor: 20 },
      slope: { flat: 100, gentle: 95, steep: 70 },
    },
    applicationScheduleType: 'legume_base',
    yieldUnitLabel: 'kg/da tane',
    targetYieldKgPerDekar: { drySemiArid: 140, drySubHumid: 180, irrigated: 220 },
    ph: { optMin: 6.0, optMax: 8.0, accMin: 5.5, accMax: 8.4, margMin: 5.2, margMax: 8.6 },
    salinity: {
      thresholdEc: 1.3,
      slopePercentPerDsM: 15.0,
      source: 'Literatür Tahmini (Katerji et al., 2001 / Maas & Grattan — MS)',
    },
    lime: { optMax: 20, accMax: 30, margMax: 40 },
    textureScores: {
      Kumlu: 65,
      'Tınlı-Kum': 80,
      'Kumlu-Tınlı': 95,
      Tınlı: 100,
      'Siltli-Tınlı': 95,
      'Kumlu-Killi-Tınlı': 90,
      'Killi-Tınlı': 85,
      'Siltli-Killi-Tınlı': 80,
      'Siltli-Kil': 60,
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
    agroZoneScores: {
      trakya_marmara: 68, // İlkbahar nemi Ascochyta (antraknoz) riskini artırır
      guney_marmara: 80,
      kiyi_ege: 90,
      ic_ege_gecit: 100,
      sahil_akdeniz: 85,
      goller_yoresi: 100,
      ic_anadolu: 100,
      kiyi_karadeniz: 55,
      ic_karadeniz_gecit: 95,
      yuksek_dogu_yayla: 75,
      dogu_vadi_gecit: 95,
      igdir_ovasi: 90,
      guneydogu_gap: 100,
    },
    drylandRainfallScores: { semi_arid: 100, sub_humid: 80 },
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
    siteFactors: {
      depth: { shallow: 80, medium: 95, deep: 100 },
      drainage: { good: 100, moderate: 75, poor: 20 },
      slope: { flat: 100, gentle: 95, steep: 70 },
    },
    applicationScheduleType: 'legume_base',
    yieldUnitLabel: 'kg/da tane',
    targetYieldKgPerDekar: { drySemiArid: 130, drySubHumid: 165, irrigated: 200 },
    ph: { optMin: 6.0, optMax: 7.5, accMin: 5.5, accMax: 8.2, margMin: 5.2, margMax: 8.5 },
    // Mercimek tuzluluğa nohuttan daha hassastır (Katerji et al., 2001)
    salinity: {
      thresholdEc: 1.1,
      slopePercentPerDsM: 18.0,
      source: 'Literatür Tahmini (Katerji et al., 2001 — Hassas)',
    },
    lime: { optMax: 18, accMax: 25, margMax: 35 },
    textureScores: {
      Kumlu: 60,
      'Tınlı-Kum': 75,
      'Kumlu-Tınlı': 90,
      Tınlı: 100,
      'Siltli-Tınlı': 95,
      'Kumlu-Killi-Tınlı': 88,
      'Killi-Tınlı': 85,
      'Siltli-Killi-Tınlı': 80,
      'Siltli-Kil': 62,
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
    agroZoneScores: {
      trakya_marmara: 62,
      guney_marmara: 72,
      kiyi_ege: 80,
      ic_ege_gecit: 95,
      sahil_akdeniz: 75,
      goller_yoresi: 95,
      ic_anadolu: 100,
      kiyi_karadeniz: 50,
      ic_karadeniz_gecit: 90,
      yuksek_dogu_yayla: 75,
      dogu_vadi_gecit: 90,
      igdir_ovasi: 85,
      guneydogu_gap: 100,
    },
    drylandRainfallScores: { semi_arid: 100, sub_humid: 75 },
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
    chlorideSensitive: true,
    siteFactors: {
      depth: { shallow: 60, medium: 90, deep: 100 },
      drainage: { good: 100, moderate: 75, poor: 20 },
      slope: { flat: 100, gentle: 90, steep: 55 },
    },
    applicationScheduleType: 'legume_base',
    yieldUnitLabel: 'kg/da tane',
    targetYieldKgPerDekar: { irrigated: 280 },
    ph: { optMin: 6.0, optMax: 7.2, accMin: 5.5, accMax: 7.8, margMin: 5.2, margMax: 8.1 },
    salinity: { thresholdEc: 1.0, slopePercentPerDsM: 19.0 },
    lime: { optMax: 8, accMax: 15, margMax: 22 },
    textureScores: {
      Kumlu: 65,
      'Tınlı-Kum': 80,
      'Kumlu-Tınlı': 95,
      Tınlı: 100,
      'Siltli-Tınlı': 95,
      'Kumlu-Killi-Tınlı': 88,
      'Killi-Tınlı': 85,
      'Siltli-Killi-Tınlı': 80,
      'Siltli-Kil': 60,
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
    agroZoneScores: {
      trakya_marmara: 95,
      guney_marmara: 95,
      kiyi_ege: 90,
      ic_ege_gecit: 100,
      sahil_akdeniz: 85,
      goller_yoresi: 95,
      ic_anadolu: 100,
      kiyi_karadeniz: 100,
      ic_karadeniz_gecit: 100,
      yuksek_dogu_yayla: 80,
      dogu_vadi_gecit: 95,
      igdir_ovasi: 85,
      guneydogu_gap: 65,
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
    isPerennial: true,
    siteFactors: {
      depth: { shallow: 35, medium: 80, deep: 100 },
      drainage: { good: 100, moderate: 75, poor: 20 },
      slope: { flat: 100, gentle: 95, steep: 70 },
    },
    applicationScheduleType: 'perennial_legume',
    yieldUnitLabel: 'kg/da kuru ot',
    targetYieldKgPerDekar: { irrigated: 1400 },
    ph: { optMin: 6.5, optMax: 8.0, accMin: 6.0, accMax: 8.4, margMin: 5.8, margMax: 8.6 },
    salinity: { thresholdEc: 2.0, slopePercentPerDsM: 7.3 },
    lime: { optMax: 25, accMax: 35, margMax: 45 },
    textureScores: {
      Kumlu: 60,
      'Tınlı-Kum': 75,
      'Kumlu-Tınlı': 90,
      Tınlı: 100,
      'Siltli-Tınlı': 100,
      'Kumlu-Killi-Tınlı': 92,
      'Killi-Tınlı': 90,
      'Siltli-Killi-Tınlı': 85,
      'Siltli-Kil': 68,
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
    agroZoneScores: {
      trakya_marmara: 100,
      guney_marmara: 100,
      kiyi_ege: 100,
      ic_ege_gecit: 100,
      sahil_akdeniz: 90,
      goller_yoresi: 100,
      ic_anadolu: 100,
      kiyi_karadeniz: 90,
      ic_karadeniz_gecit: 100,
      yuksek_dogu_yayla: 100,
      dogu_vadi_gecit: 100,
      igdir_ovasi: 100,
      guneydogu_gap: 95,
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
    yieldUnitLabel: 'kg/da kuru ot',
    targetYieldKgPerDekar: { drySemiArid: 400, drySubHumid: 550, irrigated: 700 },
    ph: { optMin: 6.0, optMax: 7.8, accMin: 5.5, accMax: 8.2, margMin: 5.0, margMax: 8.5 },
    salinity: { thresholdEc: 3.0, slopePercentPerDsM: 11.0 },
    lime: { optMax: 18, accMax: 25, margMax: 35 },
    textureScores: {
      Kumlu: 65,
      'Tınlı-Kum': 78,
      'Kumlu-Tınlı': 90,
      Tınlı: 100,
      'Siltli-Tınlı': 100,
      'Kumlu-Killi-Tınlı': 95,
      'Killi-Tınlı': 95,
      'Siltli-Killi-Tınlı': 90,
      'Siltli-Kil': 78,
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
    agroZoneScores: {
      trakya_marmara: 95,
      guney_marmara: 100,
      kiyi_ege: 100,
      ic_ege_gecit: 100,
      sahil_akdeniz: 95,
      goller_yoresi: 100,
      ic_anadolu: 100,
      kiyi_karadeniz: 95,
      ic_karadeniz_gecit: 100,
      yuksek_dogu_yayla: 95,
      dogu_vadi_gecit: 100,
      igdir_ovasi: 95,
      guneydogu_gap: 100,
    },
    drylandRainfallScores: { semi_arid: 95, sub_humid: 100 },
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

  // ==================== STRATEJİK EK TARLA BİTKİLERİ (FAZ 3) ====================
  {
    id: 'patates',
    name: 'Patates',
    emoji: '🥔',
    category: 'Endüstri & Yağlı Tohum',
    waterRegime: 'irrigated_required',
    isLegume: false,
    chlorideSensitive: true,
    highOrganicMatterDemand: true,
    siteFactors: {
      depth: { shallow: 50, medium: 90, deep: 100 },
      drainage: { good: 100, moderate: 75, poor: 20 },
      slope: { flat: 100, gentle: 85, steep: 35 },
    },
    applicationScheduleType: 'potato_split',
    yieldUnitLabel: 'kg/da yumru',
    targetYieldKgPerDekar: { irrigated: 4000 },
    maxSafeNitrogenKgPerDekar: { irrigated: 24 },
    ph: { optMin: 5.5, optMax: 6.8, accMin: 5.0, accMax: 7.6, margMin: 4.8, margMax: 8.1 },
    salinity: { thresholdEc: 1.7, slopePercentPerDsM: 12.0 },
    lime: { optMax: 8, accMax: 15, margMax: 22 },
    textureScores: {
      Kumlu: 70,
      'Tınlı-Kum': 90,
      'Kumlu-Tınlı': 100,
      Tınlı: 100,
      'Siltli-Tınlı': 95,
      'Kumlu-Killi-Tınlı': 80,
      'Killi-Tınlı': 70,
      'Siltli-Killi-Tınlı': 65,
      'Siltli-Kil': 48,
      Killi: 40,
    },
    regionScores: {
      marmara: 95,
      ege: 95,
      akdeniz: 85,
      ic_anadolu: 100,
      karadeniz: 90,
      dogu_anadolu: 90,
      guneydogu: 70,
    },
    agroZoneScores: {
      trakya_marmara: 90,
      guney_marmara: 95,
      kiyi_ege: 95,
      ic_ege_gecit: 100,
      sahil_akdeniz: 85,
      goller_yoresi: 95,
      ic_anadolu: 100,
      kiyi_karadeniz: 85,
      ic_karadeniz_gecit: 95,
      yuksek_dogu_yayla: 90,
      dogu_vadi_gecit: 95,
      igdir_ovasi: 85,
      guneydogu_gap: 65,
    },
    npkBaseline: {
      irrigated: {
        nitrogen: { min: 14, max: 20 },
        phosphorus: { min: 8, max: 12 },
        potassium: { min: 16, max: 24 },
      },
    },
    agronomyNote: 'Hafif asit/nötr gevşek kumlu-tınlı toprakları ve klorsuz Potasyum Sülfatı sever; yüksek pH uyuz riskini artırır.',
  },
  {
    id: 'sogan',
    name: 'Kuru Soğan',
    emoji: '🧅',
    category: 'Endüstri & Yağlı Tohum',
    waterRegime: 'irrigated_required',
    isLegume: false,
    highOrganicMatterDemand: true,
    siteFactors: {
      depth: { shallow: 65, medium: 95, deep: 100 },
      drainage: { good: 100, moderate: 80, poor: 25 },
      slope: { flat: 100, gentle: 85, steep: 40 },
    },
    applicationScheduleType: 'vegetable_split',
    yieldUnitLabel: 'kg/da soğan',
    targetYieldKgPerDekar: { irrigated: 4500 },
    maxSafeNitrogenKgPerDekar: { irrigated: 20 },
    ph: { optMin: 6.0, optMax: 7.5, accMin: 5.5, accMax: 8.0, margMin: 5.2, margMax: 8.3 },
    salinity: { thresholdEc: 1.2, slopePercentPerDsM: 16.0 },
    lime: { optMax: 12, accMax: 20, margMax: 28 },
    textureScores: {
      Kumlu: 65,
      'Tınlı-Kum': 82,
      'Kumlu-Tınlı': 95,
      Tınlı: 100,
      'Siltli-Tınlı': 100,
      'Kumlu-Killi-Tınlı': 88,
      'Killi-Tınlı': 80,
      'Siltli-Killi-Tınlı': 75,
      'Siltli-Kil': 55,
      Killi: 50,
    },
    regionScores: {
      marmara: 95,
      ege: 95,
      akdeniz: 90,
      ic_anadolu: 100,
      karadeniz: 95,
      dogu_anadolu: 75,
      guneydogu: 85,
    },
    agroZoneScores: {
      trakya_marmara: 95,
      guney_marmara: 100,
      kiyi_ege: 95,
      ic_ege_gecit: 95,
      sahil_akdeniz: 90,
      goller_yoresi: 90,
      ic_anadolu: 100,
      kiyi_karadeniz: 80,
      ic_karadeniz_gecit: 100,
      yuksek_dogu_yayla: 70,
      dogu_vadi_gecit: 90,
      igdir_ovasi: 90,
      guneydogu_gap: 85,
    },
    npkBaseline: {
      irrigated: {
        nitrogen: { min: 12, max: 16 },
        phosphorus: { min: 8, max: 11 },
        potassium: { min: 10, max: 15 },
      },
    },
    agronomyNote: 'Tuzluluğa hassastır (1,2 dS/m); yüksek kükürt (S) ve iyi drenajlı tınlı toprak ister, geç azot depolama ömrünü azaltır.',
  },
  {
    id: 'domates',
    name: 'Sanayi Domatesi',
    emoji: '🍅',
    category: 'Endüstri & Yağlı Tohum',
    waterRegime: 'irrigated_required',
    isLegume: false,
    chlorideSensitive: true,
    highOrganicMatterDemand: true,
    siteFactors: {
      depth: { shallow: 50, medium: 90, deep: 100 },
      drainage: { good: 100, moderate: 80, poor: 20 },
      slope: { flat: 100, gentle: 85, steep: 40 },
    },
    applicationScheduleType: 'vegetable_split',
    yieldUnitLabel: 'kg/da domates',
    targetYieldKgPerDekar: { irrigated: 9000 },
    ph: { optMin: 6.0, optMax: 7.2, accMin: 5.5, accMax: 7.8, margMin: 5.2, margMax: 8.2 },
    salinity: { thresholdEc: 2.5, slopePercentPerDsM: 9.9 },
    lime: { optMax: 10, accMax: 18, margMax: 25 },
    textureScores: {
      Kumlu: 60,
      'Tınlı-Kum': 78,
      'Kumlu-Tınlı': 95,
      Tınlı: 100,
      'Siltli-Tınlı': 100,
      'Kumlu-Killi-Tınlı': 92,
      'Killi-Tınlı': 90,
      'Siltli-Killi-Tınlı': 85,
      'Siltli-Kil': 68,
      Killi: 60,
    },
    regionScores: {
      marmara: 100,
      ege: 100,
      akdeniz: 95,
      ic_anadolu: 90,
      karadeniz: 85,
      dogu_anadolu: 50,
      guneydogu: 90,
    },
    agroZoneScores: {
      trakya_marmara: 90,
      guney_marmara: 100,
      kiyi_ege: 100,
      ic_ege_gecit: 85,
      sahil_akdeniz: 95,
      goller_yoresi: 85,
      ic_anadolu: 90,
      kiyi_karadeniz: 75,
      ic_karadeniz_gecit: 95,
      yuksek_dogu_yayla: 35,
      dogu_vadi_gecit: 80,
      igdir_ovasi: 90,
      guneydogu_gap: 90,
    },
    npkBaseline: {
      irrigated: {
        nitrogen: { min: 14, max: 18 },
        phosphorus: { min: 8, max: 12 },
        potassium: { min: 16, max: 24 },
      },
    },
    agronomyNote: 'Yüksek potasyum (brix/renk) ve kalsiyum (çiçek burnu çürüklüğü önleme) ister; damla fertigasyonla bölünmüş besleme idealdir.',
  },
  {
    id: 'aspir',
    name: 'Aspir',
    emoji: '🌼',
    category: 'Endüstri & Yağlı Tohum',
    waterRegime: 'dry_preferred',
    isLegume: false,
    siteFactors: {
      depth: { shallow: 60, medium: 90, deep: 100 },
      drainage: { good: 100, moderate: 85, poor: 25 },
      slope: { flat: 100, gentle: 95, steep: 70 },
    },
    applicationScheduleType: 'sunflower_split',
    yieldUnitLabel: 'kg/da tane',
    targetYieldKgPerDekar: { drySemiArid: 140, drySubHumid: 190, irrigated: 260 },
    ph: { optMin: 6.0, optMax: 8.0, accMin: 5.5, accMax: 8.4, margMin: 5.2, margMax: 8.6 },
    salinity: { thresholdEc: 5.3, slopePercentPerDsM: 8.0, source: 'Maas & Grattan (1999) / FAO-29' },
    lime: { optMax: 20, accMax: 30, margMax: 40 },
    textureScores: {
      Kumlu: 60,
      'Tınlı-Kum': 75,
      'Kumlu-Tınlı': 88,
      Tınlı: 100,
      'Siltli-Tınlı': 100,
      'Kumlu-Killi-Tınlı': 95,
      'Killi-Tınlı': 95,
      'Siltli-Killi-Tınlı': 90,
      'Siltli-Kil': 78,
      Killi: 75,
    },
    regionScores: {
      marmara: 85,
      ege: 90,
      akdeniz: 85,
      ic_anadolu: 100,
      karadeniz: 75,
      dogu_anadolu: 85,
      guneydogu: 95,
    },
    agroZoneScores: {
      trakya_marmara: 80,
      guney_marmara: 85,
      kiyi_ege: 85,
      ic_ege_gecit: 100,
      sahil_akdeniz: 80,
      goller_yoresi: 100,
      ic_anadolu: 100,
      kiyi_karadeniz: 55,
      ic_karadeniz_gecit: 95,
      yuksek_dogu_yayla: 80,
      dogu_vadi_gecit: 95,
      igdir_ovasi: 90,
      guneydogu_gap: 95,
    },
    drylandRainfallScores: { semi_arid: 100, sub_humid: 85 },
    npkBaseline: {
      dry: {
        nitrogen: { min: 5, max: 8 },
        phosphorus: { min: 4, max: 6 },
        potassium: { min: 0, max: 4 },
      },
      irrigated: {
        nitrogen: { min: 8, max: 12 },
        phosphorus: { min: 5, max: 8 },
        potassium: { min: 4, max: 6 },
      },
    },
    agronomyNote: 'Kuraklığa, kirece ve tuzluluğa çok dayanıklı; yarı kurak nadas-tahıl alanları için ideal alternatif yağlı tohumdur.',
  },
  {
    id: 'korunga',
    name: 'Korunga',
    emoji: '🌸',
    category: 'Baklagil & Yem',
    waterRegime: 'dry_preferred',
    isLegume: true,
    isPerennial: true,
    siteFactors: {
      depth: { shallow: 75, medium: 95, deep: 100 },
      drainage: { good: 100, moderate: 75, poor: 20 },
      slope: { flat: 100, gentle: 100, steep: 85 },
    },
    applicationScheduleType: 'perennial_legume',
    yieldUnitLabel: 'kg/da kuru ot',
    targetYieldKgPerDekar: { drySemiArid: 450, drySubHumid: 600, irrigated: 800 },
    ph: { optMin: 6.8, optMax: 8.2, accMin: 6.2, accMax: 8.6, margMin: 5.8, margMax: 8.8 },
    salinity: {
      thresholdEc: 3.0,
      slopePercentPerDsM: 10.0,
      source: 'Literatür Tahmini (TAGEM Yem Bitkileri — Orta Dayanıklı)',
    },
    lime: { optMax: 30, accMax: 45, margMax: 60 },
    textureScores: {
      Kumlu: 70,
      'Tınlı-Kum': 82,
      'Kumlu-Tınlı': 95,
      Tınlı: 100,
      'Siltli-Tınlı': 95,
      'Kumlu-Killi-Tınlı': 90,
      'Killi-Tınlı': 85,
      'Siltli-Killi-Tınlı': 80,
      'Siltli-Kil': 65,
      Killi: 60,
    },
    regionScores: {
      marmara: 85,
      ege: 85,
      akdeniz: 75,
      ic_anadolu: 100,
      karadeniz: 80,
      dogu_anadolu: 100,
      guneydogu: 85,
    },
    agroZoneScores: {
      trakya_marmara: 80,
      guney_marmara: 85,
      kiyi_ege: 75,
      ic_ege_gecit: 100,
      sahil_akdeniz: 60,
      goller_yoresi: 100,
      ic_anadolu: 100,
      kiyi_karadeniz: 60,
      ic_karadeniz_gecit: 95,
      yuksek_dogu_yayla: 100,
      dogu_vadi_gecit: 100,
      igdir_ovasi: 90,
      guneydogu_gap: 80,
    },
    drylandRainfallScores: { semi_arid: 100, sub_humid: 90 },
    npkBaseline: {
      dry: {
        nitrogen: { min: 2, max: 4 },
        phosphorus: { min: 5, max: 8 },
        potassium: { min: 0, max: 4 },
      },
      irrigated: {
        nitrogen: { min: 3, max: 5 },
        phosphorus: { min: 6, max: 9 },
        potassium: { min: 4, max: 8 },
      },
    },
    agronomyNote: 'Kıraç, kireçli ve meyilli toprakların en dayanıklı çok yıllık yem baklagilidir; taban suyunu sevmez.',
  },
  {
    id: 'yem-bezelyesi',
    name: 'Yem Bezelyesi',
    emoji: '🫛',
    category: 'Baklagil & Yem',
    waterRegime: 'dry_or_irrigated',
    isLegume: true,
    siteFactors: {
      depth: { shallow: 75, medium: 95, deep: 100 },
      drainage: { good: 100, moderate: 80, poor: 25 },
      slope: { flat: 100, gentle: 95, steep: 70 },
    },
    applicationScheduleType: 'legume_base',
    yieldUnitLabel: 'kg/da kuru ot',
    targetYieldKgPerDekar: { drySemiArid: 450, drySubHumid: 650, irrigated: 850 },
    ph: { optMin: 6.0, optMax: 7.5, accMin: 5.5, accMax: 8.2, margMin: 5.0, margMax: 8.5 },
    salinity: {
      thresholdEc: 1.5,
      slopePercentPerDsM: 14.0,
      source: 'Literatür Tahmini (Maas & Grattan — Pisum sativum MS)',
    },
    lime: { optMax: 15, accMax: 22, margMax: 30 },
    textureScores: {
      Kumlu: 65,
      'Tınlı-Kum': 78,
      'Kumlu-Tınlı': 92,
      Tınlı: 100,
      'Siltli-Tınlı': 100,
      'Kumlu-Killi-Tınlı': 92,
      'Killi-Tınlı': 90,
      'Siltli-Killi-Tınlı': 85,
      'Siltli-Kil': 70,
      Killi: 65,
    },
    regionScores: {
      marmara: 100,
      ege: 100,
      akdeniz: 95,
      ic_anadolu: 95,
      karadeniz: 95,
      dogu_anadolu: 95,
      guneydogu: 90,
    },
    agroZoneScores: {
      trakya_marmara: 100,
      guney_marmara: 100,
      kiyi_ege: 100,
      ic_ege_gecit: 95,
      sahil_akdeniz: 95,
      goller_yoresi: 95,
      ic_anadolu: 95,
      kiyi_karadeniz: 95,
      ic_karadeniz_gecit: 100,
      yuksek_dogu_yayla: 90,
      dogu_vadi_gecit: 95,
      igdir_ovasi: 90,
      guneydogu_gap: 90,
    },
    drylandRainfallScores: { semi_arid: 90, sub_humid: 100 },
    npkBaseline: {
      dry: {
        nitrogen: { min: 2, max: 4 },
        phosphorus: { min: 4, max: 6 },
        potassium: { min: 0, max: 4 },
      },
      irrigated: {
        nitrogen: { min: 3, max: 5 },
        phosphorus: { min: 5, max: 8 },
        potassium: { min: 4, max: 6 },
      },
    },
    agronomyNote: 'Tahıllarla karışık veya tek başına ekilebilen, yüksek proteinli ve toprağa azot kazandıran kışlık/yazlık yem baklagilidir.',
  },

  // ==================== BAHÇE & ÇOK YILLIK ÜRÜNLER (FAZ 3) ====================
  {
    id: 'zeytin',
    name: 'Zeytin',
    emoji: '🫒',
    category: 'Bahçe & Çok Yıllık',
    waterRegime: 'dry_or_irrigated',
    isLegume: false,
    isPerennial: true,
    siteFactors: {
      depth: { shallow: 75, medium: 95, deep: 100 },
      drainage: { good: 100, moderate: 80, poor: 20 },
      slope: { flat: 100, gentle: 100, steep: 85 },
    },
    applicationScheduleType: 'orchard_perennial',
    yieldUnitLabel: 'kg/da zeytin',
    targetYieldKgPerDekar: { drySemiArid: 350, drySubHumid: 450, irrigated: 750 },
    ph: { optMin: 6.5, optMax: 8.0, accMin: 5.8, accMax: 8.5, margMin: 5.3, margMax: 8.7 },
    salinity: { thresholdEc: 4.0, slopePercentPerDsM: 6.0, source: 'Maas & Grattan (1999) / FAO-29 (Olea europaea MT)' },
    lime: { optMax: 25, accMax: 35, margMax: 45 },
    textureScores: {
      Kumlu: 70,
      'Tınlı-Kum': 82,
      'Kumlu-Tınlı': 95,
      Tınlı: 100,
      'Siltli-Tınlı': 95,
      'Kumlu-Killi-Tınlı': 92,
      'Killi-Tınlı': 88,
      'Siltli-Killi-Tınlı': 82,
      'Siltli-Kil': 65,
      Killi: 55,
    },
    regionScores: {
      marmara: 90,
      ege: 100,
      akdeniz: 100,
      ic_anadolu: 15,
      karadeniz: 40,
      dogu_anadolu: 10,
      guneydogu: 90,
    },
    agroZoneScores: {
      trakya_marmara: 70,
      guney_marmara: 100,
      kiyi_ege: 100,
      ic_ege_gecit: 25,
      sahil_akdeniz: 100,
      goller_yoresi: 35,
      ic_anadolu: 15,
      kiyi_karadeniz: 55,
      ic_karadeniz_gecit: 30,
      yuksek_dogu_yayla: 10,
      dogu_vadi_gecit: 20,
      igdir_ovasi: 25,
      guneydogu_gap: 95,
    },
    drylandRainfallScores: { semi_arid: 90, sub_humid: 100 },
    npkBaseline: {
      dry: {
        nitrogen: { min: 6, max: 9 },
        phosphorus: { min: 3, max: 5 },
        potassium: { min: 6, max: 10 },
      },
      irrigated: {
        nitrogen: { min: 10, max: 14 },
        phosphorus: { min: 5, max: 8 },
        potassium: { min: 12, max: 18 },
      },
    },
    agronomyNote: 'Kireçli ve meyilli Akdeniz/Ege/Güney Marmara topraklarına çok uyumludur; taban suyuna ve şiddetli kış donuna (-7 °C altı) hassastır.',
  },
  {
    id: 'findik',
    name: 'Fındık',
    emoji: '🌰',
    category: 'Bahçe & Çok Yıllık',
    waterRegime: 'dry_or_irrigated',
    isLegume: false,
    isPerennial: true,
    chlorideSensitive: true,
    highOrganicMatterDemand: true,
    siteFactors: {
      depth: { shallow: 65, medium: 95, deep: 100 },
      drainage: { good: 100, moderate: 85, poor: 25 },
      slope: { flat: 100, gentle: 100, steep: 90 },
    },
    applicationScheduleType: 'orchard_perennial',
    yieldUnitLabel: 'kg/da kabuklu fındık',
    targetYieldKgPerDekar: { drySemiArid: 110, drySubHumid: 170, irrigated: 220 },
    ph: { optMin: 5.5, optMax: 6.8, accMin: 5.0, accMax: 7.5, margMin: 4.5, margMax: 8.0 },
    salinity: {
      thresholdEc: 1.5,
      slopePercentPerDsM: 15.0,
      source: 'Literatür Tahmini (TAGEM Fındık Araştırma — Hassas)',
    },
    lime: { optMax: 5, accMax: 10, margMax: 18 },
    textureScores: {
      Kumlu: 60,
      'Tınlı-Kum': 75,
      'Kumlu-Tınlı': 90,
      Tınlı: 100,
      'Siltli-Tınlı': 100,
      'Kumlu-Killi-Tınlı': 92,
      'Killi-Tınlı': 90,
      'Siltli-Killi-Tınlı': 85,
      'Siltli-Kil': 70,
      Killi: 65,
    },
    regionScores: {
      marmara: 80,
      ege: 35,
      akdeniz: 20,
      ic_anadolu: 15,
      karadeniz: 100,
      dogu_anadolu: 15,
      guneydogu: 15,
    },
    agroZoneScores: {
      trakya_marmara: 85,
      guney_marmara: 70,
      kiyi_ege: 30,
      ic_ege_gecit: 25,
      sahil_akdeniz: 15,
      goller_yoresi: 25,
      ic_anadolu: 15,
      kiyi_karadeniz: 100,
      ic_karadeniz_gecit: 60,
      yuksek_dogu_yayla: 15,
      dogu_vadi_gecit: 20,
      igdir_ovasi: 20,
      guneydogu_gap: 15,
    },
    drylandRainfallScores: { semi_arid: 40, sub_humid: 100 },
    npkBaseline: {
      dry: {
        nitrogen: { min: 8, max: 12 },
        phosphorus: { min: 4, max: 6 },
        potassium: { min: 7, max: 11 },
      },
      drySubHumid: {
        nitrogen: { min: 9, max: 14 },
        phosphorus: { min: 4, max: 6 },
        potassium: { min: 8, max: 12 },
      },
      irrigated: {
        nitrogen: { min: 10, max: 15 },
        phosphorus: { min: 5, max: 7 },
        potassium: { min: 10, max: 14 },
      },
    },
    agronomyNote: 'Hafif asit (pH 5,5–6,8), organik maddece zengin ve yüksek nemli Karadeniz/Doğu Marmara kuşağına uygundur; kireçli topraklarda kloroz yapar.',
  },
  {
    id: 'ceviz',
    name: 'Ceviz',
    emoji: '🌰',
    category: 'Bahçe & Çok Yıllık',
    waterRegime: 'irrigated_required',
    isLegume: false,
    isPerennial: true,
    siteFactors: {
      depth: { shallow: 20, medium: 75, deep: 100 },
      drainage: { good: 100, moderate: 70, poor: 15 },
      slope: { flat: 100, gentle: 95, steep: 65 },
    },
    applicationScheduleType: 'orchard_perennial',
    yieldUnitLabel: 'kg/da kabuklu ceviz',
    targetYieldKgPerDekar: { irrigated: 350 },
    ph: { optMin: 6.0, optMax: 7.5, accMin: 5.5, accMax: 8.0, margMin: 5.2, margMax: 8.3 },
    salinity: { thresholdEc: 1.5, slopePercentPerDsM: 18.0, source: 'Maas & Grattan (1999) / FAO-29 (Juglans regia S)' },
    lime: { optMax: 12, accMax: 20, margMax: 28 },
    textureScores: {
      Kumlu: 55,
      'Tınlı-Kum': 75,
      'Kumlu-Tınlı': 92,
      Tınlı: 100,
      'Siltli-Tınlı': 100,
      'Kumlu-Killi-Tınlı': 90,
      'Killi-Tınlı': 85,
      'Siltli-Killi-Tınlı': 80,
      'Siltli-Kil': 55,
      Killi: 45,
    },
    regionScores: {
      marmara: 100,
      ege: 95,
      akdeniz: 75,
      ic_anadolu: 90,
      karadeniz: 95,
      dogu_anadolu: 75,
      guneydogu: 80,
    },
    agroZoneScores: {
      trakya_marmara: 95,
      guney_marmara: 100,
      kiyi_ege: 90,
      ic_ege_gecit: 95,
      sahil_akdeniz: 60,
      goller_yoresi: 95,
      ic_anadolu: 90,
      kiyi_karadeniz: 90,
      ic_karadeniz_gecit: 100,
      yuksek_dogu_yayla: 55,
      dogu_vadi_gecit: 95,
      igdir_ovasi: 90,
      guneydogu_gap: 80,
    },
    npkBaseline: {
      irrigated: {
        nitrogen: { min: 10, max: 15 },
        phosphorus: { min: 5, max: 8 },
        potassium: { min: 10, max: 16 },
      },
    },
    agronomyNote: 'Derin (>1,5 m) ve iyi drenajlı alüvyal/tınlı toprak ister; taban suyu ve tuzluluğa çok hassastır, çinko (Zn) ve bor (B) kritik önemdedir.',
  },
  {
    id: 'antep-fistigi',
    name: 'Antep Fıstığı',
    emoji: '🌳',
    category: 'Bahçe & Çok Yıllık',
    waterRegime: 'dry_or_irrigated',
    isLegume: false,
    isPerennial: true,
    siteFactors: {
      depth: { shallow: 65, medium: 90, deep: 100 },
      drainage: { good: 100, moderate: 80, poor: 20 },
      slope: { flat: 100, gentle: 100, steep: 85 },
    },
    applicationScheduleType: 'orchard_perennial',
    yieldUnitLabel: 'kg/da kuru fıstık',
    targetYieldKgPerDekar: { drySemiArid: 120, drySubHumid: 160, irrigated: 260 },
    ph: { optMin: 7.0, optMax: 8.2, accMin: 6.5, accMax: 8.6, margMin: 6.0, margMax: 8.8 },
    salinity: { thresholdEc: 6.0, slopePercentPerDsM: 8.0, source: 'Maas & Grattan (1999) / Ferguson (Pistacia vera MT-T)' },
    lime: { optMax: 30, accMax: 45, margMax: 60 },
    textureScores: {
      Kumlu: 65,
      'Tınlı-Kum': 80,
      'Kumlu-Tınlı': 95,
      Tınlı: 100,
      'Siltli-Tınlı': 95,
      'Kumlu-Killi-Tınlı': 90,
      'Killi-Tınlı': 85,
      'Siltli-Killi-Tınlı': 80,
      'Siltli-Kil': 60,
      Killi: 55,
    },
    regionScores: {
      marmara: 30,
      ege: 75,
      akdeniz: 80,
      ic_anadolu: 25,
      karadeniz: 15,
      dogu_anadolu: 20,
      guneydogu: 100,
    },
    agroZoneScores: {
      trakya_marmara: 25,
      guney_marmara: 45,
      kiyi_ege: 80,
      ic_ege_gecit: 35,
      sahil_akdeniz: 80,
      goller_yoresi: 40,
      ic_anadolu: 25,
      kiyi_karadeniz: 15,
      ic_karadeniz_gecit: 25,
      yuksek_dogu_yayla: 15,
      dogu_vadi_gecit: 55,
      igdir_ovasi: 60,
      guneydogu_gap: 100,
    },
    drylandRainfallScores: { semi_arid: 100, sub_humid: 85 },
    npkBaseline: {
      dry: {
        nitrogen: { min: 5, max: 8 },
        phosphorus: { min: 3, max: 5 },
        potassium: { min: 5, max: 9 },
      },
      irrigated: {
        nitrogen: { min: 8, max: 12 },
        phosphorus: { min: 5, max: 8 },
        potassium: { min: 10, max: 15 },
      },
    },
    agronomyNote: 'Çok kireçli, kurak ve sıcak yazlı Güneydoğu topraklarına mükemmel uyumludur; var/yok yılına (periyodisite) göre doz ve Zn/B ayarlanmalıdır.',
  },
  {
    id: 'bag',
    name: 'Bağ (Üzüm)',
    emoji: '🍇',
    category: 'Bahçe & Çok Yıllık',
    waterRegime: 'dry_or_irrigated',
    isLegume: false,
    isPerennial: true,
    chlorideSensitive: true,
    siteFactors: {
      depth: { shallow: 65, medium: 95, deep: 100 },
      drainage: { good: 100, moderate: 80, poor: 20 },
      slope: { flat: 100, gentle: 100, steep: 85 },
    },
    applicationScheduleType: 'orchard_perennial',
    yieldUnitLabel: 'kg/da üzüm',
    targetYieldKgPerDekar: { drySemiArid: 700, drySubHumid: 950, irrigated: 1800 },
    ph: { optMin: 6.0, optMax: 7.8, accMin: 5.5, accMax: 8.3, margMin: 5.0, margMax: 8.6 },
    salinity: { thresholdEc: 1.5, slopePercentPerDsM: 9.6 },
    lime: { optMax: 18, accMax: 28, margMax: 40 },
    textureScores: {
      Kumlu: 75,
      'Tınlı-Kum': 88,
      'Kumlu-Tınlı': 100,
      Tınlı: 100,
      'Siltli-Tınlı': 95,
      'Kumlu-Killi-Tınlı': 90,
      'Killi-Tınlı': 85,
      'Siltli-Killi-Tınlı': 80,
      'Siltli-Kil': 65,
      Killi: 55,
    },
    regionScores: {
      marmara: 95,
      ege: 100,
      akdeniz: 95,
      ic_anadolu: 95,
      karadeniz: 70,
      dogu_anadolu: 75,
      guneydogu: 100,
    },
    agroZoneScores: {
      trakya_marmara: 95,
      guney_marmara: 100,
      kiyi_ege: 100,
      ic_ege_gecit: 95,
      sahil_akdeniz: 95,
      goller_yoresi: 95,
      ic_anadolu: 95,
      kiyi_karadeniz: 55,
      ic_karadeniz_gecit: 95,
      yuksek_dogu_yayla: 45,
      dogu_vadi_gecit: 100,
      igdir_ovasi: 95,
      guneydogu_gap: 100,
    },
    drylandRainfallScores: { semi_arid: 95, sub_humid: 100 },
    npkBaseline: {
      dry: {
        nitrogen: { min: 5, max: 8 },
        phosphorus: { min: 3, max: 5 },
        potassium: { min: 6, max: 10 },
      },
      irrigated: {
        nitrogen: { min: 8, max: 12 },
        phosphorus: { min: 5, max: 8 },
        potassium: { min: 12, max: 18 },
      },
    },
    agronomyNote: 'Potasyum (şeker/aroma) ve demir/çinko dengesi kritiktir; klorsuz Potasyum Sülfat ve yüksek kireçte dayanıklı anaç (140 Ru, 1103 P) tercih edilmelidir.',
  },
  {
    id: 'elma',
    name: 'Elma',
    emoji: '🍎',
    category: 'Bahçe & Çok Yıllık',
    waterRegime: 'irrigated_required',
    isLegume: false,
    isPerennial: true,
    siteFactors: {
      depth: { shallow: 45, medium: 90, deep: 100 },
      drainage: { good: 100, moderate: 80, poor: 20 },
      slope: { flat: 100, gentle: 95, steep: 65 },
    },
    applicationScheduleType: 'orchard_perennial',
    yieldUnitLabel: 'kg/da elma',
    targetYieldKgPerDekar: { irrigated: 3500 },
    ph: { optMin: 6.0, optMax: 7.2, accMin: 5.5, accMax: 7.8, margMin: 5.0, margMax: 8.2 },
    salinity: { thresholdEc: 1.5, slopePercentPerDsM: 19.0, source: 'FAO-29 / Maas & Hoffman (1977) (Malus domestica S)' },
    lime: { optMax: 10, accMax: 18, margMax: 25 },
    textureScores: {
      Kumlu: 55,
      'Tınlı-Kum': 75,
      'Kumlu-Tınlı': 92,
      Tınlı: 100,
      'Siltli-Tınlı': 100,
      'Kumlu-Killi-Tınlı': 92,
      'Killi-Tınlı': 88,
      'Siltli-Killi-Tınlı': 82,
      'Siltli-Kil': 62,
      Killi: 55,
    },
    regionScores: {
      marmara: 95,
      ege: 85,
      akdeniz: 65,
      ic_anadolu: 100,
      karadeniz: 95,
      dogu_anadolu: 85,
      guneydogu: 45,
    },
    agroZoneScores: {
      trakya_marmara: 90,
      guney_marmara: 95,
      kiyi_ege: 70,
      ic_ege_gecit: 100,
      sahil_akdeniz: 35,
      goller_yoresi: 100,
      ic_anadolu: 100,
      kiyi_karadeniz: 85,
      ic_karadeniz_gecit: 100,
      yuksek_dogu_yayla: 80,
      dogu_vadi_gecit: 95,
      igdir_ovasi: 90,
      guneydogu_gap: 40,
    },
    npkBaseline: {
      irrigated: {
        nitrogen: { min: 10, max: 14 },
        phosphorus: { min: 5, max: 8 },
        potassium: { min: 12, max: 18 },
      },
    },
    agronomyNote: 'Yeterli kış soğuklama süresi ister (Isparta, Niğde, Karaman, Amasya); acı benek önleme için Kalsiyum (Ca) ve Bor/Çinko dengesi kritiktir.',
  },
  {
    id: 'kayisi',
    name: 'Kayısı',
    emoji: '🍑',
    category: 'Bahçe & Çok Yıllık',
    waterRegime: 'irrigated_required',
    isLegume: false,
    isPerennial: true,
    siteFactors: {
      depth: { shallow: 45, medium: 90, deep: 100 },
      drainage: { good: 100, moderate: 75, poor: 20 },
      slope: { flat: 100, gentle: 95, steep: 70 },
    },
    applicationScheduleType: 'orchard_perennial',
    yieldUnitLabel: 'kg/da yaş kayısı',
    targetYieldKgPerDekar: { irrigated: 1200 },
    ph: { optMin: 6.5, optMax: 7.8, accMin: 6.0, accMax: 8.3, margMin: 5.5, margMax: 8.6 },
    salinity: { thresholdEc: 1.6, slopePercentPerDsM: 24.0 },
    lime: { optMax: 15, accMax: 25, margMax: 35 },
    textureScores: {
      Kumlu: 60,
      'Tınlı-Kum': 78,
      'Kumlu-Tınlı': 95,
      Tınlı: 100,
      'Siltli-Tınlı': 95,
      'Kumlu-Killi-Tınlı': 90,
      'Killi-Tınlı': 85,
      'Siltli-Killi-Tınlı': 78,
      'Siltli-Kil': 58,
      Killi: 50,
    },
    regionScores: {
      marmara: 80,
      ege: 90,
      akdeniz: 90,
      ic_anadolu: 95,
      karadeniz: 65,
      dogu_anadolu: 95,
      guneydogu: 80,
    },
    agroZoneScores: {
      trakya_marmara: 75,
      guney_marmara: 85,
      kiyi_ege: 90,
      ic_ege_gecit: 95,
      sahil_akdeniz: 90,
      goller_yoresi: 95,
      ic_anadolu: 95,
      kiyi_karadeniz: 45,
      ic_karadeniz_gecit: 90,
      yuksek_dogu_yayla: 55,
      dogu_vadi_gecit: 100,
      igdir_ovasi: 100,
      guneydogu_gap: 80,
    },
    npkBaseline: {
      irrigated: {
        nitrogen: { min: 9, max: 13 },
        phosphorus: { min: 5, max: 7 },
        potassium: { min: 10, max: 16 },
      },
    },
    agronomyNote: 'Derin, havalanabilir tınlı toprakları sever (Malatya, Iğdır, Mut, İç Anadolu); tuzluluğa ve taban suyuna çok hassastır.',
  },
];

const CROP_PROFILE_BY_ID = new Map<string, CropAgronomicProfile>(
  CROP_AGRONOMIC_PROFILES.map((p) => [p.id, p]),
);

const CROP_PROFILE_BY_NORMALIZED_NAME = new Map<string, CropAgronomicProfile>(
  CROP_AGRONOMIC_PROFILES.map((p) => [normalizeTrKey(p.name), p]),
);

/**
 * Ürün adını (Türkçe karakter farkı veya "Ekmeklik Buğday", "Tane Mısır",
 * "Yağlık Ayçiçeği", "Kolza" gibi yaygın varyantlar dahil) agronomik profile eşler.
 */
export function findAgronomicProfile(cropName?: string): CropAgronomicProfile | undefined {
  if (!cropName?.trim()) return undefined;
  const norm = normalizeTrKey(cropName);

  const exact = CROP_PROFILE_BY_NORMALIZED_NAME.get(norm);
  if (exact) return exact;

  // Özel / birleşik ad varyantları (en spesifikten genele)
  if (norm.includes('karabugday')) {
    return undefined;
  }
  if (norm.includes('silaj') && norm.includes('misir')) {
    return CROP_PROFILE_BY_ID.get('silajlik-misir');
  }
  if (norm.includes('bugday')) return CROP_PROFILE_BY_ID.get('bugday');
  if (norm.includes('arpa')) return CROP_PROFILE_BY_ID.get('arpa');
  if (norm.includes('tritikale')) return CROP_PROFILE_BY_ID.get('tritikale');
  if (norm.includes('cavdar')) return CROP_PROFILE_BY_ID.get('cavdar');
  if (norm.includes('yulaf')) return CROP_PROFILE_BY_ID.get('yulaf');
  if (norm.includes('misir')) return CROP_PROFILE_BY_ID.get('misir');
  if (norm.includes('celtik') || norm.includes('pirinc')) {
    return CROP_PROFILE_BY_ID.get('celtik');
  }
  if (norm.includes('ayciceg')) return CROP_PROFILE_BY_ID.get('aycicegi');
  if (norm.includes('seker pancar') || norm === 'pancar') {
    return CROP_PROFILE_BY_ID.get('seker-pancari');
  }
  if (norm.includes('pamuk')) return CROP_PROFILE_BY_ID.get('pamuk');
  if (norm.includes('kanola') || norm.includes('kolza')) {
    return CROP_PROFILE_BY_ID.get('kanola');
  }
  if (norm.includes('soya')) return CROP_PROFILE_BY_ID.get('soya');
  if (norm.includes('nohut')) return CROP_PROFILE_BY_ID.get('nohut');
  if (norm.includes('mercimek')) return CROP_PROFILE_BY_ID.get('mercimek');
  if (norm.includes('fasulye')) return CROP_PROFILE_BY_ID.get('fasulye');
  if (norm.includes('yonca')) return CROP_PROFILE_BY_ID.get('yonca');
  if (norm.includes('korunga')) return CROP_PROFILE_BY_ID.get('korunga');
  if (norm.includes('bezelye')) return CROP_PROFILE_BY_ID.get('yem-bezelyesi');
  if (/(^|\s)fig(\s|$)/.test(norm) || norm.includes('macar fig') || norm.includes('adi fig')) {
    return CROP_PROFILE_BY_ID.get('fig');
  }
  if (norm.includes('patates')) return CROP_PROFILE_BY_ID.get('patates');
  if (norm.includes('sogan')) return CROP_PROFILE_BY_ID.get('sogan');
  if (norm.includes('domates')) return CROP_PROFILE_BY_ID.get('domates');
  if (norm.includes('aspir')) return CROP_PROFILE_BY_ID.get('aspir');
  if (norm.includes('zeytin')) return CROP_PROFILE_BY_ID.get('zeytin');
  if (norm.includes('findik')) return CROP_PROFILE_BY_ID.get('findik');
  if (norm.includes('ceviz')) return CROP_PROFILE_BY_ID.get('ceviz');
  if (norm.includes('antep') || norm.includes('fistik')) {
    return CROP_PROFILE_BY_ID.get('antep-fistigi');
  }
  if (norm.includes('uzum') || /(^|\s)bag(\s|$|\()/.test(norm)) {
    return CROP_PROFILE_BY_ID.get('bag');
  }
  if (norm.includes('elma')) return CROP_PROFILE_BY_ID.get('elma');
  if (norm.includes('kayisi')) return CROP_PROFILE_BY_ID.get('kayisi');

  return undefined;
}
