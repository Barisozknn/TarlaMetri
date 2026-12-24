import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import { useState } from 'react';
import type { CropSeason, Field, SoilAnalysis } from '../../types';
import { CROP_SIM_OVERRIDES_STORAGE_KEY } from '../../constants/cropEconomicsDefaults';
import { FieldsTabContainer, type FieldsSubTab } from './FieldsTabContainer';

const testFields: Field[] = [
  {
    id: 'f-sim-1',
    customName: 'Dere Boyu Tarla',
    ownershipType: 'own',
    currentCrop: 'Buğday',
    color: '#eab308',
    calculatedAreaDekar: 40,
    tkgmInfo: { il: 'Edirne' },
    geometry: {
      type: 'Polygon',
      coordinates: [[[26.55, 41.67], [26.56, 41.67], [26.56, 41.68], [26.55, 41.67]]],
    },
    center: [26.555, 41.675],
    createdAt: '2026-01-01T00:00:00Z',
    updatedAt: '2026-01-01T00:00:00Z',
  },
];

const testSeasons: CropSeason[] = [
  {
    id: 's-sim-1',
    fieldId: 'f-sim-1',
    seasonLabel: '2024-2025 Sezonu',
    cropName: 'Buğday',
    plantingDate: '2024-10-15',
    harvestDate: '2025-07-01',
    totalYieldKg: 21000,
    yieldPerDekarKg: 525,
    salePricePerKgTry: 14,
    status: 'harvested',
    createdAt: '2024-10-15T00:00:00Z',
    updatedAt: '2025-07-01T00:00:00Z',
  },
];

const testSoil: SoilAnalysis[] = [
  {
    id: 'soil-sim-1',
    fieldId: 'f-sim-1',
    analysisDate: '2026-03-10',
    ph: 7.2,
    organicMatterPercent: 1.7,
    phosphorus: 5.0,
    potassium: 50,
    limePercent: 7,
    salinityEc: 0.5,
    texture: 'Tınlı',
    createdAt: '2026-03-10T00:00:00Z',
    updatedAt: '2026-03-10T00:00:00Z',
  },
];

function Wrapper({ soilAnalyses = [] }: { soilAnalyses?: SoilAnalysis[] }) {
  const [subTab, setSubTab] = useState<FieldsSubTab>('list');
  return (
    <FieldsTabContainer
      activeSubTab={subTab}
      onChangeSubTab={setSubTab}
      fields={testFields}
      seasons={testSeasons}
      activities={[]}
      soilAnalyses={soilAnalyses}
      financialRecords={[]}
      onOpenImport={vi.fn()}
      onStartDrawOnMap={vi.fn()}
      onViewOnMap={vi.fn()}
      onDeleteField={vi.fn()}
    />
  );
}

describe('FieldsTabContainer & CropProfitSimulatorPanel — Faz 2 "Ne Eksem?" Arayüzü', () => {
  beforeEach(() => {
    window.localStorage.clear();
  });

  it('Tarlalarım alt sekmesinden Ne Eksem? Simülatör sekmesine geçer, fiyatı güncelleyince cihazda saklar ve Sulu Tarım geçişini uygular', async () => {
    render(<Wrapper soilAnalyses={[]} />);

    // İlk açılışta Tarlalarım listesi görünür
    expect(screen.getAllByTestId('field-list-card')).toHaveLength(1);

    // Ne Eksem? Simülatör alt sekmesine geç
    fireEvent.click(screen.getByTestId('fields-subtab-simulator'));

    await waitFor(() => {
      expect(screen.getByTestId('crop-profit-simulator')).toBeInTheDocument();
    });

    // Toprak analizi yok -> Hızlı Planlama Modu bandı görünmeli
    expect(screen.getByTestId('simulator-data-mode-banner')).toHaveTextContent(
      /Hızlı Planlama Modu/i,
    );

    // Kuru modda Sulama/Enerji girişi gizli, Sulu Tarım'a geçince görünür olmalı
    expect(
      screen.queryByLabelText('Buğday Sulama / Enerji (TL/da)'),
    ).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: /Sulu Tarım/i }));
    expect(
      screen.getByLabelText('Buğday Sulama / Enerji (TL/da)'),
    ).toBeInTheDocument();

    // Satış fiyatını değiştir -> localStorage'a kaydedilmeli
    fireEvent.change(screen.getByLabelText('Buğday satış fiyatı TL/kg'), {
      target: { value: '16.5' },
    });
    const saved = JSON.parse(
      window.localStorage.getItem(CROP_SIM_OVERRIDES_STORAGE_KEY) || '{}',
    );
    expect(saved.bugday.salePriceTryPerKg).toBe(16.5);

    // Kendi geçmiş ortalamasını tek tıkla uygula
    fireEvent.click(screen.getByRole('button', { name: 'Ortalamamı Uygula' }));
    expect(screen.getByLabelText('Buğday beklenen verim kg/da')).toHaveValue(525);
    expect(screen.getByLabelText('Buğday satış fiyatı TL/kg')).toHaveValue(14);
  });

  it('toprak analizi varsa Tam Hassas Mod bandını gösterir', async () => {
    render(<Wrapper soilAnalyses={testSoil} />);
    fireEvent.click(screen.getByTestId('fields-subtab-simulator'));

    await waitFor(() => {
      expect(screen.getByTestId('simulator-data-mode-banner')).toHaveTextContent(
        /Tam Hassas Mod/i,
      );
    });
  });
});
