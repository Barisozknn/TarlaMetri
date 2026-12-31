import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import { db } from '../../db/database';
import type { CropSeason, Field, FieldActivity } from '../../types';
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

  it('Aşama 3: fenoloji bağlamı (ekim dönemi), seyrek örtü NDMI toprak nemi şerhi, 20m düşük piksel notu, son temiz geçiş ve bulutlu geçişleri gizle filtresini gösterir', async () => {
    const wheatSeason: CropSeason = {
      id: 'season-dec-wheat',
      fieldId: 'f-healthy',
      seasonLabel: '2025-2026 Sezonu',
      cropName: 'Buğday',
      plantingDate: '2025-11-10',
      status: 'active',
      createdAt: '2025-11-10T08:00:00Z',
      updatedAt: '2025-11-10T08:00:00Z',
    };

    vi.spyOn(globalThis, 'fetch').mockImplementation(async (input) => {
      const url = String(input);
      if (url.includes('/stac/v1/search')) {
        return {
          ok: true,
          json: async () => ({
            features: [
              {
                id: 'S2_DEC18_CLOUDY',
                properties: { datetime: '2025-12-18T09:00:00Z', 'eo:cloud_cover': 40 },
              },
              {
                id: 'S2_DEC12_CLEAN',
                properties: { datetime: '2025-12-12T09:00:00Z', 'eo:cloud_cover': 15 },
              },
              {
                id: 'S2_DEC02_CLEAN',
                properties: { datetime: '2025-12-02T09:00:00Z', 'eo:cloud_cover': 10 },
              },
            ],
          }),
        } as Response;
      }

      if (url.includes('assets=SCL')) {
        const isCloudy = url.includes('S2_DEC18_CLOUDY');
        return {
          ok: true,
          json: async () => ({
            properties: {
              statistics: {
                SCL_b1: {
                  histogram: isCloudy
                    ? [
                        [55, 45],
                        [4, 9],
                      ]
                    : [[100], [4]],
                },
              },
            },
          }),
        } as Response;
      }

      // NDMI için paired NDVI çapraz sorgusu (B04 içerir) -> 0.22 (seyrek örtü!)
      if (url.includes('B04')) {
        const isCloudy = url.includes('S2_DEC18_CLOUDY');
        const isMid = url.includes('S2_DEC12_CLEAN');
        const mean = isCloudy ? 0.12 : isMid ? 0.22 : 0.19;
        return {
          ok: true,
          json: async () => ({
            properties: {
              statistics: {
                expr: {
                  mean,
                  min: mean - 0.04,
                  max: mean + 0.04,
                  std: 0.03,
                  median: mean,
                  count: 250,
                },
              },
            },
          }),
        } as Response;
      }

      // NDMI (B11 içerir) -> 20m düşük piksel (9 piksel!)
      const isCloudy = url.includes('S2_DEC18_CLOUDY');
      const isMid = url.includes('S2_DEC12_CLEAN');
      const mean = isCloudy ? -0.15 : isMid ? 0.18 : 0.1;
      return {
        ok: true,
        json: async () => ({
          properties: {
            statistics: {
              expr: {
                mean,
                min: mean - 0.05,
                max: mean + 0.05,
                std: 0.04,
                median: mean,
                count: 9,
              },
            },
          },
        }),
      } as Response;
    });

    render(
      <SatelliteHealthDashboard
        fields={sampleFields}
        seasons={[wheatSeason]}
        activities={[]}
        initialFieldId="f-healthy"
      />,
    );

    // 1) Su Stresi (NDMI) seç ve analiz et
    fireEvent.click(screen.getByTestId('satellite-index-btn-ndmi'));
    fireEvent.click(screen.getByTestId('satellite-analyze-field-btn'));

    // Fenoloji bağlamı (Buğday • Erken Çıkış (32. gün)) — son temiz geçiş (12.12.2025) bazlı
    const agronomyBox = await screen.findByTestId('satellite-agronomy-context');
    expect(agronomyBox).toHaveTextContent(/Buğday/i);
    expect(agronomyBox).toHaveTextContent(/Erken Çıkış \(32\. gün\)/i);

    // Son geçiş bulutlu olduğu için hem bulut uyarısı hem "Son Temiz (Bulutsuz) Geçiş" görünmeli
    expect(screen.getByTestId('satellite-cloud-warning')).toBeInTheDocument();
    expect(screen.getByTestId('satellite-latest-clean-stat')).toHaveTextContent(
      /Son Temiz \(Bulutsuz\) Geçiş: 0,18/i,
    );

    // Seyrek örtü NDMI toprak nemi yanılgısı şerhi (NDVI: 0,22 < 0,30)
    expect(screen.getByTestId('satellite-ndmi-soil-caveat')).toHaveTextContent(
      /Bitki örtüsü seyrek \(NDVI: 0,22 < 0,30\)/i,
    );

    // 20m düşük piksel güvenilirlik notu (9 piksel)
    expect(screen.getByTestId('satellite-low-pixel-warning')).toHaveTextContent(
      /20m bantta yalnızca 9 piksel/i,
    );

    // Varsayılan A/B kıyaslama bulutlu S2_DEC18_CLOUDY yerine iki TEMİZ geçişi (0,10 -> 0,18 = +0,08) seçmeli
    expect(screen.getByTestId('satellite-compare-verdict')).toHaveTextContent(
      /\+0,08/,
    );

    // Grafikte "Bulutlu geçişleri gizle (1)" anahtarı çalışmalı
    const hideBtn = screen.getByTestId('satellite-hide-cloudy-toggle');
    expect(hideBtn).toHaveAttribute('aria-pressed', 'false');
    expect(hideBtn).toHaveTextContent(/Bulutlu geçişleri gizle \(1\)/i);
    fireEvent.click(hideBtn);
    expect(hideBtn).toHaveAttribute('aria-pressed', 'true');
    expect(hideBtn).toHaveTextContent(/Bulutlu geçişler gizli \(1\)/i);
  });

  it('Aşama 3: toplu taramada hasat edilmiş tarladaki NDVI düşüşünde yalancı ani düşüş alarmı üretmez', async () => {
    const harvestedSeason: CropSeason = {
      id: 'season-harvested-corn',
      fieldId: 'f-alert',
      seasonLabel: '2026 Sezonu',
      cropName: 'Mısır',
      plantingDate: '2026-01-10',
      harvestDate: '2026-05-12',
      status: 'harvested',
      createdAt: '2026-01-10T08:00:00Z',
      updatedAt: '2026-05-12T08:00:00Z',
    };

    vi.spyOn(globalThis, 'fetch').mockImplementation(async (input) => {
      const url = String(input);
      if (url.includes('/stac/v1/search')) {
        return {
          ok: true,
          json: async () => ({
            features: [
              { id: 'HARV_NEW', properties: { datetime: '2026-05-18T09:00:00Z', 'eo:cloud_cover': 1 } },
              { id: 'HARV_PREV', properties: { datetime: '2026-05-08T09:00:00Z', 'eo:cloud_cover': 2 } },
            ],
          }),
        } as Response;
      }
      if (url.includes('assets=SCL')) {
        return {
          ok: true,
          json: async () => ({
            properties: { statistics: { SCL_b1: { histogram: [[100], [4]] } } },
          }),
        } as Response;
      }
      const isNew = url.includes('HARV_NEW');
      const mean = isNew ? 0.16 : 0.44; // -0.28 hasat kaynaklı düşüş
      return {
        ok: true,
        json: async () => ({
          properties: {
            statistics: {
              expr: {
                mean,
                min: 0.1,
                max: 0.5,
                std: 0.04,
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
        fields={[sampleFields[1]]} // yalnızca f-alert
        seasons={[harvestedSeason]}
        activities={[]}
      />,
    );

    fireEvent.click(screen.getByTestId('satellite-bulk-scan-btn'));
    const row = await screen.findByTestId('satellite-scan-row');
    expect(row).toHaveTextContent(/Hasat Sonrası/i);
    expect(row).toHaveTextContent(/Doğal \/ Hasat Düşüşü/i);
    expect(
      screen.queryByTestId('satellite-drop-alert-banner'),
    ).not.toBeInTheDocument();
  });

  it('GDD entegrasyonu: Open-Meteo günlük sıcaklık verisiyle GDD rozeti, sıcaklık bazlı evre ve bilimsel referans gösterir', async () => {
    const wheatSeason: CropSeason = {
      id: 'season-gdd-wheat',
      fieldId: 'f-healthy',
      seasonLabel: '2025-2026 Sezonu',
      cropName: 'Buğday',
      plantingDate: '2025-11-10',
      status: 'active',
      createdAt: '2025-11-10T08:00:00Z',
      updatedAt: '2025-11-10T08:00:00Z',
    };

    // 10 Kasım -> 19 Ocak (71 gün, günlük 3 GDD -> ~213 GDD -> Kardeşlenme)
    const climateDates: string[] = [];
    const baseMs = Date.UTC(2025, 10, 10);
    for (let i = 0; i < 75; i += 1) {
      climateDates.push(
        new Date(baseMs + i * 24 * 60 * 60 * 1000).toISOString().slice(0, 10),
      );
    }

    vi.spyOn(globalThis, 'fetch').mockImplementation(async (input) => {
      const url = String(input);
      if (url.includes('open-meteo.com')) {
        return {
          ok: true,
          json: async () => ({
            daily: {
              time: climateDates,
              precipitation_sum: climateDates.map(() => 0),
              temperature_2m_max: climateDates.map(() => 6),
              temperature_2m_min: climateDates.map(() => 0),
              et0_fao_evapotranspiration: climateDates.map(() => 1),
            },
          }),
        } as Response;
      }
      if (url.includes('/stac/v1/search')) {
        return {
          ok: true,
          json: async () => ({
            features: [
              {
                id: 'S2_GDD_JAN19',
                properties: { datetime: '2026-01-19T09:00:00Z', 'eo:cloud_cover': 5 },
              },
            ],
          }),
        } as Response;
      }
      if (url.includes('assets=SCL')) {
        return {
          ok: true,
          json: async () => ({
            properties: { statistics: { SCL_b1: { histogram: [[100], [4]] } } },
          }),
        } as Response;
      }
      return {
        ok: true,
        json: async () => ({
          properties: {
            statistics: {
              expr: {
                mean: 0.34,
                min: 0.24,
                max: 0.44,
                std: 0.04,
                median: 0.34,
                count: 280,
              },
            },
          },
        }),
      } as Response;
    });

    render(
      <SatelliteHealthDashboard
        fields={[sampleFields[0]]}
        seasons={[wheatSeason]}
        activities={[]}
        initialFieldId="f-healthy"
      />,
    );

    fireEvent.click(screen.getByTestId('satellite-analyze-field-btn'));

    expect(await screen.findByTestId('satellite-gdd-badge')).toHaveTextContent(
      /GDD Sıcaklık Bazlı/i,
    );
    expect(screen.getByTestId('satellite-agronomy-context')).toHaveTextContent(
      /Kardeşlenme \(213 GDD • 70\. gün\)/i,
    );
    expect(screen.getByTestId('satellite-gdd-reference')).toHaveTextContent(
      /Miller et al\. \(2001\) \/ Zadoks/i,
    );
    expect(screen.getByTestId('satellite-field-health-badge')).toHaveTextContent(
      /Dönemine Göre Normal/i,
    );
  });

  it('aramalı tarla seçici penceresinden ürün filtresi veya arama ile tarla değiştirilebilir', () => {
    render(
      <SatelliteHealthDashboard
        fields={sampleFields}
        activities={[]}
        initialFieldId="f-healthy"
      />,
    );

    const pickerBtn = screen.getByTestId('satellite-field-picker');
    expect(pickerBtn).toHaveTextContent(/Güçlü Tarla/i);

    fireEvent.click(pickerBtn);
    expect(screen.getByTestId('searchable-field-picker-dialog')).toBeInTheDocument();

    // Ürüne Göre filtresi ile Mısır seçip Sorunlu Tarla'ya geç
    fireEvent.click(screen.getByRole('button', { name: 'Ürüne Göre' }));
    fireEvent.click(screen.getByRole('button', { name: 'Mısır (1)' }));
    fireEvent.click(screen.getByRole('option', { name: /Sorunlu Tarla/i }));

    expect(
      screen.queryByTestId('searchable-field-picker-dialog'),
    ).not.toBeInTheDocument();
    expect(screen.getByTestId('satellite-field-picker')).toHaveTextContent(
      /Sorunlu Tarla/i,
    );
  });
});
