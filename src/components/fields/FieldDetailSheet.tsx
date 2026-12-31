import { useEffect, useState } from 'react';
import {
  X,
  Pencil,
  Trash2,
  Scissors,
  Combine,
  Crosshair,
  Sprout,
  PauseCircle,
  Save,
  MapPin,
  FileText,
  Calendar,
  History,
  Plus,
  AlertTriangle,
  ClipboardPlus,
  Handshake,
  Camera,
} from 'lucide-react';
import {
  CROP_OPTIONS,
  LAND_USE_LABELS,
  OWNERSHIP_LABELS,
  getCropColor,
  getFieldLandUse,
  isFallowCrop,
  isNonCropLandUse,
} from '../../constants/crops';
import type {
  CropSeason,
  Field,
  FieldActivity,
  FieldLeaseInfo,
  LandUseType,
  OwnershipType,
} from '../../types';
import { getActivePhiWarning } from '../../utils/activityCalculations';
import { stripSplitSuffix } from '../../utils/geoCalculations';
import { formatLeaseSummary } from '../../utils/leaseCalculator';
import { calculateNpkBudget } from '../../utils/npkCalculator';
import { CLOUD_SCHEMA_LIMITS } from '../../utils/cloudSchemaLimits';
import { ConfirmDeleteModal } from '../common/ConfirmDeleteModal';
import { FieldNdviCard } from './FieldNdviCard';
import { LeaseConfigFields } from './LeaseConfigFields';

interface FieldDetailSheetProps {
  field: Field | null;
  seasons?: CropSeason[];
  activities?: FieldActivity[];
  onClose: () => void;
  onUpdateField: (updated: Field) => void;
  onDeleteField: (fieldId: string) => void;
  onFocusField: (field: Field) => void;
  onStartSplitField: (field: Field) => void;
  mergeCandidate?: Field | null;
  onMergeFields?: (fieldA: Field, fieldB: Field) => void;
  onStartNewSeason?: (field: Field) => void;
  onDeleteSeason?: (seasonId: string) => void;
  onAddActivity?: (field: Field) => void;
  onOpenPhotos?: (field: Field) => void;
  onShowNdviOnMap?: (field: Field, sceneId: string) => void;
  onOpenSatellite?: (field: Field) => void;
}

