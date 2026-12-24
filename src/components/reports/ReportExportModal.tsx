import { useEffect, useState } from 'react';
import {
  X,
  FileText,
  FileSpreadsheet,
  Printer,
  FileDown,
  Loader2,
  CheckCircle2,
  AlertCircle,
  Building2,
  SlidersHorizontal,
} from 'lucide-react';
import {
  downloadFinanceCsv,
  downloadHistoryCsv,
  openPrintableFinanceReport,
  openPrintableReport,
  printEnhancedFinanceReport,
  printEnhancedAnalyticsReport,
} from '../../utils/exportReports';
import {
  DEFAULT_FINANCE_EXPORT_SECTIONS,
  DEFAULT_REPORTS_EXPORT_SECTIONS,
  loadSavedReportFarmName,
  saveReportFarmName,
  type AnalyticsReportExportPayload,
  type FinanceExportSections,
  type FinanceReportExportPayload,
  type ReportsExportSections,
} from '../../utils/reportExportTypes';

type ExportActionType = 'pdf' | 'xlsx' | 'print' | 'csv';

export type ReportExportModalProps =
  | {
      open: boolean;
      mode: 'finance';
      payload: Omit<FinanceReportExportPayload, 'farmName' | 'sections'>;
      onClose: () => void;
    }
  | {
      open: boolean;
      mode: 'reports';
      payload: Omit<AnalyticsReportExportPayload, 'farmName' | 'sections'>;
      onClose: () => void;
    };

const FINANCE_SECTION_OPTIONS: {
  key: keyof FinanceExportSections;
  label: string;
  description: string;
}[] = [
  {
    key: 'summaryAndProfitability',
    label: 'Genel Özet ve Tarla Kârlılığı',
    description: 'Gelir, gider, net kâr, dekar başı kazanç ve 1 kg üretim maliyeti',
  },
  {
    key: 'categoryAndMonthly',
    label: 'Kategori Dağılımı ve Aylık Nakit Akışı',
    description: 'Grafik çubukları, gelir/gider kalemleri ve ay bazlı bilanço',
  },
  {
    key: 'detailedLedger',
    label: 'Detaylı Gelir-Gider Hareket Listesi',
    description: 'Filtrelenen tüm hareketler, miktar, birim fiyat ve açıklamalar',
  },
];

const REPORTS_SECTION_OPTIONS: {
  key: keyof ReportsExportSections;
  label: string;
  description: string;
}[] = [
  {
    key: 'overviewAndTypes',
    label: 'Genel Özet ve İşlem Dağılımı',
    description: 'KPI kartları ve ekim, gübre, ilaç, sulama, hasat dağılımı',
  },
  {
    key: 'npkAndFertilizer',
    label: 'Saf NPK Bütçesi ve Gübre Tüketimi',
    description: 'Tarla bazlı saf N, P₂O₅, K₂O bilançosu ve çeşit bazlı tüketim',
  },
  {
    key: 'yieldComparison',
    label: 'Tarla Verim Karşılaştırması (kg/da)',
    description: 'Tarla ve ürün bazlı dekar verimi grafiği ile toplam hasat',
  },
  {
    key: 'pesticideAndSoil',
    label: 'İlaçlama ve Toprak Analizi Özeti',
    description: 'İlaç kullanım listesi ve pH, organik madde, P, K bulguları',
  },
  {
    key: 'rotations',
    label: 'Ürün Rotasyonu (Münavebe)',
    description: 'Tarlaların sezonlar arası ekim ve ürün değişim zinciri',
  },
  {
    key: 'chronologicalEntries',
    label: 'Kronolojik İşlem Geçmişi',
    description: 'Filtrelenen tüm kayıtların tarih sıralı eksiksiz listesi',
  },
];

