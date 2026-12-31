import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  ArrowLeftRight,
  Cloud,
  Droplets,
  Eye,
  EyeOff,
  FlaskConical,
  Info,
  Layers,
  Loader2,
  MapPin,
  RefreshCw,
  Satellite,
  ShieldCheck,
  Sprout,
  Square,
  Thermometer,
  TrendingDown,
  TrendingUp,
} from 'lucide-react';
import {
  compareSatelliteStats,
  fetchFieldSatelliteSeries,
  MAX_NDVI_SATELLITE_PASSES,
  NUMERIC_SATELLITE_INDEX_OPTIONS,
  pickCleanComparisonPair,
  SATELLITE_INDEX_META,
  scanAllFieldsSatelliteHealth,
  SMALL_PARCEL_20M_AREA_DEKAR_THRESHOLD,
  type BulkSatelliteScanResult,
  type FieldNdviTimeSeriesResult,
  type NdviParcelStats,
  type NumericSatelliteIndexId,
  type SatelliteIndexId,
} from '../../services/ndviService';
import { fetchSeasonalRainfall } from '../../services/weatherService';
import type { ActivityType, CropSeason, Field, FieldActivity } from '../../types';
import type { DailyClimatePoint } from '../../utils/gddCalculator';
import {
  evaluateSatelliteAgronomyContext,
  findSeasonForGddFetch,
  type SatelliteAgronomyEvaluation,
} from '../../utils/satelliteAgronomy';
import { SearchableFieldSingleSelect } from '../common/SearchableFieldPicker';

export interface SatelliteMapRequest {
  field: Field;
  indexId: SatelliteIndexId;
  sceneId?: string;
  compareSceneId?: string;
  nonce: number;
}

interface SatelliteHealthDashboardProps {
  fields: Field[];
  seasons?: CropSeason[];
  activities: FieldActivity[];
  initialFieldId?: string | null;
  onShowOnMap?: (req: Omit<SatelliteMapRequest, 'nonce'>) => void;
  onOpenImport?: () => void;
}

interface ActivityMarkerItem {
  id: string;
  date: string;
  activityType: ActivityType;
  label: string;
  shortLabel: string;
  color: string;
}

const ACTIVITY_MARKER_META: Partial<
  Record<ActivityType, { label: string; shortLabel: string; color: string }>
> = {
  planting: { label: 'Ekim', shortLabel: 'Ekim', color: '#15803d' },
  fertilizer: { label: 'Gübreleme', shortLabel: 'Gübre', color: '#059669' },
  irrigation: { label: 'Sulama', shortLabel: 'Sulama', color: '#0284c7' },
  pesticide: { label: 'İlaçlama', shortLabel: 'İlaç', color: '#d97706' },
  harvest: { label: 'Hasat', shortLabel: 'Hasat', color: '#ea580c' },
  tillage: { label: 'Toprak İşleme', shortLabel: 'Sürüm', color: '#78716c' },
};

function formatScore(val: number): string {
  return val.toLocaleString('tr-TR', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  });
}

function formatSignedDelta(val: number): string {
  const sign = val > 0 ? '+' : '';
  return `${sign}${val.toLocaleString('tr-TR', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  })}`;
}

function formatDateTR(iso: string): string {
  const dt = new Date(iso);
  if (Number.isNaN(dt.getTime())) return iso;
  return dt.toLocaleDateString('tr-TR');
}

function formatShortDateTR(iso: string): string {
  const dt = new Date(iso);
  if (Number.isNaN(dt.getTime())) return iso.slice(5);
  return dt.toLocaleDateString('tr-TR', { day: 'numeric', month: 'short' });
}

function getIndexAxisRange(indexId: NumericSatelliteIndexId): {
  min: number;
  max: number;
  ticks: number[];
  bands: { from: number; to: number; fill: string; opacity: number }[];
} {
  if (indexId === 'ndmi') {
    return {
      min: -0.35,
      max: 0.55,
      ticks: [-0.2, 0.05, 0.35],
      bands: [
        { from: 0.2, to: 0.55, fill: '#0284c7', opacity: 0.1 },
        { from: 0.05, to: 0.2, fill: '#eab308', opacity: 0.1 },
        { from: -0.35, to: 0.05, fill: '#ef4444', opacity: 0.07 },
      ],
    };
  }
  if (indexId === 'ndre') {
    return {
      min: 0,
      max: 0.7,
      ticks: [0.15, 0.35, 0.55],
      bands: [
        { from: 0.35, to: 0.7, fill: '#10b981', opacity: 0.1 },
        { from: 0.22, to: 0.35, fill: '#eab308', opacity: 0.1 },
        { from: 0, to: 0.22, fill: '#ef4444', opacity: 0.07 },
      ],
    };
  }
  return {
    min: 0,
    max: 0.9,
    ticks: [0.2, 0.5, 0.8],
    bands: [
      { from: 0.55, to: 0.9, fill: '#10b981', opacity: 0.1 },
      { from: 0.35, to: 0.55, fill: '#eab308', opacity: 0.1 },
      { from: 0, to: 0.35, fill: '#ef4444', opacity: 0.07 },
    ],
  };
}

function getIndexIcon(indexId: NumericSatelliteIndexId) {
  if (indexId === 'ndmi') return Droplets;
  if (indexId === 'ndre') return FlaskConical;
  return Sprout;
}

function buildActivityMarkers(
  activities: FieldActivity[],
  fieldId: string,
  series: NdviParcelStats[],
): ActivityMarkerItem[] {
  if (series.length < 2) return [];
  const startMs = Date.parse(series[0].date) - 7 * 24 * 60 * 60 * 1000;
  const endMs =
    Date.parse(series[series.length - 1].date) + 3 * 24 * 60 * 60 * 1000;
  if (!Number.isFinite(startMs) || !Number.isFinite(endMs)) return [];

  const matched: ActivityMarkerItem[] = [];
  for (const act of activities) {
    if (act.fieldId !== fieldId) continue;
    const meta = ACTIVITY_MARKER_META[act.activityType];
    if (!meta) continue;
    const t = Date.parse(act.date);
    if (!Number.isFinite(t) || t < startMs || t > endMs) continue;

    let detail = '';
    if (act.activityType === 'fertilizer' && act.fertilizerDetails?.fertilizerType) {
      detail = ` (${act.fertilizerDetails.fertilizerType})`;
    } else if (act.activityType === 'pesticide' && act.pesticideDetails?.productName) {
      detail = ` (${act.pesticideDetails.productName})`;
    }

    matched.push({
      id: act.id,
      date: act.date,
      activityType: act.activityType,
      label: `${meta.label}${detail}`,
      shortLabel: meta.shortLabel,
      color: meta.color,
    });
  }

  return matched.sort((a, b) => a.date.localeCompare(b.date)).slice(-8);
}

