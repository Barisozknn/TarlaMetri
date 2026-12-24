import { Loader2, RefreshCw, Satellite, X } from 'lucide-react';
import type { NdviSceneItem } from '../../services/ndviService';

interface NdviOverlayControlProps {
  scenes: NdviSceneItem[];
  selectedSceneId: string | null;
  opacity: number;
  loading: boolean;
  error: string | null;
  onSelectScene: (id: string) => void;
  onChangeOpacity: (val: number) => void;
  onRefresh: () => void;
  onClose: () => void;
}

export function NdviOverlayControl({
  scenes,
  selectedSceneId,
  opacity,
  loading,
  error,
  onSelectScene,
  onChangeOpacity,
  onRefresh,
  onClose,
}: NdviOverlayControlProps) {
  return (
    <div
      data-testid="ndvi-overlay-panel"
      className="w-64 max-w-[calc(100vw-4.5rem)] rounded-2xl border border-emerald-200 bg-white/95 p-3 shadow-lg backdrop-blur sm:max-w-none"
    >
      <div className="flex items-center justify-between gap-2">
        <span className="flex items-center gap-1.5 text-xs font-extrabold text-emerald-950">
          <Satellite className="h-3.5 w-3.5 text-emerald-700" />
          Uydu NDVI (Sentinel-2)
        </span>
        <div className="flex items-center gap-1">
          <button
            type="button"
            disabled={loading}
            onClick={onRefresh}
            aria-label="NDVI sahnelerini yenile"
            title="Sahneleri yenile"
            className="rounded-lg p-1 text-stone-500 transition hover:bg-stone-100 hover:text-emerald-700 disabled:opacity-40"
          >
            <RefreshCw
              className={['h-3.5 w-3.5', loading ? 'animate-spin' : ''].join(' ')}
            />
          </button>
          <button
            type="button"
            onClick={onClose}
            aria-label="NDVI katmanını kapat"
            title="NDVI katmanını kapat"
            className="rounded-lg p-1 text-stone-500 transition hover:bg-stone-100 hover:text-stone-800"
          >
            <X className="h-3.5 w-3.5" />
          </button>
        </div>
      </div>

      {loading && scenes.length === 0 ? (
        <div className="mt-2.5 flex items-center gap-2 text-[11px] text-stone-600">
          <Loader2 className="h-3.5 w-3.5 animate-spin text-emerald-700" />
          Bulutsuz uydu geçişleri aranıyor...
        </div>
      ) : error && scenes.length === 0 ? (
        <p className="mt-2 rounded-lg border border-amber-200 bg-amber-50 px-2.5 py-1.5 text-[11px] text-amber-900">
          {error}
        </p>
      ) : scenes.length === 0 ? (
        <p className="mt-2 text-[11px] text-stone-500">
          Son 6 ayda bu bölgede uygun bulutsuz Sentinel-2 geçişi bulunamadı.
        </p>
      ) : (
        <div className="mt-2.5 space-y-2.5">
          <div>
            <label
              htmlFor="ndvi-scene-select"
              className="block text-[10px] font-bold uppercase text-stone-500"
            >
              Uydu Geçiş Tarihi (10m)
            </label>
            <select
              id="ndvi-scene-select"
              aria-label="NDVI uydu geçiş tarihi"
              value={selectedSceneId ?? scenes[0]?.id ?? ''}
              onChange={(e) => onSelectScene(e.target.value)}
              className="mt-1 h-8 w-full rounded-lg border border-stone-200 bg-white px-2 text-xs font-semibold text-stone-800"
            >
              {scenes.map((sc) => (
                <option key={sc.id} value={sc.id}>
                  {new Date(sc.date).toLocaleDateString('tr-TR')} • %
                  {Math.round(sc.cloudCoverPercent)} bulut
                </option>
              ))}
            </select>
          </div>

          <div>
            <div className="flex items-center justify-between text-[10px] font-semibold text-stone-600">
              <span>Katman Şeffaflığı</span>
              <span>%{Math.round(opacity * 100)}</span>
            </div>
            <input
              type="range"
              aria-label="NDVI katman şeffaflığı"
              min={20}
              max={100}
              step={5}
              value={Math.round(opacity * 100)}
              onChange={(e) => onChangeOpacity(Number(e.target.value) / 100)}
              className="mt-1 h-1.5 w-full cursor-pointer accent-emerald-700"
            />
          </div>

          {/* Renk Skalası Lejandı */}
          <div>
            <div
              className="h-2.5 w-full rounded-full border border-stone-200"
              style={{
                background:
                  'linear-gradient(to right, #a50026 0%, #f46d43 24%, #fee08b 48%, #a6d96a 72%, #1a9850 90%, #006837 100%)',
              }}
            />
            <div className="mt-1 flex justify-between text-[9.5px] font-semibold text-stone-500">
              <span>0.0 Toprak</span>
              <span>0.3 Zayıf</span>
              <span>0.6 İyi</span>
              <span>0.85 Gür</span>
            </div>
          </div>

          <p className="text-[9.5px] leading-snug text-stone-400">
            Kaynak: ESA Copernicus Sentinel-2 L2A (Planetary Computer)
          </p>
        </div>
      )}
    </div>
  );
}
