import {
  LocateFixed,
  Loader2,
  MapPin,
  PlusCircle,
  AlertTriangle,
  X,
} from 'lucide-react';
import type { GeolocationStatus, LiveGeoPosition } from '../../hooks/useGeolocation';
import type { Field } from '../../types';

interface LiveLocationButtonProps {
  status: GeolocationStatus;
  followUser: boolean;
  position: LiveGeoPosition | null;
  onLocateClick: () => void;
}

export function LiveLocationButton({
  status,
  followUser,
  position,
  onLocateClick,
}: LiveLocationButtonProps) {
  const isLocating = status === 'locating';
  const isWatching = status === 'watching';

  return (
    <div className="pointer-events-none flex flex-col items-end gap-1.5">
      <button
        type="button"
        onClick={onLocateClick}
        aria-label={
          isWatching
            ? 'Konumuma odaklan (Canlı takip açık)'
            : 'Canlı konum takibini başlat (Mavi nokta)'
        }
        aria-pressed={isWatching}
        title="Konumuma Odaklan"
        className={[
          'pointer-events-auto flex h-11 w-11 items-center justify-center rounded-xl border shadow-md backdrop-blur transition active:scale-95',
          isWatching && followUser
            ? 'border-blue-500 bg-blue-600 text-white shadow-blue-600/30 hover:bg-blue-700'
            : isWatching
              ? 'border-blue-300 bg-white/95 text-blue-600 hover:bg-blue-50'
              : 'border-stone-200/90 bg-white/95 text-stone-700 hover:bg-white',
        ].join(' ')}
      >
        {isLocating ? (
          <Loader2 className="h-5 w-5 animate-spin text-blue-600" aria-hidden="true" />
        ) : (
          <LocateFixed className="h-5 w-5" aria-hidden="true" />
        )}
      </button>

      {isWatching && position && (
        <div
          data-testid="gps-accuracy-badge"
          className="pointer-events-auto flex items-center gap-1.5 rounded-lg border border-blue-200/80 bg-white/95 px-2 py-0.5 text-[11px] font-semibold text-blue-700 shadow-xs backdrop-blur"
        >
          <span className="h-2 w-2 rounded-full bg-blue-600" aria-hidden="true" />
          <span>±{Math.round(position.accuracy)} m</span>
        </div>
      )}
    </div>
  );
}

interface FieldDetectionBannerProps {
  detectedField: Field | null;
  onQuickAction?: (field: Field) => void;
}

export function FieldDetectionBanner({
  detectedField,
  onQuickAction,
}: FieldDetectionBannerProps) {
  if (!detectedField) return null;

  return (
    <div
      role="status"
      data-testid="active-field-banner"
      className="pointer-events-auto flex max-w-md items-center justify-between gap-2.5 rounded-2xl border border-emerald-400/50 bg-emerald-950/92 px-3.5 py-2.5 text-white shadow-xl backdrop-blur-md"
    >
      <div className="flex min-w-0 items-center gap-2.5">
        <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-xl bg-blue-500/25 text-blue-300 ring-1 ring-blue-400/40">
          <MapPin className="h-4 w-4" aria-hidden="true" />
        </div>
        <div className="min-w-0">
          <p className="truncate text-xs font-semibold text-white">
            Şu an <span className="text-amber-300">{detectedField.customName}</span>{' '}
            içindesiniz
          </p>
          <p className="truncate text-[11px] text-emerald-200/80">
            {detectedField.calculatedAreaDekar.toLocaleString('tr-TR')} Dekar
            {detectedField.tkgmInfo?.mahalle
              ? ` • ${detectedField.tkgmInfo.mahalle}`
              : ''}
          </p>
        </div>
      </div>

      {onQuickAction && (
        <button
          type="button"
          onClick={() => onQuickAction(detectedField)}
          className="inline-flex shrink-0 items-center gap-1.5 rounded-xl bg-amber-400 px-3 py-1.5 text-xs font-bold text-emerald-950 transition hover:bg-amber-300"
        >
          <PlusCircle className="h-3.5 w-3.5" aria-hidden="true" />
          <span>Hızlı İşlem Ekle</span>
        </button>
      )}
    </div>
  );
}

interface LocationErrorToastProps {
  error: string | null;
  onDismiss: () => void;
}

export function LocationErrorToast({ error, onDismiss }: LocationErrorToastProps) {
  if (!error) return null;

  return (
    <div
      role="alert"
      data-testid="gps-error-alert"
      className="pointer-events-auto flex max-w-md items-start gap-2.5 rounded-2xl border border-red-200 bg-white/95 px-3.5 py-2.5 text-red-900 shadow-lg backdrop-blur"
    >
      <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-red-600" aria-hidden="true" />
      <p className="flex-1 text-xs leading-relaxed font-medium">{error}</p>
      <button
        type="button"
        onClick={onDismiss}
        aria-label="Konum uyarısını kapat"
        className="rounded-lg p-1 text-red-500 transition hover:bg-red-50 hover:text-red-700"
      >
        <X className="h-3.5 w-3.5" />
      </button>
    </div>
  );
}
