import {
  getFieldLandUse,
  isFallowCrop,
  isNonCropLandUse,
} from '../constants/crops';
import type {
  NdviParcelStats,
  NumericSatelliteIndexId,
  SatelliteDateComparison,
} from '../services/ndviService';
import type { CropSeason, Field } from '../types';

export const SPARSE_CANOPY_NDVI_THRESHOLD = 0.3;

export type AgronomyStatus =
  | 'on_track'
  | 'above_expected'
  | 'below_expected'
  | 'critical_low'
  | 'fallow_or_harvested'
  | 'unclassified';

export interface SatelliteAgronomyEvaluation {
  indexId: NumericSatelliteIndexId;
  cropLabel: string;
  stageLabel: string;
  daysSincePlanting?: number;
  seasonId?: string;
  expectedRange?: [number, number];
  status: AgronomyStatus;
  contextualLabel: string;
  badgeClass: string;
  contextualSummary: string;
  hasAgronomyContext: boolean;
  missingSeasonHint?: string;
  ndmiSoilMoistureCaveat?: string;
  suppressDropAlertReason?: string;
  isNaturalSenescenceStage?: boolean;
  isBareOrFallow?: boolean;
}

interface StageSpec {
  id: string;
  label: string;
  minDays: number;
  maxDays: number;
  ndvi: [number, number];
  ndre?: [number, number];
  ndmi?: [number, number];
  isEarlyEmergence?: boolean;
  isNaturalSenescence?: boolean;
  stageNote: string;
}

interface MonthStageSpec {
  months: number[]; // 1..12
  label: string;
  ndvi: [number, number];
  ndre?: [number, number];
  ndmi?: [number, number];
  isNaturalSenescence?: boolean;
  stageNote: string;
}

type CropArchetype =
  | 'winter_cereal'
  | 'canola'
  | 'summer_row'
  | 'long_summer_row'
  | 'perennial_forage'
  | 'evergreen_orchard'
  | 'deciduous_orchard'
  | 'generic_annual';

const WINTER_CEREAL_STAGES: StageSpec[] = [
  {
    id: 'germination',
    label: 'Çimlenme & Ekim Sonrası',
    minDays: 0,
    maxDays: 14,
    ndvi: [0.08, 0.25],
    ndre: [0.05, 0.17],
    isEarlyEmergence: true,
    stageNote: 'Tohum çimlenme aşamasında; toprak yüzeyi henüz baskın görünür.',
  },
  {
    id: 'emergence',
    label: 'Erken Çıkış',
    minDays: 15,
    maxDays: 45,
    ndvi: [0.18, 0.42],
    ndre: [0.1, 0.26],
    isEarlyEmergence: true,
    stageNote: 'Bitki çıkışı sürüyor; düşük-orta NDVI bu evrede olağandır.',
  },
  {
    id: 'tillering_winter',
    label: 'Kardeşlenme & Kışlama',
    minDays: 46,
    maxDays: 125,
    ndvi: [0.24, 0.58],
    ndre: [0.14, 0.35],
    ndmi: [0.02, 0.32],
    stageNote: 'Soğuk dönemde büyüme yavaşlar; kardeşlenme dengeli seyretmelidir.',
  },
  {
    id: 'stem_elongation',
    label: 'Sapa Kalkma & Hızlı Gelişim',
    minDays: 126,
    maxDays: 168,
    ndvi: [0.46, 0.78],
    ndre: [0.26, 0.48],
    ndmi: [0.14, 0.42],
    stageNote: 'Üst azot ve su ihtiyacının hızla arttığı yoğun büyüme dönemidir.',
  },
  {
    id: 'heading',
    label: 'Başaklanma & Çiçeklenme',
    minDays: 169,
    maxDays: 210,
    ndvi: [0.6, 0.86],
    ndre: [0.34, 0.58],
    ndmi: [0.18, 0.46],
    stageNote: 'Tepe biyokütle ve verim belirleme dönemi; bu evrede düşük skor kritiktir.',
  },
  {
    id: 'ripening',
    label: 'Süt/Hamur Olum & Sararma',
    minDays: 211,
    maxDays: 250,
    ndvi: [0.24, 0.62],
    ndre: [0.14, 0.38],
    ndmi: [-0.08, 0.24],
    isNaturalSenescence: true,
    stageNote: 'Tane dolumu ve doğal sararma sürecinde yeşil aksamın gerilemesi normaldir.',
  },
  {
    id: 'maturity',
    label: 'Hasat Olgunluğu',
    minDays: 251,
    maxDays: 400,
    ndvi: [0.12, 0.35],
    ndre: [0.08, 0.22],
    ndmi: [-0.2, 0.05],
    isNaturalSenescence: true,
    stageNote: 'Ürün kuruyarak hasat olgunluğuna yaklaşmıştır; düşük NDVI doğaldır.',
  },
];

const SPRING_CEREAL_STAGES: StageSpec[] = [
  {
    id: 'germination',
    label: 'Çimlenme',
    minDays: 0,
    maxDays: 12,
    ndvi: [0.08, 0.24],
    ndre: [0.05, 0.16],
    isEarlyEmergence: true,
    stageNote: 'Çimlenme evresinde çıplak toprak baskındır.',
  },
  {
    id: 'emergence',
    label: 'Erken Çıkış & Kardeşlenme',
    minDays: 13,
    maxDays: 34,
    ndvi: [0.2, 0.46],
    ndre: [0.12, 0.28],
    isEarlyEmergence: true,
    stageNote: 'Yazlık tahılda hızlı çıkış ve kardeşlenme evresi.',
  },
  {
    id: 'stem_elongation',
    label: 'Sapa Kalkma',
    minDays: 35,
    maxDays: 65,
    ndvi: [0.46, 0.76],
    ndre: [0.26, 0.46],
    ndmi: [0.14, 0.4],
    stageNote: 'Hızlı boylanma ve yaprak kapatma evresi.',
  },
  {
    id: 'heading',
    label: 'Başaklanma & Çiçeklenme',
    minDays: 66,
    maxDays: 95,
    ndvi: [0.58, 0.85],
    ndre: [0.33, 0.56],
    ndmi: [0.18, 0.45],
    stageNote: 'Tepe gelişim evresi; su ve besin stresi doğrudan verimi etkiler.',
  },
  {
    id: 'ripening',
    label: 'Olgunlaşma & Sararma',
    minDays: 96,
    maxDays: 130,
    ndvi: [0.22, 0.58],
    ndre: [0.12, 0.36],
    ndmi: [-0.08, 0.22],
    isNaturalSenescence: true,
    stageNote: 'Doğal olgunlaşma sürecinde NDVI düşüşü beklenir.',
  },
  {
    id: 'maturity',
    label: 'Hasat Olgunluğu',
    minDays: 131,
    maxDays: 240,
    ndvi: [0.12, 0.35],
    ndre: [0.08, 0.22],
    ndmi: [-0.2, 0.05],
    isNaturalSenescence: true,
    stageNote: 'Hasat olgunluğuna ulaşmış kuru bitki örtüsü.',
  },
];

