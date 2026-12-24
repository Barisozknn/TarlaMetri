import { describe, it, expect } from 'vitest';
import {
  calculateDailyGdd,
  calculateSeasonalGdd,
  resolveCropGddProfile,
  type DailyClimatePoint,
} from './gddCalculator';

describe('gddCalculator — Bilimsel Büyüme Derece Günü (GDD) ve Fenoloji Motoru', () => {
  it('standart kesilmiş (capped) günlük GDD formülünü Mısır (10/30°C) ve Buğday (0/30°C) için doğru hesaplar', () => {
    // Mısır: Tbase=10, Tupper=30
    expect(calculateDailyGdd(24, 8, 10, 30)).toBe(7); // (24 + 10)/2 - 10 = 7
    expect(calculateDailyGdd(36, 18, 10, 30)).toBe(14); // (30 + 18)/2 - 10 = 14 (üst sınır 30°C)
    expect(calculateDailyGdd(6, -2, 10, 30)).toBe(0); // taban altı -> 0

    // Buğday: Tbase=0, Tupper=30
    expect(calculateDailyGdd(9, -3, 0, 30)).toBe(4.5); // (9 + 0)/2 - 0 = 4.5
    expect(calculateDailyGdd(22, 10, 0, 30)).toBe(16);
  });

  it('Türkçe ürün adlarını doğru GDD profilleriyle eşleştirir (Silajlık Mısır dahil)', () => {
    expect(resolveCropGddProfile('Ekmeklik Buğday').profile.id).toBe('bugday');
    expect(resolveCropGddProfile('Silajlık Mısır').profile.id).toBe('misir-silaj');
    expect(resolveCropGddProfile('Dane Mısır').profile.id).toBe('misir');
    expect(resolveCropGddProfile('Ayçiçeği').profile.id).toBe('aycicegi');
    expect(resolveCropGddProfile('Çeltik').profile.id).toBe('celtik');
    expect(resolveCropGddProfile('Kanola').profile.id).toBe('kanola');
    expect(resolveCropGddProfile('Şeker Pancarı').profile.id).toBe('seker-pancari');
    expect(resolveCropGddProfile('Nohut').profile.id).toBe('baklagil');

    const fallback = resolveCropGddProfile('Bilinmeyen Özel Bitki');
    expect(fallback.isFallback).toBe(true);
    expect(fallback.profile.id).toBe('genel');
  });

  it('Buğday sezon serisinde kümülatif GDD, fenolojik evre, hasada kalan gün ve grafik örneklemeyi hesaplar', () => {
    // 60 gün boyunca ortalama (20+10)/2 = 15 GDD/gün -> 900 GDD (Sapa Kalkma sonu / Başaklanma eşiğinde)
    const points: DailyClimatePoint[] = Array.from({ length: 60 }, (_, idx) => {
      const dt = new Date(Date.UTC(2026, 2, 1 + idx));
      return {
        date: dt.toISOString().slice(0, 10),
        precipitationMm: idx % 10 === 0 ? 12 : 0,
        tempMaxC: 20,
        tempMinC: 10,
      };
    });

    const report = calculateSeasonalGdd('Buğday', points);
    expect(report.totalGdd).toBe(900);
    expect(report.daysWithTempData).toBe(60);
    expect(report.currentStage.id).toBe('sapa-kalkma');
    expect(report.nextStage?.id).toBe('basaklanma');
    expect(report.gddToNextStage).toBe(50); // 950 - 900
    expect(report.recentDailyGddAvg).toBe(15);
    expect(report.estimatedDaysToMaturity).toBe(Math.ceil((2050 - 900) / 15));
    expect(report.isDormantOrSlow).toBe(false);
    // 60 günlük seri grafik için 48 noktaya indirgenmeli ve son gün korunmalı
    expect(report.cumulativeSeries).toHaveLength(48);
    expect(report.cumulativeSeries[47].cumulativeGdd).toBe(900);
    expect(report.monthlyGdd.length).toBeGreaterThanOrEqual(2);
  });

  it('kış dinlenmesi sırasında düşük günlük GDD ortalamasında uçuk kalan gün yerine yavaş birikim bayrağı üretir', () => {
    const winterPoints: DailyClimatePoint[] = Array.from({ length: 10 }, (_, idx) => ({
      date: `2026-01-${String(10 + idx).padStart(2, '0')}`,
      precipitationMm: 2,
      tempMaxC: 1,
      tempMinC: -6,
    }));

    const report = calculateSeasonalGdd('Mısır', winterPoints);
    expect(report.totalGdd).toBe(0);
    expect(report.isDormantOrSlow).toBe(true);
    expect(report.estimatedDaysToMaturity).toBeNull();
  });
});
