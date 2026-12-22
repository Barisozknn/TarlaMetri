import { useMemo, useState } from 'react';
import {
  GitCompare,
  ArrowUpRight,
  ArrowDownRight,
  Minus,
  ArrowLeftRight,
  AlertTriangle,
  Layers,
  Building2,
} from 'lucide-react';
import type { Field, SoilAnalysis } from '../../types';
import {
  buildDetailedSoilComparison,
  type SoilComparisonRow,
  type SoilRatingLevel,
  type SoilStatusSummary,
} from '../../utils/soilEvaluator';
import {
  COMPACT_FIELD_PICKER_THRESHOLD,
  SearchableFieldSingleSelect,
} from '../common/SearchableFieldPicker';

interface SoilComparisonPanelProps {
  fields: Field[];
  analyses: SoilAnalysis[];
  selectedFieldFilter: string;
  showEmptyState?: boolean;
}

const STATUS_BADGE_CLASS: Record<SoilRatingLevel, string> = {
  ideal: 'bg-emerald-100 text-emerald-800 border-emerald-200',
  warning: 'bg-amber-100 text-amber-900 border-amber-200',
  critical: 'bg-red-100 text-red-800 border-red-200',
};

function formatAnalysisOptionLabel(analysis: SoilAnalysis): string {
  const dateStr = new Date(analysis.analysisDate).toLocaleDateString('tr-TR');
  const parts = [dateStr];
  if (analysis.sampleDepthCm) {
    parts.push(analysis.sampleDepthCm.split(' ')[0]);
  }
  if (analysis.labName) {
    parts.push(analysis.labName);
  }
  return parts.join(' • ');
}

function formatDurationLabel(days: number): string {
  const absDays = Math.abs(days);
  if (absDays === 0) return 'Aynı tarih';
  if (absDays >= 365) {
    const years = (absDays / 365).toLocaleString('tr-TR', {
      maximumFractionDigits: 1,
    });
    return `${absDays} gün (~${years} yıl)`;
  }
  if (absDays >= 30) {
    const months = Math.round(absDays / 30);
    return `${absDays} gün (~${months} ay)`;
  }
  return `${absDays} gün`;
}

function StatusPill({ status }: { status?: SoilStatusSummary }) {
  if (!status) return null;
  return (
    <span
      className={[
        'mt-0.5 inline-block rounded-md border px-1.5 py-0.5 text-[10px] font-semibold',
        STATUS_BADGE_CLASS[status.level],
      ].join(' ')}
    >
      {status.statusLabel}
    </span>
  );
}

function ComparisonRowItem({ row }: { row: SoilComparisonRow }) {
  return (
    <tr className="hover:bg-stone-50/70">
      <td className="px-4 py-2.5 font-semibold text-stone-800">{row.label}</td>
      <td className="px-4 py-2.5 text-stone-700">
        {row.olderValue !== undefined ? (
          <div className="flex flex-col items-start">
            <span className="font-medium">
              {row.olderValue.toLocaleString('tr-TR')}
              {row.unit ? ` ${row.unit}` : ''}
            </span>
            <StatusPill status={row.olderStatus} />
          </div>
        ) : (
          <span className="text-stone-400">—</span>
        )}
      </td>
      <td className="px-4 py-2.5 text-stone-900">
        {row.newerValue !== undefined ? (
          <div className="flex flex-col items-start">
            <span className="font-bold">
              {row.newerValue.toLocaleString('tr-TR')}
              {row.unit ? ` ${row.unit}` : ''}
            </span>
            <StatusPill status={row.newerStatus} />
          </div>
        ) : (
          <span className="text-stone-400">—</span>
        )}
      </td>
      <td className="px-4 py-2.5 font-semibold">
        {row.delta !== undefined ? (
          <span className="inline-flex items-center gap-0.5 text-stone-700">
            {row.delta > 0 ? (
              <ArrowUpRight className="h-3.5 w-3.5 text-emerald-700" />
            ) : row.delta < 0 ? (
              <ArrowDownRight className="h-3.5 w-3.5 text-amber-700" />
            ) : (
              <Minus className="h-3.5 w-3.5 text-stone-400" />
            )}
            {row.delta > 0 ? '+' : ''}
            {row.delta.toLocaleString('tr-TR')}
            {row.unit ? ` ${row.unit}` : ''}
          </span>
        ) : (
          <span className="text-stone-400">—</span>
        )}
      </td>
      <td className="px-4 py-2.5">
        {row.olderValue === undefined || row.newerValue === undefined ? (
          <span className="rounded-full bg-stone-100 px-2 py-0.5 text-[11px] font-medium text-stone-500">
            Tek Analiz
          </span>
        ) : row.trend === 'improved' ? (
          <span className="rounded-full bg-emerald-100 px-2 py-0.5 text-[11px] font-bold text-emerald-800">
            İyileşti
          </span>
        ) : row.trend === 'worsened' ? (
          <span className="rounded-full bg-red-100 px-2 py-0.5 text-[11px] font-bold text-red-800">
            Dikkat / Kötüleşti
          </span>
        ) : row.trend === 'unchanged' ? (
          <span className="rounded-full bg-stone-100 px-2 py-0.5 text-[11px] font-medium text-stone-600">
            Sabit
          </span>
        ) : (
          <span className="rounded-full bg-sky-100 px-2 py-0.5 text-[11px] font-medium text-sky-800">
            Değişti
          </span>
        )}
      </td>
    </tr>
  );
}

