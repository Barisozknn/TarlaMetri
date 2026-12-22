import { deleteUser, type User } from 'firebase/auth';
import {
  collection,
  doc,
  getDocs,
  writeBatch,
  type Firestore,
} from 'firebase/firestore';
import { db, type TarlaMetriDatabase } from '../db/database';
import type {
  CropSeason,
  Field,
  FieldActivity,
  FinancialRecord,
  SoilAnalysis,
} from '../types';
import type { Geometry } from '../types/geojson';
import { clearAllLocalData } from '../utils/backupService';

export type SyncState = 'idle' | 'syncing' | 'synced' | 'offline' | 'error';

export interface SyncResultSummary {
  uploadedCount: number;
  downloadedCount: number;
  deletedCount?: number;
  syncedAt: string;
}

export const FIRESTORE_COLLECTIONS = [
  'fields',
  'crop_seasons',
  'field_activities',
  'soil_analyses',
  'financial_records',
] as const;

export type FirestoreCollectionName = (typeof FIRESTORE_COLLECTIONS)[number];

interface TimestampedRecord {
  id: string;
  updatedAt: string;
}

/**
 * Yerel (IndexedDB) ve bulut (Firestore) kayıtlarını updatedAt zaman damgasına göre
 * çakışma güvenli (Last-Write-Wins) biçimde birleştirir.
 */
export function mergeRecordsByUpdatedAt<T extends TimestampedRecord>(
  localRecords: T[],
  remoteRecords: T[],
): {
  merged: T[];
  toUpload: T[];
  toDownload: T[];
} {
  const localMap = new Map(localRecords.map((r) => [r.id, r]));
  const remoteMap = new Map(remoteRecords.map((r) => [r.id, r]));
  const allIds = new Set([...localMap.keys(), ...remoteMap.keys()]);

  const merged: T[] = [];
  const toUpload: T[] = [];
  const toDownload: T[] = [];

  for (const id of allIds) {
    const local = localMap.get(id);
    const remote = remoteMap.get(id);

    if (local && !remote) {
      merged.push(local);
      toUpload.push(local);
    } else if (!local && remote) {
      merged.push(remote);
      toDownload.push(remote);
    } else if (local && remote) {
      const localMs = new Date(local.updatedAt).getTime();
      const remoteMs = new Date(remote.updatedAt).getTime();

      if (Number.isFinite(localMs) && Number.isFinite(remoteMs)) {
        if (localMs > remoteMs) {
          merged.push(local);
          toUpload.push(local);
        } else if (remoteMs > localMs) {
          merged.push(remote);
          toDownload.push(remote);
        } else {
          merged.push(remote);
        }
      } else {
        merged.push(local);
      }
    }
  }

  return { merged, toUpload, toDownload };
}

/**
 * Firestore undefined değerleri kabul etmez; nesne ve dizi (ör. photos[]) içindeki
 * tüm undefined alanları özyinelemeli olarak temizler.
 */
function stripUndefinedValue(value: unknown): unknown {
  if (Array.isArray(value)) {
    return value
      .filter((item) => item !== undefined)
      .map((item) => stripUndefinedValue(item));
  }
  if (value !== null && typeof value === 'object') {
    return stripUndefined(value as Record<string, unknown>);
  }
  return value;
}

function stripUndefined<T extends Record<string, unknown>>(obj: T): Record<string, unknown> {
  const result: Record<string, unknown> = {};
  for (const [key, value] of Object.entries(obj)) {
    if (value === undefined) continue;
    result[key] = stripUndefinedValue(value);
  }
  return result;
}

/**
 * ÖNEMLİ: Cloud Firestore iç içe dizileri (Polygon coordinates: number[][][])
 * doğrudan desteklemez. Bu nedenle tarla geometrisi Firestore'a `geometryJson`
 * string olarak yazılır ve okunurken tekrar GeoJSON nesnesine çevrilir.
 */
export function fieldToFirestoreDoc(field: Field): Record<string, unknown> {
  const { geometry, ...rest } = field;
  return stripUndefined({
    ...rest,
    geometryJson: JSON.stringify(geometry),
  });
}

