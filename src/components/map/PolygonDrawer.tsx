import { Undo2, Check, X, PenTool, Scissors, AlertTriangle } from 'lucide-react';
import type { Field } from '../../types';
import { formatDistanceLabelTR } from '../../utils/geoCalculations';

export type MapInteractionMode = 'view' | 'draw' | 'split';

/** Elle çizilen bir parselin kaydedilebilmesi için asgari geçerli alan (0,05 da = 50 m²) */
export const MIN_MANUAL_DRAW_AREA_DEKAR = 0.05;

interface PolygonDrawerProps {
  mode: MapInteractionMode;
  points: [number, number][];
  liveAreaDekar: number | null;
  totalPerimeterMeters?: number | null;
  splittingField: Field | null;
  splitError: string | null;
  onUndoPoint: () => void;
  onCompleteDraw: () => void;
  onCancel: () => void;
}

export function PolygonDrawer({
  mode,
  points,
  liveAreaDekar,
  totalPerimeterMeters = null,
  splittingField,
  splitError,
  onUndoPoint,
  onCompleteDraw,
  onCancel,
}: PolygonDrawerProps) {
  if (mode === 'view') return null;

  const isDraw = mode === 'draw';
  const hasValidArea =
    liveAreaDekar !== null &&
    Number.isFinite(liveAreaDekar) &&
    liveAreaDekar >= MIN_MANUAL_DRAW_AREA_DEKAR;
  const canComplete = isDraw && points.length >= 3 && hasValidArea;
  const showZeroAreaWarning = isDraw && points.length >= 3 && !hasValidArea;

  return (
    <div
      data-testid="polygon-drawer-toolbar"
      className="pointer-events-auto absolute bottom-3 left-3 right-16 z-30 mx-auto max-w-xl rounded-2xl border border-emerald-400/50 bg-emerald-950/95 p-3.5 text-white shadow-2xl backdrop-blur-md sm:inset-x-3 sm:bottom-5"
    >
      <div className="flex items-start justify-between gap-3">
        <div className="flex items-start gap-2.5">
          <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-amber-400 text-emerald-950">
            {isDraw ? (
              <PenTool className="h-4 w-4" aria-hidden="true" />
            ) : (
              <Scissors className="h-4 w-4" aria-hidden="true" />
            )}
          </div>
          <div>
            <p className="text-xs font-bold text-white sm:text-sm">
              {isDraw
                ? 'Elle Tarla Sınırı Çizimi'
                : `Tarlayı 2'ye Böl: ${splittingField?.customName ?? ''}`}
            </p>
            <p className="mt-0.5 text-[11px] text-emerald-200/85">
              {isDraw
                ? 'Haritada köşelere dokunun (en az 3 köşe); köşeleri sürükleyerek ince ayar yapabilirsiniz.'
                : `Tarlayı kesecek çizginin başlangıç ve bitiş noktasına tıklayın (${points.length}/2).`}
            </p>
          </div>
        </div>

        <button
          type="button"
          onClick={onCancel}
          aria-label="Çizim modunu iptal et"
          className="rounded-lg p-1.5 text-emerald-200 transition hover:bg-white/10 hover:text-white"
        >
          <X className="h-4 w-4" />
        </button>
      </div>

      {splitError && (
        <div
          role="alert"
          className="mt-2.5 flex items-center gap-2 rounded-xl bg-red-500/20 px-3 py-2 text-xs text-red-100 ring-1 ring-red-400/40"
        >
          <AlertTriangle className="h-4 w-4 shrink-0 text-amber-300" />
          <span>{splitError}</span>
        </div>
      )}

      {showZeroAreaWarning && (
        <div
          role="status"
          data-testid="draw-zero-area-warning"
          className="mt-2.5 flex items-center gap-2 rounded-xl bg-amber-500/20 px-3 py-2 text-xs text-amber-100 ring-1 ring-amber-400/40"
        >
          <AlertTriangle className="h-4 w-4 shrink-0 text-amber-300" />
          <span>
            Geçerli bir alan oluşmadı (min. 0,05 da / 50 m²). Lütfen haritada farklı
            konumlarda en az 3 köşe seçin.
          </span>
        </div>
      )}

      <div className="mt-3 flex flex-wrap items-center justify-between gap-2 border-t border-white/10 pt-2.5">
        <div className="flex flex-wrap items-center gap-2 text-xs">
          <span className="rounded-lg bg-white/10 px-2.5 py-1 font-semibold text-emerald-100">
            Köşe: {points.length}
          </span>
          {isDraw && liveAreaDekar !== null && (
            <span className="rounded-lg bg-amber-400/20 px-2.5 py-1 font-bold text-amber-300 ring-1 ring-amber-400/35">
              ≈ {liveAreaDekar.toLocaleString('tr-TR')} Dekar
            </span>
          )}
          {isDraw && totalPerimeterMeters !== null && totalPerimeterMeters > 0 && (
            <span
              data-testid="draw-perimeter-badge"
              className="rounded-lg bg-emerald-500/20 px-2.5 py-1 font-semibold text-emerald-200 ring-1 ring-emerald-400/35"
            >
              Çevre: {formatDistanceLabelTR(totalPerimeterMeters)}
            </span>
          )}
        </div>

        <div className="flex items-center gap-2">
          <button
            type="button"
            disabled={points.length === 0}
            onClick={onUndoPoint}
            className="inline-flex items-center gap-1 rounded-xl border border-white/20 bg-white/10 px-3 py-1.5 text-xs font-semibold text-white transition hover:bg-white/15 disabled:opacity-40"
          >
            <Undo2 className="h-3.5 w-3.5" />
            Geri Al
          </button>

          {isDraw && (
            <button
              type="button"
              disabled={!canComplete}
              onClick={onCompleteDraw}
              className="inline-flex items-center gap-1 rounded-xl bg-amber-400 px-3.5 py-1.5 text-xs font-bold text-emerald-950 transition hover:bg-amber-300 disabled:cursor-not-allowed disabled:opacity-45"
            >
              <Check className="h-3.5 w-3.5" />
              Çizimi Tamamla
            </button>
          )}
        </div>
      </div>
    </div>
  );
}