export function ReportExportModal(props: ReportExportModalProps) {
  const { open, mode, onClose } = props;
  const [farmName, setFarmName] = useState('');
  const [financeSections, setFinanceSections] = useState<FinanceExportSections>(
    DEFAULT_FINANCE_EXPORT_SECTIONS,
  );
  const [reportsSections, setReportsSections] = useState<ReportsExportSections>(
    DEFAULT_REPORTS_EXPORT_SECTIONS,
  );
  const [busyAction, setBusyAction] = useState<ExportActionType | null>(null);
  const [statusMessage, setStatusMessage] = useState<{
    type: 'success' | 'error';
    text: string;
  } | null>(null);

  useEffect(() => {
    if (!open) return;
    setFarmName(loadSavedReportFarmName());
    setStatusMessage(null);
    setBusyAction(null);
  }, [open]);

  useEffect(() => {
    if (!open) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !busyAction) {
        onClose();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [open, busyAction, onClose]);

  if (!open) return null;

  const isFinance = mode === 'finance';
  const recordCount = isFinance
    ? props.payload.records.length
    : props.payload.entries.length;

  const activeSectionValues = isFinance
    ? Object.values(financeSections)
    : Object.values(reportsSections);
  const selectedSectionCount = activeSectionValues.filter(Boolean).length;
  const allSectionsSelected = selectedSectionCount === activeSectionValues.length;
  const hasSelectedSection = selectedSectionCount > 0;

  const toggleAllSections = () => {
    const nextValue = !allSectionsSelected;
    if (isFinance) {
      setFinanceSections({
        summaryAndProfitability: nextValue,
        categoryAndMonthly: nextValue,
        detailedLedger: nextValue,
      });
    } else {
      setReportsSections({
        overviewAndTypes: nextValue,
        npkAndFertilizer: nextValue,
        yieldComparison: nextValue,
        pesticideAndSoil: nextValue,
        rotations: nextValue,
        chronologicalEntries: nextValue,
      });
    }
  };

  const persistFarmName = () => {
    saveReportFarmName(farmName);
    return farmName.trim() || undefined;
  };

  const handleExportPdf = async () => {
    if (!hasSelectedSection || busyAction) return;
    setBusyAction('pdf');
    setStatusMessage(null);
    const resolvedFarmName = persistFarmName();
    try {
      const pdfService = await import('../../utils/pdfExportService');
      if (props.mode === 'finance') {
        await pdfService.downloadFinancePdf({
          ...props.payload,
          farmName: resolvedFarmName,
          sections: financeSections,
        });
      } else {
        await pdfService.downloadReportsPdf({
          ...props.payload,
          farmName: resolvedFarmName,
          sections: reportsSections,
        });
      }
      setStatusMessage({
        type: 'success',
        text: 'PDF raporu cihazınıza indirildi.',
      });
    } catch (err) {
      setStatusMessage({
        type: 'error',
        text:
          err instanceof Error && err.message
            ? `PDF oluşturulamadı: ${err.message}`
            : 'PDF dosyası hazırlanırken beklenmeyen bir hata oluştu.',
      });
    } finally {
      setBusyAction(null);
    }
  };

  const handleExportExcel = async () => {
    if (!hasSelectedSection || busyAction) return;
    setBusyAction('xlsx');
    setStatusMessage(null);
    const resolvedFarmName = persistFarmName();
    try {
      const excelService = await import('../../utils/excelExportService');
      if (props.mode === 'finance') {
        await excelService.downloadFinanceExcel({
          ...props.payload,
          farmName: resolvedFarmName,
          sections: financeSections,
        });
      } else {
        await excelService.downloadReportsExcel({
          ...props.payload,
          farmName: resolvedFarmName,
          sections: reportsSections,
        });
      }
      setStatusMessage({
        type: 'success',
        text: 'Çok sekmeli Excel (.xlsx) çalışma kitabı indirildi.',
      });
    } catch (err) {
      setStatusMessage({
        type: 'error',
        text:
          err instanceof Error && err.message
            ? `Excel oluşturulamadı: ${err.message}`
            : 'Excel dosyası hazırlanırken beklenmeyen bir hata oluştu.',
      });
    } finally {
      setBusyAction(null);
    }
  };

  const handlePrintA4 = () => {
    if (!hasSelectedSection || busyAction) return;
    setBusyAction('print');
    setStatusMessage(null);
    const resolvedFarmName = persistFarmName();
    try {
      let ok = false;
      if (props.mode === 'finance') {
        const fullPayload: FinanceReportExportPayload = {
          ...props.payload,
          farmName: resolvedFarmName,
          sections: financeSections,
        };
        ok = printEnhancedFinanceReport(fullPayload);
        if (!ok) {
          ok = openPrintableFinanceReport(
            fullPayload.report,
            fullPayload.dateRangeLabel,
            {
              records: fullPayload.records,
              fields: fullPayload.fields,
              filterBadges: fullPayload.filterBadges,
              farmName: fullPayload.farmName,
              sections: fullPayload.sections,
            },
          );
        }
      } else {
        const fullPayload: AnalyticsReportExportPayload = {
          ...props.payload,
          farmName: resolvedFarmName,
          sections: reportsSections,
        };
        ok = printEnhancedAnalyticsReport(fullPayload);
        if (!ok) {
          ok = openPrintableReport(
            fullPayload.entries,
            fullPayload.analytics,
            fullPayload.criteria,
            fullPayload.fields,
            {
              farmName: fullPayload.farmName,
              npkReport: fullPayload.npkReport,
              sections: fullPayload.sections,
            },
          );
        }
      }
      if (ok) {
        setStatusMessage({
          type: 'success',
          text: 'A4 yazdırma önizlemesi açıldı.',
        });
      } else {
        setStatusMessage({
          type: 'error',
          text: 'Tarayıcı yazdırma penceresini açamadı. Doğrudan "PDF İndir (.pdf)" butonunu kullanabilirsiniz.',
        });
      }
    } catch {
      setStatusMessage({
        type: 'error',
        text: 'Yazdırma başlatılamadı. Doğrudan "PDF İndir (.pdf)" butonunu kullanabilirsiniz.',
      });
    } finally {
      setBusyAction(null);
    }
  };

  const handleExportCsv = () => {
    if (busyAction) return;
    setStatusMessage(null);
    persistFarmName();
    try {
      if (props.mode === 'finance') {
        downloadFinanceCsv(props.payload.records, props.payload.fields);
      } else {
        downloadHistoryCsv(props.payload.entries);
      }
      setStatusMessage({
        type: 'success',
        text: 'Basit CSV dosyası indirildi.',
      });
    } catch {
      setStatusMessage({
        type: 'error',
        text: 'CSV dosyası oluşturulamadı.',
      });
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-3 backdrop-blur-[2px] sm:p-4"
      onClick={(e) => {
        if (e.target === e.currentTarget && !busyAction) onClose();
      }}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="report-export-modal-title"
        data-testid="report-export-modal"
        className="flex max-h-[92vh] w-full max-w-2xl flex-col overflow-hidden rounded-2xl border border-stone-200 bg-white shadow-2xl"
      >
        {/* Başlık */}
        <div className="flex items-start justify-between gap-3 border-b border-stone-200 bg-emerald-900 px-5 py-4 text-white">
          <div className="flex items-center gap-3">
            <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-white/15">
              <FileText className="h-5 w-5 text-amber-300" />
            </div>
            <div>
              <h2
                id="report-export-modal-title"
                className="text-base font-bold leading-snug"
              >
                {isFinance
                  ? 'Gelir & Gider Raporu Dışa Aktar'
                  : 'İstatistik & Tarla Raporu Dışa Aktar'}
              </h2>
              <p className="mt-0.5 text-xs text-emerald-100">
                {recordCount.toLocaleString('tr-TR')} filtrelenmiş kayıt • Gerçek PDF,
                formüllü Excel ve A4 yazdırma
              </p>
            </div>
          </div>
          <button
            type="button"
            disabled={Boolean(busyAction)}
            onClick={onClose}
            aria-label="Rapor penceresini kapat"
            className="rounded-lg p-1.5 text-emerald-100 transition hover:bg-white/15 hover:text-white disabled:opacity-40"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        {/* İçerik */}
        <div className="flex-1 space-y-5 overflow-y-auto p-5">
          {/* İşletme / Çiftçi Adı */}
          <div>
            <label
              htmlFor="report-farm-name-input"
              className="flex items-center gap-1.5 text-xs font-bold text-stone-700"
            >
              <Building2 className="h-3.5 w-3.5 text-emerald-700" />
              İşletme / Çiftçi Adı (İsteğe Bağlı)
            </label>
            <input
              id="report-farm-name-input"
              type="text"
              maxLength={80}
              value={farmName}
              onChange={(e) => setFarmName(e.target.value)}
              placeholder="Örn: Özkan Tarım İşletmesi veya Barış Özkan"
              className="mt-1.5 w-full rounded-xl border border-stone-300 bg-white px-3 py-2 text-sm text-stone-900 placeholder:text-stone-400 focus:border-emerald-600 focus:outline-none focus:ring-2 focus:ring-emerald-600/20"
            />
            <p className="mt-1 text-[11px] text-stone-500">
              Rapor başlığına eklenir ve sonraki raporlarınız için bu cihazda hatırlanır.
            </p>
          </div>

          {/* Rapora Dahil Edilecek Bölümler */}
          <div>
            <div className="flex items-center justify-between gap-2">
              <span className="flex items-center gap-1.5 text-xs font-bold text-stone-700">
                <SlidersHorizontal className="h-3.5 w-3.5 text-emerald-700" />
                Rapora Dahil Edilecek Bölümler ({selectedSectionCount}/
                {activeSectionValues.length})
              </span>
              <button
                type="button"
                onClick={toggleAllSections}
                className="text-xs font-semibold text-emerald-700 hover:underline"
              >
                {allSectionsSelected ? 'Tümünü Kaldır' : 'Tümünü Seç'}
              </button>
            </div>

            <div className="mt-2 grid grid-cols-1 gap-2 sm:grid-cols-2">
              {isFinance
                ? FINANCE_SECTION_OPTIONS.map((opt) => {
                    const checked = financeSections[opt.key];
                    return (
                      <label
                        key={opt.key}
                        className={[
                          'flex cursor-pointer items-start gap-2.5 rounded-xl border p-2.5 transition',
                          checked
                            ? 'border-emerald-300 bg-emerald-50/60'
                            : 'border-stone-200 bg-stone-50/50 hover:bg-stone-100',
                        ].join(' ')}
                      >
                        <input
                          type="checkbox"
                          checked={checked}
                          onChange={(e) =>
                            setFinanceSections((prev) => ({
                              ...prev,
                              [opt.key]: e.target.checked,
                            }))
                          }
                          className="mt-0.5 h-4 w-4 shrink-0 rounded border-stone-300 accent-emerald-700"
                        />
                        <span className="min-w-0">
                          <span className="block text-xs font-bold text-stone-900">
                            {opt.label}
                          </span>
                          <span className="mt-0.5 block text-[11px] leading-snug text-stone-500">
                            {opt.description}
                          </span>
                        </span>
                      </label>
                    );
                  })
                : REPORTS_SECTION_OPTIONS.map((opt) => {
                    const checked = reportsSections[opt.key];
                    return (
                      <label
                        key={opt.key}
                        className={[
                          'flex cursor-pointer items-start gap-2.5 rounded-xl border p-2.5 transition',
                          checked
                            ? 'border-emerald-300 bg-emerald-50/60'
                            : 'border-stone-200 bg-stone-50/50 hover:bg-stone-100',
                        ].join(' ')}
                      >
                        <input
                          type="checkbox"
                          checked={checked}
                          onChange={(e) =>
                            setReportsSections((prev) => ({
                              ...prev,
                              [opt.key]: e.target.checked,
                            }))
                          }
                          className="mt-0.5 h-4 w-4 shrink-0 rounded border-stone-300 accent-emerald-700"
                        />
                        <span className="min-w-0">
                          <span className="block text-xs font-bold text-stone-900">
                            {opt.label}
                          </span>
                          <span className="mt-0.5 block text-[11px] leading-snug text-stone-500">
                            {opt.description}
                          </span>
                        </span>
                      </label>
                    );
                  })}
            </div>

            {!hasSelectedSection && (
              <p
                role="alert"
                className="mt-2 text-xs font-semibold text-red-600"
              >
                Rapor oluşturmak için en az bir bölüm seçmelisiniz.
              </p>
            )}
          </div>

          {/* Dışa Aktarım Format Seçenekleri */}
          <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-3">
            {/* 1. Gerçek PDF İndir */}
            <button
              type="button"
              data-testid="export-modal-pdf-btn"
              disabled={!hasSelectedSection || Boolean(busyAction)}
              onClick={handleExportPdf}
              className="flex flex-col items-start rounded-xl border border-emerald-700 bg-emerald-700 p-3.5 text-left text-white shadow-xs transition hover:bg-emerald-800 disabled:cursor-not-allowed disabled:opacity-45"
            >
              <div className="flex w-full items-center justify-between">
                {busyAction === 'pdf' ? (
                  <Loader2 className="h-5 w-5 animate-spin text-amber-300" />
                ) : (
                  <FileText className="h-5 w-5 text-amber-300" />
                )}
                <span className="rounded-full bg-white/15 px-2 py-0.5 text-[10px] font-bold">
                  .PDF
                </span>
              </div>
              <span className="mt-2.5 text-sm font-bold">
                {busyAction === 'pdf' ? 'PDF Hazırlanıyor...' : 'PDF İndir'}
              </span>
              <span className="mt-0.5 text-[11px] leading-snug text-emerald-100">
                Tek tıkla dosya indirir; WhatsApp ve mobilde paylaşmaya hazır.
              </span>
            </button>

            {/* 2. Çok Sekmeli Gerçek Excel */}
            <button
              type="button"
              data-testid="export-modal-xlsx-btn"
              disabled={!hasSelectedSection || Boolean(busyAction)}
              onClick={handleExportExcel}
              className="flex flex-col items-start rounded-xl border border-emerald-300 bg-emerald-50 p-3.5 text-left text-emerald-950 transition hover:bg-emerald-100 disabled:cursor-not-allowed disabled:opacity-45"
            >
              <div className="flex w-full items-center justify-between">
                {busyAction === 'xlsx' ? (
                  <Loader2 className="h-5 w-5 animate-spin text-emerald-700" />
                ) : (
                  <FileSpreadsheet className="h-5 w-5 text-emerald-700" />
                )}
                <span className="rounded-full bg-emerald-200 px-2 py-0.5 text-[10px] font-bold text-emerald-900">
                  .XLSX
                </span>
              </div>
              <span className="mt-2.5 text-sm font-bold">
                {busyAction === 'xlsx' ? 'Excel Hazırlanıyor...' : 'Excel İndir'}
              </span>
              <span className="mt-0.5 text-[11px] leading-snug text-stone-600">
                {isFinance ? '4 sekmeli' : '6 sekmeli'}, formüllü (=TOPLA), filtreli ve
                TL biçimli.
              </span>
            </button>

            {/* 3. A4 SVG Grafikli Yazdır */}
            <button
              type="button"
              data-testid="export-modal-print-btn"
              disabled={!hasSelectedSection || Boolean(busyAction)}
              onClick={handlePrintA4}
              className="flex flex-col items-start rounded-xl border border-stone-300 bg-white p-3.5 text-left text-stone-900 transition hover:bg-stone-50 disabled:cursor-not-allowed disabled:opacity-45"
            >
              <div className="flex w-full items-center justify-between">
                <Printer className="h-5 w-5 text-stone-700" />
                <span className="rounded-full bg-stone-100 px-2 py-0.5 text-[10px] font-bold text-stone-700">
                  A4
                </span>
              </div>
              <span className="mt-2.5 text-sm font-bold">A4 Yazdır (Grafikli)</span>
              <span className="mt-0.5 text-[11px] leading-snug text-stone-500">
                Vektör SVG grafikli temiz çıktı; pop-up engeline takılmaz.
              </span>
            </button>
          </div>

          {/* Durum / Hata Bildirimi */}
          {statusMessage && (
            <div
              role={statusMessage.type === 'error' ? 'alert' : 'status'}
              data-testid="export-modal-status"
              className={[
                'flex items-center gap-2 rounded-xl border px-3.5 py-2.5 text-xs font-semibold',
                statusMessage.type === 'success'
                  ? 'border-emerald-200 bg-emerald-50 text-emerald-900'
                  : 'border-red-200 bg-red-50 text-red-800',
              ].join(' ')}
            >
              {statusMessage.type === 'success' ? (
                <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-700" />
              ) : (
                <AlertCircle className="h-4 w-4 shrink-0 text-red-600" />
              )}
              <span>{statusMessage.text}</span>
            </div>
          )}
        </div>

        {/* Alt Çubuk */}
        <div className="flex flex-wrap items-center justify-between gap-2 border-t border-stone-200 bg-stone-50 px-5 py-3">
          <button
            type="button"
            data-testid="export-modal-csv-btn"
            disabled={Boolean(busyAction)}
            onClick={handleExportCsv}
            className="inline-flex items-center gap-1.5 rounded-lg border border-stone-200 bg-white px-3 py-1.5 text-xs font-semibold text-stone-600 transition hover:bg-stone-100 disabled:opacity-45"
          >
            <FileDown className="h-3.5 w-3.5 text-stone-500" />
            Basit CSV İndir (.csv)
          </button>

          <button
            type="button"
            disabled={Boolean(busyAction)}
            onClick={onClose}
            className="rounded-lg border border-stone-300 bg-white px-4 py-1.5 text-xs font-bold text-stone-700 transition hover:bg-stone-100 disabled:opacity-45"
          >
            Kapat
          </button>
        </div>
      </div>
    </div>
  );
}
