import { useMemo, useState } from 'react';
import { Calendar, Filter, RotateCcw, ChevronDown, ChevronUp } from 'lucide-react';
import type { CropSeason, Field } from '../../types';
import {
  DEFAULT_HISTORY_FILTER,
  getDateRangeForPreset,
  type DatePresetId,
  type HistoryFilterCriteria,
  type TimelineEntryType,
} from '../../utils/historyFilter';
import {
  COMPACT_FIELD_PICKER_THRESHOLD,
  SearchableFieldMultiSelect,
} from '../common/SearchableFieldPicker';

interface FilterBarProps {
  fields: Field[];
  seasons: CropSeason[];
  value: HistoryFilterCriteria;
  onChange: (next: HistoryFilterCriteria) => void;
  totalCount: number;
  matchedCount: number;
}

const DATE_PRESETS: { id: DatePresetId; label: string }[] = [
  { id: 'all', label: 'Tüm Zamanlar' },
  { id: 'last30', label: 'Son 30 Gün' },
  { id: 'thisYear', label: 'Bu Yıl' },
  { id: 'lastSeason', label: 'Geçen Sezon' },
  { id: 'last3Years', label: 'Son 3 Yıl' },
];

const ENTRY_TYPE_OPTIONS: { id: TimelineEntryType; label: string }[] = [
  { id: 'fertilizer', label: 'Gübreleme' },
  { id: 'pesticide', label: 'İlaçlama' },
  { id: 'harvest', label: 'Hasat & Verim' },
  { id: 'planting', label: 'Ekim' },
  { id: 'observation', label: 'Gözlem & Fotoğraf' },
  { id: 'soil_analysis', label: 'Toprak Analizi' },
  { id: 'irrigation', label: 'Sulama' },
  { id: 'tillage', label: 'Toprak İşleme' },
];

