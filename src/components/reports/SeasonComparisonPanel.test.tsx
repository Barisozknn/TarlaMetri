import { describe, it, expect, vi } from 'vitest';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import type { CropSeason, Field, FieldActivity } from '../../types';
import { SeasonComparisonPanel } from './SeasonComparisonPanel';

const fields: Field[] = [
  {
    id: 'f-1',
    customName: 'Köy Önü Tarla',
    ownershipType: 'own',
    currentCrop: 'Buğday',
    color: '#eab308',
    calculatedAreaDekar: 25,
    geometry: {
      type: 'Polygon',
      coordinates: [[[32.5, 37.87], [32.51, 37.87], [32.51, 37.88], [32.5, 37.87]]],
    },
    center: [32.505, 37.875],
    createdAt: '2024-01-01T00:00:00Z',
    updatedAt: '2026-01-01T00:00:00Z',
  },
];

const seasons: CropSeason[] = [
  {
    id: 's-2025',
    fieldId: 'f-1',
    seasonLabel: '2024-2025 Sezonu',
    cropName: 'Buğday',
    plantingDate: '2024-10-15',
    harvestDate: '2025-07-05',
    totalYieldKg: 10000,
    yieldPerDekarKg: 400,
    totalRevenueTry: 100000,
    status: 'harvested',
    createdAt: '2024-10-15T00:00:00Z',
    updatedAt: '2025-07-05T00:00:00Z',
  },
  {
    id: 's-2026',
    fieldId: 'f-1',
    seasonLabel: '2025-2026 Sezonu',
    cropName: 'Arpa',
    plantingDate: '2025-10-20',
    harvestDate: '2026-06-25',
    totalYieldKg: 12500,
    yieldPerDekarKg: 500,
    totalRevenueTry: 135000,
    status: 'harvested',
    createdAt: '2025-10-20T00:00:00Z',
    updatedAt: '2026-06-25T00:00:00Z',
  },
];

const activities: FieldActivity[] = [
  {
    id: 'a-1',
    fieldId: 'f-1',
    seasonId: 's-2025',
    activityType: 'fertilizer',
    date: '2025-03-01',
    cost: 20000,
    fertilizerDetails: {
      fertilizerType: 'Üre (%46 N)',
      totalAmount: 500,
      unit: 'kg',
      amountPerDekar: 20,
    },
    createdAt: '2025-03-01T00:00:00Z',
    updatedAt: '2025-03-01T00:00:00Z',
  },
  {
    id: 'a-2',
    fieldId: 'f-1',
    seasonId: 's-2026',
    activityType: 'fertilizer',
    date: '2026-03-01',
    cost: 25000,
    fertilizerDetails: {
      fertilizerType: 'Üre (%46 N)',
      totalAmount: 625,
      unit: 'kg',
      amountPerDekar: 25,
    },
    createdAt: '2026-03-01T00:00:00Z',
    updatedAt: '2026-03-01T00:00:00Z',
  },
];

describe('SeasonComparisonPanel — Sezonlar Arası Yan Yana Kıyaslama Ekranı', () => {
  it('iki sezonun verim, toplam yağış (mm), saf gübre, maliyet ve net kâr değerlerini yan yana gösterir', async () => {
    const mockRainFetcher = vi.fn().mockImplementation(
      async (
        fieldId: string,
        _lat: number,
        _lng: number,
        startDate: string,
        endDate?: string,
      ) => ({
        summary: {
          fieldId,
          startDate,
          endDate: endDate ?? '2026-07-01',
          totalPrecipitationMm: startDate.startsWith('2024') ? 310 : 420,
          rainyDaysCount: startDate.startsWith('2024') ? 42 : 55,
          last30DaysMm: 12,
          daysTracked: 250,
          monthlyBreakdown: [],
          fetchedAt: '2026-07-01T00:00:00Z',
        },
        fromCache: true,
        offlineFallback: false,
      }),
    );

    render(
      <SeasonComparisonPanel
        fields={fields}
        seasons={seasons}
        activities={activities}
        rainfallFetcher={mockRainFetcher}
      />,
    );

    const panel = screen.getByTestId('season-comparison-panel');
    expect(panel).toHaveTextContent('2024-2025 Sezonu');
    expect(panel).toHaveTextContent('2025-2026 Sezonu');
    expect(panel).toHaveTextContent('400 kg/da');
    expect(panel).toHaveTextContent('500 kg/da');
    expect(panel).toHaveTextContent('+100 kg/da');
    expect(panel).toHaveTextContent('+80.000 TL');
    expect(panel).toHaveTextContent('+110.000 TL');

    await waitFor(() => {
      expect(panel).toHaveTextContent('310 mm');
      expect(panel).toHaveTextContent('420 mm');
      expect(panel).toHaveTextContent('+110 mm');
    });
  });

  it('üst filtrede seçili tarlaya öncelik verir, sonradan elle başka tarla seçilmesine izin verir', () => {
    const secondField: Field = {
      ...fields[0],
      id: 'f-2',
      customName: 'Yeni Tarla 4',
    };
    const allSeasons: CropSeason[] = [
      ...seasons,
      {
        id: 's-f2-only',
        fieldId: 'f-2',
        seasonLabel: '2026-2027 Sezonu',
        cropName: 'Buğday',
        plantingDate: '2026-10-15',
        status: 'active',
        createdAt: '2026-10-15T00:00:00Z',
        updatedAt: '2026-10-15T00:00:00Z',
      },
    ];
    const mockRain = vi.fn().mockResolvedValue({
      summary: {
        fieldId: 'f-1',
        startDate: '2024-10-15',
        endDate: '2025-07-05',
        totalPrecipitationMm: 300,
        rainyDaysCount: 30,
        last30DaysMm: 10,
        daysTracked: 200,
        monthlyBreakdown: [],
        fetchedAt: '2026-07-01T00:00:00Z',
      },
      fromCache: true,
      offlineFallback: false,
    });

    const { rerender } = render(
      <SeasonComparisonPanel
        fields={[fields[0], secondField]}
        seasons={allSeasons}
        activities={activities}
        filteredFieldIds={['f-2']}
        rainfallFetcher={mockRain}
      />,
    );

    // Üst filtrede Yeni Tarla 4 seçili -> öncelik onda (1 sezon uyarısı görünmeli)
    const select = screen.getByLabelText('Kıyaslanacak tarla') as HTMLSelectElement;
    expect(select.value).toBe('f-2');
    expect(screen.getByTestId('season-comparison-panel')).toHaveTextContent(
      'Yeni Tarla 4 tarlasında yan yana kıyaslama yapabilmek için en az 2 ekim sezonu',
    );

    // Kullanıcı panel içinden elle Köy Önü Tarla'ya (2 sezon) geçebilmeli
    fireEvent.change(select, { target: { value: 'f-1' } });
    expect(select.value).toBe('f-1');
    expect(screen.getByTestId('season-comparison-panel')).toHaveTextContent(
      '2024-2025 Sezonu',
    );

    // Üst filtre değiştiğinde tekrar üst filtre öncelikli olmalı
    rerender(
      <SeasonComparisonPanel
        fields={[fields[0], secondField]}
        seasons={allSeasons}
        activities={activities}
        filteredFieldIds={[]}
        rainfallFetcher={mockRain}
      />,
    );
    expect(select.value).toBe('f-1');
  });
});
