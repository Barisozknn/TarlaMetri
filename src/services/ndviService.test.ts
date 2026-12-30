import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { TarlaMetriDatabase } from '../db/database';
import type { Field } from '../types';
import {
  buildNdviTileUrlTemplate,
  buildSatelliteTileUrlTemplate,
  classifyNdviHealth,
  classifySatelliteIndexHealth,
  compareSatelliteStats,
  fetchFieldNdviTimeSeries,
  fetchParcelCloudMask,
  fetchParcelIndexStats,
  fetchParcelNdviStats,
  MAX_NDVI_SATELLITE_PASSES,
  scanAllFieldsSatelliteHealth,
  searchSentinel2Scenes,
} from './ndviService';

const sampleField: Pick<Field, 'id' | 'geometry'> = {
  id: 'f-ndvi-1',
  geometry: {
    type: 'Polygon',
    coordinates: [
      [
        [26.55, 41.67],
        [26.555, 41.67],
        [26.555, 41.675],
        [26.55, 41.675],
        [26.55, 41.67],
      ],
    ],
  },
};

describe('ndviService — Sentinel-2 L2A Uydu Bitki Sağlığı (NDVI) Testleri', () => {
  let testDb: TarlaMetriDatabase;

  beforeEach(async () => {
    const dbName = `TarlaMetriNdviTest_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
    testDb = new TarlaMetriDatabase(dbName);
    await testDb.open();
  });

  afterEach(async () => {
    await testDb.delete();
  });

  it('geçerli şeffaf PNG ve asset_as_band=true parametreleriyle Planetary Computer NDVI karo URL şablonu üretir', () => {
    const url = buildNdviTileUrlTemplate('S2A_MSIL2A_20261217T091311_R050_T35TMG');
    expect(url).toContain('/tiles/WebMercatorQuad/{z}/{x}/{y}@1x.png');
    expect(url).toContain('collection=sentinel-2-l2a');
    expect(url).toContain('item=S2A_MSIL2A_20261217T091311_R050_T35TMG');
    expect(url).toContain('asset_as_band=true');
    expect(url).toContain('colormap_name=rdylgn');
    expect(url).toContain('rescale=0,0.85');
  });

  it('NDVI ortalama ve standart sapmaya göre doğru bitki sağlığı sınıfı ve homojenlik uyarısı üretir', () => {
    expect(classifyNdviHealth(0.12).level).toBe('bare');
    expect(classifyNdviHealth(0.28).level).toBe('low');
    expect(classifyNdviHealth(0.46).level).toBe('moderate');
    expect(classifyNdviHealth(0.64, 0.05).level).toBe('healthy');
    expect(classifyNdviHealth(0.64, 0.05).uniformityWarning).toBeUndefined();

    const uneven = classifyNdviHealth(0.58, 0.16);
    expect(uneven.level).toBe('healthy');
    expect(uneven.uniformityWarning).toMatch(/bölgesel gelişim farkı yüksek/i);

    expect(classifyNdviHealth(0.78).level).toBe('very_healthy');
  });

  it('STAC aramasında aynı günün en bulutsuz sahnesini tekilleştirir ve Dexie önbelleğine kaydeder', async () => {
    const mockFetch = vi.fn().mockResolvedValue({
      ok: true,
      json: async () => ({
        features: [
          {
            id: 'S2A_CLOUDY',
            properties: { datetime: '2026-05-15T09:00:00Z', 'eo:cloud_cover': 18.4 },
          },
          {
            id: 'S2B_CLEAR',
            properties: { datetime: '2026-05-15T09:10:00Z', 'eo:cloud_cover': 2.1 },
          },
          {
            id: 'S2A_OLDER',
            properties: { datetime: '2026-05-05T09:00:00Z', 'eo:cloud_cover': 4.5 },
          },
        ],
      }),
    }) as unknown as typeof fetch;

    const first = await searchSentinel2Scenes([26.55, 41.67, 26.56, 41.68], {
      targetDb: testDb,
      fetchImpl: mockFetch,
      today: new Date('2026-05-20T00:00:00Z'),
    });

    expect(first.fromCache).toBe(false);
    expect(first.scenes).toHaveLength(2);
    expect(first.scenes[0].id).toBe('S2B_CLEAR');
    expect(first.scenes[1].id).toBe('S2A_OLDER');

    // İkinci çağrı önbellekten dönmeli (fetch tekrar çalışmamalı)
    const second = await searchSentinel2Scenes([26.55, 41.67, 26.56, 41.68], {
      targetDb: testDb,
      fetchImpl: mockFetch,
      today: new Date('2026-05-20T00:00:00Z'),
    });
    expect(second.fromCache).toBe(true);
    expect(mockFetch).toHaveBeenCalledTimes(1);
  });

  it('tarla poligonu için kronolojik NDVI zaman serisini ve sağlık özetini hesaplar', async () => {
    const mockFetch = vi.fn(async (url: string) => {
      if (url.includes('/stac/v1/search')) {
        return {
          ok: true,
          json: async () => ({
            features: [
              {
                id: 'SCENE_NEW',
                properties: { datetime: '2026-05-18T09:00:00Z', 'eo:cloud_cover': 1.2 },
              },
              {
                id: 'SCENE_OLD',
                properties: { datetime: '2026-04-28T09:00:00Z', 'eo:cloud_cover': 5.0 },
              },
            ],
          }),
        };
      }
      const isNew = url.includes('SCENE_NEW');
      return {
        ok: true,
        json: async () => ({
          properties: {
            statistics: {
              '(B08-B04)/(B08+B04)': isNew
                ? { mean: 0.68, min: 0.45, max: 0.82, std: 0.07, median: 0.69, count: 420 }
                : { mean: 0.41, min: 0.22, max: 0.58, std: 0.08, median: 0.4, count: 420 },
            },
          },
        }),
      };
    }) as unknown as typeof fetch;

    const result = await fetchFieldNdviTimeSeries(sampleField, {
      targetDb: testDb,
      fetchImpl: mockFetch,
      today: new Date('2026-05-20T00:00:00Z'),
    });

    expect(result.statsSeries).toHaveLength(2);
    // Kronolojik sırada (eskiden yeniye)
    expect(result.statsSeries[0].date).toBe('2026-04-28');
    expect(result.statsSeries[1].date).toBe('2026-05-18');
    expect(result.latestStat?.mean).toBe(0.68);
    expect(result.latestHealth?.level).toBe('healthy');
  });

  it('uydu geçiş listesini en fazla 10 geçişle sınırlar; yenisi gelince 11. en eski uydu otomatik düşer', async () => {
    const makeFeatures = (dates: string[]) =>
      dates.map((d, idx) => ({
        id: `S2_${d}_${idx}`,
        properties: { datetime: `${d}T09:00:00Z`, 'eo:cloud_cover': 3.5 },
      }));

    // İlk sorguda 12 geçiş dönsün -> sadece en yeni 10 tutulmalı
    const initialDates = [
      '2026-01-05',
      '2026-01-15',
      '2026-01-25',
      '2026-02-05',
      '2026-02-15',
      '2026-02-25',
      '2026-03-05',
      '2026-03-15',
      '2026-03-25',
      '2026-04-05',
      '2026-04-15',
      '2026-04-25',
    ];

    let passRound = 1;
    const mockFetch = vi.fn(async (_url: string, init?: RequestInit) => {
      const parsedBody = init?.body ? JSON.parse(String(init.body)) : {};
      expect(parsedBody.sortby).toEqual([
        { field: 'properties.datetime', direction: 'desc' },
      ]);
      const dates =
        passRound === 1 ? initialDates : [...initialDates, '2026-05-05'];
      return {
        ok: true,
        json: async () => ({ features: makeFeatures(dates) }),
      };
    }) as unknown as typeof fetch;

    const first = await searchSentinel2Scenes([26.55, 41.67, 26.56, 41.68], {
      maxScenes: 25, // 10 üstü istense bile 10'da sınırlanmalı
      targetDb: testDb,
      fetchImpl: mockFetch,
      today: new Date('2026-05-01T00:00:00Z'),
    });

    expect(first.scenes).toHaveLength(MAX_NDVI_SATELLITE_PASSES);
    expect(first.scenes[0].date).toBe('2026-04-25');
    expect(first.scenes[9].date).toBe('2026-01-25');

    // Yeni uydu geçişi (2026-05-05) eklendiğinde yenile -> 11. en eski (2026-01-25) düşmeli
    passRound = 2;
    const refreshed = await searchSentinel2Scenes([26.55, 41.67, 26.56, 41.68], {
      forceRefresh: true,
      targetDb: testDb,
      fetchImpl: mockFetch,
      today: new Date('2026-05-06T00:00:00Z'),
    });

    expect(refreshed.scenes).toHaveLength(MAX_NDVI_SATELLITE_PASSES);
    expect(refreshed.scenes[0].date).toBe('2026-05-05');
    expect(refreshed.scenes[9].date).toBe('2026-02-05');
    expect(refreshed.scenes.some((s) => s.date === '2026-01-25')).toBe(false);
  });

  it('tarla NDVI istatistik önbelleğinde 11. yeni uydu kaydedilince en eski geçiş otomatik silinir', async () => {
    // Başka tarlaya ait kayıt dokunulmadan kalmalı
    await testDb.weather_cache.put({
      fieldId: 'ndvi_stat:other-field:SCENE_OTHER',
      fetchedAt: '2026-01-01T00:00:00Z',
      payload: {
        itemId: 'SCENE_OTHER',
        date: '2026-01-01',
        cloudCoverPercent: 1,
        mean: 0.5,
        min: 0.3,
        max: 0.7,
        std: 0.05,
        median: 0.5,
        pixelCount: 100,
      },
    });

    // Mevcut tarla için 10 geçiş önceden önbellekte olsun (2026-01-01 .. 2026-04-01)
    const existingDates = [
      '2026-01-01',
      '2026-01-11',
      '2026-01-21',
      '2026-02-01',
      '2026-02-11',
      '2026-02-21',
      '2026-03-01',
      '2026-03-11',
      '2026-03-21',
      '2026-04-01',
    ];
    await testDb.weather_cache.bulkPut(
      existingDates.map((d, i) => ({
        fieldId: `ndvi_stat:${sampleField.id}:SCENE_${i + 1}`,
        fetchedAt: `${d}T10:00:00Z`,
        payload: {
          itemId: `SCENE_${i + 1}`,
          date: d,
          cloudCoverPercent: 2,
          mean: 0.55,
          min: 0.3,
          max: 0.75,
          std: 0.05,
          median: 0.55,
          pixelCount: 200,
        },
      })),
    );

    const mockFetch = vi.fn().mockResolvedValue({
      ok: true,
      json: async () => ({
        properties: {
          statistics: {
            '(B08-B04)/(B08+B04)': {
              mean: 0.71,
              min: 0.5,
              max: 0.85,
              std: 0.06,
              median: 0.72,
              count: 350,
            },
          },
        },
      }),
    }) as unknown as typeof fetch;

    // 11. yeni uydu geçişi geldiğinde kaydet
    await fetchParcelNdviStats(
      sampleField.id,
      {
        id: 'SCENE_11_NEW',
        date: '2026-04-15',
        datetime: '2026-04-15T09:00:00Z',
        cloudCoverPercent: 1.5,
      },
      sampleField.geometry,
      { targetDb: testDb, fetchImpl: mockFetch },
    );

    const remainingForField = await testDb.weather_cache
      .where('fieldId')
      .startsWith(`ndvi_stat:${sampleField.id}:`)
      .toArray();

    expect(remainingForField).toHaveLength(MAX_NDVI_SATELLITE_PASSES);
    const remainingKeys = remainingForField.map((r) => r.fieldId);
    // 11. yeni geçiş eklenmiş, en eski geçiş (SCENE_1 / 2026-01-01) otomatik silinmiş olmalı
    expect(remainingKeys).toContain(`ndvi_stat:${sampleField.id}:SCENE_11_NEW`);
    expect(remainingKeys).not.toContain(`ndvi_stat:${sampleField.id}:SCENE_1`);
    // Diğer tarlanın kaydı korunmalı
    expect(
      await testDb.weather_cache.get('ndvi_stat:other-field:SCENE_OTHER'),
    ).toBeDefined();
  });

  it('Faz 1: 4 uydu katmanı (NDVI, NDMI Su Stresi, NDRE Azot, Gerçek RGB) karo URL ve sağlık sınıflarını doğru üretir', () => {
    const id = 'S2A_MSIL2A_20260515T090000_R050_T35TMG';

    const ndmiUrl = buildSatelliteTileUrlTemplate(id, 'ndmi');
    expect(ndmiUrl).toContain('expression=(B08-B11)%2F(B08%2BB11)');
    expect(ndmiUrl).toContain('rescale=-0.3,0.5');
    expect(ndmiUrl).toContain('colormap_name=rdylbu');

    const ndreUrl = buildSatelliteTileUrlTemplate(id, 'ndre');
    expect(ndreUrl).toContain('expression=(B08-B05)%2F(B08%2BB05)');
    expect(ndreUrl).toContain('rescale=0,0.65');

    const rgbUrl = buildSatelliteTileUrlTemplate(id, 'truecolor');
    expect(rgbUrl).toContain('assets=visual');
    expect(rgbUrl).not.toContain('expression=');
    expect(rgbUrl).not.toContain('colormap_name=');

    // NDMI & NDRE sınıflandırmaları
    expect(classifySatelliteIndexHealth('ndmi', -0.2).level).toBe('bare');
    expect(classifySatelliteIndexHealth('ndmi', -0.02).level).toBe('low');
    expect(classifySatelliteIndexHealth('ndmi', 0.28, 0.15).uniformityWarning).toMatch(
      /nem\/sulama dağılım farkı/i,
    );
    expect(classifySatelliteIndexHealth('ndre', 0.18).level).toBe('low');
    expect(classifySatelliteIndexHealth('ndre', 0.42).level).toBe('healthy');
  });

  it('Faz 1: SCL bandı ile parsel içi bulut/gölge oranını ölçer, >= %15 olunca sahte düşük skor uyarısı verir ve kenar korumasını uygular', async () => {
    let sentGeometryPointCount = 0;
    const mockFetch = vi.fn(async (url: string, init?: RequestInit) => {
      if (url.includes('assets=SCL')) {
        return {
          ok: true,
          json: async () => ({
            properties: {
              statistics: {
                SCL: {
                  // 70 bitki (4), 20 yoğun bulut (9), 10 bulut gölgesi (3) -> %30 bulutlu/gölgeli
                  categories: { '4': 70, '9': 20, '3': 10, '0': 5 },
                },
              },
            },
          }),
        };
      }
      const parsedBody = init?.body ? JSON.parse(String(init.body)) : null;
      sentGeometryPointCount =
        parsedBody?.geometry?.coordinates?.[0]?.length ?? 0;
      return {
        ok: true,
        json: async () => ({
          properties: {
            statistics: {
              '(B08-B11)/(B08+B11)': {
                mean: -0.05,
                min: -0.2,
                max: 0.1,
                std: 0.06,
                median: -0.04,
                count: 250,
              },
            },
          },
        }),
      };
    }) as unknown as typeof fetch;

    const scene = {
      id: 'S2_CLOUDY_OVER_PARCEL',
      date: '2026-05-18',
      datetime: '2026-05-18T09:00:00Z',
      cloudCoverPercent: 6.0, // Bölge geneli %6 olsa bile parsel üstünde %30 bulut/gölge var!
    };

    const mask = await fetchParcelCloudMask(
      sampleField.id,
      scene,
      sampleField.geometry,
      { targetDb: testDb, fetchImpl: mockFetch },
    );
    expect(mask).not.toBeNull();
    expect(mask!.cloudPercent).toBe(20);
    expect(mask!.shadowPercent).toBe(10);
    expect(mask!.contaminatedPercent).toBe(30);
    expect(mask!.isCloudContaminated).toBe(true);
    expect(mask!.warning).toMatch(/%20 bulut, %10 gölge/i);

    const stat = await fetchParcelIndexStats(
      sampleField.id,
      scene,
      sampleField.geometry,
      {
        indexId: 'ndmi',
        edgeGuard: true,
        includeCloudCheck: true,
        targetDb: testDb,
        fetchImpl: mockFetch,
      },
    );

    expect(sentGeometryPointCount).toBe(5);
    expect(stat).not.toBeNull();
    expect(stat!.indexId).toBe('ndmi');
    expect(stat!.edgeGuardApplied).toBe(true);
    expect(stat!.isCloudContaminated).toBe(true);
    expect(stat!.parcelCloudPercent).toBe(30);
    expect(stat!.cloudWarning).toMatch(/gerçek bitki durumunu yansıtmayabilir/i);
  });

  it('Faz 1: iki tarih kıyaslama ve tek tıkla tüm tarlalar sağlık taraması ani düşüş alarmını doğru üretir, bulutlu düşüşte yanlış alarm vermez', async () => {
    const cleanDrop = compareSatelliteStats(
      {
        itemId: 'A',
        date: '2026-05-05',
        cloudCoverPercent: 2,
        mean: 0.7,
        min: 0.5,
        max: 0.85,
        std: 0.05,
        median: 0.7,
        pixelCount: 300,
        isCloudContaminated: false,
      },
      {
        itemId: 'B',
        date: '2026-05-15',
        cloudCoverPercent: 3,
        mean: 0.56,
        min: 0.35,
        max: 0.75,
        std: 0.09,
        median: 0.57,
        pixelCount: 300,
        isCloudContaminated: false,
      },
      'ndvi',
    );
    expect(cleanDrop.meanDelta).toBe(-0.14);
    expect(cleanDrop.daysBetween).toBe(10);
    expect(cleanDrop.isDropAlert).toBe(true);
    expect(cleanDrop.cloudCaveat).toBe(false);

    // Son geçiş parsel üstünde bulutluysa ani düşüş alarmı TETİKLENMEMELİ
    const cloudyDrop = compareSatelliteStats(
      cleanDrop.before,
      { ...cleanDrop.after, isCloudContaminated: true, parcelCloudPercent: 40 },
      'ndvi',
    );
    expect(cloudyDrop.cloudCaveat).toBe(true);
    expect(cloudyDrop.isDropAlert).toBe(false);

    // Toplu tarama testi (1 komşu tarla hariç tutulmalı, 3 aktif tarla taranmalı)
    const fieldsForScan: Pick<
      Field,
      'id' | 'customName' | 'ownershipType' | 'currentCrop' | 'calculatedAreaDekar' | 'geometry'
    >[] = [
      {
        id: 'f-healthy',
        customName: 'Güçlü Tarla',
        ownershipType: 'own',
        currentCrop: 'Buğday',
        calculatedAreaDekar: 40,
        geometry: sampleField.geometry,
      },
      {
        id: 'f-alert',
        customName: 'Sorunlu Tarla',
        ownershipType: 'own',
        currentCrop: 'Mısır',
        calculatedAreaDekar: 35,
        geometry: {
          type: 'Polygon',
          coordinates: [
            [
              [26.65, 41.72],
              [26.655, 41.72],
              [26.655, 41.725],
              [26.65, 41.725],
              [26.65, 41.72],
            ],
          ],
        },
      },
      {
        id: 'f-cloudy',
        customName: 'Bulutlu Tarla',
        ownershipType: 'rented',
        currentCrop: 'Ayçiçeği',
        calculatedAreaDekar: 30,
        geometry: {
          type: 'Polygon',
          coordinates: [
            [
              [26.75, 41.78],
              [26.755, 41.78],
              [26.755, 41.785],
              [26.75, 41.785],
              [26.75, 41.78],
            ],
          ],
        },
      },
      {
        id: 'f-neighbor',
        customName: 'Komşu Parsel',
        ownershipType: 'neighbor',
        calculatedAreaDekar: 20,
        geometry: sampleField.geometry,
      },
    ];

    const mockFetch = vi.fn(async (url: string, init?: RequestInit) => {
      const bodyStr = init?.body ? String(init.body) : '';
      if (url.includes('/stac/v1/search')) {
        return {
          ok: true,
          json: async () => ({
            features: [
              {
                id: 'SCAN_NEW',
                properties: { datetime: '2026-05-18T09:00:00Z', 'eo:cloud_cover': 2 },
              },
              {
                id: 'SCAN_PREV',
                properties: { datetime: '2026-05-08T09:00:00Z', 'eo:cloud_cover': 3 },
              },
            ],
          }),
        };
      }
      const isAlertField = bodyStr.includes('26.65');
      const isCloudyField = bodyStr.includes('26.75');
      const isNew = url.includes('SCAN_NEW');

      if (url.includes('assets=SCL')) {
        // Bulutlu tarlanın son geçişinde %50 bulut olsun, diğerleri temiz
        const categories =
          isCloudyField && isNew ? { '4': 50, '9': 50 } : { '4': 100 };
        return {
          ok: true,
          json: async () => ({
            properties: { statistics: { SCL: { categories } } },
          }),
        };
      }

      let mean = 0.72;
      if (isAlertField) mean = isNew ? 0.5 : 0.68; // -0.18 gerçek ani düşüş!
      else if (isCloudyField) mean = isNew ? 0.25 : 0.66; // bulut kaynaklı sahte düşüş
      else mean = isNew ? 0.74 : 0.69; // sağlıklı yükseliş

      return {
        ok: true,
        json: async () => ({
          properties: {
            statistics: {
              '(B08-B04)/(B08+B04)': {
                mean,
                min: mean - 0.1,
                max: Math.min(0.95, mean + 0.1),
                std: 0.05,
                median: mean,
                count: 300,
              },
            },
          },
        }),
      };
    }) as unknown as typeof fetch;

    const progressSteps: number[] = [];
    const scan = await scanAllFieldsSatelliteHealth(fieldsForScan, {
      indexId: 'ndvi',
      targetDb: testDb,
      fetchImpl: mockFetch,
      today: new Date('2026-05-20T00:00:00Z'),
      onProgress: (done) => progressSteps.push(done),
    });

    expect(scan.totalFields).toBe(3); // Komşu hariç
    expect(scan.scannedFields).toBe(3);
    expect(progressSteps).toEqual([1, 2, 3]);
    expect(scan.alertCount).toBe(1); // Sadece f-alert gerçek alarm; f-cloudy yanlış alarm değil!
    expect(scan.cloudWarnCount).toBe(1); // f-cloudy bulut uyarılı

    // Sıralama: 1. sırada ani düşüş alarmı olan Sorunlu Tarla, sonra en zayıf skordan güçlüye
    expect(scan.rows[0].fieldId).toBe('f-alert');
    expect(scan.rows[0].isDropAlert).toBe(true);
    expect(scan.rows[1].fieldId).toBe('f-cloudy');
    expect(scan.rows[1].isDropAlert).toBe(false);
    expect(scan.rows[1].cloudContaminated).toBe(true);
    expect(scan.rows[2].fieldId).toBe('f-healthy');
  });
});
