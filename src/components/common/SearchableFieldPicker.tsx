import { useEffect, useMemo, useRef, useState, type CSSProperties } from 'react';
import {
  Check,
  ChevronDown,
  MapPin,
  PauseCircle,
  Search,
  Sprout,
  X,
} from 'lucide-react';
import { getFieldUsageBadgeText, isFallowCrop } from '../../constants/crops';
import type { Field } from '../../types';

/**
 * 10 veya daha az tarla varsa mevcut hızlı buton/select görünümü korunur.
 * 10'dan fazla tarla olduğunda aramalı ve kompakt tarla seçici devreye girer.
 */
export const COMPACT_FIELD_PICKER_THRESHOLD = 10;

function useVisualViewportOverlayStyle(active: boolean): CSSProperties | undefined {
  const [metrics, setMetrics] = useState<{
    height: number;
    offsetTop: number;
  } | null>(null);

  useEffect(() => {
    if (!active || typeof window === 'undefined' || !window.visualViewport) {
      setMetrics(null);
      return;
    }
    const vv = window.visualViewport;
    const sync = () => {
      const isCompactOrKeyboardOpen =
        window.innerWidth < 640 || vv.height < window.innerHeight - 40;
      if (!isCompactOrKeyboardOpen) {
        setMetrics(null);
        return;
      }
      setMetrics({
        height: Math.round(vv.height),
        offsetTop: Math.max(0, Math.round(vv.offsetTop)),
      });
    };
    sync();
    vv.addEventListener('resize', sync);
    vv.addEventListener('scroll', sync);
    window.addEventListener('resize', sync);
    return () => {
      vv.removeEventListener('resize', sync);
      vv.removeEventListener('scroll', sync);
      window.removeEventListener('resize', sync);
    };
  }, [active]);

  if (!metrics) return undefined;
  return {
    top: `${metrics.offsetTop}px`,
    height: `${metrics.height}px`,
    bottom: 'auto',
  };
}

export function matchesFieldSearch(field: Field, query: string): boolean {
  const q = query.trim().toLocaleLowerCase('tr-TR');
  if (!q) return true;

  const usage = getFieldUsageBadgeText(field);
  const adaParsel =
    field.tkgmInfo?.ada && field.tkgmInfo?.parsel
      ? `${field.tkgmInfo.ada}/${field.tkgmInfo.parsel}`
      : '';

  const haystack = [
    field.customName,
    usage,
    field.tkgmInfo?.il,
    field.tkgmInfo?.ilce,
    field.tkgmInfo?.mahalle,
    field.tkgmInfo?.mevkii,
    field.tkgmInfo?.ada,
    field.tkgmInfo?.parsel,
    adaParsel,
    field.notes,
  ]
    .filter(Boolean)
    .join(' ')
    .toLocaleLowerCase('tr-TR');

  return haystack.includes(q);
}

function getFieldSubLabel(field: Field): string {
  const parts: string[] = [];
  const loc = field.tkgmInfo?.mahalle || field.tkgmInfo?.mevkii || field.tkgmInfo?.ilce;
  if (loc) parts.push(loc);
  if (field.tkgmInfo?.ada && field.tkgmInfo?.parsel) {
    parts.push(`${field.tkgmInfo.ada}/${field.tkgmInfo.parsel}`);
  }
  return parts.join(' • ');
}

export interface SearchableFieldMultiSelectProps {
  fields: Field[];
  selectedIds: string[];
  onChange: (nextIds: string[]) => void;
  title?: string;
  emptyLabel?: string;
  emptyOptionLabel?: string;
  singleSelect?: boolean;
  allowEmpty?: boolean;
  allowCropQuickSelect?: boolean;
  ariaLabel?: string;
  testId?: string;
}

