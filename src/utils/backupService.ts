import {
  db,
  hydrateActivityPhotos,
  putActivitiesWithSeparatedPhotos,
  type TarlaMetriDatabase,
} from '../db/database';
import type {
  CropSeason,
  Field,
  FieldActivity,
  FinancialRecord,
  SoilAnalysis,
} from '../types';

export const BACKUP_FORMAT_SIGNATURE = 'tarlametri-backup';
export const BACKUP_SCHEMA_VERSION = 2;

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
  };
}

export interface RestoreSummary {
  fieldsCount: number;
  seasonsCount: number;
  activitiesCount: number;
  soilAnalysesCount: number;
  financialRecordsCount: number;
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
  ] = await Promise.all([
    targetDb.fields.toArray(),
    targetDb.crop_seasons.toArray(),
    targetDb.field_activities.toArray(),
    targetDb.soil_analyses.toArray(),
    targetDb.financial_records.toArray(),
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

/**
 * Yüklenen yedek metnini ayrıştırır ve şemasını sıkı biçimde doğrular.
 * Geçersiz veya bozuk dosyada anlaşılır Türkçe hata fırlatır (veritabanına dokunmaz).
 */
export function parseAndValidateBackup(rawText: string): TarlaMetriBackupFile {
  const trimmed = rawText.trim();
  if (!trimmed) {
    throw new Error('Yedek dosyası boş.');
  }

  let parsed: unknown;
  try {
    parsed = JSON.parse(trimmed);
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

  // Her kaydın temel kimlik ve tarla geometrisi bütünlüğünü kontrol et
  for (const field of data.fields) {
    if (
      !isRecordWithId(field) ||
      typeof field.customName !== 'string' ||
      !field.geometry ||
      (field.geometry.type !== 'Polygon' && field.geometry.type !== 'MultiPolygon')
    ) {
      throw new Error(
        'Yedek dosyasındaki tarla kayıtlarından biri bozuk geometri içeriyor. Geri yükleme iptal edildi.',
      );
    }
  }

  for (const season of data.crop_seasons) {
    if (!isRecordWithId(season) || typeof season.fieldId !== 'string') {
      throw new Error('Yedek dosyasındaki sezon kayıtlarından biri geçersiz.');
    }
  }

  for (const act of data.field_activities) {
    if (!isRecordWithId(act) || typeof act.fieldId !== 'string') {
      throw new Error('Yedek dosyasındaki işlem kayıtlarından biri geçersiz.');
    }
  }

  for (const soil of data.soil_analyses) {
    if (!isRecordWithId(soil) || typeof soil.fieldId !== 'string') {
      throw new Error('Yedek dosyasındaki toprak analizi kayıtlarından biri geçersiz.');
    }
  }

  if (data.financial_records !== undefined) {
    if (!Array.isArray(data.financial_records)) {
      throw new Error('Yedek dosyasındaki finans kayıtları geçersiz.');
    }
    for (const fin of data.financial_records) {
      if (!isRecordWithId(fin) || typeof fin.amountTry !== 'number') {
        throw new Error('Yedek dosyasındaki gelir-gider kayıtlarından biri geçersiz.');
      }
    }
  }

  return candidate as TarlaMetriBackupFile;
}

/**
 * Doğrulanmış yedek dosyasını atomik transaction içinde geri yükler.
 * - mode = 'replace': Mevcut tabloları temizler ve yedeği eksiksiz yazar.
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
  } = backup.data;

  await targetDb.transaction(
    'rw',
    [
      targetDb.fields,
      targetDb.crop_seasons,
      targetDb.field_activities,
      targetDb.activity_photos,
      targetDb.soil_analyses,
      targetDb.financial_records,
      targetDb.sync_deletions,
      targetDb.sync_meta,
    ],
    async () => {
      // Yedek geri yüklendiğinde bir sonraki senkronizasyonun tam uzlaştırma yapması için delta imlecini sıfırla
      await targetDb.sync_meta.clear();

      if (mode === 'replace') {
        await targetDb.fields.clear();
        await targetDb.crop_seasons.clear();
        await targetDb.field_activities.clear();
        await targetDb.activity_photos.clear();
        await targetDb.soil_analyses.clear();
        await targetDb.financial_records.clear();
        await targetDb.sync_deletions.clear();
      } else {
        const restoredKeys = [
          ...fields.map((f) => `fields:${f.id}`),
          ...crop_seasons.map((s) => `crop_seasons:${s.id}`),
          ...field_activities.map((a) => `field_activities:${a.id}`),
          ...soil_analyses.map((s) => `soil_analyses:${s.id}`),
          ...financial_records.map((r) => `financial_records:${r.id}`),
        ];
        if (restoredKeys.length > 0) {
          await targetDb.sync_deletions.bulkDelete(restoredKeys);
        }
      }

      if (fields.length > 0) await targetDb.fields.bulkPut(fields);
      if (crop_seasons.length > 0) await targetDb.crop_seasons.bulkPut(crop_seasons);
      if (soil_analyses.length > 0) {
        await targetDb.soil_analyses.bulkPut(soil_analyses);
      }
      if (financial_records.length > 0) {
        await targetDb.financial_records.bulkPut(financial_records);
      }
    },
  );

  // İşlemleri ve gömülü fotoğraflarını `field_activities` + `activity_photos` olarak ayrıştırarak yaz
  if (field_activities.length > 0) {
    await putActivitiesWithSeparatedPhotos(field_activities, targetDb);
  }

  return {
    fieldsCount: fields.length,
    seasonsCount: crop_seasons.length,
    activitiesCount: field_activities.length,
    soilAnalysesCount: soil_analyses.length,
    financialRecordsCount: financial_records.length,
    mode,
  };
}

export async function clearAllLocalData(
  targetDb: TarlaMetriDatabase = db,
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
      await targetDb.sync_deletions.clear();
      await targetDb.sync_meta.clear();
    },
  );
}

export async function downloadBackupFile(): Promise<TarlaMetriBackupFile> {
  const backup = await exportDatabaseBackup();
  const json = JSON.stringify(backup, null, 2);
  const blob = new Blob([json], { type: 'application/json;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const dateStamp = new Date().toISOString().slice(0, 10);
  const link = document.createElement('a');
  link.href = url;
  link.download = `tarlametri-yedek-${dateStamp}.tarlametri.json`;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(url);
  return backup;
}
