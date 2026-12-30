import { db, type TarlaMetriDatabase } from '../db/database';
import type { Field } from '../types';
import type { Geometry } from '../types/geojson';
import { calculateBbox, shrinkPolygonInward } from '../utils/geoCalculations';

const STAC_SEARCH_URL =
  'https://planetarycomputer.microsoft.com/api/stac/v1/search';
const TITILER_BASE_URL =
  'https://planetarycomputer.microsoft.com/api/data/v1/item';

const SCENES_CACHE_TTL_MS = 12 * 60 * 60 * 1000; // 12 saat
const STAT_CACHE_TTL_MS = 30 * 24 * 60 * 60 * 1000; // 30 gün (arşiv uydu sahnesi değişmez)
export const MAX_NDVI_SATELLITE_PASSES = 10;
const MAX_NDVI_SCENE_CACHE_BUCKETS = 20;
export const NDVI_FETCH_TIMEOUT_MS = 15_000;
export const PARCEL_CLOUD_CONTAMINATION_THRESHOLD = 15; // %15+ parsel içi bulut/gölge uyarısı
export const DEFAULT_EDGE_GUARD_INSET_METERS = 8;

export type NumericSatelliteIndexId = 'ndvi' | 'ndmi' | 'ndre';
export type SatelliteIndexId = NumericSatelliteIndexId | 'truecolor';

export interface SatelliteIndexMeta {
  id: SatelliteIndexId;
  shortLabel: string;
  label: string;
  description: string;
  expression?: string;
  rescale?: string;
  colormap?: string;
  legendGradient: string;
  legendStops: [string, string, string, string];
  isNumeric: boolean;
  dropAlertThreshold?: number;
}

export const SATELLITE_INDEX_OPTIONS: SatelliteIndexMeta[] = [
  {
    id: 'ndvi',
    shortLabel: 'NDVI',
    label: 'Bitki Canlılığı (NDVI)',
    description: 'Genel yeşil aksam, çıkış gücü ve fotosentetik canlılık (10m)',
    expression: '(B08-B04)/(B08+B04)',
    rescale: '0,0.85',
    colormap: 'rdylgn',
    legendGradient:
      'linear-gradient(to right, #a50026 0%, #f46d43 24%, #fee08b 48%, #a6d96a 72%, #1a9850 90%, #006837 100%)',
    legendStops: ['0.0 Toprak', '0.3 Zayıf', '0.6 İyi', '0.85 Gür'],
    isNumeric: true,
    dropAlertThreshold: 0.08,
  },
  {
    id: 'ndmi',
    shortLabel: 'Su (NDMI)',
    label: 'Su & Nem Stresi (NDMI)',
    description:
      'Bitki sararmadan 5-10 gün önce su stresini ve sulama eksikliğini gösterir (20m)',
    expression: '(B08-B11)/(B08+B11)',
    rescale: '-0.3,0.5',
    colormap: 'rdylbu',
    legendGradient:
      'linear-gradient(to right, #a50026 0%, #f46d43 25%, #ffffbf 50%, #74add1 75%, #313695 100%)',
    legendStops: ['-0.3 Kurak', '0.0 Stres', '0.25 Dengeli', '0.5 Nemli'],
    isNumeric: true,
    dropAlertThreshold: 0.08,
  },
  {
    id: 'ndre',
    shortLabel: 'Azot (NDRE)',
    label: 'Azot & Klorofil (NDRE)',
    description:
      'Boylanmış ve kapanmış üründe gizli azot/klorofil eksikliğini ayırt eder (20m)',
    expression: '(B08-B05)/(B08+B05)',
    rescale: '0,0.65',
    colormap: 'rdylgn',
    legendGradient:
      'linear-gradient(to right, #a50026 0%, #f46d43 24%, #fee08b 48%, #a6d96a 72%, #1a9850 90%, #006837 100%)',
    legendStops: ['0.0 Çok Düşük', '0.2 Zayıf', '0.4 İyi', '0.65 Zengin'],
    isNumeric: true,
    dropAlertThreshold: 0.06,
  },
  {
    id: 'truecolor',
    shortLabel: 'Gerçek',
    label: 'Gerçek Uydu Görüntüsü (RGB)',
    description:
      'Bulut gölgesi, su birikintisi veya sürülmüş toprağı gözle doğrulama (10m)',
    legendGradient:
      'linear-gradient(to right, #44403c 0%, #78716c 35%, #65a30d 70%, #15803d 100%)',
    legendStops: ['Toprak', 'Gölge/Bulut', 'Genç Bitki', 'Gür Örtü'],
    isNumeric: false,
  },
];

export const NUMERIC_SATELLITE_INDEX_OPTIONS: SatelliteIndexMeta[] =
  SATELLITE_INDEX_OPTIONS.filter((opt) => opt.isNumeric);

export const SATELLITE_INDEX_META: Record<SatelliteIndexId, SatelliteIndexMeta> =
  Object.fromEntries(SATELLITE_INDEX_OPTIONS.map((o) => [o.id, o])) as Record<
    SatelliteIndexId,
    SatelliteIndexMeta
  >;

export interface NdviSceneItem {
  id: string;
  date: string; // YYYY-MM-DD
  datetime: string;
  cloudCoverPercent: number;
  platform?: string;
}

export interface ParcelCloudMaskSummary {
  itemId: string;
  date: string;
  cloudPercent: number;
  shadowPercent: number;
  snowPercent: number;
  contaminatedPercent: number;
  isCloudContaminated: boolean;
  validPixelCount: number;
  warning?: string;
}

export interface NdviParcelStats {
  itemId: string;
  date: string;
  cloudCoverPercent: number;
  mean: number;
  min: number;
  max: number;
  std: number;
  median: number;
  pixelCount: number;
  indexId?: NumericSatelliteIndexId;
  edgeGuardApplied?: boolean;
  parcelCloudPercent?: number;
  isCloudContaminated?: boolean;
  cloudWarning?: string;
}

export type NdviHealthLevel =
  | 'bare'
  | 'low'
  | 'moderate'
  | 'healthy'
  | 'very_healthy';

export interface NdviHealthClassification {
  level: NdviHealthLevel;
  label: string;
  colorHex: string;
  badgeClass: string;
  summary: string;
  uniformityWarning?: string;
}

export interface SatelliteDateComparison {
  indexId: NumericSatelliteIndexId;
  before: NdviParcelStats;
  after: NdviParcelStats;
  meanDelta: number;
  meanChangePercent: number | null;
  minDelta: number;
  maxDelta: number;
  stdDelta: number;
  daysBetween: number;
  trend: 'improved' | 'stable' | 'declined';
  isDropAlert: boolean;
  cloudCaveat: boolean;
  summary: string;
}

