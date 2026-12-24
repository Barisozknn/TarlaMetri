import { describe, it, expect } from 'vitest';
import type { CropSeason, Field, FinancialRecord, SoilAnalysis } from '../types';
import {
  extractFarmerCropHistoryHint,
  simulateCropProfitability,
} from './cropProfitSimulator';

const ownField: Field = {
  id: 'f-edirne-1',
  customName: 'Tosba Çayırı (189/1)',
  ownershipType: 'own',
  color: '#eab308',
  calculatedAreaDekar: 50,
  tkgmInfo: { il: 'Edirne', ilce: 'Lalapaşa' },
  geometry: {
    type: 'Polygon',
    coordinates: [[[26.55, 41.67], [26.56, 41.67], [26.56, 41.68], [26.55, 41.67]]],
  },
  center: [26.555, 41.675],
  createdAt: '2026-01-01T00:00:00Z',
  updatedAt: '2026-01-01T00:00:00Z',
};

const sampleSoil: SoilAnalysis = {
  id: 'soil-1',
  fieldId: 'f-edirne-1',
  analysisDate: '2026-03-10',
  ph: 7.1,
  organicMatterPercent: 1.8,
  phosphorus: 5.5,
  potassium: 55,
  limePercent: 6,
  salinityEc: 0.6,
  texture: 'Killi-Tınlı',
  createdAt: '2026-03-10T00:00:00Z',
  updatedAt: '2026-03-10T00:00:00Z',
};

const pastSeasons: CropSeason[] = [
  {
    id: 's-prev-1',
    fieldId: 'f-edirne-1',
    seasonLabel: '2024-2025 Sezonu',
    cropName: 'Buğday',
    plantingDate: '2024-10-15',
    harvestDate: '2025-07-01',
    totalYieldKg: 26000,
    yieldPerDekarKg: 520,
    salePricePerKgTry: 13.5,
    status: 'harvested',
    createdAt: '2024-10-15T00:00:00Z',
    updatedAt: '2025-07-01T00:00:00Z',
  },
];

