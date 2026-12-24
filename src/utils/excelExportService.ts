import type ExcelJS from 'exceljs';
import { ACTIVITY_TYPE_META } from '../constants/fertilizers';
import type { TimelineEntryType } from './historyFilter';
import {
  DEFAULT_FINANCE_EXPORT_SECTIONS,
  DEFAULT_REPORTS_EXPORT_SECTIONS,
  computeMonthlyFinanceBreakdown,
  sanitizeSpreadsheetText,
  triggerBlobDownload,
  type AnalyticsReportExportPayload,
  type FinanceReportExportPayload,
} from './reportExportTypes';

const COLOR_BRAND_DARK = 'FF14532D'; // Emerald 900
const COLOR_BRAND_MID = 'FF166534'; // Emerald 800
const COLOR_BRAND_LIGHT = 'FFECFDF5'; // Emerald 50
const COLOR_ZEBRA = 'FFFAFAF9'; // Stone 50
const COLOR_TOTAL_BG = 'FFF5F5F4'; // Stone 100
const COLOR_BORDER = 'FFD6D3D1'; // Stone 300
const COLOR_INCOME_TEXT = 'FF15803D'; // Green 700
const COLOR_EXPENSE_TEXT = 'FFB91C1C'; // Red 700
const COLOR_SUBTITLE_TEXT = 'FF57534E'; // Stone 600

const CURRENCY_FMT = '#,##0.00 "₺"';
const NUMBER_2_FMT = '#,##0.00';
const NUMBER_0_FMT = '#,##0';
const PERCENT_FMT = '0.0"%"';

function getEntryTypeLabel(type: TimelineEntryType): string {
  if (type === 'soil_analysis') return 'Toprak Analizi';
  return ACTIVITY_TYPE_META[type].label;
}

async function loadExcelJs(): Promise<typeof ExcelJS> {
  const mod = await import('exceljs');
  return (mod.default ?? mod) as unknown as typeof ExcelJS;
}

function styleBannerTitle(
  sheet: ExcelJS.Worksheet,
  title: string,
  subtitle: string,
  colCount: number,
): number {
  const lastCol = Math.max(2, colCount);
  sheet.mergeCells(1, 1, 1, lastCol);
  const titleCell = sheet.getCell(1, 1);
  titleCell.value = title;
  titleCell.font = { name: 'Calibri', size: 14, bold: true, color: { argb: 'FFFFFFFF' } };
  titleCell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: COLOR_BRAND_DARK } };
  titleCell.alignment = { vertical: 'middle', horizontal: 'left', indent: 1 };
  sheet.getRow(1).height = 28;

  sheet.mergeCells(2, 1, 2, lastCol);
  const subCell = sheet.getCell(2, 1);
  subCell.value = subtitle;
  subCell.font = { name: 'Calibri', size: 10, italic: true, color: { argb: COLOR_SUBTITLE_TEXT } };
  subCell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: COLOR_BRAND_LIGHT } };
  subCell.alignment = { vertical: 'middle', horizontal: 'left', indent: 1 };
  sheet.getRow(2).height = 20;

  return 4; // İlk tablo başlık satırı (3. satır boş nefes alma satırı)
}

function styleHeaderRow(row: ExcelJS.Row): void {
  row.height = 24;
  row.eachCell((cell) => {
    cell.font = { name: 'Calibri', size: 10, bold: true, color: { argb: 'FFFFFFFF' } };
    cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: COLOR_BRAND_MID } };
    cell.alignment = { vertical: 'middle', horizontal: 'left', wrapText: true };
    cell.border = {
      top: { style: 'thin', color: { argb: COLOR_BRAND_DARK } },
      bottom: { style: 'medium', color: { argb: COLOR_BRAND_DARK } },
      left: { style: 'thin', color: { argb: COLOR_BORDER } },
      right: { style: 'thin', color: { argb: COLOR_BORDER } },
    };
  });
}

function styleDataRow(row: ExcelJS.Row, isAlternate: boolean): void {
  row.height = 20;
  row.eachCell({ includeEmpty: true }, (cell) => {
    cell.font = { name: 'Calibri', size: 10, color: { argb: 'FF1C1917' } };
    if (isAlternate) {
      cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: COLOR_ZEBRA } };
    }
    cell.alignment = { vertical: 'middle', wrapText: true };
    cell.border = {
      top: { style: 'hair', color: { argb: COLOR_BORDER } },
      bottom: { style: 'hair', color: { argb: COLOR_BORDER } },
      left: { style: 'hair', color: { argb: COLOR_BORDER } },
      right: { style: 'hair', color: { argb: COLOR_BORDER } },
    };
  });
}

function styleTotalRow(row: ExcelJS.Row): void {
  row.height = 23;
  row.eachCell({ includeEmpty: true }, (cell) => {
    cell.font = { name: 'Calibri', size: 10, bold: true, color: { argb: COLOR_BRAND_DARK } };
    cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: COLOR_TOTAL_BG } };
    cell.alignment = { vertical: 'middle' };
    cell.border = {
      top: { style: 'medium', color: { argb: COLOR_BRAND_MID } },
      bottom: { style: 'double', color: { argb: COLOR_BRAND_DARK } },
      left: { style: 'thin', color: { argb: COLOR_BORDER } },
      right: { style: 'thin', color: { argb: COLOR_BORDER } },
    };
  });
}

