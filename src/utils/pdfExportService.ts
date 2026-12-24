import { ACTIVITY_TYPE_META } from '../constants/fertilizers';
import type { TimelineEntryType } from './historyFilter';
import {
  DEFAULT_FINANCE_EXPORT_SECTIONS,
  DEFAULT_REPORTS_EXPORT_SECTIONS,
  computeMonthlyFinanceBreakdown,
  triggerBlobDownload,
  type AnalyticsReportExportPayload,
  type FinanceReportExportPayload,
} from './reportExportTypes';

const BRAND_DARK = '#14532d';
const BRAND_MID = '#166534';
const BRAND_LIGHT = '#ecfdf5';
const STONE_DARK = '#1c1917';
const STONE_MUTED = '#57534e';
const STONE_BORDER = '#d6d3d1';
const STONE_ZEBRA = '#fafaf9';
const INCOME_COLOR = '#15803d';
const EXPENSE_COLOR = '#b91c1c';
const AMBER_COLOR = '#b45309';

function getEntryTypeLabel(type: TimelineEntryType): string {
  if (type === 'soil_analysis') return 'Toprak Analizi';
  return ACTIVITY_TYPE_META[type].label;
}

function fmtTR(val: number, maxFrac = 2): string {
  if (!Number.isFinite(val)) return '0';
  return val.toLocaleString('tr-TR', { maximumFractionDigits: maxFrac });
}

function fmtTL(val: number): string {
  return `${fmtTR(val, 2)} TL`;
}

let pdfMakeInitialized: Promise<typeof import('pdfmake/build/pdfmake').default> | null =
  null;

async function loadPdfMake() {
  if (!pdfMakeInitialized) {
    pdfMakeInitialized = (async () => {
      const [pdfMakeMod, vfsMod] = await Promise.all([
        import('pdfmake/build/pdfmake'),
        import('pdfmake/build/vfs_fonts'),
      ]);
      const pdfMake = pdfMakeMod.default ?? pdfMakeMod;
      const rawVfs = (vfsMod.default ?? vfsMod) as Record<string, unknown>;
      const vfs =
        rawVfs && typeof rawVfs === 'object' && 'pdfMake' in rawVfs
          ? ((rawVfs.pdfMake as { vfs?: Record<string, string> })?.vfs ?? {})
          : (rawVfs as Record<string, string>);
      if (typeof pdfMake.addVirtualFileSystem === 'function') {
        pdfMake.addVirtualFileSystem(vfs);
      } else {
        pdfMake.vfs = vfs;
      }
      return pdfMake;
    })();
  }
  return pdfMakeInitialized;
}

function makeSectionTitle(text: string): Record<string, unknown> {
  return {
    text,
    style: 'sectionHeader',
    margin: [0, 12, 0, 5],
  };
}

function makeVectorBar(ratio01: number, color: string, width = 120): Record<string, unknown> {
  const clamped = Math.max(0.04, Math.min(1, Number.isFinite(ratio01) ? ratio01 : 0));
  const fillW = Math.round(width * clamped);
  return {
    canvas: [
      { type: 'rect', x: 0, y: 2, w: width, h: 7, r: 3, color: '#e7e5e4' },
      { type: 'rect', x: 0, y: 2, w: fillW, h: 7, r: 3, color },
    ],
    width: width + 4,
  };
}

function makeHeaderBanner(
  title: string,
  subtitle: string,
  farmName?: string,
  filterBadges?: string[],
): Record<string, unknown>[] {
  const createdStr = new Date().toLocaleDateString('tr-TR');
  const farmTitle = farmName?.trim() ? `${farmName.trim()}  •  TarlaMetri` : 'TarlaMetri';
  const blocks: Record<string, unknown>[] = [
    {
      table: {
        widths: ['*', 'auto'],
        body: [
          [
            {
              stack: [
                {
                  text: farmTitle.toLocaleUpperCase('tr-TR'),
                  fontSize: 8,
                  bold: true,
                  color: '#a7f3d0',
                  margin: [0, 0, 0, 2],
                },
                { text: title, fontSize: 15, bold: true, color: '#ffffff' },
                { text: subtitle, fontSize: 9, color: '#d1fae5', margin: [0, 2, 0, 0] },
              ],
              border: [false, false, false, false],
              fillColor: BRAND_DARK,
              margin: [10, 8, 8, 8],
            },
            {
              stack: [
                { text: 'Oluşturma Tarihi', fontSize: 7.5, color: '#a7f3d0', alignment: 'right' },
                {
                  text: createdStr,
                  fontSize: 10,
                  bold: true,
                  color: '#ffffff',
                  alignment: 'right',
                  margin: [0, 1, 0, 0],
                },
              ],
              border: [false, false, false, false],
              fillColor: BRAND_DARK,
              margin: [8, 10, 10, 8],
            },
          ],
        ],
      },
      layout: 'noBorders',
      margin: [0, 0, 0, 8],
    },
  ];

  if (filterBadges && filterBadges.length > 0) {
    blocks.push({
      text: filterBadges.map((b, idx) => ({
        text: idx === 0 ? `Filtreler:  ${b}` : `   •   ${b}`,
        fontSize: 8.5,
        color: BRAND_DARK,
        bold: idx === 0,
      })),
      margin: [0, 0, 0, 8],
    });
  }

  return blocks;
}