const CANOLA_STAGES: StageSpec[] = [
  {
    id: 'germination',
    label: 'Çimlenme & Erken Çıkış',
    minDays: 0,
    maxDays: 20,
    ndvi: [0.08, 0.28],
    ndre: [0.05, 0.18],
    isEarlyEmergence: true,
    stageNote: 'Kanolada erken çıkış dönemi.',
  },
  {
    id: 'rosette',
    label: 'Rozet Oluşumu',
    minDays: 21,
    maxDays: 65,
    ndvi: [0.26, 0.58],
    ndre: [0.15, 0.36],
    ndmi: [0.05, 0.35],
    stageNote: 'Kış öncesi güçlü rozet gelişimi kışa dayanıklılık sağlar.',
  },
  {
    id: 'overwinter_bolt',
    label: 'Kışlama & Sapa Kalkma',
    minDays: 66,
    maxDays: 145,
    ndvi: [0.35, 0.72],
    ndre: [0.2, 0.44],
    ndmi: [0.1, 0.4],
    stageNote: 'Kış çıkışında sapa kalkma ve hızlı yeşil aksam artışı görülür.',
  },
  {
    id: 'flowering_pod',
    label: 'Çiçeklenme & Kapsül Dolumu',
    minDays: 146,
    maxDays: 195,
    ndvi: [0.5, 0.84],
    ndre: [0.28, 0.54],
    ndmi: [0.16, 0.45],
    stageNote: 'Yoğun sarı çiçeklenme sırasında NDVI geçici olarak bir miktar yumuşayabilir.',
  },
  {
    id: 'ripening',
    label: 'Olgunlaşma & Kuruma',
    minDays: 196,
    maxDays: 245,
    ndvi: [0.22, 0.58],
    ndre: [0.12, 0.35],
    ndmi: [-0.08, 0.22],
    isNaturalSenescence: true,
    stageNote: 'Kapsül olgunlaşmasıyla birlikte doğal sararma başlar.',
  },
  {
    id: 'maturity',
    label: 'Hasat Olgunluğu',
    minDays: 246,
    maxDays: 365,
    ndvi: [0.12, 0.35],
    ndre: [0.08, 0.22],
    isNaturalSenescence: true,
    stageNote: 'Hasat dönemine yaklaşılmış kuru bitki dokusu.',
  },
];

const SUMMER_ROW_STAGES: StageSpec[] = [
  {
    id: 'germination',
    label: 'Çimlenme & Çıkış Öncesi',
    minDays: 0,
    maxDays: 15,
    ndvi: [0.08, 0.25],
    ndre: [0.05, 0.16],
    isEarlyEmergence: true,
    stageNote: 'Sıra bitkisinde çimlenme dönemi; toprak yüzeyi henüz açıktır.',
  },
  {
    id: 'early_vegetative',
    label: 'Erken Çıkış & Fide',
    minDays: 16,
    maxDays: 35,
    ndvi: [0.18, 0.45],
    ndre: [0.1, 0.27],
    isEarlyEmergence: true,
    stageNote: 'Sıra araları henüz açık olduğundan orta-düşük NDVI olağandır.',
  },
  {
    id: 'canopy_closure',
    label: 'Hızlı Vejetatif & Sıra Kapanması',
    minDays: 36,
    maxDays: 65,
    ndvi: [0.45, 0.78],
    ndre: [0.26, 0.48],
    ndmi: [0.15, 0.42],
    stageNote: 'Sıra aralarının hızla kapandığı dönem; su ve azot takibi önemlidir.',
  },
  {
    id: 'peak_reproductive',
    label: 'Çiçeklenme & Tepe Gelişim',
    minDays: 66,
    maxDays: 105,
    ndvi: [0.62, 0.88],
    ndre: [0.35, 0.6],
    ndmi: [0.2, 0.48],
    stageNote: 'Verimin belirlendiği tam kapanma ve üreme dönemi; düşüşler sahada kontrol edilmelidir.',
  },
  {
    id: 'ripening',
    label: 'Ürün Dolumu & Olgunlaşma',
    minDays: 106,
    maxDays: 145,
    ndvi: [0.28, 0.65],
    ndre: [0.16, 0.4],
    ndmi: [-0.05, 0.28],
    isNaturalSenescence: true,
    stageNote: 'Olgunlaşmayla birlikte alt yapraklarda doğal sararma görülür.',
  },
  {
    id: 'maturity',
    label: 'Hasat Olgunluğu',
    minDays: 146,
    maxDays: 260,
    ndvi: [0.14, 0.38],
    ndre: [0.08, 0.24],
    isNaturalSenescence: true,
    stageNote: 'Ürün hasat olgunluğuna ulaşmıştır; düşük yeşil aksam normaldir.',
  },
];

