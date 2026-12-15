import { useEffect, useRef, useState } from 'react';
import {
  Download,
  Upload,
  Smartphone,
  Cloud,
  CheckCircle2,
  AlertCircle,
  Trash2,
  Globe,
  ShieldCheck,
  RefreshCw,
  LogIn,
  LogOut,
  UserX,
  DatabaseZap,
} from 'lucide-react';
import type { SyncState } from '../../services/syncService';
import {
  clearAllLocalData,
  downloadBackupFile,
  restoreDatabaseBackup,
  type RestoreSummary,
} from '../../utils/backupService';

interface BeforeInstallPromptEvent extends Event {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed' }>;
}

interface BackupManagerProps {
  counts: {
    fields: number;
    seasons: number;
    activities: number;
    soilAnalyses: number;
    financialRecords?: number;
  };
  firebaseConfigured?: boolean;
  userEmail?: string | null;
  syncState?: SyncState;
  lastSyncedAt?: string | null;
  syncError?: string | null;
  onOpenAuth?: () => void;
  onSyncNow?: () => Promise<void> | void;
  onSignOut?: () => Promise<void> | void;
  onDeleteAccountData?: () => Promise<void>;
  onDeleteAccount?: () => Promise<void>;
}

export function BackupManager({
  counts,
  firebaseConfigured = false,
  userEmail = null,
  syncState = 'idle',
  lastSyncedAt = null,
  syncError = null,
  onOpenAuth,
  onSyncNow,
  onSignOut,
  onDeleteAccountData,
  onDeleteAccount,
}: BackupManagerProps) {
  const fileInputRef = useRef<HTMLInputElement>(null);
  const [restoreMode, setRestoreMode] = useState<'merge' | 'replace'>('merge');
  const [statusMessage, setStatusMessage] = useState<string | null>(null);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [confirmClear, setConfirmClear] = useState(false);
  const [confirmDeleteCloudData, setConfirmDeleteCloudData] = useState(false);
  const [confirmDeleteAccount, setConfirmDeleteAccount] = useState(false);
  const [busyAction, setBusyAction] = useState<string | null>(null);

  const [installPrompt, setInstallPrompt] =
    useState<BeforeInstallPromptEvent | null>(null);
  const [isInstalledStandalone, setIsInstalledStandalone] = useState(false);

  useEffect(() => {
    if (typeof window === 'undefined') return;

    const standalone =
      (typeof window.matchMedia === 'function' &&
        window.matchMedia('(display-mode: standalone)').matches) ||
      Boolean((navigator as { standalone?: boolean }).standalone);
    setIsInstalledStandalone(standalone);

    const handleBeforeInstall = (e: Event) => {
      e.preventDefault();
      setInstallPrompt(e as BeforeInstallPromptEvent);
    };

    window.addEventListener('beforeinstallprompt', handleBeforeInstall);
    return () => {
      window.removeEventListener('beforeinstallprompt', handleBeforeInstall);
    };
  }, []);

  const handleDownloadBackup = async () => {
    setErrorMessage(null);
    setStatusMessage(null);
    try {
      const backup = await downloadBackupFile();
      setStatusMessage(
        `Yedek indirildi (${backup.data.fields.length} tarla, ${backup.data.field_activities.length} işlem, ${backup.data.soil_analyses.length} toprak analizi).`,
      );
    } catch (err) {
      setErrorMessage(
        err instanceof Error ? err.message : 'Yedek oluşturulurken hata oluştu.',
      );
    }
  };

  const handleRestoreFile = async (file: File) => {
    setErrorMessage(null);
    setStatusMessage(null);
    try {
      const text = await file.text();
      const summary: RestoreSummary = await restoreDatabaseBackup(text, restoreMode);
      setStatusMessage(
        `Yedek başarıyla geri yüklendi (${summary.mode === 'replace' ? 'Üzerine Yazıldı' : 'Birleştirildi'}): ${summary.fieldsCount} tarla, ${summary.seasonsCount} sezon, ${summary.activitiesCount} işlem, ${summary.soilAnalysesCount} toprak analizi, ${summary.financialRecordsCount} finans kaydı.`,
      );
    } catch (err) {
      setErrorMessage(
        err instanceof Error ? err.message : 'Yedek geri yüklenemedi.',
      );
    }
  };

  const handleClearAll = async () => {
    setErrorMessage(null);
    setStatusMessage(null);
    await clearAllLocalData();
    setConfirmClear(false);
    setStatusMessage('Tüm yerel veriler cihazdan temizlendi.');
  };

  const handleDeleteCloudDataClick = async () => {
    if (!onDeleteAccountData) return;
    setErrorMessage(null);
    setStatusMessage(null);
    setBusyAction('cloud-data');
    try {
      await onDeleteAccountData();
      setConfirmDeleteCloudData(false);
      setStatusMessage(
        'Bulut hesabınızdaki ve bu cihazdaki tüm veriler silindi; hesabınız aktif kalmaya devam ediyor.',
      );
    } catch (err) {
      setErrorMessage(
        err instanceof Error ? err.message : 'Hesap verileri silinemedi.',
      );
    } finally {
      setBusyAction(null);
    }
  };

  const handleDeleteAccountClick = async () => {
    if (!onDeleteAccount) return;
    setErrorMessage(null);
    setStatusMessage(null);
    setBusyAction('delete-account');
    try {
      await onDeleteAccount();
      setConfirmDeleteAccount(false);
      setStatusMessage('Hesabınız ve tüm ilişkili verileriniz kalıcı olarak silindi.');
    } catch (err) {
      setErrorMessage(
        err instanceof Error ? err.message : 'Hesap silinirken hata oluştu.',
      );
    } finally {
      setBusyAction(null);
    }
  };

  const handleInstallPwa = async () => {
    if (!installPrompt) return;
    await installPrompt.prompt();
    const choice = await installPrompt.userChoice;
    if (choice.outcome === 'accepted') {
      setInstallPrompt(null);
      setStatusMessage('TarlaMetri cihazınıza uygulama olarak eklendi.');
    }
  };

  return (
    <div className="mx-auto max-w-5xl space-y-5">
      {/* Cihazdaki Yerel Veri Özeti */}
      <section className="rounded-2xl border border-stone-200 bg-white p-5 shadow-xs">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="text-base font-bold text-stone-900">
              Cihaz İçi Çevrimdışı Depolama (IndexedDB)
            </h2>
            <p className="text-xs text-stone-500">
              Tüm verileriniz ücretsiz olarak bu cihazda saklanır; tarlada internet
              yokken bile erişebilirsiniz.
            </p>
          </div>
          <span className="inline-flex items-center gap-1.5 rounded-full bg-emerald-100 px-3 py-1 text-xs font-bold text-emerald-800">
            <ShieldCheck className="h-4 w-4" />
            %100 Ücretsiz &amp; Çevrimdışı
          </span>
        </div>

        <div className="mt-4 grid grid-cols-2 gap-3 sm:grid-cols-5">
          <div className="rounded-xl bg-stone-50 p-3 ring-1 ring-stone-200/70">
            <span className="text-[11px] font-semibold uppercase text-stone-500">
              Tarla
            </span>
            <p
              data-testid="backup-count-fields"
              className="mt-0.5 text-xl font-extrabold text-stone-900"
            >
              {counts.fields}
            </p>
          </div>
          <div className="rounded-xl bg-stone-50 p-3 ring-1 ring-stone-200/70">
            <span className="text-[11px] font-semibold uppercase text-stone-500">
              Ekim Sezonu
            </span>
            <p
              data-testid="backup-count-seasons"
              className="mt-0.5 text-xl font-extrabold text-stone-900"
            >
              {counts.seasons}
            </p>
          </div>
          <div className="rounded-xl bg-stone-50 p-3 ring-1 ring-stone-200/70">
            <span className="text-[11px] font-semibold uppercase text-stone-500">
              İşlem Kaydı
            </span>
            <p
              data-testid="backup-count-activities"
              className="mt-0.5 text-xl font-extrabold text-stone-900"
            >
              {counts.activities}
            </p>
          </div>
          <div className="rounded-xl bg-stone-50 p-3 ring-1 ring-stone-200/70">
            <span className="text-[11px] font-semibold uppercase text-stone-500">
              Toprak Analizi
            </span>
            <p
              data-testid="backup-count-soil"
              className="mt-0.5 text-xl font-extrabold text-stone-900"
            >
              {counts.soilAnalyses}
            </p>
          </div>
          <div className="col-span-2 rounded-xl bg-stone-50 p-3 ring-1 ring-stone-200/70 sm:col-span-1">
            <span className="text-[11px] font-semibold uppercase text-stone-500">
              Gelir/Gider
            </span>
            <p
              data-testid="backup-count-finance"
              className="mt-0.5 text-xl font-extrabold text-stone-900"
            >
              {counts.financialRecords ?? 0}
            </p>
          </div>
        </div>
      </section>

      {/* Bildirimler */}
      {statusMessage && (
        <div
          role="status"
          data-testid="backup-success-alert"
          className="flex items-start gap-2 rounded-2xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-xs font-medium text-emerald-900"
        >
          <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-emerald-700" />
          <span>{statusMessage}</span>
        </div>
      )}

      {(errorMessage || syncError) && (
        <div
          role="alert"
          data-testid="backup-error-alert"
          className="flex items-start gap-2 rounded-2xl border border-red-200 bg-red-50 px-4 py-3 text-xs font-medium text-red-900"
        >
          <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-red-600" />
          <span>{errorMessage || syncError}</span>
        </div>
      )}

      {/* Firebase Bulut Senkronizasyonu & Kullanıcı Hesabı */}
      <section
        data-testid="firebase-cloud-section"
        className="rounded-2xl border border-amber-200 bg-amber-50/40 p-5 shadow-xs"
      >
        <div className="flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between">
          <div className="flex items-start gap-3">
            <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-amber-500 text-white">
              <Cloud className="h-5 w-5" />
            </div>
            <div>
              <h3 className="text-sm font-bold text-stone-900">
                Firebase Bulut Veritabanı (Firestore &amp; Auth) — Ücretsiz Spark Plan
              </h3>
              {userEmail ? (
                <div className="mt-1 space-y-0.5 text-xs text-stone-700">
                  <p>
                    Bağlı hesap: <strong className="text-emerald-900">{userEmail}</strong>
                  </p>
                  <p className="text-[11px] text-stone-500">
                    Durum:{' '}
                    <strong>
                      {syncState === 'syncing'
                        ? 'Eşitleniyor...'
                        : syncState === 'synced'
                          ? 'Bulut Güncel'
                          : syncState === 'error'
                            ? 'Eşitleme Hatası'
                            : 'Bağlı'}
                    </strong>
                    {lastSyncedAt
                      ? ` • Son eşitleme: ${new Date(lastSyncedAt).toLocaleTimeString('tr-TR')}`
                      : ''}
                  </p>
                </div>
              ) : firebaseConfigured ? (
                <p className="mt-1 text-xs leading-relaxed text-stone-600">
                  Firebase bağlantısı hazır. Ücretsiz hesap oluşturup giriş yaparak
                  telefon ve bilgisayarınız arasında tüm tarla ve işlemlerinizi otomatik
                  eşitleyebilirsiniz.
                </p>
              ) : (
                <div className="mt-1.5 space-y-1 text-xs leading-relaxed text-stone-600">
                  <p>
                    Firebase bulut senkronizasyonunu aktifleştirmek için 3 adım (Tamamen Ücretsiz):
                  </p>
                  <ol className="list-decimal space-y-0.5 pl-4 text-[11px]">
                    <li>
                      Firebase Console&apos;da <strong>Authentication (Email/Password)</strong> ve{' '}
                      <strong>Cloud Firestore</strong> veritabanını açın;{' '}
                      <code className="rounded bg-white px-1 py-0.5 font-mono">
                        firebase/firestore.rules
                      </code>{' '}
                      kurallarını <strong>Rules</strong> sekmesine yapıştırıp yayınlayın.
                    </li>
                    <li>
                      <code className="rounded bg-white px-1 py-0.5 font-mono">
                        .env.example
                      </code>{' '}
                      dosyasını{' '}
                      <code className="rounded bg-white px-1 py-0.5 font-mono">
                        .env.local
                      </code>{' '}
                      olarak kopyalayıp Firebase Web App bilgilerinizi girin.
                    </li>
                    <li>
                      Geliştirme sunucusunu yeniden başlatın ve buradan giriş yapın.
                    </li>
                  </ol>
                </div>
              )}
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {userEmail ? (
              <>
                <button
                  type="button"
                  disabled={syncState === 'syncing'}
                  onClick={() => void onSyncNow?.()}
                  className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-700 px-3.5 py-2 text-xs font-semibold text-white shadow-xs transition hover:bg-emerald-800 disabled:opacity-50"
                >
                  <RefreshCw
                    className={[
                      'h-3.5 w-3.5',
                      syncState === 'syncing' ? 'animate-spin' : '',
                    ].join(' ')}
                  />
                  Şimdi Eşitle
                </button>
                <button
                  type="button"
                  onClick={() => void onSignOut?.()}
                  className="inline-flex items-center gap-1.5 rounded-xl border border-stone-300 bg-white px-3.5 py-2 text-xs font-semibold text-stone-700 hover:bg-stone-100"
                >
                  <LogOut className="h-3.5 w-3.5" />
                  Çıkış Yap
                </button>
              </>
            ) : (
              firebaseConfigured &&
              onOpenAuth && (
                <button
                  type="button"
                  onClick={onOpenAuth}
                  className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-700 px-4 py-2.5 text-xs font-semibold text-white shadow-xs transition hover:bg-emerald-800"
                >
                  <LogIn className="h-4 w-4 text-amber-300" />
                  Giriş Yap / Kayıt Ol
                </button>
              )
            )}
          </div>
        </div>
      </section>

      {/* Veri Yedekleme & Geri Yükleme */}
      <section className="grid grid-cols-1 gap-4 lg:grid-cols-2">
        <div className="rounded-2xl border border-stone-200 bg-white p-5 shadow-xs">
          <h3 className="flex items-center gap-2 text-sm font-bold text-stone-900">
            <Download className="h-4 w-4 text-emerald-700" />
            Yedek Al (.tarlametri.json)
          </h3>
          <p className="mt-1.5 text-xs leading-relaxed text-stone-600">
            Tüm tarla sınırlarınızı, ekim sezonlarını, gübre/ilaç/hasat kayıtlarını,
            toprak analizlerini ve finans hareketlerinizi tek dosyada indirin.
          </p>
          <button
            type="button"
            onClick={() => void handleDownloadBackup()}
            className="mt-4 inline-flex items-center gap-2 rounded-xl bg-emerald-700 px-4 py-2.5 text-xs font-semibold text-white shadow-xs transition hover:bg-emerald-800"
          >
            <Download className="h-4 w-4 text-amber-300" />
            Yedeği İndir (.tarlametri.json)
          </button>
        </div>

        <div className="rounded-2xl border border-stone-200 bg-white p-5 shadow-xs">
          <h3 className="flex items-center gap-2 text-sm font-bold text-stone-900">
            <Upload className="h-4 w-4 text-amber-600" />
            Yedekten Geri Yükle
          </h3>
          <p className="mt-1.5 text-xs leading-relaxed text-stone-600">
            Daha önce indirdiğiniz <code className="font-mono">.tarlametri.json</code>{' '}
            dosyasını seçin. Bozuk veya geçersiz dosyalar mevcut verilerinize zarar
            vermeden reddedilir.
          </p>

          <div className="mt-3 flex flex-wrap gap-2">
            <button
              type="button"
              aria-pressed={restoreMode === 'merge'}
              onClick={() => setRestoreMode('merge')}
              className={[
                'rounded-lg border px-2.5 py-1 text-[11px] font-semibold transition',
                restoreMode === 'merge'
                  ? 'border-emerald-700 bg-emerald-50 text-emerald-900'
                  : 'border-stone-200 bg-white text-stone-600',
              ].join(' ')}
            >
              Mevcut Verilerle Birleştir
            </button>
            <button
              type="button"
              aria-pressed={restoreMode === 'replace'}
              onClick={() => setRestoreMode('replace')}
              className={[
                'rounded-lg border px-2.5 py-1 text-[11px] font-semibold transition',
                restoreMode === 'replace'
                  ? 'border-amber-500 bg-amber-50 text-amber-950'
                  : 'border-stone-200 bg-white text-stone-600',
              ].join(' ')}
            >
              Tam Geri Yükle (Üzerine Yaz)
            </button>
          </div>

          <input
            ref={fileInputRef}
            type="file"
            accept=".json,.tarlametri.json,application/json"
            aria-label="Yedek dosyası seç"
            onChange={(e) => {
              const file = e.target.files?.[0];
              if (file) {
                void handleRestoreFile(file);
                e.target.value = '';
              }
            }}
            className="hidden"
          />

          <button
            type="button"
            onClick={() => fileInputRef.current?.click()}
            className="mt-3.5 inline-flex items-center gap-2 rounded-xl border border-stone-300 bg-white px-4 py-2.5 text-xs font-semibold text-stone-800 transition hover:bg-stone-100"
          >
            <Upload className="h-4 w-4 text-emerald-700" />
            Yedek Dosyası Seç ve Yükle
          </button>
        </div>
      </section>

      {/* PWA Telefona Kurulum & Ücretsiz Yayınlama */}
      <section className="grid grid-cols-1 gap-4 lg:grid-cols-2">
        <div
          data-testid="pwa-install-card"
          className="rounded-2xl border border-emerald-200 bg-emerald-50/40 p-5 shadow-xs"
        >
          <h3 className="flex items-center gap-2 text-sm font-bold text-emerald-950">
            <Smartphone className="h-4 w-4 text-emerald-700" />
            Telefona Uygulama Olarak Kur (PWA — 0 TL)
          </h3>
          {isInstalledStandalone ? (
            <p className="mt-2 text-xs font-semibold text-emerald-800">
              TarlaMetri şu an cihazınızda tam ekran uygulama (PWA) modunda çalışıyor.
            </p>
          ) : (
            <div className="mt-2 space-y-2 text-xs leading-relaxed text-stone-700">
              {installPrompt ? (
                <button
                  type="button"
                  onClick={() => void handleInstallPwa()}
                  className="inline-flex items-center gap-2 rounded-xl bg-emerald-700 px-4 py-2.5 text-xs font-semibold text-white hover:bg-emerald-800"
                >
                  <Smartphone className="h-4 w-4 text-amber-300" />
                  TarlaMetri&apos;yi Cihaza Kur
                </button>
              ) : (
                <>
                  <p>
                    <strong>Android (Chrome):</strong> Sağ üst üç nokta menüsünden{' '}
                    <strong>&quot;Uygulamayı yükle / Ana ekrana ekle&quot;</strong> seçin.
                  </p>
                  <p>
                    <strong>iPhone (Safari):</strong> Alt ortadaki{' '}
                    <strong>Paylaş</strong> simgesine dokunup{' '}
                    <strong>&quot;Ana Ekrana Ekle&quot;</strong> seçin.
                  </p>
                </>
              )}
            </div>
          )}
        </div>

        <div className="rounded-2xl border border-stone-200 bg-white p-5 shadow-xs">
          <h3 className="flex items-center gap-2 text-sm font-bold text-stone-900">
            <Globe className="h-4 w-4 text-emerald-700" />
            Ücretsiz HTTPS Yayınlama (Cloudflare Pages / Vercel)
          </h3>
          <ol className="mt-2 space-y-1.5 text-xs leading-relaxed text-stone-600">
            <li>
              <strong>1.</strong> Projeyi ücretsiz bir GitHub deposuna yükleyin.
            </li>
            <li>
              <strong>2.</strong> Cloudflare Pages veya Vercel&apos;de{' '}
              <code className="rounded bg-stone-100 px-1 py-0.5 font-mono text-[11px]">
                npm run build
              </code>{' '}
              ve çıktı klasörü{' '}
              <code className="rounded bg-stone-100 px-1 py-0.5 font-mono text-[11px]">
                dist
              </code>{' '}
              ile bağlayın.
            </li>
            <li>
              <strong>3.</strong> Otomatik ücretsiz HTTPS ile telefon GPS&apos;i ve PWA
              kurulumu anında aktif olur.
            </li>
          </ol>
        </div>
      </section>

      {/* Tehlikeli İşlemler: Tüm Verileri Sil + (Giriş Yapıldıysa) Hesap Verilerimi Sil & Hesabı Sil */}
      <section
        data-testid="danger-zone-section"
        className="space-y-4 rounded-2xl border border-red-200 bg-red-50/40 p-5 shadow-xs"
      >
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <h3 className="flex items-center gap-2 text-sm font-bold text-red-900">
              <Trash2 className="h-4 w-4 text-red-600" />
              Tehlikeli İşlemler — Tüm Verileri Sil
            </h3>
            <p className="mt-1 text-xs leading-relaxed text-red-900/80">
              Bu cihazdaki tüm tarlaları ({counts.fields}), ekim sezonlarını (
              {counts.seasons}), işlem kayıtlarını ({counts.activities}), toprak
              analizlerini ({counts.soilAnalyses}) ve gelir-gider kayıtlarını (
              {counts.financialRecords ?? 0}) kalıcı olarak siler.
            </p>
          </div>

          <div className="shrink-0">
            {!confirmClear ? (
              <button
                type="button"
                onClick={() => setConfirmClear(true)}
                className="inline-flex items-center gap-1.5 rounded-xl bg-red-600 px-4 py-2.5 text-xs font-bold text-white shadow-xs transition hover:bg-red-700"
              >
                <Trash2 className="h-4 w-4" />
                Tüm Verileri Sil
              </button>
            ) : (
              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={() => setConfirmClear(false)}
                  className="rounded-xl border border-stone-300 bg-white px-3.5 py-2 text-xs font-semibold text-stone-700 hover:bg-stone-100"
                >
                  Vazgeç
                </button>
                <button
                  type="button"
                  onClick={() => void handleClearAll()}
                  className="rounded-xl bg-red-700 px-4 py-2 text-xs font-bold text-white shadow-xs hover:bg-red-800"
                >
                  Evet, Tüm Verileri Kalıcı Sil
                </button>
              </div>
            )}
          </div>
        </div>

        {/* Firebase Hesabı Bağlıysa: Hesap Verilerimi Sil & Hesabı Sil */}
        {userEmail && (
          <div className="space-y-3 border-t border-red-200 pt-4">
            <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
              <div>
                <h4 className="flex items-center gap-1.5 text-xs font-bold text-red-900">
                  <DatabaseZap className="h-4 w-4 text-red-600" />
                  Hesap Verilerimi Sil (Bulut + Cihaz)
                </h4>
                <p className="mt-0.5 text-xs text-red-900/75">
                  Firebase hesabınızı açık tutar ancak Firestore bulutundaki ve bu cihazdaki tüm
                  tarla, sezon, işlem, analiz ve finans verilerinizi siler.
                </p>
              </div>

              <div className="shrink-0">
                {!confirmDeleteCloudData ? (
                  <button
                    type="button"
                    onClick={() => setConfirmDeleteCloudData(true)}
                    className="inline-flex items-center gap-1.5 rounded-xl border border-red-300 bg-white px-3.5 py-2 text-xs font-bold text-red-700 transition hover:bg-red-100"
                  >
                    <DatabaseZap className="h-3.5 w-3.5" />
                    Hesap Verilerimi Sil
                  </button>
                ) : (
                  <div className="flex flex-wrap items-center gap-2">
                    <button
                      type="button"
                      onClick={() => setConfirmDeleteCloudData(false)}
                      className="rounded-xl border border-stone-300 bg-white px-3 py-1.5 text-xs font-semibold text-stone-700"
                    >
                      Vazgeç
                    </button>
                    <button
                      type="button"
                      disabled={busyAction === 'cloud-data'}
                      onClick={() => void handleDeleteCloudDataClick()}
                      className="rounded-xl bg-red-700 px-3.5 py-1.5 text-xs font-bold text-white hover:bg-red-800 disabled:opacity-50"
                    >
                      {busyAction === 'cloud-data'
                        ? 'Siliniyor...'
                        : 'Onayla: Hesap Verilerimi Sil'}
                    </button>
                  </div>
                )}
              </div>
            </div>

            <div className="flex flex-col gap-3 border-t border-red-200/70 pt-3 sm:flex-row sm:items-center sm:justify-between">
              <div>
                <h4 className="flex items-center gap-1.5 text-xs font-bold text-red-950">
                  <UserX className="h-4 w-4 text-red-700" />
                  Hesabı Sil (Kalıcı)
                </h4>
                <p className="mt-0.5 text-xs text-red-900/75">
                  <strong>{userEmail}</strong> hesabınızı ve ona bağlı tüm bulut/yerel
                  verilerinizi geri döndürülemeyecek şekilde kalıcı olarak siler.
                </p>
              </div>

              <div className="shrink-0">
                {!confirmDeleteAccount ? (
                  <button
                    type="button"
                    onClick={() => setConfirmDeleteAccount(true)}
                    className="inline-flex items-center gap-1.5 rounded-xl bg-red-800 px-4 py-2 text-xs font-bold text-white shadow-xs transition hover:bg-red-900"
                  >
                    <UserX className="h-3.5 w-3.5" />
                    Hesabı Sil
                  </button>
                ) : (
                  <div className="flex flex-wrap items-center gap-2">
                    <button
                      type="button"
                      onClick={() => setConfirmDeleteAccount(false)}
                      className="rounded-xl border border-stone-300 bg-white px-3 py-1.5 text-xs font-semibold text-stone-700"
                    >
                      Vazgeç
                    </button>
                    <button
                      type="button"
                      disabled={busyAction === 'delete-account'}
                      onClick={() => void handleDeleteAccountClick()}
                      className="rounded-xl bg-red-900 px-3.5 py-1.5 text-xs font-bold text-white hover:bg-red-950 disabled:opacity-50"
                    >
                      {busyAction === 'delete-account'
                        ? 'Hesap Siliniyor...'
                        : 'Onayla: Hesabımı Kalıcı Sil'}
                    </button>
                  </div>
                )}
              </div>
            </div>
          </div>
        )}
      </section>
    </div>
  );
}
