import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import { db } from '../../db/database';
import type { Field, FieldActivity } from '../../types';
import { SatelliteHealthDashboard } from './SatelliteHealthDashboard';

const sampleFields: Field[] = [
  {
    id: 'f-healthy',
    customName: 'Güçlü Tarla',
    ownershipType: 'own',
    currentCrop: 'Buğday',
    color: '#eab308',
    calculatedAreaDekar: 45,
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
    center: [26.5525, 41.6725],
    createdAt: '2026-01-01T00:00:00Z',
    updatedAt: '2026-01-01T00:00:00Z',
  },
  {
    id: 'f-alert',
    customName: 'Sorunlu Tarla',
    ownershipType: 'own',
    currentCrop: 'Mısır',
    color: '#22c55e',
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
    center: [26.6525, 41.7225],
    createdAt: '2026-01-01T00:00:00Z',
    updatedAt: '2026-01-01T00:00:00Z',
  },
  {
    id: 'f-cloudy',
    customName: 'Bulutlu Tarla',
    ownershipType: 'rented',
    currentCrop: 'Ayçiçeği',
    color: '#38bdf8',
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
    center: [26.7525, 41.7825],
    createdAt: '2026-01-01T00:00:00Z',
    updatedAt: '2026-01-01T00:00:00Z',
  },
  {
    id: 'f-neighbor',
    customName: 'Komşu Parsel',
    ownershipType: 'neighbor',
    color: '#9ca3af',
    calculatedAreaDekar: 20,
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
    center: [26.5525, 41.6725],
    createdAt: '2026-01-01T00:00:00Z',
    updatedAt: '2026-01-01T00:00:00Z',
  },
];

const sampleActivities: FieldActivity[] = [
  {
    id: 'act-fert-1',
    fieldId: 'f-healthy',
    activityType: 'fertilizer',
    date: '2026-05-12',
    fertilizerDetails: {
      fertilizerType: 'Üre %46',
      amountPerDekar: 20,
      totalAmount: 900,
      unit: 'kg',
    },
    createdAt: '2026-05-12T08:00:00Z',
    updatedAt: '2026-05-12T08:00:00Z',
  },
];

