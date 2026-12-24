import { ACTIVITY_TYPE_META } from '../constants/fertilizers';
import type {
  ActivityType,
  CropSeason,
  Field,
  FieldActivity,
  SoilAnalysis,
} from '../types';
import { resolveSeasonIdForUnlinkedDate } from './seasonComparator';

export type TimelineEntryType = ActivityType | 'soil_analysis';
export type DatePresetId = 'all' | 'last30' | 'thisYear' | 'lastSeason' | 'last3Years';

export interface HistoryFilterCriteria {
  startDate: string; // YYYY-MM-DD veya ''
  endDate: string; // YYYY-MM-DD veya ''
  fieldIds: string[]; // boş = tüm tarlalar
  types: TimelineEntryType[]; // boş = tüm işlem türleri
  cropName: string; // '' = tüm ürünler
  seasonLabel: string; // '' = tüm sezonlar
  searchQuery: string;
}

export const DEFAULT_HISTORY_FILTER: HistoryFilterCriteria = {
  startDate: '',
  endDate: '',
  fieldIds: [],
  types: [],
  cropName: '',
  seasonLabel: '',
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
  revenue?: number;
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
  const seasonsByFieldId = new Map<string, CropSeason[]>();
  for (const s of seasons) {
    const list = seasonsByFieldId.get(s.fieldId) ?? [];
    list.push(s);
    seasonsByFieldId.set(s.fieldId, list);
  }

  const entries: UnifiedTimelineEntry[] = [];

  for (const act of activities) {
    const field = fieldById.get(act.fieldId);
    const safeDate = typeof act.date === 'string' ? act.date.slice(0, 10) : '';
    const safeType: ActivityType =
      act.activityType in ACTIVITY_TYPE_META ? act.activityType : 'observation';
    let season = act.seasonId ? seasonById.get(act.seasonId) : undefined;
    if (!season && safeDate) {
      const fieldSeasons = seasonsByFieldId.get(act.fieldId);
      if (fieldSeasons && fieldSeasons.length > 0) {
        const resolvedId = resolveSeasonIdForUnlinkedDate(safeDate, fieldSeasons);
        if (resolvedId) season = seasonById.get(resolvedId);
      }
    }
    const cropName = season?.cropName ?? field?.currentCrop;

    let title = ACTIVITY_TYPE_META[safeType].label;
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
      const harvestParts = [
        `Toplam: ${act.harvestDetails.totalYieldKg.toLocaleString('tr-TR')} kg`,
        `Dekara: ${act.harvestDetails.yieldPerDekarKg.toLocaleString('tr-TR')} kg/da`,
        act.harvestDetails.salePricePerKgTry
          ? `Satış: ${act.harvestDetails.salePricePerKgTry.toLocaleString('tr-TR')} TL/kg`
          : null,
        act.harvestDetails.moistureOrQuality || null,
      ].filter(Boolean);
      summary = harvestParts.join(' • ');
    } else if (act.activityType === 'planting') {
      title = `Ekim${cropName ? ` — ${cropName}` : ''}`;
    } else if (act.activityType === 'tillage') {
      const equipment = act.tillageDetails?.equipment?.trim();
      title = equipment ? `Toprak İşleme — ${equipment}` : 'Toprak İşleme';
      if (equipment) {
        summary = `Kullanılan Alet: ${equipment}`;
      }
    } else if (act.activityType === 'observation') {
      const photoTags = Array.from(
        new Set(
          (act.photos ?? [])
            .map((p) => p.tag)
            .filter((t): t is NonNullable<typeof t> => Boolean(t)),
        ),
      );
      title = `Gözlem & Fotoğraf${photoTags.length > 0 ? ` — ${photoTags.join(', ')}` : ''}`;
      if (act.photos && act.photos.length > 0) {
        summary = `${act.photos.length} fotoğraf${act.notes ? ` • ${act.notes}` : ''}`;
      }
    }

    entries.push({
      id: act.id,
      entryType: safeType,
      date: safeDate,
      fieldId: act.fieldId,
      fieldName: field?.customName ?? 'Silinmiş Tarla',
      fieldAreaDekar:
        field && Number.isFinite(field.calculatedAreaDekar)
          ? field.calculatedAreaDekar
          : 0,
      cropName,
      seasonLabel: season?.seasonLabel,
      title,
      summary,
      cost: act.cost,
      revenue: act.harvestDetails?.totalRevenueTry,
      notes: act.notes,
      rawActivity: act,
    });
  }

  for (const soil of soilAnalyses) {
    const field = fieldById.get(soil.fieldId);
    const safeSoilDate =
      typeof soil.analysisDate === 'string' ? soil.analysisDate.slice(0, 10) : '';
    const fieldSeasons = seasonsByFieldId.get(soil.fieldId);
    const resolvedSeasonId =
      safeSoilDate && fieldSeasons && fieldSeasons.length > 0
        ? resolveSeasonIdForUnlinkedDate(safeSoilDate, fieldSeasons)
        : null;
    const season = resolvedSeasonId ? seasonById.get(resolvedSeasonId) : undefined;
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
      date: safeSoilDate,
      fieldId: soil.fieldId,
      fieldName: field?.customName ?? 'Silinmiş Tarla',
      fieldAreaDekar:
        field && Number.isFinite(field.calculatedAreaDekar)
          ? field.calculatedAreaDekar
          : 0,
      cropName: season?.cropName ?? field?.currentCrop,
      seasonLabel: season?.seasonLabel,
      title: `Toprak Analizi${soil.labName ? ` — ${soil.labName}` : ''}`,
      summary: parts.join(' • ') || soil.texture || 'Toprak analizi kaydı',
      cost: soil.costTry,
      notes: soil.recommendations,
      rawSoilAnalysis: soil,
    });
  }

  return entries.sort((a, b) => {
    const dateCmp = b.date.localeCompare(a.date);
    if (dateCmp !== 0) return dateCmp;
    const timeA = a.rawActivity?.createdAt ?? a.rawSoilAnalysis?.createdAt ?? '';
    const timeB = b.rawActivity?.createdAt ?? b.rawSoilAnalysis?.createdAt ?? '';
    return timeB.localeCompare(timeA);
  });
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
  const seasonNeedle = criteria.seasonLabel.trim().toLocaleLowerCase('tr-TR');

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
    if (seasonNeedle) {
      const entrySeason = (entry.seasonLabel ?? '').toLocaleLowerCase('tr-TR');
      if (entrySeason !== seasonNeedle) {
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

export interface ActivityTypeBreakdownRow {
  entryType: TimelineEntryType;
  label: string;
  count: number;
  totalCostTry: number;
}

export interface PesticideSummaryRow {
  productName: string;
  category: string;
  applicationCount: number;
  totalCostTry: number;
  latestDate: string;
  targetPests: string[];
  fieldNames: string[];
}

export interface SimpleActivityReportRow {
  id: string;
  entryType: TimelineEntryType;
  date: string;
  fieldName: string;
  cropName?: string;
  title: string;
  summary: string;
  cost?: number;
  notes?: string;
}

export interface ReportAnalyticsSummary {
  totalRecords: number;
  totalCostTry: number;
  totalHarvestKg: number;
  averageYieldPerDekarKg: number;
  fertilizerSummary: FertilizerSummaryRow[];
  yieldComparisons: YieldComparisonRow[];
  rotations: CropRotationSummary[];
  typeBreakdown?: ActivityTypeBreakdownRow[];
  pesticideSummary?: PesticideSummaryRow[];
  plantingEntries?: SimpleActivityReportRow[];
  irrigationEntries?: SimpleActivityReportRow[];
  tillageEntries?: SimpleActivityReportRow[];
  soilAnalysisEntries?: SimpleActivityReportRow[];
}

function getTimelineTypeLabel(entryType: TimelineEntryType): string {
  if (entryType === 'soil_analysis') return 'Toprak Analizi';
  return ACTIVITY_TYPE_META[entryType].label;
}

export function computeReportAnalytics(
  filteredEntries: UnifiedTimelineEntry[],
  fields: Field[],
  seasons: CropSeason[],
  criteria: HistoryFilterCriteria,
): ReportAnalyticsSummary {
  const fertMap = new Map<string, FertilizerSummaryRow>();
  const pestMap = new Map<
    string,
    {
      productName: string;
      category: string;
      applicationCount: number;
      totalCostTry: number;
      latestDate: string;
      targetPests: Set<string>;
      fieldNames: Set<string>;
    }
  >();
  const typeMap = new Map<TimelineEntryType, ActivityTypeBreakdownRow>();
  const yieldComparisons: YieldComparisonRow[] = [];
  const plantingEntries: SimpleActivityReportRow[] = [];
  const irrigationEntries: SimpleActivityReportRow[] = [];
  const tillageEntries: SimpleActivityReportRow[] = [];
  const soilAnalysisEntries: SimpleActivityReportRow[] = [];
  let totalCostTry = 0;
  let totalHarvestKg = 0;

  for (const entry of filteredEntries) {
    const entryCost = entry.cost && entry.cost > 0 ? entry.cost : 0;
    if (entryCost > 0) {
      totalCostTry += entryCost;
    }

    const typeRow = typeMap.get(entry.entryType);
    if (typeRow) {
      typeRow.count += 1;
      typeRow.totalCostTry = Math.round((typeRow.totalCostTry + entryCost) * 100) / 100;
    } else {
      typeMap.set(entry.entryType, {
        entryType: entry.entryType,
        label: getTimelineTypeLabel(entry.entryType),
        count: 1,
        totalCostTry: Math.round(entryCost * 100) / 100,
      });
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

    const pest = entry.rawActivity?.pesticideDetails;
    if (pest) {
      const mapKey = `${pest.productName.toLocaleLowerCase('tr-TR')}__${pest.category}`;
      const existing = pestMap.get(mapKey);
      if (existing) {
        existing.applicationCount += 1;
        existing.totalCostTry = Math.round((existing.totalCostTry + entryCost) * 100) / 100;
        if (entry.date > existing.latestDate) existing.latestDate = entry.date;
        if (pest.targetPest) existing.targetPests.add(pest.targetPest);
        existing.fieldNames.add(entry.fieldName);
      } else {
        pestMap.set(mapKey, {
          productName: pest.productName,
          category: pest.category,
          applicationCount: 1,
          totalCostTry: Math.round(entryCost * 100) / 100,
          latestDate: entry.date,
          targetPests: new Set(pest.targetPest ? [pest.targetPest] : []),
          fieldNames: new Set([entry.fieldName]),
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

    const simpleRow: SimpleActivityReportRow = {
      id: entry.id,
      entryType: entry.entryType,
      date: entry.date,
      fieldName: entry.fieldName,
      cropName: entry.cropName,
      title: entry.title,
      summary: entry.summary,
      cost: entry.cost,
      notes: entry.notes,
    };

    if (entry.entryType === 'planting') {
      plantingEntries.push(simpleRow);
    } else if (entry.entryType === 'irrigation') {
      irrigationEntries.push(simpleRow);
    } else if (entry.entryType === 'tillage') {
      tillageEntries.push(simpleRow);
    } else if (entry.entryType === 'soil_analysis') {
      soilAnalysisEntries.push(simpleRow);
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

  // Ürün rotasyonu (münavebe) özeti — O(F + S) ön-indeksli harita ile
  const targetFields =
    criteria.fieldIds.length > 0
      ? fields.filter((f) => criteria.fieldIds.includes(f.id))
      : fields.filter((f) => f.ownershipType !== 'neighbor');

  const seasonsByFieldId = new Map<string, CropSeason[]>();
  for (const s of seasons) {
    const list = seasonsByFieldId.get(s.fieldId);
    if (list) {
      list.push(s);
    } else {
      seasonsByFieldId.set(s.fieldId, [s]);
    }
  }

  const rotations: CropRotationSummary[] = targetFields
    .map((f) => {
      const fieldSeasons = [...(seasonsByFieldId.get(f.id) ?? [])].sort((a, b) =>
        a.plantingDate.localeCompare(b.plantingDate),
      );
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

  const pesticideSummary: PesticideSummaryRow[] = Array.from(pestMap.values())
    .map((row) => ({
      productName: row.productName,
      category: row.category,
      applicationCount: row.applicationCount,
      totalCostTry: row.totalCostTry,
      latestDate: row.latestDate,
      targetPests: Array.from(row.targetPests),
      fieldNames: Array.from(row.fieldNames),
    }))
    .sort((a, b) => b.applicationCount - a.applicationCount || b.latestDate.localeCompare(a.latestDate));

  const typeBreakdown = Array.from(typeMap.values()).sort(
    (a, b) => b.count - a.count || b.totalCostTry - a.totalCostTry,
  );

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
    typeBreakdown,
    pesticideSummary,
    plantingEntries,
    irrigationEntries,
    tillageEntries,
    soilAnalysisEntries,
  };
}
