import { useEffect, useMemo, useState } from 'react';
import {
  db,
  loadActivityPhotoDataUrls,
  makeActivityPhotoKey,
} from '../db/database';
import {
  fetchAuthorizedPhotoDataUrl,
  isConfiguredWorkerPhotoUrl,
} from '../services/photoStorageService';
import type { FieldPhoto } from '../types';

export interface PhotoRefItem {
  activityId: string;
  fieldId?: string;
  photo: Pick<FieldPhoto, 'id' | 'dataUrl' | 'storageUrl' | 'takenAt'>;
}

/**
 * Bir fotoğrafın gösterilecek `src` adresini öncelik sırasıyla çözer:
 * 1) Nesne üzerinde hazır `dataUrl`
 * 2) Dexie `activity_photos` veya yetkili R2 önbelleğinden yüklenen `dataUrl`
 * 3) Harici (Worker dışı) `storageUrl` — korumalı R2 Worker URL'leri doğrudan `<img src>`
 *    üzerinden kimliksiz çağrılmaz, `useActivityPhotoUrls` ile Bearer token'lı çekilir.
 */
export function resolvePhotoSrc(
  activityId: string,
  photo: Pick<FieldPhoto, 'id' | 'dataUrl' | 'storageUrl'>,
  loadedMap?: ReadonlyMap<string, string>,
): string {
  if (photo.dataUrl) return photo.dataUrl;
  const fromDb = loadedMap?.get(makeActivityPhotoKey(activityId, photo.id));
  if (fromDb) return fromDb;
  if (photo.storageUrl && isConfiguredWorkerPhotoUrl(photo.storageUrl)) {
    return '';
  }
  return photo.storageUrl ?? '';
}

/** Aynı anda bellekte tutulacak maksimum Base64 fotoğraf sayısı (RAM sızıntı koruması) */
const MAX_CACHED_PHOTO_ENTRIES = 60;
const PHOTO_FETCH_CONCURRENCY = 3;

const inFlightRemoteFetches = new Map<string, Promise<string | null>>();

function fetchRemotePhotoDeduped(storageUrl: string): Promise<string | null> {
  const existing = inFlightRemoteFetches.get(storageUrl);
  if (existing) return existing;
  const task = fetchAuthorizedPhotoDataUrl(storageUrl).finally(() => {
    inFlightRemoteFetches.delete(storageUrl);
  });
  inFlightRemoteFetches.set(storageUrl, task);
  return task;
}

/**
 * Yalnızca ekranda görünür olan fotoğrafların Base64 verilerini önce yerel `activity_photos`
 * tablosundan tek toplu sorguda yükler; yerel önbellekte yoksa ve korumalı R2 Worker
 * `storageUrl` adresi varsa Firebase Auth Bearer token ile güvenle indirip yerel önbelleğe alır.
 * Görünümden çıkan eski fotoğrafları bellekten temizleyerek RAM şişmesini engeller.
 */
export function useActivityPhotoUrls(items: readonly PhotoRefItem[]): Map<string, string> {
  const missingEntries = useMemo(() => {
    const byKey = new Map<
      string,
      {
        key: string;
        activityId: string;
        fieldId: string;
        photoId: string;
        storageUrl?: string;
        takenAt: string;
      }
    >();
    for (const item of items) {
      if (!item.photo.dataUrl) {
        const key = makeActivityPhotoKey(item.activityId, item.photo.id);
        if (!byKey.has(key)) {
          byKey.set(key, {
            key,
            activityId: item.activityId,
            fieldId: item.fieldId ?? '',
            photoId: item.photo.id,
            storageUrl: item.photo.storageUrl,
            takenAt: item.photo.takenAt ?? new Date().toISOString(),
          });
        }
      }
    }
    return Array.from(byKey.values());
  }, [items]);

  const activeKeys = useMemo(
    () => new Set(missingEntries.map((p) => p.key)),
    [missingEntries],
  );

  const signature = useMemo(
    () =>
      missingEntries
        .map((p) => `${p.key}@${p.storageUrl ?? ''}`)
        .sort()
        .join('|'),
    [missingEntries],
  );

  const [loadedMap, setLoadedMap] = useState<Map<string, string>>(() => new Map());

  useEffect(() => {
    if (missingEntries.length === 0) {
      setLoadedMap((prev) => (prev.size === 0 ? prev : new Map()));
      return;
    }

    // Görünümden çıkan eski sayfaların fotoğraflarını bellekte sınırlı tut (LRU / aktif küme)
    setLoadedMap((prev) => {
      if (prev.size === 0) return prev;
      let changed = false;
      const pruned = new Map<string, string>();
      for (const [k, v] of prev.entries()) {
        if (activeKeys.has(k)) {
          pruned.set(k, v);
        } else {
          changed = true;
        }
      }
      return changed ? pruned : prev;
    });

    let active = true;

    const mergeEntriesIntoState = (entries: ReadonlyMap<string, string>) => {
      if (!active || entries.size === 0) return;
      setLoadedMap((prev) => {
        const next = new Map<string, string>();
        for (const [k, v] of prev.entries()) {
          if (activeKeys.has(k)) next.set(k, v);
        }
        entries.forEach((val, key) => {
          if (activeKeys.has(key)) next.set(key, val);
        });
        while (next.size > MAX_CACHED_PHOTO_ENTRIES) {
          const oldestKey = next.keys().next().value;
          if (oldestKey === undefined) break;
          next.delete(oldestKey);
        }
        return next;
      });
    };

    void (async () => {
      const localFetched = await loadActivityPhotoDataUrls(
        missingEntries.map((e) => ({ activityId: e.activityId, photoId: e.photoId })),
      );
      mergeEntriesIntoState(localFetched);

      // Yerel önbellekte bulunmayan korumalı R2 Worker fotoğraflarını Bearer token ile çek
      const remoteTargets = missingEntries.filter(
        (e) =>
          !localFetched.has(e.key) &&
          Boolean(e.storageUrl) &&
          isConfiguredWorkerPhotoUrl(e.storageUrl),
      );
      if (!active || remoteTargets.length === 0) return;

      let cursor = 0;
      const worker = async () => {
        while (active && cursor < remoteTargets.length) {
          const current = remoteTargets[cursor];
          cursor += 1;
          const dataUrl = await fetchRemotePhotoDeduped(current.storageUrl!);
          if (!active || !dataUrl) continue;

          // Çevrimdışı erişim + çıkışta tek noktadan silinebilmesi için yerel activity_photos tablosuna önbellekle
          try {
            const now = new Date().toISOString();
            await db.activity_photos.put({
              key: current.key,
              activityId: current.activityId,
              fieldId: current.fieldId,
              photoId: current.photoId,
              dataUrl,
              takenAt: current.takenAt,
              updatedAt: now,
            });
          } catch {
            // Depolama doluysa en azından mevcut oturum belleğinde göster
          }

          mergeEntriesIntoState(new Map([[current.key, dataUrl]]));
        }
      };

      const concurrency = Math.min(PHOTO_FETCH_CONCURRENCY, remoteTargets.length);
      await Promise.all(Array.from({ length: concurrency }, () => worker()));
    })();

    return () => {
      active = false;
    };
    // signature tüm eksik (activityId, photoId, storageUrl) kümesini deterministik olarak temsil eder
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [signature]);

  return loadedMap;
}
