import { describe, it, expect } from 'vitest';
import type { CropSeason, Field, FieldActivity, SoilAnalysis } from '../types';
import {
  DEFAULT_HISTORY_FILTER,
  buildUnifiedTimeline,
  computeReportAnalytics,
  filterTimelineEntries,
  getDateRangeForPreset,
} from './historyFilter';

const sampleFields: Field[] = [
  {
    id: 'f1',
    customName: 'Dere Boyu Tarla',
    ownershipType: 'own',
    currentCrop: 'Buğday',
    color: '#eab308',
    calculatedAreaDekar: 40,
    geometry: {
      type: 'Polygon',
      coordinates: [[[32.5, 37.87], [32.51, 37.87], [32.51, 37.88], [32.5, 37.87]]],
    },
    center: [32.505, 37.875],
    createdAt: '2025-01-01T00:00:00Z',
    updatedAt: '2025-01-01T00:00:00Z',
  },
  {
    id: 'f2',
    customName: 'Köy Önü Tarla',
    ownershipType: 'own',
    currentCrop: 'Ayçiçeği',
    color: '#facc15',
    calculatedAreaDekar: 50,
    geometry: {
      type: 'Polygon',
      coordinates: [[[32.52, 37.87], [32.53, 37.87], [32.53, 37.88], [32.52, 37.87]]],
    },
    center: [32.525, 37.875],
    createdAt: '2025-01-01T00:00:00Z',
    updatedAt: '2025-01-01T00:00:00Z',
  },
];

const sampleSeasons: CropSeason[] = [
  {
    id: 's1',
    fieldId: 'f1',
    seasonLabel: '2024-2025 Sezonu',
    cropName: 'Ayçiçeği',
    plantingDate: '2024-04-10',
    harvestDate: '2024-09-12',
    totalYieldKg: 11200,
    yieldPerDekarKg: 280,
    status: 'harvested',
    createdAt: '2024-04-10T00:00:00Z',
    updatedAt: '2024-09-12T00:00:00Z',
  },
  {
    id: 's2',
    fieldId: 'f1',
    seasonLabel: '2025-2026 Sezonu',
    cropName: 'Buğday',
    plantingDate: '2025-10-15',
    harvestDate: '2026-06-25',
    totalYieldKg: 24000,
    yieldPerDekarKg: 600,
    status: 'harvested',
    createdAt: '2025-10-15T00:00:00Z',
    updatedAt: '2026-06-25T00:00:00Z',
  },
  {
    id: 's3',
    fieldId: 'f2',
    seasonLabel: '2025-2026 Sezonu',
    cropName: 'Buğday',
    plantingDate: '2025-10-20',
    harvestDate: '2026-06-28',
    totalYieldKg: 25000,
    yieldPerDekarKg: 500,
    status: 'harvested',
    createdAt: '2025-10-20T00:00:00Z',
    updatedAt: '2026-06-28T00:00:00Z',
  },
];

const sampleActivities: FieldActivity[] = [
  {
    id: 'a1',
    fieldId: 'f1',
    seasonId: 's2',
    activityType: 'fertilizer',
    date: '2026-03-10',
    cost: 16000,
    fertilizerDetails: {
      fertilizerType: 'Üre (%46 N)',
      applicationStage: 'Üst Gübreleme',
      totalAmount: 1000,
      unit: 'kg',
      amountPerDekar: 25,
    },
    createdAt: '2026-03-10T00:00:00Z',
    updatedAt: '2026-03-10T00:00:00Z',
  },
  {
    id: 'a2',
    fieldId: 'f2',
    seasonId: 's3',
    activityType: 'fertilizer',
    date: '2026-03-12',
    cost: 20000,
    fertilizerDetails: {
      fertilizerType: 'Üre (%46 N)',
      applicationStage: 'Üst Gübreleme',
      totalAmount: 1250,
      unit: 'kg',
      amountPerDekar: 25,
    },
    createdAt: '2026-03-12T00:00:00Z',
    updatedAt: '2026-03-12T00:00:00Z',
  },
  {
    id: 'a3',
    fieldId: 'f1',
    seasonId: 's2',
    activityType: 'harvest',
    date: '2026-06-25',
    harvestDetails: {
      totalYieldKg: 24000,
      yieldPerDekarKg: 600,
    },
    createdAt: '2026-06-25T00:00:00Z',
    updatedAt: '2026-06-25T00:00:00Z',
  },
  {
    id: 'a4',
    fieldId: 'f2',
    seasonId: 's3',
    activityType: 'harvest',
    date: '2026-06-28',
    harvestDetails: {
      totalYieldKg: 25000,
      yieldPerDekarKg: 500,
    },
    createdAt: '2026-06-28T00:00:00Z',
    updatedAt: '2026-06-28T00:00:00Z',
  },
];

const sampleSoil: SoilAnalysis[] = [
  {
    id: 'soil-1',
    fieldId: 'f1',
    analysisDate: '2026-02-05',
    labName: 'Konya Ziraat Lab',
    ph: 7.2,
    organicMatterPercent: 1.8,
    createdAt: '2026-02-05T00:00:00Z',
    updatedAt: '2026-02-05T00:00:00Z',
  },
];

