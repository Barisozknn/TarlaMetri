import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, waitFor } from '@testing-library/react';
import { db } from '../../db/database';
import type { Field } from '../../types';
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

    fetchSpy.mockRestore();
  });
});
