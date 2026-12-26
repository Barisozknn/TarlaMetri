import { useEffect, useMemo, useState } from 'react';
import {
  X,
  Calendar,
  MapPin,
  Sprout,
  PauseCircle,
  FileText,
  Pencil,
  Trash2,
  FlaskConical,
  Wallet,
  TrendingUp,
  AlertTriangle,
  Camera,
} from 'lucide-react';
import { isFallowCrop } from '../../constants/crops';
import { ACTIVITY_TYPE_META } from '../../constants/fertilizers';
import {
  resolvePhotoSrc,
  useActivityPhotoUrls,
  type PhotoRefItem,
} from '../../hooks/useActivityPhotoUrls';
import type { FieldActivity, FieldPhoto } from '../../types';
import type { UnifiedTimelineEntry } from '../../utils/historyFilter';
import { ConfirmDeleteModal } from '../common/ConfirmDeleteModal';

interface ActivityDetailModalProps {
  entry: UnifiedTimelineEntry | null;
  onClose: () => void;
  onEditActivity?: (activity: FieldActivity) => void;
  onDeleteActivity?: (activityId: string) => void;
  onDeleteSoilAnalysis?: (analysisId: string) => void;
}

function getPhiSafeDateText(dateStr: string, phiDays?: number): string | null {
  if (!phiDays || phiDays <= 0) return null;
  const [y, m, d] = dateStr.slice(0, 10).split('-').map(Number);
  if (!y || !m || !d) return null;
  const safe = new Date(y, m - 1, d);
  safe.setDate(safe.getDate() + Math.ceil(phiDays));
  return safe.toLocaleDateString('tr-TR');
}

