import { useCallback, useEffect, useState } from 'react';
import { Download, RefreshCw, X } from 'lucide-react';
import {
  applyDownloadedNativeOtaUpdate,
  checkAndDownloadNativeOtaUpdate,
  markNativeAppReady,
  type NativeOtaCheckResult,
} from '../../services/nativeOtaUpdater';
import { isNativeApp } from '../../utils/nativePlatform';

const NATIVE_OTA_INTERVAL_MS = 15 * 60 * 1000; // 15 dakika

export function NativeUpdatePrompt() {
  const [updateState, setUpdateState] = useState<
    | null
    | { kind: 'ota-ready'; bundleId: string; version: string }
    | { kind: 'apk-required'; apkDownloadUrl: string; version: string }
  >(null);
  const [applying, setApplying] = useState(false);

  const runCheck = useCallback(async () => {
    const result: NativeOtaCheckResult =
      await checkAndDownloadNativeOtaUpdate();
    if (result.status === 'ota-ready') {
      setUpdateState({
        kind: 'ota-ready',
        bundleId: result.bundleId,
        version: result.version,
      });
    } else if (result.status === 'native-apk-required') {
      setUpdateState({
        kind: 'apk-required',
        apkDownloadUrl: result.apkDownloadUrl,
        version: result.version,
      });
    }
  }, []);

  useEffect(() => {
    if (!isNativeApp()) return;

    void markNativeAppReady();

    // İlk açılış animasyonunu yavaşlatmadan 2 sn sonra arka planda kontrol et
    const bootTimer = window.setTimeout(() => {
      void runCheck();
    }, 2000);

    const intervalId = window.setInterval(() => {
      void runCheck();
    }, NATIVE_OTA_INTERVAL_MS);

    const handleOnline = () => {
      void runCheck();
    };
    const handleVisibility = () => {
      if (document.visibilityState === 'visible') {
        void runCheck();
      }
    };

    window.addEventListener('online', handleOnline);
    document.addEventListener('visibilitychange', handleVisibility);

    return () => {
      window.clearTimeout(bootTimer);
      window.clearInterval(intervalId);
      window.removeEventListener('online', handleOnline);
      document.removeEventListener('visibilitychange', handleVisibility);
    };
  }, [runCheck]);

  if (!isNativeApp() || !updateState) return null;

  const handleApplyOta = async () => {
    if (updateState.kind !== 'ota-ready') return;
    setApplying(true);
    try {
      await applyDownloadedNativeOtaUpdate(updateState.bundleId);
    } catch {
      setApplying(false);
    }
  };

  return (
    <div
      role="status"
      aria-live="polite"
      data-testid="native-update-prompt"
      className="safe-area-bottom fixed bottom-4 left-4 right-4 z-50 sm:left-auto sm:right-4 sm:w-80"
    >
      <div className="flex items-start gap-3 rounded-2xl border border-emerald-700/30 bg-emerald-950 p-3.5 text-white shadow-2xl ring-1 ring-white/10">
        <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-emerald-800 text-amber-300">
          {updateState.kind === 'apk-required' ? (
            <Download className="h-4 w-4" aria-hidden="true" />
          ) : (
            <RefreshCw
              className={['h-4 w-4', applying ? 'animate-spin' : ''].join(' ')}
              aria-hidden="true"
            />
          )}
        </div>

        <div className="min-w-0 flex-1">
          <p className="text-xs font-bold text-white">
            {updateState.kind === 'apk-required'
              ? 'Yeni Android paketi hazır'
              : 'Yeni sürüm indirildi'}
          </p>
          <p className="mt-0.5 text-[11px] leading-snug text-emerald-200/85">
            {updateState.kind === 'apk-required'
              ? 'Güncel özellikler için yeni APK paketini indirip üzerine kurun (verileriniz silinmez).'
              : 'Yeni güncellemeye anında geçmek için uygulamayı yenileyin.'}
          </p>

          <div className="mt-2.5 flex items-center gap-2">
            {updateState.kind === 'apk-required' ? (
              <a
                href={updateState.apkDownloadUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1.5 rounded-xl bg-amber-400 px-3 py-1.5 text-xs font-bold text-emerald-950 shadow-xs transition hover:bg-amber-300"
              >
                <Download className="h-3.5 w-3.5" aria-hidden="true" />
                APK İndir
              </a>
            ) : (
              <button
                type="button"
                disabled={applying}
                onClick={() => void handleApplyOta()}
                className="inline-flex items-center gap-1.5 rounded-xl bg-amber-400 px-3 py-1.5 text-xs font-bold text-emerald-950 shadow-xs transition hover:bg-amber-300 disabled:opacity-60"
              >
                <RefreshCw
                  className={['h-3.5 w-3.5', applying ? 'animate-spin' : ''].join(
                    ' ',
                  )}
                  aria-hidden="true"
                />
                {applying ? 'Güncelleniyor...' : 'Yenile'}
              </button>
            )}
            <button
              type="button"
              onClick={() => setUpdateState(null)}
              className="rounded-xl px-2.5 py-1.5 text-[11px] font-semibold text-emerald-200 transition hover:bg-emerald-900 hover:text-white"
            >
              Sonra
            </button>
          </div>
        </div>

        <button
          type="button"
          onClick={() => setUpdateState(null)}
          aria-label="Güncelleme bildirimini kapat"
          className="rounded-lg p-1 text-emerald-300/80 transition hover:bg-emerald-900 hover:text-white"
        >
          <X className="h-4 w-4" />
        </button>
      </div>
    </div>
  );
}
