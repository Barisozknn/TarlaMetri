import { ACTIVITY_TYPE_META } from '../constants/fertilizers';
import type { Field, FinancialRecord, SoilAnalysis } from '../types';
import {
  isNativeApp,
  saveOrShareBlobNative,
  sharePrintableHtmlNative,
} from './nativePlatform';
import type { FertilizerAdviceReport } from './fertilizerAdvisor';
import type {
  HistoryFilterCriteria,
  ReportAnalyticsSummary,
  TimelineEntryType,
  UnifiedTimelineEntry,
} from './historyFilter';
import type { NpkReportResult } from './npkCalculator';
import type { ProfitabilityReport } from './profitCalculator';
import {
  DEFAULT_FINANCE_EXPORT_SECTIONS,
  DEFAULT_REPORTS_EXPORT_SECTIONS,
  computeMonthlyFinanceBreakdown,
  type AnalyticsReportExportPayload,
  type FinanceExportSections,
  type FinanceReportExportPayload,
  type ReportsExportSections,
} from './reportExportTypes';

/**
 * Excel/LibreOffice CSV Formül Enjeksiyonu (CSV Injection) koruması:
 * `=`, `+`, `-`, `@`, `\t`, `\r` ile başlayan metin hücrelerinin önüne `'` ekler
 * (saf sayısal değerler bozulmaz).
 */
export function escapeCsvCell(value: string | number | undefined | null): string {
  if (value === undefined || value === null) return '';
  let str = String(value);
  if (typeof value !== 'number' && /^[=+\-@\t\r]/.test(str)) {
    str = `'${str}`;
  }
  if (str.includes(';') || str.includes('"') || str.includes('\n') || str.includes('\r')) {
    return `"${str.replace(/"/g, '""')}"`;
  }
  return str;
}

function getEntryTypeLabel(type: TimelineEntryType): string {
  if (type === 'soil_analysis') return 'Toprak Analizi';
  return ACTIVITY_TYPE_META[type].label;
}