export function ActivityDetailModal({
  entry,
  onClose,
  onEditActivity,
  onDeleteActivity,
  onDeleteSoilAnalysis,
}: ActivityDetailModalProps) {
  const [zoomedPhoto, setZoomedPhoto] = useState<FieldPhoto | null>(null);
  const [confirmDeleteOpen, setConfirmDeleteOpen] = useState(false);

  const detailPhotoRefs = useMemo<PhotoRefItem[]>(() => {
    const rawAct = entry?.rawActivity;
    if (!rawAct?.photos || rawAct.photos.length === 0) return [];
    return rawAct.photos.map((photo) => ({
      activityId: rawAct.id,
      fieldId: rawAct.fieldId,
      photo,
    }));
  }, [entry?.rawActivity]);

  const loadedPhotoUrls = useActivityPhotoUrls(detailPhotoRefs);

  useEffect(() => {
    setZoomedPhoto(null);
    setConfirmDeleteOpen(false);
  }, [entry?.id]);

  useEffect(() => {
    if (!entry) return;
    const handleKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        if (confirmDeleteOpen) {
          setConfirmDeleteOpen(false);
        } else if (zoomedPhoto) {
          setZoomedPhoto(null);
        } else {
          onClose();
        }
      }
    };
    window.addEventListener('keydown', handleKey);
    return () => window.removeEventListener('keydown', handleKey);
  }, [entry, confirmDeleteOpen, zoomedPhoto, onClose]);

  if (!entry) return null;

  const isSoil = entry.entryType === 'soil_analysis';
  const activity = entry.rawActivity;
  const soil = entry.rawSoilAnalysis;
  const activityMeta =
    entry.entryType === 'soil_analysis'
      ? null
      : ACTIVITY_TYPE_META[entry.entryType];
  const badgeClass = activityMeta
    ? activityMeta.badgeClass
    : 'bg-violet-100 text-violet-900 border-violet-200';
  const typeLabel = activityMeta ? activityMeta.label : 'Toprak Analizi';

  const fert = activity?.fertilizerDetails;
  const pest = activity?.pesticideDetails;
  const harvest = activity?.harvestDetails;
  const tillage = activity?.tillageDetails;
  const phiSafeDate = pest ? getPhiSafeDateText(entry.date, pest.phiDays) : null;

  const revenuePerDekar =
    harvest?.totalRevenueTry && entry.fieldAreaDekar > 0
      ? Math.round((harvest.totalRevenueTry / entry.fieldAreaDekar) * 100) / 100
      : undefined;

  const netHarvestBalance =
    harvest?.totalRevenueTry !== undefined && entry.cost !== undefined
      ? Math.round((harvest.totalRevenueTry - entry.cost) * 100) / 100
      : undefined;

  const noteText = entry.notes?.trim() || '';

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="activity-detail-title"
      data-testid="activity-detail-modal"
      onClick={onClose}
      className="fixed inset-0 z-50 flex items-center justify-center bg-stone-950/60 p-3 backdrop-blur-xs sm:p-5"
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="flex max-h-[92dvh] w-full max-w-xl flex-col overflow-hidden rounded-3xl border border-stone-200 bg-white shadow-2xl"
      >
        {/* Başlık */}
        <div className="flex items-start justify-between gap-3 border-b border-stone-200 px-5 py-4">
          <div className="min-w-0">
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
              {entry.cropName &&
                (isFallowCrop(entry.cropName) ? (
                  <span className="inline-flex items-center gap-1 rounded-md bg-stone-200/80 px-2 py-0.5 text-[11px] font-semibold text-stone-800 ring-1 ring-stone-300">
                    <PauseCircle
                      className="h-3 w-3 text-stone-600"
                      data-testid="fallow-crop-icon"
                      aria-hidden="true"
                    />
                    {entry.cropName}
                  </span>
                ) : (
                  <span className="inline-flex items-center gap-1 rounded-md bg-amber-50 px-2 py-0.5 text-[11px] font-semibold text-amber-900 ring-1 ring-amber-200/70">
                    <Sprout className="h-3 w-3" aria-hidden="true" />
                    {entry.cropName}
                  </span>
                ))}
              {entry.seasonLabel && (
                <span className="rounded-md bg-stone-100 px-2 py-0.5 text-[11px] font-medium text-stone-600">
                  {entry.seasonLabel}
                </span>
              )}
            </div>
            <h2
              id="activity-detail-title"
              className="mt-2 text-base font-bold text-stone-900 sm:text-lg"
            >
              {entry.title}
            </h2>
          </div>

          <button
            type="button"
            onClick={onClose}
            aria-label="İşlem detayını kapat"
            className="rounded-xl p-2 text-stone-400 transition hover:bg-stone-100 hover:text-stone-700"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        {/* İçerik */}
        <div className="flex-1 space-y-4 overflow-y-auto p-5">
          {/* Temel Tarla ve Tarih Bilgileri */}
          <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
            <div className="flex items-center gap-2.5 rounded-2xl border border-stone-200 bg-stone-50 px-3.5 py-2.5">
              <MapPin className="h-4 w-4 shrink-0 text-emerald-700" />
              <div className="min-w-0">
                <p className="text-[10px] font-bold uppercase text-stone-400">Tarla</p>
                <p className="truncate text-xs font-bold text-stone-900">
                  {entry.fieldName}
                </p>
                {entry.fieldAreaDekar > 0 && (
                  <p className="text-[11px] text-stone-500">
                    {entry.fieldAreaDekar.toLocaleString('tr-TR')} Dekar
                  </p>
                )}
              </div>
            </div>

            <div className="flex items-center gap-2.5 rounded-2xl border border-stone-200 bg-stone-50 px-3.5 py-2.5">
              <Calendar className="h-4 w-4 shrink-0 text-emerald-700" />
              <div>
                <p className="text-[10px] font-bold uppercase text-stone-400">Tarih</p>
                <p className="text-xs font-bold text-stone-900">
                  {new Date(entry.date).toLocaleDateString('tr-TR', {
                    day: '2-digit',
                    month: 'long',
                    year: 'numeric',
                  })}
                </p>
              </div>
            </div>
          </div>

          {/* Toprak İşleme Detayları */}
          {tillage?.equipment && (
            <div className="rounded-2xl border border-stone-200 bg-stone-50/80 p-4">
              <p className="text-[11px] font-bold uppercase text-stone-600">
                Toprak İşleme Detayları
              </p>
              <dl className="mt-2 text-xs">
                <dt className="text-stone-500">Kullanılan Alet / Ekipman</dt>
                <dd className="mt-0.5 font-bold text-stone-900">
                  {tillage.equipment}
                </dd>
              </dl>
            </div>
          )}

          {/* Gübreleme Detayları */}
          {fert && (
            <div className="rounded-2xl border border-emerald-200 bg-emerald-50/40 p-4">
              <p className="text-[11px] font-bold uppercase text-emerald-800">
                Gübreleme Detayları
              </p>
              <dl className="mt-2.5 grid grid-cols-2 gap-3 text-xs">
                <div>
                  <dt className="text-stone-500">Gübre Çeşidi</dt>
                  <dd className="font-bold text-stone-900">{fert.fertilizerType}</dd>
                </div>
                {fert.applicationStage && (
                  <div>
                    <dt className="text-stone-500">Uygulama Şekli</dt>
                    <dd className="font-bold text-stone-900">{fert.applicationStage}</dd>
                  </div>
                )}
                <div>
                  <dt className="text-stone-500">Toplam Miktar</dt>
                  <dd className="font-bold text-emerald-900">
                    {fert.totalAmount.toLocaleString('tr-TR')} {fert.unit}
                  </dd>
                </div>
                <div>
                  <dt className="text-stone-500">Dekara Miktar</dt>
                  <dd className="font-bold text-emerald-900">
                    {fert.amountPerDekar.toLocaleString('tr-TR')} {fert.unit}/da
                  </dd>
                </div>
              </dl>
            </div>
          )}

          {/* İlaçlama Detayları */}
          {pest && (
            <div className="rounded-2xl border border-rose-200 bg-rose-50/40 p-4">
              <p className="text-[11px] font-bold uppercase text-rose-800">
                İlaçlama Detayları
              </p>
              <dl className="mt-2.5 grid grid-cols-2 gap-3 text-xs">
                <div>
                  <dt className="text-stone-500">İlaç Adı</dt>
                  <dd className="font-bold text-stone-900">{pest.productName}</dd>
                </div>
                <div>
                  <dt className="text-stone-500">Kategori</dt>
                  <dd className="font-bold text-stone-900">{pest.category}</dd>
                </div>
                {pest.targetPest && (
                  <div>
                    <dt className="text-stone-500">Hedef Zararlı / Hastalık</dt>
                    <dd className="font-bold text-stone-900">{pest.targetPest}</dd>
                  </div>
                )}
                {pest.dosagePerDekar && (
                  <div>
                    <dt className="text-stone-500">Dekara Doz</dt>
                    <dd className="font-bold text-stone-900">{pest.dosagePerDekar}</dd>
                  </div>
                )}
                {pest.totalWaterLitre !== undefined && (
                  <div>
                    <dt className="text-stone-500">Kullanılan Su</dt>
                    <dd className="font-bold text-stone-900">
                      {pest.totalWaterLitre.toLocaleString('tr-TR')} Litre
                    </dd>
                  </div>
                )}
                {pest.phiDays !== undefined && (
                  <div>
                    <dt className="text-stone-500">Hasat Bekleme (PHI)</dt>
                    <dd className="font-bold text-amber-900">{pest.phiDays} gün</dd>
                  </div>
                )}
              </dl>
              {phiSafeDate && (
                <div className="mt-3 flex items-center gap-2 rounded-xl border border-amber-300 bg-amber-50 px-3 py-2 text-xs text-amber-900">
                  <AlertTriangle className="h-4 w-4 shrink-0 text-amber-600" />
                  <span>
                    En erken güvenli hasat tarihi: <strong>{phiSafeDate}</strong>
                  </span>
                </div>
              )}
            </div>
          )}

          {/* Hasat & Verim Detayları */}
          {harvest && (
            <div className="rounded-2xl border border-amber-200 bg-amber-50/50 p-4">
              <p className="text-[11px] font-bold uppercase text-amber-800">
                Hasat, Verim ve Gelir Detayları
              </p>
              <dl className="mt-2.5 grid grid-cols-2 gap-3 text-xs">
                <div>
                  <dt className="text-stone-500">Toplam Alınan Ürün</dt>
                  <dd className="font-bold text-stone-900">
                    {harvest.totalYieldKg.toLocaleString('tr-TR')} kg
                    {harvest.totalYieldKg >= 1000 && (
                      <span className="ml-1 font-normal text-stone-500">
                        ({(Math.round((harvest.totalYieldKg / 1000) * 100) / 100).toLocaleString('tr-TR')} ton)
                      </span>
                    )}
                  </dd>
                </div>
                <div>
                  <dt className="text-stone-500">Dekara Ortalama Verim</dt>
                  <dd className="font-bold text-amber-900">
                    {harvest.yieldPerDekarKg.toLocaleString('tr-TR')} kg/da
                  </dd>
                </div>
                {harvest.salePricePerKgTry !== undefined && (
                  <div>
                    <dt className="text-stone-500">Kg Satış Fiyatı</dt>
                    <dd className="font-bold text-emerald-800">
                      {harvest.salePricePerKgTry.toLocaleString('tr-TR')} TL/kg
                    </dd>
                  </div>
                )}
                {harvest.totalRevenueTry !== undefined && (
                  <div>
                    <dt className="text-stone-500">Hesaplanan Hasat Geliri</dt>
                    <dd className="font-extrabold text-emerald-700">
                      +{harvest.totalRevenueTry.toLocaleString('tr-TR')} TL
                      {revenuePerDekar !== undefined && (
                        <span className="ml-1 font-semibold text-emerald-800/80">
                          ({revenuePerDekar.toLocaleString('tr-TR')} TL/da)
                        </span>
                      )}
                    </dd>
                  </div>
                )}
                {harvest.moistureOrQuality && (
                  <div className="col-span-2">
                    <dt className="text-stone-500">Nem / Kalite Notu</dt>
                    <dd className="font-semibold text-stone-800">
                      {harvest.moistureOrQuality}
                    </dd>
                  </div>
                )}
              </dl>

              {(harvest.landlordShareKg !== undefined ||
                harvest.landlordShareTry !== undefined) && (
                <div
                  data-testid="detail-lease-split"
                  className="mt-3 rounded-xl border border-sky-200 bg-sky-50/80 p-3 text-xs"
                >
                  <p className="text-[10px] font-bold uppercase text-sky-800">
                    {harvest.leaseType === 'crop_share'
                      ? `Ortaklık Paylaşımı (%${harvest.landlordSharePercent ?? ''})`
                      : 'Sabit İcar (Kira) Hesabı'}
                  </p>
                  <div className="mt-1.5 grid grid-cols-2 gap-2">
                    <div>
                      <span className="block text-[11px] text-stone-500">
                        Tarla Sahibi Payı
                      </span>
                      <span className="font-bold text-sky-950">
                        {harvest.landlordShareKg !== undefined
                          ? `${harvest.landlordShareKg.toLocaleString('tr-TR')} kg`
                          : ''}
                        {harvest.landlordShareKg !== undefined &&
                        harvest.landlordShareTry !== undefined
                          ? ' • '
                          : ''}
                        {harvest.landlordShareTry !== undefined
                          ? `${harvest.landlordShareTry.toLocaleString('tr-TR')} TL`
                          : ''}
                      </span>
                    </div>
                    <div>
                      <span className="block text-[11px] text-stone-500">
                        Çiftçiye Kalan Net
                      </span>
                      <span className="font-extrabold text-emerald-800">
                        {harvest.farmerNetYieldKg !== undefined
                          ? `${harvest.farmerNetYieldKg.toLocaleString('tr-TR')} kg`
                          : ''}
                        {harvest.farmerNetYieldKg !== undefined &&
                        harvest.farmerNetRevenueTry !== undefined
                          ? ' • '
                          : ''}
                        {harvest.farmerNetRevenueTry !== undefined
                          ? `${harvest.farmerNetRevenueTry.toLocaleString('tr-TR')} TL`
                          : ''}
                      </span>
                    </div>
                  </div>
                </div>
              )}
            </div>
          )}

          {/* Toprak Analizi Detayları */}
          {soil && (
            <div className="rounded-2xl border border-violet-200 bg-violet-50/40 p-4">
              <p className="text-[11px] font-bold uppercase text-violet-800">
                Toprak Analizi Parametreleri
              </p>
              <dl className="mt-2.5 grid grid-cols-2 gap-3 text-xs sm:grid-cols-3">
                {soil.labName && (
                  <div className="col-span-2 sm:col-span-3">
                    <dt className="text-stone-500">Laboratuvar</dt>
                    <dd className="font-bold text-stone-900">{soil.labName}</dd>
                  </div>
                )}
                {soil.ph !== undefined && (
                  <div>
                    <dt className="text-stone-500">pH</dt>
                    <dd className="font-bold text-stone-900">{soil.ph}</dd>
                  </div>
                )}
                {soil.organicMatterPercent !== undefined && (
                  <div>
                    <dt className="text-stone-500">Organik Madde</dt>
                    <dd className="font-bold text-stone-900">%{soil.organicMatterPercent}</dd>
                  </div>
                )}
                {soil.phosphorus !== undefined && (
                  <div>
                    <dt className="text-stone-500">Fosfor (P)</dt>
                    <dd className="font-bold text-stone-900">{soil.phosphorus} kg/da</dd>
                  </div>
                )}
                {soil.potassium !== undefined && (
                  <div>
                    <dt className="text-stone-500">Potasyum (K)</dt>
                    <dd className="font-bold text-stone-900">{soil.potassium} kg/da</dd>
                  </div>
                )}
                {soil.limePercent !== undefined && (
                  <div>
                    <dt className="text-stone-500">Kireç</dt>
                    <dd className="font-bold text-stone-900">%{soil.limePercent}</dd>
                  </div>
                )}
                {soil.salinityEc !== undefined && (
                  <div>
                    <dt className="text-stone-500">Tuzluluk (EC)</dt>
                    <dd className="font-bold text-stone-900">{soil.salinityEc} mS/cm</dd>
                  </div>
                )}
                {soil.texture && (
                  <div>
                    <dt className="text-stone-500">Toprak Bünyesi</dt>
                    <dd className="font-bold text-stone-900">{soil.texture}</dd>
                  </div>
                )}
              </dl>
            </div>
          )}

          {/* Maliyet / Gelir Özeti */}
          {(entry.cost !== undefined || entry.revenue !== undefined) && (
            <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
              {entry.cost !== undefined && (
                <div className="flex items-center gap-2.5 rounded-2xl border border-stone-200 bg-stone-50 px-3.5 py-2.5">
                  <Wallet className="h-4 w-4 shrink-0 text-stone-600" />
                  <div>
                    <p className="text-[10px] font-bold uppercase text-stone-500">
                      İşlem Maliyeti
                    </p>
                    <p className="text-sm font-extrabold text-stone-900">
                      {entry.cost.toLocaleString('tr-TR')} TL
                    </p>
                  </div>
                </div>
              )}
              {entry.revenue !== undefined && (
                <div className="flex items-center gap-2.5 rounded-2xl border border-emerald-200 bg-emerald-50 px-3.5 py-2.5">
                  <TrendingUp className="h-4 w-4 shrink-0 text-emerald-700" />
                  <div>
                    <p className="text-[10px] font-bold uppercase text-emerald-700">
                      Hasat Geliri
                    </p>
                    <p className="text-sm font-extrabold text-emerald-800">
                      +{entry.revenue.toLocaleString('tr-TR')} TL
                    </p>
                    {netHarvestBalance !== undefined && (
                      <p className="text-[11px] font-semibold text-emerald-900/80">
                        Hasat Maliyeti Sonrası Net:{' '}
                        {netHarvestBalance >= 0 ? '+' : ''}
                        {netHarvestBalance.toLocaleString('tr-TR')} TL
                      </p>
                    )}
                  </div>
                </div>
              )}
            </div>
          )}

          {/* Notlar / Açıklama Bölümü */}
          <div
            data-testid="activity-detail-notes"
            className={[
              'rounded-2xl border p-4',
              noteText
                ? 'border-amber-200 bg-amber-50/50'
                : 'border-dashed border-stone-200 bg-stone-50/70',
            ].join(' ')}
          >
            <p className="flex items-center gap-1.5 text-[11px] font-bold uppercase text-stone-600">
              <FileText className="h-3.5 w-3.5 text-amber-700" />
              {isSoil ? 'Öneriler / Analiz Notu' : 'İşlem Notu / Hava Durumu'}
            </p>
            {noteText ? (
              <p className="mt-1.5 whitespace-pre-wrap text-sm leading-relaxed text-stone-800">
                {noteText}
              </p>
            ) : (
              <p className="mt-1 text-xs text-stone-400">
                Bu kayıt için henüz not eklenmemiş.
                {!isSoil && onEditActivity
                  ? ' Düzenle butonuna basarak not ekleyebilirsiniz.'
                  : ''}
              </p>
            )}
          </div>

          {/* Fotoğraflar */}
          {activity?.photos && activity.photos.length > 0 && (
            <div
              data-testid="activity-detail-photos"
              className="rounded-2xl border border-teal-200 bg-teal-50/40 p-4"
            >
              <p className="flex items-center gap-1.5 text-[11px] font-bold uppercase text-teal-800">
                <Camera className="h-3.5 w-3.5 text-teal-700" />
                Tarla Fotoğrafları ({activity.photos.length})
              </p>
              <div className="mt-2.5 grid grid-cols-2 gap-2.5 sm:grid-cols-3">
                {activity.photos.map((photo) => {
                  const imgSrc = resolvePhotoSrc(
                    activity.id,
                    photo,
                    loadedPhotoUrls,
                  );
                  return (
                    <button
                      key={photo.id}
                      type="button"
                      onClick={() => setZoomedPhoto(photo)}
                      className="group overflow-hidden rounded-xl border border-stone-200 bg-white text-left shadow-xs transition hover:border-teal-400"
                    >
                      <div className="relative h-28 w-full bg-stone-100">
                        {imgSrc && (
                          <img
                            src={imgSrc}
                            alt={photo.caption || photo.tag || 'Tarla fotoğrafı'}
                            loading="lazy"
                            decoding="async"
                            className="h-full w-full object-cover transition group-hover:scale-105"
                          />
                        )}
                        {photo.tag && (
                          <span className="absolute left-1.5 top-1.5 rounded-md bg-stone-950/75 px-1.5 py-0.5 text-[10px] font-bold text-white">
                            {photo.tag}
                          </span>
                        )}
                      </div>
                      {photo.caption && (
                        <p className="truncate px-2 py-1.5 text-[11px] text-stone-600">
                          {photo.caption}
                        </p>
                      )}
                    </button>
                  );
                })}
              </div>
            </div>
          )}
        </div>

        {/* Alt Aksiyonlar */}
        <div className="flex flex-wrap items-center justify-between gap-2 border-t border-stone-200 bg-stone-50 px-5 py-3.5">
          {((!isSoil && onDeleteActivity) || (isSoil && onDeleteSoilAnalysis)) ? (
            <button
              type="button"
              onClick={() => setConfirmDeleteOpen(true)}
              className="inline-flex items-center gap-1.5 rounded-xl border border-red-200 bg-white px-3.5 py-2 text-xs font-semibold text-red-700 transition hover:bg-red-50"
            >
              <Trash2 className="h-3.5 w-3.5" />
              Sil
            </button>
          ) : (
            <span />
          )}

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={onClose}
              className="rounded-xl border border-stone-300 bg-white px-4 py-2 text-xs font-semibold text-stone-700 hover:bg-stone-100"
            >
              Kapat
            </button>
            {!isSoil && activity && onEditActivity && (
              <button
                type="button"
                onClick={() => {
                  onClose();
                  onEditActivity(activity);
                }}
                className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-700 px-4 py-2 text-xs font-semibold text-white shadow-xs transition hover:bg-emerald-800"
              >
                <Pencil className="h-3.5 w-3.5" />
                İşlemi Düzenle
              </button>
            )}
          </div>
        </div>
      </div>

      {zoomedPhoto && (
        <div
          onClick={(e) => {
            e.stopPropagation();
            setZoomedPhoto(null);
          }}
          className="fixed inset-0 z-60 flex flex-col items-center justify-center bg-stone-950/90 p-4"
        >
          <button
            type="button"
            onClick={() => setZoomedPhoto(null)}
            aria-label="Fotoğraf önizlemesini kapat"
            className="absolute right-4 top-4 rounded-xl bg-white/15 p-2 text-white hover:bg-white/25"
          >
            <X className="h-5 w-5" />
          </button>
          {(() => {
            const zoomedSrc = activity
              ? resolvePhotoSrc(activity.id, zoomedPhoto, loadedPhotoUrls)
              : zoomedPhoto.dataUrl;
            return zoomedSrc ? (
              <img
                src={zoomedSrc}
                alt={zoomedPhoto.caption || zoomedPhoto.tag || 'Tarla fotoğrafı'}
                onClick={(e) => e.stopPropagation()}
                className="max-h-[82dvh] max-w-full rounded-2xl object-contain shadow-2xl"
              />
            ) : (
              <div className="flex h-48 w-64 items-center justify-center rounded-2xl bg-stone-800 text-xs text-stone-300">
                Fotoğraf yükleniyor...
              </div>
            );
          })()}
          {(zoomedPhoto.tag || zoomedPhoto.caption) && (
            <p className="mt-3 text-xs text-white">
              <strong>{zoomedPhoto.tag}</strong>
              {zoomedPhoto.caption ? ` • ${zoomedPhoto.caption}` : ''}
            </p>
          )}
        </div>
      )}
      <ConfirmDeleteModal
        open={confirmDeleteOpen}
        title={isSoil ? 'Toprak Analizini Sil' : 'İşlem Kaydını Sil'}
        message={`"${entry.title}" (${entry.fieldName}) kaydını silmek istediğinizden emin misiniz?`}
        warningNote={
          isSoil
            ? 'Bu laboratuvar analiz sonucu geçmişten kalıcı olarak kaldırılacaktır.'
            : 'Bu işleme bağlı otomatik gelir/gider kaydı varsa o da silinecektir.'
        }
        onCancel={() => setConfirmDeleteOpen(false)}
        onConfirm={() => {
          setConfirmDeleteOpen(false);
          if (isSoil) {
            onDeleteSoilAnalysis?.(entry.id);
          } else {
            onDeleteActivity?.(entry.id);
          }
          onClose();
        }}
      />
    </div>
  );
}
