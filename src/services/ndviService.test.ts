import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { TarlaMetriDatabase } from '../db/database';
import type { Field } from '../types';
import {
  buildNdviTileUrlTemplate,
  classifyNdviHealth,
  fetchFieldNdviTimeSeries,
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
});