export function firestoreDocToField(
  id: string,
  raw: Record<string, unknown>,
): Field {
  let geometry: Geometry;
  if (typeof raw.geometryJson === 'string') {
    geometry = JSON.parse(raw.geometryJson) as Geometry;
  } else {
    geometry = raw.geometry as Geometry;
  }

  return {
    id: typeof raw.id === 'string' ? raw.id : id,
    customName: String(raw.customName ?? 'Tarla'),
    ownershipType: (raw.ownershipType as Field['ownershipType']) ?? 'own',
    landUseType: (raw.landUseType as Field['landUseType'] | undefined) ?? undefined,
    leaseInfo: (raw.leaseInfo as Field['leaseInfo'] | undefined) ?? undefined,
    currentCrop: typeof raw.currentCrop === 'string' ? raw.currentCrop : undefined,
    color: String(raw.color ?? '#f59e0b'),
    tkgmInfo: (raw.tkgmInfo as Field['tkgmInfo'] | undefined) ?? undefined,
    calculatedAreaDekar: Number(raw.calculatedAreaDekar ?? 0),
    geometry,
    center: raw.center as [number, number],
    splitMeta: (raw.splitMeta as Field['splitMeta'] | undefined) ?? undefined,
    notes: typeof raw.notes === 'string' ? raw.notes : undefined,
    createdAt: String(raw.createdAt ?? new Date().toISOString()),
    updatedAt: String(raw.updatedAt ?? new Date().toISOString()),
  };
}

/**
 * Test edilebilirlik için Firestore okuma/yazma adaptörü.
 */
export interface CloudSyncAdapter {
  fetchCollection: (
    userId: string,
    collectionName: FirestoreCollectionName,
  ) => Promise<{ id: string; data: Record<string, unknown> }[]>;
  upsertDocuments: (
    userId: string,
    collectionName: FirestoreCollectionName,
    docs: { id: string; data: Record<string, unknown> }[],
  ) => Promise<void>;
  deleteDocuments?: (
    userId: string,
    collectionName: FirestoreCollectionName,
    docIds: string[],
  ) => Promise<void>;
  deleteAllUserData: (userId: string) => Promise<void>;
}

const FIRESTORE_BATCH_LIMIT = 450;

export function createFirestoreSyncAdapter(firestore: Firestore): CloudSyncAdapter {
  return {
    async fetchCollection(userId, collectionName) {
      const colRef = collection(firestore, 'users', userId, collectionName);
      const snapshot = await getDocs(colRef);
      return snapshot.docs.map((d) => ({
        id: d.id,
        data: d.data() as Record<string, unknown>,
      }));
    },

    async upsertDocuments(userId, collectionName, docsToSave) {
      for (let i = 0; i < docsToSave.length; i += FIRESTORE_BATCH_LIMIT) {
        const chunk = docsToSave.slice(i, i + FIRESTORE_BATCH_LIMIT);
        const batch = writeBatch(firestore);
        for (const item of chunk) {
          const docRef = doc(firestore, 'users', userId, collectionName, item.id);
          // Tam belge yazımı (merge: false) — temizlenen opsiyonel alanlar (ör. hasat sonrası currentCrop, not, maliyet) bulutta eski haliyle kalmasın
          batch.set(docRef, item.data);
        }
        await batch.commit();
      }
    },

    async deleteDocuments(userId, collectionName, docIds) {
      for (let i = 0; i < docIds.length; i += FIRESTORE_BATCH_LIMIT) {
        const chunk = docIds.slice(i, i + FIRESTORE_BATCH_LIMIT);
        const batch = writeBatch(firestore);
        for (const docId of chunk) {
          const docRef = doc(firestore, 'users', userId, collectionName, docId);
          batch.delete(docRef);
        }
        await batch.commit();
      }
    },

    async deleteAllUserData(userId) {
      for (const colName of FIRESTORE_COLLECTIONS) {
        const colRef = collection(firestore, 'users', userId, colName);
        const snapshot = await getDocs(colRef);
        const docsList = snapshot.docs;
        for (let i = 0; i < docsList.length; i += FIRESTORE_BATCH_LIMIT) {
          const chunk = docsList.slice(i, i + FIRESTORE_BATCH_LIMIT);
          const batch = writeBatch(firestore);
          chunk.forEach((d) => batch.delete(d.ref));
          await batch.commit();
        }
      }
    },
  };
}

