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

function isDateWithinSeason(dateStr: string, season: CropSeason): boolean {
  const d = dateStr.slice(0, 10);
  const start = season.plantingDate.slice(0, 10);
  if (d < start) return false;
  if (season.harvestDate) {
    const end = season.harvestDate.slice(0, 10);
    if (d > end) return false;
  }
  return true;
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
): SeasonMetrics {
  const area = field.calculatedAreaDekar > 0 ? field.calculatedAreaDekar : 0;

  const seasonActivities = activities.filter((a) => {
    if (a.fieldId !== field.id) return false;
    if (a.seasonId) return a.seasonId === season.id;
    return isDateWithinSeason(a.date, season);
  });

  const seasonFinance = financialRecords.filter((r) => {
    if (r.fieldId !== field.id) return false;
    if (r.seasonId) return r.seasonId === season.id;
    return isDateWithinSeason(r.date, season);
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
): SeasonComparisonResult {
  const metricsA = computeSeasonMetrics(field, seasonA, activities, financialRecords);
  const metricsB = computeSeasonMetrics(field, seasonB, activities, financialRecords);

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
