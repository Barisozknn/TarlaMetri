import { useEffect, useMemo, useState } from 'react';
import {
  GitCompare,
  CloudRain,
  ArrowUpRight,
  ArrowDownRight,
  Minus,
  Loader2,
  RefreshCw,
} from 'lucide-react';
import {
  fetchSeasonalRainfall,
  type SeasonalRainfallFetchResult,
  type SeasonalRainfallSummary,
} from '../../services/weatherService';
import type {
  CropSeason,
  Field,
  FieldActivity,
  FinancialRecord,
} from '../../types';
import {
  compareTwoSeasons,
  computeMetricDelta,
  getEffectiveSeasonEndDate,
  type MetricDelta,
} from '../../utils/seasonComparator';
import {
  COMPACT_FIELD_PICKER_THRESHOLD,
  SearchableFieldSingleSelect,
} from '../common/SearchableFieldPicker';

interface SeasonComparisonPanelProps {
  fields: Field[];
  seasons: CropSeason[];
  activities: FieldActivity[];
  financialRecords?: FinancialRecord[];
  /** Raporlar üst filtresinde seçili tarla ID'leri (öncelikli seçim olarak kullanılır) */
  filteredFieldIds?: string[];
  rainfallFetcher?: (
    fieldId: string,
    lat: number,
    lng: number,
    startDate: string,
    endDate?: string,
    options?: { forceRefresh?: boolean },
  ) => Promise<SeasonalRainfallFetchResult>;
}

function DeltaPill({
  delta,
  unit,
  sentiment = 'neutral',
}: {
  delta: MetricDelta;
  unit: string;
  sentiment?: 'higherBetter' | 'lowerBetter' | 'neutral';
}) {
  if (delta.delta === null) {
    return <span className="text-stone-400">—</span>;
  }

  const val = delta.delta;
  const isZero = Math.abs(val) < 0.005;
  const isPositive = val > 0;

  let colorCls = 'bg-stone-100 text-stone-700';
  if (!isZero) {
    if (sentiment === 'higherBetter') {
      colorCls = isPositive
        ? 'bg-emerald-100 text-emerald-800'
        : 'bg-red-100 text-red-800';
    } else if (sentiment === 'lowerBetter') {
      colorCls = isPositive
        ? 'bg-red-100 text-red-800'
        : 'bg-emerald-100 text-emerald-800';
    } else {
      colorCls = 'bg-sky-100 text-sky-900';
    }
  }

  return (
    <span
      className={[
        'inline-flex items-center gap-0.5 rounded-full px-2 py-0.5 text-[11px] font-bold',
        colorCls,
      ].join(' ')}
    >
      {isZero ? (
        <Minus className="h-3 w-3" aria-hidden="true" />
      ) : isPositive ? (
        <ArrowUpRight className="h-3 w-3" aria-hidden="true" />
      ) : (
        <ArrowDownRight className="h-3 w-3" aria-hidden="true" />
      )}
      <span>
        {isPositive ? '+' : ''}
        {val.toLocaleString('tr-TR')} {unit}
      </span>
      {delta.deltaPercent !== null && !isZero && (
        <span className="font-semibold opacity-80">
          ({isPositive ? '+' : ''}
          {delta.deltaPercent.toLocaleString('tr-TR')}%)
        </span>
      )}
    </span>
  );
}

