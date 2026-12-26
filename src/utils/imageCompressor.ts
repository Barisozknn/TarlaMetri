export const MAX_PHOTOS_PER_ACTIVITY = 3;
export const DEFAULT_MAX_PHOTO_DIMENSION = 900;
export const DEFAULT_JPEG_QUALITY = 0.65;
/** Tek fotoğraf Base64 üst sınırı (~220 KB -> 3 fotoğraf <= ~660 KB, Firestore 1 MiB limitinin güvenle altında) */
export const MAX_SINGLE_PHOTO_DATA_URL_BYTES = 220_000;
/** Bir işlem kaydındaki tüm fotoğrafların toplam Base64 üst sınırı */
export const MAX_TOTAL_ACTIVITY_PHOTOS_BYTES = 660_000;
export const DEFAULT_IMAGE_DECODE_TIMEOUT_MS = 8_000;

const ALLOWED_IMAGE_UPLOAD_MIMES = new Set([
  'image/jpeg',
  'image/jpg',
  'image/png',
  'image/webp',
]);
const ALLOWED_IMAGE_UPLOAD_EXT_RE = /\.(jpe?g|png|webp)$/i;
const SAFE_RASTER_DATA_URL_PREFIX_RE = /^data:image\/(?:jpeg|jpg|png|webp);base64,/i;
const INVALID_IMAGE_TYPE_ERROR =
  'Lütfen yalnızca geçerli bir fotoğraf dosyası (JPG, PNG, WebP) seçin.';

/**
 * Bir Data URL string'inin yaklaşık bayt boyutunu hesaplar (ASCII/Base64 = 1 bayt/karakter).
 */
export function estimateDataUrlBytes(dataUrl: string): number {
  return dataUrl.length;
}

/**
 * Bir işlem kaydındaki fotoğraf dizisinin toplam Base64 bayt boyutunu hesaplar.
 */
export function estimatePhotosTotalBytes(
  photos: readonly { dataUrl: string }[],
): number {
  return photos.reduce((acc, p) => acc + estimateDataUrlBytes(p.dataUrl), 0);
}

/**
 * En-boy oranını koruyarak hedef maksimum boyuta ölçeklenen genişlik/yüksekliği hesaplar.
 */
export function calculateScaledDimensions(
  width: number,
  height: number,
  maxDimension: number = DEFAULT_MAX_PHOTO_DIMENSION,
): { width: number; height: number } {
  if (!Number.isFinite(width) || !Number.isFinite(height) || width <= 0 || height <= 0) {
    return { width: maxDimension, height: maxDimension };
  }
  const longest = Math.max(width, height);
  if (longest <= maxDimension) {
    return { width: Math.round(width), height: Math.round(height) };
  }
  const scale = maxDimension / longest;
  return {
    width: Math.max(1, Math.round(width * scale)),
    height: Math.max(1, Math.round(height * scale)),
  };
}

function readFileAsDataUrl(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') {
        resolve(reader.result);
      } else {
        reject(new Error('Fotoğraf okunamadı.'));
      }
    };
    reader.onerror = () => reject(new Error('Fotoğraf dosyası okunurken hata oluştu.'));
    reader.readAsDataURL(file);
  });
}

function renderCompressedJpeg(
  img: HTMLImageElement,
  maxDimension: number,
  quality: number,
): string | null {
  const { width, height } = calculateScaledDimensions(
    img.naturalWidth || img.width,
    img.naturalHeight || img.height,
    maxDimension,
  );
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');
  if (!ctx) return null;

  ctx.drawImage(img, 0, 0, width, height);
  const dataUrl = canvas.toDataURL('image/jpeg', quality);
  return dataUrl.startsWith('data:image/') ? dataUrl : null;
}

function buildOversizedPhotoError(sizeBytes: number, maxBytes: number): Error {
  const kb = Math.round(sizeBytes / 1024);
  const maxKb = Math.round(maxBytes / 1024);
  return new Error(
    `Fotoğraf sıkıştırılamadı veya bulut boyut sınırını aşıyor (~${kb} KB / maks. ${maxKb} KB). Lütfen daha küçük veya standart JPG/PNG formatında bir fotoğraf seçin.`,
  );
}

