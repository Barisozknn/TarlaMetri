import { deleteUser, type User } from 'firebase/auth';
import {
  collection,
  doc,
  getDocs,
  query,
  where,
  writeBatch,
  type Firestore,
} from 'firebase/firestore';
import {
  db,
  hydrateActivityPhotos,
  putActivitiesWithSeparatedPhotos,
  type TarlaMetriDatabase,
} from '../db/database';
import {
  getConfiguredPhotoUploader,
  type PhotoCloudUploader,
} from './photoStorageService';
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
  prunedTombstonesCount?: number;
  syncedAt: string;
  mode?: 'full' | 'delta';
}

export interface SyncOptions {
  /** True verilirse yerel delta imlecini atlayarak 5 koleksiyonda tam uzlaştırma yapar */
  forceFullSync?: boolean;
  /** Test edilebilirlik için isteğe bağlı zaman referansı */
  now?: Date;
  /** İsteğe bağlı harici bulut fotoğraf yükleyici (ör. Cloudflare R2 / Firebase Storage) */
  photoUploader?: PhotoCloudUploader | null;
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
    options?: { updatedSince?: string },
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

export const FIRESTORE_BATCH_LIMIT = 450;
/** Firestore tek batch HTTP payload sınırı 10 MiB; protobuf/üstveri marjıyla 4 MiB güvenli tavan */
export const FIRESTORE_BATCH_MAX_BYTES = 4 * 1024 * 1024;
/** Firestore tek belge sınırı 1 MiB (1.048.576 bayt); alan adı/indeks marjıyla 950 KB güvenli tavan */
export const FIRESTORE_DOC_MAX_BYTES = 950_000;
/** Cihazlar arası saat sapmasını (clock skew) kapsamak için delta sorgusu geriye dönük 2 dk örtüşme */
export const DELTA_SYNC_OVERLAP_MS = 2 * 60 * 1000;
/** Çok uzun süre çevrimdışı kalmış cihazların uzlaştırılması için 7 günde bir otomatik tam eşitleme */
export const FULL_SYNC_RECONCILE_INTERVAL_MS = 7 * 24 * 60 * 60 * 1000;
/** 90 günden eski bulut silme izleri (tombstone) tam eşitleme sırasında temizlenir */
export const TOMBSTONE_RETENTION_MS = 90 * 24 * 60 * 60 * 1000;

const utf8Encoder = typeof TextEncoder !== 'undefined' ? new TextEncoder() : null;

/**
 * Bir Firestore belgesinin tahmini UTF-8 payload boyutunu (bayt) hesaplar.
 */
export function estimateFirestorePayloadBytes(data: Record<string, unknown>): number {
  const serialized = JSON.stringify(data);
  const bodyBytes = utf8Encoder
    ? utf8Encoder.encode(serialized).byteLength
    : serialized.length * 2;
  return bodyBytes + 512;
}

/**
 * Belgeleri hem adet (maks. 450) hem toplam bayt boyutu (maks. 4 MiB) sınırlarına göre
 * güvenli Firestore writeBatch paketlerine böler. 1 MiB sınırına dayanan tek bir belge varsa
 * anlaşılmaz sunucu hatası yerine açıklayıcı Türkçe hata fırlatır.
 */
export function chunkDocumentsForBatch<
  T extends { id: string; data: Record<string, unknown> },
>(
  docs: T[],
  maxCount = FIRESTORE_BATCH_LIMIT,
  maxBytes = FIRESTORE_BATCH_MAX_BYTES,
  maxSingleDocBytes = FIRESTORE_DOC_MAX_BYTES,
): T[][] {
  const batches: T[][] = [];
  let currentBatch: T[] = [];
  let currentBytes = 0;

  for (const item of docs) {
    const docBytes = estimateFirestorePayloadBytes(item.data);
    if (docBytes > maxSingleDocBytes) {
      const kb = Math.round(docBytes / 1024);
      const maxKb = Math.round(maxSingleDocBytes / 1024);
      throw new Error(
        `Kayıt (${item.id}) bulut belge boyut sınırını aşıyor (~${kb} KB / maks. ${maxKb} KB). Lütfen ekli fotoğraf sayısını veya boyutunu azaltıp tekrar deneyin.`,
      );
    }

    if (
      currentBatch.length > 0 &&
      (currentBatch.length >= maxCount || currentBytes + docBytes > maxBytes)
    ) {
      batches.push(currentBatch);
      currentBatch = [];
      currentBytes = 0;
    }

    currentBatch.push(item);
    currentBytes += docBytes;
  }

  if (currentBatch.length > 0) {
    batches.push(currentBatch);
  }

  return batches;
}

export function createFirestoreSyncAdapter(firestore: Firestore): CloudSyncAdapter {
  return {
    async fetchCollection(userId, collectionName, options) {
      const colRef = collection(firestore, 'users', userId, collectionName);
      const snapshot = options?.updatedSince
        ? await getDocs(query(colRef, where('updatedAt', '>=', options.updatedSince)))
        : await getDocs(colRef);
      return snapshot.docs.map((d) => ({
        id: d.id,
        data: d.data() as Record<string, unknown>,
      }));
    },

    async upsertDocuments(userId, collectionName, docsToSave) {
      const batches = chunkDocumentsForBatch(docsToSave);
      for (const chunk of batches) {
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

async function prepareActivityForCloudUpload(
  activity: FieldActivity,
  userId: string,
  targetDb: TarlaMetriDatabase,
  photoUploader: PhotoCloudUploader | null,
): Promise<Record<string, unknown>> {
  const [hydrated] = await hydrateActivityPhotos([activity], targetDb);
  if (!hydrated.photos || hydrated.photos.length === 0) {
    return stripUndefined({ ...hydrated });
  }

  if (!photoUploader) {
    return stripUndefined({ ...hydrated });
  }

  let metadataUpdated = false;
  const offloadedPhotos = await Promise.all(
    hydrated.photos.map(async (photo) => {
      if (photo.storageUrl) {
        return { ...photo, dataUrl: '' };
      }
      if (!photo.dataUrl) {
        return photo;
      }
      const storageUrl = await photoUploader.uploadPhoto({
        userId,
        activityId: hydrated.id,
        photoId: photo.id,
        dataUrl: photo.dataUrl,
      });
      metadataUpdated = true;
      return {
        ...photo,
        storageUrl,
        dataUrl: '',
      };
    }),
  );

  if (metadataUpdated) {
    await targetDb.field_activities.put({
      ...activity,
      photos: offloadedPhotos,
    });
  }

  return stripUndefined({
    ...hydrated,
    photos: offloadedPhotos,
  });
}

async function syncCollection<T extends TimestampedRecord>(
  collectionName: FirestoreCollectionName,
  localRecords: T[],
  userId: string,
  adapter: CloudSyncAdapter,
  targetDb: TarlaMetriDatabase,
  toDoc: (item: T) => Record<string, unknown> | Promise<Record<string, unknown>>,
  fromDoc: (id: string, data: Record<string, unknown>) => T,
  putLocal: (items: T[]) => Promise<void>,
  deleteLocal: (ids: string[]) => Promise<void>,
  syncOptions?: SyncOptions,
): Promise<{
  uploaded: number;
  downloaded: number;
  deleted: number;
  prunedTombstones: number;
  mode: 'full' | 'delta';
}> {
  const metaKey = `${userId}:${collectionName}`;
  const existingMeta = await targetDb.sync_meta.get(metaKey);
  const nowMs = (syncOptions?.now ?? new Date()).getTime();
  const syncStartedAt = new Date(nowMs).toISOString();

  const lastFullMs = existingMeta?.lastFullSyncedAt
    ? new Date(existingMeta.lastFullSyncedAt).getTime()
    : NaN;
  const lastSyncMs = existingMeta?.lastSyncedAt
    ? new Date(existingMeta.lastSyncedAt).getTime()
    : NaN;

  const isDeltaSync =
    !syncOptions?.forceFullSync &&
    Boolean(existingMeta) &&
    Number.isFinite(lastSyncMs) &&
    Number.isFinite(lastFullMs) &&
    nowMs - lastFullMs < FULL_SYNC_RECONCILE_INTERVAL_MS;

  const remoteRaw = isDeltaSync
    ? await adapter.fetchCollection(userId, collectionName, {
        updatedSince: new Date(
          Math.max(0, Math.min(nowMs, lastSyncMs) - DELTA_SYNC_OVERLAP_MS),
        ).toISOString(),
      })
    : await adapter.fetchCollection(userId, collectionName);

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
  const deletedDocIds = new Set<string>();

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
        deletedDocIds.add(del.docId);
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
      deletedDocIds.add(del.docId);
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
      deletedDocIds.add(local.id);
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

  let toUpload: T[] = [];
  let toDownload: T[] = [];
  const nextSyncedVersions: Record<string, string> = isDeltaSync
    ? { ...(existingMeta?.syncedVersions ?? {}) }
    : {};

  if (!isDeltaSync) {
    // Tam senkronizasyon: tüm yerel ve uzak kayıtları karşılaştırıp imza haritasını sıfırdan kur
    const mergeRes = mergeRecordsByUpdatedAt(
      survivingLocalRecords,
      effectiveRemoteRecords,
    );
    toUpload = mergeRes.toUpload;
    toDownload = mergeRes.toDownload;
    for (const rec of mergeRes.merged) {
      nextSyncedVersions[rec.id] = rec.updatedAt;
    }
  } else {
    // Artırımlı (Delta) senkronizasyon: sadece değişen yerel kayıtları yükle, sadece gelen uzak farkları uygula
    for (const delId of deletedDocIds) {
      delete nextSyncedVersions[delId];
    }

    const localMap = new Map(survivingLocalRecords.map((r) => [r.id, r]));
    const remoteMap = new Map(effectiveRemoteRecords.map((r) => [r.id, r]));

    for (const remote of effectiveRemoteRecords) {
      const local = localMap.get(remote.id);
      if (!local) {
        toDownload.push(remote);
        nextSyncedVersions[remote.id] = remote.updatedAt;
      } else {
        const localMs = new Date(local.updatedAt).getTime();
        const remoteMs = new Date(remote.updatedAt).getTime();
        if (Number.isFinite(localMs) && Number.isFinite(remoteMs)) {
          if (remoteMs > localMs) {
            toDownload.push(remote);
            nextSyncedVersions[remote.id] = remote.updatedAt;
          } else if (localMs > remoteMs) {
            toUpload.push(local);
            nextSyncedVersions[local.id] = local.updatedAt;
          } else {
            nextSyncedVersions[remote.id] = remote.updatedAt;
          }
        } else {
          toUpload.push(local);
          nextSyncedVersions[local.id] = local.updatedAt;
        }
      }
    }

    for (const local of survivingLocalRecords) {
      if (remoteMap.has(local.id)) continue;
      if (nextSyncedVersions[local.id] !== local.updatedAt) {
        toUpload.push(local);
        nextSyncedVersions[local.id] = local.updatedAt;
      }
    }
  }

  if (toUpload.length > 0) {
    const preparedDocs = await Promise.all(
      toUpload.map(async (item) => ({
        id: item.id,
        data: await toDoc(item),
      })),
    );
    await adapter.upsertDocuments(userId, collectionName, preparedDocs);
  }

  if (toDownload.length > 0) {
    await putLocal(toDownload);
  }

  // Tam uzlaştırma sırasında 90 günden eski silme izlerini (tombstone) buluttan temizle
  let prunedTombstones = 0;
  if (!isDeltaSync && adapter.deleteDocuments && remoteTombstones.size > 0) {
    const uploadedIds = new Set(toUpload.map((item) => item.id));
    const newlyUploadedTombstones = new Set(tombstonesToUpload.map((t) => t.id));
    const expiredTombstoneIds: string[] = [];

    for (const [docId, deletedAtIso] of remoteTombstones.entries()) {
      if (uploadedIds.has(docId) || newlyUploadedTombstones.has(docId)) continue;
      const deletedMs = new Date(deletedAtIso).getTime();
      if (Number.isFinite(deletedMs) && nowMs - deletedMs > TOMBSTONE_RETENTION_MS) {
        expiredTombstoneIds.push(docId);
      }
    }

    if (expiredTombstoneIds.length > 0) {
      await adapter.deleteDocuments(userId, collectionName, expiredTombstoneIds);
      prunedTombstones = expiredTombstoneIds.length;
    }
  }

  // Tüm yazma/indirme adımları başarıyla tamamlandığında yeni delta imlecini kaydet
  await targetDb.sync_meta.put({
    key: metaKey,
    userId,
    collectionName,
    lastSyncedAt: syncStartedAt,
    lastFullSyncedAt: isDeltaSync ? existingMeta!.lastFullSyncedAt : syncStartedAt,
    syncedVersions: nextSyncedVersions,
  });

  return {
    uploaded: toUpload.length,
    downloaded: toDownload.length,
    deleted: deletedCount,
    prunedTombstones,
    mode: isDeltaSync ? 'delta' : 'full',
  };
}

/**
 * 5 koleksiyonu (fields, crop_seasons, field_activities, soil_analyses, financial_records)
 * IndexedDB <-> Cloud Firestore arasında çift yönlü (ilk açılışta tam, sonrasında artırımlı delta) senkronize eder.
 */
export async function syncWithFirebase(
  userId: string,
  firestoreOrAdapter: Firestore | CloudSyncAdapter,
  targetDb: TarlaMetriDatabase = db,
  options?: SyncOptions,
): Promise<SyncResultSummary> {
  const adapter: CloudSyncAdapter =
    'fetchCollection' in firestoreOrAdapter
      ? firestoreOrAdapter
      : createFirestoreSyncAdapter(firestoreOrAdapter);

  const photoUploader =
    options?.photoUploader !== undefined
      ? options.photoUploader
      : getConfiguredPhotoUploader();

  let uploadedCount = 0;
  let downloadedCount = 0;
  let deletedCount = 0;
  let prunedTombstonesCount = 0;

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
    options,
  );
  uploadedCount += r1.uploaded;
  downloadedCount += r1.downloaded;
  deletedCount += r1.deleted;
  prunedTombstonesCount += r1.prunedTombstones;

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
    options,
  );
  uploadedCount += r2.uploaded;
  downloadedCount += r2.downloaded;
  deletedCount += r2.deleted;
  prunedTombstonesCount += r2.prunedTombstones;

  const r3 = await syncCollection<FieldActivity>(
    'field_activities',
    await targetDb.field_activities.toArray(),
    userId,
    adapter,
    targetDb,
    (a) => prepareActivityForCloudUpload(a, userId, targetDb, photoUploader),
    (id, data) => ({ ...(data as unknown as FieldActivity), id }),
    async (items) => {
      await putActivitiesWithSeparatedPhotos(items, targetDb);
    },
    async (ids) => {
      await targetDb.transaction(
        'rw',
        [targetDb.field_activities, targetDb.activity_photos],
        async () => {
          await targetDb.field_activities.bulkDelete(ids);
          if (ids.length > 0) {
            await targetDb.activity_photos.where('activityId').anyOf(ids).delete();
          }
        },
      );
    },
    options,
  );
  uploadedCount += r3.uploaded;
  downloadedCount += r3.downloaded;
  deletedCount += r3.deleted;
  prunedTombstonesCount += r3.prunedTombstones;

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
    options,
  );
  uploadedCount += r4.uploaded;
  downloadedCount += r4.downloaded;
  deletedCount += r4.deleted;
  prunedTombstonesCount += r4.prunedTombstones;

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
    options,
  );
  uploadedCount += r5.uploaded;
  downloadedCount += r5.downloaded;
  deletedCount += r5.deleted;
  prunedTombstonesCount += r5.prunedTombstones;

  const allDelta = [r1, r2, r3, r4, r5].every((r) => r.mode === 'delta');

  return {
    uploadedCount,
    downloadedCount,
    deletedCount,
    prunedTombstonesCount,
    syncedAt: new Date().toISOString(),
    mode: allDelta ? 'delta' : 'full',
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
  photoUploader: PhotoCloudUploader | null | undefined = undefined,
): Promise<void> {
  const adapter: CloudSyncAdapter =
    'deleteAllUserData' in firestoreOrAdapter
      ? firestoreOrAdapter
      : createFirestoreSyncAdapter(firestoreOrAdapter);

  const uploader =
    photoUploader !== undefined ? photoUploader : getConfiguredPhotoUploader();
  if (uploader?.deleteAllUserPhotos) {
    try {
      await uploader.deleteAllUserPhotos();
    } catch {
      // Harici fotoğraf deposu erişilemese bile Firestore veri silmeyi engelleme
    }
  }

  await adapter.deleteAllUserData(userId);
  if (clearLocal) {
    await clearAllLocalData(targetDb);
  } else {
    await targetDb.sync_meta.where('userId').equals(userId).delete();
  }
}

/**
 * Kullanıcının tüm Firestore bulut verilerini, R2 fotoğraflarını, yerel verilerini VE Firebase Auth
 * hesabını kalıcı olarak siler ("Hesabı Sil" butonu).
 */
export async function deleteCloudAccount(
  user: User,
  firestoreOrAdapter: Firestore | CloudSyncAdapter,
  targetDb: TarlaMetriDatabase = db,
  deleteUserFn: (u: User) => Promise<void> = deleteUser,
  photoUploader: PhotoCloudUploader | null | undefined = undefined,
): Promise<void> {
  const adapter: CloudSyncAdapter =
    'deleteAllUserData' in firestoreOrAdapter
      ? firestoreOrAdapter
      : createFirestoreSyncAdapter(firestoreOrAdapter);

  // Önce R2 fotoğraflarını ve bulut belgelerini temizle (Auth hala aktifken token & rules izin verir)
  const uploader =
    photoUploader !== undefined ? photoUploader : getConfiguredPhotoUploader();
  if (uploader?.deleteAllUserPhotos) {
    try {
      await uploader.deleteAllUserPhotos();
    } catch {
      // Harici fotoğraf deposu erişilemese bile hesap silmeyi engelleme
    }
  }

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