function SatelliteCombinedChartSvg({
  series,
  indexId,
  activityMarkers,
}: {
  series: NdviParcelStats[];
  indexId: NumericSatelliteIndexId;
  activityMarkers: ActivityMarkerItem[];
}) {
  if (series.length < 2) return null;

  const axis = getIndexAxisRange(indexId);
  const width = 460;
  const height = 148;
  const padL = 34;
  const padR = 14;
  const padT = 16;
  const padB = 26;
  const innerW = width - padL - padR;
  const innerH = height - padT - padB;

  const timestamps = series.map((s) => Date.parse(s.date));
  const minT = timestamps[0];
  const maxT = timestamps[timestamps.length - 1];
  const spanT = Math.max(1, maxT - minT);

  const xByTime = (t: number) => {
    const ratio = Math.max(0, Math.min(1, (t - minT) / spanT));
    return padL + ratio * innerW;
  };
  const yAt = (v: number) => {
    const clamped = Math.max(axis.min, Math.min(axis.max, v));
    return padT + innerH - ((clamped - axis.min) / (axis.max - axis.min)) * innerH;
  };

  const lineColor = indexId === 'ndmi' ? '#0369a1' : '#047857';
  const linePath = series
    .map((pt, i) => {
      const x =
        Number.isFinite(timestamps[i]) && maxT > minT
          ? xByTime(timestamps[i])
          : padL + (i / (series.length - 1)) * innerW;
      return `${i === 0 ? 'M' : 'L'}${x.toFixed(1)},${yAt(pt.mean).toFixed(1)}`;
    })
    .join(' ');

  return (
    <div>
      <svg
        viewBox={`0 0 ${width} ${height}`}
        className="h-36 w-full"
        role="img"
        aria-label={`${SATELLITE_INDEX_META[indexId].label} gelişim ve işlem trend grafiği`}
        data-testid="satellite-combined-trend-svg"
      >
        {/* Sağlık / stres bantları */}
        {axis.bands.map((b, idx) => (
          <rect
            key={idx}
            x={padL}
            y={yAt(b.to)}
            width={innerW}
            height={Math.max(0, yAt(b.from) - yAt(b.to))}
            fill={b.fill}
            fillOpacity={b.opacity}
          />
        ))}

        {/* Yatay kılavuz çizgileri */}
        {axis.ticks.map((val) => (
          <g key={val}>
            <line
              x1={padL}
              y1={yAt(val)}
              x2={width - padR}
              y2={yAt(val)}
              stroke="#d6d3d1"
              strokeDasharray="2 2"
              strokeWidth="0.7"
            />
            <text
              x={padL - 5}
              y={yAt(val) + 3}
              textAnchor="end"
              fontSize="9"
              fill="#78716c"
            >
              {val.toFixed(2)}
            </text>
          </g>
        ))}

        {/* İşlem tarih işaretçileri (Ekim, Gübreleme, Sulama, İlaçlama) */}
        {activityMarkers.map((act) => {
          const t = Date.parse(act.date);
          if (!Number.isFinite(t)) return null;
          const x = xByTime(t);
          return (
            <g key={act.id} data-testid="satellite-chart-activity-marker">
              <line
                x1={x}
                y1={padT}
                x2={x}
                y2={height - padB}
                stroke={act.color}
                strokeDasharray="3 2"
                strokeWidth="1.2"
                strokeOpacity="0.85"
              />
              <circle cx={x} cy={padT - 2} r="3.2" fill={act.color} />
            </g>
          );
        })}

        {/* İndeks eğrisi */}
        <path
          d={linePath}
          fill="none"
          stroke={lineColor}
          strokeWidth="2.2"
          strokeLinejoin="round"
        />

        {/* Uydu geçiş noktaları (bulutlu geçişler amber boş çemberle ayrılır) */}
        {series.map((pt, i) => {
          const x =
            Number.isFinite(timestamps[i]) && maxT > minT
              ? xByTime(timestamps[i])
              : padL + (i / (series.length - 1)) * innerW;
          const y = yAt(pt.mean);
          return (
            <g key={pt.itemId}>
              <circle
                cx={x}
                cy={y}
                r={pt.isCloudContaminated ? '4' : '3.5'}
                fill={pt.isCloudContaminated ? '#ffffff' : lineColor}
                stroke={pt.isCloudContaminated ? '#d97706' : '#ffffff'}
                strokeWidth={pt.isCloudContaminated ? '1.8' : '1.4'}
              />
              <title>
                {`${formatDateTR(pt.date)}: ${formatScore(pt.mean)}${pt.isCloudContaminated ? ` (Parsel üstünde %${pt.parcelCloudPercent} bulut/gölge)` : ''}`}
              </title>
            </g>
          );
        })}

        {/* X ekseni başlangıç, orta ve son tarih */}
        <text
          x={padL}
          y={height - 6}
          textAnchor="start"
          fontSize="9"
          fill="#78716c"
        >
          {formatShortDateTR(series[0].date)}
        </text>
        {series.length >= 4 && (
          <text
            x={padL + innerW / 2}
            y={height - 6}
            textAnchor="middle"
            fontSize="9"
            fill="#78716c"
          >
            {formatShortDateTR(series[Math.floor(series.length / 2)].date)}
          </text>
        )}
        <text
          x={width - padR}
          y={height - 6}
          textAnchor="end"
          fontSize="9"
          fill="#78716c"
        >
          {formatShortDateTR(series[series.length - 1].date)}
        </text>
      </svg>

      {/* İşlem İşaretçileri Alt Lejandı */}
      {activityMarkers.length > 0 && (
        <div
          data-testid="satellite-activity-legend"
          className="mt-2 flex flex-wrap items-center gap-1.5 border-t border-stone-100 pt-2"
        >
          <span className="text-[10px] font-bold uppercase text-stone-500">
            Dönem İşlemleri:
          </span>
          {activityMarkers.map((act) => (
            <span
              key={act.id}
              className="inline-flex items-center gap-1 rounded-full border border-stone-200 bg-stone-50 px-2 py-0.5 text-[10px] font-semibold text-stone-700"
            >
              <span
                aria-hidden="true"
                className="h-2 w-2 rounded-full"
                style={{ backgroundColor: act.color }}
              />
              {formatShortDateTR(act.date)} • {act.label}
            </span>
          ))}
        </div>
      )}
    </div>
  );
}

