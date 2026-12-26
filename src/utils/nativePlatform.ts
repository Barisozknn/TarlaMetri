import { Capacitor } from '@capacitor/core';

/**
 * Uygulama şu anda Capacitor native Android/iOS kabuğu içinde mi çalışıyor?
 * Web (Vercel / PWA / tarayıcı) ve Vitest ortamında her zaman `false` döner.
 */
export function isNativeApp(): boolean {
  try {
    return Capacitor.isNativePlatform();
  } catch {
    return false;
  }
}

export function isNativeAndroidApp(): boolean {
  try {
    return Capacitor.isNativePlatform() && Capacitor.getPlatform() === 'android';
  } catch {
    return false;
  }
}

/**
 * Yalnızca Android cihazlardaki web tarayıcılarında (Chrome, Samsung Internet vb.) `true` döner.
 * Bilgisayar (Windows/Mac/Linux), iPhone/iPad (iOS) ve kurulu Android APK içinde `false` döner.
 */
export function isAndroidWebBrowser(userAgent?: string): boolean {
  if (isNativeApp()) return false;
  const ua =
    typeof userAgent === 'string'
      ? userAgent
      : typeof navigator !== 'undefined'
        ? navigator.userAgent || ''
        : '';
  return /\bAndroid\b/i.test(ua);
}

function sanitizeFileName(rawName: string): string {
  const trimmed = rawName.trim();
  const safe = trimmed.replace(/[\\/:*?"<>|\u0000-\u001f]/g, '_');
  return safe.length > 0 ? safe : `tarlametri-${Date.now()}`;
}

function blobToBase64(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(new Error('Dosya okunamadı.'));
    reader.onload = () => {
      const result = typeof reader.result === 'string' ? reader.result : '';
      const commaIdx = result.indexOf(',');
      resolve(commaIdx >= 0 ? result.slice(commaIdx + 1) : result);
    };
    reader.readAsDataURL(blob);
  });
}

/**
 * Native Android/iOS içinde oluşturulan Blob dosyasını (PDF, Excel, CSV, JSON yedek vb.)
 * önbelleğe yazıp cihazın yerel Paylaş / Kaydet menüsünü (WhatsApp, Dosyalarım, Drive vb.) açar.
 */
export async function saveOrShareBlobNative(
  blob: Blob,
  fileName: string,
  dialogTitle = 'Dosyayı Paylaş veya Kaydet',
): Promise<boolean> {
  if (!isNativeApp()) return false;
  try {
    const [{ Directory, Filesystem }, { Share }] = await Promise.all([
      import('@capacitor/filesystem'),
      import('@capacitor/share'),
    ]);
    const safeName = sanitizeFileName(fileName);
    const base64Data = await blobToBase64(blob);
    const written = await Filesystem.writeFile({
      path: `exports/${safeName}`,
      data: base64Data,
      directory: Directory.Cache,
      recursive: true,
    });
    await Share.share({
      title: safeName,
      files: [written.uri],
      dialogTitle,
    });
    return true;
  } catch (err) {
    // Kullanıcı paylaşım ekranını kapattıysa hata fırlatma
    const message = err instanceof Error ? err.message : String(err);
    if (/cancel/i.test(message)) {
      return true;
    }
    return false;
  }
}

/**
 * Android WebView içinde gizli iframe `window.print()` çalışmadığı için
 * yazdırılabilir HTML raporunu geçici dosya olarak paylaşıma / tarayıcıda açmaya yönlendirir.
 */
export async function sharePrintableHtmlNative(
  html: string,
  fileName = `TarlaMetri_Rapor_${new Date().toISOString().slice(0, 10)}.html`,
): Promise<boolean> {
  if (!isNativeApp()) return false;
  const blob = new Blob([html], { type: 'text/html;charset=utf-8' });
  return saveOrShareBlobNative(blob, fileName, 'Raporu Aç veya Paylaş');
}

/**
 * Native Android/iOS kamera veya galeri arayüzünden fotoğraf seçip
 * TarlaMetri'nin mevcut sıkıştırma hattına uygun `File[]` listesine dönüştürür.
 * Web'de `null` döner (standart `<input type="file">` kullanılır).
 */
