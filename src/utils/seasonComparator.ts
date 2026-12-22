import type {
  CropSeason,
  Field,
  FieldActivity,
  FinancialRecord,
} from '../types';
import { calculateNpkBudget, type NpkBudgetSummary } from './npkCalculator';

export interface SeasonMetrics {
  season: CropSeason;
  fieldAreaDekar: number;
  totalYieldKg: number | null;
  yieldPerDekarKg: number | null;
  npk: NpkBudgetSummary;
  activityCount: number;
  totalCostTry: number;
  costPerDekarTry: number;
  totalRevenueTry: number;
  netProfitTry: number;
  netProfitPerDekarTry: number;
  breakevenCostPerKgTry: number | null;
}

export interface MetricDelta {
  delta: number | null;
  deltaPercent: number | null;
}

export interface SeasonComparisonResult {
  field: Field;
  seasonA: SeasonMetrics;
  seasonB: SeasonMetrics;
  deltas: {
    yieldPerDekar: MetricDelta;
    nitrogenPerDekar: MetricDelta;
    phosphorusPerDekar: MetricDelta;
    potassiumPerDekar: MetricDelta;
    totalCost: MetricDelta;
    costPerDekar: MetricDelta;
    totalRevenue: MetricDelta;
    netProfit: MetricDelta;
    netProfitPerDekar: MetricDelta;
  };
}

function round2(val: number): number {
  return Math.round(val * 100) / 100;
}

function addDaysIso(isoDate: string, deltaDays: number): string {
  const [y, m, d] = isoDate.slice(0, 10).split('-').map(Number);
  if (!y || !m || !d) return isoDate.slice(0, 10);
  const dt = new Date(Date.UTC(y, m - 1, d + deltaDays));
  const yy = dt.getUTCFullYear();
  const mm = String(dt.getUTCMonth() + 1).padStart(2, '0');
  const dd = String(dt.getUTCDate()).padStart(2, '0');
  return `${yy}-${mm}-${dd}`;
}

/**
 * Bir sezonun etkin bitiş tarihini döndürür:
 * - Hasat tarihi varsa doğrudan harvestDate,
 * - Hasat tarihi yoksa ama aynı tarlada daha sonra başlayan bir sezon varsa
 *   sonraki sezonun ekim tarihinden 1 gün öncesi (böylece eski sezon asla açık kalıp
 *   sonraki sezonun yağış veya gelirini içine almaz).
 */
export function getEffectiveSeasonEndDate(
  season: CropSeason,
  allFieldSeasons: CropSeason[],
): string | undefined {
  if (season.harvestDate) {
    return season.harvestDate.slice(0, 10);
  }
  const start = season.plantingDate.slice(0, 10);
  const nextStarts = allFieldSeasons
    .filter((s) => s.id !== season.id && s.fieldId === season.fieldId)
    .map((s) => s.plantingDate.slice(0, 10))
    .filter((d) => d > start)
    .sort((a, b) => a.localeCompare(b));

  if (nextStarts.length > 0) {
    const dayBeforeNext = addDaysIso(nextStarts[0], -1);
    return dayBeforeNext >= start ? dayBeforeNext : start;
  }
  return undefined;
}

/**
 * seasonId boş olan eski kayıtları, tarihine göre en uygun TEK bir sezona eşler
 * (çifte sezon atamasını tamamen önler).
 */
export function resolveSeasonIdForUnlinkedDate(
  dateStr: string,
  allFieldSeasons: CropSeason[],
): string | null {
  const d = dateStr.slice(0, 10);
  const sortedDesc = [...allFieldSeasons].sort((a, b) =>
    b.plantingDate.localeCompare(a.plantingDate),
  );

  // Önce [plantingDate, effectiveEndDate] içine tam düşen en güncel sezonu bul
  for (const s of sortedDesc) {
    const start = s.plantingDate.slice(0, 10);
    const end = getEffectiveSeasonEndDate(s, allFieldSeasons);
    if (d >= start && (!end || d <= end)) {
      return s.id;
    }
  }

  // Hasat sonrası eklenen (ör. devlet desteği) tarih hiçbir açık aralığa düşmüyorsa
  // tarihten önce başlamış en son sezona bağla (yalnızca tek sezon)
  for (const s of sortedDesc) {
    if (d >= s.plantingDate.slice(0, 10)) {
      return s.id;
    }
  }

  return null;
}

export function computeMetricDelta(
  baseVal: number | null,
  targetVal: number | null,
): MetricDelta {
  if (baseVal === null || targetVal === null) {
    return { delta: null, deltaPercent: null };
  }
  const delta = round2(targetVal - baseVal);
  const deltaPercent =
    baseVal !== 0 ? Math.round(((targetVal - baseVal) / Math.abs(baseVal)) * 1000) / 10 : null;
  return { delta, deltaPercent };
}

/**
 * Tek bir tarlanın tek bir ekim sezonu için verim, saf NPK, maliyet, gelir
 * ve net kâr metriklerini çifte sayım yapmadan hesaplar.
 */
