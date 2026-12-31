import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import type { Field } from '../types';
import type { PolygonGeometry } from '../types/geojson';
import {
  TarlaMetriDatabase,
  addFields,
  deleteCropSeason,
  deleteFieldActivity,
  deleteFieldCascade,
  deleteSoilAnalysis,
  mergeSplitFieldsRecord,
  migrateInlineActivityPhotos,
  migrateLegacyLocalStorageFields,
  reconcileFieldSeasonsIntegrity,
  recordFieldActivities,
  recordHarvestActivity,
  saveSoilAnalysis,
  splitFieldRecord,
  startNewCropSeason,
  updateFieldActivity,
  updateFieldRecord,
} from './database';

function makeField(id: string, name: string): Field {
  return {
    id,
    customName: name,
    ownershipType: 'own',
    color: '#f59e0b',
    calculatedAreaDekar: 42.5,
    geometry: {
      type: 'Polygon',
      coordinates: [
        [
          [32.5, 37.87],
          [32.502, 37.87],
          [32.502, 37.872],
          [32.5, 37.872],
          [32.5, 37.87],
        ],
      ],
    },
    center: [32.501, 37.871],
    createdAt: '2026-01-01T00:00:00Z',
    updatedAt: '2026-01-01T00:00:00Z',
  };
}

