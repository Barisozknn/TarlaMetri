import Dexie, { type EntityTable } from 'dexie';
import type {
  CropSeason,
  Field,
  FieldActivity,
  FinancialRecord,
  FinancialRecordType,
  SoilAnalysis,
} from '../types';
import { getCropColor, getDefaultSeasonLabel } from '../constants/crops';
import { mapActivityTypeToExpenseCategory } from '../constants/finance';
import {
  calculateHarvestYield,
  distributeBulkApplication,
} from '../utils/activityCalculations';
import { distributeSharedFinancialAmount } from '../utils/profitCalculator';

export interface WeatherCacheEntry {
  fieldId: string;
  fetchedAt: string;
  payload: unknown;
}

export class TarlaMetriDatabase extends Dexie {
  fields!: EntityTable<Field, 'id'>;
  crop_seasons!: EntityTable<CropSeason, 'id'>;
  field_activities!: EntityTable<FieldActivity, 'id'>;
  soil_analyses!: EntityTable<SoilAnalysis, 'id'>;
  weather_cache!: EntityTable<WeatherCacheEntry, 'fieldId'>;
  financial_records!: EntityTable<FinancialRecord, 'id'>;

  constructor(dbName = 'TarlaMetriDB') {
    super(dbName);
    this.version(1).stores({
      fields: 'id, customName, ownershipType, currentCrop, createdAt, updatedAt',
      crop_seasons: 'id, fieldId, seasonLabel, cropName, status, plantingDate, harvestDate',
      field_activities: 'id, fieldId, seasonId, activityType, date',
      soil_analyses: 'id, fieldId, analysisDate',
      weather_cache: 'fieldId, fetchedAt',
    });
    this.version(2).stores({
      fields: 'id, customName, ownershipType, currentCrop, createdAt, updatedAt',
      crop_seasons: 'id, fieldId, seasonLabel, cropName, status, plantingDate, harvestDate',
      field_activities: 'id, fieldId, seasonId, activityType, date',
      soil_analyses: 'id, fieldId, analysisDate',
      weather_cache: 'fieldId, fetchedAt',
      financial_records: 'id, fieldId, seasonId, activityId, recordType, category, date',
    });
  }
}

export const db = new TarlaMetriDatabase();

const LEGACY_STORAGE_KEY = 'tarlametri_fields_v1';

function createUuid(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID();
  }
  return `id-${Date.now()}-${Math.random().toString(36).slice(2, 9)}`;
}

/**
 * Aşama 3'te localStorage'da tutulan geçici tarlalar varsa bir defaya mahsus
 * Dexie IndexedDB veritabanına aktarır.
 */
export async function migrateLegacyLocalStorageFields(
  targetDb: TarlaMetriDatabase = db,
): Promise<number> {
  if (typeof window === 'undefined' || !window.localStorage) return 0;
  try {
    const raw = window.localStorage.getItem(LEGACY_STORAGE_KEY);
    if (!raw) return 0;
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed) || parsed.length === 0) return 0;

    const existingCount = await targetDb.fields.count();
    if (existingCount === 0) {
      await targetDb.fields.bulkPut(parsed as Field[]);
    }
    window.localStorage.removeItem(LEGACY_STORAGE_KEY);
    return parsed.length;
  } catch {
    return 0;
  }
}

export async function addFields(
  newFields: Field[],
  targetDb: TarlaMetriDatabase = db,
): Promise<void> {
  if (newFields.length === 0) return;
  await targetDb.fields.bulkPut(newFields);
}

export async function updateFieldRecord(
  updated: Field,
  targetDb: TarlaMetriDatabase = db,
): Promise<void> {
  await targetDb.fields.put({
    ...updated,
    updatedAt: new Date().toISOString(),
  });
}

/**
 * Bir tarlayı ve ona bağlı tüm sezon, tarımsal işlem, toprak analizi ve hava önbellek
 * kayıtlarını atomik bir işlemle (transaction) siler.
 */
export async function deleteFieldCascade(
  fieldId: string,
  targetDb: TarlaMetriDatabase = db,
): Promise<void> {
  await targetDb.transaction(
    'rw',
    [
      targetDb.fields,
      targetDb.crop_seasons,
      targetDb.field_activities,
      targetDb.soil_analyses,
      targetDb.weather_cache,
      targetDb.financial_records,
    ],
    async () => {
      await targetDb.fields.delete(fieldId);
      await targetDb.crop_seasons.where('fieldId').equals(fieldId).delete();
      await targetDb.field_activities.where('fieldId').equals(fieldId).delete();
      await targetDb.soil_analyses.where('fieldId').equals(fieldId).delete();
      await targetDb.weather_cache.delete(fieldId);
      await targetDb.financial_records.where('fieldId').equals(fieldId).delete();
    },
  );
}