export interface FieldNdviTimeSeriesResult {
  fieldId: string;
  indexId?: NumericSatelliteIndexId;
  scenes: NdviSceneItem[];
  statsSeries: NdviParcelStats[]; // Kronolojik (eskiden yeniye)
  latestStat: NdviParcelStats | null;
  latestHealth: NdviHealthClassification | null;
  latestComparison?: SatelliteDateComparison | null;
  edgeGuardApplied?: boolean;
  fromCache: boolean;
  fetchedAt: string;
}

export interface FieldSatelliteScanRow {
  fieldId: string;
  fieldName: string;
  cropName?: string;
  areaDekar: number;
  indexId: NumericSatelliteIndexId;
  latestStat: NdviParcelStats | null;
  previousStat: NdviParcelStats | null;
  latestHealth: NdviHealthClassification | null;
  comparison: SatelliteDateComparison | null;
  isDropAlert: boolean;
  cloudContaminated: boolean;
  error?: string;
}

export interface BulkSatelliteScanResult {
  indexId: NumericSatelliteIndexId;
  scannedAt: string;
  totalFields: number;
  scannedFields: number;
  alertCount: number;
  cloudWarnCount: number;
  rows: FieldSatelliteScanRow[];
}

function round3(n: number): number {
  return Math.round(n * 1000) / 1000;
}

function round1(n: number): number {
  return Math.round(n * 10) / 10;
}

function finiteOrNull(v: unknown): number | null {
  return typeof v === 'number' && Number.isFinite(v) ? v : null;
}

function getStatCachePrefix(
  fieldId: string,
  indexId: NumericSatelliteIndexId,
): string {
  return indexId === 'ndvi'
    ? `ndvi_stat:${fieldId}:`
    : `ndvi_stat_${indexId}:${fieldId}:`;
}

function getSclCachePrefix(fieldId: string): string {
  return `ndvi_scl:${fieldId}:`;
}

async function fetchWithTimeout(
  fetchFn: typeof fetch,
  url: string,
  init: RequestInit,
  timeoutMs: number = NDVI_FETCH_TIMEOUT_MS,
): Promise<Response> {
  if (init.signal?.aborted) {
    const err = new Error('İstek iptal edildi.');
    err.name = 'AbortError';
    throw err;
  }
  if (typeof AbortController === 'undefined' || timeoutMs <= 0) {
    return fetchFn(url, init);
  }
  const controller = new AbortController();
  let timedOut = false;
  const externalSignal = init.signal;
  const onExternalAbort = () => controller.abort();
  if (externalSignal) {
    externalSignal.addEventListener('abort', onExternalAbort, { once: true });
  }
  const timer = setTimeout(() => {
    timedOut = true;
    controller.abort();
  }, timeoutMs);

  try {
    return await fetchFn(url, { ...init, signal: controller.signal });
  } catch (err) {
    if (externalSignal?.aborted) throw err;
    if (timedOut || (err instanceof Error && err.name === 'AbortError')) {
      throw new Error(
        `Uydu NDVI sunucusu zaman aşımına uğradı (${Math.round(timeoutMs / 1000)} sn).`,
      );
    }
    throw err;
  } finally {
    clearTimeout(timer);
    if (externalSignal) {
      externalSignal.removeEventListener('abort', onExternalAbort);
    }
  }
}

/**
 * Sentinel-2 L2A sahnesi için seçilen katmana (NDVI, NDMI Su Stresi, NDRE Azot,
 * veya Gerçek Uydu RGB) uygun MapLibre GL raster karo (tile) URL şablonunu üretir.
 */
export function buildSatelliteTileUrlTemplate(
  itemId: string,
  indexId: SatelliteIndexId = 'ndvi',
): string {
  const encodedItem = encodeURIComponent(itemId);
  if (indexId === 'truecolor') {
    return `${TITILER_BASE_URL}/tiles/WebMercatorQuad/{z}/{x}/{y}@1x.png?collection=sentinel-2-l2a&item=${encodedItem}&assets=visual`;
  }
  const meta = SATELLITE_INDEX_META[indexId] ?? SATELLITE_INDEX_META.ndvi;
  const encodedExpr = encodeURIComponent(meta.expression ?? '(B08-B04)/(B08+B04)');
  const rescale = meta.rescale ?? '0,0.85';
  const colormap = meta.colormap ?? 'rdylgn';
  return `${TITILER_BASE_URL}/tiles/WebMercatorQuad/{z}/{x}/{y}@1x.png?collection=sentinel-2-l2a&item=${encodedItem}&expression=${encodedExpr}&asset_as_band=true&rescale=${rescale}&colormap_name=${colormap}`;
}

/**
 * Geriye dönük uyumluluk: Sentinel-2 L2A NDVI karo URL şablonu.
 */
export function buildNdviTileUrlTemplate(itemId: string): string {
  return buildSatelliteTileUrlTemplate(itemId, 'ndvi');
}

/**
 * Seçilen uydu indeksinin (NDVI, NDMI, NDRE) ortalama ve parsel içi standart sapmasına
 * göre çiftçi dostu sağlık/stres yorumu üretir.
 */
