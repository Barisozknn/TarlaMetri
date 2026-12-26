import { useMemo, useRef, useState } from 'react';
import { Camera, ImagePlus, Trash2, Loader2, AlertCircle } from 'lucide-react';
import { PHOTO_TAG_OPTIONS } from '../../constants/fertilizers';
import {
  resolvePhotoSrc,
  useActivityPhotoUrls,
} from '../../hooks/useActivityPhotoUrls';
import type { FieldPhoto, PhotoTag } from '../../types';
import {
  MAX_PHOTOS_PER_ACTIVITY,
  MAX_TOTAL_ACTIVITY_PHOTOS_BYTES,
  compressImageFile,
  estimatePhotosTotalBytes,
} from '../../utils/imageCompressor';
import { CLOUD_SCHEMA_LIMITS } from '../../utils/cloudSchemaLimits';
import {
  captureNativePhotoFiles,
  isNativeApp,
} from '../../utils/nativePlatform';

interface PhotoPickerFieldProps {
  photos: FieldPhoto[];
  onChange: (next: FieldPhoto[]) => void;
  defaultTag?: PhotoTag;
  activityId?: string;
}

function createPhotoId(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID();
  }
  return `photo-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
}

export function PhotoPickerField({
  photos,
  onChange,
  defaultTag = 'Genel Gözlem',
  activityId,
}: PhotoPickerFieldProps) {
  const cameraInputRef = useRef<HTMLInputElement>(null);
  const galleryInputRef = useRef<HTMLInputElement>(null);
  const [processing, setProcessing] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const effectiveActivityId = activityId ?? '__draft__';
  const photoRefs = useMemo(
    () =>
      photos
        .filter((p) => !p.dataUrl && Boolean(p.storageUrl))
        .map((photo) => ({ activityId: effectiveActivityId, photo })),
    [effectiveActivityId, photos],
  );
  const loadedPhotoUrls = useActivityPhotoUrls(photoRefs);

  const remainingSlots = Math.max(0, MAX_PHOTOS_PER_ACTIVITY - photos.length);

  const handleFilesArray = async (inputFiles: File[]) => {
    if (inputFiles.length === 0) return;
    setErrorMsg(null);

    if (remainingSlots <= 0) {
      setErrorMsg(`Bir kayda en fazla ${MAX_PHOTOS_PER_ACTIVITY} fotoğraf eklenebilir.`);
      return;
    }

    const files = inputFiles.slice(0, remainingSlots);
    setProcessing(true);
    try {
      const added: FieldPhoto[] = [];
      for (const file of files) {
        const dataUrl = await compressImageFile(file);
        const candidate: FieldPhoto = {
          id: createPhotoId(),
          dataUrl,
          tag: defaultTag,
          takenAt: new Date().toISOString(),
        };
        if (
          estimatePhotosTotalBytes([...photos, ...added, candidate]) >
          MAX_TOTAL_ACTIVITY_PHOTOS_BYTES
        ) {
          setErrorMsg(
            'Bu kayıttaki fotoğrafların toplam boyutu bulut sınırına ulaştı. Daha fazla fotoğraf eklemek için yeni bir gözlem kaydı oluşturun.',
          );
          break;
        }
        added.push(candidate);
      }
      if (added.length > 0) {
        onChange([...photos, ...added]);
      }
    } catch (err) {
      setErrorMsg(
        err instanceof Error ? err.message : 'Fotoğraf işlenirken hata oluştu.',
      );
    } finally {
      setProcessing(false);
    }
  };

  const handleFilesSelected = async (fileList: FileList | null) => {
    if (!fileList || fileList.length === 0) return;
    await handleFilesArray(Array.from(fileList));
  };

  const handlePickTrigger = async (source: 'camera' | 'gallery') => {
    if (!isNativeApp()) {
      if (source === 'camera') {
        cameraInputRef.current?.click();
      } else {
        galleryInputRef.current?.click();
      }
      return;
    }

    setErrorMsg(null);
    setProcessing(true);
    try {
      const nativeFiles = await captureNativePhotoFiles(source, remainingSlots);
      if (nativeFiles && nativeFiles.length > 0) {
        await handleFilesArray(nativeFiles);
      }
    } catch (err) {
      setErrorMsg(
        err instanceof Error ? err.message : 'Fotoğraf alınırken hata oluştu.',
      );
    } finally {
      setProcessing(false);
    }
  };

  const updatePhoto = (id: string, patch: Partial<FieldPhoto>) => {
    onChange(photos.map((p) => (p.id === id ? { ...p, ...patch } : p)));
  };

  const removePhoto = (id: string) => {
    onChange(photos.filter((p) => p.id !== id));
  };

  return (
    <div
      data-testid="photo-picker-field"
      className="space-y-2.5 rounded-2xl border border-teal-200/80 bg-teal-50/35 p-3.5"
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <p className="text-xs font-bold text-stone-800">
            Tarla Fotoğrafları ({photos.length}/{MAX_PHOTOS_PER_ACTIVITY})
          </p>
          <p className="text-[11px] text-stone-500">
            Çıkış durumu, hastalık/zararlı veya don/dolu görüntüsü ekleyin (otomatik sıkıştırılır)
          </p>
        </div>

        {remainingSlots > 0 && (
          <div className="flex flex-wrap items-center gap-1.5">
            <input
              ref={cameraInputRef}
              type="file"
              accept="image/*"
              capture="environment"
              aria-label="Kamera ile fotoğraf çek"
              onChange={(e) => {
                void handleFilesSelected(e.target.files);
                e.target.value = '';
              }}
              className="hidden"
            />
            <input
              ref={galleryInputRef}
              type="file"
              accept="image/*"
              multiple
              aria-label="Galeriden fotoğraf seç"
              onChange={(e) => {
                void handleFilesSelected(e.target.files);
                e.target.value = '';
              }}
              className="hidden"
            />
            <button
              type="button"
              disabled={processing}
              onClick={() => void handlePickTrigger('camera')}
              className="inline-flex items-center gap-1.5 rounded-xl bg-teal-700 px-3 py-1.5 text-xs font-semibold text-white shadow-xs transition hover:bg-teal-800 disabled:opacity-50"
            >
              {processing ? (
                <Loader2 className="h-3.5 w-3.5 animate-spin" />
              ) : (
                <Camera className="h-3.5 w-3.5" />
              )}
              Kamera
            </button>
            <button
              type="button"
              disabled={processing}
              onClick={() => void handlePickTrigger('gallery')}
              className="inline-flex items-center gap-1.5 rounded-xl border border-teal-300 bg-white px-3 py-1.5 text-xs font-semibold text-teal-900 transition hover:bg-teal-50 disabled:opacity-50"
            >
              <ImagePlus className="h-3.5 w-3.5" />
              Galeri
            </button>
          </div>
        )}
      </div>

      {errorMsg && (
        <div
          role="alert"
          className="flex items-start gap-1.5 rounded-xl border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-800"
        >
          <AlertCircle className="mt-0.5 h-3.5 w-3.5 shrink-0 text-red-600" />
          <span>{errorMsg}</span>
        </div>
      )}

      {photos.length > 0 && (
        <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-3">
          {photos.map((photo) => (
            <div
              key={photo.id}
              data-testid="photo-picker-item"
              className="overflow-hidden rounded-xl border border-stone-200 bg-white shadow-xs"
            >
              <div className="relative h-28 w-full bg-stone-100">
                {(() => {
                  const imgSrc = resolvePhotoSrc(
                    effectiveActivityId,
                    photo,
                    loadedPhotoUrls,
                  );
                  return imgSrc ? (
                    <img
                      src={imgSrc}
                      alt={photo.caption || photo.tag || 'Tarla fotoğrafı'}
                      loading="lazy"
                      decoding="async"
                      className="h-full w-full object-cover"
                    />
                  ) : (
                    <div className="flex h-full w-full items-center justify-center text-[11px] text-stone-400">
                      Yükleniyor...
                    </div>
                  );
                })()}
                <button
                  type="button"
                  onClick={() => removePhoto(photo.id)}
                  aria-label="Fotoğrafı kaldır"
                  className="absolute right-1.5 top-1.5 rounded-lg bg-stone-950/70 p-1.5 text-white transition hover:bg-red-600"
                >
                  <Trash2 className="h-3.5 w-3.5" />
                </button>
              </div>
              <div className="space-y-1.5 p-2">
                <select
                  aria-label="Fotoğraf etiketi"
                  value={photo.tag ?? 'Genel Gözlem'}
                  onChange={(e) =>
                    updatePhoto(photo.id, { tag: e.target.value as PhotoTag })
                  }
                  className="h-8 w-full rounded-lg border border-stone-200 bg-stone-50 px-2 text-[11px] font-semibold text-stone-800 focus:border-teal-600 focus:outline-none"
                >
                  {PHOTO_TAG_OPTIONS.map((tag) => (
                    <option key={tag} value={tag}>
                      {tag}
                    </option>
                  ))}
                </select>
                <input
                  type="text"
                  maxLength={CLOUD_SCHEMA_LIMITS.PHOTO_CAPTION_MAX}
                  aria-label="Fotoğraf açıklaması"
                  value={photo.caption ?? ''}
                  onChange={(e) =>
                    updatePhoto(photo.id, { caption: e.target.value || undefined })
                  }
                  placeholder="Kısa açıklama..."
                  className="h-8 w-full rounded-lg border border-stone-200 bg-white px-2 text-[11px] text-stone-700 focus:border-teal-600 focus:outline-none"
                />
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