export interface StartCropSeasonInput {
  fieldId: string;
  seasonLabel: string;
  cropName: string;
  variety?: string;
  plantingDate: string;
  seedAmountKgPerDekar?: number;
  notes?: string;
}

/**
 * Seçili tarlada yeni bir aktif ekim dönemi (sezon) başlatır:
 * 1. Varsa önceki aktif sezonu 'harvested' (arşiv) durumuna çeker.
 * 2. Yeni aktif CropSeason kaydını ekler.
 * 3. Zaman çizelgesi için otomatik bir 'planting' (Ekim) işlemi kaydeder.
 * 4. Tarlanın currentCrop (ve komşu değilse renk) bilgisini günceller.
 */
export async function startNewCropSeason(
  input: StartCropSeasonInput,
  targetDb: TarlaMetriDatabase = db,
): Promise<CropSeason> {
  const now = new Date().toISOString();
  const cleanCropName = input.cropName.trim();
  const newSeason: CropSeason = {
    id: createUuid(),
    fieldId: input.fieldId,
    seasonLabel: input.seasonLabel.trim(),
    cropName: cleanCropName,
    variety: input.variety?.trim() || undefined,
    plantingDate: input.plantingDate,
    seedAmountKgPerDekar:
      input.seedAmountKgPerDekar !== undefined && input.seedAmountKgPerDekar > 0
        ? input.seedAmountKgPerDekar
        : undefined,
    status: 'active',
    createdAt: now,
    updatedAt: now,
  };

  await targetDb.transaction(
    'rw',
    [targetDb.fields, targetDb.crop_seasons, targetDb.field_activities],
    async () => {
      // Önceki aktif sezonları arşivle
      const activeSeasons = await targetDb.crop_seasons
        .where('fieldId')
        .equals(input.fieldId)
        .filter((s) => s.status === 'active')
        .toArray();

      for (const prev of activeSeasons) {
        await targetDb.crop_seasons.put({
          ...prev,
          status: 'harvested',
          updatedAt: now,
        });
      }

      await targetDb.crop_seasons.put(newSeason);

      // Tarlanın aktif ürününü güncelle
      const field = await targetDb.fields.get(input.fieldId);
      if (field) {
        await targetDb.fields.put({
          ...field,
          currentCrop: cleanCropName,
          color:
            field.ownershipType === 'neighbor'
              ? field.color
              : getCropColor(cleanCropName),
          updatedAt: now,
        });
      }

      // Ekim zaman çizelgesi aktivitesini oluştur
      const seedNote = newSeason.seedAmountKgPerDekar
        ? `Dekara ${newSeason.seedAmountKgPerDekar} kg tohum`
        : '';
      const varietyNote = newSeason.variety ? `Çeşit: ${newSeason.variety}` : '';
      const combinedNotes = [
        `${cleanCropName} ekimi (${newSeason.seasonLabel})`,
        varietyNote,
        seedNote,
        input.notes?.trim() ?? '',
      ]
        .filter(Boolean)
        .join(' • ');

      const plantingActivity: FieldActivity = {
        id: createUuid(),
        fieldId: input.fieldId,
        seasonId: newSeason.id,
        activityType: 'planting',
        date: input.plantingDate,
        notes: combinedNotes,
        createdAt: now,
        updatedAt: now,
      };
      await targetDb.field_activities.put(plantingActivity);
    },
  );

  return newSeason;
}

export async function deleteCropSeason(
  seasonId: string,
  targetDb: TarlaMetriDatabase = db,
): Promise<void> {
  await targetDb.transaction(
    'rw',
    [targetDb.fields, targetDb.crop_seasons, targetDb.field_activities],
    async () => {
      const season = await targetDb.crop_seasons.get(seasonId);
      if (!season) return;

      await targetDb.crop_seasons.delete(seasonId);
      await targetDb.field_activities.where('seasonId').equals(seasonId).delete();

      // Silinen aktif sezonsa, tarlanın currentCrop değerini varsa son aktif sezona güncelle
      if (season.status === 'active') {
        const remaining = await targetDb.crop_seasons
          .where('fieldId')
          .equals(season.fieldId)
          .filter((s) => s.status === 'active')
          .toArray();
        const field = await targetDb.fields.get(season.fieldId);
        if (field) {
          await targetDb.fields.put({
            ...field,
            currentCrop: remaining[0]?.cropName,
            updatedAt: new Date().toISOString(),
          });
        }
      }
    },
  );
}

