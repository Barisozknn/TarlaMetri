import { getFirebaseServices } from '../lib/firebaseClient';

/**
 * İsteğe bağlı harici bulut fotoğraf deposu adaptörü (Cloudflare R2 Worker).
 *
 * `VITE_PHOTO_UPLOAD_ENDPOINT` ortam değişkeni tanımlı değilse null döner ve uygulama
 * ücretsiz Firestore Base64 + yerel Dexie `activity_photos` modunda çalışmaya devam eder.
 * Tanımlandığında, bulut senkronizasyonu fotoğrafları Firebase Auth ID Token (`Bearer`)
 * doğrulamasıyla Cloudflare R2'ye yükler ve Firestore'a yalnızca HTTPS `storageUrl` yazar.
 */

export interface PhotoUploadRequest {
  userId: string;
  activityId: string;
  photoId: string;
  dataUrl: string;
}

export interface PhotoCloudUploader {
  uploadPhoto: (req: PhotoUploadRequest) => Promise<string>;
  deleteAllUserPhotos?: () => Promise<void>;
}

export function getPhotoUploadEndpoint(): string | null {
  const raw = (import.meta.env.VITE_PHOTO_UPLOAD_ENDPOINT as string | undefined)?.trim();
  if (!raw || !/^https?:\/\//i.test(raw)) {
    return null;
  }
  return raw;
}

async function getDefaultFirebaseIdToken(): Promise<string | null> {
  const services = getFirebaseServices();
  const currentUser = services?.auth.currentUser;
  if (!currentUser) return null;
  try {
    return await currentUser.getIdToken();
  } catch {
    return null;
  }
}

export function createHttpPhotoUploader(
  endpoint: string,
  fetchImpl: typeof fetch = fetch,
  getIdToken: () => Promise<string | null> = getDefaultFirebaseIdToken,
): PhotoCloudUploader {
  return {
    async uploadPhoto(req) {
      const headers: Record<string, string> = {
        'Content-Type': 'application/json',
      };
      const token = await getIdToken();
      if (token) {
        headers.Authorization = `Bearer ${token}`;
      }

      const response = await fetchImpl(endpoint, {
        method: 'POST',
        headers,
        body: JSON.stringify(req),
      });

      if (!response.ok) {
        let serverError = '';
        try {
          const errJson = (await response.json()) as { error?: unknown };
          if (typeof errJson.error === 'string') serverError = ` — ${errJson.error}`;
        } catch {
          // JSON hata gövdesi yoksa HTTP kodu yeterlidir
        }
        throw new Error(
          `Fotoğraf bulut deposuna yüklenemedi (HTTP ${response.status}${serverError}).`,
        );
      }

      const payload = (await response.json()) as { url?: unknown; storageUrl?: unknown };
      const resolvedUrl =
        typeof payload.storageUrl === 'string'
          ? payload.storageUrl
          : typeof payload.url === 'string'
            ? payload.url
            : null;

      if (!resolvedUrl || !/^https?:\/\//i.test(resolvedUrl)) {
        throw new Error('Bulut fotoğraf servisi geçerli bir URL döndürmedi.');
      }

      return resolvedUrl;
    },

    async deleteAllUserPhotos() {
      const token = await getIdToken();
      if (!token) return;
      const deleteUrl = new URL('/user-photos', endpoint).toString();
      const response = await fetchImpl(deleteUrl, {
        method: 'DELETE',
        headers: {
          Authorization: `Bearer ${token}`,
        },
      });
      if (!response.ok) {
        throw new Error(
          `Bulut fotoğrafları temizlenemedi (HTTP ${response.status}).`,
        );
      }
    },
  };
}

export function getConfiguredPhotoUploader(): PhotoCloudUploader | null {
  const endpoint = getPhotoUploadEndpoint();
  return endpoint ? createHttpPhotoUploader(endpoint) : null;
}
