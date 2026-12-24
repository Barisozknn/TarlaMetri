import { db, type TarlaMetriDatabase } from '../db/database';
import { isValidIsoDateString } from '../utils/cloudSchemaLimits';
import type { DailyClimatePoint } from '../utils/gddCalculator';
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
  avgTempC?: number | null;
  et0Mm?: number | null;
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
  /** Faz 1: Günlük yağış + sıcaklık (min/maks) + ET₀ ham iklim serisi (GDD hesabı için) */
  dailyPoints?: DailyClimatePoint[];
  /** Son >= 1 mm yağıştan bu yana geçen kurak gün sayısı */
  dryDaysSinceLastRain?: number | null;
  /** Minimum sıcaklığın 0°C ve altına düştüğü don günleri */
  frostDaysCount?: number;
  /** Maksimum sıcaklığın 35°C ve üzerine çıktığı sıcak stresi günleri */
  heatStressDaysCount?: number;
  /** Sezon toplam referans evapotranspirasyon (ET₀, mm) */
  totalEt0Mm?: number | null;
  /** Sezon su dengesi (Toplam Yağış − Toplam ET₀, mm) */
  waterBalanceMm?: number | null;
  /** Sezon ortalaması / en düşük / en yüksek gözlenen sıcaklıklar */
  avgTempC?: number | null;
  minObservedTempC?: number | null;
  maxObservedTempC?: number | null;
  fetchedAt: string;
}

export interface SeasonalRainfallFetchResult {
  summary: SeasonalRainfallSummary;
  fromCache: boolean;
  offlineFallback: boolean;
}

