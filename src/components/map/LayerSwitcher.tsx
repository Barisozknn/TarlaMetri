import { useEffect, useRef, useState } from 'react';
import { Layers, Check, Satellite, Map as MapIcon, Globe2 } from 'lucide-react';
import { MAP_LAYER_OPTIONS, type MapLayerId } from '../../constants/mapLayers';

interface LayerSwitcherProps {
  activeLayer: MapLayerId;
  onSelectLayer: (layerId: MapLayerId) => void;
}

const LAYER_ICONS: Record<MapLayerId, typeof Satellite> = {
  hybrid: Globe2,
  satellite: Satellite,
  street: MapIcon,
};

export function LayerSwitcher({ activeLayer, onSelectLayer }: LayerSwitcherProps) {
  const [open, setOpen] = useState(false);
  const containerRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    const handleOutsideClick = (event: MouseEvent) => {
      if (
        containerRef.current &&
        !containerRef.current.contains(event.target as Node)
      ) {
        setOpen(false);
      }
    };
    const handleEscape = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setOpen(false);
    };
    document.addEventListener('mousedown', handleOutsideClick);
    window.addEventListener('keydown', handleEscape);
    return () => {
      document.removeEventListener('mousedown', handleOutsideClick);
      window.removeEventListener('keydown', handleEscape);
    };
  }, [open]);

  const currentOption =
    MAP_LAYER_OPTIONS.find((opt) => opt.id === activeLayer) ?? MAP_LAYER_OPTIONS[0];

  return (
    <div ref={containerRef} className="relative">
      <button
        type="button"
        onClick={() => setOpen((prev) => !prev)}
        aria-label="Harita katmanını değiştir"
        aria-expanded={open}
        aria-haspopup="menu"
        className="flex h-9 w-9 shrink-0 items-center justify-center gap-2 rounded-xl border border-stone-200/90 bg-white/95 text-xs font-semibold text-stone-800 shadow-md backdrop-blur transition hover:bg-white active:scale-[0.98] sm:h-10 sm:w-auto sm:px-3"
      >
        <Layers className="h-4 w-4 text-emerald-700" aria-hidden="true" />
        <span className="hidden sm:inline">{currentOption.shortLabel}</span>
      </button>

      {open && (
        <div
          role="menu"
          aria-label="Harita katman seçenekleri"
          className="absolute right-11 top-0 z-30 w-60 max-w-[calc(100vw-4.5rem)] rounded-2xl border border-stone-200 bg-white/98 p-2 shadow-xl backdrop-blur sm:right-0 sm:top-12 sm:w-64 sm:max-w-none"
        >
          <p className="px-2.5 py-1.5 text-[11px] font-semibold uppercase tracking-wider text-stone-500">
            Harita Altlığı
          </p>
          <div className="space-y-1">
            {MAP_LAYER_OPTIONS.map((option) => {
              const Icon = LAYER_ICONS[option.id];
              const isSelected = option.id === activeLayer;
              return (
                <button
                  key={option.id}
                  type="button"
                  role="menuitemradio"
                  aria-checked={isSelected}
                  onClick={() => {
                    onSelectLayer(option.id);
                    setOpen(false);
                  }}
                  className={[
                    'flex w-full items-start gap-2.5 rounded-xl px-2.5 py-2 text-left transition',
                    isSelected
                      ? 'bg-emerald-50 text-emerald-950 ring-1 ring-emerald-200'
                      : 'text-stone-700 hover:bg-stone-100',
                  ].join(' ')}
                >
                  <div
                    className={[
                      'mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-lg',
                      isSelected
                        ? 'bg-emerald-700 text-white'
                        : 'bg-stone-100 text-stone-600',
                    ].join(' ')}
                  >
                    <Icon className="h-4 w-4" aria-hidden="true" />
                  </div>
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center justify-between gap-1">
                      <span className="truncate text-xs font-semibold">
                        {option.label}
                      </span>
                      {isSelected && (
                        <Check
                          className="h-3.5 w-3.5 shrink-0 text-emerald-700"
                          aria-hidden="true"
                        />
                      )}
                    </div>
                    <p className="mt-0.5 text-[11px] leading-snug text-stone-500">
                      {option.description}
                    </p>
                  </div>
                </button>
              );
            })}
          </div>
        </div>
      )}
    </div>
  );
}
