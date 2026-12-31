import { useCallback, useEffect, useRef, useState } from 'react';
import {
  Satellite,
  Loader2,
  RefreshCw,
  AlertTriangle,
  Eye,
  Cloud,
  ShieldCheck,
  ArrowUpRight,
  Info,
  Sprout,
  Thermometer,
} from 'lucide-react';
import {
  fetchFieldNdviTimeSeries,
  type FieldNdviTimeSeriesResult,
  type NdviParcelStats,
} from '../../services/ndviService';
import { fetchSeasonalRainfall } from '../../services/weatherService';
import type { CropSeason, Field } from '../../types';
import type { DailyClimatePoint } from '../../utils/gddCalculator';
import {
  evaluateSatelliteAgronomyContext,
  findSeasonForGddFetch,
} from '../../utils/satelliteAgronomy';

interface FieldNdviCardProps {
  field: Field;
  seasons?: CropSeason[];
  onShowOnMap?: (sceneId: string) => void;
  onOpenSatelliteTab?: () => void;
}

function NdviTrendSvg({ series }: { series: NdviParcelStats[] }) {
  if (series.length < 2) return null;

  const width = 320;
  const height = 96;
  const padL = 26;
  const padR = 10;
  const padT = 10;
  const padB = 20;
  const innerW = width - padL - padR;
  const innerH = height - padT - padB;
  const n = series.length;

  const clamp01 = (v: number) => Math.max(0, Math.min(0.9, v));
  const xAt = (i: number) => padL + (i / (n - 1)) * innerW;
  const yAt = (v: number) => padT + innerH - (clamp01(v) / 0.9) * innerH;

  const linePath = series
    .map((pt, i) => `${i === 0 ? 'M' : 'L'}${xAt(i).toFixed(1)},${yAt(pt.mean).toFixed(1)}`)
    .join(' ');

  const shortDate = (iso: string) => {
    const dt = new Date(iso);
    if (Number.isNaN(dt.getTime())) return iso.slice(5);
    return dt.toLocaleDateString('tr-TR', { day: 'numeric', month: 'short' });
  };

  return (
    <svg
      viewBox={`0 0 ${width} ${height}`}
      className="h-24 w-full"
      role="img"
      aria-label="Tarla NDVI gelişim trendi"
      data-testid="field-ndvi-trend-svg"
    >
      {/* Sağlık bantları */}
      <rect x={padL} y={yAt(0.9)} width={innerW} height={yAt(0.55) - yAt(0.9)} fill="#10b981" fillOpacity="0.1" />
      <rect x={padL} y={yAt(0.55)} width={innerW} height={yAt(0.35) - yAt(0.55)} fill="#eab308" fillOpacity="0.1" />
      <rect x={padL} y={yAt(0.35)} width={innerW} height={yAt(0) - yAt(0.35)} fill="#ef4444" fillOpacity="0.07" />

      {/* Y ekseni etiketleri */}
      {[0.2, 0.5, 0.8].map((val) => (
        <g key={val}>
          <line
            x1={padL}
            y1={yAt(val)}
            x2={width - padR}
            y2={yAt(val)}
            stroke="#d6d3d1"
            strokeDasharray="2 2"
            strokeWidth="0.6"
          />
          <text x={padL - 4} y={yAt(val) + 3} textAnchor="end" fontSize="8" fill="#78716c">
            {val.toFixed(1)}
          </text>
        </g>
      ))}

      {/* NDVI eğrisi */}
      <path
        d={linePath}
        fill="none"
        stroke="#047857"
        strokeWidth="2"
        strokeLinejoin="round"
      />
      {series.map((pt, i) => (
        <circle
          key={pt.itemId}
          cx={xAt(i)}
          cy={yAt(pt.mean)}
          r="3"
          fill="#10b981"
          stroke="#ffffff"
          strokeWidth="1.2"
        />
      ))}

      {/* Başlangıç ve son tarih */}
      <text x={padL} y={height - 4} textAnchor="start" fontSize="8" fill="#78716c">
        {shortDate(series[0].date)}
      </text>
      <text x={width - padR} y={height - 4} textAnchor="end" fontSize="8" fill="#78716c">
        {shortDate(series[n - 1].date)}
      </text>
    </svg>
  );
}