interface OpenMeteoDailyClimateResponse {
  daily?: {
    time?: string[];
    precipitation_sum?: (number | null)[];
    temperature_2m_max?: (number | null)[];
    temperature_2m_min?: (number | null)[];
    et0_fao_evapotranspiration?: (number | null)[];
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

const SEASONAL_DAILY_FIELDS =
  'precipitation_sum,temperature_2m_max,temperature_2m_min,et0_fao_evapotranspiration';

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
    daily: SEASONAL_DAILY_FIELDS,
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
    daily: SEASONAL_DAILY_FIELDS,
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

function collectDailyClimateIntoMap(
  raw: OpenMeteoDailyClimateResponse,
  target: Map<string, DailyClimatePoint>,
): void {
  const times = raw.daily?.time;
  if (!Array.isArray(times)) return;
  const sums = raw.daily?.precipitation_sum;
  const tMaxArr = raw.daily?.temperature_2m_max;
  const tMinArr = raw.daily?.temperature_2m_min;
  const et0Arr = raw.daily?.et0_fao_evapotranspiration;

  for (let i = 0; i < times.length; i++) {
    const rawDate = times[i];
    if (typeof rawDate !== 'string' || rawDate.length < 10) continue;
    const dateKey = rawDate.slice(0, 10);
    const precip = finiteOrNull(sums?.[i]);
    const tMax = finiteOrNull(tMaxArr?.[i]);
    const tMin = finiteOrNull(tMinArr?.[i]);
    const et0 = finiteOrNull(et0Arr?.[i]);

    // Hiçbir geçerli sayısal alan yoksa günü atla
    if (precip === null && tMax === null && tMin === null && et0 === null) continue;

    const prev = target.get(dateKey);
    target.set(dateKey, {
      date: dateKey,
      precipitationMm: precip !== null ? Math.max(0, precip) : (prev?.precipitationMm ?? 0),
      tempMaxC: tMax !== null ? tMax : prev?.tempMaxC,
      tempMinC: tMin !== null ? tMin : prev?.tempMinC,
      et0Mm: et0 !== null ? Math.max(0, et0) : prev?.et0Mm,
    });
  }
}

/**
 * Günlük iklim haritasından (yağış + min/maks sıcaklık + ET₀) kapsamlı sezonluk
 * yağış, kuraklık serisi, don günleri, su dengesi ve aylık kırılım özetini hesaplar.
 */
export function summarizeDailyClimate(
  fieldId: string,
  startDate: string,
  endDate: string,
  dailyClimateByDate: Map<string, DailyClimatePoint>,
  fetchedAt: string = new Date().toISOString(),
): SeasonalRainfallSummary {
  const cleanStart = startDate.slice(0, 10);
  const cleanEnd = endDate.slice(0, 10);
  const last30Start = addDaysIso(cleanEnd, -29);

  let totalMm = 0;
  let rainyDaysCount = 0;
  let last30DaysMm = 0;
  let daysTracked = 0;
  let frostDaysCount = 0;
  let heatStressDaysCount = 0;
  let totalEt0 = 0;
  let et0DaysCount = 0;
  let tempSum = 0;
  let tempDaysCount = 0;
  let minObservedTempC: number | null = null;
  let maxObservedTempC: number | null = null;
  let lastRainyDate: string | null = null;

  const monthMap = new Map<
    string,
    {
      mm: number;
      rainyDays: number;
      tempSum: number;
      tempDays: number;
      et0: number;
      et0Days: number;
    }
  >();

  const sortedPoints = Array.from(dailyClimateByDate.values())
    .filter((pt) => pt.date >= cleanStart && pt.date <= cleanEnd)
    .sort((a, b) => a.date.localeCompare(b.date));

  for (const pt of sortedPoints) {
    const mm =
      Number.isFinite(pt.precipitationMm) && pt.precipitationMm > 0
        ? pt.precipitationMm
        : 0;

    daysTracked += 1;
    totalMm += mm;
    const isRainy = mm >= 1;
    if (isRainy) {
      rainyDaysCount += 1;
      lastRainyDate = pt.date;
    }
    if (pt.date >= last30Start) last30DaysMm += mm;

    const hasTemp =
      typeof pt.tempMaxC === 'number' &&
      Number.isFinite(pt.tempMaxC) &&
      typeof pt.tempMinC === 'number' &&
      Number.isFinite(pt.tempMinC);

    if (hasTemp) {
      const tMin = pt.tempMinC!;
      const tMax = pt.tempMaxC!;
      if (tMin <= 0) frostDaysCount += 1;
      if (tMax >= 35) heatStressDaysCount += 1;
      tempSum += (tMin + tMax) / 2;
      tempDaysCount += 1;
      minObservedTempC =
        minObservedTempC === null ? tMin : Math.min(minObservedTempC, tMin);
      maxObservedTempC =
        maxObservedTempC === null ? tMax : Math.max(maxObservedTempC, tMax);
    }

    const hasEt0 = typeof pt.et0Mm === 'number' && Number.isFinite(pt.et0Mm);
    if (hasEt0) {
      totalEt0 += Math.max(0, pt.et0Mm!);
      et0DaysCount += 1;
    }

    const monthKey = pt.date.slice(0, 7);
    const prev = monthMap.get(monthKey) ?? {
      mm: 0,
      rainyDays: 0,
      tempSum: 0,
      tempDays: 0,
      et0: 0,
      et0Days: 0,
    };
    prev.mm += mm;
    if (isRainy) prev.rainyDays += 1;
    if (hasTemp) {
      prev.tempSum += (pt.tempMinC! + pt.tempMaxC!) / 2;
      prev.tempDays += 1;
    }
    if (hasEt0) {
      prev.et0 += Math.max(0, pt.et0Mm!);
      prev.et0Days += 1;
    }
    monthMap.set(monthKey, prev);
  }

  // Son >= 1 mm yağıştan dönem sonuna kadar geçen kurak gün sayısı
  let dryDaysSinceLastRain: number | null = null;
  if (sortedPoints.length > 0) {
    if (lastRainyDate) {
      const endMs = new Date(`${cleanEnd}T00:00:00Z`).getTime();
      const lastRainMs = new Date(`${lastRainyDate}T00:00:00Z`).getTime();
      if (Number.isFinite(endMs) && Number.isFinite(lastRainMs)) {
        dryDaysSinceLastRain = Math.max(
          0,
          Math.round((endMs - lastRainMs) / (24 * 60 * 60 * 1000)),
        );
      }
    } else {
      dryDaysSinceLastRain = daysTracked;
    }
  }

  const totalPrecipitationMm = round1(totalMm);
  const totalEt0Mm = et0DaysCount > 0 ? round1(totalEt0) : null;
  const waterBalanceMm =
    totalEt0Mm !== null ? round1(totalPrecipitationMm - totalEt0Mm) : null;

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
        avgTempC: val.tempDays > 0 ? round1(val.tempSum / val.tempDays) : null,
        et0Mm: val.et0Days > 0 ? round1(val.et0) : null,
      };
    });

  return {
    fieldId,
    startDate: cleanStart,
    endDate: cleanEnd,
    totalPrecipitationMm,
    rainyDaysCount,
    last30DaysMm: round1(last30DaysMm),
    daysTracked,
    monthlyBreakdown,
    dailyPoints: sortedPoints,
    dryDaysSinceLastRain,
    frostDaysCount,
    heatStressDaysCount,
    totalEt0Mm,
    waterBalanceMm,
    avgTempC: tempDaysCount > 0 ? round1(tempSum / tempDaysCount) : null,
    minObservedTempC: minObservedTempC !== null ? round1(minObservedTempC) : null,
    maxObservedTempC: maxObservedTempC !== null ? round1(maxObservedTempC) : null,
    fetchedAt,
  };
}

/**
 * Open-Meteo Archive + Forecast (son 7 gün) API'lerini birleştirerek
 * tarlanın ekim tarihinden bugüne (veya hasat tarihine) aldığı toplam yağış,
 * sıcaklık serisi (GDD için), don günleri ve ET₀ verilerini hesaplar.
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
        dailyPoints: [],
        dryDaysSinceLastRain: null,
        frostDaysCount: 0,
        heatStressDaysCount: 0,
        totalEt0Mm: null,
        waterBalanceMm: null,
        avgTempC: null,
        minObservedTempC: null,
        maxObservedTempC: null,
        fetchedAt: new Date().toISOString(),
      },
      fromCache: false,
      offlineFallback: false,
    };
  }

  const cacheKey = `climate_v2:${fieldId}:${cleanStart}:${effectiveEnd}`;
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
    const dailyMap = new Map<string, DailyClimatePoint>();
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
      const raw = (await res.json()) as OpenMeteoDailyClimateResponse;
      collectDailyClimateIntoMap(raw, dailyMap);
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
      const raw = (await res.json()) as OpenMeteoDailyClimateResponse;
      collectDailyClimateIntoMap(raw, dailyMap);
    }

    const fetchedAt = new Date().toISOString();
    const summary = summarizeDailyClimate(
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
        ? `Sezonluk iklim verisi alınamadı (${err.message}).`
        : 'Sezonluk iklim verisi alınamadı.',
    );
  }
}
