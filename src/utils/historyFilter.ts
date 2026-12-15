import { ACTIVITY_TYPE_META } from '../constants/fertilizers';
import type {
  ActivityType,
  CropSeason,
  Field,
  FieldActivity,
  SoilAnalysis,
} from '../types';

export type TimelineEntryType = ActivityType | 'soil_analysis';
export type DatePresetId = 'all' | 'last30' | 'thisYear' | 'lastSeason' | 'last3Years';

export interface HistoryFilterCriteria {
  startDate: string; // YYYY-MM-DD veya ''
  endDate: string; // YYYY-MM-DD veya ''
  fieldIds: string[]; // boş = tüm tarlalar
  types: TimelineEntryType[]; // boş = tüm işlem türleri
  cropName: string; // '' = tüm ürünler
  searchQuery: string;
}

export const DEFAULT_HISTORY_FILTER: HistoryFilterCriteria = {
  startDate: '',
  endDate: '',
  fieldIds: [],
  types: [],
  cropName: '',
  searchQuery: '',
};

export interface UnifiedTimelineEntry {
  id: string;
  entryType: TimelineEntryType;
  date: string; // YYYY-MM-DD
  fieldId: string;
  fieldName: string;
  fieldAreaDekar: number;
  cropName?: string;
  seasonLabel?: string;
  title: string;
  summary: string;
  cost?: number;
  notes?: string;
  rawActivity?: FieldActivity;
  rawSoilAnalysis?: SoilAnalysis;
}

