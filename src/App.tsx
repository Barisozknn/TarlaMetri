import { Suspense, lazy, useCallback, useEffect, useRef, useState } from 'react';
import { onAuthStateChanged, signOut, type User } from 'firebase/auth';
import { useLiveQuery } from 'dexie-react-hooks';
import type {
  FertilizerFormPrefill,
  FormActivityKind,
} from './components/activities/ActivityFormModal';
import { AppShell } from './components/layout/AppShell';
import { PwaUpdatePrompt } from './components/layout/PwaUpdatePrompt';
import { GeoJsonImportModal } from './components/fields/GeoJsonImportModal';
import { FarmMap } from './components/map/FarmMap';
import type { FertilizerStepPrefill } from './components/soil/SoilAgronomyAdvisorPanel';

const ActivityFormModal = lazy(() =>
  import('./components/activities/ActivityFormModal').then((m) => ({
    default: m.ActivityFormModal,
  })),
);
const ActivityTimeline = lazy(() =>
  import('./components/activities/ActivityTimeline').then((m) => ({
    default: m.ActivityTimeline,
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
const FinanceDashboard = lazy(() =>
  import('./components/finance/FinanceDashboard').then((m) => ({
    default: m.FinanceDashboard,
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
const FieldList = lazy(() =>
  import('./components/fields/FieldList').then((m) => ({
    default: m.FieldList,
  })),
);
const BackupManager = lazy(() =>
  import('./components/reports/BackupManager').then((m) => ({
    default: m.BackupManager,
  })),
);
const ReportsDashboard = lazy(() =>
  import('./components/reports/ReportsDashboard').then((m) => ({
    default: m.ReportsDashboard,
  })),
);
const SoilAnalysisForm = lazy(() =>
  import('./components/soil/SoilAnalysisForm').then((m) => ({
    default: m.SoilAnalysisForm,
  })),
);
const SoilAnalysisView = lazy(() =>
  import('./components/soil/SoilAnalysisView').then((m) => ({
    default: m.SoilAnalysisView,
  })),
);
const FieldWeatherCard = lazy(() =>
  import('./components/weather/FieldWeatherCard').then((m) => ({
    default: m.FieldWeatherCard,
  })),
);

function TabLoadingFallback() {
  return (
    <div
      role="status"
      aria-live="polite"
      className="flex min-h-[240px] items-center justify-center p-8 text-xs font-semibold text-stone-500"
    >
      Modül yükleniyor...
    </div>
  );
}
import {
  addFields,
  db,
  deleteCropSeason,
  deleteFieldActivity,
  deleteFieldCascade,
  deleteFinancialRecord,
  deleteSoilAnalysis,
  mergeSplitFieldsRecord,
  migrateInlineActivityPhotos,
  migrateLegacyLocalStorageFields,
  reconcileFieldSeasonsIntegrity,
  recordFieldActivities,
  recordFinancialEntries,
  recordHarvestActivity,
  saveSoilAnalysis,
  splitFieldRecord,
  startNewCropSeason,
  updateFieldActivity,
  updateFieldRecord,
  updateFinancialRecordSeason,
  type RecordActivityInput,
  type RecordHarvestInput,
  type SaveFinancialRecordInput,
  type SaveSoilAnalysisInput,
  type StartCropSeasonInput,
  type UpdateActivityInput,
} from './db/database';
import {
  getFirebaseServices,
  isFirebaseConfigured,
} from './lib/firebaseClient';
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
  TabId,
} from './types';
import type { PolygonGeometry } from './types/geojson';
import { requestPersistentStorage } from './utils/storageHealth';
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
  const [selectedFieldId, setSelectedFieldId] = useState<string | null>(null);
  const [focusNonce, setFocusNonce] = useState(0);
  const [startDrawSignal, setStartDrawSignal] = useState(0);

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

  const firebaseUserRef = useRef<User | null>(null);
  firebaseUserRef.current = firebaseUser;
  const syncInFlightRef = useRef(false);
  const syncQueuedRef = useRef(false);
  const autoSyncTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const firebaseConfigured = isFirebaseConfigured();

  // İlk açılışta eski localStorage kayıtlarını aktar, gömülü fotoğrafları ayır, bütünlüğü onar ve kalıcı depolama iste
  useEffect(() => {
    void (async () => {
      await migrateLegacyLocalStorageFields();
      await migrateInlineActivityPhotos();
      await reconcileFieldSeasonsIntegrity();
      await requestPersistentStorage();
    })();
  }, []);

  const clearAutoSyncTimer = useCallback(() => {
    if (autoSyncTimerRef.current !== null) {
      clearTimeout(autoSyncTimerRef.current);
      autoSyncTimerRef.current = null;
    }
  }, []);

  const lastSyncAttemptMsRef = useRef<number>(0);

  const runCloudSync = useCallback(async (uid?: string) => {
    const services = getFirebaseServices();
    const targetUserId = uid ?? firebaseUserRef.current?.uid;
    if (!services || !targetUserId) return;
    if (typeof navigator !== 'undefined' && !navigator.onLine) {
      setSyncState('offline');
      return;
    }

    if (syncInFlightRef.current) {
      syncQueuedRef.current = true;
      return;
    }

    syncInFlightRef.current = true;
    lastSyncAttemptMsRef.current = Date.now();
    setSyncState('syncing');
    setSyncError(null);
    try {
      const result = await syncWithFirebase(targetUserId, services.firestore);
      if (result.downloadedCount > 0 || (result.deletedCount ?? 0) > 0) {
        await reconcileFieldSeasonsIntegrity();
      }
      setSyncState('synced');
      setLastSyncedAt(result.syncedAt);
    } catch (err) {
      setSyncState('error');
      setSyncError(
        err instanceof Error ? err.message : 'Bulut senkronizasyonu başarısız oldu.',
      );
    } finally {
      syncInFlightRef.current = false;
      if (syncQueuedRef.current) {
        syncQueuedRef.current = false;
        void runCloudSync();
      }
    }
  }, []);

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

        if (isInitialCallback && !hasSeenFirstLaunchAuth()) {
          markFirstLaunchAuthSeen();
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

  const handleOpenImport = useCallback(() => {
    setManualDrawDraft(undefined);
    setImportModalOpen(true);
  }, []);

  const handleSaveFields = useCallback(
    async (newFields: Field[]) => {
      if (newFields.length === 0) return;
      setActiveTab('map');
      setSelectedFieldId(newFields[0].id);
      await addFields(newFields);
      setFocusNonce((n) => n + 1);
      scheduleAutoSync();
    },
    [scheduleAutoSync],
  );

  const handleUpdateField = useCallback(
    async (updated: Field) => {
      await updateFieldRecord(updated);
      scheduleAutoSync();
    },
    [scheduleAutoSync],
  );

  const handleDeleteField = useCallback(
    async (fieldId: string) => {
      await deleteFieldCascade(fieldId);
      setSelectedFieldId((prev) => (prev === fieldId ? null : prev));
      scheduleAutoSync();
    },
    [scheduleAutoSync],
  );

  const handleSplitField = useCallback(
    async (
      originalField: Field,
      partA: PolygonGeometry,
      partB: PolygonGeometry,
    ) => {
      const splitResult = await splitFieldRecord(originalField.id, partA, partB);
      if (!splitResult) return;
      const [fieldA] = splitResult;
      setSelectedFieldId(fieldA.id);
      setFocusNonce((n) => n + 1);
      scheduleAutoSync();
    },
    [scheduleAutoSync],
  );

  const handleMergeFields = useCallback(
    async (fieldA: Field, fieldB: Field) => {
      const merged = await mergeSplitFieldsRecord(fieldA.id, fieldB.id);
      if (!merged) return;
      setSelectedFieldId(merged.id);
      setFocusNonce((n) => n + 1);
      scheduleAutoSync();
    },
    [scheduleAutoSync],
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
      await deleteCropSeason(seasonId);
      scheduleAutoSync();
    },
    [scheduleAutoSync],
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
      await deleteFieldActivity(activityId);
      scheduleAutoSync();
    },
    [scheduleAutoSync],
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
      await deleteSoilAnalysis(id);
      scheduleAutoSync();
    },
    [scheduleAutoSync],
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
      await deleteFinancialRecord(id);
      scheduleAutoSync();
    },
    [scheduleAutoSync],
  );

  const handleUpdateFinanceSeason = useCallback(
    async (recordId: string, seasonId?: string) => {
      await updateFinancialRecordSeason(recordId, seasonId);
      scheduleAutoSync();
    },
    [scheduleAutoSync],
  );

  const handleSignOut = useCallback(async () => {
    const services = getFirebaseServices();
    if (!services) return;
    clearAutoSyncTimer();
    await signOut(services.auth);
    setFirebaseUser(null);
    firebaseUserRef.current = null;
    setSyncState('idle');
  }, [clearAutoSyncTimer]);

  const handleDeleteAccountData = useCallback(async () => {
    const services = getFirebaseServices();
    if (!services || !firebaseUser) return;
    clearAutoSyncTimer();
    await deleteCloudAccountData(firebaseUser.uid, services.firestore);
    setLastSyncedAt(new Date().toISOString());
  }, [clearAutoSyncTimer, firebaseUser]);

  const handleDeleteAccount = useCallback(async () => {
    const services = getFirebaseServices();
    if (!services || !firebaseUser) return;
    clearAutoSyncTimer();
    await deleteCloudAccount(firebaseUser, services.firestore);
    setFirebaseUser(null);
    firebaseUserRef.current = null;
    setSyncState('idle');
    setLastSyncedAt(null);
  }, [clearAutoSyncTimer, firebaseUser]);

  const activeSeasonForModal = seasonModalField
    ? seasons.find(
        (s) => s.fieldId === seasonModalField.id && s.status === 'active',
      ) ?? null
    : null;

  return (
    <>
      <AppShell
        activeTab={activeTab}
        onSelectTab={setActiveTab}
        syncState={syncState}
        userEmail={firebaseUser?.email ?? null}
      >
        {activeTab === 'map' ? (
          <FarmMap
            fields={fields}
            seasons={seasons}
            activities={activities}
            selectedFieldId={selectedFieldId}
            focusNonce={focusNonce}
            startDrawSignal={startDrawSignal}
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
          />
        ) : (
          <Suspense fallback={<TabLoadingFallback />}>
            {activeTab === 'fields' ? (
              <FieldList
                fields={fields}
                seasons={seasons}
                activities={activities}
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
              <SoilAnalysisView
                fields={fields}
                analyses={soilAnalyses}
                seasons={seasons}
                activities={activities}
                onOpenAddForm={handleOpenSoilForm}
                onEditAnalysis={handleEditSoilAnalysis}
                onDeleteAnalysis={(id) => void handleDeleteSoilAnalysis(id)}
                onRecordFertilizerStep={handleRecordFertilizerFromAdvisor}
              />
            ) : activeTab === 'weather' ? (
              <FieldWeatherCard
                fields={fields}
                seasons={seasons}
                onRecordPesticideWithWeather={handleRecordPesticideWithWeather}
              />
            ) : activeTab === 'finance' ? (
              <FinanceDashboard
                fields={fields}
                seasons={seasons}
                records={financialRecords}
                onOpenNewRecord={handleOpenFinanceModal}
                onDeleteRecord={(id) => void handleDeleteFinance(id)}
                onUpdateRecordSeason={(id, seasonId) =>
                  void handleUpdateFinanceSeason(id, seasonId)
                }
              />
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
                onSyncNow={() => void runCloudSync()}
                onDataRestored={scheduleAutoSync}
                onSignOut={handleSignOut}
                onDeleteAccountData={handleDeleteAccountData}
                onDeleteAccount={handleDeleteAccount}
              />
            )}
          </Suspense>
        )}
      </AppShell>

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

      <PwaUpdatePrompt />
    </>
  );
}

export default App;