export function SearchableFieldMultiSelect({
  fields,
  selectedIds,
  onChange,
  title = 'Tarla Seçimi',
  emptyLabel = 'Tüm Tarlalar',
  emptyOptionLabel,
  singleSelect = false,
  allowEmpty = true,
  allowCropQuickSelect = true,
  ariaLabel = 'Tarla seçiciyi aç',
  testId = 'searchable-field-multi-select',
}: SearchableFieldMultiSelectProps) {
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState('');
  const [activeGroupTab, setActiveGroupTab] = useState<'all' | 'crop' | 'location'>('all');
  const searchInputRef = useRef<HTMLInputElement>(null);
  const viewportOverlayStyle = useVisualViewportOverlayStyle(open);

  useEffect(() => {
    if (!open) return;
    setQuery('');
    const timer = window.setTimeout(
      () => searchInputRef.current?.focus({ preventScroll: true }),
      20,
    );
    const handleKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.stopPropagation();
        setOpen(false);
      }
    };
    window.addEventListener('keydown', handleKey);
    return () => {
      window.clearTimeout(timer);
      window.removeEventListener('keydown', handleKey);
    };
  }, [open]);

  const selectedSet = useMemo(() => new Set(selectedIds), [selectedIds]);
  const selectedFields = useMemo(
    () => fields.filter((f) => selectedSet.has(f.id)),
    [fields, selectedSet],
  );
  const selectedDekar = useMemo(
    () =>
      Math.round(
        selectedFields.reduce((sum, f) => sum + f.calculatedAreaDekar, 0) * 100,
      ) / 100,
    [selectedFields],
  );

  const cropGroups = useMemo(() => {
    const map = new Map<string, string[]>();
    for (const f of fields) {
      const label = getFieldUsageBadgeText(f)?.trim();
      if (!label) continue;
      const list = map.get(label) ?? [];
      list.push(f.id);
      map.set(label, list);
    }
    return Array.from(map.entries())
      .filter(([, ids]) => ids.length >= 2)
      .sort((a, b) => b[1].length - a[1].length);
  }, [fields]);

  const locationGroups = useMemo(() => {
    const map = new Map<string, string[]>();
    for (const f of fields) {
      const loc = f.tkgmInfo?.mahalle || f.tkgmInfo?.mevkii || f.tkgmInfo?.ilce;
      if (!loc) continue;
      const list = map.get(loc) ?? [];
      list.push(f.id);
      map.set(loc, list);
    }
    return Array.from(map.entries())
      .filter(([, ids]) => ids.length >= 2)
      .sort((a, b) => b[1].length - a[1].length);
  }, [fields]);

  const filteredFields = useMemo(
    () => fields.filter((f) => matchesFieldSearch(f, query)),
    [fields, query],
  );

  const toggleField = (fieldId: string) => {
    if (singleSelect) {
      onChange([fieldId]);
      setOpen(false);
      return;
    }
    if (selectedSet.has(fieldId)) {
      if (!allowEmpty && selectedIds.length <= 1) return;
      onChange(selectedIds.filter((id) => id !== fieldId));
    } else {
      onChange([...selectedIds, fieldId]);
    }
  };

  const triggerSummary =
    selectedFields.length === 0
      ? emptyLabel
      : selectedFields.length === 1
        ? `${selectedFields[0].customName} (${selectedFields[0].calculatedAreaDekar.toLocaleString('tr-TR')} da)`
        : `${selectedFields.length} tarla seçili • ${selectedDekar.toLocaleString('tr-TR')} da`;

  return (
    <div data-testid={testId} className="space-y-2">
      <button
        type="button"
        onClick={() => setOpen(true)}
        aria-label={ariaLabel}
        aria-expanded={open}
        className="flex h-10 w-full items-center justify-between gap-2 rounded-xl border border-stone-300 bg-white px-3 text-left text-xs font-semibold text-stone-800 shadow-2xs transition hover:border-emerald-500 focus:border-emerald-600 focus:outline-none"
      >
        <span className="flex min-w-0 items-center gap-2">
          <Search className="h-3.5 w-3.5 shrink-0 text-emerald-700" aria-hidden="true" />
          <span className="truncate">{triggerSummary}</span>
        </span>
        <span className="flex shrink-0 items-center gap-1.5">
          <span className="rounded-md bg-stone-100 px-1.5 py-0.5 text-[10px] font-bold text-stone-600">
            {fields.length} tarla
          </span>
          <ChevronDown className="h-4 w-4 text-stone-400" aria-hidden="true" />
        </span>
      </button>

      {/* Seçili tarlaların kompakt özeti (tek tıkla kaldırma) */}
      {!singleSelect && selectedFields.length > 0 && (
        <div className="flex flex-wrap items-center gap-1.5">
          {selectedFields.slice(0, 4).map((f) => (
            <span
              key={f.id}
              className="inline-flex items-center gap-1 rounded-lg border border-emerald-200 bg-emerald-50 px-2 py-0.5 text-[11px] font-semibold text-emerald-900"
            >
              <span className="max-w-[140px] truncate">{f.customName}</span>
              {(allowEmpty || selectedFields.length > 1) && (
                <button
                  type="button"
                  onClick={() => toggleField(f.id)}
                  aria-label={`${f.customName} seçimini kaldır`}
                  className="rounded p-0.5 hover:bg-emerald-200/70"
                >
                  <X className="h-3 w-3" />
                </button>
              )}
            </span>
          ))}
          {selectedFields.length > 4 && (
            <button
              type="button"
              onClick={() => setOpen(true)}
              className="rounded-lg bg-stone-100 px-2 py-0.5 text-[11px] font-semibold text-stone-600 hover:bg-stone-200"
            >
              +{selectedFields.length - 4} tarla daha
            </button>
          )}
          {allowEmpty && (
            <button
              type="button"
              onClick={() => onChange([])}
              className="text-[11px] font-semibold text-stone-500 underline hover:text-stone-800"
            >
              Temizle
            </button>
          )}
        </div>
      )}

      {/* Aramalı Seçim Penceresi */}
      {open && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label={title}
          data-testid="searchable-field-picker-dialog"
          style={viewportOverlayStyle}
          onClick={(e) => {
            e.stopPropagation();
            setOpen(false);
          }}
          className="safe-area-modal-inset fixed inset-0 z-[65] flex items-start justify-center bg-stone-950/60 backdrop-blur-xs sm:items-center"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="flex max-h-full w-full flex-col overflow-hidden rounded-2xl border border-stone-200 bg-white shadow-2xl sm:max-h-[85dvh] sm:max-w-lg sm:rounded-3xl"
          >
            {/* Başlık */}
            <div className="flex shrink-0 items-center justify-between border-b border-stone-200 px-4 py-3">
              <div>
                <h3 className="text-sm font-bold text-stone-900">{title}</h3>
                <p className="text-[11px] text-stone-500">
                  {selectedFields.length > 0
                    ? `${selectedFields.length} / ${fields.length} tarla seçili (${selectedDekar.toLocaleString('tr-TR')} da)`
                    : `${fields.length} kayıtlı tarla içinde arayın`}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setOpen(false)}
                aria-label="Tarla seçiciyi kapat"
                className="rounded-xl p-1.5 text-stone-400 hover:bg-stone-100 hover:text-stone-700"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            {/* Arama Kutusu & Hızlı Gruplar */}
            <div className="shrink-0 space-y-2 border-b border-stone-100 bg-stone-50/70 p-3">
              <div className="relative">
                <Search
                  className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-stone-400"
                  aria-hidden="true"
                />
                <input
                  ref={searchInputRef}
                  type="text"
                  value={query}
                  onChange={(e) => setQuery(e.target.value)}
                  placeholder="Tarla adı, köy/mevkii, ada/parsel veya ürün ara..."
                  aria-label="Tarla listesinde ara"
                  className="h-10 w-full rounded-xl border border-stone-300 bg-white pl-9 pr-8 text-base font-medium text-stone-900 focus:border-emerald-600 focus:outline-none sm:text-xs"
                />
                {query && (
                  <button
                    type="button"
                    onClick={() => setQuery('')}
                    aria-label="Tarla aramasını temizle"
                    className="absolute right-2.5 top-1/2 -translate-y-1/2 rounded p-1 text-stone-400 hover:text-stone-700"
                  >
                    <X className="h-3.5 w-3.5" />
                  </button>
                )}
              </div>

              {!singleSelect && (
                <div className="flex flex-wrap items-center gap-1.5">
                  {allowEmpty && emptyOptionLabel && (
                    <button
                      type="button"
                      onClick={() => {
                        onChange([]);
                        setOpen(false);
                      }}
                      className={[
                        'rounded-lg border px-2.5 py-1 text-[11px] font-semibold transition',
                        selectedIds.length === 0
                          ? 'border-amber-400 bg-amber-100 text-amber-950'
                          : 'border-stone-200 bg-white text-stone-700 hover:bg-stone-100',
                      ].join(' ')}
                    >
                      {emptyOptionLabel}
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => onChange(filteredFields.map((f) => f.id))}
                    className="rounded-lg bg-emerald-100 px-2.5 py-1 text-[11px] font-semibold text-emerald-800 hover:bg-emerald-200"
                  >
                    {query.trim()
                      ? `Listelenenleri Seç (${filteredFields.length})`
                      : `Tümünü Seç (${fields.length})`}
                  </button>
                  {selectedIds.length > 0 && allowEmpty && (
                    <button
                      type="button"
                      onClick={() => onChange([])}
                      className="rounded-lg border border-stone-200 bg-white px-2.5 py-1 text-[11px] font-semibold text-stone-600 hover:bg-stone-100"
                    >
                      Seçimi Temizle
                    </button>
                  )}

                  {allowCropQuickSelect && (cropGroups.length > 0 || locationGroups.length > 0) && (
                    <div className="ml-auto flex items-center gap-1 text-[10px]">
                      {cropGroups.length > 0 && (
                        <button
                          type="button"
                          onClick={() =>
                            setActiveGroupTab((prev) => (prev === 'crop' ? 'all' : 'crop'))
                          }
                          className={[
                            'rounded-md px-2 py-1 font-bold transition',
                            activeGroupTab === 'crop'
                              ? 'bg-amber-200 text-amber-950'
                              : 'bg-stone-200/80 text-stone-600 hover:bg-stone-200',
                          ].join(' ')}
                        >
                          Ürüne Göre
                        </button>
                      )}
                      {locationGroups.length > 0 && (
                        <button
                          type="button"
                          onClick={() =>
                            setActiveGroupTab((prev) =>
                              prev === 'location' ? 'all' : 'location',
                            )
                          }
                          className={[
                            'rounded-md px-2 py-1 font-bold transition',
                            activeGroupTab === 'location'
                              ? 'bg-sky-100 text-sky-900'
                              : 'bg-stone-200/80 text-stone-600 hover:bg-stone-200',
                          ].join(' ')}
                        >
                          Köy / Mevkii
                        </button>
                      )}
                    </div>
                  )}
                </div>
              )}

              {/* Hızlı Ürün veya Köy/Mevkii Toplu Seçim Çipleri */}
              {!singleSelect && activeGroupTab === 'crop' && cropGroups.length > 0 && (
                <div className="flex flex-wrap gap-1.5 pt-1">
                  {cropGroups.map(([cropName, ids]) => (
                    <button
                      key={cropName}
                      type="button"
                      onClick={() => onChange(ids)}
                      className="rounded-lg border border-amber-200 bg-amber-50 px-2.5 py-1 text-[11px] font-semibold text-amber-900 hover:bg-amber-100"
                    >
                      Tüm {cropName} ({ids.length})
                    </button>
                  ))}
                </div>
              )}

              {!singleSelect && activeGroupTab === 'location' && locationGroups.length > 0 && (
                <div className="flex flex-wrap gap-1.5 pt-1">
                  {locationGroups.map(([locName, ids]) => (
                    <button
                      key={locName}
                      type="button"
                      onClick={() => onChange(ids)}
                      className="inline-flex items-center gap-1 rounded-lg border border-sky-200 bg-sky-50 px-2.5 py-1 text-[11px] font-semibold text-sky-900 hover:bg-sky-100"
                    >
                      <MapPin className="h-3 w-3" />
                      {locName} ({ids.length})
                    </button>
                  ))}
                </div>
              )}
            </div>

            {/* Kaydırılabilir Tarla Listesi */}
            <div className="min-h-0 flex-1 divide-y divide-stone-100 overflow-y-auto overscroll-contain px-2 py-1.5">
              {filteredFields.length === 0 ? (
                <p className="px-3 py-8 text-center text-xs text-stone-500">
                  “{query.trim()}” ile eşleşen tarla bulunamadı.
                </p>
              ) : (
                filteredFields.map((field) => {
                  const checked = selectedSet.has(field.id);
                  const usage = getFieldUsageBadgeText(field);
                  const sub = getFieldSubLabel(field);

                  return (
                    <button
                      key={field.id}
                      type="button"
                      role={singleSelect ? 'option' : 'checkbox'}
                      aria-checked={singleSelect ? undefined : checked}
                      aria-selected={singleSelect ? checked : undefined}
                      onClick={() => toggleField(field.id)}
                      className={[
                        'flex w-full items-center justify-between gap-3 rounded-xl px-3 py-2.5 text-left transition',
                        checked ? 'bg-emerald-50/70' : 'hover:bg-stone-50/70',
                      ].join(' ')}
                    >
                      <div className="flex min-w-0 items-center gap-2.5">
                        <span
                          className={[
                            'flex h-5 w-5 shrink-0 items-center justify-center rounded-md border transition',
                            checked
                              ? 'border-emerald-700 bg-emerald-700 text-white'
                              : 'border-stone-300 bg-white',
                          ].join(' ')}
                        >
                          {checked && <Check className="h-3.5 w-3.5" />}
                        </span>
                        <div className="min-w-0">
                          <p className="truncate text-xs font-bold text-stone-900">
                            {field.customName}
                          </p>
                          {(usage || sub) && (
                            <p className="mt-0.5 flex flex-wrap items-center gap-1.5 text-[11px] text-stone-500">
                              {usage &&
                                (isFallowCrop(usage) ? (
                                  <span className="inline-flex items-center gap-0.5 font-semibold text-stone-600">
                                    <PauseCircle
                                      className="h-3 w-3"
                                      data-testid="fallow-crop-icon"
                                      aria-hidden="true"
                                    />
                                    {usage}
                                  </span>
                                ) : (
                                  <span className="inline-flex items-center gap-0.5 font-semibold text-amber-800">
                                    <Sprout className="h-3 w-3" aria-hidden="true" />
                                    {usage}
                                  </span>
                                ))}
                              {sub && <span className="truncate">{sub}</span>}
                            </p>
                          )}
                        </div>
                      </div>

                      <span className="shrink-0 rounded-lg bg-stone-100 px-2 py-0.5 text-[11px] font-bold text-stone-700">
                        {field.calculatedAreaDekar.toLocaleString('tr-TR')} da
                      </span>
                    </button>
                  );
                })
              )}
            </div>

            {/* Alt Kapat / Uygula */}
            <div className="flex shrink-0 items-center justify-between border-t border-stone-200 bg-stone-50 px-4 py-3">
              <span className="text-[11px] font-medium text-stone-500">
                {selectedFields.length} tarla seçili
              </span>
              <button
                type="button"
                onClick={() => setOpen(false)}
                className="rounded-xl bg-emerald-700 px-5 py-2 text-xs font-semibold text-white shadow-xs transition hover:bg-emerald-800"
              >
                Tamam
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

export interface ExtraSelectOption {
  value: string;
  label: string;
  description?: string;
}

export interface SearchableFieldSingleSelectProps {
  fields: Field[];
  value: string;
  onChange: (nextValue: string) => void;
  extraOptions?: ExtraSelectOption[];
  title?: string;
  ariaLabel?: string;
  placeholder?: string;
  buttonClassName?: string;
  renderFieldSuffix?: (field: Field) => string;
  testId?: string;
}

export function SearchableFieldSingleSelect({
  fields,
  value,
  onChange,
  extraOptions = [],
  title = 'Tarla Seç',
  ariaLabel = 'Tarla seç',
  placeholder = 'Tarla seçin...',
  buttonClassName = 'h-10',
  renderFieldSuffix,
  testId = 'searchable-field-single-select',
}: SearchableFieldSingleSelectProps) {
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState('');
  const [activeGroupTab, setActiveGroupTab] = useState<'all' | 'crop' | 'location'>('all');
  const [selectedCropFilter, setSelectedCropFilter] = useState<string | null>(null);
  const [selectedLocationFilter, setSelectedLocationFilter] = useState<string | null>(null);
  const searchInputRef = useRef<HTMLInputElement>(null);
  const viewportOverlayStyle = useVisualViewportOverlayStyle(open);

  useEffect(() => {
    if (!open) return;
    setQuery('');
    setActiveGroupTab('all');
    setSelectedCropFilter(null);
    setSelectedLocationFilter(null);
    const timer = window.setTimeout(
      () => searchInputRef.current?.focus({ preventScroll: true }),
      20,
    );
    const handleKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.stopPropagation();
        setOpen(false);
      }
    };
    window.addEventListener('keydown', handleKey);
    return () => {
      window.clearTimeout(timer);
      window.removeEventListener('keydown', handleKey);
    };
  }, [open]);

  const activeExtra = extraOptions.find((o) => o.value === value);
  const activeField = fields.find((f) => f.id === value);

  const buttonText = activeExtra
    ? activeExtra.label
    : activeField
      ? `${activeField.customName}${renderFieldSuffix ? ` ${renderFieldSuffix(activeField)}` : ` (${activeField.calculatedAreaDekar.toLocaleString('tr-TR')} da)`}`
      : placeholder;

  const cropGroups = useMemo(() => {
    const map = new Map<string, number>();
    for (const f of fields) {
      const label = getFieldUsageBadgeText(f)?.trim();
      if (!label) continue;
      map.set(label, (map.get(label) ?? 0) + 1);
    }
    return Array.from(map.entries()).sort((a, b) => b[1] - a[1]);
  }, [fields]);

  const locationGroups = useMemo(() => {
    const map = new Map<string, number>();
    for (const f of fields) {
      const loc = f.tkgmInfo?.mahalle || f.tkgmInfo?.mevkii || f.tkgmInfo?.ilce;
      if (!loc) continue;
      map.set(loc, (map.get(loc) ?? 0) + 1);
    }
    return Array.from(map.entries()).sort((a, b) => b[1] - a[1]);
  }, [fields]);

  const filteredFields = useMemo(
    () =>
      fields.filter((f) => {
        if (!matchesFieldSearch(f, query)) return false;
        if (selectedCropFilter) {
          const usage = getFieldUsageBadgeText(f)?.trim() ?? '';
          if (usage !== selectedCropFilter) return false;
        }
        if (selectedLocationFilter) {
          const loc =
            f.tkgmInfo?.mahalle || f.tkgmInfo?.mevkii || f.tkgmInfo?.ilce || '';
          if (loc !== selectedLocationFilter) return false;
        }
        return true;
      }),
    [fields, query, selectedCropFilter, selectedLocationFilter],
  );

  const handleSelect = (nextVal: string) => {
    onChange(nextVal);
    setOpen(false);
  };

  return (
    <>
      <button
        type="button"
        onClick={() => setOpen(true)}
        aria-label={ariaLabel}
        aria-expanded={open}
        data-testid={testId}
        className={[
          'inline-flex items-center justify-between gap-2 rounded-xl border border-stone-200 bg-white px-3 text-left text-xs font-semibold text-stone-800 transition hover:border-emerald-500 focus:border-emerald-600 focus:outline-none',
          buttonClassName,
        ].join(' ')}
      >
        <span className="flex min-w-0 items-center gap-1.5">
          <Search className="h-3.5 w-3.5 shrink-0 text-emerald-700" aria-hidden="true" />
          <span className="max-w-[210px] truncate">{buttonText}</span>
        </span>
        <ChevronDown className="h-4 w-4 shrink-0 text-stone-400" aria-hidden="true" />
      </button>

      {open && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label={title}
          data-testid="searchable-field-picker-dialog"
          style={viewportOverlayStyle}
          onClick={(e) => {
            e.stopPropagation();
            setOpen(false);
          }}
          className="safe-area-modal-inset fixed inset-0 z-[65] flex items-start justify-center bg-stone-950/60 backdrop-blur-xs sm:items-center"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="flex max-h-full w-full flex-col overflow-hidden rounded-2xl border border-stone-200 bg-white shadow-2xl sm:max-h-[82dvh] sm:max-w-md sm:rounded-3xl"
          >
            <div className="flex shrink-0 items-center justify-between border-b border-stone-200 px-4 py-3">
              <div>
                <h3 className="text-sm font-bold text-stone-900">{title}</h3>
                <p className="text-[11px] text-stone-500">
                  {fields.length} tarla içinde ad, köy, ada/parsel veya ürünle arayın
                </p>
              </div>
              <button
                type="button"
                onClick={() => setOpen(false)}
                aria-label="Tarla seçiciyi kapat"
                className="rounded-xl p-1.5 text-stone-400 hover:bg-stone-100 hover:text-stone-700"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="shrink-0 space-y-2 border-b border-stone-100 bg-stone-50/70 p-3">
              <div className="relative">
                <Search
                  className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-stone-400"
                  aria-hidden="true"
                />
                <input
                  ref={searchInputRef}
                  type="text"
                  value={query}
                  onChange={(e) => setQuery(e.target.value)}
                  placeholder="Tarla adı, köy/mevkii, ada/parsel veya ürün ara..."
                  aria-label="Tarla listesinde ara"
                  className="h-10 w-full rounded-xl border border-stone-300 bg-white pl-9 pr-8 text-base font-medium text-stone-900 focus:border-emerald-600 focus:outline-none sm:text-xs"
                />
                {query && (
                  <button
                    type="button"
                    onClick={() => setQuery('')}
                    aria-label="Tarla aramasını temizle"
                    className="absolute right-2.5 top-1/2 -translate-y-1/2 rounded p-1 text-stone-400 hover:text-stone-700"
                  >
                    <X className="h-3.5 w-3.5" />
                  </button>
                )}
              </div>

              {(cropGroups.length > 0 || locationGroups.length > 0) && (
                <div className="flex flex-wrap items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() => {
                      setActiveGroupTab('all');
                      setSelectedCropFilter(null);
                      setSelectedLocationFilter(null);
                    }}
                    className={[
                      'rounded-lg border px-2.5 py-1 text-[11px] font-semibold transition',
                      !selectedCropFilter && !selectedLocationFilter
                        ? 'border-amber-400 bg-amber-100 text-amber-950'
                        : 'border-stone-200 bg-white text-stone-700 hover:bg-stone-100',
                    ].join(' ')}
                  >
                    Tüm Tarlalar ({fields.length})
                  </button>

                  <div className="ml-auto flex items-center gap-1 text-[10px]">
                    {cropGroups.length > 0 && (
                      <button
                        type="button"
                        onClick={() =>
                          setActiveGroupTab((prev) => (prev === 'crop' ? 'all' : 'crop'))
                        }
                        className={[
                          'rounded-md px-2 py-1 font-bold transition',
                          activeGroupTab === 'crop' || selectedCropFilter
                            ? 'bg-amber-200 text-amber-950'
                            : 'bg-stone-200/80 text-stone-600 hover:bg-stone-200',
                        ].join(' ')}
                      >
                        Ürüne Göre
                      </button>
                    )}
                    {locationGroups.length > 0 && (
                      <button
                        type="button"
                        onClick={() =>
                          setActiveGroupTab((prev) =>
                            prev === 'location' ? 'all' : 'location',
                          )
                        }
                        className={[
                          'rounded-md px-2 py-1 font-bold transition',
                          activeGroupTab === 'location' || selectedLocationFilter
                            ? 'bg-sky-100 text-sky-900'
                            : 'bg-stone-200/80 text-stone-600 hover:bg-stone-200',
                        ].join(' ')}
                      >
                        Köy / Mevkii
                      </button>
                    )}
                  </div>
                </div>
              )}

              {activeGroupTab === 'crop' && cropGroups.length > 0 && (
                <div className="flex flex-wrap gap-1.5 pt-0.5">
                  {cropGroups.map(([cropName, count]) => {
                    const active = selectedCropFilter === cropName;
                    return (
                      <button
                        key={cropName}
                        type="button"
                        onClick={() => {
                          setSelectedLocationFilter(null);
                          setSelectedCropFilter((prev) =>
                            prev === cropName ? null : cropName,
                          );
                        }}
                        className={[
                          'rounded-lg border px-2.5 py-1 text-[11px] font-semibold transition',
                          active
                            ? 'border-amber-500 bg-amber-200 text-amber-950'
                            : 'border-amber-200 bg-amber-50 text-amber-900 hover:bg-amber-100',
                        ].join(' ')}
                      >
                        {cropName} ({count})
                      </button>
                    );
                  })}
                </div>
              )}

              {activeGroupTab === 'location' && locationGroups.length > 0 && (
                <div className="flex flex-wrap gap-1.5 pt-0.5">
                  {locationGroups.map(([locName, count]) => {
                    const active = selectedLocationFilter === locName;
                    return (
                      <button
                        key={locName}
                        type="button"
                        onClick={() => {
                          setSelectedCropFilter(null);
                          setSelectedLocationFilter((prev) =>
                            prev === locName ? null : locName,
                          );
                        }}
                        className={[
                          'inline-flex items-center gap-1 rounded-lg border px-2.5 py-1 text-[11px] font-semibold transition',
                          active
                            ? 'border-sky-500 bg-sky-200 text-sky-950'
                            : 'border-sky-200 bg-sky-50 text-sky-900 hover:bg-sky-100',
                        ].join(' ')}
                      >
                        <MapPin className="h-3 w-3" />
                        {locName} ({count})
                      </button>
                    );
                  })}
                </div>
              )}
            </div>

            <div className="min-h-0 flex-1 divide-y divide-stone-100 overflow-y-auto overscroll-contain px-2 py-1.5">
              {!query.trim() && extraOptions.length > 0 && (
                <div className="space-y-1 pb-1.5">
                  {extraOptions.map((opt) => {
                    const selected = value === opt.value;
                    return (
                      <button
                        key={opt.value}
                        type="button"
                        role="option"
                        aria-selected={selected}
                        onClick={() => handleSelect(opt.value)}
                        className={[
                          'flex w-full items-center justify-between gap-2 rounded-xl px-3 py-2.5 text-left text-xs font-bold transition',
                          selected
                            ? 'bg-emerald-50 text-emerald-900'
                            : 'text-stone-800 hover:bg-stone-50/70',
                        ].join(' ')}
                      >
                        <div>
                          <span>{opt.label}</span>
                          {opt.description && (
                            <p className="text-[11px] font-normal text-stone-500">
                              {opt.description}
                            </p>
                          )}
                        </div>
                        {selected && <Check className="h-4 w-4 text-emerald-700" />}
                      </button>
                    );
                  })}
                </div>
              )}

              {filteredFields.length === 0 ? (
                <p className="px-3 py-8 text-center text-xs text-stone-500">
                  “{query.trim()}” ile eşleşen tarla bulunamadı.
                </p>
              ) : (
                filteredFields.map((field) => {
                  const selected = value === field.id;
                  const usage = getFieldUsageBadgeText(field);
                  const sub = getFieldSubLabel(field);

                  return (
                    <button
                      key={field.id}
                      type="button"
                      role="option"
                      aria-selected={selected}
                      onClick={() => handleSelect(field.id)}
                      className={[
                        'flex w-full items-center justify-between gap-3 rounded-xl px-3 py-2.5 text-left transition',
                        selected ? 'bg-emerald-50/70' : 'hover:bg-stone-50/70',
                      ].join(' ')}
                    >
                      <div className="min-w-0">
                        <p className="truncate text-xs font-bold text-stone-900">
                          {field.customName}
                        </p>
                        {(usage || sub) && (
                          <p className="mt-0.5 flex flex-wrap items-center gap-1.5 text-[11px] text-stone-500">
                            {usage &&
                              (isFallowCrop(usage) ? (
                                <span className="inline-flex items-center gap-0.5 font-semibold text-stone-600">
                                  <PauseCircle
                                    className="h-3 w-3"
                                    data-testid="fallow-crop-icon"
                                    aria-hidden="true"
                                  />
                                  {usage}
                                </span>
                              ) : (
                                <span className="inline-flex items-center gap-0.5 font-semibold text-amber-800">
                                  <Sprout className="h-3 w-3" aria-hidden="true" />
                                  {usage}
                                </span>
                              ))}
                            {sub && <span className="truncate">{sub}</span>}
                          </p>
                        )}
                      </div>

                      <div className="flex shrink-0 items-center gap-2">
                        <span className="rounded-lg bg-stone-100 px-2 py-0.5 text-[11px] font-bold text-stone-700">
                          {renderFieldSuffix
                            ? renderFieldSuffix(field).replace(/^\(|\)$/g, '')
                            : `${field.calculatedAreaDekar.toLocaleString('tr-TR')} da`}
                        </span>
                        {selected && <Check className="h-4 w-4 text-emerald-700" />}
                      </div>
                    </button>
                  );
                })
              )}
            </div>
          </div>
        </div>
      )}
    </>
  );
}