const LONG_SUMMER_ROW_STAGES: StageSpec[] = [
  {
    id: 'germination',
    label: 'Çimlenme',
    minDays: 0,
    maxDays: 18,
    ndvi: [0.08, 0.24],
    ndre: [0.05, 0.16],
    isEarlyEmergence: true,
    stageNote: 'Çimlenme aşamasında toprak yüzeyi baskındır.',
  },
  {
    id: 'early_leaf',
    label: 'Erken Çıkış & Yapraklanma',
    minDays: 19,
    maxDays: 45,
    ndvi: [0.18, 0.46],
    ndre: [0.1, 0.28],
    isEarlyEmergence: true,
    stageNote: 'Genç bitki ve açık sıra araları nedeniyle orta-düşük NDVI doğaldır.',
  },
  {
    id: 'vegetative',
    label: 'Sıra Kapanması & Vejetatif Gelişim',
    minDays: 46,
    maxDays: 85,
    ndvi: [0.48, 0.8],
    ndre: [0.28, 0.5],
    ndmi: [0.16, 0.44],
    stageNote: 'Yoğun yapraklanma ve sıra kapanması dönemi.',
  },
  {
    id: 'peak',
    label: 'Tepe Gelişim (Koza / Kök Büyümesi)',
    minDays: 86,
    maxDays: 145,
    ndvi: [0.62, 0.88],
    ndre: [0.36, 0.58],
    ndmi: [0.2, 0.48],
    stageNote: 'En yüksek su ve besin tüketiminin olduğu verim dönemi.',
  },
  {
    id: 'ripening',
    label: 'Olgunlaşma',
    minDays: 146,
    maxDays: 190,
    ndvi: [0.3, 0.68],
    ndre: [0.18, 0.42],
    ndmi: [0.0, 0.3],
    isNaturalSenescence: true,
    stageNote: 'Olgunlaşma ve hasada hazırlık dönemi.',
  },
  {
    id: 'maturity',
    label: 'Hasat Dönemi',
    minDays: 191,
    maxDays: 300,
    ndvi: [0.16, 0.45],
    ndre: [0.1, 0.28],
    isNaturalSenescence: true,
    stageNote: 'Hasat / koza açımı dönemi.',
  },
];

const GENERIC_ANNUAL_STAGES: StageSpec[] = [
  {
    id: 'germination',
    label: 'Çimlenme & Erken Çıkış',
    minDays: 0,
    maxDays: 25,
    ndvi: [0.1, 0.34],
    ndre: [0.06, 0.22],
    isEarlyEmergence: true,
    stageNote: 'Ekim sonrası erken çıkış dönemi.',
  },
  {
    id: 'early_growth',
    label: 'Erken Gelişim',
    minDays: 26,
    maxDays: 55,
    ndvi: [0.26, 0.58],
    ndre: [0.15, 0.36],
    ndmi: [0.06, 0.36],
    stageNote: 'Bitki örtüsü gelişme aşamasında.',
  },
  {
    id: 'peak_growth',
    label: 'Aktif Vejetatif & Tepe Gelişim',
    minDays: 56,
    maxDays: 115,
    ndvi: [0.5, 0.84],
    ndre: [0.28, 0.54],
    ndmi: [0.15, 0.44],
    stageNote: 'Aktif büyüme ve tepe gelişim evresi.',
  },
  {
    id: 'ripening',
    label: 'Olgunlaşma & Hasat Yakını',
    minDays: 116,
    maxDays: 220,
    ndvi: [0.22, 0.62],
    ndre: [0.12, 0.38],
    isNaturalSenescence: true,
    stageNote: 'Olgunlaşma dönemine girildiği için yeşil aksamda kademeli düşüş doğaldır.',
  },
];

const PERENNIAL_FORAGE_MONTHS: MonthStageSpec[] = [
  {
    months: [11, 12, 1, 2],
    label: 'Kış Dinlenmesi',
    ndvi: [0.22, 0.52],
    ndre: [0.14, 0.32],
    stageNote: 'Soğuk dönemde çok yıllık yem bitkisi yavaş gelişir veya dinlenir.',
  },
  {
    months: [3, 4],
    label: 'Bahar Sürgünü',
    ndvi: [0.45, 0.82],
    ndre: [0.25, 0.52],
    ndmi: [0.14, 0.44],
    stageNote: 'İlk biçim öncesi yoğun bahar gelişimi.',
  },
  {
    months: [5, 6, 7, 8, 9],
    label: 'Aktif Biçim & Yeniden Sürgün',
    ndvi: [0.32, 0.85],
    ndre: [0.18, 0.54],
    ndmi: [0.06, 0.45],
    stageNote: 'Biçim hemen sonrasında NDVI geçici olarak düşer, sulamayla hızla toparlanır.',
  },
  {
    months: [10],
    label: 'Sonbahar Gelişimi',
    ndvi: [0.35, 0.7],
    ndre: [0.2, 0.44],
    ndmi: [0.08, 0.38],
    stageNote: 'Sonbahar sürgünü ve kışa hazırlık.',
  },
];

const EVERGREEN_ORCHARD_MONTHS: MonthStageSpec[] = [
  {
    months: [12, 1, 2],
    label: 'Kış Dönemi (Herdem Yeşil)',
    ndvi: [0.34, 0.66],
    ndre: [0.2, 0.42],
    stageNote: 'Sıra araları toprak veya örtü bitkisi gösterdiğinden tarla ürünlerine göre orta-yüksek NDVI normaldir.',
  },
  {
    months: [3, 4, 5, 6, 7, 8, 9, 10, 11],
    label: 'Aktif Gelişim (Herdem Yeşil)',
    ndvi: [0.38, 0.74],
    ndre: [0.22, 0.48],
    ndmi: [0.06, 0.38],
    stageNote: 'Ağaç taç örtüsü ve sıra arası açıklığına göre dengeli yeşil aksam beklenir.',
  },
];

