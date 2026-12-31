import { isNativeApp } from '../utils/nativePlatform';

export const DEFAULT_OTA_MANIFEST_URL =
  'https://tarla-metri.vercel.app/ota/manifest.json';

export const DEFAULT_ANDROID_APK_URL =
  'https://github.com/Barisozknn/TarlaMetri/releases/latest/download/TarlaMetri.apk';

const ALLOWED_OTA_HOSTS = new Set(['tarla-metri.vercel.app']);
const SHA256_HEX_RE = /^[a-f0-9]{64}$/i;

export interface OtaUpdateManifest {
  version: string;
  url: string;
  sha256: string;
  minNativeVersion?: string;
  apkDownloadUrl?: string;
  builtAt?: string;
}

export type NativeOtaCheckResult =
  | { status: 'skipped' }
  | { status: 'up-to-date'; currentVersion: string }
  | {
      status: 'ota-ready';
      version: string;
      bundleId: string;
      currentVersion: string;
    }
  | {
      status: 'native-apk-required';
      version: string;
      minNativeVersion: string;
      apkDownloadUrl: string;
    }
  | { status: 'error'; message: string };

export function getBundledWebVersion(): string {
  return typeof __TARLAMETRI_BUNDLE_VERSION__ === 'string' &&
    __TARLAMETRI_BUNDLE_VERSION__.trim().length > 0
    ? __TARLAMETRI_BUNDLE_VERSION__.trim()
    : '0.1.0-dev';
}

export function getAndroidApkDownloadUrl(): string {
  const configured = (
    import.meta.env.VITE_ANDROID_APK_URL as string | undefined
  )?.trim();
  if (configured && /^https:\/\//i.test(configured)) {
    return configured;
  }
  return DEFAULT_ANDROID_APK_URL;
}

export function getOtaManifestUrl(): string {
  const configured = (
    import.meta.env.VITE_OTA_MANIFEST_URL as string | undefined
  )?.trim();
  if (configured && /^https:\/\//i.test(configured)) {
    return configured;
  }
  return DEFAULT_OTA_MANIFEST_URL;
}

/**
 * İki semver sürümünü karşılaştırır: a < b -> -1, a === b -> 0, a > b -> 1.
 */
export function compareSemver(a: string, b: string): number {
  const parse = (raw: string): [number, number, number] => {
    const clean = raw.trim().replace(/^v/i, '').split('-')[0] ?? '0.0.0';
    const parts = clean.split('.').map((p) => {
      const n = Number.parseInt(p, 10);
      return Number.isFinite(n) && n >= 0 ? n : 0;
    });
    return [parts[0] ?? 0, parts[1] ?? 0, parts[2] ?? 0];
  };

  const [aMaj, aMin, aPatch] = parse(a);
  const [bMaj, bMin, bPatch] = parse(b);
  if (aMaj !== bMaj) return aMaj > bMaj ? 1 : -1;
  if (aMin !== bMin) return aMin > bMin ? 1 : -1;
  if (aPatch !== bPatch) return aPatch > bPatch ? 1 : -1;
  return 0;
}

function isTrustedHttpsUrl(rawUrl: string, manifestUrl: string): boolean {
  try {
    const parsed = new URL(rawUrl);
    if (parsed.protocol !== 'https:') return false;
    const manifestOriginHost = new URL(manifestUrl).hostname;
    return (
      ALLOWED_OTA_HOSTS.has(parsed.hostname) ||
      parsed.hostname === manifestOriginHost
    );
  } catch {
    return false;
  }
}