export function classifySatelliteIndexHealth(
  indexId: NumericSatelliteIndexId,
  mean: number,
  std?: number,
): NdviHealthClassification {
  let base: NdviHealthClassification;

  if (indexId === 'ndmi') {
    if (mean < -0.15) {
      base = {
        level: 'bare',
        label: 'Ciddi Kuraklık / Çıplak Toprak',
        colorHex: '#b91c1c',
        badgeClass: 'border-red-200 bg-red-50 text-red-900',
        summary:
          'Bitki su içeriği çok düşük veya alan çıplak toprak hâlinde. Aktif ekili ürün varsa acil sulama kontrolü önerilir.',
      };
    } else if (mean < 0.05) {
      base = {
        level: 'low',
        label: 'Yüksek Su Stresi',
        colorHex: '#d97706',
        badgeClass: 'border-amber-200 bg-amber-50 text-amber-950',
        summary:
          'Bitkide erken su stresi sinyali var (yaprak sararmasından önce ortaya çıkar). Toprak nemini ve sulama programını gözden geçirin.',
      };
    } else if (mean < 0.2) {
      base = {
        level: 'moderate',
        label: 'Orta Nem Düzeyi',
        colorHex: '#ca8a04',
        badgeClass: 'border-yellow-300 bg-yellow-50 text-yellow-950',
        summary:
          'Nem dengesi orta seviyede; sıcak ve rüzgârlı günlerde kırmızı/turuncu görünen kesimlerde sulama ihtiyacı artabilir.',
      };
    } else if (mean < 0.38) {
      base = {
        level: 'healthy',
        label: 'Yeterli Nem / Dengeli Sulama',
        colorHex: '#0369a1',
        badgeClass: 'border-sky-200 bg-sky-50 text-sky-950',
        summary:
          'Bitki su durumu dengeli ve sağlıklı görünüyor. Mevcut sulama düzeni verimli çalışıyor.',
      };
    } else {
      base = {
        level: 'very_healthy',
        label: 'Çok Yüksek Nem / Yoğun Örtü',
        colorHex: '#1e3a8a',
        badgeClass: 'border-blue-300 bg-blue-100 text-blue-950',
        summary:
          'Yüksek yaprak su içeriği ve gür örtü. Drenajı zayıf çukur kesimlerde aşırı sulama/göllenme olup olmadığını kontrol edin.',
      };
    }

    if (
      typeof std === 'number' &&
      Number.isFinite(std) &&
      std >= 0.12 &&
      mean >= -0.15
    ) {
      base.uniformityWarning = `Parsel içi nem/sulama dağılım farkı yüksek (Std: ${std.toLocaleString('tr-TR', { maximumFractionDigits: 2 })}) — kırmızı kalan kesimlerde damlama/yağmurlama hattını kontrol edin.`;
    }
    return base;
  }

  if (indexId === 'ndre') {
    if (mean < 0.12) {
      base = {
        level: 'bare',
        label: 'Çıplak Toprak / Çok Düşük Klorofil',
        colorHex: '#b91c1c',
        badgeClass: 'border-red-200 bg-red-50 text-red-900',
        summary:
          'Klorofil aktivitesi çok düşük (ekim öncesi, yeni çıkış veya yoğun besin/stres kaybı).',
      };
    } else if (mean < 0.22) {
      base = {
        level: 'low',
        label: 'Düşük Klorofil / Azot Eksikliği Şüphesi',
        colorHex: '#d97706',
        badgeClass: 'border-amber-200 bg-amber-50 text-amber-950',
        summary:
          'Yaprak klorofil yoğunluğu zayıf görünüyor. Gelişim dönemi uygunsa üst azotlu gübreleme ihtiyacını sahada kontrol edin.',
      };
    } else if (mean < 0.35) {
      base = {
        level: 'moderate',
        label: 'Orta Klorofil Düzeyi',
        colorHex: '#ca8a04',
        badgeClass: 'border-yellow-300 bg-yellow-50 text-yellow-950',
        summary:
          'Klorofil ve azot durumu orta seviyede. Sarı/kırmızı kalan bölgesel alanlarda değişken oranlı üst gübreleme fayda sağlayabilir.',
      };
    } else if (mean < 0.48) {
      base = {
        level: 'healthy',
        label: 'Yeterli Klorofil & Dengeli Azot',
        colorHex: '#15803d',
        badgeClass: 'border-emerald-200 bg-emerald-50 text-emerald-950',
        summary:
          'Bitki klorofil yoğunluğu güçlü ve azot beslenmesi dengeli görünüyor.',
      };
    } else {
      base = {
        level: 'very_healthy',
        label: 'Çok Güçlü Klorofil & Azot',
        colorHex: '#14532d',
        badgeClass: 'border-emerald-300 bg-emerald-100 text-emerald-950',
        summary:
          'Yüksek yaprak klorofili ve çok güçlü azot beslenmesi; gereksiz fazla azot uygulamasından kaçının.',
      };
    }

    if (
      typeof std === 'number' &&
      Number.isFinite(std) &&
      std >= 0.1 &&
      mean >= 0.12
    ) {
      base.uniformityWarning = `Parsel içi azot/klorofil dağılım farkı yüksek (Std: ${std.toLocaleString('tr-TR', { maximumFractionDigits: 2 })}) — haritada sarı/kırmızı kalan kesimlerde gübre dağılımı veya besin eksikliği olabilir.`;
    }
    return base;
  }

  // Varsayılan: NDVI
  if (mean < 0.2) {
    base = {
      level: 'bare',
      label: 'Çıplak Toprak / Ekim Öncesi',
      colorHex: '#b91c1c',
      badgeClass: 'border-red-200 bg-red-50 text-red-900',
      summary:
        'Tarlada henüz yoğun yeşil bitki örtüsü görünmüyor (sürülü toprak, nadas, yeni ekim veya hasat sonrası dönem).',
    };
  } else if (mean < 0.35) {
    base = {
      level: 'low',
      label: 'Erken Çıkış / Zayıf Gelişim',
      colorHex: '#d97706',
      badgeClass: 'border-amber-200 bg-amber-50 text-amber-950',
      summary:
        'Bitki çıkışı yeni başlamış olabilir; ileri dönemdeyse kuraklık, seyrek çıkış veya besin/su stresi kontrol edilmelidir.',
    };
  } else if (mean < 0.55) {
    base = {
      level: 'moderate',
      label: 'Orta Düzey Yeşil Aksam',
      colorHex: '#ca8a04',
      badgeClass: 'border-yellow-300 bg-yellow-50 text-yellow-950',
      summary:
        'Vejetatif gelişim aktif biçimde sürüyor. Sarı-turuncu kalan lokal lekeler varsa sulama ve üst gübreleme dengesini gözden geçirin.',
    };
  } else if (mean < 0.72) {
    base = {
      level: 'healthy',
      label: 'Sağlıklı Bitki Örtüsü',
      colorHex: '#15803d',
      badgeClass: 'border-emerald-200 bg-emerald-50 text-emerald-950',
      summary:
        'Bitki örtüsü dengeli ve sağlıklı görünüyor. Fotosentetik aktivite güçlü seyrediyor.',
    };
  } else {
    base = {
      level: 'very_healthy',
      label: 'Çok Gür & Yoğun Gelişim',
      colorHex: '#14532d',
      badgeClass: 'border-emerald-300 bg-emerald-100 text-emerald-950',
      summary:
        'Yüksek biyokütle ve çok gür yeşil aksam; tam kapanma dönemindeki güçlü gelişimi gösterir.',
    };
  }

  if (typeof std === 'number' && Number.isFinite(std) && std >= 0.12 && mean >= 0.2) {
    base.uniformityWarning = `Tarla içinde bölgesel gelişim farkı yüksek (Std: ${std.toLocaleString('tr-TR', { maximumFractionDigits: 2 })}) — haritada kırmızı/sarı görünen kesimleri sahada su, çıkış veya besin açısından kontrol edin.`;
  }

  return base;
}

/**
 * Ortalama NDVI ve parsel içi standart sapmaya göre çiftçi dostu sağlık yorumu üretir.
 */
export function classifyNdviHealth(
  mean: number,
  std?: number,
): NdviHealthClassification {
  return classifySatelliteIndexHealth('ndvi', mean, std);
}

/**
 * İki uydu geçişi (Önce A vs Sonra B) arasındaki indeks değişimini, yüzdelik farkı,
 * ani düşüş alarmını ve bulut gölgesi şerhini hesaplar.
 */
