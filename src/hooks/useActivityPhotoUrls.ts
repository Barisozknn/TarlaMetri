import { useEffect, useMemo, useState } from 'react';
import {
  loadActivityPhotoDataUrls,
  makeActivityPhotoKey,
} from '../db/database';
import type { FieldPhoto } from '../types';

export interface PhotoRefItem {
  activityId: string;
  photo: Pick<FieldPhoto, 'id' | 'dataUrl' | 'storageUrl'>;
}

/**
 * Bir fotoğrafın gösterilecek `src` adresini öncelik sırasıyla çözer:
 * 1) Nesne üzerinde hazır `dataUrl`
 * 2) Dexie `activity_photos` tablosundan tembel yüklenen `dataUrl`
 * 3) Harici nesne deposu `storageUrl`
 */
export function resolvePhotoSrc(
  activityId: string,
  photo: Pick<FieldPhoto, 'id' | 'dataUrl' | 'storageUrl'>,
  loadedMap?: ReadonlyMap<string, string>,
): string {
  if (photo.dataUrl) return photo.dataUrl;
  const fromDb = loadedMap?.get(makeActivityPhotoKey(activityId, photo.id));
  if (fromDb) return fromDb;
  return photo.storageUrl ?? '';
}

/** Aynı anda bellekte tutulacak maksimum Base64 fotoğraf sayısı (RAM sızıntı koruması) */
const MAX_CACHED_PHOTO_ENTRIES = 60;

/**
 * Yalnızca ekranda görünür olan fotoğrafların Base64 verilerini `activity_photos`
 * tablosundan tek toplu sorguda yükler. Görünümden çıkan eski fotoğrafları bellekten
 * temizleyerek uzun galeri oturumlarında RAM şişmesini engeller.
 */
export function useActivityPhotoUrls(items: readonly PhotoRefItem[]): Map<string, string> {
  const missingPairs = useMemo(() => {
    const pairs: { activityId: string; photoId: string }[] = [];
    for (const item of items) {
      // storageUrl olsa bile çevrimdışı hız/erişim için önce yerel activity_photos önbelleğine bak
      if (!item.photo.dataUrl) {
        pairs.push({ activityId: item.activityId, photoId: item.photo.id });
      }
    }
    return pairs;
  }, [items]);

  const activeKeys = useMemo(
    () => new Set(missingPairs.map((p) => makeActivityPhotoKey(p.activityId, p.photoId))),
    [missingPairs],
  );

  const signature = useMemo(
    () => Array.from(activeKeys).sort().join('|'),
    [activeKeys],
  );

  const [loadedMap, setLoadedMap] = useState<Map<string, string>>(() => new Map());

  useEffect(() => {
    if (missingPairs.length === 0) {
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
    void loadActivityPhotoDataUrls(missingPairs).then((fetched) => {
      if (!active || fetched.size === 0) return;
      setLoadedMap((prev) => {
        const next = new Map<string, string>();
        for (const [k, v] of prev.entries()) {
          if (activeKeys.has(k)) next.set(k, v);
        }
        fetched.forEach((val, key) => {
          if (activeKeys.has(key)) next.set(key, val);
        });
        while (next.size > MAX_CACHED_PHOTO_ENTRIES) {
          const oldestKey = next.keys().next().value;
          if (oldestKey === undefined) break;
          next.delete(oldestKey);
        }
        return next;
      });
    });
    return () => {
      active = false;
    };
    // signature tüm eksik (activityId, photoId) kümesini deterministik olarak temsil eder
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [signature]);

  return loadedMap;
}