export function FieldNdviCard({
  field,
  seasons = [],
  onShowOnMap,
  onOpenSatelliteTab,
}: FieldNdviCardProps) {
  const [result, setResult] = useState<FieldNdviTimeSeriesResult | null>(null);
  const [climatePoints, setClimatePoints] = useState<DailyClimatePoint[] | null>(
    null,
  );
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const abortRef = useRef<AbortController | null>(null);
  const seqRef = useRef(0);

  useEffect(() => {
    abortRef.current?.abort();
    seqRef.current += 1;
    setResult(null);
    setClimatePoints(null);
    setError(null);
    setLoading(false);
  }, [field.id]);

  useEffect(() => {
    return () => {
      abortRef.current?.abort();
    };
  }, []);

  const runAnalysis = useCallback(
    async (forceRefresh = false) => {
      abortRef.current?.abort();
      const seq = ++seqRef.current;
      const controller =
        typeof AbortController !== 'undefined' ? new AbortController() : null;
      abortRef.current = controller;

      setLoading(true);
      setError(null);
      try {
        const activeSeason = findSeasonForGddFetch(field.id, seasons);
        const climatePromise =
          activeSeason &&
          Array.isArray(field.center) &&
          field.center.length >= 2 &&
          Number.isFinite(field.center[0]) &&
          Number.isFinite(field.center[1])
            ? fetchSeasonalRainfall(
                field.id,
                field.center[1],
                field.center[0],
                activeSeason.plantingDate,
                activeSeason.harvestDate,
                { forceRefresh, signal: controller?.signal },
              ).catch(() => null)
            : Promise.resolve(null);

        const [res, climateRes] = await Promise.all([
          fetchFieldNdviTimeSeries(field, {
            maxPoints: 6,
            daysBack: 180,
            forceRefresh,
            signal: controller?.signal,
          }),
          climatePromise,
        ]);
        if (seqRef.current !== seq || controller?.signal.aborted) return;
        setResult(res);
        if (
          climateRes?.summary?.dailyPoints &&
          climateRes.summary.dailyPoints.length > 0
        ) {
          setClimatePoints(climateRes.summary.dailyPoints);
        }
      } catch (err) {
        if (seqRef.current !== seq || controller?.signal.aborted) return;
        setError(
          err instanceof Error ? err.message : 'Uydu NDVI analizi alınamadı.',
        );
      } finally {
        if (seqRef.current === seq) {
          setLoading(false);
        }
      }
    },
    [field, seasons],
  );

  return (
    <div
      data-testid="field-ndvi-card"
      className="mt-2.5 rounded-xl border border-emerald-200 bg-emerald-50/40 p-3"
    >
      <div className="flex items-center justify-between gap-2">
        <span className="flex items-center gap-1.5 text-[11px] font-bold uppercase text-emerald-900">
          <Satellite className="h-3.5 w-3.5 text-emerald-700" />
          Uydu Bitki Sağlığı (NDVI)
        </span>
        <button
          type="button"
          data-testid="field-ndvi-analyze-btn"
          disabled={loading}
          onClick={() => void runAnalysis(Boolean(result))}
          className="inline-flex items-center gap-1 rounded-lg border border-emerald-300 bg-white px-2.5 py-1 text-[11px] font-semibold text-emerald-900 transition hover:bg-emerald-50 disabled:opacity-50"
        >
          {loading ? (
            <Loader2 className="h-3 w-3 animate-spin" />
          ) : result ? (
            <RefreshCw className="h-3 w-3" />
          ) : (
            <Satellite className="h-3 w-3" />
          )}
          {loading ? 'Ölçülüyor...' : result ? 'Yenile' : 'Analiz Et'}
        </button>
      </div>

      {!result && !loading && !error && (
        <p className="mt-1.5 text-[11px] text-stone-600">
          Sentinel-2 (10m) uydu görüntüsüyle tarlanızın güncel yeşil aksam puanını ve son 6
          ayın gelişim grafiğini ölçün.
        </p>
      )}

      {error && (
        <p className="mt-2 rounded-lg border border-amber-200 bg-amber-50 px-2.5 py-1.5 text-[11px] text-amber-900">
          {error}
        </p>
      )}

      {result && !result.latestStat && (
        <p className="mt-2 text-[11px] text-stone-500">
          Son 6 ayda bu parsel için bulutsuz uydu ölçümü bulunamadı.
        </p>
      )}

      {result?.latestStat && result.latestHealth && (() => {
        const primaryStat = result.latestCleanStat ?? result.latestStat;
        const primaryHealth = result.latestCleanHealth ?? result.latestHealth;
        const agronomy = evaluateSatelliteAgronomyContext({
          field,
          seasons,
          indexId: 'ndvi',
          stat: primaryStat,
          comparison: result.latestComparison,
          dailyClimatePoints: climatePoints ?? undefined,
        });
        const hasSeparateCleanStat = Boolean(
          result.latestStat.isCloudContaminated &&
            result.latestCleanStat &&
            result.latestCleanStat.itemId !== result.latestStat.itemId,
        );
        const displayBadgeLabel = agronomy.hasAgronomyContext
          ? agronomy.contextualLabel
          : result.latestHealth.label;
        const displayBadgeClass = agronomy.hasAgronomyContext
          ? agronomy.badgeClass
          : result.latestHealth.badgeClass;
        const displaySummary = agronomy.hasAgronomyContext
          ? agronomy.contextualSummary
          : result.latestHealth.summary;

        return (
        <div className="mt-2.5 space-y-2.5">
          {/* Son Ölçüm Skoru ve Sağlık Rozeti */}
          <div className="flex items-center justify-between gap-2 rounded-lg border border-stone-200 bg-white p-2.5">
            <div>
              <span
                data-testid="field-ndvi-score"
                className="text-lg font-extrabold"
                style={{ color: result.latestHealth.colorHex }}
              >
                {result.latestStat.mean.toLocaleString('tr-TR', {
                  minimumFractionDigits: 2,
                  maximumFractionDigits: 2,
                })}
              </span>
              <span className="ml-1 text-[10px] font-semibold text-stone-500">
                NDVI • {new Date(result.latestStat.date).toLocaleDateString('tr-TR')}
              </span>
              <p className="mt-0.5 text-[10px] text-stone-500">
                Min {result.latestStat.min.toFixed(2)} • Maks{' '}
                {result.latestStat.max.toFixed(2)} • Std {result.latestStat.std.toFixed(2)}
              </p>
              <div className="mt-1 flex flex-wrap items-center gap-1">
                {agronomy.hasAgronomyContext && (
                  <span
                    data-testid="field-ndvi-stage-badge"
                    className="inline-flex items-center gap-0.5 rounded bg-stone-100 px-1.5 py-0.5 text-[9.5px] font-semibold text-stone-700"
                  >
                    <Sprout className="h-2.5 w-2.5 text-emerald-700" />
                    {agronomy.cropLabel} • {agronomy.stageLabel}
                  </span>
                )}
                {agronomy.phenologySource === 'gdd' && (
                  <span
                    data-testid="field-ndvi-gdd-badge"
                    title={agronomy.scientificReference}
                    className="inline-flex items-center gap-0.5 rounded bg-amber-50 px-1.5 py-0.5 text-[9.5px] font-semibold text-amber-900"
                  >
                    <Thermometer className="h-2.5 w-2.5 text-amber-700" />
                    GDD Sıcaklık Bazlı
                  </span>
                )}
                {result.edgeGuardApplied && (
                  <span className="inline-flex items-center gap-0.5 rounded bg-emerald-50 px-1.5 py-0.5 text-[9.5px] font-semibold text-emerald-800">
                    <ShieldCheck className="h-2.5 w-2.5" />
                    -8m kenar koruması
                  </span>
                )}
              </div>
            </div>
            <span
              data-testid="field-ndvi-badge"
              className={`shrink-0 rounded-full border px-2 py-0.5 text-[10px] font-bold ${displayBadgeClass}`}
            >
              {displayBadgeLabel}
            </span>
          </div>

          {result.latestStat.cloudWarning && (
            <p className="flex items-start gap-1.5 rounded-lg border border-amber-300 bg-amber-50 px-2.5 py-1.5 text-[11px] font-semibold text-amber-950">
              <Cloud className="mt-0.5 h-3.5 w-3.5 shrink-0 text-amber-600" />
              <span>{result.latestStat.cloudWarning}</span>
            </p>
          )}

          {hasSeparateCleanStat && result.latestCleanStat && (
            <div
              data-testid="field-ndvi-clean-reference"
              className="flex items-center justify-between gap-2 rounded-lg border border-emerald-200 bg-emerald-50/70 px-2.5 py-1.5 text-[11px] text-emerald-950"
            >
              <span>
                <strong>Son Temiz Geçiş:</strong>{' '}
                {result.latestCleanStat.mean.toLocaleString('tr-TR', {
                  minimumFractionDigits: 2,
                  maximumFractionDigits: 2,
                })}{' '}
                ({new Date(result.latestCleanStat.date).toLocaleDateString('tr-TR')})
              </span>
              <span className="text-[10px] font-semibold text-emerald-800">
                {primaryHealth.label}
              </span>
            </div>
          )}

          {primaryStat.lowPixelWarning && (
            <p className="flex items-start gap-1.5 rounded-lg border border-stone-200 bg-stone-50 px-2.5 py-1.5 text-[11px] text-stone-700">
              <Info className="mt-0.5 h-3.5 w-3.5 shrink-0 text-stone-500" />
              <span>{primaryStat.lowPixelWarning}</span>
            </p>
          )}

          <p className="text-[11px] leading-snug text-stone-700">
            {displaySummary}
          </p>

          {agronomy.missingSeasonHint && (
            <p
              data-testid="field-ndvi-missing-season-hint"
              className="flex items-start gap-1.5 rounded-lg border border-emerald-200/80 bg-emerald-50/60 px-2.5 py-1.5 text-[10.5px] text-emerald-950"
            >
              <Info className="mt-0.5 h-3.5 w-3.5 shrink-0 text-emerald-700" />
              <span>{agronomy.missingSeasonHint}</span>
            </p>
          )}

          {result.latestHealth.uniformityWarning && (
            <p className="flex items-start gap-1.5 rounded-lg border border-amber-200 bg-amber-50 px-2.5 py-1.5 text-[11px] text-amber-950">
              <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0 text-amber-600" />
              <span>{result.latestHealth.uniformityWarning}</span>
            </p>
          )}

          {/* Zaman Serisi Grafiği */}
          {result.statsSeries.length >= 2 && (
            <div className="rounded-lg border border-stone-200 bg-white p-2">
              <p className="mb-1 text-[10px] font-bold uppercase text-stone-500">
                Son {result.statsSeries.length} Uydu Geçişi Trendi
              </p>
              <NdviTrendSvg series={result.statsSeries} />
            </div>
          )}

          {onShowOnMap && (
            <button
              type="button"
              data-testid="field-ndvi-show-on-map-btn"
              onClick={() => onShowOnMap(primaryStat.itemId)}
              className="inline-flex w-full items-center justify-center gap-1.5 rounded-lg bg-emerald-700 px-3 py-1.5 text-[11px] font-semibold text-white transition hover:bg-emerald-800"
            >
              <Eye className="h-3.5 w-3.5 text-amber-300" />
              Bu Tarihi Haritada NDVI Katmanında Göster
            </button>
          )}
        </div>
        );
      })()}

      {onOpenSatelliteTab && (
        <button
          type="button"
          data-testid="field-ndvi-open-tab-btn"
          onClick={onOpenSatelliteTab}
          className="mt-2 inline-flex w-full items-center justify-center gap-1 rounded-lg border border-emerald-200 bg-white px-2.5 py-1.5 text-[11px] font-semibold text-emerald-900 transition hover:bg-emerald-50"
        >
          Uydu &amp; Bitki Sağlığı Sekmesinde Aç (4 Katman &amp; Kıyasla)
          <ArrowUpRight className="h-3.5 w-3.5 text-emerald-700" />
        </button>
      )}
    </div>
  );
}
