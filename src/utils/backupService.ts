import {
  CROP_SIM_OVERRIDES_STORAGE_KEY,
  LEGACY_CROP_SIM_OVERRIDES_STORAGE_KEY,
} from '../constants/cropEconomicsDefaults';
import { isNativeApp, saveOrShareBlobNative } from './nativePlatform';
import {
  db,
  dehydrateActivityPhotos,
  hydrateActivityPhotos,
  makeActivityPhotoKey,
  type ActivityPhotoBlobEntry,
  type SyncableCollectionName,
  type SyncDeletionEntry,
  type TarlaMetriDatabase,
} from '../db/database';
import type {
  CropSeason,
  Field,
  FieldActivity,
  FinancialRecord,
  Machine,
  MachineLog,
  SoilAnalysis,
  SubsidyRecord,
} from '../types';
import type { Geometry, Position } from '../types/geojson';
import {
  ALLOWED_ACTIVITY_TYPES,
  isValidIsoDateString,
  sanitizeActivityRecord,
  sanitizeCropSeasonRecord,
  sanitizeFieldRecord,
  sanitizeFinancialRecord,
  sanitizeMachineLogRecord,
  sanitizeMachineRecord,
  sanitizeSoilAnalysisRecord,
  sanitizeSubsidyRecord,
} from './cloudSchemaLimits';
import { calculateAreaDekar, calculateCenter } from './geoCalculations';
import { REPORT_FARM_NAME_STORAGE_KEY } from './reportExportTypes';

export const LEGACY_R2_PHOTO_CACHE_NAME = 'tarlametri-r2-photos';

export const BACKUP_FORMAT_SIGNATURE = 'tarlametri-backup';
export const BACKUP_SCHEMA_VERSION = 3;
/** Yedek dosyası üst boyut sınırı (25 MB) — tarayıcı sekme bellek taşması (DoS) koruması */
export const MAX_BACKUP_FILE_BYTES = 25 * 1024 * 1024;
/** Her veri tablosu için güvenli maksimum kayıt adedi */
export const MAX_BACKUP_RECORDS_PER_TABLE = 10_000;

const FORBIDDEN_JSON_KEYS = new Set(['__proto__', 'constructor', 'prototype']);

function safeJsonParseBackup(raw: string): unknown {
  return JSON.parse(raw, (key, value) => (FORBIDDEN_JSON_KEYS.has(key) ? undefined : value));
}

export interface TarlaMetriBackupFile {
  format: typeof BACKUP_FORMAT_SIGNATURE;
  version: number;
  exportedAt: string;
  data: {
    fields: Field[];
    crop_seasons: CropSeason[];
    field_activities: FieldActivity[];
    soil_analyses: SoilAnalysis[];
    financial_records?: FinancialRecord[];
    subsidy_records?: SubsidyRecord[];
    machines?: Machine[];
    machine_logs?: MachineLog[];
  };
}

export interface RestoreSummary {
  fieldsCount: number;
  seasonsCount: number;
  activitiesCount: number;
  soilAnalysesCount: number;
  financialRecordsCount: number;
  subsidyRecordsCount: number;
  machinesCount: number;
  machineLogsCount: number;
  mode: 'replace' | 'merge';
}

/**
 * Veritabanındaki tüm kullanıcı kayıtlarını sürümlü yedek nesnesi olarak dışa aktarır.
 */
export async function exportDatabaseBackup(
  targetDb: TarlaMetriDatabase = db,
): Promise<TarlaMetriBackupFile> {
  const [
    fields,
    crop_seasons,
    field_activities,
    soil_analyses,
    financial_records,
    subsidy_records,
    machines,
    machine_logs,
  ] = await Promise.all([
    targetDb.fields.toArray(),
    targetDb.crop_seasons.toArray(),
    targetDb.field_activities.toArray(),
    targetDb.soil_analyses.toArray(),
    targetDb.financial_records.toArray(),
    targetDb.subsidy_records.toArray(),
    targetDb.machines.toArray(),
    targetDb.machine_logs.toArray(),
  ]);

  const hydratedActivities = await hydrateActivityPhotos(
    field_activities,
    targetDb,
  );

  return {
    format: BACKUP_FORMAT_SIGNATURE,
    version: BACKUP_SCHEMA_VERSION,
    exportedAt: new Date().toISOString(),
    data: {
      fields,
      crop_seasons,
      field_activities: hydratedActivities,
      soil_analyses,
      financial_records,
      subsidy_records,
      machines,
      machine_logs,
    },
  };
}

