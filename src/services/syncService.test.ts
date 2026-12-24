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
  DELTA_SYNC_OVERLAP_MS,
  FULL_SYNC_RECONCILE_INTERVAL_MS,
  PHOTO_SYNC_CONCURRENCY,
  chunkDocumentsForBatch,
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
    expect(restored).not.toBeNull();
    expect(restored?.geometry).toEqual(field.geometry);
    expect(restored?.customName).toBe('Konya Parseli');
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

  it('yerelde silinen tarla ve işlemler için buluta silme izi (tombstone) yazar ve geri indirmez', async () => {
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

    const upsertSpy = vi.fn().mockResolvedValue(undefined);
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
      upsertDocuments: upsertSpy,
      deleteAllUserData: vi.fn().mockResolvedValue(undefined),
    };

    const res = await syncWithFirebase('uid-del', mockAdapter, testDb);

    expect(res.deletedCount).toBe(3);
    expect(res.downloadedCount).toBe(0);
    expect(upsertSpy).toHaveBeenCalledWith(
      'uid-del',
      'fields',
      [expect.objectContaining({ id: field.id, data: expect.objectContaining({ _deleted: true }) })],
    );
    expect(upsertSpy).toHaveBeenCalledWith(
      'uid-del',
      'field_activities',
      [expect.objectContaining({ id: act.id, data: expect.objectContaining({ _deleted: true }) })],
    );
    expect(upsertSpy).toHaveBeenCalledWith(
      'uid-del',
      'financial_records',
      [
        expect.objectContaining({
          id: linkedFinance.id,
          data: expect.objectContaining({ _deleted: true }),
        }),
      ],
    );

    // Silinen kayıtlar yerelde geri gelmemiş ve silme kuyruğu temizlenmiş olmalı
    expect(await testDb.fields.count()).toBe(0);
    expect(await testDb.field_activities.count()).toBe(0);
    expect(await testDb.financial_records.count()).toBe(0);
    expect(await testDb.sync_deletions.count()).toBe(0);
  });

  it('Mobil ve Masaüstü (2 ayrı cihaz) arasında silme işlemi bulut tombstone ile diğer cihazdan da silinir ve geri dirilmez', async () => {
    const mobileDb = testDb;
    const desktopDb = new TarlaMetriDatabase(
      `TarlaMetriDesktopSync_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
    );
    await desktopDb.open();

    // Ortak sanal Firestore deposu (tam belge üzerine yazma - merge: false)
    const cloudStore = new Map<string, Map<string, Record<string, unknown>>>();
    const getCol = (colName: string) => {
      let col = cloudStore.get(colName);
      if (!col) {
        col = new Map();
        cloudStore.set(colName, col);
      }
      return col;
    };
    const sharedAdapter: CloudSyncAdapter = {
      async fetchCollection(_uid, colName) {
        return Array.from(getCol(colName).entries()).map(([id, data]) => ({
          id,
          data: { ...data },
        }));
      },
      async upsertDocuments(_uid, colName, docs) {
        const col = getCol(colName);
        for (const d of docs) {
          col.set(d.id, { ...d.data });
        }
      },
      async deleteAllUserData() {
        cloudStore.clear();
      },
    };

    try {
      // 1) Mobilde tarla + gübreleme ekle ve buluta eşitle
      const field = makeField('f-shared', 'Ortak Tarla', '2026-05-01T10:00:00Z');
      await addFields([field], mobileDb);
      const [act] = await recordFieldActivities(
        {
          fieldIds: [field.id],
          activityType: 'fertilizer',
          date: '2026-05-02',
          cost: 3000,
          fertilizer: {
            fertilizerType: 'Üre (%46 N)',
            amount: 20,
            amountMode: 'perDekar',
            unit: 'kg',
          },
        },
        mobileDb,
      );
      await syncWithFirebase('uid-2dev', sharedAdapter, mobileDb);

      // 2) Masaüstü eşitlesin -> hem tarla hem işlem hem gider masaüstüne inmeli
      await syncWithFirebase('uid-2dev', sharedAdapter, desktopDb);
      expect(await desktopDb.fields.count()).toBe(1);
      expect(await desktopDb.field_activities.count()).toBe(1);
      expect(await desktopDb.financial_records.count()).toBe(1);

      // 3) Mobilde işlem silinsin ve buluta eşitlensin (tombstone yazılır)
      await deleteFieldActivity(act.id, mobileDb);
      await syncWithFirebase('uid-2dev', sharedAdapter, mobileDb);

      // 4) Masaüstü eşitlesin -> silinen işlem ve bağlı gider masaüstünden de silinmeli (geri dirilmemeli!)
      await syncWithFirebase('uid-2dev', sharedAdapter, desktopDb);
      expect(await desktopDb.field_activities.count()).toBe(0);
      expect(await desktopDb.financial_records.count()).toBe(0);

      // 5) Mobil tekrar eşitlesin -> işlem geri gelmemeli!
      await syncWithFirebase('uid-2dev', sharedAdapter, mobileDb);
      expect(await mobileDb.field_activities.count()).toBe(0);
      expect(await mobileDb.financial_records.count()).toBe(0);
    } finally {
      await desktopDb.delete();
    }
  });

  it('photos[] dizisi içindeki undefined alanları (tag, caption) Firestore yüklemeden önce temizler', async () => {
    const field = makeField('f-photo', 'Fotoğraflı Tarla', '2026-05-01T10:00:00Z');
    await addFields([field], testDb);
    await testDb.field_activities.put({
      id: 'act-photo-1',
      fieldId: field.id,
      activityType: 'observation',
      date: '2026-05-03',
      photos: [
        {
          id: 'p-1',
          dataUrl: 'data:image/jpeg;base64,AAA',
          tag: undefined,
          caption: undefined,
          takenAt: '2026-05-03T10:00:00Z',
        },
      ],
      createdAt: '2026-05-03T10:00:00Z',
      updatedAt: '2026-05-03T10:00:00Z',
    });

    const uploadedActivities: Record<string, unknown>[] = [];
    const mockAdapter: CloudSyncAdapter = {
      fetchCollection: vi.fn().mockResolvedValue([]),
      upsertDocuments: vi.fn(
        async (
          _uid: string,
          colName: string,
          docs: { id: string; data: Record<string, unknown> }[],
        ) => {
          if (colName === 'field_activities') {
            docs.forEach((d) => uploadedActivities.push(d.data));
          }
        },
      ),
      deleteAllUserData: vi.fn().mockResolvedValue(undefined),
    };

    await syncWithFirebase('uid-photo', mockAdapter, testDb, { photoUploader: null });

    expect(uploadedActivities).toHaveLength(1);
    const photos = uploadedActivities[0].photos as Record<string, unknown>[];
    expect(photos).toHaveLength(1);
    expect('tag' in photos[0]).toBe(false);
    expect('caption' in photos[0]).toBe(false);
    expect(photos[0].dataUrl).toBe('data:image/jpeg;base64,AAA');
  });

  it('Faz A: ilk senkronizasyondan sonra artırımlı (Delta) moda geçer, değişmeyen kayıtları tekrar yüklemez ve sadece güncellenenleri çeker', async () => {
    const t0 = new Date('2026-06-01T10:00:00.000Z');
    const t1 = new Date('2026-06-01T10:10:00.000Z');
    const t2 = new Date('2026-06-01T10:20:00.000Z');
    const tAfter8Days = new Date(t2.getTime() + FULL_SYNC_RECONCILE_INTERVAL_MS + 60_000);

    const field1 = makeField('f-delta-1', 'Eski Tarla', '2026-06-01T09:00:00.000Z');
    await addFields([field1], testDb);

    const cloudStore = new Map<string, Map<string, Record<string, unknown>>>();
    const getCol = (colName: string) => {
      let col = cloudStore.get(colName);
      if (!col) {
        col = new Map();
        cloudStore.set(colName, col);
      }
      return col;
    };

    const fetchCalls: { col: string; updatedSince?: string }[] = [];
    const upsertCalls: { col: string; ids: string[] }[] = [];

    const deltaAdapter: CloudSyncAdapter = {
      async fetchCollection(_uid, colName, options) {
        fetchCalls.push({ col: colName, updatedSince: options?.updatedSince });
        const entries = Array.from(getCol(colName).entries()).map(([id, data]) => ({
          id,
          data: { ...data },
        }));
        if (!options?.updatedSince) return entries;
        return entries.filter((e) => {
          const ts = typeof e.data.updatedAt === 'string' ? e.data.updatedAt : '';
          return ts >= options.updatedSince!;
        });
      },
      async upsertDocuments(_uid, colName, docs) {
        upsertCalls.push({ col: colName, ids: docs.map((d) => d.id) });
        const col = getCol(colName);
        for (const d of docs) {
          col.set(d.id, { ...d.data });
        }
      },
      async deleteAllUserData() {
        cloudStore.clear();
      },
    };

    // 1) İlk senkronizasyon: FULL mod, updatedSince gönderilmez
    const r1 = await syncWithFirebase('uid-delta', deltaAdapter, testDb, { now: t0 });
    expect(r1.mode).toBe('full');
    expect(r1.uploadedCount).toBe(1);
    expect(fetchCalls.every((c) => c.updatedSince === undefined)).toBe(true);

    // 2) İkinci senkronizasyon (değişiklik yok): DELTA mod, updatedSince gönderilir, 0 yükleme
    fetchCalls.length = 0;
    upsertCalls.length = 0;
    const r2 = await syncWithFirebase('uid-delta', deltaAdapter, testDb, { now: t1 });
    expect(r2.mode).toBe('delta');
    expect(r2.uploadedCount).toBe(0);
    expect(r2.downloadedCount).toBe(0);
    expect(fetchCalls.every((c) => typeof c.updatedSince === 'string')).toBe(true);
    expect(upsertCalls).toHaveLength(0);

    // 3) Yerelde 1 yeni tarla + bulutta 1 yeni tarla: yalnızca değişenler işlenir, eski tarla tekrar yüklenmez
    const field2Local = makeField('f-delta-2', 'Yeni Yerel Tarla', '2026-06-01T10:15:00.000Z');
    await addFields([field2Local], testDb);

    const field3Remote = makeField('f-delta-3', 'Diğer Cihaz Tarlası', '2026-06-01T10:16:00.000Z');
    getCol('fields').set(field3Remote.id, fieldToFirestoreDoc(field3Remote));

    upsertCalls.length = 0;
    const r3 = await syncWithFirebase('uid-delta', deltaAdapter, testDb, { now: t2 });
    expect(r3.mode).toBe('delta');
    expect(r3.uploadedCount).toBe(1);
    expect(r3.downloadedCount).toBe(1);
    expect(upsertCalls).toEqual([{ col: 'fields', ids: ['f-delta-2'] }]);
    expect((await testDb.fields.get('f-delta-3'))?.customName).toBe('Diğer Cihaz Tarlası');

    // 4) 7 günden uzun süre geçince güvenlik ağı olarak otomatik FULL uzlaştırma yapar
    fetchCalls.length = 0;
    const r4 = await syncWithFirebase('uid-delta', deltaAdapter, testDb, { now: tAfter8Days });
    expect(r4.mode).toBe('full');
    expect(fetchCalls.every((c) => c.updatedSince === undefined)).toBe(true);
  });

  it('Faz A: chunkDocumentsForBatch belgeleri bayt sınırına göre güvenli paketlere böler ve >1 MB tek belgeyi reddeder', () => {
    const bigPayload = 'A'.repeat(400_000); // ~400 KB
    const docs = Array.from({ length: 5 }, (_, i) => ({
      id: `doc-${i}`,
      data: { id: `doc-${i}`, payload: bigPayload },
    }));

    // Adet limiti 450 olsa bile 1 MB bayt sınırında en fazla 2 belge/batch olmalı -> 3 paket (2 + 2 + 1)
    const batches = chunkDocumentsForBatch(docs, 450, 1_000_000, 950_000);
    expect(batches).toHaveLength(3);
    expect(batches.map((b) => b.length)).toEqual([2, 2, 1]);

    // 1 MiB tavanını aşan tek belge Türkçe hata fırlatmalı
    const oversizedDoc = [{ id: 'doc-huge', data: { id: 'doc-huge', payload: 'X'.repeat(1_000_000) } }];
    expect(() => chunkDocumentsForBatch(oversizedDoc)).toThrow(/belge boyut sınırını aşıyor/i);
  });

  it('Faz C: fotoğrafları yerelde activity_photos tablosunda ayrıştırır, bulut eşitlemesinde şeffaf biçimde doldurur ve diğer cihaza yine ayrıştırılmış kaydeder', async () => {
    const mobileDb = testDb;
    const desktopDb = new TarlaMetriDatabase(
      `TarlaMetriPhotoSepDesktop_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
    );
    await desktopDb.open();

    const cloudStore = new Map<string, Map<string, Record<string, unknown>>>();
    const getCol = (colName: string) => {
      let col = cloudStore.get(colName);
      if (!col) {
        col = new Map();
        cloudStore.set(colName, col);
      }
      return col;
    };
    const sharedAdapter: CloudSyncAdapter = {
      async fetchCollection(_uid, colName) {
        return Array.from(getCol(colName).entries()).map(([id, data]) => ({
          id,
          data: { ...data },
        }));
      },
      async upsertDocuments(_uid, colName, docs) {
        const col = getCol(colName);
        for (const d of docs) col.set(d.id, { ...d.data });
      },
      async deleteAllUserData() {
        cloudStore.clear();
      },
    };

    try {
      const field = makeField('f-sep-photo', 'Fotoğraf Ayrım Tarlası', '2026-06-01T10:00:00Z');
      await addFields([field], mobileDb);
      const [created] = await recordFieldActivities(
        {
          fieldIds: [field.id],
          activityType: 'observation',
          date: '2026-06-02',
          notes: 'Çıkış kontrolü',
          photos: [
            {
              id: 'ph-sep-1',
              dataUrl: 'data:image/jpeg;base64,FAZ_C_BLOB_DATA',
              tag: 'Çıkış Durumu',
              takenAt: '2026-06-02T09:00:00Z',
            },
          ],
        },
        mobileDb,
      );

      // Mobilde ana tablo RAM'de hafif (dataUrl boş), blob ayrı tabloda olmalı
      const storedAct = await mobileDb.field_activities.get(created.id);
      expect(storedAct?.photos?.[0].dataUrl).toBe('');
      expect(await mobileDb.activity_photos.count()).toBe(1);

      // Buluta senkronize et -> Firestore belgesine gerçek dataUrl gitmeli (uploader yoksa)
      await syncWithFirebase('uid-sep', sharedAdapter, mobileDb, { photoUploader: null });
      const cloudAct = getCol('field_activities').get(created.id);
      const cloudPhotos = cloudAct?.photos as { dataUrl: string }[];
      expect(cloudPhotos[0].dataUrl).toBe('data:image/jpeg;base64,FAZ_C_BLOB_DATA');

      // Masaüstüne indir -> masaüstünde de ana tablo hafif, blob activity_photos içinde olmalı
      await syncWithFirebase('uid-sep', sharedAdapter, desktopDb, { photoUploader: null });
      const desktopAct = await desktopDb.field_activities.get(created.id);
      expect(desktopAct?.photos?.[0].dataUrl).toBe('');
      const desktopBlob = await desktopDb.activity_photos.get(`${created.id}:ph-sep-1`);
      expect(desktopBlob?.dataUrl).toBe('data:image/jpeg;base64,FAZ_C_BLOB_DATA');
    } finally {
      await desktopDb.delete();
    }
  });

  it('Faz C: harici photoUploader tanımlıysa fotoğrafı nesne deposuna yükleyip Firestore belgesine yalnızca storageUrl yazar', async () => {
    const field = makeField('f-r2', 'R2 Tarlası', '2026-06-01T10:00:00Z');
    await addFields([field], testDb);
    const [created] = await recordFieldActivities(
      {
        fieldIds: [field.id],
        activityType: 'observation',
        date: '2026-06-02',
        photos: [
          {
            id: 'ph-r2-1',
            dataUrl: 'data:image/jpeg;base64,BIG_R2_IMAGE',
            tag: 'Genel Gözlem',
            takenAt: '2026-06-02T09:00:00Z',
          },
        ],
      },
      testDb,
    );

    const uploadedActs: Record<string, unknown>[] = [];
    const mockAdapter: CloudSyncAdapter = {
      fetchCollection: vi.fn().mockResolvedValue([]),
      upsertDocuments: vi.fn(
        async (
          _uid: string,
          colName: string,
          docs: { id: string; data: Record<string, unknown> }[],
        ) => {
          if (colName === 'field_activities') {
            docs.forEach((d) => uploadedActs.push(d.data));
          }
        },
      ),
      deleteAllUserData: vi.fn().mockResolvedValue(undefined),
    };

    const uploadPhotoSpy = vi
      .fn()
      .mockResolvedValue('https://cdn.example.com/tarlametri/ph-r2-1.jpg');

    await syncWithFirebase('uid-r2', mockAdapter, testDb, {
      photoUploader: { uploadPhoto: uploadPhotoSpy },
    });

    expect(uploadPhotoSpy).toHaveBeenCalledTimes(1);
    const syncedPhotos = uploadedActs[0].photos as { dataUrl: string; storageUrl?: string }[];
    expect(syncedPhotos[0].storageUrl).toBe('https://cdn.example.com/tarlametri/ph-r2-1.jpg');
    expect(syncedPhotos[0].dataUrl).toBe('');

    // Yerel üstveri kaydı da storageUrl bilgisini saklamalı
    const localUpdated = await testDb.field_activities.get(created.id);
    expect(localUpdated?.photos?.[0].storageUrl).toBe(
      'https://cdn.example.com/tarlametri/ph-r2-1.jpg',
    );
  });

  it('Faz C: tam eşitleme sırasında 90 günden eski bulut tombstone kayıtlarını temizler, yenilerini korur', async () => {
    const now = new Date('2026-06-15T12:00:00.000Z');
    const oldDeletedAt = '2026-02-01T10:00:00.000Z'; // > 90 gün önce
    const recentDeletedAt = '2026-06-10T10:00:00.000Z'; // 5 gün önce

    const deleteDocsSpy = vi.fn().mockResolvedValue(undefined);
    const mockAdapter: CloudSyncAdapter = {
      fetchCollection: vi.fn(async (_uid, colName) => {
        if (colName === 'fields') {
          return [
            {
              id: 'tomb-old',
              data: {
                id: 'tomb-old',
                _deleted: true,
                deletedAt: oldDeletedAt,
                updatedAt: oldDeletedAt,
              },
            },
            {
              id: 'tomb-recent',
              data: {
                id: 'tomb-recent',
                _deleted: true,
                deletedAt: recentDeletedAt,
                updatedAt: recentDeletedAt,
              },
            },
          ];
        }
        return [];
      }),
      upsertDocuments: vi.fn().mockResolvedValue(undefined),
      deleteDocuments: deleteDocsSpy,
      deleteAllUserData: vi.fn().mockResolvedValue(undefined),
    };

    const res = await syncWithFirebase('uid-prune', mockAdapter, testDb, {
      forceFullSync: true,
      now,
    });

    expect(res.prunedTombstonesCount).toBe(1);
    expect(deleteDocsSpy).toHaveBeenCalledTimes(1);
    expect(deleteDocsSpy).toHaveBeenCalledWith('uid-prune', 'fields', ['tomb-old']);
  });

  it('Faz 1 (P0-1): farklı kullanıcı (uid) giriş yaptığında önceki hesabın yerel verilerini yeni hesaba sızdırmadan temizler', async () => {
    const cloudByUser = new Map<string, Map<string, Map<string, Record<string, unknown>>>>();
    const getCol = (uid: string, col: string) => {
      if (!cloudByUser.has(uid)) cloudByUser.set(uid, new Map());
      const u = cloudByUser.get(uid)!;
      if (!u.has(col)) u.set(col, new Map());
      return u.get(col)!;
    };
    const multiUserAdapter: CloudSyncAdapter = {
      async fetchCollection(uid, col) {
        return Array.from(getCol(uid, col).entries()).map(([id, data]) => ({
          id,
          data: { ...data },
        }));
      },
      async upsertDocuments(uid, col, docs) {
        const m = getCol(uid, col);
        docs.forEach((d) => m.set(d.id, { ...d.data }));
      },
      async deleteAllUserData(uid) {
        cloudByUser.delete(uid);
      },
    };

    await addFields(
      [makeField('secret-a', 'Kullanıcı A Gizli Tarla', '2026-05-01T10:00:00Z')],
      testDb,
    );
    await syncWithFirebase('uid-user-a', multiUserAdapter, testDb, { photoUploader: null });
    expect(getCol('uid-user-a', 'fields').has('secret-a')).toBe(true);

    // Kullanıcı B aynı cihazda giriş yaptığında Kullanıcı A'nın verisi B'ye asla yüklenmemeli
    await syncWithFirebase('uid-user-b', multiUserAdapter, testDb, { photoUploader: null });
    expect(getCol('uid-user-b', 'fields').size).toBe(0);
    expect(await testDb.fields.count()).toBe(0);
  });

  it('Faz 1 (P0-2): oturum 4 dakikadan eskiyse Hesabı Sil bulut verisini veya R2 fotoğraflarını silmeden reddeder', async () => {
    const deleteAllSpy = vi.fn().mockResolvedValue(undefined);
    const deleteR2Spy = vi.fn().mockResolvedValue(undefined);
    const deleteUserSpy = vi.fn().mockResolvedValue(undefined);
    const mockAdapter: CloudSyncAdapter = {
      fetchCollection: vi.fn().mockResolvedValue([]),
      upsertDocuments: vi.fn().mockResolvedValue(undefined),
      deleteAllUserData: deleteAllSpy,
    };

    const staleAuthUser = {
      uid: 'uid-stale',
      email: 'eski@tarlametri.com',
      getIdTokenResult: vi.fn().mockResolvedValue({
        authTime: new Date(Date.now() - 10 * 60 * 1000).toISOString(),
      }),
    } as unknown as User;

    await expect(
      deleteCloudAccount(staleAuthUser, mockAdapter, testDb, deleteUserSpy, {
        uploadPhoto: vi.fn(),
        deleteAllUserPhotos: deleteR2Spy,
      }),
    ).rejects.toThrow(/çıkış yapıp tekrar giriş/i);

    expect(deleteR2Spy).not.toHaveBeenCalled();
    expect(deleteAllSpy).not.toHaveBeenCalled();
    expect(deleteUserSpy).not.toHaveBeenCalled();
  });

  it('Faz 1 (P0-5): R2 fotoğraf yüklemesi sürerken silinen işlem yerelde dirilmez ve buluta yüklenmez', async () => {
    const field = makeField('f-r2-race', 'Yarış Tarlası', '2026-06-01T10:00:00Z');
    await addFields([field], testDb);
    const [act] = await recordFieldActivities(
      {
        fieldIds: [field.id],
        activityType: 'observation',
        date: '2026-06-02',
        photos: [
          {
            id: 'ph-race-1',
            dataUrl: 'data:image/jpeg;base64,RACE_BLOB',
            takenAt: '2026-06-02T10:00:00Z',
          },
        ],
      },
      testDb,
    );

    let markStarted!: () => void;
    const started = new Promise<void>((r) => {
      markStarted = r;
    });
    let finishUpload!: () => void;
    const gate = new Promise<void>((r) => {
      finishUpload = r;
    });

    const uploadedActivityIds: string[] = [];
    const mockAdapter: CloudSyncAdapter = {
      fetchCollection: vi.fn().mockResolvedValue([]),
      upsertDocuments: vi.fn(
        async (
          _uid: string,
          colName: string,
          docs: { id: string; data: Record<string, unknown> }[],
        ) => {
          if (colName === 'field_activities') {
            docs.forEach((d) => uploadedActivityIds.push(d.id));
          }
        },
      ),
      deleteAllUserData: vi.fn().mockResolvedValue(undefined),
    };

    const syncTask = syncWithFirebase('uid-race', mockAdapter, testDb, {
      photoUploader: {
        async uploadPhoto() {
          markStarted();
          await gate;
          return 'https://cdn.example.com/photos/ph-race-1.jpg';
        },
      },
    });

    await started;
    await deleteFieldActivity(act.id, testDb);
    finishUpload();
    await syncTask;

    expect(await testDb.field_activities.get(act.id)).toBeUndefined();
    expect(uploadedActivityIds).not.toContain(act.id);
  });

  it('Faz 1 (P0-6): bulutta tek bir bozuk geometryJson belgesi olsa bile diğer belgelerin eşitlemesini çökertmez', async () => {
    const validField = makeField('f-ok-cloud', 'Sağlam Tarla', '2026-06-02T10:00:00Z');
    const mockAdapter: CloudSyncAdapter = {
      fetchCollection: vi.fn(async (_uid, colName) => {
        if (colName === 'fields') {
          return [
            {
              id: 'f-corrupt-cloud',
              data: {
                id: 'f-corrupt-cloud',
                customName: 'Bozuk',
                geometryJson: '{truncated',
                createdAt: '2026-06-01T10:00:00Z',
                updatedAt: '2026-06-01T10:00:00Z',
              },
            },
            { id: validField.id, data: fieldToFirestoreDoc(validField) },
          ];
        }
        return [];
      }),
      upsertDocuments: vi.fn().mockResolvedValue(undefined),
      deleteAllUserData: vi.fn().mockResolvedValue(undefined),
    };

    const res = await syncWithFirebase('uid-corrupt-ok', mockAdapter, testDb, {
      photoUploader: null,
    });
    expect(res.downloadedCount).toBe(1);
    expect(await testDb.fields.get('f-ok-cloud')).toBeDefined();
    expect(await testDb.fields.get('f-corrupt-cloud')).toBeUndefined();
  });

  it('Faz 2 (P1-2): çok sayıda fotoğraflı işlemde eşzamanlı R2 yüklemesini 3 ile sınırlar; tek bozuk fotoğraf diğer koleksiyonları engellemez', async () => {
    const field = makeField('f-conc', 'Eşzamanlılık Tarlası', '2026-06-01T10:00:00Z');
    await addFields([field], testDb);

    // 10 fotoğraflı işlem + 1 finans kaydı oluştur
    for (let i = 0; i < 10; i += 1) {
      await recordFieldActivities(
        {
          fieldIds: [field.id],
          activityType: 'observation',
          date: '2026-06-02',
          notes: `Gözlem ${i + 1}`,
          photos: [
            {
              id: `ph-conc-${i}-a`,
              dataUrl: 'data:image/jpeg;base64,AAA',
              tag: 'Genel Gözlem',
              takenAt: '2026-06-02T08:00:00Z',
            },
            {
              id: `ph-conc-${i}-b`,
              dataUrl: 'data:image/jpeg;base64,BBB',
              tag: 'Genel Gözlem',
              takenAt: '2026-06-02T08:01:00Z',
            },
          ],
        },
        testDb,
      );
    }
    await testDb.financial_records.put({
      id: 'fin-after-photo',
      fieldId: field.id,
      recordType: 'expense',
      category: 'Gübre',
      date: '2026-06-02',
      amountTry: 5000,
      createdAt: '2026-06-02T09:00:00Z',
      updatedAt: '2026-06-02T09:00:00Z',
    });

    const uploadedByCol = new Map<string, string[]>();
    const mockAdapter: CloudSyncAdapter = {
      fetchCollection: vi.fn().mockResolvedValue([]),
      upsertDocuments: vi.fn(
        async (
          _uid: string,
          colName: string,
          docs: { id: string; data: Record<string, unknown> }[],
        ) => {
          const list = uploadedByCol.get(colName) ?? [];
          list.push(...docs.map((d) => d.id));
          uploadedByCol.set(colName, list);
        },
      ),
      deleteAllUserData: vi.fn().mockResolvedValue(undefined),
    };

    let activeUploads = 0;
    let peakUploads = 0;

    await expect(
      syncWithFirebase('uid-conc', mockAdapter, testDb, {
        photoUploader: {
          async uploadPhoto(req) {
            activeUploads += 1;
            peakUploads = Math.max(peakUploads, activeUploads);
            await new Promise((r) => setTimeout(r, 8));
            activeUploads -= 1;
            if (req.photoId === 'ph-conc-4-a') {
              throw new Error('R2 geçici ağ hatası');
            }
            return `https://cdn.example.com/${req.photoId}.jpg`;
          },
        },
      }),
    ).rejects.toThrow(/1 kayıt yüklenemedi/i);

    // Eşzamanlı yükleme tavanı asla PHOTO_SYNC_CONCURRENCY (3) değerini aşmamalı
    expect(peakUploads).toBeGreaterThan(0);
    expect(peakUploads).toBeLessThanOrEqual(PHOTO_SYNC_CONCURRENCY);

    // 9 sağlam işlem VE field_activities sonrası gelen financial_records yine de başarıyla eşitlenmiş olmalı!
    expect(uploadedByCol.get('field_activities')).toHaveLength(9);
    expect(uploadedByCol.get('financial_records')).toEqual(['fin-after-photo']);
  });

  it('Faz 2 (P1-6): 30 dakikalık DELTA_SYNC_OVERLAP_MS sayesinde 15 dk saat sapmalı diğer cihaz kaydını kaçırmaz', async () => {
    expect(DELTA_SYNC_OVERLAP_MS).toBeGreaterThanOrEqual(30 * 60 * 1000);

    const t0 = new Date('2026-06-01T10:00:00.000Z');
    const t1 = new Date('2026-06-01T10:05:00.000Z');
    const cloudFields = new Map<string, Record<string, unknown>>();

    const adapter: CloudSyncAdapter = {
      async fetchCollection(_uid, colName, options) {
        if (colName !== 'fields') return [];
        const entries = Array.from(cloudFields.entries()).map(([id, data]) => ({ id, data }));
        if (!options?.updatedSince) return entries;
        return entries.filter((e) => String(e.data.updatedAt) >= options.updatedSince!);
      },
      async upsertDocuments(_uid, colName, docs) {
        if (colName === 'fields') {
          docs.forEach((d) => cloudFields.set(d.id, d.data));
        }
      },
      async deleteAllUserData() {
        cloudFields.clear();
      },
    };

    // İlk tam eşitleme 10:00'da
    await syncWithFirebase('uid-skew', adapter, testDb, { now: t0, photoUploader: null });

    // Saati 15 dk geri olan ikinci cihaz 10:02'de yazdı ama updatedAt 09:47 damgalandı
    const skewedField = makeField('f-skew-1', 'Geri Saatli Cihaz Tarlası', '2026-06-01T09:47:00.000Z');
    cloudFields.set(skewedField.id, fieldToFirestoreDoc(skewedField));

    const res = await syncWithFirebase('uid-skew', adapter, testDb, {
      now: t1,
      photoUploader: null,
    });
    expect(res.mode).toBe('delta');
    expect(res.downloadedCount).toBe(1);
    expect((await testDb.fields.get('f-skew-1'))?.customName).toBe('Geri Saatli Cihaz Tarlası');
  });
});
