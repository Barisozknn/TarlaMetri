import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import {
  TarlaMetriDatabase,
  createBulkSubsidyRecords,
  deleteMachine,
  saveMachine,
  saveMachineLog,
  saveSubsidyRecord,
  transferSubsidyToFinance,
} from '../db/database';
import {
  syncWithFirebase,
  type CloudSyncAdapter,
  type FirestoreCollectionName,
} from '../services/syncService';
import type { Field } from '../types';
import {
  BACKUP_FORMAT_SIGNATURE,
  BACKUP_SCHEMA_VERSION,
  exportDatabaseBackup,
  restoreDatabaseBackup,
} from './backupService';

const sampleField: Field = {
  id: 'f-v7-1',
  customName: 'Dere Boyu Tarla',
  ownershipType: 'own',
  currentCrop: 'Buğday',
  color: '#eab308',
  calculatedAreaDekar: 40,
  geometry: {
    type: 'Polygon',
    coordinates: [[[26.55, 41.67], [26.56, 41.67], [26.56, 41.68], [26.55, 41.67]]],
  },
  center: [26.555, 41.675],
  createdAt: '2026-01-01T00:00:00Z',
  updatedAt: '2026-01-01T00:00:00Z',
};

function createMemoryCloudAdapter(): {
  adapter: CloudSyncAdapter;
  store: Record<string, Map<string, Record<string, unknown>>>;
} {
  const store: Record<string, Map<string, Record<string, unknown>>> = {};
  const getCol = (col: string) => {
    if (!store[col]) store[col] = new Map();
    return store[col];
  };
  const adapter: CloudSyncAdapter = {
    fetchCollection: async (_uid, col, opts) => {
      const entries = Array.from(getCol(col).entries());
      return entries
        .filter(([, data]) => {
          if (!opts?.updatedSince) return true;
          return String(data.updatedAt ?? '') >= opts.updatedSince;
        })
        .map(([id, data]) => ({ id, data }));
    },
    upsertDocuments: async (_uid, col, docs) => {
      const map = getCol(col);
      for (const d of docs) map.set(d.id, d.data);
    },
    deleteDocuments: async (_uid, col, ids) => {
      const map = getCol(col);
      for (const id of ids) map.delete(id);
    },
    deleteAllUserData: async () => {
      for (const k of Object.keys(store)) store[k].clear();
    },
  };
  return { adapter, store };
}