export function compareSatelliteStats(
  before: NdviParcelStats,
  after: NdviParcelStats,
  indexId: NumericSatelliteIndexId = after.indexId ?? before.indexId ?? 'ndvi',
): SatelliteDateComparison {
  const meta = SATELLITE_INDEX_META[indexId];
  const meanDelta = round3(after.mean - before.mean);
  const minDelta = round3(after.min - before.min);
  const maxDelta = round3(after.max - before.max);
  const stdDelta = round3(after.std - before.std);

  const meanChangePercent =
    Math.abs(before.mean) >= 0.05
      ? round1((meanDelta / Math.abs(before.mean)) * 100)
      : null;

  const t1 = Date.parse(before.date);
  const t2 = Date.parse(after.date);
  const daysBetween =
    Number.isFinite(t1) && Number.isFinite(t2)
      ? Math.round(Math.abs(t2 - t1) / (24 * 60 * 60 * 1000))
      : 0;

  const cloudCaveat = Boolean(
    before.isCloudContaminated || after.isCloudContaminated,
  );
  const dropThreshold = meta.dropAlertThreshold ?? 0.08;
  const isDropAlert = !cloudCaveat && meanDelta <= -dropThreshold;

  const trend: 'improved' | 'stable' | 'declined' =
    meanDelta >= 0.03
      ? 'improved'
      : meanDelta <= -0.03
        ? 'declined'
        : 'stable';

  const indexShort =
    indexId === 'ndmi'
      ? 'su/nem düzeyi (NDMI)'
      : indexId === 'ndre'
        ? 'klorofil/azot düzeyi (NDRE)'
        : 'bitki canlılığı (NDVI)';

  const absDeltaStr = Math.abs(meanDelta).toLocaleString('tr-TR', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  });

  let summary: string;
  if (cloudCaveat) {
    summary = `Tarihlerden birinde parsel üstünde bulut/gölge tespit edildiği için ${indexShort} farkı (${meanDelta >= 0 ? '+' : '-'}${absDeltaStr}) gerçek saha değişimini tam yansıtmayabilir.`;
  } else if (isDropAlert) {
    summary = `Dikkat: ${indexShort} önceki geçişe göre ${absDeltaStr} puan düştü. Hastalık, su/besin stresi, zararlı veya hasat/sürüm kaynaklı olabilir — sahayı kontrol edin.`;
  } else if (trend === 'improved') {
    summary = `${indexShort} önceki geçişe göre +${absDeltaStr} puan güçlendi.${meanChangePercent !== null ? ` (%${Math.abs(meanChangePercent).toLocaleString('tr-TR')} artış)` : ''}`;
  } else if (trend === 'declined') {
    summary = `${indexShort} önceki geçişe göre -${absDeltaStr} puan hafif geriledi.`;
  } else {
    summary = `${indexShort} iki geçiş arasında dengeli seyretti (${meanDelta >= 0 ? '+' : '-'}${absDeltaStr}).`;
  }

  return {
    indexId,
    before,
    after,
    meanDelta,
    meanChangePercent,
    minDelta,
    maxDelta,
    stdDelta,
    daysBetween,
    trend,
    isDropAlert,
    cloudCaveat,
    summary,
  };
}

interface RawStacFeature {
  id?: string;
  properties?: {
    datetime?: string;
    'eo:cloud_cover'?: number;
    platform?: string;
  };
}

interface RawStacResponse {
  features?: RawStacFeature[];
}

function normalizeBbox(
  bbox: [number, number, number, number],
): [number, number, number, number] {
  const [minLng, minLat, maxLng, maxLat] = bbox;
  const pad = 0.002;
  return [
    Math.max(-180, minLng - pad),
    Math.max(-85, minLat - pad),
    Math.min(180, maxLng + pad),
    Math.min(85, maxLat + pad),
  ];
}