const DECIDUOUS_ORCHARD_MONTHS: MonthStageSpec[] = [
  {
    months: [11, 12, 1, 2, 3],
    label: 'Yaprak Dökümü / Kış Dinlenmesi',
    ndvi: [0.14, 0.4],
    ndre: [0.08, 0.24],
    stageNote: 'Ağaç/bağ kış uykusunda yapraksız olduğu için düşük NDVI tamamen normaldir.',
  },
  {
    months: [4, 5],
    label: 'Yapraklanma & Çiçeklenme',
    ndvi: [0.35, 0.68],
    ndre: [0.2, 0.42],
    ndmi: [0.08, 0.38],
    stageNote: 'Yeni yapraklanma ve taç gelişimi sürüyor.',
  },
  {
    months: [6, 7, 8, 9],
    label: 'Tepe Yaprak & Meyve Gelişimi',
    ndvi: [0.46, 0.78],
    ndre: [0.26, 0.48],
    ndmi: [0.1, 0.4],
    stageNote: 'Tam yaprak dönemi; yaz sulama ve besin dengesi kritik önemdedir.',
  },
  {
    months: [10],
    label: 'Hasat & Sonbahar Sararması',
    ndvi: [0.26, 0.58],
    ndre: [0.15, 0.35],
    isNaturalSenescence: true,
    stageNote: 'Sonbahar yaprak sararması nedeniyle yeşil aksamın düşmesi doğaldır.',
  },
];

const MEADOW_PASTURE_MONTHS: MonthStageSpec[] = [
  {
    months: [12, 1, 2],
    label: 'Kış Dinlenmesi',
    ndvi: [0.18, 0.48],
    ndre: [0.1, 0.28],
    stageNote: 'Kış soğuklarında ot örtüsü durgun veya yarı yeşil seyreder.',
  },
  {
    months: [3, 4, 5, 6],
    label: 'Bahar Ot Gelişimi',
    ndvi: [0.42, 0.78],
    ndre: [0.24, 0.48],
    ndmi: [0.1, 0.4],
    stageNote: 'Bahar yağışlarıyla birlikte aktif ot gelişimi dönemi.',
  },
  {
    months: [7, 8, 9],
    label: 'Yaz Kurak / Otlatma Dönemi',
    ndvi: [0.18, 0.52],
    ndre: [0.1, 0.32],
    stageNote: 'Yaz sıcakları ve biçim/otlatma etkisiyle ot örtüsü doğal olarak kuruyabilir.',
  },
  {
    months: [10, 11],
    label: 'Sonbahar Yeşillenmesi',
    ndvi: [0.24, 0.58],
    ndre: [0.14, 0.35],
    stageNote: 'Sonbahar yağışlarıyla yeni ot çıkışı.',
  },
];

function normalizeTextTR(value?: string): string {
  return (value ?? '').trim().toLocaleLowerCase('tr-TR');
}

function parseIsoDayUtc(iso: string): number | null {
  if (!iso || iso.length < 10) return null;
  const parts = iso.slice(0, 10).split('-').map(Number);
  if (parts.length !== 3 || parts.some((p) => !Number.isFinite(p))) return null;
  return Date.UTC(parts[0], parts[1] - 1, parts[2]);
}

function diffDaysIso(fromIso: string, toIso: string): number | null {
  const a = parseIsoDayUtc(fromIso);
  const b = parseIsoDayUtc(toIso);
  if (a === null || b === null) return null;
  return Math.round((b - a) / (24 * 60 * 60 * 1000));
}

function getMonthFromIso(iso: string): number {
  const parts = iso.slice(0, 10).split('-').map(Number);
  if (parts.length >= 2 && Number.isFinite(parts[1]) && parts[1] >= 1 && parts[1] <= 12) {
    return parts[1];
  }
  return new Date().getMonth() + 1;
}

function formatScoreTR(val: number): string {
  return val.toLocaleString('tr-TR', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  });
}

function formatDateTR(iso: string): string {
  const ms = parseIsoDayUtc(iso);
  if (ms === null) return iso;
  return new Date(ms).toLocaleDateString('tr-TR');
}

export function detectCropArchetype(cropName?: string): CropArchetype {
  const c = normalizeTextTR(cropName);
  if (!c) return 'generic_annual';

  if (
    c.includes('buğday') ||
    c.includes('bugday') ||
    c.includes('arpa') ||
    c.includes('yulaf') ||
    c.includes('tritikale') ||
    c.includes('çavdar') ||
    c.includes('cavdar') ||
    c.includes('fiğ') ||
    c.includes('fig') ||
    c.includes('yem bezelye')
  ) {
    return 'winter_cereal';
  }
  if (c.includes('kanola') || c.includes('kolza')) {
    return 'canola';
  }
  if (c.includes('pamuk') || c.includes('pancar')) {
    return 'long_summer_row';
  }
  if (
    c.includes('mısır') ||
    c.includes('misir') ||
    c.includes('ayçiçe') ||
    c.includes('aycice') ||
    c.includes('soya') ||
    c.includes('çeltik') ||
    c.includes('celtik') ||
    c.includes('patates') ||
    c.includes('domates') ||
    c.includes('soğan') ||
    c.includes('sogan') ||
    c.includes('aspir') ||
    c.includes('nohut') ||
    c.includes('mercimek') ||
    c.includes('fasulye')
  ) {
    return 'summer_row';
  }
  if (c.includes('yonca') || c.includes('korunga')) {
    return 'perennial_forage';
  }
  if (c.includes('zeytin')) {
    return 'evergreen_orchard';
  }
  if (
    c.includes('fındık') ||
    c.includes('findik') ||
    c.includes('ceviz') ||
    c.includes('fıstık') ||
    c.includes('fistik') ||
    c.includes('bağ') ||
    c.includes('bag') ||
    c.includes('üzüm') ||
    c.includes('uzum') ||
    c.includes('elma') ||
    c.includes('kayısı') ||
    c.includes('kayisi') ||
    c.includes('kiraz') ||
    c.includes('şeftali') ||
    c.includes('seftali')
  ) {
    return 'deciduous_orchard';
  }
  return 'generic_annual';
}

