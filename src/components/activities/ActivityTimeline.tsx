import { useEffect, useMemo, useState } from 'react';
import {
  Plus,
  Sprout,
  ShieldAlert,
  Wheat,
  Droplets,
  Trash2,
  Pencil,
  Calendar,
  AlertTriangle,
  ClipboardList,
  FlaskConical,
  Download,
  Printer,
  FileText,
  Camera,
  Images,
} from 'lucide-react';
import { ACTIVITY_TYPE_META } from '../../constants/fertilizers';
import {
  resolvePhotoSrc,
  useActivityPhotoUrls,
  type PhotoRefItem,
} from '../../hooks/useActivityPhotoUrls';
import type { CropSeason, Field, FieldActivity, SoilAnalysis } from '../../types';
import { getActivePhiWarning } from '../../utils/activityCalculations';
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
  type UnifiedTimelineEntry,
} from '../../utils/historyFilter';
import { FilterBar } from '../reports/FilterBar';
import { ConfirmDeleteModal } from '../common/ConfirmDeleteModal';
import { ActivityDetailModal } from './ActivityDetailModal';
import type { FormActivityKind } from './ActivityFormModal';

interface ActivityTimelineProps {
  fields: Field[];
  seasons?: CropSeason[];
  activities: FieldActivity[];
  soilAnalyses?: SoilAnalysis[];
  searchQuery?: string;
  onOpenNewActivity: (kind: FormActivityKind, fieldId?: string) => void;
  onOpenNewPlanting?: () => void;
  onOpenPhotoGallery?: (fieldId?: string) => void;
  onEditActivity?: (activity: FieldActivity) => void;
  onDeleteActivity: (activityId: string) => void;
  onDeleteSoilAnalysis?: (analysisId: string) => void;
}

const TIMELINE_PAGE_SIZE = 40;

