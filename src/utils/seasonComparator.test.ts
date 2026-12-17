import { describe, it, expect } from 'vitest';
import type { CropSeason, Field, FieldActivity, FinancialRecord } from '../types';
import { compareTwoSeasons } from './seasonComparator';

const field: Field = {
  id: 'f-1',
  customName: 'Dere Boyu Tarla',
  ownershipType: 'own',
  currentCrop: 'Buğday',
  color: '#eab308',
  calculatedAreaDekar: 20,
  geometry: {
    type: 'Polygon',
    coordinates: [[[32.5, 37.87], [32.51, 37.87], [32.51, 37.88], [32.5, 37.87]]],
  },
  center: [32.505, 37.875],
  createdAt: '2024-01-01T00:00:00Z',
  updatedAt: '2026-01-01T00:00:00Z',
};

const season2025: CropSeason = {
  id: 's-2025',
  fieldId: 'f-1',
  seasonLabel: '2024-2025 Sezonu',
  cropName: 'Buğday',
  plantingDate: '2024-10-15',
  harvestDate: '2025-07-05',
  totalYieldKg: 8000,
  yieldPerDekarKg: 400,
  salePricePerKgTry: 10,
  totalRevenueTry: 80000,
  status: 'harvested',
  createdAt: '2024-10-15T00:00:00Z',
  updatedAt: '2025-07-05T00:00:00Z',
};

const season2026: CropSeason = {
  id: 's-2026',
  fieldId: 'f-1',
  seasonLabel: '2025-2026 Sezonu',
  cropName: 'Buğday',
  plantingDate: '2025-10-18',
  harvestDate: '2026-07-08',
  totalYieldKg: 10000,
  yieldPerDekarKg: 500,
  salePricePerKgTry: 12,
  totalRevenueTry: 120000,
  status: 'harvested',
  createdAt: '2025-10-18T00:00:00Z',
  updatedAt: '2026-07-08T00:00:00Z',
};

describe('seasonComparator — Sezonlar Arası Verim, Saf NPK, Maliyet ve Net Kâr Kıyaslaması', () => {
  it('iki sezonun verim, saf azot, maliyet, gelir ve net kâr farklarını çifte sayım yapmadan hesaplar', () => {
    const activities: FieldActivity[] = [
      {
        id: 'act-fert-2025',
        fieldId: 'f-1',
        seasonId: 's-2025',
        activityType: 'fertilizer',
        date: '2025-03-01',
        cost: 10000,
        fertilizerDetails: {
          fertilizerType: 'Üre (%46 N)',
          totalAmount: 400, // 184 kg saf N -> 9.2 kg/da
          unit: 'kg',
          amountPerDekar: 20,
        },
        createdAt: '2025-03-01T00:00:00Z',
        updatedAt: '2025-03-01T00:00:00Z',
      },
      {
        id: 'act-fert-2026',
        fieldId: 'f-1',
        seasonId: 's-2026',
        activityType: 'fertilizer',
        date: '2026-03-05',
        cost: 15000,
        fertilizerDetails: {
          fertilizerType: 'Üre (%46 N)',
          totalAmount: 500, // 230 kg saf N -> 11.5 kg/da
          unit: 'kg',
          amountPerDekar: 25,
        },
        createdAt: '2026-03-05T00:00:00Z',
        updatedAt: '2026-03-05T00:00:00Z',
      },
    ];

    const finance: FinancialRecord[] = [
      // act-fert-2025 ile bağlantılı gider -> çifte sayılmamalı!
      {
        id: 'fin-exp-2025-linked',
        fieldId: 'f-1',
        seasonId: 's-2025',
        activityId: 'act-fert-2025',
        recordType: 'expense',
        category: 'Gübre',
        date: '2025-03-01',
        amountTry: 10000,
        createdAt: '2025-03-01T00:00:00Z',
        updatedAt: '2025-03-01T00:00:00Z',
      },
      // Ekstra mazot gideri (2025)
      {
        id: 'fin-exp-2025-diesel',
        fieldId: 'f-1',
        seasonId: 's-2025',
        recordType: 'expense',
        category: 'Mazot',
        date: '2025-04-10',
        amountTry: 20000,
        createdAt: '2025-04-10T00:00:00Z',
        updatedAt: '2025-04-10T00:00:00Z',
      },
      // 2025 satış geliri
      {
        id: 'fin-inc-2025',
        fieldId: 'f-1',
        seasonId: 's-2025',
        recordType: 'income',
        category: 'Ürün Satışı',
        date: '2025-07-05',
        amountTry: 80000,
        createdAt: '2025-07-05T00:00:00Z',
        updatedAt: '2025-07-05T00:00:00Z',
      },
      // 2026 finans kaydı yok -> aktivite maliyeti (15.000 TL) ve sezon geliri (120.000 TL) yedekten okunmalı
    ];

    const result = compareTwoSeasons(field, season2025, season2026, activities, finance);

    // 2025: 400 kg/da, 9.2 kg/da N, 30.000 TL gider (10k + 20k, çifte sayım yok), 80.000 TL gelir, +50.000 TL net kâr
    expect(result.seasonA.yieldPerDekarKg).toBe(400);
    expect(result.seasonA.npk.nitrogenPerDekarKg).toBe(9.2);
    expect(result.seasonA.totalCostTry).toBe(30000);
    expect(result.seasonA.totalRevenueTry).toBe(80000);
    expect(result.seasonA.netProfitTry).toBe(50000);
    expect(result.seasonA.breakevenCostPerKgTry).toBe(3.75);

    // 2026: 500 kg/da, 11.5 kg/da N, 15.000 TL gider, 120.000 TL gelir, +105.000 TL net kâr
    expect(result.seasonB.yieldPerDekarKg).toBe(500);
    expect(result.seasonB.npk.nitrogenPerDekarKg).toBe(11.5);
    expect(result.seasonB.totalCostTry).toBe(15000);
    expect(result.seasonB.totalRevenueTry).toBe(120000);
    expect(result.seasonB.netProfitTry).toBe(105000);
    expect(result.seasonB.breakevenCostPerKgTry).toBe(1.5);

    // Farklar (B - A)
    expect(result.deltas.yieldPerDekar).toEqual({ delta: 100, deltaPercent: 25 });
    expect(result.deltas.nitrogenPerDekar).toEqual({ delta: 2.3, deltaPercent: 25 });
    expect(result.deltas.totalCost).toEqual({ delta: -15000, deltaPercent: -50 });
    expect(result.deltas.netProfit).toEqual({ delta: 55000, deltaPercent: 110 });
  });
});
