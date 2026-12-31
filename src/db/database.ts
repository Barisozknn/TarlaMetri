import Dexie, { type EntityTable } from 'dexie';
import type {
  ActivityType,
  CropSeason,
  Field,
  FieldActivity,
  FieldPhoto,
  FinancialRecord,
  FinancialRecordType,
  Machine,
  MachineLog,
  MachineLogType,
  MachineMeterUnit,
  MachineType,
  SoilAnalysis,
  SoilDepthClass,
  SoilDrainageClass,
  SoilSlopeClass,
  SubsidyRecord,
  SubsidyStatus,
  SubsidyType,
} from '../types';
import type { Geometry, PolygonGeometry } from '../types/geojson';
import { getCropColor, getDefaultSeasonLabel } from '../constants/crops';
import { mapActivityTypeToExpenseCategory } from '../constants/finance';
import { SUBSIDY_TYPE_META } from '../constants/subsidies';
import {
  CLOUD_SCHEMA_LIMITS,
  clampRequiredString,
  normalizeDateOnlyString,
  sanitizeActivityRecord,
  sanitizeCropSeasonRecord,
  sanitizeFieldRecord,
  sanitizeFinancialRecord,
  sanitizeMachineLogRecord,
  sanitizeMachineRecord,
  sanitizeSoilAnalysisRecord,
  sanitizeSubsidyRecord,
} from '../utils/cloudSchemaLimits';
import {
  calculateAmountPerDekar,
  calculateHarvestRevenue,
  calculateHarvestYield,
  calculateTotalFromPerDekar,
  distributeBulkApplication,
} from '../utils/activityCalculations';
import {
  calculateAreaDekar,
  calculateCenter,
  mergeAdjacentPolygons,
  stripSplitSuffix,
} from '../utils/geoCalculations';
import { calculateHarvestLeaseSplit } from '../utils/leaseCalculator';
import { distributeSharedFinancialAmount } from '../utils/profitCalculator';
import { resolveSeasonIdForUnlinkedDate } from '../utils/seasonComparator';
import { deleteCloudPhotosBestEffort } from '../services/photoStorageService';

export interface WeatherCacheEntry {
  fieldId: string;
  fetchedAt: string;
  payload: unknown;
}

export type SyncableCollectionName =
  | 'fields'
  | 'crop_seasons'
  | 'field_activities'
  | 'soil_analyses'
  | 'financial_records'
  | 'subsidy_records'
  | 'machines'
  | 'machine_logs';

export interface SyncDeletionEntry {
  key: string; // `${collectionName}:${docId}`
  collectionName: SyncableCollectionName;
  docId: string;
  deletedAt: string;
}

export interface SyncMetaEntry {
  key: string; // `${userId}:${collectionName}`
  userId: string;
  collectionName: SyncableCollectionName;
  lastSyncedAt: string;
  lastFullSyncedAt: string;
  /** Son başarıyla eşitlenen yerel/uzak kayıt imzaları (docId -> updatedAt) */
  syncedVersions: Record<string, string>;
}

/**
 * İşlem fotoğraflarının ağır Base64 verilerini ana `field_activities` tablosundan ayırarak
 * uygulama başlangıç RAM kullanımını %85-95 azaltan ayrı Dexie tablosu kaydı.
 */
export interface ActivityPhotoBlobEntry {
  key: string; // `${activityId}:${photoId}`
  activityId: string;
  fieldId: string;
  photoId: string;
  dataUrl: string;
  takenAt: string;
  updatedAt: string;
}

export class TarlaMetriDatabase extends Dexie {
  fields!: EntityTable<Field, 'id'>;
  crop_seasons!: EntityTable<CropSeason, 'id'>;
  field_activities!: EntityTable<FieldActivity, 'id'>;
  soil_analyses!: EntityTable<SoilAnalysis, 'id'>;
  weather_cache!: EntityTable<WeatherCacheEntry, 'fieldId'>;
  financial_records!: EntityTable<FinancialRecord, 'id'>;
  sync_deletions!: EntityTable<SyncDeletionEntry, 'key'>;
  sync_meta!: EntityTable<SyncMetaEntry, 'key'>;
  activity_photos!: EntityTable<ActivityPhotoBlobEntry, 'key'>;
  subsidy_records!: EntityTable<SubsidyRecord, 'id'>;
  machines!: EntityTable<Machine, 'id'>;
  machine_logs!: EntityTable<MachineLog, 'id'>;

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
    this.version(3).stores({
      fields: 'id, customName, ownershipType, currentCrop, createdAt, updatedAt',
      crop_seasons: 'id, fieldId, seasonLabel, cropName, status, plantingDate, harvestDate',
      field_activities: 'id, fieldId, seasonId, activityType, date',
      soil_analyses: 'id, fieldId, analysisDate',
      weather_cache: 'fieldId, fetchedAt',
      financial_records: 'id, fieldId, seasonId, activityId, recordType, category, date',
      sync_deletions: 'key, collectionName, deletedAt',
    });
    this.version(4).stores({
      fields: 'id, customName, ownershipType, currentCrop, createdAt, updatedAt',
      crop_seasons: 'id, fieldId, seasonLabel, cropName, status, plantingDate, harvestDate',
      field_activities: 'id, fieldId, seasonId, activityType, date',
      soil_analyses: 'id, fieldId, analysisDate',
      weather_cache: 'fieldId, fetchedAt',
      financial_records: 'id, fieldId, seasonId, activityId, soilAnalysisId, recordType, category, date',
      sync_deletions: 'key, collectionName, deletedAt',
    });
    this.version(5).stores({
      fields: 'id, customName, ownershipType, currentCrop, createdAt, updatedAt',
      crop_seasons: 'id, fieldId, seasonLabel, cropName, status, plantingDate, harvestDate',
      field_activities: 'id, fieldId, seasonId, activityType, date',
      soil_analyses: 'id, fieldId, analysisDate',
      weather_cache: 'fieldId, fetchedAt',
      financial_records: 'id, fieldId, seasonId, activityId, soilAnalysisId, recordType, category, date',
      sync_deletions: 'key, collectionName, deletedAt',
      sync_meta: 'key, userId, collectionName',
    });
    this.version(6).stores({
      fields: 'id, customName, ownershipType, currentCrop, createdAt, updatedAt',
      crop_seasons: 'id, fieldId, seasonLabel, cropName, status, plantingDate, harvestDate',
      field_activities: 'id, fieldId, seasonId, activityType, date',
      soil_analyses: 'id, fieldId, analysisDate',
      weather_cache: 'fieldId, fetchedAt',
      financial_records: 'id, fieldId, seasonId, activityId, soilAnalysisId, recordType, category, date',
      sync_deletions: 'key, collectionName, deletedAt',
      sync_meta: 'key, userId, collectionName',
      activity_photos: 'key, activityId, fieldId, photoId, takenAt',
    });
    this.version(7).stores({
      fields: 'id, customName, ownershipType, currentCrop, createdAt, updatedAt',
      crop_seasons: 'id, fieldId, seasonLabel, cropName, status, plantingDate, harvestDate',
      field_activities: 'id, fieldId, seasonId, activityType, date',
      soil_analyses: 'id, fieldId, analysisDate',
      weather_cache: 'fieldId, fetchedAt',
      financial_records:
        'id, fieldId, seasonId, activityId, soilAnalysisId, subsidyId, machineLogId, recordType, category, date',
      sync_deletions: 'key, collectionName, deletedAt',
      sync_meta: 'key, userId, collectionName',
      activity_photos: 'key, activityId, fieldId, photoId, takenAt',
      subsidy_records: 'id, fieldId, subsidyYear, subsidyType, status, updatedAt',
      machines: 'id, name, machineType, updatedAt',
      machine_logs: 'id, machineId, logType, date, fieldId, updatedAt',
    });
  }
}

export const db = new TarlaMetriDatabase();

export function makeActivityPhotoKey(activityId: string, photoId: string): string {
  return `${activityId}:${photoId}`;
}

/**
 * Bir işlem kaydındaki Base64 fotoğraf verilerini ayırarak `field_activities` için
 * hafif üstveri kaydı ve `activity_photos` için blob kayıtları üretir.
 */
export function dehydrateActivityPhotos(activity: FieldActivity): {
  strippedActivity: FieldActivity;
  photoEntries: ActivityPhotoBlobEntry[];
} {
  if (!activity.photos || activity.photos.length === 0) {
    return { strippedActivity: activity, photoEntries: [] };
  }

  const photoEntries: ActivityPhotoBlobEntry[] = [];
  const strippedPhotos: FieldPhoto[] = activity.photos.map((photo) => {
    if (photo.dataUrl && photo.dataUrl.length > 0) {
      photoEntries.push({
        key: makeActivityPhotoKey(activity.id, photo.id),
        activityId: activity.id,
        fieldId: activity.fieldId,
        photoId: photo.id,
        dataUrl: photo.dataUrl,
        takenAt: photo.takenAt,
        updatedAt: activity.updatedAt,
      });
    }
    return {
      ...photo,
      dataUrl: '',
    };
  });

  return {
    strippedActivity: {
      ...activity,
      photos: strippedPhotos,
    },
    photoEntries,
  };
}

/**
 * Verilen (activityId, photoId) çiftleri için fotoğraf Base64 verilerini `activity_photos`
 * tablosundan tek toplu sorguda (bulkGet) yükler.
 */
export async function loadActivityPhotoDataUrls(
  pairs: readonly { activityId: string; photoId: string }[],
  targetDb: TarlaMetriDatabase = db,
): Promise<Map<string, string>> {
  const result = new Map<string, string>();
  if (pairs.length === 0) return result;

  const uniqueKeys = Array.from(
    new Set(pairs.map((p) => makeActivityPhotoKey(p.activityId, p.photoId))),
  );
  const rows = await targetDb.activity_photos.bulkGet(uniqueKeys);
  for (const row of rows) {
    if (row && row.dataUrl) {
      result.set(row.key, row.dataUrl);
    }
  }
  return result;
}

/**
 * İşlem kayıtlarının fotoğraflarını `activity_photos` tablosundan isteğe bağlı olarak doldurur
 * (bulut senkronizasyonu, yedek alma veya tekil işlem düzenleme ekranları için).
 */
export async function hydrateActivityPhotos(
  activities: FieldActivity[],
  targetDb: TarlaMetriDatabase = db,
): Promise<FieldActivity[]> {
  const missingPairs: { activityId: string; photoId: string }[] = [];
  for (const act of activities) {
    if (!act.photos || act.photos.length === 0) continue;
    for (const photo of act.photos) {
      if (!photo.dataUrl) {
        missingPairs.push({ activityId: act.id, photoId: photo.id });
      }
    }
  }

  if (missingPairs.length === 0) return activities;
  const loadedMap = await loadActivityPhotoDataUrls(missingPairs, targetDb);

  return activities.map((act) => {
    if (!act.photos || act.photos.length === 0) return act;
    let changed = false;
    const hydratedPhotos = act.photos.map((photo) => {
      if (photo.dataUrl) return photo;
      const fromDb = loadedMap.get(makeActivityPhotoKey(act.id, photo.id));
      if (!fromDb) return photo;
      changed = true;
      return { ...photo, dataUrl: fromDb };
    });
    return changed ? { ...act, photos: hydratedPhotos } : act;
  });
}

/**
 * Bir veya daha fazla işlemi fotoğraflarını otomatik ayrıştırarak `field_activities`
 * ve `activity_photos` tablolarına yazar (senkron indirme / yedek geri yükleme / CRUD).
 */
