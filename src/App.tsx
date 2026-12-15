import { useCallback, useEffect, useState } from 'react';
import { onAuthStateChanged, signOut, type User } from 'firebase/auth';
import { useLiveQuery } from 'dexie-react-hooks';
import {
  ActivityFormModal,
  type FormActivityKind,
} from './components/activities/ActivityFormModal';
import { ActivityTimeline } from './components/activities/ActivityTimeline';
import { AuthModal } from './components/auth/AuthModal';
import { AppShell } from './components/layout/AppShell';
import { FinanceDashboard } from './components/finance/FinanceDashboard';
import { FinanceFormModal } from './components/finance/FinanceFormModal';
import { CropSeasonModal } from './components/fields/CropSeasonModal';
import { FieldList } from './components/fields/FieldList';
import { GeoJsonImportModal } from './components/fields/GeoJsonImportModal';
import { FarmMap } from './components/map/FarmMap';
import { BackupManager } from './components/reports/BackupManager';
import { ReportsDashboard } from './components/reports/ReportsDashboard';
import { SoilAnalysisForm } from './components/soil/SoilAnalysisForm';
import { SoilAnalysisView } from './components/soil/SoilAnalysisView';
import { FieldWeatherCard } from './components/weather/FieldWeatherCard';
import {
  addFields,
  db,
  deleteFieldActivity,
  deleteFieldCascade,
  deleteFinancialRecord,
  deleteSoilAnalysis,
  migrateLegacyLocalStorageFields,
  recordFieldActivities,
  recordFinancialEntries,
  recordHarvestActivity,
  saveSoilAnalysis,
  startNewCropSeason,
  updateFieldRecord,
  type RecordActivityInput,
  type RecordHarvestInput,
  type SaveFinancialRecordInput,
  type SaveSoilAnalysisInput,
  type StartCropSeasonInput,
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
import type { Field, FinancialRecordType, TabId } from './types';
import type { PolygonGeometry } from './types/geojson';
import { calculateAreaDekar, calculateCenter } from './utils/geoCalculations';
import type { ParsedParcel } from './utils/tkgmParser';

function createSplitId(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID();
  }
  return `field-${Date.now()}-${Math.random().toString(36).slice(2, 9)}`;
}

