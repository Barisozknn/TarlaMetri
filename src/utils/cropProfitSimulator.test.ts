import { describe, it, expect } from 'vitest';
import type {
  CropSeason,
  Field,
  FinancialRecord,
  SoilAnalysis,
  SubsidyRecord,
} from '../types';
import {
  computeContinuousYieldFactor,
  extractFarmerCropHistoryHint,
  extractSubsidyHintForCrop,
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

    // Toprak analizi yokken iklim uyumu dürüst etiketle gösterilmeli (Sys S1 kesinliği iddia edilmez)
    expect(wheat.suitabilityBasis).toBe('climate_only');
    expect(wheat.suitabilityLabel).toMatch(/Toprak Bilinmiyor/i);
    expect(wheat.suitabilityBadgeText).toMatch(/Toprak \?/i);

    // Mısır kuru tarımda yetiştirilemez olarak işaretlenmeli, yapay verim/kâr üretmemeli
    expect(corn.requiresIrrigationWarning).toBe(true);
    expect(corn.isInfeasibleInCurrentMode).toBe(true);
    expect(corn.recommendedYieldKgPerDekar).toBe(0);
    expect(corn.expectedYieldKgPerDekar).toBe(0);
    expect(corn.netProfitPerDekarTry).toBe(0);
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

  it('Faz A: kuru modda yalnızca sulu ürünler seçilse bile yapay öneri üretmez (bestProfitScenario = null)', () => {
    const result = simulateCropProfitability({
      field: ownField,
      selectedCropIds: ['celtik', 'misir'],
      irrigationMode: 'dry',
      provinceName: 'Edirne',
      latestSoilAnalysis: null,
      fieldSeasons: [],
    });

    expect(result.scenarios.every((s) => s.isInfeasibleInCurrentMode)).toBe(true);
    expect(result.scenarios.every((s) => s.recommendedYieldKgPerDekar === 0)).toBe(true);
    expect(result.bestProfitScenario).toBeNull();
    expect(result.bestBalancedScenario).toBeNull();
  });

  it('Faz A: Silajlık Mısır geçmişi Dane Mısır ortalamasına karışmaz, Ekmeklik Buğday doğru eşleşir', () => {
    const mixedSeasons: CropSeason[] = [
      {
        id: 's-silaj',
        fieldId: 'f-edirne-1',
        seasonLabel: '2025 Sezonu',
        cropName: 'Silajlık Mısır',
        plantingDate: '2025-04-20',
        harvestDate: '2025-08-25',
        totalYieldKg: 275000,
        yieldPerDekarKg: 5500,
        salePricePerKgTry: 2.8,
        status: 'harvested',
        createdAt: '2025-04-20T00:00:00Z',
        updatedAt: '2025-08-25T00:00:00Z',
      },
      {
        id: 's-ekmeklik',
        fieldId: 'f-edirne-1',
        seasonLabel: '2024-2025 Sezonu',
        cropName: 'Ekmeklik Buğday',
        plantingDate: '2024-10-15',
        harvestDate: '2025-07-01',
        totalYieldKg: 24000,
        yieldPerDekarKg: 480,
        status: 'harvested',
        createdAt: '2024-10-15T00:00:00Z',
        updatedAt: '2025-07-01T00:00:00Z',
      },
    ];
    const incomeWithoutUnitPrice: FinancialRecord[] = [
      {
        id: 'fin-ton-1',
        fieldId: 'f-edirne-1',
        seasonId: 's-ekmeklik',
        recordType: 'income',
        category: 'Ürün Satışı',
        date: '2025-07-12',
        amountTry: 336000,
        quantity: 24,
        unit: 'ton',
        createdAt: '2025-07-12T00:00:00Z',
        updatedAt: '2025-07-12T00:00:00Z',
      },
    ];

    // Dane Mısır geçmişinde Silajlık Mısır görünmemeli
    expect(extractFarmerCropHistoryHint('Mısır', mixedSeasons, [])).toBeNull();
    // Silajlık Mısır kendi geçmişini bulmalı
    const silageHint = extractFarmerCropHistoryHint('Silajlık Mısır', mixedSeasons, []);
    expect(silageHint?.avgYieldKgPerDekar).toBe(5500);
    expect(silageHint?.avgSalePriceTryPerKg).toBe(2.8);

    // Ekmeklik Buğday, Buğday profiliyle eşleşmeli ve ton bazlı gelirden 14 TL/kg türetmeli
    const wheatHint = extractFarmerCropHistoryHint(
      'Buğday',
      mixedSeasons,
      incomeWithoutUnitPrice,
    );
    expect(wheatHint?.avgYieldKgPerDekar).toBe(480);
    expect(wheatHint?.avgSalePriceTryPerKg).toBe(14);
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

  it('Faz B: kuru (yarı kurak / nemli) ve sulu tarımda gübre, ilaç ve hasat maliyetleri ayrı profil kullanır', () => {
    const konyaDry = simulateCropProfitability({
      field: { ...ownField, tkgmInfo: { il: 'Konya' } },
      selectedCropIds: ['bugday'],
      irrigationMode: 'dry',
      provinceName: 'Konya',
      fieldSeasons: [],
    }).scenarios[0];

    const edirneDry = simulateCropProfitability({
      field: ownField,
      selectedCropIds: ['bugday'],
      irrigationMode: 'dry',
      provinceName: 'Edirne',
      fieldSeasons: [],
    }).scenarios[0];

    const edirneIrrigated = simulateCropProfitability({
      field: ownField,
      selectedCropIds: ['bugday'],
      irrigationMode: 'irrigated',
      provinceName: 'Edirne',
      fieldSeasons: [],
    }).scenarios[0];

    expect(edirneIrrigated.params.fertilizerCostPerDekarTry).toBeGreaterThan(
      edirneDry.params.fertilizerCostPerDekarTry,
    );
    expect(edirneDry.params.fertilizerCostPerDekarTry).toBeGreaterThan(
      konyaDry.params.fertilizerCostPerDekarTry,
    );
    expect(edirneIrrigated.params.pesticideCostPerDekarTry).toBeGreaterThan(
      edirneDry.params.pesticideCostPerDekarTry,
    );
    expect(edirneIrrigated.params.harvestCostPerDekarTry).toBeGreaterThan(
      edirneDry.params.harvestCostPerDekarTry,
    );
  });

  it('Faz B: sürekli verim eğrisinde S1/S2 sınırında uçurum yoktur ve münavebe cezası yalnızca tek sefer kesilir', () => {
    const f75 = computeContinuousYieldFactor(75);
    const f74 = computeContinuousYieldFactor(74);
    expect(f75).toBeCloseTo(0.9, 4);
    expect(Math.abs(f75 - f74)).toBeLessThan(0.01);

    // Üst üste Ayçiçeği (danger münavebe): Edirne kuru baz 240 kg/da, preRotationLandScore 100 -> 240 * 1.0 * 0.85 = 204
    const consecutiveSunflowerSeasons: CropSeason[] = [
      {
        id: 's-sf-1',
        fieldId: 'f-edirne-1',
        seasonLabel: '2025 Sezonu',
        cropName: 'Ayçiçeği',
        plantingDate: '2025-04-10',
        status: 'harvested',
        createdAt: '2025-04-10T00:00:00Z',
        updatedAt: '2025-09-01T00:00:00Z',
      },
    ];
    const sim = simulateCropProfitability({
      field: ownField,
      selectedCropIds: ['aycicegi'],
      irrigationMode: 'dry',
      provinceName: 'Edirne',
      fieldSeasons: consecutiveSunflowerSeasons,
    });
    const sf = sim.scenarios[0];
    expect(sf.rotationAdvice?.level).toBe('danger');
    expect(sf.recommendedYieldKgPerDekar).toBe(204);
    expect(sim.allFeasibleAreRisky).toBe(true);
  });

  it('Faz B: ortakçılıkta (yarıcılık %50) tarla sahibi masraf katılımı çiftçi net kârını ve başabaş fiyatı doğru hesaplar', () => {
    const shareField: Field = {
      ...ownField,
      ownershipType: 'rented',
      leaseInfo: { leaseType: 'crop_share', landlordSharePercent: 50 },
    };
    const overrides = {
      bugday: {
        customYieldKgPerDekar: 500,
        salePriceTryPerKg: 12,
        seedCostPerDekarTry: 500,
        fertilizerCostPerDekarTry: 1000,
        pesticideCostPerDekarTry: 300,
        tillageAndFuelPerDekarTry: 800,
        harvestCostPerDekarTry: 400,
      },
    };
    // Paylaşılabilir masraflar: 500 + 1000 + 300 + 0 + 400 = 2200 TL/da; %50'si = 1100 TL/da
    // Toplam girdi 3000 -> çiftçi cebinden çıkan = 1900 TL/da; çiftçi brüt payı = 3000 TL/da -> Net = +1100 TL/da
    const yarici = simulateCropProfitability({
      field: shareField,
      selectedCropIds: ['bugday'],
      irrigationMode: 'dry',
      provinceName: 'Edirne',
      fieldSeasons: [],
      overridesByCropId: overrides,
      landlordInputCostSharePercent: 50,
    }).scenarios[0];

    expect(yarici.landlordInputContributionPerDekarTry).toBe(1100);
    expect(yarici.farmerInputCostPerDekarTry).toBe(1900);
    expect(yarici.leaseCostPerDekarTry).toBe(3000);
    expect(yarici.netProfitPerDekarTry).toBe(1100);
    // Başabaş: 1900 / 250 kg = 7.6 TL/kg
    expect(yarici.breakevenPricePerKgTry).toBe(7.6);
  });

  it('Faz B: En Dengeli Seçenek gerçek Agronomi×Kâr denge puanıyla belirlenir ve sulu nohut / yonca / mera uyarıları üretilir', () => {
    // Edirne kuruda Buğday (%100 iklim) vs Mercimek (%68 iklim):
    // Mercimek kârı sadece 20 TL fazla olsa bile Buğday çok daha yüksek balanceScore ile En Dengeli seçilmeli
    const balancedSim = simulateCropProfitability({
      field: { ...ownField, landUseType: 'pasture' },
      selectedCropIds: ['bugday', 'mercimek'],
      irrigationMode: 'dry',
      provinceName: 'Edirne',
      fieldSeasons: [],
      overridesByCropId: {
        bugday: {
          customYieldKgPerDekar: 500,
          salePriceTryPerKg: 12, // Brüt 6000
          seedCostPerDekarTry: 500,
          fertilizerCostPerDekarTry: 1000,
          pesticideCostPerDekarTry: 500,
          tillageAndFuelPerDekarTry: 1000,
          harvestCostPerDekarTry: 500, // Maliyet 3500 -> Net 2500
        },
        mercimek: {
          customYieldKgPerDekar: 170,
          salePriceTryPerKg: 35, // Brüt 5950
          seedCostPerDekarTry: 900,
          fertilizerCostPerDekarTry: 600,
          pesticideCostPerDekarTry: 500,
          tillageAndFuelPerDekarTry: 930,
          harvestCostPerDekarTry: 500, // Maliyet 3430 -> Net 2520 (+20 TL fazla)
        },
      },
    });

    expect(balancedSim.bestProfitScenario?.cropId).toBe('mercimek');
    expect(balancedSim.bestBalancedScenario?.cropId).toBe('bugday');
    expect(balancedSim.landUseNotice).toMatch(/Mera/i);

    // Sulu tarımda Nohut hastalık uyarısı ve Yonca çok yıllık notu
    const irrSim = simulateCropProfitability({
      field: ownField,
      selectedCropIds: ['nohut', 'yonca'],
      irrigationMode: 'irrigated',
      provinceName: 'Edirne',
      fieldSeasons: [],
    });
    const nohut = irrSim.scenarios.find((s) => s.cropId === 'nohut')!;
    const yonca = irrSim.scenarios.find((s) => s.cropId === 'yonca')!;
    expect(nohut.irrigationDiseaseWarning).toMatch(/antraknoz/i);
    expect(yonca.perennialNote).toMatch(/Çok yıllık/i);
  });

  it('Faz C: ÇKS kayıtlarından ürün bazlı TL/da destek ipucu üretir, yoksa 2025 resmî temel katsayısını önerir', () => {
    const farmerSubsidies: SubsidyRecord[] = [
      {
        id: 'sub-1',
        fieldId: 'f-edirne-1',
        seasonLabel: '2025-2026 Sezonu',
        subsidyYear: 2026,
        subsidyType: 'temel_mazot_gubre',
        cropName: 'Buğday',
        areaDekar: 50,
        unitRateTryPerDekar: 244,
        expectedAmountTry: 12200,
        status: 'approved',
        createdAt: '2026-02-01T00:00:00Z',
        updatedAt: '2026-02-01T00:00:00Z',
      },
      {
        id: 'sub-2',
        fieldId: 'f-edirne-1',
        seasonLabel: '2025-2026 Sezonu',
        subsidyYear: 2026,
        subsidyType: 'sertifikali_tohum',
        cropName: 'Buğday',
        areaDekar: 50,
        unitRateTryPerDekar: 122,
        expectedAmountTry: 6100,
        status: 'paid',
        receivedAmountTry: 6100,
        createdAt: '2026-02-01T00:00:00Z',
        updatedAt: '2026-02-01T00:00:00Z',
      },
    ];

    const wheatHint = extractSubsidyHintForCrop('bugday', 'Buğday', farmerSubsidies);
    expect(wheatHint.source).toBe('farmer_cks');
    expect(wheatHint.amountPerDekarTry).toBe(366);
    expect(wheatHint.label).toContain('2026');

    const sfHint = extractSubsidyHintForCrop('aycicegi', 'Ayçiçeği', farmerSubsidies);
    expect(sfHint.source).toBe('official_reference');
    expect(sfHint.amountPerDekarTry).toBe(366); // 244 * 1.5
  });

  it('Faz C: çiftçinin geçmiş gider kayıtlarından dekar başı kategori maliyet ortalamalarını çıkarır', () => {
    const expenses: FinancialRecord[] = [
      {
        id: 'exp-1',
        fieldId: 'f-edirne-1',
        seasonId: 's-prev-1',
        recordType: 'expense',
        category: 'Ekim / Tohum',
        date: '2024-10-15',
        amountTry: 30000, // 50 da -> 600 TL/da
        createdAt: '2024-10-15T00:00:00Z',
        updatedAt: '2024-10-15T00:00:00Z',
      },
      {
        id: 'exp-2',
        fieldId: 'f-edirne-1',
        seasonId: 's-prev-1',
        recordType: 'expense',
        category: 'Gübre',
        date: '2025-03-01',
        amountTry: 70000, // 50 da -> 1400 TL/da
        createdAt: '2025-03-01T00:00:00Z',
        updatedAt: '2025-03-01T00:00:00Z',
      },
      {
        id: 'exp-3',
        fieldId: 'f-edirne-1',
        seasonId: 's-prev-1',
        recordType: 'expense',
        category: 'Mazot / Yakıt',
        date: '2025-04-01',
        amountTry: 55000, // 50 da -> 1100 TL/da
        createdAt: '2025-04-01T00:00:00Z',
        updatedAt: '2025-04-01T00:00:00Z',
      },
    ];

    const hint = extractFarmerCropHistoryHint(
      'Buğday',
      pastSeasons,
      expenses,
      [ownField],
    );
    expect(hint?.avgCostsPerDekar?.seedCostPerDekarTry).toBe(600);
    expect(hint?.avgCostsPerDekar?.fertilizerCostPerDekarTry).toBe(1400);
    expect(hint?.avgCostsPerDekar?.tillageAndFuelPerDekarTry).toBe(1100);
    expect(hint?.avgTotalRecordedCostPerDekarTry).toBe(3100);
    expect(hint?.expenseSeasonCount).toBe(1);
  });

  it('Faz C: Kötü (-%20 verim, -%15 fiyat) / Normal / İyi (+%15 verim, +%10 fiyat) risk bandını ve dayanıklılık sınıfını doğru hesaplar', () => {
    const sim = simulateCropProfitability({
      field: ownField,
      selectedCropIds: ['bugday', 'patates'],
      irrigationMode: 'irrigated',
      provinceName: 'Edirne',
      fieldSeasons: [],
      overridesByCropId: {
        bugday: {
          customYieldKgPerDekar: 500,
          salePriceTryPerKg: 12, // Brüt 6000
          seedCostPerDekarTry: 500,
          fertilizerCostPerDekarTry: 1000,
          pesticideCostPerDekarTry: 400,
          tillageAndFuelPerDekarTry: 800,
          irrigationCostPerDekarTry: 400,
          harvestCostPerDekarTry: 400, // Toplam 3500
          subsidyPerDekarTry: 300,
        },
        patates: {
          customYieldKgPerDekar: 600,
          salePriceTryPerKg: 10, // Brüt 6000
          seedCostPerDekarTry: 2000,
          fertilizerCostPerDekarTry: 1200,
          pesticideCostPerDekarTry: 800,
          tillageAndFuelPerDekarTry: 700,
          irrigationCostPerDekarTry: 400,
          harvestCostPerDekarTry: 400, // Toplam 5500
          subsidyPerDekarTry: 0,
        },
      },
    });

    const wheat = sim.scenarios.find((s) => s.cropId === 'bugday')!;
    const potato = sim.scenarios.find((s) => s.cropId === 'patates')!;

    // Buğday: Normal = 6000 - 3500 + 300 = 2800
    // Stres (×0.68): 4080 - 3500 + 300 = +880 -> Dayanıklı
    // İyi (×1.265): 7590 - 3500 + 300 = +4390
    expect(wheat.sensitivityBand?.baseNetPerDekarTry).toBe(2800);
    expect(wheat.sensitivityBand?.stressNetPerDekarTry).toBe(880);
    expect(wheat.sensitivityBand?.optimisticNetPerDekarTry).toBe(4390);
    expect(wheat.sensitivityBand?.resilienceLevel).toBe('high');

    // Patates: Stres (×0.68): 4080 - 5500 = -1420 (< -%25 maliyet = -1375) -> Yüksek Risk
    expect(potato.sensitivityBand?.stressNetPerDekarTry).toBe(-1420);
    expect(potato.sensitivityBand?.resilienceLevel).toBe('low');
  });
});