function makeKpiGrid(
  items: { label: string; value: string; sub?: string; valueColor?: string }[],
): Record<string, unknown> {
  return {
    table: {
      widths: items.map(() => '*'),
      body: [
        items.map((kpi) => ({
          stack: [
            { text: kpi.label.toLocaleUpperCase('tr-TR'), fontSize: 7.5, bold: true, color: STONE_MUTED },
            {
              text: kpi.value,
              fontSize: 12.5,
              bold: true,
              color: kpi.valueColor ?? BRAND_DARK,
              margin: [0, 3, 0, 1],
            },
            ...(kpi.sub ? [{ text: kpi.sub, fontSize: 7.5, color: STONE_MUTED }] : []),
          ],
          fillColor: STONE_ZEBRA,
          margin: [6, 6, 6, 6],
        })),
      ],
    },
    layout: {
      hLineWidth: () => 0.6,
      vLineWidth: () => 0.6,
      hLineColor: () => STONE_BORDER,
      vLineColor: () => STONE_BORDER,
    },
    margin: [0, 0, 0, 10],
  };
}

const STANDARD_TABLE_LAYOUT = {
  fillColor: (rowIndex: number) => {
    if (rowIndex === 0) return BRAND_MID;
    return rowIndex % 2 === 0 ? STONE_ZEBRA : null;
  },
  hLineWidth: (i: number, node: { table: { body: unknown[] } }) =>
    i === 0 || i === 1 || i === node.table.body.length ? 0.8 : 0.4,
  vLineWidth: () => 0.4,
  hLineColor: (i: number) => (i <= 1 ? BRAND_DARK : '#e7e5e4'),
  vLineColor: () => '#e7e5e4',
  paddingLeft: () => 5,
  paddingRight: () => 5,
  paddingTop: () => 4,
  paddingBottom: () => 4,
};

function makeTableHeaderCell(text: string, align: 'left' | 'right' | 'center' = 'left') {
  return {
    text,
    bold: true,
    fontSize: 8.5,
    color: '#ffffff',
    alignment: align,
  };
}

/**
 * Gelir & Gider raporu için pdfmake belge tanımı üretir.
 */
