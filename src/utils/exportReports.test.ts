import { describe, it, expect } from 'vitest';
import type { Field, SoilAnalysis } from '../types';
import {
  buildFinanceCsv,
  buildHistoryCsv,
  buildPrintableFertilizerPrescriptionHtml,
  buildPrintableReportHtml,
} from './exportReports';
import { generateFertilizerAdvice } from './fertilizerAdvisor';
import {
  DEFAULT_HISTORY_FILTER,
  type ReportAnalyticsSummary,
  type UnifiedTimelineEntry,
} from './historyFilter';

const turkishEntries: UnifiedTimelineEntry[] = [
  {
    id: 'e1',
    entryType: 'fertilizer',
    date: '2026-03-15',
    fieldId: 'f1',
    fieldName: 'Çığlık Köyü Şeker Pancarı Tarlası',
    fieldAreaDekar: 42.5,
    cropName: 'Şeker Pancarı',
    seasonLabel: '2025-2026 Sezonu',
    title: 'Gübreleme — Üre (%46 N)',
    summary: '1.000 kg (23,53 kg/da) • Üst Gübreleme',
    cost: 18500,
    notes: 'İçeriçumra; öğleden önce "rüzgarsız" havada atıldı',
  },
];

const sampleAnalytics: ReportAnalyticsSummary = {
  totalRecords: 1,
  totalCostTry: 18500,
  totalHarvestKg: 0,
  averageYieldPerDekarKg: 0,
  fertilizerSummary: [
    {
      fertilizerType: 'Üre (%46 N)',
      unit: 'kg',
      totalAmount: 1000,
      applicationCount: 1,
    },
  ],
  yieldComparisons: [],
  rotations: [],
};

describe('exportReports — Türkçe Karakter Destekli CSV & Yazdırılabilir PDF Rapor Testleri', () => {
  it('UTF-8 BOM ile başlayan, noktalı virgül ayırıcılı ve Türkçe karakterli CSV üretir', () => {
    const csv = buildHistoryCsv(turkishEntries);

    // UTF-8 BOM kontrolü (Excel Türkçe karakter uyumu)
    expect(csv.startsWith('\uFEFF')).toBe(true);
    // Türkçe karakterlerin tamamı korunmalı: ğ, ş, ı, İ, ö, ü, ç
    expect(csv).toContain('Çığlık Köyü Şeker Pancarı Tarlası');
    expect(csv).toContain('Üre (%46 N)');
    expect(csv).toContain('Tarih;Tarla Adı;Alan (Dekar);İşlem Türü');
    // İçinde ; ve " geçen not alanı doğru escape edilmeli
    expect(csv).toContain('"İçeriçumra; öğleden önce ""rüzgarsız"" havada atıldı"');
  });

  it('yazdırılabilir PDF HTML raporu özet verileri, aktif filtreleri ve notları güvenli biçimde içerir', () => {
    const html = buildPrintableReportHtml(
      turkishEntries,
      sampleAnalytics,
      {
        ...DEFAULT_HISTORY_FILTER,
        startDate: '2026-01-01',
        endDate: '2026-12-31',
        fieldIds: ['f1'],
        types: ['fertilizer'],
        cropName: 'Şeker Pancarı',
      },
      [
        {
          id: 'f1',
          customName: 'Çığlık Köyü Şeker Pancarı Tarlası',
          ownershipType: 'own',
          color: '#16a34a',
          calculatedAreaDekar: 42.5,
          geometry: {
            type: 'Polygon',
            coordinates: [[[32.5, 37.87], [32.51, 37.87], [32.51, 37.88], [32.5, 37.87]]],
          },
          center: [32.505, 37.875],
          createdAt: '2026-01-01T00:00:00Z',
          updatedAt: '2026-01-01T00:00:00Z',
        },
      ],
    );

    expect(html).toContain('<!doctype html>');
    expect(html).toContain('TarlaMetri — Tarla Geçmişi');
    expect(html).toContain('2026-01-01 — 2026-12-31');
    expect(html).toContain('Tarlalar: Çığlık Köyü Şeker Pancarı Tarlası');
    expect(html).toContain('İşlem Türleri: Gübreleme');
    expect(html).toContain('Ürün: Şeker Pancarı');
    expect(html).toContain('Üre (%46 N)');
    expect(html).toContain('Not: İçeriçumra');
  });

  it('Gelir-Gider CSV çıktısını UTF-8 BOM ve Türkçe karakterlerle üretir', () => {
    const csv = buildFinanceCsv(
      [
        {
          id: 'fin-1',
          fieldId: 'f1',
          recordType: 'income',
          category: 'Ürün Satışı',
          date: '2026-07-05',
          amountTry: 207200,
          quantity: 18500,
          unit: 'kg',
          unitPriceTry: 11.2,
          counterparty: 'TMO Çumra Şubesi',
          notes: 'Buğday satışı — peşin ödeme',
          createdAt: '2026-07-05T00:00:00Z',
          updatedAt: '2026-07-05T00:00:00Z',
        },
      ],
      [
        {
          id: 'f1',
          customName: 'Çığlık Şeker Tarlası',
          ownershipType: 'own',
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
      ],
    );

    expect(csv.startsWith('\uFEFF')).toBe(true);
    expect(csv).toContain('Ürün Satışı');
    expect(csv).toContain('Çığlık Şeker Tarlası');
    expect(csv).toContain('TMO Çumra Şubesi');
  });

  it('Faz 3: Gübreleme & Islah reçetesini yazdırılabilir A4 HTML olarak eksiksiz üretir', () => {
    const field: Field = {
      id: 'f-edirne',
      customName: 'Tosba Çayırı (189/1)',
      ownershipType: 'own',
      color: '#eab308',
      calculatedAreaDekar: 25,
      geometry: {
        type: 'Polygon',
        coordinates: [[[26.55, 41.67], [26.56, 41.67], [26.56, 41.68], [26.55, 41.67]]],
      },
      center: [26.555, 41.675],
      createdAt: '2026-01-01T00:00:00Z',
      updatedAt: '2026-01-01T00:00:00Z',
    };
    const analysis: SoilAnalysis = {
      id: 'soil-1',
      fieldId: 'f-edirne',
      analysisDate: '2026-03-10',
      ph: 7.4,
      organicMatterPercent: 1.5,
      phosphorus: 4.5,
      potassium: 45,
      limePercent: 10,
      salinityEc: 0.8,
      texture: 'Killi-Tınlı',
      microElements: { B: 0.35 },
      createdAt: '2026-03-10T00:00:00Z',
      updatedAt: '2026-03-10T00:00:00Z',
    };
    const report = generateFertilizerAdvice({
      analysis,
      cropName: 'Kanola',
      irrigationMode: 'dry',
      provinceName: 'Edirne',
      areaDekar: field.calculatedAreaDekar,
    });
    const html = buildPrintableFertilizerPrescriptionHtml({ field, analysis, report });

    expect(html).toContain('TarlaMetri — Bilimsel Gübreleme');
    expect(html).toContain('Tosba Çayırı (189/1)');
    expect(html).toContain('Kanola');
    expect(html).toContain('Amonyum Sülfat');
    expect(html).toContain('çuval (50 kg)');
    expect(html).toContain('Bor (B — Sıcak Su)');
  });
});
