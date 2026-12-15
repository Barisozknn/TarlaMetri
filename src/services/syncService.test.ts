import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import type { User } from 'firebase/auth';
import {
  TarlaMetriDatabase,
  addFields,
  deleteFieldActivity,
  deleteFieldCascade,
  recordFieldActivities,
} from '../db/database';
import type { Field } from '../types';
import {
  deleteCloudAccount,
  deleteCloudAccountData,
  fieldToFirestoreDoc,
  firestoreDocToField,
  mergeRecordsByUpdatedAt,
  syncWithFirebase,
  type CloudSyncAdapter,
} from './syncService';

function makeField(id: string, name: string, updatedAt: string): Field {
  return {
    id,
    customName: name,
    ownershipType: 'own',
    currentCrop: 'Buğday',
    color: '#eab308',
    calculatedAreaDekar: 42.5,
    geometry: {
      type: 'Polygon',
      coordinates: [[[32.5, 37.87], [32.51, 37.87], [32.51, 37.88], [32.5, 37.87]]],
    },
    center: [32.505, 37.875],
    createdAt: '2026-01-01T00:00:00Z',
    updatedAt,
  };
}

describe('syncService — Firebase Firestore Çevrimdışı Senkronizasyon & Hesap Silme Testleri', () => {
  let testDb: TarlaMetriDatabase;

  beforeEach(async () => {
    const dbName = `TarlaMetriFirebaseSyncTest_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
    testDb = new TarlaMetriDatabase(dbName);
    await testDb.open();
  });

  afterEach(async () => {
    await testDb.delete();
  });

  it('tarla geometrisini Firestore iç içe dizi kısıtına takılmadan geometryJson olarak serileştirir ve geri çözer', () => {
    const field = makeField('f-geo', 'Konya Parseli', '2026-05-01T00:00:00Z');
    const docData = fieldToFirestoreDoc(field);

    expect(docData.geometry).toBeUndefined();
    expect(typeof docData.geometryJson).toBe('string');

    const restored = firestoreDocToField('f-geo', docData);
    expect(restored.geometry).toEqual(field.geometry);
    expect(restored.customName).toBe('Konya Parseli');
  });

  it('çakışma durumunda en güncel updatedAt kaydını korur (Last-Write-Wins)', () => {
    const local = [
      makeField('f-local-only', 'Çevrimdışı Eklenen', '2026-05-01T10:00:00Z'),
      makeField('f-conflict', 'Yerel Yeni İsim', '2026-05-02T12:00:00Z'),
      makeField('f-remote-wins', 'Eski Yerel', '2026-05-01T08:00:00Z'),
    ];
    const remote = [
      makeField('f-remote-only', 'Telefondan Gelen', '2026-05-01T11:00:00Z'),
      makeField('f-conflict', 'Eski Bulut İsmi', '2026-05-01T09:00:00Z'),
      makeField('f-remote-wins', 'Yeni Bulut İsmi', '2026-05-03T15:00:00Z'),
    ];

    const { merged, toUpload, toDownload } = mergeRecordsByUpdatedAt(local, remote);
    expect(merged).toHaveLength(4);
    expect(toUpload.map((x) => x.id).sort()).toEqual(['f-conflict', 'f-local-only']);
    expect(toDownload.map((x) => x.id).sort()).toEqual(['f-remote-only', 'f-remote-wins']);
  });

  it('çevrimdışı eklenen tarlayı Firestore bulutuna yükler ve ikinci cihazdan gelen tarlayı indirir', async () => {
    const offlineField = makeField(
      'field-desktop-1',
      'Masaüstü Tarlası',
      '2026-05-02T10:00:00Z',
    );
    await addFields([offlineField], testDb);

    const remotePhoneField = makeField(
      'field-phone-2',
      'Telefondan Gelen Tarla',
      '2026-05-02T11:00:00Z',
    );
    remotePhoneField.currentCrop = 'Ayçiçeği';

    const upsertSpy = vi.fn().mockResolvedValue(undefined);
    const mockAdapter: CloudSyncAdapter = {
      fetchCollection: vi.fn(async (_uid, colName) => {
        if (colName === 'fields') {
          return [{ id: remotePhoneField.id, data: fieldToFirestoreDoc(remotePhoneField) }];
        }
        return [];
      }),
      upsertDocuments: upsertSpy,
      deleteAllUserData: vi.fn().mockResolvedValue(undefined),
    };

    const result = await syncWithFirebase('firebase-uid-1', mockAdapter, testDb);
    expect(result.uploadedCount).toBe(1);
    expect(result.downloadedCount).toBe(1);

    // Masaüstü tarlası Firestore'a geometryJson ile gönderilmiş olmalı
    expect(upsertSpy).toHaveBeenCalledWith(
      'firebase-uid-1',
      'fields',
      expect.arrayContaining([
        expect.objectContaining({
          id: offlineField.id,
          data: expect.objectContaining({
            customName: 'Masaüstü Tarlası',
            geometryJson: JSON.stringify(offlineField.geometry),
          }),
        }),
      ]),
    );

    // Telefondan gelen tarla IndexedDB'ye indirilmiş olmalı
    const downloaded = await testDb.fields.get(remotePhoneField.id);
    expect(downloaded?.customName).toBe('Telefondan Gelen Tarla');
    expect(downloaded?.currentCrop).toBe('Ayçiçeği');
  });

  it('Hesap Verilerimi Sil tüm Firestore belgelerini ve yerel verileri temizler', async () => {
    await addFields(
      [makeField('f-1', 'Silinecek Tarla', '2026-05-01T00:00:00Z')],
      testDb,
    );

    const deleteAllSpy = vi.fn().mockResolvedValue(undefined);
    const mockAdapter: CloudSyncAdapter = {
      fetchCollection: vi.fn(),
      upsertDocuments: vi.fn(),
      deleteAllUserData: deleteAllSpy,
    };

    await deleteCloudAccountData('uid-123', mockAdapter, testDb, true);

    expect(deleteAllSpy).toHaveBeenCalledWith('uid-123');
    expect(await testDb.fields.count()).toBe(0);
  });

  it('Hesabı Sil tüm Firestore verilerini, yerel verileri ve Firebase Auth kullanıcısını siler', async () => {
    await addFields(
      [makeField('f-2', 'Hesapla Silinecek Tarla', '2026-05-01T00:00:00Z')],
      testDb,
    );

    const deleteAllSpy = vi.fn().mockResolvedValue(undefined);
    const deleteUserSpy = vi.fn().mockResolvedValue(undefined);
    const mockAdapter: CloudSyncAdapter = {
      fetchCollection: vi.fn(),
      upsertDocuments: vi.fn(),
      deleteAllUserData: deleteAllSpy,
    };

    const fakeUser = { uid: 'uid-999', email: 'ciftci@tarlametri.com' } as User;
    await deleteCloudAccount(fakeUser, mockAdapter, testDb, deleteUserSpy);

    expect(deleteAllSpy).toHaveBeenCalledWith('uid-999');
    expect(deleteUserSpy).toHaveBeenCalledWith(fakeUser);
    expect(await testDb.fields.count()).toBe(0);

    // Yakın zamanda giriş yapılmamışsa anlaşılır Türkçe uyarı vermeli
    const recentLoginError = Object.assign(new Error('Requires recent login'), {
      code: 'auth/requires-recent-login',
    });
    await expect(
      deleteCloudAccount(
        fakeUser,
        mockAdapter,
        testDb,
        vi.fn().mockRejectedValue(recentLoginError),
      ),
    ).rejects.toThrow(/çıkış yapıp tekrar giriş/i);
  });

  it('yerelde silinen tarla ve işlemleri eşitleme sırasında buluttan da siler ve geri indirmez', async () => {
    const field = makeField('f-del-sync', 'Silinecek Tarla', '2026-05-01T10:00:00Z');
    await addFields([field], testDb);
    const createdActs = await recordFieldActivities(
      {
        fieldIds: [field.id],
        activityType: 'fertilizer',
        date: '2026-05-02',
        cost: 5000,
        fertilizer: {
          fertilizerType: 'Üre (%46 N)',
          amount: 20,
          amountMode: 'perDekar',
          unit: 'kg',
        },
      },
      testDb,
    );
    const act = createdActs[0];
    const linkedFinance = (await testDb.financial_records.toArray())[0];

    // İşlemi yerelde sil -> hem işlem hem otomatik gider sync_deletions kuyruğuna girmeli
    await deleteFieldActivity(act.id, testDb);

    // Tarlayı da sil -> tarla da kuyruğa girmeli
    await deleteFieldCascade(field.id, testDb);

    const deleteDocsSpy = vi.fn().mockResolvedValue(undefined);
    const mockAdapter: CloudSyncAdapter = {
      fetchCollection: vi.fn(async (_uid, colName) => {
        if (colName === 'fields') {
          return [{ id: field.id, data: fieldToFirestoreDoc(field) }];
        }
        if (colName === 'field_activities') {
          return [{ id: act.id, data: { ...act } as unknown as Record<string, unknown> }];
        }
        if (colName === 'financial_records') {
          return [
            {
              id: linkedFinance.id,
              data: { ...linkedFinance } as unknown as Record<string, unknown>,
            },
          ];
        }
        return [];
      }),
      upsertDocuments: vi.fn().mockResolvedValue(undefined),
      deleteDocuments: deleteDocsSpy,
      deleteAllUserData: vi.fn().mockResolvedValue(undefined),
    };

    const res = await syncWithFirebase('uid-del', mockAdapter, testDb);

    expect(res.deletedCount).toBe(3);
    expect(res.downloadedCount).toBe(0);
    expect(deleteDocsSpy).toHaveBeenCalledWith('uid-del', 'fields', [field.id]);
    expect(deleteDocsSpy).toHaveBeenCalledWith('uid-del', 'field_activities', [act.id]);
    expect(deleteDocsSpy).toHaveBeenCalledWith('uid-del', 'financial_records', [
      linkedFinance.id,
    ]);

    // Silinen kayıtlar yerelde geri gelmemiş ve silme kuyruğu temizlenmiş olmalı
    expect(await testDb.fields.count()).toBe(0);
    expect(await testDb.field_activities.count()).toBe(0);
    expect(await testDb.financial_records.count()).toBe(0);
    expect(await testDb.sync_deletions.count()).toBe(0);
  });
});