export function parseOtaManifest(
  raw: unknown,
  manifestUrl = DEFAULT_OTA_MANIFEST_URL,
): OtaUpdateManifest | null {
  if (!raw || typeof raw !== 'object') return null;
  const obj = raw as Record<string, unknown>;
  const version = typeof obj.version === 'string' ? obj.version.trim() : '';
  const url = typeof obj.url === 'string' ? obj.url.trim() : '';
  const sha256 = typeof obj.sha256 === 'string' ? obj.sha256.trim() : '';
  const minNativeVersion =
    typeof obj.minNativeVersion === 'string'
      ? obj.minNativeVersion.trim()
      : undefined;
  const apkDownloadUrl =
    typeof obj.apkDownloadUrl === 'string' &&
    /^https:\/\//i.test(obj.apkDownloadUrl.trim())
      ? obj.apkDownloadUrl.trim()
      : undefined;
  const builtAt =
    typeof obj.builtAt === 'string' ? obj.builtAt.trim() : undefined;

  if (!version || version.length > 64) return null;
  if (!isTrustedHttpsUrl(url, manifestUrl)) return null;
  if (!SHA256_HEX_RE.test(sha256)) return null;

  return {
    version,
    url,
    sha256: sha256.toLowerCase(),
    minNativeVersion,
    apkDownloadUrl,
    builtAt,
  };
}

let appReadyNotified = false;
let inFlightCheck: Promise<NativeOtaCheckResult> | null = null;

/**
 * Native APK içinde PWA Service Worker (Workbox precache) kaydı varsa temizler;
 * aksi hâlde Workbox eski index.html/JS dosyalarını önbellekten sunarak OTA
 * "Şimdi Yenile" geçişini ilk yenilemede geciktirir. (Harita tile önbelleklerine dokunmaz.)
 */
export async function cleanupNativeServiceWorkerCache(): Promise<void> {
  if (!isNativeApp()) return;
  try {
    if (typeof navigator !== 'undefined' && 'serviceWorker' in navigator) {
      const registrations = await navigator.serviceWorker.getRegistrations();
      await Promise.all(registrations.map((reg) => reg.unregister()));
    }
  } catch {
    // Sessizce geç
  }
  try {
    if (typeof window !== 'undefined' && 'caches' in window) {
      const keys = await window.caches.keys();
      await Promise.all(
        keys
          .filter((key) => key.startsWith('workbox-precache'))
          .map((key) => window.caches.delete(key)),
      );
    }
  } catch {
    // Sessizce geç
  }
}

/**
 * Uygulama açılışında native OTA eklentisine çalışan paketin sağlıklı olduğunu bildirir.
 * Çağrılmazsa plugin 10 sn içinde güvenlik gereği önceki sürüme geri döner.
 */
export async function markNativeAppReady(): Promise<void> {
  if (!isNativeApp() || appReadyNotified) return;
  void cleanupNativeServiceWorkerCache();
  try {
    const { CapacitorUpdater } = await import('@capgo/capacitor-updater');
    await CapacitorUpdater.notifyAppReady();
    appReadyNotified = true;
  } catch {
    // Sessizce geç
  }
}

export function resolveRunningWebVersion(
  bundle: { id?: string; version?: string } | null | undefined,
  bundledFallback: string = getBundledWebVersion(),
): string {
  const id = bundle?.id?.trim();
  const ver = bundle?.version?.trim();
  if (!ver || id === 'builtin' || ver === 'builtin') {
    return bundledFallback;
  }
  return ver;
}

export async function getNativeAppVersionInfo(): Promise<{
  nativeVersion: string;
  webVersion: string;
} | null> {
  if (!isNativeApp()) return null;
  try {
    const [{ App }, { CapacitorUpdater }] = await Promise.all([
      import('@capacitor/app'),
      import('@capgo/capacitor-updater'),
    ]);
    const [appInfo, currentBundle] = await Promise.all([
      App.getInfo(),
      CapacitorUpdater.current(),
    ]);
    const activeWebVersion = resolveRunningWebVersion(currentBundle.bundle);
    return {
      nativeVersion: appInfo.version || '1.0.0',
      webVersion: activeWebVersion,
    };
  } catch {
    return {
      nativeVersion: '1.0.0',
      webVersion: getBundledWebVersion(),
    };
  }
}

