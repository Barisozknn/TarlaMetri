import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { TarlaMetriDatabase } from '../db/database';
import {
  fetchFieldWeather,
  fetchSeasonalRainfall,
  getCachedFieldWeather,
  parseOpenMeteoResponse,
  summarizeDailyRainfall,
} from './weatherService';

const mockOpenMeteoPayload = {
  latitude: 37.572,
  longitude: 32.7758,
  hourly: {
    time: ['2026-05-10T07:00', '2026-05-10T08:00', '2026-05-10T09:00'],
    temperature_2m: [17.5, 19.2, 21.0],
    relative_humidity_2m: [60, 56, 52],
    precipitation_probability: [5, 10, 10],
    precipitation: [0, 0, 0],
    wind_speed_10m: [7, 8, 9],
    wind_direction_10m: [90, 90, 110],
    soil_temperature_0cm: [15.4, 16.0, 17.1],
    weather_code: [0, 1, 1],
  },
  daily: {
    time: ['2026-05-10'],
    weather_code: [1],
    temperature_2m_max: [25.0],
    temperature_2m_min: [11.0],
    precipitation_sum: [0.0],
    precipitation_probability_max: [15],
    wind_speed_10m_max: [14],
  },
};

describe('weatherService — Open-Meteo API & Çevrimdışı Önbellek Testleri', () => {
  let testDb: TarlaMetriDatabase;

  beforeEach(async () => {
    const dbName = `TarlaMetriWeatherTest_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
    testDb = new TarlaMetriDatabase(dbName);
    await testDb.open();
  });

  afterEach(async () => {
    await testDb.delete();
  });

  it('Open-Meteo yanıtını ayrıştırır, IndexedDB önbelleğine yazar ve çevrimdışıyken önbellekten döner', async () => {
    const okFetch = vi.fn().mockResolvedValue({
      ok: true,
      json: async () => mockOpenMeteoPayload,
    }) as unknown as typeof fetch;

    const liveRes = await fetchFieldWeather('field-w1', 37.572, 32.7758, {
      targetDb: testDb,
      fetchImpl: okFetch,
    });

    expect(liveRes.fromCache).toBe(false);
    expect(liveRes.offlineFallback).toBe(false);
    expect(liveRes.forecast.hourly).toHaveLength(3);
    expect(liveRes.forecast.hourly[0].soilTemperatureC).toBe(15.4);

    // Önbellekte saklandığını doğrula
    const cached = await getCachedFieldWeather('field-w1', testDb);
    expect(cached?.hourly).toHaveLength(3);

    // Şimdi internet kesildi / API hata verdi + forceRefresh=true
    const failingFetch = vi
      .fn()
      .mockRejectedValue(new Error('Network offline')) as unknown as typeof fetch;

    const fallbackRes = await fetchFieldWeather('field-w1', 37.572, 32.7758, {
      forceRefresh: true,
      targetDb: testDb,
      fetchImpl: failingFetch,
    });

    expect(fallbackRes.fromCache).toBe(true);
    expect(fallbackRes.offlineFallback).toBe(true);
    expect(fallbackRes.forecast.fetchedAt).toBe(liveRes.forecast.fetchedAt);
    expect(fallbackRes.forecast.hourly[0].temperatureC).toBe(17.5);
  });

  it('önbellek yokken ağ hatasında anlaşılır Türkçe hata fırlatır', async () => {
    const failingFetch = vi
      .fn()
      .mockRejectedValue(new Error('Failed to fetch')) as unknown as typeof fetch;

    await expect(
      fetchFieldWeather('field-no-cache', 37.5, 32.7, {
        targetDb: testDb,
        fetchImpl: failingFetch,
      }),
    ).rejects.toThrow(/çevrimdışı önbellek yok/i);
  });

  it('sezonluk yağış özetini (toplam mm, yağışlı gün, son 30 gün, aylık dağılım) doğru hesaplar ve önbellekler', async () => {
    const manualMap = new Map<string, number>([
      ['2025-10-20', 12.4],
      ['2025-10-25', 0.3],
      ['2025-11-10', 28.6],
      ['2025-12-02', 15.0],
    ]);
    const manualSummary = summarizeDailyRainfall(
      'f-rain-1',
      '2025-10-15',
      '2025-12-10',
      manualMap,
    );
    expect(manualSummary.totalPrecipitationMm).toBe(56.3);
    expect(manualSummary.rainyDaysCount).toBe(3); // >= 1 mm olan 3 gün
    expect(manualSummary.last30DaysMm).toBe(15); // 2025-11-11..2025-12-10 arası
    expect(manualSummary.monthlyBreakdown).toHaveLength(3);
    expect(manualSummary.monthlyBreakdown[0].label).toBe('Eki 25');
    expect(manualSummary.monthlyBreakdown[1].precipitationMm).toBe(28.6);

    const mockFetch = vi.fn(async (url: string) => {
      if (url.includes('archive-api.open-meteo.com')) {
        return {
          ok: true,
          json: async () => ({
            daily: {
              time: ['2026-04-01', '2026-04-05'],
              precipitation_sum: [14.2, 8.8],
            },
          }),
        };
      }
      return {
        ok: true,
        json: async () => ({
          daily: {
            time: ['2026-05-08', '2026-05-10'],
            precipitation_sum: [5.5, 0],
          },
        }),
      };
    }) as unknown as typeof fetch;

    const live = await fetchSeasonalRainfall(
      'f-rain-2',
      37.572,
      32.7758,
      '2026-04-01',
      undefined,
      {
        targetDb: testDb,
        fetchImpl: mockFetch,
        today: new Date(2026, 4, 10), // 10 Mayıs 2026
      },
    );

    expect(live.fromCache).toBe(false);
    expect(live.summary.totalPrecipitationMm).toBe(28.5);
    expect(live.summary.rainyDaysCount).toBe(3);

    // İkinci çağrı önbellekten dönmeli (fetch tekrar çağrılmamalı)
    const cached = await fetchSeasonalRainfall(
      'f-rain-2',
      37.572,
      32.7758,
      '2026-04-01',
      undefined,
      {
        targetDb: testDb,
        fetchImpl: mockFetch,
        today: new Date(2026, 4, 10),
      },
    );
    expect(cached.fromCache).toBe(true);
    expect(cached.summary.totalPrecipitationMm).toBe(28.5);
  });

  it('Faz 2 (P1-3): Open-Meteo null sıcaklık değerlerini 0°C sayıp sahte zirai don üretmez ve geçersiz tarihi reddeder', async () => {
    const forecast = parseOpenMeteoResponse(
      {
        latitude: 37.572,
        longitude: 32.7758,
        hourly: {
          time: ['2026-07-15T12:00', '2026-07-15T13:00'],
          temperature_2m: [null, 34.5],
          relative_humidity_2m: [null, 42],
          precipitation_probability: [null, 0],
          precipitation: [null, 0],
          wind_speed_10m: [null, 10],
          wind_direction_10m: [null, 180],
          weather_code: [null, 0],
        },
        daily: {
          time: ['2026-07-15', '2026-07-16'],
          weather_code: [0, 0],
          temperature_2m_max: [36, 35],
          temperature_2m_min: [null, 21],
          precipitation_sum: [0, 0],
          precipitation_probability_max: [0, 0],
          wind_speed_10m_max: [15, 14],
        },
      },
      'f-null-temp',
    );

    // Null içeren saat ve gün 0°C olarak eklenmeden atlanmalı
    expect(forecast.hourly).toHaveLength(1);
    expect(forecast.hourly[0].temperatureC).toBe(34.5);
    expect(forecast.daily).toHaveLength(1);
    expect(forecast.daily[0].tempMinC).toBe(21);

    // Bozuk tarihli sezonluk yağış isteği temiz Türkçe hata fırlatmalı
    await expect(
      fetchSeasonalRainfall('f-bad-date', 37.5, 32.7, '99999-13-45', undefined, {
        targetDb: testDb,
      }),
    ).rejects.toThrow(/Geçersiz ekim tarihi/i);
  });

  it('Faz 2 (P1-3): Open-Meteo yanıt vermezse zaman aşımına düşüp çevrimdışı önbelleğe döner', async () => {
    const okFetch = vi.fn().mockResolvedValue({
      ok: true,
      json: async () => mockOpenMeteoPayload,
    }) as unknown as typeof fetch;

    await fetchFieldWeather('field-timeout', 37.572, 32.7758, {
      targetDb: testDb,
      fetchImpl: okFetch,
    });

    const hangingFetch = vi.fn(
      (_url: RequestInfo | URL, init?: RequestInit) =>
        new Promise<Response>((_resolve, reject) => {
          init?.signal?.addEventListener('abort', () => {
            const abortErr = new Error('Aborted');
            abortErr.name = 'AbortError';
            reject(abortErr);
          });
        }),
    ) as unknown as typeof fetch;

    const fallback = await fetchFieldWeather('field-timeout', 37.572, 32.7758, {
      forceRefresh: true,
      targetDb: testDb,
      fetchImpl: hangingFetch,
      timeoutMs: 30,
    });

    expect(fallback.fromCache).toBe(true);
    expect(fallback.offlineFallback).toBe(true);
    expect(fallback.forecast.hourly[0].temperatureC).toBe(17.5);
  });

  it('Faz 1: sezonluk iklim verisinde sıcaklık (min/maks), don günleri, kurak gün serisi ve ET₀ su dengesini birleştirir', async () => {
    const mockFetch = vi.fn(async (url: string) => {
      if (url.includes('archive-api.open-meteo.com')) {
        expect(url).toContain('temperature_2m_max');
        expect(url).toContain('temperature_2m_min');
        expect(url).toContain('et0_fao_evapotranspiration');
        return {
          ok: true,
          json: async () => ({
            daily: {
              time: ['2026-04-01', '2026-04-02', '2026-04-03'],
              precipitation_sum: [15.0, 0.0, 0.0],
              temperature_2m_max: [18.0, 36.0, 22.0],
              temperature_2m_min: [-1.5, 14.0, 8.0],
              et0_fao_evapotranspiration: [3.0, 6.5, 4.5],
            },
          }),
        };
      }
      return {
        ok: true,
        json: async () => ({
          daily: {
            time: ['2026-04-08', '2026-04-09'],
            precipitation_sum: [0.0, 0.0],
            temperature_2m_max: [24.0, 25.0],
            temperature_2m_min: [9.0, 10.0],
            et0_fao_evapotranspiration: [4.0, 4.0],
          },
        }),
      };
    }) as unknown as typeof fetch;

    const res = await fetchSeasonalRainfall(
      'f-climate-1',
      37.572,
      32.7758,
      '2026-04-01',
      undefined,
      {
        targetDb: testDb,
        fetchImpl: mockFetch,
        today: new Date(2026, 3, 9), // 9 Nisan 2026
      },
    );

    expect(res.summary.totalPrecipitationMm).toBe(15);
    expect(res.summary.frostDaysCount).toBe(1); // 2026-04-01 (-1.5°C)
    expect(res.summary.heatStressDaysCount).toBe(1); // 2026-04-02 (36°C)
    expect(res.summary.dryDaysSinceLastRain).toBe(8); // 2026-04-01 -> 2026-04-09
    expect(res.summary.totalEt0Mm).toBe(22); // 3 + 6.5 + 4.5 + 4 + 4
    expect(res.summary.waterBalanceMm).toBe(-7); // 15 - 22
    expect(res.summary.dailyPoints).toHaveLength(5);
  });
});