export async function putActivitiesWithSeparatedPhotos(
  activities: FieldActivity[],
  targetDb: TarlaMetriDatabase = db,
): Promise<void> {
  if (activities.length === 0) return;

  const strippedList: FieldActivity[] = [];
  const allEntries: ActivityPhotoBlobEntry[] = [];
  const keptKeysByActivity = new Map<string, Set<string>>();

  for (const act of activities) {
    const { strippedActivity, photoEntries } = dehydrateActivityPhotos(act);
    strippedList.push(strippedActivity);
    allEntries.push(...photoEntries);
    keptKeysByActivity.set(
      act.id,
      new Set(
        (strippedActivity.photos ?? []).map((p) => makeActivityPhotoKey(act.id, p.id)),
      ),
    );
  }

  await targetDb.transaction(
    'rw',
    [targetDb.field_activities, targetDb.activity_photos],
    async () => {
      await targetDb.field_activities.bulkPut(strippedList);

      for (const [activityId, keptKeys] of keptKeysByActivity.entries()) {
        const existingKeys = (
          await targetDb.activity_photos
            .where('activityId')
            .equals(activityId)
            .primaryKeys()
        ) as string[];
        const orphanKeys = existingKeys.filter((k) => !keptKeys.has(k));
        if (orphanKeys.length > 0) {
          await targetDb.activity_photos.bulkDelete(orphanKeys);
        }
      }

      if (allEntries.length > 0) {
        await targetDb.activity_photos.bulkPut(allEntries);
      }
    },
  );
}

/**
 * Önceki sürümlerde doğrudan `field_activities` içinde gömülü kalan Base64 fotoğrafları
 * tek seferde `activity_photos` tablosuna taşır (açılış RAM kullanımını anında düşürür).
 */
export async function migrateInlineActivityPhotos(
  targetDb: TarlaMetriDatabase = db,
): Promise<number> {
  const allActivities = await targetDb.field_activities.toArray();
  const toMigrate = allActivities.filter((a) =>
    a.photos?.some((p) => Boolean(p.dataUrl && p.dataUrl.length > 0)),
  );
  if (toMigrate.length === 0) return 0;

  let migratedPhotoCount = 0;
  const strippedList: FieldActivity[] = [];
  const photoEntries: ActivityPhotoBlobEntry[] = [];

  for (const act of toMigrate) {
    const { strippedActivity, photoEntries: entries } = dehydrateActivityPhotos(act);
    strippedList.push(strippedActivity);
    photoEntries.push(...entries);
    migratedPhotoCount += entries.length;
  }

  await targetDb.transaction(
    'rw',
    [targetDb.field_activities, targetDb.activity_photos],
    async () => {
      if (photoEntries.length > 0) {
        await targetDb.activity_photos.bulkPut(photoEntries);
      }
      await targetDb.field_activities.bulkPut(strippedList);
    },
  );

  return migratedPhotoCount;
}

async function queueSyncDeletions(
  targetDb: TarlaMetriDatabase,
  collectionName: SyncableCollectionName,
  docIds: string[],
  deletedAt = new Date().toISOString(),
): Promise<void> {
  if (docIds.length === 0) return;
  const entries: SyncDeletionEntry[] = docIds.map((docId) => ({
    key: `${collectionName}:${docId}`,
    collectionName,
    docId,
    deletedAt,
  }));
  await targetDb.sync_deletions.bulkPut(entries);
}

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
  await targetDb.fields.bulkPut(newFields.map(sanitizeFieldRecord));
}

export async function updateFieldRecord(
  updated: Field,
  targetDb: TarlaMetriDatabase = db,
): Promise<void> {
  await targetDb.fields.put(
    sanitizeFieldRecord({
      ...updated,
      updatedAt: new Date().toISOString(),
    }),
  );
}

/**
 * Bir tarlayı ve ona bağlı tüm sezon, tarımsal işlem, toprak analizi ve hava önbellek
 * kayıtlarını atomik bir işlemle (transaction) siler.
 */
async function clearFieldWeatherAndSatelliteCache(
  targetDb: TarlaMetriDatabase,
  fieldId: string,
): Promise<void> {
  await targetDb.weather_cache.delete(fieldId);
  const prefixes = [
    `rain:${fieldId}:`,
    `ndvi_stat:${fieldId}:`,
    `ndvi_stat_ndmi:${fieldId}:`,
    `ndvi_stat_ndre:${fieldId}:`,
    `ndvi_stat_v2:${fieldId}:`,
    `ndvi_stat_v2_ndmi:${fieldId}:`,
    `ndvi_stat_v2_ndre:${fieldId}:`,
    `ndvi_scl:${fieldId}:`,
  ];
  for (const prefix of prefixes) {
    await targetDb.weather_cache.where('fieldId').startsWith(prefix).delete();
  }
}

export async function deleteFieldCascade(
  fieldId: string,
  targetDb: TarlaMetriDatabase = db,
): Promise<void> {
  const deletedAt = new Date().toISOString();
  const removedStorageUrls: string[] = [];
  await targetDb.transaction(
    'rw',
    [
      targetDb.fields,
      targetDb.crop_seasons,
      targetDb.field_activities,
      targetDb.activity_photos,
      targetDb.soil_analyses,
      targetDb.weather_cache,
      targetDb.financial_records,
      targetDb.sync_deletions,
    ],
    async () => {
      const seasonIds = (
        await targetDb.crop_seasons.where('fieldId').equals(fieldId).primaryKeys()
      ) as string[];
      const fieldActivities = await targetDb.field_activities
        .where('fieldId')
        .equals(fieldId)
        .toArray();
      const activityIds = fieldActivities.map((a) => a.id);
      for (const act of fieldActivities) {
        for (const p of act.photos ?? []) {
          if (p.storageUrl) removedStorageUrls.push(p.storageUrl);
        }
      }
      const soilIds = (
        await targetDb.soil_analyses.where('fieldId').equals(fieldId).primaryKeys()
      ) as string[];
      const financeIds = (
        await targetDb.financial_records.where('fieldId').equals(fieldId).primaryKeys()
      ) as string[];

      await targetDb.fields.delete(fieldId);
      await targetDb.crop_seasons.where('fieldId').equals(fieldId).delete();
      await targetDb.field_activities.where('fieldId').equals(fieldId).delete();
      await targetDb.activity_photos.where('fieldId').equals(fieldId).delete();
      await targetDb.soil_analyses.where('fieldId').equals(fieldId).delete();
      await clearFieldWeatherAndSatelliteCache(targetDb, fieldId);
      await targetDb.financial_records.where('fieldId').equals(fieldId).delete();

      await queueSyncDeletions(targetDb, 'fields', [fieldId], deletedAt);
      await queueSyncDeletions(targetDb, 'crop_seasons', seasonIds, deletedAt);
      await queueSyncDeletions(targetDb, 'field_activities', activityIds, deletedAt);
      await queueSyncDeletions(targetDb, 'soil_analyses', soilIds, deletedAt);
      await queueSyncDeletions(targetDb, 'financial_records', financeIds, deletedAt);
    },
  );

  if (targetDb === db && removedStorageUrls.length > 0) {
    void deleteCloudPhotosBestEffort(removedStorageUrls);
  }
}

/**
 * Bir tarlayı atomik bir işlemle (transaction) tam olarak 2 parçaya (A ve B) böler.
 * Orijinal tarla zaten silinmişse hiçbir kayıt eklemez (çift tıklama / StrictMode koruması).
 * Her iki parçada da tekrar birleştirebilmek için `splitMeta` saklanır.
 */
export async function splitFieldRecord(
  originalFieldId: string,
  partA: PolygonGeometry,
  partB: PolygonGeometry,
  targetDb: TarlaMetriDatabase = db,
): Promise<[Field, Field] | null> {
  const now = new Date().toISOString();

  return targetDb.transaction(
    'rw',
    [
      targetDb.fields,
      targetDb.crop_seasons,
      targetDb.field_activities,
      targetDb.activity_photos,
      targetDb.soil_analyses,
      targetDb.weather_cache,
      targetDb.financial_records,
      targetDb.sync_deletions,
    ],
    async () => {
      const original = await targetDb.fields.get(originalFieldId);
      if (!original) return null;

      const splitGroupId = `split-${createUuid()}`;
      const splitMeta = {
        splitGroupId,
        originalName: original.customName,
        originalGeometryJson: JSON.stringify(original.geometry),
      };

      const baseSplitName = clampRequiredString(
        original.customName,
        CLOUD_SCHEMA_LIMITS.FIELD_NAME_MAX - 4,
        'Tarla',
      );

      const fieldA: Field = sanitizeFieldRecord({
        ...original,
        id: `field-${createUuid()}`,
        customName: `${baseSplitName} (A)`,
        geometry: partA,
        calculatedAreaDekar: calculateAreaDekar(partA),
        center: calculateCenter(partA),
        splitMeta,
        createdAt: now,
        updatedAt: now,
      });

      const fieldB: Field = sanitizeFieldRecord({
        ...original,
        id: `field-${createUuid()}`,
        customName: `${baseSplitName} (B)`,
        geometry: partB,
        calculatedAreaDekar: calculateAreaDekar(partB),
        center: calculateCenter(partB),
        splitMeta,
        createdAt: now,
        updatedAt: now,
      });

      const seasonIds = (
        await targetDb.crop_seasons.where('fieldId').equals(originalFieldId).primaryKeys()
      ) as string[];
      const activityIds = (
        await targetDb.field_activities.where('fieldId').equals(originalFieldId).primaryKeys()
      ) as string[];
      const soilIds = (
        await targetDb.soil_analyses.where('fieldId').equals(originalFieldId).primaryKeys()
      ) as string[];
      const financeIds = (
        await targetDb.financial_records.where('fieldId').equals(originalFieldId).primaryKeys()
      ) as string[];

      await targetDb.fields.delete(originalFieldId);
      await targetDb.crop_seasons.where('fieldId').equals(originalFieldId).delete();
      await targetDb.field_activities.where('fieldId').equals(originalFieldId).delete();
      await targetDb.activity_photos.where('fieldId').equals(originalFieldId).delete();
      await targetDb.soil_analyses.where('fieldId').equals(originalFieldId).delete();
      await clearFieldWeatherAndSatelliteCache(targetDb, originalFieldId);
      await targetDb.financial_records.where('fieldId').equals(originalFieldId).delete();

      await targetDb.fields.bulkPut([fieldA, fieldB]);

      await queueSyncDeletions(targetDb, 'fields', [originalFieldId], now);
      await queueSyncDeletions(targetDb, 'crop_seasons', seasonIds, now);
      await queueSyncDeletions(targetDb, 'field_activities', activityIds, now);
      await queueSyncDeletions(targetDb, 'soil_analyses', soilIds, now);
      await queueSyncDeletions(targetDb, 'financial_records', financeIds, now);

      return [fieldA, fieldB] as [Field, Field];
    },
  );
}

/**
 * Daha önce 2'ye bölünmüş iki tarla parçasını atomik bir işlemle tekrar tek bir tarlada birleştirir.
 * - `splitMeta` varsa orijinal geometri ve isim birebir geri yüklenir.
 * - Eski sürümlerde bölünmüş (A)/(B) tarlalar için ortak kenar üzerinden geometrik birleştirme yapılır.
 * - Her iki parçaya ait sezon, işlem, toprak analizi ve gelir-gider kayıtları veri kaybı olmadan
 *   birleştirilen tarlaya aktarılır.
 */