export async function captureNativePhotoFiles(
  source: 'camera' | 'gallery',
  maxCount: number,
): Promise<File[] | null> {
  if (!isNativeApp()) return null;

  const {
    Camera,
    CameraDirection,
    CameraErrorCode,
    EncodingType,
    MediaTypeSelection,
  } = await import('@capacitor/camera');

  const toFileFromMedia = async (
    media: { webPath?: string; uri?: string; metadata?: { format?: string } },
    index: number,
  ): Promise<File | null> => {
    const srcUrl =
      media.webPath || (media.uri ? Capacitor.convertFileSrc(media.uri) : null);
    if (!srcUrl) return null;
    const res = await fetch(srcUrl);
    const blob = await res.blob();
    const rawExt = (media.metadata?.format || 'jpg').toLowerCase();
    const ext = rawExt === 'png' ? 'png' : rawExt === 'webp' ? 'webp' : 'jpg';
    const mime =
      blob.type && blob.type.startsWith('image/')
        ? blob.type
        : ext === 'png'
          ? 'image/png'
          : ext === 'webp'
            ? 'image/webp'
            : 'image/jpeg';
    return new File([blob], `tarlametri-${Date.now()}-${index}.${ext}`, {
      type: mime,
    });
  };

  try {
    if (source === 'camera') {
      const perms = await Camera.checkPermissions();
      if (perms.camera !== 'granted') {
        const requested = await Camera.requestPermissions({
          permissions: ['camera'],
        });
        if (requested.camera !== 'granted') {
          throw new Error(
            'Kamera izni reddedildi. Fotoğraf çekmek için uygulama ayarlarından kamera izni verin.',
          );
        }
      }

      const photo = await Camera.takePhoto({
        quality: 90,
        targetWidth: 1600,
        targetHeight: 1600,
        correctOrientation: true,
        encodingType: EncodingType.JPEG,
        saveToGallery: false,
        cameraDirection: CameraDirection.Rear,
        editable: 'no',
      });

      const file = await toFileFromMedia(photo, 0);
      return file ? [file] : [];
    }

    const picked = await Camera.chooseFromGallery({
      mediaType: MediaTypeSelection.Photo,
      allowMultipleSelection: maxCount > 1,
      limit: Math.max(1, maxCount),
      quality: 90,
      targetWidth: 1600,
      targetHeight: 1600,
      editable: 'no',
    });

    const files: File[] = [];
    for (let i = 0; i < Math.min(picked.results.length, maxCount); i++) {
      const f = await toFileFromMedia(picked.results[i], i);
      if (f) files.push(f);
    }
    return files;
  } catch (err) {
    const code = (err as { code?: string })?.code ?? '';
    const msg = err instanceof Error ? err.message : String(err);
    if (
      code === CameraErrorCode.TakePhotoCancelled ||
      code === CameraErrorCode.ChooseMediaCancelled ||
      /cancel/i.test(msg)
    ) {
      return [];
    }
    if (
      code === CameraErrorCode.CameraPermissionDenied ||
      code === CameraErrorCode.GalleryPermissionDenied
    ) {
      throw new Error(
        source === 'camera'
          ? 'Kamera izni reddedildi. Uygulama ayarlarından kamera izni verin.'
          : 'Galeri erişim izni reddedildi. Uygulama ayarlarından fotoğraf izni verin.',
      );
    }
    throw err;
  }
}

/**
 * Android sistem durum çubuğu (StatusBar) rengini ve ikon parlaklığını temaya göre günceller.
 */
export async function syncNativeStatusBar(isDark: boolean): Promise<void> {
  if (!isNativeApp()) return;
  try {
    const { StatusBar, Style } = await import('@capacitor/status-bar');
    await StatusBar.setStyle({
      style: isDark ? Style.Dark : Style.Light,
    });
    if (isNativeAndroidApp()) {
      await StatusBar.setBackgroundColor({
        color: isDark ? '#0c1110' : '#ffffff',
      });
    }
  } catch {
    // Android 15+ edge-to-edge modunda setBackgroundColor desteklenmeyebilir; sessizce geç
  }
}

/**
 * Android donanım / kaydırma Geri tuşunu yakalar.
 * `onBack` `true` dönerse olay işlenmiş sayılır; `false` dönerse uygulama arka plana alınır.
 */
export function registerNativeBackButtonHandler(
  onBack: () => boolean,
): () => void {
  if (!isNativeAndroidApp()) return () => {};

  let disposed = false;
  let removeHandle: (() => Promise<void>) | null = null;

  void import('@capacitor/app').then(async ({ App }) => {
    if (disposed) return;
    const handle = await App.addListener('backButton', () => {
      const handled = onBack();
      if (!handled) {
        void App.minimizeApp();
      }
    });
    if (disposed) {
      await handle.remove();
    } else {
      removeHandle = () => handle.remove();
    }
  });

  return () => {
    disposed = true;
    if (removeHandle) {
      void removeHandle();
      removeHandle = null;
    }
  };
}
