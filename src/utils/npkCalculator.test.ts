import { describe, it, expect } from 'vitest';
import type { Field, FieldActivity } from '../types';
import {
  calculateNpkBudget,
  calculateNpkBudgetByField,
  parseFertilizerNpkRatio,
} from './npkCalculator';

const sampleField: Field = {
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
  createdAt: '2026-01-01T00:00:00Z',
  updatedAt: '2026-01-01T00:00:00Z',
};

describe('npkCalculator — Saf Azot (N), Fosfor (P₂O₅) ve Potasyum (K₂O) Hesaplama', () => {
  it('standart katalog gübreleri ve özel formüllü gübre oranlarını doğru ayrıştırır', () => {
    expect(parseFertilizerNpkRatio('Üre (%46 N)')).toEqual({ n: 46, p: 0, k: 0 });
    expect(parseFertilizerNpkRatio('DAP (18-46-0)')).toEqual({ n: 18, p: 46, k: 0 });
    expect(parseFertilizerNpkRatio('20-20-0 Kompoze')).toEqual({ n: 20, p: 20, k: 0 });
    expect(parseFertilizerNpkRatio('15-15-15 Kompoze')).toEqual({ n: 15, p: 15, k: 15 });
    expect(parseFertilizerNpkRatio('Amonyum Nitrat / CAN (%26)')).toEqual({ n: 26, p: 0, k: 0 });
    expect(parseFertilizerNpkRatio('Potasyum Sülfat (%50 K2O)')).toEqual({ n: 0, p: 0, k: 50 });
    expect(parseFertilizerNpkRatio('Özel 13-24-12 Taban')).toEqual({ n: 13, p: 24, k: 12 });
    expect(parseFertilizerNpkRatio('13-24-12 + SO3 + Zn (Süper Kompoze)')).toEqual({ n: 13, p: 24, k: 12 });
    expect(parseFertilizerNpkRatio('20-20-0 + SO3 (Kükürtlü Kompoze)')).toEqual({ n: 20, p: 20, k: 0 });
    expect(parseFertilizerNpkRatio('Potasyum Klorür / MOP (%60 K2O)')).toEqual({ n: 0, p: 0, k: 60 });
    expect(parseFertilizerNpkRatio('UAN-32 (Sıvı %32 N)')).toEqual({ n: 32, p: 0, k: 0 });
    expect(parseFertilizerNpkRatio('%33 Amonyum Nitrat')).toEqual({ n: 33, p: 0, k: 0 });
    expect(parseFertilizerNpkRatio('Sıvı Humik / Fulvik Asit')).toBeNull();
  });

  it('UAN-32 sıvı gübrede 1,32 kg/L yoğunluk dönüşümünü uygular', () => {
    const uanActs: FieldActivity[] = [
      {
        id: 'a-uan',
        fieldId: 'f-1',
        activityType: 'fertilizer',
        date: '2026-04-01',
        fertilizerDetails: {
          fertilizerType: 'UAN-32 (Sıvı %32 N)',
          totalAmount: 100, // 100 L * 1.32 = 132 kg * 0.32 = 42.24 kg saf N
          unit: 'litre',
          amountPerDekar: 5,
        },
        createdAt: '2026-04-01T00:00:00Z',
        updatedAt: '2026-04-01T00:00:00Z',
      },
    ];
    const summary = calculateNpkBudget(uanActs, 10);
    expect(summary.totalNitrogenKg).toBe(42.24);
    expect(summary.nitrogenPerDekarKg).toBe(4.22);
  });

  it('bir tarlaya atılan DAP + Üre + organik gübre için saf N, P₂O₅, K₂O (kg/da ve toplam kg) hesaplar', () => {
    // 20 dekar tarla:
    // 1) 400 kg DAP (18-46-0) => 72 kg N, 184 kg P2O5
    // 2) 0.4 ton (400 kg) Üre (%46 N) => 184 kg N
    // 3) 200 kg 15-15-15 => 30 kg N, 30 kg P2O5, 30 kg K2O
    // 4) 10 litre Humik Asit => NPK dışı (unclassified)
    // Toplam: N = 286 kg (14.3 kg/da), P = 214 kg (10.7 kg/da), K = 30 kg (1.5 kg/da)
    const acts: FieldActivity[] = [
      {
        id: 'a-1',
        fieldId: 'f-1',
        activityType: 'fertilizer',
        date: '2025-10-20',
        fertilizerDetails: {
          fertilizerType: 'DAP (18-46-0)',
          totalAmount: 400,
          unit: 'kg',
          amountPerDekar: 20,
        },
        createdAt: '2025-10-20T00:00:00Z',
        updatedAt: '2025-10-20T00:00:00Z',
      },
      {
        id: 'a-2',
        fieldId: 'f-1',
        activityType: 'fertilizer',
        date: '2026-03-01',
        fertilizerDetails: {
          fertilizerType: 'Üre (%46 N)',
          totalAmount: 0.4,
          unit: 'ton',
          amountPerDekar: 0.02,
        },
        createdAt: '2026-03-01T00:00:00Z',
        updatedAt: '2026-03-01T00:00:00Z',
      },
      {
        id: 'a-3',
        fieldId: 'f-1',
        activityType: 'fertilizer',
        date: '2026-03-20',
        fertilizerDetails: {
          fertilizerType: '15-15-15 Kompoze',
          totalAmount: 200,
          unit: 'kg',
          amountPerDekar: 10,
        },
        createdAt: '2026-03-20T00:00:00Z',
        updatedAt: '2026-03-20T00:00:00Z',
      },
      {
        id: 'a-4',
        fieldId: 'f-1',
        activityType: 'fertilizer',
        date: '2026-04-01',
        fertilizerDetails: {
          fertilizerType: 'Sıvı Humik / Fulvik Asit',
          totalAmount: 10,
          unit: 'litre',
          amountPerDekar: 0.5,
        },
        createdAt: '2026-04-01T00:00:00Z',
        updatedAt: '2026-04-01T00:00:00Z',
      },
    ];

    const summary = calculateNpkBudget(acts, sampleField.calculatedAreaDekar);
    expect(summary.totalNitrogenKg).toBe(286);
    expect(summary.totalPhosphorusKg).toBe(214);
    expect(summary.totalPotassiumKg).toBe(30);
    expect(summary.nitrogenPerDekarKg).toBe(14.3);
    expect(summary.phosphorusPerDekarKg).toBe(10.7);
    expect(summary.potassiumPerDekarKg).toBe(1.5);
    expect(summary.applicationCount).toBe(3);
    expect(summary.unclassifiedCount).toBe(1);
    expect(summary.unclassifiedNames).toEqual(['Sıvı Humik / Fulvik Asit']);

    const byField = calculateNpkBudgetByField(acts, [sampleField]);
    expect(byField.rows).toHaveLength(1);
    expect(byField.rows[0].fieldName).toBe('Dere Boyu Tarla');
    expect(byField.totals.nitrogenPerDekarKg).toBe(14.3);
  });

  it('Faz 3 (P3-3): gübre adındaki tarih kalıplarını (15.05.26, 12/04/25) yanlışlıkla N-P-K oranı saymaz', () => {
    expect(parseFertilizerNpkRatio('Hümik Asit 15.05.26')).toBeNull();
    expect(parseFertilizerNpkRatio('Deniz Yosunu 12/04/25')).toBeNull();
    expect(parseFertilizerNpkRatio('Organik Sıvı 15.5.26')).toBeNull();
    // Gerçek nokta ayırıcılı NPK formülleri hâlâ doğru tanınmalı
    expect(parseFertilizerNpkRatio('13.24.12 Kompoze')).toEqual({ n: 13, p: 24, k: 12 });
    expect(parseFertilizerNpkRatio('20.20.0 Taban')).toEqual({ n: 20, p: 20, k: 0 });
  });
});