/**
 * Vercel'deki `/ota/manifest.json` dosyasını kontrol eder; yeni web sürümü varsa
 * arka planda indirip doğruladıktan sonra bir sonraki açılışta uygulanmak üzere sıraya alır.
 */
export function checkAndDownloadNativeOtaUpdate(): Promise<NativeOtaCheckResult> {
  if (!isNativeApp()) {
    return Promise.resolve({ status: 'skipped' });
  }
  if (typeof navigator !== 'undefined' && !navigator.onLine) {
    return Promise.resolve({ status: 'skipped' });
  }
  if (inFlightCheck) {
    return inFlightCheck;
  }

  inFlightCheck = (async (): Promise<NativeOtaCheckResult> => {
    try {
      await markNativeAppReady();
      const manifestUrl = getOtaManifestUrl();
      const separator = manifestUrl.includes('?') ? '&' : '?';
      const response = await fetch(`${manifestUrl}${separator}t=${Date.now()}`, {
        cache: 'no-store',
      });
      if (!response.ok) {
        return {
          status: 'error',
          message: `Güncelleme bilgisi alınamadı (HTTP ${response.status}).`,
        };
      }

      const rawJson: unknown = await response.json();
      const manifest = parseOtaManifest(rawJson, manifestUrl);
      if (!manifest) {
        return {
          status: 'error',
          message: 'Güncelleme paketi doğrulanamadı.',
        };
      }

      const [{ App }, { CapacitorUpdater }] = await Promise.all([
        import('@capacitor/app'),
        import('@capgo/capacitor-updater'),
      ]);

      const [appInfo, currentInfo] = await Promise.all([
        App.getInfo(),
        CapacitorUpdater.current(),
      ]);

      const nativeVersion = appInfo.version || '1.0.0';
      const runningVersion = resolveRunningWebVersion(currentInfo.bundle);

      if (
        manifest.minNativeVersion &&
        compareSemver(nativeVersion, manifest.minNativeVersion) < 0
      ) {
        return {
          status: 'native-apk-required',
          version: manifest.version,
          minNativeVersion: manifest.minNativeVersion,
          apkDownloadUrl: manifest.apkDownloadUrl ?? getAndroidApkDownloadUrl(),
        };
      }

      // Capgo v9 `builtinMinimum` güvenlik kapısı, semver çekirdeği kurulu APK sürümünden
      // düşük olan OTA paketlerini reddeder (ör. 1.0.0-sha < 1.1.0). Bu durumda kurulu APK zaten daha yenidir.
      if (
        manifest.version === runningVersion ||
        compareSemver(manifest.version, nativeVersion) < 0
      ) {
        return { status: 'up-to-date', currentVersion: runningVersion };
      }

      // Aynı sürüm zaten önceden indirilmiş mi kontrol et
      const listed = await CapacitorUpdater.list();
      const existing = listed.bundles.find(
        (b) => b.version === manifest.version && b.status !== 'error',
      );

      const bundle =
        existing ??
        (await CapacitorUpdater.download({
          url: manifest.url,
          version: manifest.version,
          checksum: manifest.sha256,
        }));

      // Kullanıcı "Sonra" dese bile uygulamayı kapatıp açtığında otomatik uygulansın
      await CapacitorUpdater.next({ id: bundle.id });

      return {
        status: 'ota-ready',
        version: manifest.version,
        bundleId: bundle.id,
        currentVersion: runningVersion,
      };
    } catch (err) {
      return {
        status: 'error',
        message:
          err instanceof Error
            ? err.message
            : 'Güncelleme kontrolü sırasında beklenmeyen bir hata oluştu.',
      };
    } finally {
      inFlightCheck = null;
    }
  })();

  return inFlightCheck;
}

export async function applyDownloadedNativeOtaUpdate(
  bundleId: string,
): Promise<void> {
  if (!isNativeApp()) return;
  await cleanupNativeServiceWorkerCache();
  const { CapacitorUpdater } = await import('@capgo/capacitor-updater');
  await CapacitorUpdater.set({ id: bundleId });
}