/**
 * Seçilen veya telefon kamerasından çekilen fotoğrafı tarayıcı içinde yeniden boyutlandırıp
 * uyarlanabilir JPEG kalitesiyle sıkıştırır (~50-110 KB, üst sınır <= 220 KB Base64).
 * Böylece hem çevrimdışı IndexedDB hem de Firestore 1 MiB belge limiti içinde güvenle saklanır.
 */
export async function compressImageFile(
  file: File,
  options?: {
    maxDimension?: number;
    quality?: number;
    maxBytes?: number;
    decodeTimeoutMs?: number;
  },
): Promise<string> {
  const normalizedMime = (file.type || '').trim().toLowerCase();
  if (normalizedMime) {
    if (!ALLOWED_IMAGE_UPLOAD_MIMES.has(normalizedMime)) {
      throw new Error(INVALID_IMAGE_TYPE_ERROR);
    }
  } else if (!ALLOWED_IMAGE_UPLOAD_EXT_RE.test(file.name || '')) {
    throw new Error(INVALID_IMAGE_TYPE_ERROR);
  }

  const rawDataUrl = await readFileAsDataUrl(file);
  const maxDimension = options?.maxDimension ?? DEFAULT_MAX_PHOTO_DIMENSION;
  const quality = options?.quality ?? DEFAULT_JPEG_QUALITY;
  const maxBytes = options?.maxBytes ?? MAX_SINGLE_PHOTO_DATA_URL_BYTES;
  const decodeTimeoutMs = options?.decodeTimeoutMs ?? DEFAULT_IMAGE_DECODE_TIMEOUT_MS;

  const returnSafeRawFallback = (): string => {
    if (!SAFE_RASTER_DATA_URL_PREFIX_RE.test(rawDataUrl)) {
      throw new Error(INVALID_IMAGE_TYPE_ERROR);
    }
    if (estimateDataUrlBytes(rawDataUrl) <= maxBytes) {
      return rawDataUrl;
    }
    throw buildOversizedPhotoError(estimateDataUrlBytes(rawDataUrl), maxBytes);
  };

  if (typeof document === 'undefined' || typeof Image === 'undefined') {
    return returnSafeRawFallback();
  }

  try {
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const el = new Image();
      const timer = setTimeout(() => {
        el.onload = null;
        el.onerror = null;
        reject(new Error('Görsel çözümleme zaman aşımına uğradı.'));
      }, decodeTimeoutMs);
      el.onload = () => {
        clearTimeout(timer);
        resolve(el);
      };
      el.onerror = () => {
        clearTimeout(timer);
        reject(new Error('Görsel yüklenemedi.'));
      };
      el.src = rawDataUrl;
    });

    // Kademeli sıkıştırma: ilk geçişte hedef boyutu aşarsa boyut ve kaliteyi adım adım düşür
    const attempts: { dim: number; q: number }[] = [
      { dim: maxDimension, q: quality },
      { dim: Math.min(maxDimension, 760), q: Math.min(quality, 0.55) },
      { dim: Math.min(maxDimension, 600), q: Math.min(quality, 0.45) },
    ];

    let bestResult: string | null = null;
    for (const attempt of attempts) {
      const candidate = renderCompressedJpeg(img, attempt.dim, attempt.q);
      if (!candidate) break;
      if (!bestResult || candidate.length < bestResult.length) {
        bestResult = candidate;
      }
      if (estimateDataUrlBytes(candidate) <= maxBytes) {
        return candidate;
      }
    }

    if (bestResult && estimateDataUrlBytes(bestResult) <= maxBytes) {
      return bestResult;
    }
    if (
      SAFE_RASTER_DATA_URL_PREFIX_RE.test(rawDataUrl) &&
      estimateDataUrlBytes(rawDataUrl) <= maxBytes
    ) {
      return rawDataUrl;
    }
    throw buildOversizedPhotoError(
      estimateDataUrlBytes(bestResult ?? rawDataUrl),
      maxBytes,
    );
  } catch (err) {
    if (
      err instanceof Error &&
      (err.message.includes('boyut sınırını aşıyor') ||
        err.message === INVALID_IMAGE_TYPE_ERROR)
    ) {
      throw err;
    }
    // Canvas veya görsel çözme desteklenmiyorsa yalnızca güvenli MIME + boyuttaki ham veriye izin ver
    return returnSafeRawFallback();
  }
}