function applyColumnWidths(sheet: ExcelJS.Worksheet, widths: number[]): void {
  widths.forEach((w, idx) => {
    sheet.getColumn(idx + 1).width = w;
  });
}

function colLetter(colIdx1Based: number): string {
  let n = colIdx1Based;
  let letters = '';
  while (n > 0) {
    const rem = (n - 1) % 26;
    letters = String.fromCharCode(65 + rem) + letters;
    n = Math.floor((n - 1) / 26);
  }
  return letters;
}

/**
 * Gelir & Gider verilerinden çok sekmeli, stilli ve canlı =SUM() formüllü
 * gerçek Excel çalışma kitabı (.xlsx) tamponu üretir.
 */
export async function buildFinanceExcelBuffer(
  payload: FinanceReportExportPayload,
): Promise<ArrayBuffer> {
  const Excel = await loadExcelJs();
  const workbook = new Excel.Workbook();
  workbook.creator = 'TarlaMetri';
  workbook.created = new Date();

  const sections = payload.sections ?? DEFAULT_FINANCE_EXPORT_SECTIONS;
  const farmPrefix = payload.farmName?.trim()
    ? `${payload.farmName.trim()} — `
    : '';
  const createdStr = new Date().toLocaleDateString('tr-TR');
  const filterInfo =
    payload.filterBadges && payload.filterBadges.length > 0
      ? payload.filterBadges.join(' • ')
      : `Dönem: ${payload.dateRangeLabel}`;
  const subtitle = `${filterInfo} • Oluşturma: ${createdStr}`;

  const { report, records, fields } = payload;
  const fieldMap = new Map(fields.map((f) => [f.id, f.customName]));

  // 1) GENEL ÖZET SEKMESİ
  if (sections.summaryAndProfitability) {
    const summarySheet = workbook.addWorksheet('Genel Özet');
    let rowNum = styleBannerTitle(
      summarySheet,
      `${farmPrefix}TarlaMetri — Gelir, Gider ve Kârlılık Özeti`,
      subtitle,
      4,
    );

    const kpiHeader = summarySheet.getRow(rowNum);
    kpiHeader.values = ['Gösterge', 'Değer', 'Birim', 'Açıklama'];
    styleHeaderRow(kpiHeader);
    rowNum += 1;

    const kpiRows: [string, number, string, string, string][] = [
      ['Toplam Gelir', report.totalIncomeTry, 'TL', 'Filtrelenen dönem toplam satış ve destek gelirleri', CURRENCY_FMT],
      ['Toplam Gider', report.totalExpenseTry, 'TL', 'Filtrelenen dönem tüm tarımsal ve genel giderler', CURRENCY_FMT],
      ['Net Kâr / Zarar', report.netProfitTry, 'TL', 'Toplam Gelir − Toplam Gider', CURRENCY_FMT],
      ['Dekara Net Kazanç', report.avgNetProfitPerDekarTry, 'TL/da', `${report.totalTrackedDekar.toLocaleString('tr-TR')} dekar üzerinden ortalama`, CURRENCY_FMT],
      ['Toplam Hareket Sayısı', records.length, 'Kayıt', 'Filtre kapsamındaki gelir ve gider hareketi', NUMBER_0_FMT],
    ];

    kpiRows.forEach(([label, val, unit, desc, numFmt], idx) => {
      const r = summarySheet.getRow(rowNum);
      r.values = [label, val, unit, desc];
      styleDataRow(r, idx % 2 === 1);
      const valCell = r.getCell(2);
      valCell.numFmt = numFmt;
      valCell.alignment = { horizontal: 'right', vertical: 'middle' };
      valCell.font = {
        name: 'Calibri',
        size: 10,
        bold: true,
        color: {
          argb:
            label === 'Toplam Gelir'
              ? COLOR_INCOME_TEXT
              : label === 'Toplam Gider'
                ? COLOR_EXPENSE_TEXT
                : label === 'Net Kâr / Zarar'
                  ? val >= 0
                    ? COLOR_INCOME_TEXT
                    : COLOR_EXPENSE_TEXT
                  : 'FF1C1917',
        },
      };
      rowNum += 1;
    });

    applyColumnWidths(summarySheet, [26, 20, 12, 46]);
    summarySheet.views = [{ state: 'frozen', ySplit: 4 }];

    // 2) TARLA BAZLI KÂRLILIK SEKMESİ
    const fieldSheet = workbook.addWorksheet('Tarla Kârlılığı');
    const fHeaderIdx = styleBannerTitle(
      fieldSheet,
      `${farmPrefix}Tarla Bazlı Kârlılık ve 1 kg Başabaş Maliyet`,
      subtitle,
      8,
    );
    const fHeader = fieldSheet.getRow(fHeaderIdx);
    fHeader.values = [
      'Tarla Adı',
      'Alan (da)',
      'Toplam Gelir (₺)',
      'Toplam Gider (₺)',
      'Net Kâr / Zarar (₺)',
      'Dekara Net (₺/da)',
      'Hasat (kg)',
      '1 kg Maliyet (₺/kg)',
    ];
    styleHeaderRow(fHeader);

    const dataStart = fHeaderIdx + 1;
    report.fieldRows.forEach((row, idx) => {
      const r = fieldSheet.getRow(dataStart + idx);
      r.values = [
        sanitizeSpreadsheetText(row.fieldName),
        row.areaDekar,
        row.totalIncomeTry,
        row.totalExpenseTry,
        row.netProfitTry,
        row.netProfitPerDekarTry,
        row.totalHarvestKg,
        row.breakevenCostPerKgTry ?? null,
      ];
      styleDataRow(r, idx % 2 === 1);
      r.getCell(2).numFmt = NUMBER_2_FMT;
      r.getCell(3).numFmt = CURRENCY_FMT;
      r.getCell(4).numFmt = CURRENCY_FMT;
      r.getCell(5).numFmt = CURRENCY_FMT;
      r.getCell(6).numFmt = CURRENCY_FMT;
      r.getCell(7).numFmt = NUMBER_0_FMT;
      if (row.breakevenCostPerKgTry !== null) {
        r.getCell(8).numFmt = CURRENCY_FMT;
      } else {
        r.getCell(8).value = '—';
        r.getCell(8).alignment = { horizontal: 'center', vertical: 'middle' };
      }
      r.getCell(5).font = {
        name: 'Calibri',
        size: 10,
        bold: true,
        color: { argb: row.netProfitTry >= 0 ? COLOR_INCOME_TEXT : COLOR_EXPENSE_TEXT },
      };
    });

    if (report.fieldRows.length > 0) {
      const dataEnd = dataStart + report.fieldRows.length - 1;
      const totRow = fieldSheet.getRow(dataEnd + 1);
      totRow.values = [
        'TOPLAM',
        { formula: `SUM(B${dataStart}:B${dataEnd})`, result: report.totalTrackedDekar },
        { formula: `SUM(C${dataStart}:C${dataEnd})`, result: report.totalIncomeTry },
        { formula: `SUM(D${dataStart}:D${dataEnd})`, result: report.totalExpenseTry },
        { formula: `SUM(E${dataStart}:E${dataEnd})`, result: report.netProfitTry },
        report.avgNetProfitPerDekarTry,
        {
          formula: `SUM(G${dataStart}:G${dataEnd})`,
          result: report.fieldRows.reduce((s, x) => s + x.totalHarvestKg, 0),
        },
        '',
      ];
      styleTotalRow(totRow);
      totRow.getCell(2).numFmt = NUMBER_2_FMT;
      totRow.getCell(3).numFmt = CURRENCY_FMT;
      totRow.getCell(4).numFmt = CURRENCY_FMT;
      totRow.getCell(5).numFmt = CURRENCY_FMT;
      totRow.getCell(6).numFmt = CURRENCY_FMT;
      totRow.getCell(7).numFmt = NUMBER_0_FMT;
    }

    fieldSheet.autoFilter = {
      from: { row: fHeaderIdx, column: 1 },
      to: { row: fHeaderIdx, column: 8 },
    };
    fieldSheet.views = [{ state: 'frozen', ySplit: fHeaderIdx }];
    applyColumnWidths(fieldSheet, [26, 12, 18, 18, 19, 18, 14, 18]);
  }

  // 3) KATEGORİ DAĞILIMI & AYLIK AKIŞ SEKMESİ
  if (sections.categoryAndMonthly) {
    const catSheet = workbook.addWorksheet('Kategori ve Aylık');
    let curRow = styleBannerTitle(
      catSheet,
      `${farmPrefix}Gider & Gelir Kategori Dağılımı ve Aylık Nakit Akışı`,
      subtitle,
      5,
    );

    const catHeader = catSheet.getRow(curRow);
    catHeader.values = ['Tür', 'Kategori', 'Kayıt Sayısı', 'Toplam Tutar (₺)', 'Pay (%)'];
    styleHeaderRow(catHeader);
    curRow += 1;

    const combinedCats = [
      ...report.expenseByCategory.map((c) => ({ type: 'Gider', ...c })),
      ...report.incomeByCategory.map((c) => ({ type: 'Gelir', ...c })),
    ];
    const catStart = curRow;
    combinedCats.forEach((c, idx) => {
      const r = catSheet.getRow(curRow);
      r.values = [c.type, sanitizeSpreadsheetText(c.category), c.count, c.totalTry, c.percent];
      styleDataRow(r, idx % 2 === 1);
      r.getCell(1).font = {
        name: 'Calibri',
        size: 10,
        bold: true,
        color: { argb: c.type === 'Gelir' ? COLOR_INCOME_TEXT : COLOR_EXPENSE_TEXT },
      };
      r.getCell(3).numFmt = NUMBER_0_FMT;
      r.getCell(4).numFmt = CURRENCY_FMT;
      r.getCell(5).numFmt = PERCENT_FMT;
      curRow += 1;
    });

    if (combinedCats.length > 0) {
      const catEnd = curRow - 1;
      const totCat = catSheet.getRow(curRow);
      totCat.values = [
        'TOPLAM',
        `${combinedCats.length} kategori`,
        { formula: `SUM(C${catStart}:C${catEnd})`, result: records.length },
        {
          formula: `SUM(D${catStart}:D${catEnd})`,
          result: combinedCats.reduce((s, c) => s + c.totalTry, 0),
        },
        '',
      ];
      styleTotalRow(totCat);
      totCat.getCell(3).numFmt = NUMBER_0_FMT;
      totCat.getCell(4).numFmt = CURRENCY_FMT;
      curRow += 2;
    }

    // Aylık Nakit Akışı Alt Tablosu
    const monthly = computeMonthlyFinanceBreakdown(records);
    if (monthly.length > 0) {
      const mHeader = catSheet.getRow(curRow);
      mHeader.values = ['Ay', 'Gelir (₺)', 'Gider (₺)', 'Net Bakiye (₺)', 'Hareket'];
      styleHeaderRow(mHeader);
      curRow += 1;
      const mStart = curRow;

      monthly.forEach((m, idx) => {
        const r = catSheet.getRow(curRow);
        r.values = [m.label, m.incomeTry, m.expenseTry, m.netTry, m.recordCount];
        styleDataRow(r, idx % 2 === 1);
        r.getCell(2).numFmt = CURRENCY_FMT;
        r.getCell(3).numFmt = CURRENCY_FMT;
        r.getCell(4).numFmt = CURRENCY_FMT;
        r.getCell(4).font = {
          name: 'Calibri',
          size: 10,
          bold: true,
          color: { argb: m.netTry >= 0 ? COLOR_INCOME_TEXT : COLOR_EXPENSE_TEXT },
        };
        r.getCell(5).numFmt = NUMBER_0_FMT;
        curRow += 1;
      });

      const mEnd = curRow - 1;
      const mTot = catSheet.getRow(curRow);
      mTot.values = [
        'TOPLAM',
        { formula: `SUM(B${mStart}:B${mEnd})`, result: report.totalIncomeTry },
        { formula: `SUM(C${mStart}:C${mEnd})`, result: report.totalExpenseTry },
        { formula: `SUM(D${mStart}:D${mEnd})`, result: report.netProfitTry },
        { formula: `SUM(E${mStart}:E${mEnd})`, result: records.length },
      ];
      styleTotalRow(mTot);
      mTot.getCell(2).numFmt = CURRENCY_FMT;
      mTot.getCell(3).numFmt = CURRENCY_FMT;
      mTot.getCell(4).numFmt = CURRENCY_FMT;
      mTot.getCell(5).numFmt = NUMBER_0_FMT;
    }

    applyColumnWidths(catSheet, [16, 26, 15, 20, 14]);
    catSheet.views = [{ state: 'frozen', ySplit: 4 }];
  }

  // 4) TÜM HAREKETLER SEKMESİ
  if (sections.detailedLedger) {
    const ledgerSheet = workbook.addWorksheet('Tüm Hareketler');
    const lHeaderIdx = styleBannerTitle(
      ledgerSheet,
      `${farmPrefix}Gelir ve Gider Hareket Dökümü`,
      subtitle,
      10,
    );
    const lHeader = ledgerSheet.getRow(lHeaderIdx);
    lHeader.values = [
      'Tarih',
      'Tür',
      'Kategori',
      'Tarla',
      'Tutar (₺)',
      'Miktar',
      'Birim',
      'Birim Fiyat (₺)',
      'Karşı Taraf',
      'Not',
    ];
    styleHeaderRow(lHeader);

    const startRow = lHeaderIdx + 1;
    records.forEach((rec, idx) => {
      const r = ledgerSheet.getRow(startRow + idx);
      const isIncome = rec.recordType === 'income';
      r.values = [
        rec.date.slice(0, 10),
        isIncome ? 'Gelir' : 'Gider',
        sanitizeSpreadsheetText(rec.category),
        sanitizeSpreadsheetText(
          rec.fieldId ? fieldMap.get(rec.fieldId) ?? 'Silinmiş Tarla' : 'Genel İşletme',
        ),
        isIncome ? rec.amountTry : -rec.amountTry,
        rec.quantity ?? null,
        sanitizeSpreadsheetText(rec.unit),
        rec.unitPriceTry ?? null,
        sanitizeSpreadsheetText(rec.counterparty),
        sanitizeSpreadsheetText(rec.notes),
      ];
      styleDataRow(r, idx % 2 === 1);
      r.getCell(2).font = {
        name: 'Calibri',
        size: 10,
        bold: true,
        color: { argb: isIncome ? COLOR_INCOME_TEXT : COLOR_EXPENSE_TEXT },
      };
      r.getCell(5).numFmt = CURRENCY_FMT;
      r.getCell(5).font = {
        name: 'Calibri',
        size: 10,
        bold: true,
        color: { argb: isIncome ? COLOR_INCOME_TEXT : COLOR_EXPENSE_TEXT },
      };
      if (rec.quantity !== undefined) r.getCell(6).numFmt = NUMBER_2_FMT;
      if (rec.unitPriceTry !== undefined) r.getCell(8).numFmt = CURRENCY_FMT;
    });

    if (records.length > 0) {
      const endRow = startRow + records.length - 1;
      const totRow = ledgerSheet.getRow(endRow + 1);
      totRow.values = [
        'NET TOPLAM',
        `${records.length} kayıt`,
        '',
        '',
        { formula: `SUM(E${startRow}:E${endRow})`, result: report.netProfitTry },
        '',
        '',
        '',
        '',
        '',
      ];
      styleTotalRow(totRow);
      totRow.getCell(5).numFmt = CURRENCY_FMT;
    }

    ledgerSheet.autoFilter = {
      from: { row: lHeaderIdx, column: 1 },
      to: { row: lHeaderIdx, column: 10 },
    };
    ledgerSheet.views = [{ state: 'frozen', ySplit: lHeaderIdx }];
    applyColumnWidths(ledgerSheet, [13, 10, 18, 22, 18, 12, 10, 16, 22, 34]);
  }

  // En az 1 sekme garantisi
  if (workbook.worksheets.length === 0) {
    const empty = workbook.addWorksheet('Özet');
    empty.getCell('A1').value = 'Seçili bölüm bulunamadı.';
  }

  return workbook.xlsx.writeBuffer();
}