function isRecordWithId(item: unknown): item is { id: string } {
  return (
    Boolean(item) &&
    typeof item === 'object' &&
    typeof (item as { id?: unknown }).id === 'string' &&
    (item as { id: string }).id.trim().length > 0
  );
}

function isValidCoordPair(pt: unknown): pt is Position {
  if (!Array.isArray(pt) || pt.length < 2) return false;
  const [lng, lat] = pt;
  return (
    typeof lng === 'number' &&
    typeof lat === 'number' &&
    Number.isFinite(lng) &&
    Number.isFinite(lat) &&
    lng >= -180 &&
    lng <= 180 &&
    lat >= -90 &&
    lat <= 90
  );
}

function isValidRing(ring: unknown): ring is Position[] {
  return Array.isArray(ring) && ring.length >= 4 && ring.every(isValidCoordPair);
}

function isValidFieldGeometry(geom: unknown): geom is Geometry {
  if (!geom || typeof geom !== 'object') return false;
  const candidate = geom as { type?: unknown; coordinates?: unknown };
  if (candidate.type === 'Polygon') {
    return (
      Array.isArray(candidate.coordinates) &&
      candidate.coordinates.length > 0 &&
      candidate.coordinates.every(isValidRing)
    );
  }
  if (candidate.type === 'MultiPolygon') {
    return (
      Array.isArray(candidate.coordinates) &&
      candidate.coordinates.length > 0 &&
      candidate.coordinates.every(
        (poly) => Array.isArray(poly) && poly.length > 0 && poly.every(isValidRing),
      )
    );
  }
  return false;
}

/**
 * Yüklenen yedek metnini ayrıştırır ve şemasını sıkı biçimde doğrular.
 * Geçersiz veya bozuk dosyada anlaşılır Türkçe hata fırlatır (veritabanına dokunmaz).
 */
