import { describe, it, expect } from 'vitest';
import type { FieldActivity, SoilAnalysis } from '../types';
import { generateFertilizerAdvice } from './fertilizerAdvisor';

function makeAnalysis(overrides: Partial<SoilAnalysis>): SoilAnalysis {
  return {
    id: 'soil-1',
    fieldId: 'f-1',
    analysisDate: '2026-03-10',
    createdAt: '2026-03-10T00:00:00Z',
    updatedAt: '2026-03-10T00:00:00Z',
    ...overrides,
  };
}

function makeFertActivity(
  fertilizerType: string,
  totalAmount: number,
  unit: 'kg' | 'litre' | 'ton' = 'kg',
  amountPerDekar = totalAmount / 10,
): FieldActivity {
  return {
    id: `act-${fertilizerType}`,
    fieldId: 'f-1',
    activityType: 'fertilizer',
    date: '2026-02-20',
    fertilizerDetails: {
      fertilizerType,
      totalAmount,
      amountPerDekar,
      unit,
    },
    createdAt: '2026-02-20T00:00:00Z',
    updatedAt: '2026-02-20T00:00:00Z',
  };
}

describe('fertilizerAdvisor — TAGEM / Ülgen & Yurtsever (1995) Gübre & Islah Motoru', () => {
  it('Buğdayda Kuru vs Sulu tarım ve Organik Madde sınıfına göre TAGEM saf NPK aralıklarını doğru hesaplar', () => {
    const lowOmSoil = makeAnalysis({
      ph: 7.2,
      organicMatterPercent: 1.4, // Az -> x1.0
      phosphorus: 4.5, // Az -> x1.0
      potassium: 45, // Yeterli -> 0
    });

    const dry = generateFertilizerAdvice({
      analysis: lowOmSoil,
      cropName: 'Buğday',
      irrigationMode: 'dry',
      areaDekar: 20,
    });
    const irrigated = generateFertilizerAdvice({
      analysis: lowOmSoil,
      cropName: 'Buğday',
      irrigationMode: 'irrigated',
      areaDekar: 20,
    });

    const dryN = dry.nutrients.find((n) => n.nutrient === 'N')!;
    const irrN = irrigated.nutrients.find((n) => n.nutrient === 'N')!;
    const dryK = dry.nutrients.find((n) => n.nutrient === 'K2O')!;

    expect(dryN.recommendedPerDekar).toEqual({ min: 6, max: 10 });
    expect(irrN.recommendedPerDekar).toEqual({ min: 12, max: 17 });
    expect(dryK.recommendedPerDekar).toEqual({ min: 0, max: 0 });
    expect(dryK.status).toBe('not_required');
  });

  it('yüksek Olsen fosforlu (>12 kg/da) toprakta 0 kg/da P₂O₅ önerir ve eksik K₂O için tahmin yapmaz', () => {
    const richPSoil = makeAnalysis({
      ph: 7.0,
      organicMatterPercent: 2.5, // Orta -> x0.85
      phosphorus: 14.5, // Çok Yüksek -> 0
      // potassium girilmedi
    });

    const report = generateFertilizerAdvice({
      analysis: richPSoil,
      cropName: 'Buğday',
      irrigationMode: 'irrigated',
      areaDekar: 10,
    });

    const pRec = report.nutrients.find((n) => n.nutrient === 'P2O5')!;
    const kRec = report.nutrients.find((n) => n.nutrient === 'K2O')!;

    expect(pRec.recommendedPerDekar).toEqual({ min: 0, max: 0 });
    expect(pRec.status).toBe('not_required');
    expect(kRec.status).toBe('missing_soil_data');
    // Taban DAP eklenmemeli
    expect(report.commercialPlan.some((c) => c.stage === 'taban')).toBe(false);
  });

  it('bu sezon tarlaya zaten atılan saf NPK miktarını otomatik düşer ve DAP azotunu üst gübreden mahsup eder', () => {
    const soil = makeAnalysis({
      ph: 7.1,
      organicMatterPercent: 1.5, // Buğday sulu: N 12-17, P 6-9
      phosphorus: 4.0,
      potassium: 50,
    });

    // 10 dekar tarlaya 150 kg DAP (18-46-0) = 15 kg/da DAP -> 2.7 kg/da N, 6.9 kg/da P2O5
    const activities = [makeFertActivity('DAP (18-46-0)', 150, 'kg')];

    const report = generateFertilizerAdvice({
      analysis: soil,
      cropName: 'Buğday',
      irrigationMode: 'irrigated',
      areaDekar: 10,
      seasonActivities: activities,
    });

    const nRec = report.nutrients.find((n) => n.nutrient === 'N')!;
    const pRec = report.nutrients.find((n) => n.nutrient === 'P2O5')!;

    expect(nRec.appliedPerDekar).toBe(2.7);
    expect(nRec.remainingPerDekar).toEqual({ min: 9.3, max: 14.3 });
    expect(nRec.status).toBe('needed');

    expect(pRec.appliedPerDekar).toBe(6.9);
    expect(pRec.status).toBe('within_range');
    // Kalan P2O5 max: 9 - 6.9 = 2.1 kg/da
    expect(pRec.remainingPerDekar).toEqual({ min: 0, max: 2.1 });

    // Ticari gübrede toplam 10 dekar için çuval hesabı üretilmiş olmalı
    const topDress = report.commercialPlan.find((c) => c.stage === 'ust' && !c.isAlternative)!;
    expect(topDress.fertilizerName).toContain('Üre');
    expect(topDress.bags50Kg.max).toBeGreaterThan(0);
  });

  it('alkali toprakta (pH > 7.5) Amonyum Sülfat, asit toprakta (pH < 6.0) CAN seçer ve ıslah uyarısı üretir', () => {
    const alkalineSoil = makeAnalysis({
      ph: 8.3,
      organicMatterPercent: 1.2,
      phosphorus: 4.5,
      potassium: 40,
      limePercent: 27,
      salinityEc: 4.6,
      microElements: { Zn: 0.35, Fe: 2.1 },
    });

    const alkReport = generateFertilizerAdvice({
      analysis: alkalineSoil,
      cropName: 'Arpa',
      irrigationMode: 'dry',
      areaDekar: 25,
    });

    const primaryUst = alkReport.commercialPlan.find(
      (c) => c.stage === 'ust' && !c.isAlternative,
    )!;
    expect(primaryUst.fertilizerName).toContain('Amonyum Sülfat');
    expect(alkReport.amendmentAlerts.some((a) => a.id === 'micro-Zn')).toBe(true);
    expect(alkReport.amendmentAlerts.some((a) => a.id === 'micro-Fe')).toBe(true);
    expect(alkReport.amendmentAlerts.some((a) => a.id === 'salinity-high')).toBe(true);
    expect(alkReport.amendmentAlerts.some((a) => a.id === 'lime-very-high')).toBe(true);

    const acidicSoil = makeAnalysis({
      ph: 5.3,
      organicMatterPercent: 1.5,
      phosphorus: 5.0,
      potassium: 35,
    });
    const acidReport = generateFertilizerAdvice({
      analysis: acidicSoil,
      cropName: 'Çavdar',
      irrigationMode: 'dry',
      areaDekar: 15,
    });

    const acidUst = acidReport.commercialPlan.find((c) => c.stage === 'ust')!;
    expect(acidUst.fertilizerName).toContain('CAN');
    expect(acidReport.amendmentAlerts.some((a) => a.id === 'ph-acid')).toBe(true);
  });

  it('baklagillerde (Nohut) yalnızca düşük starter azot önerir ve tanımsız üründe tahmin uydurmaz', () => {
    const soil = makeAnalysis({
      ph: 7.4,
      organicMatterPercent: 0.8,
      phosphorus: 4.0,
      potassium: 15, // Az -> K2O önerilir (Nohut 0-4)
    });

    const chickpea = generateFertilizerAdvice({
      analysis: soil,
      cropName: 'Nohut',
      irrigationMode: 'dry',
      areaDekar: 30,
    });
    const nRec = chickpea.nutrients.find((n) => n.nutrient === 'N')!;
    expect(nRec.recommendedPerDekar).toEqual({ min: 2, max: 4 });

    const unsupported = generateFertilizerAdvice({
      analysis: soil,
      cropName: 'Karpuz',
      irrigationMode: 'irrigated',
      areaDekar: 10,
    });
    expect(unsupported.supportedCrop).toBe(false);
    expect(unsupported.nutrients).toHaveLength(0);
    expect(unsupported.commercialPlan).toHaveLength(0);
    // Genel organik madde uyarısı yine de gösterilmeli
    expect(unsupported.amendmentAlerts.some((a) => a.id === 'om-low')).toBe(true);
  });

  it('Edirne (Trakya nemli kuru) ile Konya (yarı kurak kuru) buğday dozlarını ve 3 dönemli Trakya gübreleme takvimini doğru üretir', () => {
    const soil = makeAnalysis({
      ph: 7.4,
      organicMatterPercent: 1.4,
      phosphorus: 4.5, // Düşük -> 4-6 kg/da P2O5
      potassium: 45, // Yeterli -> 0 K2O
    });

    const edirne = generateFertilizerAdvice({
      analysis: soil,
      cropName: 'Buğday',
      irrigationMode: 'dry',
      provinceName: 'Edirne',
      areaDekar: 20,
    });
    const konya = generateFertilizerAdvice({
      analysis: soil,
      cropName: 'Buğday',
      irrigationMode: 'dry',
      provinceName: 'Konya',
      areaDekar: 20,
    });

    expect(edirne.drylandRainfallBand).toBe('sub_humid');
    expect(edirne.referenceTargetYieldKgPerDekar).toBe(500);
    expect(konya.drylandRainfallBand).toBe('semi_arid');
    expect(konya.referenceTargetYieldKgPerDekar).toBe(320);

    const edirneN = edirne.nutrients.find((n) => n.nutrient === 'N')!;
    const konyaN = konya.nutrients.find((n) => n.nutrient === 'N')!;
    expect(edirneN.recommendedPerDekar).toEqual({ min: 11, max: 14 });
    expect(konyaN.recommendedPerDekar).toEqual({ min: 6, max: 10 });

    // Trakya buğdayda 3 dönemli takvim: Ekim (20-20-0) -> 1. Üst (Üre %46) -> 2. Üst (CAN %26)
    expect(edirne.applicationSteps).toHaveLength(3);
    expect(edirne.applicationSteps[0]).toMatchObject({
      stepId: 'base',
      selectedFertilizerId: '20-20-0',
      perDekarKg: { min: 20, max: 30 },
    });
    expect(edirne.applicationSteps[1]).toMatchObject({
      stepId: 'top1',
      selectedFertilizerId: 'ure',
    });
    expect(edirne.applicationSteps[2]).toMatchObject({
      stepId: 'top2',
      selectedFertilizerId: 'can-26',
    });
    expect(edirne.planTotals.unmetN).toBe(false);
    expect(edirne.planTotals.unmetP).toBe(false);

    // Hedef verimi 550 kg/da'ya çıkarınca saf azot artmalı
    const edirneHigh = generateFertilizerAdvice({
      analysis: soil,
      cropName: 'Buğday',
      irrigationMode: 'dry',
      provinceName: 'Edirne',
      targetYieldKgPerDekar: 550,
      areaDekar: 20,
    });
    const highN = edirneHigh.nutrients.find((n) => n.nutrient === 'N')!;
    expect(highN.recommendedPerDekar.max).toBeGreaterThan(edirneN.recommendedPerDekar.max);
  });

  it('adımda gübre çeşidi değiştirildiğinde (DAP / 15-15-15 / tabanda Üre) anlık yeniden hesaplar ve fosfor uyarısı verir', () => {
    const soil = makeAnalysis({
      ph: 7.3,
      organicMatterPercent: 1.5,
      phosphorus: 4.5, // 4-6 kg/da P2O5
      potassium: 25, // Orta -> 0-2 kg/da K2O
    });

    // 1) Tabanda 15-15-15 seçilince potasyumu da karşıladığından ayrı potasyum adımı düşmeli
    const with151515 = generateFertilizerAdvice({
      analysis: soil,
      cropName: 'Buğday',
      irrigationMode: 'dry',
      provinceName: 'Edirne',
      areaDekar: 10,
      selectedFertilizers: { base: '15-15-15' },
    });
    expect(with151515.applicationSteps.some((s) => s.stepId === 'potassium')).toBe(false);
    expect(with151515.planTotals.unmetP).toBe(false);
    expect(with151515.planTotals.unmetK).toBe(false);

    // 2) Tabanda Üre (%46 N — fosforsuz!) seçilince kg/da hesaplanır AMA fosfor eksikliği uyarısı çıkar
    const withBaseUrea = generateFertilizerAdvice({
      analysis: soil,
      cropName: 'Buğday',
      irrigationMode: 'dry',
      provinceName: 'Edirne',
      areaDekar: 10,
      selectedFertilizers: { base: 'ure' },
    });
    const baseStep = withBaseUrea.applicationSteps.find((s) => s.stepId === 'base')!;
    expect(baseStep.selectedFertilizerId).toBe('ure');
    expect(baseStep.perDekarKg.max).toBeGreaterThan(0);
    expect(baseStep.warning).toContain('fosfor (P₂O₅) içermez');
    expect(withBaseUrea.planTotals.unmetP).toBe(true);
  });

  it('Organik madde girilmediğinde Toplam Azot (% N) değerini yedek olarak azot hesabına dahil eder', () => {
    const lowTotalN = makeAnalysis({
      ph: 7.2,
      nitrogenPercent: 0.03, // Çok Az -> x1.15
      phosphorus: 5.0,
      potassium: 40,
    });
    const goodTotalN = makeAnalysis({
      ph: 7.2,
      nitrogenPercent: 0.25, // İyi -> x0.70
      phosphorus: 5.0,
      potassium: 40,
    });

    const lowReport = generateFertilizerAdvice({
      analysis: lowTotalN,
      cropName: 'Buğday',
      irrigationMode: 'dry',
      provinceName: 'Konya',
      areaDekar: 10,
    });
    const goodReport = generateFertilizerAdvice({
      analysis: goodTotalN,
      cropName: 'Buğday',
      irrigationMode: 'dry',
      provinceName: 'Konya',
      areaDekar: 10,
    });

    const lowN = lowReport.nutrients.find((n) => n.nutrient === 'N')!;
    const goodN = goodReport.nutrients.find((n) => n.nutrient === 'N')!;

    expect(lowN.soilClassLabel).toContain('Toplam Azot');
    expect(lowN.recommendedPerDekar).toEqual({ min: 6.9, max: 11.5 });
    expect(goodN.soilClassLabel).toContain('Toplam Azot');
    expect(goodN.recommendedPerDekar).toEqual({ min: 4.2, max: 7 });
  });

  it('Orta Fosfor (6–9 kg/da) için Bakım Dozu, 0–X kg/da Potasyum için Opsiyonel durum rozeti döndürür', () => {
    const soil = makeAnalysis({
      ph: 8.0,
      organicMatterPercent: 1.5,
      phosphorus: 6.0, // Orta (6-9 kg/da) -> Bakım Dozu
      potassium: 15.0, // Düşük (10-20 kg/da), Buğday için 0-4 -> Opsiyonel
    });

    const report = generateFertilizerAdvice({
      analysis: soil,
      cropName: 'Buğday',
      irrigationMode: 'dry',
      provinceName: 'Edirne',
      areaDekar: 10,
    });

    const pRec = report.nutrients.find((n) => n.nutrient === 'P2O5')!;
    const kRec = report.nutrients.find((n) => n.nutrient === 'K2O')!;

    expect(pRec.soilClassLabel).toBe('Orta (6–9 kg/da)');
    expect(pRec.status).toBe('maintenance');
    expect(kRec.soilClassLabel).toBe('Düşük (10–20 kg/da)');
    expect(kRec.status).toBe('optional');
  });
});