export interface RecordActivityInput {
  fieldIds: string[];
  activityType: 'fertilizer' | 'pesticide' | 'irrigation' | 'tillage';
  date: string;
  cost?: number;
  notes?: string;
  fertilizer?: {
    fertilizerType: string;
    applicationStage?: string;
    amount: number;
    amountMode: 'total' | 'perDekar';
    unit: 'kg' | 'litre' | 'ton';
  };
  pesticide?: {
    productName: string;
    category: string;
    targetPest?: string;
    dosagePerDekar?: string;
    totalWaterLitre?: number;
    phiDays?: number;
  };
}

/**
 * Tek veya birden fazla seçili tarlaya aynı anda gübreleme, ilaçlama, sulama
 * veya toprak işleme kaydı ekler. Gübre miktarı ve maliyet dekar oranına göre dağıtılır.
 */
export async function recordFieldActivities(
  input: RecordActivityInput,
  targetDb: TarlaMetriDatabase = db,
): Promise<FieldActivity[]> {
  if (input.fieldIds.length === 0) return [];

  const now = new Date().toISOString();
  const createdActivities: FieldActivity[] = [];

  await targetDb.transaction(
    'rw',
    [
      targetDb.fields,
      targetDb.crop_seasons,
      targetDb.field_activities,
      targetDb.financial_records,
    ],
    async () => {
      const targetFields: Field[] = [];
      for (const fid of input.fieldIds) {
        const f = await targetDb.fields.get(fid);
        if (f) targetFields.push(f);
      }
      if (targetFields.length === 0) return;

      const fertAmount = input.fertilizer?.amount ?? 0;
      const fertMode = input.fertilizer?.amountMode ?? 'perDekar';
      const distributions = distributeBulkApplication(
        targetFields,
        fertAmount,
        fertMode,
        input.cost,
      );
      const distByField = new Map(distributions.map((d) => [d.fieldId, d]));

      const totalDekarAll = targetFields.reduce(
        (sum, f) => sum + Math.max(f.calculatedAreaDekar, 0),
        0,
      );

      for (const field of targetFields) {
        const activeSeason = await targetDb.crop_seasons
          .where('fieldId')
          .equals(field.id)
          .filter((s) => s.status === 'active')
          .first();

        const dist = distByField.get(field.id);

        const waterShare =
          input.pesticide?.totalWaterLitre && totalDekarAll > 0
            ? Math.round(
                input.pesticide.totalWaterLitre *
                  (field.calculatedAreaDekar / totalDekarAll) *
                  10,
              ) / 10
            : undefined;

        const activity: FieldActivity = {
          id: createUuid(),
          fieldId: field.id,
          seasonId: activeSeason?.id,
          activityType: input.activityType,
          date: input.date,
          fertilizerDetails:
            input.activityType === 'fertilizer' && input.fertilizer
              ? {
                  fertilizerType: input.fertilizer.fertilizerType.trim(),
                  applicationStage: input.fertilizer.applicationStage,
                  totalAmount: dist?.totalAmount ?? 0,
                  unit: input.fertilizer.unit,
                  amountPerDekar: dist?.amountPerDekar ?? 0,
                }
              : undefined,
          pesticideDetails:
            input.activityType === 'pesticide' && input.pesticide
              ? {
                  productName: input.pesticide.productName.trim(),
                  category: input.pesticide.category,
                  targetPest: input.pesticide.targetPest?.trim() || undefined,
                  dosagePerDekar: input.pesticide.dosagePerDekar?.trim() || undefined,
                  totalWaterLitre: waterShare,
                  phiDays:
                    input.pesticide.phiDays && input.pesticide.phiDays > 0
                      ? Math.ceil(input.pesticide.phiDays)
                      : undefined,
                }
              : undefined,
          cost: dist?.costShare,
          notes: input.notes?.trim() || undefined,
          createdAt: now,
          updatedAt: now,
        };

        await targetDb.field_activities.put(activity);
        createdActivities.push(activity);

        // İşlem maliyeti girildiyse otomatik finans gider kaydı oluştur
        if (activity.cost && activity.cost > 0) {
          const autoDesc =
            activity.fertilizerDetails?.fertilizerType ||
            activity.pesticideDetails?.productName ||
            activity.notes;
          await targetDb.financial_records.put({
            id: createUuid(),
            fieldId: field.id,
            seasonId: activeSeason?.id,
            activityId: activity.id,
            recordType: 'expense',
            category: mapActivityTypeToExpenseCategory(activity.activityType),
            date: activity.date,
            amountTry: activity.cost,
            notes: autoDesc
              ? `${autoDesc} (İşlem kaydından otomatik)`
              : 'İşlem kaydından otomatik maliyet',
            createdAt: now,
            updatedAt: now,
          });
        }
      }
    },
  );

  return createdActivities;
}

