import { describe, it, expect } from 'vitest';
import type { CropSeason, Field, FinancialRecord } from '../types';
import {
  calculateProfitability,
  distributeSharedFinancialAmount,
} from './profitCalculator';

const fields: Field[] = [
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
    createdAt: '2026-01-01T00:00:00Z',
    updatedAt: '2026-01-01T00:00:00Z',
  },
  {
    id: 'f2',
    customName: 'Köy Önü Tarla',
    ownershipType: 'own',
    currentCrop: 'Ayçiçeği',
    color: '#facc15',
    calculatedAreaDekar: 60,
    geometry: {
      type: 'Polygon',
      coordinates: [[[32.52, 37.87], [32.53, 37.87], [32.53, 37.88], [32.52, 37.87]]],
    },
    center: [32.525, 37.875],
    createdAt: '2026-01-01T00:00:00Z',
    updatedAt: '2026-01-01T00:00:00Z',
  },
];

const seasons: CropSeason[] = [
  {
    id: 's1',
    fieldId: 'f1',
    seasonLabel: '2025-2026 Sezonu',
    cropName: 'Buğday',
    plantingDate: '2025-10-15',
    harvestDate: '2026-06-25',
    totalYieldKg: 20000,
    yieldPerDekarKg: 500,
    status: 'harvested',
    createdAt: '2025-10-15T00:00:00Z',
    updatedAt: '2026-06-25T00:00:00Z',
  },
];

describe('profitCalculator — Gelir, Gider, Dekar Kârlılığı ve 1 kg Başabaş Maliyet Testleri', () => {
  it('ortak gideri seçilen tarlalara dekar oranında kuruş şaşmadan dağıtır', () => {
    const shares = distributeSharedFinancialAmount(fields, 30000, 600);
    expect(shares).toEqual([
      { fieldId: 'f1', amountTry: 12000, quantityShare: 240 },
      { fieldId: 'f2', amountTry: 18000, quantityShare: 360 },
    ]);

    // 3 eşit tarlaya 10000 TL bölünürken yuvarlama toplamı tam 10000 TL olmalı
    const oddShares = distributeSharedFinancialAmount(
      [
        { id: 'a', calculatedAreaDekar: 10 },
        { id: 'b', calculatedAreaDekar: 10 },
        { id: 'c', calculatedAreaDekar: 10 },
      ],
      10000,
    );
    const total = oddShares.reduce((s, x) => s + x.amountTry, 0);
    expect(total).toBeCloseTo(10000, 2);
  });

  it('tarla bazlı dekar net kârını, kâr marjını, kategori dağılımını ve 1 kg başabaş maliyeti hesaplar', () => {
    const records: FinancialRecord[] = [
      {
        id: 'r1',
        fieldId: 'f1',
        recordType: 'expense',
        category: 'Mazot / Yakıt',
        date: '2026-03-01',
        amountTry: 40000,
        createdAt: '2026-03-01T00:00:00Z',
        updatedAt: '2026-03-01T00:00:00Z',
      },
      {
        id: 'r2',
        fieldId: 'f1',
        recordType: 'expense',
        category: 'Gübre',
        date: '2026-03-10',
        amountTry: 60000,
        createdAt: '2026-03-10T00:00:00Z',
        updatedAt: '2026-03-10T00:00:00Z',
      },
      {
        id: 'r3',
        fieldId: 'f1',
        recordType: 'income',
        category: 'Ürün Satışı',
        date: '2026-07-05',
        amountTry: 220000,
        quantity: 20000,
        unit: 'kg',
        unitPriceTry: 11,
        createdAt: '2026-07-05T00:00:00Z',
        updatedAt: '2026-07-05T00:00:00Z',
      },
      {
        id: 'r4',
        fieldId: 'f2',
        recordType: 'expense',
        category: 'Mazot / Yakıt',
        date: '2026-04-01',
        amountTry: 30000,
        createdAt: '2026-04-01T00:00:00Z',
        updatedAt: '2026-04-01T00:00:00Z',
      },
    ];

    const report = calculateProfitability(fields, seasons, records);

    expect(report.totalIncomeTry).toBe(220000);
    expect(report.totalExpenseTry).toBe(130000);
    expect(report.netProfitTry).toBe(90000);
    expect(report.avgNetProfitPerDekarTry).toBe(900); // 90.000 / 100 da

    const f1Row = report.fieldRows.find((r) => r.fieldId === 'f1')!;
    expect(f1Row.netProfitTry).toBe(120000);
    expect(f1Row.netProfitPerDekarTry).toBe(3000); // 120.000 / 40 da
    // 100.000 TL gider / 20.000 kg hasat = 5 TL/kg başabaş maliyet
    expect(f1Row.breakevenCostPerKgTry).toBe(5);

    // f2'de hasat ve gelir yok -> breakeven ve profitMargin null dönmeli
    const f2Row = report.fieldRows.find((r) => r.fieldId === 'f2')!;
    expect(f2Row.breakevenCostPerKgTry).toBeNull();
    expect(f2Row.profitMarginPercent).toBeNull();
    expect(f2Row.netProfitPerDekarTry).toBe(-500);

    // Gider dağılımı: Mazot 70.000, Gübre 60.000
    expect(report.expenseByCategory[0]).toMatchObject({
      category: 'Mazot / Yakıt',
      totalTry: 70000,
    });
  });
});
