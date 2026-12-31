import { db, type TarlaMetriDatabase } from '../db/database';
import type { Field } from '../types';
import type { Geometry } from '../types/geojson';
import {
  calculateAreaDekar,
  calculateBbox,
  shrinkPolygonInward,
} from '../utils/geoCalculations';

const STAC_SEARCH_URL =
  'https://planetarycomputer.microsoft.com/api/stac/v1/search';
const TITILER_BASE_URL =
  'https://planetarycomputer.microsoft.com/api/data/v1/item';

const SCENES_CACHE_TTL_MS = 12 * 60 * 60 * 1000; // 12 saat
const STAT_CACHE_TTL_MS = 30 * 24 * 60 * 60 * 1000; // 30 gün (arşiv uydu sahnesi değişmez)
export const MAX_NDVI_SATELLITE_PASSES = 10;
export const MAX_STAC_CANDIDATE_SCENES = 18;
const MAX_NDVI_SCENE_CACHE_BUCKETS = 20;
export const NDVI_FETCH_TIMEOUT_MS = 15_000;
export const DEFAULT_STAC_MAX_CLOUD_COVER = 55;
export const FALLBACK_STAC_MAX_CLOUD_COVER = 75;
export const PARCEL_CLOUD_CONTAMINATION_THRESHOLD = 15; // %15+ parsel içi bulut/gölge uyarısı
export const DEFAULT_EDGE_GUARD_INSET_METERS = 8;
export const SMALL_PARCEL_20M_AREA_DEKAR_THRESHOLD = 8;
export const SMALL_PARCEL_20M_INSET_METERS = 4;
export const MIN_RELIABLE_PIXELS_20M = 15;
export const MIN_RELIABLE_PIXELS_10M = 10;

export type NumericSatelliteIndexId = 'ndvi' | 'ndmi' | 'ndre';
export type SatelliteIndexId = NumericSatelliteIndexId | 'truecolor';

export interface SatelliteIndexMeta {
  id: SatelliteIndexId;
  shortLabel: string;
  label: string;
  description: string;
  bands?: [string, string];
  expression?: string;
  rescale?: string;
  colormap?: string;
  legendGradient: string;
  legendStops: [string, string, string, string];
  isNumeric: boolean;
  dropAlertThreshold?: number;
}

/**
 * Sentinel-2 L2A Processing Baseline 04.00+ (Ocak 2022 sonrası, şu an 05.xx) tüm
 * yansıtım bantlarına +1000 DN radyometrik ofset uygular ve Planetary Computer TiTiler
 * bunu otomatik düşmez. Fiziksel olarak doğru indeks hesabı için bantlardan 1000 çıkarılır
 * (0 tabanı + 1e-6 sıfıra bölme koruması).
 */
export function buildNormalizedIndexExpression(
  bandA: string,
  bandB: string,
  applyBaseline04Offset = true,
): string {
  if (!applyBaseline04Offset) {
    return `(${bandA}-${bandB})/(${bandA}+${bandB}+1e-6)`;
  }
  const a = `where(${bandA}>1000,${bandA}-1000,0)`;
  const b = `where(${bandB}>1000,${bandB}-1000,0)`;
  return `(${a}-${b})/(${a}+${b}+1e-6)`;
}