describe('SatelliteHealthDashboard — Faz 2 Uydu & Bitki Sağlığı Sekmesi', () => {
  beforeEach(async () => {
    await db.weather_cache.clear();
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('aktif tarla olmadığında (yalnızca komşu parsel varsa) boş durum ekranı gösterir', () => {
    render(
      <SatelliteHealthDashboard
        fields={[sampleFields[3]]}
        activities={[]}
      />,
    );
    expect(
      screen.getByText(/Kayıtlı Tarla Bulunamadı/i),
    ).toBeInTheDocument();
  });

  it('tek tıkla tüm tarlaları tarar, ani düşüş alarmını gösterir, bulutlu düşüşte yanlış alarm vermez ve sıralar', async () => {
    const onShowOnMap = vi.fn();

    vi.spyOn(globalThis, 'fetch').mockImplementation(async (input, init) => {
      const url = String(input);
      const bodyStr = init?.body ? String(init.body) : '';

      if (url.includes('/stac/v1/search')) {
        return {
          ok: true,
          json: async () => ({
            features: [
              {
                id: 'SCAN_NEW',
                properties: {
                  datetime: '2026-05-18T09:00:00Z',
                  'eo:cloud_cover': 2,
                },
              },
              {
                id: 'SCAN_PREV',
                properties: {
                  datetime: '2026-05-08T09:00:00Z',
                  'eo:cloud_cover': 3,
                },
              },
            ],
          }),
        } as Response;
      }

      const isAlertField = bodyStr.includes('26.65');
      const isCloudyField = bodyStr.includes('26.75');
      const isNew = url.includes('SCAN_NEW');

      if (url.includes('assets=SCL')) {
        const categories =
          isCloudyField && isNew ? { '4': 60, '9': 40 } : { '4': 100 };
        return {
          ok: true,
          json: async () => ({
            properties: { statistics: { SCL: { categories } } },
          }),
        } as Response;
      }

      let mean = 0.74;
      if (isAlertField) mean = isNew ? 0.5 : 0.68; // -0.18 gerçek ani düşüş
      else if (isCloudyField) mean = isNew ? 0.28 : 0.65; // bulut kaynaklı sahte düşüş
      else mean = isNew ? 0.75 : 0.66;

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
      } as Response;
    });

    render(
      <SatelliteHealthDashboard
        fields={sampleFields}
        activities={sampleActivities}
        onShowOnMap={onShowOnMap}
      />,
    );

    // Komşu hariç 3 aktif tarla görünmeli
    expect(screen.getByTestId('satellite-bulk-scan-btn')).toHaveTextContent(
      /Tüm Tarlaları Tara \(3\)/i,
    );

    fireEvent.click(screen.getByTestId('satellite-bulk-scan-btn'));

    // Ani düşüş alarm bandında sadece Sorunlu Tarla görünmeli
    const alertBanner = await screen.findByTestId('satellite-drop-alert-banner');
    expect(alertBanner).toHaveTextContent(/1 tarlada belirgin gerileme/i);
    expect(alertBanner).toHaveTextContent(/Sorunlu Tarla/i);
    expect(alertBanner).not.toHaveTextContent(/Bulutlu Tarla/i);

    // Sıralama: 1. Sorunlu Tarla (alarm), 2. Bulutlu Tarla, 3. Güçlü Tarla
    const rows = screen.getAllByTestId('satellite-scan-row');
    expect(rows).toHaveLength(3);
    expect(rows[0]).toHaveTextContent('Sorunlu Tarla');
    expect(rows[1]).toHaveTextContent('Bulutlu Tarla');
    expect(rows[1]).toHaveTextContent(/%40 Bulut\/Gölge/i);
    expect(rows[2]).toHaveTextContent('Güçlü Tarla');

    // Alarm kartından Haritada Gör tıklandığında doğru parametrelerle çağrılmalı
    const mapBtns = screen.getAllByRole('button', { name: 'Haritada Gör' });
    fireEvent.click(mapBtns[0]);
    expect(onShowOnMap).toHaveBeenCalledWith(
      expect.objectContaining({
        field: expect.objectContaining({ id: 'f-alert' }),
        indexId: 'ndvi',
        sceneId: 'SCAN_NEW',
        compareSceneId: 'SCAN_PREV',
      }),
    );
  });

  it('seçili tarlada katman değişimi (NDMI), işlemlerle birleşik grafik, iki tarih kıyaslama ve Gerçek Uydu (RGB) bağlantısını çalıştırır', async () => {
    const onShowOnMap = vi.fn();

    vi.spyOn(globalThis, 'fetch').mockImplementation(async (input) => {
      const url = String(input);
      if (url.includes('/stac/v1/search')) {
        return {
          ok: true,
          json: async () => ({
            features: [
              {
                id: 'S2_MAY18',
                properties: {
                  datetime: '2026-05-18T09:00:00Z',
                  'eo:cloud_cover': 1.5,
                },
              },
              {
                id: 'S2_MAY05',
                properties: {
                  datetime: '2026-05-05T09:00:00Z',
                  'eo:cloud_cover': 2.0,
                },
              },
            ],
          }),
        } as Response;
      }

      if (url.includes('assets=SCL')) {
        return {
          ok: true,
          json: async () => ({
            properties: { statistics: { SCL: { categories: { '4': 100 } } } },
          }),
        } as Response;
      }

      const isNew = url.includes('S2_MAY18');
      return {
        ok: true,
        json: async () => ({
          properties: {
            statistics: {
              '(B08-B11)/(B08+B11)': isNew
                ? { mean: 0.31, min: 0.12, max: 0.44, std: 0.06, median: 0.31, count: 310 }
                : { mean: 0.16, min: 0.02, max: 0.28, std: 0.07, median: 0.15, count: 310 },
            },
          },
        }),
      } as Response;
    });

    render(
      <SatelliteHealthDashboard
        fields={sampleFields}
        activities={sampleActivities}
        initialFieldId="f-healthy"
        onShowOnMap={onShowOnMap}
      />,
    );

    // Su & Nem Stresi (NDMI) katmanına geç
    fireEvent.click(screen.getByTestId('satellite-index-btn-ndmi'));
    fireEvent.click(screen.getByTestId('satellite-analyze-field-btn'));

    expect(
      await screen.findByTestId('satellite-field-latest-score'),
    ).toHaveTextContent('0,31');

    // İşlemlerle birleşik grafik ve gübreleme (Üre %46) işaretçisi görünmeli
    expect(screen.getByTestId('satellite-combined-trend-svg')).toBeInTheDocument();
    expect(screen.getAllByTestId('satellite-chart-activity-marker')).toHaveLength(1);
    expect(screen.getByTestId('satellite-activity-legend')).toHaveTextContent(
      /Gübreleme \(Üre %46\)/i,
    );

    // İki tarih kıyaslama paneli (+0,15 artış)
    const comparePanel = screen.getByTestId('satellite-date-compare');
    expect(comparePanel).toHaveTextContent(/\+0,15/);

    // Tarihleri yer değiştirince fark negatife dönmeli (-0,15)
    fireEvent.click(
      screen.getByRole('button', {
        name: /Karşılaştırma tarihlerini yer değiştir/i,
      }),
    );
    await waitFor(() => {
      expect(screen.getByTestId('satellite-compare-verdict')).toHaveTextContent(
        /-0,15/,
      );
    });

    // Gerçek Uydu (RGB) ile Doğrula butonu truecolor katmanıyla haritayı açmalı
    fireEvent.click(screen.getByTestId('satellite-open-truecolor-btn'));
    expect(onShowOnMap).toHaveBeenCalledWith(
      expect.objectContaining({
        field: expect.objectContaining({ id: 'f-healthy' }),
        indexId: 'truecolor',
        sceneId: 'S2_MAY18',
      }),
    );
  });
});
