import { describe, it, expect } from 'vitest';
import ExcelJS from 'exceljs';
import type { CropSeason, Field, FieldActivity, FinancialRecord, SoilAnalysis } from '../types';
import {
  buildFinanceExcelBuffer,
  buildReportsExcelBuffer,
} from './excelExportService';
import {
  DEFAULT_HISTORY_FILTER,
  buildUnifiedTimeline,
  computeReportAnalytics,
} from './historyFilter';
import { calculateNpkBudgetByField } from './npkCalculator';
import {
  buildFinancePdfDocDefinition,
  buildReportsPdfDocDefinition,
  generateFinancePdfBlob,
  generateReportsPdfBlob,
} from './pdfExportService';
import { calculateProfitability } from './profitCalculator';
import { computeMonthlyFinanceBreakdown } from './reportExportTypes';

const sampleFields: Field[] = [
  {
    id: 'f1',
    customName: 'Çığlık Köyü Tarlası',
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
    customName: 'Dere Boyu Parseli',
    ownershipType: 'rented',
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

const sampleSeasons: CropSeason[] = [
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
  {
    id: 's2',
    fieldId: 'f2',
    seasonLabel: '2025-2026 Sezonu',
    cropName: 'Ayçiçeği',
    plantingDate: '2026-04-10',
    status: 'active',
    createdAt: '2026-04-10T00:00:00Z',
    updatedAt: '2026-04-10T00:00:00Z',
  },
];

const sampleFinancialRecords: FinancialRecord[] = [
  {
    id: 'fin-1',
    fieldId: 'f1',
    seasonId: 's1',
    recordType: 'expense',
    category: 'Gübre',
    date: '2026-03-10',
    amountTry: 80000,
    quantity: 1000,
    unit: 'kg',
    unitPriceTry: 80,
    counterparty: '=HYPERLINK("http://evil.test","Tıkla")',
    notes: '+Formül enjeksiyon testi',
    createdAt: '2026-03-10T00:00:00Z',
    updatedAt: '2026-03-10T00:00:00Z',
  },
  {
    id: 'fin-2',
    fieldId: 'f1',
    seasonId: 's1',
    recordType: 'income',
    category: 'Ürün Satışı',
    date: '2026-07-05',
    amountTry: 220000,
    quantity: 20000,
    unit: 'kg',
    unitPriceTry: 11,
    counterparty: 'TMO Çumra Şubesi',
    notes: 'Peşin tahsilat',
    createdAt: '2026-07-05T00:00:00Z',
    updatedAt: '2026-07-05T00:00:00Z',
  },
  {
    id: 'fin-3',
    recordType: 'expense',
    category: 'Mazot / Akaryakıt',
    date: '2026-04-12',
    amountTry: 25000,
    createdAt: '2026-04-12T00:00:00Z',
    updatedAt: '2026-04-12T00:00:00Z',
  },
];

const sampleActivities: FieldActivity[] = [
  {
    id: 'act-1',
    fieldId: 'f1',
    seasonId: 's1',
    activityType: 'fertilizer',
    date: '2026-03-10',
    cost: 18500,
    fertilizerDetails: {
      fertilizerType: 'Üre (%46 N)',
      totalAmount: 1000,
      unit: 'kg',
      amountPerDekar: 25,
      applicationStage: 'Üst Gübreleme',
    },
    notes: 'Rüzgarsız havada atıldı',
    createdAt: '2026-03-10T00:00:00Z',
    updatedAt: '2026-03-10T00:00:00Z',
  },
  {
    id: 'act-2',
    fieldId: 'f1',
    seasonId: 's1',
    activityType: 'pesticide',
    date: '2026-04-18',
    cost: 6400,
    pesticideDetails: {
      productName: 'Mustang Herbisit',
      category: 'Herbisit (Ot İlacı)',
      dosagePerDekar: '60 ml/da',
      targetPest: 'Geniş yapraklı yabancı otlar',
    },
    createdAt: '2026-04-18T00:00:00Z',
    updatedAt: '2026-04-18T00:00:00Z',
  },
  {
    id: 'act-3',
    fieldId: 'f1',
    seasonId: 's1',
    activityType: 'harvest',
    date: '2026-06-25',
    harvestDetails: {
      totalYieldKg: 20000,
      yieldPerDekarKg: 500,
      moistureOrQuality: '%12.5 nem',
    },
    createdAt: '2026-06-25T00:00:00Z',
    updatedAt: '2026-06-25T00:00:00Z',
  },
];

const sampleSoilAnalyses: SoilAnalysis[] = [
  {
    id: 'soil-1',
    fieldId: 'f1',
    analysisDate: '2026-02-20',
    ph: 7.5,
    organicMatterPercent: 1.6,
    phosphorus: 5.2,
    potassium: 48,
    limePercent: 11,
    salinityEc: 0.7,
    texture: 'Killi-Tınlı',
    createdAt: '2026-02-20T00:00:00Z',
    updatedAt: '2026-02-20T00:00:00Z',
  },
];

describe('excelExportService & pdfExportService — Gerçek .xlsx ve .pdf Üretimi', () => {
  it('computeMonthlyFinanceBreakdown kayıtları ay bazında kronolojik toplar', () => {
    const monthly = computeMonthlyFinanceBreakdown(sampleFinancialRecords);
    expect(monthly.map((m) => m.monthKey)).toEqual(['2026-03', '2026-04', '2026-07']);
    expect(monthly[0]).toMatchObject({
      label: 'Mar 2026',
      incomeTry: 0,
      expenseTry: 80000,
      netTry: -80000,
    });
    expect(monthly[2]).toMatchObject({
      label: 'Tem 2026',
      incomeTry: 220000,
      expenseTry: 0,
      netTry: 220000,
    });
  });

  it('Gelir-Gider Excel (.xlsx) 4 sekmeli, canlı SUM formüllü ve formül enjeksiyonuna karşı güvenli çalışma kitabı üretir', async () => {
    const report = calculateProfitability(
      sampleFields,
      sampleSeasons,
      sampleFinancialRecords,
    );
    const buffer = await buildFinanceExcelBuffer({
      report,
      records: sampleFinancialRecords,
      fields: sampleFields,
      dateRangeLabel: '01.01.2026 — 31.12.2026',
      filterBadges: ['Dönem: 2026', 'Kapsam: Tüm Tarlalar'],
      farmName: 'Özkan Tarım İşletmesi',
    });

    const wb = new ExcelJS.Workbook();
    await wb.xlsx.load(buffer as ArrayBuffer);

    expect(wb.worksheets.map((ws) => ws.name)).toEqual([
      'Genel Özet',
      'Tarla Kârlılığı',
      'Kategori ve Aylık',
      'Tüm Hareketler',
    ]);

    // Genel Özet banner'da işletme adı yer almalı
    const summarySheet = wb.getWorksheet('Genel Özet')!;
    expect(String(summarySheet.getCell('A1').value)).toContain('Özkan Tarım İşletmesi');

    // Tarla Kârlılığı sekmesinde TOPLAM satırında canlı SUM formülü olmalı
    const fieldSheet = wb.getWorksheet('Tarla Kârlılığı')!;
    let foundSumFormula = false;
    fieldSheet.eachRow((row) => {
      row.eachCell((cell) => {
        const val = cell.value as { formula?: string } | null;
        if (val && typeof val === 'object' && typeof val.formula === 'string' && val.formula.startsWith('SUM(')) {
          foundSumFormula = true;
        }
      });
    });
    expect(foundSumFormula).toBe(true);

    // Tüm Hareketler sekmesinde formül enjeksiyonu tek tırnak ile nötrlenmeli
    const ledgerSheet = wb.getWorksheet('Tüm Hareketler')!;
    const cellTexts: string[] = [];
    ledgerSheet.eachRow((row) => {
      row.eachCell((cell) => {
        if (typeof cell.value === 'string') cellTexts.push(cell.value);
      });
    });
    expect(cellTexts).toContain(`'=HYPERLINK("http://evil.test","Tıkla")`);
    expect(cellTexts).toContain(`'+Formül enjeksiyon testi`);
    expect(cellTexts).toContain('Çığlık Köyü Tarlası');
  });

  it('Gelir-Gider Excel bölüm seçimlerine göre yalnızca istenen sekmeleri üretir', async () => {
    const report = calculateProfitability(
      sampleFields,
      sampleSeasons,
      sampleFinancialRecords,
    );
    const buffer = await buildFinanceExcelBuffer({
      report,
      records: sampleFinancialRecords,
      fields: sampleFields,
      dateRangeLabel: 'Tüm Zamanlar',
      sections: {
        summaryAndProfitability: true,
        categoryAndMonthly: false,
        detailedLedger: false,
      },
    });

    const wb = new ExcelJS.Workbook();
    await wb.xlsx.load(buffer as ArrayBuffer);
    expect(wb.worksheets.map((ws) => ws.name)).toEqual([
      'Genel Özet',
      'Tarla Kârlılığı',
    ]);
  });

  it('Raporlar & İstatistik Excel (.xlsx) 6 sekmeyi, Saf NPK bütçesini ve canlı SUM formüllerini üretir', async () => {
    const entries = buildUnifiedTimeline(
      sampleFields,
      sampleSeasons,
      sampleActivities,
      sampleSoilAnalyses,
    );
    const analytics = computeReportAnalytics(
      entries,
      sampleFields,
      sampleSeasons,
      DEFAULT_HISTORY_FILTER,
    );
    const npkReport = calculateNpkBudgetByField(sampleActivities, sampleFields);

    const buffer = await buildReportsExcelBuffer({
      entries,
      analytics,
      npkReport,
      criteria: DEFAULT_HISTORY_FILTER,
      fields: sampleFields,
      farmName: 'Özkan Tarım',
    });

    const wb = new ExcelJS.Workbook();
    await wb.xlsx.load(buffer as ArrayBuffer);

    expect(wb.worksheets.map((ws) => ws.name)).toEqual([
      'Genel Özet',
      'Saf NPK Bütçesi',
      'Gübre ve İlaç Özeti',
      'Verim Karşılaştırması',
      'Ürün Rotasyonu',
      'Kronolojik İşlemler',
    ]);

    const npkSheet = wb.getWorksheet('Saf NPK Bütçesi')!;
    let foundNpkFormula = false;
    let foundFieldName = false;
    npkSheet.eachRow((row) => {
      row.eachCell((cell) => {
        if (cell.value === 'Çığlık Köyü Tarlası') foundFieldName = true;
        const val = cell.value as { formula?: string } | null;
        if (val && typeof val === 'object' && typeof val.formula === 'string' && val.formula.startsWith('SUM(')) {
          foundNpkFormula = true;
        }
      });
    });
    expect(foundFieldName).toBe(true);
    expect(foundNpkFormula).toBe(true);
  });

  it('Gelir-Gider ve Raporlar PDF doküman tanımları Türkçe metin, işletme adı ve vektör grafik içerir ve gerçek %PDF- dosyası üretir', async () => {
    const report = calculateProfitability(
      sampleFields,
      sampleSeasons,
      sampleFinancialRecords,
    );
    const financePayload = {
      report,
      records: sampleFinancialRecords,
      fields: sampleFields,
      dateRangeLabel: 'Tüm Zamanlar',
      farmName: 'Özkan Tarım',
    };

    const financeDocDef = buildFinancePdfDocDefinition(financePayload);
    const financeJson = JSON.stringify(financeDocDef);
    expect(financeJson).toContain('ÖZKAN TARIM  •  TARLAMETRİ');
    expect(financeJson).toContain('TOPLAM GELİR');
    expect(financeJson).toContain('Çığlık Köyü Tarlası');
    expect(financeJson).toContain('"canvas"');
    expect(financeJson).toContain('Aylık Nakit Akışı');

    const readBlobHeader = (blob: Blob, length: number): Promise<string> =>
      new Promise((resolve, reject) => {
        const reader = new FileReader();
        reader.onload = () => {
          const bytes = new Uint8Array(reader.result as ArrayBuffer).slice(0, length);
          resolve(new TextDecoder('ascii').decode(bytes));
        };
        reader.onerror = () => reject(reader.error);
        reader.readAsArrayBuffer(blob);
      });

    const financeBlob = await generateFinancePdfBlob(financePayload);
    expect(financeBlob.type).toBe('application/pdf');
    expect(financeBlob.size).toBeGreaterThan(1000);
    expect(await readBlobHeader(financeBlob, 5)).toBe('%PDF-');

    const entries = buildUnifiedTimeline(
      sampleFields,
      sampleSeasons,
      sampleActivities,
      sampleSoilAnalyses,
    );
    const analytics = computeReportAnalytics(
      entries,
      sampleFields,
      sampleSeasons,
      DEFAULT_HISTORY_FILTER,
    );
    const npkReport = calculateNpkBudgetByField(sampleActivities, sampleFields);
    const reportsPayload = {
      entries,
      analytics,
      npkReport,
      criteria: DEFAULT_HISTORY_FILTER,
      fields: sampleFields,
      farmName: 'Özkan Tarım',
    };

    const reportsDocDef = buildReportsPdfDocDefinition(reportsPayload);
    const reportsJson = JSON.stringify(reportsDocDef);
    expect(reportsJson).toContain('Saf NPK Gübre Bütçesi');
    expect(reportsJson).toContain('Mustang Herbisit');
    expect(reportsJson).toContain('pH: 7.5');
    expect(reportsJson).toContain('Org. Madde: %1.6');
    expect(reportsJson).toContain('"canvas"');

    const reportsBlob = await generateReportsPdfBlob(reportsPayload);
    expect(reportsBlob.type).toBe('application/pdf');
    expect(reportsBlob.size).toBeGreaterThan(1000);
    expect(await readBlobHeader(reportsBlob, 5)).toBe('%PDF-');
  });
});