export function parseAndValidateBackup(rawText: string): TarlaMetriBackupFile {
  if (rawText.length > MAX_BACKUP_FILE_BYTES) {
    const maxMb = Math.round(MAX_BACKUP_FILE_BYTES / (1024 * 1024));
    throw new Error(
      `Yedek dosyası izin verilen maksimum boyutu (${maxMb} MB) aşıyor. Mevcut verileriniz korundu.`,
    );
  }

  const trimmed = rawText.trim();
  if (!trimmed) {
    throw new Error('Yedek dosyası boş.');
  }

  let parsed: unknown;
  try {
    parsed = safeJsonParseBackup(trimmed);
  } catch {
    throw new Error(
      'Yedek dosyası bozuk veya geçerli bir JSON formatında değil. Mevcut verileriniz korundu.',
    );
  }

  if (!parsed || typeof parsed !== 'object') {
    throw new Error('Geçersiz yedek dosyası yapısı.');
  }

  const candidate = parsed as Partial<TarlaMetriBackupFile>;
  if (candidate.format !== BACKUP_FORMAT_SIGNATURE) {
    throw new Error(
      'Bu dosya bir TarlaMetri yedek dosyası (.tarlametri.json) değil. Mevcut verileriniz korundu.',
    );
  }

  if (typeof candidate.version !== 'number' || candidate.version < 1) {
    throw new Error('Yedek dosyası sürüm bilgisi geçersiz.');
  }

  const data = candidate.data as Partial<TarlaMetriBackupFile['data']> | undefined;
  if (
    !data ||
    !Array.isArray(data.fields) ||
    !Array.isArray(data.crop_seasons) ||
    !Array.isArray(data.field_activities) ||
    !Array.isArray(data.soil_analyses)
  ) {
    throw new Error(
      'Yedek dosyasında zorunlu veri tabloları eksik veya bozuk. Mevcut verileriniz korundu.',
    );
  }

  const tableArrays: [string, unknown[] | undefined][] = [
    ['Tarlalar', data.fields],
    ['Ekim sezonları', data.crop_seasons],
    ['İşlem kayıtları', data.field_activities],
    ['Toprak analizleri', data.soil_analyses],
    ['Finans kayıtları', Array.isArray(data.financial_records) ? data.financial_records : undefined],
    ['Tarım destekleri', Array.isArray(data.subsidy_records) ? data.subsidy_records : undefined],
    ['Makineler', Array.isArray(data.machines) ? data.machines : undefined],
    ['Makine kayıtları', Array.isArray(data.machine_logs) ? data.machine_logs : undefined],
  ];
  for (const [label, arr] of tableArrays) {
    if (arr && arr.length > MAX_BACKUP_RECORDS_PER_TABLE) {
      throw new Error(
        `Yedek dosyasındaki "${label}" tablosu güvenli kayıt sınırını (${MAX_BACKUP_RECORDS_PER_TABLE.toLocaleString('tr-TR')}) aşıyor. Mevcut verileriniz korundu.`,
      );
    }
  }

  const validatedFields: Field[] = [];
  for (const rawField of data.fields) {
    if (
      !isRecordWithId(rawField) ||
      typeof rawField.customName !== 'string' ||
      rawField.customName.trim().length === 0 ||
      !isValidFieldGeometry(rawField.geometry)
    ) {
      throw new Error(
        'Yedek dosyasındaki tarla kayıtlarından biri bozuk geometri içeriyor. Geri yükleme iptal edildi.',
      );
    }

    if (
      rawField.ownershipType !== undefined &&
      rawField.ownershipType !== 'own' &&
      rawField.ownershipType !== 'rented' &&
      rawField.ownershipType !== 'neighbor'
    ) {
      throw new Error(
        'Yedek dosyasındaki tarla kayıtlarından biri geçersiz mülkiyet türü içeriyor. Geri yükleme iptal edildi.',
      );
    }

    let resolvedCenter: [number, number];
    if (rawField.center !== undefined) {
      if (!isValidCoordPair(rawField.center)) {
        throw new Error(
          'Yedek dosyasındaki tarla kayıtlarından biri bozuk merkez koordinatı içeriyor. Geri yükleme iptal edildi.',
        );
      }
      resolvedCenter = [rawField.center[0], rawField.center[1]];
    } else {
      resolvedCenter = calculateCenter(rawField.geometry);
    }

    let resolvedArea: number;
    if (rawField.calculatedAreaDekar !== undefined) {
      if (
        typeof rawField.calculatedAreaDekar !== 'number' ||
        !Number.isFinite(rawField.calculatedAreaDekar) ||
        rawField.calculatedAreaDekar < 0
      ) {
        throw new Error(
          'Yedek dosyasındaki tarla kayıtlarından biri geçersiz alan bilgisi içeriyor. Geri yükleme iptal edildi.',
        );
      }
      resolvedArea = rawField.calculatedAreaDekar;
    } else {
      resolvedArea = calculateAreaDekar(rawField.geometry);
    }

    validatedFields.push(
      sanitizeFieldRecord({
        ...rawField,
        ownershipType: rawField.ownershipType ?? 'own',
        color: typeof rawField.color === 'string' && rawField.color.trim() ? rawField.color : '#eab308',
        center: resolvedCenter,
        calculatedAreaDekar: resolvedArea,
      }),
    );
  }

  const validatedSeasons: CropSeason[] = [];
  for (const season of data.crop_seasons) {
    if (
      !isRecordWithId(season) ||
      typeof season.fieldId !== 'string' ||
      !season.fieldId.trim() ||
      !isValidIsoDateString(season.plantingDate) ||
      typeof season.cropName !== 'string' ||
      !season.cropName.trim()
    ) {
      throw new Error('Yedek dosyasındaki sezon kayıtlarından biri geçersiz veya eksik tarihli.');
    }
    validatedSeasons.push(sanitizeCropSeasonRecord(season));
  }

  const validatedActivities: FieldActivity[] = [];
  for (const act of data.field_activities) {
    if (
      !isRecordWithId(act) ||
      typeof act.fieldId !== 'string' ||
      !act.fieldId.trim() ||
      !(ALLOWED_ACTIVITY_TYPES as readonly string[]).includes(act.activityType) ||
      !isValidIsoDateString(act.date)
    ) {
      throw new Error('Yedek dosyasındaki işlem kayıtlarından biri geçersiz veya eksik tarihli.');
    }
    validatedActivities.push(sanitizeActivityRecord(act));
  }

  const validatedSoils: SoilAnalysis[] = [];
  for (const soil of data.soil_analyses) {
    if (
      !isRecordWithId(soil) ||
      typeof soil.fieldId !== 'string' ||
      !soil.fieldId.trim() ||
      !isValidIsoDateString(soil.analysisDate)
    ) {
      throw new Error('Yedek dosyasındaki toprak analizi kayıtlarından biri geçersiz veya eksik tarihli.');
    }
    validatedSoils.push(sanitizeSoilAnalysisRecord(soil));
  }

  const validatedFinances: FinancialRecord[] = [];
  if (data.financial_records !== undefined) {
    if (!Array.isArray(data.financial_records)) {
      throw new Error('Yedek dosyasındaki finans kayıtları geçersiz.');
    }
    for (const fin of data.financial_records) {
      if (
        !isRecordWithId(fin) ||
        typeof fin.amountTry !== 'number' ||
        !Number.isFinite(fin.amountTry) ||
        fin.amountTry < 0 ||
        (fin.recordType !== 'expense' && fin.recordType !== 'income') ||
        !isValidIsoDateString(fin.date)
      ) {
        throw new Error('Yedek dosyasındaki gelir-gider kayıtlarından biri geçersiz.');
      }
      validatedFinances.push(sanitizeFinancialRecord(fin));
    }
  }

  const validatedSubsidies: SubsidyRecord[] = [];
  if (data.subsidy_records !== undefined) {
    if (!Array.isArray(data.subsidy_records)) {
      throw new Error('Yedek dosyasındaki tarım desteği (ÇKS) kayıtları geçersiz.');
    }
    for (const sub of data.subsidy_records) {
      if (
        !isRecordWithId(sub) ||
        typeof sub.expectedAmountTry !== 'number' ||
        !Number.isFinite(sub.expectedAmountTry) ||
        sub.expectedAmountTry < 0
      ) {
        throw new Error('Yedek dosyasındaki tarım desteği (ÇKS) kayıtlarından biri geçersiz.');
      }
      validatedSubsidies.push(sanitizeSubsidyRecord(sub));
    }
  }

  const validatedMachines: Machine[] = [];
  if (data.machines !== undefined) {
    if (!Array.isArray(data.machines)) {
      throw new Error('Yedek dosyasındaki makine kayıtları geçersiz.');
    }
    for (const m of data.machines) {
      if (!isRecordWithId(m) || typeof m.name !== 'string' || !m.name.trim()) {
        throw new Error('Yedek dosyasındaki makine kayıtlarından biri geçersiz.');
      }
      validatedMachines.push(sanitizeMachineRecord(m));
    }
  }

  const validatedMachineLogs: MachineLog[] = [];
  if (data.machine_logs !== undefined) {
    if (!Array.isArray(data.machine_logs)) {
      throw new Error('Yedek dosyasındaki makine bakım/yakıt kayıtları geçersiz.');
    }
    for (const log of data.machine_logs) {
      if (
        !isRecordWithId(log) ||
        typeof log.machineId !== 'string' ||
        !log.machineId.trim() ||
        !isValidIsoDateString(log.date)
      ) {
        throw new Error('Yedek dosyasındaki makine bakım/yakıt kayıtlarından biri geçersiz.');
      }
      validatedMachineLogs.push(sanitizeMachineLogRecord(log));
    }
  }

  return {
    format: BACKUP_FORMAT_SIGNATURE,
    version: candidate.version,
    exportedAt:
      typeof candidate.exportedAt === 'string'
        ? candidate.exportedAt
        : new Date().toISOString(),
    data: {
      fields: validatedFields,
      crop_seasons: validatedSeasons,
      field_activities: validatedActivities,
      soil_analyses: validatedSoils,
      financial_records: validatedFinances,
      subsidy_records: validatedSubsidies,
      machines: validatedMachines,
      machine_logs: validatedMachineLogs,
    },
  };
}

