import { useEffect, useState, type FormEvent } from 'react';
import {
  X,
  Sprout,
  Calendar,
  Sparkles,
  Info,
  AlertTriangle,
  CheckCircle2,
} from 'lucide-react';
import {
  CROP_CATEGORIES,
  CROP_OPTIONS,
  getCropColor,
  getDefaultSeasonLabel,
  isNonCropLandUse,
} from '../../constants/crops';
import type { StartCropSeasonInput } from '../../db/database';
import type { CropSeason, Field } from '../../types';
import { evaluateCropRotation } from '../../utils/rotationAdvisor';

interface CropSeasonModalProps {
  open: boolean;
  field: Field | null;
  fields?: Field[];
  seasons?: CropSeason[];
  activeSeason?: CropSeason | null;
  onClose: () => void;
  onSubmit: (input: StartCropSeasonInput) => Promise<void> | void;
}

function getTodayIsoDate(): string {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export function CropSeasonModal({
  open,
  field,
  fields = [],
  seasons = [],
  activeSeason,
  onClose,
  onSubmit,
}: CropSeasonModalProps) {
  const actionableFields = fields.filter(
    (f) => f.ownershipType !== 'neighbor' && !isNonCropLandUse(f.landUseType),
  );
  const [selectedFieldId, setSelectedFieldId] = useState<string>('');
  const [selectedPreset, setSelectedPreset] = useState<string>('Buğday');
  const [isCustomCrop, setIsCustomCrop] = useState(false);
  const [customCropName, setCustomCropName] = useState('');
  const [variety, setVariety] = useState('');
  const [plantingDate, setPlantingDate] = useState(getTodayIsoDate());
  const [seasonLabel, setSeasonLabel] = useState(getDefaultSeasonLabel());
  const [seedPerDekar, setSeedPerDekar] = useState('');
  const [notes, setNotes] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const allowFieldSwitch = !field && actionableFields.length > 0;
  const targetField: Field | null =
    field ??
    actionableFields.find((f) => f.id === selectedFieldId) ??
    actionableFields[0] ??
    null;

  const effectiveActiveSeason =
    field !== null
      ? activeSeason ?? null
      : targetField
        ? seasons.find(
            (s) => s.fieldId === targetField.id && s.status === 'active',
          ) ?? null
        : null;

  useEffect(() => {
    if (!open) return;
    const initialField =
      field ??
      fields.find(
        (f) => f.ownershipType !== 'neighbor' && !isNonCropLandUse(f.landUseType),
      ) ??
      null;
    if (!initialField) return;
    const today = getTodayIsoDate();
    setSelectedFieldId(initialField.id);
    setSelectedPreset(initialField.currentCrop || 'Buğday');
    setIsCustomCrop(false);
    setCustomCropName('');
    setVariety('');
    setPlantingDate(today);
    setSeasonLabel(getDefaultSeasonLabel(today));
    setSeedPerDekar('');
    setNotes('');
    setErrorMsg(null);
    setSubmitting(false);
  }, [open, field]);

  useEffect(() => {
    if (!open) return;
    const handleKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', handleKey);
    return () => window.removeEventListener('keydown', handleKey);
  }, [open, onClose]);

  if (!open) return null;

  const effectiveCropName = isCustomCrop ? customCropName.trim() : selectedPreset;
  const fieldPreviousSeasons = targetField
    ? seasons.filter((s) => s.fieldId === targetField.id)
    : [];
  const rotationAdvice =
    effectiveCropName && fieldPreviousSeasons.length > 0
      ? evaluateCropRotation(effectiveCropName, fieldPreviousSeasons)
      : null;
  const parsedSeed = seedPerDekar.trim() ? Number(seedPerDekar.replace(',', '.')) : undefined;
  const totalSeedKg =
    targetField && parsedSeed && Number.isFinite(parsedSeed) && parsedSeed > 0
      ? Math.round(parsedSeed * targetField.calculatedAreaDekar * 10) / 10
      : null;

  const handlePlantingDateChange = (nextDate: string) => {
    setPlantingDate(nextDate);
    if (nextDate) {
      setSeasonLabel(getDefaultSeasonLabel(nextDate));
    }
  };

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (!targetField) {
      setErrorMsg('Ekim kaydedebilmek için önce en az bir tarla ekleyin.');
      return;
    }
    if (!effectiveCropName) {
      setErrorMsg('Lütfen ekili ürün adını seçin veya yazın.');
      return;
    }
    if (!plantingDate) {
      setErrorMsg('Lütfen ekim tarihini seçin.');
      return;
    }

    setSubmitting(true);
    setErrorMsg(null);
    try {
      await onSubmit({
        fieldId: targetField.id,
        seasonLabel: seasonLabel.trim() || getDefaultSeasonLabel(plantingDate),
        cropName: effectiveCropName,
        variety: variety.trim() || undefined,
        plantingDate,
        seedAmountKgPerDekar:
          parsedSeed && Number.isFinite(parsedSeed) && parsedSeed > 0
            ? parsedSeed
            : undefined,
        notes: notes.trim() || undefined,
      });
      onClose();
    } catch (err) {
      setErrorMsg(
        err instanceof Error ? err.message : 'Ekim dönemi kaydedilirken bir hata oluştu.',
      );
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="crop-season-modal-title"
      className="fixed inset-0 z-50 flex items-center justify-center bg-stone-950/60 p-3 backdrop-blur-xs sm:p-5"
    >
      <div className="flex max-h-[92dvh] w-full max-w-lg flex-col overflow-hidden rounded-3xl border border-stone-200 bg-white shadow-2xl">
        {/* Başlık */}
        <div className="flex items-center justify-between border-b border-stone-200 px-5 py-4">
          <div className="flex items-center gap-2.5">
            <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-emerald-100 text-emerald-800">
              <Sprout className="h-5 w-5" aria-hidden="true" />
            </div>
            <div>
              <h2
                id="crop-season-modal-title"
                className="text-base font-bold text-stone-900"
              >
                Yeni Ekim Dönemi Başlat
              </h2>
              <p className="text-xs text-stone-500">
                {targetField
                  ? `${targetField.customName} • ${targetField.calculatedAreaDekar.toLocaleString('tr-TR')} Dekar`
                  : 'Önce en az bir tarla ekleyin'}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Ekim dönemi penceresini kapat"
            className="rounded-xl p-2 text-stone-400 transition hover:bg-stone-100 hover:text-stone-700"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        {/* Form */}
        <form onSubmit={handleSubmit} className="flex flex-1 flex-col overflow-hidden">
          <div className="flex-1 space-y-4 overflow-y-auto p-5">
            {allowFieldSwitch && (
              <div>
                <label className="block text-xs font-semibold text-stone-700">
                  Ekim Yapılacak Tarla
                </label>
                <select
                  aria-label="Ekim yapılacak tarla"
                  value={targetField?.id ?? ''}
                  onChange={(e) => {
                    const nextId = e.target.value;
                    setSelectedFieldId(nextId);
                    const nextField = actionableFields.find((f) => f.id === nextId);
                    if (nextField?.currentCrop) {
                      setSelectedPreset(nextField.currentCrop);
                    }
                  }}
                  className="mt-1 h-10 w-full rounded-xl border border-stone-300 bg-white px-3 text-sm font-medium text-stone-900 focus:border-emerald-600 focus:outline-none"
                >
                  {actionableFields.map((f) => (
                    <option key={f.id} value={f.id}>
                      {f.customName} ({f.calculatedAreaDekar.toLocaleString('tr-TR')} da)
                    </option>
                  ))}
                </select>
              </div>
            )}

            {!targetField && (
              <div className="rounded-xl border border-amber-200 bg-amber-50 px-3.5 py-2.5 text-xs text-amber-900">
                Ekim kaydı oluşturmak için önce &quot;Harita&quot; veya &quot;Tarlalarım&quot;
                sekmesinden en az bir tarla ekleyin.
              </div>
            )}

            {effectiveActiveSeason && (
              <div className="flex items-start gap-2 rounded-xl border border-amber-200 bg-amber-50 px-3.5 py-2.5 text-xs text-amber-900">
                <Info className="mt-0.5 h-4 w-4 shrink-0 text-amber-600" />
                <span>
                  Mevcut aktif sezon (<strong>{effectiveActiveSeason.cropName}</strong> —{' '}
                  {effectiveActiveSeason.seasonLabel}) otomatik olarak geçmiş sezonlara
                  arşivlenecektir.
                </span>
              </div>
            )}

            {/* Ürün Seçimi veya Özel Ürün */}
            <div>
              <div className="flex items-center justify-between">
                <label className="text-xs font-semibold text-stone-700">
                  Ekili Ürün
                </label>
                <button
                  type="button"
                  onClick={() => setIsCustomCrop((prev) => !prev)}
                  className="inline-flex items-center gap-1 text-xs font-semibold text-emerald-700 hover:text-emerald-800"
                >
                  <Sparkles className="h-3.5 w-3.5" />
                  {isCustomCrop ? 'Katalogdan Seç' : '+ Özel Ürün Ekle'}
                </button>
              </div>

              {!isCustomCrop ? (
                <div className="mt-1.5 flex items-center gap-2">
                  <span
                    className="h-9 w-9 shrink-0 rounded-xl border border-stone-200 shadow-xs"
                    style={{ backgroundColor: getCropColor(selectedPreset) }}
                    aria-hidden="true"
                  />
                  <select
                    aria-label="Ekili ürün seçin"
                    value={selectedPreset}
                    onChange={(e) => setSelectedPreset(e.target.value)}
                    className="h-10 w-full rounded-xl border border-stone-300 bg-white px-3 text-sm font-medium text-stone-900 focus:border-emerald-600 focus:outline-none focus:ring-2 focus:ring-emerald-600/20"
                  >
                    {CROP_CATEGORIES.map((category) => (
                      <optgroup key={category} label={category}>
                        {CROP_OPTIONS.filter((c) => c.category === category).map(
                          (crop) => (
                            <option key={crop.id} value={crop.name}>
                              {crop.emoji} {crop.name}
                            </option>
                          ),
                        )}
                      </optgroup>
                    ))}
                  </select>
                </div>
              ) : (
                <div className="mt-1.5 flex items-center gap-2">
                  <span
                    className="h-9 w-9 shrink-0 rounded-xl border border-stone-200 shadow-xs"
                    style={{ backgroundColor: getCropColor(customCropName) }}
                    aria-hidden="true"
                  />
                  <input
                    type="text"
                    aria-label="Özel ürün adı"
                    value={customCropName}
                    onChange={(e) => setCustomCropName(e.target.value)}
                    placeholder="Örn: Lavanta, Aspir, Sarımsak..."
                    className="h-10 w-full rounded-xl border border-stone-300 bg-white px-3 text-sm text-stone-900 focus:border-emerald-600 focus:outline-none focus:ring-2 focus:ring-emerald-600/20"
                  />
                </div>
              )}

              {/* Canlı Münavebe (Ekim Nöbeti) Değerlendirmesi */}
              {rotationAdvice && (
                <div
                  data-testid="rotation-advice-card"
                  data-level={rotationAdvice.level}
                  className={[
                    'mt-2.5 flex items-start gap-2.5 rounded-xl border px-3.5 py-2.5 text-xs',
                    rotationAdvice.level === 'danger'
                      ? 'border-red-200 bg-red-50 text-red-950'
                      : rotationAdvice.level === 'warning'
                        ? 'border-amber-300 bg-amber-50 text-amber-950'
                        : 'border-emerald-200 bg-emerald-50 text-emerald-950',
                  ].join(' ')}
                >
                  {rotationAdvice.level === 'good' ? (
                    <CheckCircle2
                      className="mt-0.5 h-4 w-4 shrink-0 text-emerald-700"
                      aria-hidden="true"
                    />
                  ) : (
                    <AlertTriangle
                      className={[
                        'mt-0.5 h-4 w-4 shrink-0',
                        rotationAdvice.level === 'danger'
                          ? 'text-red-600'
                          : 'text-amber-600',
                      ].join(' ')}
                      aria-hidden="true"
                    />
                  )}
                  <div className="min-w-0 space-y-1">
                    <p className="font-bold leading-snug">{rotationAdvice.title}</p>
                    <p className="text-[11px] leading-relaxed opacity-90">
                      {rotationAdvice.message}
                    </p>
                    {rotationAdvice.recommendation && (
                      <p className="text-[11px] font-semibold leading-relaxed">
                        Öneri: {rotationAdvice.recommendation}
                      </p>
                    )}
                  </div>
                </div>
              )}
            </div>

            {/* Ekim Tarihi & Sezon Etiketi */}
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <div>
                <label className="flex items-center gap-1 text-xs font-semibold text-stone-700">
                  <Calendar className="h-3.5 w-3.5 text-emerald-700" />
                  Ekim Tarihi
                </label>
                <input
                  type="date"
                  aria-label="Ekim Tarihi"
                  value={plantingDate}
                  onChange={(e) => handlePlantingDateChange(e.target.value)}
                  required
                  className="mt-1 h-10 w-full rounded-xl border border-stone-300 bg-white px-3 text-sm text-stone-900 focus:border-emerald-600 focus:outline-none"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-stone-700">
                  Sezon Etiketi
                </label>
                <input
                  type="text"
                  aria-label="Sezon Etiketi"
                  value={seasonLabel}
                  onChange={(e) => setSeasonLabel(e.target.value)}
                  placeholder="Örn: 2026-2027 Sezonu"
                  className="mt-1 h-10 w-full rounded-xl border border-stone-300 bg-white px-3 text-sm text-stone-900 focus:border-emerald-600 focus:outline-none"
                />
              </div>
            </div>

            {/* Tohum Çeşidi & Dekara Tohum */}
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <div>
                <label className="block text-xs font-semibold text-stone-700">
                  Tohum / Fidan Çeşidi (Opsiyonel)
                </label>
                <input
                  type="text"
                  aria-label="Tohum veya fidan çeşidi"
                  value={variety}
                  onChange={(e) => setVariety(e.target.value)}
                  placeholder="Örn: Espereria, Pioneer P64LL129"
                  className="mt-1 h-10 w-full rounded-xl border border-stone-300 bg-white px-3 text-sm text-stone-900 focus:border-emerald-600 focus:outline-none"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-stone-700">
                  Dekara Tohum (kg/da - Opsiyonel)
                </label>
                <input
                  type="number"
                  step="0.1"
                  min="0"
                  aria-label="Dekara tohum miktarı"
                  value={seedPerDekar}
                  onChange={(e) => setSeedPerDekar(e.target.value)}
                  placeholder="Örn: 22"
                  className="mt-1 h-10 w-full rounded-xl border border-stone-300 bg-white px-3 text-sm text-stone-900 focus:border-emerald-600 focus:outline-none"
                />
                {totalSeedKg !== null && (
                  <p className="mt-1 text-[11px] font-semibold text-emerald-700">
                    Toplam tahmini tohum: {totalSeedKg.toLocaleString('tr-TR')} kg
                  </p>
                )}
              </div>
            </div>

            {/* Ekim Notu */}
            <div>
              <label className="block text-xs font-semibold text-stone-700">
                Ekim Notu (Opsiyonel)
              </label>
              <input
                type="text"
                aria-label="Ekim notu"
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
                placeholder="Örn: Mibzer ile 5 cm derinliğe ekildi"
                className="mt-1 h-10 w-full rounded-xl border border-stone-300 bg-white px-3 text-sm text-stone-900 focus:border-emerald-600 focus:outline-none"
              />
            </div>

            {errorMsg && (
              <p
                role="alert"
                className="rounded-xl border border-red-200 bg-red-50 px-3 py-2 text-xs font-medium text-red-700"
              >
                {errorMsg}
              </p>
            )}
          </div>

          <div className="flex items-center justify-end gap-2.5 border-t border-stone-200 bg-stone-50 px-5 py-3.5">
            <button
              type="button"
              onClick={onClose}
              className="rounded-xl border border-stone-300 bg-white px-4 py-2 text-xs font-semibold text-stone-700 hover:bg-stone-100"
            >
              Vazgeç
            </button>
            <button
              type="submit"
              disabled={submitting || !targetField}
              className="rounded-xl bg-emerald-700 px-5 py-2 text-xs font-semibold text-white shadow-xs transition hover:bg-emerald-800 disabled:opacity-50"
            >
              {submitting ? 'Kaydediliyor...' : 'Ekim Dönemini Kaydet'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
