import { describe, it, expect } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';
import type { CropSeason, Field, FieldActivity, SoilAnalysis } from '../../types';
import { ReportsDashboard } from './ReportsDashboard';

const fields: Field[] = [
  {
    id: 'f1',
    customName: 'Dere Boyu Tarla',
    ownershipType: 'own',
    currentCrop: 'Buğday',
    color: '#eab308',
    calculatedAreaDekar: 40,
    geometry: {
      type: 'Polygon',
      coordinates: [[[32.5, 37.87], [32.51, 37.87], [32.51, 37.88], [32.5, 37.87]]],
    },
    center: [32.505, 37.875],
    createdAt: '2025-01-01T00:00:00Z',
    updatedAt: '2025-01-01T00:00:00Z',
  },
];

const seasons: CropSeason[] = [
  {
    id: 's1',
    fieldId: 'f1',
    seasonLabel: '2025-2026 Sezonu',
    cropName: 'Buğday',
    plantingDate: '2025-10-15',
    harvestDate: '2026-06-25',
    totalYieldKg: 24000,
    yieldPerDekarKg: 600,
    status: 'harvested',
    createdAt: '2025-10-15T00:00:00Z',
    updatedAt: '2026-06-25T00:00:00Z',
  },
];

const activities: FieldActivity[] = [
  {
    id: 'a1',
    fieldId: 'f1',
    seasonId: 's1',
    activityType: 'fertilizer',
    date: '2026-03-10',
    cost: 16000,
    fertilizerDetails: {
      fertilizerType: 'Üre (%46 N)',
      totalAmount: 1000,
      unit: 'kg',
      amountPerDekar: 25,
    },
    createdAt: '2026-03-10T00:00:00Z',
    updatedAt: '2026-03-10T00:00:00Z',
  },
  {
    id: 'a2',
    fieldId: 'f1',
    seasonId: 's1',
    activityType: 'harvest',
    date: '2026-06-25',
    harvestDetails: {
      totalYieldKg: 24000,
      yieldPerDekarKg: 600,
    },
    createdAt: '2026-06-25T00:00:00Z',
    updatedAt: '2026-06-25T00:00:00Z',
  },
];

const soilAnalyses: SoilAnalysis[] = [];

describe('ReportsDashboard — İstatistik, Verim Karşılaştırması ve Filtreleme', () => {
  it('gübre tüketimi, verim karşılaştırması ve münavebeyi gösterir ve tarih filtresiyle günceller', () => {
    render(
      <ReportsDashboard
        fields={fields}
        seasons={seasons}
        activities={activities}
        soilAnalyses={soilAnalyses}
        searchQuery=""
      />,
    );

    expect(screen.getByTestId('kpi-total-records')).toHaveTextContent('2');
    expect(screen.getByTestId('kpi-avg-yield')).toHaveTextContent('600');
    expect(screen.getByTestId('fertilizer-summary-panel')).toHaveTextContent('Üre (%46 N)');
    expect(screen.getByTestId('yield-comparison-panel')).toHaveTextContent('600 kg/da');
    expect(screen.getByTestId('crop-rotation-panel')).toHaveTextContent('Buğday');

    // Tarih aralığını sadece Mart 2026 ile sınırla -> Hasat (Haziran) hariç kalmalı
    fireEvent.change(screen.getByLabelText('Başlangıç tarihi'), {
      target: { value: '2026-03-01' },
    });
    fireEvent.change(screen.getByLabelText('Bitiş tarihi'), {
      target: { value: '2026-03-31' },
    });

    expect(screen.getByTestId('kpi-total-records')).toHaveTextContent('1');
    expect(screen.getByTestId('kpi-total-harvest')).toHaveTextContent('0');
  });
});
