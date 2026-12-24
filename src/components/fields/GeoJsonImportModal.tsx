import { memo, useCallback, useEffect, useRef, useState, type DragEvent } from 'react';
import {
  X,
  Upload,
  FileJson,
  HelpCircle,
  ChevronDown,
  ChevronUp,
  AlertCircle,
  CheckCircle2,
  Trash2,
  Sparkles,
  ClipboardPaste,
  ExternalLink,
  AlertTriangle,
} from 'lucide-react';
import {
  CROP_OPTIONS,
  LAND_USE_LABELS,
  OWNERSHIP_LABELS,
  detectLandUseFromNitelik,
  getCropColor,
  isNonCropLandUse,
} from '../../constants/crops';
import type {
  Field,
  FieldLeaseInfo,
  LandUseType,
  OwnershipType,
} from '../../types';
import {
  isZipBuffer,
  parseGeoJsonObject,
  parseParcelFileText,
  parseParcelZipBuffer,
  type ParsedParcel,
} from '../../utils/tkgmParser';
import { CLOUD_SCHEMA_LIMITS } from '../../utils/cloudSchemaLimits';
import { LeaseConfigFields } from './LeaseConfigFields';

interface DraftFieldItem {
  tempId: string;
  parcel: ParsedParcel;
  customName: string;
  ownershipType: OwnershipType;
  landUseType: LandUseType;
  leaseInfo?: FieldLeaseInfo;
  currentCrop: string;
  color: string;
  notes: string;
}

interface GeoJsonImportModalProps {
  open: boolean;
  onClose: () => void;
  onSaveFields: (newFields: Field[]) => void;
  initialParcels?: ParsedParcel[];
  title?: string;
}

const SAMPLE_FALLBACK_GEOJSON = {
  type: 'FeatureCollection',
  features: [
    {
      type: 'Feature',
      properties: {
        il: 'Konya',
        ilce: 'Çumra',
        mahalle: 'İçeriçumra',
        ada: '142',
        parsel: '18',
        mevkii: 'Dere Boyu',
        nitelik: 'Tarla',
        alan: '42.540,25',
      },
      geometry: {
        type: 'Polygon',
        coordinates: [
          [
            [32.7745, 37.5712],
            [32.7771, 37.5712],
            [32.7771, 37.5729],
            [32.7745, 37.5729],
            [32.7745, 37.5712],
          ],
        ],
      },
    },
    {
      type: 'Feature',
      properties: {
        il: 'Konya',
        ilce: 'Çumra',
        mahalle: 'İçeriçumra',
        ada: '142',
        parsel: '19',
        mevkii: 'Dere Boyu',
        nitelik: 'Tarla',
        alan: '28.120,00',
      },
      geometry: {
        type: 'Polygon',
        coordinates: [
          [
            [32.7772, 37.5712],
            [32.779, 37.5712],
            [32.779, 37.5729],
            [32.7772, 37.5729],
            [32.7772, 37.5712],
          ],
        ],
      },
    },
  ],
};

function createId(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID();
  }
  return `field-${Date.now()}-${Math.random().toString(36).slice(2, 9)}`;
}

function parcelToDraft(parcel: ParsedParcel, index: number): DraftFieldItem {
  const landUseType = detectLandUseFromNitelik(parcel.tkgmInfo.nitelik);
  return {
    tempId: `${Date.now()}-${index}-${Math.random().toString(36).slice(2, 6)}`,
    parcel,
    customName: parcel.suggestedName,
    ownershipType: 'own',
    landUseType,
    currentCrop: '',
    color: isNonCropLandUse(landUseType)
      ? LAND_USE_LABELS[landUseType].defaultColor
      : OWNERSHIP_LABELS.own.defaultColor,
    notes: '',
  };
}

export const MAX_IMPORT_FILE_BYTES = 20 * 1024 * 1024; // 20 MB tekil dosya üst sınırı
export const MAX_IMPORT_PARCELS = 500; // Tek içe aktarmada en fazla 500 parsel
export const IMPORT_DRAFTS_PAGE_SIZE = 20;

interface DraftParcelCardProps {
  draft: DraftFieldItem;
  onUpdate: (tempId: string, patch: Partial<DraftFieldItem>) => void;
  onRemove: (tempId: string) => void;
}

