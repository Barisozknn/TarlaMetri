import { useEffect, useRef, useState } from 'react';
import {
  Download,
  Upload,
  Cloud,
  CheckCircle2,
  AlertCircle,
  Trash2,
  RefreshCw,
  LogIn,
  LogOut,
  UserX,
  DatabaseZap,
  Sun,
  Moon,
  HardDrive,
  ShieldCheck,
  Smartphone,
  Mail,
  FileText,
  Copy,
  Check,
} from 'lucide-react';
import { useTheme } from '../../hooks/useTheme';
import {
  applyDownloadedNativeOtaUpdate,
  checkAndDownloadNativeOtaUpdate,
  getAndroidApkDownloadUrl,
  getNativeAppVersionInfo,
} from '../../services/nativeOtaUpdater';
import type { SyncState } from '../../services/syncService';
import { isAndroidWebBrowser, isNativeApp } from '../../utils/nativePlatform';
import {
  MAX_BACKUP_FILE_BYTES,
  clearAllLocalData,
  downloadBackupFile,
  restoreDatabaseBackup,
  type RestoreSummary,
} from '../../utils/backupService';
import {
  DATA_CONTROLLER_NAME,
  readKvkkConsent,
  SUPPORT_CONTACT_EMAIL,
} from '../../utils/kvkkConsent';
import {
  formatBytesTR,
  formatStorageErrorTR,
  getStorageHealthEstimate,
  type StorageHealthInfo,
} from '../../utils/storageHealth';
import { KvkkInfoModal, type LegalModalTab } from '../common/KvkkInfoModal';

