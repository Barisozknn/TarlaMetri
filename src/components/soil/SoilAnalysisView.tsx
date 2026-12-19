import { useMemo, useState } from 'react';
import { Plus, FlaskConical } from 'lucide-react';
import type { CropSeason, Field, FieldActivity, SoilAnalysis } from '../../types';
import { ConfirmDeleteModal } from '../common/ConfirmDeleteModal';
import {
  COMPACT_FIELD_PICKER_THRESHOLD,
  SearchableFieldSingleSelect,
} from '../common/SearchableFieldPicker';
import { SoilAgronomyAdvisorPanel } from './SoilAgronomyAdvisorPanel';
import { SoilComparisonPanel } from './SoilComparisonPanel';
import { SoilScoreCard } from './SoilScoreCard';

interface SoilAnalysisViewProps {
  fields: Field[];
  analyses: SoilAnalysis[];
  seasons?: CropSeason[];
  activities?: FieldActivity[];
  searchQuery?: string;
  onOpenAddForm: (fieldId?: string) => void;
  onEditAnalysis?: (analysis: SoilAnalysis) => void;
  onDeleteAnalysis: (id: string) => void;
}

export function SoilAnalysisView({
  fields,
  analyses,
  seasons = [],
  activities = [],
  searchQuery = '',
  onOpenAddForm,
  onEditAnalysis,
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
          {actionableFields.length > COMPACT_FIELD_PICKER_THRESHOLD ? (
            <SearchableFieldSingleSelect
              fields={actionableFields}
              value={selectedFieldFilter}
              onChange={setSelectedFieldFilter}
              extraOptions={[
                {
                  value: 'all',
                  label: `Tüm Tarlalar (${actionableFields.length})`,
                },
              ]}
              title="Toprak Analizi Tarlası Seçin"
              ariaLabel="Toprak analizini tarlaya göre filtrele"
              buttonClassName="h-10"
              testId="soil-searchable-field-select"
            />
          ) : (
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
          )}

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

      {/* Gelişmiş Yıllar Arası Yan Yana Karşılaştırma Paneli */}
      <SoilComparisonPanel
        fields={fields}
        analyses={analyses}
        selectedFieldFilter={selectedFieldFilter}
      />

      {/* Bilimsel Ürün Uygunluğu (Münavebe Dahil) & Aktif Ürün Gübre/Islah Danışmanı */}
      <SoilAgronomyAdvisorPanel
        fields={fields}
        analyses={analyses}
        seasons={seasons}
        activities={activities}
        selectedFieldFilter={selectedFieldFilter}
      />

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
              onEdit={onEditAnalysis}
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