export function buildFinancePdfDocDefinition(
  payload: FinanceReportExportPayload,
): Record<string, unknown> {
  const sections = payload.sections ?? DEFAULT_FINANCE_EXPORT_SECTIONS;
  const { report, records, fields, dateRangeLabel, filterBadges, farmName } = payload;
  const fieldMap = new Map(fields.map((f) => [f.id, f.customName]));
  const createdStr = new Date().toLocaleDateString('tr-TR');

  const content: Record<string, unknown>[] = [
    ...makeHeaderBanner(
      'Gelir, Gider ve Tarla Kârlılık Raporu',
      `Dönem: ${dateRangeLabel} • ${records.length} finans hareketi`,
      farmName,
      filterBadges,
    ),
  ];

  // 1) KPI ÖZET + TARLA BAZLI KÂRLILIK
  if (sections.summaryAndProfitability) {
    content.push(
      makeKpiGrid([
        { label: 'Toplam Gelir', value: fmtTL(report.totalIncomeTry), valueColor: INCOME_COLOR },
        { label: 'Toplam Gider', value: fmtTL(report.totalExpenseTry), valueColor: EXPENSE_COLOR },
        {
          label: 'Net Kâr / Zarar',
          value: `${report.netProfitTry >= 0 ? '+' : ''}${fmtTL(report.netProfitTry)}`,
          valueColor: report.netProfitTry >= 0 ? INCOME_COLOR : EXPENSE_COLOR,
        },
        {
          label: 'Dekara Net Kazanç',
          value: `${fmtTR(report.avgNetProfitPerDekarTry)} TL/da`,
          sub: `${fmtTR(report.totalTrackedDekar)} dekar toplam`,
          valueColor: report.avgNetProfitPerDekarTry >= 0 ? BRAND_DARK : EXPENSE_COLOR,
        },
      ]),
    );

    content.push(makeSectionTitle('1. Tarla Bazlı Kârlılık ve 1 kg Başabaş Üretim Maliyeti'));
    if (report.fieldRows.length > 0) {
      content.push({
        table: {
          headerRows: 1,
          dontBreakRows: true,
          widths: ['*', 38, 66, 66, 68, 56, 56],
          body: [
            [
              makeTableHeaderCell('Tarla'),
              makeTableHeaderCell('Alan', 'right'),
              makeTableHeaderCell('Gelir', 'right'),
              makeTableHeaderCell('Gider', 'right'),
              makeTableHeaderCell('Net Kâr', 'right'),
              makeTableHeaderCell('TL / da', 'right'),
              makeTableHeaderCell('1 kg Mal.', 'right'),
            ],
            ...report.fieldRows.map((r) => [
              { text: r.fieldName, fontSize: 8.5, bold: true },
              { text: `${fmtTR(r.areaDekar)} da`, fontSize: 8, alignment: 'right' },
              { text: fmtTL(r.totalIncomeTry), fontSize: 8, alignment: 'right', color: INCOME_COLOR },
              { text: fmtTL(r.totalExpenseTry), fontSize: 8, alignment: 'right', color: EXPENSE_COLOR },
              {
                text: `${r.netProfitTry >= 0 ? '+' : ''}${fmtTL(r.netProfitTry)}`,
                fontSize: 8,
                bold: true,
                alignment: 'right',
                color: r.netProfitTry >= 0 ? INCOME_COLOR : EXPENSE_COLOR,
              },
              { text: `${fmtTR(r.netProfitPerDekarTry)} TL`, fontSize: 8, alignment: 'right' },
              {
                text:
                  r.breakevenCostPerKgTry !== null
                    ? `${fmtTR(r.breakevenCostPerKgTry)} TL`
                    : '—',
                fontSize: 8,
                alignment: 'right',
              },
            ]),
          ],
        },
        layout: STANDARD_TABLE_LAYOUT,
      });
    } else {
      content.push({
        text: 'Seçilen filtrede tarla bazlı finans kaydı bulunmamaktadır.',
        fontSize: 8.5,
        color: STONE_MUTED,
        italics: true,
      });
    }
  }

  // 2) KATEGORİ DAĞILIMI (VEKTÖREL ÇUBUKLU) + AYLIK NAKİT AKIŞI
  if (sections.categoryAndMonthly) {
    if (report.expenseByCategory.length > 0 || report.incomeByCategory.length > 0) {
      content.push(makeSectionTitle('2. Gider ve Gelir Kategori Dağılımı'));
      const maxCatVal = Math.max(
        ...report.expenseByCategory.map((c) => c.totalTry),
        ...report.incomeByCategory.map((c) => c.totalTry),
        1,
      );
      const catRows = [
        ...report.expenseByCategory.map((c) => ({ ...c, kind: 'Gider' as const })),
        ...report.incomeByCategory.map((c) => ({ ...c, kind: 'Gelir' as const })),
      ];
      content.push({
        table: {
          headerRows: 1,
          dontBreakRows: true,
          widths: [40, '*', 110, 42, 74, 38],
          body: [
            [
              makeTableHeaderCell('Tür'),
              makeTableHeaderCell('Kategori'),
              makeTableHeaderCell('Dağılım'),
              makeTableHeaderCell('Adet', 'right'),
              makeTableHeaderCell('Tutar', 'right'),
              makeTableHeaderCell('Pay', 'right'),
            ],
            ...catRows.map((c) => [
              {
                text: c.kind,
                fontSize: 8,
                bold: true,
                color: c.kind === 'Gelir' ? INCOME_COLOR : EXPENSE_COLOR,
              },
              { text: c.category, fontSize: 8.5 },
              makeVectorBar(
                c.totalTry / maxCatVal,
                c.kind === 'Gelir' ? INCOME_COLOR : '#dc2626',
                100,
              ),
              { text: String(c.count), fontSize: 8, alignment: 'right' },
              { text: fmtTL(c.totalTry), fontSize: 8, bold: true, alignment: 'right' },
              { text: `%${fmtTR(c.percent, 1)}`, fontSize: 8, alignment: 'right' },
            ]),
          ],
        },
        layout: STANDARD_TABLE_LAYOUT,
      });
    }

    const monthly = computeMonthlyFinanceBreakdown(records);
    if (monthly.length > 0) {
      content.push(makeSectionTitle('3. Aylık Nakit Akışı Özeti'));
      content.push({
        table: {
          headerRows: 1,
          dontBreakRows: true,
          widths: ['*', 80, 80, 85, 45],
          body: [
            [
              makeTableHeaderCell('Ay'),
              makeTableHeaderCell('Gelir', 'right'),
              makeTableHeaderCell('Gider', 'right'),
              makeTableHeaderCell('Net Bakiye', 'right'),
              makeTableHeaderCell('Kayıt', 'right'),
            ],
            ...monthly.map((m) => [
              { text: m.label, fontSize: 8.5, bold: true },
              { text: fmtTL(m.incomeTry), fontSize: 8, alignment: 'right', color: INCOME_COLOR },
              { text: fmtTL(m.expenseTry), fontSize: 8, alignment: 'right', color: EXPENSE_COLOR },
              {
                text: `${m.netTry >= 0 ? '+' : ''}${fmtTL(m.netTry)}`,
                fontSize: 8,
                bold: true,
                alignment: 'right',
                color: m.netTry >= 0 ? INCOME_COLOR : EXPENSE_COLOR,
              },
              { text: String(m.recordCount), fontSize: 8, alignment: 'right' },
            ]),
          ],
        },
        layout: STANDARD_TABLE_LAYOUT,
      });
    }
  }

  // 3) DETAYLI GELİR-GİDER HAREKET LİSTESİ
  if (sections.detailedLedger && records.length > 0) {
    content.push(makeSectionTitle(`4. Detaylı Gelir ve Gider Hareketleri (${records.length} Kayıt)`));
    content.push({
      table: {
        headerRows: 1,
        dontBreakRows: true,
        widths: [52, 34, 72, 74, '*', 68],
        body: [
          [
            makeTableHeaderCell('Tarih'),
            makeTableHeaderCell('Tür'),
            makeTableHeaderCell('Kategori'),
            makeTableHeaderCell('Tarla'),
            makeTableHeaderCell('Karşı Taraf / Not'),
            makeTableHeaderCell('Tutar', 'right'),
          ],
          ...records.map((rec) => {
            const isIncome = rec.recordType === 'income';
            const detailText = [rec.counterparty, rec.notes].filter(Boolean).join(' • ') || '—';
            return [
              { text: rec.date.slice(0, 10), fontSize: 7.5 },
              {
                text: isIncome ? 'Gelir' : 'Gider',
                fontSize: 7.5,
                bold: true,
                color: isIncome ? INCOME_COLOR : EXPENSE_COLOR,
              },
              { text: rec.category, fontSize: 7.5 },
              {
                text: rec.fieldId
                  ? fieldMap.get(rec.fieldId) ?? 'Silinmiş Tarla'
                  : 'Genel İşletme',
                fontSize: 7.5,
              },
              { text: detailText, fontSize: 7.5, color: STONE_MUTED },
              {
                text: `${isIncome ? '+' : '-'}${fmtTL(rec.amountTry)}`,
                fontSize: 7.5,
                bold: true,
                alignment: 'right',
                color: isIncome ? INCOME_COLOR : EXPENSE_COLOR,
              },
            ];
          }),
        ],
      },
      layout: STANDARD_TABLE_LAYOUT,
    });
  }

  return {
    pageSize: 'A4',
    pageMargins: [28, 28, 28, 36],
    defaultStyle: {
      font: 'Roboto',
      fontSize: 9,
      color: STONE_DARK,
    },
    styles: {
      sectionHeader: {
        fontSize: 10.5,
        bold: true,
        color: BRAND_DARK,
      },
    },
    footer: (currentPage: number, pageCount: number) => ({
      columns: [
        {
          text: `TarlaMetri • Gelir & Gider Raporu • ${createdStr}`,
          fontSize: 7.5,
          color: STONE_MUTED,
        },
        {
          text: `Sayfa ${currentPage} / ${pageCount}`,
          fontSize: 7.5,
          color: STONE_MUTED,
          alignment: 'right',
        },
      ],
      margin: [28, 8, 28, 0],
    }),
    content,
  };
}

