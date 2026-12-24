import { useEffect, useRef, useState } from 'react';
import { Loader2, MapPin, Search, X } from 'lucide-react';
import {
  searchTurkishPlaces,
  type PlaceSearchResult,
} from '../../services/geocodingService';

interface MapPlaceSearchProps {
  onSelectPlace: (place: PlaceSearchResult) => void;
  searchFn?: (query: string) => Promise<PlaceSearchResult[]>;
}

export function MapPlaceSearch({
  onSelectPlace,
  searchFn = searchTurkishPlaces,
}: MapPlaceSearchProps) {
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState('');
  const [results, setResults] = useState<PlaceSearchResult[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [hasSearched, setHasSearched] = useState(false);

  const containerRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const requestSeqRef = useRef(0);

  // Dışarı tıklanınca arama panelini kapat
  useEffect(() => {
    if (!open) return;
    const handlePointerDown = (event: MouseEvent) => {
      if (
        containerRef.current &&
        !containerRef.current.contains(event.target as Node)
      ) {
        setOpen(false);
      }
    };
    document.addEventListener('mousedown', handlePointerDown);
    return () => document.removeEventListener('mousedown', handlePointerDown);
  }, [open]);

  // Açılınca input'a odaklan
  useEffect(() => {
    if (open) {
      inputRef.current?.focus();
    }
  }, [open]);

  const executeSearch = async (text: string) => {
    const trimmed = text.trim();
    if (trimmed.length < 2) {
      setResults([]);
      setError(null);
      setHasSearched(false);
      setLoading(false);
      return;
    }

    const seq = ++requestSeqRef.current;
    setLoading(true);
    setError(null);

    try {
      const items = await searchFn(trimmed);
      if (seq !== requestSeqRef.current) return;
      setResults(items);
      setHasSearched(true);
    } catch {
      if (seq !== requestSeqRef.current) return;
      setResults([]);
      setHasSearched(true);
      setError('Konum araması şu an yapılamadı. İnternet bağlantınızı kontrol edin.');
    } finally {
      if (seq === requestSeqRef.current) {
        setLoading(false);
      }
    }
  };

  // Debounce ile otomatik arama
  useEffect(() => {
    if (!open) return;
    const trimmed = query.trim();
    if (trimmed.length < 2) {
      setResults([]);
      setError(null);
      setHasSearched(false);
      setLoading(false);
      return;
    }

    const timer = window.setTimeout(() => {
      void executeSearch(trimmed);
    }, 350);

    return () => window.clearTimeout(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [query, open]);

  const handleSelect = (place: PlaceSearchResult) => {
    onSelectPlace(place);
    setQuery(place.label);
    setResults([]);
    setHasSearched(false);
    setOpen(false);
  };

  if (!open) {
    return (
      <button
        type="button"
        onClick={() => setOpen(true)}
        aria-label="Köy veya ilçe ara"
        title="Haritada Köy, Mahalle veya İlçe Ara"
        data-testid="map-place-search-trigger"
        className="inline-flex h-9 w-9 shrink-0 items-center justify-center gap-1.5 rounded-xl border border-stone-200/90 bg-white/95 text-xs font-semibold text-stone-800 shadow-md backdrop-blur transition hover:bg-white active:scale-[0.98] sm:h-10 sm:w-auto sm:px-3"
      >
        <Search className="h-4 w-4 text-emerald-700" aria-hidden="true" />
        <span className="hidden sm:inline">Köy / İlçe Ara</span>
      </button>
    );
  }

  return (
    <div
      ref={containerRef}
      data-testid="map-place-search-panel"
      className="absolute left-0 top-0 z-40 w-[calc(100vw-1.5rem)] sm:relative sm:left-auto sm:top-auto sm:w-72"
    >
      <form
        onSubmit={(e) => {
          e.preventDefault();
          void executeSearch(query);
        }}
        className="flex h-10 items-center gap-1.5 rounded-xl border border-emerald-500/70 bg-white/98 px-2.5 shadow-lg backdrop-blur ring-2 ring-emerald-500/20"
      >
        {loading ? (
          <Loader2
            className="h-4 w-4 shrink-0 animate-spin text-emerald-600"
            aria-hidden="true"
          />
        ) : (
          <Search className="h-4 w-4 shrink-0 text-emerald-700" aria-hidden="true" />
        )}
        <input
          ref={inputRef}
          type="text"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === 'Escape') {
              setOpen(false);
            }
          }}
          placeholder="Köy, mahalle, ilçe ara..."
          aria-label="Haritada köy, mahalle veya ilçe ara"
          className="w-full min-w-0 bg-transparent text-xs font-medium text-stone-900 placeholder:text-stone-400 focus:outline-none"
        />
        {query && (
          <button
            type="button"
            onClick={() => {
              setQuery('');
              setResults([]);
              setHasSearched(false);
              setError(null);
              inputRef.current?.focus();
            }}
            aria-label="Aramayı temizle"
            className="rounded-md p-1 text-stone-400 transition hover:bg-stone-100 hover:text-stone-700"
          >
            <X className="h-3.5 w-3.5" />
          </button>
        )}
        <button
          type="button"
          onClick={() => setOpen(false)}
          aria-label="Konum aramasını kapat"
          className="rounded-md px-1.5 py-0.5 text-[11px] font-semibold text-stone-500 transition hover:bg-stone-100 hover:text-stone-800"
        >
          Kapat
        </button>
      </form>

      {(error || results.length > 0 || (hasSearched && !loading && query.trim().length >= 2)) && (
        <div
          role="listbox"
          aria-label="Konum arama sonuçları"
          data-testid="map-place-search-results"
          className="absolute inset-x-0 top-full z-40 mt-1.5 max-h-64 overflow-y-auto rounded-xl border border-stone-200/90 bg-white/98 p-1 shadow-xl backdrop-blur"
        >
          {error && (
            <p className="px-2.5 py-2 text-xs text-red-600">{error}</p>
          )}

          {!error && results.length === 0 && hasSearched && !loading && (
            <p className="px-2.5 py-2 text-xs text-stone-500">
              “{query.trim()}” için Türkiye içinde eşleşen köy veya ilçe bulunamadı.
            </p>
          )}

          {results.map((place) => (
            <button
              key={place.id}
              type="button"
              role="option"
              aria-selected="false"
              onClick={() => handleSelect(place)}
              className="flex w-full items-start gap-2 rounded-lg px-2.5 py-2 text-left transition hover:bg-emerald-50"
            >
              <MapPin
                className="mt-0.5 h-3.5 w-3.5 shrink-0 text-emerald-600"
                aria-hidden="true"
              />
              <span className="min-w-0 flex-1">
                <span className="block truncate text-xs font-semibold text-stone-900">
                  {place.label}
                </span>
                {place.subLabel && (
                  <span className="block truncate text-[11px] text-stone-500">
                    {place.subLabel}
                  </span>
                )}
              </span>
            </button>
          ))}
        </div>
      )}
    </div>
  );
}
