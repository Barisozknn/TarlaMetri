import { db, type TarlaMetriDatabase } from '../db/database';
import { isValidIsoDateString } from '../utils/cloudSchemaLimits';
import type {
  DailyWeatherPoint,
  FieldWeatherForecast,
  HourlyWeatherPoint,
} from '../utils/sprayingAdvisor';

const CACHE_TTL_MS = 30 * 60 * 1000; // 30 dakika taze önbellek
export const WEATHER_FETCH_TIMEOUT_MS = 10_000; // 10 saniye ağ zaman aşımı

function finiteOrNull(value: unknown): number | null {
  return typeof value === 'number' && Number.isFinite(value) ? value : null;
}

function finiteOrDefault(value: unknown, fallback: number): number {
  return typeof value === 'number' && Number.isFinite(value) ? value : fallback;
}

function createAbortError(): Error {
  const err = new Error('İstek iptal edildi.');
  err.name = 'AbortError';
  return err;
}

async function fetchWeatherWithTimeout(
  fetchFn: typeof fetch,
  url: string,
  externalSignal?: AbortSignal,
  timeoutMs: number = WEATHER_FETCH_TIMEOUT_MS,
): Promise<Response> {
  if (externalSignal?.aborted) {
    throw createAbortError();
  }
  if (typeof AbortController === 'undefined' || timeoutMs <= 0) {
    return externalSignal ? fetchFn(url, { signal: externalSignal }) : fetchFn(url);
  }

  const controller = new AbortController();
  let timedOut = false;
  const onExternalAbort = () => controller.abort();

  if (externalSignal) {
    externalSignal.addEventListener('abort', onExternalAbort, { once: true });
  }

  const timer = setTimeout(() => {
    timedOut = true;
    controller.abort();
  }, timeoutMs);

  try {
    return await fetchFn(url, { signal: controller.signal });
  } catch (err) {
    if (externalSignal?.aborted) {
      throw createAbortError();
    }
    if (timedOut || (err instanceof Error && err.name === 'AbortError')) {
      throw new Error(
        `Open-Meteo isteği zaman aşımına uğradı (${Math.round(timeoutMs / 1000)} sn).`,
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

interface OpenMeteoRawResponse {
  latitude: number;
  longitude: number;
  hourly?: {
    time: string[];
    temperature_2m: (number | null)[];
    relative_humidity_2m: (number | null)[];
    precipitation_probability: (number | null)[];
    precipitation: (number | null)[];
    wind_speed_10m: (number | null)[];
    wind_direction_10m: (number | null)[];
    soil_temperature_0cm?: (number | null)[];
    weather_code: (number | null)[];
  };
  daily?: {
    time: string[];
    weather_code: (number | null)[];
    temperature_2m_max: (number | null)[];
    temperature_2m_min: (number | null)[];
    precipitation_sum: (number | null)[];
    precipitation_probability_max: (number | null)[];
    wind_speed_10m_max: (number | null)[];
  };
}

export interface WeatherFetchResult {
  forecast: FieldWeatherForecast;
  fromCache: boolean;
  offlineFallback: boolean;
}

export function buildOpenMeteoUrl(latitude: number, longitude: number): string {
  const params = new URLSearchParams({
    latitude: latitude.toFixed(5),
    longitude: longitude.toFixed(5),
    hourly:
      'temperature_2m,relative_humidity_2m,precipitation_probability,precipitation,wind_speed_10m,wind_direction_10m,soil_temperature_0cm,weather_code',
    daily:
      'weather_code,temperature_2m_max,temperature_2m_min,precipitation_sum,precipitation_probability_max,wind_speed_10m_max',
    timezone: 'auto',
    forecast_days: '7',
  });
  return `https://api.open-meteo.com/v1/forecast?${params.toString()}`;
}

export function parseOpenMeteoResponse(
  raw: OpenMeteoRawResponse,
  fieldId: string,
  fetchedAt: string = new Date().toISOString(),
): FieldWeatherForecast {
  const hourly: HourlyWeatherPoint[] = [];
  if (raw.hourly && Array.isArray(raw.hourly.time)) {
    const h = raw.hourly;
    for (let i = 0; i < h.time.length; i++) {
      const timeVal = h.time[i];
      const tempC = finiteOrNull(h.temperature_2m?.[i]);
      // Eksik/null sensör saatlerini 0°C olarak uydurma — güvenli biçimde atla
      if (typeof timeVal !== 'string' || !timeVal || tempC === null) {
        continue;
      }
      const soilTemp = finiteOrNull(h.soil_temperature_0cm?.[i]);
      hourly.push({
        time: timeVal,
        temperatureC: tempC,
        humidityPercent: finiteOrDefault(h.relative_humidity_2m?.[i], 50),
        windSpeedKmh: finiteOrDefault(h.wind_speed_10m?.[i], 0),
        windDirectionDeg: finiteOrDefault(h.wind_direction_10m?.[i], 0),
        precipitationMm: finiteOrDefault(h.precipitation?.[i], 0),
        precipitationProbability: finiteOrDefault(h.precipitation_probability?.[i], 0),
        soilTemperatureC: soilTemp !== null ? soilTemp : undefined,
        weatherCode: finiteOrDefault(h.weather_code?.[i], 0),
      });
    }
  }

  const daily: DailyWeatherPoint[] = [];
  if (raw.daily && Array.isArray(raw.daily.time)) {
    const d = raw.daily;
    for (let i = 0; i < d.time.length; i++) {
      const dateVal = d.time[i];
      const tempMax = finiteOrNull(d.temperature_2m_max?.[i]);
      const tempMin = finiteOrNull(d.temperature_2m_min?.[i]);
      // Null sıcaklık verisini 0°C sayıp sahte zirai don uyarısı üretme
      if (
        typeof dateVal !== 'string' ||
        !dateVal ||
        tempMax === null ||
        tempMin === null
      ) {
        continue;
      }
      daily.push({
        date: dateVal,
        weatherCode: finiteOrDefault(d.weather_code?.[i], 0),
        tempMaxC: tempMax,
        tempMinC: tempMin,
        precipitationSumMm: finiteOrDefault(d.precipitation_sum?.[i], 0),
        precipitationProbabilityMax: finiteOrDefault(
          d.precipitation_probability_max?.[i],
          0,
        ),
        windSpeedMaxKmh: finiteOrDefault(d.wind_speed_10m_max?.[i], 0),
      });
    }
  }

  return {
    fieldId,
    latitude: finiteOrDefault(raw.latitude, 0),
    longitude: finiteOrDefault(raw.longitude, 0),
    fetchedAt,
    hourly,
    daily,
  };
}

/**
 * Şimdiki saate en yakın saatlik indeks konumunu bulur.
 */
export function findCurrentHourIndex(
  hourly: HourlyWeatherPoint[],
  now: Date = new Date(),
): number {
  if (hourly.length === 0) return 0;
  const nowMs = now.getTime();
  let closestIdx = 0;
  let minDiff = Infinity;
  for (let i = 0; i < hourly.length; i++) {
    const t = new Date(hourly[i].time).getTime();
    if (Number.isNaN(t)) continue;
    const diff = Math.abs(t - nowMs);
    if (diff < minDiff) {
      minDiff = diff;
      closestIdx = i;
    }
  }
  return closestIdx;
}

/**
 * Open-Meteo ücretsiz API'den tarla koordinatına özel hava durumunu çeker,
 * IndexedDB'ye önbellekler; internet yoksa veya API hata verirse son önbelleği döndürür.
 */
export async function fetchFieldWeather(
  fieldId: string,
  latitude: number,
  longitude: number,
  options?: {
    forceRefresh?: boolean;
    targetDb?: TarlaMetriDatabase;
    fetchImpl?: typeof fetch;
    signal?: AbortSignal;
    timeoutMs?: number;
  },
): Promise<WeatherFetchResult> {
  const targetDb = options?.targetDb ?? db;
  const fetchFn = options?.fetchImpl ?? fetch;

  const cached = await targetDb.weather_cache.get(fieldId);
  const cachedForecast = cached?.payload as FieldWeatherForecast | undefined;

  if (!options?.forceRefresh && cached && cachedForecast) {
    const ageMs = Date.now() - new Date(cached.fetchedAt).getTime();
    if (Number.isFinite(ageMs) && ageMs >= 0 && ageMs < CACHE_TTL_MS) {
      return {
        forecast: cachedForecast,
        fromCache: true,
        offlineFallback: false,
      };
    }
  }

  try {
    const url = buildOpenMeteoUrl(latitude, longitude);
    const response = await fetchWeatherWithTimeout(
      fetchFn,
      url,
      options?.signal,
      options?.timeoutMs ?? WEATHER_FETCH_TIMEOUT_MS,
    );
    if (!response.ok) {
      throw new Error(`Open-Meteo HTTP ${response.status}`);
    }
    const raw = (await response.json()) as OpenMeteoRawResponse;
    const fetchedAt = new Date().toISOString();
    const forecast = parseOpenMeteoResponse(raw, fieldId, fetchedAt);

    await targetDb.weather_cache.put({
      fieldId,
      fetchedAt,
      payload: forecast,
    });

    return {
      forecast,
      fromCache: false,
      offlineFallback: false,
    };
  } catch (err) {
    if (options?.signal?.aborted) {
      throw err;
    }
    if (cachedForecast) {
      return {
        forecast: cachedForecast,
        fromCache: true,
        offlineFallback: true,
      };
    }
    throw new Error(
      err instanceof Error
        ? `Hava durumu alınamadı ve kayıtlı çevrimdışı önbellek yok (${err.message}).`
        : 'Hava durumu alınamadı ve kayıtlı çevrimdışı önbellek yok.',
    );
  }
}

export async function getCachedFieldWeather(
  fieldId: string,
  targetDb: TarlaMetriDatabase = db,
): Promise<FieldWeatherForecast | null> {
  const cached = await targetDb.weather_cache.get(fieldId);
  return (cached?.payload as FieldWeatherForecast | undefined) ?? null;
}

const RAINFALL_CACHE_TTL_MS = 6 * 60 * 60 * 1000; // 6 saat
const ARCHIVED_RAINFALL_CACHE_TTL_MS = 30 * 24 * 60 * 60 * 1000; // 30 gün

const TR_MONTHS_SHORT = [
  'Oca',
  'Şub',
  'Mar',
  'Nis',
  'May',
  'Haz',
  'Tem',
  'Ağu',
  'Eyl',
  'Eki',
  'Kas',
  'Ara',
];

export interface MonthlyRainfallRow {
  monthKey: string; // YYYY-MM
  label: string;
  precipitationMm: number;
  rainyDays: number;
}

export interface SeasonalRainfallSummary {
  fieldId: string;
  startDate: string;
  endDate: string;
  totalPrecipitationMm: number;
  rainyDaysCount: number;
  last30DaysMm: number;
  daysTracked: number;
  monthlyBreakdown: MonthlyRainfallRow[];
  fetchedAt: string;
}

export interface SeasonalRainfallFetchResult {
  summary: SeasonalRainfallSummary;
  fromCache: boolean;
  offlineFallback: boolean;
}

interface OpenMeteoDailyPrecipResponse {
  daily?: {
    time?: string[];
    precipitation_sum?: (number | null)[];
  };
}

function toIsoDate(d: Date): string {
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

function addDaysIso(isoDate: string, deltaDays: number): string {
  const [y, m, d] = isoDate.slice(0, 10).split('-').map(Number);
  if (!Number.isFinite(y) || !Number.isFinite(m) || !Number.isFinite(d)) {
    return toIsoDate(new Date());
  }
  const dt = new Date(y, m - 1, d);
  dt.setDate(dt.getDate() + deltaDays);
  return toIsoDate(dt);
}

function round1(n: number): number {
  return Math.round(n * 10) / 10;
}

export function buildOpenMeteoArchiveUrl(
  latitude: number,
  longitude: number,
  startDate: string,
  endDate: string,
): string {
  const params = new URLSearchParams({
    latitude: latitude.toFixed(5),
    longitude: longitude.toFixed(5),
    start_date: startDate.slice(0, 10),
    end_date: endDate.slice(0, 10),
    daily: 'precipitation_sum',
    timezone: 'auto',
  });
  return `https://archive-api.open-meteo.com/v1/archive?${params.toString()}`;
}

export function buildOpenMeteoRecentRainfallUrl(
  latitude: number,
  longitude: number,
  pastDays = 7,
): string {
  const params = new URLSearchParams({
    latitude: latitude.toFixed(5),
    longitude: longitude.toFixed(5),
    daily: 'precipitation_sum',
    past_days: String(pastDays),
    forecast_days: '1',
    timezone: 'auto',
  });
  return `https://api.open-meteo.com/v1/forecast?${params.toString()}`;
}

/**
 * Günlük yağış haritasından (YYYY-MM-DD -> mm) sezonluk toplam yağış,
 * yağışlı gün sayısı, son 30 gün yağışı ve aylık dağılımı hesaplar.
 */
export function summarizeDailyRainfall(
  fieldId: string,
  startDate: string,
  endDate: string,
  dailyMmByDate: Map<string, number>,
  fetchedAt: string = new Date().toISOString(),
): SeasonalRainfallSummary {
  const cleanStart = startDate.slice(0, 10);
  const cleanEnd = endDate.slice(0, 10);
  const last30Start = addDaysIso(cleanEnd, -29);

  let totalMm = 0;
  let rainyDaysCount = 0;
  let last30DaysMm = 0;
  let daysTracked = 0;

  const monthMap = new Map<string, { mm: number; rainyDays: number }>();

  const sortedDates = Array.from(dailyMmByDate.keys())
    .filter((d) => d >= cleanStart && d <= cleanEnd)
    .sort((a, b) => a.localeCompare(b));

  for (const dateKey of sortedDates) {
    const rawMm = dailyMmByDate.get(dateKey) ?? 0;
    const mm = Number.isFinite(rawMm) && rawMm > 0 ? rawMm : 0;

    daysTracked += 1;
    totalMm += mm;
    const isRainy = mm >= 1;
    if (isRainy) rainyDaysCount += 1;
    if (dateKey >= last30Start) last30DaysMm += mm;

    const monthKey = dateKey.slice(0, 7);
    const prev = monthMap.get(monthKey) ?? { mm: 0, rainyDays: 0 };
    prev.mm += mm;
    if (isRainy) prev.rainyDays += 1;
    monthMap.set(monthKey, prev);
  }

  const monthlyBreakdown: MonthlyRainfallRow[] = Array.from(monthMap.entries())
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([monthKey, val]) => {
      const [yearStr, monthStr] = monthKey.split('-');
      const monthIdx = Math.max(0, Math.min(11, Number(monthStr) - 1));
      const shortYear = yearStr ? yearStr.slice(-2) : '';
      return {
        monthKey,
        label: `${TR_MONTHS_SHORT[monthIdx]} ${shortYear}`.trim(),
        precipitationMm: round1(val.mm),
        rainyDays: val.rainyDays,
      };
    });

  return {
    fieldId,
    startDate: cleanStart,
    endDate: cleanEnd,
    totalPrecipitationMm: round1(totalMm),
    rainyDaysCount,
    last30DaysMm: round1(last30DaysMm),
    daysTracked,
    monthlyBreakdown,
    fetchedAt,
  };
}

function collectDailyPrecipIntoMap(
  raw: OpenMeteoDailyPrecipResponse,
  target: Map<string, number>,
): void {
  const times = raw.daily?.time;
  const sums = raw.daily?.precipitation_sum;
  if (!Array.isArray(times) || !Array.isArray(sums)) return;
  for (let i = 0; i < times.length; i++) {
    const val = sums[i];
    if (typeof val === 'number' && Number.isFinite(val)) {
      target.set(times[i].slice(0, 10), val);
    }
  }
}

/**
 * Open-Meteo Archive + Forecast (son 7 gün) API'lerini birleştirerek
 * tarlanın ekim tarihinden bugüne (veya hasat tarihine) aldığı toplam yağışı hesaplar.
 */
export async function fetchSeasonalRainfall(
  fieldId: string,
  latitude: number,
  longitude: number,
  startDate: string,
  endDate?: string,
  options?: {
    forceRefresh?: boolean;
    targetDb?: TarlaMetriDatabase;
    fetchImpl?: typeof fetch;
    today?: Date;
    signal?: AbortSignal;
    timeoutMs?: number;
  },
): Promise<SeasonalRainfallFetchResult> {
  const targetDb = options?.targetDb ?? db;
  const fetchFn = options?.fetchImpl ?? fetch;
  const todayIso = toIsoDate(options?.today ?? new Date());

  const cleanStart = typeof startDate === 'string' ? startDate.trim().slice(0, 10) : '';
  if (!isValidIsoDateString(cleanStart)) {
    throw new Error('Geçersiz ekim tarihi nedeniyle sezonluk yağış hesaplanamadı.');
  }

  const rawEnd = typeof endDate === 'string' ? endDate.trim().slice(0, 10) : '';
  const requestedEnd = rawEnd && isValidIsoDateString(rawEnd) ? rawEnd : todayIso;
  const effectiveEnd = requestedEnd > todayIso ? todayIso : requestedEnd;

  // Gelecek tarihli ekim kaydı için boş özet döndür
  if (cleanStart > effectiveEnd) {
    return {
      summary: {
        fieldId,
        startDate: cleanStart,
        endDate: effectiveEnd,
        totalPrecipitationMm: 0,
        rainyDaysCount: 0,
        last30DaysMm: 0,
        daysTracked: 0,
        monthlyBreakdown: [],
        fetchedAt: new Date().toISOString(),
      },
      fromCache: false,
      offlineFallback: false,
    };
  }

  const cacheKey = `rain:${fieldId}:${cleanStart}:${effectiveEnd}`;
  const isHistoricalArchiveOnly = effectiveEnd < addDaysIso(todayIso, -7);
  const ttlMs = isHistoricalArchiveOnly
    ? ARCHIVED_RAINFALL_CACHE_TTL_MS
    : RAINFALL_CACHE_TTL_MS;

  const cached = await targetDb.weather_cache.get(cacheKey);
  const cachedSummary = cached?.payload as SeasonalRainfallSummary | undefined;

  if (!options?.forceRefresh && cached && cachedSummary) {
    const ageMs = Date.now() - new Date(cached.fetchedAt).getTime();
    if (Number.isFinite(ageMs) && ageMs >= 0 && ageMs < ttlMs) {
      return {
        summary: cachedSummary,
        fromCache: true,
        offlineFallback: false,
      };
    }
  }

  try {
    const dailyMap = new Map<string, number>();
    const archiveCutoff = addDaysIso(todayIso, -5);
    const archiveEnd = effectiveEnd < archiveCutoff ? effectiveEnd : archiveCutoff;
    const timeoutMs = options?.timeoutMs ?? WEATHER_FETCH_TIMEOUT_MS;

    if (cleanStart <= archiveEnd) {
      const archiveUrl = buildOpenMeteoArchiveUrl(
        latitude,
        longitude,
        cleanStart,
        archiveEnd,
      );
      const res = await fetchWeatherWithTimeout(
        fetchFn,
        archiveUrl,
        options?.signal,
        timeoutMs,
      );
      if (!res.ok) {
        throw new Error(`Open-Meteo Archive HTTP ${res.status}`);
      }
      const raw = (await res.json()) as OpenMeteoDailyPrecipResponse;
      collectDailyPrecipIntoMap(raw, dailyMap);
    }

    if (effectiveEnd > archiveCutoff) {
      const recentUrl = buildOpenMeteoRecentRainfallUrl(latitude, longitude, 7);
      const res = await fetchWeatherWithTimeout(
        fetchFn,
        recentUrl,
        options?.signal,
        timeoutMs,
      );
      if (!res.ok) {
        throw new Error(`Open-Meteo Recent HTTP ${res.status}`);
      }
      const raw = (await res.json()) as OpenMeteoDailyPrecipResponse;
      collectDailyPrecipIntoMap(raw, dailyMap);
    }

    const fetchedAt = new Date().toISOString();
    const summary = summarizeDailyRainfall(
      fieldId,
      cleanStart,
      effectiveEnd,
      dailyMap,
      fetchedAt,
    );

    await targetDb.weather_cache.put({
      fieldId: cacheKey,
      fetchedAt,
      payload: summary,
    });

    return {
      summary,
      fromCache: false,
      offlineFallback: false,
    };
  } catch (err) {
    if (options?.signal?.aborted) {
      throw err;
    }
    if (cachedSummary) {
      return {
        summary: cachedSummary,
        fromCache: true,
        offlineFallback: true,
      };
    }
    throw new Error(
      err instanceof Error
        ? `Sezonluk yağış verisi alınamadı (${err.message}).`
        : 'Sezonluk yağış verisi alınamadı.',
    );
  }
}
