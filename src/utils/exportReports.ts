import { ACTIVITY_TYPE_META } from '../constants/fertilizers';
import type { Field, FinancialRecord } from '../types';
import type {
  HistoryFilterCriteria,
  ReportAnalyticsSummary,
  TimelineEntryType,
  UnifiedTimelineEntry,
} from './historyFilter';
import type { ProfitabilityReport } from './profitCalculator';

function escapeCsvCell(value: string | number | undefined | null): string {
  if (value === undefined || value === null) return '';
  const str = String(value);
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
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = fileName;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(url);
}

/**
 * Yazdır / PDF Olarak Kaydet için temiz A4 Türkçe HTML raporu üretir.
 * Aktif tarih, tarla, işlem türü ve ürün filtrelerini başlıkta özetler.
 */
export function buildPrintableReportHtml(
  entries: UnifiedTimelineEntry[],
  analytics: ReportAnalyticsSummary,
  criteria: HistoryFilterCriteria,
  fields?: Field[],
): string {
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

  const fertSectionHtml =
    analytics.fertilizerSummary.length > 0
      ? `<h2>Çeşit Bazında Gübre Tüketimi</h2>
  <table>
    <thead><tr><th>Gübre Çeşidi</th><th>Uygulama Sayısı</th><th>Toplam Miktar</th></tr></thead>
    <tbody>${analytics.fertilizerSummary
      .map(
        (f) => `
          <tr>
            <td>${escapeHtml(f.fertilizerType)}</td>
            <td>${f.applicationCount} uygulama</td>
            <td><strong>${f.totalAmount.toLocaleString('tr-TR')} ${escapeHtml(f.unit)}</strong></td>
          </tr>`,
      )
      .join('')}</tbody>
  </table>`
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
            <td>${amountParts.length > 0 ? amountParts.join('<br/>') : '—'}</td>
          </tr>`;
          })
          .join('')
      : '<tr><td colspan="6">Filtreye uygun kayıt bulunamadı.</td></tr>';

  return `<!doctype html>
<html lang="tr">
<head>
  <meta charset="UTF-8" />
  <title>TarlaMetri Tarla Geçmişi ve İstatistik Raporu</title>
  <style>
    body { font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif; color: #1c1917; margin: 24px; font-size: 12px; }
    h1 { color: #14532d; margin: 0 0 4px 0; font-size: 20px; }
    .meta { color: #57534e; margin-bottom: 10px; }
    .filters { display: flex; flex-wrap: wrap; gap: 6px; margin-bottom: 16px; }
    .filter-chip { background: #ecfdf5; border: 1px solid #a7f3d0; color: #065f46; border-radius: 999px; padding: 3px 10px; font-size: 11px; font-weight: 600; }
    .kpis { display: grid; grid-template-columns: repeat(4, 1fr); gap: 10px; margin-bottom: 20px; }
    .kpi { border: 1px solid #d6d3d1; border-radius: 10px; padding: 10px; background: #fafaf9; }
    .kpi-label { font-size: 10px; text-transform: uppercase; color: #78716c; font-weight: 700; }
    .kpi-val { font-size: 16px; font-weight: 800; color: #14532d; margin-top: 4px; }
    h2 { font-size: 14px; color: #14532d; margin: 18px 0 8px 0; border-bottom: 2px solid #dcfce7; padding-bottom: 4px; }
    table { width: 100%; border-collapse: collapse; margin-bottom: 16px; }
    th, td { border: 1px solid #e7e5e4; padding: 6px 8px; text-align: left; vertical-align: top; }
    th { background: #f5f5f4; font-size: 11px; color: #44403c; }
    small { color: #57534e; }
    @media print { body { margin: 10mm; } }
  </style>
</head>
<body>
  <h1>TarlaMetri — Tarla Geçmişi &amp; İstatistik Raporu</h1>
  <div class="meta">Tarih Aralığı: <strong>${escapeHtml(dateRangeLabel)}</strong> • Oluşturma: ${escapeHtml(new Date().toLocaleDateString('tr-TR'))}</div>
  <div class="filters">${filterBadges.map((b) => `<span class="filter-chip">${escapeHtml(b)}</span>`).join('')}</div>

  <div class="kpis">
    <div class="kpi"><div class="kpi-label">Filtrelenen Kayıt</div><div class="kpi-val">${analytics.totalRecords}</div></div>
    <div class="kpi"><div class="kpi-label">Toplam Hasat</div><div class="kpi-val">${analytics.totalHarvestKg.toLocaleString('tr-TR')} kg</div></div>
    <div class="kpi"><div class="kpi-label">Kayıtlı Maliyet</div><div class="kpi-val">${analytics.totalCostTry.toLocaleString('tr-TR')} TL</div></div>
    <div class="kpi"><div class="kpi-label">${totalRevenueTry > 0 ? 'Hasat Geliri' : 'Ort. Verim'}</div><div class="kpi-val">${totalRevenueTry > 0 ? `${totalRevenueTry.toLocaleString('tr-TR')} TL` : `${analytics.averageYieldPerDekarKg.toLocaleString('tr-TR')} kg/da`}</div></div>
  </div>

  ${fertSectionHtml}

  <h2>Kronolojik İşlem ve Analiz Geçmişi</h2>
  <table>
    <thead><tr><th>Tarih</th><th>Tarla</th><th>Tür</th><th>Ürün</th><th>Detay &amp; Not</th><th>Tutar</th></tr></thead>
    <tbody>${timelineRowsHtml}</tbody>
  </table>
</body>
</html>`;
}

export function openPrintableReport(
  entries: UnifiedTimelineEntry[],
  analytics: ReportAnalyticsSummary,
  criteria: HistoryFilterCriteria,
  fields?: Field[],
): boolean {
  const html = buildPrintableReportHtml(entries, analytics, criteria, fields);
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
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = fileName;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(url);
}

export function buildPrintableFinanceHtml(
  report: ProfitabilityReport,
  dateRangeLabel: string,
): string {
  const fieldRowsHtml =
    report.fieldRows.length > 0
      ? report.fieldRows
          .map(
            (r) => `
          <tr>
            <td><strong>${escapeHtml(r.fieldName)}</strong></td>
            <td>${r.areaDekar.toLocaleString('tr-TR')} da</td>
            <td>${r.totalIncomeTry.toLocaleString('tr-TR')} TL</td>
            <td>${r.totalExpenseTry.toLocaleString('tr-TR')} TL</td>
            <td><strong>${r.netProfitTry.toLocaleString('tr-TR')} TL</strong></td>
            <td><strong>${r.netProfitPerDekarTry.toLocaleString('tr-TR')} TL/da</strong></td>
            <td>${r.breakevenCostPerKgTry !== null ? `${r.breakevenCostPerKgTry.toLocaleString('tr-TR')} TL/kg` : '—'}</td>
          </tr>`,
          )
          .join('')
      : '<tr><td colspan="7">Tarla bazlı finans kaydı yok.</td></tr>';

  return `<!doctype html>
<html lang="tr">
<head>
  <meta charset="UTF-8" />
  <title>TarlaMetri — Gelir, Gider ve Kârlılık Raporu</title>
  <style>
    body { font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif; color: #1c1917; margin: 24px; font-size: 12px; }
    h1 { color: #14532d; margin: 0 0 4px 0; font-size: 20px; }
    .meta { color: #57534e; margin-bottom: 18px; }
    .kpis { display: grid; grid-template-columns: repeat(4, 1fr); gap: 10px; margin-bottom: 20px; }
    .kpi { border: 1px solid #d6d3d1; border-radius: 10px; padding: 10px; background: #fafaf9; }
    .kpi-label { font-size: 10px; text-transform: uppercase; color: #78716c; font-weight: 700; }
    .kpi-val { font-size: 16px; font-weight: 800; color: #14532d; margin-top: 4px; }
    table { width: 100%; border-collapse: collapse; margin-top: 10px; }
    th, td { border: 1px solid #e7e5e4; padding: 6px 8px; text-align: left; }
    th { background: #f5f5f4; font-size: 11px; }
  </style>
</head>
<body>
  <h1>TarlaMetri — Gelir, Gider &amp; Kârlılık Raporu</h1>
  <div class="meta">Dönem: <strong>${escapeHtml(dateRangeLabel)}</strong> • Tarih: ${escapeHtml(new Date().toLocaleDateString('tr-TR'))}</div>
  <div class="kpis">
    <div class="kpi"><div class="kpi-label">Toplam Gelir</div><div class="kpi-val">${report.totalIncomeTry.toLocaleString('tr-TR')} TL</div></div>
    <div class="kpi"><div class="kpi-label">Toplam Gider</div><div class="kpi-val">${report.totalExpenseTry.toLocaleString('tr-TR')} TL</div></div>
    <div class="kpi"><div class="kpi-label">Net Kâr / Zarar</div><div class="kpi-val">${report.netProfitTry.toLocaleString('tr-TR')} TL</div></div>
    <div class="kpi"><div class="kpi-label">Dekara Net Kazanç</div><div class="kpi-val">${report.avgNetProfitPerDekarTry.toLocaleString('tr-TR')} TL/da</div></div>
  </div>
  <h2>Tarla Bazlı Kârlılık ve 1 kg Başabaş Üretim Maliyeti</h2>
  <table>
    <thead><tr><th>Tarla</th><th>Alan</th><th>Gelir</th><th>Gider</th><th>Net Kâr</th><th>TL / Dekar</th><th>1 kg Maliyet</th></tr></thead>
    <tbody>${fieldRowsHtml}</tbody>
  </table>
</body>
</html>`;
}

export function openPrintableFinanceReport(
  report: ProfitabilityReport,
  dateRangeLabel: string,
): boolean {
  const html = buildPrintableFinanceHtml(report, dateRangeLabel);
  const printWin = window.open('', '_blank', 'width=960,height=720');
  if (!printWin) return false;
  printWin.document.open();
  printWin.document.write(html);
  printWin.document.close();
  printWin.focus();
  printWin.print();
  return true;
}