interface BackupManagerProps {
  counts: {
    fields: number;
    seasons: number;
    activities: number;
    soilAnalyses: number;
    financialRecords?: number;
    subsidies?: number;
    machines?: number;
  };
  firebaseConfigured?: boolean;
  userEmail?: string | null;
  syncState?: SyncState;
  lastSyncedAt?: string | null;
  syncError?: string | null;
  onOpenAuth?: () => void;
  onSyncNow?: () => Promise<void> | void;
  onDataRestored?: () => void;
  onSignOut?: () => Promise<void> | void;
  onClearLocalCache?: () => Promise<void> | void;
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
  onDataRestored,
  onSignOut,
  onClearLocalCache,
  onDeleteAccountData,
  onDeleteAccount,
}: BackupManagerProps) {
  const fileInputRef = useRef<HTMLInputElement>(null);
  const [restoreMode, setRestoreMode] = useState<'merge' | 'replace'>('merge');
  const [statusMessage, setStatusMessage] = useState<string | null>(null);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [confirmClear, setConfirmClear] = useState(false);
  const [confirmClearLocalCache, setConfirmClearLocalCache] = useState(false);
  const [confirmDeleteCloudData, setConfirmDeleteCloudData] = useState(false);
  const [confirmDeleteAccount, setConfirmDeleteAccount] = useState(false);
  const [busyAction, setBusyAction] = useState<string | null>(null);
  const [storageInfo, setStorageInfo] = useState<StorageHealthInfo | null>(null);
  const [showLegalModal, setShowLegalModal] = useState(false);
  const [legalModalTab, setLegalModalTab] = useState<LegalModalTab>('kvkk');
  const [emailCopied, setEmailCopied] = useState(false);
  const [nativeVersionInfo, setNativeVersionInfo] = useState<{
    nativeVersion: string;
    webVersion: string;
  } | null>(null);
  const [otaCheckMessage, setOtaCheckMessage] = useState<string | null>(null);
  const [readyOtaBundleId, setReadyOtaBundleId] = useState<string | null>(null);
  const [checkingOta, setCheckingOta] = useState(false);
  const { isDark, setTheme } = useTheme();
  const runningNative = isNativeApp();
  const showAndroidWebApkCard = isAndroidWebBrowser();

  useEffect(() => {
    if (!runningNative) return;
    let active = true;
    void getNativeAppVersionInfo().then((info) => {
      if (active && info) setNativeVersionInfo(info);
    });
    return () => {
      active = false;
    };
  }, [runningNative]);

  const handleCopySupportEmail = async () => {
    try {
      await navigator.clipboard.writeText(SUPPORT_CONTACT_EMAIL);
      setEmailCopied(true);
      window.setTimeout(() => setEmailCopied(false), 2000);
    } catch {
      // Pano erişilemezse mailto linki yine çalışır
    }
  };

  const openLegalTab = (tab: LegalModalTab) => {
    setLegalModalTab(tab);
    setShowLegalModal(true);
  };

  const handleManualOtaCheck = async () => {
    setCheckingOta(true);
    setOtaCheckMessage(null);
    setReadyOtaBundleId(null);
    try {
      const res = await checkAndDownloadNativeOtaUpdate();
      if (res.status === 'ota-ready') {
        setReadyOtaBundleId(res.bundleId);
        setOtaCheckMessage(
          `Yeni sürüm (${res.version}) indirildi. Uygulamak için Yenile butonuna dokunun.`,
        );
      } else if (res.status === 'up-to-date') {
        setOtaCheckMessage(`Uygulamanız güncel (${res.currentVersion}).`);
      } else if (res.status === 'native-apk-required') {
        setOtaCheckMessage(
          `Yeni Android kurulum paketi gerekiyor (v${res.minNativeVersion}+). Güncel APK dosyasını indirip üzerine kurun.`,
        );
      } else if (res.status === 'skipped') {
        setOtaCheckMessage('Güncelleme kontrolü için internet bağlantısı gerekiyor.');
      } else {
        setOtaCheckMessage(res.message);
      }
    } finally {
      setCheckingOta(false);
    }
  };

  useEffect(() => {
    setConfirmClear(false);
    setConfirmClearLocalCache(false);
    setConfirmDeleteCloudData(false);
    setConfirmDeleteAccount(false);
  }, [userEmail]);

  useEffect(() => {
    let active = true;
    void getStorageHealthEstimate().then((info) => {
      if (active && info.supported) {
        setStorageInfo(info);
      }
    });
    return () => {
      active = false;
    };
  }, [counts.fields, counts.activities, counts.soilAnalyses, counts.financialRecords]);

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
    if (typeof file.size === 'number' && file.size > MAX_BACKUP_FILE_BYTES) {
      const sizeMb = (file.size / (1024 * 1024)).toFixed(1);
      const maxMb = Math.round(MAX_BACKUP_FILE_BYTES / (1024 * 1024));
      setErrorMessage(
        `"${file.name}" yedek dosyası çok büyük (${sizeMb} MB). Maksimum yedek dosya boyutu ${maxMb} MB'dır.`,
      );
      return;
    }
    try {
      const text = await file.text();
      const summary: RestoreSummary = await restoreDatabaseBackup(text, restoreMode);
      onDataRestored?.();
      setStatusMessage(
        `Yedek başarıyla geri yüklendi (${summary.mode === 'replace' ? 'Üzerine Yazıldı' : 'Birleştirildi'}): ${summary.fieldsCount} tarla, ${summary.seasonsCount} sezon, ${summary.activitiesCount} işlem, ${summary.soilAnalysesCount} toprak analizi, ${summary.financialRecordsCount} finans kaydı.`,
      );
    } catch (err) {
      setErrorMessage(
        formatStorageErrorTR(err, 'Yedek geri yüklenemedi.'),
      );
    }
  };

  const handleClearAll = async () => {
    setErrorMessage(null);
    setStatusMessage(null);
    await clearAllLocalData();
    setConfirmClear(false);
    const info = await getStorageHealthEstimate();
    if (info.supported) setStorageInfo(info);
    setStatusMessage('Tüm yerel veriler cihazdan temizlendi.');
  };

  const handleClearLocalCacheClick = async () => {
    setErrorMessage(null);
    setStatusMessage(null);
    setBusyAction('local-cache');
    try {
      if (onClearLocalCache) {
        await onClearLocalCache();
      } else {
        await clearAllLocalData();
      }
      setConfirmClearLocalCache(false);
      const info = await getStorageHealthEstimate();
      if (info.supported) setStorageInfo(info);
      setStatusMessage(
        'Bu cihazdaki yerel uygulama verileri ve önbellek temizlendi; bulut hesabınızdaki veriler güvende. Verilerinizi geri indirmek için "Şimdi Eşitle" butonuna basabilirsiniz.',
      );
    } catch (err) {
      setErrorMessage(
        err instanceof Error ? err.message : 'Cihaz önbelleği temizlenemedi.',
      );
    } finally {
      setBusyAction(null);
    }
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

  return (
    <div className="mx-auto max-w-5xl space-y-5">
      {/* Görünüm / Tema Seçimi */}
      <section
        data-testid="theme-settings-card"
        className="flex flex-col gap-3 rounded-2xl border border-stone-200 bg-white p-5 shadow-xs sm:flex-row sm:items-center sm:justify-between"
      >
        <div>
          <h2 className="text-base font-bold text-stone-900">
            Görünüm ve Tema
          </h2>
          <p className="text-xs text-stone-500">
            Akşam saatlerinde göz yormayan karanlık mod veya gün ışığında yüksek kontrastlı aydınlık mod seçin.
          </p>
        </div>

        <div
          role="group"
          aria-label="Tema seçimi"
          className="inline-grid grid-cols-2 gap-1 rounded-xl border border-stone-200 bg-stone-50 p-1"
        >
          <button
            type="button"
            aria-pressed={!isDark}
            onClick={() => setTheme('light')}
            className={[
              'inline-flex items-center justify-center gap-1.5 rounded-lg px-3.5 py-2 text-xs font-semibold transition',
              !isDark
                ? 'bg-emerald-700 text-white shadow-xs'
                : 'text-stone-600 hover:text-stone-900',
            ].join(' ')}
          >
            <Sun className="h-3.5 w-3.5" aria-hidden="true" />
            Aydınlık Mod
          </button>
          <button
            type="button"
            aria-pressed={isDark}
            onClick={() => setTheme('dark')}
            className={[
              'inline-flex items-center justify-center gap-1.5 rounded-lg px-3.5 py-2 text-xs font-semibold transition',
              isDark
                ? 'bg-emerald-700 text-white shadow-xs'
                : 'text-stone-600 hover:text-stone-900',
            ].join(' ')}
          >
            <Moon className="h-3.5 w-3.5" aria-hidden="true" />
            Karanlık Mod
          </button>
        </div>
      </section>

      {/* Cihazdaki Yerel Veri Özeti */}
      <section className="rounded-2xl border border-stone-200 bg-white p-5 shadow-xs">
        <div>
          <h2 className="text-base font-bold text-stone-900">
            Kayıtlı Veri Özeti
          </h2>
          <p className="text-xs text-stone-500">
            Verileriniz bu cihazda saklanır; internet bağlantısı olmadan da erişebilirsiniz.
          </p>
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
          <div className="rounded-xl bg-stone-50 p-3 ring-1 ring-stone-200/70">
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
          {counts.subsidies !== undefined && (
            <div className="rounded-xl bg-stone-50 p-3 ring-1 ring-stone-200/70">
              <span className="text-[11px] font-semibold uppercase text-stone-500">
                ÇKS Desteği
              </span>
              <p
                data-testid="backup-count-subsidies"
                className="mt-0.5 text-xl font-extrabold text-stone-900"
              >
                {counts.subsidies}
              </p>
            </div>
          )}
          {counts.machines !== undefined && (
            <div className="rounded-xl bg-stone-50 p-3 ring-1 ring-stone-200/70">
              <span className="text-[11px] font-semibold uppercase text-stone-500">
                Makine
              </span>
              <p
                data-testid="backup-count-machines"
                className="mt-0.5 text-xl font-extrabold text-stone-900"
              >
                {counts.machines}
              </p>
            </div>
          )}
        </div>

        {storageInfo?.supported && (
          <div
            data-testid="device-storage-health"
            className={[
              'mt-4 rounded-xl border p-3',
              storageInfo.isLowSpace
                ? 'border-amber-300 bg-amber-50/70'
                : 'border-stone-200 bg-stone-50/70',
            ].join(' ')}
          >
            <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
              <span className="inline-flex items-center gap-1.5 font-semibold text-stone-700">
                <HardDrive className="h-3.5 w-3.5 text-emerald-700" aria-hidden="true" />
                Cihaz Depolama Kullanımı:{' '}
                <strong className="text-stone-900">
                  {formatBytesTR(storageInfo.usageBytes)} / {formatBytesTR(storageInfo.quotaBytes)}
                </strong>
                <span className="text-stone-500">
                  (%{storageInfo.usagePercent.toLocaleString('tr-TR')})
                </span>
              </span>
              {storageInfo.persisted !== null && (
                <span
                  className={[
                    'rounded-full px-2 py-0.5 text-[10px] font-bold',
                    storageInfo.persisted
                      ? 'bg-emerald-100 text-emerald-800'
                      : 'bg-stone-200 text-stone-700',
                  ].join(' ')}
                >
                  {storageInfo.persisted ? 'Kalıcı Depolama Aktif' : 'Standart Depolama'}
                </span>
              )}
            </div>
            <div className="mt-2 h-1.5 w-full overflow-hidden rounded-full bg-stone-200">
              <div
                className={[
                  'h-full rounded-full transition-all',
                  storageInfo.isLowSpace ? 'bg-amber-500' : 'bg-emerald-600',
                ].join(' ')}
                style={{ width: `${Math.max(2, Math.min(100, storageInfo.usagePercent))}%` }}
              />
            </div>
            {storageInfo.isLowSpace && (
              <p className="mt-1.5 text-[11px] font-medium text-amber-900">
                Cihaz depolama alanı dolmaya yakın. Veri kaybını önlemek için yedek almanız veya bulut eşitlemesini açmanız önerilir.
              </p>
            )}
          </div>
        )}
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
                Bulut Senkronizasyonu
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
                  Hesap oluşturup giriş yaparak telefon ve bilgisayarınız arasında tüm
                  tarla ve işlemlerinizi otomatik eşitleyebilirsiniz.
                </p>
              ) : (
                <p className="mt-1 text-xs leading-relaxed text-stone-600">
                  Bulut senkronizasyonu şu an aktif değil. Verileriniz cihazınızda yerel
                  olarak saklanır.
                </p>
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

      {/* Tehlikeli İşlemler: Hesap bağlı değilse Tüm Verileri Sil; bağlıysa Hesap Verilerimi Sil & Hesabı Sil */}
      <section
        data-testid="danger-zone-section"
        className="space-y-4 rounded-2xl border border-red-200 bg-red-50/40 p-5 shadow-xs"
      >
        {!userEmail ? (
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
        ) : (
          <div className="space-y-4">
            <div>
              <h3 className="flex items-center gap-2 text-sm font-bold text-red-900">
                <Trash2 className="h-4 w-4 text-red-600" />
                Tehlikeli İşlemler — Bulut &amp; Hesap Yönetimi
              </h3>
              <p className="mt-1 text-xs leading-relaxed text-red-900/80">
                Kayıtlı {counts.fields} tarla, {counts.seasons} ekim sezonu,{' '}
                {counts.activities} işlem, {counts.soilAnalyses} toprak analizi ve{' '}
                {counts.financialRecords ?? 0} gelir-gider kaydı hem bulutta hem bu
                cihazda senkronize edilir.
              </p>
            </div>

            <div className="space-y-3 border-t border-red-200 pt-4">
              <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
                <div>
                  <h4 className="flex items-center gap-1.5 text-xs font-bold text-stone-900">
                    <HardDrive className="h-4 w-4 text-amber-600" />
                    Cihaz Önbelleğini Temizle (Yalnızca Bu Cihaz)
                  </h4>
                  <p className="mt-0.5 text-xs text-stone-600">
                    Bulut hesabınızdaki verilerinize dokunmaz; yalnızca bu cihazdaki yerel
                    uygulama verilerini ve önbelleği temizler. İstediğiniz zaman &ldquo;Şimdi
                    Eşitle&rdquo; ile buluttan geri indirebilirsiniz.
                  </p>
                </div>

                <div className="shrink-0">
                  {!confirmClearLocalCache ? (
                    <button
                      type="button"
                      onClick={() => setConfirmClearLocalCache(true)}
                      className="inline-flex items-center gap-1.5 rounded-xl border border-amber-300 bg-white px-3.5 py-2 text-xs font-bold text-amber-800 transition hover:bg-amber-50"
                    >
                      <HardDrive className="h-3.5 w-3.5" />
                      Cihaz Önbelleğini Temizle
                    </button>
                  ) : (
                    <div className="flex flex-wrap items-center gap-2">
                      <button
                        type="button"
                        onClick={() => setConfirmClearLocalCache(false)}
                        className="rounded-xl border border-stone-300 bg-white px-3 py-1.5 text-xs font-semibold text-stone-700 hover:bg-stone-100"
                      >
                        Vazgeç
                      </button>
                      <button
                        type="button"
                        disabled={busyAction === 'local-cache'}
                        onClick={() => void handleClearLocalCacheClick()}
                        className="rounded-xl bg-amber-600 px-3.5 py-1.5 text-xs font-bold text-white hover:bg-amber-700 disabled:opacity-50"
                      >
                        {busyAction === 'local-cache'
                          ? 'Temizleniyor...'
                          : 'Onayla: Yalnızca Cihazı Temizle'}
                      </button>
                    </div>
                  )}
                </div>
              </div>

              <div className="flex flex-col gap-3 border-t border-red-200/70 pt-3 sm:flex-row sm:items-center sm:justify-between">
                <div>
                  <h4 className="flex items-center gap-1.5 text-xs font-bold text-red-900">
                    <DatabaseZap className="h-4 w-4 text-red-600" />
                    Hesap Verilerimi Sil (Bulut + Cihaz)
                  </h4>
                  <p className="mt-0.5 text-xs text-red-900/75">
                    Hesabınızı açık tutar ancak buluttaki (Firestore + fotoğraflar) ve bu
                    cihazdaki tüm verilerinizi kalıcı olarak siler.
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
          </div>
        )}
      </section>

      {/* Android Mobil Uygulama (Yalnızca Android web tarayıcıda APK indirme; APK içinde sürüm/güncelleme) */}
      {(runningNative || showAndroidWebApkCard) && (
        <section
          data-testid="android-app-settings-section"
          className="flex flex-col gap-3 rounded-2xl border border-emerald-200 bg-emerald-50/40 px-5 py-4 shadow-xs sm:flex-row sm:items-center sm:justify-between"
        >
          <div className="flex items-start gap-2.5">
            <Smartphone
              className="mt-0.5 h-4 w-4 shrink-0 text-emerald-700"
              aria-hidden="true"
            />
            <div>
              <h3 className="text-xs font-bold text-stone-900">
                Android Mobil Uygulaması (APK)
              </h3>
              {runningNative ? (
                <>
                  <p className="mt-0.5 text-[11px] text-stone-600">
                    TarlaMetri Android uygulaması aktif
                    {nativeVersionInfo
                      ? ` · Paket v${nativeVersionInfo.nativeVersion} · Web v${nativeVersionInfo.webVersion}`
                      : ''}
                    . Yeni sürümler otomatik indirilir.
                  </p>
                  {otaCheckMessage && (
                    <p className="mt-1 text-[11px] font-medium text-emerald-800">
                      {otaCheckMessage}
                    </p>
                  )}
                </>
              ) : (
                <p className="mt-0.5 text-[11px] text-stone-600">
                  Chrome&apos;a bağlı olmadan tam ekran çalışır; yerel GPS, kamera ve
                  WhatsApp rapor paylaşımı destekler. Yeni güncellemeleri otomatik alır.
                </p>
              )}
            </div>
          </div>

          <div className="flex shrink-0 flex-wrap items-center gap-2">
            {runningNative ? (
              <>
                {readyOtaBundleId && (
                  <button
                    type="button"
                    onClick={() => void applyDownloadedNativeOtaUpdate(readyOtaBundleId)}
                    className="inline-flex items-center gap-1.5 rounded-xl bg-amber-400 px-3.5 py-2 text-xs font-bold text-emerald-950 shadow-xs transition hover:bg-amber-300"
                  >
                    <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
                    Şimdi Yenile
                  </button>
                )}
                <button
                  type="button"
                  disabled={checkingOta}
                  onClick={() => void handleManualOtaCheck()}
                  className="inline-flex items-center gap-1.5 rounded-xl border border-emerald-300 bg-white px-3.5 py-2 text-xs font-semibold text-emerald-900 transition hover:bg-emerald-50 disabled:opacity-50"
                >
                  <RefreshCw
                    className={['h-3.5 w-3.5', checkingOta ? 'animate-spin' : ''].join(' ')}
                    aria-hidden="true"
                  />
                  {checkingOta ? 'Denetleniyor...' : 'Güncellemeleri Denetle'}
                </button>
              </>
            ) : (
              <a
                href={getAndroidApkDownloadUrl()}
                target="_blank"
                rel="noopener noreferrer"
                data-testid="settings-apk-download-link"
                className="inline-flex items-center justify-center gap-1.5 rounded-xl bg-emerald-700 px-4 py-2 text-xs font-bold text-white shadow-xs transition hover:bg-emerald-800"
              >
                <Download className="h-3.5 w-3.5" aria-hidden="true" />
                TarlaMetri.apk İndir
              </a>
            )}
          </div>
        </section>
      )}

      {/* İletişim & Destek */}
      <section
        data-testid="contact-settings-section"
        className="flex flex-col gap-3 rounded-2xl border border-stone-200 bg-white px-5 py-4 shadow-xs sm:flex-row sm:items-center sm:justify-between"
      >
        <div className="flex items-start gap-2.5">
          <Mail
            className="mt-0.5 h-4 w-4 shrink-0 text-emerald-700"
            aria-hidden="true"
          />
          <div>
            <h3 className="text-xs font-bold text-stone-900">
              İletişim &amp; Destek
            </h3>
            <p className="mt-0.5 text-[11px] text-stone-500">
              Teknik destek, öneri, hata bildirimi ve KVKK (m. 11) başvuruları için
              geliştirici ve veri sorumlusu <strong className="text-stone-700">{DATA_CONTROLLER_NAME}</strong>{' '}
              ile iletişime geçebilirsiniz.
            </p>
            <p className="mt-1 text-xs font-semibold text-emerald-800">
              {SUPPORT_CONTACT_EMAIL}
            </p>
          </div>
        </div>

        <div className="flex shrink-0 flex-wrap items-center gap-2">
          <a
            href={`mailto:${SUPPORT_CONTACT_EMAIL}?subject=TarlaMetri%20Destek`}
            className="inline-flex items-center justify-center gap-1.5 rounded-xl bg-emerald-700 px-3.5 py-2 text-xs font-bold text-white shadow-xs transition hover:bg-emerald-800"
          >
            <Mail className="h-3.5 w-3.5" aria-hidden="true" />
            E-posta Gönder
          </a>
          <button
            type="button"
            onClick={() => void handleCopySupportEmail()}
            className="inline-flex items-center justify-center gap-1.5 rounded-xl border border-stone-300 bg-white px-3 py-2 text-xs font-semibold text-stone-700 transition hover:bg-stone-100"
          >
            {emailCopied ? (
              <>
                <Check className="h-3.5 w-3.5 text-emerald-700" aria-hidden="true" />
                Kopyalandı
              </>
            ) : (
              <>
                <Copy className="h-3.5 w-3.5 text-stone-500" aria-hidden="true" />
                Kopyala
              </>
            )}
          </button>
        </div>
      </section>

      {/* KVKK, Çerez & Kullanım Koşulları (Her zaman erişilebilir) */}
      <section
        data-testid="kvkk-settings-section"
        className="flex flex-col gap-3 rounded-2xl border border-stone-200 bg-white px-5 py-4 shadow-xs sm:flex-row sm:items-center sm:justify-between"
      >
        <div className="flex items-start gap-2.5">
          <ShieldCheck
            className="mt-0.5 h-4 w-4 shrink-0 text-emerald-700"
            aria-hidden="true"
          />
          <div>
            <h3 className="text-xs font-bold text-stone-900">
              KVKK Aydınlatma Metni, Çerez &amp; Kullanım Koşulları
            </h3>
            <p className="mt-0.5 text-[11px] text-stone-500">
              Verilerinizin nasıl saklandığını, zorunlu yerel depolama bilgilerini,
              KVKK haklarınızı ve tarımsal sorumluluk reddini dilediğiniz zaman
              inceleyebilirsiniz.
            </p>
          </div>
        </div>
        <div className="flex shrink-0 flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => openLegalTab('kvkk')}
            className="inline-flex items-center justify-center gap-1.5 rounded-xl border border-stone-300 bg-white px-3 py-2 text-xs font-semibold text-stone-700 transition hover:bg-stone-100"
          >
            <ShieldCheck className="h-3.5 w-3.5 text-emerald-700" aria-hidden="true" />
            KVKK &amp; Çerez
          </button>
          <button
            type="button"
            onClick={() => openLegalTab('terms')}
            className="inline-flex items-center justify-center gap-1.5 rounded-xl border border-stone-300 bg-white px-3 py-2 text-xs font-semibold text-stone-700 transition hover:bg-stone-100"
          >
            <FileText className="h-3.5 w-3.5 text-emerald-700" aria-hidden="true" />
            Kullanım Koşulları
          </button>
        </div>
      </section>

      <KvkkInfoModal
        open={showLegalModal}
        initialTab={legalModalTab}
        onClose={() => setShowLegalModal(false)}
        acceptedAt={readKvkkConsent()?.acceptedAt ?? null}
      />
    </div>
  );
}