export async function downloadFinanceExcel(
  payload: FinanceReportExportPayload,
  fileName = `TarlaMetri_GelirGider_${new Date().toISOString().slice(0, 10)}.xlsx`,
): Promise<void> {
  const buffer = await buildFinanceExcelBuffer(payload);
  const blob = new Blob([buffer], {
    type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  });
  triggerBlobDownload(blob, fileName);
}

/**
 * Raporlar & İstatistik verilerinden çok sekmeli (Özet, Saf NPK, Gübre & İlaç,
 * Verim, Münavebe, Kronolojik İşlemler) gerçek Excel (.xlsx) tamponu üretir.
 */
export async function buildReportsExcelBuffer(
  payload: AnalyticsReportExportPayload,
): Promise<ArrayBuffer> {
  const Excel = await loadExcelJs();
  const workbook = new Excel.Workbook();
  workbook.creator = 'TarlaMetri';
  workbook.created = new Date();

  const sections = payload.sections ?? DEFAULT_REPORTS_EXPORT_SECTIONS;
  const farmPrefix = payload.farmName?.trim()
    ? `${payload.farmName.trim()} — `
    : '';
  const createdStr = new Date().toLocaleDateString('tr-TR');
  const { entries, analytics, npkReport, criteria } = payload;
  const dateRange =
    criteria.startDate || criteria.endDate
      ? `${criteria.startDate || 'Başlangıç'} — ${criteria.endDate || 'Bugün'}`
      : 'Tüm Zamanlar';
  const subtitle = `Dönem: ${dateRange} • Filtrelenen Kayıt: ${analytics.totalRecords} • Oluşturma: ${createdStr}`;

  // 1) GENEL ÖZET & İŞLEM TÜRÜ DAĞILIMI
  if (sections.overviewAndTypes) {
    const sheet = workbook.addWorksheet('Genel Özet');
    let curRow = styleBannerTitle(
      sheet,
      `${farmPrefix}TarlaMetri — İşlem, Verim ve İstatistik Raporu`,
      subtitle,
      4,
    );

    const kpiH = sheet.getRow(curRow);
    kpiH.values = ['Özet Gösterge', 'Değer', 'Birim', 'Not'];
    styleHeaderRow(kpiH);
    curRow += 1;

    const totalRevenue = entries.reduce((sum, e) => sum + (e.revenue ?? 0), 0);
    const kpis: [string, number, string, string, string][] = [
      ['Toplam Kayıt', analytics.totalRecords, 'Adet', 'Filtrelenen tüm işlemler ve toprak analizleri', NUMBER_0_FMT],
      ['Toplam Hasat', analytics.totalHarvestKg, 'kg', 'Dönem içi toplam hasat miktarı', NUMBER_0_FMT],
      ['Ortalama Verim', analytics.averageYieldPerDekarKg, 'kg/da', 'Hasat kaydı bulunan tarlaların ortalaması', NUMBER_2_FMT],
      ['Kayıtlı Maliyet', analytics.totalCostTry, 'TL', 'İşlem ve analiz kayıtlarından gelen maliyet toplamı', CURRENCY_FMT],
      ['Hasat Satış Geliri', totalRevenue, 'TL', 'Hasat kayıtlarından hesaplanan gelir toplamı', CURRENCY_FMT],
    ];
    kpis.forEach(([label, val, unit, note, fmt], idx) => {
      const r = sheet.getRow(curRow);
      r.values = [label, val, unit, note];
      styleDataRow(r, idx % 2 === 1);
      r.getCell(2).numFmt = fmt;
      r.getCell(2).font = { name: 'Calibri', size: 10, bold: true };
      curRow += 1;
    });

    const typeBreakdown = analytics.typeBreakdown ?? [];
    if (typeBreakdown.length > 0) {
      curRow += 1;
      const tHeader = sheet.getRow(curRow);
      tHeader.values = ['İşlem Türü', 'Kayıt Sayısı', 'Toplam Maliyet (₺)', 'Oran (%)'];
      styleHeaderRow(tHeader);
      curRow += 1;
      const tStart = curRow;
      const totalCnt = Math.max(1, analytics.totalRecords);
      typeBreakdown.forEach((tb, idx) => {
        const r = sheet.getRow(curRow);
        r.values = [
          tb.label,
          tb.count,
          tb.totalCostTry,
          Math.round((tb.count / totalCnt) * 1000) / 10,
        ];
        styleDataRow(r, idx % 2 === 1);
        r.getCell(2).numFmt = NUMBER_0_FMT;
        r.getCell(3).numFmt = CURRENCY_FMT;
        r.getCell(4).numFmt = PERCENT_FMT;
        curRow += 1;
      });
      const tEnd = curRow - 1;
      const tTot = sheet.getRow(curRow);
      tTot.values = [
        'TOPLAM',
        { formula: `SUM(B${tStart}:B${tEnd})`, result: analytics.totalRecords },
        { formula: `SUM(C${tStart}:C${tEnd})`, result: analytics.totalCostTry },
        100,
      ];
      styleTotalRow(tTot);
      tTot.getCell(2).numFmt = NUMBER_0_FMT;
      tTot.getCell(3).numFmt = CURRENCY_FMT;
      tTot.getCell(4).numFmt = PERCENT_FMT;
    }

    applyColumnWidths(sheet, [26, 18, 20, 44]);
    sheet.views = [{ state: 'frozen', ySplit: 4 }];
  }

  // 2) SAF NPK BÜTÇESİ
  if (sections.npkAndFertilizer && npkReport && npkReport.rows.length > 0) {
    const npkSheet = workbook.addWorksheet('Saf NPK Bütçesi');
    const hIdx = styleBannerTitle(
      npkSheet,
      `${farmPrefix}Tarla Bazlı Saf NPK Gübre Bütçesi (N · P₂O₅ · K₂O)`,
      subtitle,
      10,
    );
    const hRow = npkSheet.getRow(hIdx);
    hRow.values = [
      'Tarla Adı',
      'Ürün',
      'Alan (da)',
      'Uygulama',
      'Saf N (kg)',
      'Saf N (kg/da)',
      'Saf P₂O₅ (kg)',
      'Saf P₂O₅ (kg/da)',
      'Saf K₂O (kg)',
      'Saf K₂O (kg/da)',
    ];
    styleHeaderRow(hRow);

    const startRow = hIdx + 1;
    npkReport.rows.forEach((row, idx) => {
      const r = npkSheet.getRow(startRow + idx);
      r.values = [
        sanitizeSpreadsheetText(row.fieldName),
        sanitizeSpreadsheetText(row.cropName ?? '—'),
        row.areaDekar,
        row.applicationCount,
        row.totalNitrogenKg,
        row.nitrogenPerDekarKg,
        row.totalPhosphorusKg,
        row.phosphorusPerDekarKg,
        row.totalPotassiumKg,
        row.potassiumPerDekarKg,
      ];
      styleDataRow(r, idx % 2 === 1);
      [3, 5, 6, 7, 8, 9, 10].forEach((c) => {
        r.getCell(c).numFmt = NUMBER_2_FMT;
      });
      r.getCell(4).numFmt = NUMBER_0_FMT;
    });

    const endRow = startRow + npkReport.rows.length - 1;
    const tot = npkSheet.getRow(endRow + 1);
    tot.values = [
      'GENEL TOPLAM / ORT.',
      '',
      { formula: `SUM(C${startRow}:C${endRow})`, result: npkReport.totalAreaDekar },
      { formula: `SUM(D${startRow}:D${endRow})`, result: npkReport.totals.applicationCount },
      { formula: `SUM(E${startRow}:E${endRow})`, result: npkReport.totals.totalNitrogenKg },
      npkReport.totals.nitrogenPerDekarKg,
      { formula: `SUM(G${startRow}:G${endRow})`, result: npkReport.totals.totalPhosphorusKg },
      npkReport.totals.phosphorusPerDekarKg,
      { formula: `SUM(I${startRow}:I${endRow})`, result: npkReport.totals.totalPotassiumKg },
      npkReport.totals.potassiumPerDekarKg,
    ];
    styleTotalRow(tot);
    [3, 5, 6, 7, 8, 9, 10].forEach((c) => {
      tot.getCell(c).numFmt = NUMBER_2_FMT;
    });
    tot.getCell(4).numFmt = NUMBER_0_FMT;

    npkSheet.autoFilter = { from: { row: hIdx, column: 1 }, to: { row: hIdx, column: 10 } };
    npkSheet.views = [{ state: 'frozen', ySplit: hIdx }];
    applyColumnWidths(npkSheet, [24, 16, 12, 11, 13, 14, 14, 16, 13, 15]);
  }

  // 3) GÜBRE & İLAÇLAMA ÖZETİ
  if (
    (sections.npkAndFertilizer && analytics.fertilizerSummary.length > 0) ||
    (sections.pesticideAndSoil && (analytics.pesticideSummary?.length ?? 0) > 0)
  ) {
    const inpSheet = workbook.addWorksheet('Gübre ve İlaç Özeti');
    let curRow = styleBannerTitle(
      inpSheet,
      `${farmPrefix}Çeşit Bazında Gübre Tüketimi ve İlaçlama Özeti`,
      subtitle,
      6,
    );

    if (sections.npkAndFertilizer && analytics.fertilizerSummary.length > 0) {
      const fH = inpSheet.getRow(curRow);
      fH.values = ['Gübre Çeşidi', 'Uygulama Sayısı', 'Toplam Miktar', 'Birim', '', ''];
      styleHeaderRow(fH);
      curRow += 1;
      const start = curRow;
      analytics.fertilizerSummary.forEach((f, idx) => {
        const r = inpSheet.getRow(curRow);
        r.values = [sanitizeSpreadsheetText(f.fertilizerType), f.applicationCount, f.totalAmount, f.unit];
        styleDataRow(r, idx % 2 === 1);
        r.getCell(2).numFmt = NUMBER_0_FMT;
        r.getCell(3).numFmt = NUMBER_2_FMT;
        curRow += 1;
      });
      const end = curRow - 1;
      const totF = inpSheet.getRow(curRow);
      totF.values = [
        'TOPLAM GÜBRE',
        { formula: `SUM(B${start}:B${end})`, result: analytics.fertilizerSummary.reduce((s, x) => s + x.applicationCount, 0) },
        { formula: `SUM(C${start}:C${end})`, result: analytics.fertilizerSummary.reduce((s, x) => s + x.totalAmount, 0) },
        '',
      ];
      styleTotalRow(totF);
      totF.getCell(2).numFmt = NUMBER_0_FMT;
      totF.getCell(3).numFmt = NUMBER_2_FMT;
      curRow += 2;
    }

    const pesticides = analytics.pesticideSummary ?? [];
    if (sections.pesticideAndSoil && pesticides.length > 0) {
      const pH = inpSheet.getRow(curRow);
      pH.values = [
        'İlaç / Ürün Adı',
        'Kategori',
        'Uygulama',
        'Toplam Maliyet (₺)',
        'Hedef Etmenler',
        'Uygulanan Tarlalar',
      ];
      styleHeaderRow(pH);
      curRow += 1;
      const start = curRow;
      pesticides.forEach((p, idx) => {
        const r = inpSheet.getRow(curRow);
        r.values = [
          sanitizeSpreadsheetText(p.productName),
          sanitizeSpreadsheetText(p.category),
          p.applicationCount,
          p.totalCostTry,
          sanitizeSpreadsheetText(p.targetPests.join(', ')),
          sanitizeSpreadsheetText(p.fieldNames.join(', ')),
        ];
        styleDataRow(r, idx % 2 === 1);
        r.getCell(3).numFmt = NUMBER_0_FMT;
        r.getCell(4).numFmt = CURRENCY_FMT;
        curRow += 1;
      });
      const end = curRow - 1;
      const totP = inpSheet.getRow(curRow);
      totP.values = [
        'TOPLAM İLAÇLAMA',
        '',
        { formula: `SUM(C${start}:C${end})`, result: pesticides.reduce((s, x) => s + x.applicationCount, 0) },
        { formula: `SUM(D${start}:D${end})`, result: pesticides.reduce((s, x) => s + x.totalCostTry, 0) },
        '',
        '',
      ];
      styleTotalRow(totP);
      totP.getCell(3).numFmt = NUMBER_0_FMT;
      totP.getCell(4).numFmt = CURRENCY_FMT;
    }

    applyColumnWidths(inpSheet, [28, 18, 16, 18, 26, 30]);
    inpSheet.views = [{ state: 'frozen', ySplit: 4 }];
  }

  // 4) VERİM KARŞILAŞTIRMASI
  if (sections.yieldComparison && analytics.yieldComparisons.length > 0) {
    const ySheet = workbook.addWorksheet('Verim Karşılaştırması');
    const hIdx = styleBannerTitle(
      ySheet,
      `${farmPrefix}Tarla Verim Karşılaştırması (kg/da)`,
      subtitle,
      6,
    );
    const hRow = ySheet.getRow(hIdx);
    hRow.values = [
      'Tarla Adı',
      'Ürün',
      'Hasat Tarihi',
      'Alan (da)',
      'Toplam Hasat (kg)',
      'Verim (kg/da)',
    ];
    styleHeaderRow(hRow);

    const startRow = hIdx + 1;
    analytics.yieldComparisons.forEach((y, idx) => {
      const r = ySheet.getRow(startRow + idx);
      r.values = [
        sanitizeSpreadsheetText(y.fieldName),
        sanitizeSpreadsheetText(y.cropName),
        y.harvestDate.slice(0, 10),
        y.areaDekar,
        y.totalYieldKg,
        y.yieldPerDekarKg,
      ];
      styleDataRow(r, idx % 2 === 1);
      r.getCell(4).numFmt = NUMBER_2_FMT;
      r.getCell(5).numFmt = NUMBER_0_FMT;
      r.getCell(6).numFmt = NUMBER_2_FMT;
      r.getCell(6).font = { name: 'Calibri', size: 10, bold: true, color: { argb: COLOR_BRAND_DARK } };
    });

    const endRow = startRow + analytics.yieldComparisons.length - 1;
    const tot = ySheet.getRow(endRow + 1);
    tot.values = [
      'TOPLAM / ORTALAMA',
      '',
      '',
      { formula: `SUM(D${startRow}:D${endRow})`, result: analytics.yieldComparisons.reduce((s, x) => s + x.areaDekar, 0) },
      { formula: `SUM(E${startRow}:E${endRow})`, result: analytics.totalHarvestKg },
      { formula: `AVERAGE(F${startRow}:F${endRow})`, result: analytics.averageYieldPerDekarKg },
    ];
    styleTotalRow(tot);
    tot.getCell(4).numFmt = NUMBER_2_FMT;
    tot.getCell(5).numFmt = NUMBER_0_FMT;
    tot.getCell(6).numFmt = NUMBER_2_FMT;

    ySheet.autoFilter = { from: { row: hIdx, column: 1 }, to: { row: hIdx, column: 6 } };
    ySheet.views = [{ state: 'frozen', ySplit: hIdx }];
    applyColumnWidths(ySheet, [26, 18, 14, 12, 18, 16]);
  }

  // 5) ÜRÜN ROTASYONU (MÜNAVEBE)
  if (sections.rotations && analytics.rotations.length > 0) {
    const rSheet = workbook.addWorksheet('Ürün Rotasyonu');
    const hIdx = styleBannerTitle(
      rSheet,
      `${farmPrefix}Tarla Bazlı Ürün Rotasyonu (Münavebe) Özeti`,
      subtitle,
      4,
    );
    const hRow = rSheet.getRow(hIdx);
    hRow.values = ['Tarla Adı', 'Alan (da)', 'Sezon Sayısı', 'Ekim Zinciri (Eskiden Yeniye)'];
    styleHeaderRow(hRow);

    analytics.rotations.forEach((rot, idx) => {
      const r = rSheet.getRow(hIdx + 1 + idx);
      const chain = rot.steps
        .map(
          (st) =>
            `${st.seasonLabel.replace(' Sezonu', '')}: ${st.cropName}${st.yieldPerDekarKg ? ` (${st.yieldPerDekarKg} kg/da)` : ''}`,
        )
        .join(' → ');
      r.values = [
        sanitizeSpreadsheetText(rot.fieldName),
        rot.areaDekar,
        rot.steps.length,
        sanitizeSpreadsheetText(chain),
      ];
      styleDataRow(r, idx % 2 === 1);
      r.getCell(2).numFmt = NUMBER_2_FMT;
      r.getCell(3).numFmt = NUMBER_0_FMT;
    });

    rSheet.autoFilter = { from: { row: hIdx, column: 1 }, to: { row: hIdx, column: 4 } };
    rSheet.views = [{ state: 'frozen', ySplit: hIdx }];
    applyColumnWidths(rSheet, [26, 12, 14, 64]);
  }

  // 6) KRONOLOJİK İŞLEM GEÇMİŞİ
  if (sections.chronologicalEntries) {
    const logSheet = workbook.addWorksheet('Kronolojik İşlemler');
    const hIdx = styleBannerTitle(
      logSheet,
      `${farmPrefix}Kronolojik İşlem ve Toprak Analizi Geçmişi`,
      subtitle,
      11,
    );
    const hRow = logSheet.getRow(hIdx);
    hRow.values = [
      'Tarih',
      'Tarla Adı',
      'Alan (da)',
      'İşlem Türü',
      'Ürün',
      'Sezon',
      'Başlık',
      'Detay',
      'Maliyet (₺)',
      'Gelir (₺)',
      'Not',
    ];
    styleHeaderRow(hRow);

    const startRow = hIdx + 1;
    entries.forEach((e, idx) => {
      const r = logSheet.getRow(startRow + idx);
      r.values = [
        e.date.slice(0, 10),
        sanitizeSpreadsheetText(e.fieldName),
        e.fieldAreaDekar,
        getEntryTypeLabel(e.entryType),
        sanitizeSpreadsheetText(e.cropName ?? ''),
        sanitizeSpreadsheetText(e.seasonLabel ?? ''),
        sanitizeSpreadsheetText(e.title),
        sanitizeSpreadsheetText(e.summary),
        e.cost ?? 0,
        e.revenue ?? 0,
        sanitizeSpreadsheetText(e.notes ?? ''),
      ];
      styleDataRow(r, idx % 2 === 1);
      r.getCell(3).numFmt = NUMBER_2_FMT;
      r.getCell(9).numFmt = CURRENCY_FMT;
      r.getCell(10).numFmt = CURRENCY_FMT;
    });

    if (entries.length > 0) {
      const endRow = startRow + entries.length - 1;
      const tot = logSheet.getRow(endRow + 1);
      tot.values = [
        'TOPLAM',
        `${entries.length} kayıt`,
        '',
        '',
        '',
        '',
        '',
        '',
        { formula: `SUM(${colLetter(9)}${startRow}:${colLetter(9)}${endRow})`, result: analytics.totalCostTry },
        {
          formula: `SUM(${colLetter(10)}${startRow}:${colLetter(10)}${endRow})`,
          result: entries.reduce((s, e) => s + (e.revenue ?? 0), 0),
        },
        '',
      ];
      styleTotalRow(tot);
      tot.getCell(9).numFmt = CURRENCY_FMT;
      tot.getCell(10).numFmt = CURRENCY_FMT;
    }

    logSheet.autoFilter = { from: { row: hIdx, column: 1 }, to: { row: hIdx, column: 11 } };
    logSheet.views = [{ state: 'frozen', ySplit: hIdx }];
    applyColumnWidths(logSheet, [13, 22, 11, 15, 14, 16, 26, 30, 16, 16, 30]);
  }

  if (workbook.worksheets.length === 0) {
    const empty = workbook.addWorksheet('Özet');
    empty.getCell('A1').value = 'Seçili bölüm bulunamadı.';
  }

  return workbook.xlsx.writeBuffer();
}

export async function downloadReportsExcel(
  payload: AnalyticsReportExportPayload,
  fileName = `TarlaMetri_Rapor_${new Date().toISOString().slice(0, 10)}.xlsx`,
): Promise<void> {
  const buffer = await buildReportsExcelBuffer(payload);
  const blob = new Blob([buffer], {
    type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  });
  triggerBlobDownload(blob, fileName);
}