function resolveSeasonContext(
  fieldId: string,
  seasons: readonly CropSeason[],
  observationDate: string,
): {
  kind: 'in_season' | 'pre_planting' | 'post_harvest' | 'none';
  season?: CropSeason;
  daysDelta?: number;
} {
  const fieldSeasons = seasons
    .filter((s) => s.fieldId === fieldId && Boolean(s.plantingDate))
    .sort((a, b) => b.plantingDate.localeCompare(a.plantingDate));

  if (fieldSeasons.length === 0) {
    return { kind: 'none' };
  }

  // 1) Gözlem tarihini doğrudan kapsayan sezon (plantingDate <= obsDate <= harvestDate veya aktif)
  for (const s of fieldSeasons) {
    const daysSincePlanting = diffDaysIso(s.plantingDate, observationDate);
    if (daysSincePlanting === null || daysSincePlanting < 0) continue;

    if (s.harvestDate) {
      const daysAfterHarvest = diffDaysIso(s.harvestDate, observationDate);
      if (daysAfterHarvest !== null && daysAfterHarvest < 0) {
        return { kind: 'in_season', season: s, daysDelta: daysSincePlanting };
      }
    } else if (s.status === 'active') {
      return { kind: 'in_season', season: s, daysDelta: daysSincePlanting };
    }
  }

  // 2) Gözlem tarihi yakın dönemli (<= 150 gün) bir hasat tarihinden sonraysa -> Hasat Sonrası
  const MAX_POST_HARVEST_DAYS = 150;
  const harvestedBeforeObs = fieldSeasons
    .filter((s) => {
      if (s.harvestDate) {
        const afterH = diffDaysIso(s.harvestDate, observationDate);
        return afterH !== null && afterH >= 0 && afterH <= MAX_POST_HARVEST_DAYS;
      }
      if (s.status === 'harvested') {
        const afterP = diffDaysIso(s.plantingDate, observationDate);
        return afterP !== null && afterP > 0 && afterP <= 365;
      }
      return false;
    })
    .sort((a, b) =>
      (b.harvestDate ?? b.plantingDate).localeCompare(
        a.harvestDate ?? a.plantingDate,
      ),
    );

  if (harvestedBeforeObs.length > 0) {
    const latestHarvested = harvestedBeforeObs[0];
    const daysAfter = latestHarvested.harvestDate
      ? (diffDaysIso(latestHarvested.harvestDate, observationDate) ?? undefined)
      : undefined;
    return {
      kind: 'post_harvest',
      season: latestHarvested,
      daysDelta: daysAfter,
    };
  }

  // 3) Gözlem tarihi yaklaşan bir ekim tarihinden 1-90 gün önceyse -> Ekim Öncesi
  const upcoming = [...fieldSeasons]
    .filter((s) => {
      const d = diffDaysIso(observationDate, s.plantingDate);
      return d !== null && d > 0 && d <= 90;
    })
    .sort((a, b) => a.plantingDate.localeCompare(b.plantingDate));

  if (upcoming.length > 0) {
    const daysUntil = diffDaysIso(observationDate, upcoming[0].plantingDate) ?? 0;
    return {
      kind: 'pre_planting',
      season: upcoming[0],
      daysDelta: daysUntil,
    };
  }

  return { kind: 'none' };
}

function getExpectedRangeForIndex(
  stage: Pick<StageSpec, 'ndvi' | 'ndre' | 'ndmi'>,
  indexId: NumericSatelliteIndexId,
): [number, number] | undefined {
  if (indexId === 'ndvi') return stage.ndvi;
  if (indexId === 'ndre') return stage.ndre;
  return stage.ndmi;
}

function classifyAgainstExpectedRange(
  indexId: NumericSatelliteIndexId,
  mean: number,
  expectedRange: [number, number],
  stageLabel: string,
  stageNote: string,
): {
  status: AgronomyStatus;
  contextualLabel: string;
  badgeClass: string;
  contextualSummary: string;
} {
  const [expMin, expMax] = expectedRange;
  const criticalGap = indexId === 'ndre' ? 0.1 : 0.14;
  const rangeStr = `${formatScoreTR(expMin)}–${formatScoreTR(expMax)}`;
  const indexName =
    indexId === 'ndmi'
      ? 'NDMI (nem)'
      : indexId === 'ndre'
        ? 'NDRE (klorofil)'
        : 'NDVI';

  if (mean < expMin - criticalGap) {
    return {
      status: 'critical_low',
      contextualLabel: 'Dönemine Göre Kritik Düşük',
      badgeClass: 'border-red-300 bg-red-50 text-red-900',
      contextualSummary: `${stageLabel} evresi için beklenen ${indexName} aralığı ${rangeStr} iken ölçülen değer (${formatScoreTR(mean)}) belirgin biçimde altında. ${stageNote} Sahada çıkış, su/besin stresi veya hastalık kontrolü önerilir.`,
    };
  }

  if (mean < expMin) {
    return {
      status: 'below_expected',
      contextualLabel: 'Dönemine Göre Beklenenin Altında',
      badgeClass: 'border-amber-300 bg-amber-50 text-amber-950',
      contextualSummary: `${stageLabel} evresinde beklenen ${indexName} bandı ${rangeStr} civarındadır; mevcut değer (${formatScoreTR(mean)}) hafif geride kalıyor. ${stageNote}`,
    };
  }

  if (mean > expMax + 0.06) {
    return {
      status: 'above_expected',
      contextualLabel: 'Dönemine Göre Güçlü Gelişim',
      badgeClass: 'border-emerald-300 bg-emerald-100 text-emerald-950',
      contextualSummary: `${stageLabel} evresi için beklenen ${rangeStr} bandının da üzerinde (${formatScoreTR(mean)}) çok güçlü gelişim görünüyor. ${stageNote}`,
    };
  }

  return {
    status: 'on_track',
    contextualLabel: 'Dönemine Göre Normal',
    badgeClass: 'border-emerald-200 bg-emerald-50 text-emerald-950',
    contextualSummary: `${stageLabel} evresi için ölçülen ${indexName} (${formatScoreTR(mean)}) beklenen ${rangeStr} aralığındadır. ${stageNote}`,
  };
}

