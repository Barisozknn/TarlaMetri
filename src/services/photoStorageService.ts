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
  deletePhoto?: (storageUrl: string) => Promise<void>;
  deleteAllUserPhotos?: () => Promise<void>;
}

export function getPhotoUploadEndpoint(): string | null {
  const raw = (import.meta.env.VITE_PHOTO_UPLOAD_ENDPOINT as string | undefined)?.trim();
  if (!raw || !/^https?:\/\//i.test(raw)) {
    return null;
  }
  return raw;
}

export const PHOTO_UPLOAD_TIMEOUT_MS = 20_000;

async function getDefaultFirebaseIdToken(forceRefresh = false): Promise<string | null> {
  const services = getFirebaseServices();
  const currentUser = services?.auth.currentUser;
  if (!currentUser) return null;
  try {
    return await currentUser.getIdToken(forceRefresh);
  } catch {
    return null;
  }
}

async function fetchWithTimeout(
  fetchImpl: typeof fetch,
  url: string,
  init: RequestInit,
  timeoutMs: number,
  timeoutMessage: string,
): Promise<Response> {
  if (typeof AbortController === 'undefined' || timeoutMs <= 0) {
    return fetchImpl(url, init);
  }

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    return await fetchImpl(url, { ...init, signal: controller.signal });
  } catch (err) {
    if (err instanceof Error && err.name === 'AbortError') {
      throw new Error(timeoutMessage);
    }
    throw err;
  } finally {
    clearTimeout(timer);
  }
}

export function createHttpPhotoUploader(
  endpoint: string,
  fetchImpl: typeof fetch = fetch,
  getIdToken: (forceRefresh?: boolean) => Promise<string | null> = getDefaultFirebaseIdToken,
  timeoutMs: number = PHOTO_UPLOAD_TIMEOUT_MS,
): PhotoCloudUploader {
  return {
    async uploadPhoto(req) {
      const sendRequest = async (token: string | null) => {
        const headers: Record<string, string> = {
          'Content-Type': 'application/json',
        };
        if (token) {
          headers.Authorization = `Bearer ${token}`;
        }
        return fetchWithTimeout(
          fetchImpl,
          endpoint,
          {
            method: 'POST',
            headers,
            body: JSON.stringify(req),
          },
          timeoutMs,
          `Fotoğraf yükleme isteği zaman aşımına uğradı (${Math.round(timeoutMs / 1000)} sn). İnternet bağlantınızı kontrol edip tekrar deneyin.`,
        );
      };

      const initialToken = await getIdToken(false);
      let response = await sendRequest(initialToken);

      // Süresi dolmuş Firebase JWT durumunda token'ı bir kez yenileyip tekrar dene
      if (response.status === 401) {
        const refreshedToken = await getIdToken(true);
        if (refreshedToken && refreshedToken !== initialToken) {
          response = await sendRequest(refreshedToken);
        }
      }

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

    async deletePhoto(storageUrl) {
      let targetUrl: URL;
      let endpointUrl: URL;
      try {
        targetUrl = new URL(storageUrl);
        endpointUrl = new URL(endpoint);
      } catch {
        return;
      }
      // Yalnızca kendi yapılandırılmış Worker kökenindeki /photos/ nesnelerine Bearer token gönder
      if (
        targetUrl.origin !== endpointUrl.origin ||
        !targetUrl.pathname.startsWith('/photos/')
      ) {
        return;
      }

      const initialToken = await getIdToken(false);
      if (!initialToken) return;

      const sendDelete = (token: string) =>
        fetchWithTimeout(
          fetchImpl,
          targetUrl.toString(),
          {
            method: 'DELETE',
            headers: { Authorization: `Bearer ${token}` },
          },
          timeoutMs,
          `Bulut fotoğraf silme isteği zaman aşımına uğradı (${Math.round(timeoutMs / 1000)} sn).`,
        );

      let response = await sendDelete(initialToken);
      if (response.status === 401) {
        const refreshedToken = await getIdToken(true);
        if (refreshedToken && refreshedToken !== initialToken) {
          response = await sendDelete(refreshedToken);
        }
      }
      if (!response.ok && response.status !== 404) {
        throw new Error(`Bulut fotoğrafı silinemedi (HTTP ${response.status}).`);
      }
    },

    async deleteAllUserPhotos() {
      const initialToken = await getIdToken(false);
      if (!initialToken) return;
      const deleteUrl = new URL('/user-photos', endpoint).toString();
      const sendDelete = (token: string) =>
        fetchWithTimeout(
          fetchImpl,
          deleteUrl,
          {
            method: 'DELETE',
            headers: {
              Authorization: `Bearer ${token}`,
            },
          },
          timeoutMs,
          `Bulut fotoğraf silme isteği zaman aşımına uğradı (${Math.round(timeoutMs / 1000)} sn).`,
        );

      let response = await sendDelete(initialToken);
      if (response.status === 401) {
        const refreshedToken = await getIdToken(true);
        if (refreshedToken && refreshedToken !== initialToken) {
          response = await sendDelete(refreshedToken);
        }
      }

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

/**
 * Silinen işlem/sezon/tarlaya ait harici R2 fotoğraflarını en iyi çaba (best-effort)
 * yaklaşımıyla arka planda temizler; çevrimdışıysa veya hata olursa yerel silmeyi engellemez.
 */
export async function deleteCloudPhotosBestEffort(
  storageUrls: readonly string[],
  uploaderOverride?: PhotoCloudUploader | null,
): Promise<void> {
  const uniqueUrls = Array.from(
    new Set(storageUrls.filter((u) => typeof u === 'string' && /^https?:\/\//i.test(u))),
  );
  if (uniqueUrls.length === 0) return;
  if (typeof navigator !== 'undefined' && navigator.onLine === false) return;

  const uploader =
    uploaderOverride !== undefined ? uploaderOverride : getConfiguredPhotoUploader();
  if (!uploader?.deletePhoto) return;

  const limit = 3;
  let idx = 0;
  const worker = async () => {
    while (idx < uniqueUrls.length) {
      const current = uniqueUrls[idx];
      idx += 1;
      try {
        await uploader.deletePhoto!(current);
      } catch {
        // Çevrimdışı/geçici ağ hatası yerel silmeyi durdurmamalı
      }
    }
  };
  await Promise.all(Array.from({ length: Math.min(limit, uniqueUrls.length) }, () => worker()));
}
