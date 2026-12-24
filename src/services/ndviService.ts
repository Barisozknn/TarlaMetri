import { db, type TarlaMetriDatabase } from '../db/database';
import type { Field } from '../types';
import type { Geometry } from '../types/geojson';
import { calculateBbox } from '../utils/geoCalculations';

const STAC_SEARCH_URL =
  'https://planetarycomputer.microsoft.com/api/stac/v1/search';
const TITILER_BASE_URL =
  'https://planetarycomputer.microsoft.com/api/data/v1/item';

const NDVI_EXPRESSION = '(B08-B04)/(B08+B04)';
const SCENES_CACHE_TTL_MS = 12 * 60 * 60 * 1000; // 12 saat
const STAT_CACHE_TTL_MS = 30 * 24 * 60 * 60 * 1000; // 30 gün (arşiv uydu sahnesi değişmez)
export const NDVI_FETCH_TIMEOUT_MS = 15_000;

export interface NdviSceneItem {
  id: string;
  date: string; // YYYY-MM-DD
  datetime: string;
  cloudCoverPercent: number;
  platform?: string;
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

export interface FieldNdviTimeSeriesResult {
  fieldId: string;
  scenes: NdviSceneItem[];
  statsSeries: NdviParcelStats[]; // Kronolojik (eskiden yeniye)
  latestStat: NdviParcelStats | null;
  latestHealth: NdviHealthClassification | null;
  fromCache: boolean;
  fetchedAt: string;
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
 * Sentinel-2 L2A sahnesi için MapLibre GL raster karo (tile) URL şablonunu üretir.
 * Şeffaf PNG (.png) ve `asset_as_band=true` ile Microsoft Planetary Computer TiTiler kullanır.
 */
export function buildNdviTileUrlTemplate(itemId: string): string {
  const encodedItem = encodeURIComponent(itemId);
  const encodedExpr = encodeURIComponent(NDVI_EXPRESSION);
  return `${TITILER_BASE_URL}/tiles/WebMercatorQuad/{z}/{x}/{y}@1x.png?collection=sentinel-2-l2a&item=${encodedItem}&expression=${encodedExpr}&asset_as_band=true&rescale=0,0.85&colormap_name=rdylgn`;
}

/**
 * Ortalama NDVI ve parsel içi standart sapmaya göre çiftçi dostu sağlık yorumu üretir.
 */
export function classifyNdviHealth(
  mean: number,
  std?: number,
): NdviHealthClassification {
  let base: NdviHealthClassification;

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

function normalizeBbox(bbox: [number, number, number, number]): [number, number, number, number] {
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

/**
 * Verilen coğrafi kapsama alanı (bbox) için Microsoft Planetary Computer STAC API'den
 * son dönemdeki en bulutsuz Sentinel-2 L2A uydu sahnelerini getirir.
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
  const maxScenes = options?.maxScenes ?? 10;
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
      const dt = typeof f.properties?.datetime === 'string' ? f.properties.datetime : '';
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

    const scenes = Array.from(bestByDate.values())
      .sort((a, b) => b.date.localeCompare(a.date))
      .slice(0, maxScenes);

    await targetDb.weather_cache.put({
      fieldId: cacheKey,
      fetchedAt: new Date().toISOString(),
      payload: scenes,
    });

    return { scenes, fromCache: false };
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
}

interface RawTiTilerStatResponse {
  properties?: {
    statistics?: Record<string, RawTiTilerStatBucket>;
  };
}

/**
 * Seçili tarla poligonu için belirli bir Sentinel-2 L2A sahnesinin
 * parsel içi sayısal NDVI istatistiklerini (ort, min, maks, std, medyan) çeker.
 */
export async function fetchParcelNdviStats(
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
): Promise<NdviParcelStats | null> {
  const targetDb = options?.targetDb ?? db;
  const fetchFn = options?.fetchImpl ?? fetch;
  const cacheKey = `ndvi_stat:${fieldId}:${scene.id}`;

  const cached = await targetDb.weather_cache.get(cacheKey);
  const cachedStat = cached?.payload as NdviParcelStats | undefined;

  if (!options?.forceRefresh && cached && cachedStat) {
    const ageMs = Date.now() - new Date(cached.fetchedAt).getTime();
    if (Number.isFinite(ageMs) && ageMs >= 0 && ageMs < STAT_CACHE_TTL_MS) {
      return cachedStat;
    }
  }

  const url = `${TITILER_BASE_URL}/statistics?collection=sentinel-2-l2a&item=${encodeURIComponent(scene.id)}&expression=${encodeURIComponent(NDVI_EXPRESSION)}&asset_as_band=true`;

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

  if (!res.ok) {
    throw new Error(`NDVI istatistik HTTP ${res.status}`);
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

  const stat: NdviParcelStats = {
    itemId: scene.id,
    date: scene.date,
    cloudCoverPercent: scene.cloudCoverPercent,
    mean: round3(Math.max(-1, Math.min(1, mean))),
    min: round3(Math.max(-1, Math.min(1, min))),
    max: round3(Math.max(-1, Math.min(1, max))),
    std: round3(Math.max(0, finiteOrNull(bucket?.std) ?? 0)),
    median: round3(Math.max(-1, Math.min(1, finiteOrNull(bucket?.median) ?? mean))),
    pixelCount: Math.round(count),
  };

  await targetDb.weather_cache.put({
    fieldId: cacheKey,
    fetchedAt: new Date().toISOString(),
    payload: stat,
  });

  return stat;
}

/**
 * Bir tarlanın son bulutsuz Sentinel-2 geçişleri boyunca parsel içi NDVI
 * zaman serisini (en fazla 6 tarih, eşzamanlılık = 3) hesaplar.
 */
export async function fetchFieldNdviTimeSeries(
  field: Pick<Field, 'id' | 'geometry'>,
  options?: {
    maxPoints?: number;
    daysBack?: number;
    forceRefresh?: boolean;
    targetDb?: TarlaMetriDatabase;
    fetchImpl?: typeof fetch;
    signal?: AbortSignal;
    today?: Date;
    timeoutMs?: number;
  },
): Promise<FieldNdviTimeSeriesResult> {
  const maxPoints = options?.maxPoints ?? 6;
  const bbox = calculateBbox(field.geometry);

  const { scenes, fromCache } = await searchSentinel2Scenes(bbox, {
    daysBack: options?.daysBack ?? 180,
    maxScenes: Math.max(maxPoints, 8),
    forceRefresh: options?.forceRefresh,
    targetDb: options?.targetDb,
    fetchImpl: options?.fetchImpl,
    signal: options?.signal,
    today: options?.today,
    timeoutMs: options?.timeoutMs,
  });

  // Zaman aralığına dengeli yayılan en fazla `maxPoints` sahne seç (en yenisi daima dahil)
  const targetScenes = scenes.slice(0, maxPoints);
  const collected: NdviParcelStats[] = [];

  // En fazla 3 eşzamanlı istatistik isteği
  const CONCURRENCY = 3;
  for (let i = 0; i < targetScenes.length; i += CONCURRENCY) {
    if (options?.signal?.aborted) break;
    const batch = targetScenes.slice(i, i + CONCURRENCY);
    const settled = await Promise.allSettled(
      batch.map((sc) =>
        fetchParcelNdviStats(field.id, sc, field.geometry, {
          forceRefresh: options?.forceRefresh,
          targetDb: options?.targetDb,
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

  const statsSeries = collected.sort((a, b) => a.date.localeCompare(b.date));
  const latestStat =
    statsSeries.length > 0 ? statsSeries[statsSeries.length - 1] : null;
  const latestHealth = latestStat
    ? classifyNdviHealth(latestStat.mean, latestStat.std)
    : null;

  return {
    fieldId: field.id,
    scenes,
    statsSeries,
    latestStat,
    latestHealth,
    fromCache,
    fetchedAt: new Date().toISOString(),
  };
}
