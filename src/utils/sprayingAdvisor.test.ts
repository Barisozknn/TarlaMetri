import { describe, it, expect } from 'vitest';
import {
  detectAgriculturalAlerts,
  evaluateSprayingHour,
  findBestSprayingWindows,
  formatWeatherNoteSnippet,
  type DailyWeatherPoint,
  type HourlyWeatherPoint,
} from './sprayingAdvisor';

function makeHour(overrides: Partial<HourlyWeatherPoint> = {}): HourlyWeatherPoint {
  return {
    time: '2026-05-10T07:00',
    temperatureC: 18,
    humidityPercent: 58,
    windSpeedKmh: 8,
    windDirectionDeg: 45,
    precipitationMm: 0,
    precipitationProbability: 5,
    soilTemperatureC: 15.2,
    weatherCode: 0,
    ...overrides,
  };
}

describe('sprayingAdvisor — Akıllı İlaçlama Uygunluk Motoru Testleri', () => {
  it('FAO/USDA rüzgar sınırlarına göre (8, 14, 16, 22 km/s) doğru uygunluk seviyesini belirler', () => {
    expect(evaluateSprayingHour(makeHour({ windSpeedKmh: 8 })).status).toBe('suitable');
    expect(evaluateSprayingHour(makeHour({ windSpeedKmh: 14 })).status).toBe('suitable');
    expect(evaluateSprayingHour(makeHour({ windSpeedKmh: 16 })).status).toBe('caution');
    const highWind = evaluateSprayingHour(makeHour({ windSpeedKmh: 22 }));
    expect(highWind.status).toBe('unsuitable');
    expect(highWind.summaryText).toMatch(/Rüzgar 22 km\/s/i);
  });

  it('önümüzdeki 3 saat içinde yağış beklentisi varsa ilacın yıkanma riski uyarısı verir', () => {
    const current = makeHour({ precipitationProbability: 10, precipitationMm: 0 });
    const nextThree = [
      makeHour({ time: '2026-05-10T08:00', precipitationProbability: 15 }),
      makeHour({
        time: '2026-05-10T09:00',
        precipitationProbability: 70,
        precipitationMm: 2.4,
      }),
    ];

    const result = evaluateSprayingHour(current, nextThree);
    expect(result.status).toBe('unsuitable');
    expect(result.summaryText).toMatch(/3 saat içinde yağış/i);
  });

  it('sıcaklık, GRDC Delta-T ve gerçek çiy noktası sınırlarını doğru değerlendirir', () => {
    expect(evaluateSprayingHour(makeHour({ temperatureC: 3 })).status).toBe('unsuitable');
    expect(evaluateSprayingHour(makeHour({ temperatureC: 34 })).status).toBe('unsuitable');
    expect(evaluateSprayingHour(makeHour({ temperatureC: 6.5 })).status).toBe('caution');
    expect(evaluateSprayingHour(makeHour({ temperatureC: 30 })).status).toBe('caution');
    // Serin sabah %88 nem + 10°C + 7 km/s -> çiy noktası mesafesi yeterli, ideal olmalı
    expect(
      evaluateSprayingHour(
        makeHour({ time: '2026-04-10T09:00', temperatureC: 10, humidityPercent: 88, windSpeedKmh: 7 }),
      ).status,
    ).toBe('suitable');
    // Düşük nem / yüksek Delta-T -> caution
    expect(evaluateSprayingHour(makeHour({ humidityPercent: 30 })).status).toBe('caution');
    // Yoğun çiy riski (%95 nem) -> caution
    expect(evaluateSprayingHour(makeHour({ humidityPercent: 95 })).status).toBe('caution');
  });

  it('48 saatte tam yeşil pencere yoksa yağışsız/rüzgarsız en iyi dikkatli pencereleri yedek olarak döndürür', () => {
    const coolHours: HourlyWeatherPoint[] = [
      makeHour({ time: '2026-03-10T07:00', temperatureC: 6.5, windSpeedKmh: 6 }),
      makeHour({ time: '2026-03-10T08:00', temperatureC: 7.2, windSpeedKmh: 7 }),
      makeHour({ time: '2026-03-10T09:00', temperatureC: 7.5, windSpeedKmh: 24 }), // unsuitable
    ];
    const windows = findBestSprayingWindows(coolHours, 48);
    expect(windows).toHaveLength(1);
    expect(windows[0].quality).toBe('caution');
    expect(windows[0].hoursCount).toBe(2);
    expect(windows[0].cautionHint).toMatch(/Hava serin/i);
  });

  it('48 saatlik taramada ardışık uygun saatleri pencereler halinde gruplar', () => {
    const hourly: HourlyWeatherPoint[] = [
      makeHour({ time: '2026-05-10T05:00', windSpeedKmh: 24 }), // unsuitable
      makeHour({ time: '2026-05-10T06:00', windSpeedKmh: 6, temperatureC: 16 }), // suitable
      makeHour({ time: '2026-05-10T07:00', windSpeedKmh: 8, temperatureC: 18 }), // suitable
      makeHour({ time: '2026-05-10T08:00', windSpeedKmh: 10, temperatureC: 20 }), // suitable
      makeHour({ time: '2026-05-10T09:00', windSpeedKmh: 21, temperatureC: 23 }), // unsuitable
      makeHour({ time: '2026-05-10T18:00', windSpeedKmh: 7, temperatureC: 21 }), // suitable
      makeHour({ time: '2026-05-10T19:00', windSpeedKmh: 5, temperatureC: 19 }), // suitable
    ];

    const windows = findBestSprayingWindows(hourly, 48);
    expect(windows).toHaveLength(2);
    expect(windows[0]).toMatchObject({
      startTime: '2026-05-10T06:00',
      endTime: '2026-05-10T08:00',
      hoursCount: 3,
      avgWindKmh: 8,
      avgTempC: 18,
    });
    expect(windows[1]).toMatchObject({
      startTime: '2026-05-10T18:00',
      endTime: '2026-05-10T19:00',
      hoursCount: 2,
      avgWindKmh: 6,
    });
  });

  it('7 günlük tahminde zirai don, şiddetli yağış ve fırtına uyarılarını tespit eder', () => {
    const daily: DailyWeatherPoint[] = [
      {
        date: '2026-04-02',
        weatherCode: 0,
        tempMaxC: 12,
        tempMinC: -2.5,
        precipitationSumMm: 0,
        precipitationProbabilityMax: 5,
        windSpeedMaxKmh: 15,
      },
      {
        date: '2026-04-03',
        weatherCode: 65,
        tempMaxC: 14,
        tempMinC: 6,
        precipitationSumMm: 28.4,
        precipitationProbabilityMax: 90,
        windSpeedMaxKmh: 46,
      },
    ];

    const alerts = detectAgriculturalAlerts(daily);
    expect(alerts.map((a) => a.type)).toEqual(['frost', 'heavy_rain', 'storm']);
    expect(alerts[0].severity).toBe('critical');
    expect(formatWeatherNoteSnippet(makeHour())).toContain('Rüzgar 8 km/s (KD)');
  });
});