describe('cropProfitSimulator — "Ne Eksem?" Kârlılık Simülatörü Testleri', () => {
  it('toprak analizi olmayan tarlada Hızlı Planlama Modu ile il iklimi ve münavebe bazlı kâr kıyaslaması yapar', () => {
    const result = simulateCropProfitability({
      field: ownField,
      selectedCropIds: ['bugday', 'aycicegi', 'misir'],
      irrigationMode: 'dry',
      provinceName: 'Edirne',
      latestSoilAnalysis: null,
      fieldSeasons: pastSeasons,
    });

    expect(result.dataMode).toBe('climate_and_rotation');
    expect(result.drylandRainfallBand).toBe('sub_humid');
    expect(result.scenarios).toHaveLength(3);

    const wheat = result.scenarios.find((s) => s.cropId === 'bugday')!;
    const corn = result.scenarios.find((s) => s.cropId === 'misir')!;

    // Mısır kuru tarımda sulama uyarısı vermeli ve sulama maliyeti 0 olmalı
    expect(corn.requiresIrrigationWarning).toBe(true);
    expect(corn.params.irrigationCostPerDekarTry).toBe(0);

    // Kuru modda buğday toplam tarla net kârı = netProfitPerDekarTry * 50 da
    expect(wheat.totalFieldNetProfitTry).toBeCloseTo(
      wheat.netProfitPerDekarTry * 50,
      1,
    );
    expect(wheat.breakevenPricePerKgTry).not.toBeNull();
    expect(wheat.farmerHistoryHint?.avgYieldKgPerDekar).toBe(520);
    expect(wheat.farmerHistoryHint?.avgSalePriceTryPerKg).toBe(13.5);
  });

  it('toprak analizi olan tarlada Tam Hassas Mod ile uygunluk skoru ve Gübre Danışmanı tahmini gübre maliyetini kullanır', () => {
    const result = simulateCropProfitability({
      field: ownField,
      selectedCropIds: ['bugday', 'aycicegi', 'kanola'],
      irrigationMode: 'dry',
      provinceName: 'Edirne',
      latestSoilAnalysis: sampleSoil,
      fieldSeasons: pastSeasons,
    });

    expect(result.dataMode).toBe('soil_and_climate');
    const sunflower = result.scenarios.find((s) => s.cropId === 'aycicegi')!;
    expect(sunflower.usedSoilFertilizerEstimate).toBe(true);
    expect(sunflower.suitabilityClass).toBe('S1');
    expect(result.bestProfitScenario).not.toBeNull();
    expect(result.bestBalancedScenario).not.toBeNull();
  });

  it('kiralık tarlada sabit kira (TL/da) ve ortakçılık (%) payını net kârdan otomatik düşer', () => {
    const cashRentField: Field = {
      ...ownField,
      ownershipType: 'rented',
      leaseInfo: { leaseType: 'fixed_cash', rentPerDekarTry: 1200 },
    };
    const shareField: Field = {
      ...ownField,
      ownershipType: 'rented',
      leaseInfo: { leaseType: 'crop_share', landlordSharePercent: 25 },
    };

    const baseOwn = simulateCropProfitability({
      field: ownField,
      selectedCropIds: ['bugday'],
      irrigationMode: 'dry',
      provinceName: 'Edirne',
      fieldSeasons: [],
      overridesByCropId: {
        bugday: {
          customYieldKgPerDekar: 500,
          salePriceTryPerKg: 12,
          seedCostPerDekarTry: 500,
          fertilizerCostPerDekarTry: 1000,
          pesticideCostPerDekarTry: 300,
          tillageAndFuelPerDekarTry: 800,
          harvestCostPerDekarTry: 400,
        },
      },
    }).scenarios[0];

    const withCashRent = simulateCropProfitability({
      field: cashRentField,
      selectedCropIds: ['bugday'],
      irrigationMode: 'dry',
      provinceName: 'Edirne',
      fieldSeasons: [],
      overridesByCropId: {
        bugday: {
          customYieldKgPerDekar: 500,
          salePriceTryPerKg: 12,
          seedCostPerDekarTry: 500,
          fertilizerCostPerDekarTry: 1000,
          pesticideCostPerDekarTry: 300,
          tillageAndFuelPerDekarTry: 800,
          harvestCostPerDekarTry: 400,
        },
      },
    }).scenarios[0];

    const withShare = simulateCropProfitability({
      field: shareField,
      selectedCropIds: ['bugday'],
      irrigationMode: 'dry',
      provinceName: 'Edirne',
      fieldSeasons: [],
      overridesByCropId: {
        bugday: {
          customYieldKgPerDekar: 500,
          salePriceTryPerKg: 12,
          seedCostPerDekarTry: 500,
          fertilizerCostPerDekarTry: 1000,
          pesticideCostPerDekarTry: 300,
          tillageAndFuelPerDekarTry: 800,
          harvestCostPerDekarTry: 400,
        },
      },
    }).scenarios[0];

    // Brüt = 500 * 12 = 6000 TL/da, Girdi = 3000 TL/da -> Kendi tarlası net = 3000 TL/da
    expect(baseOwn.netProfitPerDekarTry).toBe(3000);
    // Sabit kira 1200 TL/da -> Net = 1800 TL/da
    expect(withCashRent.leaseCostPerDekarTry).toBe(1200);
    expect(withCashRent.netProfitPerDekarTry).toBe(1800);
    // %25 ortakçılık -> tarla sahibi payı 1500 TL/da, çiftçi net verimi 375 kg/da, net = 1500 TL/da
    expect(withShare.leaseCostPerDekarTry).toBe(1500);
    expect(withShare.farmerNetYieldKgPerDekar).toBe(375);
    expect(withShare.netProfitPerDekarTry).toBe(1500);
    // Başabaş fiyat: 3000 / 375 = 8 TL/kg
    expect(withShare.breakevenPricePerKgTry).toBe(8);
  });

  it('geçmiş gelir kayıtlarındaki birim satış fiyatını çiftçi ortalamasına dahil eder', () => {
    const records: FinancialRecord[] = [
      {
        id: 'fin-1',
        fieldId: 'f-edirne-1',
        seasonId: 's-prev-1',
        recordType: 'income',
        category: 'Ürün Satışı',
        date: '2025-07-10',
        amountTry: 145000,
        quantity: 10000,
        unit: 'kg',
        unitPriceTry: 14.5,
        createdAt: '2025-07-10T00:00:00Z',
        updatedAt: '2025-07-10T00:00:00Z',
      },
    ];
    const hint = extractFarmerCropHistoryHint('Buğday', pastSeasons, records);
    expect(hint?.avgYieldKgPerDekar).toBe(520);
    // (13.5 + 14.5) / 2 = 14
    expect(hint?.avgSalePriceTryPerKg).toBe(14);
  });
});