function formatDateIso(d: Date): string {
  const y = d.getUTCFullYear();
  const m = String(d.getUTCMonth() + 1).padStart(2, '0');
  const day = String(d.getUTCDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

async function pruneFieldSatelliteCachePrefix(
  prefix: string,
  targetDb: TarlaMetriDatabase = db,
  maxPasses: number = MAX_NDVI_SATELLITE_PASSES,
): Promise<number> {
  const limit = Math.max(1, Math.min(maxPasses, MAX_NDVI_SATELLITE_PASSES));
  const rows = await targetDb.weather_cache
    .where('fieldId')
    .startsWith(prefix)
    .toArray();

  if (rows.length <= limit) return 0;

  rows.sort((a, b) => {
    const dateA = (a.payload as { date?: string } | undefined)?.date ?? '';
    const dateB = (b.payload as { date?: string } | undefined)?.date ?? '';
    return (
      dateB.localeCompare(dateA) ||
      (b.fetchedAt ?? '').localeCompare(a.fetchedAt ?? '') ||
      b.fieldId.localeCompare(a.fieldId)
    );
  });

  const staleKeys = rows.slice(limit).map((r) => r.fieldId);
  if (staleKeys.length > 0) {
    await targetDb.weather_cache.bulkDelete(staleKeys);
  }
  return staleKeys.length;
}

/**
 * Bir tarlanın cihaz önbelleğindeki (`weather_cache`) parsel uydu istatistiklerini
 * en yeni `maxPasses` (varsayılan 10) uydu geçişiyle sınırlar; 11. ve daha eski
 * geçiş kayıtlarını otomatik siler.
 */
export async function pruneFieldNdviStatCache(
  fieldId: string,
  targetDb: TarlaMetriDatabase = db,
  maxPasses: number = MAX_NDVI_SATELLITE_PASSES,
  indexId: NumericSatelliteIndexId = 'ndvi',
): Promise<number> {
  return pruneFieldSatelliteCachePrefix(
    getStatCachePrefix(fieldId, indexId),
    targetDb,
    maxPasses,
  );
}

async function pruneNdviSceneCacheBuckets(
  targetDb: TarlaMetriDatabase,
  maxBuckets: number = MAX_NDVI_SCENE_CACHE_BUCKETS,
): Promise<void> {
  const rows = await targetDb.weather_cache
    .where('fieldId')
    .startsWith('ndvi_scenes:')
    .toArray();

  if (rows.length <= maxBuckets) return;

  rows.sort((a, b) => (b.fetchedAt ?? '').localeCompare(a.fetchedAt ?? ''));
  const staleKeys = rows.slice(maxBuckets).map((r) => r.fieldId);
  if (staleKeys.length > 0) {
    await targetDb.weather_cache.bulkDelete(staleKeys);
  }
}

/**
 * Verilen coğrafi kapsama alanı (bbox) için Microsoft Planetary Computer STAC API'den
 * son dönemdeki en bulutsuz Sentinel-2 L2A uydu sahnelerini getirir (en fazla 10 geçiş).
 */
export async function searchSentinel2Scenes(
  bbox: [number, number, number, number],
  options?: {
    daysBack?: number;
    maxCloudCover?: number;
    maxScenes?: number;
    forceRefresh?: boolean;
    targetDb?: TarlaMetriDatabase;
    fetchImpl?: typeof fetch;
    signal?: AbortSignal;
    today?: Date;
    timeoutMs?: number;
  },
): Promise<{ scenes: NdviSceneItem[]; fromCache: boolean }> {
  const targetDb = options?.targetDb ?? db;
  const fetchFn = options?.fetchImpl ?? fetch;
  const daysBack = options?.daysBack ?? 180;
  const maxCloudCover = options?.maxCloudCover ?? 25;
  const maxScenes = Math.max(
    1,
    Math.min(
      options?.maxScenes ?? MAX_NDVI_SATELLITE_PASSES,
      MAX_NDVI_SATELLITE_PASSES,
    ),
  );
  const now = options?.today ?? new Date();
  const paddedBbox = normalizeBbox(bbox);

  const bboxKey = paddedBbox.map((n) => n.toFixed(2)).join(',');
  const cacheKey = `ndvi_scenes:${bboxKey}:${daysBack}:${maxCloudCover}`;

  const cached = await targetDb.weather_cache.get(cacheKey);
  const cachedScenes = cached?.payload as NdviSceneItem[] | undefined;

  if (!options?.forceRefresh && cached && Array.isArray(cachedScenes)) {
    const ageMs = Date.now() - new Date(cached.fetchedAt).getTime();
    if (Number.isFinite(ageMs) && ageMs >= 0 && ageMs < SCENES_CACHE_TTL_MS) {
      return { scenes: cachedScenes.slice(0, maxScenes), fromCache: true };
    }
  }

  const endIso = formatDateIso(now);
  const startDt = new Date(now.getTime() - daysBack * 24 * 60 * 60 * 1000);
  const startIso = formatDateIso(startDt);

  const queryWithCloud = async (cloudLimit: number): Promise<RawStacFeature[]> => {
    const res = await fetchWithTimeout(
      fetchFn,
      STAC_SEARCH_URL,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        signal: options?.signal,
        body: JSON.stringify({
          collections: ['sentinel-2-l2a'],
          bbox: paddedBbox,
          datetime: `${startIso}T00:00:00Z/${endIso}T23:59:59Z`,
          limit: 30,
          sortby: [{ field: 'properties.datetime', direction: 'desc' }],
          query: {
            'eo:cloud_cover': { lt: cloudLimit },
          },
        }),
      },
      options?.timeoutMs ?? NDVI_FETCH_TIMEOUT_MS,
    );
    if (!res.ok) {
      throw new Error(`Sentinel-2 STAC HTTP ${res.status}`);
    }
    const json = (await res.json()) as RawStacResponse;
    return Array.isArray(json.features) ? json.features : [];
  };

  try {
    let rawFeatures = await queryWithCloud(maxCloudCover);
    // Kış aylarında bulutluluk yüksekse eşiği gevşetip tekrar dene
    if (rawFeatures.length === 0 && maxCloudCover < 45) {
      rawFeatures = await queryWithCloud(45);
    }

    // Aynı gündeki birden fazla geçişten en az bulutlu olanı tekilleştir
    const bestByDate = new Map<string, NdviSceneItem>();
    for (const f of rawFeatures) {
      const id = typeof f.id === 'string' ? f.id.trim() : '';
      const dt =
        typeof f.properties?.datetime === 'string' ? f.properties.datetime : '';
      if (!id || dt.length < 10) continue;
      const date = dt.slice(0, 10);
      const cloud = finiteOrNull(f.properties?.['eo:cloud_cover']) ?? 100;
      const existing = bestByDate.get(date);
      if (!existing || cloud < existing.cloudCoverPercent) {
        bestByDate.set(date, {
          id,
          date,
          datetime: dt,
          cloudCoverPercent: round1(cloud),
          platform:
            typeof f.properties?.platform === 'string'
              ? f.properties.platform
              : undefined,
        });
      }
    }

    // En yeni 10 uydu geçişini tut; 11. ve daha eski geçişler listeden otomatik düşer
    const scenes = Array.from(bestByDate.values())
      .sort(
        (a, b) =>
          b.date.localeCompare(a.date) || b.datetime.localeCompare(a.datetime),
      )
      .slice(0, MAX_NDVI_SATELLITE_PASSES);

    await targetDb.weather_cache.put({
      fieldId: cacheKey,
      fetchedAt: new Date().toISOString(),
      payload: scenes,
    });
    await pruneNdviSceneCacheBuckets(targetDb);

    return { scenes: scenes.slice(0, maxScenes), fromCache: false };
  } catch (err) {
    if (options?.signal?.aborted) throw err;
    if (Array.isArray(cachedScenes) && cachedScenes.length > 0) {
      return { scenes: cachedScenes.slice(0, maxScenes), fromCache: true };
    }
    throw new Error(
      err instanceof Error
        ? `Uydu sahneleri alınamadı (${err.message}).`
        : 'Uydu sahneleri alınamadı.',
    );
  }
}

interface RawTiTilerStatBucket {
  min?: number;
  max?: number;
  mean?: number;
  std?: number;
  median?: number;
  count?: number;
  categories?: Record<string, number>;
}

interface RawTiTilerStatResponse {
  properties?: {
    statistics?: Record<string, RawTiTilerStatBucket>;
  };
}

/**
 * Sentinel-2 L2A `SCL` (Scene Classification Layer) bandıyla tam olarak parsel
 * sınırlarının içindeki bulut (8,9,10), bulut gölgesi (3) ve kar (11) oranını hesaplar.
 * Sunucu geçici hata verirse ana indeks hesabını bozmamak için güvenli biçimde `null` döner.
 */
export async function fetchParcelCloudMask(
  fieldId: string,
  scene: NdviSceneItem,
  geometry: Geometry,
  options?: {
    forceRefresh?: boolean;
    targetDb?: TarlaMetriDatabase;
    fetchImpl?: typeof fetch;
    signal?: AbortSignal;
    timeoutMs?: number;
  },
): Promise<ParcelCloudMaskSummary | null> {
  const targetDb = options?.targetDb ?? db;
  const fetchFn = options?.fetchImpl ?? fetch;
  const cacheKey = `${getSclCachePrefix(fieldId)}${scene.id}`;

  const cached = await targetDb.weather_cache.get(cacheKey);
  const cachedMask = cached?.payload as ParcelCloudMaskSummary | undefined;
  if (!options?.forceRefresh && cached && cachedMask) {
    const ageMs = Date.now() - new Date(cached.fetchedAt).getTime();
    if (Number.isFinite(ageMs) && ageMs >= 0 && ageMs < STAT_CACHE_TTL_MS) {
      return cachedMask;
    }
  }

  const url = `${TITILER_BASE_URL}/statistics?collection=sentinel-2-l2a&item=${encodeURIComponent(scene.id)}&assets=SCL&categorical=true`;

  try {
    const res = await fetchWithTimeout(
      fetchFn,
      url,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        signal: options?.signal,
        body: JSON.stringify({
          type: 'Feature',
          properties: {},
          geometry,
        }),
      },
      options?.timeoutMs ?? NDVI_FETCH_TIMEOUT_MS,
    );
    if (!res.ok) return null;

    const json = (await res.json()) as RawTiTilerStatResponse;
    const statsObj = json.properties?.statistics;
    if (!statsObj || typeof statsObj !== 'object') return null;

    const bucket = statsObj.SCL ?? statsObj[Object.keys(statsObj)[0]];
    const categories = bucket?.categories;
    if (!categories || typeof categories !== 'object') return null;

    const countOf = (code: string): number => {
      const val = categories[code];
      return typeof val === 'number' && Number.isFinite(val) && val > 0 ? val : 0;
    };

    let validPixels = 0;
    for (const [key, val] of Object.entries(categories)) {
      if (key === '0' || key === '1') continue; // NoData ve doymuş/hatalı piksel
      if (typeof val === 'number' && Number.isFinite(val) && val > 0) {
        validPixels += val;
      }
    }
    if (validPixels <= 0) return null;

    const cloudPixels = countOf('8') + countOf('9') + countOf('10');
    const shadowPixels = countOf('3');
    const snowPixels = countOf('11');

    const cloudPercent = round1((cloudPixels / validPixels) * 100);
    const shadowPercent = round1((shadowPixels / validPixels) * 100);
    const snowPercent = round1((snowPixels / validPixels) * 100);
    const contaminatedPercent = round1(
      Math.min(100, ((cloudPixels + shadowPixels + snowPixels) / validPixels) * 100),
    );
    const isCloudContaminated =
      contaminatedPercent >= PARCEL_CLOUD_CONTAMINATION_THRESHOLD;

    const parts: string[] = [];
    if (cloudPercent > 0) parts.push(`%${cloudPercent} bulut`);
    if (shadowPercent > 0) parts.push(`%${shadowPercent} gölge`);
    if (snowPercent > 0) parts.push(`%${snowPercent} kar`);

    const summary: ParcelCloudMaskSummary = {
      itemId: scene.id,
      date: scene.date,
      cloudPercent,
      shadowPercent,
      snowPercent,
      contaminatedPercent,
      isCloudContaminated,
      validPixelCount: Math.round(validPixels),
      warning: isCloudContaminated
        ? `Bu tarihte parsel üstünde ${parts.join(', ') || `%${contaminatedPercent} bulut/gölge`} tespit edildi; skor gerçek bitki durumunu yansıtmayabilir.`
        : undefined,
    };

    await targetDb.weather_cache.put({
      fieldId: cacheKey,
      fetchedAt: new Date().toISOString(),
      payload: summary,
    });
    await pruneFieldSatelliteCachePrefix(
      getSclCachePrefix(fieldId),
      targetDb,
      MAX_NDVI_SATELLITE_PASSES,
    );

    return summary;
  } catch (err) {
    if (options?.signal?.aborted) throw err;
    return null;
  }
}