export interface RecordHarvestInput {
  fieldId: string;
  harvestDate: string;
  amount: number;
  unit: 'kg' | 'ton';
  moistureOrQuality?: string;
  cost?: number;
  notes?: string;
}

/**
 * Bir tarlanın hasat ve verim kaydını oluşturur; ilgili aktif sezonu otomatik
 * 'harvested' (Hasat Edildi) durumuna çekerek verim özetiyle arşivler.
 */
export async function recordHarvestActivity(
  input: RecordHarvestInput,
  targetDb: TarlaMetriDatabase = db,
): Promise<{ activity: FieldActivity; season: CropSeason } | null> {
  const now = new Date().toISOString();
  let result: { activity: FieldActivity; season: CropSeason } | null = null;

  await targetDb.transaction(
    'rw',
    [
      targetDb.fields,
      targetDb.crop_seasons,
      targetDb.field_activities,
      targetDb.financial_records,
    ],
    async () => {
      const field = await targetDb.fields.get(input.fieldId);
      if (!field) return;

      const { totalYieldKg, yieldPerDekarKg } = calculateHarvestYield(
        input.amount,
        input.unit,
        field.calculatedAreaDekar,
      );

      let season = await targetDb.crop_seasons
        .where('fieldId')
        .equals(field.id)
        .filter((s) => s.status === 'active')
        .first();

      if (season) {
        season = {
          ...season,
          status: 'harvested',
          harvestDate: input.harvestDate,
          totalYieldKg,
          yieldPerDekarKg,
          moistureOrQuality: input.moistureOrQuality?.trim() || season.moistureOrQuality,
          updatedAt: now,
        };
      } else {
        season = {
          id: createUuid(),
          fieldId: field.id,
          seasonLabel: getDefaultSeasonLabel(input.harvestDate),
          cropName: field.currentCrop || 'Belirtilmemiş Ürün',
          plantingDate: input.harvestDate,
          harvestDate: input.harvestDate,
          totalYieldKg,
          yieldPerDekarKg,
          moistureOrQuality: input.moistureOrQuality?.trim() || undefined,
          status: 'harvested',
          createdAt: now,
          updatedAt: now,
        };
      }

      await targetDb.crop_seasons.put(season);

      const activity: FieldActivity = {
        id: createUuid(),
        fieldId: field.id,
        seasonId: season.id,
        activityType: 'harvest',
        date: input.harvestDate,
        harvestDetails: {
          totalYieldKg,
          yieldPerDekarKg,
          moistureOrQuality: input.moistureOrQuality?.trim() || undefined,
        },
        cost: input.cost && input.cost > 0 ? input.cost : undefined,
        notes: input.notes?.trim() || undefined,
        createdAt: now,
        updatedAt: now,
      };

      await targetDb.field_activities.put(activity);

      if (activity.cost && activity.cost > 0) {
        await targetDb.financial_records.put({
          id: createUuid(),
          fieldId: field.id,
          seasonId: season.id,
          activityId: activity.id,
          recordType: 'expense',
          category: mapActivityTypeToExpenseCategory('harvest'),
          date: activity.date,
          amountTry: activity.cost,
          notes: activity.notes
            ? `Hasat maliyeti: ${activity.notes}`
            : 'Hasat / Biçerdöver maliyeti (Otomatik)',
          createdAt: now,
          updatedAt: now,
        });
      }

      result = { activity, season };
    },
  );

  return result;
}

export async function deleteFieldActivity(
  activityId: string,
  targetDb: TarlaMetriDatabase = db,
): Promise<void> {
  await targetDb.transaction(
    'rw',
    [targetDb.field_activities, targetDb.financial_records],
    async () => {
      await targetDb.field_activities.delete(activityId);
      await targetDb.financial_records.where('activityId').equals(activityId).delete();
    },
  );
}

export interface SaveSoilAnalysisInput {
  id?: string;
  fieldId: string;
  analysisDate: string;
  labName?: string;
  sampleDepthCm?: string;
  ph?: number;
  organicMatterPercent?: number;
  phosphorus?: number;
  potassium?: number;
  limePercent?: number;
  salinityEc?: number;
  texture?: string;
  nitrogenPercent?: number;
  microElements?: Record<string, number>;
  recommendations?: string;
}