export function ActivityTimeline({
  fields,
  seasons = [],
  activities,
  soilAnalyses = [],
  searchQuery = '',
  onOpenNewActivity,
  onOpenNewPlanting,
  onOpenPhotoGallery,
  onEditActivity,
  onDeleteActivity,
  onDeleteSoilAnalysis,
}: ActivityTimelineProps) {
  const [filterCriteria, setFilterCriteria] = useState<HistoryFilterCriteria>(
    DEFAULT_HISTORY_FILTER,
  );
  const [visibleCount, setVisibleCount] = useState(TIMELINE_PAGE_SIZE);
  const [selectedEntryKey, setSelectedEntryKey] = useState<string | null>(null);
  const [pendingDeleteEntry, setPendingDeleteEntry] =
    useState<UnifiedTimelineEntry | null>(null);

  useEffect(() => {
    setVisibleCount(TIMELINE_PAGE_SIZE);
  }, [filterCriteria, searchQuery]);

  // Aktif PHI (ilaç-hasat arası bekleme) uyarısı olan tarlalar — tek geçişli O(F + A)
  const activePhiWarnings = useMemo(() => {
    const actsByField = new Map<string, FieldActivity[]>();
    for (const act of activities) {
      const list = actsByField.get(act.fieldId) ?? [];
      list.push(act);
      actsByField.set(act.fieldId, list);
    }

    const warnings: {
      fieldName: string;
      remainingDays: number;
      safeDate: string;
      productName: string;
    }[] = [];
    for (const field of fields) {
      const fieldActs = actsByField.get(field.id);
      if (!fieldActs || fieldActs.length === 0) continue;
      const warn = getActivePhiWarning(fieldActs);
      if (warn) {
        warnings.push({
          fieldName: field.customName,
          remainingDays: warn.remainingDays,
          safeDate: new Date(warn.safeHarvestDate).toLocaleDateString('tr-TR'),
          productName: warn.productName,
        });
      }
    }
    return warnings;
  }, [fields, activities]);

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

  const [printBlockedWarning, setPrintBlockedWarning] = useState(false);

  const handlePrintPdf = () => {
    // Analitik özetini yalnızca PDF düğmesine basıldığında tembel olarak hesapla (P3-2)
    const analytics = computeReportAnalytics(
      filteredEntries,
      fields,
      seasons,
      effectiveCriteria,
    );
    const opened = openPrintableReport(
      filteredEntries,
      analytics,
      effectiveCriteria,
      fields,
    );
    setPrintBlockedWarning(!opened);
  };

  const visibleEntries = useMemo(
    () => filteredEntries.slice(0, visibleCount),
    [filteredEntries, visibleCount],
  );

  const visiblePhotoRefs = useMemo<PhotoRefItem[]>(() => {
    const refs: PhotoRefItem[] = [];
    for (const entry of visibleEntries) {
      if (!entry.rawActivity?.photos) continue;
      for (const photo of entry.rawActivity.photos) {
        refs.push({
          activityId: entry.rawActivity.id,
          fieldId: entry.rawActivity.fieldId,
          photo,
        });
      }
    }
    return refs;
  }, [visibleEntries]);

  const loadedPhotoUrls = useActivityPhotoUrls(visiblePhotoRefs);

  const selectedEntry: UnifiedTimelineEntry | null = useMemo(() => {
    if (!selectedEntryKey) return null;
    return (
      allEntries.find((e) => `${e.entryType}-${e.id}` === selectedEntryKey) ?? null
    );
  }, [allEntries, selectedEntryKey]);

  return (
    <div className="mx-auto max-w-6xl space-y-5">
      {/* Hızlı İşlem Ekleme Çubuğu */}
      <div className="rounded-2xl border border-stone-200 bg-white p-4 shadow-xs sm:p-5">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <h2 className="text-base font-bold text-stone-900">
              İşlem Kaydı ve Kronolojik Tarla Geçmişi
            </h2>
            <p className="text-xs text-stone-500">
              Toplam {allEntries.length} geçmiş kaydı • Gübre, ilaç, ekim, hasat ve toprak analizleri
            </p>
          </div>

          <div className="grid grid-cols-2 gap-2 sm:flex sm:flex-wrap">
            {onOpenNewPlanting && (
              <button
                type="button"
                onClick={onOpenNewPlanting}
                className="inline-flex items-center justify-center gap-1.5 rounded-xl bg-lime-700 px-3.5 py-2 text-xs font-semibold text-white shadow-xs transition hover:bg-lime-800"
              >
                <Sprout className="h-4 w-4 text-lime-200" />
                + Ekim
              </button>
            )}
            <button
              type="button"
              onClick={() => onOpenNewActivity('fertilizer')}
              className="inline-flex items-center justify-center gap-1.5 rounded-xl bg-emerald-700 px-3.5 py-2 text-xs font-semibold text-white shadow-xs transition hover:bg-emerald-800"
            >
              <Sprout className="h-4 w-4 text-amber-300" />
              + Gübreleme
            </button>
            <button
              type="button"
              onClick={() => onOpenNewActivity('pesticide')}
              className="inline-flex items-center justify-center gap-1.5 rounded-xl bg-rose-600 px-3.5 py-2 text-xs font-semibold text-white shadow-xs transition hover:bg-rose-700"
            >
              <ShieldAlert className="h-4 w-4" />
              + İlaçlama
            </button>
            <button
              type="button"
              onClick={() => onOpenNewActivity('harvest')}
              className="inline-flex items-center justify-center gap-1.5 rounded-xl bg-amber-600 px-3.5 py-2 text-xs font-semibold text-white shadow-xs transition hover:bg-amber-700"
            >
              <Wheat className="h-4 w-4" />
              + Hasat & Verim
            </button>
            <button
              type="button"
              onClick={() => onOpenNewActivity('irrigation')}
              className="inline-flex items-center justify-center gap-1.5 rounded-xl border border-stone-300 bg-white px-3.5 py-2 text-xs font-semibold text-stone-700 transition hover:bg-stone-100"
            >
              <Droplets className="h-4 w-4 text-sky-600" />
              + Sulama / İşleme
            </button>
            <button
              type="button"
              onClick={() => onOpenNewActivity('observation')}
              className="inline-flex items-center justify-center gap-1.5 rounded-xl bg-teal-700 px-3.5 py-2 text-xs font-semibold text-white shadow-xs transition hover:bg-teal-800"
            >
              <Camera className="h-4 w-4 text-teal-100" />
              + Gözlem / Fotoğraf
            </button>
            {onOpenPhotoGallery && (
              <button
                type="button"
                onClick={() => onOpenPhotoGallery()}
                className="inline-flex items-center justify-center gap-1.5 rounded-xl border border-teal-200 bg-teal-50 px-3 py-2 text-xs font-semibold text-teal-900 transition hover:bg-teal-100"
              >
                <Images className="h-3.5 w-3.5 text-teal-700" />
                Fotoğraf Günlüğü
              </button>
            )}
            {filteredEntries.length > 0 && (
              <>
                <button
                  type="button"
                  onClick={() => downloadHistoryCsv(filteredEntries)}
                  className="inline-flex items-center justify-center gap-1.5 rounded-xl border border-emerald-200 bg-emerald-50 px-3 py-2 text-xs font-semibold text-emerald-800 transition hover:bg-emerald-100"
                >
                  <Download className="h-3.5 w-3.5" />
                  Excel/CSV
                </button>
                <button
                  type="button"
                  onClick={handlePrintPdf}
                  className="inline-flex items-center justify-center gap-1.5 rounded-xl border border-stone-300 bg-white px-3 py-2 text-xs font-semibold text-stone-700 transition hover:bg-stone-100"
                >
                  <Printer className="h-3.5 w-3.5 text-emerald-700" />
                  PDF Rapor
                </button>
              </>
            )}
          </div>
        </div>
      </div>

      {printBlockedWarning && (
        <div
          role="alert"
          data-testid="pdf-popup-blocked-alert"
          className="flex items-center justify-between gap-3 rounded-xl border border-amber-300 bg-amber-50 px-4 py-2.5 text-xs text-amber-950"
        >
          <span>
            Tarayıcınız PDF yazdırma penceresini (pop-up) engelledi. Lütfen bu site
            için açılır pencerelere izin verip tekrar deneyin.
          </span>
          <button
            type="button"
            onClick={() => setPrintBlockedWarning(false)}
            className="shrink-0 rounded-lg border border-amber-300 bg-white px-2.5 py-1 text-[11px] font-bold text-amber-900 hover:bg-amber-100"
          >
            Kapat
          </button>
        </div>
      )}

      {/* Aktif PHI (Hasat Bekleme) Uyarıları */}
      {activePhiWarnings.length > 0 && (
        <div
          data-testid="phi-warnings-banner"
          className="space-y-1.5 rounded-2xl border border-amber-300 bg-amber-50 p-3.5"
        >
          <p className="flex items-center gap-1.5 text-xs font-bold text-amber-950">
            <AlertTriangle className="h-4 w-4 text-amber-600" />
            Aktif İlaç Kalıntı / Hasat Bekleme Süresi (PHI) Uyarıları
          </p>
          <div className="space-y-1">
            {activePhiWarnings.map((w) => (
              <p key={`${w.fieldName}-${w.productName}`} className="text-xs text-amber-900">
                • <strong>{w.fieldName}</strong> ({w.productName}): Hasada uygunluk
                için <strong>{w.remainingDays} gün kaldı</strong> (En erken:{' '}
                {w.safeDate})
              </p>
            ))}
          </div>
        </div>
      )}

      {/* Çok Boyutlu Filtreleme Çubuğu */}
      <FilterBar
        fields={fields}
        seasons={seasons}
        value={effectiveCriteria}
        onChange={setFilterCriteria}
        totalCount={allEntries.length}
        matchedCount={filteredEntries.length}
      />

      {/* Kronolojik Görsel Zaman Çizelgesi */}
      {filteredEntries.length === 0 ? (
        <div className="flex flex-col items-center justify-center rounded-3xl border border-dashed border-stone-300 bg-white px-6 py-12 text-center">
          <div className="flex h-14 w-14 items-center justify-center rounded-2xl bg-emerald-50 text-emerald-700">
            <ClipboardList className="h-7 w-7" />
          </div>
          <h3 className="mt-4 text-base font-bold text-stone-900">
            {allEntries.length === 0
              ? 'Henüz tarımsal işlem kaydı yok'
              : 'Seçilen tarih ve filtrelere uygun kayıt bulunamadı'}
          </h3>
          <p className="mt-1 max-w-md text-xs leading-relaxed text-stone-500">
            {allEntries.length === 0
              ? 'Tarlalarınıza attığınız gübre, ilaç, ekim ve hasat verimlerini kaydetmeye başlayın.'
              : 'Tarih aralığını, tarla seçimini veya işlem türü filtresini genişleterek tekrar deneyin.'}
          </p>
          {allEntries.length === 0 && (
            <button
              type="button"
              onClick={() => onOpenNewActivity('fertilizer')}
              className="mt-4 inline-flex items-center gap-1.5 rounded-xl bg-emerald-700 px-4 py-2.5 text-xs font-semibold text-white hover:bg-emerald-800"
            >
              <Plus className="h-4 w-4" />
              İlk İşlemi Kaydet
            </button>
          )}
        </div>
      ) : (
        <>
          <div className="relative space-y-3 pl-4 before:absolute before:bottom-3 before:left-1.5 before:top-3 before:w-0.5 before:bg-stone-200 sm:pl-6 sm:before:left-2.5">
            {visibleEntries.map((entry) => {
            const isSoil = entry.entryType === 'soil_analysis';
            const activityMeta =
              entry.entryType === 'soil_analysis'
                ? null
                : ACTIVITY_TYPE_META[entry.entryType];
            const badgeClass = activityMeta
              ? activityMeta.badgeClass
              : 'bg-violet-100 text-violet-900 border-violet-200';
            const dotColor = activityMeta ? activityMeta.dotColor : '#7c3aed';
            const typeLabel = activityMeta ? activityMeta.label : 'Toprak Analizi';

            const entryKey = `${entry.entryType}-${entry.id}`;
            const showNoteChip = Boolean(
              entry.notes &&
                entry.notes.trim() &&
                (entry.entryType !== 'planting' || entry.notes !== entry.summary),
            );
            const showSummaryLine = Boolean(
              entry.summary &&
                (!showNoteChip || entry.summary !== entry.notes),
            );

            return (
              <article
                key={entryKey}
                data-testid="activity-timeline-card"
                onClick={() => setSelectedEntryKey(entryKey)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' || e.key === ' ') {
                    e.preventDefault();
                    setSelectedEntryKey(entryKey);
                  }
                }}
                tabIndex={0}
                role="button"
                aria-label={`${entry.title} detaylarını aç`}
                className="relative flex cursor-pointer flex-col gap-3 rounded-2xl border border-stone-200 bg-white p-4 shadow-xs transition hover:border-emerald-400 hover:shadow-sm focus:border-emerald-600 focus:outline-none sm:flex-row sm:items-start sm:justify-between"
              >
                {/* Zaman çizelgesi noktası */}
                <span
                  aria-hidden="true"
                  className="absolute -left-[15px] top-5 h-3 w-3 rounded-full ring-4 ring-stone-50 sm:-left-[19px]"
                  style={{ backgroundColor: dotColor }}
                />

                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <span
                      className={[
                        'inline-flex items-center gap-1 rounded-full border px-2.5 py-0.5 text-[11px] font-bold',
                        badgeClass,
                      ].join(' ')}
                    >
                      {isSoil && <FlaskConical className="h-3 w-3" aria-hidden="true" />}
                      {typeLabel}
                    </span>
                    <span className="text-xs font-bold text-stone-900">
                      {entry.fieldName}
                    </span>
                    {entry.cropName && (
                      <span className="rounded-md bg-amber-50 px-2 py-0.5 text-[11px] font-semibold text-amber-900 ring-1 ring-amber-200/70">
                        {entry.cropName}
                      </span>
                    )}
                    <span className="inline-flex items-center gap-1 text-xs text-stone-500">
                      <Calendar className="h-3.5 w-3.5" />
                      {new Date(entry.date).toLocaleDateString('tr-TR')}
                      {(() => {
                        const created =
                          entry.rawActivity?.createdAt ??
                          entry.rawSoilAnalysis?.createdAt;
                        if (!created) return null;
                        const dt = new Date(created);
                        if (Number.isNaN(dt.getTime())) return null;
                        return (
                          <span className="text-[11px] text-stone-400">
                            •{' '}
                            {dt.toLocaleTimeString('tr-TR', {
                              hour: '2-digit',
                              minute: '2-digit',
                            })}
                          </span>
                        );
                      })()}
                    </span>
                    {entry.cost !== undefined && entry.cost > 0 && (
                      <span className="rounded-lg bg-stone-100 px-2 py-0.5 text-[11px] font-semibold text-stone-700">
                        {entry.cost.toLocaleString('tr-TR')} TL
                      </span>
                    )}
                    {entry.revenue !== undefined && entry.revenue > 0 && (
                      <span className="rounded-lg bg-emerald-100 px-2 py-0.5 text-[11px] font-bold text-emerald-800">
                        +{entry.revenue.toLocaleString('tr-TR')} TL Gelir
                      </span>
                    )}
                  </div>

                  <p className="mt-2 text-sm font-bold text-stone-900">{entry.title}</p>
                  {showSummaryLine && (
                    <p className="mt-0.5 text-xs text-stone-700">{entry.summary}</p>
                  )}
                  {showNoteChip && (
                    <p
                      data-testid="activity-card-note"
                      className="mt-1.5 inline-flex max-w-full items-start gap-1.5 rounded-xl border border-amber-200/80 bg-amber-50/70 px-2.5 py-1 text-xs text-stone-700"
                    >
                      <FileText
                        className="mt-0.5 h-3.5 w-3.5 shrink-0 text-amber-700"
                        aria-hidden="true"
                      />
                      <span className="line-clamp-2">
                        <strong className="font-semibold text-stone-800">Not:</strong>{' '}
                        {entry.notes}
                      </span>
                    </p>
                  )}
                  {entry.rawActivity?.photos && entry.rawActivity.photos.length > 0 && (
                    <div
                      data-testid="activity-card-photos"
                      className="mt-2 flex flex-wrap items-center gap-1.5"
                    >
                      {entry.rawActivity.photos.map((photo) => {
                        const imgSrc = resolvePhotoSrc(
                          entry.rawActivity!.id,
                          photo,
                          loadedPhotoUrls,
                        );
                        return (
                          <div
                            key={photo.id}
                            className="relative h-12 w-12 overflow-hidden rounded-lg border border-stone-200 bg-stone-100"
                          >
                            {imgSrc && (
                              <img
                                src={imgSrc}
                                alt={photo.caption || photo.tag || 'Tarla fotoğrafı'}
                                loading="lazy"
                                decoding="async"
                                className="h-full w-full object-cover"
                              />
                            )}
                          </div>
                        );
                      })}
                    </div>
                  )}
                </div>

                <div className="flex items-center gap-1.5 self-end sm:self-start">
                  {!isSoil && entry.rawActivity && onEditActivity && (
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        onEditActivity(entry.rawActivity!);
                      }}
                      aria-label="Kaydı düzenle"
                      title="Düzenle"
                      className="rounded-xl border border-stone-200 p-2 text-stone-500 transition hover:border-emerald-300 hover:bg-emerald-50 hover:text-emerald-700"
                    >
                      <Pencil className="h-4 w-4" />
                    </button>
                  )}
                  {(!isSoil || onDeleteSoilAnalysis) && (
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        setPendingDeleteEntry(entry);
                      }}
                      aria-label="Kaydı sil"
                      title="Sil"
                      className="rounded-xl border border-stone-200 p-2 text-stone-400 transition hover:border-red-200 hover:bg-red-50 hover:text-red-600"
                    >
                      <Trash2 className="h-4 w-4" />
                    </button>
                  )}
                </div>
              </article>
            );
          })}
          </div>

          {filteredEntries.length > visibleCount && (
            <div className="flex flex-wrap items-center justify-center gap-2 pt-2">
              <button
                type="button"
                data-testid="timeline-load-more-btn"
                onClick={() => setVisibleCount((c) => c + TIMELINE_PAGE_SIZE)}
                className="rounded-xl border border-emerald-300 bg-emerald-50 px-4 py-2 text-xs font-bold text-emerald-900 transition hover:bg-emerald-100"
              >
                Daha Fazla Kayıt Göster ({filteredEntries.length - visibleCount} kaldı)
              </button>
              <button
                type="button"
                onClick={() => setVisibleCount(filteredEntries.length)}
                className="rounded-xl border border-stone-200 bg-white px-3.5 py-2 text-xs font-semibold text-stone-600 transition hover:bg-stone-100"
              >
                Tümünü Göster ({filteredEntries.length})
              </button>
            </div>
          )}
        </>
      )}

      <ActivityDetailModal
        entry={selectedEntry}
        onClose={() => setSelectedEntryKey(null)}
        onEditActivity={onEditActivity}
        onDeleteActivity={onDeleteActivity}
        onDeleteSoilAnalysis={onDeleteSoilAnalysis}
      />

      <ConfirmDeleteModal
        open={Boolean(pendingDeleteEntry)}
        title={
          pendingDeleteEntry?.entryType === 'soil_analysis'
            ? 'Toprak Analizini Sil'
            : 'İşlem Kaydını Sil'
        }
        message={
          pendingDeleteEntry
            ? `"${pendingDeleteEntry.title}" (${pendingDeleteEntry.fieldName}) kaydını silmek istediğinizden emin misiniz?`
            : ''
        }
        warningNote={
          pendingDeleteEntry?.entryType === 'soil_analysis'
            ? 'Bu laboratuvar analiz sonucu geçmişten kalıcı olarak kaldırılacaktır.'
            : pendingDeleteEntry?.entryType === 'planting'
              ? 'Bu ekim kaydına bağlı ekim dönemi (sezon) de kaldırılacak, tarlanın güncel ekili ürünü güncellenecek ve varsa ekim gideri silinecektir.'
              : pendingDeleteEntry?.entryType === 'harvest'
                ? 'Bu hasat kaydına bağlı otomatik gelir/gider kayıtları silinecek ve başka hasat yoksa sezon tekrar aktif ekim durumuna dönecektir.'
                : 'Bu işleme bağlı otomatik gelir/gider kaydı varsa o da silinecektir.'
        }
        onCancel={() => setPendingDeleteEntry(null)}
        onConfirm={() => {
          if (pendingDeleteEntry) {
            if (pendingDeleteEntry.entryType === 'soil_analysis') {
              onDeleteSoilAnalysis?.(pendingDeleteEntry.id);
            } else {
              onDeleteActivity(pendingDeleteEntry.id);
            }
          }
          setPendingDeleteEntry(null);
        }}
      />
    </div>
  );
}