describe('historyFilter — Çok Boyutlu Filtreleme ve Rapor İstatistik Testleri', () => {
  it('işlemleri ve toprak analizlerini tarihe göre yeniden eskiye birleştirir', () => {
    const timeline = buildUnifiedTimeline(
      sampleFields,
      sampleSeasons,
      sampleActivities,
      sampleSoil,
    );
    expect(timeline).toHaveLength(5);
    expect(timeline[0].id).toBe('a4'); // 2026-06-28
    expect(timeline[4].id).toBe('soil-1'); // 2026-02-05
    expect(timeline[4].entryType).toBe('soil_analysis');
  });

  it('tarih aralığı, çoklu tarla, işlem türü, ürün ve arama kelimesini birlikte uygular', () => {
    const timeline = buildUnifiedTimeline(
      sampleFields,
      sampleSeasons,
      sampleActivities,
      sampleSoil,
    );

    const filtered = filterTimelineEntries(timeline, {
      startDate: '2026-03-01',
      endDate: '2026-03-31',
      fieldIds: ['f1'],
      types: ['fertilizer'],
      cropName: 'Buğday',
      seasonLabel: '2025-2026 Sezonu',
      searchQuery: 'Üre',
    });

    expect(filtered).toHaveLength(1);
    expect(filtered[0].id).toBe('a1');

    // Farklı sezon etiketi seçilince sonuç boş dönmeli
    const otherSeason = filterTimelineEntries(timeline, {
      ...DEFAULT_HISTORY_FILTER,
      seasonLabel: '2024-2025 Sezonu',
    });
    expect(otherSeason).toHaveLength(0);

    // Eşleşmeyen arama kelimesinde boş dizi dönmeli
    const emptyRes = filterTimelineEntries(timeline, {
      ...DEFAULT_HISTORY_FILTER,
      searchQuery: 'OlmayanİlaçXYZ',
    });
    expect(emptyRes).toHaveLength(0);
  });

  it('gübre tüketim toplamlarını, verim karşılaştırmasını ve ürün rotasyonunu birebir hesaplar', () => {
    const timeline = buildUnifiedTimeline(
      sampleFields,
      sampleSeasons,
      sampleActivities,
      sampleSoil,
    );
    const analytics = computeReportAnalytics(
      timeline,
      sampleFields,
      sampleSeasons,
      DEFAULT_HISTORY_FILTER,
    );

    expect(analytics.totalRecords).toBe(5);
    expect(analytics.totalCostTry).toBe(36000);
    expect(analytics.totalHarvestKg).toBe(49000);
    expect(analytics.averageYieldPerDekarKg).toBe(550);

    // Üre toplamı: 1000 + 1250 = 2250 kg
    expect(analytics.fertilizerSummary).toHaveLength(1);
    expect(analytics.fertilizerSummary[0]).toMatchObject({
      fertilizerType: 'Üre (%46 N)',
      totalAmount: 2250,
      applicationCount: 2,
    });

    // Verim karşılaştırması yüksekten düşüğe: Dere Boyu (600) > Köy Önü (500)
    expect(analytics.yieldComparisons[0].fieldName).toBe('Dere Boyu Tarla');
    expect(analytics.yieldComparisons[0].yieldPerDekarKg).toBe(600);
    expect(analytics.yieldComparisons[1].fieldName).toBe('Köy Önü Tarla');
    expect(analytics.yieldComparisons[1].yieldPerDekarKg).toBe(500);

    // Rotasyon: Dere Boyu Tarla -> Ayçiçeği (2024) -> Buğday (2025)
    const f1Rot = analytics.rotations.find((r) => r.fieldId === 'f1');
    expect(f1Rot?.steps.map((s) => s.cropName)).toEqual(['Ayçiçeği', 'Buğday']);
  });

  it('hızlı tarih aralığı presetlerini doğru tarih sınırlarıyla üretir', () => {
    const ref = new Date(2026, 6, 15); // 15 Temmuz 2026
    expect(getDateRangeForPreset('thisYear', ref)).toEqual({
      startDate: '2026-01-01',
      endDate: '2026-12-31',
    });
    expect(getDateRangeForPreset('lastSeason', ref)).toEqual({
      startDate: '2025-01-01',
      endDate: '2025-12-31',
    });
    expect(getDateRangeForPreset('all', ref)).toEqual({
      startDate: '',
      endDate: '',
    });
  });

  it('aynı tarihte girilen işlemleri kayıt saatine (createdAt) göre yeniden eskiye sıralar', () => {
    const sameDayActs: FieldActivity[] = [
      {
        id: 'early',
        fieldId: 'f1',
        activityType: 'irrigation',
        date: '2026-12-19',
        notes: 'Sabah sulaması',
        createdAt: '2026-12-19T08:15:00Z',
        updatedAt: '2026-12-19T08:15:00Z',
      },
      {
        id: 'late',
        fieldId: 'f1',
        activityType: 'tillage',
        date: '2026-12-19',
        notes: 'Akşam işleme',
        createdAt: '2026-12-19T16:40:00Z',
        updatedAt: '2026-12-19T16:40:00Z',
      },
    ];

    const timeline = buildUnifiedTimeline(sampleFields, sampleSeasons, sameDayActs, []);
    expect(timeline.map((e) => e.id)).toEqual(['late', 'early']);
  });
});