export async function saveSoilAnalysis(
  input: SaveSoilAnalysisInput,
  targetDb: TarlaMetriDatabase = db,
): Promise<SoilAnalysis> {
  const now = new Date().toISOString();
  const existing = input.id ? await targetDb.soil_analyses.get(input.id) : undefined;

  const record: SoilAnalysis = {
    id: input.id ?? createUuid(),
    fieldId: input.fieldId,
    analysisDate: input.analysisDate,
    labName: input.labName?.trim() || undefined,
    sampleDepthCm: input.sampleDepthCm?.trim() || undefined,
    ph: input.ph,
    organicMatterPercent: input.organicMatterPercent,
    phosphorus: input.phosphorus,
    potassium: input.potassium,
    limePercent: input.limePercent,
    salinityEc: input.salinityEc,
    texture: input.texture || undefined,
    nitrogenPercent: input.nitrogenPercent,
    microElements:
      input.microElements && Object.keys(input.microElements).length > 0
        ? input.microElements
        : undefined,
    recommendations: input.recommendations?.trim() || undefined,
    createdAt: existing?.createdAt ?? now,
    updatedAt: now,
  };

  await targetDb.soil_analyses.put(record);
  return record;
}

export async function deleteSoilAnalysis(
  analysisId: string,
  targetDb: TarlaMetriDatabase = db,
): Promise<void> {
  await targetDb.soil_analyses.delete(analysisId);
}

export interface SaveFinancialRecordInput {
  fieldIds: string[]; // boş = genel işletme gelir/gideri; 2+ = dekar oranına göre dağıtılır
  recordType: FinancialRecordType;
  category: string;
  date: string;
  amountTry: number;
  quantity?: number;
  unit?: string;
  unitPriceTry?: number;
  counterparty?: string;
  notes?: string;
}

/**
 * Tek tarla, genel işletme veya çoklu tarlaya dekar oranında paylaştırarak
 * gelir/gider kaydı oluşturur.
 */
export async function recordFinancialEntries(
  input: SaveFinancialRecordInput,
  targetDb: TarlaMetriDatabase = db,
): Promise<FinancialRecord[]> {
  const now = new Date().toISOString();
  const created: FinancialRecord[] = [];

  if (!Number.isFinite(input.amountTry) || input.amountTry <= 0) {
    return [];
  }

  await targetDb.transaction(
    'rw',
    [targetDb.fields, targetDb.crop_seasons, targetDb.financial_records],
    async () => {
      // Genel işletme kaydı (tarla seçilmedi)
      if (input.fieldIds.length === 0) {
        const rec: FinancialRecord = {
          id: createUuid(),
          recordType: input.recordType,
          category: input.category,
          date: input.date,
          amountTry: Math.round(input.amountTry * 100) / 100,
          quantity: input.quantity,
          unit: input.unit,
          unitPriceTry: input.unitPriceTry,
          counterparty: input.counterparty?.trim() || undefined,
          notes: input.notes?.trim() || undefined,
          createdAt: now,
          updatedAt: now,
        };
        await targetDb.financial_records.put(rec);
        created.push(rec);
        return;
      }

      const targetFields: Field[] = [];
      for (const fid of input.fieldIds) {
        const f = await targetDb.fields.get(fid);
        if (f) targetFields.push(f);
      }
      if (targetFields.length === 0) return;

      const shares = distributeSharedFinancialAmount(
        targetFields,
        input.amountTry,
        input.quantity,
      );

      for (const share of shares) {
        const activeSeason = await targetDb.crop_seasons
          .where('fieldId')
          .equals(share.fieldId)
          .filter((s) => s.status === 'active')
          .first();

        const rec: FinancialRecord = {
          id: createUuid(),
          fieldId: share.fieldId,
          seasonId: activeSeason?.id,
          recordType: input.recordType,
          category: input.category,
          date: input.date,
          amountTry: share.amountTry,
          quantity: share.quantityShare,
          unit: input.unit,
          unitPriceTry: input.unitPriceTry,
          counterparty: input.counterparty?.trim() || undefined,
          notes:
            shares.length > 1
              ? [input.notes?.trim(), `${shares.length} tarlaya dekar oranında paylaştırıldı`]
                  .filter(Boolean)
                  .join(' • ')
              : input.notes?.trim() || undefined,
          createdAt: now,
          updatedAt: now,
        };
        await targetDb.financial_records.put(rec);
        created.push(rec);
      }
    },
  );

  return created;
}

export async function deleteFinancialRecord(
  id: string,
  targetDb: TarlaMetriDatabase = db,
): Promise<void> {
  await targetDb.financial_records.delete(id);
}