/**
 * Doğrulanmış yedek dosyasını tek bir atomik transaction içinde geri yükler (fotoğraflar dahil).
 * Hata (ör. QuotaExceededError) olursa Dexie transaction'ı geri alır ve önceki veriler bozulmaz.
 * - mode = 'replace': Mevcut tabloları temizler, silinen ID'ler için bulut silme izi (tombstone)
 *   kuyruğuna yazar (böylece bulut eşitlemesi eski veriyi geri diriltmez) ve yedeği eksiksiz yazar.
 * - mode = 'merge': Mevcut verileri koruyarak yedekteki kayıtları ekler/günceller.
 */
export async function restoreDatabaseBackup(
  rawText: string,
  mode: 'replace' | 'merge' = 'replace',
  targetDb: TarlaMetriDatabase = db,
): Promise<RestoreSummary> {
  const backup = parseAndValidateBackup(rawText);
  const {
    fields,
    crop_seasons,
    field_activities,
    soil_analyses,
    financial_records = [],
    subsidy_records = [],
    machines = [],
    machine_logs = [],
  } = backup.data;

  // İşlemlerdeki Base64 fotoğrafları transaction başlamadan önce ayrıştır
  const strippedActivities: FieldActivity[] = [];
  const allPhotoEntries: ActivityPhotoBlobEntry[] = [];
  const keptPhotoKeysByActivity = new Map<string, Set<string>>();

  for (const act of field_activities) {
    const { strippedActivity, photoEntries } = dehydrateActivityPhotos(act);
    strippedActivities.push(strippedActivity);
    allPhotoEntries.push(...photoEntries);
    keptPhotoKeysByActivity.set(
      act.id,
      new Set(
        (strippedActivity.photos ?? []).map((p) => makeActivityPhotoKey(act.id, p.id)),
      ),
    );
  }

  const now = new Date().toISOString();

  await targetDb.transaction(
    'rw',
    [
      targetDb.fields,
      targetDb.crop_seasons,
      targetDb.field_activities,
      targetDb.activity_photos,
      targetDb.soil_analyses,
      targetDb.financial_records,
      targetDb.subsidy_records,
      targetDb.machines,
      targetDb.machine_logs,
      targetDb.sync_deletions,
      targetDb.sync_meta,
    ],
    async () => {
      let replacementDeletions: SyncDeletionEntry[] = [];

      if (mode === 'replace') {
        // Bulut bağlıyken eski kayıtların bir sonraki senkronizasyonda geri dirilmemesi için
        // yedekte bulunmayan mevcut yerel + daha önce eşitlenmiş ID'leri silme kuyruğuna al
        const [
          existingFieldIds,
          existingSeasonIds,
          existingActIds,
          existingSoilIds,
          existingFinIds,
          existingSubIds,
          existingMachineIds,
          existingMachineLogIds,
          existingMetas,
        ] = await Promise.all([
          targetDb.fields.toCollection().primaryKeys() as Promise<string[]>,
          targetDb.crop_seasons.toCollection().primaryKeys() as Promise<string[]>,
          targetDb.field_activities.toCollection().primaryKeys() as Promise<string[]>,
          targetDb.soil_analyses.toCollection().primaryKeys() as Promise<string[]>,
          targetDb.financial_records.toCollection().primaryKeys() as Promise<string[]>,
          targetDb.subsidy_records.toCollection().primaryKeys() as Promise<string[]>,
          targetDb.machines.toCollection().primaryKeys() as Promise<string[]>,
          targetDb.machine_logs.toCollection().primaryKeys() as Promise<string[]>,
          targetDb.sync_meta.toArray(),
        ]);

        const incomingIdsByCol: Record<SyncableCollectionName, Set<string>> = {
          fields: new Set(fields.map((f) => f.id)),
          crop_seasons: new Set(crop_seasons.map((s) => s.id)),
          field_activities: new Set(field_activities.map((a) => a.id)),
          soil_analyses: new Set(soil_analyses.map((s) => s.id)),
          financial_records: new Set(financial_records.map((r) => r.id)),
          subsidy_records: new Set(subsidy_records.map((r) => r.id)),
          machines: new Set(machines.map((m) => m.id)),
          machine_logs: new Set(machine_logs.map((l) => l.id)),
        };

        const knownIdsByCol: Record<SyncableCollectionName, Set<string>> = {
          fields: new Set(existingFieldIds),
          crop_seasons: new Set(existingSeasonIds),
          field_activities: new Set(existingActIds),
          soil_analyses: new Set(existingSoilIds),
          financial_records: new Set(existingFinIds),
          subsidy_records: new Set(existingSubIds),
          machines: new Set(existingMachineIds),
          machine_logs: new Set(existingMachineLogIds),
        };

        for (const meta of existingMetas) {
          const targetSet = knownIdsByCol[meta.collectionName];
          if (!targetSet || !meta.syncedVersions) continue;
          for (const syncedId of Object.keys(meta.syncedVersions)) {
            targetSet.add(syncedId);
          }
        }

        const collections: SyncableCollectionName[] = [
          'fields',
          'crop_seasons',
          'field_activities',
          'soil_analyses',
          'financial_records',
          'subsidy_records',
          'machines',
          'machine_logs',
        ];
        replacementDeletions = [];
        for (const colName of collections) {
          const incomingSet = incomingIdsByCol[colName];
          for (const oldId of knownIdsByCol[colName]) {
            if (!incomingSet.has(oldId)) {
              replacementDeletions.push({
                key: `${colName}:${oldId}`,
                collectionName: colName,
                docId: oldId,
                deletedAt: now,
              });
            }
          }
        }

        await targetDb.fields.clear();
        await targetDb.crop_seasons.clear();
        await targetDb.field_activities.clear();
        await targetDb.activity_photos.clear();
        await targetDb.soil_analyses.clear();
        await targetDb.financial_records.clear();
        await targetDb.subsidy_records.clear();
        await targetDb.machines.clear();
        await targetDb.machine_logs.clear();
        await targetDb.sync_deletions.clear();
      } else {
        const restoredKeys = [
          ...fields.map((f) => `fields:${f.id}`),
          ...crop_seasons.map((s) => `crop_seasons:${s.id}`),
          ...field_activities.map((a) => `field_activities:${a.id}`),
          ...soil_analyses.map((s) => `soil_analyses:${s.id}`),
          ...financial_records.map((r) => `financial_records:${r.id}`),
          ...subsidy_records.map((r) => `subsidy_records:${r.id}`),
          ...machines.map((m) => `machines:${m.id}`),
          ...machine_logs.map((l) => `machine_logs:${l.id}`),
        ];
        if (restoredKeys.length > 0) {
          await targetDb.sync_deletions.bulkDelete(restoredKeys);
        }

        // Merge modunda üzerine yazılan işlemlerin eski yetim fotoğraf blob'larını temizle
        for (const [activityId, keptKeys] of keptPhotoKeysByActivity.entries()) {
          const existingKeys = (await targetDb.activity_photos
            .where('activityId')
            .equals(activityId)
            .primaryKeys()) as string[];
          const orphanKeys = existingKeys.filter((k) => !keptKeys.has(k));
          if (orphanKeys.length > 0) {
            await targetDb.activity_photos.bulkDelete(orphanKeys);
          }
        }
      }

      // Yedek geri yüklendiğinde bir sonraki senkronizasyonun tam uzlaştırma yapması için delta imlecini sıfırla
      await targetDb.sync_meta.clear();

      if (replacementDeletions.length > 0) {
        await targetDb.sync_deletions.bulkPut(replacementDeletions);
      }

      if (fields.length > 0) await targetDb.fields.bulkPut(fields);
      if (crop_seasons.length > 0) await targetDb.crop_seasons.bulkPut(crop_seasons);
      if (strippedActivities.length > 0) {
        await targetDb.field_activities.bulkPut(strippedActivities);
      }
      if (allPhotoEntries.length > 0) {
        await targetDb.activity_photos.bulkPut(allPhotoEntries);
      }
      if (soil_analyses.length > 0) {
        await targetDb.soil_analyses.bulkPut(soil_analyses);
      }
      if (financial_records.length > 0) {
        await targetDb.financial_records.bulkPut(financial_records);
      }
      if (subsidy_records.length > 0) {
        await targetDb.subsidy_records.bulkPut(subsidy_records);
      }
      if (machines.length > 0) {
        await targetDb.machines.bulkPut(machines);
      }
      if (machine_logs.length > 0) {
        await targetDb.machine_logs.bulkPut(machine_logs);
      }
    },
  );

  return {
    fieldsCount: fields.length,
    seasonsCount: crop_seasons.length,
    activitiesCount: field_activities.length,
    soilAnalysesCount: soil_analyses.length,
    financialRecordsCount: financial_records.length,
    subsidyRecordsCount: subsidy_records.length,
    machinesCount: machines.length,
    machineLogsCount: machine_logs.length,
    mode,
  };
}

