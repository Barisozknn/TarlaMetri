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

/**
 * Yalnızca ekranda görünür olan fotoğrafların Base64 verilerini `activity_photos`
 * tablosundan tek toplu sorguda yükler. Zaten `dataUrl` veya `storageUrl` taşıyan
 * fotoğraflar için veritabanına hiç dokunmaz.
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

  const signature = useMemo(
    () =>
      missingPairs
        .map((p) => makeActivityPhotoKey(p.activityId, p.photoId))
        .sort()
        .join('|'),
    [missingPairs],
  );

  const [loadedMap, setLoadedMap] = useState<Map<string, string>>(() => new Map());

  useEffect(() => {
    if (missingPairs.length === 0) return;
    let active = true;
    void loadActivityPhotoDataUrls(missingPairs).then((fetched) => {
      if (!active || fetched.size === 0) return;
      setLoadedMap((prev) => {
        const next = new Map(prev);
        fetched.forEach((val, key) => next.set(key, val));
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
