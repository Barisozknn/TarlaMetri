import { db, type TarlaMetriDatabase } from '../db/database';
import type {
  DailyWeatherPoint,
  FieldWeatherForecast,
  HourlyWeatherPoint,
} from '../utils/sprayingAdvisor';

const CACHE_TTL_MS = 30 * 60 * 1000; // 30 dakika taze önbellek

interface OpenMeteoRawResponse {
  latitude: number;
  longitude: number;
  hourly?: {
    time: string[];
    temperature_2m: number[];
    relative_humidity_2m: number[];
    precipitation_probability: number[];
    precipitation: number[];
    wind_speed_10m: number[];
    wind_direction_10m: number[];
    soil_temperature_0cm?: number[];
    weather_code: number[];
  };
  daily?: {
    time: string[];
    weather_code: number[];
    temperature_2m_max: number[];
    temperature_2m_min: number[];
    precipitation_sum: number[];
    precipitation_probability_max: number[];
    wind_speed_10m_max: number[];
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
      hourly.push({
        time: h.time[i],
        temperatureC: h.temperature_2m?.[i] ?? 0,
        humidityPercent: h.relative_humidity_2m?.[i] ?? 0,
        windSpeedKmh: h.wind_speed_10m?.[i] ?? 0,
        windDirectionDeg: h.wind_direction_10m?.[i] ?? 0,
        precipitationMm: h.precipitation?.[i] ?? 0,
        precipitationProbability: h.precipitation_probability?.[i] ?? 0,
        soilTemperatureC: h.soil_temperature_0cm?.[i],
        weatherCode: h.weather_code?.[i] ?? 0,
      });
    }
  }

  const daily: DailyWeatherPoint[] = [];
  if (raw.daily && Array.isArray(raw.daily.time)) {
    const d = raw.daily;
    for (let i = 0; i < d.time.length; i++) {
      daily.push({
        date: d.time[i],
        weatherCode: d.weather_code?.[i] ?? 0,
        tempMaxC: d.temperature_2m_max?.[i] ?? 0,
        tempMinC: d.temperature_2m_min?.[i] ?? 0,
        precipitationSumMm: d.precipitation_sum?.[i] ?? 0,
        precipitationProbabilityMax: d.precipitation_probability_max?.[i] ?? 0,
        windSpeedMaxKmh: d.wind_speed_10m_max?.[i] ?? 0,
      });
    }
  }

  return {
    fieldId,
    latitude: raw.latitude,
    longitude: raw.longitude,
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
    const response = await fetchFn(url);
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
