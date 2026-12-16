import { useMemo, useState } from 'react';
import {
  Download,
  Printer,
  Sprout,
  Wheat,
  BarChart3,
  RefreshCw,
  ClipboardList,
  Wallet,
  ShieldAlert,
  Droplets,
  Tractor,
  FlaskConical,
  Layers,
  AlertTriangle,
  CheckCircle2,
} from 'lucide-react';
import { ACTIVITY_TYPE_META } from '../../constants/fertilizers';
import type { CropSeason, Field, FieldActivity, SoilAnalysis } from '../../types';
import {
  downloadHistoryCsv,
  openPrintableReport,
} from '../../utils/exportReports';
import {
  DEFAULT_HISTORY_FILTER,
  buildUnifiedTimeline,
  computeReportAnalytics,
  filterTimelineEntries,
  type HistoryFilterCriteria,
} from '../../utils/historyFilter';
import { evaluateRotationHistory } from '../../utils/rotationAdvisor';
import { FilterBar } from './FilterBar';

interface ReportsDashboardProps {
  fields: Field[];
  seasons: CropSeason[];
  activities: FieldActivity[];
  soilAnalyses: SoilAnalysis[];
  searchQuery?: string;
}

export function ReportsDashboard({
  fields,
  seasons,
  activities,
  soilAnalyses,
  searchQuery = '',
}: ReportsDashboardProps) {
  const [filterCriteria, setFilterCriteria] = useState<HistoryFilterCriteria>(
    DEFAULT_HISTORY_FILTER,
  );

  const allEntries = useMemo(
    () => buildUnifiedTimeline(fields, seasons, activities, soilAnalyses),
    [fields, seasons, activities, soilAnalyses],
  );

  const effectiveCriteria = useMemo(
    () => ({ ...filterCriteria, searchQuery }),
    [filterCriteria, searchQuery],
  );

  const filteredEntries = useMemo(
    () => filterTimelineEntries(allEntries, effectiveCriteria),
    [allEntries, effectiveCriteria],
  );

  const analytics = useMemo(
    () => computeReportAnalytics(filteredEntries, fields, seasons, effectiveCriteria),
    [filteredEntries, fields, seasons, effectiveCriteria],
  );

  const maxFertAmount = Math.max(
    ...analytics.fertilizerSummary.map((f) => f.totalAmount),
    1,
  );
  const maxYieldPerDekar = Math.max(
    ...analytics.yieldComparisons.map((y) => y.yieldPerDekarKg),
    1,
  );
  const typeBreakdown = analytics.typeBreakdown ?? [];
  const pesticideSummary = analytics.pesticideSummary ?? [];
  const plantingEntries = analytics.plantingEntries ?? [];
  const irrigationEntries = analytics.irrigationEntries ?? [];
  const tillageEntries = analytics.tillageEntries ?? [];
  const soilAnalysisEntries = analytics.soilAnalysisEntries ?? [];
  const maxTypeCount = Math.max(...typeBreakdown.map((t) => t.count), 1);

  return (
    <div className="mx-auto max-w-6xl space-y-5">
      {/* Üst Başlık ve Ücretsiz Rapor Dışa Aktarma */}
      <div className="flex flex-col gap-3 rounded-2xl border border-stone-200 bg-white p-4 shadow-xs sm:flex-row sm:items-center sm:justify-between sm:p-5">
        <div>
          <h2 className="text-base font-bold text-stone-900">
            İstatistik, Verim Karşılaştırması ve Raporlama
          </h2>
          <p className="text-xs text-stone-500">
            Filtrelenen dönemdeki tüm işlemler (ekim, gübre, ilaç, sulama, toprak işleme, hasat, analiz) ve münavebe özeti
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            disabled={filteredEntries.length === 0}
            onClick={() => downloadHistoryCsv(filteredEntries)}
            className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-700 px-3.5 py-2 text-xs font-semibold text-white shadow-xs transition hover:bg-emerald-800 disabled:opacity-45"
          >
            <Download className="h-4 w-4 text-amber-300" />
            Excel / CSV İndir
          </button>
          <button
            type="button"
            disabled={filteredEntries.length === 0}
            onClick={() =>
              openPrintableReport(filteredEntries, analytics, effectiveCriteria)
            }
            className="inline-flex items-center gap-1.5 rounded-xl border border-stone-300 bg-white px-3.5 py-2 text-xs font-semibold text-stone-800 transition hover:bg-stone-100 disabled:opacity-45"
          >
            <Printer className="h-4 w-4 text-emerald-700" />
            PDF Raporu Yazdır
          </button>
        </div>
      </div>

      {/* Ortak Çok Boyutlu Filtre Çubuğu */}
      <FilterBar
        fields={fields}
        seasons={seasons}
        value={effectiveCriteria}
        onChange={setFilterCriteria}
        totalCount={allEntries.length}
        matchedCount={filteredEntries.length}
      />

      {/* Özet KPI Kartları */}
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <div className="rounded-2xl border border-stone-200 bg-white p-4 shadow-xs">
          <div className="flex items-center gap-2 text-stone-500">
            <ClipboardList className="h-4 w-4 text-emerald-700" />
            <span className="text-[11px] font-bold uppercase">Filtrelenen Kayıt</span>
          </div>
          <p
            data-testid="kpi-total-records"
            className="mt-1.5 text-2xl font-extrabold text-stone-900"
          >
            {analytics.totalRecords}
          </p>
        </div>

        <div className="rounded-2xl border border-stone-200 bg-white p-4 shadow-xs">
          <div className="flex items-center gap-2 text-stone-500">
            <Wheat className="h-4 w-4 text-amber-600" />
            <span className="text-[11px] font-bold uppercase">Toplam Hasat</span>
          </div>
          <p
            data-testid="kpi-total-harvest"
            className="mt-1.5 text-2xl font-extrabold text-amber-800"
          >
            {analytics.totalHarvestKg.toLocaleString('tr-TR')}{' '}
            <span className="text-xs font-semibold text-stone-500">kg</span>
          </p>
        </div>

        <div className="rounded-2xl border border-stone-200 bg-white p-4 shadow-xs">
          <div className="flex items-center gap-2 text-stone-500">
            <BarChart3 className="h-4 w-4 text-emerald-700" />
            <span className="text-[11px] font-bold uppercase">Ort. Verim</span>
          </div>
          <p
            data-testid="kpi-avg-yield"
            className="mt-1.5 text-2xl font-extrabold text-emerald-800"
          >
            {analytics.averageYieldPerDekarKg.toLocaleString('tr-TR')}{' '}
            <span className="text-xs font-semibold text-stone-500">kg/da</span>
          </p>
        </div>

        <div className="rounded-2xl border border-stone-200 bg-white p-4 shadow-xs">
          <div className="flex items-center gap-2 text-stone-500">
            <Wallet className="h-4 w-4 text-stone-600" />
            <span className="text-[11px] font-bold uppercase">Kayıtlı Maliyet</span>
          </div>
          <p
            data-testid="kpi-total-cost"
            className="mt-1.5 text-2xl font-extrabold text-stone-900"
          >
            {analytics.totalCostTry.toLocaleString('tr-TR')}{' '}
            <span className="text-xs font-semibold text-stone-500">TL</span>
          </p>
        </div>
      </div>

      {/* İşlem Türlerine Göre Dağılım */}
      <section
        data-testid="activity-type-breakdown-panel"
        className="rounded-2xl border border-stone-200 bg-white p-5 shadow-xs"
      >
        <h3 className="flex items-center gap-2 text-sm font-bold text-stone-900">
          <Layers className="h-4 w-4 text-emerald-700" />
          İşlem Türlerine Göre Dağılım
        </h3>

        {typeBreakdown.length === 0 ? (
          <p className="mt-3 text-xs text-stone-500">
            Seçilen tarih ve filtrelere uygun kayıt bulunmuyor.
          </p>
        ) : (
          <div className="mt-4 grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
            {typeBreakdown.map((row) => {
              const dotColor =
                row.entryType === 'soil_analysis'
                  ? '#7c3aed'
                  : ACTIVITY_TYPE_META[row.entryType].dotColor;
              const widthPct = Math.max(
                10,
                Math.round((row.count / maxTypeCount) * 100),
              );
              return (
                <div
                  key={row.entryType}
                  className="rounded-xl border border-stone-200 bg-stone-50/70 p-3"
                >
                  <div className="flex items-center justify-between gap-2 text-xs">
                    <span className="flex items-center gap-1.5 font-bold text-stone-800">
                      <span
                        className="h-2.5 w-2.5 shrink-0 rounded-full"
                        style={{ backgroundColor: dotColor }}
                        aria-hidden="true"
                      />
                      {row.label}
                    </span>
                    <span className="font-extrabold text-stone-900">
                      {row.count} kayıt
                    </span>
                  </div>
                  <div className="mt-2 h-2 w-full overflow-hidden rounded-full bg-stone-200/80">
                    <div
                      className="h-full rounded-full"
                      style={{ width: `${widthPct}%`, backgroundColor: dotColor }}
                    />
                  </div>
                  {row.totalCostTry > 0 && (
                    <p className="mt-1.5 text-[11px] font-semibold text-stone-500">
                      Maliyet: {row.totalCostTry.toLocaleString('tr-TR')} TL
                    </p>
                  )}
                </div>
              );
            })}
          </div>
        )}
      </section>

      {/* Gübre Tüketimi & Verim Karşılaştırması */}
      <div className="grid grid-cols-1 gap-5 lg:grid-cols-2">
        {/* Çeşit Bazında Toplam Gübre */}
        <section
          data-testid="fertilizer-summary-panel"
          className="rounded-2xl border border-stone-200 bg-white p-5 shadow-xs"
        >
          <h3 className="flex items-center gap-2 text-sm font-bold text-stone-900">
            <Sprout className="h-4 w-4 text-emerald-700" />
            Çeşit Bazında Toplam Gübre Tüketimi
          </h3>

          {analytics.fertilizerSummary.length === 0 ? (
            <p className="mt-4 text-xs text-stone-500">
              Seçilen tarih aralığında gübreleme kaydı bulunmuyor.
            </p>
          ) : (
            <div className="mt-4 space-y-3">
              {analytics.fertilizerSummary.map((row) => {
                const widthPct = Math.max(
                  8,
                  Math.round((row.totalAmount / maxFertAmount) * 100),
                );
                return (
                  <div key={`${row.fertilizerType}-${row.unit}`}>
                    <div className="flex items-center justify-between text-xs">
                      <span className="font-semibold text-stone-800">
                        {row.fertilizerType}{' '}
                        <span className="font-normal text-stone-400">
                          ({row.applicationCount} kez)
                        </span>
                      </span>
                      <span className="font-bold text-emerald-900">
                        {row.totalAmount.toLocaleString('tr-TR')} {row.unit}
                      </span>
                    </div>
                    <div className="mt-1 h-2.5 w-full overflow-hidden rounded-full bg-stone-100">
                      <div
                        className="h-full rounded-full bg-gradient-to-r from-emerald-600 to-emerald-400"
                        style={{ width: `${widthPct}%` }}
                      />
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </section>

        {/* Tarlaların Dekar Başına Verim Karşılaştırması */}
        <section
          data-testid="yield-comparison-panel"
          className="rounded-2xl border border-stone-200 bg-white p-5 shadow-xs"
        >
          <h3 className="flex items-center gap-2 text-sm font-bold text-stone-900">
            <Wheat className="h-4 w-4 text-amber-600" />
            Tarla Verim Karşılaştırması (Dekar Başına kg/da)
          </h3>

          {analytics.yieldComparisons.length === 0 ? (
            <p className="mt-4 text-xs text-stone-500">
              Seçilen tarih aralığında hasat / verim kaydı bulunmuyor.
            </p>
          ) : (
            <div className="mt-4 space-y-3">
              {analytics.yieldComparisons.map((row, index) => {
                const widthPct = Math.max(
                  10,
                  Math.round((row.yieldPerDekarKg / maxYieldPerDekar) * 100),
                );
                return (
                  <div key={`${row.fieldId}-${row.harvestDate}-${index}`}>
                    <div className="flex items-center justify-between gap-2 text-xs">
                      <span className="truncate font-semibold text-stone-800">
                        {row.fieldName}{' '}
                        <span className="font-normal text-stone-500">
                          ({row.cropName} • {row.harvestDate.slice(0, 4)})
                        </span>
                      </span>
                      <span className="shrink-0 font-bold text-amber-900">
                        {row.yieldPerDekarKg.toLocaleString('tr-TR')} kg/da
                      </span>
                    </div>
                    <div className="mt-1 h-2.5 w-full overflow-hidden rounded-full bg-stone-100">
                      <div
                        className="h-full rounded-full bg-gradient-to-r from-amber-500 to-yellow-400"
                        style={{ width: `${widthPct}%` }}
                      />
                    </div>
                    <p className="mt-0.5 text-[10px] text-stone-500">
                      Toplam {row.totalYieldKg.toLocaleString('tr-TR')} kg ({row.areaDekar.toLocaleString('tr-TR')} dekar)
                    </p>
                  </div>
                );
              })}
            </div>
          )}
        </section>
      </div>

      {/* İlaçlama & Ekim Özetleri */}
      <div className="grid grid-cols-1 gap-5 lg:grid-cols-2">
        {/* İlaçlama Özeti */}
        <section
          data-testid="pesticide-summary-panel"
          className="rounded-2xl border border-stone-200 bg-white p-5 shadow-xs"
        >
          <h3 className="flex items-center gap-2 text-sm font-bold text-stone-900">
            <ShieldAlert className="h-4 w-4 text-rose-600" />
            İlaçlama Özeti ({pesticideSummary.reduce((s, r) => s + r.applicationCount, 0)})
          </h3>

          {pesticideSummary.length === 0 ? (
            <p className="mt-4 text-xs text-stone-500">
              Seçilen tarih aralığında ilaçlama kaydı bulunmuyor.
            </p>
          ) : (
            <div className="mt-4 space-y-2.5">
              {pesticideSummary.map((row) => (
                <div
                  key={`${row.productName}-${row.category}`}
                  className="rounded-xl border border-rose-100 bg-rose-50/40 p-3 text-xs"
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-bold text-stone-900">
                      {row.productName}{' '}
                      <span className="font-normal text-stone-500">
                        ({row.applicationCount} uygulama)
                      </span>
                    </span>
                    {row.totalCostTry > 0 && (
                      <span className="shrink-0 font-bold text-rose-800">
                        {row.totalCostTry.toLocaleString('tr-TR')} TL
                      </span>
                    )}
                  </div>
                  <p className="mt-1 text-[11px] text-stone-600">
                    {row.category}
                    {row.targetPests.length > 0
                      ? ` • Hedef: ${row.targetPests.join(', ')}`
                      : ''}
                  </p>
                  <p className="mt-0.5 text-[10px] text-stone-500">
                    Tarla: {row.fieldNames.join(', ')} • Son:{' '}
                    {new Date(row.latestDate).toLocaleDateString('tr-TR')}
                  </p>
                </div>
              ))}
            </div>
          )}
        </section>

        {/* Ekim Kayıtları Özeti */}
        <section
          data-testid="planting-summary-panel"
          className="rounded-2xl border border-stone-200 bg-white p-5 shadow-xs"
        >
          <h3 className="flex items-center gap-2 text-sm font-bold text-stone-900">
            <Sprout className="h-4 w-4 text-lime-700" />
            Ekim Kayıtları ({plantingEntries.length})
          </h3>

          {plantingEntries.length === 0 ? (
            <p className="mt-4 text-xs text-stone-500">
              Seçilen tarih aralığında ekim kaydı bulunmuyor.
            </p>
          ) : (
            <div className="mt-4 space-y-2.5">
              {plantingEntries.map((row) => (
                <div
                  key={row.id}
                  className="rounded-xl border border-lime-200/80 bg-lime-50/40 p-3 text-xs"
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-bold text-stone-900">
                      {row.fieldName}
                      {row.cropName ? ` — ${row.cropName}` : ''}
                    </span>
                    <span className="shrink-0 text-[11px] font-semibold text-stone-500">
                      {new Date(row.date).toLocaleDateString('tr-TR')}
                    </span>
                  </div>
                  {row.summary && (
                    <p className="mt-1 text-[11px] text-stone-600">{row.summary}</p>
                  )}
                  {row.cost !== undefined && row.cost > 0 && (
                    <p className="mt-0.5 text-[11px] font-semibold text-lime-900">
                      Maliyet: {row.cost.toLocaleString('tr-TR')} TL
                    </p>
                  )}
                </div>
              ))}
            </div>
          )}
        </section>
      </div>

      {/* Sulama, Toprak İşleme ve Toprak Analizi Özetleri */}
      <div className="grid grid-cols-1 gap-5 lg:grid-cols-3">
        {/* Sulama Özeti */}
        <section
          data-testid="irrigation-summary-panel"
          className="rounded-2xl border border-stone-200 bg-white p-5 shadow-xs"
        >
          <h3 className="flex items-center gap-2 text-sm font-bold text-stone-900">
            <Droplets className="h-4 w-4 text-sky-600" />
            Sulama ({irrigationEntries.length})
          </h3>

          {irrigationEntries.length === 0 ? (
            <p className="mt-3 text-xs text-stone-500">
              Seçilen tarih aralığında sulama kaydı bulunmuyor.
            </p>
          ) : (
            <div className="mt-3 space-y-2">
              {irrigationEntries.map((row) => (
                <div
                  key={row.id}
                  className="rounded-xl border border-sky-100 bg-sky-50/40 p-2.5 text-xs"
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="truncate font-bold text-stone-900">
                      {row.fieldName}
                    </span>
                    <span className="shrink-0 text-[11px] text-stone-500">
                      {new Date(row.date).toLocaleDateString('tr-TR')}
                    </span>
                  </div>
                  {row.notes && (
                    <p className="mt-1 text-[11px] text-stone-600">{row.notes}</p>
                  )}
                  {row.cost !== undefined && row.cost > 0 && (
                    <p className="mt-0.5 text-[11px] font-semibold text-sky-900">
                      {row.cost.toLocaleString('tr-TR')} TL
                    </p>
                  )}
                </div>
              ))}
            </div>
          )}
        </section>

        {/* Toprak İşleme Özeti */}
        <section
          data-testid="tillage-summary-panel"
          className="rounded-2xl border border-stone-200 bg-white p-5 shadow-xs"
        >
          <h3 className="flex items-center gap-2 text-sm font-bold text-stone-900">
            <Tractor className="h-4 w-4 text-stone-700" />
            Toprak İşleme ({tillageEntries.length})
          </h3>

          {tillageEntries.length === 0 ? (
            <p className="mt-3 text-xs text-stone-500">
              Seçilen tarih aralığında toprak işleme kaydı bulunmuyor.
            </p>
          ) : (
            <div className="mt-3 space-y-2">
              {tillageEntries.map((row) => (
                <div
                  key={row.id}
                  className="rounded-xl border border-stone-200 bg-stone-50/70 p-2.5 text-xs"
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="truncate font-bold text-stone-900">
                      {row.fieldName}
                    </span>
                    <span className="shrink-0 text-[11px] text-stone-500">
                      {new Date(row.date).toLocaleDateString('tr-TR')}
                    </span>
                  </div>
                  {row.notes && (
                    <p className="mt-1 text-[11px] text-stone-600">{row.notes}</p>
                  )}
                  {row.cost !== undefined && row.cost > 0 && (
                    <p className="mt-0.5 text-[11px] font-semibold text-stone-700">
                      {row.cost.toLocaleString('tr-TR')} TL
                    </p>
                  )}
                </div>
              ))}
            </div>
          )}
        </section>

        {/* Toprak Analizi Özeti */}
        <section
          data-testid="soil-summary-panel"
          className="rounded-2xl border border-stone-200 bg-white p-5 shadow-xs"
        >
          <h3 className="flex items-center gap-2 text-sm font-bold text-stone-900">
            <FlaskConical className="h-4 w-4 text-violet-700" />
            Toprak Analizleri ({soilAnalysisEntries.length})
          </h3>

          {soilAnalysisEntries.length === 0 ? (
            <p className="mt-3 text-xs text-stone-500">
              Seçilen tarih aralığında toprak analizi kaydı bulunmuyor.
            </p>
          ) : (
            <div className="mt-3 space-y-2">
              {soilAnalysisEntries.map((row) => (
                <div
                  key={row.id}
                  className="rounded-xl border border-violet-200/80 bg-violet-50/40 p-2.5 text-xs"
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="truncate font-bold text-stone-900">
                      {row.fieldName}
                    </span>
                    <span className="shrink-0 text-[11px] text-stone-500">
                      {new Date(row.date).toLocaleDateString('tr-TR')}
                    </span>
                  </div>
                  <p className="mt-1 text-[11px] text-stone-700">{row.summary}</p>
                </div>
              ))}
            </div>
          )}
        </section>
      </div>

      {/* Ürün Rotasyonu (Münavebe) Özeti */}
      <section
        data-testid="crop-rotation-panel"
        className="rounded-2xl border border-stone-200 bg-white p-5 shadow-xs"
      >
        <h3 className="flex items-center gap-2 text-sm font-bold text-stone-900">
          <RefreshCw className="h-4 w-4 text-emerald-700" />
          Ürün Rotasyonu (Münavebe) Geçmişi
        </h3>

        {analytics.rotations.length === 0 ? (
          <p className="mt-3 text-xs text-stone-500">
            Henüz sezonluk ekim geçmişi bulunmuyor. Tarlalarınıza yeni ekim dönemi
            başlattıkça münavebe sırası burada otomatik oluşur.
          </p>
        ) : (
          <div className="mt-4 space-y-3">
            {analytics.rotations.map((rot) => {
              const fieldSeasons = seasons.filter((s) => s.fieldId === rot.fieldId);
              const rotationStatus = evaluateRotationHistory(fieldSeasons);

              return (
                <div
                  key={rot.fieldId}
                  className="rounded-xl border border-stone-200 bg-stone-50/70 p-3.5"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="text-xs font-bold text-stone-900">
                        {rot.fieldName}
                      </span>
                      {rotationStatus && (
                        <span
                          data-testid="rotation-status-badge"
                          className={[
                            'inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-[10px] font-bold',
                            rotationStatus.level === 'danger'
                              ? 'border-red-200 bg-red-100 text-red-800'
                              : rotationStatus.level === 'warning'
                                ? 'border-amber-300 bg-amber-100 text-amber-900'
                                : 'border-emerald-200 bg-emerald-100 text-emerald-800',
                          ].join(' ')}
                        >
                          {rotationStatus.level === 'good' ? (
                            <CheckCircle2 className="h-3 w-3" aria-hidden="true" />
                          ) : (
                            <AlertTriangle className="h-3 w-3" aria-hidden="true" />
                          )}
                          {rotationStatus.badgeLabel}
                        </span>
                      )}
                    </div>
                    <span className="text-[11px] font-semibold text-stone-500">
                      {rot.areaDekar.toLocaleString('tr-TR')} Dekar
                    </span>
                  </div>

                  <div className="mt-2 flex flex-wrap items-center gap-2">
                    {rot.steps.map((step, idx) => (
                      <div key={`${rot.fieldId}-${idx}`} className="flex items-center gap-2">
                        <span
                          className={[
                            'rounded-lg border px-2.5 py-1 text-xs font-semibold',
                            step.status === 'active'
                              ? 'border-emerald-300 bg-emerald-100 text-emerald-950'
                              : 'border-stone-200 bg-white text-stone-700',
                          ].join(' ')}
                        >
                          <span className="text-[10px] font-normal text-stone-500">
                            {step.seasonLabel.replace(' Sezonu', '')}:{' '}
                          </span>
                          {step.cropName}
                          {step.yieldPerDekarKg
                            ? ` (${step.yieldPerDekarKg} kg/da)`
                            : ''}
                        </span>
                        {idx < rot.steps.length - 1 && (
                          <span className="text-xs font-bold text-stone-400">&rarr;</span>
                        )}
                      </div>
                    ))}
                  </div>

                  {rotationStatus && rotationStatus.level !== 'good' && (
                    <p
                      className={[
                        'mt-2 text-[11px] leading-relaxed',
                        rotationStatus.level === 'danger'
                          ? 'text-red-800'
                          : 'text-amber-900',
                      ].join(' ')}
                    >
                      <strong>{rotationStatus.title}:</strong> {rotationStatus.message}
                      {rotationStatus.recommendation
                        ? ` Öneri: ${rotationStatus.recommendation}`
                        : ''}
                    </p>
                  )}
                </div>
              );
            })}
          </div>
        )}
      </section>
    </div>
  );
}