/**
 * Seçili tarla poligonu için belirli bir Sentinel-2 L2A sahnesinin ve seçilen indeksin
 * (NDVI, NDMI veya NDRE) parsel içi sayısal istatistiklerini çeker.
 * Varsayılan olarak kenar pikseli koruması (-8m iç tampon) uygular; istenirse SCL
 * parsel bulut/gölge kontrolü ile zenginleştirir ve tarla başına 10 uydu sınırını korur.
 */
export async function fetchParcelIndexStats(
  fieldId: string,
  scene: NdviSceneItem,
  geometry: Geometry,
  options?: {
    indexId?: NumericSatelliteIndexId;
    edgeGuard?: boolean;
    includeCloudCheck?: boolean;
    forceRefresh?: boolean;
    targetDb?: TarlaMetriDatabase;
    fetchImpl?: typeof fetch;
    signal?: AbortSignal;
    timeoutMs?: number;
  },
): Promise<NdviParcelStats | null> {
  const indexId: NumericSatelliteIndexId = options?.indexId ?? 'ndvi';
  const meta = SATELLITE_INDEX_META[indexId];
  const targetDb = options?.targetDb ?? db;
  const fetchFn = options?.fetchImpl ?? fetch;
  const useEdgeGuard = options?.edgeGuard ?? true;
  const includeCloudCheck = options?.includeCloudCheck ?? false;
  const cachePrefix = getStatCachePrefix(fieldId, indexId);
  const cacheKey = `${cachePrefix}${scene.id}`;

  const cached = await targetDb.weather_cache.get(cacheKey);
  const cachedStat = cached?.payload as NdviParcelStats | undefined;

  let baseStat: NdviParcelStats | null = null;
  const shrunk = useEdgeGuard
    ? shrinkPolygonInward(geometry, DEFAULT_EDGE_GUARD_INSET_METERS)
    : { geometry, applied: false, insetMeters: 0 };

  if (!options?.forceRefresh && cached && cachedStat) {
    const ageMs = Date.now() - new Date(cached.fetchedAt).getTime();
    if (Number.isFinite(ageMs) && ageMs >= 0 && ageMs < STAT_CACHE_TTL_MS) {
      baseStat = {
        ...cachedStat,
        indexId: cachedStat.indexId ?? indexId,
      };
    }
  }

  if (!baseStat) {
    const expression = meta.expression ?? '(B08-B04)/(B08+B04)';
    const url = `${TITILER_BASE_URL}/statistics?collection=sentinel-2-l2a&item=${encodeURIComponent(scene.id)}&expression=${encodeURIComponent(expression)}&asset_as_band=true`;

    const res = await fetchWithTimeout(
      fetchFn,
      url,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        signal: options?.signal,
        body: JSON.stringify({
          type: 'Feature',
          properties: {},
          geometry: shrunk.geometry,
        }),
      },
      options?.timeoutMs ?? NDVI_FETCH_TIMEOUT_MS,
    );

    if (!res.ok) {
      throw new Error(`Uydu ${meta.shortLabel} istatistik HTTP ${res.status}`);
    }

    const json = (await res.json()) as RawTiTilerStatResponse;
    const statsObj = json.properties?.statistics;
    if (!statsObj || typeof statsObj !== 'object') return null;

    const firstKey = Object.keys(statsObj)[0];
    const bucket = firstKey ? statsObj[firstKey] : undefined;
    const mean = finiteOrNull(bucket?.mean);
    const min = finiteOrNull(bucket?.min);
    const max = finiteOrNull(bucket?.max);
    const count = finiteOrNull(bucket?.count);

    if (mean === null || min === null || max === null || !count || count <= 0) {
      return null;
    }

    baseStat = {
      itemId: scene.id,
      date: scene.date,
      cloudCoverPercent: scene.cloudCoverPercent,
      mean: round3(Math.max(-1, Math.min(1, mean))),
      min: round3(Math.max(-1, Math.min(1, min))),
      max: round3(Math.max(-1, Math.min(1, max))),
      std: round3(Math.max(0, finiteOrNull(bucket?.std) ?? 0)),
      median: round3(
        Math.max(-1, Math.min(1, finiteOrNull(bucket?.median) ?? mean)),
      ),
      pixelCount: Math.round(count),
      indexId,
      edgeGuardApplied: shrunk.applied,
    };
  }

  let needsSave = !cached || options?.forceRefresh || cachedStat?.mean !== baseStat.mean;

  if (includeCloudCheck && baseStat.parcelCloudPercent === undefined) {
    const cloudMask = await fetchParcelCloudMask(
      fieldId,
      scene,
      shrunk.geometry,
      {
        forceRefresh: options?.forceRefresh,
        targetDb,
        fetchImpl: fetchFn,
        signal: options?.signal,
        timeoutMs: options?.timeoutMs,
      },
    );
    if (cloudMask) {
      baseStat = {
        ...baseStat,
        parcelCloudPercent: cloudMask.contaminatedPercent,
        isCloudContaminated: cloudMask.isCloudContaminated,
        cloudWarning: cloudMask.warning,
      };
      needsSave = true;
    }
  }

  if (needsSave) {
    await targetDb.weather_cache.put({
      fieldId: cacheKey,
      fetchedAt: new Date().toISOString(),
      payload: baseStat,
    });
    await pruneFieldSatelliteCachePrefix(
      cachePrefix,
      targetDb,
      MAX_NDVI_SATELLITE_PASSES,
    );
  }

  return baseStat;
}

