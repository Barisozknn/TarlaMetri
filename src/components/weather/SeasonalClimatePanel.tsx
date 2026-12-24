import { useMemo } from 'react';
import {
  CloudRain,
  Flame,
  RefreshCw,
  Loader2,
  WifiOff,
  Snowflake,
  Sun,
  Droplets,
  Sprout,
  CalendarRange,
} from 'lucide-react';
import type { SeasonalRainfallFetchResult } from '../../services/weatherService';
import type { CropSeason } from '../../types';
import {
  calculateSeasonalGdd,
  type CumulativeGddPoint,
} from '../../utils/gddCalculator';

interface SeasonalClimatePanelProps {
  fieldSeasons: CropSeason[];
  activeSeason: CropSeason | null;
  selectedSeasonId: string;
  onSelectSeasonId: (id: string) => void;
  rainfallResult: SeasonalRainfallFetchResult | null;
  rainfallLoading: boolean;
  rainfallError: string | null;
  onRefresh: () => void;
  onLoadLast90Days?: () => void;
  usingLast90DaysFallback?: boolean;
}

function CumulativeClimateSvgChart({
  series,
}: {
  series: CumulativeGddPoint[];
}) {
  if (series.length < 2) return null;

  const width = 440;
  const height = 128;
  const padL = 34;
  const padR = 34;
  const padT = 12;
  const padB = 22;
  const innerW = width - padL - padR;
  const innerH = height - padT - padB;

  const maxGdd = Math.max(...series.map((p) => p.cumulativeGdd), 10);
  const maxRain = Math.max(...series.map((p) => p.cumulativeRainMm), 10);
  const n = series.length;

  const xAt = (idx: number) => padL + (idx / (n - 1)) * innerW;
  const yGdd = (v: number) => padT + innerH - (v / maxGdd) * innerH;
  const yRain = (v: number) => padT + innerH - (v / maxRain) * innerH;

  const gddPath = series
    .map((pt, i) => `${i === 0 ? 'M' : 'L'}${xAt(i).toFixed(1)},${yGdd(pt.cumulativeGdd).toFixed(1)}`)
    .join(' ');

  const rainLinePath = series
    .map((pt, i) => `${i === 0 ? 'M' : 'L'}${xAt(i).toFixed(1)},${yRain(pt.cumulativeRainMm).toFixed(1)}`)
    .join(' ');
  const rainAreaPath = `${rainLinePath} L${xAt(n - 1).toFixed(1)},${(padT + innerH).toFixed(1)} L${xAt(0).toFixed(1)},${(padT + innerH).toFixed(1)} Z`;

  const formatShortDate = (iso: string) => {
    const dt = new Date(iso);
    if (Number.isNaN(dt.getTime())) return iso.slice(5);
    return dt.toLocaleDateString('tr-TR', { day: 'numeric', month: 'short' });
  };

  const midIdx = Math.floor((n - 1) / 2);

  return (
    <div
      data-testid="seasonal-climate-svg-chart"
      className="rounded-xl border border-stone-200 bg-stone-50/70 p-3"
    >
      <div className="mb-1.5 flex flex-wrap items-center justify-between gap-2 text-[11px]">
        <span className="font-bold uppercase text-stone-600">
          Kümülatif GDD ve Yağış Eğrisi
        </span>
        <div className="flex items-center gap-3 text-[10px] font-semibold">
          <span className="inline-flex items-center gap-1 text-emerald-800">
            <span className="h-2 w-2 rounded-full bg-emerald-600" />
            GDD (maks {Math.round(maxGdd).toLocaleString('tr-TR')})
          </span>
          <span className="inline-flex items-center gap-1 text-sky-800">
            <span className="h-2 w-2 rounded-full bg-sky-500" />
            Yağış (maks {maxRain.toLocaleString('tr-TR')} mm)
          </span>
        </div>
      </div>

      <svg
        viewBox={`0 0 ${width} ${height}`}
        className="h-32 w-full overflow-visible"
        role="img"
        aria-label="Kümülatif büyüme derece günü ve yağış grafiği"
      >
        {/* Yatay kılavuz çizgileri */}
        {[0, 0.5, 1].map((frac) => {
          const y = padT + innerH * (1 - frac);
          return (
            <line
              key={frac}
              x1={padL}
              y1={y}
              x2={width - padR}
              y2={y}
              stroke="#d6d3d1"
              strokeDasharray="3 3"
              strokeWidth="0.7"
            />
          );
        })}

        {/* Kümülatif Yağış Alanı */}
        <path d={rainAreaPath} fill="#0ea5e9" fillOpacity="0.16" />
        <path
          d={rainLinePath}
          fill="none"
          stroke="#0284c7"
          strokeWidth="1.8"
          strokeLinejoin="round"
        />

        {/* Kümülatif GDD Çizgisi */}
        <path
          d={gddPath}
          fill="none"
          stroke="#059669"
          strokeWidth="2.2"
          strokeLinejoin="round"
        />

        {/* Sol eksen (GDD) */}
        <text x={padL - 4} y={padT + 4} textAnchor="end" fontSize="8.5" fill="#047857">
          {Math.round(maxGdd)}
        </text>
        <text x={padL - 4} y={padT + innerH} textAnchor="end" fontSize="8.5" fill="#78716c">
          0
        </text>

        {/* Sağ eksen (Yağış mm) */}
        <text x={width - padR + 4} y={padT + 4} textAnchor="start" fontSize="8.5" fill="#0369a1">
          {Math.round(maxRain)}mm
        </text>
        <text x={width - padR + 4} y={padT + innerH} textAnchor="start" fontSize="8.5" fill="#78716c">
          0
        </text>

        {/* Tarih ekseni */}
        <text x={padL} y={height - 5} textAnchor="start" fontSize="8.5" fill="#78716c">
          {formatShortDate(series[0].date)}
        </text>
        <text x={xAt(midIdx)} y={height - 5} textAnchor="middle" fontSize="8.5" fill="#78716c">
          {formatShortDate(series[midIdx].date)}
        </text>
        <text x={width - padR} y={height - 5} textAnchor="end" fontSize="8.5" fill="#78716c">
          {formatShortDate(series[n - 1].date)}
        </text>
      </svg>
    </div>
  );
}

