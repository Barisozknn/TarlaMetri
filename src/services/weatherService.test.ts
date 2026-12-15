import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { TarlaMetriDatabase } from '../db/database';
import { fetchFieldWeather, getCachedFieldWeather } from './weatherService';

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
});