function toIsoDate(d: Date): string {
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

export function getDateRangeForPreset(
  preset: DatePresetId,
  referenceDate: Date = new Date(),
): { startDate: string; endDate: string } {
  const today = new Date(
    referenceDate.getFullYear(),
    referenceDate.getMonth(),
    referenceDate.getDate(),
  );
  const year = today.getFullYear();

  switch (preset) {
    case 'last30': {
      const start = new Date(today.getTime());
      start.setDate(start.getDate() - 30);
      return { startDate: toIsoDate(start), endDate: toIsoDate(today) };
    }
    case 'thisYear':
      return { startDate: `${year}-01-01`, endDate: `${year}-12-31` };
    case 'lastSeason':
      return { startDate: `${year - 1}-01-01`, endDate: `${year - 1}-12-31` };
    case 'last3Years': {
      const start = new Date(year - 3, today.getMonth(), today.getDate());
      return { startDate: toIsoDate(start), endDate: toIsoDate(today) };
    }
    case 'all':
    default:
      return { startDate: '', endDate: '' };
  }
}

/**
 * Tarımsal işlemler ile toprak analizlerini tek bir kronolojik zaman çizelgesinde birleştirir.
 */
export function buildUnifiedTimeline(
  fields: Field[],
  seasons: CropSeason[],
  activities: FieldActivity[],
  soilAnalyses: SoilAnalysis[],
): UnifiedTimelineEntry[] {
  const fieldById = new Map(fields.map((f) => [f.id, f]));
  const seasonById = new Map(seasons.map((s) => [s.id, s]));

  const entries: UnifiedTimelineEntry[] = [];

  for (const act of activities) {
    const field = fieldById.get(act.fieldId);
    const season = act.seasonId ? seasonById.get(act.seasonId) : undefined;
    const cropName = season?.cropName ?? field?.currentCrop;

    let title = ACTIVITY_TYPE_META[act.activityType].label;
    let summary = act.notes ?? '';

    if (act.fertilizerDetails) {
      title = `Gübreleme — ${act.fertilizerDetails.fertilizerType}`;
      summary = `${act.fertilizerDetails.totalAmount.toLocaleString('tr-TR')} ${act.fertilizerDetails.unit} (${act.fertilizerDetails.amountPerDekar.toLocaleString('tr-TR')} ${act.fertilizerDetails.unit}/da)${
        act.fertilizerDetails.applicationStage
          ? ` • ${act.fertilizerDetails.applicationStage}`
          : ''
      }`;
    } else if (act.pesticideDetails) {
      title = `İlaçlama — ${act.pesticideDetails.productName}`;
      summary = [
        act.pesticideDetails.category,
        act.pesticideDetails.targetPest
          ? `Hedef: ${act.pesticideDetails.targetPest}`
          : null,
        act.pesticideDetails.dosagePerDekar
          ? `Doz: ${act.pesticideDetails.dosagePerDekar}`
          : null,
        act.pesticideDetails.phiDays ? `PHI: ${act.pesticideDetails.phiDays} gün` : null,
      ]
        .filter(Boolean)
        .join(' • ');
    } else if (act.harvestDetails) {
      title = `Hasat & Verim${cropName ? ` — ${cropName}` : ''}`;
      summary = `Toplam: ${act.harvestDetails.totalYieldKg.toLocaleString('tr-TR')} kg • Dekara: ${act.harvestDetails.yieldPerDekarKg.toLocaleString('tr-TR')} kg/da${
        act.harvestDetails.moistureOrQuality
          ? ` • ${act.harvestDetails.moistureOrQuality}`
          : ''
      }`;
    } else if (act.activityType === 'planting') {
      title = `Ekim${cropName ? ` — ${cropName}` : ''}`;
    }

    entries.push({
      id: act.id,
      entryType: act.activityType,
      date: act.date.slice(0, 10),
      fieldId: act.fieldId,
      fieldName: field?.customName ?? 'Silinmiş Tarla',
      fieldAreaDekar: field?.calculatedAreaDekar ?? 0,
      cropName,
      seasonLabel: season?.seasonLabel,
      title,
      summary,
      cost: act.cost,
      notes: act.notes,
      rawActivity: act,
    });
  }

  for (const soil of soilAnalyses) {
    const field = fieldById.get(soil.fieldId);
    const parts: string[] = [];
    if (soil.ph !== undefined) parts.push(`pH: ${soil.ph}`);
    if (soil.organicMatterPercent !== undefined) {
      parts.push(`Org. Madde: %${soil.organicMatterPercent}`);
    }
    if (soil.phosphorus !== undefined) parts.push(`P: ${soil.phosphorus} kg/da`);
    if (soil.potassium !== undefined) parts.push(`K: ${soil.potassium} kg/da`);
    if (soil.limePercent !== undefined) parts.push(`Kireç: %${soil.limePercent}`);
    if (soil.salinityEc !== undefined) parts.push(`EC: ${soil.salinityEc} mS/cm`);

    entries.push({
      id: soil.id,
      entryType: 'soil_analysis',
      date: soil.analysisDate.slice(0, 10),
      fieldId: soil.fieldId,
      fieldName: field?.customName ?? 'Silinmiş Tarla',
      fieldAreaDekar: field?.calculatedAreaDekar ?? 0,
      cropName: field?.currentCrop,
      title: `Toprak Analizi${soil.labName ? ` — ${soil.labName}` : ''}`,
      summary: parts.join(' • ') || soil.texture || 'Toprak analizi kaydı',
      notes: soil.recommendations,
      rawSoilAnalysis: soil,
    });
  }

  return entries.sort((a, b) => b.date.localeCompare(a.date));
}

/**
 * Tarih aralığı, tek/çoklu tarla, işlem türü, ürün ve arama kelimesine göre
 * birleşik geçmiş listesini filtreler.
 */
export function filterTimelineEntries(
  entries: UnifiedTimelineEntry[],
  criteria: HistoryFilterCriteria,
): UnifiedTimelineEntry[] {
  const q = criteria.searchQuery.trim().toLocaleLowerCase('tr-TR');
  const cropNeedle = criteria.cropName.trim().toLocaleLowerCase('tr-TR');

  return entries.filter((entry) => {
    if (criteria.startDate && entry.date < criteria.startDate) {
      return false;
    }
    if (criteria.endDate && entry.date > criteria.endDate) {
      return false;
    }
    if (
      criteria.fieldIds.length > 0 &&
      !criteria.fieldIds.includes(entry.fieldId)
    ) {
      return false;
    }
    if (
      criteria.types.length > 0 &&
      !criteria.types.includes(entry.entryType)
    ) {
      return false;
    }
    if (cropNeedle) {
      const entryCrop = (entry.cropName ?? '').toLocaleLowerCase('tr-TR');
      if (entryCrop !== cropNeedle) {
        return false;
      }
    }
    if (q) {
      const haystack = [
        entry.fieldName,
        entry.title,
        entry.summary,
        entry.cropName,
        entry.seasonLabel,
        entry.notes,
      ]
        .filter(Boolean)
        .join(' ')
        .toLocaleLowerCase('tr-TR');
      if (!haystack.includes(q)) {
        return false;
      }
    }
    return true;
  });
}

export interface FertilizerSummaryRow {
  fertilizerType: string;
  unit: string;
  totalAmount: number;
  applicationCount: number;
}

export interface YieldComparisonRow {
  fieldId: string;
  fieldName: string;
  cropName: string;
  harvestDate: string;
  totalYieldKg: number;
  yieldPerDekarKg: number;
  areaDekar: number;
}

export interface CropRotationSummary {
  fieldId: string;
  fieldName: string;
  areaDekar: number;
  steps: {
    seasonLabel: string;
    cropName: string;
    plantingDate: string;
    status: 'active' | 'harvested';
    yieldPerDekarKg?: number;
  }[];
}

export interface ReportAnalyticsSummary {
  totalRecords: number;
  totalCostTry: number;
  totalHarvestKg: number;
  averageYieldPerDekarKg: number;
  fertilizerSummary: FertilizerSummaryRow[];
  yieldComparisons: YieldComparisonRow[];
  rotations: CropRotationSummary[];
}

export function computeReportAnalytics(
  filteredEntries: UnifiedTimelineEntry[],
  fields: Field[],
  seasons: CropSeason[],
  criteria: HistoryFilterCriteria,
): ReportAnalyticsSummary {
  const fertMap = new Map<string, FertilizerSummaryRow>();
  const yieldComparisons: YieldComparisonRow[] = [];
  let totalCostTry = 0;
  let totalHarvestKg = 0;

  for (const entry of filteredEntries) {
    if (entry.cost && entry.cost > 0) {
      totalCostTry += entry.cost;
    }

    const fert = entry.rawActivity?.fertilizerDetails;
    if (fert) {
      const mapKey = `${fert.fertilizerType}__${fert.unit}`;
      const existing = fertMap.get(mapKey);
      if (existing) {
        existing.totalAmount =
          Math.round((existing.totalAmount + fert.totalAmount) * 100) / 100;
        existing.applicationCount += 1;
      } else {
        fertMap.set(mapKey, {
          fertilizerType: fert.fertilizerType,
          unit: fert.unit,
          totalAmount: Math.round(fert.totalAmount * 100) / 100,
          applicationCount: 1,
        });
      }
    }

    const harvest = entry.rawActivity?.harvestDetails;
    if (harvest) {
      totalHarvestKg += harvest.totalYieldKg;
      yieldComparisons.push({
        fieldId: entry.fieldId,
        fieldName: entry.fieldName,
        cropName: entry.cropName || 'Ürün',
        harvestDate: entry.date,
        totalYieldKg: harvest.totalYieldKg,
        yieldPerDekarKg: harvest.yieldPerDekarKg,
        areaDekar: entry.fieldAreaDekar,
      });
    }
  }

  yieldComparisons.sort((a, b) => b.yieldPerDekarKg - a.yieldPerDekarKg);

  const avgYield =
    yieldComparisons.length > 0
      ? Math.round(
          (yieldComparisons.reduce((s, y) => s + y.yieldPerDekarKg, 0) /
            yieldComparisons.length) *
            100,
        ) / 100
      : 0;

  // Ürün rotasyonu (münavebe) özeti
  const targetFields =
    criteria.fieldIds.length > 0
      ? fields.filter((f) => criteria.fieldIds.includes(f.id))
      : fields.filter((f) => f.ownershipType !== 'neighbor');

  const rotations: CropRotationSummary[] = targetFields
    .map((f) => {
      const fieldSeasons = seasons
        .filter((s) => s.fieldId === f.id)
        .sort((a, b) => a.plantingDate.localeCompare(b.plantingDate));
      return {
        fieldId: f.id,
        fieldName: f.customName,
        areaDekar: f.calculatedAreaDekar,
        steps: fieldSeasons.map((s) => ({
          seasonLabel: s.seasonLabel,
          cropName: s.cropName,
          plantingDate: s.plantingDate,
          status: s.status,
          yieldPerDekarKg: s.yieldPerDekarKg,
        })),
      };
    })
    .filter((r) => r.steps.length > 0);

  return {
    totalRecords: filteredEntries.length,
    totalCostTry: Math.round(totalCostTry * 100) / 100,
    totalHarvestKg: Math.round(totalHarvestKg * 100) / 100,
    averageYieldPerDekarKg: avgYield,
    fertilizerSummary: Array.from(fertMap.values()).sort(
      (a, b) => b.totalAmount - a.totalAmount,
    ),
    yieldComparisons,
    rotations,
  };
}