export function SeasonComparisonPanel({
  fields,
  seasons,
  activities,
  financialRecords = [],
  filteredFieldIds = [],
  rainfallFetcher = fetchSeasonalRainfall,
}: SeasonComparisonPanelProps) {
  const actionableFields = useMemo(
    () => fields.filter((f) => f.ownershipType !== 'neighbor'),
    [fields],
  );

  const seasonsByField = useMemo(() => {
    const map = new Map<string, CropSeason[]>();
    for (const s of seasons) {
      const list = map.get(s.fieldId) ?? [];
      list.push(s);
      map.set(s.fieldId, list);
    }
    for (const list of map.values()) {
      list.sort((a, b) => b.plantingDate.localeCompare(a.plantingDate));
    }
    return map;
  }, [seasons]);

  const filteredFieldIdsKey = filteredFieldIds.join(',');

  const preferredFieldId = useMemo(() => {
    if (filteredFieldIds.length > 0) {
      const filterSet = new Set(filteredFieldIds);
      const filteredActionable = actionableFields.filter((f) =>
        filterSet.has(f.id),
      );
      if (filteredActionable.length > 0) {
        const filteredWithMultiple = filteredActionable.find(
          (f) => (seasonsByField.get(f.id)?.length ?? 0) >= 2,
        );
        return filteredWithMultiple?.id ?? filteredActionable[0].id;
      }
    }
    const withMultiple = actionableFields.find(
      (f) => (seasonsByField.get(f.id)?.length ?? 0) >= 2,
    );
    return withMultiple?.id ?? actionableFields[0]?.id ?? '';
  }, [actionableFields, seasonsByField, filteredFieldIds]);

  const [manualFieldId, setManualFieldId] = useState<string | null>(null);
  const [seasonAId, setSeasonAId] = useState<string>('');
  const [seasonBId, setSeasonBId] = useState<string>('');
  const [rainA, setRainA] = useState<SeasonalRainfallSummary | null>(null);
  const [rainB, setRainB] = useState<SeasonalRainfallSummary | null>(null);
  const [rainLoading, setRainLoading] = useState(false);
  const [rainError, setRainError] = useState<string | null>(null);
  const [rainRefreshTick, setRainRefreshTick] = useState(0);

  // Üst filtredeki tarla seçimi değiştiğinde manuel geçersiz kılmayı sıfırla (üst filtre önceliklidir)
  useEffect(() => {
    setManualFieldId(null);
  }, [filteredFieldIdsKey]);

  // Elle seçilen tarla hâlâ mevcutsa onu göster, yoksa üst filtre / varsayılan tarlayı kullan
  const effectiveFieldId =
    manualFieldId && actionableFields.some((f) => f.id === manualFieldId)
      ? manualFieldId
      : preferredFieldId;

  const selectedField = useMemo(
    () => actionableFields.find((f) => f.id === effectiveFieldId) ?? null,
    [actionableFields, effectiveFieldId],
  );

  const fieldSeasons = useMemo(
    () => (selectedField ? seasonsByField.get(selectedField.id) ?? [] : []),
    [selectedField, seasonsByField],
  );

  // Tarla değiştiğinde en yeni 2 sezonu varsayılan seç (A = önceki, B = güncel)
  useEffect(() => {
    if (fieldSeasons.length >= 2) {
      setSeasonBId((prev) =>
        fieldSeasons.some((s) => s.id === prev) ? prev : fieldSeasons[0].id,
      );
      setSeasonAId((prev) =>
        fieldSeasons.some((s) => s.id === prev) ? prev : fieldSeasons[1].id,
      );
    } else {
      setSeasonAId('');
      setSeasonBId('');
    }
  }, [fieldSeasons]);

  const seasonA =
    fieldSeasons.find((s) => s.id === seasonAId) ?? fieldSeasons[1] ?? null;
  const seasonB =
    fieldSeasons.find((s) => s.id === seasonBId) ?? fieldSeasons[0] ?? null;

  const comparison = useMemo(() => {
    if (!selectedField || !seasonA || !seasonB) return null;
    return compareTwoSeasons(
      selectedField,
      seasonA,
      seasonB,
      activities,
      financialRecords,
      fieldSeasons,
    );
  }, [selectedField, seasonA, seasonB, activities, financialRecords, fieldSeasons]);

  // Her iki sezonun toplam yağış (mm) verisini paralel çek (IndexedDB önbellekli)
  useEffect(() => {
    if (!selectedField || !seasonA || !seasonB) {
      setRainA(null);
      setRainB(null);
      setRainLoading(false);
      setRainError(null);
      return;
    }

    let cancelled = false;
    const [lng, lat] = selectedField.center;
    const forceRefresh = rainRefreshTick > 0;
    const effectiveEndA = getEffectiveSeasonEndDate(seasonA, fieldSeasons);
    const effectiveEndB = getEffectiveSeasonEndDate(seasonB, fieldSeasons);

    setRainLoading(true);
    setRainError(null);

    Promise.all([
      rainfallFetcher(
        selectedField.id,
        lat,
        lng,
        seasonA.plantingDate,
        effectiveEndA,
        { forceRefresh },
      ),
      rainfallFetcher(
        selectedField.id,
        lat,
        lng,
        seasonB.plantingDate,
        effectiveEndB,
        { forceRefresh },
      ),
    ])
      .then(([resA, resB]) => {
        if (cancelled) return;
        setRainA(resA.summary);
        setRainB(resB.summary);
      })
      .catch(() => {
        if (cancelled) return;
        setRainA(null);
        setRainB(null);
        setRainError('Sezonluk yağış verisi şu an alınamadı.');
      })
      .finally(() => {
        if (!cancelled) setRainLoading(false);
      });

    return () => {
      cancelled = true;
    };
  }, [selectedField, seasonA, seasonB, fieldSeasons, rainfallFetcher, rainRefreshTick]);

  const rainfallDelta = computeMetricDelta(
    rainA ? rainA.totalPrecipitationMm : null,
    rainB ? rainB.totalPrecipitationMm : null,
  );

  const breakevenDelta = computeMetricDelta(
    comparison?.seasonA.breakevenCostPerKgTry ?? null,
    comparison?.seasonB.breakevenCostPerKgTry ?? null,
  );

  if (actionableFields.length === 0) return null;

  return (
    <section
      data-testid="season-comparison-panel"
      className="rounded-2xl border border-stone-200 bg-white p-5 shadow-xs"
    >
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h3 className="flex items-center gap-2 text-sm font-bold text-stone-900">
            <GitCompare className="h-4 w-4 text-emerald-700" />
            Sezonlar Arası Yan Yana Kıyaslama
          </h3>
          <p className="mt-0.5 text-xs text-stone-500">
            Aynı tarlanın iki farklı sezonundaki verim, yağış, saf gübre, maliyet ve net kâr farkları
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {actionableFields.length > COMPACT_FIELD_PICKER_THRESHOLD ? (
            <SearchableFieldSingleSelect
              fields={actionableFields}
              value={effectiveFieldId}
              onChange={(nextId) => setManualFieldId(nextId)}
              title="Kıyaslanacak Tarlayı Seçin"
              ariaLabel="Kıyaslanacak tarla"
              buttonClassName="h-9"
              renderFieldSuffix={(f) => `(${seasonsByField.get(f.id)?.length ?? 0} sezon)`}
              testId="season-comparison-searchable-field-select"
            />
          ) : (
            <select
              aria-label="Kıyaslanacak tarla"
              value={effectiveFieldId}
              onChange={(e) => setManualFieldId(e.target.value)}
              className="h-9 rounded-xl border border-stone-200 bg-white px-3 text-xs font-semibold text-stone-800 focus:border-emerald-600 focus:outline-none"
            >
              {actionableFields.map((f) => {
                const count = seasonsByField.get(f.id)?.length ?? 0;
                return (
                  <option key={f.id} value={f.id}>
                    {f.customName} ({count} sezon)
                  </option>
                );
              })}
            </select>
          )}

          {fieldSeasons.length >= 2 && (
            <button
              type="button"
              disabled={rainLoading}
              onClick={() => setRainRefreshTick((t) => t + 1)}
              className="inline-flex h-9 items-center gap-1.5 rounded-xl border border-stone-200 bg-white px-3 text-xs font-semibold text-stone-700 transition hover:bg-stone-100 disabled:opacity-50"
            >
              <RefreshCw
                className={rainLoading ? 'h-3.5 w-3.5 animate-spin' : 'h-3.5 w-3.5'}
              />
              Yağışı Yenile
            </button>
          )}
        </div>
      </div>

      {fieldSeasons.length < 2 ? (
        <div className="mt-4 rounded-xl border border-dashed border-stone-200 bg-stone-50/70 px-4 py-5 text-center text-xs text-stone-500">
          <strong>{selectedField?.customName}</strong> tarlasında yan yana kıyaslama yapabilmek
          için en az <strong>2 ekim sezonu</strong> kaydı bulunmalıdır (şu an{' '}
          {fieldSeasons.length} sezon var).
        </div>
      ) : (
        comparison && (
          <>
            {/* Sezon Seçiciler */}
            <div className="mt-4 grid grid-cols-1 gap-2.5 sm:grid-cols-2">
              <div className="rounded-xl border border-stone-200 bg-stone-50/70 p-2.5">
                <label className="block text-[10px] font-bold uppercase text-stone-500">
                  Baz Sezon (Önceki — A)
                </label>
                <select
                  aria-label="Baz sezon A"
                  value={seasonA?.id ?? ''}
                  onChange={(e) => setSeasonAId(e.target.value)}
                  className="mt-1 h-9 w-full rounded-lg border border-stone-200 bg-white px-2.5 text-xs font-semibold text-stone-800 focus:border-emerald-600 focus:outline-none"
                >
                  {fieldSeasons.map((s) => (
                    <option key={s.id} value={s.id}>
                      {s.seasonLabel} — {s.cropName} ({s.plantingDate.slice(0, 4)})
                    </option>
                  ))}
                </select>
              </div>

              <div className="rounded-xl border border-emerald-200 bg-emerald-50/50 p-2.5">
                <label className="block text-[10px] font-bold uppercase text-emerald-800">
                  Karşılaştırılan Sezon (Güncel — B)
                </label>
                <select
                  aria-label="Karşılaştırılan sezon B"
                  value={seasonB?.id ?? ''}
                  onChange={(e) => setSeasonBId(e.target.value)}
                  className="mt-1 h-9 w-full rounded-lg border border-emerald-200 bg-white px-2.5 text-xs font-semibold text-emerald-950 focus:border-emerald-600 focus:outline-none"
                >
                  {fieldSeasons.map((s) => (
                    <option key={s.id} value={s.id}>
                      {s.seasonLabel} — {s.cropName} ({s.plantingDate.slice(0, 4)})
                    </option>
                  ))}
                </select>
              </div>
            </div>

            {/* Yan Yana Kıyaslama Tablosu */}
            <div className="mt-4 overflow-x-auto">
              <table className="w-full min-w-[560px] text-left text-xs">
                <thead className="border-b border-stone-200 bg-stone-50 text-[11px] font-bold uppercase text-stone-500">
                  <tr>
                    <th className="px-3 py-2.5">Gösterge</th>
                    <th className="px-3 py-2.5">
                      {comparison.seasonA.season.seasonLabel}
                      <span className="ml-1 font-normal text-stone-400">
                        ({comparison.seasonA.season.cropName})
                      </span>
                    </th>
                    <th className="px-3 py-2.5 text-emerald-900">
                      {comparison.seasonB.season.seasonLabel}
                      <span className="ml-1 font-normal text-emerald-700">
                        ({comparison.seasonB.season.cropName})
                      </span>
                    </th>
                    <th className="px-3 py-2.5">Değişim (B − A)</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-stone-100">
                  {/* Verim */}
                  <tr className="hover:bg-stone-50/70">
                    <td className="px-3 py-2.5 font-semibold text-stone-800">
                      Verim (Dekara)
                    </td>
                    <td className="px-3 py-2.5">
                      {comparison.seasonA.yieldPerDekarKg !== null ? (
                        <>
                          <span className="font-bold text-stone-900">
                            {comparison.seasonA.yieldPerDekarKg.toLocaleString('tr-TR')} kg/da
                          </span>
                          <span className="block text-[10px] text-stone-400">
                            Toplam {comparison.seasonA.totalYieldKg?.toLocaleString('tr-TR')} kg
                          </span>
                        </>
                      ) : (
                        <span className="text-stone-400">Hasat yok</span>
                      )}
                    </td>
                    <td className="px-3 py-2.5">
                      {comparison.seasonB.yieldPerDekarKg !== null ? (
                        <>
                          <span className="font-bold text-emerald-900">
                            {comparison.seasonB.yieldPerDekarKg.toLocaleString('tr-TR')} kg/da
                          </span>
                          <span className="block text-[10px] text-stone-400">
                            Toplam {comparison.seasonB.totalYieldKg?.toLocaleString('tr-TR')} kg
                          </span>
                        </>
                      ) : (
                        <span className="text-stone-400">Hasat yok</span>
                      )}
                    </td>
                    <td className="px-3 py-2.5">
                      <DeltaPill
                        delta={comparison.deltas.yieldPerDekar}
                        unit="kg/da"
                        sentiment="higherBetter"
                      />
                    </td>
                  </tr>

                  {/* Sezonluk Toplam Yağış */}
                  <tr className="hover:bg-stone-50/70">
                    <td className="px-3 py-2.5 font-semibold text-stone-800">
                      <span className="inline-flex items-center gap-1">
                        <CloudRain className="h-3.5 w-3.5 text-sky-600" />
                        Sezonluk Yağış
                      </span>
                    </td>
                    <td className="px-3 py-2.5">
                      {rainLoading ? (
                        <Loader2 className="h-3.5 w-3.5 animate-spin text-stone-400" />
                      ) : rainA ? (
                        <>
                          <span className="font-bold text-stone-900">
                            {rainA.totalPrecipitationMm.toLocaleString('tr-TR')} mm
                          </span>
                          <span className="block text-[10px] text-stone-400">
                            {rainA.rainyDaysCount} yağışlı gün
                          </span>
                        </>
                      ) : (
                        <span className="text-stone-400">{rainError ? 'Alınamadı' : '—'}</span>
                      )}
                    </td>
                    <td className="px-3 py-2.5">
                      {rainLoading ? (
                        <Loader2 className="h-3.5 w-3.5 animate-spin text-stone-400" />
                      ) : rainB ? (
                        <>
                          <span className="font-bold text-sky-900">
                            {rainB.totalPrecipitationMm.toLocaleString('tr-TR')} mm
                          </span>
                          <span className="block text-[10px] text-stone-400">
                            {rainB.rainyDaysCount} yağışlı gün
                          </span>
                        </>
                      ) : (
                        <span className="text-stone-400">{rainError ? 'Alınamadı' : '—'}</span>
                      )}
                    </td>
                    <td className="px-3 py-2.5">
                      <DeltaPill delta={rainfallDelta} unit="mm" sentiment="neutral" />
                    </td>
                  </tr>

                  {/* Saf Azot (N) */}
                  <tr className="hover:bg-stone-50/70">
                    <td className="px-3 py-2.5 font-semibold text-stone-800">
                      Saf Gübre — Azot (N)
                    </td>
                    <td className="px-3 py-2.5">
                      <span className="font-bold text-stone-900">
                        {comparison.seasonA.npk.nitrogenPerDekarKg.toLocaleString('tr-TR')} kg/da
                      </span>
                      <span className="block text-[10px] text-stone-400">
                        P₂O₅: {comparison.seasonA.npk.phosphorusPerDekarKg.toLocaleString('tr-TR')} • K₂O:{' '}
                        {comparison.seasonA.npk.potassiumPerDekarKg.toLocaleString('tr-TR')}
                      </span>
                    </td>
                    <td className="px-3 py-2.5">
                      <span className="font-bold text-emerald-900">
                        {comparison.seasonB.npk.nitrogenPerDekarKg.toLocaleString('tr-TR')} kg/da
                      </span>
                      <span className="block text-[10px] text-stone-400">
                        P₂O₅: {comparison.seasonB.npk.phosphorusPerDekarKg.toLocaleString('tr-TR')} • K₂O:{' '}
                        {comparison.seasonB.npk.potassiumPerDekarKg.toLocaleString('tr-TR')}
                      </span>
                    </td>
                    <td className="px-3 py-2.5">
                      <DeltaPill
                        delta={comparison.deltas.nitrogenPerDekar}
                        unit="kg/da N"
                        sentiment="neutral"
                      />
                    </td>
                  </tr>

                  {/* Toplam Maliyet */}
                  <tr className="hover:bg-stone-50/70">
                    <td className="px-3 py-2.5 font-semibold text-stone-800">
                      Toplam Maliyet
                    </td>
                    <td className="px-3 py-2.5">
                      <span className="font-bold text-stone-900">
                        {comparison.seasonA.totalCostTry.toLocaleString('tr-TR')} TL
                      </span>
                      <span className="block text-[10px] text-stone-400">
                        {comparison.seasonA.costPerDekarTry.toLocaleString('tr-TR')} TL/da
                      </span>
                    </td>
                    <td className="px-3 py-2.5">
                      <span className="font-bold text-stone-900">
                        {comparison.seasonB.totalCostTry.toLocaleString('tr-TR')} TL
                      </span>
                      <span className="block text-[10px] text-stone-400">
                        {comparison.seasonB.costPerDekarTry.toLocaleString('tr-TR')} TL/da
                      </span>
                    </td>
                    <td className="px-3 py-2.5">
                      <DeltaPill
                        delta={comparison.deltas.totalCost}
                        unit="TL"
                        sentiment="lowerBetter"
                      />
                    </td>
                  </tr>

                  {/* Toplam Gelir */}
                  <tr className="hover:bg-stone-50/70">
                    <td className="px-3 py-2.5 font-semibold text-stone-800">
                      Toplam Gelir
                    </td>
                    <td className="px-3 py-2.5 font-bold text-stone-900">
                      {comparison.seasonA.totalRevenueTry.toLocaleString('tr-TR')} TL
                    </td>
                    <td className="px-3 py-2.5 font-bold text-emerald-800">
                      {comparison.seasonB.totalRevenueTry.toLocaleString('tr-TR')} TL
                    </td>
                    <td className="px-3 py-2.5">
                      <DeltaPill
                        delta={comparison.deltas.totalRevenue}
                        unit="TL"
                        sentiment="higherBetter"
                      />
                    </td>
                  </tr>

                  {/* Net Kâr / Zarar */}
                  <tr className="bg-emerald-50/30 font-semibold">
                    <td className="px-3 py-2.5 font-bold text-stone-900">
                      Net Kâr / Zarar
                    </td>
                    <td className="px-3 py-2.5">
                      <span
                        className={
                          comparison.seasonA.netProfitTry >= 0
                            ? 'font-extrabold text-emerald-800'
                            : 'font-extrabold text-red-700'
                        }
                      >
                        {comparison.seasonA.netProfitTry >= 0 ? '+' : ''}
                        {comparison.seasonA.netProfitTry.toLocaleString('tr-TR')} TL
                      </span>
                      <span className="block text-[10px] text-stone-500">
                        {comparison.seasonA.netProfitPerDekarTry.toLocaleString('tr-TR')} TL/da
                      </span>
                    </td>
                    <td className="px-3 py-2.5">
                      <span
                        className={
                          comparison.seasonB.netProfitTry >= 0
                            ? 'font-extrabold text-emerald-800'
                            : 'font-extrabold text-red-700'
                        }
                      >
                        {comparison.seasonB.netProfitTry >= 0 ? '+' : ''}
                        {comparison.seasonB.netProfitTry.toLocaleString('tr-TR')} TL
                      </span>
                      <span className="block text-[10px] text-stone-500">
                        {comparison.seasonB.netProfitPerDekarTry.toLocaleString('tr-TR')} TL/da
                      </span>
                    </td>
                    <td className="px-3 py-2.5">
                      <DeltaPill
                        delta={comparison.deltas.netProfit}
                        unit="TL"
                        sentiment="higherBetter"
                      />
                    </td>
                  </tr>

                  {/* 1 kg Başabaş Üretim Maliyeti */}
                  {(comparison.seasonA.breakevenCostPerKgTry !== null ||
                    comparison.seasonB.breakevenCostPerKgTry !== null) && (
                    <tr className="hover:bg-stone-50/70">
                      <td className="px-3 py-2.5 font-semibold text-stone-800">
                        1 kg Üretim Maliyeti
                      </td>
                      <td className="px-3 py-2.5 font-bold text-stone-900">
                        {comparison.seasonA.breakevenCostPerKgTry !== null
                          ? `${comparison.seasonA.breakevenCostPerKgTry.toLocaleString('tr-TR')} TL/kg`
                          : '—'}
                      </td>
                      <td className="px-3 py-2.5 font-bold text-stone-900">
                        {comparison.seasonB.breakevenCostPerKgTry !== null
                          ? `${comparison.seasonB.breakevenCostPerKgTry.toLocaleString('tr-TR')} TL/kg`
                          : '—'}
                      </td>
                      <td className="px-3 py-2.5">
                        <DeltaPill
                          delta={breakevenDelta}
                          unit="TL/kg"
                          sentiment="lowerBetter"
                        />
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>
          </>
        )
      )}
    </section>
  );
}