export function App() {
  const [activeTab, setActiveTab] = useState<TabId>('map');
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedFieldId, setSelectedFieldId] = useState<string | null>(null);
  const [focusNonce, setFocusNonce] = useState(0);
  const [startDrawSignal, setStartDrawSignal] = useState(0);

  const [importModalOpen, setImportModalOpen] = useState(false);
  const [manualDrawDraft, setManualDrawDraft] = useState<ParsedParcel[] | undefined>(
    undefined,
  );
  const [seasonModalField, setSeasonModalField] = useState<Field | null>(null);

  const [activityModalOpen, setActivityModalOpen] = useState(false);
  const [activityDefaultKind, setActivityDefaultKind] =
    useState<FormActivityKind>('fertilizer');
  const [activityDefaultFieldId, setActivityDefaultFieldId] = useState<string | null>(
    null,
  );
  const [activityDefaultNote, setActivityDefaultNote] = useState<string>('');
  const [soilFormOpen, setSoilFormOpen] = useState(false);
  const [soilDefaultFieldId, setSoilDefaultFieldId] = useState<string | null>(null);
  const [financeModalOpen, setFinanceModalOpen] = useState(false);
  const [financeDefaultType, setFinanceDefaultType] =
    useState<FinancialRecordType>('expense');
  const [financeDefaultFieldId, setFinanceDefaultFieldId] = useState<string | null>(
    null,
  );
  const [authModalOpen, setAuthModalOpen] = useState(false);
  const [firebaseUser, setFirebaseUser] = useState<User | null>(null);
  const [syncState, setSyncState] = useState<SyncState>('idle');
  const [lastSyncedAt, setLastSyncedAt] = useState<string | null>(null);
  const [syncError, setSyncError] = useState<string | null>(null);

  const firebaseConfigured = isFirebaseConfigured();

  // İlk açılışta eski localStorage kayıtları varsa IndexedDB'ye aktar
  useEffect(() => {
    void migrateLegacyLocalStorageFields();
  }, []);

  const runCloudSync = useCallback(
    async (uid?: string) => {
      const services = getFirebaseServices();
      const targetUserId = uid ?? firebaseUser?.uid;
      if (!services || !targetUserId) return;
      if (typeof navigator !== 'undefined' && !navigator.onLine) {
        setSyncState('offline');
        return;
      }

      setSyncState('syncing');
      setSyncError(null);
      try {
        const result = await syncWithFirebase(targetUserId, services.firestore);
        setSyncState('synced');
        setLastSyncedAt(result.syncedAt);
      } catch (err) {
        setSyncState('error');
        setSyncError(
          err instanceof Error ? err.message : 'Bulut senkronizasyonu başarısız oldu.',
        );
      }
    },
    [firebaseUser?.uid],
  );

  // Firebase Auth oturum dinleyicisi & yeniden çevrimiçi olunca otomatik senkronizasyon
  useEffect(() => {
    const services = getFirebaseServices();
    if (!services) return;

    const unsubscribe = onAuthStateChanged(services.auth, (user) => {
      if (user) {
        setFirebaseUser(user);
        void runCloudSync(user.uid);
      } else {
        setFirebaseUser(null);
        setSyncState('idle');
        setLastSyncedAt(null);
      }
    });

    const handleOnline = () => {
      void runCloudSync();
    };
    window.addEventListener('online', handleOnline);

    return () => {
      unsubscribe();
      window.removeEventListener('online', handleOnline);
    };
  }, [runCloudSync]);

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

  const handleSaveFields = useCallback(async (newFields: Field[]) => {
    if (newFields.length === 0) return;
    setActiveTab('map');
    setSelectedFieldId(newFields[0].id);
    await addFields(newFields);
    setFocusNonce((n) => n + 1);
  }, []);

  const handleUpdateField = useCallback(async (updated: Field) => {
    await updateFieldRecord(updated);
  }, []);

  const handleDeleteField = useCallback(async (fieldId: string) => {
    await deleteFieldCascade(fieldId);
    setSelectedFieldId((prev) => (prev === fieldId ? null : prev));
  }, []);

  const handleSplitField = useCallback(
    async (
      originalField: Field,
      partA: PolygonGeometry,
      partB: PolygonGeometry,
    ) => {
      const now = new Date().toISOString();
      const fieldA: Field = {
        ...originalField,
        id: createSplitId(),
        customName: `${originalField.customName} (A)`,
        geometry: partA,
        calculatedAreaDekar: calculateAreaDekar(partA),
        center: calculateCenter(partA),
        createdAt: now,
        updatedAt: now,
      };
      const fieldB: Field = {
        ...originalField,
        id: createSplitId(),
        customName: `${originalField.customName} (B)`,
        geometry: partB,
        calculatedAreaDekar: calculateAreaDekar(partB),
        center: calculateCenter(partB),
        createdAt: now,
        updatedAt: now,
      };

      await addFields([fieldA, fieldB]);
      await deleteFieldCascade(originalField.id);
      setSelectedFieldId(fieldA.id);
      setFocusNonce((n) => n + 1);
    },
    [],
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
  }, []);

  const handleCreateSeason = useCallback(async (input: StartCropSeasonInput) => {
    await startNewCropSeason(input);
  }, []);

  const handleOpenActivityModal = useCallback(
    (kind: FormActivityKind = 'fertilizer', fieldId?: string, note = '') => {
      setActivityDefaultKind(kind);
      setActivityDefaultFieldId(fieldId ?? null);
      setActivityDefaultNote(note);
      setActivityModalOpen(true);
    },
    [],
  );

  const handleQuickActionForField = useCallback((field: Field) => {
    setActivityDefaultKind('fertilizer');
    setActivityDefaultFieldId(field.id);
    setActivityDefaultNote('');
    setActivityModalOpen(true);
  }, []);

  const handleRecordPesticideWithWeather = useCallback(
    (fieldId: string, weatherNote: string) => {
      handleOpenActivityModal('pesticide', fieldId, weatherNote);
    },
    [handleOpenActivityModal],
  );

  const handleSaveActivity = useCallback(async (input: RecordActivityInput) => {
    await recordFieldActivities(input);
  }, []);

  const handleSaveHarvest = useCallback(async (input: RecordHarvestInput) => {
    await recordHarvestActivity(input);
  }, []);

  const handleDeleteActivity = useCallback(async (activityId: string) => {
    await deleteFieldActivity(activityId);
  }, []);

  const handleOpenSoilForm = useCallback((fieldId?: string) => {
    setSoilDefaultFieldId(fieldId ?? null);
    setSoilFormOpen(true);
  }, []);

  const handleSaveSoilAnalysis = useCallback(
    async (input: SaveSoilAnalysisInput) => {
      await saveSoilAnalysis(input);
    },
    [],
  );

  const handleDeleteSoilAnalysis = useCallback(async (id: string) => {
    await deleteSoilAnalysis(id);
  }, []);

  const handleOpenFinanceModal = useCallback(
    (type: FinancialRecordType = 'expense', fieldId?: string) => {
      setFinanceDefaultType(type);
      setFinanceDefaultFieldId(fieldId ?? null);
      setFinanceModalOpen(true);
    },
    [],
  );

  const handleSaveFinance = useCallback(async (input: SaveFinancialRecordInput) => {
    await recordFinancialEntries(input);
  }, []);

  const handleDeleteFinance = useCallback(async (id: string) => {
    await deleteFinancialRecord(id);
  }, []);

  const handleSignOut = useCallback(async () => {
    const services = getFirebaseServices();
    if (!services) return;
    await signOut(services.auth);
    setFirebaseUser(null);
    setSyncState('idle');
  }, []);

  const handleDeleteAccountData = useCallback(async () => {
    const services = getFirebaseServices();
    if (!services || !firebaseUser) return;
    await deleteCloudAccountData(firebaseUser.uid, services.firestore);
    setLastSyncedAt(new Date().toISOString());
  }, [firebaseUser]);

  const handleDeleteAccount = useCallback(async () => {
    const services = getFirebaseServices();
    if (!services || !firebaseUser) return;
    await deleteCloudAccount(firebaseUser, services.firestore);
    setFirebaseUser(null);
    setSyncState('idle');
    setLastSyncedAt(null);
  }, [firebaseUser]);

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
        searchQuery={searchQuery}
        onSearchChange={setSearchQuery}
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
            onFinishManualDraw={handleFinishManualDraw}
            onStartNewSeason={handleOpenSeasonModal}
            onOpenImport={handleOpenImport}
            onQuickActionForField={handleQuickActionForField}
          />
        ) : activeTab === 'fields' ? (
          <FieldList
            fields={fields}
            seasons={seasons}
            activities={activities}
            searchQuery={searchQuery}
            onOpenImport={handleOpenImport}
            onStartDrawOnMap={handleStartDrawFromList}
            onViewOnMap={handleViewOnMap}
            onStartNewSeason={handleOpenSeasonModal}
            onDeleteField={(id) => void handleDeleteField(id)}
          />
        ) : activeTab === 'activities' ? (
          <ActivityTimeline
            fields={fields}
            seasons={seasons}
            activities={activities}
            soilAnalyses={soilAnalyses}
            searchQuery={searchQuery}
            onOpenNewActivity={handleOpenActivityModal}
            onDeleteActivity={(id) => void handleDeleteActivity(id)}
            onDeleteSoilAnalysis={(id) => void handleDeleteSoilAnalysis(id)}
          />
        ) : activeTab === 'soil' ? (
          <SoilAnalysisView
            fields={fields}
            analyses={soilAnalyses}
            searchQuery={searchQuery}
            onOpenAddForm={handleOpenSoilForm}
            onDeleteAnalysis={(id) => void handleDeleteSoilAnalysis(id)}
          />
        ) : activeTab === 'weather' ? (
          <FieldWeatherCard
            fields={fields}
            onRecordPesticideWithWeather={handleRecordPesticideWithWeather}
          />
        ) : activeTab === 'finance' ? (
          <FinanceDashboard
            fields={fields}
            seasons={seasons}
            records={financialRecords}
            searchQuery={searchQuery}
            onOpenNewRecord={handleOpenFinanceModal}
            onDeleteRecord={(id) => void handleDeleteFinance(id)}
          />
        ) : activeTab === 'reports' ? (
          <ReportsDashboard
            fields={fields}
            seasons={seasons}
            activities={activities}
            soilAnalyses={soilAnalyses}
            searchQuery={searchQuery}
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
            onOpenAuth={() => setAuthModalOpen(true)}
            onSyncNow={() => void runCloudSync()}
            onSignOut={handleSignOut}
            onDeleteAccountData={handleDeleteAccountData}
            onDeleteAccount={handleDeleteAccount}
          />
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
            : 'TKGM GeoJSON / KML Tarla Yükle'
        }
      />

      <CropSeasonModal
        open={Boolean(seasonModalField)}
        field={seasonModalField}
        activeSeason={activeSeasonForModal}
        onClose={() => setSeasonModalField(null)}
        onSubmit={handleCreateSeason}
      />

      <ActivityFormModal
        open={activityModalOpen}
        fields={fields}
        defaultFieldId={activityDefaultFieldId}
        defaultType={activityDefaultKind}
        defaultNote={activityDefaultNote}
        onClose={() => setActivityModalOpen(false)}
        onSaveActivity={handleSaveActivity}
        onSaveHarvest={handleSaveHarvest}
      />

      <SoilAnalysisForm
        open={soilFormOpen}
        fields={fields}
        defaultFieldId={soilDefaultFieldId}
        onClose={() => setSoilFormOpen(false)}
        onSave={handleSaveSoilAnalysis}
      />

      <FinanceFormModal
        open={financeModalOpen}
        fields={fields}
        defaultType={financeDefaultType}
        defaultFieldId={financeDefaultFieldId}
        onClose={() => setFinanceModalOpen(false)}
        onSave={handleSaveFinance}
      />

      <AuthModal
        open={authModalOpen}
        onClose={() => setAuthModalOpen(false)}
        onAuthenticated={() => void runCloudSync()}
      />
    </>
  );
}

export default App;
