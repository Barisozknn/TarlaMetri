import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import {
  TarlaMetriDatabase,
  addFields,
  recordFieldActivities,
  saveSoilAnalysis,
  startNewCropSeason,
} from '../db/database';
import type { Field } from '../types';
import {
  clearAllLocalData,
  exportDatabaseBackup,
  parseAndValidateBackup,
  restoreDatabaseBackup,
} from './backupService';

function sampleField(id: string, name: string): Field {
  return {
    id,
    customName: name,
    ownershipType: 'own',
    currentCrop: 'Buğday',
    color: '#eab308',
    calculatedAreaDekar: 42.5,
    tkgmInfo: { il: 'Konya', ilce: 'Çumra', ada: '142', parsel: '18' },
    geometry: {
      type: 'Polygon',
      coordinates: [
        [
          [32.7745, 37.5712],
          [32.7771, 37.5712],
          [32.7771, 37.5729],
          [32.7745, 37.5729],
          [32.7745, 37.5712],
        ],
      ],
    },
    center: [32.7758, 37.57205],
    createdAt: '2026-01-01T00:00:00Z',
    updatedAt: '2026-01-01T00:00:00Z',
  };
}

describe('backupService — .tarlametri.json Yedekleme ve Geri Yükleme Bütünlük Testleri', () => {
  let testDb: TarlaMetriDatabase;

  beforeEach(async () => {
    const dbName = `TarlaMetriBackupTest_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
    testDb = new TarlaMetriDatabase(dbName);
    await testDb.open();
  });

  afterEach(async () => {
    await testDb.delete();
  });

  it('tüm tarla geometrileri, sezonlar, işlemler ve toprak analizlerini %100 eksiksiz yedekler ve geri yükler', async () => {
    await addFields([sampleField('f-1', 'Dere Boyu Tarla')], testDb);
    await startNewCropSeason(
      {
        fieldId: 'f-1',
        seasonLabel: '2025-2026 Sezonu',
        cropName: 'Buğday',
        plantingDate: '2025-10-18',
      },
      testDb,
    );
    await recordFieldActivities(
      {
        fieldIds: ['f-1'],
        activityType: 'fertilizer',
        date: '2026-03-10',
        fertilizer: {
          fertilizerType: 'Üre (%46 N)',
          amount: 25,
          amountMode: 'perDekar',
          unit: 'kg',
        },
      },
      testDb,
    );
    await saveSoilAnalysis(
      {
        fieldId: 'f-1',
        analysisDate: '2026-02-20',
        ph: 7.2,
        organicMatterPercent: 1.8,
      },
      testDb,
    );

    // 1. Dışa aktar
    const backup = await exportDatabaseBackup(testDb);
    const serialized = JSON.stringify(backup);

    // 2. Tüm veritabanını sıfırla
    await clearAllLocalData(testDb);
    expect(await testDb.fields.count()).toBe(0);
    expect(await testDb.crop_seasons.count()).toBe(0);
    expect(await testDb.field_activities.count()).toBe(0);
    expect(await testDb.soil_analyses.count()).toBe(0);

    // 3. Geri yükle
    const summary = await restoreDatabaseBackup(serialized, 'replace', testDb);
    expect(summary).toEqual({
      fieldsCount: 1,
      seasonsCount: 1,
      activitiesCount: 2, // ekim + gübreleme
      soilAnalysesCount: 1,
      financialRecordsCount: 0,
      mode: 'replace',
    });

    const restoredField = await testDb.fields.get('f-1');
    expect(restoredField?.customName).toBe('Dere Boyu Tarla');
    expect(restoredField?.geometry).toEqual(sampleField('f-1', 'Dere Boyu Tarla').geometry);
    expect(await testDb.soil_analyses.count()).toBe(1);
  });

  it('bozuk veya geçersiz yedek dosyasını reddeder ve mevcut veritabanını hiç bozmaz', async () => {
    await addFields([sampleField('f-safe', 'Korunan Tarla')], testDb);

    await expect(
      restoreDatabaseBackup('{bozuk json', 'replace', testDb),
    ).rejects.toThrow(/geçerli bir JSON formatında değil/i);

    await expect(
      restoreDatabaseBackup(
        JSON.stringify({ format: 'baska-uygulama', version: 1, data: {} }),
        'replace',
        testDb,
      ),
    ).rejects.toThrow(/TarlaMetri yedek dosyası/i);

    expect(() =>
      parseAndValidateBackup(
        JSON.stringify({
          format: 'tarlametri-backup',
          version: 1,
          exportedAt: '2026-01-01T00:00:00Z',
          data: {
            fields: [{ id: 'bad', customName: 'Bozuk', geometry: { type: 'Point' } }],
            crop_seasons: [],
            field_activities: [],
            soil_analyses: [],
          },
        }),
      ),
    ).toThrow(/bozuk geometri/i);

    // Mevcut tarla kesinlikle korunmuş olmalı
    const stillThere = await testDb.fields.get('f-safe');
    expect(stillThere?.customName).toBe('Korunan Tarla');
  });

  it('birleştirme (merge) modunda mevcut kayıtları silmeden yeni yedek kayıtlarını ekler', async () => {
    await addFields([sampleField('f-existing', 'Mevcut Tarla')], testDb);

    const incomingBackup = JSON.stringify({
      format: 'tarlametri-backup',
      version: 1,
      exportedAt: '2026-04-01T00:00:00Z',
      data: {
        fields: [sampleField('f-new', 'Yedekten Gelen Tarla')],
        crop_seasons: [],
        field_activities: [],
        soil_analyses: [],
      },
    });

    await restoreDatabaseBackup(incomingBackup, 'merge', testDb);
    expect(await testDb.fields.count()).toBe(2);
    expect(await testDb.fields.get('f-existing')).toBeDefined();
    expect(await testDb.fields.get('f-new')).toBeDefined();
  });

  it('Faz C: yedek dışa aktarırken ayrıştırılmış fotoğrafları yedeğe dahil eder, geri yüklerken tekrar activity_photos tablosuna ayırır', async () => {
    await addFields([sampleField('f-photo-bk', 'Fotoğraflı Yedek Tarlası')], testDb);
    const [act] = await recordFieldActivities(
      {
        fieldIds: ['f-photo-bk'],
        activityType: 'observation',
        date: '2026-06-05',
        photos: [
          {
            id: 'bk-ph-1',
            dataUrl: 'data:image/jpeg;base64,BACKUP_PHOTO_BLOB',
            tag: 'Hasat',
            takenAt: '2026-06-05T10:00:00Z',
          },
        ],
      },
      testDb,
    );

    // Dışa aktarılan yedek gerçek Base64 verisini içermeli (taşınabilirlik için)
    const exported = await exportDatabaseBackup(testDb);
    expect(exported.data.field_activities[0].photos?.[0].dataUrl).toBe(
      'data:image/jpeg;base64,BACKUP_PHOTO_BLOB',
    );

    await clearAllLocalData(testDb);
    expect(await testDb.activity_photos.count()).toBe(0);

    // Geri yükleyince ana tablo hafif, blob tekrar activity_photos içinde olmalı
    await restoreDatabaseBackup(JSON.stringify(exported), 'replace', testDb);
    const restoredAct = await testDb.field_activities.get(act.id);
    expect(restoredAct?.photos?.[0].dataUrl).toBe('');
    const restoredBlob = await testDb.activity_photos.get(`${act.id}:bk-ph-1`);
    expect(restoredBlob?.dataUrl).toBe('data:image/jpeg;base64,BACKUP_PHOTO_BLOB');
  });
});