export function SoilComparisonPanel({
  fields,
  analyses,
  selectedFieldFilter,
  showEmptyState = false,
}: SoilComparisonPanelProps) {
  const fieldById = useMemo(
    () => new Map(fields.map((f) => [f.id, f])),
    [fields],
  );

  // Tarla bazında analizleri en yeniden en eskiye grupla
  const analysesByField = useMemo(() => {
    const map = new Map<string, SoilAnalysis[]>();
    for (const item of analyses) {
      const list = map.get(item.fieldId) ?? [];
      list.push(item);
      map.set(item.fieldId, list);
    }
    for (const [id, list] of map.entries()) {
      list.sort((a, b) => {
        const dateCmp = b.analysisDate.localeCompare(a.analysisDate);
        if (dateCmp !== 0) return dateCmp;
        return b.createdAt.localeCompare(a.createdAt);
      });
      map.set(id, list);
    }
    return map;
  }, [analyses]);

  // 2 veya daha fazla analizi olan tarlalar
  const comparableFields = useMemo(() => {
    const result: Field[] = [];
    for (const [fieldId, list] of analysesByField.entries()) {
      if (list.length >= 2) {
        const field = fieldById.get(fieldId);
        if (field) result.push(field);
      }
    }
    return result;
  }, [analysesByField, fieldById]);

  const [manualFieldId, setManualFieldId] = useState<string>('');
  const [selectedOlderId, setSelectedOlderId] = useState<string>('');
  const [selectedNewerId, setSelectedNewerId] = useState<string>('');

  // Hedef tarla belirleme
  const targetFieldId = useMemo(() => {
    if (selectedFieldFilter !== 'all') {
      return selectedFieldFilter;
    }
    if (manualFieldId && (analysesByField.get(manualFieldId)?.length ?? 0) >= 2) {
      return manualFieldId;
    }
    return comparableFields[0]?.id ?? '';
  }, [selectedFieldFilter, manualFieldId, analysesByField, comparableFields]);

  const targetFieldAnalyses = useMemo(
    () => (targetFieldId ? analysesByField.get(targetFieldId) ?? [] : []),
    [targetFieldId, analysesByField],
  );

  // Seçili tarlada 2'den az analiz varsa (yalnızca tek tarla filtrelenmişse bilgi göster)
  if (selectedFieldFilter !== 'all' && targetFieldAnalyses.length < 2) {
    const fieldName = fieldById.get(selectedFieldFilter)?.customName ?? 'Seçili tarla';
    return (
      <section
        data-testid="soil-comparison-hint"
        className="flex items-start gap-3 rounded-2xl border border-dashed border-stone-300 bg-stone-50/70 px-4 py-3 text-xs text-stone-600"
      >
        <GitCompare className="mt-0.5 h-4 w-4 shrink-0 text-stone-400" />
        <div>
          <span className="font-semibold text-stone-800">
            {fieldName} için yan yana karşılaştırma:
          </span>{' '}
          Farklı tarihlerde yapılmış en az 2 toprak analizi eklediğinizde bu alanda
          parametre değişimleri otomatik karşılaştırılır.
        </div>
      </section>
    );
  }

  if (targetFieldAnalyses.length < 2) {
    if (!showEmptyState) return null;
    return (
      <section
        data-testid="soil-comparison-empty"
        className="flex flex-col items-center justify-center rounded-3xl border border-dashed border-stone-300 bg-white px-6 py-12 text-center"
      >
        <div className="flex h-12 w-12 items-center justify-center rounded-2xl bg-emerald-50 text-emerald-700">
          <GitCompare className="h-6 w-6" aria-hidden="true" />
        </div>
        <h3 className="mt-3 text-sm font-bold text-stone-900">
          Karşılaştırma için aynı tarlada en az 2 analiz gerekir
        </h3>
        <p className="mt-1 max-w-md text-xs leading-relaxed text-stone-500">
          Aynı tarlaya farklı tarihlerde yapılmış en az 2 toprak analizi eklediğinizde pH,
          organik madde, fosfor, potasyum, kireç, tuzluluk ve mikro element değişimleri
          burada yan yana kıyaslanır.
        </p>
      </section>
    );
  }

  // Geçerli A (Baz/Önceki) ve B (Karşılaştırılan/Güncel) analizlerini belirle
  const validNewer =
    targetFieldAnalyses.find((a) => a.id === selectedNewerId) ??
    targetFieldAnalyses[0];
  const validOlder =
    targetFieldAnalyses.find(
      (a) => a.id === selectedOlderId && a.id !== validNewer.id,
    ) ??
    targetFieldAnalyses.find((a) => a.id !== validNewer.id) ??
    targetFieldAnalyses[1];

  const report = buildDetailedSoilComparison(validOlder, validNewer);
  const fieldName = fieldById.get(targetFieldId)?.customName ?? 'Tarla';

  const handleSwap = () => {
    setSelectedOlderId(validNewer.id);
    setSelectedNewerId(validOlder.id);
  };

  const showInternalFieldPicker =
    selectedFieldFilter === 'all' && comparableFields.length > 0;

  return (
    <section
      data-testid="soil-comparison-table"
      className="overflow-hidden rounded-2xl border border-emerald-200 bg-white shadow-xs"
    >
      {/* Başlık ve Özet Rozetler */}
      <div className="flex flex-col gap-3 border-b border-emerald-100 bg-emerald-50/70 px-4 py-3.5 sm:px-5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <GitCompare
              className="h-4 w-4 shrink-0 text-emerald-700"
              aria-hidden="true"
            />
            <h3 className="text-sm font-bold text-emerald-950">
              Analizler Arası Karşılaştırma — {fieldName}
            </h3>
          </div>

          <div className="flex flex-wrap items-center gap-1.5 text-[11px] font-semibold">
            <span className="rounded-full bg-emerald-100 px-2.5 py-0.5 text-emerald-800">
              {report.summary.improvedCount} İyileşti
            </span>
            {report.summary.worsenedCount > 0 && (
              <span className="rounded-full bg-red-100 px-2.5 py-0.5 text-red-800">
                {report.summary.worsenedCount} Dikkat
              </span>
            )}
            <span className="rounded-full bg-white/80 px-2.5 py-0.5 text-stone-600 ring-1 ring-stone-200">
              {formatDurationLabel(report.daysBetween)}
            </span>
          </div>
        </div>

        {/* Tarla & Analiz A / B Seçicileri */}
        <div className="grid grid-cols-1 gap-2 sm:grid-cols-12 sm:items-end">
          {showInternalFieldPicker && (
            <div className="sm:col-span-3">
              <label className="mb-1 block text-[11px] font-semibold text-emerald-900">
                Karşılaştırılan Tarla
              </label>
              {comparableFields.length > COMPACT_FIELD_PICKER_THRESHOLD ? (
                <SearchableFieldSingleSelect
                  fields={comparableFields}
                  value={targetFieldId}
                  onChange={(id) => {
                    setManualFieldId(id);
                    setSelectedOlderId('');
                    setSelectedNewerId('');
                  }}
                  title="Karşılaştırma Tarlası Seçin"
                  ariaLabel="Karşılaştırılacak tarlayı seçin"
                  buttonClassName="h-9 w-full"
                  renderFieldSuffix={(f) =>
                    `(${analysesByField.get(f.id)?.length ?? 0} analiz)`
                  }
                  testId="soil-compare-field-picker"
                />
              ) : (
                <select
                  aria-label="Karşılaştırılacak tarlayı seçin"
                  data-testid="soil-compare-field-picker"
                  value={targetFieldId}
                  onChange={(e) => {
                    setManualFieldId(e.target.value);
                    setSelectedOlderId('');
                    setSelectedNewerId('');
                  }}
                  className="h-9 w-full rounded-xl border border-emerald-300 bg-white px-2.5 text-xs font-semibold text-stone-800 focus:border-emerald-600 focus:outline-none"
                >
                  {comparableFields.map((f) => (
                    <option key={f.id} value={f.id}>
                      {f.customName} ({analysesByField.get(f.id)?.length ?? 0} analiz)
                    </option>
                  ))}
                </select>
              )}
            </div>
          )}

          <div
            className={
              showInternalFieldPicker ? 'sm:col-span-4' : 'sm:col-span-5'
            }
          >
            <label
              htmlFor="soil-compare-older"
              className="mb-1 block text-[11px] font-semibold text-emerald-900"
            >
              Baz Analiz (Önceki — A)
            </label>
            <select
              id="soil-compare-older"
              aria-label="Baz analiz seçimi"
              value={validOlder.id}
              onChange={(e) => {
                const nextId = e.target.value;
                setSelectedOlderId(nextId);
                if (nextId === validNewer.id) {
                  setSelectedNewerId(validOlder.id);
                }
              }}
              className="h-9 w-full rounded-xl border border-emerald-200 bg-white px-2.5 text-xs font-medium text-stone-700 focus:border-emerald-600 focus:outline-none"
            >
              {targetFieldAnalyses.map((item) => (
                <option key={item.id} value={item.id}>
                  {formatAnalysisOptionLabel(item)}
                </option>
              ))}
            </select>
          </div>

          <div className="flex justify-center sm:col-span-1">
            <button
              type="button"
              onClick={handleSwap}
              title="Analiz A ve B yerlerini değiştir"
              aria-label="Karşılaştırılan analizlerin yerini değiştir"
              className="inline-flex h-9 w-9 items-center justify-center rounded-xl border border-emerald-200 bg-white text-emerald-700 transition hover:bg-emerald-100"
            >
              <ArrowLeftRight className="h-4 w-4" />
            </button>
          </div>

          <div
            className={
              showInternalFieldPicker ? 'sm:col-span-4' : 'sm:col-span-6'
            }
          >
            <label
              htmlFor="soil-compare-newer"
              className="mb-1 block text-[11px] font-semibold text-emerald-900"
            >
              Karşılaştırılan Analiz (Güncel — B)
            </label>
            <select
              id="soil-compare-newer"
              aria-label="Güncel analiz seçimi"
              value={validNewer.id}
              onChange={(e) => {
                const nextId = e.target.value;
                setSelectedNewerId(nextId);
                if (nextId === validOlder.id) {
                  setSelectedOlderId(validNewer.id);
                }
              }}
              className="h-9 w-full rounded-xl border border-emerald-200 bg-white px-2.5 text-xs font-semibold text-stone-800 focus:border-emerald-600 focus:outline-none"
            >
              {targetFieldAnalyses.map((item) => (
                <option key={item.id} value={item.id}>
                  {formatAnalysisOptionLabel(item)}
                </option>
              ))}
            </select>
          </div>
        </div>
      </div>

      {/* Farklı Örnek Derinliği Uyarısı */}
      {report.depthComparison.mismatch && (
        <div
          data-testid="soil-depth-mismatch-warning"
          className="flex items-start gap-2.5 border-b border-amber-200 bg-amber-50/80 px-4 py-2.5 text-xs text-amber-950 sm:px-5"
        >
          <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-amber-600" />
          <p>
            <span className="font-bold">Örnek Derinliği Farklı:</span> Analiz A{' '}
            <span className="font-semibold">({report.depthComparison.older})</span>,
            Analiz B ise{' '}
            <span className="font-semibold">({report.depthComparison.newer})</span>{' '}
            derinliğinden alınmıştır. Farklı toprak katmanları doğrudan kıyaslanırken
            besin ve organik madde farkları dikkate alınmalıdır.
          </p>
        </div>
      )}

      {/* Yan Yana Karşılaştırma Tablosu */}
      <div className="overflow-x-auto">
        <table className="w-full min-w-[580px] text-left text-xs">
          <thead className="border-b border-stone-200 bg-stone-50 text-[11px] font-bold uppercase text-stone-500">
            <tr>
              <th className="px-4 py-2.5">Parametre</th>
              <th className="px-4 py-2.5">
                Analiz A (
                {new Date(validOlder.analysisDate).toLocaleDateString('tr-TR')})
              </th>
              <th className="px-4 py-2.5">
                Analiz B (
                {new Date(validNewer.analysisDate).toLocaleDateString('tr-TR')})
              </th>
              <th className="px-4 py-2.5">Değişim (Δ)</th>
              <th className="px-4 py-2.5">Durum</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-stone-100">
            {report.coreRows.map((row) => (
              <ComparisonRowItem key={row.key} row={row} />
            ))}

            {report.extraRows.length > 0 && (
              <>
                <tr className="bg-stone-50/80">
                  <td
                    colSpan={5}
                    className="px-4 py-1.5 text-[11px] font-bold text-stone-600"
                  >
                    Ek Parametreler (Toplam Azot & DTPA Mikro Elementler — Lindsay &
                    Norvell, 1978)
                  </td>
                </tr>
                {report.extraRows.map((row) => (
                  <ComparisonRowItem key={row.key} row={row} />
                ))}
              </>
            )}
          </tbody>
        </table>
      </div>

      {/* Alt Meta Bilgi Şeridi (Bünye / Derinlik / Laboratuvar) */}
      {(report.textureComparison.older ||
        report.textureComparison.newer ||
        validOlder.labName ||
        validNewer.labName) && (
        <div className="flex flex-wrap items-center gap-x-5 gap-y-1.5 border-t border-stone-100 bg-stone-50/60 px-4 py-2.5 text-[11px] text-stone-600 sm:px-5">
          {(report.textureComparison.older || report.textureComparison.newer) && (
            <span className="inline-flex items-center gap-1.5">
              <Layers className="h-3.5 w-3.5 text-emerald-700" />
              <span className="font-semibold text-stone-700">Bünye:</span>{' '}
              {report.textureComparison.older ?? '—'} &rarr;{' '}
              {report.textureComparison.newer ?? '—'}
              {report.textureComparison.changed && (
                <span className="rounded bg-amber-100 px-1.5 py-0.5 text-[10px] font-semibold text-amber-900">
                  Farklı
                </span>
              )}
            </span>
          )}
          {(validOlder.labName || validNewer.labName) && (
            <span className="inline-flex items-center gap-1.5">
              <Building2 className="h-3.5 w-3.5 text-stone-500" />
              <span className="font-semibold text-stone-700">Lab:</span>{' '}
              {validOlder.labName ?? '—'} &rarr; {validNewer.labName ?? '—'}
            </span>
          )}
        </div>
      )}
    </section>
  );
}