/**
 * Paylaşımlı cihazda çıkış, önbellek temizliği veya hesap silme sonrası kalıntı
 * bırakabilecek tarayıcı önbelleklerini (eski Service Worker fotoğraf önbelleği +
 * hesap/çiftlik bazlı localStorage kayıtları) temizler; tema ve KVKK onayı korunur.
 */
export async function purgeResidualUserBrowserCaches(): Promise<void> {
  if (typeof caches !== 'undefined' && typeof caches.delete === 'function') {
    try {
      await caches.delete(LEGACY_R2_PHOTO_CACHE_NAME);
    } catch {
      // Cache Storage kısıtlı ortamlarda sessiz geç
    }
  }

  if (typeof window !== 'undefined' && window.localStorage) {
    try {
      window.localStorage.removeItem(REPORT_FARM_NAME_STORAGE_KEY);
      window.localStorage.removeItem(CROP_SIM_OVERRIDES_STORAGE_KEY);
      window.localStorage.removeItem(LEGACY_CROP_SIM_OVERRIDES_STORAGE_KEY);
    } catch {
      // Depolama erişilemiyorsa sessiz geç
    }
  }
}

export async function clearAllLocalData(
  targetDb: TarlaMetriDatabase = db,
  options?: { purgeBrowserCaches?: boolean },
): Promise<void> {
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
      targetDb.subsidy_records,
      targetDb.machines,
      targetDb.machine_logs,
      targetDb.sync_deletions,
      targetDb.sync_meta,
    ],
    async () => {
      await targetDb.fields.clear();
      await targetDb.crop_seasons.clear();
      await targetDb.field_activities.clear();
      await targetDb.activity_photos.clear();
      await targetDb.soil_analyses.clear();
      await targetDb.weather_cache.clear();
      await targetDb.financial_records.clear();
      await targetDb.subsidy_records.clear();
      await targetDb.machines.clear();
      await targetDb.machine_logs.clear();
      await targetDb.sync_deletions.clear();
      await targetDb.sync_meta.clear();
    },
  );

  if (options?.purgeBrowserCaches ?? targetDb === db) {
    await purgeResidualUserBrowserCaches();
  }
}

export async function downloadBackupFile(): Promise<TarlaMetriBackupFile> {
  const backup = await exportDatabaseBackup();
  const json = JSON.stringify(backup, null, 2);
  const blob = new Blob([json], { type: 'application/json;charset=utf-8' });
  const dateStamp = new Date().toISOString().slice(0, 10);
  const fileName = `tarlametri-yedek-${dateStamp}.tarlametri.json`;
  if (isNativeApp()) {
    await saveOrShareBlobNative(
      blob,
      fileName,
      'TarlaMetri Yedeğini Paylaş veya Kaydet',
    );
    return backup;
  }
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = fileName;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(url);
  return backup;
}
