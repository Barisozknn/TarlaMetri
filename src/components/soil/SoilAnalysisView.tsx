import { useEffect, useMemo, useState } from 'react';
import {
  Plus,
  FlaskConical,
  BookOpen,
  ChevronDown,
  ChevronUp,
  Sprout,
  GitCompare,
} from 'lucide-react';
import type { IrrigationMode } from '../../constants/agronomicStandards';
import type { CropSeason, Field, FieldActivity, SoilAnalysis } from '../../types';
import { ConfirmDeleteModal } from '../common/ConfirmDeleteModal';
import {
  COMPACT_FIELD_PICKER_THRESHOLD,
  SearchableFieldSingleSelect,
} from '../common/SearchableFieldPicker';
import {
  SoilAgronomyAdvisorPanel,
  type FertilizerStepPrefill,
} from './SoilAgronomyAdvisorPanel';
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
  onRecordFertilizerStep?: (prefill: FertilizerStepPrefill) => void;
  onSimulateCropProfit?: (
    fieldId: string,
    cropId: string,
    irrigationMode: IrrigationMode,
  ) => void;
}

type SoilSubTab = 'analyses' | 'advisor' | 'comparison';

const SOIL_LIST_PAGE_SIZE = 20;

export function SoilAnalysisView({
  fields,
  analyses,
  seasons = [],
  activities = [],
  searchQuery = '',
  onOpenAddForm,
  onEditAnalysis,
  onDeleteAnalysis,
  onRecordFertilizerStep,
  onSimulateCropProfit,
}: SoilAnalysisViewProps) {
  const actionableFields = useMemo(
    () => fields.filter((f) => f.ownershipType !== 'neighbor'),
    [fields],
  );
  const fieldById = useMemo(
    () => new Map(fields.map((f) => [f.id, f])),
    [fields],
  );

  const [activeSubTab, setActiveSubTab] = useState<SoilSubTab>('analyses');
  const [selectedFieldFilter, setSelectedFieldFilter] = useState<string>('all');
  const [selectedYearFilter, setSelectedYearFilter] = useState<string>('all');
  const [visibleAnalysesCount, setVisibleAnalysesCount] = useState<number>(SOIL_LIST_PAGE_SIZE);
  const [showStandardsGuide, setShowStandardsGuide] = useState(false);
  const [pendingDeleteAnalysis, setPendingDeleteAnalysis] =
    useState<SoilAnalysis | null>(null);

  useEffect(() => {
    setVisibleAnalysesCount(SOIL_LIST_PAGE_SIZE);
  }, [selectedFieldFilter, selectedYearFilter, searchQuery]);

  const comparableFieldCount = useMemo(() => {
    const counts = new Map<string, number>();
    for (const item of analyses) {
      if (selectedFieldFilter !== 'all' && item.fieldId !== selectedFieldFilter) {
        continue;
      }
      counts.set(item.fieldId, (counts.get(item.fieldId) ?? 0) + 1);
    }
    let total = 0;
    for (const c of counts.values()) {
      if (c >= 2) total += 1;
    }
    return total;
  }, [analyses, selectedFieldFilter]);

  const hasAdvisorData = useMemo(() => {
    if (selectedFieldFilter !== 'all') {
      return analyses.some((a) => a.fieldId === selectedFieldFilter);
    }
    return analyses.some((a) => fieldById.has(a.fieldId));
  }, [analyses, selectedFieldFilter, fieldById]);

  const availableYears = useMemo(() => {
    const years = new Set<string>();
    for (const item of analyses) {
      const y = item.analysisDate?.slice(0, 4);
      if (y && /^\d{4}$/.test(y)) {
        years.add(y);
      }
    }
    return Array.from(years).sort((a, b) => b.localeCompare(a));
  }, [analyses]);

  const filteredAnalyses = useMemo(() => {
    const q = searchQuery.trim().toLocaleLowerCase('tr-TR');
    return analyses.filter((item) => {
      if (selectedFieldFilter !== 'all' && item.fieldId !== selectedFieldFilter) {
        return false;
      }
      if (
        selectedYearFilter !== 'all' &&
        item.analysisDate.slice(0, 4) !== selectedYearFilter
      ) {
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
  }, [analyses, selectedFieldFilter, selectedYearFilter, searchQuery, fieldById]);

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

          {activeSubTab === 'analyses' && (
            <select
              aria-label="Toprak analizini yıla göre filtrele"
              value={selectedYearFilter}
              onChange={(e) => setSelectedYearFilter(e.target.value)}
              className="h-10 rounded-xl border border-stone-200 bg-white px-3 text-xs font-semibold text-stone-700 focus:border-emerald-600 focus:outline-none"
            >
              <option value="all">Tüm Yıllar</option>
              {availableYears.map((year) => (
                <option key={year} value={year}>
                  {year}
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

      {/* 3'lü Alt Menü (Sekmeler) */}
      <nav
        aria-label="Toprak analizleri alt menüsü"
        data-testid="soil-subtabs"
        className="grid grid-cols-1 gap-1.5 rounded-2xl border border-stone-200 bg-white p-1.5 shadow-xs sm:grid-cols-3"
      >
        <button
          type="button"
          role="tab"
          aria-selected={activeSubTab === 'analyses'}
          onClick={() => setActiveSubTab('analyses')}
          className={[
            'inline-flex items-center justify-center gap-2 rounded-xl px-3.5 py-2.5 text-xs font-bold transition',
            activeSubTab === 'analyses'
              ? 'bg-emerald-700 text-white shadow-xs'
              : 'text-stone-600 hover:bg-stone-100 hover:text-stone-900',
          ].join(' ')}
        >
          <FlaskConical className="h-4 w-4 shrink-0" aria-hidden="true" />
          <span>Toprak Analizleri</span>
          <span
            className={[
              'rounded-full px-1.5 py-0.5 text-[10px] font-bold',
              activeSubTab === 'analyses'
                ? 'bg-emerald-600 text-emerald-50'
                : 'bg-stone-100 text-stone-600',
            ].join(' ')}
          >
            {filteredAnalyses.length}
          </span>
        </button>

        <button
          type="button"
          role="tab"
          aria-selected={activeSubTab === 'advisor'}
          onClick={() => setActiveSubTab('advisor')}
          className={[
            'inline-flex items-center justify-center gap-2 rounded-xl px-3.5 py-2.5 text-xs font-bold transition',
            activeSubTab === 'advisor'
              ? 'bg-emerald-700 text-white shadow-xs'
              : 'text-stone-600 hover:bg-stone-100 hover:text-stone-900',
          ].join(' ')}
        >
          <Sprout className="h-4 w-4 shrink-0" aria-hidden="true" />
          <span>Ürün &amp; Gübre Danışmanı</span>
        </button>

        <button
          type="button"
          role="tab"
          aria-selected={activeSubTab === 'comparison'}
          onClick={() => setActiveSubTab('comparison')}
          className={[
            'inline-flex items-center justify-center gap-2 rounded-xl px-3.5 py-2.5 text-xs font-bold transition',
            activeSubTab === 'comparison'
              ? 'bg-emerald-700 text-white shadow-xs'
              : 'text-stone-600 hover:bg-stone-100 hover:text-stone-900',
          ].join(' ')}
        >
          <GitCompare className="h-4 w-4 shrink-0" aria-hidden="true" />
          <span>Analizler Arası Karşılaştırma</span>
          {comparableFieldCount > 0 && (
            <span
              className={[
                'rounded-full px-1.5 py-0.5 text-[10px] font-bold',
                activeSubTab === 'comparison'
                  ? 'bg-emerald-600 text-emerald-50'
                  : 'bg-stone-100 text-stone-600',
              ].join(' ')}
            >
              {comparableFieldCount}
            </span>
          )}
        </button>
      </nav>

      {/* SEKME 1: TOPRAK ANALİZLERİ LİSTESİ & SINIR REHBERİ */}
      {activeSubTab === 'analyses' && (
        <>
          {/* Bilimsel Değerlendirme Sınırları Rehberi (TAGEM / USDA / DTPA) */}
          <div className="rounded-2xl border border-stone-200 bg-white shadow-xs">
            <button
              type="button"
              onClick={() => setShowStandardsGuide((prev) => !prev)}
              aria-expanded={showStandardsGuide}
              className="flex w-full items-center justify-between gap-2 px-4 py-3 text-left text-xs font-bold text-stone-700 transition hover:bg-stone-50"
            >
              <span className="inline-flex items-center gap-2">
                <BookOpen className="h-4 w-4 text-emerald-700" aria-hidden="true" />
                Analiz Değerlendirme Sınırları (TAGEM / USDA / DTPA)
              </span>
              {showStandardsGuide ? (
                <ChevronUp className="h-4 w-4 text-stone-400" />
              ) : (
                <ChevronDown className="h-4 w-4 text-stone-400" />
              )}
            </button>

            {showStandardsGuide && (
              <div
                data-testid="soil-standards-guide"
                className="border-t border-stone-100 px-4 py-3.5 text-xs"
              >
                <p className="text-[11px] leading-relaxed text-stone-600">
                  Analiz değerlendirme kartları ile saf besin gübre danışmanı aynı resmi sınırları kullanır:{' '}
                  <strong>Ülgen &amp; Yurtsever (1995) — TAGEM Türkiye Gübre ve Gübreleme Rehberi</strong>,{' '}
                  <strong>Richards (1954) USDA Handbook 60</strong> ve{' '}
                  <strong>Lindsay &amp; Norvell (1978) DTPA</strong>.
                </p>
                <div className="mt-3 overflow-x-auto">
                  <table className="w-full min-w-[540px] text-left text-[11px]">
                    <thead className="border-b border-stone-200 bg-stone-50 font-bold uppercase text-stone-500">
                      <tr>
                        <th className="px-2.5 py-2">Parametre</th>
                        <th className="px-2.5 py-2">Sınır Değerler</th>
                        <th className="px-2.5 py-2">Yöntem / Kaynak</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-stone-100 text-stone-700">
                      <tr>
                        <td className="px-2.5 py-1.5 font-bold">Organik Madde (%)</td>
                        <td className="px-2.5 py-1.5">&lt;1 Çok Düşük · 1–2 Düşük · 2–3 Orta · 3–4 İyi · ≥4 Yüksek</td>
                        <td className="px-2.5 py-1.5 text-stone-500">Walkley-Black (TAGEM)</td>
                      </tr>
                      <tr>
                        <td className="px-2.5 py-1.5 font-bold">Fosfor (P₂O₅, kg/da)</td>
                        <td className="px-2.5 py-1.5">&lt;3 Çok Düşük · 3–6 Düşük · 6–9 Orta (Bakım) · 9–12 Yüksek · &gt;12 Çok Yüksek</td>
                        <td className="px-2.5 py-1.5 text-stone-500">Olsen (TAGEM)</td>
                      </tr>
                      <tr>
                        <td className="px-2.5 py-1.5 font-bold">Potasyum (K₂O, kg/da)</td>
                        <td className="px-2.5 py-1.5">&lt;10 Çok Düşük · 10–20 Düşük · 20–30 Orta · 30–90 Yeterli · &gt;90 Çok Yüksek</td>
                        <td className="px-2.5 py-1.5 text-stone-500">Amonyum Asetat (TAGEM)</td>
                      </tr>
                      <tr>
                        <td className="px-2.5 py-1.5 font-bold">pH</td>
                        <td className="px-2.5 py-1.5">&lt;5,5 Kuv. Asit · 5,5–6,5 Hafif Asit · 6,5–7,5 Nötr · 7,5–8,5 Hafif Alkali · &gt;8,5 Kuv. Alkali</td>
                        <td className="px-2.5 py-1.5 text-stone-500">TAGEM / USDA Handbook 60</td>
                      </tr>
                      <tr>
                        <td className="px-2.5 py-1.5 font-bold">Kireç (% CaCO₃)</td>
                        <td className="px-2.5 py-1.5">&lt;1 Az · 1–5 İdeal · 5–15 Kireçli · 15–25 Fazla · ≥25 Çok Fazla</td>
                        <td className="px-2.5 py-1.5 text-stone-500">Scheibler (TAGEM)</td>
                      </tr>
                      <tr>
                        <td className="px-2.5 py-1.5 font-bold">Tuzluluk (EC, mS/cm)</td>
                        <td className="px-2.5 py-1.5">&lt;2 Tuzsuz · 2–4 Hafif Tuzlu · 4–8 Tuzlu · ≥8 Çok Tuzlu</td>
                        <td className="px-2.5 py-1.5 text-stone-500">USDA Handbook 60</td>
                      </tr>
                      <tr>
                        <td className="px-2.5 py-1.5 font-bold">Mikro Elementler (ppm)</td>
                        <td className="px-2.5 py-1.5">Fe &lt;4,5 · Zn &lt;0,8 · Mn &lt;1,0 · Cu &lt;0,2 kritik / sınır</td>
                        <td className="px-2.5 py-1.5 text-stone-500">DTPA (Lindsay &amp; Norvell, 1978)</td>
                      </tr>
                    </tbody>
                  </table>
                </div>
              </div>
            )}
          </div>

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
              {filteredAnalyses.slice(0, visibleAnalysesCount).map((item) => (
                <SoilScoreCard
                  key={item.id}
                  analysis={item}
                  fieldName={fieldById.get(item.fieldId)?.customName ?? 'Silinmiş Tarla'}
                  onOpenAdvisor={(selected) => {
                    setSelectedFieldFilter(selected.fieldId);
                    setActiveSubTab('advisor');
                  }}
                  onEdit={onEditAnalysis}
                  onDelete={() => setPendingDeleteAnalysis(item)}
                />
              ))}

              {filteredAnalyses.length > visibleAnalysesCount && (
                <div className="flex flex-wrap items-center justify-center gap-2 pt-2">
                  <button
                    type="button"
                    data-testid="soil-load-more-btn"
                    onClick={() =>
                      setVisibleAnalysesCount((c) => c + SOIL_LIST_PAGE_SIZE)
                    }
                    className="rounded-xl border border-emerald-300 bg-emerald-50 px-4 py-2 text-xs font-bold text-emerald-900 transition hover:bg-emerald-100"
                  >
                    Daha Fazla Analiz Göster ({filteredAnalyses.length - visibleAnalysesCount} kaldı)
                  </button>
                  <button
                    type="button"
                    onClick={() => setVisibleAnalysesCount(filteredAnalyses.length)}
                    className="rounded-xl border border-stone-200 bg-white px-3.5 py-2 text-xs font-semibold text-stone-600 transition hover:bg-stone-100"
                  >
                    Tümünü Göster ({filteredAnalyses.length})
                  </button>
                </div>
              )}
            </div>
          )}
        </>
      )}

      {/* SEKME 2: BİLİMSEL ÜRÜN UYGUNLUĞU & GÜBRE DANIŞMANI */}
      {activeSubTab === 'advisor' &&
        (hasAdvisorData ? (
          <SoilAgronomyAdvisorPanel
            fields={fields}
            analyses={analyses}
            seasons={seasons}
            activities={activities}
            selectedFieldFilter={selectedFieldFilter}
            onRecordFertilizerStep={onRecordFertilizerStep}
            onSimulateCropProfit={onSimulateCropProfit}
          />
        ) : (
          <div
            data-testid="soil-advisor-empty"
            className="flex flex-col items-center justify-center rounded-3xl border border-dashed border-stone-300 bg-white px-6 py-12 text-center"
          >
            <div className="flex h-12 w-12 items-center justify-center rounded-2xl bg-emerald-50 text-emerald-700">
              <Sprout className="h-6 w-6" aria-hidden="true" />
            </div>
            <h3 className="mt-3 text-sm font-bold text-stone-900">
              Danışman için önce toprak analizi kaydı ekleyin
            </h3>
            <p className="mt-1 max-w-md text-xs leading-relaxed text-stone-500">
              {selectedFieldFilter !== 'all'
                ? `"${fieldById.get(selectedFieldFilter)?.customName ?? 'Seçili tarla'}" için kayıtlı toprak analizi bulunmuyor.`
                : 'Tarlanızın laboratuvar sonuçlarını eklediğinizde bilimsel ürün uygunluğu ve aşamalı gübre programı burada otomatik hesaplanır.'}
            </p>
            <button
              type="button"
              onClick={() =>
                onOpenAddForm(
                  selectedFieldFilter !== 'all' ? selectedFieldFilter : undefined,
                )
              }
              className="mt-4 inline-flex items-center gap-1.5 rounded-xl bg-emerald-700 px-4 py-2 text-xs font-semibold text-white hover:bg-emerald-800"
            >
              <Plus className="h-4 w-4" />
              Yeni Toprak Analizi Ekle
            </button>
          </div>
        ))}

      {/* SEKME 3: YILLAR ARASI YAN YANA KARŞILAŞTIRMA */}
      {activeSubTab === 'comparison' && (
        <SoilComparisonPanel
          fields={fields}
          analyses={analyses}
          selectedFieldFilter={selectedFieldFilter}
          showEmptyState={true}
        />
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