export async function mergeSplitFieldsRecord(
  fieldAId: string,
  fieldBId: string,
  targetDb: TarlaMetriDatabase = db,
): Promise<Field | null> {
  if (!fieldAId || !fieldBId || fieldAId === fieldBId) return null;
  const now = new Date().toISOString();

  return targetDb.transaction(
    'rw',
    [
      targetDb.fields,
      targetDb.crop_seasons,
      targetDb.field_activities,
      targetDb.activity_photos,
      targetDb.soil_analyses,
      targetDb.weather_cache,
      targetDb.financial_records,
      targetDb.sync_deletions,
    ],
    async () => {
      const fieldA = await targetDb.fields.get(fieldAId);
      const fieldB = await targetDb.fields.get(fieldBId);
      if (!fieldA || !fieldB) return null;

      let mergedGeometry: Geometry | null = null;
      let mergedName = stripSplitSuffix(fieldA.customName) || fieldA.customName;

      if (
        fieldA.splitMeta?.splitGroupId &&
        fieldA.splitMeta.splitGroupId === fieldB.splitMeta?.splitGroupId &&
        fieldA.splitMeta.originalGeometryJson
      ) {
        try {
          const parsed = JSON.parse(fieldA.splitMeta.originalGeometryJson) as Geometry;
          if (parsed && (parsed.type === 'Polygon' || parsed.type === 'MultiPolygon')) {
            mergedGeometry = parsed;
            mergedName = fieldA.splitMeta.originalName || mergedName;
          }
        } catch {
          mergedGeometry = null;
        }
      }

      if (!mergedGeometry) {
        mergedGeometry = mergeAdjacentPolygons(fieldA.geometry, fieldB.geometry);
      }
      if (!mergedGeometry) return null;

      const mergedId = `field-${createUuid()}`;

      // Her iki parçaya ait tüm ilişkili kayıtları birleştirilen tarlaya taşı
      const [seasonsA, seasonsB] = await Promise.all([
        targetDb.crop_seasons.where('fieldId').equals(fieldAId).toArray(),
        targetDb.crop_seasons.where('fieldId').equals(fieldBId).toArray(),
      ]);
      const allSeasons = [...seasonsA, ...seasonsB];
      if (allSeasons.length > 0) {
        await targetDb.crop_seasons.bulkPut(
          allSeasons.map((s) => ({ ...s, fieldId: mergedId, updatedAt: now })),
        );
      }

      const [actsA, actsB] = await Promise.all([
        targetDb.field_activities.where('fieldId').equals(fieldAId).toArray(),
        targetDb.field_activities.where('fieldId').equals(fieldBId).toArray(),
      ]);
      const allActs = [...actsA, ...actsB];
      if (allActs.length > 0) {
        await targetDb.field_activities.bulkPut(
          allActs.map((a) => ({ ...a, fieldId: mergedId, updatedAt: now })),
        );
      }

      const [photosA, photosB] = await Promise.all([
        targetDb.activity_photos.where('fieldId').equals(fieldAId).toArray(),
        targetDb.activity_photos.where('fieldId').equals(fieldBId).toArray(),
      ]);
      const allPhotoBlobs = [...photosA, ...photosB];
      if (allPhotoBlobs.length > 0) {
        await targetDb.activity_photos.bulkPut(
          allPhotoBlobs.map((p) => ({ ...p, fieldId: mergedId, updatedAt: now })),
        );
      }

      const [soilsA, soilsB] = await Promise.all([
        targetDb.soil_analyses.where('fieldId').equals(fieldAId).toArray(),
        targetDb.soil_analyses.where('fieldId').equals(fieldBId).toArray(),
      ]);
      const allSoils = [...soilsA, ...soilsB];
      if (allSoils.length > 0) {
        await targetDb.soil_analyses.bulkPut(
          allSoils.map((s) => ({ ...s, fieldId: mergedId, updatedAt: now })),
        );
      }

      const [finA, finB] = await Promise.all([
        targetDb.financial_records.where('fieldId').equals(fieldAId).toArray(),
        targetDb.financial_records.where('fieldId').equals(fieldBId).toArray(),
      ]);
      const allFins = [...finA, ...finB];
      if (allFins.length > 0) {
        await targetDb.financial_records.bulkPut(
          allFins.map((f) => ({ ...f, fieldId: mergedId, updatedAt: now })),
        );
      }

      const latestActiveSeason = allSeasons
        .filter((s) => s.status === 'active')
        .sort((a, b) => b.plantingDate.localeCompare(a.plantingDate))[0];

      const { splitMeta: _removedSplitMeta, ...baseField } = fieldA;
      void _removedSplitMeta;

      const mergedField: Field = {
        ...baseField,
        id: mergedId,
        customName: mergedName,
        currentCrop:
          latestActiveSeason?.cropName ?? fieldA.currentCrop ?? fieldB.currentCrop,
        geometry: mergedGeometry,
        calculatedAreaDekar: calculateAreaDekar(mergedGeometry),
        center: calculateCenter(mergedGeometry),
        createdAt: now,
        updatedAt: now,
      };

      await targetDb.fields.bulkDelete([fieldAId, fieldBId]);
      await clearFieldWeatherAndSatelliteCache(targetDb, fieldAId);
      await clearFieldWeatherAndSatelliteCache(targetDb, fieldBId);
      await targetDb.fields.put(mergedField);
      await queueSyncDeletions(targetDb, 'fields', [fieldAId, fieldBId], now);

      return mergedField;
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
  plantingCost?: number;
  notes?: string;
  baseFertilizer?: {
    fertilizerType: string;
    amount: number;
    amountMode: 'total' | 'perDekar';
    unit: 'kg' | 'litre' | 'ton';
    cost?: number;
  };
}

/**
 * Seçili tarlada ekim dönemi (sezon) kaydeder:
 * 1. Eklenen ekim tarihi tarladaki mevcut sezonlardan daha eskiyse geçmiş sezon
 *    ('harvested') olarak kaydedilir; haritadaki güncel ekili ürün değiştirilmez.
 * 2. Eklenen ekim tarihi en güncel ise önceki aktif sezonlar arşivlenir ve
 *    tarlanın currentCrop (ve komşu değilse renk) bilgisi güncellenir.
 * 3. Zaman çizelgesi için 'planting' (Ekim) işlemi + varsa ekim gideri kaydedilir.
 * 4. "Ekimle birlikte taban gübresi attım" seçildiyse bağlı gübreleme işlemi ve gideri de kaydedilir.
 */
export async function startNewCropSeason(
  input: StartCropSeasonInput,
  targetDb: TarlaMetriDatabase = db,
): Promise<CropSeason> {
  const nowMs = Date.now();
  const now = new Date(nowMs).toISOString();
  const cleanCropName = clampRequiredString(
    input.cropName,
    CLOUD_SCHEMA_LIMITS.CROP_NAME_MAX,
    'Ürün',
  );
  const cleanPlantingDate = normalizeDateOnlyString(input.plantingDate);

  let createdSeason!: CropSeason;

  await targetDb.transaction(
    'rw',
    [
      targetDb.fields,
      targetDb.crop_seasons,
      targetDb.field_activities,
      targetDb.financial_records,
    ],
    async () => {
      const existingSeasons = await targetDb.crop_seasons
        .where('fieldId')
        .equals(input.fieldId)
        .toArray();

      // Daha yeni bir ekim tarihli sezon zaten varsa bu kayıt geçmiş sezon olarak eklenmeli
      const hasNewerSeason = existingSeasons.some(
        (s) => s.plantingDate.slice(0, 10) > cleanPlantingDate,
      );

      const newSeason: CropSeason = sanitizeCropSeasonRecord({
        id: createUuid(),
        fieldId: input.fieldId,
        seasonLabel: input.seasonLabel.trim(),
        cropName: cleanCropName,
        variety: input.variety?.trim() || undefined,
        plantingDate: cleanPlantingDate,
        seedAmountKgPerDekar:
          input.seedAmountKgPerDekar !== undefined && input.seedAmountKgPerDekar > 0
            ? input.seedAmountKgPerDekar
            : undefined,
        status: hasNewerSeason ? 'harvested' : 'active',
        createdAt: now,
        updatedAt: now,
      });
      createdSeason = newSeason;

      if (!hasNewerSeason) {
        // Önceki aktif sezonları arşivle
        const activeSeasons = existingSeasons.filter((s) => s.status === 'active');
        for (const prev of activeSeasons) {
          await targetDb.crop_seasons.put({
            ...prev,
            status: 'harvested',
            updatedAt: now,
          });
        }
      }

      await targetDb.crop_seasons.put(newSeason);

      // Tarlanın güncel ürününü yalnızca yeni ekim en güncel sezonsa güncelle
      const field = await targetDb.fields.get(input.fieldId);
      if (field && !hasNewerSeason) {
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

      const validPlantingCost =
        input.plantingCost !== undefined &&
        Number.isFinite(input.plantingCost) &&
        input.plantingCost > 0
          ? Math.round(input.plantingCost * 100) / 100
          : undefined;

      const plantingActivity: FieldActivity = sanitizeActivityRecord({
        id: createUuid(),
        fieldId: input.fieldId,
        seasonId: newSeason.id,
        activityType: 'planting',
        date: cleanPlantingDate,
        cost: validPlantingCost,
        notes: combinedNotes,
        createdAt: now,
        updatedAt: now,
      });
      await targetDb.field_activities.put(plantingActivity);

      if (validPlantingCost) {
        await targetDb.financial_records.put({
          id: createUuid(),
          fieldId: input.fieldId,
          seasonId: newSeason.id,
          activityId: plantingActivity.id,
          recordType: 'expense',
          category: mapActivityTypeToExpenseCategory('planting'),
          date: cleanPlantingDate,
          amountTry: validPlantingCost,
          notes: `${cleanCropName} ekimi (${newSeason.seasonLabel})`,
          createdAt: now,
          updatedAt: now,
        });
      }

      // Ekimle birlikte taban gübresi girildiyse gübreleme işlemini ve giderini de ekle
      if (
        input.baseFertilizer &&
        input.baseFertilizer.fertilizerType.trim() &&
        Number.isFinite(input.baseFertilizer.amount) &&
        input.baseFertilizer.amount > 0
      ) {
        const fert = input.baseFertilizer;
        const areaDekar = field?.calculatedAreaDekar ?? 0;
        const totalAmount =
          fert.amountMode === 'perDekar'
            ? calculateTotalFromPerDekar(fert.amount, areaDekar)
            : Math.round(fert.amount * 100) / 100;
        const amountPerDekar =
          fert.amountMode === 'perDekar'
            ? Math.round(fert.amount * 100) / 100
            : calculateAmountPerDekar(totalAmount, areaDekar);

        const validFertCost =
          fert.cost !== undefined && Number.isFinite(fert.cost) && fert.cost > 0
            ? Math.round(fert.cost * 100) / 100
            : undefined;

        const fertNow = new Date(nowMs + 1).toISOString();
        const fertActivity: FieldActivity = {
          id: createUuid(),
          fieldId: input.fieldId,
          seasonId: newSeason.id,
          activityType: 'fertilizer',
          date: cleanPlantingDate,
          fertilizerDetails: {
            fertilizerType: fert.fertilizerType.trim(),
            applicationStage: 'Taban Gübresi',
            totalAmount,
            unit: fert.unit,
            amountPerDekar,
          },
          cost: validFertCost,
          notes: `Ekimle birlikte taban gübresi (${cleanCropName})`,
          createdAt: fertNow,
          updatedAt: fertNow,
        };
        await targetDb.field_activities.put(fertActivity);

        if (validFertCost) {
          await targetDb.financial_records.put({
            id: createUuid(),
            fieldId: input.fieldId,
            seasonId: newSeason.id,
            activityId: fertActivity.id,
            recordType: 'expense',
            category: mapActivityTypeToExpenseCategory('fertilizer'),
            date: cleanPlantingDate,
            amountTry: validFertCost,
            quantity: totalAmount,
            unit: fert.unit,
            notes: `${fert.fertilizerType.trim()} — Ekimle birlikte taban gübresi`,
            createdAt: fertNow,
            updatedAt: fertNow,
          });
        }
      }
    },
  );

  return createdSeason;
}

/**
 * Bir tarlanın `currentCrop` alanını mevcut `crop_seasons` kayıtlarına göre yeniden hesaplar:
 * - Aktif (`status === 'active'`) bir sezon varsa en güncel aktif sezonun ürünü atanır.
 * - Tüm sezonlar hasat edilmişse veya hiç sezon kalmadıysa tarla boş (`currentCrop: undefined`) olur.
 */
async function recalculateFieldCurrentCrop(
  fieldId: string,
  targetDb: TarlaMetriDatabase,
  now: string,
): Promise<void> {
  const field = await targetDb.fields.get(fieldId);
  if (!field) return;

  const activeSeasons = (
    await targetDb.crop_seasons
      .where('fieldId')
      .equals(fieldId)
      .filter((s) => s.status === 'active')
      .toArray()
  ).sort((a, b) => {
    const dateCmp = b.plantingDate.localeCompare(a.plantingDate);
    if (dateCmp !== 0) return dateCmp;
    return b.createdAt.localeCompare(a.createdAt);
  });

  const latestActive = activeSeasons[0];
  const nextCrop = latestActive?.cropName;
  const nextColor =
    nextCrop && field.ownershipType !== 'neighbor'
      ? getCropColor(nextCrop)
      : field.color;

  if (field.currentCrop !== nextCrop || field.color !== nextColor) {
    await targetDb.fields.put({
      ...field,
      currentCrop: nextCrop,
      color: nextColor,
      updatedAt: now,
    });
  }
}

/**
 * Bir ekim sezonu silindiğinde, daha önce yalnızca yeni ekim yüzünden otomatik arşivlenmiş
 * (gerçekten hasat edilmemiş) en son önceki sezon varsa onu tekrar 'active' durumuna çeker.
 */
async function restoreLatestUnharvestedSeasonIfNeeded(
  fieldId: string,
  targetDb: TarlaMetriDatabase,
  now: string,
): Promise<void> {
  const remainingSeasons = (
    await targetDb.crop_seasons.where('fieldId').equals(fieldId).toArray()
  ).sort((a, b) => {
    const dateCmp = b.plantingDate.localeCompare(a.plantingDate);
    if (dateCmp !== 0) return dateCmp;
    return b.createdAt.localeCompare(a.createdAt);
  });

  if (remainingSeasons.length === 0) return;
  if (remainingSeasons.some((s) => s.status === 'active')) return;

  const latest = remainingSeasons[0];
  const hasHarvestActivity =
    (await targetDb.field_activities
      .where('seasonId')
      .equals(latest.id)
      .filter((a) => a.activityType === 'harvest')
      .count()) > 0;

  const wasActuallyHarvested =
    Boolean(latest.harvestDate) ||
    latest.totalYieldKg !== undefined ||
    hasHarvestActivity;

  if (!wasActuallyHarvested) {
    await targetDb.crop_seasons.put({
      ...latest,
      status: 'active',
      updatedAt: now,
    });
  }
}

export async function deleteCropSeason(
  seasonId: string,
  targetDb: TarlaMetriDatabase = db,
): Promise<void> {
  const deletedAt = new Date().toISOString();
  const removedStorageUrls: string[] = [];
  await targetDb.transaction(
    'rw',
    [
      targetDb.fields,
      targetDb.crop_seasons,
      targetDb.field_activities,
      targetDb.activity_photos,
      targetDb.financial_records,
      targetDb.sync_deletions,
    ],
    async () => {
      const season = await targetDb.crop_seasons.get(seasonId);
      if (!season) return;

      const seasonActivities = await targetDb.field_activities
        .where('seasonId')
        .equals(seasonId)
        .toArray();
      const activityIds = seasonActivities.map((a) => a.id);
      for (const act of seasonActivities) {
        for (const p of act.photos ?? []) {
          if (p.storageUrl) removedStorageUrls.push(p.storageUrl);
        }
      }
      const financeIds = (
        await targetDb.financial_records.where('seasonId').equals(seasonId).primaryKeys()
      ) as string[];

      await targetDb.crop_seasons.delete(seasonId);
      await targetDb.field_activities.where('seasonId').equals(seasonId).delete();
      if (activityIds.length > 0) {
        await targetDb.activity_photos.where('activityId').anyOf(activityIds).delete();
      }
      if (financeIds.length > 0) {
        await targetDb.financial_records.bulkDelete(financeIds);
      }

      await queueSyncDeletions(targetDb, 'crop_seasons', [seasonId], deletedAt);
      await queueSyncDeletions(targetDb, 'field_activities', activityIds, deletedAt);
      await queueSyncDeletions(targetDb, 'financial_records', financeIds, deletedAt);

      if (season.status === 'active') {
        await restoreLatestUnharvestedSeasonIfNeeded(season.fieldId, targetDb, deletedAt);
      }
      await recalculateFieldCurrentCrop(season.fieldId, targetDb, deletedAt);
    },
  );

  if (targetDb === db && removedStorageUrls.length > 0) {
    void deleteCloudPhotosBestEffort(removedStorageUrls);
  }
}

export interface RecordActivityInput {
  fieldIds: string[];
  activityType: 'fertilizer' | 'pesticide' | 'irrigation' | 'tillage' | 'observation';
  date: string;
  cost?: number;
  notes?: string;
  photos?: FieldPhoto[];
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
  tillage?: {
    equipment?: string;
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
      targetDb.activity_photos,
      targetDb.financial_records,
      targetDb.sync_deletions,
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

        const activity: FieldActivity = sanitizeActivityRecord({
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
          tillageDetails:
            input.activityType === 'tillage' && input.tillage?.equipment?.trim()
              ? {
                  equipment: input.tillage.equipment.trim(),
                }
              : undefined,
          cost: dist?.costShare,
          notes: input.notes?.trim() || undefined,
          photos:
            input.photos && input.photos.length > 0
              ? input.photos.slice(0, 3)
              : undefined,
          createdAt: now,
          updatedAt: now,
        });

        const { strippedActivity, photoEntries } = dehydrateActivityPhotos(activity);
        await targetDb.field_activities.put(strippedActivity);
        if (photoEntries.length > 0) {
          await targetDb.activity_photos.bulkPut(photoEntries);
        }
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
  salePricePerKgTry?: number;
  recordLeaseExpense?: boolean;
  cost?: number;
  notes?: string;
  photos?: FieldPhoto[];
}

/**
 * Bir tarlanın hasat ve verim kaydını oluşturur; ilgili aktif sezonu otomatik
 * 'harvested' (Hasat Edildi) durumuna çekerek verim özetiyle arşivler.
 * Kg satış fiyatı girildiyse otomatik gelir kaydı da oluşturur.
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
      targetDb.activity_photos,
      targetDb.financial_records,
      targetDb.sync_deletions,
    ],
    async () => {
      const field = await targetDb.fields.get(input.fieldId);
      if (!field) return;

      const { totalYieldKg, yieldPerDekarKg } = calculateHarvestYield(
        input.amount,
        input.unit,
        field.calculatedAreaDekar,
      );
      const salePricePerKgTry =
        input.salePricePerKgTry !== undefined &&
        Number.isFinite(input.salePricePerKgTry) &&
        input.salePricePerKgTry > 0
          ? Math.round(input.salePricePerKgTry * 100) / 100
          : undefined;
      const totalRevenueTry = calculateHarvestRevenue(totalYieldKg, salePricePerKgTry);
      const leaseSplit = calculateHarvestLeaseSplit(field, totalYieldKg, totalRevenueTry);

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
          salePricePerKgTry: salePricePerKgTry ?? season.salePricePerKgTry,
          totalRevenueTry: totalRevenueTry ?? season.totalRevenueTry,
          leaseType: leaseSplit?.leaseType ?? season.leaseType,
          landlordSharePercent: leaseSplit?.landlordSharePercent ?? season.landlordSharePercent,
          landlordShareKg: leaseSplit?.landlordShareKg ?? season.landlordShareKg,
          landlordShareTry: leaseSplit?.landlordShareTry ?? season.landlordShareTry,
          farmerNetYieldKg: leaseSplit?.farmerNetYieldKg ?? season.farmerNetYieldKg,
          farmerNetRevenueTry: leaseSplit?.farmerNetRevenueTry ?? season.farmerNetRevenueTry,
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
          salePricePerKgTry,
          totalRevenueTry,
          leaseType: leaseSplit?.leaseType,
          landlordSharePercent: leaseSplit?.landlordSharePercent,
          landlordShareKg: leaseSplit?.landlordShareKg,
          landlordShareTry: leaseSplit?.landlordShareTry,
          farmerNetYieldKg: leaseSplit?.farmerNetYieldKg,
          farmerNetRevenueTry: leaseSplit?.farmerNetRevenueTry,
          status: 'harvested',
          createdAt: now,
          updatedAt: now,
        };
      }

      await targetDb.crop_seasons.put(season);
      // Hasat sonrası tarla boş durumuna geçsin (yeni ekime kadar ürün ekili görünmesin)
      await recalculateFieldCurrentCrop(field.id, targetDb, now);

      const activity: FieldActivity = sanitizeActivityRecord({
        id: createUuid(),
        fieldId: field.id,
        seasonId: season.id,
        activityType: 'harvest',
        date: input.harvestDate,
        harvestDetails: {
          totalYieldKg,
          yieldPerDekarKg,
          moistureOrQuality: input.moistureOrQuality?.trim() || undefined,
          salePricePerKgTry,
          totalRevenueTry,
          leaseType: leaseSplit?.leaseType,
          landlordSharePercent: leaseSplit?.landlordSharePercent,
          landlordShareKg: leaseSplit?.landlordShareKg,
          landlordShareTry: leaseSplit?.landlordShareTry,
          farmerNetYieldKg: leaseSplit?.farmerNetYieldKg,
          farmerNetRevenueTry: leaseSplit?.farmerNetRevenueTry,
        },
        cost: input.cost && input.cost > 0 ? input.cost : undefined,
        notes: input.notes?.trim() || undefined,
        photos:
          input.photos && input.photos.length > 0
            ? input.photos.slice(0, 3)
            : undefined,
        createdAt: now,
        updatedAt: now,
      });

      const { strippedActivity: strippedHarvest, photoEntries: harvestPhotoEntries } =
        dehydrateActivityPhotos(activity);
      await targetDb.field_activities.put(strippedHarvest);
      if (harvestPhotoEntries.length > 0) {
        await targetDb.activity_photos.bulkPut(harvestPhotoEntries);
      }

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

      if (totalRevenueTry && totalRevenueTry > 0 && salePricePerKgTry) {
        await targetDb.financial_records.put({
          id: createUuid(),
          fieldId: field.id,
          seasonId: season.id,
          activityId: activity.id,
          recordType: 'income',
          category: 'Ürün Satışı',
          date: activity.date,
          amountTry: totalRevenueTry,
          quantity: totalYieldKg,
          unit: 'kg',
          unitPriceTry: salePricePerKgTry,
          notes: activity.notes
            ? `Hasat satışı (${season.cropName}): ${activity.notes}`
            : `Hasat satışı (${season.cropName}) — Otomatik gelir`,
          createdAt: now,
          updatedAt: now,
        });
      }

      if (
        input.recordLeaseExpense !== false &&
        leaseSplit?.landlordShareTry &&
        leaseSplit.landlordShareTry > 0
      ) {
        await targetDb.financial_records.put({
          id: createUuid(),
          fieldId: field.id,
          seasonId: season.id,
          activityId: activity.id,
          recordType: 'expense',
          category: 'Kira (İcar)',
          date: activity.date,
          amountTry: leaseSplit.landlordShareTry,
          quantity: leaseSplit.landlordShareKg,
          unit: leaseSplit.landlordShareKg ? 'kg' : undefined,
          unitPriceTry: leaseSplit.landlordShareKg ? salePricePerKgTry : undefined,
          counterparty: leaseSplit.landlordName,
          notes:
            leaseSplit.leaseType === 'crop_share'
              ? `Ortaklık payı (%${leaseSplit.landlordSharePercent}) — Hasat kaydından otomatik`
              : 'Yıllık sabit icar kirası — Hasat kaydından otomatik',
          createdAt: now,
          updatedAt: now,
        });
      }

      result = { activity, season };
    },
  );

  return result;
}

export interface UpdateActivityInput {
  id: string;
  fieldId: string;
  activityType: ActivityType;
  date: string;
  cost?: number;
  notes?: string;
  photos?: FieldPhoto[];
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
  harvest?: {
    amount: number;
    unit: 'kg' | 'ton';
    moistureOrQuality?: string;
    salePricePerKgTry?: number;
    recordLeaseExpense?: boolean;
  };
  tillage?: {
    equipment?: string;
  };
}

/**
 * Mevcut bir tarımsal işlem kaydını günceller; bağlı sezon verilerini (hasat/ekim)
 * ve otomatik oluşturulmuş finans (gider/gelir) kayıtlarını senkronize eder.
 */
export async function updateFieldActivity(
  input: UpdateActivityInput,
  targetDb: TarlaMetriDatabase = db,
): Promise<FieldActivity | null> {
  const now = new Date().toISOString();
  let updatedActivity: FieldActivity | null = null;

  await targetDb.transaction(
    'rw',
    [
      targetDb.fields,
      targetDb.crop_seasons,
      targetDb.field_activities,
      targetDb.activity_photos,
      targetDb.financial_records,
      targetDb.sync_deletions,
    ],
    async () => {
      const existing = await targetDb.field_activities.get(input.id);
      if (!existing) return;

      const field = await targetDb.fields.get(input.fieldId);
      if (!field) return;

      let seasonId = existing.seasonId;
      if (existing.fieldId !== field.id) {
        const activeSeason = await targetDb.crop_seasons
          .where('fieldId')
          .equals(field.id)
          .filter((s) => s.status === 'active')
          .first();
        seasonId = activeSeason?.id;
      }

      const validCost =
        input.cost !== undefined && Number.isFinite(input.cost) && input.cost > 0
          ? Math.round(input.cost * 100) / 100
          : undefined;
      const cleanNotes = input.notes?.trim() || undefined;

      let fertilizerDetails = existing.fertilizerDetails;
      let pesticideDetails = existing.pesticideDetails;
      let harvestDetails = existing.harvestDetails;
      let tillageDetails = existing.tillageDetails;

      if (input.activityType === 'fertilizer' && input.fertilizer) {
        const totalAmount =
          input.fertilizer.amountMode === 'perDekar'
            ? calculateTotalFromPerDekar(
                input.fertilizer.amount,
                field.calculatedAreaDekar,
              )
            : Math.round(input.fertilizer.amount * 100) / 100;
        const amountPerDekar =
          input.fertilizer.amountMode === 'perDekar'
            ? Math.round(input.fertilizer.amount * 100) / 100
            : calculateAmountPerDekar(totalAmount, field.calculatedAreaDekar);

        fertilizerDetails = {
          fertilizerType: input.fertilizer.fertilizerType.trim(),
          applicationStage: input.fertilizer.applicationStage,
          totalAmount,
          unit: input.fertilizer.unit,
          amountPerDekar,
        };
        pesticideDetails = undefined;
        harvestDetails = undefined;
        tillageDetails = undefined;
      } else if (input.activityType === 'pesticide' && input.pesticide) {
        pesticideDetails = {
          productName: input.pesticide.productName.trim(),
          category: input.pesticide.category,
          targetPest: input.pesticide.targetPest?.trim() || undefined,
          dosagePerDekar: input.pesticide.dosagePerDekar?.trim() || undefined,
          totalWaterLitre:
            input.pesticide.totalWaterLitre && input.pesticide.totalWaterLitre > 0
              ? Math.round(input.pesticide.totalWaterLitre * 10) / 10
              : undefined,
          phiDays:
            input.pesticide.phiDays && input.pesticide.phiDays > 0
              ? Math.ceil(input.pesticide.phiDays)
              : undefined,
        };
        fertilizerDetails = undefined;
        harvestDetails = undefined;
        tillageDetails = undefined;
      } else if (input.activityType === 'harvest' && input.harvest) {
        const { totalYieldKg, yieldPerDekarKg } = calculateHarvestYield(
          input.harvest.amount,
          input.harvest.unit,
          field.calculatedAreaDekar,
        );
        const salePricePerKgTry =
          input.harvest.salePricePerKgTry !== undefined &&
          Number.isFinite(input.harvest.salePricePerKgTry) &&
          input.harvest.salePricePerKgTry > 0
            ? Math.round(input.harvest.salePricePerKgTry * 100) / 100
            : undefined;
        const totalRevenueTry = calculateHarvestRevenue(totalYieldKg, salePricePerKgTry);
        const leaseSplit = calculateHarvestLeaseSplit(
          field,
          totalYieldKg,
          totalRevenueTry,
        );

        harvestDetails = {
          totalYieldKg,
          yieldPerDekarKg,
          moistureOrQuality: input.harvest.moistureOrQuality?.trim() || undefined,
          salePricePerKgTry,
          totalRevenueTry,
          leaseType: leaseSplit?.leaseType,
          landlordSharePercent: leaseSplit?.landlordSharePercent,
          landlordShareKg: leaseSplit?.landlordShareKg,
          landlordShareTry: leaseSplit?.landlordShareTry,
          farmerNetYieldKg: leaseSplit?.farmerNetYieldKg,
          farmerNetRevenueTry: leaseSplit?.farmerNetRevenueTry,
        };
        fertilizerDetails = undefined;
        pesticideDetails = undefined;
        tillageDetails = undefined;

        if (seasonId) {
          const season = await targetDb.crop_seasons.get(seasonId);
          if (season) {
            await targetDb.crop_seasons.put({
              ...season,
              harvestDate: input.date,
              totalYieldKg,
              yieldPerDekarKg,
              moistureOrQuality: input.harvest.moistureOrQuality?.trim() || undefined,
              salePricePerKgTry,
              totalRevenueTry,
              leaseType: leaseSplit?.leaseType,
              landlordSharePercent: leaseSplit?.landlordSharePercent,
              landlordShareKg: leaseSplit?.landlordShareKg,
              landlordShareTry: leaseSplit?.landlordShareTry,
              farmerNetYieldKg: leaseSplit?.farmerNetYieldKg,
              farmerNetRevenueTry: leaseSplit?.farmerNetRevenueTry,
              updatedAt: now,
            });
          }
        }
      } else {
        fertilizerDetails = undefined;
        pesticideDetails = undefined;
        harvestDetails = undefined;
        tillageDetails =
          input.activityType === 'tillage' && input.tillage?.equipment?.trim()
            ? { equipment: input.tillage.equipment.trim() }
            : undefined;

        if (input.activityType === 'planting' && seasonId) {
          const season = await targetDb.crop_seasons.get(seasonId);
          if (season && season.plantingDate !== input.date) {
            await targetDb.crop_seasons.put({
              ...season,
              plantingDate: input.date,
              updatedAt: now,
            });
          }
        }
      }

      const next: FieldActivity = sanitizeActivityRecord({
        ...existing,
        fieldId: field.id,
        seasonId,
        activityType: input.activityType,
        date: input.date,
        fertilizerDetails,
        pesticideDetails,
        harvestDetails,
        tillageDetails,
        cost: validCost,
        notes: cleanNotes,
        photos:
          input.photos !== undefined
            ? input.photos.length > 0
              ? input.photos.slice(0, 3)
              : undefined
            : existing.photos,
        updatedAt: now,
      });

      const { strippedActivity: strippedNext, photoEntries: nextPhotoEntries } =
        dehydrateActivityPhotos(next);
      await targetDb.field_activities.put(strippedNext);

      if (input.photos !== undefined) {
        const keptKeys = new Set(
          (strippedNext.photos ?? []).map((p) => makeActivityPhotoKey(next.id, p.id)),
        );
        const existingPhotoRows = await targetDb.activity_photos
          .where('activityId')
          .equals(next.id)
          .toArray();
        const orphanKeys = existingPhotoRows
          .map((r) => r.key)
          .filter((k) => !keptKeys.has(k));
        if (orphanKeys.length > 0) {
          await targetDb.activity_photos.bulkDelete(orphanKeys);
        }
        const retainedUpdates = existingPhotoRows
          .filter((r) => keptKeys.has(r.key) && r.fieldId !== field.id)
          .map((r) => ({ ...r, fieldId: field.id, updatedAt: now }));
        if (retainedUpdates.length > 0) {
          await targetDb.activity_photos.bulkPut(retainedUpdates);
        }
        if (nextPhotoEntries.length > 0) {
          await targetDb.activity_photos.bulkPut(nextPhotoEntries);
        }
      } else if (existing.fieldId !== field.id) {
        const existingPhotoRows = await targetDb.activity_photos
          .where('activityId')
          .equals(next.id)
          .toArray();
        if (existingPhotoRows.length > 0) {
          await targetDb.activity_photos.bulkPut(
            existingPhotoRows.map((r) => ({ ...r, fieldId: field.id, updatedAt: now })),
          );
        }
      }

      // İşleme bağlı otomatik finans kayıtlarını (gider + kira + hasat geliri) senkronize et
      const linkedFin = await targetDb.financial_records
        .where('activityId')
        .equals(existing.id)
        .toArray();
      const existingExpense = linkedFin.find(
        (r) => r.recordType === 'expense' && r.category !== 'Kira (İcar)',
      );
      const existingLeaseExpense = linkedFin.find(
        (r) => r.recordType === 'expense' && r.category === 'Kira (İcar)',
      );
      const existingIncome = linkedFin.find((r) => r.recordType === 'income');

      if (validCost && validCost > 0) {
        const autoDesc =
          fertilizerDetails?.fertilizerType ||
          pesticideDetails?.productName ||
          cleanNotes;
        const expenseNotes =
          next.activityType === 'harvest'
            ? cleanNotes
              ? `Hasat maliyeti: ${cleanNotes}`
              : 'Hasat / Biçerdöver maliyeti (Otomatik)'
            : autoDesc
              ? `${autoDesc} (İşlem kaydından otomatik)`
              : 'İşlem kaydından otomatik maliyet';

        await targetDb.financial_records.put({
          id: existingExpense?.id ?? createUuid(),
          fieldId: field.id,
          seasonId,
          activityId: next.id,
          recordType: 'expense',
          category: mapActivityTypeToExpenseCategory(next.activityType),
          date: next.date,
          amountTry: validCost,
          notes: expenseNotes,
          createdAt: existingExpense?.createdAt ?? now,
          updatedAt: now,
        });
      } else if (existingExpense) {
        await targetDb.financial_records.delete(existingExpense.id);
        await queueSyncDeletions(targetDb, 'financial_records', [existingExpense.id], now);
      }

      const harvestRevenue = harvestDetails?.totalRevenueTry;
      const harvestPrice = harvestDetails?.salePricePerKgTry;
      if (
        next.activityType === 'harvest' &&
        harvestDetails &&
        harvestRevenue &&
        harvestRevenue > 0 &&
        harvestPrice
      ) {
        const season = seasonId ? await targetDb.crop_seasons.get(seasonId) : undefined;
        const cropLabel = season?.cropName || field.currentCrop || 'Ürün';
        await targetDb.financial_records.put({
          id: existingIncome?.id ?? createUuid(),
          fieldId: field.id,
          seasonId,
          activityId: next.id,
          recordType: 'income',
          category: 'Ürün Satışı',
          date: next.date,
          amountTry: harvestRevenue,
          quantity: harvestDetails.totalYieldKg,
          unit: 'kg',
          unitPriceTry: harvestPrice,
          notes: cleanNotes
            ? `Hasat satışı (${cropLabel}): ${cleanNotes}`
            : `Hasat satışı (${cropLabel}) — Otomatik gelir`,
          createdAt: existingIncome?.createdAt ?? now,
          updatedAt: now,
        });
      } else if (existingIncome) {
        await targetDb.financial_records.delete(existingIncome.id);
        await queueSyncDeletions(targetDb, 'financial_records', [existingIncome.id], now);
      }

      const leaseShareTry = harvestDetails?.landlordShareTry;
      if (
        next.activityType === 'harvest' &&
        input.harvest?.recordLeaseExpense !== false &&
        harvestDetails &&
        leaseShareTry &&
        leaseShareTry > 0
      ) {
        await targetDb.financial_records.put({
          id: existingLeaseExpense?.id ?? createUuid(),
          fieldId: field.id,
          seasonId,
          activityId: next.id,
          recordType: 'expense',
          category: 'Kira (İcar)',
          date: next.date,
          amountTry: leaseShareTry,
          quantity: harvestDetails.landlordShareKg,
          unit: harvestDetails.landlordShareKg ? 'kg' : undefined,
          unitPriceTry: harvestDetails.landlordShareKg ? harvestPrice : undefined,
          counterparty: field.leaseInfo?.landlordName?.trim() || undefined,
          notes:
            harvestDetails.leaseType === 'crop_share'
              ? `Ortaklık payı (%${harvestDetails.landlordSharePercent}) — Hasat kaydından otomatik`
              : 'Yıllık sabit icar kirası — Hasat kaydından otomatik',
          createdAt: existingLeaseExpense?.createdAt ?? now,
          updatedAt: now,
        });
      } else if (existingLeaseExpense) {
        await targetDb.financial_records.delete(existingLeaseExpense.id);
        await queueSyncDeletions(
          targetDb,
          'financial_records',
          [existingLeaseExpense.id],
          now,
        );
      }

      updatedActivity = next;
    },
  );

  return updatedActivity;
}

export async function deleteFieldActivity(
  activityId: string,
  targetDb: TarlaMetriDatabase = db,
): Promise<void> {
  const deletedAt = new Date().toISOString();
  const removedStorageUrls: string[] = [];
  await targetDb.transaction(
    'rw',
    [
      targetDb.fields,
      targetDb.crop_seasons,
      targetDb.field_activities,
      targetDb.activity_photos,
      targetDb.financial_records,
      targetDb.sync_deletions,
    ],
    async () => {
      const existing = await targetDb.field_activities.get(activityId);
      for (const p of existing?.photos ?? []) {
        if (p.storageUrl) removedStorageUrls.push(p.storageUrl);
      }
      const linkedFinanceIds = (
        await targetDb.financial_records
          .where('activityId')
          .equals(activityId)
          .primaryKeys()
      ) as string[];

      await targetDb.field_activities.delete(activityId);
      await targetDb.activity_photos.where('activityId').equals(activityId).delete();
      await targetDb.financial_records.where('activityId').equals(activityId).delete();
      await queueSyncDeletions(targetDb, 'field_activities', [activityId], deletedAt);
      await queueSyncDeletions(targetDb, 'financial_records', linkedFinanceIds, deletedAt);

      if (!existing) return;

      // 1) Ekim (planting) işlemi silindiyse bağlı sezon kaydını da temizle ve tarlanın durumunu güncelle
      if (existing.activityType === 'planting') {
        let targetSeason = existing.seasonId
          ? await targetDb.crop_seasons.get(existing.seasonId)
          : undefined;

        if (!targetSeason) {
          const datePrefix = existing.date.slice(0, 10);
          targetSeason = await targetDb.crop_seasons
            .where('fieldId')
            .equals(existing.fieldId)
            .filter((s) => s.plantingDate.slice(0, 10) === datePrefix)
            .first();
        }

        if (targetSeason) {
          await targetDb.crop_seasons.delete(targetSeason.id);
          await queueSyncDeletions(targetDb, 'crop_seasons', [targetSeason.id], deletedAt);

          // Aynı sezona bağlı kalmış diğer işlemleri/finansları silmeden yetim seasonId bağını temizle
          const siblingActs = await targetDb.field_activities
            .where('seasonId')
            .equals(targetSeason.id)
            .toArray();
          if (siblingActs.length > 0) {
            await targetDb.field_activities.bulkPut(
              siblingActs.map((a) => ({ ...a, seasonId: undefined, updatedAt: deletedAt })),
            );
          }

          const siblingFins = await targetDb.financial_records
            .where('seasonId')
            .equals(targetSeason.id)
            .toArray();
          if (siblingFins.length > 0) {
            await targetDb.financial_records.bulkPut(
              siblingFins.map((f) => ({ ...f, seasonId: undefined, updatedAt: deletedAt })),
            );
          }

          if (targetSeason.status === 'active') {
            await restoreLatestUnharvestedSeasonIfNeeded(
              existing.fieldId,
              targetDb,
              deletedAt,
            );
          }
        }

        await recalculateFieldCurrentCrop(existing.fieldId, targetDb, deletedAt);
      } else if (existing.activityType === 'harvest' && existing.seasonId) {
        // 2) Hasat işlemi silindiyse o sezona ait başka hasat kalmadıysa sezonu geri aç
        const remainingHarvests = await targetDb.field_activities
          .where('seasonId')
          .equals(existing.seasonId)
          .filter((a) => a.activityType === 'harvest')
          .count();

        if (remainingHarvests === 0) {
          const season = await targetDb.crop_seasons.get(existing.seasonId);
          if (season) {
            const hasNewerSeason =
              (await targetDb.crop_seasons
                .where('fieldId')
                .equals(existing.fieldId)
                .filter((s) => s.id !== season.id && s.plantingDate > season.plantingDate)
                .count()) > 0;

            await targetDb.crop_seasons.put({
              ...season,
              status: hasNewerSeason ? 'harvested' : 'active',
              harvestDate: undefined,
              totalYieldKg: undefined,
              yieldPerDekarKg: undefined,
              salePricePerKgTry: undefined,
              totalRevenueTry: undefined,
              landlordShareKg: undefined,
              landlordShareTry: undefined,
              farmerNetYieldKg: undefined,
              farmerNetRevenueTry: undefined,
              updatedAt: deletedAt,
            });
            await recalculateFieldCurrentCrop(existing.fieldId, targetDb, deletedAt);
          }
        }
      }
    },
  );

  if (targetDb === db && removedStorageUrls.length > 0) {
    void deleteCloudPhotosBestEffort(removedStorageUrls);
  }
}

/**
 * Önceki sürümlerden kalmış veri tutarsızlıklarını açılışta güvenli biçimde onarır:
 * 1. Birebir aynı tarla + sezon etiketi + ürün + ekim tarihine sahip olup hiçbir bağlı
 *    işlemi/finansı/hasat verisi bulunmayan hayalet kopya sezonları temizler.
 * 2. En az 1 sezonu bulunup tamamı hasat edilmiş (aktif sezonu olmayan) tarlaların
 *    eski `currentCrop` değerini temizleyerek boş durumuna çeker.
 */
export async function reconcileFieldSeasonsIntegrity(
  targetDb: TarlaMetriDatabase = db,
): Promise<{ removedDuplicateSeasons: number; clearedStaleFields: number }> {
  const now = new Date().toISOString();
  let removedDuplicateSeasons = 0;
  let clearedStaleFields = 0;

  await targetDb.transaction(
    'rw',
    [
      targetDb.fields,
      targetDb.crop_seasons,
      targetDb.field_activities,
      targetDb.financial_records,
      targetDb.sync_deletions,
    ],
    async () => {
      const [allFields, allSeasons, allActivities, allFinances] = await Promise.all([
        targetDb.fields.toArray(),
        targetDb.crop_seasons.toArray(),
        targetDb.field_activities.toArray(),
        targetDb.financial_records.toArray(),
      ]);

      const activityCountBySeason = new Map<string, number>();
      const hasPlantingBySeason = new Set<string>();
      for (const act of allActivities) {
        if (!act.seasonId) continue;
        activityCountBySeason.set(
          act.seasonId,
          (activityCountBySeason.get(act.seasonId) ?? 0) + 1,
        );
        if (act.activityType === 'planting') {
          hasPlantingBySeason.add(act.seasonId);
        }
      }

      const financeCountBySeason = new Map<string, number>();
      for (const fin of allFinances) {
        if (!fin.seasonId) continue;
        financeCountBySeason.set(
          fin.seasonId,
          (financeCountBySeason.get(fin.seasonId) ?? 0) + 1,
        );
      }

      // 1) Aynı tarla + sezon + ürün + tarihli hayalet kopya sezonları temizle
      const groups = new Map<string, CropSeason[]>();
      for (const s of allSeasons) {
        const key = `${s.fieldId}|${s.seasonLabel.trim().toLocaleLowerCase('tr-TR')}|${s.cropName.trim().toLocaleLowerCase('tr-TR')}|${s.plantingDate.slice(0, 10)}`;
        const list = groups.get(key) ?? [];
        list.push(s);
        groups.set(key, list);
      }

      const duplicateIdsToDelete: string[] = [];
      for (const list of groups.values()) {
        if (list.length < 2) continue;
        const hasRealSeason = list.some(
          (s) =>
            hasPlantingBySeason.has(s.id) ||
            (activityCountBySeason.get(s.id) ?? 0) > 0 ||
            (financeCountBySeason.get(s.id) ?? 0) > 0 ||
            Boolean(s.harvestDate) ||
            s.totalYieldKg !== undefined,
        );
        if (!hasRealSeason) continue;

        for (const s of list) {
          const isOrphan =
            !hasPlantingBySeason.has(s.id) &&
            (activityCountBySeason.get(s.id) ?? 0) === 0 &&
            (financeCountBySeason.get(s.id) ?? 0) === 0 &&
            !s.harvestDate &&
            s.totalYieldKg === undefined;
          if (isOrphan) {
            duplicateIdsToDelete.push(s.id);
          }
        }
      }

      if (duplicateIdsToDelete.length > 0) {
        await targetDb.crop_seasons.bulkDelete(duplicateIdsToDelete);
        await queueSyncDeletions(targetDb, 'crop_seasons', duplicateIdsToDelete, now);
        removedDuplicateSeasons = duplicateIdsToDelete.length;
      }

      // 2) Tamamı hasat edilmiş (0 aktif sezon) tarlalarda kalmış eski currentCrop'ları boşalt
      const deletedSet = new Set(duplicateIdsToDelete);
      const seasonsByField = new Map<string, CropSeason[]>();
      for (const s of allSeasons) {
        if (deletedSet.has(s.id)) continue;
        const list = seasonsByField.get(s.fieldId) ?? [];
        list.push(s);
        seasonsByField.set(s.fieldId, list);
      }

      for (const field of allFields) {
        const fSeasons = seasonsByField.get(field.id);
        if (!fSeasons || fSeasons.length === 0) continue;
        const hasActive = fSeasons.some((s) => s.status === 'active');
        if (!hasActive && field.currentCrop) {
          // Kullanıcının geçmiş hasattan SONRA tarla detayından elle girdiği yeni ürünü koru;
          // yalnızca eski sürümlerden hasat sırasında temizlenmeden kalan stale currentCrop kayıtlarını temizle.
          const latestSeasonUpdateMs = fSeasons.reduce((maxMs, s) => {
            const ms = Date.parse(s.updatedAt);
            return Number.isFinite(ms) ? Math.max(maxMs, ms) : maxMs;
          }, -Infinity);
          const fieldUpdateMs = Date.parse(field.updatedAt);
          const isManuallyEditedAfterHarvest =
            Number.isFinite(fieldUpdateMs) &&
            Number.isFinite(latestSeasonUpdateMs) &&
            fieldUpdateMs > latestSeasonUpdateMs;

          if (!isManuallyEditedAfterHarvest) {
            await targetDb.fields.put({
              ...field,
              currentCrop: undefined,
              updatedAt: now,
            });
            clearedStaleFields += 1;
          }
        }
      }
    },
  );

  return { removedDuplicateSeasons, clearedStaleFields };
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
  sulfurPpm?: number;
  soilDepthClass?: SoilDepthClass;
  drainageClass?: SoilDrainageClass;
  slopeClass?: SoilSlopeClass;
  microElements?: Record<string, number>;
  recommendations?: string;
  costTry?: number;
}

export async function saveSoilAnalysis(
  input: SaveSoilAnalysisInput,
  targetDb: TarlaMetriDatabase = db,
): Promise<SoilAnalysis> {
  const now = new Date().toISOString();
  const sanitizedCost =
    input.costTry !== undefined &&
    Number.isFinite(input.costTry) &&
    input.costTry > 0
      ? Math.round(input.costTry * 100) / 100
      : undefined;

  let savedRecord!: SoilAnalysis;

  await targetDb.transaction(
    'rw',
    [
      targetDb.soil_analyses,
      targetDb.crop_seasons,
      targetDb.financial_records,
      targetDb.sync_deletions,
    ],
    async () => {
      const existing = input.id ? await targetDb.soil_analyses.get(input.id) : undefined;

      const record: SoilAnalysis = sanitizeSoilAnalysisRecord({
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
        sulfurPpm: input.sulfurPpm,
        soilDepthClass: input.soilDepthClass || undefined,
        drainageClass: input.drainageClass || undefined,
        slopeClass: input.slopeClass || undefined,
        microElements:
          input.microElements && Object.keys(input.microElements).length > 0
            ? input.microElements
            : undefined,
        recommendations: input.recommendations?.trim() || undefined,
        costTry: sanitizedCost,
        createdAt: existing?.createdAt ?? now,
        updatedAt: now,
      });

      await targetDb.soil_analyses.put(record);
      savedRecord = record;

      // Analiz maliyeti varsa Gelir & Gider sekmesine otomatik "Toprak Analizi" gideri olarak senkronize et
      const existingFinRecords = await targetDb.financial_records
        .where('soilAnalysisId')
        .equals(record.id)
        .toArray();

      if (sanitizedCost !== undefined) {
        const fieldSeasons = await targetDb.crop_seasons
          .where('fieldId')
          .equals(record.fieldId)
          .toArray();
        const resolvedSeasonId =
          resolveSeasonIdForUnlinkedDate(record.analysisDate, fieldSeasons) ??
          fieldSeasons.find((s) => s.status === 'active')?.id;

        const primaryFin = existingFinRecords[0];
        const finRecord: FinancialRecord = {
          id: primaryFin?.id ?? createUuid(),
          fieldId: record.fieldId,
          seasonId: primaryFin?.seasonId ?? resolvedSeasonId,
          soilAnalysisId: record.id,
          recordType: 'expense',
          category: 'Toprak Analizi',
          date: record.analysisDate,
          amountTry: sanitizedCost,
          counterparty: record.labName,
          notes: record.labName
            ? `Toprak analizi (${record.labName})`
            : 'Toprak analizi maliyeti',
          createdAt: primaryFin?.createdAt ?? now,
          updatedAt: now,
        };
        await targetDb.financial_records.put(finRecord);

        // Varsa fazladan bağlı kayıtları temizle
        if (existingFinRecords.length > 1) {
          const extraIds = existingFinRecords.slice(1).map((r) => r.id);
          await targetDb.financial_records.bulkDelete(extraIds);
          await queueSyncDeletions(targetDb, 'financial_records', extraIds, now);
        }
      } else if (existingFinRecords.length > 0) {
        const finIds = existingFinRecords.map((r) => r.id);
        await targetDb.financial_records.bulkDelete(finIds);
        await queueSyncDeletions(targetDb, 'financial_records', finIds, now);
      }
    },
  );

  return savedRecord;
}

export async function deleteSoilAnalysis(
  analysisId: string,
  targetDb: TarlaMetriDatabase = db,
): Promise<void> {
  const deletedAt = new Date().toISOString();
  await targetDb.transaction(
    'rw',
    [targetDb.soil_analyses, targetDb.financial_records, targetDb.sync_deletions],
    async () => {
      const linkedFinIds = (
        await targetDb.financial_records
          .where('soilAnalysisId')
          .equals(analysisId)
          .primaryKeys()
      ) as string[];
      if (linkedFinIds.length > 0) {
        await targetDb.financial_records.bulkDelete(linkedFinIds);
        await queueSyncDeletions(targetDb, 'financial_records', linkedFinIds, deletedAt);
      }
      await targetDb.soil_analyses.delete(analysisId);
      await queueSyncDeletions(targetDb, 'soil_analyses', [analysisId], deletedAt);
    },
  );
}

export interface SaveFinancialRecordInput {
  fieldIds: string[]; // boş = genel işletme gelir/gideri; 2+ = dekar oranına göre dağıtılır
  seasonId?: string | null; // tek tarla için seçili sezon (null = sezon bağımsız, undefined = otomatik)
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
        const rec: FinancialRecord = sanitizeFinancialRecord({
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
        });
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
        let resolvedSeasonId: string | undefined;
        if (shares.length === 1 && input.seasonId === null) {
          resolvedSeasonId = undefined;
        } else if (
          shares.length === 1 &&
          typeof input.seasonId === 'string' &&
          input.seasonId.trim()
        ) {
          resolvedSeasonId = input.seasonId.trim();
        } else {
          const fieldSeasons = await targetDb.crop_seasons
            .where('fieldId')
            .equals(share.fieldId)
            .toArray();
          const activeSeason = fieldSeasons.find((s) => s.status === 'active');
          if (activeSeason) {
            resolvedSeasonId = activeSeason.id;
          } else if (fieldSeasons.length > 0) {
            const sortedDesc = [...fieldSeasons].sort((a, b) =>
              b.plantingDate.localeCompare(a.plantingDate),
            );
            const recDate = input.date.slice(0, 10);
            const matchByDate = sortedDesc.find(
              (s) => s.plantingDate.slice(0, 10) <= recDate,
            );
            resolvedSeasonId = (matchByDate ?? sortedDesc[0]).id;
          }
        }

        const rec: FinancialRecord = sanitizeFinancialRecord({
          id: createUuid(),
          fieldId: share.fieldId,
          seasonId: resolvedSeasonId,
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
        });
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
  const deletedAt = new Date().toISOString();
  await targetDb.transaction(
    'rw',
    [targetDb.financial_records, targetDb.sync_deletions],
    async () => {
      await targetDb.financial_records.delete(id);
      await queueSyncDeletions(targetDb, 'financial_records', [id], deletedAt);
    },
  );
}

/**
 * Mevcut bir gelir/gider kaydının bağlı olduğu sezonu günceller (veya sezon bağımsız yapar).
 */
export async function updateFinancialRecordSeason(
  recordId: string,
  seasonId?: string,
  targetDb: TarlaMetriDatabase = db,
): Promise<FinancialRecord | null> {
  const existing = await targetDb.financial_records.get(recordId);
  if (!existing) return null;
  const updated: FinancialRecord = {
    ...existing,
    seasonId: seasonId?.trim() || undefined,
    updatedAt: new Date().toISOString(),
  };
  await targetDb.financial_records.put(updated);
  return updated;
}

// ============================================================================
// Tarım Destekleri (ÇKS) CRUD & Gelirlere Tek Tıkla Aktarım (Faz 4)
// ============================================================================

export interface SaveSubsidyRecordInput {
  id?: string;
  fieldId?: string;
  seasonLabel: string;
  subsidyYear: number;
  subsidyType: SubsidyType;
  cropName?: string;
  areaDekar?: number;
  unitRateTryPerDekar?: number;
  expectedAmountTry: number;
  receivedAmountTry?: number;
  status: SubsidyStatus;
  applicationDate?: string;
  paymentDate?: string;
  notes?: string;
}

export async function saveSubsidyRecord(
  input: SaveSubsidyRecordInput,
  targetDb: TarlaMetriDatabase = db,
): Promise<SubsidyRecord> {
  const now = new Date().toISOString();
  const existing = input.id ? await targetDb.subsidy_records.get(input.id) : undefined;
  const record = sanitizeSubsidyRecord({
    id: existing?.id ?? input.id ?? createUuid(),
    fieldId: input.fieldId?.trim() || undefined,
    seasonLabel: input.seasonLabel,
    subsidyYear: input.subsidyYear,
    subsidyType: input.subsidyType,
    cropName: input.cropName?.trim() || undefined,
    areaDekar: input.areaDekar,
    unitRateTryPerDekar: input.unitRateTryPerDekar,
    expectedAmountTry: Math.round(input.expectedAmountTry * 100) / 100,
    receivedAmountTry:
      input.receivedAmountTry !== undefined
        ? Math.round(input.receivedAmountTry * 100) / 100
        : undefined,
    status: input.status,
    applicationDate: input.applicationDate,
    paymentDate: input.paymentDate,
    linkedFinancialRecordId: existing?.linkedFinancialRecordId,
    notes: input.notes?.trim() || undefined,
    createdAt: existing?.createdAt ?? now,
    updatedAt: now,
  });

  await targetDb.subsidy_records.put(record);
  return record;
}

export interface BulkSubsidyInput {
  fields: Field[];
  seasons?: CropSeason[];
  seasonLabel: string;
  subsidyYear: number;
  subsidyType: SubsidyType;
  unitRateTryPerDekar: number;
  status: SubsidyStatus;
  applicationDate?: string;
  notes?: string;
}

/**
 * Seçilen tüm tarlalar için dekar × birim destek oranıyla toplu ÇKS destek kaydı oluşturur.
 */
export async function createBulkSubsidyRecords(
  input: BulkSubsidyInput,
  targetDb: TarlaMetriDatabase = db,
): Promise<SubsidyRecord[]> {
  const rate =
    Number.isFinite(input.unitRateTryPerDekar) && input.unitRateTryPerDekar > 0
      ? input.unitRateTryPerDekar
      : 0;
  if (rate <= 0 || input.fields.length === 0) return [];

  const now = new Date().toISOString();
  const activeSeasonByField = new Map<string, CropSeason>();
  for (const s of input.seasons ?? []) {
    if (s.status === 'active' && !activeSeasonByField.has(s.fieldId)) {
      activeSeasonByField.set(s.fieldId, s);
    }
  }

  const records: SubsidyRecord[] = input.fields
    .filter((f) => f.ownershipType !== 'neighbor' && f.calculatedAreaDekar > 0)
    .map((field) => {
      const area = Math.round(field.calculatedAreaDekar * 100) / 100;
      const expected = Math.round(area * rate * 100) / 100;
      const crop =
        field.currentCrop?.trim() ||
        activeSeasonByField.get(field.id)?.cropName?.trim() ||
        undefined;
      return sanitizeSubsidyRecord({
        id: createUuid(),
        fieldId: field.id,
        seasonLabel: input.seasonLabel,
        subsidyYear: input.subsidyYear,
        subsidyType: input.subsidyType,
        cropName: crop,
        areaDekar: area,
        unitRateTryPerDekar: Math.round(rate * 100) / 100,
        expectedAmountTry: expected,
        status: input.status,
        applicationDate: input.applicationDate,
        notes: input.notes?.trim() || undefined,
        createdAt: now,
        updatedAt: now,
      });
    });

  if (records.length > 0) {
    await targetDb.subsidy_records.bulkPut(records);
  }
  return records;
}

export async function updateSubsidyStatus(
  id: string,
  status: SubsidyStatus,
  options?: { receivedAmountTry?: number; paymentDate?: string },
  targetDb: TarlaMetriDatabase = db,
): Promise<SubsidyRecord | null> {
  const existing = await targetDb.subsidy_records.get(id);
  if (!existing) return null;
  const now = new Date().toISOString();
  const today = now.slice(0, 10);
  const updated = sanitizeSubsidyRecord({
    ...existing,
    status,
    receivedAmountTry:
      options?.receivedAmountTry !== undefined
        ? Math.round(options.receivedAmountTry * 100) / 100
        : status === 'paid' && existing.receivedAmountTry === undefined
          ? existing.expectedAmountTry
          : existing.receivedAmountTry,
    paymentDate:
      options?.paymentDate ??
      (status === 'paid' && !existing.paymentDate ? today : existing.paymentDate),
    updatedAt: now,
  });
  await targetDb.subsidy_records.put(updated);
  return updated;
}

/**
 * Bir ÇKS destek kaydını tek tıkla (ve mükerrer kayıt oluşturmadan) Gelir & Gider
 * defterine 'Devlet Desteği (Mazot/Gübre/Fark)' geliri olarak aktarır veya günceller.
 */
export async function transferSubsidyToFinance(
  subsidyId: string,
  options?: { amountTry?: number; paymentDate?: string },
  targetDb: TarlaMetriDatabase = db,
): Promise<{ subsidy: SubsidyRecord; financialRecord: FinancialRecord } | null> {
  let result: { subsidy: SubsidyRecord; financialRecord: FinancialRecord } | null = null;

  await targetDb.transaction(
    'rw',
    [targetDb.subsidy_records, targetDb.financial_records, targetDb.crop_seasons],
    async () => {
      const existing = await targetDb.subsidy_records.get(subsidyId);
      if (!existing) return;

      const now = new Date().toISOString();
      const dateStr = normalizeDateOnlyString(
        options?.paymentDate ?? existing.paymentDate ?? now.slice(0, 10),
      );
      const amountTry = Math.round(
        (options?.amountTry ?? existing.receivedAmountTry ?? existing.expectedAmountTry) *
          100,
      ) / 100;

      if (!Number.isFinite(amountTry) || amountTry <= 0) {
        return;
      }

      const existingFin = existing.linkedFinancialRecordId
        ? await targetDb.financial_records.get(existing.linkedFinancialRecordId)
        : undefined;

      // Tarla varsa uygun sezon eşleştirmesi
      let matchedSeasonId = existingFin?.seasonId;
      if (!matchedSeasonId && existing.fieldId) {
        const fieldSeasons = await targetDb.crop_seasons
          .where('fieldId')
          .equals(existing.fieldId)
          .toArray();
        const byLabel = fieldSeasons.find(
          (s) => s.seasonLabel === existing.seasonLabel,
        );
        matchedSeasonId =
          byLabel?.id ??
          fieldSeasons.find((s) => s.status === 'active')?.id ??
          fieldSeasons[0]?.id;
      }

      const typeLabel = SUBSIDY_TYPE_META[existing.subsidyType]?.label ?? 'ÇKS Desteği';
      const finNoteParts = [
        `${existing.subsidyYear} ${typeLabel}`,
        existing.cropName,
        existing.notes,
      ].filter(Boolean);

      const financialRecord = sanitizeFinancialRecord({
        id: existingFin?.id ?? createUuid(),
        fieldId: existing.fieldId,
        seasonId: matchedSeasonId,
        subsidyId: existing.id,
        recordType: 'income',
        category: 'Devlet Desteği (Mazot/Gübre/Fark)',
        date: dateStr,
        amountTry,
        quantity: existing.areaDekar,
        unit: existing.areaDekar ? 'da' : undefined,
        unitPriceTry: existing.unitRateTryPerDekar,
        counterparty: 'Tarım ve Orman Bakanlığı (ÇKS)',
        notes: finNoteParts.join(' • '),
        createdAt: existingFin?.createdAt ?? now,
        updatedAt: now,
      });

      const updatedSubsidy = sanitizeSubsidyRecord({
        ...existing,
        status: 'paid',
        receivedAmountTry: amountTry,
        paymentDate: dateStr,
        linkedFinancialRecordId: financialRecord.id,
        updatedAt: now,
      });

      await targetDb.financial_records.put(financialRecord);
      await targetDb.subsidy_records.put(updatedSubsidy);
      result = { subsidy: updatedSubsidy, financialRecord };
    },
  );

  return result;
}

export async function deleteSubsidyRecord(
  id: string,
  targetDb: TarlaMetriDatabase = db,
): Promise<void> {
  const deletedAt = new Date().toISOString();
  await targetDb.transaction(
    'rw',
    [targetDb.subsidy_records, targetDb.sync_deletions],
    async () => {
      await targetDb.subsidy_records.delete(id);
      await queueSyncDeletions(targetDb, 'subsidy_records', [id], deletedAt);
    },
  );
}

// ============================================================================
// Traktör & Makine Bakım / Yakıt Defteri CRUD (Faz 4 şema + Faz 5 UI)
// ============================================================================

export interface SaveMachineInput {
  id?: string;
  name: string;
  machineType: MachineType;
  color?: string;
  brandModel?: string;
  plateOrSerial?: string;
  year?: number;
  meterUnit: MachineMeterUnit;
  currentMeter: number;
  maintenanceInterval: number;
  lastMaintenanceMeter: number;
  lastMaintenanceDate?: string;
  notes?: string;
}

export async function saveMachine(
  input: SaveMachineInput,
  targetDb: TarlaMetriDatabase = db,
): Promise<Machine> {
  const now = new Date().toISOString();
  const existing = input.id ? await targetDb.machines.get(input.id) : undefined;
  const record = sanitizeMachineRecord({
    id: existing?.id ?? input.id ?? createUuid(),
    name: input.name,
    machineType: input.machineType,
    color: input.color,
    brandModel: input.brandModel,
    plateOrSerial: input.plateOrSerial,
    year: input.year,
    meterUnit: input.meterUnit,
    currentMeter: input.currentMeter,
    maintenanceInterval: input.maintenanceInterval,
    lastMaintenanceMeter: input.lastMaintenanceMeter,
    lastMaintenanceDate: input.lastMaintenanceDate,
    notes: input.notes,
    createdAt: existing?.createdAt ?? now,
    updatedAt: now,
  });
  await targetDb.machines.put(record);
  return record;
}

export async function deleteMachine(
  machineId: string,
  targetDb: TarlaMetriDatabase = db,
): Promise<void> {
  const deletedAt = new Date().toISOString();
  await targetDb.transaction(
    'rw',
    [targetDb.machines, targetDb.machine_logs, targetDb.sync_deletions],
    async () => {
      const relatedLogIds = (await targetDb.machine_logs
        .where('machineId')
        .equals(machineId)
        .primaryKeys()) as string[];
      await targetDb.machines.delete(machineId);
      if (relatedLogIds.length > 0) {
        await targetDb.machine_logs.bulkDelete(relatedLogIds);
      }
      await queueSyncDeletions(targetDb, 'machines', [machineId], deletedAt);
      if (relatedLogIds.length > 0) {
        await queueSyncDeletions(targetDb, 'machine_logs', relatedLogIds, deletedAt);
      }
    },
  );
}

export interface SaveMachineLogInput {
  id?: string;
  machineId: string;
  logType: MachineLogType;
  date: string;
  meterReading?: number;
  fuelLitres?: number;
  fuelPricePerLitre?: number;
  costTry?: number;
  fieldId?: string;
  seasonId?: string;
  serviceOrVendor?: string;
  description: string;
  recordInFinance?: boolean;
}

export async function saveMachineLog(
  input: SaveMachineLogInput,
  targetDb: TarlaMetriDatabase = db,
): Promise<{ log: MachineLog; financialRecord?: FinancialRecord }> {
  let savedLog!: MachineLog;
  let savedFin: FinancialRecord | undefined;

  await targetDb.transaction(
    'rw',
    [targetDb.machines, targetDb.machine_logs, targetDb.financial_records],
    async () => {
      const now = new Date().toISOString();
      const existing = input.id ? await targetDb.machine_logs.get(input.id) : undefined;
      const machine = await targetDb.machines.get(input.machineId);

      const computedCost =
        input.costTry !== undefined && Number.isFinite(input.costTry)
          ? Math.round(input.costTry * 100) / 100
          : input.logType === 'fuel' &&
              input.fuelLitres &&
              input.fuelPricePerLitre &&
              input.fuelLitres > 0 &&
              input.fuelPricePerLitre > 0
            ? Math.round(input.fuelLitres * input.fuelPricePerLitre * 100) / 100
            : undefined;

      const logId = existing?.id ?? input.id ?? createUuid();
      let linkedFinancialRecordId = existing?.linkedFinancialRecordId;

      if (input.recordInFinance && computedCost && computedCost > 0) {
        const existingFin = linkedFinancialRecordId
          ? await targetDb.financial_records.get(linkedFinancialRecordId)
          : undefined;
        const finCategory =
          input.logType === 'fuel' ? 'Mazot / Yakıt' : 'Makine Bakım / Tamir';
        const finRec = sanitizeFinancialRecord({
          id: existingFin?.id ?? createUuid(),
          fieldId: input.fieldId?.trim() || undefined,
          seasonId: input.seasonId?.trim() || undefined,
          machineLogId: logId,
          recordType: 'expense',
          category: finCategory,
          date: input.date,
          amountTry: computedCost,
          quantity: input.logType === 'fuel' ? input.fuelLitres : undefined,
          unit: input.logType === 'fuel' && input.fuelLitres ? 'L' : undefined,
          unitPriceTry: input.logType === 'fuel' ? input.fuelPricePerLitre : undefined,
          counterparty: input.serviceOrVendor?.trim() || undefined,
          notes: [machine?.name, input.description.trim()].filter(Boolean).join(' • '),
          createdAt: existingFin?.createdAt ?? now,
          updatedAt: now,
        });
        await targetDb.financial_records.put(finRec);
        linkedFinancialRecordId = finRec.id;
        savedFin = finRec;
      }

      savedLog = sanitizeMachineLogRecord({
        id: logId,
        machineId: input.machineId,
        logType: input.logType,
        date: input.date,
        meterReading: input.meterReading,
        fuelLitres: input.fuelLitres,
        fuelPricePerLitre: input.fuelPricePerLitre,
        costTry: computedCost,
        fieldId: input.fieldId?.trim() || undefined,
        seasonId: input.seasonId?.trim() || undefined,
        serviceOrVendor: input.serviceOrVendor?.trim() || undefined,
        description: input.description,
        linkedFinancialRecordId,
        createdAt: existing?.createdAt ?? now,
        updatedAt: now,
      });

      await targetDb.machine_logs.put(savedLog);

      // Makine güncel saat/km sayacını ve bakım saatini otomatik güncelle
      if (machine) {
        let nextCurrent = machine.currentMeter;
        let nextLastMaint = machine.lastMaintenanceMeter;
        let nextLastMaintDate = machine.lastMaintenanceDate;
        let dirty = false;

        if (
          savedLog.meterReading !== undefined &&
          savedLog.meterReading > nextCurrent
        ) {
          nextCurrent = savedLog.meterReading;
          dirty = true;
        }
        if (savedLog.logType === 'maintenance') {
          const maintMeter = savedLog.meterReading ?? nextCurrent;
          if (maintMeter >= nextLastMaint) {
            nextLastMaint = maintMeter;
            nextLastMaintDate = savedLog.date;
            dirty = true;
          }
        }
        if (dirty) {
          await targetDb.machines.put(
            sanitizeMachineRecord({
              ...machine,
              currentMeter: nextCurrent,
              lastMaintenanceMeter: nextLastMaint,
              lastMaintenanceDate: nextLastMaintDate,
              updatedAt: now,
            }),
          );
        }
      }
    },
  );

  return { log: savedLog, financialRecord: savedFin };
}

export async function deleteMachineLog(
  id: string,
  targetDb: TarlaMetriDatabase = db,
): Promise<void> {
  const deletedAt = new Date().toISOString();
  await targetDb.transaction(
    'rw',
    [targetDb.machine_logs, targetDb.sync_deletions],
    async () => {
      await targetDb.machine_logs.delete(id);
      await queueSyncDeletions(targetDb, 'machine_logs', [id], deletedAt);
    },
  );
}