describe('TarlaMetriDatabase (Dexie.js / IndexedDB) Entegrasyon Testleri', () => {
  let testDb: TarlaMetriDatabase;
  let dbName: string;

  beforeEach(async () => {
    dbName = `TarlaMetriTest_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
    testDb = new TarlaMetriDatabase(dbName);
    await testDb.open();
  });

  afterEach(async () => {
    await testDb.delete();
  });

  it('tarla ekleme, güncelleme ve veritabanı yeniden açılışında kalıcılık sağlar', async () => {
    const field = makeField('f-1', 'Dere Boyu Tarla');
    await addFields([field], testDb);

    await updateFieldRecord({ ...field, customName: 'Köy Önü Tarla' }, testDb);

    // Kapatıp aynı isimle yeniden açarak kalıcılığı (F5 simülasyonu) doğrula
    testDb.close();
    const reopened = new TarlaMetriDatabase(dbName);
    await reopened.open();

    const stored = await reopened.fields.get('f-1');
    expect(stored?.customName).toBe('Köy Önü Tarla');
    expect(stored?.calculatedAreaDekar).toBe(42.5);
    reopened.close();
  });

  it('yeni ekim dönemi başlatır, önceki aktif sezonu arşivler ve otomatik ekim işlemi kaydeder', async () => {
    const field = makeField('f-2', 'Üst Tarla');
    await addFields([field], testDb);

    const firstSeason = await startNewCropSeason(
      {
        fieldId: 'f-2',
        seasonLabel: '2025-2026 Sezonu',
        cropName: 'Buğday',
        variety: 'Espereria',
        plantingDate: '2025-10-18',
        seedAmountKgPerDekar: 22,
      },
      testDb,
    );

    expect(firstSeason.status).toBe('active');
    let updatedField = await testDb.fields.get('f-2');
    expect(updatedField?.currentCrop).toBe('Buğday');

    // İkinci sezonu özel ürünle başlat
    const secondSeason = await startNewCropSeason(
      {
        fieldId: 'f-2',
        seasonLabel: '2026-2027 Sezonu',
        cropName: 'Lavanta',
        plantingDate: '2026-10-12',
      },
      testDb,
    );

    const reloadedFirst = await testDb.crop_seasons.get(firstSeason.id);
    expect(reloadedFirst?.status).toBe('harvested');
    expect(secondSeason.status).toBe('active');

    updatedField = await testDb.fields.get('f-2');
    expect(updatedField?.currentCrop).toBe('Lavanta');

    // Her iki ekim için otomatik planting aktivitesi oluşmuş olmalı
    const activities = await testDb.field_activities
      .where('fieldId')
      .equals('f-2')
      .toArray();
    expect(activities).toHaveLength(2);
    expect(activities.every((a) => a.activityType === 'planting')).toBe(true);
  });

  it('tarla silindiğinde bağlı sezon, işlem ve toprak analizlerini atomik olarak temizler', async () => {
    const field = makeField('f-3', 'Silinecek Tarla');
    await addFields([field], testDb);

    await startNewCropSeason(
      {
        fieldId: 'f-3',
        seasonLabel: '2026-2027 Sezonu',
        cropName: 'Ayçiçeği',
        plantingDate: '2026-04-10',
      },
      testDb,
    );

    await testDb.soil_analyses.put({
      id: 'soil-1',
      fieldId: 'f-3',
      analysisDate: '2026-03-01',
      ph: 7.2,
      createdAt: '2026-03-01T00:00:00Z',
      updatedAt: '2026-03-01T00:00:00Z',
    });

    await deleteFieldCascade('f-3', testDb);

    expect(await testDb.fields.count()).toBe(0);
    expect(await testDb.crop_seasons.count()).toBe(0);
    expect(await testDb.field_activities.count()).toBe(0);
    expect(await testDb.soil_analyses.count()).toBe(0);
  });

  it('aktif sezon silindiğinde bağlı işlemleri temizler ve tarlanın ekili ürününü sıfırlar', async () => {
    await addFields([makeField('f-4', 'Test Tarla')], testDb);
    const season = await startNewCropSeason(
      {
        fieldId: 'f-4',
        seasonLabel: '2026-2027 Sezonu',
        cropName: 'Yonca',
        plantingDate: '2026-03-15',
      },
      testDb,
    );

    await deleteCropSeason(season.id, testDb);

    expect(await testDb.crop_seasons.count()).toBe(0);
    expect(await testDb.field_activities.count()).toBe(0);
    const field = await testDb.fields.get('f-4');
    expect(field?.currentCrop).toBeUndefined();
  });

  it('eski localStorage kayıtlarını IndexedDB veritabanına aktarır ve temizler', async () => {
    window.localStorage.setItem(
      'tarlametri_fields_v1',
      JSON.stringify([makeField('legacy-1', 'Eski Tarla')]),
    );

    const migratedCount = await migrateLegacyLocalStorageFields(testDb);
    expect(migratedCount).toBe(1);
    expect(await testDb.fields.get('legacy-1')).toBeDefined();
    expect(window.localStorage.getItem('tarlametri_fields_v1')).toBeNull();
  });

  it('Ekim -> Toplu Gübreleme -> İlaçlama -> Hasat yaşam döngüsünü işler ve sezonu arşivler', async () => {
    const f1 = { ...makeField('life-1', 'Tarla 1'), calculatedAreaDekar: 40 };
    const f2 = { ...makeField('life-2', 'Tarla 2'), calculatedAreaDekar: 60 };
    await addFields([f1, f2], testDb);

    // 1. Ekim
    const season = await startNewCropSeason(
      {
        fieldId: 'life-1',
        seasonLabel: '2025-2026 Sezonu',
        cropName: 'Buğday',
        plantingDate: '2025-10-15',
      },
      testDb,
    );

    // 2. İki tarlaya toplu 2000 kg Üre gübresi dağıtımı (40 da -> 800 kg, 60 da -> 1200 kg)
    const fertActivities = await recordFieldActivities(
      {
        fieldIds: ['life-1', 'life-2'],
        activityType: 'fertilizer',
        date: '2026-03-10',
        cost: 30000,
        fertilizer: {
          fertilizerType: 'Üre (%46 N)',
          applicationStage: 'Üst Gübreleme',
          amount: 2000,
          amountMode: 'total',
          unit: 'kg',
        },
      },
      testDb,
    );
    expect(fertActivities).toHaveLength(2);
    expect(fertActivities[0].fertilizerDetails?.totalAmount).toBe(800);
    expect(fertActivities[0].fertilizerDetails?.amountPerDekar).toBe(20);
    expect(fertActivities[1].fertilizerDetails?.totalAmount).toBe(1200);
    expect(fertActivities[1].cost).toBe(18000);

    // Maliyetli gübreleme kaydı otomatik olarak 2 finans gideri oluşturmuş olmalı
    const autoFinanceRecords = await testDb.financial_records.toArray();
    expect(autoFinanceRecords).toHaveLength(2);
    expect(autoFinanceRecords.reduce((s, r) => s + r.amountTry, 0)).toBe(30000);

    // 3. İlaçlama (PHI 14 gün)
    const pestActivities = await recordFieldActivities(
      {
        fieldIds: ['life-1'],
        activityType: 'pesticide',
        date: '2026-05-01',
        pesticide: {
          productName: 'Tilt',
          category: 'Fungusit (Mantar / Pas İlacı)',
          targetPest: 'Sarı Pas',
          dosagePerDekar: '50 ml/da',
          phiDays: 14,
        },
      },
      testDb,
    );
    expect(pestActivities[0].pesticideDetails?.phiDays).toBe(14);
    expect(pestActivities[0].seasonId).toBe(season.id);

    // 4. Hasat -> Sezon otomatik "harvested" olmalı ve 550 kg/da kaydedilmeli
    const harvestRes = await recordHarvestActivity(
      {
        fieldId: 'life-1',
        harvestDate: '2026-06-25',
        amount: 22,
        unit: 'ton',
        moistureOrQuality: '%12 nem',
      },
      testDb,
    );

    expect(harvestRes).not.toBeNull();
    expect(harvestRes?.season.id).toBe(season.id);
    expect(harvestRes?.season.status).toBe('harvested');
    expect(harvestRes?.season.totalYieldKg).toBe(22000);
    expect(harvestRes?.season.yieldPerDekarKg).toBe(550);
    expect(harvestRes?.activity.harvestDetails?.yieldPerDekarKg).toBe(550);
  });

  it('hasat kg satış fiyatı girildiğinde otomatik gelir oluşturur ve düzenlemede senkronize eder', async () => {
    const f1 = { ...makeField('rev-1', 'Tosba Çayırı'), calculatedAreaDekar: 10, currentCrop: 'Buğday' };
    await addFields([f1], testDb);

    await startNewCropSeason(
      {
        fieldId: 'rev-1',
        seasonLabel: '2025-2026 Sezonu',
        cropName: 'Buğday',
        plantingDate: '2025-10-20',
      },
      testDb,
    );

    const res = await recordHarvestActivity(
      {
        fieldId: 'rev-1',
        harvestDate: '2026-07-10',
        amount: 5000,
        unit: 'kg',
        salePricePerKgTry: 11.5,
        cost: 4000,
        notes: 'TMO teslim edildi',
      },
      testDb,
    );

    expect(res).not.toBeNull();
    expect(res?.activity.harvestDetails?.salePricePerKgTry).toBe(11.5);
    expect(res?.activity.harvestDetails?.totalRevenueTry).toBe(57500);
    expect(res?.season.totalRevenueTry).toBe(57500);

    // Hem gider (4000 TL) hem gelir (57500 TL) finans kaydı otomatik oluşmalı
    const finBefore = await testDb.financial_records
      .where('activityId')
      .equals(res!.activity.id)
      .toArray();
    expect(finBefore).toHaveLength(2);
    const incomeBefore = finBefore.find((r) => r.recordType === 'income');
    const expenseBefore = finBefore.find((r) => r.recordType === 'expense');
    expect(incomeBefore?.amountTry).toBe(57500);
    expect(incomeBefore?.unitPriceTry).toBe(11.5);
    expect(expenseBefore?.amountTry).toBe(4000);

    // İşlemi düzenle: miktarı 6000 kg, fiyatı 12 TL/kg, notu güncelle, maliyeti kaldır
    const updated = await updateFieldActivity(
      {
        id: res!.activity.id,
        fieldId: 'rev-1',
        activityType: 'harvest',
        date: '2026-07-12',
        notes: 'Peşin satıldı',
        harvest: {
          amount: 6000,
          unit: 'kg',
          salePricePerKgTry: 12,
          moistureOrQuality: '%11 nem',
        },
      },
      testDb,
    );

    expect(updated?.harvestDetails?.totalYieldKg).toBe(6000);
    expect(updated?.harvestDetails?.yieldPerDekarKg).toBe(600);
    expect(updated?.harvestDetails?.totalRevenueTry).toBe(72000);
    expect(updated?.notes).toBe('Peşin satıldı');
    expect(updated?.cost).toBeUndefined();

    // Finans kayıtları: gider silinmiş, gelir aynı id ile 72000 TL olarak güncellenmiş olmalı
    const finAfter = await testDb.financial_records
      .where('activityId')
      .equals(res!.activity.id)
      .toArray();
    expect(finAfter).toHaveLength(1);
    expect(finAfter[0].id).toBe(incomeBefore?.id);
    expect(finAfter[0].amountTry).toBe(72000);
    expect(finAfter[0].unitPriceTry).toBe(12);

    // Bağlı sezon da güncellenmiş olmalı
    const updatedSeason = await testDb.crop_seasons.get(res!.season.id);
    expect(updatedSeason?.totalYieldKg).toBe(6000);
    expect(updatedSeason?.totalRevenueTry).toBe(72000);
  });

  it('kiralık (ortaklık) tarlada hasat kaydında tarla sahibi payını hesaplar ve otomatik Kira (İcar) gideri oluşturur', async () => {
    const rentedField: Field = {
      ...makeField('rent-1', 'Kiralık Çayır'),
      ownershipType: 'rented',
      calculatedAreaDekar: 20,
      currentCrop: 'Buğday',
      leaseInfo: {
        leaseType: 'crop_share',
        landlordSharePercent: 25,
        landlordName: 'Hasan Ağa',
      },
    };
    await addFields([rentedField], testDb);

    const res = await recordHarvestActivity(
      {
        fieldId: 'rent-1',
        harvestDate: '2026-07-15',
        amount: 10000,
        unit: 'kg',
        salePricePerKgTry: 12,
        cost: 5000,
      },
      testDb,
    );

    expect(res?.activity.harvestDetails?.landlordShareKg).toBe(2500);
    expect(res?.activity.harvestDetails?.landlordShareTry).toBe(30000);
    expect(res?.activity.harvestDetails?.farmerNetYieldKg).toBe(7500);
    expect(res?.activity.harvestDetails?.farmerNetRevenueTry).toBe(90000);

    const finRecords = await testDb.financial_records
      .where('activityId')
      .equals(res!.activity.id)
      .toArray();
    // 1 gelir (120000 TL) + 1 biçerdöver gideri (5000 TL) + 1 Kira (İcar) gideri (30000 TL)
    expect(finRecords).toHaveLength(3);
    const rentExpense = finRecords.find((r) => r.category === 'Kira (İcar)');
    expect(rentExpense?.amountTry).toBe(30000);
    expect(rentExpense?.counterparty).toBe('Hasan Ağa');
  });

  it('ekim kaydında ekim giderini (Ekim / Tohum), taban gübresini (Gübre) kaydeder ve geçmiş sezon girilince güncel ürünü değiştirmez', async () => {
    const field = makeField('ekim-1', 'Kışla Tarlası');
    field.calculatedAreaDekar = 25;
    await addFields([field], testDb);

    // 1) Güncel 2026-2027 Buğday ekimi + ekim gideri + taban gübresi
    const newSeason = await startNewCropSeason(
      {
        fieldId: 'ekim-1',
        seasonLabel: '2026-2027 Sezonu',
        cropName: 'Buğday',
        plantingDate: '2026-10-20',
        seedAmountKgPerDekar: 22,
        plantingCost: 14000,
        baseFertilizer: {
          fertilizerType: 'DAP (18-46-0)',
          amount: 20,
          amountMode: 'perDekar',
          unit: 'kg',
          cost: 18500,
        },
      },
      testDb,
    );
    expect(newSeason.status).toBe('active');

    const acts = await testDb.field_activities
      .where('fieldId')
      .equals('ekim-1')
      .toArray();
    expect(acts).toHaveLength(2);
    expect(acts.find((a) => a.activityType === 'planting')?.cost).toBe(14000);
    const fertAct = acts.find((a) => a.activityType === 'fertilizer');
    expect(fertAct?.fertilizerDetails?.fertilizerType).toBe('DAP (18-46-0)');
    expect(fertAct?.fertilizerDetails?.totalAmount).toBe(500);
    expect(fertAct?.fertilizerDetails?.applicationStage).toBe('Taban Gübresi');

    const fins = await testDb.financial_records
      .where('fieldId')
      .equals('ekim-1')
      .toArray();
    expect(fins.find((f) => f.category === 'Ekim / Tohum')?.amountTry).toBe(14000);
    expect(fins.find((f) => f.category === 'Gübre')?.amountTry).toBe(18500);

    // 2) Sonradan geçmiş 2025-2026 Ayçiçeği ekimi girilirse güncel ürün Buğday kalmalı!
    const pastSeason = await startNewCropSeason(
      {
        fieldId: 'ekim-1',
        seasonLabel: '2025-2026 Sezonu',
        cropName: 'Ayçiçeği',
        plantingDate: '2025-04-15',
      },
      testDb,
    );
    expect(pastSeason.status).toBe('harvested');

    const updatedField = await testDb.fields.get('ekim-1');
    expect(updatedField?.currentCrop).toBe('Buğday');

    const stillActive = await testDb.crop_seasons.get(newSeason.id);
    expect(stillActive?.status).toBe('active');
  });

  it('tarla bölme işlemi atomiktir (çift çağrıda 4 değil tam 2 parça üretir) ve tekrar birleştirme tüm kayıtları korur', async () => {
    const field = makeField('split-orig-1', 'Tosba Çayırı (189/1)');
    await addFields([field], testDb);

    const partA: PolygonGeometry = {
      type: 'Polygon',
      coordinates: [
        [
          [32.5, 37.87],
          [32.501, 37.87],
          [32.501, 37.872],
          [32.5, 37.872],
          [32.5, 37.87],
        ],
      ],
    };
    const partB: PolygonGeometry = {
      type: 'Polygon',
      coordinates: [
        [
          [32.501, 37.87],
          [32.502, 37.87],
          [32.502, 37.872],
          [32.501, 37.872],
          [32.501, 37.87],
        ],
      ],
    };

    // Aynı anda iki kez çağrılsa bile (StrictMode / çift tıklama simülasyonu) toplamda 2 parça oluşmalı
    const [firstCall, secondCall] = await Promise.all([
      splitFieldRecord('split-orig-1', partA, partB, testDb),
      splitFieldRecord('split-orig-1', partA, partB, testDb),
    ]);

    const successfulSplit = firstCall ?? secondCall;
    expect(successfulSplit).not.toBeNull();
    expect(firstCall === null || secondCall === null).toBe(true);

    const allAfterSplit = await testDb.fields.toArray();
    expect(allAfterSplit).toHaveLength(2);
    const [fieldA, fieldB] = successfulSplit!;
    expect(fieldA.customName).toBe('Tosba Çayırı (189/1) (A)');
    expect(fieldB.customName).toBe('Tosba Çayırı (189/1) (B)');
    expect(fieldA.splitMeta?.splitGroupId).toBe(fieldB.splitMeta?.splitGroupId);

    // Parça A'ya sezon + işlem, Parça B'ye toprak analizi ekleyelim
    await startNewCropSeason(
      {
        fieldId: fieldA.id,
        seasonLabel: '2026-2027 Sezonu',
        cropName: 'Buğday',
        plantingDate: '2026-10-15',
      },
      testDb,
    );
    await saveSoilAnalysis(
      {
        fieldId: fieldB.id,
        analysisDate: '2026-03-10',
        ph: 7.4,
      },
      testDb,
    );

    // Tekrar birleştir
    const merged = await mergeSplitFieldsRecord(fieldA.id, fieldB.id, testDb);
    expect(merged).not.toBeNull();
    expect(merged!.customName).toBe('Tosba Çayırı (189/1)');
    expect(merged!.splitMeta).toBeUndefined();
    expect(merged!.currentCrop).toBe('Buğday');

    const allAfterMerge = await testDb.fields.toArray();
    expect(allAfterMerge).toHaveLength(1);
    expect(allAfterMerge[0].id).toBe(merged!.id);

    // Her iki parçadaki kayıtlar birleştirilen tarlaya aktarılmış olmalı
    const migratedSeasons = await testDb.crop_seasons
      .where('fieldId')
      .equals(merged!.id)
      .toArray();
    const migratedSoils = await testDb.soil_analyses
      .where('fieldId')
      .equals(merged!.id)
      .toArray();
    expect(migratedSeasons).toHaveLength(1);
    expect(migratedSoils).toHaveLength(1);
  });

  it('hasat sonrası tarla boş durumuna düşer; hasat silinirse aktif ürün geri gelir', async () => {
    const field = makeField('harv-empty-1', 'Kışla Önü');
    await addFields([field], testDb);

    await startNewCropSeason(
      {
        fieldId: 'harv-empty-1',
        seasonLabel: '2025-2026 Sezonu',
        cropName: 'Buğday',
        plantingDate: '2025-10-15',
      },
      testDb,
    );
    expect((await testDb.fields.get('harv-empty-1'))?.currentCrop).toBe('Buğday');

    const harvestRes = await recordHarvestActivity(
      {
        fieldId: 'harv-empty-1',
        harvestDate: '2026-07-05',
        amount: 20,
        unit: 'ton',
      },
      testDb,
    );
    expect(harvestRes).not.toBeNull();
    expect((await testDb.fields.get('harv-empty-1'))?.currentCrop).toBeUndefined();

    // Hasat yanlışlıkla girilip silinirse sezon tekrar aktif ve tarla tekrar Buğday olmalı
    await deleteFieldActivity(harvestRes!.activity.id, testDb);
    expect((await testDb.fields.get('harv-empty-1'))?.currentCrop).toBe('Buğday');
    const reopenedSeason = await testDb.crop_seasons.get(harvestRes!.season.id);
    expect(reopenedSeason?.status).toBe('active');
    expect(reopenedSeason?.harvestDate).toBeUndefined();
  });

  it('ekim işlemini silince bağlı sezon da silinir, tarla durumu güncellenir ve aynı ekim tekrar girilince çift sezon oluşmaz', async () => {
    const field = makeField('plant-del-1', 'Veli Başı');
    await addFields([field], testDb);

    // 1) Önceki hasat edilmiş Ayçiçeği sezonu
    await startNewCropSeason(
      {
        fieldId: 'plant-del-1',
        seasonLabel: '2025-2026 Sezonu',
        cropName: 'Ayçiçeği',
        plantingDate: '2025-04-15',
      },
      testDb,
    );
    await recordHarvestActivity(
      {
        fieldId: 'plant-del-1',
        harvestDate: '2025-09-10',
        amount: 8,
        unit: 'ton',
      },
      testDb,
    );
    expect((await testDb.fields.get('plant-del-1'))?.currentCrop).toBeUndefined();

    // 2) Yeni Buğday ekimi ekle, sonra ekim işlemini sil
    const wheatSeason1 = await startNewCropSeason(
      {
        fieldId: 'plant-del-1',
        seasonLabel: '2026-2027 Sezonu',
        cropName: 'Buğday',
        plantingDate: '2026-10-20',
      },
      testDb,
    );
    expect((await testDb.fields.get('plant-del-1'))?.currentCrop).toBe('Buğday');

    const plantingAct = await testDb.field_activities
      .where('seasonId')
      .equals(wheatSeason1.id)
      .filter((a) => a.activityType === 'planting')
      .first();
    expect(plantingAct).toBeDefined();

    await deleteFieldActivity(plantingAct!.id, testDb);

    // Bağlı sezon silinmiş ve tarla (önceki sezon hasatlı olduğu için) boş düşmüş olmalı
    expect(await testDb.crop_seasons.get(wheatSeason1.id)).toBeUndefined();
    expect((await testDb.fields.get('plant-del-1'))?.currentCrop).toBeUndefined();

    // 3) Aynı tarihte aynı Buğday ekimini tekrar ekle -> toplamda 1 Ayçiçeği + 1 Buğday = 2 sezon olmalı (3 değil!)
    await startNewCropSeason(
      {
        fieldId: 'plant-del-1',
        seasonLabel: '2026-2027 Sezonu',
        cropName: 'Buğday',
        plantingDate: '2026-10-20',
      },
      testDb,
    );
    const seasonsAfterReadd = await testDb.crop_seasons
      .where('fieldId')
      .equals('plant-del-1')
      .toArray();
    expect(seasonsAfterReadd).toHaveLength(2);
    expect(seasonsAfterReadd.filter((s) => s.cropName === 'Buğday')).toHaveLength(1);
    expect((await testDb.fields.get('plant-del-1'))?.currentCrop).toBe('Buğday');
  });

  it('reconcileFieldSeasonsIntegrity eski hayalet kopya sezonları ve hasatlı tarlalardaki eski currentCrop bilgisini güvenli temizler', async () => {
    const field1 = makeField('rec-1', 'Hayalet Sezonlu Tarla');
    const fieldManual = { ...makeField('rec-manual', 'Elle Ürünlü Tarla'), currentCrop: 'Arpa' };
    await addFields([field1, fieldManual], testDb);

    // Gerçek ekim (aktiviteli)
    await startNewCropSeason(
      {
        fieldId: 'rec-1',
        seasonLabel: '2026-2027 Sezonu',
        cropName: 'Buğday',
        plantingDate: '2026-10-20',
      },
      testDb,
    );
    // Önceki hatadan kalmış hayalet kopya sezon (0 aktivite, 0 finans, aynı bilgiler)
    await testDb.crop_seasons.put({
      id: 'ghost-dup-1',
      fieldId: 'rec-1',
      seasonLabel: '2026-2027 Sezonu',
      cropName: 'Buğday',
      plantingDate: '2026-10-20',
      status: 'harvested',
      createdAt: '2026-10-20T00:00:00Z',
      updatedAt: '2026-10-20T00:00:00Z',
    });

    // Hasat edilmiş ama eski sürümden currentCrop='Buğday' kalmış başka bir tarla
    const harvestedStale = {
      ...makeField('rec-harv', 'Hasatlı Eski Tarla'),
      currentCrop: 'Buğday',
    };
    await addFields([harvestedStale], testDb);
    await testDb.crop_seasons.put({
      id: 'harv-only-1',
      fieldId: 'rec-harv',
      seasonLabel: '2025-2026 Sezonu',
      cropName: 'Buğday',
      plantingDate: '2025-10-10',
      harvestDate: '2026-07-01',
      status: 'harvested',
      createdAt: '2025-10-10T00:00:00Z',
      updatedAt: '2026-07-01T00:00:00Z',
    });

    const summary = await reconcileFieldSeasonsIntegrity(testDb);
    expect(summary.removedDuplicateSeasons).toBe(1);
    expect(summary.clearedStaleFields).toBe(1);

    expect(await testDb.crop_seasons.get('ghost-dup-1')).toBeUndefined();
    expect((await testDb.fields.get('rec-harv'))?.currentCrop).toBeUndefined();
    // Hiç sezonu olmayan elle ürünlü tarlaya dokunulmamalı
    expect((await testDb.fields.get('rec-manual'))?.currentCrop).toBe('Arpa');
  });

  it('toprak analizine opsiyonel maliyet girildiğinde Gelir & Gider tablosuna Toprak Analizi gideri yazar, günceller ve siler', async () => {
    await addFields([makeField('soil-cost-f1', 'Analiz Tarlası')], testDb);

    // 1) Maliyetli analiz kaydet -> otomatik finans kaydı oluşmalı
    const saved = await saveSoilAnalysis(
      {
        fieldId: 'soil-cost-f1',
        analysisDate: '2026-03-18',
        labName: 'Edirne Ziraat Lab',
        ph: 7.4,
        costTry: 950,
      },
      testDb,
    );
    expect(saved.costTry).toBe(950);

    let linked = await testDb.financial_records
      .where('soilAnalysisId')
      .equals(saved.id)
      .toArray();
    expect(linked).toHaveLength(1);
    expect(linked[0]).toMatchObject({
      fieldId: 'soil-cost-f1',
      recordType: 'expense',
      category: 'Toprak Analizi',
      amountTry: 950,
      counterparty: 'Edirne Ziraat Lab',
    });

    // 2) Maliyet güncellenince aynı finans kaydı güncellenmeli
    const origFinId = linked[0].id;
    await saveSoilAnalysis(
      {
        id: saved.id,
        fieldId: 'soil-cost-f1',
        analysisDate: '2026-03-18',
        labName: 'Edirne Ziraat Lab',
        ph: 7.4,
        costTry: 1200,
      },
      testDb,
    );
    linked = await testDb.financial_records
      .where('soilAnalysisId')
      .equals(saved.id)
      .toArray();
    expect(linked).toHaveLength(1);
    expect(linked[0].id).toBe(origFinId);
    expect(linked[0].amountTry).toBe(1200);

    // 3) Analiz silinince bağlı finans kaydı da atomik silinmeli
    await deleteSoilAnalysis(saved.id, testDb);
    expect(await testDb.soil_analyses.get(saved.id)).toBeUndefined();
    expect(
      await testDb.financial_records.where('soilAnalysisId').equals(saved.id).count(),
    ).toBe(0);
  });

  it('Faz C: eski sürümden gömülü fotoğrafları activity_photos tablosuna taşır ve işlem silinince fotoğraf blobunu da temizler', async () => {
    await addFields([makeField('mig-f1', 'Eski Foto Tarlası')], testDb);

    // Eski sürüm simülasyonu: doğrudan field_activities içine gömülü dataUrl
    await testDb.field_activities.put({
      id: 'legacy-act-1',
      fieldId: 'mig-f1',
      activityType: 'observation',
      date: '2026-04-10',
      photos: [
        {
          id: 'leg-p1',
          dataUrl: 'data:image/jpeg;base64,LEGACY_INLINE_PHOTO',
          tag: 'Genel Gözlem',
          takenAt: '2026-04-10T08:00:00Z',
        },
      ],
      createdAt: '2026-04-10T08:00:00Z',
      updatedAt: '2026-04-10T08:00:00Z',
    });

    const migratedCount = await migrateInlineActivityPhotos(testDb);
    expect(migratedCount).toBe(1);

    const stripped = await testDb.field_activities.get('legacy-act-1');
    expect(stripped?.photos?.[0].dataUrl).toBe('');
    const blob = await testDb.activity_photos.get('legacy-act-1:leg-p1');
    expect(blob?.dataUrl).toBe('data:image/jpeg;base64,LEGACY_INLINE_PHOTO');

    // İkinci çağrıda taşınacak kayıt kalmamış olmalı (0)
    expect(await migrateInlineActivityPhotos(testDb)).toBe(0);

    // İşlem silinince activity_photos satırı da silinmeli
    await deleteFieldActivity('legacy-act-1', testDb);
    expect(await testDb.activity_photos.count()).toBe(0);
  });

  it('Faz 2 (P1-4): geçmiş hasattan SONRA tarla detayından elle güncellenen currentCrop açılış onarımında silinmez', async () => {
    const field = {
      ...makeField('rec-manual-after-harv', 'Hasat Sonrası Elle Düzenlenen Tarla'),
      currentCrop: 'Ayçiçeği',
      updatedAt: '2026-08-15T10:00:00Z', // Hasat sezonunun updatedAt değerinden SONRA elle güncellendi
    };
    await addFields([field], testDb);
    await testDb.crop_seasons.put({
      id: 'past-harv-season-1',
      fieldId: field.id,
      seasonLabel: '2025-2026 Sezonu',
      cropName: 'Buğday',
      plantingDate: '2025-10-15',
      harvestDate: '2026-07-01',
      status: 'harvested',
      createdAt: '2025-10-15T00:00:00Z',
      updatedAt: '2026-07-01T12:00:00Z',
    });

    const summary = await reconcileFieldSeasonsIntegrity(testDb);
    expect(summary.clearedStaleFields).toBe(0);
    expect((await testDb.fields.get(field.id))?.currentCrop).toBe('Ayçiçeği');
  });

  it('Faz 3 (P2-3): deleteCropSeason bağlı activity_photos bloblarını, deleteFieldCascade ise rain:<fieldId>:* önbelleklerini temizler', async () => {
    await addFields([makeField('f-leak-1', 'Sızıntı Test Tarlası')], testDb);

    const season = await startNewCropSeason(
      {
        fieldId: 'f-leak-1',
        seasonLabel: '2025-2026 Sezonu',
        cropName: 'Buğday',
        plantingDate: '2025-10-15',
      },
      testDb,
    );

    await recordFieldActivities(
      {
        fieldIds: ['f-leak-1'],
        activityType: 'observation',
        date: '2026-03-10',
        notes: 'Fotoğraflı gözlem',
        photos: [
          {
            id: 'ph-season-leak',
            dataUrl: 'data:image/jpeg;base64,SEASON_PHOTO_BYTES',
            tag: 'Genel Gözlem',
            takenAt: '2026-03-10T09:00:00Z',
          },
        ],
      },
      testDb,
    );

    expect(await testDb.activity_photos.count()).toBe(1);
    await deleteCropSeason(season.id, testDb);
    // Sezon silinince bağlı işlemlerin activity_photos kayıtları da yetim kalmamalı
    expect(await testDb.activity_photos.count()).toBe(0);

    // Hava durumu, sezonluk yağış ve NDVI/NDMI/NDRE/SCL uydu önbelleği ekle
    await testDb.weather_cache.bulkPut([
      { fieldId: 'f-leak-1', fetchedAt: '2026-05-01T00:00:00Z', payload: {} },
      { fieldId: 'rain:f-leak-1:2025-10-15:2026-05-01', fetchedAt: '2026-05-01T00:00:00Z', payload: {} },
      { fieldId: 'rain:other-field:2025-10-15:2026-05-01', fetchedAt: '2026-05-01T00:00:00Z', payload: {} },
      { fieldId: 'ndvi_stat:f-leak-1:S2A_1', fetchedAt: '2026-05-01T00:00:00Z', payload: {} },
      { fieldId: 'ndvi_stat_v2:f-leak-1:S2A_1', fetchedAt: '2026-05-01T00:00:00Z', payload: {} },
      { fieldId: 'ndvi_stat_v2_ndmi:f-leak-1:S2A_1', fetchedAt: '2026-05-01T00:00:00Z', payload: {} },
      { fieldId: 'ndvi_stat_v2_ndre:f-leak-1:S2A_1', fetchedAt: '2026-05-01T00:00:00Z', payload: {} },
      { fieldId: 'ndvi_scl:f-leak-1:S2A_1', fetchedAt: '2026-05-01T00:00:00Z', payload: {} },
      { fieldId: 'ndvi_stat_v2:other-field:S2A_1', fetchedAt: '2026-05-01T00:00:00Z', payload: {} },
    ]);

    await deleteFieldCascade('f-leak-1', testDb);
    expect(await testDb.weather_cache.get('f-leak-1')).toBeUndefined();
    expect(
      await testDb.weather_cache.get('rain:f-leak-1:2025-10-15:2026-05-01'),
    ).toBeUndefined();
    expect(
      await testDb.weather_cache.get('ndvi_stat:f-leak-1:S2A_1'),
    ).toBeUndefined();
    expect(
      await testDb.weather_cache.get('ndvi_stat_v2:f-leak-1:S2A_1'),
    ).toBeUndefined();
    expect(
      await testDb.weather_cache.get('ndvi_stat_v2_ndmi:f-leak-1:S2A_1'),
    ).toBeUndefined();
    expect(
      await testDb.weather_cache.get('ndvi_stat_v2_ndre:f-leak-1:S2A_1'),
    ).toBeUndefined();
    expect(
      await testDb.weather_cache.get('ndvi_scl:f-leak-1:S2A_1'),
    ).toBeUndefined();
    // Başka tarlanın yağış ve NDVI önbelleğine dokunulmamalı
    expect(
      await testDb.weather_cache.get('rain:other-field:2025-10-15:2026-05-01'),
    ).toBeDefined();
    expect(
      await testDb.weather_cache.get('ndvi_stat_v2:other-field:S2A_1'),
    ).toBeDefined();
  });
});
