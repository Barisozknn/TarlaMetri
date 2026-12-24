import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import { db } from '../../db/database';
import type { CropSeason, Field } from '../../types';
import { FieldWeatherCard } from './FieldWeatherCard';

const sampleFields: Field[] = [
  {
    id: 'f-weather-1',
    customName: 'Dere Boyu Tarla',
    ownershipType: 'own',
    color: '#eab308',
    calculatedAreaDekar: 42.5,
    geometry: {
      type: 'Polygon',
      coordinates: [[[32.77, 37.57], [32.78, 37.57], [32.78, 37.58], [32.77, 37.57]]],
    },
    center: [32.7758, 37.572],
    createdAt: '2026-01-01T00:00:00Z',
    updatedAt: '2026-01-01T00:00:00Z',
  },
];

describe('FieldWeatherCard — Tarla Hava Durumu & İlaçlama Uyarısı Ekranı', () => {
  beforeEach(async () => {
    await db.weather_cache.clear();
  });

  it('canlı hava durumunu, ilaçlama uygunluğunu ve zirai don uyarısını gösterir', async () => {
    const nowIso = new Date().toISOString().slice(0, 13) + ':00';
    const nextIso =
      new Date(Date.now() + 60 * 60 * 1000).toISOString().slice(0, 13) + ':00';

    const fetchSpy = vi.spyOn(globalThis, 'fetch').mockResolvedValue({
      ok: true,
      json: async () => ({
        latitude: 37.572,
        longitude: 32.7758,
        hourly: {
          time: [nowIso, nextIso],
          temperature_2m: [19.4, 20.1],
          relative_humidity_2m: [55, 52],
          precipitation_probability: [5, 5],
          precipitation: [0, 0],
          wind_speed_10m: [7, 8],
          wind_direction_10m: [45, 45],
          soil_temperature_0cm: [16.2, 16.8],
          weather_code: [0, 0],
        },
        daily: {
          time: ['2026-04-02'],
          weather_code: [0],
          temperature_2m_max: [14],
          temperature_2m_min: [-1.5],
          precipitation_sum: [0],
          precipitation_probability_max: [10],
          wind_speed_10m_max: [18],
        },
      }),
    } as Response);

    render(<FieldWeatherCard fields={sampleFields} />);

    await waitFor(() => {
      expect(screen.getByTestId('spraying-alert-banner')).toHaveAttribute(
        'data-spraying-status',
        'suitable',
      );
    });

    expect(screen.getByTestId('spraying-alert-banner')).toHaveTextContent(
      'İlaçlamaya Uygun',
    );
    expect(screen.getByTestId('best-spraying-windows')).toBeInTheDocument();
    expect(screen.getByTestId('agri-weather-alerts')).toHaveTextContent(
      'Zirai Don Riski',
    );

    // 24 saatlik karttan ilk saate tıklandığında o saatin Delta-T ve değerlendirme gerekçesi açılmalı
    const hourCards = screen.getAllByTestId('hourly-spray-card');
    fireEvent.click(hourCards[0]);
    expect(screen.getByTestId('hourly-spray-detail')).toHaveTextContent('Delta-T');

    fetchSpy.mockRestore();
  });

  it('ekim sezonu olan tarlada sezonluk toplam yağış (mm) kartını ve aylık dağılımı gösterir', async () => {
    const nowIso = new Date().toISOString().slice(0, 13) + ':00';
    const seasons: CropSeason[] = [
      {
        id: 'season-rain-1',
        fieldId: 'f-weather-1',
        seasonLabel: '2025-2026 Sezonu',
        cropName: 'Buğday',
        plantingDate: '2025-10-15',
        harvestDate: '2026-01-15',
        status: 'harvested',
        createdAt: '2025-10-15T00:00:00Z',
        updatedAt: '2026-01-15T00:00:00Z',
      },
    ];

    const fetchSpy = vi.spyOn(globalThis, 'fetch').mockImplementation(async (input) => {
      const url = String(input);
      if (url.includes('archive-api.open-meteo.com')) {
        return {
          ok: true,
          json: async () => ({
            daily: {
              time: ['2025-10-20', '2025-11-12', '2025-12-28'],
              precipitation_sum: [22.5, 34.0, 18.5],
            },
          }),
        } as Response;
      }
      return {
        ok: true,
        json: async () => ({
          latitude: 37.572,
          longitude: 32.7758,
          hourly: {
            time: [nowIso],
            temperature_2m: [18],
            relative_humidity_2m: [55],
            precipitation_probability: [5],
            precipitation: [0],
            wind_speed_10m: [7],
            wind_direction_10m: [45],
            soil_temperature_0cm: [15],
            weather_code: [0],
          },
          daily: {
            time: ['2026-04-02'],
            weather_code: [0],
            temperature_2m_max: [20],
            temperature_2m_min: [8],
            precipitation_sum: [0],
            precipitation_probability_max: [10],
            wind_speed_10m_max: [12],
          },
        }),
      } as Response;
    });

    render(<FieldWeatherCard fields={sampleFields} seasons={seasons} />);

    await waitFor(() => {
      expect(screen.getByTestId('seasonal-rainfall-total')).toHaveTextContent('75 mm');
    });
    expect(screen.getByTestId('seasonal-rainfall-days')).toHaveTextContent('3 gün');
    expect(screen.getByTestId('seasonal-rainfall-card')).toHaveTextContent('Eki 25');

    fetchSpy.mockRestore();
  });

  it('Faz 2 (P1-3): hızlı tarla değiştirildiğinde geç dönen eski tarla yanıtı yeni seçilen tarlayı ezmez', async () => {
    const nowIso = new Date().toISOString().slice(0, 13) + ':00';
    const twoFields: Field[] = [
      sampleFields[0],
      {
        ...sampleFields[0],
        id: 'f-weather-2',
        customName: 'Kuzey Sırt Tarla',
        center: [26.555, 41.677],
      },
    ];

    let resolveFieldA!: (res: Response) => void;
    const fieldAPromise = new Promise<Response>((resolve) => {
      resolveFieldA = resolve;
    });

    const fetchSpy = vi.spyOn(globalThis, 'fetch').mockImplementation(async (input) => {
      const url = String(input);
      if (url.includes('37.57200')) {
        return fieldAPromise;
      }
      return {
        ok: true,
        json: async () => ({
          latitude: 41.677,
          longitude: 26.555,
          hourly: {
            time: [nowIso],
            temperature_2m: [29.4],
            relative_humidity_2m: [48],
            precipitation_probability: [0],
            precipitation: [0],
            wind_speed_10m: [6],
            wind_direction_10m: [90],
            soil_temperature_0cm: [22],
            weather_code: [0],
          },
          daily: {
            time: ['2026-07-01'],
            weather_code: [0],
            temperature_2m_max: [31],
            temperature_2m_min: [18],
            precipitation_sum: [0],
            precipitation_probability_max: [5],
            wind_speed_10m_max: [10],
          },
        }),
      } as Response;
    });

    render(<FieldWeatherCard fields={twoFields} />);

    // Field A henüz yanıt dönmeden Field B'ye geç
    fireEvent.change(screen.getByLabelText('Hava durumu tarlası seç'), {
      target: { value: 'f-weather-2' },
    });

    await waitFor(() => {
      expect(screen.getByText('29.4°C')).toBeInTheDocument();
    });

    // Şimdi geç kalan Field A yanıtını (11.1°C) serbest bırak — ekrandaki Field B'yi (29.4°C) ASLA ezmemeli
    resolveFieldA({
      ok: true,
      json: async () => ({
        latitude: 37.572,
        longitude: 32.7758,
        hourly: {
          time: [nowIso],
          temperature_2m: [11.1],
          relative_humidity_2m: [70],
          precipitation_probability: [40],
          precipitation: [2],
          wind_speed_10m: [15],
          wind_direction_10m: [0],
          weather_code: [61],
        },
        daily: {
          time: ['2026-07-01'],
          weather_code: [61],
          temperature_2m_max: [15],
          temperature_2m_min: [4],
          precipitation_sum: [5],
          precipitation_probability_max: [50],
          wind_speed_10m_max: [20],
        },
      }),
    } as Response);

    await new Promise((r) => setTimeout(r, 30));
    expect(screen.getByText('29.4°C')).toBeInTheDocument();
    expect(screen.queryByText('11.1°C')).not.toBeInTheDocument();

    fetchSpy.mockRestore();
  });

  it('Faz 1: ekim sezonu olan tarlada GDD sıcaklık toplamı, fenolojik gelişim evresi, don/ET₀ özetini ve SVG grafiği gösterir', async () => {
    const nowIso = new Date().toISOString().slice(0, 13) + ':00';
    const seasons: CropSeason[] = [
      {
        id: 'season-gdd-1',
        fieldId: 'f-weather-1',
        seasonLabel: '2025-2026 Sezonu',
        cropName: 'Buğday',
        plantingDate: '2025-10-15',
        harvestDate: '2026-01-15',
        status: 'harvested',
        createdAt: '2025-10-15T00:00:00Z',
        updatedAt: '2026-01-15T00:00:00Z',
      },
    ];

    // 25 gün boyunca Tmax=16, Tmin=4 -> gün başına 10 GDD = 250 GDD (Buğday: Kardeşlenme evresi)
    const dates = Array.from({ length: 25 }, (_, i) => {
      const dt = new Date(Date.UTC(2025, 9, 16 + i));
      return dt.toISOString().slice(0, 10);
    });

    const fetchSpy = vi.spyOn(globalThis, 'fetch').mockImplementation(async (input) => {
      const url = String(input);
      if (url.includes('archive-api.open-meteo.com')) {
        return {
          ok: true,
          json: async () => ({
            daily: {
              time: dates,
              precipitation_sum: dates.map((_, i) => (i % 5 === 0 ? 10 : 0)),
              temperature_2m_max: dates.map(() => 16),
              temperature_2m_min: dates.map((_, i) => (i === 0 ? -2 : 4)),
              et0_fao_evapotranspiration: dates.map(() => 2.5),
            },
          }),
        } as Response;
      }
      return {
        ok: true,
        json: async () => ({
          latitude: 37.572,
          longitude: 32.7758,
          hourly: {
            time: [nowIso],
            temperature_2m: [18],
            relative_humidity_2m: [55],
            precipitation_probability: [5],
            precipitation: [0],
            wind_speed_10m: [7],
            wind_direction_10m: [45],
            soil_temperature_0cm: [15],
            weather_code: [0],
          },
          daily: {
            time: ['2026-04-02'],
            weather_code: [0],
            temperature_2m_max: [20],
            temperature_2m_min: [8],
            precipitation_sum: [0],
            precipitation_probability_max: [10],
            wind_speed_10m_max: [12],
          },
        }),
      } as Response;
    });

    render(<FieldWeatherCard fields={sampleFields} seasons={seasons} />);

    await waitFor(() => {
      expect(screen.getByTestId('seasonal-gdd-total')).toHaveTextContent('248');
    });
    expect(screen.getByTestId('seasonal-gdd-stage')).toHaveTextContent('Kardeşlenme');
    expect(screen.getByTestId('seasonal-gdd-phenology')).toHaveTextContent(
      'Buğday Fenolojik Gelişim Takibi',
    );
    expect(screen.getByTestId('seasonal-climate-extras')).toHaveTextContent('1 gün'); // 1 don günü
    expect(screen.getByTestId('seasonal-climate-svg-chart')).toBeInTheDocument();

    fetchSpy.mockRestore();
  });
});