function isRemoteTombstone(data: Record<string, unknown>): boolean {
  return data._deleted === true;
}

function getTombstoneTimestamp(data: Record<string, unknown>): string {
  if (typeof data.deletedAt === 'string' && data.deletedAt) return data.deletedAt;
  if (typeof data.updatedAt === 'string' && data.updatedAt) return data.updatedAt;
  return new Date(0).toISOString();
}

async function syncCollection<T extends TimestampedRecord>(
  collectionName: FirestoreCollectionName,
  localRecords: T[],
  userId: string,
  adapter: CloudSyncAdapter,
  targetDb: TarlaMetriDatabase,
  toDoc: (item: T) => Record<string, unknown>,
  fromDoc: (id: string, data: Record<string, unknown>) => T,
  putLocal: (items: T[]) => Promise<void>,
  deleteLocal: (ids: string[]) => Promise<void>,
): Promise<{ uploaded: number; downloaded: number; deleted: number }> {
  const remoteRaw = await adapter.fetchCollection(userId, collectionName);

  // Buluttaki belgeleri aktif kayıtlar ve silme izleri (tombstone) olarak ayır
  const remoteActiveRecords: T[] = [];
  const remoteTombstones = new Map<string, string>(); // docId -> deletedAt ISO

  for (const r of remoteRaw) {
    if (isRemoteTombstone(r.data)) {
      remoteTombstones.set(r.id, getTombstoneTimestamp(r.data));
    } else {
      remoteActiveRecords.push(fromDoc(r.id, r.data));
    }
  }

  // 1) Yerelde silinmiş kayıtlar için buluta silme izi (tombstone) yaz
  //    Böylece diğer cihazlar da eşitlendiğinde kaydı yerel veritabanlarından kesin olarak siler.
  const pendingDeletes = await targetDb.sync_deletions
    .where('collectionName')
    .equals(collectionName)
    .toArray();

  const localIdsSet = new Set(localRecords.map((r) => r.id));
  const tombstonesToUpload: { id: string; data: Record<string, unknown> }[] = [];
  const suppressedRemoteIds = new Set<string>();
  const resolvedDeleteKeys: string[] = [];

  for (const del of pendingDeletes) {
    if (localIdsSet.has(del.docId)) {
      // Kayıt yerelde yeniden oluşturulmuşsa eski silme kuyruğunu düşür
      resolvedDeleteKeys.push(del.key);
      continue;
    }

    const remoteMatch = remoteActiveRecords.find((r) => r.id === del.docId);
    const existingTombstoneAt = remoteTombstones.get(del.docId);
    const deletedMs = new Date(del.deletedAt).getTime();

    if (remoteMatch) {
      const remoteMs = new Date(remoteMatch.updatedAt).getTime();
      if (!Number.isFinite(remoteMs) || !Number.isFinite(deletedMs) || deletedMs >= remoteMs) {
        tombstonesToUpload.push({
          id: del.docId,
          data: {
            id: del.docId,
            _deleted: true,
            deletedAt: del.deletedAt,
            updatedAt: del.deletedAt,
          },
        });
        remoteTombstones.set(del.docId, del.deletedAt);
        suppressedRemoteIds.add(del.docId);
        resolvedDeleteKeys.push(del.key);
      } else {
        // Başka cihaz silme işleminden daha sonra güncelleme yaptıysa güncel sürümü koru
        resolvedDeleteKeys.push(del.key);
      }
    } else {
      // Bulutta aktif belge yoksa bile diğer cihazların haberdar olması için tombstone yoksa/eskiyse yaz
      const existingTombMs = existingTombstoneAt
        ? new Date(existingTombstoneAt).getTime()
        : NaN;
      if (!existingTombstoneAt || (Number.isFinite(deletedMs) && Number.isFinite(existingTombMs) && deletedMs > existingTombMs)) {
        tombstonesToUpload.push({
          id: del.docId,
          data: {
            id: del.docId,
            _deleted: true,
            deletedAt: del.deletedAt,
            updatedAt: del.deletedAt,
          },
        });
        remoteTombstones.set(del.docId, del.deletedAt);
      }
      resolvedDeleteKeys.push(del.key);
    }
  }

  let deletedCount = 0;
  if (tombstonesToUpload.length > 0) {
    await adapter.upsertDocuments(userId, collectionName, tombstonesToUpload);
    deletedCount += tombstonesToUpload.length;
  }

  if (resolvedDeleteKeys.length > 0) {
    await targetDb.sync_deletions.bulkDelete(resolvedDeleteKeys);
  }

  // 2) Başka cihazın buluta bıraktığı silme izlerini (tombstone) yerel veritabanına uygula
  const localIdsToDelete: string[] = [];
  const survivingLocalRecords: T[] = [];

  for (const local of localRecords) {
    const tombstoneAt = remoteTombstones.get(local.id);
    if (!tombstoneAt) {
      survivingLocalRecords.push(local);
      continue;
    }

    const localMs = new Date(local.updatedAt).getTime();
    const deletedMs = new Date(tombstoneAt).getTime();

    if (!Number.isFinite(localMs) || !Number.isFinite(deletedMs) || deletedMs >= localMs) {
      // Diğer cihaz bu kaydı bizim son güncellememizden sonra (veya aynı anda) silmiş -> yerelden de sil
      localIdsToDelete.push(local.id);
    } else {
      // Yereldeki güncelleme diğer cihazın silmesinden daha yeni -> canlı kayıt olarak koru ve buluta geri yaz
      survivingLocalRecords.push(local);
    }
  }

  if (localIdsToDelete.length > 0) {
    await deleteLocal(localIdsToDelete);
    deletedCount += localIdsToDelete.length;
  }

  const effectiveRemoteRecords =
    suppressedRemoteIds.size > 0
      ? remoteActiveRecords.filter((r) => !suppressedRemoteIds.has(r.id))
      : remoteActiveRecords;

  const { toUpload, toDownload } = mergeRecordsByUpdatedAt(
    survivingLocalRecords,
    effectiveRemoteRecords,
  );

  if (toUpload.length > 0) {
    await adapter.upsertDocuments(
      userId,
      collectionName,
      toUpload.map((item) => ({
        id: item.id,
        data: toDoc(item),
      })),
    );
  }

  if (toDownload.length > 0) {
    await putLocal(toDownload);
  }

  return {
    uploaded: toUpload.length,
    downloaded: toDownload.length,
    deleted: deletedCount,
  };
}