export function computeSeasonMetrics(
  field: Field,
  season: CropSeason,
  activities: FieldActivity[],
  financialRecords: FinancialRecord[] = [],
  allFieldSeasons: CropSeason[] = [season],
): SeasonMetrics {
  const area = field.calculatedAreaDekar > 0 ? field.calculatedAreaDekar : 0;
  const knownSeasons = allFieldSeasons.some((s) => s.id === season.id)
    ? allFieldSeasons
    : [...allFieldSeasons, season];

  const seasonActivities = activities.filter((a) => {
    if (a.fieldId !== field.id) return false;
    if (a.seasonId) return a.seasonId === season.id;
    return resolveSeasonIdForUnlinkedDate(a.date, knownSeasons) === season.id;
  });

  const seasonFinance = financialRecords.filter((r) => {
    if (r.fieldId !== field.id) return false;
    if (r.seasonId) return r.seasonId === season.id;
    return resolveSeasonIdForUnlinkedDate(r.date, knownSeasons) === season.id;
  });

  const npk = calculateNpkBudget(seasonActivities, area);

  // Çifte sayımı önle: finans kaydı olan aktiviteleri belirle
  const linkedExpenseActivityIds = new Set(
    seasonFinance
      .filter((r) => r.recordType === 'expense' && r.activityId)
      .map((r) => r.activityId as string),
  );
  const linkedIncomeActivityIds = new Set(
    seasonFinance
      .filter((r) => r.recordType === 'income' && r.activityId)
      .map((r) => r.activityId as string),
  );

  let totalCost = seasonFinance
    .filter((r) => r.recordType === 'expense')
    .reduce((sum, r) => sum + Math.max(0, r.amountTry), 0);

  for (const act of seasonActivities) {
    if (act.cost && act.cost > 0 && !linkedExpenseActivityIds.has(act.id)) {
      totalCost += act.cost;
    }
  }

  let totalRevenue = seasonFinance
    .filter((r) => r.recordType === 'income')
    .reduce((sum, r) => sum + Math.max(0, r.amountTry), 0);

  const harvestActivities = seasonActivities.filter(
    (a) => a.activityType === 'harvest' && a.harvestDetails,
  );

  for (const act of harvestActivities) {
    const rev = act.harvestDetails?.totalRevenueTry;
    if (rev && rev > 0 && !linkedIncomeActivityIds.has(act.id)) {
      totalRevenue += rev;
    }
  }

  // Hasat aktivitesinden veya finans kaydından gelir gelmediyse sezon özetindeki geliri kullan
  if (totalRevenue === 0 && season.totalRevenueTry && season.totalRevenueTry > 0) {
    totalRevenue = season.totalRevenueTry;
  }

  const harvestYieldSum = harvestActivities.reduce(
    (sum, a) => sum + (a.harvestDetails?.totalYieldKg ?? 0),
    0,
  );
  const totalYieldKg =
    season.totalYieldKg !== undefined && season.totalYieldKg > 0
      ? round2(season.totalYieldKg)
      : harvestYieldSum > 0
        ? round2(harvestYieldSum)
        : null;

  const yieldPerDekarKg =
    season.yieldPerDekarKg !== undefined && season.yieldPerDekarKg > 0
      ? round2(season.yieldPerDekarKg)
      : totalYieldKg !== null && area > 0
        ? round2(totalYieldKg / area)
        : null;

  const roundedCost = round2(totalCost);
  const roundedRevenue = round2(totalRevenue);
  const netProfit = round2(roundedRevenue - roundedCost);

  return {
    season,
    fieldAreaDekar: area,
    totalYieldKg,
    yieldPerDekarKg,
    npk,
    activityCount: seasonActivities.length,
    totalCostTry: roundedCost,
    costPerDekarTry: area > 0 ? round2(roundedCost / area) : 0,
    totalRevenueTry: roundedRevenue,
    netProfitTry: netProfit,
    netProfitPerDekarTry: area > 0 ? round2(netProfit / area) : 0,
    breakevenCostPerKgTry:
      totalYieldKg && totalYieldKg > 0 && roundedCost > 0
        ? round2(roundedCost / totalYieldKg)
        : null,
  };
}

/**
 * Aynı tarlanın 2 farklı sezonunu yan yana kıyaslar (Sezon B - Sezon A farklarıyla).
 */
export function compareTwoSeasons(
  field: Field,
  seasonA: CropSeason,
  seasonB: CropSeason,
  activities: FieldActivity[],
  financialRecords: FinancialRecord[] = [],
  allFieldSeasons?: CropSeason[],
): SeasonComparisonResult {
  const seasonScope =
    allFieldSeasons && allFieldSeasons.length > 0
      ? allFieldSeasons
      : [seasonA, seasonB];
  const metricsA = computeSeasonMetrics(
    field,
    seasonA,
    activities,
    financialRecords,
    seasonScope,
  );
  const metricsB = computeSeasonMetrics(
    field,
    seasonB,
    activities,
    financialRecords,
    seasonScope,
  );

  return {
    field,
    seasonA: metricsA,
    seasonB: metricsB,
    deltas: {
      yieldPerDekar: computeMetricDelta(
        metricsA.yieldPerDekarKg,
        metricsB.yieldPerDekarKg,
      ),
      nitrogenPerDekar: computeMetricDelta(
        metricsA.npk.nitrogenPerDekarKg,
        metricsB.npk.nitrogenPerDekarKg,
      ),
      phosphorusPerDekar: computeMetricDelta(
        metricsA.npk.phosphorusPerDekarKg,
        metricsB.npk.phosphorusPerDekarKg,
      ),
      potassiumPerDekar: computeMetricDelta(
        metricsA.npk.potassiumPerDekarKg,
        metricsB.npk.potassiumPerDekarKg,
      ),
      totalCost: computeMetricDelta(metricsA.totalCostTry, metricsB.totalCostTry),
      costPerDekar: computeMetricDelta(
        metricsA.costPerDekarTry,
        metricsB.costPerDekarTry,
      ),
      totalRevenue: computeMetricDelta(
        metricsA.totalRevenueTry,
        metricsB.totalRevenueTry,
      ),
      netProfit: computeMetricDelta(metricsA.netProfitTry, metricsB.netProfitTry),
      netProfitPerDekar: computeMetricDelta(
        metricsA.netProfitPerDekarTry,
        metricsB.netProfitPerDekarTry,
      ),
    },
  };
}