export function FieldDetailSheet({
  field,
  seasons = [],
  activities = [],
  onClose,
  onUpdateField,
  onDeleteField,
  onFocusField,
  onStartSplitField,
  mergeCandidate = null,
  onMergeFields,
  onStartNewSeason,
  onDeleteSeason,
  onAddActivity,
  onOpenPhotos,
  onShowNdviOnMap,
  onOpenSatellite,
}: FieldDetailSheetProps) {
  const [editing, setEditing] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [confirmMerge, setConfirmMerge] = useState(false);
  const [pendingDeleteSeason, setPendingDeleteSeason] = useState<CropSeason | null>(null);
  const [customName, setCustomName] = useState('');
  const [ownershipType, setOwnershipType] = useState<OwnershipType>('own');
  const [landUseType, setLandUseType] = useState<LandUseType>('cropland');
  const [leaseInfo, setLeaseInfo] = useState<FieldLeaseInfo | undefined>(undefined);
  const [currentCrop, setCurrentCrop] = useState('');
  const [color, setColor] = useState('#f59e0b');
  const [notes, setNotes] = useState('');

  useEffect(() => {
    if (!field) return;
    setEditing(false);
    setConfirmDelete(false);
    setConfirmMerge(false);
    setPendingDeleteSeason(null);
    setCustomName(field.customName);
    setOwnershipType(field.ownershipType);
    setLandUseType(getFieldLandUse(field));
    setLeaseInfo(field.leaseInfo);
    setCurrentCrop(field.currentCrop ?? '');
    setColor(field.color);
    setNotes(field.notes ?? '');
  }, [field]);

  if (!field) return null;

  const ownershipMeta = OWNERSHIP_LABELS[field.ownershipType];
  const currentLandUse = getFieldLandUse(field);
  const nonCropLand = isNonCropLandUse(currentLandUse);
  const leaseSummary = formatLeaseSummary(field);
  const tkgm = field.tkgmInfo;
  const locationParts = [tkgm?.il, tkgm?.ilce, tkgm?.mahalle].filter(Boolean);
  const fieldSeasons = [...seasons].sort((a, b) =>
    b.plantingDate.localeCompare(a.plantingDate),
  );
  const activeSeason = fieldSeasons.find((s) => s.status === 'active') ?? null;
  const pastSeasons = fieldSeasons.filter((s) => s.status !== 'active');
  const phiWarning = getActivePhiWarning(activities);
  const photoCount = activities.reduce(
    (sum, a) => sum + (a.photos?.length ?? 0),
    0,
  );
  const activeSeasonFertilizers = activeSeason
    ? activities.filter(
        (a) => a.activityType === 'fertilizer' && a.seasonId === activeSeason.id,
      )
    : [];
  const npkActivitiesScope =
    activeSeasonFertilizers.length > 0
      ? activeSeasonFertilizers
      : activities.filter((a) => a.activityType === 'fertilizer');
  const npkScopeLabel =
    activeSeason && activeSeasonFertilizers.length > 0
      ? activeSeason.seasonLabel
      : 'Tüm Kayıtlar';
  const npkBudget = calculateNpkBudget(
    npkActivitiesScope,
    field.calculatedAreaDekar,
  );

  const handleSave = () => {
    const cleanedLease: FieldLeaseInfo | undefined =
      ownershipType === 'rented' && leaseInfo
        ? {
            ...leaseInfo,
            landlordName: leaseInfo.landlordName?.trim() || undefined,
          }
        : undefined;

    onUpdateField({
      ...field,
      customName: customName.trim() || field.customName,
      ownershipType,
      landUseType,
      leaseInfo: cleanedLease,
      currentCrop: isNonCropLandUse(landUseType)
        ? undefined
        : currentCrop || undefined,
      color,
      notes: notes.trim() || undefined,
      updatedAt: new Date().toISOString(),
    });
    setEditing(false);
  };

  return (
    <section
      data-testid="field-detail-sheet"
      aria-label="Seçili tarla detayları"
      className="pointer-events-auto absolute inset-x-2 bottom-2 z-30 max-h-[65dvh] overflow-y-auto rounded-2xl border border-stone-200 bg-white/98 p-4 shadow-2xl backdrop-blur sm:inset-x-auto sm:bottom-4 sm:left-4 sm:w-96"
    >
      {/* Üst Başlık */}
      <div className="flex items-start justify-between gap-2">
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-1.5">
            <span
              className="h-3 w-3 shrink-0 rounded-full ring-2 ring-stone-200"
              style={{ backgroundColor: field.color }}
              aria-hidden="true"
            />
            <span
              className={[
                'rounded-full border px-2 py-0.5 text-[10px] font-semibold',
                ownershipMeta.badgeClass,
              ].join(' ')}
            >
              {ownershipMeta.label}
            </span>
            {nonCropLand ? (
              <span
                className={[
                  'inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-[10px] font-semibold',
                  LAND_USE_LABELS[currentLandUse].badgeClass,
                ].join(' ')}
              >
                <Sprout className="h-3 w-3" />
                {LAND_USE_LABELS[currentLandUse].label}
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
          <h3 className="mt-1.5 truncate text-base font-bold text-stone-900">
            {field.customName}
          </h3>
        </div>

        <button
          type="button"
          onClick={onClose}
          aria-label="Tarla detayını kapat"
          className="rounded-lg p-1.5 text-stone-400 transition hover:bg-stone-100 hover:text-stone-700"
        >
          <X className="h-4 w-4" />
        </button>
      </div>

      {!editing ? (
        <>
          {/* Alan ve Künye Bilgileri */}
          <div className="mt-3 grid grid-cols-2 gap-2">
            <div className="rounded-xl bg-emerald-50 p-2.5">
              <p className="text-[10px] font-semibold uppercase text-emerald-700">
                Hesaplanan Alan
              </p>
              <p className="mt-0.5 text-sm font-bold text-emerald-950">
                {field.calculatedAreaDekar.toLocaleString('tr-TR')} Dekar
              </p>
              <p className="text-[11px] text-emerald-700/80">
                {Math.round(field.calculatedAreaDekar * 1000).toLocaleString('tr-TR')} m²
              </p>
            </div>

            <div className="rounded-xl bg-stone-100 p-2.5">
              <p className="text-[10px] font-semibold uppercase text-stone-500">
                Ada / Parsel
              </p>
              <p className="mt-0.5 text-sm font-bold text-stone-900">
                {tkgm?.ada || tkgm?.parsel
                  ? `${tkgm.ada ?? '-'} / ${tkgm.parsel ?? '-'}`
                  : 'Elle Çizim'}
              </p>
              {tkgm?.tapuAlanM2 && (
                <p className="text-[11px] text-stone-500">
                  Tapu: {tkgm.tapuAlanM2.toLocaleString('tr-TR')} m²
                </p>
              )}
            </div>
          </div>

          {(locationParts.length > 0 || tkgm?.mevkii || tkgm?.nitelik) && (
            <div className="mt-2.5 flex items-start gap-2 rounded-xl border border-stone-200/80 bg-stone-50 px-3 py-2 text-xs text-stone-700">
              <MapPin className="mt-0.5 h-3.5 w-3.5 shrink-0 text-emerald-700" />
              <div className="min-w-0">
                {locationParts.length > 0 && (
                  <p className="font-medium">{locationParts.join(' / ')}</p>
                )}
                {(tkgm?.mevkii || tkgm?.nitelik) && (
                  <p className="text-[11px] text-stone-500">
                    {[tkgm?.mevkii, tkgm?.nitelik].filter(Boolean).join(' • ')}
                  </p>
                )}
              </div>
            </div>
          )}

          {phiWarning && (
            <div
              data-testid="field-detail-phi-warning"
              className="mt-2.5 flex items-start gap-2 rounded-xl border border-amber-300 bg-amber-50 px-3 py-2 text-xs text-amber-950"
            >
              <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-amber-600" />
              <div>
                <p className="font-bold">
                  Hasada uygunluk için {phiWarning.remainingDays} gün kaldı
                </p>
                <p className="text-[11px] text-amber-800">
                  {phiWarning.productName} (PHI {phiWarning.phiDays} gün) • En erken:{' '}
                  {new Date(phiWarning.safeHarvestDate).toLocaleDateString('tr-TR')}
                </p>
              </div>
            </div>
          )}

          {leaseSummary && (
            <div className="mt-2.5 flex items-center gap-2 rounded-xl border border-sky-200 bg-sky-50 px-3 py-2 text-xs font-semibold text-sky-900">
              <Handshake className="h-3.5 w-3.5 shrink-0 text-sky-700" />
              <span>{leaseSummary}</span>
            </div>
          )}

          {field.ownershipType !== 'neighbor' && npkBudget.applicationCount > 0 && (
            <div
              data-testid="field-detail-npk-budget"
              className="mt-2.5 rounded-xl border border-emerald-200/90 bg-emerald-50/50 p-2.5"
            >
              <div className="flex items-center justify-between gap-2">
                <span className="text-[10px] font-bold uppercase tracking-wide text-emerald-800">
                  Saf NPK Gübre Bütçesi
                </span>
                <span className="text-[10px] font-medium text-emerald-700">
                  {npkScopeLabel}
                </span>
              </div>
              <div className="mt-2 grid grid-cols-3 gap-1.5 text-center">
                <div className="rounded-lg bg-white px-2 py-1.5 ring-1 ring-emerald-200/80">
                  <p className="text-[10px] font-semibold text-stone-500">Saf N</p>
                  <p className="text-xs font-extrabold text-emerald-800">
                    {npkBudget.nitrogenPerDekarKg.toLocaleString('tr-TR')}{' '}
                    <span className="text-[10px] font-semibold">kg/da</span>
                  </p>
                  <p className="text-[10px] text-stone-400">
                    {npkBudget.totalNitrogenKg.toLocaleString('tr-TR')} kg
                  </p>
                </div>
                <div className="rounded-lg bg-white px-2 py-1.5 ring-1 ring-amber-200/80">
                  <p className="text-[10px] font-semibold text-stone-500">Saf P₂O₅</p>
                  <p className="text-xs font-extrabold text-amber-800">
                    {npkBudget.phosphorusPerDekarKg.toLocaleString('tr-TR')}{' '}
                    <span className="text-[10px] font-semibold">kg/da</span>
                  </p>
                  <p className="text-[10px] text-stone-400">
                    {npkBudget.totalPhosphorusKg.toLocaleString('tr-TR')} kg
                  </p>
                </div>
                <div className="rounded-lg bg-white px-2 py-1.5 ring-1 ring-violet-200/80">
                  <p className="text-[10px] font-semibold text-stone-500">Saf K₂O</p>
                  <p className="text-xs font-extrabold text-violet-800">
                    {npkBudget.potassiumPerDekarKg.toLocaleString('tr-TR')}{' '}
                    <span className="text-[10px] font-semibold">kg/da</span>
                  </p>
                  <p className="text-[10px] text-stone-400">
                    {npkBudget.totalPotassiumKg.toLocaleString('tr-TR')} kg
                  </p>
                </div>
              </div>
            </div>
          )}

          {field.notes && (
            <div className="mt-2.5 flex items-start gap-2 rounded-xl border border-stone-200/80 bg-amber-50/50 px-3 py-2 text-xs text-stone-700">
              <FileText className="mt-0.5 h-3.5 w-3.5 shrink-0 text-amber-700" />
              <p>{field.notes}</p>
            </div>
          )}

          {/* Aktif Ekim Dönemi veya Çayır/Mera Bilgisi */}
          {field.ownershipType !== 'neighbor' && nonCropLand && (
            <div className="mt-2.5 rounded-xl border border-emerald-200 bg-emerald-50/70 p-3 text-xs text-emerald-950">
              <p className="flex items-center gap-1.5 text-[11px] font-bold uppercase text-emerald-800">
                <Sprout className="h-3.5 w-3.5 text-emerald-700" />
                {LAND_USE_LABELS[currentLandUse].label} Alanı
              </p>
              <p className="mt-1 text-[11px] leading-relaxed text-emerald-900/85">
                Bu parsel ürün ekimi yerine{' '}
                <strong>{LAND_USE_LABELS[currentLandUse].label.toLocaleLowerCase('tr-TR')}</strong>{' '}
                olarak işaretli. Gübreleme, bakım, biçim/hasat, gözlem ve fotoğraf kayıtları
                ekleyebilirsiniz.
              </p>
            </div>
          )}

          {field.ownershipType !== 'neighbor' && !nonCropLand && (
            <div className="mt-2.5 rounded-xl border border-stone-200 bg-stone-50/80 p-3">
              <div className="flex items-center justify-between gap-2">
                <span className="flex items-center gap-1.5 text-[11px] font-bold uppercase text-stone-600">
                  <Sprout className="h-3.5 w-3.5 text-emerald-700" />
                  Ekim Dönemi
                </span>
                {onStartNewSeason && (
                  <button
                    type="button"
                    onClick={() => onStartNewSeason(field)}
                    className="inline-flex items-center gap-1 rounded-lg bg-emerald-700 px-2.5 py-1 text-[11px] font-semibold text-white transition hover:bg-emerald-800"
                  >
                    <Plus className="h-3 w-3" />
                    Yeni Ekim
                  </button>
                )}
              </div>

              {activeSeason ? (
                <div className="mt-2 text-xs text-stone-700">
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-bold text-stone-900">
                      {activeSeason.cropName}
                      {activeSeason.variety ? ` (${activeSeason.variety})` : ''}
                    </span>
                    <span className="rounded-md bg-emerald-100 px-1.5 py-0.5 text-[10px] font-semibold text-emerald-800">
                      {activeSeason.seasonLabel}
                    </span>
                  </div>
                  <p className="mt-1 flex items-center gap-1.5 text-[11px] text-stone-500">
                    <Calendar className="h-3 w-3" />
                    Ekim: {new Date(activeSeason.plantingDate).toLocaleDateString('tr-TR')}
                    {activeSeason.seedAmountKgPerDekar
                      ? ` • ${activeSeason.seedAmountKgPerDekar} kg/da tohum`
                      : ''}
                  </p>
                </div>
              ) : (
                <p className="mt-1.5 text-[11px] text-stone-500">
                  Henüz aktif ekim dönemi girilmemiş.
                </p>
              )}

              {pastSeasons.length > 0 && (
                <div className="mt-2 border-t border-stone-200/80 pt-2">
                  <p className="flex items-center gap-1 text-[10px] font-semibold uppercase text-stone-500">
                    <History className="h-3 w-3" />
                    Önceki Sezonlar ({pastSeasons.length})
                  </p>
                  <div className="mt-1 flex flex-wrap gap-1">
                    {pastSeasons.slice(0, 6).map((ps) => (
                      <span
                        key={ps.id}
                        className="inline-flex items-center gap-1 rounded-md bg-white px-2 py-0.5 text-[10px] font-medium text-stone-600 ring-1 ring-stone-200"
                      >
                        <span>
                          {ps.seasonLabel.replace(' Sezonu', '')}: {ps.cropName}
                        </span>
                        {onDeleteSeason && (
                          <button
                            type="button"
                            onClick={() => setPendingDeleteSeason(ps)}
                            aria-label={`${ps.seasonLabel} ${ps.cropName} sezonunu sil`}
                            title="Sezonu sil"
                            className="rounded text-stone-400 hover:text-red-600"
                          >
                            <X className="h-2.5 w-2.5" />
                          </button>
                        )}
                      </span>
                    ))}
                  </div>
                </div>
              )}
            </div>
          )}

          {/* Uydu Bitki Sağlığı (NDVI) Kartı */}
          {field.ownershipType !== 'neighbor' && (
            <FieldNdviCard
              field={field}
              seasons={fieldSeasons}
              onShowOnMap={
                onShowNdviOnMap
                  ? (sceneId) => onShowNdviOnMap(field, sceneId)
                  : undefined
              }
              onOpenSatelliteTab={
                onOpenSatellite ? () => onOpenSatellite(field) : undefined
              }
            />
          )}

          {/* Hızlı Aksiyon Butonları */}
          <div className="mt-3.5 flex flex-wrap items-center gap-1.5">
            <button
              type="button"
              onClick={() => onFocusField(field)}
              className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-700 px-3 py-2 text-xs font-semibold text-white transition hover:bg-emerald-800"
            >
              <Crosshair className="h-3.5 w-3.5" />
              Odaklan
            </button>
            {onAddActivity && field.ownershipType !== 'neighbor' && (
              <button
                type="button"
                onClick={() => onAddActivity(field)}
                className="inline-flex items-center gap-1.5 rounded-xl bg-amber-500 px-3 py-2 text-xs font-bold text-emerald-950 transition hover:bg-amber-400"
              >
                <ClipboardPlus className="h-3.5 w-3.5" />
                İşlem Ekle
              </button>
            )}
            {onOpenPhotos && field.ownershipType !== 'neighbor' && (
              <button
                type="button"
                onClick={() => onOpenPhotos(field)}
                className="inline-flex items-center gap-1.5 rounded-xl border border-teal-200 bg-teal-50 px-3 py-2 text-xs font-semibold text-teal-900 transition hover:bg-teal-100"
              >
                <Camera className="h-3.5 w-3.5 text-teal-700" />
                Fotoğraflar{photoCount > 0 ? ` (${photoCount})` : ''}
              </button>
            )}
            <button
              type="button"
              onClick={() => setEditing(true)}
              className="inline-flex items-center gap-1.5 rounded-xl border border-stone-200 bg-white px-3 py-2 text-xs font-semibold text-stone-700 transition hover:bg-stone-100"
            >
              <Pencil className="h-3.5 w-3.5" />
              Düzenle
            </button>
            <button
              type="button"
              onClick={() => onStartSplitField(field)}
              className="inline-flex items-center gap-1.5 rounded-xl border border-stone-200 bg-white px-3 py-2 text-xs font-semibold text-stone-700 transition hover:bg-amber-50 hover:text-amber-900"
            >
              <Scissors className="h-3.5 w-3.5" />
              2'ye Böl
            </button>
            {mergeCandidate && onMergeFields && (
              <button
                type="button"
                data-testid="merge-split-field-btn"
                onClick={() => setConfirmMerge(true)}
                className="inline-flex items-center gap-1.5 rounded-xl border border-emerald-300 bg-emerald-50 px-3 py-2 text-xs font-semibold text-emerald-900 transition hover:bg-emerald-100"
              >
                <Combine className="h-3.5 w-3.5 text-emerald-700" />
                Birleştir
              </button>
            )}
            <button
              type="button"
              onClick={() => setConfirmDelete(true)}
              aria-label="Tarlayı sil"
              className="ml-auto inline-flex items-center gap-1 rounded-xl border border-red-200 bg-red-50 px-2.5 py-2 text-xs font-semibold text-red-700 transition hover:bg-red-100"
            >
              <Trash2 className="h-3.5 w-3.5" />
            </button>
          </div>
        </>
      ) : (
        /* Düzenleme Formu */
        <div className="mt-3 space-y-2.5">
          <div>
            <label className="block text-[11px] font-semibold text-stone-700">
              Tarla Adı
            </label>
            <input
              type="text"
              maxLength={CLOUD_SCHEMA_LIMITS.FIELD_NAME_MAX}
              value={customName}
              onChange={(e) => setCustomName(e.target.value)}
              className="mt-1 h-9 w-full rounded-xl border border-stone-300 px-3 text-sm focus:border-emerald-600 focus:outline-none"
            />
          </div>

          <div>
            <span className="block text-[11px] font-semibold text-stone-700">
              Arazi Kullanımı
            </span>
            <div
              role="group"
              aria-label="Arazi kullanımı"
              className="mt-1 grid grid-cols-3 gap-1 rounded-xl border border-stone-200 bg-stone-50 p-1"
            >
              {(['cropland', 'meadow', 'pasture'] as const).map((useType) => {
                const active = landUseType === useType;
                return (
                  <button
                    key={useType}
                    type="button"
                    aria-pressed={active}
                    onClick={() => {
                      setLandUseType(useType);
                      if (isNonCropLandUse(useType)) {
                        setCurrentCrop('');
                        if (ownershipType !== 'neighbor') {
                          setColor(LAND_USE_LABELS[useType].defaultColor);
                        }
                      } else if (ownershipType !== 'neighbor') {
                        setColor(
                          currentCrop
                            ? getCropColor(currentCrop)
                            : OWNERSHIP_LABELS[ownershipType].defaultColor,
                        );
                      }
                    }}
                    className={[
                      'rounded-lg px-2 py-1 text-[11px] font-semibold transition',
                      active
                        ? useType === 'pasture'
                          ? 'bg-lime-600 text-white shadow-xs'
                          : 'bg-emerald-700 text-white shadow-xs'
                        : 'text-stone-600 hover:bg-white hover:text-stone-900',
                    ].join(' ')}
                  >
                    {LAND_USE_LABELS[useType].shortLabel}
                  </button>
                );
              })}
            </div>
          </div>

          <div className={isNonCropLandUse(landUseType) ? 'grid grid-cols-1 gap-2' : 'grid grid-cols-2 gap-2'}>
            <div>
              <label className="block text-[11px] font-semibold text-stone-700">
                Mülkiyet Durumu
              </label>
              <select
                value={ownershipType}
                onChange={(e) => {
                  const val = e.target.value as OwnershipType;
                  setOwnershipType(val);
                  if (val === 'neighbor') {
                    setColor(OWNERSHIP_LABELS.neighbor.defaultColor);
                  } else if (isNonCropLandUse(landUseType)) {
                    setColor(LAND_USE_LABELS[landUseType].defaultColor);
                  }
                }}
                className="mt-1 h-9 w-full rounded-xl border border-stone-300 bg-white px-2.5 text-xs focus:border-emerald-600 focus:outline-none"
              >
                <option value="own">Kendi Arazim</option>
                <option value="rented">Kiralık</option>
                <option value="neighbor">Komşu / Referans</option>
              </select>
            </div>

            {!isNonCropLandUse(landUseType) && (
              <div>
                <label className="block text-[11px] font-semibold text-stone-700">
                  Ekili Ürün
                </label>
                <select
                  value={currentCrop}
                  onChange={(e) => {
                    const val = e.target.value;
                    setCurrentCrop(val);
                    const c = getCropColor(val);
                    if (c && ownershipType !== 'neighbor') setColor(c);
                  }}
                  className="mt-1 h-9 w-full rounded-xl border border-stone-300 bg-white px-2.5 text-xs focus:border-emerald-600 focus:outline-none"
                >
                  <option value="">Seçilmedi</option>
                  {CROP_OPTIONS.map((crop) => (
                    <option key={crop.id} value={crop.name}>
                      {crop.name}
                    </option>
                  ))}
                </select>
              </div>
            )}
          </div>

          {ownershipType === 'rented' && (
            <LeaseConfigFields
              value={leaseInfo}
              areaDekar={field.calculatedAreaDekar}
              onChange={setLeaseInfo}
            />
          )}

          <div className="flex items-end gap-2">
            <div className="flex-1">
              <label className="block text-[11px] font-semibold text-stone-700">
                Not
              </label>
              <input
                type="text"
                maxLength={CLOUD_SCHEMA_LIMITS.NOTES_MAX}
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
                placeholder="Tarla notu..."
                className="mt-1 h-9 w-full rounded-xl border border-stone-300 px-3 text-xs focus:border-emerald-600 focus:outline-none"
              />
            </div>
            <div>
              <label className="block text-[11px] font-semibold text-stone-700">
                Renk
              </label>
              <input
                type="color"
                value={color}
                onChange={(e) => setColor(e.target.value)}
                className="mt-1 h-9 w-11 cursor-pointer rounded-xl border border-stone-300 p-1"
              />
            </div>
          </div>

          <div className="flex items-center justify-end gap-2 pt-1">
            <button
              type="button"
              onClick={() => setEditing(false)}
              className="rounded-xl border border-stone-300 px-3 py-1.5 text-xs font-semibold text-stone-700 hover:bg-stone-100"
            >
              İptal
            </button>
            <button
              type="button"
              onClick={handleSave}
              className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-700 px-3.5 py-1.5 text-xs font-semibold text-white hover:bg-emerald-800"
            >
              <Save className="h-3.5 w-3.5" />
              Kaydet
            </button>
          </div>
        </div>
      )}

      <ConfirmDeleteModal
        open={confirmDelete}
        title="Tarlayı Sil"
        message={`"${field.customName}" tarlasını silmek istediğinizden emin misiniz?`}
        warningNote="Bu tarlaya ait ekim sezonları, işlem geçmişi, toprak analizleri ve finans kayıtları da kalıcı olarak silinecektir."
        onCancel={() => setConfirmDelete(false)}
        onConfirm={() => {
          setConfirmDelete(false);
          onDeleteField(field.id);
        }}
      />

      {mergeCandidate && onMergeFields && (
        <ConfirmDeleteModal
          open={confirmMerge}
          variant="primary"
          title="Bölünmüş Tarlayı Birleştir"
          confirmLabel="Evet, Birleştir"
          message={`"${field.customName}" (${field.calculatedAreaDekar.toLocaleString('tr-TR', { maximumFractionDigits: 2 })} da) ve "${mergeCandidate.customName}" (${mergeCandidate.calculatedAreaDekar.toLocaleString('tr-TR', { maximumFractionDigits: 2 })} da) parçaları tekrar "${field.splitMeta?.originalName || stripSplitSuffix(field.customName) || field.customName}" olarak tek tarlada birleştirilecek.`}
          warningNote="Her iki parçaya ait ekim sezonları, işlem geçmişi, toprak analizleri ve gelir-gider kayıtları veri kaybı olmadan birleştirilen tarlaya aktarılacaktır."
          onCancel={() => setConfirmMerge(false)}
          onConfirm={() => {
            setConfirmMerge(false);
            onMergeFields(field, mergeCandidate);
          }}
        />
      )}

      {onDeleteSeason && (
        <ConfirmDeleteModal
          open={Boolean(pendingDeleteSeason)}
          title="Sezon Kaydını Sil"
          message={
            pendingDeleteSeason
              ? `"${field.customName}" tarlasına ait "${pendingDeleteSeason.seasonLabel} — ${pendingDeleteSeason.cropName}" sezonunu silmek istediğinizden emin misiniz?`
              : ''
          }
          warningNote="Bu sezona bağlı ekim/işlem ve finans kayıtları da kalıcı olarak kaldırılacaktır."
          onCancel={() => setPendingDeleteSeason(null)}
          onConfirm={() => {
            if (pendingDeleteSeason) {
              onDeleteSeason(pendingDeleteSeason.id);
            }
            setPendingDeleteSeason(null);
          }}
        />
      )}
    </section>
  );
}