/**
 * 5 koleksiyonu (fields, crop_seasons, field_activities, soil_analyses, financial_records)
 * IndexedDB <-> Cloud Firestore arasında çift yönlü senkronize eder.
 */
export async function syncWithFirebase(
  userId: string,
  firestoreOrAdapter: Firestore | CloudSyncAdapter,
  targetDb: TarlaMetriDatabase = db,
): Promise<SyncResultSummary> {
  const adapter: CloudSyncAdapter =
    'fetchCollection' in firestoreOrAdapter
      ? firestoreOrAdapter
      : createFirestoreSyncAdapter(firestoreOrAdapter);

  let uploadedCount = 0;
  let downloadedCount = 0;
  let deletedCount = 0;

  const r1 = await syncCollection<Field>(
    'fields',
    await targetDb.fields.toArray(),
    userId,
    adapter,
    targetDb,
    fieldToFirestoreDoc,
    firestoreDocToField,
    async (items) => {
      await targetDb.fields.bulkPut(items);
    },
    async (ids) => {
      await targetDb.fields.bulkDelete(ids);
    },
  );
  uploadedCount += r1.uploaded;
  downloadedCount += r1.downloaded;
  deletedCount += r1.deleted;

  const r2 = await syncCollection<CropSeason>(
    'crop_seasons',
    await targetDb.crop_seasons.toArray(),
    userId,
    adapter,
    targetDb,
    (s) => stripUndefined({ ...s }),
    (id, data) => ({ ...(data as unknown as CropSeason), id }),
    async (items) => {
      await targetDb.crop_seasons.bulkPut(items);
    },
    async (ids) => {
      await targetDb.crop_seasons.bulkDelete(ids);
    },
  );
  uploadedCount += r2.uploaded;
  downloadedCount += r2.downloaded;
  deletedCount += r2.deleted;

  const r3 = await syncCollection<FieldActivity>(
    'field_activities',
    await targetDb.field_activities.toArray(),
    userId,
    adapter,
    targetDb,
    (a) => stripUndefined({ ...a }),
    (id, data) => ({ ...(data as unknown as FieldActivity), id }),
    async (items) => {
      await targetDb.field_activities.bulkPut(items);
    },
    async (ids) => {
      await targetDb.field_activities.bulkDelete(ids);
    },
  );
  uploadedCount += r3.uploaded;
  downloadedCount += r3.downloaded;
  deletedCount += r3.deleted;

  const r4 = await syncCollection<SoilAnalysis>(
    'soil_analyses',
    await targetDb.soil_analyses.toArray(),
    userId,
    adapter,
    targetDb,
    (s) => stripUndefined({ ...s }),
    (id, data) => ({ ...(data as unknown as SoilAnalysis), id }),
    async (items) => {
      await targetDb.soil_analyses.bulkPut(items);
    },
    async (ids) => {
      await targetDb.soil_analyses.bulkDelete(ids);
    },
  );
  uploadedCount += r4.uploaded;
  downloadedCount += r4.downloaded;
  deletedCount += r4.deleted;

  const r5 = await syncCollection<FinancialRecord>(
    'financial_records',
    await targetDb.financial_records.toArray(),
    userId,
    adapter,
    targetDb,
    (f) => stripUndefined({ ...f }),
    (id, data) => ({ ...(data as unknown as FinancialRecord), id }),
    async (items) => {
      await targetDb.financial_records.bulkPut(items);
    },
    async (ids) => {
      await targetDb.financial_records.bulkDelete(ids);
    },
  );
  uploadedCount += r5.uploaded;
  downloadedCount += r5.downloaded;
  deletedCount += r5.deleted;

  return {
    uploadedCount,
    downloadedCount,
    deletedCount,
    syncedAt: new Date().toISOString(),
  };
}

