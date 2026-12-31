import {
  ArrowLeftRight,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  ChevronUp,
  Focus,
  Loader2,
  Pause,
  Play,
  RefreshCw,
  Satellite,
  SlidersHorizontal,
  X,
} from 'lucide-react';
import {
  MAX_NDVI_SATELLITE_PASSES,
  SATELLITE_INDEX_META,
  SATELLITE_INDEX_OPTIONS,
  type NdviSceneItem,
  type SatelliteIndexId,
} from '../../services/ndviService';

interface NdviOverlayControlProps {
  scenes: NdviSceneItem[];
  selectedSceneId: string | null;
  indexId?: SatelliteIndexId;
  opacity: number;
  loading: boolean;
  error: string | null;
  expanded?: boolean;
  isPlaying?: boolean;
  frameLoading?: boolean;
  focusOwnParcels?: boolean;
  hasOwnParcels?: boolean;
  compareEnabled?: boolean;
  compareSceneId?: string | null;
  compareActiveSlot?: 'before' | 'after';
  onToggleExpanded?: () => void;
  onSelectScene: (id: string) => void;
  onSelectIndex?: (indexId: SatelliteIndexId) => void;
  onChangeOpacity: (val: number) => void;
  onTogglePlay?: () => void;
  onToggleFocusOwnParcels?: () => void;
  onToggleCompare?: () => void;
  onSelectCompareScene?: (id: string) => void;
  onSelectCompareSlot?: (slot: 'before' | 'after') => void;
  onRefresh: () => void;
  onClose: () => void;
}

function formatShortDate(iso: string): string {
  const dt = new Date(iso);
  if (Number.isNaN(dt.getTime())) return iso;
  return dt.toLocaleDateString('tr-TR', { day: '2-digit', month: '2-digit' });
}

