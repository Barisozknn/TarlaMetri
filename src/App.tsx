import {
  Suspense,
  lazy,
  startTransition,
  useCallback,
  useEffect,
  useRef,
  useState,
} from 'react';
import { onAuthStateChanged, signOut, type User } from 'firebase/auth';
import { useLiveQuery } from 'dexie-react-hooks';
import type {
  FertilizerFormPrefill,
  FormActivityKind,
} from './components/activities/ActivityFormModal';
import { ActivityTimeline } from './components/activities/ActivityTimeline';
import { AppErrorBoundary } from './components/common/AppErrorBoundary';
import {
  FieldsTabContainer,
  type FieldsSubTab,
} from './components/fields/FieldsTabContainer';
import { GeoJsonImportModal } from './components/fields/GeoJsonImportModal';
import type { IrrigationMode } from './constants/agronomicStandards';
import { FinanceTabContainer } from './components/finance/FinanceTabContainer';
import { AppShell } from './components/layout/AppShell';
import { NativeUpdatePrompt } from './components/layout/NativeUpdatePrompt';
import { PwaUpdatePrompt } from './components/layout/PwaUpdatePrompt';
import { FarmMap } from './components/map/FarmMap';
import { BackupManager } from './components/reports/BackupManager';
import { ReportsDashboard } from './components/reports/ReportsDashboard';
import type { SatelliteMapRequest } from './components/satellite/SatelliteHealthDashboard';
import type { FertilizerStepPrefill } from './components/soil/SoilAgronomyAdvisorPanel';
import { FieldWeatherCard } from './components/weather/FieldWeatherCard';

const loadSoilAnalysisView = () =>
  import('./components/soil/SoilAnalysisView').then((m) => ({
    default: m.SoilAnalysisView,
  }));

const SoilAnalysisView = lazy(loadSoilAnalysisView);

const SatelliteHealthDashboard = lazy(() =>
  import('./components/satellite/SatelliteHealthDashboard').then((m) => ({
    default: m.SatelliteHealthDashboard,
  })),
);

const MachineryDashboard = lazy(() =>
  import('./components/machinery/MachineryDashboard').then((m) => ({
    default: m.MachineryDashboard,
  })),
);

const ActivityFormModal = lazy(() =>
  import('./components/activities/ActivityFormModal').then((m) => ({
    default: m.ActivityFormModal,
  })),
);
const PhotoCompareModal = lazy(() =>
  import('./components/activities/PhotoCompareModal').then((m) => ({
    default: m.PhotoCompareModal,
  })),
);
const AuthModal = lazy(() =>
  import('./components/auth/AuthModal').then((m) => ({
    default: m.AuthModal,
  })),
);
const FinanceFormModal = lazy(() =>
  import('./components/finance/FinanceFormModal').then((m) => ({
    default: m.FinanceFormModal,
  })),
);
const CropSeasonModal = lazy(() =>
  import('./components/fields/CropSeasonModal').then((m) => ({
    default: m.CropSeasonModal,
  })),
);
const SoilAnalysisForm = lazy(() =>
  import('./components/soil/SoilAnalysisForm').then((m) => ({
    default: m.SoilAnalysisForm,
  })),
);

function SoilTabLoadingFallback() {
  return (
    <div
      role="status"
      aria-live="polite"
      className="mx-auto max-w-6xl space-y-4 animate-pulse"
    >
      <div className="h-24 rounded-2xl border border-stone-200 bg-white/80" />
      <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
        <div className="h-44 rounded-2xl border border-stone-200 bg-white/80" />
        <div className="h-44 rounded-2xl border border-stone-200 bg-white/80" />
      </div>
    </div>
  );
}
import {
  addFields,
  createBulkSubsidyRecords,
  db,
  deleteCropSeason,
  deleteFieldActivity,
  deleteFieldCascade,
  deleteFinancialRecord,
  deleteMachine,
  deleteMachineLog,
  deleteSoilAnalysis,
  deleteSubsidyRecord,
  mergeSplitFieldsRecord,
  migrateInlineActivityPhotos,
  migrateLegacyLocalStorageFields,
  reconcileFieldSeasonsIntegrity,
  recordFieldActivities,
  recordFinancialEntries,
  recordHarvestActivity,
  saveMachine,
  saveMachineLog,
  saveSoilAnalysis,
  saveSubsidyRecord,
  splitFieldRecord,
  startNewCropSeason,
  transferSubsidyToFinance,
  updateFieldActivity,
  updateFieldRecord,
  updateFinancialRecordSeason,
  updateSubsidyStatus,
  type BulkSubsidyInput,
  type RecordActivityInput,
  type RecordHarvestInput,
  type SaveFinancialRecordInput,
  type SaveMachineInput,
  type SaveMachineLogInput,
  type SaveSoilAnalysisInput,
  type SaveSubsidyRecordInput,
  type StartCropSeasonInput,
  type UpdateActivityInput,
} from './db/database';
import {
  getFirebaseServices,
  isFirebaseConfigured,
} from './lib/firebaseClient';
import { clearGeocodeCache } from './services/geocodingService';
import {
  deleteCloudAccount,
  deleteCloudAccountData,
  syncWithFirebase,
  type SyncState,
} from './services/syncService';
import type {
  Field,
  FieldActivity,
  FinancialRecordType,
  SoilAnalysis,
  SubsidyStatus,
  TabId,
} from './types';
import type { PolygonGeometry } from './types/geojson';
import { clearAllLocalData } from './utils/backupService';
import { hasAcceptedKvkkConsent } from './utils/kvkkConsent';
import { registerNativeBackButtonHandler } from './utils/nativePlatform';
import {
  formatStorageErrorTR,
  requestPersistentStorage,
} from './utils/storageHealth';
import type { ParsedParcel } from './utils/tkgmParser';

