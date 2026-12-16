export const MAX_PHOTOS_PER_ACTIVITY = 3;
export const DEFAULT_MAX_PHOTO_DIMENSION = 1024;
export const DEFAULT_JPEG_QUALITY = 0.72;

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

/**
 * Seçilen veya telefon kamerasından çekilen fotoğrafı tarayıcı içinde yeniden boyutlandırıp
 * JPEG olarak sıkıştırır (~60-110 KB). Böylece hem çevrimdışı IndexedDB hem de
 * Firestore 1 MB belge limiti içinde güvenle saklanır.
 */
export async function compressImageFile(
  file: File,
  options?: { maxDimension?: number; quality?: number },
): Promise<string> {
  if (file.type && !file.type.startsWith('image/')) {
    throw new Error('Lütfen yalnızca geçerli bir fotoğraf dosyası (JPG, PNG, WebP) seçin.');
  }

  const rawDataUrl = await readFileAsDataUrl(file);
  const maxDimension = options?.maxDimension ?? DEFAULT_MAX_PHOTO_DIMENSION;
  const quality = options?.quality ?? DEFAULT_JPEG_QUALITY;

  if (typeof document === 'undefined' || typeof Image === 'undefined') {
    return rawDataUrl;
  }

  try {
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const el = new Image();
      el.onload = () => resolve(el);
      el.onerror = () => reject(new Error('Görsel yüklenemedi.'));
      el.src = rawDataUrl;
    });

    const { width, height } = calculateScaledDimensions(
      img.naturalWidth || img.width,
      img.naturalHeight || img.height,
      maxDimension,
    );

    const canvas = document.createElement('canvas');
    canvas.width = width;
    canvas.height = height;
    const ctx = canvas.getContext('2d');
    if (!ctx) return rawDataUrl;

    ctx.drawImage(img, 0, 0, width, height);
    const compressed = canvas.toDataURL('image/jpeg', quality);
    return compressed.startsWith('data:image/') ? compressed : rawDataUrl;
  } catch {
    return rawDataUrl;
  }
}