export function NdviOverlayControl({
  scenes,
  selectedSceneId,
  indexId = 'ndvi',
  opacity,
  loading,
  error,
  expanded = true,
  isPlaying = false,
  frameLoading = false,
  focusOwnParcels = false,
  hasOwnParcels = false,
  compareEnabled = false,
  compareSceneId = null,
  compareActiveSlot = 'after',
  onToggleExpanded,
  onSelectScene,
  onSelectIndex,
  onChangeOpacity,
  onTogglePlay,
  onToggleFocusOwnParcels,
  onToggleCompare,
  onSelectCompareScene,
  onSelectCompareSlot,
  onRefresh,
  onClose,
}: NdviOverlayControlProps) {
  const activeMeta = SATELLITE_INDEX_META[indexId] ?? SATELLITE_INDEX_META.ndvi;
  // Kronolojik sıra (soldan sağa eskiden yeniye) zaman çizelgesi ve ileri/geri okları için
  const chronologicalScenes = [...scenes].reverse();
  const activeSceneId = selectedSceneId ?? scenes[0]?.id ?? '';
  const chronoIdx = Math.max(
    0,
    chronologicalScenes.findIndex((s) => s.id === activeSceneId),
  );
  const currentScene = chronologicalScenes[chronoIdx] ?? scenes[0] ?? null;
  const effectiveCompareId =
    compareSceneId && scenes.some((s) => s.id === compareSceneId)
      ? compareSceneId
      : (scenes[1]?.id ?? scenes[0]?.id ?? '');
  const compareScene = scenes.find((s) => s.id === effectiveCompareId) ?? null;

  // Küçültülmüş (Mini Alt Çubuk / Kompakt Şerit) görünümü — haritanın %85-90'ını açık bırakır
  if (!expanded) {
    return (
      <div
        data-testid="ndvi-overlay-panel"
        data-expanded="false"
        className="w-full rounded-2xl border border-emerald-200 bg-white/95 px-2.5 py-2 shadow-xl backdrop-blur sm:w-max sm:min-w-[360px] sm:max-w-[calc(100vw-92px)]"
      >
        <div className="flex items-center gap-1.5 sm:gap-2">
          {/* Hızlı Katman Seçici */}
          {onSelectIndex ? (
            <select
              aria-label="Hızlı uydu katman seçimi"
              data-testid="ndvi-mini-layer-select"
              value={indexId}
              onChange={(e) => onSelectIndex(e.target.value as SatelliteIndexId)}
              className="h-8 max-w-[78px] shrink-0 rounded-lg border border-emerald-600 bg-emerald-700 px-1.5 text-[11px] font-bold text-white focus:outline-none sm:max-w-[104px] sm:px-2"
            >
              {SATELLITE_INDEX_OPTIONS.map((opt) => (
                <option
                  key={opt.id}
                  value={opt.id}
                  className="bg-white text-stone-900"
                >
                  {opt.shortLabel}
                </option>
              ))}
            </select>
          ) : (
            <span className="inline-flex h-8 shrink-0 items-center gap-1 rounded-lg bg-emerald-700 px-2 text-[11px] font-bold text-white">
              <Satellite className="h-3.5 w-3.5 text-amber-300" />
              {activeMeta.shortLabel}
            </span>
          )}

          {/* Orta Alan: Yükleniyor / A-B Hızlı Geçiş / Tarih İleri-Geri + Oynat */}
          <div className="flex min-w-0 flex-1 shrink-0 items-center justify-center gap-1 sm:flex-none sm:gap-1.5">
            {loading && scenes.length === 0 ? (
              <span className="flex items-center gap-1.5 truncate text-[11px] font-medium text-stone-600">
                <Loader2 className="h-3.5 w-3.5 shrink-0 animate-spin text-emerald-700" />
                Aranıyor...
              </span>
            ) : error && scenes.length === 0 ? (
              <span className="truncate text-[11px] font-semibold text-amber-800">
                Yüklenemedi
              </span>
            ) : scenes.length === 0 ? (
              <span className="truncate text-[11px] text-stone-500">
                Geçiş yok
              </span>
            ) : compareEnabled && scenes.length >= 2 && onSelectCompareSlot ? (
              <div className="flex items-center gap-1">
                <button
                  type="button"
                  data-testid="ndvi-mini-compare-before"
                  aria-pressed={compareActiveSlot === 'before'}
                  onClick={() => onSelectCompareSlot('before')}
                  className={[
                    'h-7 rounded-md px-2 text-[10.5px] font-bold transition',
                    compareActiveSlot === 'before'
                      ? 'bg-amber-600 text-white shadow-2xs'
                      : 'border border-amber-200 bg-amber-50 text-amber-950',
                  ].join(' ')}
                >
                  A{compareScene ? ` ${formatShortDate(compareScene.date)}` : ''}
                </button>
                <button
                  type="button"
                  data-testid="ndvi-mini-compare-after"
                  aria-pressed={compareActiveSlot === 'after'}
                  onClick={() => onSelectCompareSlot('after')}
                  className={[
                    'h-7 rounded-md px-2 text-[10.5px] font-bold transition',
                    compareActiveSlot === 'after'
                      ? 'bg-emerald-700 text-white shadow-2xs'
                      : 'border border-emerald-200 bg-emerald-50 text-emerald-950',
                  ].join(' ')}
                >
                  B{currentScene ? ` ${formatShortDate(currentScene.date)}` : ''}
                </button>
              </div>
            ) : (
              <>
                {chronologicalScenes.length >= 2 && (
                  <button
                    type="button"
                    aria-label="Önceki uydu geçişi"
                    disabled={chronoIdx <= 0}
                    onClick={() => {
                      const prev = chronologicalScenes[chronoIdx - 1];
                      if (prev) onSelectScene(prev.id);
                    }}
                    className="flex h-7 w-7 shrink-0 items-center justify-center rounded-md border border-stone-200 bg-stone-50 text-stone-700 hover:bg-stone-100 disabled:opacity-35"
                  >
                    <ChevronLeft className="h-3.5 w-3.5" />
                  </button>
                )}

                <span
                  data-testid="ndvi-mini-date-label"
                  className="inline-flex shrink-0 items-center gap-1 whitespace-nowrap px-0.5 text-[11px] font-extrabold tabular-nums text-stone-800"
                >
                  {frameLoading && (
                    <Loader2
                      data-testid="ndvi-frame-loading-spinner"
                      className="h-3 w-3 shrink-0 animate-spin text-emerald-700"
                      aria-label="Uydu görüntüsü yükleniyor"
                    />
                  )}
                  {currentScene ? formatShortDate(currentScene.date) : '—'}
                </span>

                {chronologicalScenes.length >= 2 && (
                  <button
                    type="button"
                    aria-label="Sonraki uydu geçişi"
                    disabled={chronoIdx >= chronologicalScenes.length - 1}
                    onClick={() => {
                      const next = chronologicalScenes[chronoIdx + 1];
                      if (next) onSelectScene(next.id);
                    }}
                    className="flex h-7 w-7 shrink-0 items-center justify-center rounded-md border border-stone-200 bg-stone-50 text-stone-700 hover:bg-stone-100 disabled:opacity-35"
                  >
                    <ChevronRight className="h-3.5 w-3.5" />
                  </button>
                )}

                {chronologicalScenes.length >= 2 && onTogglePlay && (
                  <button
                    type="button"
                    data-testid="ndvi-timeline-play-btn"
                    aria-label={
                      isPlaying ? 'Sezon filmini duraklat' : 'Sezon filmini oynat'
                    }
                    aria-pressed={isPlaying}
                    title={isPlaying ? 'Duraklat' : 'Sezon filmini oynat'}
                    onClick={onTogglePlay}
                    className={[
                      'flex h-7 w-7 shrink-0 items-center justify-center rounded-md transition',
                      isPlaying
                        ? 'bg-amber-500 text-emerald-950'
                        : 'border border-emerald-200 bg-emerald-50 text-emerald-800 hover:bg-emerald-100',
                    ].join(' ')}
                  >
                    {isPlaying ? (
                      <Pause className="h-3.5 w-3.5" />
                    ) : (
                      <Play className="h-3.5 w-3.5" />
                    )}
                  </button>
                )}
              </>
            )}
          </div>

          {/* Ayar Çekmecesini Genişlet */}
          {onToggleExpanded && (
            <button
              type="button"
              data-testid="ndvi-panel-toggle-expand"
              aria-expanded={false}
              aria-label="Uydu ayar panelini genişlet"
              title="Ayarlar, Şeffaflık ve Kıyaslama"
              onClick={onToggleExpanded}
              className="inline-flex h-8 shrink-0 items-center gap-1 whitespace-nowrap rounded-lg border border-stone-200 bg-stone-50 px-2 text-[11px] font-bold text-stone-700 transition hover:bg-stone-100"
            >
              <SlidersHorizontal className="h-3 w-3 shrink-0 text-emerald-700" />
              <span className="hidden min-[410px]:inline">Ayarlar</span>
              <ChevronUp className="h-3 w-3 shrink-0 sm:hidden" />
              <ChevronDown className="hidden h-3 w-3 shrink-0 sm:inline" />
            </button>
          )}

          {/* Katmanı Kapat */}
          <button
            type="button"
            onClick={onClose}
            aria-label="NDVI katmanını kapat"
            title="Uydu katmanını kapat"
            className="flex h-8 w-7 shrink-0 items-center justify-center rounded-lg text-stone-500 transition hover:bg-stone-100 hover:text-stone-800"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* İnce Renk Skalası Şeridi (haritayı kapatmadan renk anlamını gösterir) */}
        {scenes.length > 0 && (
          <div data-testid="ndvi-mini-legend" className="mt-1.5">
            <div
              className="h-1.5 w-full rounded-full border border-stone-200/80"
              style={{ background: activeMeta.legendGradient }}
            />
            <div className="mt-0.5 flex justify-between text-[9px] font-semibold text-stone-500">
              <span>{activeMeta.legendStops[0]}</span>
              <span>{activeMeta.legendStops[1]}</span>
              <span>{activeMeta.legendStops[2]}</span>
              <span>{activeMeta.legendStops[3]}</span>
            </div>
          </div>
        )}
      </div>
    );
  }

  // Genişletilmiş Görünüm (Mobilde Alttan Açılır Çekmece / Masaüstünde Sağ Üst Kompakt Kart)
  return (
    <div
      data-testid="ndvi-overlay-panel"
      data-expanded="true"
      className="max-h-[58dvh] w-full overflow-y-auto rounded-2xl border border-emerald-200 bg-white/98 p-3 shadow-2xl backdrop-blur sm:max-h-[calc(100dvh-160px)] sm:w-72"
    >
      {/* Mobil Çekmece Tutamacı (dokununca küçültür) */}
      {onToggleExpanded && (
        <button
          type="button"
          onClick={onToggleExpanded}
          aria-label="Paneli küçült"
          className="mx-auto mb-2 flex h-3 w-12 items-center justify-center sm:hidden"
        >
          <span className="h-1 w-10 rounded-full bg-stone-300" />
        </button>
      )}

      <div className="flex items-center justify-between gap-2">
        <span className="flex items-center gap-1.5 text-xs font-extrabold text-emerald-950">
          <Satellite className="h-3.5 w-3.5 text-emerald-700" />
          Uydu Katmanı (Sentinel-2)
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
          {onToggleExpanded && (
            <button
              type="button"
              data-testid="ndvi-panel-toggle-expand"
              aria-expanded={true}
              aria-label="Uydu ayar panelini küçült"
              title="Küçült (katman haritada açık kalır)"
              onClick={onToggleExpanded}
              className="rounded-lg p-1 text-stone-500 transition hover:bg-stone-100 hover:text-emerald-800"
            >
              <ChevronDown className="h-3.5 w-3.5 sm:hidden" />
              <ChevronUp className="hidden h-3.5 w-3.5 sm:inline" />
            </button>
          )}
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

      {/* 4 Ücretsiz Uydu Katmanı Seçici */}
      {onSelectIndex && (
        <div
          className="mt-2 grid grid-cols-4 gap-1 rounded-xl border border-stone-200 bg-stone-100/80 p-0.5"
          role="group"
          aria-label="Uydu katman türü"
        >
          {SATELLITE_INDEX_OPTIONS.map((opt) => {
            const active = indexId === opt.id;
            return (
              <button
                key={opt.id}
                type="button"
                data-testid={`map-satellite-layer-${opt.id}`}
                aria-pressed={active}
                title={opt.label}
                onClick={() => onSelectIndex(opt.id)}
                className={[
                  'rounded-lg px-1 py-1 text-[10px] font-bold transition',
                  active
                    ? 'bg-emerald-700 text-white shadow-2xs'
                    : 'text-stone-600 hover:text-stone-900',
                ].join(' ')}
              >
                {opt.shortLabel}
              </button>
            );
          })}
        </div>
      )}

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
          {/* Tarih Seçici */}
          <div>
            <div className="flex items-center justify-between gap-2">
              <label
                htmlFor="ndvi-scene-select"
                className="block text-[10px] font-bold uppercase text-stone-500"
              >
                Uydu Geçiş Tarihi
              </label>
              <span className="text-[10px] font-semibold text-stone-400">
                Son {scenes.length}/{MAX_NDVI_SATELLITE_PASSES}
              </span>
            </div>
            <select
              id="ndvi-scene-select"
              aria-label="NDVI uydu geçiş tarihi"
              value={activeSceneId}
              onChange={(e) => onSelectScene(e.target.value)}
              className="mt-1 h-8 w-full rounded-lg border border-stone-200 bg-white px-2 text-xs font-semibold text-stone-800"
            >
              {scenes.map((sc) => (
                <option key={sc.id} value={sc.id}>
                  {new Date(sc.date).toLocaleDateString('tr-TR')} • %
                  {Math.round(sc.cloudCoverPercent)} bölge bulutu
                </option>
              ))}
            </select>
          </div>

          {/* Zaman Çizelgesi + Oynat (Sezon Filmi) */}
          {chronologicalScenes.length >= 2 && (
            <div
              data-testid="ndvi-timeline-controls"
              className="rounded-xl border border-stone-200 bg-stone-50/80 p-2"
            >
              <div className="flex items-center justify-between gap-1.5">
                <div className="flex items-center gap-1">
                  <button
                    type="button"
                    aria-label="Önceki uydu geçişi"
                    disabled={chronoIdx <= 0}
                    onClick={() => {
                      const prev = chronologicalScenes[chronoIdx - 1];
                      if (prev) onSelectScene(prev.id);
                    }}
                    className="rounded-md border border-stone-200 bg-white p-1 text-stone-600 hover:bg-stone-100 disabled:opacity-40"
                  >
                    <ChevronLeft className="h-3 w-3" />
                  </button>

                  {onTogglePlay && (
                    <button
                      type="button"
                      data-testid="ndvi-timeline-play-btn"
                      aria-label={
                        isPlaying
                          ? 'Sezon filmini duraklat'
                          : 'Sezon filmini oynat'
                      }
                      aria-pressed={isPlaying}
                      onClick={onTogglePlay}
                      className={[
                        'inline-flex items-center gap-1 rounded-md px-2 py-1 text-[10px] font-bold transition',
                        isPlaying
                          ? 'bg-amber-500 text-emerald-950'
                          : 'bg-emerald-700 text-white hover:bg-emerald-800',
                      ].join(' ')}
                    >
                      {isPlaying ? (
                        <>
                          <Pause className="h-2.5 w-2.5" />
                          Duraklat
                        </>
                      ) : (
                        <>
                          <Play className="h-2.5 w-2.5" />
                          Oynat
                        </>
                      )}
                    </button>
                  )}

                  <button
                    type="button"
                    aria-label="Sonraki uydu geçişi"
                    disabled={chronoIdx >= chronologicalScenes.length - 1}
                    onClick={() => {
                      const next = chronologicalScenes[chronoIdx + 1];
                      if (next) onSelectScene(next.id);
                    }}
                    className="rounded-md border border-stone-200 bg-white p-1 text-stone-600 hover:bg-stone-100 disabled:opacity-40"
                  >
                    <ChevronRight className="h-3 w-3" />
                  </button>
                </div>

                <span className="inline-flex items-center gap-1 text-[10px] font-bold text-stone-600">
                  {frameLoading && (
                    <Loader2
                      data-testid="ndvi-frame-loading-spinner"
                      className="h-3 w-3 animate-spin text-emerald-700"
                      aria-label="Uydu görüntüsü yükleniyor"
                    />
                  )}
                  {chronoIdx + 1}/{chronologicalScenes.length}
                </span>
              </div>

              <input
                type="range"
                aria-label="Uydu geçiş zaman çizelgesi"
                min={0}
                max={chronologicalScenes.length - 1}
                step={1}
                value={chronoIdx}
                onChange={(e) => {
                  const target = chronologicalScenes[Number(e.target.value)];
                  if (target) onSelectScene(target.id);
                }}
                className="mt-1.5 h-1.5 w-full cursor-pointer accent-emerald-700"
              />
              <div className="mt-0.5 flex justify-between text-[9.5px] font-medium text-stone-400">
                <span>{formatShortDate(chronologicalScenes[0].date)}</span>
                <span>
                  {formatShortDate(
                    chronologicalScenes[chronologicalScenes.length - 1].date,
                  )}
                </span>
              </div>
            </div>
          )}

          {/* Hızlı Araçlar: Parsellere Odaklan + İki Tarih A/B Kıyasla */}
          {(onToggleFocusOwnParcels || (onToggleCompare && scenes.length >= 2)) && (
            <div className="flex flex-wrap items-center gap-1.5">
              {onToggleFocusOwnParcels && (
                <button
                  type="button"
                  data-testid="ndvi-parcel-mask-toggle"
                  disabled={!hasOwnParcels}
                  aria-pressed={focusOwnParcels}
                  onClick={onToggleFocusOwnParcels}
                  className={[
                    'inline-flex flex-1 items-center justify-center gap-1 rounded-lg border px-2 py-1.5 text-[10.5px] font-bold transition disabled:opacity-40',
                    focusOwnParcels
                      ? 'border-emerald-600 bg-emerald-700 text-white'
                      : 'border-stone-200 bg-white text-stone-700 hover:bg-stone-100',
                  ].join(' ')}
                >
                  <Focus className="h-3 w-3" />
                  Parsellere Odaklan
                </button>
              )}

              {onToggleCompare && scenes.length >= 2 && (
                <button
                  type="button"
                  data-testid="ndvi-compare-toggle-btn"
                  aria-pressed={compareEnabled}
                  onClick={onToggleCompare}
                  className={[
                    'inline-flex items-center justify-center gap-1 rounded-lg border px-2 py-1.5 text-[10.5px] font-bold transition',
                    compareEnabled
                      ? 'border-amber-500 bg-amber-100 text-amber-950'
                      : 'border-stone-200 bg-white text-stone-700 hover:bg-stone-100',
                  ].join(' ')}
                >
                  <ArrowLeftRight className="h-3 w-3" />
                  A/B Kıyasla
                </button>
              )}
            </div>
          )}

          {/* İki Tarih Hızlı Önce/Sonra Geçiş Kutusu */}
          {compareEnabled &&
            scenes.length >= 2 &&
            onSelectCompareScene &&
            onSelectCompareSlot && (
              <div
                data-testid="ndvi-compare-panel"
                className="space-y-1.5 rounded-xl border border-amber-200 bg-amber-50/70 p-2"
              >
                <label className="block text-[10px] font-bold text-amber-950">
                  Önce (A) Tarihi Seç:
                  <select
                    aria-label="Harita kıyaslama baz tarihi"
                    value={effectiveCompareId}
                    onChange={(e) => onSelectCompareScene(e.target.value)}
                    className="mt-1 h-7 w-full rounded-md border border-amber-300 bg-white px-2 text-[11px] font-semibold text-stone-800"
                  >
                    {scenes.map((sc) => (
                      <option key={sc.id} value={sc.id}>
                        {new Date(sc.date).toLocaleDateString('tr-TR')} • %
                        {Math.round(sc.cloudCoverPercent)} bölge bulutu
                      </option>
                    ))}
                  </select>
                </label>

                <div className="grid grid-cols-2 gap-1">
                  <button
                    type="button"
                    data-testid="ndvi-compare-slot-before"
                    aria-pressed={compareActiveSlot === 'before'}
                    onClick={() => onSelectCompareSlot('before')}
                    className={[
                      'rounded-lg px-2 py-1 text-[10px] font-bold transition',
                      compareActiveSlot === 'before'
                        ? 'bg-amber-600 text-white shadow-2xs'
                        : 'border border-amber-200 bg-white text-amber-950 hover:bg-amber-100',
                    ].join(' ')}
                  >
                    Önce (A)
                    {compareScene ? ` • ${formatShortDate(compareScene.date)}` : ''}
                  </button>
                  <button
                    type="button"
                    data-testid="ndvi-compare-slot-after"
                    aria-pressed={compareActiveSlot === 'after'}
                    onClick={() => onSelectCompareSlot('after')}
                    className={[
                      'rounded-lg px-2 py-1 text-[10px] font-bold transition',
                      compareActiveSlot === 'after'
                        ? 'bg-emerald-700 text-white shadow-2xs'
                        : 'border border-amber-200 bg-white text-amber-950 hover:bg-amber-100',
                    ].join(' ')}
                  >
                    Sonra (B)
                    {currentScene ? ` • ${formatShortDate(currentScene.date)}` : ''}
                  </button>
                </div>
              </div>
            )}

          {/* Katman Şeffaflığı */}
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

          {/* Dinamik Katman Renk Skalası Lejandı */}
          <div data-testid="ndvi-layer-legend">
            <p className="mb-1 text-[10px] font-bold text-stone-600">
              {activeMeta.label}
            </p>
            <div
              className="h-2.5 w-full rounded-full border border-stone-200"
              style={{ background: activeMeta.legendGradient }}
            />
            <div className="mt-1 flex justify-between text-[9.5px] font-semibold text-stone-500">
              {activeMeta.legendStops.map((stop) => (
                <span key={stop}>{stop}</span>
              ))}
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