function buildNdmiSparseCanopyCaveat(options: {
  indexId: NumericSatelliteIndexId;
  pairedNdviMean?: number;
  isBareOrFallow?: boolean;
  isEarlyEmergence?: boolean;
  expectedNdviMax?: number;
}): string | undefined {
  if (options.indexId !== 'ndmi') return undefined;

  if (
    typeof options.pairedNdviMean === 'number' &&
    Number.isFinite(options.pairedNdviMean)
  ) {
    if (options.pairedNdviMean < SPARSE_CANOPY_NDVI_THRESHOLD) {
      return `Bitki örtüsü seyrek (NDVI: ${formatScoreTR(options.pairedNdviMean)} < 0,30) — bu NDMI değeri bitki su stresinden çok yağmur/sulama sonrası toprak yüzey nemini yansıtabilir.`;
    }
    return undefined;
  }

  if (
    options.isBareOrFallow ||
    options.isEarlyEmergence ||
    (typeof options.expectedNdviMax === 'number' && options.expectedNdviMax <= 0.35)
  ) {
    return 'Bitki örtüsü henüz toprağı kapatmadığı için bu NDMI değeri bitki su stresinden çok toprak yüzey neminden etkilenebilir.';
  }

  return undefined;
}

/**
 * Bir uydu geçiş istatistiğini tarlanın kayıtlı ekili ürünü, ekim/hasat sezonu,
 * arazi kullanımı ve aynı sahnenin NDVI örtüsüyle birlikte bağlamsal olarak değerlendirir.
 */