/**
 * Hesabı kapatmadan kullanıcının tüm Firestore bulut verilerini (ve yerel verileri) siler.
 * ("Hesap Verilerimi Sil" butonu)
 */
export async function deleteCloudAccountData(
  userId: string,
  firestoreOrAdapter: Firestore | CloudSyncAdapter,
  targetDb: TarlaMetriDatabase = db,
  clearLocal = true,
): Promise<void> {
  const adapter: CloudSyncAdapter =
    'deleteAllUserData' in firestoreOrAdapter
      ? firestoreOrAdapter
      : createFirestoreSyncAdapter(firestoreOrAdapter);

  await adapter.deleteAllUserData(userId);
  if (clearLocal) {
    await clearAllLocalData(targetDb);
  }
}

/**
 * Kullanıcının tüm Firestore bulut verilerini, yerel verilerini VE Firebase Auth
 * hesabını kalıcı olarak siler ("Hesabı Sil" butonu).
 */
export async function deleteCloudAccount(
  user: User,
  firestoreOrAdapter: Firestore | CloudSyncAdapter,
  targetDb: TarlaMetriDatabase = db,
  deleteUserFn: (u: User) => Promise<void> = deleteUser,
): Promise<void> {
  const adapter: CloudSyncAdapter =
    'deleteAllUserData' in firestoreOrAdapter
      ? firestoreOrAdapter
      : createFirestoreSyncAdapter(firestoreOrAdapter);

  // Önce bulut belgelerini temizle (Auth hala aktifken rules izin verir)
  await adapter.deleteAllUserData(user.uid);

  try {
    await deleteUserFn(user);
  } catch (err) {
    const code = (err as { code?: string })?.code;
    if (code === 'auth/requires-recent-login') {
      throw new Error(
        'Güvenlik gereği hesabınızı kalıcı silmek için lütfen çıkış yapıp tekrar giriş yaptıktan sonra yeniden deneyin.',
      );
    }
    throw err;
  }

  await clearAllLocalData(targetDb);
}
