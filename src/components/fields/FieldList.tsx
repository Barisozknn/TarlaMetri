import { useEffect, useMemo, useState } from 'react';
import {
  Upload,
  PenTool,
  MapPin,
  Sprout,
  PauseCircle,
  Trash2,
  Map as MapIcon,
  Layers,
  Calendar,
  AlertTriangle,
  Handshake,
  Combine,
  RotateCcw,
} from 'lucide-react';
import {
  LAND_USE_LABELS,
  OWNERSHIP_LABELS,
  getFieldLandUse,
  isFallowCrop,
  isNonCropLandUse,
} from '../../constants/crops';
import type { CropSeason, Field, FieldActivity, OwnershipType } from '../../types';
import { getActivePhiWarning } from '../../utils/activityCalculations';
import {
  buildMergeCandidateMap,
  stripSplitSuffix,
} from '../../utils/geoCalculations';
import { formatLeaseSummary } from '../../utils/leaseCalculator';
import { ConfirmDeleteModal } from '../common/ConfirmDeleteModal';

interface FieldListProps {
  fields: Field[];
  seasons?: CropSeason[];
  activities?: FieldActivity[];
  searchQuery?: string;
  onOpenImport: () => void;
  onStartDrawOnMap: () => void;
  onViewOnMap: (field: Field) => void;
  onAddActivity?: (field: Field) => void;
  onStartNewSeason?: (field: Field) => void;
  onMergeFields?: (fieldA: Field, fieldB: Field) => void;
  onDeleteField: (fieldId: string) => void;
}

const FIELDS_PAGE_SIZE = 48;
const UNCROPPED_FILTER_VALUE = '__uncropped__';