export function evaluateSatelliteAgronomyContext(params: {
  field: Pick<Field, 'id' | 'currentCrop' | 'landUseType'>;
  seasons?: readonly CropSeason[];
  indexId: NumericSatelliteIndexId;
  stat: Pick<NdviParcelStats, 'date' | 'mean' | 'pairedNdviMean'>;
  comparison?: SatelliteDateComparison | null;
}): SatelliteAgronomyEvaluation {
  const { field, indexId, stat, comparison } = params;
  const seasons = params.seasons ?? [];
  const landUse = getFieldLandUse(field);
  const obsMonth = getMonthFromIso(stat.date);

  const seasonCtx = resolveSeasonContext(field.id, seasons, stat.date);
  const activeCropName =
    seasonCtx.kind === 'in_season'
      ? seasonCtx.season?.cropName
      : field.currentCrop;

  // 1) Nadas kontrolü (aktif ekili sezon yoksa ve ürün Nadas seçiliyse)
  if (
    (seasonCtx.kind === 'in_season' && isFallowCrop(seasonCtx.season?.cropName)) ||
    (seasonCtx.kind !== 'in_season' && isFallowCrop(field.currentCrop))
  ) {
    const ndmiCaveat = buildNdmiSparseCanopyCaveat({
      indexId,
      pairedNdviMean: stat.pairedNdviMean,
      isBareOrFallow: true,
    });
    const highWeed = indexId === 'ndvi' && stat.mean >= 0.32;
    return {
      indexId,
      cropLabel: 'Nadas',
      stageLabel: 'Nadas / Dinlendirme',
      expectedRange: indexId === 'ndvi' ? [0.05, 0.25] : undefined,
      status: 'fallow_or_harvested',
      contextualLabel:
        indexId === 'ndmi'
          ? 'Nadas — Toprak Yüzey Nemi'
          : highWeed
            ? 'Nadas (Yabancı Ot / Çıkış İzleri)'
            : 'Nadas — Normal',
      badgeClass: highWeed
        ? 'border-amber-200 bg-amber-50 text-amber-950'
        : 'border-stone-300 bg-stone-100 text-stone-800',
      contextualSummary:
        indexId === 'ndmi'
          ? 'Tarla nadas durumunda olduğu için NDMI bitki su stresini değil, yağış sonrası toprak yüzey nemini yansıtır.'
          : highWeed
            ? `Nadas tarlada NDVI beklenenden yüksek (${formatScoreTR(stat.mean)}); yabancı ot gelişimi veya kendiliğinden çıkış olabilir.`
            : `Nadas tarlada düşük yeşil aksam (${formatScoreTR(stat.mean)}) tamamen normaldir.`,
      hasAgronomyContext: true,
      ndmiSoilMoistureCaveat: ndmiCaveat,
      suppressDropAlertReason:
        comparison?.isDropAlert
          ? 'Tarla nadas durumunda olduğu için skor düşüşü sürüm veya kuruyan yabancı ot kaynaklı normal değişimdir.'
          : undefined,
      isBareOrFallow: true,
    };
  }

  // 2) Çayır / Mera arazi kullanımı
  if (isNonCropLandUse(landUse)) {
    const landLabel = landUse === 'meadow' ? 'Çayır' : 'Mera';
    const monthSpec =
      MEADOW_PASTURE_MONTHS.find((m) => m.months.includes(obsMonth)) ??
      MEADOW_PASTURE_MONTHS[0];
    const expectedRange = getExpectedRangeForIndex(monthSpec, indexId);
    const ndmiCaveat = buildNdmiSparseCanopyCaveat({
      indexId,
      pairedNdviMean: stat.pairedNdviMean,
    });
    if (expectedRange && !ndmiCaveat) {
      const classified = classifyAgainstExpectedRange(
        indexId,
        stat.mean,
        expectedRange,
        `${landLabel} • ${monthSpec.label}`,
        monthSpec.stageNote,
      );
      return {
        indexId,
        cropLabel: landLabel,
        stageLabel: monthSpec.label,
        expectedRange,
        ...classified,
        hasAgronomyContext: true,
        ndmiSoilMoistureCaveat: ndmiCaveat,
      };
    }
    return {
      indexId,
      cropLabel: landLabel,
      stageLabel: monthSpec.label,
      expectedRange,
      status: 'on_track',
      contextualLabel: `${landLabel} • ${monthSpec.label}`,
      badgeClass: 'border-emerald-200 bg-emerald-50 text-emerald-950',
      contextualSummary: monthSpec.stageNote,
      hasAgronomyContext: true,
      ndmiSoilMoistureCaveat: ndmiCaveat,
    };
  }

  // 3) Hasat sonrası veya Ekim öncesi (aktif ekili ürün yokken)
  if (seasonCtx.kind === 'post_harvest' && seasonCtx.season) {
    const ndmiCaveat = buildNdmiSparseCanopyCaveat({
      indexId,
      pairedNdviMean: stat.pairedNdviMean,
      isBareOrFallow: true,
    });
    const harvestInfo = seasonCtx.season.harvestDate
      ? ` (${formatDateTR(seasonCtx.season.harvestDate)} hasadı sonrası)`
      : '';
    const suppressReason =
      comparison?.isDropAlert
        ? `Tarla${harvestInfo} hasat edildiği için gözlenen düşüş beklenen hasat/anız etkisidir.`
        : undefined;
    return {
      indexId,
      cropLabel: seasonCtx.season.cropName,
      stageLabel: `Hasat Sonrası / Anız${seasonCtx.daysDelta ? ` (+${seasonCtx.daysDelta} gün)` : ''}`,
      seasonId: seasonCtx.season.id,
      expectedRange: indexId === 'ndvi' ? [0.08, 0.28] : undefined,
      status: 'fallow_or_harvested',
      contextualLabel:
        indexId === 'ndmi'
          ? 'Hasat Sonrası — Toprak Nemi'
          : 'Hasat Sonrası — Normal',
      badgeClass: 'border-stone-300 bg-stone-100 text-stone-800',
      contextualSummary:
        indexId === 'ndmi'
          ? `Tarla hasat sonrası anız/boş durumda${harvestInfo}; NDMI değeri bitki su stresinden çok toprak yüzey nemini yansıtır.`
          : `Tarla hasat edildiği için${harvestInfo} düşük yeşil aksam (${formatScoreTR(stat.mean)}) tamamen normaldir.`,
      hasAgronomyContext: true,
      ndmiSoilMoistureCaveat: ndmiCaveat,
      suppressDropAlertReason: suppressReason,
      isBareOrFallow: true,
    };
  }

  if (seasonCtx.kind === 'pre_planting' && seasonCtx.season) {
    const ndmiCaveat = buildNdmiSparseCanopyCaveat({
      indexId,
      pairedNdviMean: stat.pairedNdviMean,
      isBareOrFallow: true,
    });
    return {
      indexId,
      cropLabel: seasonCtx.season.cropName,
      stageLabel: `Ekim Öncesi (ekime ${seasonCtx.daysDelta ?? 0} gün)`,
      seasonId: seasonCtx.season.id,
      expectedRange: indexId === 'ndvi' ? [0.05, 0.26] : undefined,
      status: 'fallow_or_harvested',
      contextualLabel:
        indexId === 'ndmi'
          ? 'Ekim Öncesi — Toprak Nemi'
          : 'Ekim Öncesi / Toprak Hazırlığı',
      badgeClass: 'border-stone-300 bg-stone-100 text-stone-800',
      contextualSummary: `Bu uydu geçişi ${formatDateTR(seasonCtx.season.plantingDate)} ekim tarihinden öncedir; çıplak toprak veya sürüm görünümü (${formatScoreTR(stat.mean)}) olağandır.`,
      hasAgronomyContext: true,
      ndmiSoilMoistureCaveat: ndmiCaveat,
      isBareOrFallow: true,
    };
  }

  // 4) Aktif sezon içi veya çok yıllık ürün değerlendirmesi
  const archetype = detectCropArchetype(activeCropName);

  // Çok yıllık yem & bahçeler (ekim tarihi olmasa bile takvim ayından anlamlı fenoloji çıkar)
  if (
    activeCropName &&
    (archetype === 'perennial_forage' ||
      archetype === 'evergreen_orchard' ||
      archetype === 'deciduous_orchard')
  ) {
    const table =
      archetype === 'perennial_forage'
        ? PERENNIAL_FORAGE_MONTHS
        : archetype === 'evergreen_orchard'
          ? EVERGREEN_ORCHARD_MONTHS
          : DECIDUOUS_ORCHARD_MONTHS;
    const monthSpec =
      table.find((m) => m.months.includes(obsMonth)) ?? table[0];
    const expectedRange = getExpectedRangeForIndex(monthSpec, indexId);
    const ndmiCaveat = buildNdmiSparseCanopyCaveat({
      indexId,
      pairedNdviMean: stat.pairedNdviMean,
      expectedNdviMax: monthSpec.ndvi[1],
    });

    const suppressReason =
      comparison?.isDropAlert &&
      monthSpec.isNaturalSenescence &&
      expectedRange &&
      stat.mean >= expectedRange[0]
        ? `${monthSpec.label} döneminde yaprak sararması kaynaklı düşüş doğaldır.`
        : undefined;

    if (expectedRange && !ndmiCaveat) {
      const classified = classifyAgainstExpectedRange(
        indexId,
        stat.mean,
        expectedRange,
        monthSpec.label,
        monthSpec.stageNote,
      );
      return {
        indexId,
        cropLabel: activeCropName,
        stageLabel: monthSpec.label,
        seasonId: seasonCtx.season?.id,
        expectedRange,
        ...classified,
        hasAgronomyContext: true,
        ndmiSoilMoistureCaveat: ndmiCaveat,
        suppressDropAlertReason: suppressReason,
        isNaturalSenescenceStage: Boolean(monthSpec.isNaturalSenescence),
      };
    }

    return {
      indexId,
      cropLabel: activeCropName,
      stageLabel: monthSpec.label,
      seasonId: seasonCtx.season?.id,
      expectedRange,
      status: ndmiCaveat ? 'fallow_or_harvested' : 'on_track',
      contextualLabel: ndmiCaveat
        ? 'Seyrek Örtü — Toprak Nemi Etkisi'
        : `${monthSpec.label}`,
      badgeClass: ndmiCaveat
        ? 'border-sky-200 bg-sky-50 text-sky-950'
        : 'border-emerald-200 bg-emerald-50 text-emerald-950',
      contextualSummary: ndmiCaveat ?? monthSpec.stageNote,
      hasAgronomyContext: true,
      ndmiSoilMoistureCaveat: ndmiCaveat,
      suppressDropAlertReason: suppressReason,
      isNaturalSenescenceStage: Boolean(monthSpec.isNaturalSenescence),
    };
  }

  // Tek yıllık ürün + aktif sezon kaydı (ekim tarihi biliniyor)
  if (seasonCtx.kind === 'in_season' && seasonCtx.season) {
    const days = Math.max(0, seasonCtx.daysDelta ?? 0);
    const plantingMonth = getMonthFromIso(seasonCtx.season.plantingDate);

    let stages: StageSpec[];
    if (archetype === 'winter_cereal') {
      const isSpringPlanted = plantingMonth >= 3 && plantingMonth <= 6;
      stages = isSpringPlanted ? SPRING_CEREAL_STAGES : WINTER_CEREAL_STAGES;
    } else if (archetype === 'canola') {
      stages = CANOLA_STAGES;
    } else if (archetype === 'long_summer_row') {
      stages = LONG_SUMMER_ROW_STAGES;
    } else if (archetype === 'summer_row') {
      stages = SUMMER_ROW_STAGES;
    } else {
      stages = GENERIC_ANNUAL_STAGES;
    }

    const matchedStage =
      stages.find((s) => days >= s.minDays && days <= s.maxDays) ??
      stages[stages.length - 1];

    const stageLabelWithDays = `${matchedStage.label} (${days}. gün)`;
    const expectedRange = getExpectedRangeForIndex(matchedStage, indexId);
    const ndmiCaveat = buildNdmiSparseCanopyCaveat({
      indexId,
      pairedNdviMean: stat.pairedNdviMean,
      isEarlyEmergence: matchedStage.isEarlyEmergence,
      expectedNdviMax: matchedStage.ndvi[1],
    });

    // İki kıyaslanan tarih arasında doğal olgunlaşma / sararma varsa ve skor beklenen tabanın üstündeyse
    const suppressReason =
      comparison?.isDropAlert &&
      matchedStage.isNaturalSenescence &&
      expectedRange &&
      stat.mean >= expectedRange[0]
        ? `Ürün ${matchedStage.label.toLocaleLowerCase('tr-TR')} dönemine girdiği için yeşil aksamdaki düşüş doğal olgunlaşma sürecidir.`
        : undefined;

    // NDMI + seyrek örtü durumunda yanıltıcı "Kritik Kuraklık" yerine sakin toprak nemi açıklaması ver
    if (indexId === 'ndmi' && ndmiCaveat) {
      return {
        indexId,
        cropLabel: seasonCtx.season.cropName,
        stageLabel: stageLabelWithDays,
        daysSincePlanting: days,
        seasonId: seasonCtx.season.id,
        expectedRange,
        status: 'on_track',
        contextualLabel: 'Erken/Seyrek Örtü — Toprak Nemi Etkisi',
        badgeClass: 'border-sky-200 bg-sky-50 text-sky-950',
        contextualSummary: `${stageLabelWithDays}: ${ndmiCaveat} Bitki örtüsü NDVI ≥ 0,30 düzeyine ulaştığında NDMI doğrudan bitki su stresini gösterir.`,
        hasAgronomyContext: true,
        ndmiSoilMoistureCaveat: ndmiCaveat,
        suppressDropAlertReason: suppressReason,
        isNaturalSenescenceStage: Boolean(matchedStage.isNaturalSenescence),
      };
    }

    if (expectedRange) {
      const classified = classifyAgainstExpectedRange(
        indexId,
        stat.mean,
        expectedRange,
        stageLabelWithDays,
        matchedStage.stageNote,
      );
      return {
        indexId,
        cropLabel: seasonCtx.season.cropName,
        stageLabel: stageLabelWithDays,
        daysSincePlanting: days,
        seasonId: seasonCtx.season.id,
        expectedRange,
        ...classified,
        hasAgronomyContext: true,
        ndmiSoilMoistureCaveat: ndmiCaveat,
        suppressDropAlertReason: suppressReason,
        isNaturalSenescenceStage: Boolean(matchedStage.isNaturalSenescence),
      };
    }

    return {
      indexId,
      cropLabel: seasonCtx.season.cropName,
      stageLabel: stageLabelWithDays,
      daysSincePlanting: days,
      seasonId: seasonCtx.season.id,
      status: 'unclassified',
      contextualLabel: stageLabelWithDays,
      badgeClass: 'border-stone-200 bg-stone-50 text-stone-800',
      contextualSummary: matchedStage.stageNote,
      hasAgronomyContext: true,
      ndmiSoilMoistureCaveat: ndmiCaveat,
      suppressDropAlertReason: suppressReason,
      isNaturalSenescenceStage: Boolean(matchedStage.isNaturalSenescence),
    };
  }

  // 5) Sezon kaydı yok (sabit eşik fallback + varsa NDMI seyrek örtü uyarısı + sezon ipucu)
  const ndmiCaveat = buildNdmiSparseCanopyCaveat({
    indexId,
    pairedNdviMean: stat.pairedNdviMean,
  });

  return {
    indexId,
    cropLabel: activeCropName || 'Sezon Kaydı Yok',
    stageLabel: 'Genel Değerlendirme',
    status: 'unclassified',
    contextualLabel: ndmiCaveat
      ? 'Seyrek Örtü — Toprak Nemi Etkisi'
      : 'Genel Sabit Eşik',
    badgeClass: ndmiCaveat
      ? 'border-sky-200 bg-sky-50 text-sky-950'
      : 'border-stone-200 bg-stone-50 text-stone-700',
    contextualSummary:
      ndmiCaveat ??
      'Bu tarlada aktif ekim sezonu kaydı bulunmadığından genel sabit eşikler kullanılıyor.',
    hasAgronomyContext: false,
    missingSeasonHint:
      'Ürün dönemine göre (çıkış, başaklanma, hasat) dinamik uydu yorumu almak için bu tarlaya ekim sezonu ekleyin.',
    ndmiSoilMoistureCaveat: ndmiCaveat,
  };
}
