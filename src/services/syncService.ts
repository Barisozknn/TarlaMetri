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
 * Firestore undefined değerleri kabul etmez; nesnedeki undefined alanları temizler.
 */
function stripUndefined<T extends Record<string, unknown>>(obj: T): Record<string, unknown> {
  const result: Record<string, unknown> = {};
  for (const [key, value] of Object.entries(obj)) {
    if (value === undefined) continue;
    if (value !== null && typeof value === 'object' && !Array.isArray(value)) {
      result[key] = stripUndefined(value as Record<string, unknown>);
    } else {
      result[key] = value;
    }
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
    currentCrop: typeof raw.currentCrop === 'string' ? raw.currentCrop : undefined,
    color: String(raw.color ?? '#f59e0b'),
    tkgmInfo: (raw.tkgmInfo as Field['tkgmInfo'] | undefined) ?? undefined,
    calculatedAreaDekar: Number(raw.calculatedAreaDekar ?? 0),
    geometry,
    center: raw.center as [number, number],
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
          batch.set(docRef, item.data, { merge: true });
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

async function syncCollection<T extends TimestampedRecord>(
  collectionName: FirestoreCollectionName,
  localRecords: T[],
  userId: string,
  adapter: CloudSyncAdapter,
  toDoc: (item: T) => Record<string, unknown>,
  fromDoc: (id: string, data: Record<string, unknown>) => T,
  putLocal: (items: T[]) => Promise<void>,
): Promise<{ uploaded: number; downloaded: number }> {
  const remoteRaw = await adapter.fetchCollection(userId, collectionName);
  const remoteRecords = remoteRaw.map((r) => fromDoc(r.id, r.data));

  const { toUpload, toDownload } = mergeRecordsByUpdatedAt(
    localRecords,
    remoteRecords,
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

  return { uploaded: toUpload.length, downloaded: toDownload.length };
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

  const r1 = await syncCollection<Field>(
    'fields',
    await targetDb.fields.toArray(),
    userId,
    adapter,
    fieldToFirestoreDoc,
    firestoreDocToField,
    async (items) => {
      await targetDb.fields.bulkPut(items);
    },
  );
  uploadedCount += r1.uploaded;
  downloadedCount += r1.downloaded;

  const r2 = await syncCollection<CropSeason>(
    'crop_seasons',
    await targetDb.crop_seasons.toArray(),
    userId,
    adapter,
    (s) => stripUndefined({ ...s }),
    (id, data) => ({ ...(data as unknown as CropSeason), id }),
    async (items) => {
      await targetDb.crop_seasons.bulkPut(items);
    },
  );
  uploadedCount += r2.uploaded;
  downloadedCount += r2.downloaded;

  const r3 = await syncCollection<FieldActivity>(
    'field_activities',
    await targetDb.field_activities.toArray(),
    userId,
    adapter,
    (a) => stripUndefined({ ...a }),
    (id, data) => ({ ...(data as unknown as FieldActivity), id }),
    async (items) => {
      await targetDb.field_activities.bulkPut(items);
    },
  );
  uploadedCount += r3.uploaded;
  downloadedCount += r3.downloaded;

  const r4 = await syncCollection<SoilAnalysis>(
    'soil_analyses',
    await targetDb.soil_analyses.toArray(),
    userId,
    adapter,
    (s) => stripUndefined({ ...s }),
    (id, data) => ({ ...(data as unknown as SoilAnalysis), id }),
    async (items) => {
      await targetDb.soil_analyses.bulkPut(items);
    },
  );
  uploadedCount += r4.uploaded;
  downloadedCount += r4.downloaded;

  const r5 = await syncCollection<FinancialRecord>(
    'financial_records',
    await targetDb.financial_records.toArray(),
    userId,
    adapter,
    (f) => stripUndefined({ ...f }),
    (id, data) => ({ ...(data as unknown as FinancialRecord), id }),
    async (items) => {
      await targetDb.financial_records.bulkPut(items);
    },
  );
  uploadedCount += r5.uploaded;
  downloadedCount += r5.downloaded;

  return {
    uploadedCount,
    downloadedCount,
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