export function FieldList({
  fields,
  seasons = [],
  activities = [],
  searchQuery = '',
  onOpenImport,
  onStartDrawOnMap,
  onViewOnMap,
  onAddActivity,
  onStartNewSeason,
  onMergeFields,
  onDeleteField,
}: FieldListProps) {
  const [ownershipFilter, setOwnershipFilter] = useState<
    'all' | OwnershipType | 'meadow_pasture'
  >('all');
  const [cropFilter, setCropFilter] = useState<string>('all');
  const [visibleCount, setVisibleCount] = useState(FIELDS_PAGE_SIZE);
  const [pendingDeleteField, setPendingDeleteField] = useState<Field | null>(null);
  const [pendingMergePair, setPendingMergePair] = useState<[Field, Field] | null>(null);

  useEffect(() => {
    setVisibleCount(FIELDS_PAGE_SIZE);
  }, [ownershipFilter, cropFilter, searchQuery]);

  // O(S) aktif sezon indeksi
  const activeSeasonByFieldId = useMemo(() => {
    const map = new Map<string, CropSeason>();
    for (const s of seasons) {
      if (s.status === 'active' && !map.has(s.fieldId)) {
        map.set(s.fieldId, s);
      }
    }
    return map;
  }, [seasons]);

  // O(A) tarla bazlı aktif PHI uyarı indeksi
  const phiWarningByFieldId = useMemo(() => {
    const actsByField = new Map<string, FieldActivity[]>();
    for (const act of activities) {
      const list = actsByField.get(act.fieldId) ?? [];
      list.push(act);
      actsByField.set(act.fieldId, list);
    }
    const map = new Map<string, ReturnType<typeof getActivePhiWarning>>();
    for (const [fid, list] of actsByField.entries()) {
      const warn = getActivePhiWarning(list);
      if (warn) map.set(fid, warn);
    }
    return map;
  }, [activities]);

  // O(F) bölünmüş kardeş parça eşleştirme haritası
  const mergeCandidateByFieldId = useMemo(
    () => (onMergeFields ? buildMergeCandidateMap(fields) : new Map<string, Field>()),
    [fields, onMergeFields],
  );

  const stats = useMemo(() => {
    const ownAndRented = fields.filter((f) => f.ownershipType !== 'neighbor');
    const neighbors = fields.filter((f) => f.ownershipType === 'neighbor');
    const totalDekar = ownAndRented.reduce(
      (acc, f) =>
        acc + (Number.isFinite(f.calculatedAreaDekar) ? f.calculatedAreaDekar : 0),
      0,
    );
    return {
      totalCount: fields.length,
      ownAndRentedCount: ownAndRented.length,
      neighborCount: neighbors.length,
      totalDekar: Math.round(totalDekar * 100) / 100,
    };
  }, [fields]);

  // Her tarla için etkin ekili ürün adı (çayır/mera hariç)
  const cropNameByFieldId = useMemo(() => {
    const map = new Map<string, string>();
    for (const field of fields) {
      if (isNonCropLandUse(getFieldLandUse(field))) continue;
      const crop =
        field.currentCrop?.trim() ||
        activeSeasonByFieldId.get(field.id)?.cropName?.trim() ||
        '';
      if (crop) map.set(field.id, crop);
    }
    return map;
  }, [fields, activeSeasonByFieldId]);

  // Mevcut tarlalardaki ürün seçenekleri (sayı ve dekar bilgisiyle)
  const cropFilterOptions = useMemo(() => {
    const counts = new Map<string, { count: number; areaDekar: number }>();
    let uncroppedCount = 0;

    for (const field of fields) {
      const area = Number.isFinite(field.calculatedAreaDekar)
        ? field.calculatedAreaDekar
        : 0;
      const crop = cropNameByFieldId.get(field.id);
      if (crop) {
        const prev = counts.get(crop) ?? { count: 0, areaDekar: 0 };
        prev.count += 1;
        prev.areaDekar += area;
        counts.set(crop, prev);
      } else if (!isNonCropLandUse(getFieldLandUse(field))) {
        uncroppedCount += 1;
      }
    }

    const crops = Array.from(counts.entries())
      .map(([name, info]) => ({
        name,
        count: info.count,
        areaDekar: Math.round(info.areaDekar * 100) / 100,
      }))
      .sort(
        (a, b) => b.count - a.count || a.name.localeCompare(b.name, 'tr-TR'),
      );

    return { crops, uncroppedCount };
  }, [fields, cropNameByFieldId]);

  useEffect(() => {
    if (cropFilter === 'all') return;
    if (cropFilter === UNCROPPED_FILTER_VALUE) {
      if (cropFilterOptions.uncroppedCount === 0) setCropFilter('all');
      return;
    }
    if (!cropFilterOptions.crops.some((c) => c.name === cropFilter)) {
      setCropFilter('all');
    }
  }, [cropFilter, cropFilterOptions]);

  const filteredFields = useMemo(() => {
    const q = searchQuery.trim().toLocaleLowerCase('tr-TR');
    return fields.filter((field) => {
      if (ownershipFilter === 'meadow_pasture') {
        if (!isNonCropLandUse(field.landUseType)) return false;
      } else if (ownershipFilter !== 'all' && field.ownershipType !== ownershipFilter) {
        return false;
      }
      if (cropFilter !== 'all') {
        const effectiveCrop = cropNameByFieldId.get(field.id) ?? '';
        if (cropFilter === UNCROPPED_FILTER_VALUE) {
          if (effectiveCrop || isNonCropLandUse(getFieldLandUse(field))) {
            return false;
          }
        } else if (effectiveCrop !== cropFilter) {
          return false;
        }
      }
      if (!q) return true;
      const landUseLabel = LAND_USE_LABELS[getFieldLandUse(field)].label;
      const effectiveCrop = cropNameByFieldId.get(field.id);
      const haystack = [
        field.customName,
        effectiveCrop,
        field.currentCrop,
        landUseLabel,
        field.tkgmInfo?.il,
        field.tkgmInfo?.ilce,
        field.tkgmInfo?.mahalle,
        field.tkgmInfo?.ada,
        field.tkgmInfo?.parsel,
        field.tkgmInfo?.mevkii,
        field.notes,
      ]
        .filter(Boolean)
        .join(' ')
        .toLocaleLowerCase('tr-TR');
      return haystack.includes(q);
    });
  }, [fields, ownershipFilter, cropFilter, searchQuery, cropNameByFieldId]);

  const hasActiveFilters = ownershipFilter !== 'all' || cropFilter !== 'all';

  const filteredDekarTotal = useMemo(() => {
    const total = filteredFields.reduce(
      (acc, f) =>
        acc + (Number.isFinite(f.calculatedAreaDekar) ? f.calculatedAreaDekar : 0),
      0,
    );
    return Math.round(total * 100) / 100;
  }, [filteredFields]);

  return (
    <div className="mx-auto max-w-6xl space-y-5">
      {/* Üst Özet ve Aksiyon Çubuğu */}
      <div className="flex flex-col gap-4 rounded-2xl border border-stone-200 bg-white p-4 shadow-xs sm:flex-row sm:items-center sm:justify-between sm:p-5">
        <div className="grid grid-cols-3 gap-3 sm:flex sm:items-center sm:gap-6">
          <div>
            <p className="text-[11px] font-semibold uppercase text-stone-500">
              İşlenen Alan
            </p>
            <p className="text-lg font-bold text-emerald-800 sm:text-xl">
              {stats.totalDekar.toLocaleString('tr-TR')}{' '}
              <span className="text-xs font-semibold text-stone-500">Dekar</span>
            </p>
          </div>
          <div className="border-l border-stone-200 pl-3 sm:pl-6">
            <p className="text-[11px] font-semibold uppercase text-stone-500">
              Tarlalarım
            </p>
            <p className="text-lg font-bold text-stone-900 sm:text-xl">
              {stats.ownAndRentedCount}
            </p>
          </div>
          <div className="border-l border-stone-200 pl-3 sm:pl-6">
            <p className="text-[11px] font-semibold uppercase text-stone-500">
              Komşu Ref.
            </p>
            <p className="text-lg font-bold text-stone-600 sm:text-xl">
              {stats.neighborCount}
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={onOpenImport}
            className="inline-flex flex-1 items-center justify-center gap-2 rounded-xl bg-emerald-700 px-4 py-2.5 text-xs font-semibold text-white shadow-xs transition hover:bg-emerald-800 sm:flex-none"
          >
            <Upload className="h-4 w-4 text-amber-300" />
            TKGM / Parsel Yükle
          </button>
          <button
            type="button"
            onClick={onStartDrawOnMap}
            className="inline-flex flex-1 items-center justify-center gap-2 rounded-xl border border-stone-300 bg-white px-4 py-2.5 text-xs font-semibold text-stone-800 transition hover:bg-stone-100 sm:flex-none"
          >
            <PenTool className="h-4 w-4 text-emerald-700" />
            Haritada Elle Çiz
          </button>
        </div>
      </div>

      {/* Sahiplik Tipi & Ürün Filtreleri */}
      <div className="flex flex-wrap items-center justify-between gap-2.5">
        <div className="flex flex-wrap items-center gap-2">
          {(
            [
              { id: 'all', label: `Tümü (${fields.length})` },
              { id: 'own', label: 'Kendi Tarlam' },
              { id: 'rented', label: 'Kiralık' },
              { id: 'meadow_pasture', label: 'Çayır / Mera' },
              { id: 'neighbor', label: 'Komşu / Referans' },
            ] as const
          ).map((pill) => (
            <button
              key={pill.id}
              type="button"
              onClick={() => setOwnershipFilter(pill.id)}
              className={[
                'rounded-full px-3.5 py-1.5 text-xs font-semibold transition',
                ownershipFilter === pill.id
                  ? 'bg-emerald-800 text-white shadow-xs'
                  : 'border border-stone-200 bg-white text-stone-600 hover:bg-stone-100',
              ].join(' ')}
            >
              {pill.label}
            </button>
          ))}
        </div>

        {/* Ürüne Göre Filtreleme */}
        <div className="flex flex-wrap items-center gap-2">
          <div className="relative inline-flex items-center">
            <Sprout
              className="pointer-events-none absolute left-3 h-3.5 w-3.5 text-emerald-700"
              aria-hidden="true"
            />
            <select
              aria-label="Ürüne göre filtrele"
              data-testid="field-crop-filter"
              value={cropFilter}
              onChange={(e) => setCropFilter(e.target.value)}
              className={[
                'h-8 rounded-full border pl-8 pr-7 text-xs font-semibold transition focus:border-emerald-600 focus:outline-none',
                cropFilter !== 'all'
                  ? 'border-emerald-400 bg-emerald-50 text-emerald-950'
                  : 'border-stone-200 bg-white text-stone-700 hover:bg-stone-50',
              ].join(' ')}
            >
              <option value="all">Tüm Ürünler</option>
              {cropFilterOptions.crops.map((crop) => (
                <option key={crop.name} value={crop.name}>
                  {crop.name} ({crop.count} •{' '}
                  {crop.areaDekar.toLocaleString('tr-TR')} da)
                </option>
              ))}
              {cropFilterOptions.uncroppedCount > 0 && (
                <option value={UNCROPPED_FILTER_VALUE}>
                  Ekim Girilmedi ({cropFilterOptions.uncroppedCount})
                </option>
              )}
            </select>
          </div>

          {hasActiveFilters && (
            <div className="flex items-center gap-1.5">
              <span
                data-testid="fields-filtered-summary"
                className="rounded-full bg-emerald-50 px-2.5 py-1 text-[11px] font-bold text-emerald-900"
              >
                {filteredFields.length} tarla •{' '}
                {filteredDekarTotal.toLocaleString('tr-TR')} da
              </span>
              <button
                type="button"
                onClick={() => {
                  setOwnershipFilter('all');
                  setCropFilter('all');
                }}
                className="inline-flex items-center gap-1 rounded-full border border-stone-200 bg-white px-2.5 py-1 text-[11px] font-semibold text-stone-600 transition hover:bg-stone-100"
              >
                <RotateCcw className="h-3 w-3" />
                Sıfırla
              </button>
            </div>
          )}
        </div>
      </div>

      {/* Tarla Kartları veya Boş Durum */}
      {filteredFields.length === 0 ? (
        <div className="flex flex-col items-center justify-center rounded-3xl border border-dashed border-stone-300 bg-white px-6 py-12 text-center">
          <div className="flex h-14 w-14 items-center justify-center rounded-2xl bg-emerald-50 text-emerald-700">
            <Layers className="h-7 w-7" />
          </div>
          <h2 className="mt-4 text-base font-bold text-stone-900">
            {fields.length === 0
              ? 'Henüz kayıtlı tarlanız yok'
              : 'Filtreye uygun tarla bulunamadı'}
          </h2>
          <p className="mt-1 max-w-md text-xs leading-relaxed text-stone-500">
            {fields.length === 0
              ? "TKGM Parsel Sorgu'dan indirdiğiniz GeoJSON veya KML dosyasını yükleyerek ya da haritada elle çizerek ilk tarlanızı saniyeler içinde ekleyin."
              : 'Arama kelimesini, sahiplik veya ürün filtresini değiştirerek tekrar deneyebilirsiniz.'}
          </p>
          {fields.length === 0 && (
            <div className="mt-5 flex flex-wrap justify-center gap-2.5">
              <button
                type="button"
                onClick={onOpenImport}
                className="inline-flex items-center gap-2 rounded-xl bg-emerald-700 px-4 py-2.5 text-xs font-semibold text-white hover:bg-emerald-800"
              >
                <Upload className="h-4 w-4 text-amber-300" />
                İlk Tarlamı Yükle
              </button>
              <button
                type="button"
                onClick={onStartDrawOnMap}
                className="inline-flex items-center gap-2 rounded-xl border border-stone-300 bg-white px-4 py-2.5 text-xs font-semibold text-stone-700 hover:bg-stone-100"
              >
                <PenTool className="h-4 w-4 text-emerald-700" />
                Haritada Çiz
              </button>
            </div>
          )}
        </div>
      ) : (
        <>
          <div className="grid grid-cols-1 gap-4 md:grid-cols-2 lg:grid-cols-3">
            {filteredFields.slice(0, visibleCount).map((field) => {
              const ownerMeta = OWNERSHIP_LABELS[field.ownershipType] ?? OWNERSHIP_LABELS.own;
              const safeAreaDekar = Number.isFinite(field.calculatedAreaDekar)
                ? field.calculatedAreaDekar
                : 0;
              const landUse = getFieldLandUse(field);
              const nonCropLand = isNonCropLandUse(landUse);
              const tkgm = field.tkgmInfo;
              const loc = [tkgm?.il, tkgm?.ilce, tkgm?.mahalle].filter(Boolean).join(' / ');
              const activeSeason = activeSeasonByFieldId.get(field.id);
              const phiWarning = phiWarningByFieldId.get(field.id) ?? null;
              const leaseSummary = formatLeaseSummary(field);
              const mergeCandidate = mergeCandidateByFieldId.get(field.id) ?? null;
              const canAddActivity =
                Boolean(onAddActivity) && field.ownershipType !== 'neighbor';

            return (
              <article
                key={field.id}
                data-testid="field-list-card"
                onClick={canAddActivity ? () => onAddActivity?.(field) : undefined}
                onKeyDown={
                  canAddActivity
                    ? (e) => {
                        if (
                          (e.key === 'Enter' || e.key === ' ') &&
                          e.target === e.currentTarget
                        ) {
                          e.preventDefault();
                          onAddActivity?.(field);
                        }
                      }
                    : undefined
                }
                tabIndex={canAddActivity ? 0 : undefined}
                title={
                  canAddActivity
                    ? `${field.customName} için yeni tarımsal işlem kaydet`
                    : undefined
                }
                className={[
                  'flex flex-col overflow-hidden rounded-2xl border border-stone-200 bg-white shadow-xs transition hover:border-emerald-300 hover:shadow-md',
                  canAddActivity
                    ? 'cursor-pointer focus:outline-none focus:ring-2 focus:ring-emerald-600/30'
                    : '',
                ].join(' ')}
              >
                <div
                  className="h-1.5 w-full"
                  style={{ backgroundColor: field.color }}
                  aria-hidden="true"
                />
                <div className="flex flex-1 flex-col p-4">
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <span
                          className={[
                            'rounded-full border px-2 py-0.5 text-[10px] font-semibold',
                            ownerMeta.badgeClass,
                          ].join(' ')}
                        >
                          {ownerMeta.shortLabel}
                        </span>
                        {nonCropLand ? (
                          <span
                            className={[
                              'inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-[10px] font-semibold',
                              LAND_USE_LABELS[landUse].badgeClass,
                            ].join(' ')}
                          >
                            <Sprout className="h-3 w-3" />
                            {LAND_USE_LABELS[landUse].label}
                          </span>
                        ) : (
                          field.currentCrop &&
                          (isFallowCrop(field.currentCrop) ? (
                            <span className="inline-flex items-center gap-1 rounded-full border border-stone-300 bg-stone-200/80 px-2 py-0.5 text-[10px] font-semibold text-stone-800">
                              <PauseCircle
                                className="h-3 w-3 text-stone-600"
                                data-testid="fallow-crop-icon"
                                aria-hidden="true"
                              />
                              {field.currentCrop}
                            </span>
                          ) : (
                            <span className="inline-flex items-center gap-1 rounded-full bg-amber-100 px-2 py-0.5 text-[10px] font-semibold text-amber-900">
                              <Sprout className="h-3 w-3" aria-hidden="true" />
                              {field.currentCrop}
                            </span>
                          ))
                        )}
                      </div>
                      <h3 className="mt-1.5 truncate text-sm font-bold text-stone-900">
                        {field.customName}
                      </h3>
                    </div>

                    <div className="shrink-0 rounded-xl bg-emerald-50 px-2.5 py-1 text-right">
                      <span className="block text-sm font-bold text-emerald-900">
                        {safeAreaDekar.toLocaleString('tr-TR')}
                      </span>
                      <span className="block text-[10px] font-semibold text-emerald-700">
                        Dekar
                      </span>
                    </div>
                  </div>

                  <div className="mt-3 space-y-1 text-xs text-stone-600">
                    {tkgm?.ada && tkgm?.parsel && (
                      <p className="font-medium text-stone-700">
                        Ada {tkgm.ada} / Parsel {tkgm.parsel}
                      </p>
                    )}
                    {loc && (
                      <p className="flex items-center gap-1 truncate text-stone-500">
                        <MapPin className="h-3.5 w-3.5 shrink-0 text-emerald-700" />
                        <span className="truncate">{loc}</span>
                      </p>
                    )}
                    {leaseSummary && (
                      <p className="inline-flex items-center gap-1 rounded-lg bg-sky-50 px-2 py-0.5 text-[11px] font-semibold text-sky-900 ring-1 ring-sky-200/80">
                        <Handshake className="h-3 w-3 shrink-0 text-sky-700" />
                        <span>{leaseSummary}</span>
                      </p>
                    )}
                    {field.notes && (
                      <p className="line-clamp-2 text-[11px] text-stone-500">
                        {field.notes}
                      </p>
                    )}
                    {activeSeason && (
                      <p className="flex items-center gap-1 pt-0.5 text-[11px] font-medium text-emerald-800">
                        <Calendar className="h-3 w-3 shrink-0" />
                        <span>
                          {activeSeason.seasonLabel} • Ekim:{' '}
                          {new Date(activeSeason.plantingDate).toLocaleDateString('tr-TR')}
                        </span>
                      </p>
                    )}
                    {phiWarning && (
                      <p className="mt-1 inline-flex items-center gap-1 rounded-lg bg-amber-100 px-2 py-0.5 text-[11px] font-semibold text-amber-950">
                        <AlertTriangle className="h-3 w-3 shrink-0 text-amber-700" />
                        <span>
                          Hasat bekleme: {phiWarning.remainingDays} gün kaldı
                        </span>
                      </p>
                    )}
                  </div>

                  <div className="mt-4 flex items-center gap-2 border-t border-stone-100 pt-3">
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        onViewOnMap(field);
                      }}
                      className="inline-flex flex-1 items-center justify-center gap-1.5 rounded-xl bg-emerald-50 px-3 py-2 text-xs font-semibold text-emerald-800 transition hover:bg-emerald-100"
                    >
                      <MapIcon className="h-3.5 w-3.5" />
                      Haritada Gör
                    </button>
                    {onStartNewSeason &&
                      field.ownershipType !== 'neighbor' &&
                      !nonCropLand && (
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          onStartNewSeason(field);
                        }}
                        className="inline-flex items-center justify-center gap-1 rounded-xl border border-amber-300 bg-amber-50 px-2.5 py-2 text-xs font-semibold text-amber-900 transition hover:bg-amber-100"
                      >
                        <Sprout className="h-3.5 w-3.5" />
                        Ekim
                      </button>
                    )}
                    {mergeCandidate && onMergeFields && (
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          setPendingMergePair([field, mergeCandidate]);
                        }}
                        title={`${mergeCandidate.customName} ile tekrar birleştir`}
                        className="inline-flex items-center justify-center gap-1 rounded-xl border border-emerald-300 bg-emerald-50 px-2.5 py-2 text-xs font-semibold text-emerald-900 transition hover:bg-emerald-100"
                      >
                        <Combine className="h-3.5 w-3.5 text-emerald-700" />
                        Birleştir
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        setPendingDeleteField(field);
                      }}
                      aria-label={`${field.customName} tarlasını sil`}
                      className="rounded-xl border border-stone-200 p-2 text-stone-400 transition hover:border-red-200 hover:bg-red-50 hover:text-red-600"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  </div>
                </div>
              </article>
            );
          })}
          </div>

          {filteredFields.length > visibleCount && (
            <div className="flex flex-wrap items-center justify-center gap-2 pt-2">
              <button
                type="button"
                data-testid="fields-load-more-btn"
                onClick={() => setVisibleCount((c) => c + FIELDS_PAGE_SIZE)}
                className="rounded-xl border border-emerald-300 bg-emerald-50 px-4 py-2 text-xs font-bold text-emerald-900 transition hover:bg-emerald-100"
              >
                Daha Fazla Tarla Göster ({filteredFields.length - visibleCount} kaldı)
              </button>
              <button
                type="button"
                onClick={() => setVisibleCount(filteredFields.length)}
                className="rounded-xl border border-stone-200 bg-white px-3.5 py-2 text-xs font-semibold text-stone-600 transition hover:bg-stone-100"
              >
                Tümünü Göster ({filteredFields.length})
              </button>
            </div>
          )}
        </>
      )}

      <ConfirmDeleteModal
        open={Boolean(pendingDeleteField)}
        title="Tarlayı Sil"
        message={
          pendingDeleteField
            ? `"${pendingDeleteField.customName}" tarlasını silmek istediğinizden emin misiniz?`
            : ''
        }
        warningNote="Bu tarlaya ait ekim sezonları, işlem geçmişi, toprak analizleri ve finans kayıtları da kalıcı olarak silinecektir."
        onCancel={() => setPendingDeleteField(null)}
        onConfirm={() => {
          if (pendingDeleteField) {
            onDeleteField(pendingDeleteField.id);
          }
          setPendingDeleteField(null);
        }}
      />

      <ConfirmDeleteModal
        open={Boolean(pendingMergePair)}
        variant="primary"
        title="Bölünmüş Tarlayı Birleştir"
        confirmLabel="Evet, Birleştir"
        message={
          pendingMergePair
            ? `"${pendingMergePair[0].customName}" ve "${pendingMergePair[1].customName}" parçaları tekrar "${pendingMergePair[0].splitMeta?.originalName || stripSplitSuffix(pendingMergePair[0].customName) || pendingMergePair[0].customName}" olarak birleştirilecek.`
            : ''
        }
        warningNote="Her iki parçaya ait sezon, işlem, toprak analizi ve gelir-gider kayıtları veri kaybı olmadan birleştirilen tarlaya aktarılacaktır."
        onCancel={() => setPendingMergePair(null)}
        onConfirm={() => {
          if (pendingMergePair && onMergeFields) {
            onMergeFields(pendingMergePair[0], pendingMergePair[1]);
          }
          setPendingMergePair(null);
        }}
      />
    </div>
  );
}
