import { useMemo, useState } from 'react';
import {
  Plus,
  FlaskConical,
  ArrowUpRight,
  ArrowDownRight,
  Minus,
  GitCompare,
} from 'lucide-react';
import type { Field, SoilAnalysis } from '../../types';
import { compareSoilAnalyses } from '../../utils/soilEvaluator';
import { ConfirmDeleteModal } from '../common/ConfirmDeleteModal';
import { SoilScoreCard } from './SoilScoreCard';

interface SoilAnalysisViewProps {
  fields: Field[];
  analyses: SoilAnalysis[];
  searchQuery?: string;
  onOpenAddForm: (fieldId?: string) => void;
  onDeleteAnalysis: (id: string) => void;
}

export function SoilAnalysisView({
  fields,
  analyses,
  searchQuery = '',
  onOpenAddForm,
  onDeleteAnalysis,
}: SoilAnalysisViewProps) {
  const actionableFields = useMemo(
    () => fields.filter((f) => f.ownershipType !== 'neighbor'),
    [fields],
  );
  const fieldById = useMemo(
    () => new Map(fields.map((f) => [f.id, f])),
    [fields],
  );

  const [selectedFieldFilter, setSelectedFieldFilter] = useState<string>('all');
  const [pendingDeleteAnalysis, setPendingDeleteAnalysis] =
    useState<SoilAnalysis | null>(null);

  const filteredAnalyses = useMemo(() => {
    const q = searchQuery.trim().toLocaleLowerCase('tr-TR');
    return analyses.filter((item) => {
      if (selectedFieldFilter !== 'all' && item.fieldId !== selectedFieldFilter) {
        return false;
      }
      if (!q) return true;
      const fieldName = fieldById.get(item.fieldId)?.customName ?? '';
      const haystack = [
        fieldName,
        item.labName,
        item.texture,
        item.recommendations,
        item.analysisDate,
      ]
        .filter(Boolean)
        .join(' ')
        .toLocaleLowerCase('tr-TR');
      return haystack.includes(q);
    });
  }, [analyses, selectedFieldFilter, searchQuery, fieldById]);

  // Aynı tarlaya ait 2+ analiz varsa otomatik Yıllar Arası Karşılaştırma hazırla
  const comparisonData = useMemo(() => {
    // Seçili bir tarla varsa onu kullan; yoksa 2+ analizi olan ilk tarlayı seç
    let targetFieldId: string | null = null;
    if (selectedFieldFilter !== 'all') {
      const count = analyses.filter((a) => a.fieldId === selectedFieldFilter).length;
      if (count >= 2) targetFieldId = selectedFieldFilter;
    } else {
      const counts = new Map<string, number>();
      for (const a of analyses) {
        const next = (counts.get(a.fieldId) ?? 0) + 1;
        counts.set(a.fieldId, next);
        if (next >= 2 && !targetFieldId) {
          targetFieldId = a.fieldId;
        }
      }
    }

    if (!targetFieldId) return null;

    const fieldAnalyses = analyses
      .filter((a) => a.fieldId === targetFieldId)
      .sort((a, b) => b.analysisDate.localeCompare(a.analysisDate));

    if (fieldAnalyses.length < 2) return null;

    const newer = fieldAnalyses[0];
    const older = fieldAnalyses[1];
    const rows = compareSoilAnalyses(older, newer);

    return {
      fieldName: fieldById.get(targetFieldId)?.customName ?? 'Tarla',
      older,
      newer,
      rows,
    };
  }, [analyses, selectedFieldFilter, fieldById]);

  return (
    <div className="mx-auto max-w-6xl space-y-5">
      {/* Üst Özet & Ekle Çubuğu */}
      <div className="flex flex-col gap-3 rounded-2xl border border-stone-200 bg-white p-4 shadow-xs sm:flex-row sm:items-center sm:justify-between sm:p-5">
        <div>
          <h2 className="text-base font-bold text-stone-900">
            Toprak Verimlilik Analizleri
          </h2>
          <p className="text-xs text-stone-500">
            {analyses.length} analiz kaydı • pH, Organik Madde, Fosfor, Potasyum, Kireç, Tuzluluk ve Bünye
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <select
            aria-label="Toprak analizini tarlaya göre filtrele"
            value={selectedFieldFilter}
            onChange={(e) => setSelectedFieldFilter(e.target.value)}
            className="h-10 rounded-xl border border-stone-200 bg-white px-3 text-xs font-semibold text-stone-700 focus:border-emerald-600 focus:outline-none"
          >
            <option value="all">Tüm Tarlalar ({actionableFields.length})</option>
            {actionableFields.map((f) => (
              <option key={f.id} value={f.id}>
                {f.customName}
              </option>
            ))}
          </select>

          <button
            type="button"
            onClick={() =>
              onOpenAddForm(
                selectedFieldFilter !== 'all' ? selectedFieldFilter : undefined,
              )
            }
            className="inline-flex h-10 items-center gap-1.5 rounded-xl bg-emerald-700 px-4 text-xs font-semibold text-white shadow-xs transition hover:bg-emerald-800"
          >
            <Plus className="h-4 w-4 text-amber-300" />
            Yeni Toprak Analizi Ekle
          </button>
        </div>
      </div>

      {/* Yıllar Arası Karşılaştırma Tablosu */}
      {comparisonData && (
        <section
          data-testid="soil-comparison-table"
          className="overflow-hidden rounded-2xl border border-emerald-200 bg-white shadow-xs"
        >
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-emerald-100 bg-emerald-50/70 px-4 py-3 sm:px-5">
            <div className="flex items-center gap-2">
              <GitCompare className="h-4 w-4 text-emerald-700" aria-hidden="true" />
              <h3 className="text-sm font-bold text-emerald-950">
                Yıllar Arası Karşılaştırma — {comparisonData.fieldName}
              </h3>
            </div>
            <span className="text-xs font-medium text-emerald-800">
              {new Date(comparisonData.older.analysisDate).toLocaleDateString('tr-TR')}{' '}
              &rarr;{' '}
              {new Date(comparisonData.newer.analysisDate).toLocaleDateString('tr-TR')}
            </span>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full min-w-[520px] text-left text-xs">
              <thead className="border-b border-stone-200 bg-stone-50 text-[11px] font-bold uppercase text-stone-500">
                <tr>
                  <th className="px-4 py-2.5">Parametre</th>
                  <th className="px-4 py-2.5">
                    Önceki ({comparisonData.older.analysisDate.slice(0, 4)})
                  </th>
                  <th className="px-4 py-2.5">
                    Güncel ({comparisonData.newer.analysisDate.slice(0, 4)})
                  </th>
                  <th className="px-4 py-2.5">Değişim</th>
                  <th className="px-4 py-2.5">Durum</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-stone-100">
                {comparisonData.rows.map((row) => (
                  <tr key={row.key} className="hover:bg-stone-50/70">
                    <td className="px-4 py-2.5 font-semibold text-stone-800">
                      {row.label}
                    </td>
                    <td className="px-4 py-2.5 text-stone-600">
                      {row.olderValue !== undefined
                        ? `${row.olderValue.toLocaleString('tr-TR')} ${row.unit}`
                        : '—'}
                    </td>
                    <td className="px-4 py-2.5 font-bold text-stone-900">
                      {row.newerValue !== undefined
                        ? `${row.newerValue.toLocaleString('tr-TR')} ${row.unit}`
                        : '—'}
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
                          {row.delta.toLocaleString('tr-TR')} {row.unit}
                        </span>
                      ) : (
                        '—'
                      )}
                    </td>
                    <td className="px-4 py-2.5">
                      {row.trend === 'improved' && (
                        <span className="rounded-full bg-emerald-100 px-2 py-0.5 text-[11px] font-bold text-emerald-800">
                          İyileşti
                        </span>
                      )}
                      {row.trend === 'worsened' && (
                        <span className="rounded-full bg-red-100 px-2 py-0.5 text-[11px] font-bold text-red-800">
                          Dikkat / Kötüleşti
                        </span>
                      )}
                      {row.trend === 'unchanged' && (
                        <span className="rounded-full bg-stone-100 px-2 py-0.5 text-[11px] font-medium text-stone-600">
                          Sabit
                        </span>
                      )}
                      {row.trend === 'changed' && (
                        <span className="rounded-full bg-sky-100 px-2 py-0.5 text-[11px] font-medium text-sky-800">
                          Değişti
                        </span>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
      )}

      {/* Analiz Kartları Listesi veya Boş Ekran */}
      {filteredAnalyses.length === 0 ? (
        <div className="flex flex-col items-center justify-center rounded-3xl border border-dashed border-stone-300 bg-white px-6 py-12 text-center">
          <div className="flex h-14 w-14 items-center justify-center rounded-2xl bg-emerald-50 text-emerald-700">
            <FlaskConical className="h-7 w-7" />
          </div>
          <h3 className="mt-4 text-base font-bold text-stone-900">
            {analyses.length === 0
              ? 'Henüz toprak analizi kaydı yok'
              : 'Filtreye uygun toprak analizi bulunamadı'}
          </h3>
          <p className="mt-1 max-w-md text-xs leading-relaxed text-stone-500">
            Tarlanıza yaptırdığınız laboratuvar sonuçlarını girin; pH, organik madde,
            fosfor, potasyum, kireç ve tuzluluk değerleri Türkiye standartlarına göre
            otomatik değerlendirilsin.
          </p>
          {analyses.length === 0 && (
            <button
              type="button"
              onClick={() => onOpenAddForm()}
              className="mt-4 inline-flex items-center gap-1.5 rounded-xl bg-emerald-700 px-4 py-2.5 text-xs font-semibold text-white hover:bg-emerald-800"
            >
              <Plus className="h-4 w-4" />
              İlk Toprak Analizini Ekle
            </button>
          )}
        </div>
      ) : (
        <div className="space-y-4">
          {filteredAnalyses.map((item) => (
            <SoilScoreCard
              key={item.id}
              analysis={item}
              fieldName={fieldById.get(item.fieldId)?.customName ?? 'Silinmiş Tarla'}
              onDelete={() => setPendingDeleteAnalysis(item)}
            />
          ))}
        </div>
      )}

      <ConfirmDeleteModal
        open={Boolean(pendingDeleteAnalysis)}
        title="Toprak Analizini Sil"
        message={
          pendingDeleteAnalysis
            ? `"${fieldById.get(pendingDeleteAnalysis.fieldId)?.customName ?? 'Tarla'}" tarlasına ait ${new Date(pendingDeleteAnalysis.analysisDate).toLocaleDateString('tr-TR')} tarihli toprak analizini silmek istediğinizden emin misiniz?`
            : ''
        }
        onCancel={() => setPendingDeleteAnalysis(null)}
        onConfirm={() => {
          if (pendingDeleteAnalysis) {
            onDeleteAnalysis(pendingDeleteAnalysis.id);
          }
          setPendingDeleteAnalysis(null);
        }}
      />
    </div>
  );
}
