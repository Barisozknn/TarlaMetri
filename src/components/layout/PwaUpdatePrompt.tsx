import { useEffect, useRef, useState } from 'react';
import { RefreshCw, X } from 'lucide-react';
import { useRegisterSW } from 'virtual:pwa-register/react';
import { isNativeApp } from '../../utils/nativePlatform';

const UPDATE_CHECK_INTERVAL_MS = 5 * 60 * 1000; // 5 dakika

function WebPwaUpdatePrompt() {
  const registrationRef = useRef<ServiceWorkerRegistration | null>(null);
  const [updating, setUpdating] = useState(false);

  const {
    needRefresh: [needRefresh, setNeedRefresh],
    updateServiceWorker,
  } = useRegisterSW({
    onRegisteredSW(_swUrl, registration) {
      if (registration) {
        registrationRef.current = registration;
        if (typeof navigator === 'undefined' || navigator.onLine) {
          void registration.update();
        }
      }
    },
  });

  useEffect(() => {
    const checkForUpdates = () => {
      if (typeof navigator !== 'undefined' && !navigator.onLine) return;
      void registrationRef.current?.update();
    };

    const handleVisibilityChange = () => {
      if (document.visibilityState === 'visible') {
        checkForUpdates();
      }
    };

    const intervalId = window.setInterval(checkForUpdates, UPDATE_CHECK_INTERVAL_MS);
    document.addEventListener('visibilitychange', handleVisibilityChange);
    window.addEventListener('online', checkForUpdates);
    window.addEventListener('focus', checkForUpdates);

    return () => {
      window.clearInterval(intervalId);
      document.removeEventListener('visibilitychange', handleVisibilityChange);
      window.removeEventListener('online', checkForUpdates);
      window.removeEventListener('focus', checkForUpdates);
    };
  }, []);

  if (!needRefresh) return null;

  const handleRefreshClick = async () => {
    setUpdating(true);
    try {
      await updateServiceWorker(true);
    } catch {
      window.location.reload();
    }
  };

  return (
    <div
      role="status"
      aria-live="polite"
      data-testid="pwa-update-prompt"
      className="fixed bottom-4 left-4 right-4 z-50 sm:left-auto sm:right-4 sm:w-80"
    >
      <div className="flex items-start gap-3 rounded-2xl border border-emerald-700/30 bg-emerald-950 p-3.5 text-white shadow-2xl ring-1 ring-white/10">
        <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-emerald-800 text-amber-300">
          <RefreshCw
            className={['h-4 w-4', updating ? 'animate-spin' : ''].join(' ')}
            aria-hidden="true"
          />
        </div>

        <div className="min-w-0 flex-1">
          <p className="text-xs font-bold text-white">Yeni sürüm hazır</p>
          <p className="mt-0.5 text-[11px] leading-snug text-emerald-200/85">
            Güncel özelliklere geçmek için uygulamayı yenileyin.
          </p>

          <div className="mt-2.5 flex items-center gap-2">
            <button
              type="button"
              disabled={updating}
              onClick={() => void handleRefreshClick()}
              className="inline-flex items-center gap-1.5 rounded-xl bg-amber-400 px-3 py-1.5 text-xs font-bold text-emerald-950 shadow-xs transition hover:bg-amber-300 disabled:opacity-60"
            >
              <RefreshCw
                className={['h-3.5 w-3.5', updating ? 'animate-spin' : ''].join(' ')}
                aria-hidden="true"
              />
              {updating ? 'Güncelleniyor...' : 'Yenile'}
            </button>
            <button
              type="button"
              onClick={() => setNeedRefresh(false)}
              className="rounded-xl px-2.5 py-1.5 text-[11px] font-semibold text-emerald-200 transition hover:bg-emerald-900 hover:text-white"
            >
              Sonra
            </button>
          </div>
        </div>

        <button
          type="button"
          onClick={() => setNeedRefresh(false)}
          aria-label="Güncelleme bildirimini kapat"
          className="rounded-lg p-1 text-emerald-300/80 transition hover:bg-emerald-900 hover:text-white"
        >
          <X className="h-4 w-4" />
        </button>
      </div>
    </div>
  );
}

export function PwaUpdatePrompt() {
  if (isNativeApp()) return null;
  return <WebPwaUpdatePrompt />;
}