describe('Faz 4 — Dexie v7 (ÇKS + Makine), İdempotent Gelir Aktarımı, 8-Koleksiyon Bulut Senkron ve Yedekleme', () => {
  let testDb: TarlaMetriDatabase;

  beforeEach(async () => {
    testDb = new TarlaMetriDatabase(
      `TarlaMetriFaz4Test_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
    );
    await testDb.open();
    await testDb.fields.put(sampleField);
  });

  afterEach(async () => {
    await testDb.delete();
  });

  it('ÇKS desteğini tek tıkla Gelir & Gider defterine aktarır ve 2. tıklamada mükerrer kayıt oluşturmaz', async () => {
    const sub = await saveSubsidyRecord(
      {
        fieldId: sampleField.id,
        seasonLabel: '2025-2026 Sezonu',
        subsidyYear: 2026,
        subsidyType: 'temel_mazot_gubre',
        cropName: 'Buğday',
        areaDekar: 40,
        unitRateTryPerDekar: 244,
        expectedAmountTry: 9760,
        status: 'approved',
      },
      testDb,
    );

    const first = await transferSubsidyToFinance(sub.id, undefined, testDb);
    expect(first).not.toBeNull();
    expect(first!.subsidy.status).toBe('paid');
    expect(first!.subsidy.linkedFinancialRecordId).toBe(first!.financialRecord.id);
    expect(first!.financialRecord.recordType).toBe('income');
    expect(first!.financialRecord.category).toBe('Devlet Desteği (Mazot/Gübre/Fark)');
    expect(first!.financialRecord.subsidyId).toBe(sub.id);
    expect(first!.financialRecord.amountTry).toBe(9760);

    // 2. aktarım (güncellenmiş tutarla) yeni kayıt değil aynı finans kaydını güncellemeli
    const second = await transferSubsidyToFinance(
      sub.id,
      { amountTry: 10200, paymentDate: '2026-04-15' },
      testDb,
    );
    expect(second!.financialRecord.id).toBe(first!.financialRecord.id);
    expect(second!.financialRecord.amountTry).toBe(10200);
    expect(await testDb.financial_records.count()).toBe(1);
  });

  it('Toplu ÇKS oluşturma ve makine bakım/yakıt kaydı sayaç & finans köprüsünü doğru çalıştırır', async () => {
    const bulk = await createBulkSubsidyRecords(
      {
        fields: [sampleField],
        seasonLabel: '2025-2026 Sezonu',
        subsidyYear: 2026,
        subsidyType: 'planli_uretim',
        unitRateTryPerDekar: 250,
        status: 'applied',
      },
      testDb,
    );
    expect(bulk).toHaveLength(1);
    expect(bulk[0].expectedAmountTry).toBe(10000);

    const tractor = await saveMachine(
      {
        name: 'New Holland TD100D',
        machineType: 'tractor',
        brandModel: 'TD100D Bluemaster',
        meterUnit: 'hours',
        currentMeter: 1200,
        maintenanceInterval: 250,
        lastMaintenanceMeter: 1000,
      },
      testDb,
    );

    const { log, financialRecord } = await saveMachineLog(
      {
        machineId: tractor.id,
        logType: 'maintenance',
        date: '2026-04-10',
        meterReading: 1255,
        costTry: 7500,
        description: 'Motor yağı ve mazot/yağ filtresi değişimi',
        recordInFinance: true,
      },
      testDb,
    );

    expect(log.linkedFinancialRecordId).toBe(financialRecord?.id);
    expect(financialRecord?.category).toBe('Makine Bakım / Tamir');
    expect(financialRecord?.machineLogId).toBe(log.id);

    const updatedTractor = await testDb.machines.get(tractor.id);
    expect(updatedTractor?.currentMeter).toBe(1255);
    expect(updatedTractor?.lastMaintenanceMeter).toBe(1255);
    expect(updatedTractor?.lastMaintenanceDate).toBe('2026-04-10');

    // Makine silinince bağlı kayıtları ve tombstone'ları da temizlemeli
    await deleteMachine(tractor.id, testDb);
    expect(await testDb.machines.count()).toBe(0);
    expect(await testDb.machine_logs.count()).toBe(0);
    const delKeys = (await testDb.sync_deletions.toArray()).map((d) => d.key);
    expect(delKeys).toContain(`machines:${tractor.id}`);
    expect(delKeys).toContain(`machine_logs:${log.id}`);
  });

  it('8 koleksiyonun tamamını Firestore ile eşitler ve v3 + eski v2 yedeklerini eksiksiz geri yükler', async () => {
    const sub = await saveSubsidyRecord(
      {
        fieldId: sampleField.id,
        seasonLabel: '2025-2026 Sezonu',
        subsidyYear: 2026,
        subsidyType: 'sertifikali_tohum',
        expectedAmountTry: 4800,
        status: 'applied',
      },
      testDb,
    );
    const tractor = await saveMachine(
      {
        name: 'Tümosan 8095',
        machineType: 'tractor',
        meterUnit: 'hours',
        currentMeter: 850,
        maintenanceInterval: 250,
        lastMaintenanceMeter: 750,
      },
      testDb,
    );
    const { log } = await saveMachineLog(
      {
        machineId: tractor.id,
        logType: 'fuel',
        date: '2026-04-12',
        fuelLitres: 200,
        fuelPricePerLitre: 45,
        description: 'Sürüm mazotu',
      },
      testDb,
    );

    // 1) Bulut senkronizasyonu (8 koleksiyon)
    const { adapter, store } = createMemoryCloudAdapter();
    const syncRes = await syncWithFirebase('uid-faz4', adapter, testDb);
    expect(syncRes.uploadedCount).toBe(4); // field + sub + tractor + log
    expect(store['subsidy_records' as FirestoreCollectionName]?.has(sub.id)).toBe(true);
    expect(store['machines' as FirestoreCollectionName]?.has(tractor.id)).toBe(true);
    expect(store['machine_logs' as FirestoreCollectionName]?.has(log.id)).toBe(true);

    // 2) v3 yedekleme ve geri yükleme
    const exported = await exportDatabaseBackup(testDb);
    expect(exported.version).toBe(BACKUP_SCHEMA_VERSION);
    expect(exported.data.subsidy_records).toHaveLength(1);
    expect(exported.data.machines).toHaveLength(1);
    expect(exported.data.machine_logs).toHaveLength(1);

    const restoredV3 = await restoreDatabaseBackup(
      JSON.stringify(exported),
      'replace',
      testDb,
    );
    expect(restoredV3.subsidyRecordsCount).toBe(1);
    expect(restoredV3.machinesCount).toBe(1);
    expect(restoredV3.machineLogsCount).toBe(1);

    // 3) Eski v2 yedek dosyasıyla geriye dönük uyumluluk
    const legacyV2 = JSON.stringify({
      format: BACKUP_FORMAT_SIGNATURE,
      version: 2,
      exportedAt: '2026-01-01T00:00:00Z',
      data: {
        fields: [sampleField],
        crop_seasons: [],
        field_activities: [],
        soil_analyses: [],
        financial_records: [],
      },
    });
    const restoredV2 = await restoreDatabaseBackup(legacyV2, 'replace', testDb);
    expect(restoredV2.fieldsCount).toBe(1);
    expect(restoredV2.subsidyRecordsCount).toBe(0);
    expect(restoredV2.machinesCount).toBe(0);
  });
});
