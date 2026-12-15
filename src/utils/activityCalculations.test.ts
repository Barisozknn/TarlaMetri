import { describe, it, expect } from 'vitest';
import type { FieldActivity } from '../types';
import {
  calculateAmountPerDekar,
  calculateHarvestYield,
  calculateTotalFromPerDekar,
  distributeBulkApplication,
  getActivePhiWarning,
} from './activityCalculations';

describe('activityCalculations — Gübre, Verim, Toplu Dağıtım ve PHI Hesapları', () => {
  it('toplam gübre <-> dekara düşen gübre dönüşümünü uç değerlerle doğru hesaplar', () => {
    expect(calculateAmountPerDekar(1200, 42.5)).toBe(28.24);
    expect(calculateTotalFromPerDekar(25, 42.5)).toBe(1062.5);
    expect(calculateAmountPerDekar(0, 42.5)).toBe(0);
    expect(calculateAmountPerDekar(1200, 0)).toBe(0);
    expect(calculateTotalFromPerDekar(-5, 20)).toBe(0);
  });

  it('hasat verimini kg ve ton birimlerinde doğru kg/da olarak hesaplar', () => {
    expect(calculateHarvestYield(24500, 'kg', 42.5)).toEqual({
      totalYieldKg: 24500,
      yieldPerDekarKg: 576.47,
    });
    expect(calculateHarvestYield(18.5, 'ton', 37)).toEqual({
      totalYieldKg: 18500,
      yieldPerDekarKg: 500,
    });
    expect(calculateHarvestYield(0, 'kg', 40)).toEqual({
      totalYieldKg: 0,
      yieldPerDekarKg: 0,
    });
  });

  it('toplu gübrelemeyi "total" modunda tarlaların dekar oranına göre kuruş/gram şaşmadan dağıtır', () => {
    const fields = [
      { id: 'f1', calculatedAreaDekar: 20 },
      { id: 'f2', calculatedAreaDekar: 30 },
      { id: 'f3', calculatedAreaDekar: 50 },
    ];

    const dist = distributeBulkApplication(fields, 2500, 'total', 40000);
    expect(dist).toHaveLength(3);
    expect(dist[0]).toEqual({
      fieldId: 'f1',
      totalAmount: 500,
      amountPerDekar: 25,
      costShare: 8000,
    });
    expect(dist[1]).toEqual({
      fieldId: 'f2',
      totalAmount: 750,
      amountPerDekar: 25,
      costShare: 12000,
    });
    expect(dist[2]).toEqual({
      fieldId: 'f3',
      totalAmount: 1250,
      amountPerDekar: 25,
      costShare: 20000,
    });

    // Ondalıklı bölünmeyen toplamda yuvarlama farkı son tarlada dengelenmeli
    const oddDist = distributeBulkApplication(
      [
        { id: 'a', calculatedAreaDekar: 10 },
        { id: 'b', calculatedAreaDekar: 10 },
        { id: 'c', calculatedAreaDekar: 10 },
      ],
      100,
      'total',
    );
    const sumTotal = oddDist.reduce((s, d) => s + d.totalAmount, 0);
    expect(sumTotal).toBeCloseTo(100, 2);
  });

  it('toplu gübrelemeyi "perDekar" modunda her tarlanın kendi alanıyla çarpar', () => {
    const dist = distributeBulkApplication(
      [
        { id: 'f1', calculatedAreaDekar: 12.5 },
        { id: 'f2', calculatedAreaDekar: 27.5 },
      ],
      20,
      'perDekar',
    );

    expect(dist[0].totalAmount).toBe(250);
    expect(dist[0].amountPerDekar).toBe(20);
    expect(dist[1].totalAmount).toBe(550);
    expect(dist[1].amountPerDekar).toBe(20);
  });

  it('PHI hasat bekleme süresini hesaplar, en geç biten ilacı seçer ve süre dolunca null döndürür', () => {
    const activities: FieldActivity[] = [
      {
        id: 'a1',
        fieldId: 'f1',
        activityType: 'pesticide',
        date: '2026-06-01',
        pesticideDetails: {
          productName: 'Pas İlacı A',
          category: 'Fungusit',
          phiDays: 14, // 2026-06-15'e kadar
        },
        createdAt: '2026-06-01T00:00:00Z',
        updatedAt: '2026-06-01T00:00:00Z',
      },
      {
        id: 'a2',
        fieldId: 'f1',
        activityType: 'pesticide',
        date: '2026-06-05',
        pesticideDetails: {
          productName: 'Süne İlacı B',
          category: 'İnsektisit',
          phiDays: 21, // 2026-06-26'ya kadar
        },
        createdAt: '2026-06-05T00:00:00Z',
        updatedAt: '2026-06-05T00:00:00Z',
      },
    ];

    // 10 Haziran'da Süne İlacı B (26 Haziran -> 16 gün kaldı) baskın olmalı
    const warn = getActivePhiWarning(activities, new Date(2026, 5, 10));
    expect(warn).not.toBeNull();
    expect(warn?.productName).toBe('Süne İlacı B');
    expect(warn?.remainingDays).toBe(16);
    expect(warn?.safeHarvestDate).toBe('2026-06-26');

    // 26 Haziran veya sonrası: bekleme süresi doldu -> null
    expect(getActivePhiWarning(activities, new Date(2026, 5, 26))).toBeNull();
    expect(getActivePhiWarning(activities, new Date(2026, 6, 1))).toBeNull();
  });
});