/**
 * Raporlar & İstatistik sekmesi için tüm analiz bölümlerini (NPK, Gübre, Verim,
 * İlaçlama, Toprak Analizi, Münavebe ve Kronolojik Geçmiş) içeren pdfmake tanımı üretir.
 */
export function buildReportsPdfDocDefinition(
  payload: AnalyticsReportExportPayload,
): Record<string, unknown> {
  const sections = payload.sections ?? DEFAULT_REPORTS_EXPORT_SECTIONS;
  const { entries, analytics, npkReport, criteria, fields, farmName } = payload;
  const createdStr = new Date().toLocaleDateString('tr-TR');

  const dateRangeLabel =
    criteria.startDate || criteria.endDate
      ? `${criteria.startDate || 'Başlangıç'} — ${criteria.endDate || 'Bugün'}`
      : 'Tüm Zamanlar';

  const filterBadges: string[] = [`Tarih: ${dateRangeLabel}`];
  if (criteria.fieldIds.length > 0) {
    const fMap = new Map(fields.map((f) => [f.id, f.customName]));
    filterBadges.push(`Tarlalar: ${criteria.fieldIds.map((id) => fMap.get(id) ?? id).join(', ')}`);
  }
  if (criteria.cropName) filterBadges.push(`Ürün: ${criteria.cropName}`);
  if (criteria.seasonLabel) filterBadges.push(`Sezon: ${criteria.seasonLabel}`);

  const totalRevenueTry = entries.reduce((sum, e) => sum + (e.revenue ?? 0), 0);
  const content: Record<string, unknown>[] = [
    ...makeHeaderBanner(
      'Tarla Geçmişi, Verim ve İstatistik Raporu',
      `Dönem: ${dateRangeLabel} • ${analytics.totalRecords} kayıt`,
      farmName,
      filterBadges,
    ),
  ];

  let secNo = 1;

  // 1) ÖZET KPI + İŞLEM TÜRÜ DAĞILIMI
  if (sections.overviewAndTypes) {
    content.push(
      makeKpiGrid([
        { label: 'Filtrelenen Kayıt', value: String(analytics.totalRecords) },
        { label: 'Toplam Hasat', value: `${fmtTR(analytics.totalHarvestKg, 0)} kg`, valueColor: AMBER_COLOR },
        { label: 'Kayıtlı Maliyet', value: fmtTL(analytics.totalCostTry), valueColor: EXPENSE_COLOR },
        totalRevenueTry > 0
          ? { label: 'Hasat Geliri', value: fmtTL(totalRevenueTry), valueColor: INCOME_COLOR }
          : { label: 'Ortalama Verim', value: `${fmtTR(analytics.averageYieldPerDekarKg)} kg/da` },
      ]),
    );

    const typeBreakdown = analytics.typeBreakdown ?? [];
    if (typeBreakdown.length > 0) {
      content.push(makeSectionTitle(`${secNo++}. İşlem Türü Dağılımı`));
      const maxCount = Math.max(...typeBreakdown.map((t) => t.count), 1);
      content.push({
        table: {
          headerRows: 1,
          dontBreakRows: true,
          widths: ['*', 125, 50, 80],
          body: [
            [
              makeTableHeaderCell('İşlem Türü'),
              makeTableHeaderCell('Yoğunluk'),
              makeTableHeaderCell('Adet', 'right'),
              makeTableHeaderCell('Maliyet', 'right'),
            ],
            ...typeBreakdown.map((t) => [
              { text: t.label, fontSize: 8.5, bold: true },
              makeVectorBar(t.count / maxCount, '#15803d', 115),
              { text: String(t.count), fontSize: 8, alignment: 'right' },
              { text: t.totalCostTry > 0 ? fmtTL(t.totalCostTry) : '—', fontSize: 8, alignment: 'right' },
            ]),
          ],
        },
        layout: STANDARD_TABLE_LAYOUT,
      });
    }
  }

  // 2) SAF NPK BÜTÇESİ & ÇEŞİT BAZINDA GÜBRE TÜKETİMİ
  if (sections.npkAndFertilizer) {
    if (npkReport && npkReport.rows.length > 0) {
      content.push(makeSectionTitle(`${secNo++}. Saf NPK Gübre Bütçesi (N · P2O5 · K2O)`));
      content.push({
        text: `Genel Ortalama (${fmtTR(npkReport.totalAreaDekar)} da):  Saf N: ${fmtTR(npkReport.totals.nitrogenPerDekarKg)} kg/da (${fmtTR(npkReport.totals.totalNitrogenKg)} kg)   •   Saf P2O5: ${fmtTR(npkReport.totals.phosphorusPerDekarKg)} kg/da (${fmtTR(npkReport.totals.totalPhosphorusKg)} kg)   •   Saf K2O: ${fmtTR(npkReport.totals.potassiumPerDekarKg)} kg/da (${fmtTR(npkReport.totals.totalPotassiumKg)} kg)`,
        fontSize: 8,
        bold: true,
        color: BRAND_DARK,
        fillColor: BRAND_LIGHT,
        margin: [0, 0, 0, 5],
      });
      content.push({
        table: {
          headerRows: 1,
          dontBreakRows: true,
          widths: ['*', 40, 62, 62, 62, 42],
          body: [
            [
              makeTableHeaderCell('Tarla / Ürün'),
              makeTableHeaderCell('Alan', 'right'),
              makeTableHeaderCell('Saf N (kg/da)', 'right'),
              makeTableHeaderCell('P2O5 (kg/da)', 'right'),
              makeTableHeaderCell('K2O (kg/da)', 'right'),
              makeTableHeaderCell('Uyg.', 'right'),
            ],
            ...npkReport.rows.map((r) => [
              {
                text: r.cropName ? `${r.fieldName} (${r.cropName})` : r.fieldName,
                fontSize: 8,
                bold: true,
              },
              { text: `${fmtTR(r.areaDekar)} da`, fontSize: 8, alignment: 'right' },
              {
                text: `${fmtTR(r.nitrogenPerDekarKg)} (${fmtTR(r.totalNitrogenKg, 0)} kg)`,
                fontSize: 7.5,
                alignment: 'right',
              },
              {
                text: `${fmtTR(r.phosphorusPerDekarKg)} (${fmtTR(r.totalPhosphorusKg, 0)} kg)`,
                fontSize: 7.5,
                alignment: 'right',
              },
              {
                text: `${fmtTR(r.potassiumPerDekarKg)} (${fmtTR(r.totalPotassiumKg, 0)} kg)`,
                fontSize: 7.5,
                alignment: 'right',
              },
              { text: String(r.applicationCount), fontSize: 8, alignment: 'right' },
            ]),
          ],
        },
        layout: STANDARD_TABLE_LAYOUT,
      });
    }

    if (analytics.fertilizerSummary.length > 0) {
      content.push(makeSectionTitle(`${secNo++}. Çeşit Bazında Toplam Gübre Tüketimi`));
      const maxAmt = Math.max(...analytics.fertilizerSummary.map((f) => f.totalAmount), 1);
      content.push({
        table: {
          headerRows: 1,
          dontBreakRows: true,
          widths: ['*', 115, 55, 78],
          body: [
            [
              makeTableHeaderCell('Gübre Çeşidi'),
              makeTableHeaderCell('Tüketim'),
              makeTableHeaderCell('Uygulama', 'right'),
              makeTableHeaderCell('Toplam Miktar', 'right'),
            ],
            ...analytics.fertilizerSummary.map((f) => [
              { text: f.fertilizerType, fontSize: 8.5, bold: true },
              makeVectorBar(f.totalAmount / maxAmt, '#16a34a', 105),
              { text: `${f.applicationCount} kez`, fontSize: 8, alignment: 'right' },
              { text: `${fmtTR(f.totalAmount)} ${f.unit}`, fontSize: 8, bold: true, alignment: 'right' },
            ]),
          ],
        },
        layout: STANDARD_TABLE_LAYOUT,
      });
    }
  }

  // 3) VERİM KARŞILAŞTIRMASI (VEKTÖREL ÇUBUKLU)
  if (sections.yieldComparison && analytics.yieldComparisons.length > 0) {
    content.push(makeSectionTitle(`${secNo++}. Tarla Verim Karşılaştırması (kg/da)`));
    const maxYield = Math.max(...analytics.yieldComparisons.map((y) => y.yieldPerDekarKg), 1);
    content.push({
      table: {
        headerRows: 1,
        dontBreakRows: true,
        widths: ['*', 62, 105, 66, 62],
        body: [
          [
            makeTableHeaderCell('Tarla'),
            makeTableHeaderCell('Ürün / Yıl'),
            makeTableHeaderCell('Verim Grafiği'),
            makeTableHeaderCell('Toplam (kg)', 'right'),
            makeTableHeaderCell('kg / da', 'right'),
          ],
          ...analytics.yieldComparisons.map((y) => [
            { text: y.fieldName, fontSize: 8, bold: true },
            { text: `${y.cropName} (${y.harvestDate.slice(0, 4)})`, fontSize: 7.5 },
            makeVectorBar(y.yieldPerDekarKg / maxYield, '#d97706', 95),
            { text: `${fmtTR(y.totalYieldKg, 0)} kg`, fontSize: 8, alignment: 'right' },
            { text: `${fmtTR(y.yieldPerDekarKg)} kg/da`, fontSize: 8, bold: true, alignment: 'right', color: AMBER_COLOR },
          ]),
        ],
      },
      layout: STANDARD_TABLE_LAYOUT,
    });
  }

  // 4) İLAÇLAMA & TOPRAK ANALİZİ ÖZETİ
  if (sections.pesticideAndSoil) {
    const pesticides = analytics.pesticideSummary ?? [];
    if (pesticides.length > 0) {
      content.push(makeSectionTitle(`${secNo++}. İlaçlama Özeti`));
      content.push({
        table: {
          headerRows: 1,
          dontBreakRows: true,
          widths: ['*', 62, 40, 72, 105],
          body: [
            [
              makeTableHeaderCell('İlaç / Ürün'),
              makeTableHeaderCell('Kategori'),
              makeTableHeaderCell('Uyg.', 'right'),
              makeTableHeaderCell('Maliyet', 'right'),
              makeTableHeaderCell('Hedef / Tarlalar'),
            ],
            ...pesticides.map((p) => [
              { text: p.productName, fontSize: 8, bold: true },
              { text: p.category, fontSize: 7.5 },
              { text: String(p.applicationCount), fontSize: 8, alignment: 'right' },
              { text: p.totalCostTry > 0 ? fmtTL(p.totalCostTry) : '—', fontSize: 8, alignment: 'right' },
              {
                text: [...p.targetPests, ...p.fieldNames].slice(0, 4).join(', ') || '—',
                fontSize: 7.5,
                color: STONE_MUTED,
              },
            ]),
          ],
        },
        layout: STANDARD_TABLE_LAYOUT,
      });
    }

    const soilEntries = analytics.soilAnalysisEntries ?? [];
    if (soilEntries.length > 0) {
      content.push(makeSectionTitle(`${secNo++}. Toprak Analizi Özeti`));
      content.push({
        table: {
          headerRows: 1,
          dontBreakRows: true,
          widths: [54, 95, '*', 64],
          body: [
            [
              makeTableHeaderCell('Tarih'),
              makeTableHeaderCell('Tarla'),
              makeTableHeaderCell('Analiz Özeti'),
              makeTableHeaderCell('Maliyet', 'right'),
            ],
            ...soilEntries.map((s) => [
              { text: s.date.slice(0, 10), fontSize: 8 },
              { text: s.fieldName, fontSize: 8, bold: true },
              { text: `${s.title} — ${s.summary}`, fontSize: 7.5 },
              { text: s.cost ? fmtTL(s.cost) : '—', fontSize: 8, alignment: 'right' },
            ]),
          ],
        },
        layout: STANDARD_TABLE_LAYOUT,
      });
    }
  }

  // 5) ÜRÜN ROTASYONU (MÜNAVEBE)
  if (sections.rotations && analytics.rotations.length > 0) {
    content.push(makeSectionTitle(`${secNo++}. Tarla Bazlı Ürün Rotasyonu (Münavebe)`));
    content.push({
      table: {
        headerRows: 1,
        dontBreakRows: true,
        widths: [105, 44, '*'],
        body: [
          [
            makeTableHeaderCell('Tarla'),
            makeTableHeaderCell('Alan', 'right'),
            makeTableHeaderCell('Ekim Zinciri (Eskiden Yeniye)'),
          ],
          ...analytics.rotations.map((rot) => [
            { text: rot.fieldName, fontSize: 8, bold: true },
            { text: `${fmtTR(rot.areaDekar)} da`, fontSize: 8, alignment: 'right' },
            {
              text: rot.steps
                .map(
                  (st) =>
                    `${st.seasonLabel.replace(' Sezonu', '')}: ${st.cropName}${st.yieldPerDekarKg ? ` (${st.yieldPerDekarKg} kg/da)` : ''}`,
                )
                .join('  ->  '),
              fontSize: 7.5,
            },
          ]),
        ],
      },
      layout: STANDARD_TABLE_LAYOUT,
    });
  }

  // 6) KRONOLOJİK İŞLEM GEÇMİŞİ
  if (sections.chronologicalEntries && entries.length > 0) {
    content.push(makeSectionTitle(`${secNo++}. Kronolojik İşlem ve Analiz Geçmişi (${entries.length} Kayıt)`));
    content.push({
      table: {
        headerRows: 1,
        dontBreakRows: true,
        widths: [50, 74, 58, 52, '*', 60],
        body: [
          [
            makeTableHeaderCell('Tarih'),
            makeTableHeaderCell('Tarla'),
            makeTableHeaderCell('Tür'),
            makeTableHeaderCell('Ürün'),
            makeTableHeaderCell('Detay & Not'),
            makeTableHeaderCell('Tutar', 'right'),
          ],
          ...entries.map((e) => {
            const amountText =
              e.revenue && e.cost
                ? `+${fmtTR(e.revenue, 0)} / -${fmtTR(e.cost, 0)}`
                : e.revenue
                  ? `+${fmtTL(e.revenue)}`
                  : e.cost
                    ? `-${fmtTL(e.cost)}`
                    : '—';
            const detail = [e.title, e.summary, e.notes ? `Not: ${e.notes}` : '']
              .filter(Boolean)
              .join(' • ');
            return [
              { text: e.date.slice(0, 10), fontSize: 7.5 },
              { text: e.fieldName, fontSize: 7.5, bold: true },
              { text: getEntryTypeLabel(e.entryType), fontSize: 7.5 },
              { text: e.cropName ?? '—', fontSize: 7.5 },
              { text: detail, fontSize: 7.5, color: STONE_MUTED },
              {
                text: amountText,
                fontSize: 7.5,
                bold: Boolean(e.revenue || e.cost),
                alignment: 'right',
                color: e.revenue ? INCOME_COLOR : e.cost ? EXPENSE_COLOR : STONE_MUTED,
              },
            ];
          }),
        ],
      },
      layout: STANDARD_TABLE_LAYOUT,
    });
  }

  return {
    pageSize: 'A4',
    pageMargins: [28, 28, 28, 36],
    defaultStyle: {
      font: 'Roboto',
      fontSize: 9,
      color: STONE_DARK,
    },
    styles: {
      sectionHeader: {
        fontSize: 10.5,
        bold: true,
        color: BRAND_DARK,
      },
    },
    footer: (currentPage: number, pageCount: number) => ({
      columns: [
        {
          text: `TarlaMetri • Tarla Geçmişi ve İstatistik Raporu • ${createdStr}`,
          fontSize: 7.5,
          color: STONE_MUTED,
        },
        {
          text: `Sayfa ${currentPage} / ${pageCount}`,
          fontSize: 7.5,
          color: STONE_MUTED,
          alignment: 'right',
        },
      ],
      margin: [28, 8, 28, 0],
    }),
    content,
  };
}

export async function generateFinancePdfBlob(
  payload: FinanceReportExportPayload,
): Promise<Blob> {
  const pdfMake = await loadPdfMake();
  const docDef = buildFinancePdfDocDefinition(payload);
  return pdfMake.createPdf(docDef).getBlob();
}

export async function downloadFinancePdf(
  payload: FinanceReportExportPayload,
  fileName = `TarlaMetri_GelirGider_${new Date().toISOString().slice(0, 10)}.pdf`,
): Promise<void> {
  const blob = await generateFinancePdfBlob(payload);
  triggerBlobDownload(blob, fileName);
}

export async function generateReportsPdfBlob(
  payload: AnalyticsReportExportPayload,
): Promise<Blob> {
  const pdfMake = await loadPdfMake();
  const docDef = buildReportsPdfDocDefinition(payload);
  return pdfMake.createPdf(docDef).getBlob();
}

export async function downloadReportsPdf(
  payload: AnalyticsReportExportPayload,
  fileName = `TarlaMetri_Rapor_${new Date().toISOString().slice(0, 10)}.pdf`,
): Promise<void> {
  const blob = await generateReportsPdfBlob(payload);
  triggerBlobDownload(blob, fileName);
}
