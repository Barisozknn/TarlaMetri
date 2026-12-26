import { useEffect, useMemo, useState } from 'react';
import {
  X,
  Camera,
  Columns2,
  LayoutGrid,
  Calendar,
  MapPin,
  Plus,
} from 'lucide-react';
import { ACTIVITY_TYPE_META, PHOTO_TAG_OPTIONS } from '../../constants/fertilizers';
import {
  resolvePhotoSrc,
  useActivityPhotoUrls,
  type PhotoRefItem,
} from '../../hooks/useActivityPhotoUrls';
import type { CropSeason, Field, FieldActivity, FieldPhoto, PhotoTag } from '../../types';

interface PhotoCompareModalProps {
  open: boolean;
  fields: Field[];
  seasons: CropSeason[];
  activities: FieldActivity[];
  initialFieldId?: string | null;
  onClose: () => void;
  onAddPhotoObservation?: (fieldId?: string) => void;
}

interface IndexedFieldPhoto {
  key: string;
  photo: FieldPhoto;
  activity: FieldActivity;
  fieldId: string;
  fieldName: string;
  seasonId?: string;
  seasonLabel: string;
  cropName?: string;
  date: string;
  activityLabel: string;
}

const PHOTO_GALLERY_PAGE_SIZE = 24;

export function PhotoCompareModal({
  open,
  fields,
  seasons,
  activities,
  initialFieldId = null,
  onClose,
  onAddPhotoObservation,
}: PhotoCompareModalProps) {
  const [fieldFilter, setFieldFilter] = useState<string>('all');
  const [seasonFilter, setSeasonFilter] = useState<string>('all');
  const [tagFilter, setTagFilter] = useState<'all' | PhotoTag>('all');
  const [viewMode, setViewMode] = useState<'gallery' | 'compare'>('gallery');
  const [visibleCount, setVisibleCount] = useState(PHOTO_GALLERY_PAGE_SIZE);
  const [leftKey, setLeftKey] = useState<string>('');
  const [rightKey, setRightKey] = useState<string>('');
  const [lightboxPhoto, setLightboxPhoto] = useState<IndexedFieldPhoto | null>(null);

  useEffect(() => {
    if (!open) return;
    setFieldFilter(initialFieldId || 'all');
    setSeasonFilter('all');
    setTagFilter('all');
    setViewMode('gallery');
    setVisibleCount(PHOTO_GALLERY_PAGE_SIZE);
    setLightboxPhoto(null);
  }, [open, initialFieldId]);

  useEffect(() => {
    setVisibleCount(PHOTO_GALLERY_PAGE_SIZE);
  }, [fieldFilter, seasonFilter, tagFilter]);

  useEffect(() => {
    if (!open) return;
    const handleKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        if (lightboxPhoto) {
          setLightboxPhoto(null);
        } else {
          onClose();
        }
      }
    };
    window.addEventListener('keydown', handleKey);
    return () => window.removeEventListener('keydown', handleKey);
  }, [open, lightboxPhoto, onClose]);

  const fieldMap = useMemo(() => new Map(fields.map((f) => [f.id, f])), [fields]);
  const seasonMap = useMemo(() => new Map(seasons.map((s) => [s.id, s])), [seasons]);

  const allPhotos: IndexedFieldPhoto[] = useMemo(() => {
    const items: IndexedFieldPhoto[] = [];
    for (const act of activities) {
      if (!act.photos || act.photos.length === 0) continue;
      const field = fieldMap.get(act.fieldId);
      const season = act.seasonId ? seasonMap.get(act.seasonId) : undefined;
      for (const photo of act.photos) {
        items.push({
          key: `${act.id}:${photo.id}`,
          photo,
          activity: act,
          fieldId: act.fieldId,
          fieldName: field?.customName ?? 'Tarla',
          seasonId: act.seasonId,
          seasonLabel: season?.seasonLabel ?? act.date.slice(0, 4),
          cropName: season?.cropName ?? field?.currentCrop,
          date: act.date.slice(0, 10),
          activityLabel: ACTIVITY_TYPE_META[act.activityType].label,
        });
      }
    }
    return items.sort((a, b) => b.date.localeCompare(a.date));
  }, [activities, fieldMap, seasonMap]);

  const filteredPhotos = useMemo(() => {
    return allPhotos.filter((item) => {
      if (fieldFilter !== 'all' && item.fieldId !== fieldFilter) return false;
      if (seasonFilter !== 'all' && item.seasonLabel !== seasonFilter) return false;
      if (tagFilter !== 'all' && (item.photo.tag ?? 'Genel Gözlem') !== tagFilter) {
        return false;
      }
      return true;
    });
  }, [allPhotos, fieldFilter, seasonFilter, tagFilter]);

  const availableSeasonLabels = useMemo(() => {
    const set = new Set<string>();
    for (const item of allPhotos) {
      if (fieldFilter === 'all' || item.fieldId === fieldFilter) {
        set.add(item.seasonLabel);
      }
    }
    return Array.from(set).sort((a, b) => b.localeCompare(a));
  }, [allPhotos, fieldFilter]);

  useEffect(() => {
    if (filteredPhotos.length === 0) {
      setLeftKey('');
      setRightKey('');
      return;
    }
    if (!filteredPhotos.some((p) => p.key === leftKey)) {
      setLeftKey(filteredPhotos[0].key);
    }
    if (!filteredPhotos.some((p) => p.key === rightKey)) {
      setRightKey(filteredPhotos[Math.min(1, filteredPhotos.length - 1)].key);
    }
  }, [filteredPhotos, leftKey, rightKey]);

  const visibleGalleryPhotos = useMemo(
    () => filteredPhotos.slice(0, visibleCount),
    [filteredPhotos, visibleCount],
  );

  const leftPhoto = filteredPhotos.find((p) => p.key === leftKey) ?? filteredPhotos[0];
  const rightPhoto =
    filteredPhotos.find((p) => p.key === rightKey) ??
    filteredPhotos[Math.min(1, filteredPhotos.length - 1)];

  const activePhotoRefs = useMemo<PhotoRefItem[]>(() => {
    if (!open) return [];
    const refs: PhotoRefItem[] = [];
    if (viewMode === 'gallery') {
      for (const item of visibleGalleryPhotos) {
        refs.push({
          activityId: item.activity.id,
          fieldId: item.activity.fieldId,
          photo: item.photo,
        });
      }
    } else {
      if (leftPhoto) {
        refs.push({
          activityId: leftPhoto.activity.id,
          fieldId: leftPhoto.activity.fieldId,
          photo: leftPhoto.photo,
        });
      }
      if (rightPhoto) {
        refs.push({
          activityId: rightPhoto.activity.id,
          fieldId: rightPhoto.activity.fieldId,
          photo: rightPhoto.photo,
        });
      }
    }
    if (lightboxPhoto) {
      refs.push({
        activityId: lightboxPhoto.activity.id,
        fieldId: lightboxPhoto.activity.fieldId,
        photo: lightboxPhoto.photo,
      });
    }
    return refs;
  }, [open, viewMode, visibleGalleryPhotos, leftPhoto, rightPhoto, lightboxPhoto]);

  const loadedPhotoUrls = useActivityPhotoUrls(activePhotoRefs);

  if (!open) return null;

  const actionableFields = fields.filter((f) => f.ownershipType !== 'neighbor');

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="photo-journal-title"
      data-testid="photo-compare-modal"
      onClick={onClose}
      className="fixed inset-0 z-50 flex items-center justify-center bg-stone-950/65 p-3 backdrop-blur-xs sm:p-5"
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="flex max-h-[93dvh] w-full max-w-5xl flex-col overflow-hidden rounded-3xl border border-stone-200 bg-white shadow-2xl"
      >
        {/* Başlık */}
        <div
          data-testid="photo-journal-header"
          className="flex flex-nowrap items-start justify-between gap-2 border-b border-stone-200 px-4 py-3.5 sm:items-center sm:px-5 sm:py-4"
        >
          <div className="flex min-w-0 flex-1 items-start gap-2.5 sm:items-center">
            <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-teal-100 text-teal-800">
              <Camera className="h-5 w-5" aria-hidden="true" />
            </div>
            <div className="min-w-0">
              <h2
                id="photo-journal-title"
                className="text-base font-bold text-stone-900 sm:text-lg"
              >
                Tarla Fotoğraf &amp; Gözlem Günlüğü
              </h2>
              <p className="text-xs text-stone-500">
                Toplam {allPhotos.length} fotoğraf • Sezonlar ve gözlem etiketlerine göre görsel kıyaslama
              </p>
            </div>
          </div>

          <div className="flex shrink-0 items-center gap-2">
            {onAddPhotoObservation && (
              <button
                type="button"
                onClick={() => {
                  onClose();
                  onAddPhotoObservation(
                    fieldFilter !== 'all' ? fieldFilter : undefined,
                  );
                }}
                className="hidden items-center gap-1.5 rounded-xl bg-teal-700 px-3 py-2 text-xs font-semibold text-white shadow-xs transition hover:bg-teal-800 sm:inline-flex"
              >
                <Plus className="h-3.5 w-3.5" />
                Fotoğraf Ekle
              </button>
            )}
            <button
              type="button"
              onClick={onClose}
              aria-label="Fotoğraf günlüğünü kapat"
              className="shrink-0 rounded-xl p-2 text-stone-400 hover:bg-stone-100 hover:text-stone-700"
            >
              <X className="h-5 w-5" />
            </button>
          </div>
        </div>

        {/* Filtreler ve Mod Değiştirici */}
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-stone-100 bg-stone-50 px-4 py-3 sm:px-5">
          <div className="flex flex-wrap items-center gap-2">
            <select
              aria-label="Fotoğraf tarla filtresi"
              value={fieldFilter}
              onChange={(e) => {
                setFieldFilter(e.target.value);
                setSeasonFilter('all');
              }}
              className="h-8 rounded-xl border border-stone-300 bg-white px-2.5 text-xs font-semibold text-stone-700"
            >
              <option value="all">Tüm Tarlalar</option>
              {actionableFields.map((f) => (
                <option key={f.id} value={f.id}>
                  {f.customName}
                </option>
              ))}
            </select>

            <select
              aria-label="Fotoğraf sezon filtresi"
              value={seasonFilter}
              onChange={(e) => setSeasonFilter(e.target.value)}
              className="h-8 rounded-xl border border-stone-300 bg-white px-2.5 text-xs font-semibold text-stone-700"
            >
              <option value="all">Tüm Sezonlar</option>
              {availableSeasonLabels.map((lbl) => (
                <option key={lbl} value={lbl}>
                  {lbl}
                </option>
              ))}
            </select>

            <select
              aria-label="Fotoğraf etiket filtresi"
              value={tagFilter}
              onChange={(e) => setTagFilter(e.target.value as 'all' | PhotoTag)}
              className="h-8 rounded-xl border border-stone-300 bg-white px-2.5 text-xs font-semibold text-stone-700"
            >
              <option value="all">Tüm Etiketler</option>
              {PHOTO_TAG_OPTIONS.map((tag) => (
                <option key={tag} value={tag}>
                  {tag}
                </option>
              ))}
            </select>
          </div>

          <div className="flex w-full flex-wrap items-center justify-between gap-2 sm:w-auto">
            {onAddPhotoObservation && (
              <button
                type="button"
                onClick={() => {
                  onClose();
                  onAddPhotoObservation(
                    fieldFilter !== 'all' ? fieldFilter : undefined,
                  );
                }}
                className="inline-flex items-center gap-1.5 rounded-xl bg-teal-700 px-3 py-1.5 text-xs font-semibold text-white shadow-xs transition hover:bg-teal-800 sm:hidden"
              >
                <Plus className="h-3.5 w-3.5" />
                Fotoğraf Ekle
              </button>
            )}

            <div className="inline-flex overflow-hidden rounded-xl border border-stone-300 bg-white p-0.5 text-xs font-semibold">
              <button
                type="button"
                onClick={() => setViewMode('gallery')}
                className={[
                  'inline-flex items-center gap-1 rounded-lg px-2.5 py-1 transition',
                  viewMode === 'gallery'
                    ? 'bg-teal-700 text-white'
                    : 'text-stone-600 hover:bg-stone-100',
                ].join(' ')}
              >
                <LayoutGrid className="h-3.5 w-3.5" />
                Galeri
              </button>
              <button
                type="button"
                disabled={filteredPhotos.length < 2}
                onClick={() => setViewMode('compare')}
                className={[
                  'inline-flex items-center gap-1 rounded-lg px-2.5 py-1 transition disabled:opacity-40',
                  viewMode === 'compare'
                    ? 'bg-teal-700 text-white'
                    : 'text-stone-600 hover:bg-stone-100',
                ].join(' ')}
              >
                <Columns2 className="h-3.5 w-3.5" />
                Yan Yana Kıyasla
              </button>
            </div>
          </div>
        </div>

        {/* İçerik */}
        <div className="flex-1 overflow-y-auto p-5">
          {filteredPhotos.length === 0 ? (
            <div className="flex flex-col items-center justify-center rounded-2xl border border-dashed border-stone-300 bg-stone-50 px-6 py-12 text-center">
              <Camera className="h-8 w-8 text-teal-600" />
              <p className="mt-3 text-sm font-bold text-stone-800">
                {allPhotos.length === 0
                  ? 'Henüz tarla fotoğrafı eklenmemiş'
                  : 'Seçilen filtrelere uygun fotoğraf bulunamadı'}
              </p>
              <p className="mt-1 max-w-md text-xs text-stone-500">
                İşlemlerinize veya doğrudan &quot;Gözlem / Fotoğraf&quot; kaydına telefon
                kameranızla fotoğraf ekleyerek çıkış, hastalık ve hasat gelişimini sezonlar
                arası kıyaslayabilirsiniz.
              </p>
            </div>
          ) : viewMode === 'gallery' ? (
            <div className="space-y-4">
              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
                {visibleGalleryPhotos.map((item) => {
                  const imgSrc = resolvePhotoSrc(
                    item.activity.id,
                    item.photo,
                    loadedPhotoUrls,
                  );
                  return (
                    <article
                      key={item.key}
                      data-testid="photo-gallery-card"
                      onClick={() => setLightboxPhoto(item)}
                      className="group cursor-pointer overflow-hidden rounded-2xl border border-stone-200 bg-white shadow-xs transition hover:border-teal-400 hover:shadow-md"
                    >
                      <div className="relative h-48 w-full overflow-hidden bg-stone-100">
                        {imgSrc && (
                          <img
                            src={imgSrc}
                            alt={item.photo.caption || item.photo.tag || item.fieldName}
                            loading="lazy"
                            decoding="async"
                            className="h-full w-full object-cover transition duration-200 group-hover:scale-105"
                          />
                        )}
                        <span className="absolute left-2.5 top-2.5 rounded-full bg-stone-950/75 px-2.5 py-0.5 text-[10px] font-bold text-white backdrop-blur-xs">
                          {item.photo.tag ?? 'Genel Gözlem'}
                        </span>
                        <span className="absolute bottom-2 right-2 rounded-lg bg-stone-950/75 px-2 py-0.5 text-[10px] font-semibold text-amber-300">
                          {item.seasonLabel}
                        </span>
                      </div>
                      <div className="p-3">
                        <div className="flex items-center justify-between gap-2 text-xs">
                          <span className="flex items-center gap-1 truncate font-bold text-stone-900">
                            <MapPin className="h-3 w-3 shrink-0 text-teal-700" />
                            {item.fieldName}
                          </span>
                          <span className="flex shrink-0 items-center gap-1 text-[11px] text-stone-500">
                            <Calendar className="h-3 w-3" />
                            {new Date(item.date).toLocaleDateString('tr-TR')}
                          </span>
                        </div>
                        <p className="mt-1 text-[11px] font-medium text-stone-600">
                          {item.activityLabel}
                          {item.cropName ? ` • ${item.cropName}` : ''}
                        </p>
                        {(item.photo.caption || item.activity.notes) && (
                          <p className="mt-1 line-clamp-2 text-[11px] text-stone-500">
                            {item.photo.caption || item.activity.notes}
                          </p>
                        )}
                      </div>
                    </article>
                  );
                })}
              </div>

              {filteredPhotos.length > visibleCount && (
                <div className="flex flex-wrap items-center justify-center gap-2 pt-1">
                  <button
                    type="button"
                    data-testid="photo-gallery-load-more-btn"
                    onClick={() => setVisibleCount((c) => c + PHOTO_GALLERY_PAGE_SIZE)}
                    className="rounded-xl border border-teal-300 bg-teal-50 px-4 py-2 text-xs font-bold text-teal-900 transition hover:bg-teal-100"
                  >
                    Daha Fazla Fotoğraf Göster ({filteredPhotos.length - visibleCount} kaldı)
                  </button>
                </div>
              )}
            </div>
          ) : (
            <div data-testid="photo-compare-view" className="grid grid-cols-1 gap-4 md:grid-cols-2">
              {[
                { label: '1. Fotoğraf (Sol)', selected: leftPhoto, value: leftKey, onSelect: setLeftKey },
                { label: '2. Fotoğraf (Sağ)', selected: rightPhoto, value: rightKey, onSelect: setRightKey },
              ].map((slot) => (
                <div
                  key={slot.label}
                  className="flex flex-col overflow-hidden rounded-2xl border border-stone-200 bg-stone-50/70"
                >
                  <div className="border-b border-stone-200 bg-white p-3">
                    <label className="block text-[10px] font-bold uppercase text-stone-500">
                      {slot.label}
                    </label>
                    <select
                      aria-label={slot.label}
                      value={slot.value}
                      onChange={(e) => slot.onSelect(e.target.value)}
                      className="mt-1 h-9 w-full rounded-xl border border-stone-300 bg-white px-2.5 text-xs font-semibold text-stone-800"
                    >
                      {filteredPhotos.map((p) => (
                        <option key={p.key} value={p.key}>
                          {new Date(p.date).toLocaleDateString('tr-TR')} • {p.seasonLabel} •{' '}
                          {p.fieldName} ({p.photo.tag ?? 'Genel Gözlem'})
                        </option>
                      ))}
                    </select>
                  </div>
                  {slot.selected && (() => {
                    const compareImgSrc = resolvePhotoSrc(
                      slot.selected.activity.id,
                      slot.selected.photo,
                      loadedPhotoUrls,
                    );
                    return (
                      <>
                        {compareImgSrc ? (
                          <img
                            src={compareImgSrc}
                            alt={slot.selected.photo.caption || slot.selected.fieldName}
                            loading="lazy"
                            decoding="async"
                            onClick={() => setLightboxPhoto(slot.selected!)}
                            className="h-64 w-full cursor-pointer bg-stone-200 object-cover sm:h-72"
                          />
                        ) : (
                          <div className="flex h-64 w-full items-center justify-center bg-stone-200 text-xs text-stone-500 sm:h-72">
                            Fotoğraf yükleniyor...
                          </div>
                        )}
                      <div className="p-3 text-xs">
                        <p className="font-bold text-stone-900">
                          {slot.selected.fieldName} • {slot.selected.seasonLabel}
                        </p>
                        <p className="mt-0.5 text-[11px] text-stone-600">
                          {new Date(slot.selected.date).toLocaleDateString('tr-TR')} •{' '}
                          {slot.selected.photo.tag ?? 'Genel Gözlem'}
                          {slot.selected.cropName ? ` • ${slot.selected.cropName}` : ''}
                        </p>
                        {(slot.selected.photo.caption || slot.selected.activity.notes) && (
                          <p className="mt-1 text-[11px] text-stone-500">
                            {slot.selected.photo.caption || slot.selected.activity.notes}
                          </p>
                        )}
                      </div>
                      </>
                    );
                  })()}
                </div>
              ))}
            </div>
          )}
        </div>
      </div>

      {/* Tam Ekran Önizleme (Lightbox) */}
      {lightboxPhoto && (
        <div
          onClick={(e) => {
            e.stopPropagation();
            setLightboxPhoto(null);
          }}
          className="fixed inset-0 z-60 flex flex-col items-center justify-center bg-stone-950/90 p-4"
        >
          <button
            type="button"
            onClick={() => setLightboxPhoto(null)}
            aria-label="Tam ekran fotoğrafı kapat"
            className="absolute right-4 top-4 rounded-xl bg-white/15 p-2 text-white hover:bg-white/25"
          >
            <X className="h-5 w-5" />
          </button>
          {(() => {
            const lightboxImgSrc = resolvePhotoSrc(
              lightboxPhoto.activity.id,
              lightboxPhoto.photo,
              loadedPhotoUrls,
            );
            return lightboxImgSrc ? (
              <img
                src={lightboxImgSrc}
                alt={lightboxPhoto.photo.caption || lightboxPhoto.fieldName}
                onClick={(e) => e.stopPropagation()}
                className="max-h-[80dvh] max-w-full rounded-2xl object-contain shadow-2xl"
              />
            ) : (
              <div className="flex h-48 w-64 items-center justify-center rounded-2xl bg-stone-800 text-xs text-stone-300">
                Fotoğraf yükleniyor...
              </div>
            );
          })()}
          <div className="mt-3 text-center text-xs text-white">
            <p className="font-bold">
              {lightboxPhoto.fieldName} — {lightboxPhoto.seasonLabel} (
              {new Date(lightboxPhoto.date).toLocaleDateString('tr-TR')})
            </p>
            <p className="mt-0.5 text-stone-300">
              {lightboxPhoto.photo.tag ?? 'Genel Gözlem'}
              {lightboxPhoto.photo.caption ? ` • ${lightboxPhoto.photo.caption}` : ''}
            </p>
          </div>
        </div>
      )}
    </div>
  );
}