const DraftParcelCard = memo(function DraftParcelCard({
  draft,
  onUpdate,
  onRemove,
}: DraftParcelCardProps) {
  const { tkgmInfo, calculatedAreaDekar } = draft.parcel;
  const locationText = [tkgmInfo.il, tkgmInfo.ilce, tkgmInfo.mahalle]
    .filter(Boolean)
    .join(' / ');

  return (
    <div
      data-testid="import-parcel-card"
      className="rounded-2xl border border-stone-200 bg-stone-50/70 p-4"
    >
      <div className="flex items-start justify-between gap-2">
        <div className="flex flex-wrap items-center gap-1.5 text-[11px] font-medium text-stone-600">
          <span className="rounded-lg bg-emerald-100 px-2 py-0.5 font-bold text-emerald-900">
            {calculatedAreaDekar.toLocaleString('tr-TR')} Dekar
          </span>
          {tkgmInfo.ada && tkgmInfo.parsel && (
            <span className="rounded-lg bg-white px-2 py-0.5 ring-1 ring-stone-200">
              Ada {tkgmInfo.ada} / Parsel {tkgmInfo.parsel}
            </span>
          )}
          {locationText && (
            <span className="rounded-lg bg-white px-2 py-0.5 ring-1 ring-stone-200">
              {locationText}
            </span>
          )}
          {tkgmInfo.tapuAlanM2 && (
            <span className="rounded-lg bg-white px-2 py-0.5 text-stone-500 ring-1 ring-stone-200">
              Tapu: {tkgmInfo.tapuAlanM2.toLocaleString('tr-TR')} m²
            </span>
          )}
        </div>

        <button
          type="button"
          onClick={() => onRemove(draft.tempId)}
          aria-label="Bu parseli listeden çıkar"
          className="rounded-lg p-1.5 text-stone-400 hover:bg-red-50 hover:text-red-600"
        >
          <Trash2 className="h-4 w-4" />
        </button>
      </div>

      {/* Arazi Kullanımı Seçici: Tarla / Çayır / Mera */}
      <div className="mt-3">
        <span className="block text-[11px] font-semibold text-stone-700">
          Arazi Kullanımı
        </span>
        <div
          role="group"
          aria-label="Arazi kullanımı seçimi"
          className="mt-1 grid grid-cols-3 gap-1.5 rounded-xl border border-stone-200 bg-white p-1"
        >
          {(['cropland', 'meadow', 'pasture'] as const).map((useType) => {
            const active = draft.landUseType === useType;
            return (
              <button
                key={useType}
                type="button"
                aria-pressed={active}
                onClick={() => onUpdate(draft.tempId, { landUseType: useType })}
                className={[
                  'rounded-lg px-2 py-1.5 text-xs font-semibold transition',
                  active
                    ? useType === 'cropland'
                      ? 'bg-emerald-700 text-white shadow-xs'
                      : useType === 'meadow'
                        ? 'bg-emerald-600 text-white shadow-xs'
                        : 'bg-lime-600 text-white shadow-xs'
                    : 'text-stone-600 hover:bg-stone-100 hover:text-stone-900',
                ].join(' ')}
              >
                {LAND_USE_LABELS[useType].label}
              </button>
            );
          })}
        </div>
      </div>

      <div className="mt-3 grid grid-cols-1 gap-3 sm:grid-cols-2">
        <div>
          <label className="block text-[11px] font-semibold text-stone-700">
            {isNonCropLandUse(draft.landUseType)
              ? `${LAND_USE_LABELS[draft.landUseType].label} Özel Adı`
              : 'Tarla Özel Adı'}
          </label>
          <input
            type="text"
            maxLength={CLOUD_SCHEMA_LIMITS.FIELD_NAME_MAX}
            value={draft.customName}
            onChange={(e) => onUpdate(draft.tempId, { customName: e.target.value })}
            placeholder={
              isNonCropLandUse(draft.landUseType)
                ? 'Örn: Dere Kenarı Çayırı'
                : 'Örn: Dere Boyu Tarla'
            }
            className="mt-1 h-9 w-full rounded-xl border border-stone-300 bg-white px-3 text-sm text-stone-900 focus:border-emerald-600 focus:outline-none focus:ring-2 focus:ring-emerald-600/20"
          />
        </div>

        <div>
          <label className="block text-[11px] font-semibold text-stone-700">
            Mülkiyet Durumu
          </label>
          <select
            value={draft.ownershipType}
            onChange={(e) =>
              onUpdate(draft.tempId, {
                ownershipType: e.target.value as OwnershipType,
              })
            }
            className="mt-1 h-9 w-full rounded-xl border border-stone-300 bg-white px-3 text-sm text-stone-900 focus:border-emerald-600 focus:outline-none"
          >
            <option value="own">Kendi Arazim</option>
            <option value="rented">Kiralık</option>
            <option value="neighbor">Komşu / Referans Parsel</option>
          </select>
        </div>

        {!isNonCropLandUse(draft.landUseType) ? (
          <div>
            <label className="block text-[11px] font-semibold text-stone-700">
              Ekili Ürün (Opsiyonel)
            </label>
            <select
              value={draft.currentCrop}
              onChange={(e) => onUpdate(draft.tempId, { currentCrop: e.target.value })}
              className="mt-1 h-9 w-full rounded-xl border border-stone-300 bg-white px-3 text-sm text-stone-900 focus:border-emerald-600 focus:outline-none"
            >
              <option value="">Seçilmedi</option>
              {CROP_OPTIONS.map((crop) => (
                <option key={crop.id} value={crop.name}>
                  {crop.name} ({crop.category})
                </option>
              ))}
            </select>
          </div>
        ) : (
          <div className="flex items-center rounded-xl border border-emerald-200 bg-emerald-50/70 px-3 py-2 text-[11px] leading-snug text-emerald-900">
            <span>
              <strong>{LAND_USE_LABELS[draft.landUseType].label} alanı:</strong> Ürün ekimi
              yapılmaz; bakım, gübreleme, biçim/otlatma ve gözlem kaydı tutabilirsiniz.
            </span>
          </div>
        )}

        <div className="flex items-end gap-2">
          <div className="flex-1">
            <label className="block text-[11px] font-semibold text-stone-700">
              Not (Opsiyonel)
            </label>
            <input
              type="text"
              maxLength={CLOUD_SCHEMA_LIMITS.NOTES_MAX}
              value={draft.notes}
              onChange={(e) => onUpdate(draft.tempId, { notes: e.target.value })}
              placeholder="Örn: Su kuyusu var"
              className="mt-1 h-9 w-full rounded-xl border border-stone-300 bg-white px-3 text-sm text-stone-900 focus:border-emerald-600 focus:outline-none"
            />
          </div>
          <div>
            <label className="block text-[11px] font-semibold text-stone-700">Renk</label>
            <input
              type="color"
              aria-label="Tarla harita rengi"
              value={draft.color}
              onChange={(e) => onUpdate(draft.tempId, { color: e.target.value })}
              className="mt-1 h-9 w-11 cursor-pointer rounded-xl border border-stone-300 bg-white p-1"
            />
          </div>
        </div>
      </div>

      {draft.ownershipType === 'rented' && (
        <div className="mt-3">
          <LeaseConfigFields
            value={draft.leaseInfo}
            areaDekar={draft.parcel.calculatedAreaDekar}
            onChange={(nextLease) => onUpdate(draft.tempId, { leaseInfo: nextLease })}
          />
        </div>
      )}
    </div>
  );
});

