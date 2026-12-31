import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { TarlaMetriDatabase } from '../db/database';
import type { Field } from '../types';
import {
  buildNdviTileUrlTemplate,
  buildNormalizedIndexExpression,
  buildSatelliteTileUrlTemplate,
  classifyNdviHealth,
  classifySatelliteIndexHealth,
  compareSatelliteStats,
  DEFAULT_STAC_MAX_CLOUD_COVER,
  evaluatePixelReliability,
  FALLBACK_STAC_MAX_CLOUD_COVER,
  fetchFieldNdviTimeSeries,
  fetchFieldSatelliteSeries,
  fetchParcelCloudMask,
  fetchParcelIndexStats,
  fetchParcelNdviStats,
  hasSentinel2RadiometricOffset,
  MAX_NDVI_SATELLITE_PASSES,
  MAX_STAC_CANDIDATE_SCENES,
  pickCleanComparisonPair,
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

  it('tarla NDVI istatistik önbelleğinde 11. yeni uydu kaydedilince en eski geçiş otomatik silinir ve eski v1 kayıtları temizlenir', async () => {
    // Başka tarlaya ait kayıt dokunulmadan kalmalı
    await testDb.weather_cache.put({
      fieldId: 'ndvi_stat_v2:other-field:SCENE_OTHER',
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
    // Eski ofsetsiz v1 kaydı (yeni v2 yazılınca otomatik temizlenmeli)
    await testDb.weather_cache.put({
      fieldId: `ndvi_stat:${sampleField.id}:LEGACY_SCENE`,
      fetchedAt: '2026-01-01T00:00:00Z',
      payload: { itemId: 'LEGACY_SCENE', date: '2026-01-01', mean: 0.2 },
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
        fieldId: `ndvi_stat_v2:${sampleField.id}:SCENE_${i + 1}`,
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
      .startsWith(`ndvi_stat_v2:${sampleField.id}:`)
      .toArray();

    expect(remainingForField).toHaveLength(MAX_NDVI_SATELLITE_PASSES);
    const remainingKeys = remainingForField.map((r) => r.fieldId);
    // 11. yeni geçiş eklenmiş, en eski geçiş (SCENE_1 / 2026-01-01) otomatik silinmiş olmalı
    expect(remainingKeys).toContain(`ndvi_stat_v2:${sampleField.id}:SCENE_11_NEW`);
    expect(remainingKeys).not.toContain(`ndvi_stat_v2:${sampleField.id}:SCENE_1`);
    // Eski ofsetsiz v1 kaydı temizlenmiş olmalı
    expect(
      await testDb.weather_cache.get(`ndvi_stat:${sampleField.id}:LEGACY_SCENE`),
    ).toBeUndefined();
    // Diğer tarlanın kaydı korunmalı
    expect(
      await testDb.weather_cache.get('ndvi_stat_v2:other-field:SCENE_OTHER'),
    ).toBeDefined();
  });

  it('Faz 1: 4 uydu katmanı (NDVI, NDMI Su Stresi, NDRE Azot, Gerçek RGB) Baseline 04.00+ (-1000) ofsetli karo URL ve sağlık sınıflarını doğru üretir', () => {
    const id = 'S2A_MSIL2A_20260515T090000_R050_T35TMG';

    const ndviUrl = buildSatelliteTileUrlTemplate(id, 'ndvi');
    expect(ndviUrl).toContain(
      `expression=${encodeURIComponent(buildNormalizedIndexExpression('B08', 'B04', true))}`,
    );

    const ndmiUrl = buildSatelliteTileUrlTemplate(id, 'ndmi');
    expect(ndmiUrl).toContain(
      `expression=${encodeURIComponent(buildNormalizedIndexExpression('B08', 'B11', true))}`,
    );
    expect(ndmiUrl).toContain('rescale=-0.3,0.5');
    expect(ndmiUrl).toContain('colormap_name=rdylbu');

    const ndreUrl = buildSatelliteTileUrlTemplate(id, 'ndre');
    expect(ndreUrl).toContain(
      `expression=${encodeURIComponent(buildNormalizedIndexExpression('B08', 'B05', true))}`,
    );
    expect(ndreUrl).toContain('rescale=0,0.65');

    // Baseline < 04.00 (2022 öncesi) sahneler için ofset uygulanmamalı
    expect(
      hasSentinel2RadiometricOffset({ date: '2021-06-15', processingBaseline: '03.00' }),
    ).toBe(false);
    expect(
      hasSentinel2RadiometricOffset({ date: '2026-05-15', processingBaseline: '05.11' }),
    ).toBe(true);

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

  it('Faz 1: canlı Planetary Computer SCL_b1.histogram ([sayılar], [sınıflar]) formatından bulut/gölge oranını doğru ayrıştırır', async () => {
    const mockFetch = vi.fn(async (url: string) => {
      expect(url).toContain('assets=SCL&categorical=true');
      return {
        ok: true,
        json: async () => ({
          properties: {
            statistics: {
              SCL_b1: {
                min: 3,
                max: 9,
                count: 105,
                // Canlı TiTiler formatı: 70 bitki (4), 20 yoğun bulut (9), 10 bulut gölgesi (3), 5 NoData (0)
                histogram: [
                  [5, 10, 70, 20],
                  [0, 3, 4, 9],
                ],
              },
            },
          },
        }),
      };
    }) as unknown as typeof fetch;

    const mask = await fetchParcelCloudMask(
      sampleField.id,
      {
        id: 'S2_LIVE_HIST_TEST',
        date: '2026-05-19',
        datetime: '2026-05-19T09:00:00Z',
        cloudCoverPercent: 5,
      },
      sampleField.geometry,
      { targetDb: testDb, fetchImpl: mockFetch },
    );

    expect(mask).not.toBeNull();
    expect(mask!.validPixelCount).toBe(100);
    expect(mask!.cloudPercent).toBe(20);
    expect(mask!.shadowPercent).toBe(10);
    expect(mask!.contaminatedPercent).toBe(30);
    expect(mask!.isCloudContaminated).toBe(true);
    expect(mask!.warning).toMatch(/%20 bulut, %10 gölge/i);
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

  it('Aşama 1: STAC bulut üst sınırını %55 (limit 50) ile sorgular, boş gelirse %75 kış yedek eşiğine geçer ve aday havuzunu destekler', async () => {
    const requestedCloudLimits: number[] = [];
    const requestedLimits: number[] = [];

    const mockFetch = vi.fn(async (_url: string, init?: RequestInit) => {
      const body = init?.body ? JSON.parse(String(init.body)) : {};
      const cloudLt = body?.query?.['eo:cloud_cover']?.lt;
      requestedCloudLimits.push(cloudLt);
      requestedLimits.push(body?.limit);

      if (cloudLt === DEFAULT_STAC_MAX_CLOUD_COVER) {
        return { ok: true, json: async () => ({ features: [] }) };
      }

      // Kış fallback sorgusunda (%75) 14 benzersiz tarihli sahne dön
      const features = Array.from({ length: 14 }, (_, idx) => {
        const day = String(28 - idx).padStart(2, '0');
        return {
          id: `S2_WINTER_${day}`,
          properties: {
            datetime: `2026-01-${day}T09:00:00Z`,
            'eo:cloud_cover': 58 + (idx % 10),
            's2:processing_baseline': '05.11',
          },
        };
      });
      return { ok: true, json: async () => ({ features }) };
    }) as unknown as typeof fetch;

    const normalRes = await searchSentinel2Scenes([26.55, 41.67, 26.56, 41.68], {
      targetDb: testDb,
      fetchImpl: mockFetch,
      today: new Date('2026-02-01T00:00:00Z'),
    });

    expect(requestedCloudLimits).toEqual([
      DEFAULT_STAC_MAX_CLOUD_COVER,
      FALLBACK_STAC_MAX_CLOUD_COVER,
    ]);
    expect(requestedLimits).toEqual([50, 50]);
    // Normal çağrıda yine 10 geçişle sınırlı
    expect(normalRes.scenes).toHaveLength(MAX_NDVI_SATELLITE_PASSES);

    // Aynı önbellekten parsel SCL ön elemesi için aday havuzu istendiğinde 14 adayın tamamı döner (<= 18)
    const poolRes = await searchSentinel2Scenes([26.55, 41.67, 26.56, 41.68], {
      allowCandidatePool: true,
      targetDb: testDb,
      fetchImpl: mockFetch,
      today: new Date('2026-02-01T00:00:00Z'),
    });
    expect(poolRes.fromCache).toBe(true);
    expect(poolRes.scenes).toHaveLength(14);
    expect(poolRes.scenes.length).toBeLessThanOrEqual(MAX_STAC_CANDIDATE_SCENES);
  });

  it('Aşama 1: 20m bantta (NDMI/NDRE) küçük parselde iç tampon < 15 piksel döndürünce orijinal poligona düşer ve yine < 15 piksel ise düşük piksel uyarısı üretir', async () => {
    // Yaklaşık 4 dekarlık küçük parsel (~65m x 65m)
    const smallParcelGeom: Field['geometry'] = {
      type: 'Polygon',
      coordinates: [
        [
          [26.55, 41.67],
          [26.5508, 41.67],
          [26.5508, 41.6706],
          [26.55, 41.6706],
          [26.55, 41.67],
        ],
      ],
    };

    let statCallCount = 0;
    const mockFetchLowStill = vi.fn(async () => {
      statCallCount += 1;
      // 1. çağrı (-4m iç tamponlu): 6 piksel -> 2. çağrı (orijinal poligon): 11 piksel (hala < 15)
      const count = statCallCount === 1 ? 6 : 11;
      return {
        ok: true,
        json: async () => ({
          properties: {
            statistics: {
              expr: {
                mean: 0.14,
                min: 0.02,
                max: 0.25,
                std: 0.04,
                median: 0.14,
                count,
              },
            },
          },
        }),
      };
    }) as unknown as typeof fetch;

    const scene = {
      id: 'S2_SMALL_20M',
      date: '2026-05-18',
      datetime: '2026-05-18T09:00:00Z',
      cloudCoverPercent: 5,
      processingBaseline: '05.11',
    };

    const lowStat = await fetchParcelIndexStats('f-small', scene, smallParcelGeom, {
      indexId: 'ndmi',
      areaDekar: 4.2,
      edgeGuard: true,
      targetDb: testDb,
      fetchImpl: mockFetchLowStill,
    });

    expect(statCallCount).toBe(2); // İç tamponlu yetersiz kalınca orijinal poligonla 1 yedek sorgu
    expect(lowStat).not.toBeNull();
    expect(lowStat!.edgeGuardApplied).toBe(false);
    expect(lowStat!.pixelCount).toBe(11);
    expect(lowStat!.bandResolutionMeters).toBe(20);
    expect(lowStat!.lowPixelCount).toBe(true);
    expect(lowStat!.lowPixelWarning).toMatch(/20m bantta yalnızca 11 piksel/i);

    // Orijinal poligon >= 15 piksel döndürdüğünde uyarı kalkmalı
    let secondCall = 0;
    const mockFetchRecovered = vi.fn(async () => {
      secondCall += 1;
      const count = secondCall === 1 ? 10 : 18;
      return {
        ok: true,
        json: async () => ({
          properties: {
            statistics: {
              expr: {
                mean: 0.31,
                min: 0.18,
                max: 0.44,
                std: 0.05,
                median: 0.31,
                count,
              },
            },
          },
        }),
      };
    }) as unknown as typeof fetch;

    const recoveredStat = await fetchParcelIndexStats(
      'f-small-2',
      scene,
      smallParcelGeom,
      {
        indexId: 'ndre',
        areaDekar: 6.5,
        edgeGuard: true,
        targetDb: testDb,
        fetchImpl: mockFetchRecovered,
      },
    );
    expect(secondCall).toBe(2);
    expect(recoveredStat!.edgeGuardApplied).toBe(false);
    expect(recoveredStat!.pixelCount).toBe(18);
    expect(recoveredStat!.lowPixelCount).toBe(false);
    expect(recoveredStat!.lowPixelWarning).toBeUndefined();

    // Yardımcı güvenilirlik fonksiyonu 10m vs 20m eşiklerini ayrı uygular
    expect(evaluatePixelReliability('ndvi', 12).lowPixelCount).toBe(false);
    expect(evaluatePixelReliability('ndmi', 12).lowPixelCount).toBe(true);
  });

  it('Aşama 1: parsel üstü bulutlu geçişler varken ek adaylardan temiz geçiş bulur, son geçiş bulutluysa latestCleanStat ve temiz kıyaslama üretir', async () => {
    const mockFetch = vi.fn(async (url: string) => {
      if (url.includes('/stac/v1/search')) {
        return {
          ok: true,
          json: async () => ({
            features: [
              // En son geçiş (D5) parsel üstünde bulutlu, D3 de bulutlu; D4, D2, D1 temiz!
              { id: 'S_D5_CLOUDY', properties: { datetime: '2026-02-25T09:00:00Z', 'eo:cloud_cover': 42 } },
              { id: 'S_D4_CLEAN', properties: { datetime: '2026-02-20T09:00:00Z', 'eo:cloud_cover': 38 } },
              { id: 'S_D3_CLOUDY', properties: { datetime: '2026-02-15T09:00:00Z', 'eo:cloud_cover': 44 } },
              { id: 'S_D2_CLEAN', properties: { datetime: '2026-02-10T09:00:00Z', 'eo:cloud_cover': 31 } },
              { id: 'S_D1_CLEAN', properties: { datetime: '2026-02-05T09:00:00Z', 'eo:cloud_cover': 28 } },
            ],
          }),
        };
      }

      if (url.includes('assets=SCL')) {
        const isCloudy = url.includes('CLOUDY');
        return {
          ok: true,
          json: async () => ({
            properties: {
              statistics: {
                SCL_b1: {
                  histogram: isCloudy
                    ? [
                        [60, 40],
                        [4, 9],
                      ]
                    : [[100], [4]],
                },
              },
            },
          }),
        };
      }

      const meanById: Record<string, number> = {
        S_D5_CLOUDY: 0.14,
        S_D4_CLEAN: 0.42,
        S_D3_CLOUDY: 0.11,
        S_D2_CLEAN: 0.36,
        S_D1_CLEAN: 0.31,
      };
      const matched = Object.keys(meanById).find((k) => url.includes(k)) ?? 'S_D1_CLEAN';
      const mean = meanById[matched];
      return {
        ok: true,
        json: async () => ({
          properties: {
            statistics: {
              expr: {
                mean,
                min: mean - 0.05,
                max: mean + 0.05,
                std: 0.03,
                median: mean,
                count: 240,
              },
            },
          },
        }),
      };
    }) as unknown as typeof fetch;

    // maxPoints: 3 istendi -> ilk 3 adayda 2 bulutlu var, bu yüzden D2 ve D1 taranmalı!
    const result = await fetchFieldSatelliteSeries(sampleField, {
      indexId: 'ndvi',
      maxPoints: 3,
      targetDb: testDb,
      fetchImpl: mockFetch,
      today: new Date('2026-02-26T00:00:00Z'),
    });

    expect(result.statsSeries).toHaveLength(3);
    // En yeni geçiş bulutlu olduğu için korunur + en güncel 2 temiz geçiş (D2, D4) seçilir
    expect(result.statsSeries.map((s) => s.itemId)).toEqual([
      'S_D2_CLEAN',
      'S_D4_CLEAN',
      'S_D5_CLOUDY',
    ]);
    expect(result.latestStat?.itemId).toBe('S_D5_CLOUDY');
    expect(result.latestStat?.isCloudContaminated).toBe(true);
    expect(result.latestCleanStat?.itemId).toBe('S_D4_CLEAN');
    expect(result.latestCleanStat?.mean).toBe(0.42);
    // Kıyaslama bulutlu D5 yerine iki TEMİZ geçiş (D2 -> D4) arasında yapılmalı!
    expect(result.latestComparison?.before.itemId).toBe('S_D2_CLEAN');
    expect(result.latestComparison?.after.itemId).toBe('S_D4_CLEAN');
    expect(result.latestComparison?.meanDelta).toBe(0.06);
    expect(result.latestComparison?.cloudCaveat).toBe(false);
    expect(result.latestComparison?.isDropAlert).toBe(false);

    // pickCleanComparisonPair tek temiz geçişli durumda bulut şerhli geri dönüş yapar
    const pairSingleClean = pickCleanComparisonPair([
      result.statsSeries[1], // S_D4_CLEAN
      result.statsSeries[2], // S_D5_CLOUDY
    ]);
    expect(pairSingleClean.latestCleanStat?.itemId).toBe('S_D4_CLEAN');
    expect(pairSingleClean.comparisonBefore?.itemId).toBe('S_D4_CLEAN');
    expect(pairSingleClean.comparisonAfter?.itemId).toBe('S_D5_CLOUDY');
  });

  it('Aşama 1: NDMI serisinde aynı sahnenin NDVI ortalamasını (pairedNdviMean) önbellekten veya tekil hafif sorgudan eşleştirir', async () => {
    // Eski sahnenin NDVI değeri zaten önbellekte olsun (ek ağ çağrısı yapılmamalı)
    await testDb.weather_cache.put({
      fieldId: `ndvi_stat_v2:${sampleField.id}:NDMI_OLD`,
      fetchedAt: new Date().toISOString(),
      payload: {
        itemId: 'NDMI_OLD',
        date: '2026-04-10',
        cloudCoverPercent: 2,
        mean: 0.21,
        min: 0.12,
        max: 0.31,
        std: 0.04,
        median: 0.21,
        pixelCount: 300,
      },
    });

    let ndviStatRequests = 0;
    const mockFetch = vi.fn(async (url: string) => {
      if (url.includes('/stac/v1/search')) {
        return {
          ok: true,
          json: async () => ({
            features: [
              { id: 'NDMI_NEW', properties: { datetime: '2026-04-20T09:00:00Z', 'eo:cloud_cover': 4 } },
              { id: 'NDMI_OLD', properties: { datetime: '2026-04-10T09:00:00Z', 'eo:cloud_cover': 2 } },
            ],
          }),
        };
      }
      if (url.includes('assets=SCL')) {
        return {
          ok: true,
          json: async () => ({
            properties: { statistics: { SCL_b1: { histogram: [[100], [4]] } } },
          }),
        };
      }
      // NDVI sorgusu (B04 içerir) vs NDMI sorgusu (B11 içerir)
      const isNdviQuery = url.includes('B04');
      if (isNdviQuery) {
        ndviStatRequests += 1;
        return {
          ok: true,
          json: async () => ({
            properties: {
              statistics: {
                expr: {
                  mean: 0.24,
                  min: 0.15,
                  max: 0.35,
                  std: 0.05,
                  median: 0.24,
                  count: 300,
                },
              },
            },
          }),
        };
      }
      return {
        ok: true,
        json: async () => ({
          properties: {
            statistics: {
              expr: {
                mean: 0.12,
                min: 0.01,
                max: 0.22,
                std: 0.04,
                median: 0.12,
                count: 90,
              },
            },
          },
        }),
      };
    }) as unknown as typeof fetch;

    const result = await fetchFieldSatelliteSeries(sampleField, {
      indexId: 'ndmi',
      maxPoints: 2,
      targetDb: testDb,
      fetchImpl: mockFetch,
      today: new Date('2026-04-25T00:00:00Z'),
    });

    // Sadece önbellekte olmayan en güncel sahne için 1 hafif NDVI sorgusu yapılmalı
    expect(ndviStatRequests).toBe(1);
    expect(result.statsSeries[0].itemId).toBe('NDMI_OLD');
    expect(result.statsSeries[0].pairedNdviMean).toBe(0.21);
    expect(result.statsSeries[1].itemId).toBe('NDMI_NEW');
    expect(result.statsSeries[1].pairedNdviMean).toBe(0.24);
  });
});