/**
 * Geriye dönük uyumluluk: Seçili tarla poligonu için NDVI istatistiklerini çeker.
 */
export async function fetchParcelNdviStats(
  fieldId: string,
  scene: NdviSceneItem,
  geometry: Geometry,
  options?: {
    edgeGuard?: boolean;
    includeCloudCheck?: boolean;
    forceRefresh?: boolean;
    targetDb?: TarlaMetriDatabase;
    fetchImpl?: typeof fetch;
    signal?: AbortSignal;
    timeoutMs?: number;
  },
): Promise<NdviParcelStats | null> {
  return fetchParcelIndexStats(fieldId, scene, geometry, {
    ...options,
    indexId: 'ndvi',
  });
}

function pickPreviousComparisonStat(
  chronologicalSeries: readonly NdviParcelStats[],
): NdviParcelStats | null {
  if (chronologicalSeries.length < 2) return null;
  const earlier = chronologicalSeries.slice(0, -1);
  // Öncelikle bulut/gölge içermeyen en yakın önceki geçişi bul
  for (let i = earlier.length - 1; i >= 0; i -= 1) {
    if (!earlier[i].isCloudContaminated) {
      return earlier[i];
    }
  }
  return earlier[earlier.length - 1];
}

/**
 * Bir tarlanın son bulutsuz Sentinel-2 geçişleri boyunca seçilen indeks (NDVI, NDMI, NDRE)
 * zaman serisini, parsel bulut maskesini ve önceki geçişle karşılaştırmasını hesaplar.
 */
export async function fetchFieldSatelliteSeries(
  field: Pick<Field, 'id' | 'geometry'>,
  options?: {
    indexId?: NumericSatelliteIndexId;
    maxPoints?: number;
    daysBack?: number;
    edgeGuard?: boolean;
    includeCloudCheck?: boolean;
    forceRefresh?: boolean;
    targetDb?: TarlaMetriDatabase;
    fetchImpl?: typeof fetch;
    signal?: AbortSignal;
    today?: Date;
    timeoutMs?: number;
  },
): Promise<FieldNdviTimeSeriesResult> {
  const indexId: NumericSatelliteIndexId = options?.indexId ?? 'ndvi';
  const targetDb = options?.targetDb ?? db;
  const maxPoints = Math.max(
    1,
    Math.min(options?.maxPoints ?? 6, MAX_NDVI_SATELLITE_PASSES),
  );
  const includeCloudCheck = options?.includeCloudCheck ?? true;
  const edgeGuard = options?.edgeGuard ?? true;
  const bbox = calculateBbox(field.geometry);

  const { scenes, fromCache } = await searchSentinel2Scenes(bbox, {
    daysBack: options?.daysBack ?? 180,
    maxScenes: MAX_NDVI_SATELLITE_PASSES,
    forceRefresh: options?.forceRefresh,
    targetDb,
    fetchImpl: options?.fetchImpl,
    signal: options?.signal,
    today: options?.today,
    timeoutMs: options?.timeoutMs,
  });

  const targetScenes = scenes.slice(0, maxPoints);
  const collected: NdviParcelStats[] = [];

  const CONCURRENCY = 3;
  for (let i = 0; i < targetScenes.length; i += CONCURRENCY) {
    if (options?.signal?.aborted) break;
    const batch = targetScenes.slice(i, i + CONCURRENCY);
    const settled = await Promise.allSettled(
      batch.map((sc) =>
        fetchParcelIndexStats(field.id, sc, field.geometry, {
          indexId,
          edgeGuard,
          includeCloudCheck,
          forceRefresh: options?.forceRefresh,
          targetDb,
          fetchImpl: options?.fetchImpl,
          signal: options?.signal,
          timeoutMs: options?.timeoutMs,
        }),
      ),
    );
    for (const r of settled) {
      if (r.status === 'fulfilled' && r.value) {
        collected.push(r.value);
      }
    }
  }

  await pruneFieldNdviStatCache(
    field.id,
    targetDb,
    MAX_NDVI_SATELLITE_PASSES,
    indexId,
  );

  const statsSeries = collected.sort((a, b) => a.date.localeCompare(b.date));
  const latestStat =
    statsSeries.length > 0 ? statsSeries[statsSeries.length - 1] : null;
  const latestHealth = latestStat
    ? classifySatelliteIndexHealth(indexId, latestStat.mean, latestStat.std)
    : null;
  const prevStat = pickPreviousComparisonStat(statsSeries);
  const latestComparison =
    latestStat && prevStat
      ? compareSatelliteStats(prevStat, latestStat, indexId)
      : null;

  return {
    fieldId: field.id,
    indexId,
    scenes,
    statsSeries,
    latestStat,
    latestHealth,
    latestComparison,
    edgeGuardApplied: latestStat?.edgeGuardApplied ?? false,
    fromCache,
    fetchedAt: new Date().toISOString(),
  };
}

/**
 * Geriye dönük uyumluluk: Tarla NDVI zaman serisini hesaplar.
 */
export async function fetchFieldNdviTimeSeries(
  field: Pick<Field, 'id' | 'geometry'>,
  options?: {
    maxPoints?: number;
    daysBack?: number;
    edgeGuard?: boolean;
    includeCloudCheck?: boolean;
    forceRefresh?: boolean;
    targetDb?: TarlaMetriDatabase;
    fetchImpl?: typeof fetch;
    signal?: AbortSignal;
    today?: Date;
    timeoutMs?: number;
  },
): Promise<FieldNdviTimeSeriesResult> {
  return fetchFieldSatelliteSeries(field, { ...options, indexId: 'ndvi' });
}