export function FilterBar({
  fields,
  seasons,
  value,
  onChange,
  totalCount,
  matchedCount,
}: FilterBarProps) {
  const [activePreset, setActivePreset] = useState<DatePresetId | 'custom'>('all');
  const [expanded, setExpanded] = useState(true);

  const actionableFields = useMemo(
    () => fields.filter((f) => f.ownershipType !== 'neighbor'),
    [fields],
  );

  const availableCrops = useMemo(() => {
    const set = new Set<string>();
    fields.forEach((f) => {
      if (f.currentCrop) set.add(f.currentCrop);
    });
    seasons.forEach((s) => {
      if (s.cropName) set.add(s.cropName);
    });
    return Array.from(set).sort((a, b) => a.localeCompare(b, 'tr-TR'));
  }, [fields, seasons]);

  const availableSeasonLabels = useMemo(() => {
    const latestPlantingByLabel = new Map<string, string>();
    for (const s of seasons) {
      const lbl = s.seasonLabel?.trim();
      if (!lbl) continue;
      const prev = latestPlantingByLabel.get(lbl) ?? '';
      if (s.plantingDate > prev) {
        latestPlantingByLabel.set(lbl, s.plantingDate);
      }
    }
    return Array.from(latestPlantingByLabel.entries())
      .sort(
        (a, b) =>
          b[1].localeCompare(a[1]) || b[0].localeCompare(a[0], 'tr-TR'),
      )
      .map(([lbl]) => lbl);
  }, [seasons]);

  const hasActiveFilter =
    Boolean(value.startDate) ||
    Boolean(value.endDate) ||
    value.fieldIds.length > 0 ||
    value.types.length > 0 ||
    Boolean(value.cropName) ||
    Boolean(value.seasonLabel);

  const handlePresetClick = (preset: DatePresetId) => {
    setActivePreset(preset);
    const range = getDateRangeForPreset(preset);
    onChange({
      ...value,
      startDate: range.startDate,
      endDate: range.endDate,
    });
  };

  const toggleField = (fieldId: string) => {
    const nextIds = value.fieldIds.includes(fieldId)
      ? value.fieldIds.filter((id) => id !== fieldId)
      : [...value.fieldIds, fieldId];
    onChange({ ...value, fieldIds: nextIds });
  };

  const toggleType = (typeId: TimelineEntryType) => {
    const nextTypes = value.types.includes(typeId)
      ? value.types.filter((t) => t !== typeId)
      : [...value.types, typeId];
    onChange({ ...value, types: nextTypes });
  };

  const handleReset = () => {
    setActivePreset('all');
    onChange({
      ...DEFAULT_HISTORY_FILTER,
      searchQuery: value.searchQuery,
    });
  };

  return (
    <section
      data-testid="history-filter-bar"
      className="rounded-2xl border border-stone-200 bg-white shadow-xs"
    >
      <div className="flex flex-wrap items-center justify-between gap-2 px-4 py-3">
        <button
          type="button"
          onClick={() => setExpanded((p) => !p)}
          className="inline-flex items-center gap-2 text-xs font-bold text-stone-800"
        >
          <Filter className="h-4 w-4 text-emerald-700" aria-hidden="true" />
          <span>Gelişmiş Geçmiş Filtreleri</span>
          <span className="rounded-full bg-emerald-100 px-2 py-0.5 text-[11px] font-bold text-emerald-800">
            {matchedCount} / {totalCount} kayıt
          </span>
          {expanded ? (
            <ChevronUp className="h-4 w-4 text-stone-400" />
          ) : (
            <ChevronDown className="h-4 w-4 text-stone-400" />
          )}
        </button>

        {hasActiveFilter && (
          <button
            type="button"
            onClick={handleReset}
            className="inline-flex items-center gap-1 rounded-lg bg-stone-100 px-2.5 py-1 text-[11px] font-semibold text-stone-700 transition hover:bg-stone-200"
          >
            <RotateCcw className="h-3 w-3" />
            Filtreleri Sıfırla
          </button>
        )}
      </div>

      {expanded && (
        <div className="space-y-3 border-t border-stone-100 px-4 py-3.5">
          {/* Tarih Aralığı Hızlı Butonlar + Özel Başlangıç/Bitiş */}
          <div className="flex flex-col gap-2.5 lg:flex-row lg:items-center lg:justify-between">
            <div className="flex flex-wrap items-center gap-1.5">
              {DATE_PRESETS.map((preset) => (
                <button
                  key={preset.id}
                  type="button"
                  onClick={() => handlePresetClick(preset.id)}
                  className={[
                    'rounded-full px-3 py-1 text-xs font-semibold transition',
                    activePreset === preset.id
                      ? 'bg-emerald-800 text-white shadow-xs'
                      : 'border border-stone-200 bg-stone-50 text-stone-700 hover:bg-stone-100',
                  ].join(' ')}
                >
                  {preset.label}
                </button>
              ))}
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <div className="flex items-center gap-1.5">
                <Calendar className="h-3.5 w-3.5 text-stone-400" aria-hidden="true" />
                <input
                  type="date"
                  aria-label="Başlangıç tarihi"
                  value={value.startDate}
                  onChange={(e) => {
                    setActivePreset('custom');
                    onChange({ ...value, startDate: e.target.value });
                  }}
                  className="h-8 rounded-lg border border-stone-200 bg-white px-2 text-xs text-stone-800 focus:border-emerald-600 focus:outline-none"
                />
                <span className="text-xs text-stone-400">—</span>
                <input
                  type="date"
                  aria-label="Bitiş tarihi"
                  value={value.endDate}
                  onChange={(e) => {
                    setActivePreset('custom');
                    onChange({ ...value, endDate: e.target.value });
                  }}
                  className="h-8 rounded-lg border border-stone-200 bg-white px-2 text-xs text-stone-800 focus:border-emerald-600 focus:outline-none"
                />
              </div>

              <select
                aria-label="Ürüne göre filtrele"
                value={value.cropName}
                onChange={(e) => onChange({ ...value, cropName: e.target.value })}
                className="h-8 rounded-lg border border-stone-200 bg-white px-2.5 text-xs font-semibold text-stone-700 focus:border-emerald-600 focus:outline-none"
              >
                <option value="">Tüm Ürünler</option>
                {availableCrops.map((crop) => (
                  <option key={crop} value={crop}>
                    {crop}
                  </option>
                ))}
              </select>

              <select
                aria-label="Sezon etiketine göre filtrele"
                value={value.seasonLabel}
                onChange={(e) => onChange({ ...value, seasonLabel: e.target.value })}
                className="h-8 rounded-lg border border-stone-200 bg-white px-2.5 text-xs font-semibold text-stone-700 focus:border-emerald-600 focus:outline-none"
              >
                <option value="">Tüm Sezonlar</option>
                {availableSeasonLabels.map((lbl) => (
                  <option key={lbl} value={lbl}>
                    {lbl}
                  </option>
                ))}
              </select>
            </div>
          </div>

          {/* İşlem Türü Çoklu Seçimi */}
          <div className="flex flex-wrap items-center gap-1.5">
            <span className="mr-1 text-[11px] font-semibold text-stone-500">
              İşlem Türü:
            </span>
            {ENTRY_TYPE_OPTIONS.map((opt) => {
              const selected = value.types.includes(opt.id);
              return (
                <button
                  key={opt.id}
                  type="button"
                  aria-pressed={selected}
                  onClick={() => toggleType(opt.id)}
                  className={[
                    'rounded-lg border px-2.5 py-1 text-[11px] font-semibold transition',
                    selected
                      ? 'border-emerald-700 bg-emerald-700 text-white'
                      : 'border-stone-200 bg-white text-stone-600 hover:bg-stone-100',
                  ].join(' ')}
                >
                  {opt.label}
                </button>
              );
            })}
          </div>

          {/* Tarla Çoklu Seçimi (<=10 hızlı butonlar, >10 aramalı kompakt seçici) */}
          {actionableFields.length > 0 &&
            (actionableFields.length > COMPACT_FIELD_PICKER_THRESHOLD ? (
              <div className="space-y-1">
                <span className="block text-[11px] font-semibold text-stone-500">
                  Tarlalar:
                </span>
                <SearchableFieldMultiSelect
                  fields={actionableFields}
                  selectedIds={value.fieldIds}
                  onChange={(nextIds) => onChange({ ...value, fieldIds: nextIds })}
                  title="Filtrelenecek Tarlaları Seçin"
                  emptyLabel={`Tüm Tarlalar (${actionableFields.length})`}
                  emptyOptionLabel="Tüm Tarlalar"
                  allowEmpty={true}
                  ariaLabel="Filtrelenecek tarlaları seç"
                  testId="filterbar-searchable-fields"
                />
              </div>
            ) : (
              <div className="flex flex-wrap items-center gap-1.5">
                <span className="mr-1 text-[11px] font-semibold text-stone-500">
                  Tarlalar:
                </span>
                <button
                  type="button"
                  onClick={() => onChange({ ...value, fieldIds: [] })}
                  className={[
                    'rounded-lg border px-2.5 py-1 text-[11px] font-semibold transition',
                    value.fieldIds.length === 0
                      ? 'border-amber-400 bg-amber-100 text-amber-950'
                      : 'border-stone-200 bg-white text-stone-600 hover:bg-stone-100',
                  ].join(' ')}
                >
                  Tüm Tarlalar
                </button>
                {actionableFields.map((field) => {
                  const selected = value.fieldIds.includes(field.id);
                  return (
                    <button
                      key={field.id}
                      type="button"
                      aria-pressed={selected}
                      onClick={() => toggleField(field.id)}
                      className={[
                        'rounded-lg border px-2.5 py-1 text-[11px] font-semibold transition',
                        selected
                          ? 'border-amber-400 bg-amber-100 text-amber-950'
                          : 'border-stone-200 bg-white text-stone-600 hover:bg-stone-100',
                      ].join(' ')}
                    >
                      {field.customName}
                    </button>
                  );
                })}
              </div>
            ))}
        </div>
      )}
    </section>
  );
}