export function SatelliteHealthDashboard({
  fields,
  seasons = [],
  activities,
  initialFieldId = null,
  onShowOnMap,
  onOpenImport,
}: SatelliteHealthDashboardProps) {
  const actionableFields = useMemo(
    () => fields.filter((f) => f.ownershipType !== 'neighbor'),
    [fields],
  );

  const [indexId, setIndexId] = useState<NumericSatelliteIndexId>('ndvi');
  const [selectedFieldId, setSelectedFieldId] = useState<string>('');

  // Toplu tarama (Tüm Tarlalar) durumu
  const [scanResult, setScanResult] = useState<BulkSatelliteScanResult | null>(
    null,
  );
  const [scanning, setScanning] = useState(false);
  const [scanProgress, setScanProgress] = useState<{
    done: number;
    total: number;
    fieldName: string;
  } | null>(null);
  const [scanError, setScanError] = useState<string | null>(null);
  const scanAbortRef = useRef<AbortController | null>(null);

  // Seçili tarla detay zaman serisi durumu
  const [seriesResult, setSeriesResult] =
    useState<FieldNdviTimeSeriesResult | null>(null);
  const [seriesLoading, setSeriesLoading] = useState(false);
  const [seriesError, setSeriesError] = useState<string | null>(null);
  const seriesAbortRef = useRef<AbortController | null>(null);
  const seriesSeqRef = useRef(0);

  // İki tarih kıyaslama (Önce A vs Sonra B) ve grafikte bulutlu geçiş filtresi
  const [compareBeforeId, setCompareBeforeId] = useState<string>('');
  const [compareAfterId, setCompareAfterId] = useState<string>('');
  const [hideCloudyInChart, setHideCloudyInChart] = useState<boolean>(false);
  // Gerçek sıcaklık (GDD) fenoloji hesabı için tarla bazlı günlük iklim önbelleği
  const [climateByFieldId, setClimateByFieldId] = useState<
    Record<string, DailyClimatePoint[]>
  >({});

  /**
   * Aktif ekim sezonu olan tarlalar için Open-Meteo günlük sıcaklık serisini çeker.
   * Aynı köy/konum (~1 km) ve aynı ekim tarihindeki tarlalar tek API isteğinde birleştirilir;
   * Open-Meteo geçici hata verirse ana uydu analizini asla engellemez.
   */
  const loadClimateForFields = useCallback(
    async (
      targetFields: readonly Field[],
      forceRefresh: boolean,
      signal?: AbortSignal,
    ) => {
      type GroupEntry = {
        representative: Field;
        season: CropSeason;
        fieldIds: string[];
      };
      const groups = new Map<string, GroupEntry>();
      for (const f of targetFields) {
        const activeSeason = findSeasonForGddFetch(f.id, seasons);
        if (
          !activeSeason ||
          !Array.isArray(f.center) ||
          f.center.length < 2 ||
          !Number.isFinite(f.center[0]) ||
          !Number.isFinite(f.center[1])
        ) {
          continue;
        }
        const key = `${f.center[1].toFixed(2)},${f.center[0].toFixed(2)}:${activeSeason.plantingDate}:${activeSeason.harvestDate ?? ''}`;
        const existing = groups.get(key);
        if (existing) {
          existing.fieldIds.push(f.id);
        } else {
          groups.set(key, {
            representative: f,
            season: activeSeason,
            fieldIds: [f.id],
          });
        }
      }

      if (groups.size === 0) return;

      const entries = Array.from(groups.values());
      const updates: Record<string, DailyClimatePoint[]> = {};
      const CONCURRENCY = 2;

      for (let i = 0; i < entries.length; i += CONCURRENCY) {
        if (signal?.aborted) return;
        const batch = entries.slice(i, i + CONCURRENCY);
        const settled = await Promise.allSettled(
          batch.map((g) =>
            fetchSeasonalRainfall(
              g.representative.id,
              g.representative.center[1],
              g.representative.center[0],
              g.season.plantingDate,
              g.season.harvestDate,
              { forceRefresh, signal },
            ).then((res) => ({
              fieldIds: g.fieldIds,
              points: res.summary.dailyPoints ?? [],
            })),
          ),
        );
        for (const r of settled) {
          if (r.status === 'fulfilled' && r.value.points.length > 0) {
            for (const fid of r.value.fieldIds) {
              updates[fid] = r.value.points;
            }
          }
        }
      }

      if (!signal?.aborted && Object.keys(updates).length > 0) {
        setClimateByFieldId((prev) => ({ ...prev, ...updates }));
      }
    },
    [seasons],
  );

  const detailSectionRef = useRef<HTMLElement | null>(null);

  // İlk / geçerli seçili tarlayı senkronize et
  useEffect(() => {
    if (
      initialFieldId &&
      actionableFields.some((f) => f.id === initialFieldId)
    ) {
      setSelectedFieldId(initialFieldId);
      return;
    }
    setSelectedFieldId((prev) => {
      if (prev && actionableFields.some((f) => f.id === prev)) return prev;
      return actionableFields[0]?.id ?? '';
    });
  }, [actionableFields, initialFieldId]);

  useEffect(() => {
    return () => {
      scanAbortRef.current?.abort();
      seriesAbortRef.current?.abort();
    };
  }, []);

  const selectedField = useMemo(
    () => actionableFields.find((f) => f.id === selectedFieldId) ?? null,
    [actionableFields, selectedFieldId],
  );

  // İndeks değişince eski tarama/seri verisini temizle ki yanlış katman puanı görünmesin
  const handleSelectIndex = (nextIndex: NumericSatelliteIndexId) => {
    if (nextIndex === indexId) return;
    scanAbortRef.current?.abort();
    seriesAbortRef.current?.abort();
    setScanning(false);
    setScanProgress(null);
    setScanError(null);
    setScanResult(null);
    setSeriesLoading(false);
    setSeriesError(null);
    setSeriesResult(null);
    setCompareBeforeId('');
    setCompareAfterId('');
    setHideCloudyInChart(false);
    setIndexId(nextIndex);
  };

  // Tek tıkla tüm tarlaları tara
  const runBulkScan = useCallback(
    async (forceRefresh = false) => {
      if (actionableFields.length === 0) return;
      scanAbortRef.current?.abort();
      const controller =
        typeof AbortController !== 'undefined' ? new AbortController() : null;
      scanAbortRef.current = controller;

      setScanning(true);
      setScanError(null);
      setScanProgress({
        done: 0,
        total: actionableFields.length,
        fieldName: actionableFields[0]?.customName ?? '',
      });

      try {
        const [res] = await Promise.all([
          scanAllFieldsSatelliteHealth(actionableFields, {
            indexId,
            daysBack: 180,
            edgeGuard: true,
            includeCloudCheck: true,
            forceRefresh,
            signal: controller?.signal,
            onProgress: (done, total, fieldName) => {
              if (controller?.signal.aborted) return;
              setScanProgress({ done, total, fieldName });
            },
          }),
          loadClimateForFields(actionableFields, forceRefresh, controller?.signal),
        ]);
        if (controller?.signal.aborted) return;
        setScanResult(res);
      } catch (err) {
        if (controller?.signal.aborted) return;
        setScanError(
          err instanceof Error
            ? err.message
            : 'Toplu uydu taraması tamamlanamadı.',
        );
      } finally {
        if (!controller?.signal.aborted) {
          setScanning(false);
          setScanProgress(null);
        }
      }
    },
    [actionableFields, indexId, loadClimateForFields],
  );

  const handleCancelBulkScan = () => {
    scanAbortRef.current?.abort();
    setScanning(false);
    setScanProgress(null);
  };

  // Seçili tarla detay zaman serisi (son 10 geçiş + bulut kontrolü + kıyaslama)
  const runFieldAnalysis = useCallback(
    async (targetField: Field, forceRefresh = false) => {
      seriesAbortRef.current?.abort();
      const seq = ++seriesSeqRef.current;
      const controller =
        typeof AbortController !== 'undefined' ? new AbortController() : null;
      seriesAbortRef.current = controller;

      setSeriesLoading(true);
      setSeriesError(null);
      try {
        const [res] = await Promise.all([
          fetchFieldSatelliteSeries(targetField, {
            indexId,
            maxPoints: MAX_NDVI_SATELLITE_PASSES,
            daysBack: 180,
            edgeGuard: true,
            includeCloudCheck: true,
            forceRefresh,
            signal: controller?.signal,
          }),
          loadClimateForFields([targetField], forceRefresh, controller?.signal),
        ]);
        if (seriesSeqRef.current !== seq || controller?.signal.aborted) return;
        setSeriesResult(res);

        // İki tarih kıyaslama varsayılanları: en güncel iki TEMİZ geçiş (yoksa bulut şerhli yedek)
        if (res.statsSeries.length >= 2) {
          const { comparisonBefore, comparisonAfter } = pickCleanComparisonPair(
            res.statsSeries,
          );
          if (comparisonBefore && comparisonAfter) {
            setCompareBeforeId(comparisonBefore.itemId);
            setCompareAfterId(comparisonAfter.itemId);
          } else {
            setCompareBeforeId(res.statsSeries[res.statsSeries.length - 2].itemId);
            setCompareAfterId(res.statsSeries[res.statsSeries.length - 1].itemId);
          }
        } else {
          setCompareBeforeId('');
          setCompareAfterId('');
        }
      } catch (err) {
        if (seriesSeqRef.current !== seq || controller?.signal.aborted) return;
        setSeriesError(
          err instanceof Error
            ? err.message
            : 'Tarla uydu zaman serisi alınamadı.',
        );
      } finally {
        if (seriesSeqRef.current === seq) {
          setSeriesLoading(false);
        }
      }
    },
    [indexId, loadClimateForFields],
  );

  const handleInspectField = (field: Field) => {
    setSelectedFieldId(field.id);
    void runFieldAnalysis(field, false);
    detailSectionRef.current?.scrollIntoView?.({
      behavior: 'smooth',
      block: 'start',
    });
  };

  // Tarla seçimi değiştiğinde önceki tarlanın detayını temizle
  const handleChangeSelectedField = (nextId: string) => {
    seriesAbortRef.current?.abort();
    setSelectedFieldId(nextId);
    setSeriesResult(null);
    setSeriesError(null);
    setSeriesLoading(false);
    setCompareBeforeId('');
    setCompareAfterId('');
    setHideCloudyInChart(false);
  };

  const activeMeta = SATELLITE_INDEX_META[indexId];

  const fieldById = useMemo(
    () => new Map(actionableFields.map((f) => [f.id, f])),
    [actionableFields],
  );

  // Toplu tarama satırları için GDD + fenoloji / hasat / seyrek örtü agronomi değerlendirmesi
  const scanAgronomyByFieldId = useMemo(() => {
    const map = new Map<string, SatelliteAgronomyEvaluation>();
    if (!scanResult) return map;
    for (const row of scanResult.rows) {
      const targetField = fieldById.get(row.fieldId);
      const refStat = row.latestCleanStat ?? row.latestStat;
      if (!targetField || !refStat) continue;
      map.set(
        row.fieldId,
        evaluateSatelliteAgronomyContext({
          field: targetField,
          seasons,
          indexId,
          stat: refStat,
          comparison: row.comparison,
          dailyClimatePoints: climateByFieldId[row.fieldId],
        }),
      );
    }
    return map;
  }, [scanResult, fieldById, seasons, indexId, climateByFieldId]);

  const avgCleanScore = useMemo(() => {
    if (!scanResult) return null;
    const valid = scanResult.rows
      .map((r) => r.latestCleanStat ?? (!r.cloudContaminated ? r.latestStat : null))
      .filter((st): st is NdviParcelStats => Boolean(st));
    if (valid.length === 0) return null;
    const sum = valid.reduce((s, st) => s + st.mean, 0);
    return Math.round((sum / valid.length) * 1000) / 1000;
  }, [scanResult]);

  // Hasat / nadas / doğal olgunlaşma kaynaklı beklenen düşüşleri acil alarmdan ayır
  const alertRows = useMemo(
    () =>
      scanResult?.rows.filter((r) => {
        if (!r.isDropAlert) return false;
        const agro = scanAgronomyByFieldId.get(r.fieldId);
        return !agro?.suppressDropAlertReason;
      }) ?? [],
    [scanResult, scanAgronomyByFieldId],
  );

  const cloudyCountInSeries = useMemo(
    () =>
      seriesResult?.statsSeries.filter((s) => s.isCloudContaminated).length ?? 0,
    [seriesResult],
  );

  const visibleChartSeries = useMemo(() => {
    if (!seriesResult) return [];
    if (!hideCloudyInChart) return seriesResult.statsSeries;
    return seriesResult.statsSeries.filter((s) => !s.isCloudContaminated);
  }, [seriesResult, hideCloudyInChart]);

  const activityMarkers = useMemo(() => {
    if (!selectedField || visibleChartSeries.length < 2) return [];
    return buildActivityMarkers(
      activities,
      selectedField.id,
      visibleChartSeries,
    );
  }, [activities, selectedField, visibleChartSeries]);

  const detailPrimaryStat = useMemo(
    () => seriesResult?.latestCleanStat ?? seriesResult?.latestStat ?? null,
    [seriesResult],
  );

  const detailAgronomy = useMemo(() => {
    if (!selectedField || !detailPrimaryStat) return null;
    return evaluateSatelliteAgronomyContext({
      field: selectedField,
      seasons,
      indexId,
      stat: detailPrimaryStat,
      comparison: seriesResult?.latestComparison,
      dailyClimatePoints: climateByFieldId[selectedField.id],
    });
  }, [
    selectedField,
    detailPrimaryStat,
    seasons,
    indexId,
    seriesResult,
    climateByFieldId,
  ]);

  const comparison = useMemo(() => {
    if (!seriesResult || seriesResult.statsSeries.length < 2) return null;
    const beforeStat =
      seriesResult.statsSeries.find((s) => s.itemId === compareBeforeId) ??
      seriesResult.statsSeries[seriesResult.statsSeries.length - 2];
    const afterStat =
      seriesResult.statsSeries.find((s) => s.itemId === compareAfterId) ??
      seriesResult.statsSeries[seriesResult.statsSeries.length - 1];
    if (!beforeStat || !afterStat) return null;
    return compareSatelliteStats(beforeStat, afterStat, indexId);
  }, [seriesResult, compareBeforeId, compareAfterId, indexId]);

  const comparisonAgronomy = useMemo(() => {
    if (!selectedField || !comparison) return null;
    return evaluateSatelliteAgronomyContext({
      field: selectedField,
      seasons,
      indexId,
      stat: comparison.after,
      comparison,
      dailyClimatePoints: climateByFieldId[selectedField.id],
    });
  }, [selectedField, comparison, seasons, indexId, climateByFieldId]);

  if (actionableFields.length === 0) {
    return (
      <div
        data-testid="satellite-health-dashboard"
        className="mx-auto max-w-5xl rounded-3xl border border-dashed border-stone-300 bg-white px-6 py-12 text-center shadow-xs"
      >
        <Satellite className="mx-auto h-10 w-10 text-emerald-700/70" />
        <h2 className="mt-3 text-base font-bold text-stone-900">
          Uydu &amp; Bitki Sağlığı Analizi İçin Kayıtlı Tarla Bulunamadı
        </h2>
        <p className="mx-auto mt-1.5 max-w-md text-xs text-stone-500">
          Haritaya en az bir tarla eklediğinizde Sentinel-2 uydu verileriyle tüm
          tarlalarınızı tek tıkla tarayabilir; NDVI, Su Stresi (NDMI) ve Azot
          (NDRE) değişimlerini takip edebilirsiniz.
        </p>
        {onOpenImport && (
          <button
            type="button"
            onClick={onOpenImport}
            className="mt-4 inline-flex items-center gap-1.5 rounded-xl bg-emerald-700 px-4 py-2 text-xs font-semibold text-white hover:bg-emerald-800"
          >
            <MapPin className="h-4 w-4 text-amber-300" />
            TKGM / Parsel Yükle
          </button>
        )}
      </div>
    );
  }

  return (
    <div
      data-testid="satellite-health-dashboard"
      className="mx-auto max-w-6xl space-y-5"
    >
      {/* Üst Komuta Kartı */}
      <section className="rounded-2xl border border-stone-200 bg-white p-4 shadow-xs sm:p-5">
        <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
          <div>
            <h2 className="flex items-center gap-2 text-base font-bold text-stone-900">
              <Satellite className="h-4 w-4 text-emerald-700" />
              Uydu &amp; Bitki Sağlığı Komuta Merkezi
            </h2>
            <p className="mt-0.5 text-xs text-stone-500">
              ESA Copernicus Sentinel-2 L2A (ücretsiz) • {actionableFields.length}{' '}
              aktif tarla • En güncel {MAX_NDVI_SATELLITE_PASSES} uydu geçişi
              otomatik tutulur
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {scanning ? (
              <button
                type="button"
                onClick={handleCancelBulkScan}
                className="inline-flex items-center gap-1.5 rounded-xl border border-red-300 bg-red-50 px-3.5 py-2 text-xs font-semibold text-red-800 transition hover:bg-red-100"
              >
                <Square className="h-3.5 w-3.5 fill-current" />
                Taramayı Durdur
              </button>
            ) : (
              <button
                type="button"
                data-testid="satellite-bulk-scan-btn"
                onClick={() => void runBulkScan(Boolean(scanResult))}
                className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-700 px-4 py-2 text-xs font-semibold text-white shadow-xs transition hover:bg-emerald-800"
              >
                {scanResult ? (
                  <RefreshCw className="h-4 w-4 text-amber-300" />
                ) : (
                  <Satellite className="h-4 w-4 text-amber-300" />
                )}
                {scanResult
                  ? 'Tüm Tarlaları Yeniden Tara'
                  : `Tüm Tarlaları Tara (${actionableFields.length})`}
              </button>
            )}
          </div>
        </div>

        {/* 3 Sayısal Uydu İndeksi Seçici */}
        <div className="mt-4 grid grid-cols-1 gap-2 sm:grid-cols-3">
          {NUMERIC_SATELLITE_INDEX_OPTIONS.map((opt) => {
            const id = opt.id as NumericSatelliteIndexId;
            const Icon = getIndexIcon(id);
            const active = indexId === id;
            return (
              <button
                key={opt.id}
                type="button"
                data-testid={`satellite-index-btn-${opt.id}`}
                aria-pressed={active}
                onClick={() => handleSelectIndex(id)}
                className={[
                  'flex items-start gap-2.5 rounded-xl border p-3 text-left transition',
                  active
                    ? 'border-emerald-600 bg-emerald-50/70 shadow-2xs ring-1 ring-emerald-600/20'
                    : 'border-stone-200 bg-stone-50/60 hover:bg-stone-100/70',
                ].join(' ')}
              >
                <span
                  className={[
                    'mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-lg',
                    active
                      ? 'bg-emerald-700 text-amber-300'
                      : 'bg-white text-stone-600 ring-1 ring-stone-200',
                  ].join(' ')}
                >
                  <Icon className="h-4 w-4" />
                </span>
                <div className="min-w-0">
                  <p className="text-xs font-bold text-stone-900">{opt.label}</p>
                  <p className="mt-0.5 text-[11px] leading-snug text-stone-500">
                    {opt.description}
                  </p>
                </div>
              </button>
            );
          })}
        </div>

        {/* Veri Doğruluğu Koruma Rozetleri */}
        <div className="mt-3 flex flex-wrap items-center gap-2 text-[11px] text-stone-600">
          <span className="inline-flex items-center gap-1 rounded-full border border-emerald-200 bg-emerald-50 px-2.5 py-0.5 font-semibold text-emerald-900">
            <ShieldCheck className="h-3.5 w-3.5 text-emerald-700" />
            Akıllı Kenar Koruması (10m -8m / 20m uyarlamalı)
          </span>
          <span className="inline-flex items-center gap-1 rounded-full border border-sky-200 bg-sky-50 px-2.5 py-0.5 font-semibold text-sky-900">
            <Cloud className="h-3.5 w-3.5 text-sky-700" />
            Parsel Bazlı SCL Bulut Elemesi
          </span>
          <span className="inline-flex items-center gap-1 rounded-full border border-amber-200 bg-amber-50 px-2.5 py-0.5 font-semibold text-amber-950">
            <Thermometer className="h-3.5 w-3.5 text-amber-700" />
            GDD Sıcaklık Toplamı &amp; Fenoloji Yorumu
          </span>
          <span className="inline-flex items-center gap-1 rounded-full border border-stone-200 bg-stone-50 px-2.5 py-0.5 font-semibold text-stone-700">
            <Layers className="h-3.5 w-3.5 text-stone-500" />
            Son {MAX_NDVI_SATELLITE_PASSES} uydu geçişi sınırı
          </span>
        </div>

        {/* Canlı Tarama İlerleme Çubuğu */}
        {scanning && scanProgress && (
          <div
            data-testid="satellite-scan-progress"
            className="mt-3 rounded-xl border border-emerald-200 bg-emerald-50/50 p-3"
          >
            <div className="flex items-center justify-between gap-2 text-xs font-semibold text-emerald-950">
              <span className="flex items-center gap-2 truncate">
                <Loader2 className="h-3.5 w-3.5 shrink-0 animate-spin text-emerald-700" />
                Taranıyor: {scanProgress.done} / {scanProgress.total} tarla
                {scanProgress.fieldName ? ` (${scanProgress.fieldName})` : ''}
              </span>
              <span>
                %
                {Math.round(
                  (scanProgress.done / Math.max(1, scanProgress.total)) * 100,
                )}
              </span>
            </div>
            <div className="mt-2 h-2 w-full overflow-hidden rounded-full bg-emerald-100">
              <div
                className="h-full rounded-full bg-emerald-600 transition-all duration-300"
                style={{
                  width: `${Math.max(
                    6,
                    Math.round(
                      (scanProgress.done / Math.max(1, scanProgress.total)) *
                        100,
                    ),
                  )}%`,
                }}
              />
            </div>
          </div>
        )}

        {scanError && (
          <p
            role="alert"
            className="mt-3 rounded-xl border border-amber-200 bg-amber-50 px-3 py-2 text-xs font-semibold text-amber-900"
          >
            {scanError}
          </p>
        )}
      </section>

      {/* Ani Düşüş Alarm Bandı */}
      {alertRows.length > 0 && (
        <section
          role="alert"
          data-testid="satellite-drop-alert-banner"
          className="rounded-2xl border border-red-200 bg-red-50/80 p-4 shadow-xs"
        >
          <div className="flex items-start gap-2.5">
            <AlertTriangle className="mt-0.5 h-5 w-5 shrink-0 text-red-600" />
            <div className="min-w-0 flex-1">
              <h3 className="text-sm font-extrabold text-red-950">
                Ani Düşüş Alarmı: {alertRows.length} tarlada belirgin gerileme
                tespit edildi ({activeMeta.shortLabel})
              </h3>
              <p className="mt-0.5 text-xs text-red-900/90">
                Parsel üstü bulut/gölge içermeyen iki geçiş arasında eşik değerin
                üstünde düşüş görüldü. Hastalık, su/besin stresi, zararlı veya
                hasat/sürüm durumunu kontrol edin.
              </p>

              <div className="mt-3 grid grid-cols-1 gap-2 md:grid-cols-2">
                {alertRows.map((row) => {
                  const targetField = fieldById.get(row.fieldId);
                  return (
                    <div
                      key={row.fieldId}
                      className="flex items-center justify-between gap-2 rounded-xl border border-red-200 bg-white p-3"
                    >
                      <div className="min-w-0">
                        <p className="truncate text-xs font-extrabold text-stone-900">
                          {row.fieldName}
                          {row.cropName ? ` • ${row.cropName}` : ''}
                        </p>
                        {row.previousStat && row.latestStat && row.comparison && (
                          <p className="mt-0.5 text-[11px] font-bold text-red-700">
                            {formatScore(row.previousStat.mean)} →{' '}
                            {formatScore(row.latestStat.mean)} (
                            {formatSignedDelta(row.comparison.meanDelta)} •{' '}
                            {row.comparison.daysBetween} gün)
                          </p>
                        )}
                      </div>
                      <div className="flex shrink-0 items-center gap-1.5">
                        {targetField && (
                          <button
                            type="button"
                            onClick={() => handleInspectField(targetField)}
                            className="rounded-lg border border-stone-200 bg-stone-50 px-2.5 py-1 text-[11px] font-semibold text-stone-800 hover:bg-stone-100"
                          >
                            İncele
                          </button>
                        )}
                        {targetField && onShowOnMap && (
                          <button
                            type="button"
                            onClick={() =>
                              onShowOnMap({
                                field: targetField,
                                indexId,
                                sceneId: row.latestStat?.itemId,
                                compareSceneId: row.previousStat?.itemId,
                              })
                            }
                            className="rounded-lg bg-red-600 px-2.5 py-1 text-[11px] font-semibold text-white hover:bg-red-700"
                          >
                            Haritada Gör
                          </button>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          </div>
        </section>
      )}

      {/* Toplu Tarama KPI & Sıralama Tablosu */}
      {scanResult && (
        <section
          data-testid="satellite-bulk-ranking"
          className="space-y-3 rounded-2xl border border-stone-200 bg-white p-4 shadow-xs sm:p-5"
        >
          <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
            <div>
              <h3 className="text-sm font-bold text-stone-900">
                Tüm Tarlalar Sağlık Sıralaması — {activeMeta.label}
              </h3>
              <p className="text-[11px] text-stone-500">
                Önce ani düşüş alarmları, ardından en zayıf puandan en güçlüye
                sıralanır
              </p>
            </div>
            <span className="text-[11px] font-medium text-stone-400">
              Son tarama:{' '}
              {new Date(scanResult.scannedAt).toLocaleTimeString('tr-TR', {
                hour: '2-digit',
                minute: '2-digit',
              })}
            </span>
          </div>

          {/* 4 Özet KPI */}
          <div className="grid grid-cols-2 gap-2.5 lg:grid-cols-4">
            <div className="rounded-xl border border-stone-200 bg-stone-50 p-3">
              <span className="text-[10px] font-bold uppercase text-stone-500">
                Taranan Tarla
              </span>
              <p className="mt-0.5 text-lg font-extrabold text-stone-900">
                {scanResult.scannedFields}{' '}
                <span className="text-xs font-semibold text-stone-500">
                  / {scanResult.totalFields}
                </span>
              </p>
            </div>

            <div
              className={[
                'rounded-xl border p-3',
                alertRows.length > 0
                  ? 'border-red-200 bg-red-50'
                  : 'border-emerald-200 bg-emerald-50/50',
              ].join(' ')}
            >
              <span
                className={[
                  'text-[10px] font-bold uppercase',
                  alertRows.length > 0 ? 'text-red-700' : 'text-emerald-700',
                ].join(' ')}
              >
                Ani Düşüş Alarmı
              </span>
              <p
                className={[
                  'mt-0.5 text-lg font-extrabold',
                  alertRows.length > 0
                    ? 'text-red-900'
                    : 'text-emerald-950',
                ].join(' ')}
              >
                {alertRows.length}
              </p>
            </div>

            <div className="rounded-xl border border-stone-200 bg-stone-50 p-3">
              <span className="text-[10px] font-bold uppercase text-stone-500">
                Temiz Ort. {activeMeta.shortLabel}
              </span>
              <p className="mt-0.5 text-lg font-extrabold text-stone-900">
                {avgCleanScore !== null ? formatScore(avgCleanScore) : '—'}
              </p>
            </div>

            <div className="rounded-xl border border-sky-200 bg-sky-50/60 p-3">
              <span className="text-[10px] font-bold uppercase text-sky-800">
                Bulut / Gölge Uyarısı
              </span>
              <p className="mt-0.5 text-lg font-extrabold text-sky-950">
                {scanResult.cloudWarnCount}
              </p>
            </div>
          </div>

          {/* Tarla Sıralama Satırları */}
          <div className="divide-y divide-stone-100 rounded-xl border border-stone-200">
            {scanResult.rows.map((row, idx) => {
              const targetField = fieldById.get(row.fieldId);
              const isSelected = row.fieldId === selectedFieldId;
              const delta = row.comparison?.meanDelta ?? null;
              const rowAgronomy = scanAgronomyByFieldId.get(row.fieldId);
              const isEffectiveAlert = Boolean(
                row.isDropAlert && !rowAgronomy?.suppressDropAlertReason,
              );
              const refStat = row.latestCleanStat ?? row.latestStat;
              const refHealth = row.latestCleanHealth ?? row.latestHealth;
              const hasSeparateClean = Boolean(
                row.cloudContaminated &&
                  row.latestCleanStat &&
                  row.latestStat &&
                  row.latestCleanStat.itemId !== row.latestStat.itemId,
              );
              return (
                <div
                  key={row.fieldId}
                  data-testid="satellite-scan-row"
                  className={[
                    'flex flex-col gap-2 p-3 transition sm:flex-row sm:items-center sm:justify-between',
                    isEffectiveAlert
                      ? 'bg-red-50/40'
                      : isSelected
                        ? 'bg-emerald-50/40'
                        : 'bg-white',
                  ].join(' ')}
                >
                  <div className="flex min-w-0 items-start gap-2.5">
                    <span
                      className={[
                        'mt-0.5 flex h-6 w-6 shrink-0 items-center justify-center rounded-full text-[11px] font-extrabold',
                        isEffectiveAlert
                          ? 'bg-red-600 text-white'
                          : 'bg-stone-100 text-stone-700',
                      ].join(' ')}
                    >
                      {idx + 1}
                    </span>

                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <p className="truncate text-xs font-extrabold text-stone-900">
                          {row.fieldName}
                        </p>
                        {row.cropName && (
                          <span className="rounded-md bg-stone-100 px-1.5 py-0.5 text-[10px] font-semibold text-stone-700">
                            {row.cropName}
                          </span>
                        )}
                        <span className="text-[10px] text-stone-500">
                          {row.areaDekar.toLocaleString('tr-TR')} da
                        </span>
                        {rowAgronomy?.hasAgronomyContext && (
                          <span className="rounded-md border border-emerald-200 bg-emerald-50/70 px-1.5 py-0.5 text-[10px] font-semibold text-emerald-900">
                            {rowAgronomy.stageLabel}
                          </span>
                        )}
                        {isEffectiveAlert && (
                          <span className="inline-flex items-center gap-0.5 rounded-full border border-red-300 bg-red-100 px-2 py-0.5 text-[10px] font-bold text-red-900">
                            <AlertTriangle className="h-2.5 w-2.5" />
                            Ani Düşüş
                          </span>
                        )}
                        {row.isDropAlert && rowAgronomy?.suppressDropAlertReason && (
                          <span
                            title={rowAgronomy.suppressDropAlertReason}
                            className="inline-flex items-center gap-0.5 rounded-full border border-stone-300 bg-stone-100 px-2 py-0.5 text-[10px] font-semibold text-stone-700"
                          >
                            Doğal / Hasat Düşüşü
                          </span>
                        )}
                        {row.cloudContaminated && (
                          <span className="inline-flex items-center gap-0.5 rounded-full border border-amber-300 bg-amber-100 px-2 py-0.5 text-[10px] font-bold text-amber-950">
                            <Cloud className="h-2.5 w-2.5" />%
                            {row.latestStat?.parcelCloudPercent ?? 0} Bulut/Gölge
                          </span>
                        )}
                        {rowAgronomy?.ndmiSoilMoistureCaveat && (
                          <span
                            title={rowAgronomy.ndmiSoilMoistureCaveat}
                            className="inline-flex items-center gap-0.5 rounded-full border border-sky-200 bg-sky-50 px-2 py-0.5 text-[10px] font-semibold text-sky-900"
                          >
                            <Droplets className="h-2.5 w-2.5" />
                            Toprak nemi etkisi
                          </span>
                        )}
                        {refStat?.lowPixelCount && (
                          <span
                            title={refStat.lowPixelWarning}
                            className="inline-flex items-center gap-0.5 rounded-full border border-stone-300 bg-stone-100 px-2 py-0.5 text-[10px] font-semibold text-stone-700"
                          >
                            Düşük piksel ({refStat.pixelCount})
                          </span>
                        )}
                      </div>

                      {row.latestStat && row.latestHealth ? (
                        <div className="mt-1 flex flex-wrap items-center gap-2 text-[11px]">
                          <span
                            className="font-extrabold"
                            style={{ color: (refHealth ?? row.latestHealth).colorHex }}
                          >
                            {formatScore(row.latestStat.mean)}
                          </span>
                          <span
                            className={`rounded-full border px-2 py-0.5 text-[10px] font-bold ${
                              rowAgronomy?.hasAgronomyContext
                                ? rowAgronomy.badgeClass
                                : row.latestHealth.badgeClass
                            }`}
                          >
                            {rowAgronomy?.hasAgronomyContext
                              ? rowAgronomy.contextualLabel
                              : row.latestHealth.label}
                          </span>
                          <span className="text-stone-500">
                            {formatDateTR(row.latestStat.date)}
                          </span>
                          {hasSeparateClean && row.latestCleanStat && (
                            <span className="rounded-md bg-emerald-50 px-1.5 py-0.5 text-[10px] font-semibold text-emerald-900">
                              Son temiz: {formatScore(row.latestCleanStat.mean)} (
                              {formatShortDateTR(row.latestCleanStat.date)})
                            </span>
                          )}
                          {delta !== null && (
                            <span
                              className={[
                                'inline-flex items-center gap-0.5 font-bold',
                                row.comparison?.cloudCaveat
                                  ? 'text-amber-700'
                                  : delta >= 0.03
                                    ? 'text-emerald-700'
                                    : delta <= -0.03
                                      ? 'text-red-700'
                                      : 'text-stone-500',
                              ].join(' ')}
                            >
                              {delta > 0 ? (
                                <TrendingUp className="h-3 w-3" />
                              ) : delta < 0 ? (
                                <TrendingDown className="h-3 w-3" />
                              ) : null}
                              {formatSignedDelta(delta)}
                            </span>
                          )}
                        </div>
                      ) : (
                        <p className="mt-0.5 text-[11px] text-stone-500">
                          {row.error ?? 'Uygun uydu geçişi bulunamadı.'}
                        </p>
                      )}
                    </div>
                  </div>

                  {targetField && (
                    <div className="flex shrink-0 items-center gap-1.5 pl-8 sm:pl-0">
                      <button
                        type="button"
                        onClick={() => handleInspectField(targetField)}
                        className="rounded-lg border border-stone-200 bg-white px-2.5 py-1.5 text-[11px] font-semibold text-stone-700 hover:bg-stone-100"
                      >
                        Grafik &amp; Kıyasla
                      </button>
                      {onShowOnMap && row.latestStat && (
                        <button
                          type="button"
                          onClick={() =>
                            onShowOnMap({
                              field: targetField,
                              indexId,
                              sceneId: (row.latestCleanStat ?? row.latestStat)?.itemId,
                              compareSceneId: row.previousStat?.itemId,
                            })
                          }
                          className="inline-flex items-center gap-1 rounded-lg bg-emerald-700 px-2.5 py-1.5 text-[11px] font-semibold text-white hover:bg-emerald-800"
                        >
                          <Eye className="h-3 w-3 text-amber-300" />
                          Harita
                        </button>
                      )}
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        </section>
      )}

      {/* Seçili Tarla Detay Analizi: Trend + İşlemler + İki Tarih Karşılaştırma */}
      <section
        ref={detailSectionRef}
        data-testid="satellite-field-detail"
        className="space-y-4 rounded-2xl border border-stone-200 bg-white p-4 shadow-xs sm:p-5"
      >
        <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
          <div className="min-w-0 flex-1">
            <h3 className="text-sm font-bold text-stone-900">
              Tarla Bazlı Gelişim Trendi ve İki Tarih Karşılaştırma
            </h3>
            <p className="mt-0.5 text-xs text-stone-500">
              Son {MAX_NDVI_SATELLITE_PASSES} uydu geçişini yapılan gübreleme /
              sulama / ilaçlama işlemleriyle birlikte inceleyin ve iki tarihi
              kıyaslayın
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <SearchableFieldSingleSelect
              fields={actionableFields}
              value={selectedFieldId}
              onChange={handleChangeSelectedField}
              title="Analiz Edilecek Tarlayı Seçin"
              ariaLabel="Uydu analiz tarlası"
              placeholder="Tarla seçin..."
              buttonClassName="h-9 min-w-[200px] border-stone-300 shadow-2xs"
              testId="satellite-field-picker"
            />

            <button
              type="button"
              data-testid="satellite-analyze-field-btn"
              disabled={seriesLoading || !selectedField}
              onClick={() => {
                if (selectedField) {
                  void runFieldAnalysis(selectedField, Boolean(seriesResult));
                }
              }}
              className="inline-flex h-9 items-center gap-1.5 rounded-xl bg-emerald-700 px-3.5 text-xs font-semibold text-white transition hover:bg-emerald-800 disabled:opacity-50"
            >
              {seriesLoading ? (
                <Loader2 className="h-3.5 w-3.5 animate-spin" />
              ) : seriesResult ? (
                <RefreshCw className="h-3.5 w-3.5 text-amber-300" />
              ) : (
                <Satellite className="h-3.5 w-3.5 text-amber-300" />
              )}
              {seriesLoading
                ? 'Ölçülüyor...'
                : seriesResult
                  ? 'Yenile'
                  : 'Tarlayı Analiz Et'}
            </button>
          </div>
        </div>

        {!seriesResult && !seriesLoading && !seriesError && (
          <div className="rounded-xl border border-dashed border-stone-200 bg-stone-50 px-4 py-6 text-center text-xs text-stone-600">
            <strong>{selectedField?.customName}</strong> için{' '}
            <strong>{activeMeta.label}</strong> zaman serisini ve iki tarih
            kıyaslamasını görmek üzere <strong>Tarlayı Analiz Et</strong>{' '}
            butonuna dokunun.
          </div>
        )}

        {seriesError && (
          <p
            role="alert"
            className="rounded-xl border border-amber-200 bg-amber-50 px-3 py-2 text-xs font-semibold text-amber-900"
          >
            {seriesError}
          </p>
        )}

        {seriesResult && !seriesResult.latestStat && (
          <p className="rounded-xl border border-stone-200 bg-stone-50 px-3 py-3 text-xs text-stone-600">
            Son 6 ayda bu parsel için uygun bulutsuz Sentinel-2 geçişi bulunamadı.
          </p>
        )}

        {seriesResult?.latestStat && seriesResult.latestHealth && selectedField && (
          <div className="space-y-4">
            {/* Güncel Puan Özeti + Fenoloji Bağlamı + Harita Kısayolları */}
            <div className="flex flex-col gap-3 rounded-xl border border-stone-200 bg-stone-50/70 p-3.5 sm:flex-row sm:items-center sm:justify-between">
              <div className="min-w-0 flex-1">
                <div className="flex flex-wrap items-center gap-2">
                  <span
                    data-testid="satellite-field-latest-score"
                    className="text-2xl font-extrabold"
                    style={{ color: seriesResult.latestHealth.colorHex }}
                  >
                    {formatScore(seriesResult.latestStat.mean)}
                  </span>
                  <span
                    data-testid="satellite-field-health-badge"
                    className={`rounded-full border px-2.5 py-0.5 text-[11px] font-bold ${
                      detailAgronomy?.hasAgronomyContext
                        ? detailAgronomy.badgeClass
                        : seriesResult.latestHealth.badgeClass
                    }`}
                  >
                    {detailAgronomy?.hasAgronomyContext
                      ? detailAgronomy.contextualLabel
                      : seriesResult.latestHealth.label}
                  </span>
                  <span className="text-xs font-semibold text-stone-500">
                    • {formatDateTR(seriesResult.latestStat.date)}
                  </span>
                </div>

                {/* Fenoloji & Ürün Dönemi Bağlam Şeridi (GDD Sıcaklık Bazlı veya Takvim Yedeği) */}
                {detailAgronomy?.hasAgronomyContext && (
                  <div
                    data-testid="satellite-agronomy-context"
                    className="mt-1.5 flex flex-wrap items-center gap-1.5 text-[11px]"
                  >
                    <span className="inline-flex items-center gap-1 rounded-md border border-emerald-200 bg-emerald-50 px-2 py-0.5 font-bold text-emerald-950">
                      <Sprout className="h-3 w-3 text-emerald-700" />
                      {detailAgronomy.cropLabel} • {detailAgronomy.stageLabel}
                    </span>
                    {detailAgronomy.expectedRange && (
                      <span className="rounded-md border border-stone-200 bg-white px-2 py-0.5 font-semibold text-stone-700">
                        Beklenen {activeMeta.shortLabel}:{' '}
                        {formatScore(detailAgronomy.expectedRange[0])}–
                        {formatScore(detailAgronomy.expectedRange[1])}
                      </span>
                    )}
                    {detailAgronomy.phenologySource === 'gdd' && (
                      <span
                        data-testid="satellite-gdd-badge"
                        title={detailAgronomy.scientificReference}
                        className="inline-flex items-center gap-1 rounded-md border border-amber-200 bg-amber-50 px-2 py-0.5 font-semibold text-amber-950"
                      >
                        <Thermometer className="h-3 w-3 text-amber-700" />
                        GDD Sıcaklık Bazlı
                        {typeof detailAgronomy.gddProgressPercent === 'number'
                          ? ` • %${detailAgronomy.gddProgressPercent}`
                          : ''}
                      </span>
                    )}
                    {detailAgronomy.phenologySource === 'calendar_fallback' && (
                      <span className="rounded-md border border-stone-200 bg-stone-100 px-1.5 py-0.5 text-[10px] font-medium text-stone-600">
                        Takvim günü tahmini
                      </span>
                    )}
                  </div>
                )}

                <p className="mt-1.5 text-xs text-stone-700">
                  {detailAgronomy?.hasAgronomyContext
                    ? detailAgronomy.contextualSummary
                    : seriesResult.latestHealth.summary}
                </p>

                {detailAgronomy?.phenologySource === 'gdd' &&
                  detailAgronomy.scientificReference && (
                    <p
                      data-testid="satellite-gdd-reference"
                      className="mt-0.5 text-[10px] text-stone-400"
                    >
                      Fenoloji referansı: {detailAgronomy.scientificReference}
                    </p>
                  )}

                {detailAgronomy?.missingSeasonHint && (
                  <p
                    data-testid="satellite-missing-season-hint"
                    className="mt-1 text-[11px] text-stone-500"
                  >
                    💡 {detailAgronomy.missingSeasonHint}
                  </p>
                )}

                <div className="mt-1.5 flex flex-wrap items-center gap-2 text-[11px] text-stone-500">
                  <span>
                    Min {formatScore(seriesResult.latestStat.min)} • Maks{' '}
                    {formatScore(seriesResult.latestStat.max)} • Std{' '}
                    {formatScore(seriesResult.latestStat.std)} •{' '}
                    {seriesResult.latestStat.pixelCount} piksel (
                    {seriesResult.latestStat.bandResolutionMeters ??
                      (indexId === 'ndvi' ? 10 : 20)}
                    m)
                  </span>
                  {seriesResult.edgeGuardApplied ? (
                    <span className="inline-flex items-center gap-1 rounded-md bg-emerald-50 px-1.5 py-0.5 text-[10px] font-semibold text-emerald-800">
                      <ShieldCheck className="h-3 w-3" />
                      {indexId !== 'ndvi' &&
                      selectedField.calculatedAreaDekar <
                        SMALL_PARCEL_20M_AREA_DEKAR_THRESHOLD
                        ? '-4m 20m kenar koruması'
                        : '-8m kenar koruması aktif'}
                    </span>
                  ) : indexId !== 'ndvi' ? (
                    <span className="inline-flex items-center gap-1 rounded-md bg-stone-100 px-1.5 py-0.5 text-[10px] font-semibold text-stone-700">
                      Tam parsel (20m piksel koruması)
                    </span>
                  ) : null}
                </div>
              </div>

              {onShowOnMap && (
                <div className="flex flex-wrap items-center gap-1.5 sm:flex-col sm:items-stretch">
                  <button
                    type="button"
                    data-testid="satellite-open-map-btn"
                    onClick={() =>
                      onShowOnMap({
                        field: selectedField,
                        indexId,
                        sceneId: seriesResult.latestStat?.itemId,
                      })
                    }
                    className="inline-flex items-center justify-center gap-1.5 rounded-xl bg-emerald-700 px-3 py-1.5 text-xs font-semibold text-white hover:bg-emerald-800"
                  >
                    <Eye className="h-3.5 w-3.5 text-amber-300" />
                    Haritada Göster ({activeMeta.shortLabel})
                  </button>
                  <button
                    type="button"
                    data-testid="satellite-open-truecolor-btn"
                    onClick={() =>
                      onShowOnMap({
                        field: selectedField,
                        indexId: 'truecolor',
                        sceneId: seriesResult.latestStat?.itemId,
                      })
                    }
                    className="inline-flex items-center justify-center gap-1.5 rounded-xl border border-stone-300 bg-white px-3 py-1.5 text-xs font-semibold text-stone-700 hover:bg-stone-100"
                  >
                    <Satellite className="h-3.5 w-3.5 text-emerald-700" />
                    Gerçek Uydu (RGB) ile Doğrula
                  </button>
                </div>
              )}
            </div>

            {/* Parsel Üstü Bulut / Gölge Uyarısı (SCL) */}
            {seriesResult.latestStat.cloudWarning && (
              <div
                role="alert"
                data-testid="satellite-cloud-warning"
                className="flex items-start gap-2 rounded-xl border border-amber-300 bg-amber-50 px-3.5 py-2.5 text-xs font-semibold text-amber-950"
              >
                <Cloud className="mt-0.5 h-4 w-4 shrink-0 text-amber-600" />
                <span>{seriesResult.latestStat.cloudWarning}</span>
              </div>
            )}

            {/* Son Geçiş Bulutluysa En Güncel Temiz (Bulutsuz) Geçiş Referansı */}
            {seriesResult.latestStat.isCloudContaminated &&
              seriesResult.latestCleanStat &&
              seriesResult.latestCleanStat.itemId !==
                seriesResult.latestStat.itemId && (
                <div
                  data-testid="satellite-latest-clean-stat"
                  className="flex flex-col gap-2 rounded-xl border border-emerald-200 bg-emerald-50/70 px-3.5 py-2.5 text-xs text-emerald-950 sm:flex-row sm:items-center sm:justify-between"
                >
                  <div>
                    <p className="font-extrabold">
                      Son Temiz (Bulutsuz) Geçiş:{' '}
                      {formatScore(seriesResult.latestCleanStat.mean)}{' '}
                      <span className="font-semibold text-emerald-800">
                        • {formatDateTR(seriesResult.latestCleanStat.date)}
                      </span>
                    </p>
                    <p className="mt-0.5 text-[11px] text-emerald-900/90">
                      Bulutlu son geçiş kıyaslama ve ani düşüş alarmlarından
                      otomatik hariç tutuldu; yukarıdaki dönem yorumu bu temiz
                      geçişe göre yapıldı.
                    </p>
                  </div>
                  {onShowOnMap && (
                    <button
                      type="button"
                      onClick={() =>
                        onShowOnMap({
                          field: selectedField,
                          indexId,
                          sceneId: seriesResult.latestCleanStat?.itemId,
                        })
                      }
                      className="inline-flex shrink-0 items-center justify-center gap-1 rounded-lg border border-emerald-300 bg-white px-2.5 py-1.5 text-[11px] font-bold text-emerald-900 hover:bg-emerald-100"
                    >
                      <Eye className="h-3.5 w-3.5 text-emerald-700" />
                      Temiz Geçişi Haritada Gör
                    </button>
                  )}
                </div>
              )}

            {/* Seyrek Bitki Örtüsünde NDMI Toprak Nemi Yanılgısı Uyarısı */}
            {detailAgronomy?.ndmiSoilMoistureCaveat && (
              <div
                data-testid="satellite-ndmi-soil-caveat"
                className="flex items-start gap-2 rounded-xl border border-sky-300 bg-sky-50 px-3.5 py-2.5 text-xs font-medium text-sky-950"
              >
                <Droplets className="mt-0.5 h-4 w-4 shrink-0 text-sky-700" />
                <span>{detailAgronomy.ndmiSoilMoistureCaveat}</span>
              </div>
            )}

            {/* Küçük Parsel / 20m Bant Düşük Piksel Güvenilirlik Notu */}
            {detailPrimaryStat?.lowPixelWarning && (
              <div
                data-testid="satellite-low-pixel-warning"
                className="flex items-start gap-2 rounded-xl border border-stone-300 bg-stone-50 px-3.5 py-2.5 text-xs text-stone-800"
              >
                <Info className="mt-0.5 h-4 w-4 shrink-0 text-stone-600" />
                <span>{detailPrimaryStat.lowPixelWarning}</span>
              </div>
            )}

            {/* Parsel İçi Homojenlik Uyarısı */}
            {seriesResult.latestHealth.uniformityWarning && (
              <div className="flex items-start gap-2 rounded-xl border border-amber-200 bg-amber-50/70 px-3.5 py-2.5 text-xs text-amber-950">
                <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-amber-600" />
                <span>{seriesResult.latestHealth.uniformityWarning}</span>
              </div>
            )}

            {/* İşlemlerle Birleşik Gelişim Grafiği */}
            {seriesResult.statsSeries.length >= 2 && (
              <div className="rounded-xl border border-stone-200 bg-white p-3.5">
                <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <p className="text-xs font-bold text-stone-800">
                      Son {visibleChartSeries.length} Uydu Geçişi &amp; İşlem
                      Trendi ({activeMeta.shortLabel})
                    </p>
                    <span className="text-[10px] text-stone-500">
                      Sarı boş nokta = parsel üstü bulut/gölge uyarısı
                    </span>
                  </div>

                  {cloudyCountInSeries > 0 && (
                    <button
                      type="button"
                      data-testid="satellite-hide-cloudy-toggle"
                      aria-pressed={hideCloudyInChart}
                      onClick={() => setHideCloudyInChart((prev) => !prev)}
                      className={[
                        'inline-flex items-center gap-1 rounded-lg border px-2.5 py-1 text-[11px] font-semibold transition',
                        hideCloudyInChart
                          ? 'border-emerald-600 bg-emerald-50 text-emerald-900'
                          : 'border-stone-200 bg-stone-50 text-stone-700 hover:bg-stone-100',
                      ].join(' ')}
                    >
                      <EyeOff className="h-3 w-3" />
                      {hideCloudyInChart
                        ? `Bulutlu geçişler gizli (${cloudyCountInSeries})`
                        : `Bulutlu geçişleri gizle (${cloudyCountInSeries})`}
                    </button>
                  )}
                </div>

                {visibleChartSeries.length >= 2 ? (
                  <SatelliteCombinedChartSvg
                    series={visibleChartSeries}
                    indexId={indexId}
                    activityMarkers={activityMarkers}
                  />
                ) : (
                  <p className="rounded-lg border border-dashed border-stone-200 bg-stone-50 px-3 py-4 text-center text-xs text-stone-600">
                    Temiz trend eğrisi için en az 2 bulutsuz geçiş gereklidir.
                    Tüm geçişleri görmek için &ldquo;Bulutlu geçişler
                    gizli&rdquo; filtresini kapatabilirsiniz.
                  </p>
                )}
              </div>
            )}

            {/* İki Tarih Karşılaştırma Paneli (Önce A / Sonra B) */}
            {seriesResult.statsSeries.length >= 2 && comparison && (
              <div
                data-testid="satellite-date-compare"
                className="space-y-3 rounded-xl border border-stone-200 bg-stone-50/60 p-3.5"
              >
                <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
                  <div>
                    <h4 className="text-xs font-extrabold uppercase tracking-wide text-stone-800">
                      İki Tarih Karşılaştırma (Önce / Sonra Farkı)
                    </h4>
                    <p className="text-[11px] text-stone-500">
                      Varsayılan olarak en güncel iki bulutsuz geçiş seçilir;
                      gübreleme, sulama veya ilaçlama etkisini kıyaslayın
                    </p>
                  </div>

                  <div className="flex flex-wrap items-center gap-1.5">
                    <select
                      aria-label="Baz uydu tarihi"
                      value={comparison.before.itemId}
                      onChange={(e) => setCompareBeforeId(e.target.value)}
                      className="h-8 rounded-lg border border-stone-300 bg-white px-2 text-xs font-semibold text-stone-800"
                    >
                      {seriesResult.statsSeries.map((st) => (
                        <option key={st.itemId} value={st.itemId}>
                          Önce: {formatDateTR(st.date)} ({formatScore(st.mean)})
                          {st.isCloudContaminated
                            ? ` ☁ %${st.parcelCloudPercent ?? 0} bulut`
                            : ''}
                        </option>
                      ))}
                    </select>

                    <button
                      type="button"
                      aria-label="Karşılaştırma tarihlerini yer değiştir"
                      title="Tarihleri yer değiştir"
                      onClick={() => {
                        setCompareBeforeId(comparison.after.itemId);
                        setCompareAfterId(comparison.before.itemId);
                      }}
                      className="rounded-lg border border-stone-300 bg-white p-1.5 text-stone-600 hover:bg-stone-100"
                    >
                      <ArrowLeftRight className="h-3.5 w-3.5" />
                    </button>

                    <select
                      aria-label="Hedef uydu tarihi"
                      value={comparison.after.itemId}
                      onChange={(e) => setCompareAfterId(e.target.value)}
                      className="h-8 rounded-lg border border-stone-300 bg-white px-2 text-xs font-semibold text-stone-800"
                    >
                      {seriesResult.statsSeries.map((st) => (
                        <option key={st.itemId} value={st.itemId}>
                          Sonra: {formatDateTR(st.date)} ({formatScore(st.mean)})
                          {st.isCloudContaminated
                            ? ` ☁ %${st.parcelCloudPercent ?? 0} bulut`
                            : ''}
                        </option>
                      ))}
                    </select>
                  </div>
                </div>

                {/* Kıyaslama Sonuç Bandı */}
                <div
                  data-testid="satellite-compare-verdict"
                  className={[
                    'rounded-xl border px-3 py-2.5 text-xs',
                    comparison.cloudCaveat
                      ? 'border-amber-300 bg-amber-50 text-amber-950'
                      : comparisonAgronomy?.suppressDropAlertReason
                        ? 'border-stone-300 bg-stone-100 text-stone-800'
                        : comparison.isDropAlert
                          ? 'border-red-300 bg-red-50 text-red-950'
                          : comparison.trend === 'improved'
                            ? 'border-emerald-200 bg-emerald-50 text-emerald-950'
                            : comparison.trend === 'declined'
                              ? 'border-amber-200 bg-amber-50 text-amber-950'
                              : 'border-stone-200 bg-white text-stone-800',
                  ].join(' ')}
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="font-extrabold">
                      {formatDateTR(comparison.before.date)} →{' '}
                      {formatDateTR(comparison.after.date)} (
                      {comparison.daysBetween} gün)
                    </span>
                    <span className="font-extrabold">
                      {formatSignedDelta(comparison.meanDelta)}
                      {comparison.meanChangePercent !== null
                        ? ` (${comparison.meanChangePercent > 0 ? '+' : ''}%${comparison.meanChangePercent.toLocaleString('tr-TR')})`
                        : ''}
                    </span>
                  </div>
                  <p className="mt-1 text-[11px] leading-snug">
                    {comparisonAgronomy?.suppressDropAlertReason ??
                      comparison.summary}
                  </p>
                </div>

                {/* 4 Metrik Fark Kartı */}
                <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
                  {[
                    {
                      label: 'Ortalama',
                      a: comparison.before.mean,
                      b: comparison.after.mean,
                      delta: comparison.meanDelta,
                    },
                    {
                      label: 'En Zayıf (Min)',
                      a: comparison.before.min,
                      b: comparison.after.min,
                      delta: comparison.minDelta,
                    },
                    {
                      label: 'En Gür (Maks)',
                      a: comparison.before.max,
                      b: comparison.after.max,
                      delta: comparison.maxDelta,
                    },
                    {
                      label: 'Dağılım (Std)',
                      a: comparison.before.std,
                      b: comparison.after.std,
                      delta: comparison.stdDelta,
                    },
                  ].map((m) => (
                    <div
                      key={m.label}
                      className="rounded-lg border border-stone-200 bg-white p-2.5 text-[11px]"
                    >
                      <span className="block text-[10px] font-bold uppercase text-stone-500">
                        {m.label}
                      </span>
                      <p className="mt-0.5 font-bold text-stone-900">
                        {formatScore(m.a)} → {formatScore(m.b)}
                      </p>
                      <span
                        className={[
                          'text-[10px] font-extrabold',
                          m.label === 'Dağılım (Std)'
                            ? 'text-stone-500'
                            : m.delta > 0.01
                              ? 'text-emerald-700'
                              : m.delta < -0.01
                                ? 'text-red-700'
                                : 'text-stone-500',
                        ].join(' ')}
                      >
                        Fark: {formatSignedDelta(m.delta)}
                      </span>
                    </div>
                  ))}
                </div>

                {onShowOnMap && (
                  <div className="flex justify-end">
                    <button
                      type="button"
                      data-testid="satellite-compare-on-map-btn"
                      onClick={() =>
                        onShowOnMap({
                          field: selectedField,
                          indexId,
                          sceneId: comparison.after.itemId,
                          compareSceneId: comparison.before.itemId,
                        })
                      }
                      className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-700 px-3.5 py-2 text-xs font-semibold text-white hover:bg-emerald-800"
                    >
                      <Eye className="h-3.5 w-3.5 text-amber-300" />
                      Bu İki Tarihi Haritada Gör
                    </button>
                  </div>
                )}
              </div>
            )}
          </div>
        )}
      </section>
    </div>
  );
}