export function GeoJsonImportModal({
  open,
  onClose,
  onSaveFields,
  initialParcels,
  title = 'TKGM GeoJSON / KML / SHAPE Tarla Yükle',
}: GeoJsonImportModalProps) {
  const fileInputRef = useRef<HTMLInputElement>(null);
  const [drafts, setDrafts] = useState<DraftFieldItem[]>([]);
  const [visibleDraftCount, setVisibleDraftCount] = useState(IMPORT_DRAFTS_PAGE_SIZE);
  const [isDragging, setIsDragging] = useState(false);
  const [showGuide, setShowGuide] = useState(false);
  const [showPasteBox, setShowPasteBox] = useState(false);
  const [pastedText, setPastedText] = useState('');
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [warnings, setWarnings] = useState<string[]>([]);

  useEffect(() => {
    if (!open) return;
    setShowPasteBox(false);
    setPastedText('');
    setVisibleDraftCount(IMPORT_DRAFTS_PAGE_SIZE);
    if (initialParcels && initialParcels.length > 0) {
      if (initialParcels.length > MAX_IMPORT_PARCELS) {
        setDrafts(initialParcels.slice(0, MAX_IMPORT_PARCELS).map(parcelToDraft));
        setWarnings([
          `Performans koruması gereği tek seferde en fazla ${MAX_IMPORT_PARCELS} parsel yüklenebilir; ilk ${MAX_IMPORT_PARCELS} parsel alındı.`,
        ]);
      } else {
        setDrafts(initialParcels.map(parcelToDraft));
        setWarnings([]);
      }
      setErrorMsg(null);
    } else {
      setDrafts([]);
      setErrorMsg(null);
      setWarnings([]);
    }
  }, [open, initialParcels]);

  useEffect(() => {
    if (!open) return;
    const handleKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', handleKey);
    return () => window.removeEventListener('keydown', handleKey);
  }, [open, onClose]);

  const updateDraft = useCallback(
    (tempId: string, patch: Partial<DraftFieldItem>) => {
      setDrafts((prev) =>
        prev.map((item) => {
          if (item.tempId !== tempId) return item;
          const next = { ...item, ...patch };
          // Arazi kullanımı değiştiğinde ürün ve renk ayarı
          if (patch.landUseType) {
            if (isNonCropLandUse(patch.landUseType)) {
              next.currentCrop = '';
              if (!patch.color && next.ownershipType !== 'neighbor') {
                next.color = LAND_USE_LABELS[patch.landUseType].defaultColor;
              }
            } else if (!patch.color && next.ownershipType !== 'neighbor') {
              next.color = next.currentCrop
                ? getCropColor(next.currentCrop)
                : OWNERSHIP_LABELS[next.ownershipType].defaultColor;
            }
          }
          // Sahiplik tipi veya ürün değiştiğinde akıllı renk önerisi
          if (patch.ownershipType && !patch.color) {
            if (patch.ownershipType === 'neighbor') {
              next.color = OWNERSHIP_LABELS.neighbor.defaultColor;
            } else if (isNonCropLandUse(next.landUseType)) {
              next.color = LAND_USE_LABELS[next.landUseType].defaultColor;
            } else if (next.currentCrop) {
              next.color =
                getCropColor(next.currentCrop) ??
                OWNERSHIP_LABELS[patch.ownershipType].defaultColor;
            } else {
              next.color = OWNERSHIP_LABELS[patch.ownershipType].defaultColor;
            }
          }
          if (patch.currentCrop !== undefined && !patch.color) {
            const cropCol = getCropColor(patch.currentCrop);
            if (
              cropCol &&
              next.ownershipType !== 'neighbor' &&
              !isNonCropLandUse(next.landUseType)
            ) {
              next.color = cropCol;
            }
          }
          return next;
        }),
      );
    },
    [],
  );

  const removeDraft = useCallback((tempId: string) => {
    setDrafts((prev) => prev.filter((item) => item.tempId !== tempId));
  }, []);

  if (!open) return null;

  const appendDraftsWithLimit = (
    incoming: DraftFieldItem[],
    incomingWarnings: string[],
  ) => {
    let overflowWarning: string | null = null;
    setDrafts((prev) => {
      const remaining = Math.max(0, MAX_IMPORT_PARCELS - prev.length);
      if (incoming.length > remaining) {
        overflowWarning = `Tek seferde en fazla ${MAX_IMPORT_PARCELS} parsel yüklenebilir; fazla ${incoming.length - remaining} parsel atlandı.`;
        return remaining > 0 ? [...prev, ...incoming.slice(0, remaining)] : prev;
      }
      return [...prev, ...incoming];
    });
    const combinedWarnings = overflowWarning
      ? [...incomingWarnings, overflowWarning]
      : incomingWarnings;
    if (combinedWarnings.length > 0) {
      setWarnings((prev) => [...prev, ...combinedWarnings]);
    }
  };

  const processFiles = async (fileList: FileList | File[]) => {
    setErrorMsg(null);
    const collectedDrafts: DraftFieldItem[] = [];
    const collectedWarnings: string[] = [];
    const errors: string[] = [];

    for (const file of Array.from(fileList)) {
      if (typeof file.size === 'number' && file.size > MAX_IMPORT_FILE_BYTES) {
        const sizeMb = (file.size / (1024 * 1024)).toFixed(1);
        errors.push(
          `"${file.name}" dosyası çok büyük (${sizeMb} MB). Maksimum dosya boyutu 20 MB'dır.`,
        );
        continue;
      }

      try {
        const lowerName = file.name.toLowerCase();
        let result;
        if (typeof file.arrayBuffer === 'function') {
          const buffer = await file.arrayBuffer();
          if (lowerName.endsWith('.zip') || isZipBuffer(buffer)) {
            result = await parseParcelZipBuffer(buffer, file.name);
          } else {
            const text = new TextDecoder('utf-8').decode(buffer);
            result = parseParcelFileText(text, file.name);
          }
        } else {
          const text = await file.text();
          result = parseParcelFileText(text, file.name);
        }
        result.parcels.forEach((p, idx) => {
          collectedDrafts.push(parcelToDraft(p, drafts.length + collectedDrafts.length + idx));
        });
        collectedWarnings.push(...result.warnings);
      } catch (err) {
        errors.push(err instanceof Error ? err.message : `"${file.name}" okunamadı.`);
      }
    }

    if (collectedDrafts.length > 0 || collectedWarnings.length > 0) {
      appendDraftsWithLimit(collectedDrafts, collectedWarnings);
    }
    if (errors.length > 0) {
      setErrorMsg(errors.join(' '));
    }
  };

  const handleParsePastedText = () => {
    setErrorMsg(null);
    if (!pastedText.trim()) {
      setErrorMsg('Lütfen geçerli bir GeoJSON veya KML metni yapıştırın.');
      return;
    }
    if (pastedText.length > MAX_IMPORT_FILE_BYTES) {
      setErrorMsg('Yapıştırılan metin 20 MB boyut sınırını aşıyor.');
      return;
    }
    try {
      const result = parseParcelFileText(pastedText, 'yapistirilan-veri.geojson');
      const nextDrafts = result.parcels.map((p, idx) =>
        parcelToDraft(p, drafts.length + idx),
      );
      appendDraftsWithLimit(nextDrafts, result.warnings);
      setPastedText('');
      setShowPasteBox(false);
    } catch (err) {
      setErrorMsg(
        err instanceof Error ? err.message : 'Yapıştırılan metin çözümlenemedi.',
      );
    }
  };

  const handleLoadSample = () => {
    setErrorMsg(null);
    setWarnings([]);
    const result = parseGeoJsonObject(SAMPLE_FALLBACK_GEOJSON);
    const sampleDrafts = result.parcels.map((p, idx) => {
      const draft = parcelToDraft(p, idx);
      if (idx === 0) {
        draft.customName = 'Dere Boyu Büyük Tarla';
        draft.currentCrop = 'Buğday';
        draft.color = getCropColor('Buğday') ?? '#eab308';
      } else {
        draft.customName = 'Komşu Parsel (142/19)';
        draft.ownershipType = 'neighbor';
        draft.color = OWNERSHIP_LABELS.neighbor.defaultColor;
      }
      return draft;
    });
    setVisibleDraftCount(IMPORT_DRAFTS_PAGE_SIZE);
    setDrafts(sampleDrafts);
  };

  const handleDrop = (e: DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    setIsDragging(false);
    if (e.dataTransfer.files && e.dataTransfer.files.length > 0) {
      void processFiles(e.dataTransfer.files);
    }
  };

  const visibleDrafts = drafts.slice(0, visibleDraftCount);
  const remainingDraftCount = Math.max(0, drafts.length - visibleDraftCount);

  const handleConfirmSave = () => {
    if (drafts.length === 0) return;
    const now = new Date().toISOString();
    const fieldsToSave: Field[] = drafts.map((d) => ({
      id: createId(),
      customName: d.customName.trim() || d.parcel.suggestedName,
      ownershipType: d.ownershipType,
      landUseType: d.landUseType,
      leaseInfo:
        d.ownershipType === 'rented' && d.leaseInfo
          ? {
              ...d.leaseInfo,
              landlordName: d.leaseInfo.landlordName?.trim() || undefined,
            }
          : undefined,
      currentCrop: isNonCropLandUse(d.landUseType)
        ? undefined
        : d.currentCrop || undefined,
      color: d.color,
      tkgmInfo: d.parcel.tkgmInfo,
      calculatedAreaDekar: d.parcel.calculatedAreaDekar,
      geometry: d.parcel.geometry,
      center: d.parcel.center,
      notes: d.notes.trim() || undefined,
      createdAt: now,
      updatedAt: now,
    }));

    onSaveFields(fieldsToSave);
    onClose();
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="geojson-import-title"
      className="fixed inset-0 z-50 flex items-center justify-center bg-stone-950/60 p-3 backdrop-blur-xs sm:p-5"
    >
      <div className="flex max-h-[92dvh] w-full max-w-2xl flex-col overflow-hidden rounded-3xl border border-stone-200 bg-white shadow-2xl">
        {/* Başlık */}
        <div className="flex items-center justify-between border-b border-stone-200 px-5 py-4">
          <div className="flex items-center gap-2.5">
            <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-emerald-100 text-emerald-800">
              <FileJson className="h-5 w-5" aria-hidden="true" />
            </div>
            <div>
              <h2
                id="geojson-import-title"
                className="text-base font-bold text-stone-900 sm:text-lg"
              >
                {title}
              </h2>
              <p className="text-xs text-stone-500">
                Parsel sınırları otomatik okunur ve dekar (dönüm) hesaplanır
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Yükleme penceresini kapat"
            className="rounded-xl p-2 text-stone-500 transition hover:bg-stone-100 hover:text-stone-800"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        {/* Gövde */}
        <div className="flex-1 space-y-4 overflow-y-auto p-5">
          {/* Mobil Web Sitesi Uyarısı & Hızlı TKGM Bağlantısı */}
          {!initialParcels && (
            <div
              data-testid="tkgm-web-warning"
              className="rounded-2xl border border-amber-300 bg-amber-50 p-3.5 text-xs text-amber-950"
            >
              <div className="flex flex-col gap-2.5 sm:flex-row sm:items-center sm:justify-between">
                <div className="flex items-start gap-2">
                  <AlertTriangle
                    className="mt-0.5 h-4 w-4 shrink-0 text-amber-600"
                    aria-hidden="true"
                  />
                  <p className="leading-relaxed">
                    <strong>Önemli (Mobil):</strong> Parsel dosyasını{' '}
                    <strong>TKGM mobil uygulamasından değil</strong>, telefonun tarayıcısından
                    (Chrome / Safari){' '}
                    <strong className="underline decoration-amber-600">
                      parselsorgu.tkgm.gov.tr web sitesi
                    </strong>{' '}
                    üzerinden indirin. Mobil uygulama dosyaları telefona düzgün
                    kaydetmemektedir.
                  </p>
                </div>
                <a
                  href="https://parselsorgu.tkgm.gov.tr"
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex shrink-0 items-center justify-center gap-1.5 rounded-xl bg-amber-600 px-3 py-2 text-[11px] font-bold text-white shadow-xs transition hover:bg-amber-700"
                >
                  <ExternalLink className="h-3.5 w-3.5" aria-hidden="true" />
                  Web Sitesini Aç
                </a>
              </div>
            </div>
          )}

          {/* TKGM 3 Adım Yardım Rehberi */}
          {!initialParcels && (
            <div className="rounded-2xl border border-emerald-200 bg-emerald-50/70">
              <button
                type="button"
                onClick={() => setShowGuide((prev) => !prev)}
                className="flex w-full items-center justify-between px-4 py-3 text-left text-xs font-semibold text-emerald-900"
              >
                <span className="flex items-center gap-2">
                  <HelpCircle className="h-4 w-4 text-emerald-700" aria-hidden="true" />
                  TKGM Parsel Sorgu web sitesinden dosya nasıl indirilir? (3 Adım)
                </span>
                {showGuide ? (
                  <ChevronUp className="h-4 w-4 text-emerald-700" />
                ) : (
                  <ChevronDown className="h-4 w-4 text-emerald-700" />
                )}
              </button>
              {showGuide && (
                <ol className="space-y-1.5 border-t border-emerald-200/70 px-4 py-3 text-xs leading-relaxed text-emerald-900">
                  <li>
                    <strong>1.</strong> Telefon veya bilgisayar tarayıcısından (mobil uygulama{' '}
                    <strong>değil</strong>){' '}
                    <a
                      href="https://parselsorgu.tkgm.gov.tr"
                      target="_blank"
                      rel="noopener noreferrer"
                      className="font-mono text-[11px] font-bold underline"
                    >
                      parselsorgu.tkgm.gov.tr
                    </a>{' '}
                    web sitesini açıp İl / İlçe / Mahalle / Ada / Parsel bilgisiyle tarlanızı sorgulayın.
                  </li>
                  <li>
                    <strong>2.</strong> Parsel bilgi kartındaki{' '}
                    <strong>İndir (Üç Nokta) &rarr; GeoJSON, KML veya SHAPE (.zip)</strong>{' '}
                    seçeneklerinden birine dokunun.
                  </li>
                  <li>
                    <strong>3.</strong> İndirilen dosyayı aşağıdaki alandan seçin veya sürükleyip
                    bırakın.
                  </li>
                </ol>
              )}
            </div>
          )}

          {/* Dosya Yükleme Alanı */}
          {!initialParcels && (
            <div
              onDragOver={(e) => {
                e.preventDefault();
                setIsDragging(true);
              }}
              onDragLeave={() => setIsDragging(false)}
              onDrop={handleDrop}
              className={[
                'flex flex-col items-center justify-center rounded-2xl border-2 border-dashed p-5 text-center transition',
                isDragging
                  ? 'border-emerald-600 bg-emerald-50'
                  : 'border-stone-300 bg-stone-50 hover:border-emerald-400',
              ].join(' ')}
            >
              <Upload className="h-7 w-7 text-emerald-700" aria-hidden="true" />
              <p className="mt-2 text-sm font-semibold text-stone-800">
                GeoJSON, JSON, KML veya SHAPE (.zip) dosyalarını yükleyin
              </p>
              <p className="mt-0.5 text-xs text-stone-500">
                Birden fazla tarla dosyasını aynı anda seçebilirsiniz
              </p>

              <input
                ref={fileInputRef}
                type="file"
                multiple
                aria-label="GeoJSON, KML veya SHAPE zip dosyası seç"
                onChange={(e) => {
                  if (e.target.files && e.target.files.length > 0) {
                    void processFiles(e.target.files);
                    e.target.value = '';
                  }
                }}
                className="hidden"
              />

              <div className="mt-3.5 flex flex-wrap items-center justify-center gap-2">
                <button
                  type="button"
                  onClick={() => fileInputRef.current?.click()}
                  className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-700 px-4 py-2 text-xs font-semibold text-white transition hover:bg-emerald-800"
                >
                  <Upload className="h-3.5 w-3.5" />
                  Dosya Seç
                </button>
                <button
                  type="button"
                  aria-expanded={showPasteBox}
                  onClick={() => {
                    setShowPasteBox((prev) => !prev);
                    setErrorMsg(null);
                  }}
                  className={[
                    'inline-flex items-center gap-1.5 rounded-xl border px-3.5 py-2 text-xs font-semibold transition',
                    showPasteBox
                      ? 'border-emerald-700 bg-emerald-50 text-emerald-900'
                      : 'border-stone-300 bg-white text-stone-700 hover:bg-stone-100',
                  ].join(' ')}
                >
                  <ClipboardPaste className="h-3.5 w-3.5 text-emerald-700" />
                  GeoJSON / KML Metni Yapıştır
                </button>
                <button
                  type="button"
                  onClick={handleLoadSample}
                  className="inline-flex items-center gap-1.5 rounded-xl border border-amber-300 bg-amber-50 px-3.5 py-2 text-xs font-semibold text-amber-900 transition hover:bg-amber-100"
                >
                  <Sparkles className="h-3.5 w-3.5 text-amber-600" />
                  Örnek TKGM Parseli Dene
                </button>
              </div>
            </div>
          )}

          {/* Metin Yapıştır Alanı */}
          {!initialParcels && showPasteBox && (
            <div className="space-y-2.5 rounded-2xl border border-emerald-200 bg-emerald-50/40 p-4">
              <label
                htmlFor="geojson-paste-textarea"
                className="block text-xs font-bold text-stone-800"
              >
                GeoJSON veya KML Metnini Yapıştırın
              </label>
              <textarea
                id="geojson-paste-textarea"
                aria-label="GeoJSON veya KML metni"
                rows={5}
                value={pastedText}
                onChange={(e) => setPastedText(e.target.value)}
                placeholder='{"type":"FeatureCollection","features":[...]} veya <kml>...</kml>'
                className="w-full rounded-xl border border-stone-300 bg-white p-3 font-mono text-xs text-stone-800 placeholder:text-stone-400 focus:border-emerald-600 focus:outline-none focus:ring-2 focus:ring-emerald-600/20"
              />
              <div className="flex flex-wrap items-center justify-end gap-2">
                <button
                  type="button"
                  onClick={() => {
                    setPastedText('');
                    setShowPasteBox(false);
                  }}
                  className="rounded-xl border border-stone-300 bg-white px-3.5 py-1.5 text-xs font-semibold text-stone-700 hover:bg-stone-100"
                >
                  Kapat
                </button>
                <button
                  type="button"
                  disabled={!pastedText.trim()}
                  onClick={handleParsePastedText}
                  className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-700 px-4 py-1.5 text-xs font-semibold text-white shadow-xs transition hover:bg-emerald-800 disabled:cursor-not-allowed disabled:opacity-45"
                >
                  <ClipboardPaste className="h-3.5 w-3.5" />
                  Metni Çözümle ve Ekle
                </button>
              </div>
            </div>
          )}

          {/* Hata ve Uyarılar */}
          {errorMsg && (
            <div
              role="alert"
              className="flex items-start gap-2 rounded-xl border border-red-200 bg-red-50 px-3.5 py-2.5 text-xs text-red-800"
            >
              <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-red-600" />
              <span>{errorMsg}</span>
            </div>
          )}

          {warnings.length > 0 && (
            <div className="rounded-xl border border-amber-200 bg-amber-50 px-3.5 py-2.5 text-xs text-amber-900">
              {warnings.map((w, i) => (
                <p key={i}>• {w}</p>
              ))}
            </div>
          )}

          {/* Ayrıştırılan Tarlalar Özelleştirme Listesi */}
          {drafts.length > 0 && (
            <div className="space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <p className="flex items-center gap-1.5 text-xs font-bold uppercase tracking-wider text-emerald-800">
                  <CheckCircle2 className="h-4 w-4" />
                  {drafts.length} Parsel Hazır — İsim ve Detayları Düzenleyin
                </p>
                {drafts.length > visibleDrafts.length && (
                  <span className="text-[11px] font-medium text-stone-500">
                    İlk {visibleDrafts.length} / {drafts.length} gösteriliyor (kaydederken tümü
                    aktarılır)
                  </span>
                )}
              </div>

              {visibleDrafts.map((draft) => (
                <DraftParcelCard
                  key={draft.tempId}
                  draft={draft}
                  onUpdate={updateDraft}
                  onRemove={removeDraft}
                />
              ))}

              {remainingDraftCount > 0 && (
                <div className="flex flex-wrap items-center justify-center gap-2 pt-1">
                  <button
                    type="button"
                    data-testid="import-load-more"
                    onClick={() =>
                      setVisibleDraftCount((c) => c + IMPORT_DRAFTS_PAGE_SIZE)
                    }
                    className="rounded-xl border border-stone-300 bg-white px-4 py-2 text-xs font-semibold text-stone-700 transition hover:bg-stone-100"
                  >
                    Daha Fazla Parsel Göster (
                    {Math.min(remainingDraftCount, IMPORT_DRAFTS_PAGE_SIZE)} /{' '}
                    {remainingDraftCount} kalan)
                  </button>
                  <button
                    type="button"
                    onClick={() => setVisibleDraftCount(drafts.length)}
                    className="rounded-xl border border-emerald-200 bg-emerald-50 px-3.5 py-2 text-xs font-semibold text-emerald-800 transition hover:bg-emerald-100"
                  >
                    Tümünü Göster ({drafts.length})
                  </button>
                </div>
              )}
            </div>
          )}
        </div>

        {/* Alt Aksiyon Çubuğu */}
        <div className="flex items-center justify-end gap-2.5 border-t border-stone-200 bg-stone-50 px-5 py-3.5">
          <button
            type="button"
            onClick={onClose}
            className="rounded-xl border border-stone-300 bg-white px-4 py-2 text-xs font-semibold text-stone-700 transition hover:bg-stone-100"
          >
            Vazgeç
          </button>
          <button
            type="button"
            disabled={drafts.length === 0}
            onClick={handleConfirmSave}
            className="rounded-xl bg-emerald-700 px-5 py-2 text-xs font-semibold text-white shadow-xs transition hover:bg-emerald-800 disabled:cursor-not-allowed disabled:opacity-45"
          >
            {drafts.length > 0
              ? `${drafts.length} Tarlayı Haritaya Kaydet`
              : 'Haritaya Kaydet'}
          </button>
        </div>
      </div>
    </div>
  );
}