export const SATELLITE_INDEX_OPTIONS: SatelliteIndexMeta[] = [
  {
    id: 'ndvi',
    shortLabel: 'NDVI',
    label: 'Bitki Canlılığı (NDVI)',
    description: 'Genel yeşil aksam, çıkış gücü ve fotosentetik canlılık (10m)',
    bands: ['B08', 'B04'],
    expression: buildNormalizedIndexExpression('B08', 'B04', true),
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
    bands: ['B08', 'B11'],
    expression: buildNormalizedIndexExpression('B08', 'B11', true),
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
    bands: ['B08', 'B05'],
    expression: buildNormalizedIndexExpression('B08', 'B05', true),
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
  processingBaseline?: string;
}

/**
 * Sentinel-2 L2A sahnesinin Baseline 04.00+ (+1000 DN ofsetli) olup olmadığını belirler.
 */
export function hasSentinel2RadiometricOffset(
  scene?: Pick<NdviSceneItem, 'date' | 'processingBaseline'> | null,
): boolean {
  if (scene?.processingBaseline) {
    const parsed = Number.parseFloat(scene.processingBaseline);
    if (Number.isFinite(parsed)) {
      return parsed >= 4.0;
    }
  }
  if (scene?.date) {
    return scene.date >= '2022-01-25';
  }
  return true;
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
  bandResolutionMeters?: 10 | 20;
  edgeGuardApplied?: boolean;
  lowPixelCount?: boolean;
  lowPixelWarning?: string;
  pairedNdviMean?: number;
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
  latestCleanStat?: NdviParcelStats | null;
  latestHealth: NdviHealthClassification | null;
  latestCleanHealth?: NdviHealthClassification | null;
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
  latestCleanStat?: NdviParcelStats | null;
  previousStat: NdviParcelStats | null;
  latestHealth: NdviHealthClassification | null;
  latestCleanHealth?: NdviHealthClassification | null;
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
  // v2: Baseline 04.00+ (-1000 radyometrik ofset düzeltmeli) önbellek anahtarı
  return indexId === 'ndvi'
    ? `ndvi_stat_v2:${fieldId}:`
    : `ndvi_stat_v2_${indexId}:${fieldId}:`;
}

function getLegacyStatCachePrefix(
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

export function getSatelliteBandResolutionMeters(
  indexId: NumericSatelliteIndexId,
): 10 | 20 {
  return indexId === 'ndvi' ? 10 : 20;
}

/**
 * 10m (NDVI) ve 20m (NDMI / NDRE) bantlar için parsel içi piksel sayısının
 * istatistiksel güvenilirlik eşiğini aşıp aşmadığını değerlendirir.
 */
export function evaluatePixelReliability(
  indexId: NumericSatelliteIndexId,
  pixelCount: number,
): {
  bandResolutionMeters: 10 | 20;
  lowPixelCount: boolean;
  lowPixelWarning?: string;
} {
  const bandResolutionMeters = getSatelliteBandResolutionMeters(indexId);
  const minReliable =
    bandResolutionMeters === 20
      ? MIN_RELIABLE_PIXELS_20M
      : MIN_RELIABLE_PIXELS_10M;
  const lowPixelCount = pixelCount > 0 && pixelCount < minReliable;
  if (!lowPixelCount) {
    return { bandResolutionMeters, lowPixelCount: false };
  }
  const lowPixelWarning =
    bandResolutionMeters === 20
      ? `Küçük/dar parselde 20m bantta yalnızca ${pixelCount} piksel ölçüldü; sınır/yol kenarı etkisi skoru hafif kaydırabilir — değeri genel eğilim olarak okuyun.`
      : `Küçük/dar parselde 10m bantta yalnızca ${pixelCount} piksel ölçüldü; sınır pikselleri skoru etkileyebilir.`;
  return {
    bandResolutionMeters,
    lowPixelCount: true,
    lowPixelWarning,
  };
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
  applyBaseline04Offset = true,
): string {
  const encodedItem = encodeURIComponent(itemId);
  if (indexId === 'truecolor') {
    return `${TITILER_BASE_URL}/tiles/WebMercatorQuad/{z}/{x}/{y}@1x.png?collection=sentinel-2-l2a&item=${encodedItem}&assets=visual`;
  }
  const meta = SATELLITE_INDEX_META[indexId] ?? SATELLITE_INDEX_META.ndvi;
  const [bandA, bandB] = meta.bands ?? ['B08', 'B04'];
  const expr = buildNormalizedIndexExpression(bandA, bandB, applyBaseline04Offset);
  const encodedExpr = encodeURIComponent(expr);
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
    's2:processing_baseline'?: string;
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
 * son dönemdeki Sentinel-2 L2A uydu sahnelerini getirir.
 * Varsayılan bölgesel bulut üst sınırı %55'tir (kışın il geneli bulutlu ama parsel üstü
 * açık geçişleri kaçırmamak için); gerçek eleme parsel üstü SCL maskesiyle yapılır.
 * Doğrudan çağrılarda sonuç en fazla 10 geçişle sınırlanır; parsel içi SCL aday
 * taraması için `allowCandidatePool: true` verildiğinde en fazla 18 aday döndürülebilir.
 */
export async function searchSentinel2Scenes(
  bbox: [number, number, number, number],
  options?: {
    daysBack?: number;
    maxCloudCover?: number;
    maxScenes?: number;
    allowCandidatePool?: boolean;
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
  const maxCloudCover = options?.maxCloudCover ?? DEFAULT_STAC_MAX_CLOUD_COVER;
  const hardCap = options?.allowCandidatePool
    ? MAX_STAC_CANDIDATE_SCENES
    : MAX_NDVI_SATELLITE_PASSES;
  const maxScenes = Math.max(
    1,
    Math.min(
      options?.maxScenes ??
        (options?.allowCandidatePool
          ? MAX_STAC_CANDIDATE_SCENES
          : MAX_NDVI_SATELLITE_PASSES),
      hardCap,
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
          limit: 50,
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
    // Kış aylarında bölgesel bulutluluk çok yüksekse eşiği gevşetip tekrar dene
    if (rawFeatures.length === 0 && maxCloudCover < FALLBACK_STAC_MAX_CLOUD_COVER) {
      rawFeatures = await queryWithCloud(FALLBACK_STAC_MAX_CLOUD_COVER);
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
          processingBaseline:
            typeof f.properties?.['s2:processing_baseline'] === 'string'
              ? f.properties['s2:processing_baseline']
              : undefined,
        });
      }
    }

    // Önbellekte parsel SCL ön elemesi için en fazla 18 benzersiz aday tarih tut;
    // normal çağrılara en fazla 10 geçiş döndür (11. ve eski geçişler otomatik düşer).
    const scenes = Array.from(bestByDate.values())
      .sort(
        (a, b) =>
          b.date.localeCompare(a.date) || b.datetime.localeCompare(a.datetime),
      )
      .slice(0, MAX_STAC_CANDIDATE_SCENES);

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
  histogram?: [number[], number[]];
}

interface RawTiTilerStatResponse {
  properties?: {
    statistics?: Record<string, RawTiTilerStatBucket>;
  };
}

/**
 * Planetary Computer TiTiler `/statistics?assets=SCL&categorical=true` yanıtından
 * sınıf kodu -> piksel sayısı haritasını çıkarır.
 * Canlı sunucu `SCL_b1.histogram: [counts[], classValues[]]` döndürür;
 * geriye dönük uyumluluk için `categories` nesnesi de desteklenir.
 */
function extractSclCategoryCounts(
  bucket: RawTiTilerStatBucket | undefined,
): Record<string, number> | null {
  if (!bucket || typeof bucket !== 'object') return null;

  if (
    Array.isArray(bucket.histogram) &&
    bucket.histogram.length >= 2 &&
    Array.isArray(bucket.histogram[0]) &&
    Array.isArray(bucket.histogram[1])
  ) {
    const counts = bucket.histogram[0];
    const values = bucket.histogram[1];
    const map: Record<string, number> = {};
    const len = Math.min(counts.length, values.length);
    for (let i = 0; i < len; i += 1) {
      const cnt = counts[i];
      const cls = values[i];
      if (
        typeof cnt === 'number' &&
        Number.isFinite(cnt) &&
        cnt > 0 &&
        typeof cls === 'number' &&
        Number.isFinite(cls)
      ) {
        const key = String(Math.round(cls));
        map[key] = (map[key] ?? 0) + cnt;
      }
    }
    if (Object.keys(map).length > 0) return map;
  }

  if (bucket.categories && typeof bucket.categories === 'object') {
    return bucket.categories;
  }

  return null;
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

    const bucket =
      statsObj.SCL_b1 ?? statsObj.SCL ?? statsObj[Object.keys(statsObj)[0]];
    const categories = extractSclCategoryCounts(bucket);
    if (!categories) return null;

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
 * - 10m (NDVI) bantta -8m kenar pikseli koruması uygulanır.
 * - 20m (NDMI / NDRE) bantta küçük parseller (< 8 da) için -4m iç tampon denenir;
 *   tampon sonrası piksel sayısı < 15 kalırsa orijinal poligona güvenli düşüş yapılır ve
 *   düşük piksel uyarısı eklenir.
 * - İstenirse SCL parsel bulut/gölge kontrolü ile zenginleştirilir ve tarla başına
 *   10 uydu sınırı korunur.
 */
export async function fetchParcelIndexStats(
  fieldId: string,
  scene: NdviSceneItem,
  geometry: Geometry,
  options?: {
    indexId?: NumericSatelliteIndexId;
    areaDekar?: number;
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
  const resolution = getSatelliteBandResolutionMeters(indexId);
  const targetDb = options?.targetDb ?? db;
  const fetchFn = options?.fetchImpl ?? fetch;
  const useEdgeGuard = options?.edgeGuard ?? true;
  const includeCloudCheck = options?.includeCloudCheck ?? false;
  const cachePrefix = getStatCachePrefix(fieldId, indexId);
  const cacheKey = `${cachePrefix}${scene.id}`;

  const cached = await targetDb.weather_cache.get(cacheKey);
  const cachedStat = cached?.payload as NdviParcelStats | undefined;

  let baseStat: NdviParcelStats | null = null;
  const areaDekar =
    typeof options?.areaDekar === 'number' && Number.isFinite(options.areaDekar)
      ? options.areaDekar
      : calculateAreaDekar(geometry);
  const desiredInsetMeters =
    resolution === 20 && areaDekar < SMALL_PARCEL_20M_AREA_DEKAR_THRESHOLD
      ? SMALL_PARCEL_20M_INSET_METERS
      : DEFAULT_EDGE_GUARD_INSET_METERS;
  const shrunk = useEdgeGuard
    ? shrinkPolygonInward(geometry, desiredInsetMeters)
    : { geometry, applied: false, insetMeters: 0 };

  let effectiveGeometry: Geometry = shrunk.geometry;

  if (!options?.forceRefresh && cached && cachedStat) {
    const ageMs = Date.now() - new Date(cached.fetchedAt).getTime();
    if (Number.isFinite(ageMs) && ageMs >= 0 && ageMs < STAT_CACHE_TTL_MS) {
      const reliability = evaluatePixelReliability(indexId, cachedStat.pixelCount);
      baseStat = {
        ...cachedStat,
        indexId: cachedStat.indexId ?? indexId,
        bandResolutionMeters:
          cachedStat.bandResolutionMeters ?? reliability.bandResolutionMeters,
        lowPixelCount: cachedStat.lowPixelCount ?? reliability.lowPixelCount,
        lowPixelWarning:
          cachedStat.lowPixelWarning ?? reliability.lowPixelWarning,
      };
      if (baseStat.edgeGuardApplied === false) {
        effectiveGeometry = geometry;
      }
    }
  }

  if (!baseStat) {
    const [bandA, bandB] = meta.bands ?? ['B08', 'B04'];
    const expression = buildNormalizedIndexExpression(
      bandA,
      bandB,
      hasSentinel2RadiometricOffset(scene),
    );
    const url = `${TITILER_BASE_URL}/statistics?collection=sentinel-2-l2a&item=${encodeURIComponent(scene.id)}&expression=${encodeURIComponent(expression)}&asset_as_band=true`;

    const queryGeometryStats = async (targetGeom: Geometry) => {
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
            geometry: targetGeom,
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

      return {
        mean: round3(Math.max(-1, Math.min(1, mean))),
        min: round3(Math.max(-1, Math.min(1, min))),
        max: round3(Math.max(-1, Math.min(1, max))),
        std: round3(Math.max(0, finiteOrNull(bucket?.std) ?? 0)),
        median: round3(
          Math.max(-1, Math.min(1, finiteOrNull(bucket?.median) ?? mean)),
        ),
        pixelCount: Math.round(count),
      };
    };

    let measured = await queryGeometryStats(shrunk.geometry);
    let edgeGuardApplied = shrunk.applied;
    effectiveGeometry = shrunk.geometry;

    // 20m bantlarda (NDMI/NDRE) iç tampon sonrası piksel sayısı yetersiz kalırsa
    // veya tampon hiç piksel döndürmezse orijinal parsel poligonuna güvenli düşüş yap.
    if (
      shrunk.applied &&
      (measured === null ||
        (resolution === 20 && measured.pixelCount < MIN_RELIABLE_PIXELS_20M))
    ) {
      const fallbackMeasured = await queryGeometryStats(geometry);
      if (
        fallbackMeasured &&
        (measured === null || fallbackMeasured.pixelCount > measured.pixelCount)
      ) {
        measured = fallbackMeasured;
        edgeGuardApplied = false;
        effectiveGeometry = geometry;
      }
    }

    if (!measured) return null;

    const reliability = evaluatePixelReliability(indexId, measured.pixelCount);
    baseStat = {
      itemId: scene.id,
      date: scene.date,
      cloudCoverPercent: scene.cloudCoverPercent,
      ...measured,
      indexId,
      bandResolutionMeters: reliability.bandResolutionMeters,
      edgeGuardApplied,
      lowPixelCount: reliability.lowPixelCount,
      lowPixelWarning: reliability.lowPixelWarning,
    };
  }

  let needsSave = !cached || options?.forceRefresh || cachedStat?.mean !== baseStat.mean;

  if (includeCloudCheck && baseStat.parcelCloudPercent === undefined) {
    const cloudMask = await fetchParcelCloudMask(
      fieldId,
      scene,
      effectiveGeometry,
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
    // Eski ofsetsiz (v1) önbellek kayıtları cihazda gereksiz yer tutmasın
    await targetDb.weather_cache
      .where('fieldId')
      .startsWith(getLegacyStatCachePrefix(fieldId, indexId))
      .delete();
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

/**
 * Kronolojik zaman serisinden bulutlu geçişleri otomatik dışlayarak
 * en güncel temiz geçişi (`latestCleanStat`) ve kıyaslama çiftini seçer.
 */
export function pickCleanComparisonPair(
  chronologicalSeries: readonly NdviParcelStats[],
): {
  latestCleanStat: NdviParcelStats | null;
  comparisonBefore: NdviParcelStats | null;
  comparisonAfter: NdviParcelStats | null;
} {
  if (chronologicalSeries.length === 0) {
    return {
      latestCleanStat: null,
      comparisonBefore: null,
      comparisonAfter: null,
    };
  }

  const cleanOnly = chronologicalSeries.filter((s) => !s.isCloudContaminated);
  const latestCleanStat =
    cleanOnly.length > 0 ? cleanOnly[cleanOnly.length - 1] : null;

  // En az 2 bulutsuz geçiş varsa, bulutlu günleri tamamen dışlayıp son 2 TEMİZ geçişi kıyasla
  if (cleanOnly.length >= 2) {
    return {
      latestCleanStat,
      comparisonBefore: cleanOnly[cleanOnly.length - 2],
      comparisonAfter: cleanOnly[cleanOnly.length - 1],
    };
  }

  // Yeterli temiz çift yoksa (ör. 1 temiz + 1 bulutlu), bulut şerhli kıyaslama dön
  const latestStat = chronologicalSeries[chronologicalSeries.length - 1];
  const earlier = chronologicalSeries.slice(0, -1);
  if (earlier.length === 0) {
    return {
      latestCleanStat,
      comparisonBefore: null,
      comparisonAfter: null,
    };
  }

  let fallbackBefore: NdviParcelStats = earlier[earlier.length - 1];
  for (let i = earlier.length - 1; i >= 0; i -= 1) {
    if (!earlier[i].isCloudContaminated) {
      fallbackBefore = earlier[i];
      break;
    }
  }

  return {
    latestCleanStat,
    comparisonBefore: fallbackBefore,
    comparisonAfter: latestStat,
  };
}

/**
 * Toplanan istatistikler `maxPoints` sınırını aştığında temiz (bulutsuz) geçişlere
 * öncelik vererek en fazla `maxPoints` geçiş seçer; en güncel geçiş bulutluysa bile
 * kullanıcının son uydu tarihindeki bulutu görebilmesi için ilk slotu korur.
 */
function selectBestStatsUpToLimit(
  collected: NdviParcelStats[],
  maxPoints: number,
): NdviParcelStats[] {
  if (collected.length <= maxPoints) {
    return [...collected].sort((a, b) => a.date.localeCompare(b.date));
  }

  const desc = [...collected].sort((a, b) => b.date.localeCompare(a.date));
  const selected: NdviParcelStats[] = [];
  const usedIds = new Set<string>();

  const pushUnique = (st: NdviParcelStats) => {
    if (selected.length >= maxPoints || usedIds.has(st.itemId)) return;
    selected.push(st);
    usedIds.add(st.itemId);
  };

  // En yeni geçiş bulutluysa ve en az 2 slot varsa, son durumu şeffaf göstermek için onu koru
  const newest = desc[0];
  if (newest && newest.isCloudContaminated && maxPoints >= 2) {
    pushUnique(newest);
  }

  // Önce en güncel temiz (bulutsuz) geçişleri doldur
  for (const st of desc) {
    if (!st.isCloudContaminated) {
      pushUnique(st);
    }
  }

  // Hâlâ boş slot kaldıysa diğer geçişlerle tamamla
  for (const st of desc) {
    pushUnique(st);
  }

  return selected.sort((a, b) => a.date.localeCompare(b.date));
}

/**
 * `NDMI` seçiliyken seyrek bitki örtüsünde (NDVI < 0,30) toprak nemi yanılgısını
 * yakalamak için aynı uydu sahnesinin NDVI ortalamasını önbellekten okur;
 * yalnızca birincil (son/temiz) sahne önbellekte yoksa tekil hafif NDVI sorgusu yapar.
 */
async function attachPairedNdviForNdmiStats(
  fieldId: string,
  geometry: Geometry,
  stats: NdviParcelStats[],
  primaryStat: NdviParcelStats | null,
  scenesById: Map<string, NdviSceneItem>,
  options: {
    areaDekar?: number;
    edgeGuard: boolean;
    targetDb: TarlaMetriDatabase;
    fetchImpl?: typeof fetch;
    signal?: AbortSignal;
    timeoutMs?: number;
  },
): Promise<void> {
  if (stats.length === 0) return;

  const ndviPrefix = getStatCachePrefix(fieldId, 'ndvi');
  const nowMs = Date.now();

  for (const st of stats) {
    if (st.pairedNdviMean !== undefined) continue;
    const cached = await options.targetDb.weather_cache.get(
      `${ndviPrefix}${st.itemId}`,
    );
    const cachedNdvi = cached?.payload as NdviParcelStats | undefined;
    if (cached && cachedNdvi && typeof cachedNdvi.mean === 'number') {
      const ageMs = nowMs - new Date(cached.fetchedAt).getTime();
      if (Number.isFinite(ageMs) && ageMs >= 0 && ageMs < STAT_CACHE_TTL_MS) {
        st.pairedNdviMean = cachedNdvi.mean;
      }
    }
  }

  if (
    primaryStat &&
    primaryStat.pairedNdviMean === undefined &&
    !options.signal?.aborted
  ) {
    const targetScene: NdviSceneItem = scenesById.get(primaryStat.itemId) ?? {
      id: primaryStat.itemId,
      date: primaryStat.date,
      datetime: `${primaryStat.date}T09:00:00Z`,
      cloudCoverPercent: primaryStat.cloudCoverPercent,
    };
    try {
      const ndviStat = await fetchParcelIndexStats(
        fieldId,
        targetScene,
        geometry,
        {
          indexId: 'ndvi',
          areaDekar: options.areaDekar,
          edgeGuard: options.edgeGuard,
          includeCloudCheck: false,
          forceRefresh: false,
          targetDb: options.targetDb,
          fetchImpl: options.fetchImpl,
          signal: options.signal,
          timeoutMs: options.timeoutMs,
        },
      );
      if (ndviStat) {
        primaryStat.pairedNdviMean = ndviStat.mean;
      }
    } catch (err) {
      if (options.signal?.aborted) throw err;
      // Çapraz NDVI isteği geçici hata verirse ana NDMI sonucunu bozma
    }
  }
}

/**
 * Bir tarlanın son Sentinel-2 geçişleri boyunca seçilen indeks (NDVI, NDMI, NDRE)
 * zaman serisini, parsel SCL bulut maskesini, en güncel temiz geçişi ve
 * temiz geçişler arası karşılaştırmasını hesaplar.
 */
export async function fetchFieldSatelliteSeries(
  field: Pick<Field, 'id' | 'geometry'> & { calculatedAreaDekar?: number },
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

  const { scenes: candidateScenes, fromCache } = await searchSentinel2Scenes(
    bbox,
    {
      daysBack: options?.daysBack ?? 180,
      allowCandidatePool: includeCloudCheck,
      maxScenes: includeCloudCheck
        ? Math.min(MAX_STAC_CANDIDATE_SCENES, Math.max(maxPoints + 6, MAX_NDVI_SATELLITE_PASSES))
        : MAX_NDVI_SATELLITE_PASSES,
      forceRefresh: options?.forceRefresh,
      targetDb,
      fetchImpl: options?.fetchImpl,
      signal: options?.signal,
      today: options?.today,
      timeoutMs: options?.timeoutMs,
    },
  );

  const collected: NdviParcelStats[] = [];
  const CONCURRENCY = 3;

  const fetchBatch = async (batch: NdviSceneItem[]) => {
    const settled = await Promise.allSettled(
      batch.map((sc) =>
        fetchParcelIndexStats(field.id, sc, field.geometry, {
          indexId,
          areaDekar: field.calculatedAreaDekar,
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
  };

  // 1) İlk maxPoints adayı çek
  const initialTargets = candidateScenes.slice(0, maxPoints);
  for (let i = 0; i < initialTargets.length; i += CONCURRENCY) {
    if (options?.signal?.aborted) break;
    await fetchBatch(initialTargets.slice(i, i + CONCURRENCY));
  }

  // 2) Parsel SCL kontrolü açıksa ve bulutlu geçişler yüzünden temiz geçiş sayısı
  //    hedefin altındaysa ek aday sahnelerden temiz geçiş ara (kış aylarında kritik).
  if (includeCloudCheck && !options?.signal?.aborted) {
    const maxProbeCount = Math.min(candidateScenes.length, maxPoints + 6);
    let nextIdx = initialTargets.length;
    while (nextIdx < maxProbeCount && !options?.signal?.aborted) {
      const cleanCount = collected.filter((s) => !s.isCloudContaminated).length;
      if (cleanCount >= maxPoints) break;
      const needed = maxPoints - cleanCount;
      const step = Math.min(CONCURRENCY, needed, maxProbeCount - nextIdx);
      await fetchBatch(candidateScenes.slice(nextIdx, nextIdx + step));
      nextIdx += step;
    }
  }

  await pruneFieldNdviStatCache(
    field.id,
    targetDb,
    MAX_NDVI_SATELLITE_PASSES,
    indexId,
  );

  const statsSeries = selectBestStatsUpToLimit(collected, maxPoints);
  const latestStat =
    statsSeries.length > 0 ? statsSeries[statsSeries.length - 1] : null;
  const { latestCleanStat, comparisonBefore, comparisonAfter } =
    pickCleanComparisonPair(statsSeries);

  const scenesById = new Map(candidateScenes.map((s) => [s.id, s]));
  if (indexId === 'ndmi' && !options?.signal?.aborted) {
    await attachPairedNdviForNdmiStats(
      field.id,
      field.geometry,
      statsSeries,
      latestCleanStat ?? latestStat,
      scenesById,
      {
        areaDekar: field.calculatedAreaDekar,
        edgeGuard,
        targetDb,
        fetchImpl: options?.fetchImpl,
        signal: options?.signal,
        timeoutMs: options?.timeoutMs,
      },
    );
  }

  // Dönen `scenes` listesini (en fazla 10) öncelikle seçilen istatistiklere göre düzenle
  const selectedIds = new Set(statsSeries.map((s) => s.itemId));
  const selectedScenes = [
    ...candidateScenes.filter((s) => selectedIds.has(s.id)),
    ...candidateScenes.filter((s) => !selectedIds.has(s.id)),
  ].slice(0, MAX_NDVI_SATELLITE_PASSES);

  const latestHealth = latestStat
    ? classifySatelliteIndexHealth(indexId, latestStat.mean, latestStat.std)
    : null;
  const latestCleanHealth = latestCleanStat
    ? classifySatelliteIndexHealth(
        indexId,
        latestCleanStat.mean,
        latestCleanStat.std,
      )
    : null;
  const latestComparison =
    comparisonBefore && comparisonAfter
      ? compareSatelliteStats(comparisonBefore, comparisonAfter, indexId)
      : null;

  return {
    fieldId: field.id,
    indexId,
    scenes: selectedScenes,
    statsSeries,
    latestStat,
    latestCleanStat,
    latestHealth,
    latestCleanHealth,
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
        allowCandidatePool: includeCloudCheck,
        maxScenes: includeCloudCheck ? 12 : MAX_NDVI_SATELLITE_PASSES,
        forceRefresh: options?.forceRefresh,
        targetDb,
        fetchImpl: options?.fetchImpl,
        signal: options?.signal,
        today: options?.today,
        timeoutMs: options?.timeoutMs,
      });

      const fetchedStats: NdviParcelStats[] = [];
      // Temiz kıyaslama çifti bulabilmek için en fazla 4 adaya kadar tara
      // (ilk 2 geçiş temizse hemen durur — ekstra istek yapmaz).
      const maxScanCandidates = Math.min(scenes.length, includeCloudCheck ? 4 : 2);
      for (let i = 0; i < maxScanCandidates; i += 1) {
        if (options?.signal?.aborted) break;
        const st = await fetchParcelIndexStats(
          field.id,
          scenes[i],
          field.geometry,
          {
            indexId,
            areaDekar: field.calculatedAreaDekar,
            edgeGuard,
            includeCloudCheck,
            forceRefresh: options?.forceRefresh,
            targetDb,
            fetchImpl: options?.fetchImpl,
            signal: options?.signal,
            timeoutMs: options?.timeoutMs,
          },
        );
        if (st) fetchedStats.push(st);
        const cleanCount = fetchedStats.filter(
          (item) => !item.isCloudContaminated,
        ).length;
        if (cleanCount >= 2) break;
      }

      const chronological = fetchedStats.sort((a, b) =>
        a.date.localeCompare(b.date),
      );
      const latestStat =
        chronological.length > 0 ? chronological[chronological.length - 1] : null;
      const { latestCleanStat, comparisonBefore, comparisonAfter } =
        pickCleanComparisonPair(chronological);

      if (indexId === 'ndmi' && !options?.signal?.aborted) {
        await attachPairedNdviForNdmiStats(
          field.id,
          field.geometry,
          chronological,
          latestCleanStat ?? latestStat,
          new Map(scenes.map((s) => [s.id, s])),
          {
            areaDekar: field.calculatedAreaDekar,
            edgeGuard,
            targetDb,
            fetchImpl: options?.fetchImpl,
            signal: options?.signal,
            timeoutMs: options?.timeoutMs,
          },
        );
      }

      const latestHealth = latestStat
        ? classifySatelliteIndexHealth(indexId, latestStat.mean, latestStat.std)
        : null;
      const latestCleanHealth = latestCleanStat
        ? classifySatelliteIndexHealth(
            indexId,
            latestCleanStat.mean,
            latestCleanStat.std,
          )
        : null;
      const comparison =
        comparisonBefore && comparisonAfter
          ? compareSatelliteStats(comparisonBefore, comparisonAfter, indexId)
          : null;

      return {
        fieldId: field.id,
        fieldName: field.customName,
        cropName: field.currentCrop,
        areaDekar: field.calculatedAreaDekar,
        indexId,
        latestStat,
        latestCleanStat,
        previousStat: comparisonBefore,
        latestHealth,
        latestCleanHealth,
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
        latestCleanStat: null,
        previousStat: null,
        latestHealth: null,
        latestCleanHealth: null,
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

  // Sıralama: 1) Ani düşüş alarmları (en sert düşüş en üstte), 2) Zayıftan güçlüye (temiz skor bazlı), 3) Verisizler
  rows.sort((a, b) => {
    if (a.isDropAlert !== b.isDropAlert) return a.isDropAlert ? -1 : 1;
    if (a.isDropAlert && b.isDropAlert) {
      const da = a.comparison?.meanDelta ?? 0;
      const dbDelta = b.comparison?.meanDelta ?? 0;
      if (da !== dbDelta) return da - dbDelta;
    }
    const statA = a.latestCleanStat ?? a.latestStat;
    const statB = b.latestCleanStat ?? b.latestStat;
    if (statA && !statB) return -1;
    if (!statA && statB) return 1;
    if (statA && statB && statA.mean !== statB.mean) {
      return statA.mean - statB.mean;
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