export function SeasonalClimatePanel({
  fieldSeasons,
  activeSeason,
  selectedSeasonId,
  onSelectSeasonId,
  rainfallResult,
  rainfallLoading,
  rainfallError,
  onRefresh,
  onLoadLast90Days,
  usingLast90DaysFallback = false,
}: SeasonalClimatePanelProps) {
  const summary = rainfallResult?.summary ?? null;

  const gddReport = useMemo(() => {
    if (!summary?.dailyPoints || summary.dailyPoints.length === 0) return null;
    const hasAnyTemp = summary.dailyPoints.some(
      (p) => typeof p.tempMaxC === 'number' && typeof p.tempMinC === 'number',
    );
    if (!hasAnyTemp) return null;

    return calculateSeasonalGdd(
      activeSeason?.cropName ?? 'Genel Tarla Ürünü',
      summary.dailyPoints,
      { isHarvested: activeSeason?.status === 'harvested' },
    );
  }, [summary, activeSeason]);

  const gddByMonth = useMemo(() => {
    const map = new Map<string, number>();
    if (gddReport) {
      for (const m of gddReport.monthlyGdd) {
        map.set(m.monthKey, m.gdd);
      }
    }
    return map;
  }, [gddReport]);

  return (
    <section
      data-testid="seasonal-rainfall-card"
      className="rounded-2xl border border-sky-200 bg-white p-4 shadow-xs sm:p-5"
    >
      {/* Üst Başlık & Sezon Seçici */}
      <div className="flex flex-col gap-2.5 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h3 className="flex items-center gap-2 text-sm font-bold text-stone-900">
            <CloudRain className="h-4 w-4 text-sky-600" />
            Sezonluk Yağış (mm) &amp; Büyüme Derece Günü (GDD)
          </h3>
          {activeSeason ? (
            <p className="mt-0.5 text-xs text-stone-500">
              {activeSeason.cropName} ({activeSeason.seasonLabel}) •{' '}
              {new Date(activeSeason.plantingDate).toLocaleDateString('tr-TR')} —{' '}
              {activeSeason.status === 'harvested' && activeSeason.harvestDate
                ? new Date(activeSeason.harvestDate).toLocaleDateString('tr-TR')
                : 'Bugün'}
            </p>
          ) : usingLast90DaysFallback && summary ? (
            <p className="mt-0.5 text-xs text-stone-500">
              Son 90 Gün Bölge İklim Özeti •{' '}
              {new Date(summary.startDate).toLocaleDateString('tr-TR')} —{' '}
              {new Date(summary.endDate).toLocaleDateString('tr-TR')}
            </p>
          ) : (
            <p className="mt-0.5 text-xs text-stone-500">
              Ekim tarihinden bugüne tarlanın aldığı toplam yağış, sıcaklık toplamı (GDD) ve tahmini gelişim evresi
            </p>
          )}
        </div>

        {(fieldSeasons.length > 0 || usingLast90DaysFallback) && (
          <div className="flex flex-wrap items-center gap-2">
            {fieldSeasons.length > 1 && (
              <select
                aria-label="Yağış takibi için sezon seç"
                value={selectedSeasonId}
                onChange={(e) => onSelectSeasonId(e.target.value)}
                className="h-8 rounded-xl border border-stone-300 bg-white px-2.5 text-xs font-semibold text-stone-700"
              >
                {fieldSeasons.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.seasonLabel} — {s.cropName}
                  </option>
                ))}
              </select>
            )}
            <button
              type="button"
              disabled={rainfallLoading}
              onClick={onRefresh}
              aria-label="Sezonluk yağışı yenile"
              className="inline-flex items-center gap-1 rounded-xl border border-sky-200 bg-sky-50 px-2.5 py-1.5 text-[11px] font-semibold text-sky-800 hover:bg-sky-100 disabled:opacity-50"
            >
              <RefreshCw
                className={[
                  'h-3 w-3',
                  rainfallLoading ? 'animate-spin' : '',
                ].join(' ')}
              />
              Güncelle
            </button>
          </div>
        )}
      </div>

      {/* İçerik */}
      {fieldSeasons.length === 0 && !usingLast90DaysFallback && !summary ? (
        <div className="mt-3 flex flex-col items-start justify-between gap-3 rounded-xl border border-dashed border-stone-200 bg-stone-50 px-3.5 py-3 text-xs text-stone-600 sm:flex-row sm:items-center">
          <p>
            Bu tarla için ekim tarihinden itibaren toplam yağış ve GDD gelişim evresini görmek üzere bir{' '}
            <strong>Ekim Dönemi</strong> ekleyin; ya da son 90 günün iklim verisine göz atın.
          </p>
          {onLoadLast90Days && (
            <button
              type="button"
              data-testid="seasonal-fallback-90d-btn"
              onClick={onLoadLast90Days}
              className="inline-flex shrink-0 items-center gap-1.5 rounded-xl border border-sky-300 bg-white px-3 py-1.5 text-xs font-semibold text-sky-800 transition hover:bg-sky-50"
            >
              <CalendarRange className="h-3.5 w-3.5" />
              Son 90 Günü Göster
            </button>
          )}
        </div>
      ) : rainfallLoading && !summary ? (
        <div className="mt-3 flex items-center gap-2 text-xs text-stone-500">
          <Loader2 className="h-4 w-4 animate-spin text-sky-600" />
          Geçmiş yağış ve sıcaklık toplamı (GDD) hesaplanıyor...
        </div>
      ) : rainfallError && !summary ? (
        <p className="mt-3 rounded-xl border border-amber-200 bg-amber-50 px-3 py-2 text-xs text-amber-900">
          {rainfallError}
        </p>
      ) : summary ? (
        <div className="mt-4 space-y-4">
          {/* 4 Ana KPI Kartı */}
          <div className="grid grid-cols-2 gap-2.5 lg:grid-cols-4">
            <div className="rounded-xl border border-sky-200 bg-sky-50/70 p-3">
              <span className="text-[10px] font-bold uppercase text-sky-700">
                Sezon Toplamı Yağış
              </span>
              <p
                data-testid="seasonal-rainfall-total"
                className="mt-1 text-lg font-extrabold text-sky-950 sm:text-xl"
              >
                {summary.totalPrecipitationMm.toLocaleString('tr-TR')}{' '}
                <span className="text-xs font-semibold">mm</span>
              </p>
              <p
                data-testid="seasonal-rainfall-last30"
                className="mt-0.5 text-[11px] font-medium text-sky-800"
              >
                Son 30 gün: {summary.last30DaysMm.toLocaleString('tr-TR')} mm
              </p>
            </div>

            <div className="rounded-xl border border-stone-200 bg-stone-50 p-3">
              <span className="text-[10px] font-bold uppercase text-stone-500">
                Yağışlı &amp; Kurak Gün
              </span>
              <p
                data-testid="seasonal-rainfall-days"
                className="mt-1 text-lg font-extrabold text-stone-900 sm:text-xl"
              >
                {summary.rainyDaysCount}{' '}
                <span className="text-xs font-semibold">gün</span>
              </p>
              {summary.dryDaysSinceLastRain !== null &&
                summary.dryDaysSinceLastRain !== undefined && (
                  <p
                    className={[
                      'mt-0.5 text-[11px] font-semibold',
                      summary.dryDaysSinceLastRain >= 14
                        ? 'text-amber-700'
                        : 'text-stone-500',
                    ].join(' ')}
                  >
                    {summary.dryDaysSinceLastRain === 0
                      ? 'Bugün yağış alındı'
                      : `Son yağıştan: ${summary.dryDaysSinceLastRain} gün`}
                  </p>
                )}
            </div>

            <div className="rounded-xl border border-emerald-200 bg-emerald-50/60 p-3">
              <span className="flex items-center gap-1 text-[10px] font-bold uppercase text-emerald-700">
                <Flame className="h-3 w-3 text-amber-600" />
                Sıcaklık Toplamı (GDD)
              </span>
              <p
                data-testid="seasonal-gdd-total"
                className="mt-1 text-lg font-extrabold text-emerald-950 sm:text-xl"
              >
                {gddReport ? (
                  <>
                    {Math.round(gddReport.totalGdd).toLocaleString('tr-TR')}{' '}
                    <span className="text-xs font-semibold">°C·gün</span>
                  </>
                ) : (
                  <span className="text-sm font-bold text-stone-500">—</span>
                )}
              </p>
              {gddReport && (
                <p className="mt-0.5 text-[11px] font-medium text-emerald-800">
                  Baz {gddReport.profile.baseTempC}°C / Üst {gddReport.profile.upperTempC}°C
                </p>
              )}
            </div>

            <div className="rounded-xl border border-amber-200 bg-amber-50/60 p-3">
              <span className="flex items-center gap-1 text-[10px] font-bold uppercase text-amber-800">
                <Sprout className="h-3 w-3 text-emerald-700" />
                Tahmini Gelişim Evresi
              </span>
              <p
                data-testid="seasonal-gdd-stage"
                className="mt-1 truncate text-sm font-extrabold text-amber-950 sm:text-base"
                title={gddReport?.currentStage.label}
              >
                {gddReport ? gddReport.currentStage.label : 'Veri bekleniyor'}
              </p>
              {gddReport && (
                <p className="mt-0.5 text-[11px] font-semibold text-amber-900">
                  %{gddReport.progressPercent} •{' '}
                  {activeSeason?.status === 'harvested'
                    ? 'Sezon tamamlandı'
                    : gddReport.isDormantOrSlow
                      ? 'Yavaş / kış birikimi'
                      : gddReport.estimatedDaysToMaturity === 0
                        ? 'Hasat olgunluğunda'
                        : gddReport.estimatedDaysToMaturity !== null
                          ? `Hasada ~${gddReport.estimatedDaysToMaturity} gün`
                          : `Son 7g: +${gddReport.recentDailyGddAvg}/g`}
                </p>
              )}
            </div>
          </div>

          {/* Fenolojik Evre İlerleme Çubuğu ve Saha Notu */}
          {gddReport && activeSeason && (
            <div
              data-testid="seasonal-gdd-phenology"
              className="rounded-xl border border-emerald-200 bg-emerald-50/40 p-3.5"
            >
              <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                <span className="font-bold text-emerald-950">
                  {gddReport.profile.label} Fenolojik Gelişim Takibi
                  {gddReport.isFallbackProfile && (
                    <span className="ml-1.5 font-normal text-stone-500">
                      (genel profil)
                    </span>
                  )}
                </span>
                <span className="font-bold text-emerald-800">
                  {Math.round(gddReport.totalGdd).toLocaleString('tr-TR')} /{' '}
                  {gddReport.profile.maturityGdd.toLocaleString('tr-TR')} GDD
                </span>
              </div>

              {/* İlerleme Barı */}
              <div className="mt-2 h-2.5 w-full overflow-hidden rounded-full bg-stone-200/80">
                <div
                  className="h-full rounded-full bg-gradient-to-r from-emerald-600 via-emerald-500 to-amber-500 transition-all"
                  style={{ width: `${Math.max(4, gddReport.progressPercent)}%` }}
                />
              </div>

              {/* Evre Etiketleri */}
              <div className="mt-2.5 flex flex-wrap gap-1.5">
                {gddReport.profile.stages.map((st) => {
                  const isCurrent = st.id === gddReport.currentStage.id;
                  const isPassed = gddReport.totalGdd >= st.maxGdd;
                  return (
                    <span
                      key={st.id}
                      className={[
                        'rounded-full border px-2 py-0.5 text-[10px] font-semibold',
                        isCurrent
                          ? 'border-emerald-600 bg-emerald-700 text-white'
                          : isPassed
                            ? 'border-emerald-200 bg-emerald-100 text-emerald-900'
                            : 'border-stone-200 bg-white text-stone-500',
                      ].join(' ')}
                    >
                      {st.label}
                    </span>
                  );
                })}
              </div>

              {/* Aktif Evre Saha Tavsiyesi */}
              <div className="mt-2.5 rounded-lg border border-emerald-200/80 bg-white/80 px-3 py-2 text-[11px] leading-relaxed text-stone-700">
                <strong className="text-emerald-900">
                  {gddReport.currentStage.label}:
                </strong>{' '}
                {gddReport.currentStage.fieldTip}
                {gddReport.nextStage &&
                  gddReport.gddToNextStage !== null &&
                  gddReport.gddToNextStage > 0 && (
                    <span className="mt-1 block text-stone-500">
                      Sonraki evre (<strong>{gddReport.nextStage.label}</strong>) için
                      yaklaşık{' '}
                      <strong>
                        {Math.round(gddReport.gddToNextStage).toLocaleString('tr-TR')} GDD
                      </strong>{' '}
                      kaldı (son 7 gün ort. +{gddReport.recentDailyGddAvg} GDD/gün).
                    </span>
                  )}
              </div>

              <p className="mt-1.5 text-[10px] text-stone-500">
                Referans: {gddReport.profile.reference}. Çeşit erkenciliği, sulama ve rakıma göre ±5–10 gün sapma olabilir.
              </p>
            </div>
          )}

          {/* Ek İklim Göstergeleri (Don, Sıcak Stresi, Sıcaklık Aralığı, ET₀ Su Dengesi) */}
          {(summary.avgTempC !== null && summary.avgTempC !== undefined) ||
          (summary.totalEt0Mm !== null && summary.totalEt0Mm !== undefined) ? (
            <div
              data-testid="seasonal-climate-extras"
              className="grid grid-cols-2 gap-2 sm:grid-cols-4"
            >
              <div className="rounded-xl border border-stone-200 bg-stone-50/70 px-3 py-2">
                <span className="flex items-center gap-1 text-[10px] font-bold uppercase text-stone-500">
                  <Snowflake className="h-3 w-3 text-sky-600" />
                  Don Günü (≤0°C)
                </span>
                <p className="mt-0.5 text-sm font-extrabold text-stone-900">
                  {summary.frostDaysCount ?? 0} gün
                </p>
              </div>
              <div className="rounded-xl border border-stone-200 bg-stone-50/70 px-3 py-2">
                <span className="flex items-center gap-1 text-[10px] font-bold uppercase text-stone-500">
                  <Sun className="h-3 w-3 text-amber-600" />
                  Sıcak Stresi (≥35°C)
                </span>
                <p className="mt-0.5 text-sm font-extrabold text-stone-900">
                  {summary.heatStressDaysCount ?? 0} gün
                </p>
              </div>
              <div className="rounded-xl border border-stone-200 bg-stone-50/70 px-3 py-2">
                <span className="text-[10px] font-bold uppercase text-stone-500">
                  Sezon Sıcaklığı
                </span>
                <p className="mt-0.5 text-sm font-extrabold text-stone-900">
                  {summary.avgTempC !== null && summary.avgTempC !== undefined
                    ? `${summary.avgTempC.toLocaleString('tr-TR')}°C`
                    : '—'}
                </p>
                {summary.minObservedTempC !== null &&
                  summary.minObservedTempC !== undefined &&
                  summary.maxObservedTempC !== null &&
                  summary.maxObservedTempC !== undefined && (
                    <p className="text-[10px] text-stone-500">
                      Min {summary.minObservedTempC}° / Maks {summary.maxObservedTempC}°
                    </p>
                  )}
              </div>
              <div className="rounded-xl border border-stone-200 bg-stone-50/70 px-3 py-2">
                <span className="flex items-center gap-1 text-[10px] font-bold uppercase text-stone-500">
                  <Droplets className="h-3 w-3 text-sky-600" />
                  ET₀ / Su Dengesi
                </span>
                <p className="mt-0.5 text-sm font-extrabold text-stone-900">
                  {summary.totalEt0Mm !== null && summary.totalEt0Mm !== undefined
                    ? `${summary.totalEt0Mm.toLocaleString('tr-TR')} mm`
                    : '—'}
                </p>
                {summary.waterBalanceMm !== null &&
                  summary.waterBalanceMm !== undefined && (
                    <p
                      className={[
                        'text-[10px] font-semibold',
                        summary.waterBalanceMm >= 0
                          ? 'text-emerald-700'
                          : 'text-amber-700',
                      ].join(' ')}
                    >
                      Denge: {summary.waterBalanceMm >= 0 ? '+' : ''}
                      {summary.waterBalanceMm.toLocaleString('tr-TR')} mm
                    </p>
                  )}
              </div>
            </div>
          ) : null}

          {/* Kümülatif GDD & Yağış SVG Grafiği */}
          {gddReport && gddReport.cumulativeSeries.length >= 2 && (
            <CumulativeClimateSvgChart series={gddReport.cumulativeSeries} />
          )}

          {/* Aylık Yağış & GDD Dağılımı */}
          {summary.monthlyBreakdown.length > 0 && (
            <div>
              <p className="text-[11px] font-bold uppercase text-stone-500">
                Aylık Yağış ve GDD Dağılımı
              </p>
              <div className="mt-2 space-y-2">
                {(() => {
                  const maxMonthMm = Math.max(
                    ...summary.monthlyBreakdown.map((m) => m.precipitationMm),
                    1,
                  );
                  return summary.monthlyBreakdown.map((m) => {
                    const widthPct =
                      m.precipitationMm > 0
                        ? Math.max(
                            6,
                            Math.round((m.precipitationMm / maxMonthMm) * 100),
                          )
                        : 0;
                    const monthGdd = gddByMonth.get(m.monthKey);
                    return (
                      <div key={m.monthKey} className="flex items-center gap-2.5 text-xs">
                        <span className="w-14 shrink-0 font-semibold text-stone-600">
                          {m.label}
                        </span>
                        <div className="h-2.5 flex-1 overflow-hidden rounded-full bg-stone-100">
                          <div
                            className="h-full rounded-full bg-gradient-to-r from-sky-600 to-cyan-400"
                            style={{ width: `${widthPct}%` }}
                          />
                        </div>
                        <span className="w-16 shrink-0 text-right font-bold text-sky-900">
                          {m.precipitationMm.toLocaleString('tr-TR')} mm
                        </span>
                        {monthGdd !== undefined && (
                          <span className="hidden w-20 shrink-0 text-right text-[11px] font-semibold text-emerald-800 sm:inline">
                            +{Math.round(monthGdd).toLocaleString('tr-TR')} GDD
                          </span>
                        )}
                      </div>
                    );
                  });
                })()}
              </div>
            </div>
          )}

          {rainfallResult?.offlineFallback && (
            <p className="inline-flex items-center gap-1 text-[11px] text-amber-800">
              <WifiOff className="h-3.5 w-3.5" />
              Çevrimdışı mod — son kaydedilen iklim önbelleği gösteriliyor.
            </p>
          )}
        </div>
      ) : null}
    </section>
  );
}
