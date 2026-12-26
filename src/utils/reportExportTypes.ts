import type { Field, FinancialRecord } from '../types';
import { isNativeApp, saveOrShareBlobNative } from './nativePlatform';
import type {
  HistoryFilterCriteria,
  ReportAnalyticsSummary,
  UnifiedTimelineEntry,
} from './historyFilter';
import type { NpkReportResult } from './npkCalculator';
import type { ProfitabilityReport } from './profitCalculator';

export const REPORT_FARM_NAME_STORAGE_KEY = 'tarlametri_report_farm_name_v1';

export interface FinanceExportSections {
  summaryAndProfitability: boolean;
  categoryAndMonthly: boolean;
  detailedLedger: boolean;
}

export const DEFAULT_FINANCE_EXPORT_SECTIONS: FinanceExportSections = {
  summaryAndProfitability: true,
  categoryAndMonthly: true,
  detailedLedger: true,
};

export interface ReportsExportSections {
  overviewAndTypes: boolean;
  npkAndFertilizer: boolean;
  yieldComparison: boolean;
  pesticideAndSoil: boolean;
  rotations: boolean;
  chronologicalEntries: boolean;
}

export const DEFAULT_REPORTS_EXPORT_SECTIONS: ReportsExportSections = {
  overviewAndTypes: true,
  npkAndFertilizer: true,
  yieldComparison: true,
  pesticideAndSoil: true,
  rotations: true,
  chronologicalEntries: true,
};

export interface FinanceReportExportPayload {
  report: ProfitabilityReport;
  records: FinancialRecord[];
  fields: Field[];
  dateRangeLabel: string;
  filterBadges?: string[];
  farmName?: string;
  sections?: FinanceExportSections;
}

export interface AnalyticsReportExportPayload {
  entries: UnifiedTimelineEntry[];
  analytics: ReportAnalyticsSummary;
  npkReport?: NpkReportResult;
  criteria: HistoryFilterCriteria;
  fields: Field[];
  farmName?: string;
  sections?: ReportsExportSections;
}

export interface MonthlyFinanceRow {
  monthKey: string; // YYYY-MM
  label: string; // Örn: "Mar 2026"
  incomeTry: number;
  expenseTry: number;
  netTry: number;
  recordCount: number;
}

const TR_MONTH_SHORT = [
  'Oca',
  'Şub',
  'Mar',
  'Nis',
  'May',
  'Haz',
  'Tem',
  'Ağu',
  'Eyl',
  'Eki',
  'Kas',
  'Ara',
];

function round2(n: number): number {
  return Math.round(n * 100) / 100;
}

export function computeMonthlyFinanceBreakdown(
  records: readonly FinancialRecord[],
): MonthlyFinanceRow[] {
  const byMonth = new Map<
    string,
    { incomeTry: number; expenseTry: number; recordCount: number }
  >();

  for (const r of records) {
    const key = typeof r.date === 'string' && r.date.length >= 7 ? r.date.slice(0, 7) : '';
    if (!/^\d{4}-\d{2}$/.test(key)) continue;
    const prev = byMonth.get(key) ?? { incomeTry: 0, expenseTry: 0, recordCount: 0 };
    const amt = Number.isFinite(r.amountTry) ? r.amountTry : 0;
    if (r.recordType === 'income') {
      prev.incomeTry += amt;
    } else {
      prev.expenseTry += amt;
    }
    prev.recordCount += 1;
    byMonth.set(key, prev);
  }

  return Array.from(byMonth.entries())
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([monthKey, val]) => {
      const [yearStr, monthStr] = monthKey.split('-');
      const mIdx = Math.max(0, Math.min(11, Number(monthStr) - 1));
      const incomeTry = round2(val.incomeTry);
      const expenseTry = round2(val.expenseTry);
      return {
        monthKey,
        label: `${TR_MONTH_SHORT[mIdx]} ${yearStr}`,
        incomeTry,
        expenseTry,
        netTry: round2(incomeTry - expenseTry),
        recordCount: val.recordCount,
      };
    });
}

/**
 * Excel / CSV hücre formül enjeksiyonuna karşı metin temizleyici.
 */
export function sanitizeSpreadsheetText(value: string | undefined | null): string {
  if (value === undefined || value === null) return '';
  const str = String(value);
  if (/^[=+\-@\t\r]/.test(str)) {
    return `'${str}`;
  }
  return str;
}

export function triggerBlobDownload(blob: Blob, fileName: string): void {
  if (isNativeApp()) {
    void saveOrShareBlobNative(blob, fileName);
    return;
  }
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = fileName;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export function loadSavedReportFarmName(): string {
  if (typeof window === 'undefined' || !window.localStorage) return '';
  try {
    return window.localStorage.getItem(REPORT_FARM_NAME_STORAGE_KEY) ?? '';
  } catch {
    return '';
  }
}

export function saveReportFarmName(name: string): void {
  if (typeof window === 'undefined' || !window.localStorage) return;
  try {
    const trimmed = name.trim();
    if (trimmed) {
      window.localStorage.setItem(REPORT_FARM_NAME_STORAGE_KEY, trimmed);
    } else {
      window.localStorage.removeItem(REPORT_FARM_NAME_STORAGE_KEY);
    }
  } catch {
    // Depolama kısıtlıysa sessiz geç
  }
}