/**
 * Tek tıkla tüm aktif tarlaları (komşu parseller hariç) tarar; her tarla için
 * son geçiş, önceki temiz geçiş, ani düşüş alarmı ve parsel bulut durumunu hesaplayıp
 * risk/öncelik sırasına (önce alarmlar, sonra en zayıftan en güçlüye) dizer.
 */
export async function scanAllFieldsSatelliteHealth(
  fields: readonly Pick<
    Field,
    'id' | 'customName' | 'ownershipType' | 'currentCrop' | 'calculatedAreaDekar' | 'geometry'
  >[],
  options?: {
    indexId?: NumericSatelliteIndexId;
    daysBack?: number;
    edgeGuard?: boolean;
    includeCloudCheck?: boolean;
    forceRefresh?: boolean;
    targetDb?: TarlaMetriDatabase;
    fetchImpl?: typeof fetch;
    signal?: AbortSignal;
    today?: Date;
    timeoutMs?: number;
    onProgress?: (completed: number, total: number, currentFieldName: string) => void;
  },
): Promise<BulkSatelliteScanResult> {
  const indexId: NumericSatelliteIndexId = options?.indexId ?? 'ndvi';
  const targetDb = options?.targetDb ?? db;
  const edgeGuard = options?.edgeGuard ?? true;
  const includeCloudCheck = options?.includeCloudCheck ?? true;

  const actionable = fields.filter((f) => f.ownershipType !== 'neighbor');
  const rows: FieldSatelliteScanRow[] = [];
  let completed = 0;

  const scanOne = async (
    field: (typeof actionable)[number],
  ): Promise<FieldSatelliteScanRow> => {
    try {
      const bbox = calculateBbox(field.geometry);
      const { scenes } = await searchSentinel2Scenes(bbox, {
        daysBack: options?.daysBack ?? 180,
        maxScenes: MAX_NDVI_SATELLITE_PASSES,
        forceRefresh: options?.forceRefresh,
        targetDb,
        fetchImpl: options?.fetchImpl,
        signal: options?.signal,
        today: options?.today,
        timeoutMs: options?.timeoutMs,
      });

      const fetchedStats: NdviParcelStats[] = [];
      // İlk 2 geçişi çek; 2. geçiş bulutluysa temiz baz bulmak için 3. geçişe bak
      const initialCandidates = scenes.slice(0, 2);
      for (const sc of initialCandidates) {
        if (options?.signal?.aborted) break;
        const st = await fetchParcelIndexStats(field.id, sc, field.geometry, {
          indexId,
          edgeGuard,
          includeCloudCheck,
          forceRefresh: options?.forceRefresh,
          targetDb,
          fetchImpl: options?.fetchImpl,
          signal: options?.signal,
          timeoutMs: options?.timeoutMs,
        });
        if (st) fetchedStats.push(st);
      }

      if (
        !options?.signal?.aborted &&
        fetchedStats.length === 2 &&
        fetchedStats[1].isCloudContaminated &&
        scenes.length >= 3
      ) {
        const third = await fetchParcelIndexStats(
          field.id,
          scenes[2],
          field.geometry,
          {
            indexId,
            edgeGuard,
            includeCloudCheck,
            forceRefresh: options?.forceRefresh,
            targetDb,
            fetchImpl: options?.fetchImpl,
            signal: options?.signal,
            timeoutMs: options?.timeoutMs,
          },
        );
        if (third) fetchedStats.push(third);
      }

      const chronological = fetchedStats.sort((a, b) =>
        a.date.localeCompare(b.date),
      );
      const latestStat =
        chronological.length > 0 ? chronological[chronological.length - 1] : null;
      const previousStat = pickPreviousComparisonStat(chronological);
      const latestHealth = latestStat
        ? classifySatelliteIndexHealth(indexId, latestStat.mean, latestStat.std)
        : null;
      const comparison =
        latestStat && previousStat
          ? compareSatelliteStats(previousStat, latestStat, indexId)
          : null;

      return {
        fieldId: field.id,
        fieldName: field.customName,
        cropName: field.currentCrop,
        areaDekar: field.calculatedAreaDekar,
        indexId,
        latestStat,
        previousStat,
        latestHealth,
        comparison,
        isDropAlert: Boolean(comparison?.isDropAlert),
        cloudContaminated: Boolean(latestStat?.isCloudContaminated),
      };
    } catch (err) {
      if (options?.signal?.aborted) throw err;
      return {
        fieldId: field.id,
        fieldName: field.customName,
        cropName: field.currentCrop,
        areaDekar: field.calculatedAreaDekar,
        indexId,
        latestStat: null,
        previousStat: null,
        latestHealth: null,
        comparison: null,
        isDropAlert: false,
        cloudContaminated: false,
        error: err instanceof Error ? err.message : 'Uydu taraması başarısız.',
      };
    }
  };

  // Planetary Computer rate limitine saygılı biçimde en fazla 2 eşzamanlı tarla
  const CONCURRENCY = 2;
  for (let i = 0; i < actionable.length; i += CONCURRENCY) {
    if (options?.signal?.aborted) break;
    const batch = actionable.slice(i, i + CONCURRENCY);
    const results = await Promise.all(
      batch.map(async (f) => {
        const row = await scanOne(f);
        completed += 1;
        options?.onProgress?.(completed, actionable.length, f.customName);
        return row;
      }),
    );
    rows.push(...results);
  }

  // Sıralama: 1) Ani düşüş alarmları (en sert düşüş en üstte), 2) Zayıftan güçlüye skor, 3) Verisizler
  rows.sort((a, b) => {
    if (a.isDropAlert !== b.isDropAlert) return a.isDropAlert ? -1 : 1;
    if (a.isDropAlert && b.isDropAlert) {
      const da = a.comparison?.meanDelta ?? 0;
      const dbDelta = b.comparison?.meanDelta ?? 0;
      if (da !== dbDelta) return da - dbDelta;
    }
    if (a.latestStat && !b.latestStat) return -1;
    if (!a.latestStat && b.latestStat) return 1;
    if (a.latestStat && b.latestStat && a.latestStat.mean !== b.latestStat.mean) {
      return a.latestStat.mean - b.latestStat.mean;
    }
    return a.fieldName.localeCompare(b.fieldName, 'tr-TR');
  });

  return {
    indexId,
    scannedAt: new Date().toISOString(),
    totalFields: actionable.length,
    scannedFields: rows.filter((r) => r.latestStat !== null).length,
    alertCount: rows.filter((r) => r.isDropAlert).length,
    cloudWarnCount: rows.filter((r) => r.cloudContaminated).length,
    rows,
  };
}
