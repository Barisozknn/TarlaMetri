import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import { useState } from 'react';
import type {
  CropSeason,
  Field,
  FinancialRecord,
  SoilAnalysis,
  SubsidyRecord,
} from '../../types';
import {
  CROP_SIM_OVERRIDES_STORAGE_KEY,
  buildCropSimOverrideKey,
} from '../../constants/cropEconomicsDefaults';
import { simulateCropProfitability } from '../../utils/cropProfitSimulator';
import { buildPrintableSimulationHtml } from './CropProfitSimulatorPanel';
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
  {
    id: 'f-sim-2',
    customName: 'Sırt Kıraç Tarla',
    ownershipType: 'own',
    currentCrop: 'Arpa',
    color: '#d97706',
    calculatedAreaDekar: 30,
    tkgmInfo: { il: 'Konya' },
    geometry: {
      type: 'Polygon',
      coordinates: [[[32.49, 37.87], [32.5, 37.87], [32.5, 37.88], [32.49, 37.87]]],
    },
    center: [32.495, 37.875],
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
    expect(screen.getAllByTestId('field-list-card')).toHaveLength(2);

    // Ne Eksem? Simülatör alt sekmesine geç
    fireEvent.click(screen.getByTestId('fields-subtab-simulator'));

    await waitFor(() => {
      expect(screen.getByTestId('crop-profit-simulator')).toBeInTheDocument();
    });

    // Toprak analizi yok -> Hızlı Planlama Modu bandı ve dürüst "Toprak ?" rozeti görünmeli
    expect(screen.getByTestId('simulator-data-mode-banner')).toHaveTextContent(
      /Hızlı Planlama Modu/i,
    );
    expect(screen.getByTestId('simulator-best-balanced-card')).toHaveTextContent(
      /Toprak \?/i,
    );

    // Kuru modda Sulama/Enerji girişi gizli, Sulu Tarım'a geçince görünür olmalı
    expect(
      screen.queryByLabelText('Buğday Sulama / Enerji (TL/da)'),
    ).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: /Sulu Tarım/i }));
    expect(
      screen.getByLabelText('Buğday Sulama / Enerji (TL/da)'),
    ).toBeInTheDocument();

    // Satış fiyatını değiştir -> ortak piyasa fiyatı olarak kaydedilmeli
    fireEvent.change(screen.getByLabelText('Buğday satış fiyatı TL/kg'), {
      target: { value: '16.5' },
    });
    // Sulu verimi değiştir -> yalnızca f-sim-1::irrigated::bugday bağlamına yazılmalı
    fireEvent.change(screen.getByLabelText('Buğday beklenen verim kg/da'), {
      target: { value: '710' },
    });
    const saved = JSON.parse(
      window.localStorage.getItem(CROP_SIM_OVERRIDES_STORAGE_KEY) || '{}',
    );
    expect(saved.sharedPricesByCropId.bugday.salePriceTryPerKg).toBe(16.5);
    expect(
      saved.scopedByContextKey[buildCropSimOverrideKey('f-sim-1', 'irrigated', 'bugday')]
        .customYieldKgPerDekar,
    ).toBe(710);

    // Kuru Tarım'a dönünce Sulu verimi (710) Kuru tarlaya SIZMAMALI, fiyat (16.5) korunmalı
    fireEvent.click(screen.getByRole('button', { name: /Kuru Tarım/i }));
    expect(screen.getByLabelText('Buğday beklenen verim kg/da')).not.toHaveValue(710);
    expect(screen.getByLabelText('Buğday satış fiyatı TL/kg')).toHaveValue(16.5);

    // Kendi geçmiş ortalamasını tek tıkla uygula
    fireEvent.click(screen.getByRole('button', { name: 'Ortalamamı Uygula' }));
    expect(screen.getByLabelText('Buğday beklenen verim kg/da')).toHaveValue(525);
    expect(screen.getByLabelText('Buğday satış fiyatı TL/kg')).toHaveValue(14);

    // İkinci tarlaya (Konya kıraç) geçince 1. tarlanın 525 kg/da verimi taşınmamalı (Konya sürekli eğri = 316 kg/da)
    fireEvent.change(screen.getByTestId('simulator-field-select'), {
      target: { value: 'f-sim-2' },
    });
    expect(screen.getByLabelText('Buğday beklenen verim kg/da')).toHaveValue(316);
  });

  it('Faz A: kuru tarımda Çeltik seçilince yapay kâr hesaplamaz ve tek tıkla Sulu Tarıma geçirir', async () => {
    render(<Wrapper soilAnalyses={[]} />);
    fireEvent.click(screen.getByTestId('fields-subtab-simulator'));
    await waitFor(() => {
      expect(screen.getByTestId('crop-profit-simulator')).toBeInTheDocument();
    });

    fireEvent.click(screen.getByRole('button', { name: /Çeltik/i }));
    expect(screen.getByTestId('simulator-infeasible-card-celtik')).toHaveTextContent(
      /Kuru Tarımda Yetiştirilemez/i,
    );
    expect(screen.getByTestId('simulator-infeasible-bar-celtik')).toBeInTheDocument();

    // Kart içindeki "Sulu Tarıma Geçip Hesapla" butonu sulu modu açmalı
    fireEvent.click(screen.getByTestId('switch-irrigated-from-celtik'));
    expect(
      screen.queryByTestId('simulator-infeasible-card-celtik'),
    ).not.toBeInTheDocument();
    expect(screen.getByLabelText('Çeltik beklenen verim kg/da')).toBeInTheDocument();
  });

  it('Faz A: Yazdır HTML çıktısı ÇKS desteğini net kâra dahil eder ve kuru tarımda yetişmeyen ürünü açıkça belirtir', () => {
    const sim = simulateCropProfitability({
      field: testFields[0],
      selectedCropIds: ['bugday', 'celtik'],
      irrigationMode: 'dry',
      provinceName: 'Edirne',
      fieldSeasons: [],
      overridesByCropId: {
        bugday: {
          customYieldKgPerDekar: 500,
          salePriceTryPerKg: 13,
          seedCostPerDekarTry: 550,
          fertilizerCostPerDekarTry: 1250,
          pesticideCostPerDekarTry: 420,
          tillageAndFuelPerDekarTry: 1050,
          harvestCostPerDekarTry: 480,
          subsidyPerDekarTry: 500,
        },
      },
    });

    const html = buildPrintableSimulationHtml(
      testFields[0],
      'dry',
      'Edirne',
      'Hızlı Planlama Modu',
      sim.scenarios,
    );
    // 6500 - 3750 = 2750 TL/da + 500 TL/da destek = +3.250 TL/da (40 da -> +130.000 TL)
    expect(html).toContain('ÇKS / Destek');
    expect(html).toContain('+3.250 TL/da');
    expect(html).toContain('+130.000 TL');
    expect(html).toContain('Kuru tarımda yetiştirilemez');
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

  it('Faz B: ortakçılık tarlasında masraf paylaşımı kontrolünü ve mera/eski analiz uyarılarını gösterir', async () => {
    const sharePastureFields: Field[] = [
      {
        ...testFields[0],
        id: 'f-share-1',
        customName: 'Ortakçı Mera Kenarı',
        ownershipType: 'rented',
        landUseType: 'pasture',
        leaseInfo: { leaseType: 'crop_share', landlordSharePercent: 50 },
      },
    ];
    const oldSoil: SoilAnalysis[] = [
      {
        ...testSoil[0],
        id: 'soil-old-1',
        fieldId: 'f-share-1',
        analysisDate: '2020-02-01',
      },
    ];

    function ShareWrapper() {
      const [subTab, setSubTab] = useState<FieldsSubTab>('simulator');
      return (
        <FieldsTabContainer
          activeSubTab={subTab}
          onChangeSubTab={setSubTab}
          fields={sharePastureFields}
          seasons={[]}
          activities={[]}
          soilAnalyses={oldSoil}
          financialRecords={[]}
          onOpenImport={vi.fn()}
          onStartDrawOnMap={vi.fn()}
          onViewOnMap={vi.fn()}
          onDeleteField={vi.fn()}
        />
      );
    }

    render(<ShareWrapper />);
    await waitFor(() => {
      expect(screen.getByTestId('crop-profit-simulator')).toBeInTheDocument();
    });

    expect(screen.getByTestId('simulator-land-use-notice')).toHaveTextContent(/Mera/i);
    expect(screen.getByTestId('simulator-soil-quality-warnings')).toBeInTheDocument();
    expect(screen.getByTestId('simulator-cost-share-control')).toBeInTheDocument();

    // %50 (Yarıcılık) seçildiğinde kartta "Masraf Katkısı" görünmeli
    fireEvent.click(screen.getByRole('button', { name: '%50 (Yarıcılık)' }));
    expect(screen.getByTestId('simulator-crop-card-bugday')).toHaveTextContent(
      /Masraf Katkısı/i,
    );
    expect(screen.getByTestId('simulator-crop-card-bugday')).toHaveTextContent(
      /Marj %/i,
    );
  });

  it('Faz C: ÇKS destek önerisi, geçmiş gider ortalaması ve Risk Bandı kartta çalışır', async () => {
    const sampleSubsidies: SubsidyRecord[] = [
      {
        id: 'sub-ui-1',
        fieldId: 'f-sim-1',
        seasonLabel: '2025-2026 Sezonu',
        subsidyYear: 2026,
        subsidyType: 'temel_mazot_gubre',
        cropName: 'Buğday',
        areaDekar: 40,
        unitRateTryPerDekar: 410,
        expectedAmountTry: 16400,
        status: 'approved',
        createdAt: '2026-03-01T00:00:00Z',
        updatedAt: '2026-03-01T00:00:00Z',
      },
    ];
    const sampleExpenses: FinancialRecord[] = [
      {
        id: 'exp-ui-1',
        fieldId: 'f-sim-1',
        seasonId: 's-sim-1',
        recordType: 'expense',
        category: 'Gübre',
        date: '2025-03-01',
        amountTry: 64000, // 40 da -> 1600 TL/da
        createdAt: '2025-03-01T00:00:00Z',
        updatedAt: '2025-03-01T00:00:00Z',
      },
    ];

    function FazCWrapper() {
      const [subTab, setSubTab] = useState<FieldsSubTab>('simulator');
      return (
        <FieldsTabContainer
          activeSubTab={subTab}
          onChangeSubTab={setSubTab}
          fields={testFields}
          seasons={testSeasons}
          activities={[]}
          soilAnalyses={[]}
          financialRecords={sampleExpenses}
          subsidies={sampleSubsidies}
          onOpenImport={vi.fn()}
          onStartDrawOnMap={vi.fn()}
          onViewOnMap={vi.fn()}
          onDeleteField={vi.fn()}
        />
      );
    }

    render(<FazCWrapper />);
    await waitFor(() => {
      expect(screen.getByTestId('crop-profit-simulator')).toBeInTheDocument();
    });

    // Risk Bandı görünmeli
    expect(screen.getByTestId('simulator-risk-band-bugday')).toHaveTextContent(
      /Risk Bandı/i,
    );

    // ÇKS Kaydınız (2026): +410 TL/da -> tek tıkla uygula
    expect(screen.getByTestId('simulator-crop-card-bugday')).toHaveTextContent(
      /ÇKS Kaydınız \(2026\)/i,
    );
    fireEvent.click(screen.getByTestId('apply-subsidy-hint-bugday'));
    expect(
      screen.getByLabelText('Buğday ÇKS / Destek (Ops., TL/da)'),
    ).toHaveValue(410);

    // Geçmiş gider (1.600 TL/da gübre) "Ortalamamı Uygula" ile gübre input'una yansımalı
    fireEvent.click(screen.getByRole('button', { name: 'Ortalamamı Uygula' }));
    expect(screen.getByLabelText('Buğday Gübre (TL/da)')).toHaveValue(1600);

    // "Diğer ürün ekle" dropdown'ı kaldırılmış olmalı, tüm 31 ürün doğrudan yuvarlak butonlarla seçilebilmeli
    expect(screen.queryByLabelText('Diğer ürün ekle')).not.toBeInTheDocument();
    const pillContainer = screen.getByTestId('simulator-crop-pills');
    expect(pillContainer.querySelectorAll('button')).toHaveLength(31);

    // Bahçe ürünü (Zeytin) doğrudan kutucuktan seçilip olgun bahçe notu ile hesaplanabilmeli
    fireEvent.click(screen.getByRole('button', { name: /Zeytin/i }));
    expect(screen.getByTestId('simulator-crop-card-zeytin')).toHaveTextContent(
      /Çok yıllık bahçe ürünü/i,
    );
    expect(
      screen.getByLabelText('Zeytin Budama / Bakım (TL/da)'),
    ).toBeInTheDocument();
  });
});