function escapeHtml(text: string): string {
  return text
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function buildInlineSvgBar(ratio01: number, colorHex: string, widthPx = 140): string {
  const pct = Math.max(4, Math.min(100, Math.round(ratio01 * 100)));
  const fillW = Math.round((widthPx * pct) / 100);
  return `<svg width="${widthPx}" height="10" viewBox="0 0 ${widthPx} 10" xmlns="http://www.w3.org/2000/svg" style="display:block">
    <rect x="0" y="1" width="${widthPx}" height="8" rx="4" fill="#e7e5e4"/>
    <rect x="0" y="1" width="${fillW}" height="8" rx="4" fill="${colorHex}"/>
  </svg>`;
}

const BRAND_LOGO_SVG = `<svg width="28" height="28" viewBox="0 0 32 32" xmlns="http://www.w3.org/2000/svg">
  <rect width="32" height="32" rx="8" fill="#166534"/>
  <path d="M8 22C11 16 15 12 24 10C22 18 17 22 8 22Z" fill="#fde68a"/>
  <path d="M8 22C12 19 16 16 21 13" stroke="#14532d" stroke-width="1.8" stroke-linecap="round"/>
</svg>`;

const PRINT_HTML_CSP_META =
  '<meta http-equiv="Content-Security-Policy" content="default-src \'none\'; style-src \'unsafe-inline\'; img-src data:;" />';

/**
 * Tarayıcı pop-up engelleyicisine takılmadan gizli <iframe> üzerinden doğrudan
 * A4 yazdırma / PDF olarak kaydetme penceresini açar.
 */
export function printHtmlViaHiddenIframe(html: string): boolean {
  if (isNativeApp()) {
    void sharePrintableHtmlNative(html);
    return true;
  }
  if (typeof document === 'undefined' || !document.body) return false;
  const iframe = document.createElement('iframe');
  iframe.setAttribute('aria-hidden', 'true');
  iframe.style.position = 'fixed';
  iframe.style.right = '0';
  iframe.style.bottom = '0';
  iframe.style.width = '0';
  iframe.style.height = '0';
  iframe.style.border = '0';
  iframe.style.visibility = 'hidden';
  document.body.appendChild(iframe);

  const cleanup = () => {
    if (iframe.parentNode) {
      iframe.parentNode.removeChild(iframe);
    }
  };

  const doc = iframe.contentDocument ?? iframe.contentWindow?.document;
  const win = iframe.contentWindow;
  if (!doc || !win) {
    cleanup();
    return false;
  }

  doc.open();
  doc.write(html);
  doc.close();

  const triggerPrint = () => {
    try {
      win.focus();
      win.print();
    } finally {
      setTimeout(cleanup, 1500);
    }
  };

  if (typeof win.addEventListener === 'function') {
    win.addEventListener('afterprint', cleanup, { once: true });
  }
  setTimeout(triggerPrint, 60);
  return true;
}

/**
 * Microsoft Excel'de Türkçe karakterler (ğ, ş, ı, İ, ö, ü, ç) bozulmadan
 * doğrudan sütunlu açılacak UTF-8 BOM + noktalı virgül (;) ayırıcılı CSV üretir.
 */
export function buildHistoryCsv(entries: UnifiedTimelineEntry[]): string {
  const headers = [
    'Tarih',
    'Tarla Adı',
    'Alan (Dekar)',
    'İşlem Türü',
    'Ürün',
    'Sezon',
    'Başlık',
    'Detay',
    'Maliyet (TL)',
    'Gelir (TL)',
    'Not',
  ];

  const rows = entries.map((e) =>
    [
      e.date,
      e.fieldName,
      e.fieldAreaDekar.toLocaleString('tr-TR'),
      getEntryTypeLabel(e.entryType),
      e.cropName ?? '',
      e.seasonLabel ?? '',
      e.title,
      e.summary,
      e.cost !== undefined ? e.cost.toLocaleString('tr-TR') : '',
      e.revenue !== undefined ? e.revenue.toLocaleString('tr-TR') : '',
      e.notes ?? '',
    ]
      .map(escapeCsvCell)
      .join(';'),
  );

  // \uFEFF UTF-8 BOM Excel'in Türkçe karakterleri otomatik tanımasını sağlar
  return '\uFEFF' + [headers.map(escapeCsvCell).join(';'), ...rows].join('\r\n');
}

export function downloadHistoryCsv(
  entries: UnifiedTimelineEntry[],
  fileName = `TarlaMetri_Rapor_${new Date().toISOString().slice(0, 10)}.csv`,
): void {
  const csvContent = buildHistoryCsv(entries);
  const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
  if (isNativeApp()) {
    void saveOrShareBlobNative(blob, fileName, 'CSV Raporunu Paylaş veya Kaydet');
    return;
  }
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = fileName;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(url);
}

export interface PrintableReportOptions {
  farmName?: string;
  npkReport?: NpkReportResult;
  sections?: ReportsExportSections;
}

/**
 * Yazdır / PDF Olarak Kaydet için vektörel SVG grafikli, tüm analiz bölümlerini
 * (NPK, Gübre, Verim, İlaçlama, Toprak Analizi, Münavebe, Kronolojik Geçmiş)
 * içeren kurumsal A4 Türkçe HTML raporu üretir.
 */
export function buildPrintableReportHtml(
  entries: UnifiedTimelineEntry[],
  analytics: ReportAnalyticsSummary,
  criteria: HistoryFilterCriteria,
  fields?: Field[],
  options?: PrintableReportOptions,
): string {
  const sections = options?.sections ?? DEFAULT_REPORTS_EXPORT_SECTIONS;
  const farmName = options?.farmName?.trim();
  const npkReport = options?.npkReport;

  const dateRangeLabel =
    criteria.startDate || criteria.endDate
      ? `${criteria.startDate || 'Başlangıç'} — ${criteria.endDate || 'Bugün'}`
      : 'Tüm Zamanlar';

  const filterBadges: string[] = [`Tarih: ${dateRangeLabel}`];

  if (criteria.fieldIds.length > 0) {
    const fieldNameMap = new Map((fields ?? []).map((f) => [f.id, f.customName]));
    const names = criteria.fieldIds
      .map((id) => fieldNameMap.get(id) ?? id)
      .join(', ');
    filterBadges.push(`Tarlalar: ${names}`);
  } else {
    filterBadges.push('Tarlalar: Tümü');
  }

  if (criteria.types.length > 0) {
    const typeLabels = criteria.types.map(getEntryTypeLabel).join(', ');
    filterBadges.push(`İşlem Türleri: ${typeLabels}`);
  } else {
    filterBadges.push('İşlem Türleri: Tümü');
  }

  if (criteria.cropName) {
    filterBadges.push(`Ürün: ${criteria.cropName}`);
  }

  if (criteria.seasonLabel) {
    filterBadges.push(`Sezon: ${criteria.seasonLabel}`);
  }

  if (criteria.searchQuery.trim()) {
    filterBadges.push(`Arama: "${criteria.searchQuery.trim()}"`);
  }

  const totalRevenueTry = entries.reduce((sum, e) => sum + (e.revenue ?? 0), 0);

  const kpiSectionHtml = sections.overviewAndTypes
    ? `<div class="kpis">
    <div class="kpi"><div class="kpi-label">Filtrelenen Kayıt</div><div class="kpi-val">${analytics.totalRecords}</div></div>
    <div class="kpi"><div class="kpi-label">Toplam Hasat</div><div class="kpi-val">${analytics.totalHarvestKg.toLocaleString('tr-TR')} kg</div></div>
    <div class="kpi"><div class="kpi-label">Kayıtlı Maliyet</div><div class="kpi-val">${analytics.totalCostTry.toLocaleString('tr-TR')} TL</div></div>
    <div class="kpi"><div class="kpi-label">${totalRevenueTry > 0 ? 'Hasat Geliri' : 'Ort. Verim'}</div><div class="kpi-val">${totalRevenueTry > 0 ? `${totalRevenueTry.toLocaleString('tr-TR')} TL` : `${analytics.averageYieldPerDekarKg.toLocaleString('tr-TR')} kg/da`}</div></div>
  </div>`
    : '';

  const typeBreakdown = analytics.typeBreakdown ?? [];
  const maxTypeCnt = Math.max(...typeBreakdown.map((t) => t.count), 1);
  const typeSectionHtml =
    sections.overviewAndTypes && typeBreakdown.length > 0
      ? `<div class="section-block">
  <h2>İşlem Türü Dağılımı</h2>
  <table>
    <thead><tr><th>İşlem Türü</th><th>Yoğunluk</th><th class="num">Kayıt</th><th class="num">Maliyet</th></tr></thead>
    <tbody>${typeBreakdown
      .map(
        (t) => `
      <tr>
        <td><strong>${escapeHtml(t.label)}</strong></td>
        <td>${buildInlineSvgBar(t.count / maxTypeCnt, '#15803d', 130)}</td>
        <td class="num">${t.count}</td>
        <td class="num">${t.totalCostTry > 0 ? `${t.totalCostTry.toLocaleString('tr-TR')} TL` : '—'}</td>
      </tr>`,
      )
      .join('')}</tbody>
  </table>
  </div>`
      : '';

  const npkSectionHtml =
    sections.npkAndFertilizer && npkReport && npkReport.rows.length > 0
      ? `<div class="section-block">
  <h2>Saf NPK Gübre Bütçesi (N · P₂O₅ · K₂O)</h2>
  <div class="summary-strip">
    Genel Ortalama (${npkReport.totalAreaDekar.toLocaleString('tr-TR')} da):
    <strong>N: ${npkReport.totals.nitrogenPerDekarKg.toLocaleString('tr-TR')} kg/da</strong> (${npkReport.totals.totalNitrogenKg.toLocaleString('tr-TR')} kg) •
    <strong>P₂O₅: ${npkReport.totals.phosphorusPerDekarKg.toLocaleString('tr-TR')} kg/da</strong> (${npkReport.totals.totalPhosphorusKg.toLocaleString('tr-TR')} kg) •
    <strong>K₂O: ${npkReport.totals.potassiumPerDekarKg.toLocaleString('tr-TR')} kg/da</strong> (${npkReport.totals.totalPotassiumKg.toLocaleString('tr-TR')} kg)
  </div>
  <table>
    <thead><tr><th>Tarla / Ürün</th><th class="num">Alan</th><th class="num">Saf N (kg/da)</th><th class="num">Saf P₂O₅ (kg/da)</th><th class="num">Saf K₂O (kg/da)</th><th class="num">Uyg.</th></tr></thead>
    <tbody>${npkReport.rows
      .map(
        (r) => `
      <tr>
        <td><strong>${escapeHtml(r.fieldName)}</strong>${r.cropName ? ` <small>(${escapeHtml(r.cropName)})</small>` : ''}</td>
        <td class="num">${r.areaDekar.toLocaleString('tr-TR')} da</td>
        <td class="num"><strong>${r.nitrogenPerDekarKg.toLocaleString('tr-TR')}</strong> <small>(${r.totalNitrogenKg.toLocaleString('tr-TR')} kg)</small></td>
        <td class="num"><strong>${r.phosphorusPerDekarKg.toLocaleString('tr-TR')}</strong> <small>(${r.totalPhosphorusKg.toLocaleString('tr-TR')} kg)</small></td>
        <td class="num"><strong>${r.potassiumPerDekarKg.toLocaleString('tr-TR')}</strong> <small>(${r.totalPotassiumKg.toLocaleString('tr-TR')} kg)</small></td>
        <td class="num">${r.applicationCount}</td>
      </tr>`,
      )
      .join('')}</tbody>
  </table>
  </div>`
      : '';

  const maxFertAmt = Math.max(...analytics.fertilizerSummary.map((f) => f.totalAmount), 1);
  const fertSectionHtml =
    sections.npkAndFertilizer && analytics.fertilizerSummary.length > 0
      ? `<div class="section-block">
  <h2>Çeşit Bazında Gübre Tüketimi</h2>
  <table>
    <thead><tr><th>Gübre Çeşidi</th><th>Tüketim Grafiği</th><th class="num">Uygulama</th><th class="num">Toplam Miktar</th></tr></thead>
    <tbody>${analytics.fertilizerSummary
      .map(
        (f) => `
          <tr>
            <td><strong>${escapeHtml(f.fertilizerType)}</strong></td>
            <td>${buildInlineSvgBar(f.totalAmount / maxFertAmt, '#16a34a', 130)}</td>
            <td class="num">${f.applicationCount} uygulama</td>
            <td class="num"><strong>${f.totalAmount.toLocaleString('tr-TR')} ${escapeHtml(f.unit)}</strong></td>
          </tr>`,
      )
      .join('')}</tbody>
  </table>
  </div>`
      : '';

  const maxYield = Math.max(...analytics.yieldComparisons.map((y) => y.yieldPerDekarKg), 1);
  const yieldSectionHtml =
    sections.yieldComparison && analytics.yieldComparisons.length > 0
      ? `<div class="section-block">
  <h2>Tarla Verim Karşılaştırması (kg/da)</h2>
  <table>
    <thead><tr><th>Tarla</th><th>Ürün / Yıl</th><th>Verim Grafiği</th><th class="num">Toplam Hasat</th><th class="num">Verim (kg/da)</th></tr></thead>
    <tbody>${analytics.yieldComparisons
      .map(
        (y) => `
      <tr>
        <td><strong>${escapeHtml(y.fieldName)}</strong></td>
        <td>${escapeHtml(y.cropName)} (${escapeHtml(y.harvestDate.slice(0, 4))})</td>
        <td>${buildInlineSvgBar(y.yieldPerDekarKg / maxYield, '#d97706', 130)}</td>
        <td class="num">${y.totalYieldKg.toLocaleString('tr-TR')} kg</td>
        <td class="num"><strong>${y.yieldPerDekarKg.toLocaleString('tr-TR')} kg/da</strong></td>
      </tr>`,
      )
      .join('')}</tbody>
  </table>
  </div>`
      : '';

  const pesticides = analytics.pesticideSummary ?? [];
  const pesticideSectionHtml =
    sections.pesticideAndSoil && pesticides.length > 0
      ? `<div class="section-block">
  <h2>İlaçlama Özeti</h2>
  <table>
    <thead><tr><th>İlaç / Ürün</th><th>Kategori</th><th class="num">Uyg.</th><th class="num">Maliyet</th><th>Tarlalar &amp; Hedefler</th></tr></thead>
    <tbody>${pesticides
      .map(
        (p) => `
      <tr>
        <td><strong>${escapeHtml(p.productName)}</strong></td>
        <td>${escapeHtml(p.category)}</td>
        <td class="num">${p.applicationCount}</td>
        <td class="num">${p.totalCostTry > 0 ? `${p.totalCostTry.toLocaleString('tr-TR')} TL` : '—'}</td>
        <td><small>${escapeHtml([...p.targetPests, ...p.fieldNames].join(', ') || '—')}</small></td>
      </tr>`,
      )
      .join('')}</tbody>
  </table>
  </div>`
      : '';

  const soilEntries = analytics.soilAnalysisEntries ?? [];
  const soilSectionHtml =
    sections.pesticideAndSoil && soilEntries.length > 0
      ? `<div class="section-block">
  <h2>Toprak Analizi Özeti</h2>
  <table>
    <thead><tr><th>Tarih</th><th>Tarla</th><th>Analiz Özeti</th><th class="num">Maliyet</th></tr></thead>
    <tbody>${soilEntries
      .map(
        (s) => `
      <tr>
        <td>${escapeHtml(s.date.slice(0, 10))}</td>
        <td><strong>${escapeHtml(s.fieldName)}</strong></td>
        <td>${escapeHtml(s.title)} — <small>${escapeHtml(s.summary)}</small></td>
        <td class="num">${s.cost ? `${s.cost.toLocaleString('tr-TR')} TL` : '—'}</td>
      </tr>`,
      )
      .join('')}</tbody>
  </table>
  </div>`
      : '';

  const rotationSectionHtml =
    sections.rotations && analytics.rotations.length > 0
      ? `<div class="section-block">
  <h2>Tarla Bazlı Ürün Rotasyonu (Münavebe)</h2>
  <table>
    <thead><tr><th>Tarla</th><th class="num">Alan</th><th>Ekim Zinciri (Eskiden Yeniye)</th></tr></thead>
    <tbody>${analytics.rotations
      .map((rot) => {
        const chain = rot.steps
          .map(
            (st) =>
              `${st.seasonLabel.replace(' Sezonu', '')}: ${st.cropName}${st.yieldPerDekarKg ? ` (${st.yieldPerDekarKg} kg/da)` : ''}`,
          )
          .join(' → ');
        return `
      <tr>
        <td><strong>${escapeHtml(rot.fieldName)}</strong></td>
        <td class="num">${rot.areaDekar.toLocaleString('tr-TR')} da</td>
        <td>${escapeHtml(chain)}</td>
      </tr>`;
      })
      .join('')}</tbody>
  </table>
  </div>`
      : '';

  const timelineRowsHtml =
    entries.length > 0
      ? entries
          .map((e) => {
            const noteLine = e.notes
              ? `<br/><small><em>Not: ${escapeHtml(e.notes)}</em></small>`
              : '';
            const amountParts: string[] = [];
            if (e.cost) {
              amountParts.push(`-${e.cost.toLocaleString('tr-TR')} TL`);
            }
            if (e.revenue) {
              amountParts.push(
                `<span style="color:#15803d;font-weight:700">+${e.revenue.toLocaleString('tr-TR')} TL</span>`,
              );
            }
            return `
          <tr>
            <td>${escapeHtml(e.date)}</td>
            <td>${escapeHtml(e.fieldName)}</td>
            <td>${escapeHtml(getEntryTypeLabel(e.entryType))}</td>
            <td>${escapeHtml(e.cropName ?? '—')}</td>
            <td><strong>${escapeHtml(e.title)}</strong><br/><small>${escapeHtml(e.summary)}</small>${noteLine}</td>
            <td class="num">${amountParts.length > 0 ? amountParts.join('<br/>') : '—'}</td>
          </tr>`;
          })
          .join('')
      : '<tr><td colspan="6">Filtreye uygun kayıt bulunamadı.</td></tr>';

  const chronologicalSectionHtml = sections.chronologicalEntries
    ? `<div class="section-block">
  <h2>Kronolojik İşlem ve Analiz Geçmişi</h2>
  <table>
    <thead><tr><th>Tarih</th><th>Tarla</th><th>Tür</th><th>Ürün</th><th>Detay &amp; Not</th><th class="num">Tutar</th></tr></thead>
    <tbody>${timelineRowsHtml}</tbody>
  </table>
  </div>`
    : '';

  return `<!doctype html>
<html lang="tr">
<head>
  <meta charset="UTF-8" />
  ${PRINT_HTML_CSP_META}
  <title>${farmName ? `${escapeHtml(farmName)} — ` : ''}TarlaMetri Tarla Geçmişi ve İstatistik Raporu</title>
  <style>
    @page { size: A4; margin: 12mm; }
    * { box-sizing: border-box; -webkit-print-color-adjust: exact; print-color-adjust: exact; }
    body { font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif; color: #1c1917; margin: 16px; font-size: 11.5px; line-height: 1.4; }
    .banner { display: flex; align-items: center; justify-content: space-between; gap: 12px; background: #14532d; color: #fff; border-radius: 12px; padding: 14px 16px; margin-bottom: 12px; }
    .banner-left { display: flex; align-items: center; gap: 10px; }
    .banner-kicker { font-size: 9px; font-weight: 700; letter-spacing: 0.08em; text-transform: uppercase; color: #a7f3d0; }
    h1 { color: #fff; margin: 2px 0 0 0; font-size: 17px; }
    .banner-right { text-align: right; font-size: 10px; color: #d1fae5; }
    .banner-right strong { display: block; font-size: 12px; color: #fff; }
    .filters { display: flex; flex-wrap: wrap; gap: 6px; margin-bottom: 14px; }
    .filter-chip { background: #ecfdf5; border: 1px solid #a7f3d0; color: #065f46; border-radius: 999px; padding: 2px 9px; font-size: 10.5px; font-weight: 600; }
    .kpis { display: grid; grid-template-columns: repeat(4, 1fr); gap: 8px; margin-bottom: 16px; }
    .kpi { border: 1px solid #d6d3d1; border-radius: 10px; padding: 9px 10px; background: #fafaf9; break-inside: avoid; }
    .kpi-label { font-size: 9.5px; text-transform: uppercase; color: #78716c; font-weight: 700; }
    .kpi-val { font-size: 15px; font-weight: 800; color: #14532d; margin-top: 3px; }
    .summary-strip { background: #ecfdf5; border: 1px solid #bbf7d0; border-radius: 8px; padding: 7px 10px; margin-bottom: 8px; font-size: 10.5px; color: #065f46; }
    .section-block { margin-bottom: 14px; }
    h2 { font-size: 13px; color: #14532d; margin: 14px 0 6px 0; border-bottom: 2px solid #dcfce7; padding-bottom: 3px; break-after: avoid; }
    table { width: 100%; border-collapse: collapse; margin-bottom: 10px; }
    thead { display: table-header-group; }
    tr { break-inside: avoid; }
    th, td { border: 1px solid #e7e5e4; padding: 5px 7px; text-align: left; vertical-align: top; }
    th { background: #166534; color: #fff; font-size: 10.5px; font-weight: 700; }
    tbody tr:nth-child(even) { background: #fafaf9; }
    .num { text-align: right; white-space: nowrap; }
    small { color: #57534e; }
    .footer { margin-top: 14px; border-top: 1px solid #e7e5e4; padding-top: 6px; font-size: 9.5px; color: #78716c; display: flex; justify-content: space-between; }
    @media print { body { margin: 0; } }
  </style>
</head>
<body>
  <div class="banner">
    <div class="banner-left">
      ${BRAND_LOGO_SVG}
      <div>
        <div class="banner-kicker">${farmName ? `${escapeHtml(farmName)} • ` : ''}TARLAMETRİ</div>
        <h1>TarlaMetri — Tarla Geçmişi &amp; İstatistik Raporu</h1>
      </div>
    </div>
    <div class="banner-right">
      Dönem: ${escapeHtml(dateRangeLabel)}
      <strong>Oluşturma: ${escapeHtml(new Date().toLocaleDateString('tr-TR'))}</strong>
    </div>
  </div>
  <div class="filters">${filterBadges.map((b) => `<span class="filter-chip">${escapeHtml(b)}</span>`).join('')}</div>

  ${kpiSectionHtml}
  ${typeSectionHtml}
  ${npkSectionHtml}
  ${fertSectionHtml}
  ${yieldSectionHtml}
  ${pesticideSectionHtml}
  ${soilSectionHtml}
  ${rotationSectionHtml}
  ${chronologicalSectionHtml}

  <div class="footer">
    <span>TarlaMetri — Akıllı Tarla &amp; Parsel Yönetimi</span>
    <span>${escapeHtml(dateRangeLabel)}</span>
  </div>
</body>
</html>`;
}

export function openPrintableReport(
  entries: UnifiedTimelineEntry[],
  analytics: ReportAnalyticsSummary,
  criteria: HistoryFilterCriteria,
  fields?: Field[],
  options?: PrintableReportOptions,
): boolean {
  const html = buildPrintableReportHtml(entries, analytics, criteria, fields, options);
  const printWin = window.open('', '_blank', 'width=960,height=720');
  if (!printWin) return false;
  printWin.document.open();
  printWin.document.write(html);
  printWin.document.close();
  printWin.focus();
  printWin.print();
  return true;
}

export function printEnhancedAnalyticsReport(
  payload: AnalyticsReportExportPayload,
): boolean {
  const html = buildPrintableReportHtml(
    payload.entries,
    payload.analytics,
    payload.criteria,
    payload.fields,
    {
      farmName: payload.farmName,
      npkReport: payload.npkReport,
      sections: payload.sections,
    },
  );
  return printHtmlViaHiddenIframe(html);
}

function formatRangeForPrint(range: { min: number; max: number }, unit: string): string {
  const minStr = range.min.toLocaleString('tr-TR', { maximumFractionDigits: 1 });
  const maxStr = range.max.toLocaleString('tr-TR', { maximumFractionDigits: 1 });
  return range.min === range.max ? `${maxStr} ${unit}` : `${minStr} – ${maxStr} ${unit}`;
}

/**
 * Gübre & Islah Danışmanı çıktısını bayi veya ziraat mühendisiyle paylaşmak
 * için temiz A4 Türkçe yazdırılabilir / PDF reçete HTML belgesine dönüştürür.
 */
export function buildPrintableFertilizerPrescriptionHtml(params: {
  field: Field;
  analysis: SoilAnalysis;
  report: FertilizerAdviceReport;
}): string {
  const { field, analysis, report } = params;
  const irrigationLabel = report.irrigationMode === 'irrigated' ? 'Sulu Tarım' : 'Kuru Tarım';
  const analysisDateStr = new Date(analysis.analysisDate).toLocaleDateString('tr-TR');

  const soilSnapshotItems: string[] = [];
  if (analysis.ph !== undefined) soilSnapshotItems.push(`pH: ${analysis.ph.toLocaleString('tr-TR')}`);
  if (analysis.organicMatterPercent !== undefined) {
    soilSnapshotItems.push(`Organik Madde: %${analysis.organicMatterPercent.toLocaleString('tr-TR')}`);
  }
  if (analysis.phosphorus !== undefined) {
    soilSnapshotItems.push(`Olsen P₂O₅: ${analysis.phosphorus.toLocaleString('tr-TR')} kg/da`);
  }
  if (analysis.potassium !== undefined) {
    soilSnapshotItems.push(`K₂O: ${analysis.potassium.toLocaleString('tr-TR')} kg/da`);
  }
  if (analysis.limePercent !== undefined) {
    soilSnapshotItems.push(`Kireç: %${analysis.limePercent.toLocaleString('tr-TR')}`);
  }
  if (analysis.salinityEc !== undefined) {
    soilSnapshotItems.push(`EC: ${analysis.salinityEc.toLocaleString('tr-TR')} mS/cm`);
  }
  if (analysis.texture) {
    soilSnapshotItems.push(`Bünye: ${analysis.texture}`);
  }

  const nutrientRowsHtml = report.nutrients
    .map(
      (n) => `
      <tr>
        <td><strong>${escapeHtml(n.label)}</strong><br/><small>${escapeHtml(n.soilClassLabel)}</small></td>
        <td>${n.status === 'missing_soil_data' ? '—' : escapeHtml(formatRangeForPrint(n.recommendedPerDekar, 'kg/da'))}</td>
        <td>${escapeHtml(n.appliedPerDekar.toLocaleString('tr-TR'))} kg/da</td>
        <td><strong>${n.status === 'missing_soil_data' ? '—' : escapeHtml(formatRangeForPrint(n.remainingPerDekar, 'kg/da'))}</strong></td>
        <td><small>${escapeHtml(n.explanation)}</small></td>
      </tr>`,
    )
    .join('');

  const stepsRowsHtml =
    report.applicationSteps.length > 0
      ? report.applicationSteps
          .map(
            (s) => `
      <tr>
        <td><strong>Adım ${s.stepNumber}: ${escapeHtml(s.title)}</strong><br/><small>${escapeHtml(s.timingLabel)}</small></td>
        <td><strong>${escapeHtml(s.fertilizerName)}</strong><br/><small>${escapeHtml(s.formulaLabel)}</small></td>
        <td><strong>${escapeHtml(formatRangeForPrint(s.perDekarKg, 'kg/da'))}</strong></td>
        <td>${escapeHtml(formatRangeForPrint(s.totalFieldKg, 'kg'))}<br/><small>≈ ${escapeHtml(formatRangeForPrint(s.bags50Kg, 'çuval (50 kg)'))}</small></td>
        <td><small>${escapeHtml(s.rationale)}${s.warning ? `<br/><strong style="color:#b91c1c">Uyarı: ${escapeHtml(s.warning)}</strong>` : ''}</small></td>
      </tr>`,
          )
          .join('')
      : '<tr><td colspan="5">Seçili ürün için ek ticari gübre adımı gerekmiyor.</td></tr>';

  const alertsHtml =
    report.amendmentAlerts.length > 0
      ? `<h2>Mikro Element &amp; Toprak Islahı Önerileri</h2>
      <ul>${report.amendmentAlerts
        .map(
          (a) =>
            `<li><strong>${escapeHtml(a.title)}:</strong> ${escapeHtml(a.detail)} <small>(${escapeHtml(a.source)})</small></li>`,
        )
        .join('')}</ul>`
      : '';

  const creditHtml = report.previousCropNitrogenCredit
    ? `<div class="note-box"><strong>Baklagil Ön Bitki Azot Kredisi (−${escapeHtml(report.previousCropNitrogenCredit.creditKgPerDekar.toLocaleString('tr-TR'))} kg/da saf N):</strong> ${escapeHtml(report.previousCropNitrogenCredit.note)}</div>`
    : '';

  return `<!doctype html>
<html lang="tr">
<head>
  <meta charset="UTF-8" />
  ${PRINT_HTML_CSP_META}
  <title>TarlaMetri Gübre Reçetesi — ${escapeHtml(field.customName)} (${escapeHtml(report.cropName)})</title>
  <style>
    body { font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif; color: #1c1917; margin: 22px; font-size: 12px; }
    h1 { color: #14532d; margin: 0 0 4px 0; font-size: 19px; }
    .meta { color: #57534e; margin-bottom: 12px; }
    .chips { display: flex; flex-wrap: wrap; gap: 6px; margin-bottom: 14px; }
    .chip { background: #ecfdf5; border: 1px solid #a7f3d0; color: #065f46; border-radius: 999px; padding: 3px 10px; font-size: 11px; font-weight: 600; }
    .note-box { background: #f0fdf4; border: 1px solid #bbf7d0; border-radius: 8px; padding: 8px 10px; margin-bottom: 12px; font-size: 11px; }
    h2 { font-size: 14px; color: #14532d; margin: 16px 0 8px 0; border-bottom: 2px solid #dcfce7; padding-bottom: 4px; }
    table { width: 100%; border-collapse: collapse; margin-bottom: 14px; }
    th, td { border: 1px solid #e7e5e4; padding: 6px 8px; text-align: left; vertical-align: top; }
    th { background: #f5f5f4; font-size: 11px; color: #44403c; }
    ul { margin: 6px 0 12px 18px; padding: 0; }
    li { margin-bottom: 5px; line-height: 1.4; }
    small { color: #57534e; }
    .footer { margin-top: 16px; border-top: 1px solid #e7e5e4; padding-top: 8px; font-size: 10px; color: #57534e; }
    @media print { body { margin: 10mm; } }
  </style>
</head>
<body>
  <h1>TarlaMetri — Bilimsel Gübreleme &amp; Toprak Islahı Reçetesi</h1>
  <div class="meta">
    Tarla: <strong>${escapeHtml(field.customName)}</strong> (${field.calculatedAreaDekar.toLocaleString('tr-TR', { maximumFractionDigits: 2 })} da)
    • Ürün: <strong>${escapeHtml(report.cropName)}</strong> (${escapeHtml(irrigationLabel)})
    ${report.provinceName ? ` • İl: <strong>${escapeHtml(report.provinceName)}</strong>` : ''}
    ${report.effectiveTargetYieldKgPerDekar > 0 ? ` • Hedef Verim: <strong>${report.effectiveTargetYieldKgPerDekar.toLocaleString('tr-TR')} ${escapeHtml(report.yieldUnitLabel)}</strong>` : ''}
    • Tarih: ${escapeHtml(new Date().toLocaleDateString('tr-TR'))}
  </div>

  <div class="chips">
    <span class="chip">Analiz Tarihi: ${escapeHtml(analysisDateStr)}</span>
    ${soilSnapshotItems.map((item) => `<span class="chip">${escapeHtml(item)}</span>`).join('')}
  </div>

  ${creditHtml}

  <h2>1. Saf Besin Bilançosu (N — P₂O₅ — K₂O)</h2>
  <table>
    <thead><tr><th>Saf Besin</th><th>Sezonluk Tavsiye</th><th>Atılan</th><th>Kalan İhtiyaç</th><th>Agronomik Açıklama</th></tr></thead>
    <tbody>${nutrientRowsHtml}</tbody>
  </table>

  <h2>2. Aşamalı Ticari Gübre Uygulama Programı (${field.calculatedAreaDekar.toLocaleString('tr-TR', { maximumFractionDigits: 2 })} Dekar)</h2>
  <table>
    <thead><tr><th>Uygulama Dönemi</th><th>Seçili Gübre</th><th>Dekara Doz</th><th>Tarla Toplamı / Çuval</th><th>Notlar &amp; Uyarılar</th></tr></thead>
    <tbody>${stepsRowsHtml}</tbody>
  </table>

  ${alertsHtml}

  <div class="footer">
    <strong>Referanslar:</strong> TAGEM / Ülgen &amp; Yurtsever (1995), TTAE, Sys et al. (1993), FAO-29 / Maas &amp; Grattan (1999), Lindsay &amp; Norvell (1978), USDA Handbook 60.<br/>
    <strong>Bilgilendirme:</strong> Bu reçete standart laboratuvar analiz değerleri ve akademik referans aralıklarına dayanır; nihai uygulama kararında yerel bir Ziraat Mühendisi görüşü alınması önerilir.
  </div>
</body>
</html>`;
}

export function openPrintableFertilizerPrescription(params: {
  field: Field;
  analysis: SoilAnalysis;
  report: FertilizerAdviceReport;
}): boolean {
  const html = buildPrintableFertilizerPrescriptionHtml(params);
  const printWin = window.open('', '_blank', 'width=960,height=720');
  if (!printWin) return false;
  printWin.document.open();
  printWin.document.write(html);
  printWin.document.close();
  printWin.focus();
  printWin.print();
  return true;
}

/**
 * Gelir-Gider kayıtlarını UTF-8 BOM + noktalı virgül (;) Türkçe uyumlu CSV üretir.
 */
export function buildFinanceCsv(
  records: FinancialRecord[],
  fields: Field[],
): string {
  const fieldMap = new Map(fields.map((f) => [f.id, f.customName]));
  const headers = [
    'Tarih',
    'Tür',
    'Kategori',
    'Tarla',
    'Tutar (TL)',
    'Miktar',
    'Birim',
    'Birim Fiyat (TL)',
    'Karşı Taraf',
    'Not',
  ];

  const rows = records.map((r) =>
    [
      r.date.slice(0, 10),
      r.recordType === 'income' ? 'Gelir' : 'Gider',
      r.category,
      r.fieldId ? fieldMap.get(r.fieldId) ?? 'Silinmiş Tarla' : 'Genel İşletme',
      r.amountTry.toLocaleString('tr-TR'),
      r.quantity !== undefined ? r.quantity.toLocaleString('tr-TR') : '',
      r.unit ?? '',
      r.unitPriceTry !== undefined ? r.unitPriceTry.toLocaleString('tr-TR') : '',
      r.counterparty ?? '',
      r.notes ?? '',
    ]
      .map(escapeCsvCell)
      .join(';'),
  );

  return '\uFEFF' + [headers.map(escapeCsvCell).join(';'), ...rows].join('\r\n');
}

export function downloadFinanceCsv(
  records: FinancialRecord[],
  fields: Field[],
  fileName = `TarlaMetri_GelirGider_${new Date().toISOString().slice(0, 10)}.csv`,
): void {
  const csv = buildFinanceCsv(records, fields);
  const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
  if (isNativeApp()) {
    void saveOrShareBlobNative(blob, fileName, 'Gelir/Gider CSV Dosyasını Paylaş');
    return;
  }
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = fileName;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(url);
}

export interface PrintableFinanceOptions {
  records?: FinancialRecord[];
  fields?: Field[];
  filterBadges?: string[];
  farmName?: string;
  sections?: FinanceExportSections;
}

export function buildPrintableFinanceHtml(
  report: ProfitabilityReport,
  dateRangeLabel: string,
  options?: PrintableFinanceOptions,
): string {
  const sections = options?.sections ?? DEFAULT_FINANCE_EXPORT_SECTIONS;
  const records = options?.records ?? [];
  const fields = options?.fields ?? [];
  const farmName = options?.farmName?.trim();
  const fieldMap = new Map(fields.map((f) => [f.id, f.customName]));
  const filterBadges =
    options?.filterBadges && options.filterBadges.length > 0
      ? options.filterBadges
      : [`Dönem: ${dateRangeLabel}`];

  const fieldRowsHtml =
    report.fieldRows.length > 0
      ? report.fieldRows
          .map(
            (r) => `
          <tr>
            <td><strong>${escapeHtml(r.fieldName)}</strong></td>
            <td class="num">${r.areaDekar.toLocaleString('tr-TR')} da</td>
            <td class="num inc">${r.totalIncomeTry.toLocaleString('tr-TR')} TL</td>
            <td class="num exp">${r.totalExpenseTry.toLocaleString('tr-TR')} TL</td>
            <td class="num ${r.netProfitTry >= 0 ? 'inc' : 'exp'}"><strong>${r.netProfitTry >= 0 ? '+' : ''}${r.netProfitTry.toLocaleString('tr-TR')} TL</strong></td>
            <td class="num"><strong>${r.netProfitPerDekarTry.toLocaleString('tr-TR')} TL/da</strong></td>
            <td class="num">${r.breakevenCostPerKgTry !== null ? `${r.breakevenCostPerKgTry.toLocaleString('tr-TR')} TL/kg` : '—'}</td>
          </tr>`,
          )
          .join('')
      : '<tr><td colspan="7">Tarla bazlı finans kaydı yok.</td></tr>';

  const summaryAndFieldsHtml = sections.summaryAndProfitability
    ? `<div class="kpis">
    <div class="kpi"><div class="kpi-label">Toplam Gelir</div><div class="kpi-val inc">${report.totalIncomeTry.toLocaleString('tr-TR')} TL</div></div>
    <div class="kpi"><div class="kpi-label">Toplam Gider</div><div class="kpi-val exp">${report.totalExpenseTry.toLocaleString('tr-TR')} TL</div></div>
    <div class="kpi"><div class="kpi-label">Net Kâr / Zarar</div><div class="kpi-val ${report.netProfitTry >= 0 ? 'inc' : 'exp'}">${report.netProfitTry >= 0 ? '+' : ''}${report.netProfitTry.toLocaleString('tr-TR')} TL</div></div>
    <div class="kpi"><div class="kpi-label">Dekara Net Kazanç</div><div class="kpi-val">${report.avgNetProfitPerDekarTry.toLocaleString('tr-TR')} TL/da</div></div>
  </div>
  <div class="section-block">
    <h2>Tarla Bazlı Kârlılık ve 1 kg Başabaş Üretim Maliyeti</h2>
    <table>
      <thead><tr><th>Tarla</th><th class="num">Alan</th><th class="num">Gelir</th><th class="num">Gider</th><th class="num">Net Kâr</th><th class="num">TL / Dekar</th><th class="num">1 kg Maliyet</th></tr></thead>
      <tbody>${fieldRowsHtml}</tbody>
    </table>
  </div>`
    : '';

  const allCats = [
    ...report.expenseByCategory.map((c) => ({ ...c, kind: 'Gider' as const })),
    ...report.incomeByCategory.map((c) => ({ ...c, kind: 'Gelir' as const })),
  ];
  const maxCatVal = Math.max(...allCats.map((c) => c.totalTry), 1);
  const categoryHtml =
    sections.categoryAndMonthly && allCats.length > 0
      ? `<div class="section-block">
    <h2>Gider ve Gelir Kategori Dağılımı</h2>
    <table>
      <thead><tr><th>Tür</th><th>Kategori</th><th>Dağılım</th><th class="num">Adet</th><th class="num">Toplam Tutar</th><th class="num">Pay</th></tr></thead>
      <tbody>${allCats
        .map(
          (c) => `
        <tr>
          <td class="${c.kind === 'Gelir' ? 'inc' : 'exp'}"><strong>${c.kind}</strong></td>
          <td>${escapeHtml(c.category)}</td>
          <td>${buildInlineSvgBar(c.totalTry / maxCatVal, c.kind === 'Gelir' ? '#15803d' : '#dc2626', 120)}</td>
          <td class="num">${c.count}</td>
          <td class="num"><strong>${c.totalTry.toLocaleString('tr-TR')} TL</strong></td>
          <td class="num">%${c.percent.toLocaleString('tr-TR')}</td>
        </tr>`,
        )
        .join('')}</tbody>
    </table>
  </div>`
      : '';

  const monthly = computeMonthlyFinanceBreakdown(records);
  const monthlyHtml =
    sections.categoryAndMonthly && monthly.length > 0
      ? `<div class="section-block">
    <h2>Aylık Nakit Akışı Özeti</h2>
    <table>
      <thead><tr><th>Ay</th><th class="num">Gelir</th><th class="num">Gider</th><th class="num">Net Bakiye</th><th class="num">Hareket</th></tr></thead>
      <tbody>${monthly
        .map(
          (m) => `
        <tr>
          <td><strong>${escapeHtml(m.label)}</strong></td>
          <td class="num inc">${m.incomeTry.toLocaleString('tr-TR')} TL</td>
          <td class="num exp">${m.expenseTry.toLocaleString('tr-TR')} TL</td>
          <td class="num ${m.netTry >= 0 ? 'inc' : 'exp'}"><strong>${m.netTry >= 0 ? '+' : ''}${m.netTry.toLocaleString('tr-TR')} TL</strong></td>
          <td class="num">${m.recordCount}</td>
        </tr>`,
        )
        .join('')}</tbody>
    </table>
  </div>`
      : '';

  const ledgerHtml =
    sections.detailedLedger && records.length > 0
      ? `<div class="section-block">
    <h2>Detaylı Gelir ve Gider Hareketleri (${records.length} Kayıt)</h2>
    <table>
      <thead><tr><th>Tarih</th><th>Tür</th><th>Kategori</th><th>Tarla</th><th>Karşı Taraf / Not</th><th class="num">Tutar</th></tr></thead>
      <tbody>${records
        .map((r) => {
          const isIncome = r.recordType === 'income';
          const detail = [r.counterparty, r.notes].filter(Boolean).join(' • ') || '—';
          return `
        <tr>
          <td>${escapeHtml(r.date.slice(0, 10))}</td>
          <td class="${isIncome ? 'inc' : 'exp'}"><strong>${isIncome ? 'Gelir' : 'Gider'}</strong></td>
          <td>${escapeHtml(r.category)}</td>
          <td>${escapeHtml(r.fieldId ? fieldMap.get(r.fieldId) ?? 'Silinmiş Tarla' : 'Genel İşletme')}</td>
          <td><small>${escapeHtml(detail)}</small></td>
          <td class="num ${isIncome ? 'inc' : 'exp'}"><strong>${isIncome ? '+' : '-'}${r.amountTry.toLocaleString('tr-TR')} TL</strong></td>
        </tr>`;
        })
        .join('')}</tbody>
    </table>
  </div>`
      : '';

  return `<!doctype html>
<html lang="tr">
<head>
  <meta charset="UTF-8" />
  ${PRINT_HTML_CSP_META}
  <title>${farmName ? `${escapeHtml(farmName)} — ` : ''}TarlaMetri Gelir, Gider ve Kârlılık Raporu</title>
  <style>
    @page { size: A4; margin: 12mm; }
    * { box-sizing: border-box; -webkit-print-color-adjust: exact; print-color-adjust: exact; }
    body { font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif; color: #1c1917; margin: 16px; font-size: 11.5px; line-height: 1.4; }
    .banner { display: flex; align-items: center; justify-content: space-between; gap: 12px; background: #14532d; color: #fff; border-radius: 12px; padding: 14px 16px; margin-bottom: 12px; }
    .banner-left { display: flex; align-items: center; gap: 10px; }
    .banner-kicker { font-size: 9px; font-weight: 700; letter-spacing: 0.08em; text-transform: uppercase; color: #a7f3d0; }
    h1 { color: #fff; margin: 2px 0 0 0; font-size: 17px; }
    .banner-right { text-align: right; font-size: 10px; color: #d1fae5; }
    .banner-right strong { display: block; font-size: 12px; color: #fff; }
    .filters { display: flex; flex-wrap: wrap; gap: 6px; margin-bottom: 14px; }
    .filter-chip { background: #ecfdf5; border: 1px solid #a7f3d0; color: #065f46; border-radius: 999px; padding: 2px 9px; font-size: 10.5px; font-weight: 600; }
    .kpis { display: grid; grid-template-columns: repeat(4, 1fr); gap: 8px; margin-bottom: 16px; }
    .kpi { border: 1px solid #d6d3d1; border-radius: 10px; padding: 9px 10px; background: #fafaf9; break-inside: avoid; }
    .kpi-label { font-size: 9.5px; text-transform: uppercase; color: #78716c; font-weight: 700; }
    .kpi-val { font-size: 15px; font-weight: 800; color: #14532d; margin-top: 3px; }
    .inc { color: #15803d; }
    .exp { color: #b91c1c; }
    .section-block { margin-bottom: 14px; }
    h2 { font-size: 13px; color: #14532d; margin: 14px 0 6px 0; border-bottom: 2px solid #dcfce7; padding-bottom: 3px; break-after: avoid; }
    table { width: 100%; border-collapse: collapse; margin-bottom: 10px; }
    thead { display: table-header-group; }
    tr { break-inside: avoid; }
    th, td { border: 1px solid #e7e5e4; padding: 5px 7px; text-align: left; vertical-align: top; }
    th { background: #166534; color: #fff; font-size: 10.5px; font-weight: 700; }
    tbody tr:nth-child(even) { background: #fafaf9; }
    .num { text-align: right; white-space: nowrap; }
    small { color: #57534e; }
    .footer { margin-top: 14px; border-top: 1px solid #e7e5e4; padding-top: 6px; font-size: 9.5px; color: #78716c; display: flex; justify-content: space-between; }
    @media print { body { margin: 0; } }
  </style>
</head>
<body>
  <div class="banner">
    <div class="banner-left">
      ${BRAND_LOGO_SVG}
      <div>
        <div class="banner-kicker">${farmName ? `${escapeHtml(farmName)} • ` : ''}TARLAMETRİ</div>
        <h1>TarlaMetri — Gelir, Gider &amp; Kârlılık Raporu</h1>
      </div>
    </div>
    <div class="banner-right">
      Dönem: ${escapeHtml(dateRangeLabel)}
      <strong>Oluşturma: ${escapeHtml(new Date().toLocaleDateString('tr-TR'))}</strong>
    </div>
  </div>
  <div class="filters">${filterBadges.map((b) => `<span class="filter-chip">${escapeHtml(b)}</span>`).join('')}</div>

  ${summaryAndFieldsHtml}
  ${categoryHtml}
  ${monthlyHtml}
  ${ledgerHtml}

  <div class="footer">
    <span>TarlaMetri — Akıllı Tarla &amp; Parsel Yönetimi</span>
    <span>${escapeHtml(dateRangeLabel)}</span>
  </div>
</body>
</html>`;
}

export function openPrintableFinanceReport(
  report: ProfitabilityReport,
  dateRangeLabel: string,
  options?: PrintableFinanceOptions,
): boolean {
  const html = buildPrintableFinanceHtml(report, dateRangeLabel, options);
  const printWin = window.open('', '_blank', 'width=960,height=720');
  if (!printWin) return false;
  printWin.document.open();
  printWin.document.write(html);
  printWin.document.close();
  printWin.focus();
  printWin.print();
  return true;
}

export function printEnhancedFinanceReport(
  payload: FinanceReportExportPayload,
): boolean {
  const html = buildPrintableFinanceHtml(payload.report, payload.dateRangeLabel, {
    records: payload.records,
    fields: payload.fields,
    filterBadges: payload.filterBadges,
    farmName: payload.farmName,
    sections: payload.sections,
  });
  return printHtmlViaHiddenIframe(html);
}