const FIRST_LAUNCH_AUTH_SEEN_KEY = 'tarlametri_first_launch_auth_seen_v1';
/** Ardışık yerel düzenlemeleri tek bulut eşitlemesinde toplamak için debounce süresi */
const AUTO_SYNC_DEBOUNCE_MS = 1_500;
/** Sekme/pencere odağına dönüşte gereksiz Firestore okumasını önlemek için minimum aralık */
const PULL_SYNC_STALE_COOLDOWN_MS = 120_000;

function hasSeenFirstLaunchAuth(): boolean {
  if (typeof window === 'undefined' || !window.localStorage) return true;
  try {
    return window.localStorage.getItem(FIRST_LAUNCH_AUTH_SEEN_KEY) === '1';
  } catch {
    return true;
  }
}

function markFirstLaunchAuthSeen(): void {
  if (typeof window === 'undefined' || !window.localStorage) return;
  try {
    window.localStorage.setItem(FIRST_LAUNCH_AUTH_SEEN_KEY, '1');
  } catch {
    // Depolama erişilemezse sessizce geç
  }
}

export function App() {
  const [activeTab, setActiveTab] = useState<TabId>('map');
  const [fieldsSubTab, setFieldsSubTab] = useState<FieldsSubTab>('list');
  const [simulatorPreset, setSimulatorPreset] = useState<{
    fieldId?: string | null;
    cropId?: string | null;
    irrigationMode?: IrrigationMode;
  }>({});
  const [selectedFieldId, setSelectedFieldId] = useState<string | null>(null);
  const [focusNonce, setFocusNonce] = useState(0);
  const [startDrawSignal, setStartDrawSignal] = useState(0);
  const [satelliteMapRequest, setSatelliteMapRequest] =
    useState<SatelliteMapRequest | null>(null);
  const [satelliteInitialFieldId, setSatelliteInitialFieldId] = useState<
    string | null
  >(null);

  const [importModalOpen, setImportModalOpen] = useState(false);
  const [manualDrawDraft, setManualDrawDraft] = useState<ParsedParcel[] | undefined>(
    undefined,
  );
  const [seasonModalOpen, setSeasonModalOpen] = useState(false);
  const [seasonModalField, setSeasonModalField] = useState<Field | null>(null);

  const [activityModalOpen, setActivityModalOpen] = useState(false);
  const [editingActivity, setEditingActivity] = useState<FieldActivity | null>(null);
  const [activityDefaultKind, setActivityDefaultKind] =
    useState<FormActivityKind>('fertilizer');
  const [activityDefaultFieldId, setActivityDefaultFieldId] = useState<string | null>(
    null,
  );
  const [activityDefaultNote, setActivityDefaultNote] = useState<string>('');
  const [activityDefaultFertPrefill, setActivityDefaultFertPrefill] =
    useState<FertilizerFormPrefill | null>(null);
  const [photoJournalOpen, setPhotoJournalOpen] = useState(false);
  const [photoJournalFieldId, setPhotoJournalFieldId] = useState<string | null>(null);
  const [soilFormOpen, setSoilFormOpen] = useState(false);
  const [soilDefaultFieldId, setSoilDefaultFieldId] = useState<string | null>(null);
  const [editingSoilAnalysis, setEditingSoilAnalysis] =
    useState<SoilAnalysis | null>(null);
  const [financeModalOpen, setFinanceModalOpen] = useState(false);
  const [financeDefaultType, setFinanceDefaultType] =
    useState<FinancialRecordType>('expense');
  const [financeDefaultFieldId, setFinanceDefaultFieldId] = useState<string | null>(
    null,
  );
  const [authModalOpen, setAuthModalOpen] = useState(false);
  const [authIsFirstLaunch, setAuthIsFirstLaunch] = useState(false);
  const [firebaseUser, setFirebaseUser] = useState<User | null>(null);
  const [syncState, setSyncState] = useState<SyncState>('idle');
  const [lastSyncedAt, setLastSyncedAt] = useState<string | null>(null);
  const [syncError, setSyncError] = useState<string | null>(null);
  const [appErrorToast, setAppErrorToast] = useState<string | null>(null);

  const reportMutationError = useCallback((err: unknown, fallback: string) => {
    setAppErrorToast(formatStorageErrorTR(err, fallback));
  }, []);

  const firebaseUserRef = useRef<User | null>(null);
  firebaseUserRef.current = firebaseUser;
  const syncInFlightRef = useRef(false);
  const syncQueuedRef = useRef(false);
  const syncPromiseRef = useRef<Promise<void> | null>(null);
  const syncEpochRef = useRef(0);
  const startupMigrationPromiseRef = useRef<Promise<void> | null>(null);
  const autoSyncTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const firebaseConfigured = isFirebaseConfigured();

  // Android donanım/kaydırma Geri tuşunu yakala: önce açık modalları kapat, sonra Harita sekmesine dön
  useEffect(() => {
    return registerNativeBackButtonHandler(() => {
      if (photoJournalOpen) {
        setPhotoJournalOpen(false);
        setPhotoJournalFieldId(null);
        return true;
      }
      if (authModalOpen && !authIsFirstLaunch) {
        setAuthModalOpen(false);
        return true;
      }
      if (financeModalOpen) {
        setFinanceModalOpen(false);
        return true;
      }
      if (soilFormOpen) {
        setSoilFormOpen(false);
        setEditingSoilAnalysis(null);
        return true;
      }
      if (activityModalOpen) {
        setActivityModalOpen(false);
        setEditingActivity(null);
        return true;
      }
      if (seasonModalOpen) {
        setSeasonModalOpen(false);
        setSeasonModalField(null);
        return true;
      }
      if (importModalOpen) {
        setImportModalOpen(false);
        setManualDrawDraft(undefined);
        return true;
      }
      if (activeTab !== 'map') {
        setActiveTab('map');
        return true;
      }
      return false;
    });
  }, [
    activeTab,
    activityModalOpen,
    authIsFirstLaunch,
    authModalOpen,
    financeModalOpen,
    importModalOpen,
    photoJournalOpen,
    seasonModalOpen,
    soilFormOpen,
  ]);

  // İlk açılışta eski localStorage kayıtlarını aktar, gömülü fotoğrafları ayır, bütünlüğü onar ve kalıcı depolama iste
  useEffect(() => {
    const runStartup = async () => {
      await migrateLegacyLocalStorageFields();
      await migrateInlineActivityPhotos();
      await reconcileFieldSeasonsIntegrity();
      await requestPersistentStorage();
    };
    startupMigrationPromiseRef.current = runStartup();
  }, []);

  // İlk çizim sonrası ağır Toprak Analizi & Agronomi modülünü arka planda sessizce ön-yükle (sekme geçişi 0 ms olsun)
  useEffect(() => {
    const timer = window.setTimeout(() => {
      void loadSoilAnalysisView();
    }, 500);
    return () => window.clearTimeout(timer);
  }, []);

  const handleSelectTab = useCallback((tab: TabId) => {
    startTransition(() => {
      setActiveTab(tab);
    });
  }, []);

  const clearAutoSyncTimer = useCallback(() => {
    if (autoSyncTimerRef.current !== null) {
      clearTimeout(autoSyncTimerRef.current);
      autoSyncTimerRef.current = null;
    }
  }, []);

  const lastSyncAttemptMsRef = useRef<number>(0);

  const waitForInFlightSync = useCallback(async () => {
    if (syncPromiseRef.current) {
      try {
        await syncPromiseRef.current;
      } catch {
        // Çıkış veya silme öncesinde tamamlanan senkronizasyon hatası akışı kesmemeli
      }
    }
  }, []);

  const syncQueuedForceFullRef = useRef(false);

  const runCloudSync = useCallback(
    async (uid?: string, syncOpts?: { forceFullSync?: boolean }) => {
      const services = getFirebaseServices();
      const targetUserId = uid ?? firebaseUserRef.current?.uid;
      if (!services || !targetUserId) return;
      if (typeof navigator !== 'undefined' && !navigator.onLine) {
        setSyncState('offline');
        return;
      }

      if (syncInFlightRef.current) {
        syncQueuedRef.current = true;
        if (syncOpts?.forceFullSync) {
          syncQueuedForceFullRef.current = true;
        }
        return;
      }

      const runEpoch = syncEpochRef.current;
      syncInFlightRef.current = true;
      lastSyncAttemptMsRef.current = Date.now();
      setSyncState('syncing');
      setSyncError(null);

      const exec = (async () => {
        try {
          if (startupMigrationPromiseRef.current) {
            await startupMigrationPromiseRef.current;
          }
          if (syncEpochRef.current !== runEpoch) return;

          const result = await syncWithFirebase(
            targetUserId,
            services.firestore,
            undefined,
            syncOpts?.forceFullSync ? { forceFullSync: true } : undefined,
          );
          if (syncEpochRef.current !== runEpoch) return;

          if (result.downloadedCount > 0 || (result.deletedCount ?? 0) > 0) {
            await reconcileFieldSeasonsIntegrity();
          }
          if (syncEpochRef.current !== runEpoch) return;

          setSyncState('synced');
          setLastSyncedAt(result.syncedAt);
        } catch (err) {
          if (syncEpochRef.current !== runEpoch) return;
          setSyncState('error');
          setSyncError(
            err instanceof Error ? err.message : 'Bulut senkronizasyonu başarısız oldu.',
          );
        } finally {
          syncInFlightRef.current = false;
          syncPromiseRef.current = null;
          if (syncQueuedRef.current && syncEpochRef.current === runEpoch) {
            const nextForceFull = syncQueuedForceFullRef.current;
            syncQueuedRef.current = false;
            syncQueuedForceFullRef.current = false;
            void runCloudSync(undefined, nextForceFull ? { forceFullSync: true } : undefined);
          }
        }
      })();

      syncPromiseRef.current = exec;
      await exec;
    },
    [],
  );

  const scheduleAutoSync = useCallback(() => {
    if (!firebaseUserRef.current?.uid) return;
    if (typeof navigator !== 'undefined' && !navigator.onLine) {
      setSyncState('offline');
      return;
    }
    clearAutoSyncTimer();
    autoSyncTimerRef.current = setTimeout(() => {
      autoSyncTimerRef.current = null;
      void runCloudSync();
    }, AUTO_SYNC_DEBOUNCE_MS);
  }, [clearAutoSyncTimer, runCloudSync]);

  // Firebase Auth oturum dinleyicisi & kota dostu artımlı (delta) eşitleme tetikleyicileri
  useEffect(() => {
    const services = getFirebaseServices();
    if (!services) return;

    let authInitialized = false;
    const unsubscribe = onAuthStateChanged(services.auth, (user) => {
      const isInitialCallback = !authInitialized;
      authInitialized = true;

      if (user) {
        markFirstLaunchAuthSeen();
        setFirebaseUser(user);
        firebaseUserRef.current = user;
        void runCloudSync(user.uid);
      } else {
        clearAutoSyncTimer();
        setFirebaseUser(null);
        firebaseUserRef.current = null;
        setSyncState('idle');
        setLastSyncedAt(null);

        if (
          isInitialCallback &&
          (!hasSeenFirstLaunchAuth() || !hasAcceptedKvkkConsent())
        ) {
          setAuthIsFirstLaunch(true);
          setAuthModalOpen(true);
        }
      }
    });

    const triggerPullSyncIfStale = () => {
      if (!firebaseUserRef.current?.uid) return;
      if (Date.now() - lastSyncAttemptMsRef.current < PULL_SYNC_STALE_COOLDOWN_MS) {
        return;
      }
      void runCloudSync();
    };

    const flushPendingSync = () => {
      if (!firebaseUserRef.current?.uid) return;
      if (autoSyncTimerRef.current !== null) {
        clearAutoSyncTimer();
        void runCloudSync();
      }
    };

    const handleOnline = () => {
      void runCloudSync();
    };

    const handleVisibilityChange = () => {
      if (typeof document === 'undefined') return;
      if (document.visibilityState === 'visible') {
        triggerPullSyncIfStale();
      } else if (document.visibilityState === 'hidden') {
        flushPendingSync();
      }
    };

    const handleFocus = () => {
      triggerPullSyncIfStale();
    };

    const handlePageHide = () => {
      flushPendingSync();
    };

    window.addEventListener('online', handleOnline);
    window.addEventListener('focus', handleFocus);
    window.addEventListener('pagehide', handlePageHide);
    document.addEventListener('visibilitychange', handleVisibilityChange);

    return () => {
      clearAutoSyncTimer();
      unsubscribe();
      window.removeEventListener('online', handleOnline);
      window.removeEventListener('focus', handleFocus);
      window.removeEventListener('pagehide', handlePageHide);
      document.removeEventListener('visibilitychange', handleVisibilityChange);
    };
  }, [clearAutoSyncTimer, runCloudSync]);

  const fields =
    useLiveQuery(() => db.fields.orderBy('createdAt').reverse().toArray(), []) ?? [];
  const seasons =
    useLiveQuery(
      () => db.crop_seasons.orderBy('plantingDate').reverse().toArray(),
      [],
    ) ?? [];
  const activities =
    useLiveQuery(
      () => db.field_activities.orderBy('date').reverse().toArray(),
      [],
    ) ?? [];
  const soilAnalyses =
    useLiveQuery(
      () => db.soil_analyses.orderBy('analysisDate').reverse().toArray(),
      [],
    ) ?? [];
  const financialRecords =
    useLiveQuery(
      () => db.financial_records.orderBy('date').reverse().toArray(),
      [],
    ) ?? [];
  const subsidyRecords =
    useLiveQuery(
      () => db.subsidy_records.orderBy('updatedAt').reverse().toArray(),
      [],
    ) ?? [];
  const machines =
    useLiveQuery(() => db.machines.orderBy('name').toArray(), []) ?? [];
  const machineLogs =
    useLiveQuery(() => db.machine_logs.orderBy('date').reverse().toArray(), []) ?? [];

  const handleOpenImport = useCallback(() => {
    setManualDrawDraft(undefined);
    setImportModalOpen(true);
  }, []);

  const handleSaveFields = useCallback(
    async (newFields: Field[]) => {
      if (newFields.length === 0) return;
      try {
        setActiveTab('map');
        setSelectedFieldId(newFields[0].id);
        await addFields(newFields);
        setFocusNonce((n) => n + 1);
        scheduleAutoSync();
      } catch (err) {
        reportMutationError(err, 'Tarla kayıtları cihaza kaydedilemedi.');
      }
    },
    [reportMutationError, scheduleAutoSync],
  );

  const handleUpdateField = useCallback(
    async (updated: Field) => {
      try {
        await updateFieldRecord(updated);
        scheduleAutoSync();
      } catch (err) {
        reportMutationError(err, 'Tarla bilgileri güncellenemedi.');
      }
    },
    [reportMutationError, scheduleAutoSync],
  );

  const handleDeleteField = useCallback(
    async (fieldId: string) => {
      try {
        await deleteFieldCascade(fieldId);
        setSelectedFieldId((prev) => (prev === fieldId ? null : prev));
        scheduleAutoSync();
      } catch (err) {
        reportMutationError(err, 'Tarla kaydı silinemedi.');
      }
    },
    [reportMutationError, scheduleAutoSync],
  );

  const handleSplitField = useCallback(
    async (
      originalField: Field,
      partA: PolygonGeometry,
      partB: PolygonGeometry,
    ) => {
      try {
        const splitResult = await splitFieldRecord(originalField.id, partA, partB);
        if (!splitResult) return;
        const [fieldA] = splitResult;
        setSelectedFieldId(fieldA.id);
        setFocusNonce((n) => n + 1);
        scheduleAutoSync();
      } catch (err) {
        reportMutationError(err, 'Tarla 2 parçaya bölünemedi.');
      }
    },
    [reportMutationError, scheduleAutoSync],
  );

  const handleMergeFields = useCallback(
    async (fieldA: Field, fieldB: Field) => {
      try {
        const merged = await mergeSplitFieldsRecord(fieldA.id, fieldB.id);
        if (!merged) return;
        setSelectedFieldId(merged.id);
        setFocusNonce((n) => n + 1);
        scheduleAutoSync();
      } catch (err) {
        reportMutationError(err, 'Bölünmüş tarlalar birleştirilemedi.');
      }
    },
    [reportMutationError, scheduleAutoSync],
  );

  const handleFinishManualDraw = useCallback((parcel: ParsedParcel) => {
    setManualDrawDraft([parcel]);
    setImportModalOpen(true);
  }, []);

  const handleViewOnMap = useCallback((field: Field) => {
    setActiveTab('map');
    setSelectedFieldId(field.id);
    setFocusNonce((n) => n + 1);
  }, []);

  const handleShowSatelliteOnMap = useCallback(
    (req: Omit<SatelliteMapRequest, 'nonce'>) => {
      // Mobilde tarla detay kartı alt uydu çubuğunu kapatmasın; yalnızca masaüstünde seçili kalsın
      const isMobile =
        typeof window !== 'undefined' && window.innerWidth < 640;
      setSelectedFieldId(isMobile ? null : req.field.id);
      setSatelliteMapRequest((prev) => ({
        ...req,
        nonce: (prev?.nonce ?? 0) + 1,
      }));
      setActiveTab('map');
    },
    [],
  );

  const handleOpenSatelliteTabForField = useCallback((field: Field) => {
    setSatelliteInitialFieldId(field.id);
    setActiveTab('satellite');
  }, []);

  const handleStartDrawFromList = useCallback(() => {
    setActiveTab('map');
    setStartDrawSignal((s) => s + 1);
  }, []);

  const handleOpenSeasonModal = useCallback((field: Field) => {
    setSeasonModalField(field);
    setSeasonModalOpen(true);
  }, []);

  const handleOpenNewPlantingFromTimeline = useCallback(() => {
    setSeasonModalField(null);
    setSeasonModalOpen(true);
  }, []);

  const handleCreateSeason = useCallback(
    async (input: StartCropSeasonInput) => {
      await startNewCropSeason(input);
      scheduleAutoSync();
    },
    [scheduleAutoSync],
  );

  const handleDeleteSeason = useCallback(
    async (seasonId: string) => {
      try {
        await deleteCropSeason(seasonId);
        scheduleAutoSync();
      } catch (err) {
        reportMutationError(err, 'Ekim dönemi silinemedi.');
      }
    },
    [reportMutationError, scheduleAutoSync],
  );

  const handleOpenActivityModal = useCallback(
    (kind: FormActivityKind = 'fertilizer', fieldId?: string, note = '') => {
      setEditingActivity(null);
      setActivityDefaultKind(kind);
      setActivityDefaultFieldId(fieldId ?? null);
      setActivityDefaultNote(note);
      setActivityDefaultFertPrefill(null);
      setActivityModalOpen(true);
    },
    [],
  );

  const handleRecordFertilizerFromAdvisor = useCallback(
    (prefill: FertilizerStepPrefill) => {
      setEditingActivity(null);
      setActivityDefaultKind('fertilizer');
      setActivityDefaultFieldId(prefill.fieldId);
      setActivityDefaultNote(prefill.note);
      setActivityDefaultFertPrefill({
        fertilizerType: prefill.fertilizerType,
        applicationStage: prefill.applicationStage,
        amountPerDekar: prefill.amountPerDekar,
      });
      setActivityModalOpen(true);
    },
    [],
  );

  const handleEditActivity = useCallback((activity: FieldActivity) => {
    setActivityDefaultFertPrefill(null);
    setEditingActivity(activity);
    setActivityModalOpen(true);
  }, []);

  const handleQuickActionForField = useCallback((field: Field) => {
    setEditingActivity(null);
    setActivityDefaultKind('fertilizer');
    setActivityDefaultFieldId(field.id);
    setActivityDefaultNote('');
    setActivityDefaultFertPrefill(null);
    setActivityModalOpen(true);
  }, []);

  const handleOpenPhotoGallery = useCallback((fieldId?: string) => {
    setPhotoJournalFieldId(fieldId ?? null);
    setPhotoJournalOpen(true);
  }, []);

  const handleOpenPhotosForField = useCallback((field: Field) => {
    setPhotoJournalFieldId(field.id);
    setPhotoJournalOpen(true);
  }, []);

  const handleRecordPesticideWithWeather = useCallback(
    (fieldId: string, weatherNote: string) => {
      handleOpenActivityModal('pesticide', fieldId, weatherNote);
    },
    [handleOpenActivityModal],
  );

  const handleSaveActivity = useCallback(
    async (input: RecordActivityInput) => {
      await recordFieldActivities(input);
      scheduleAutoSync();
    },
    [scheduleAutoSync],
  );

  const handleSaveHarvest = useCallback(
    async (input: RecordHarvestInput) => {
      await recordHarvestActivity(input);
      scheduleAutoSync();
    },
    [scheduleAutoSync],
  );

  const handleUpdateActivity = useCallback(
    async (input: UpdateActivityInput) => {
      await updateFieldActivity(input);
      scheduleAutoSync();
    },
    [scheduleAutoSync],
  );

  const handleDeleteActivity = useCallback(
    async (activityId: string) => {
      try {
        await deleteFieldActivity(activityId);
        scheduleAutoSync();
      } catch (err) {
        reportMutationError(err, 'İşlem kaydı silinemedi.');
      }
    },
    [reportMutationError, scheduleAutoSync],
  );

  const handleOpenSoilForm = useCallback((fieldId?: string) => {
    setEditingSoilAnalysis(null);
    setSoilDefaultFieldId(fieldId ?? null);
    setSoilFormOpen(true);
  }, []);

  const handleEditSoilAnalysis = useCallback((analysis: SoilAnalysis) => {
    setEditingSoilAnalysis(analysis);
    setSoilDefaultFieldId(analysis.fieldId);
    setSoilFormOpen(true);
  }, []);

  const handleSaveSoilAnalysis = useCallback(
    async (input: SaveSoilAnalysisInput) => {
      await saveSoilAnalysis(input);
      scheduleAutoSync();
    },
    [scheduleAutoSync],
  );

  const handleDeleteSoilAnalysis = useCallback(
    async (id: string) => {
      try {
        await deleteSoilAnalysis(id);
        scheduleAutoSync();
      } catch (err) {
        reportMutationError(err, 'Toprak analizi silinemedi.');
      }
    },
    [reportMutationError, scheduleAutoSync],
  );

  const handleSimulateCropFromAdvisor = useCallback(
    (fieldId: string, cropId: string, irrigationMode: IrrigationMode) => {
      setSimulatorPreset({ fieldId, cropId, irrigationMode });
      setFieldsSubTab('simulator');
      setActiveTab('fields');
    },
    [],
  );

  const handleOpenFinanceModal = useCallback(
    (type: FinancialRecordType = 'expense', fieldId?: string) => {
      setFinanceDefaultType(type);
      setFinanceDefaultFieldId(fieldId ?? null);
      setFinanceModalOpen(true);
    },
    [],
  );

  const handleSaveFinance = useCallback(
    async (input: SaveFinancialRecordInput) => {
      await recordFinancialEntries(input);
      scheduleAutoSync();
    },
    [scheduleAutoSync],
  );

  const handleDeleteFinance = useCallback(
    async (id: string) => {
      try {
        await deleteFinancialRecord(id);
        scheduleAutoSync();
      } catch (err) {
        reportMutationError(err, 'Finans kaydı silinemedi.');
      }
    },
    [reportMutationError, scheduleAutoSync],
  );

  const handleUpdateFinanceSeason = useCallback(
    async (recordId: string, seasonId?: string) => {
      try {
        await updateFinancialRecordSeason(recordId, seasonId);
        scheduleAutoSync();
      } catch (err) {
        reportMutationError(err, 'Finans sezon eşleştirmesi güncellenemedi.');
      }
    },
    [reportMutationError, scheduleAutoSync],
  );

  const handleSaveSubsidy = useCallback(
    async (input: SaveSubsidyRecordInput) => {
      await saveSubsidyRecord(input);
      scheduleAutoSync();
    },
    [scheduleAutoSync],
  );

  const handleCreateBulkSubsidies = useCallback(
    async (input: BulkSubsidyInput) => {
      await createBulkSubsidyRecords(input);
      scheduleAutoSync();
    },
    [scheduleAutoSync],
  );

  const handleUpdateSubsidyStatus = useCallback(
    async (id: string, status: SubsidyStatus) => {
      try {
        await updateSubsidyStatus(id, status);
        scheduleAutoSync();
      } catch (err) {
        reportMutationError(err, 'Destek durumu güncellenemedi.');
      }
    },
    [reportMutationError, scheduleAutoSync],
  );

  const handleTransferSubsidyToFinance = useCallback(
    async (subsidyId: string) => {
      try {
        await transferSubsidyToFinance(subsidyId);
        scheduleAutoSync();
      } catch (err) {
        reportMutationError(err, 'Destek gelirlere aktarılamadı.');
      }
    },
    [reportMutationError, scheduleAutoSync],
  );

  const handleDeleteSubsidy = useCallback(
    async (id: string) => {
      try {
        await deleteSubsidyRecord(id);
        scheduleAutoSync();
      } catch (err) {
        reportMutationError(err, 'Destek kaydı silinemedi.');
      }
    },
    [reportMutationError, scheduleAutoSync],
  );

  const handleSaveMachine = useCallback(
    async (input: SaveMachineInput) => {
      await saveMachine(input);
      scheduleAutoSync();
    },
    [scheduleAutoSync],
  );

  const handleDeleteMachine = useCallback(
    async (machineId: string) => {
      try {
        await deleteMachine(machineId);
        scheduleAutoSync();
      } catch (err) {
        reportMutationError(err, 'Makine silinemedi.');
      }
    },
    [reportMutationError, scheduleAutoSync],
  );

  const handleSaveMachineLog = useCallback(
    async (input: SaveMachineLogInput) => {
      await saveMachineLog(input);
      scheduleAutoSync();
    },
    [scheduleAutoSync],
  );

  const handleDeleteMachineLog = useCallback(
    async (logId: string) => {
      try {
        await deleteMachineLog(logId);
        scheduleAutoSync();
      } catch (err) {
        reportMutationError(err, 'Makine kaydı silinemedi.');
      }
    },
    [reportMutationError, scheduleAutoSync],
  );

  const handleSignOut = useCallback(async () => {
    const services = getFirebaseServices();
    if (!services) return;
    // P0-1 & P0-5: Çıkış yaparken devam eden senkronizasyonu bekle, ardından başka hesapla veri karışmaması için yerel önbelleği otomatik temizle
    syncEpochRef.current += 1;
    syncQueuedRef.current = false;
    syncQueuedForceFullRef.current = false;
    clearAutoSyncTimer();
    await waitForInFlightSync();
    await signOut(services.auth);
    await clearAllLocalData();
    setSelectedFieldId(null);
    setFirebaseUser(null);
    firebaseUserRef.current = null;
    setSyncState('idle');
    setLastSyncedAt(null);
    setSyncError(null);
  }, [clearAutoSyncTimer, waitForInFlightSync]);

  const handleClearLocalCache = useCallback(async () => {
    // Buluttaki hesap verilerine dokunmadan yalnızca bu cihazdaki yerel veritabanı ve önbelleği temizle
    syncEpochRef.current += 1;
    syncQueuedRef.current = false;
    syncQueuedForceFullRef.current = false;
    clearAutoSyncTimer();
    await waitForInFlightSync();
    await clearAllLocalData();
    clearGeocodeCache();
    setSelectedFieldId(null);
    lastSyncAttemptMsRef.current = Date.now();
    setSyncState('idle');
    setLastSyncedAt(null);
    setSyncError(null);
  }, [clearAutoSyncTimer, waitForInFlightSync]);

  const handleDeleteAccountData = useCallback(async () => {
    const services = getFirebaseServices();
    if (!services || !firebaseUser) return;
    syncEpochRef.current += 1;
    syncQueuedRef.current = false;
    syncQueuedForceFullRef.current = false;
    clearAutoSyncTimer();
    await waitForInFlightSync();
    await deleteCloudAccountData(firebaseUser.uid, services.firestore);
    setSelectedFieldId(null);
    setLastSyncedAt(new Date().toISOString());
  }, [clearAutoSyncTimer, firebaseUser, waitForInFlightSync]);

  const handleDeleteAccount = useCallback(async () => {
    const services = getFirebaseServices();
    if (!services || !firebaseUser) return;
    syncEpochRef.current += 1;
    syncQueuedRef.current = false;
    syncQueuedForceFullRef.current = false;
    clearAutoSyncTimer();
    await waitForInFlightSync();
    await deleteCloudAccount(firebaseUser, services.firestore);
    setSelectedFieldId(null);
    setFirebaseUser(null);
    firebaseUserRef.current = null;
    setSyncState('idle');
    setLastSyncedAt(null);
    setSyncError(null);
  }, [clearAutoSyncTimer, firebaseUser, waitForInFlightSync]);

  const activeSeasonForModal = seasonModalField
    ? seasons.find(
        (s) => s.fieldId === seasonModalField.id && s.status === 'active',
      ) ?? null
    : null;

  return (
    <>
      <AppShell
        activeTab={activeTab}
        onSelectTab={handleSelectTab}
        syncState={syncState}
        userEmail={firebaseUser?.email ?? null}
      >
        {/* Harita WebGL bağlamını ve kamera konumunu korumak için canlı tutulur; diğer sekmelerde gizlenir */}
        <div
          className={activeTab === 'map' ? 'h-full w-full' : 'hidden'}
          aria-hidden={activeTab !== 'map'}
        >
          <AppErrorBoundary resetKey="map-canvas" scopeLabel="Harita">
            <FarmMap
              fields={fields}
              seasons={seasons}
              activities={activities}
              selectedFieldId={selectedFieldId}
              focusNonce={focusNonce}
              startDrawSignal={startDrawSignal}
              satelliteMapRequest={satelliteMapRequest}
              isVisible={activeTab === 'map'}
              onSelectField={setSelectedFieldId}
              onUpdateField={(u) => void handleUpdateField(u)}
              onDeleteField={(id) => void handleDeleteField(id)}
              onSplitField={(orig, a, b) => void handleSplitField(orig, a, b)}
              onMergeFields={(a, b) => void handleMergeFields(a, b)}
              onFinishManualDraw={handleFinishManualDraw}
              onStartNewSeason={handleOpenSeasonModal}
              onDeleteSeason={(seasonId) => void handleDeleteSeason(seasonId)}
              onOpenImport={handleOpenImport}
              onQuickActionForField={handleQuickActionForField}
              onOpenPhotosForField={handleOpenPhotosForField}
              onOpenSatelliteForField={handleOpenSatelliteTabForField}
            />
          </AppErrorBoundary>
        </div>

        {activeTab !== 'map' && (
          <AppErrorBoundary
            resetKey={activeTab}
            scopeLabel="Bu sekme"
            onReturnHome={() => setActiveTab('map')}
          >
            {activeTab === 'fields' ? (
          <FieldsTabContainer
            activeSubTab={fieldsSubTab}
            onChangeSubTab={setFieldsSubTab}
            fields={fields}
            seasons={seasons}
            activities={activities}
            soilAnalyses={soilAnalyses}
            financialRecords={financialRecords}
            subsidies={subsidyRecords}
            simulatorPreset={simulatorPreset}
            onOpenImport={handleOpenImport}
            onStartDrawOnMap={handleStartDrawFromList}
            onViewOnMap={handleViewOnMap}
            onAddActivity={handleQuickActionForField}
            onStartNewSeason={handleOpenSeasonModal}
            onMergeFields={(a, b) => void handleMergeFields(a, b)}
            onDeleteField={(id) => void handleDeleteField(id)}
          />
        ) : activeTab === 'activities' ? (
          <ActivityTimeline
            fields={fields}
            seasons={seasons}
            activities={activities}
            soilAnalyses={soilAnalyses}
            onOpenNewActivity={handleOpenActivityModal}
            onOpenNewPlanting={handleOpenNewPlantingFromTimeline}
            onOpenPhotoGallery={handleOpenPhotoGallery}
            onEditActivity={handleEditActivity}
            onDeleteActivity={(id) => void handleDeleteActivity(id)}
            onDeleteSoilAnalysis={(id) => void handleDeleteSoilAnalysis(id)}
          />
        ) : activeTab === 'soil' ? (
          <Suspense fallback={<SoilTabLoadingFallback />}>
            <SoilAnalysisView
              fields={fields}
              analyses={soilAnalyses}
              seasons={seasons}
              activities={activities}
              onOpenAddForm={handleOpenSoilForm}
              onEditAnalysis={handleEditSoilAnalysis}
              onDeleteAnalysis={(id) => void handleDeleteSoilAnalysis(id)}
              onRecordFertilizerStep={handleRecordFertilizerFromAdvisor}
              onSimulateCropProfit={handleSimulateCropFromAdvisor}
            />
          </Suspense>
        ) : activeTab === 'satellite' ? (
          <Suspense fallback={<SoilTabLoadingFallback />}>
            <SatelliteHealthDashboard
              fields={fields}
              seasons={seasons}
              activities={activities}
              initialFieldId={satelliteInitialFieldId}
              onShowOnMap={handleShowSatelliteOnMap}
              onOpenImport={handleOpenImport}
            />
          </Suspense>
        ) : activeTab === 'weather' ? (
          <FieldWeatherCard
            fields={fields}
            seasons={seasons}
            onRecordPesticideWithWeather={handleRecordPesticideWithWeather}
          />
        ) : activeTab === 'finance' ? (
          <FinanceTabContainer
            fields={fields}
            seasons={seasons}
            records={financialRecords}
            subsidies={subsidyRecords}
            onOpenNewRecord={handleOpenFinanceModal}
            onDeleteRecord={(id) => void handleDeleteFinance(id)}
            onUpdateRecordSeason={(id, seasonId) =>
              void handleUpdateFinanceSeason(id, seasonId)
            }
            onSaveSubsidy={handleSaveSubsidy}
            onCreateBulkSubsidies={handleCreateBulkSubsidies}
            onUpdateSubsidyStatus={handleUpdateSubsidyStatus}
            onTransferSubsidyToFinance={handleTransferSubsidyToFinance}
            onDeleteSubsidy={handleDeleteSubsidy}
          />
        ) : activeTab === 'machinery' ? (
          <Suspense fallback={<SoilTabLoadingFallback />}>
            <MachineryDashboard
              machines={machines}
              logs={machineLogs}
              fields={fields}
              onSaveMachine={handleSaveMachine}
              onDeleteMachine={handleDeleteMachine}
              onSaveLog={handleSaveMachineLog}
              onDeleteLog={handleDeleteMachineLog}
            />
          </Suspense>
        ) : activeTab === 'reports' ? (
          <ReportsDashboard
            fields={fields}
            seasons={seasons}
            activities={activities}
            soilAnalyses={soilAnalyses}
            financialRecords={financialRecords}
          />
        ) : (
          <BackupManager
            counts={{
              fields: fields.length,
              seasons: seasons.length,
              activities: activities.length,
              soilAnalyses: soilAnalyses.length,
              financialRecords: financialRecords.length,
              subsidies: subsidyRecords.length,
              machines: machines.length,
            }}
            firebaseConfigured={firebaseConfigured}
            userEmail={firebaseUser?.email ?? null}
            syncState={syncState}
            lastSyncedAt={lastSyncedAt}
            syncError={syncError}
            onOpenAuth={() => {
              setAuthIsFirstLaunch(false);
              setAuthModalOpen(true);
            }}
            onSyncNow={() => void runCloudSync(undefined, { forceFullSync: true })}
            onDataRestored={scheduleAutoSync}
            onSignOut={handleSignOut}
            onClearLocalCache={handleClearLocalCache}
            onDeleteAccountData={handleDeleteAccountData}
            onDeleteAccount={handleDeleteAccount}
          />
            )}
          </AppErrorBoundary>
        )}
      </AppShell>

      {/* Küresel Depolama / İşlem Hata Bildirimi (P2-7) */}
      {appErrorToast && (
        <div
          role="alert"
          data-testid="app-error-toast"
          className="fixed bottom-4 left-1/2 z-[60] flex w-[min(92vw,32rem)] -translate-x-1/2 items-start justify-between gap-3 rounded-2xl border border-red-300 bg-red-50 px-4 py-3 text-xs font-medium text-red-900 shadow-2xl"
        >
          <span className="leading-relaxed">{appErrorToast}</span>
          <button
            type="button"
            onClick={() => setAppErrorToast(null)}
            className="shrink-0 rounded-lg border border-red-200 bg-white px-2.5 py-1 text-[11px] font-bold text-red-800 hover:bg-red-100"
          >
            Kapat
          </button>
        </div>
      )}

      <AppErrorBoundary>
      <GeoJsonImportModal
        open={importModalOpen}
        onClose={() => {
          setImportModalOpen(false);
          setManualDrawDraft(undefined);
        }}
        onSaveFields={(newFields) => void handleSaveFields(newFields)}
        initialParcels={manualDrawDraft}
        title={
          manualDrawDraft
            ? 'Çizilen Tarlayı Özelleştir ve Kaydet'
            : 'TKGM GeoJSON / KML / SHAPE Tarla Yükle'
        }
      />

      {seasonModalOpen && (
        <Suspense fallback={null}>
          <CropSeasonModal
            open={seasonModalOpen}
            field={seasonModalField}
            fields={fields}
            seasons={seasons}
            activeSeason={activeSeasonForModal}
            onClose={() => {
              setSeasonModalOpen(false);
              setSeasonModalField(null);
            }}
            onSubmit={handleCreateSeason}
          />
        </Suspense>
      )}

      {activityModalOpen && (
        <Suspense fallback={null}>
          <ActivityFormModal
            open={activityModalOpen}
            fields={fields}
            defaultFieldId={activityDefaultFieldId}
            defaultType={activityDefaultKind}
            defaultNote={activityDefaultNote}
            defaultFertilizerPrefill={activityDefaultFertPrefill}
            editingActivity={editingActivity}
            onClose={() => {
              setActivityModalOpen(false);
              setEditingActivity(null);
              setActivityDefaultFertPrefill(null);
            }}
            onSaveActivity={handleSaveActivity}
            onSaveHarvest={handleSaveHarvest}
            onUpdateActivity={handleUpdateActivity}
          />
        </Suspense>
      )}

      {soilFormOpen && (
        <Suspense fallback={null}>
          <SoilAnalysisForm
            open={soilFormOpen}
            fields={fields}
            defaultFieldId={soilDefaultFieldId}
            initialAnalysis={editingSoilAnalysis}
            onClose={() => {
              setSoilFormOpen(false);
              setEditingSoilAnalysis(null);
            }}
            onSave={handleSaveSoilAnalysis}
          />
        </Suspense>
      )}

      {financeModalOpen && (
        <Suspense fallback={null}>
          <FinanceFormModal
            open={financeModalOpen}
            fields={fields}
            seasons={seasons}
            defaultType={financeDefaultType}
            defaultFieldId={financeDefaultFieldId}
            onClose={() => setFinanceModalOpen(false)}
            onSave={handleSaveFinance}
          />
        </Suspense>
      )}

      {authModalOpen && (
        <Suspense fallback={null}>
          <AuthModal
            open={authModalOpen}
            isFirstLaunch={authIsFirstLaunch}
            onClose={() => {
              markFirstLaunchAuthSeen();
              setAuthModalOpen(false);
              setAuthIsFirstLaunch(false);
            }}
            onAuthenticated={() => {
              markFirstLaunchAuthSeen();
              setAuthIsFirstLaunch(false);
              void runCloudSync();
            }}
          />
        </Suspense>
      )}

      {photoJournalOpen && (
        <Suspense fallback={null}>
          <PhotoCompareModal
            open={photoJournalOpen}
            fields={fields}
            seasons={seasons}
            activities={activities}
            initialFieldId={photoJournalFieldId}
            onClose={() => {
              setPhotoJournalOpen(false);
              setPhotoJournalFieldId(null);
            }}
            onAddPhotoObservation={(fieldId) =>
              handleOpenActivityModal('observation', fieldId)
            }
          />
        </Suspense>
      )}
      </AppErrorBoundary>

      <PwaUpdatePrompt />
      <NativeUpdatePrompt />
    </>
  );
}

export default App;
