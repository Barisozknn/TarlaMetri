import { describe, it, expect } from 'vitest';
import type { CropSeason, FieldActivity, SoilAnalysis } from '../types';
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

  it('Çeltikte 3 dönemli tava takvimi üretir, pH < 6 iken dahi nitratlı CAN yerine Amonyum Sülfat seçer ve nitrat seçilirse kritik denitrifikasyon uyarısı verir', () => {
    const paddySoil = makeAnalysis({
      ph: 5.7, // Çeltik için optimum hafif asit!
      organicMatterPercent: 1.5,
      phosphorus: 4.5,
      potassium: 45,
    });

    const report = generateFertilizerAdvice({
      analysis: paddySoil,
      cropName: 'Çeltik',
      irrigationMode: 'irrigated',
      provinceName: 'Edirne',
      areaDekar: 25,
    });

    expect(report.yieldUnitLabel).toBe('kg/da çeltik');
    expect(report.applicationSteps).toHaveLength(3);
    expect(report.applicationSteps[0].title).toContain('Tava Hazırlığı');
    expect(report.applicationSteps[1].title).toContain('Kardeşlenme');
    expect(report.applicationSteps[2].title).toContain('Salkım');
    // Çeltikte asla "Çapa / Boğaz Doldurma" yazmamalı
    expect(report.applicationSteps.some((s) => s.title.includes('Çapa'))).toBe(false);
    // pH 5.7 iken dahi nitratlı CAN seçilmemeli; Amonyum Sülfat varsayılan olmalı
    expect(report.applicationSteps[1].selectedFertilizerId).toBe('amonyum-sulfat');
    expect(report.applicationSteps[2].selectedFertilizerId).toBe('amonyum-sulfat');
    expect(report.amendmentAlerts.some((a) => a.id === 'crop-rice-zinc-nitrate')).toBe(true);

    // Kullanıcı manuel olarak CAN %26 (nitratlı!) seçerse kırmızı kritik denitrifikasyon uyarısı çıkmalı
    const withNitrate = generateFertilizerAdvice({
      analysis: paddySoil,
      cropName: 'Çeltik',
      irrigationMode: 'irrigated',
      provinceName: 'Edirne',
      areaDekar: 25,
      selectedFertilizers: { top1: 'can-26' },
    });
    const top1 = withNitrate.applicationSteps.find((s) => s.stepId === 'top1')!;
    expect(top1.warningSeverity).toBe('critical');
    expect(top1.warning).toContain('Denitrifikasyon');

    // Yüksek fosforlu (15 kg/da) çeltik toprağında bile ekim öncesi taban Amonyum Sülfat + 2 üst (3 dönem) çalışmalı
    const highPPaddy = generateFertilizerAdvice({
      analysis: makeAnalysis({ ph: 6.4, organicMatterPercent: 1.5, phosphorus: 15, potassium: 40 }),
      cropName: 'Çeltik',
      irrigationMode: 'irrigated',
      areaDekar: 10,
    });
    expect(highPPaddy.applicationSteps).toHaveLength(3);
    expect(highPPaddy.applicationSteps[0].selectedFertilizerId).toBe('amonyum-sulfat');
    expect(highPPaddy.planTotals.overSuppliedP).toBe(false);
  });

  it('Kanolada "Kardeşlenme" yerine Rozet/Sapa Kalkma kullanır, kükürt için Amonyum Sülfat önceliklendirir ve kükürtsüz seçimde uyarır', () => {
    const soil = makeAnalysis({
      ph: 7.2,
      organicMatterPercent: 1.5,
      phosphorus: 5.0,
      potassium: 40,
    });

    const defaultCanola = generateFertilizerAdvice({
      analysis: soil,
      cropName: 'Kanola',
      irrigationMode: 'dry',
      provinceName: 'Tekirdağ',
      areaDekar: 30,
    });

    expect(defaultCanola.applicationSteps).toHaveLength(3);
    expect(defaultCanola.applicationSteps[1].title).toContain('Rozet');
    expect(defaultCanola.applicationSteps[1].title).not.toContain('Kardeşlenme');
    expect(defaultCanola.applicationSteps[2].title).toContain('Tomurcuklanma');
    expect(defaultCanola.applicationSteps[1].selectedFertilizerId).toBe('amonyum-sulfat');
    expect(defaultCanola.amendmentAlerts.some((a) => a.id === 'crop-canola-boron')).toBe(true);
    // Amonyum Sülfat kükürt sağladığı için kükürt eksikliği uyarısı çıkmamalı
    expect(defaultCanola.amendmentAlerts.some((a) => a.id === 'crop-canola-sulfur')).toBe(false);

    // Kükürtsüz Üre + CAN seçilirse kükürt eksikliği uyarısı üretilmeli
    const noSulfurCanola = generateFertilizerAdvice({
      analysis: soil,
      cropName: 'Kanola',
      irrigationMode: 'dry',
      provinceName: 'Tekirdağ',
      areaDekar: 30,
      selectedFertilizers: { top1: 'ure', top2: 'can-26' },
    });
    expect(noSulfurCanola.amendmentAlerts.some((a) => a.id === 'crop-canola-sulfur')).toBe(true);
  });

  it('Mısır, Şeker Pancarı, Pamuk ve Ayçiçeği için ürüne özel bölünmüş takvimler, polar N tavanı ve kuru tarım ifadeleri üretir', () => {
    const soil = makeAnalysis({
      ph: 7.3,
      organicMatterPercent: 1.4,
      phosphorus: 4.5,
      potassium: 15,
    });

    // Mısır: 2 üst gübre (40-50 cm + Püskül öncesi)
    const maize = generateFertilizerAdvice({
      analysis: soil,
      cropName: 'Tane Mısır',
      irrigationMode: 'irrigated',
      areaDekar: 20,
    });
    expect(maize.supportedCrop).toBe(true);
    expect(maize.applicationSteps.filter((s) => s.stepId === 'top1' || s.stepId === 'top2')).toHaveLength(2);
    expect(maize.applicationSteps.find((s) => s.stepId === 'top1')?.title).toContain('40–50 cm');
    expect(maize.applicationSteps.find((s) => s.stepId === 'top2')?.title).toContain('Püskül');
    expect(maize.amendmentAlerts.some((a) => a.id === 'crop-maize-zinc')).toBe(true);

    // Şeker Pancarı: yüksek hedef verimde (9500 kg/da) polar koruması nedeniyle saf N <= 20 kg/da sınırında kalmalı
    const beet = generateFertilizerAdvice({
      analysis: makeAnalysis({ ph: 7.4, organicMatterPercent: 0.8, phosphorus: 4.5, potassium: 15 }),
      cropName: 'Şeker Pancarı',
      irrigationMode: 'irrigated',
      targetYieldKgPerDekar: 9500,
      areaDekar: 20,
    });
    const beetN = beet.nutrients.find((n) => n.nutrient === 'N')!;
    expect(beetN.recommendedPerDekar.max).toBeLessThanOrEqual(20);
    expect(beetN.explanation).toContain('polar');
    expect(beet.yieldUnitLabel).toBe('kg/da kök');
    expect(beet.applicationSteps.find((s) => s.stepId === 'top1')?.title).toContain('Tekleme');
    expect(beet.applicationSteps.find((s) => s.stepId === 'top2')?.title).toContain('Sıra Kapama');
    expect(beet.amendmentAlerts.some((a) => a.id === 'crop-beet-polar-boron')).toBe(true);

    // Pamuk: Taraklanma + Çiçeklenme
    const cotton = generateFertilizerAdvice({
      analysis: soil,
      cropName: 'Pamuk',
      irrigationMode: 'irrigated',
      areaDekar: 20,
    });
    expect(cotton.yieldUnitLabel).toBe('kg/da kütlü');
    expect(cotton.applicationSteps.find((s) => s.stepId === 'top1')?.title).toContain('Taraklanma');
    expect(cotton.applicationSteps.find((s) => s.stepId === 'top2')?.title).toContain('Çiçeklenme');
    expect(cotton.amendmentAlerts.some((a) => a.id === 'crop-cotton-boron')).toBe(true);

    // Ayçiçeği Kuru Tarım: kesinlikle "sulama öncesi" yazmamalı!
    const drySunflower = generateFertilizerAdvice({
      analysis: soil,
      cropName: 'Yağlık Ayçiçeği',
      irrigationMode: 'dry',
      provinceName: 'Edirne',
      areaDekar: 20,
    });
    const sunTop = drySunflower.applicationSteps.find((s) => s.stepId === 'top1')!;
    expect(sunTop.title).not.toContain('Sulama');
    expect(sunTop.timingLabel.toLocaleLowerCase('tr-TR')).not.toContain('sulama öncesi');
    expect(drySunflower.amendmentAlerts.some((a) => a.id === 'crop-sunflower-boron')).toBe(true);
  });

  it('yüksek fosforlu (>12) toprakta baklagile DAP önermez, Yonca bakım yılında azotu sıfırlar ve Nohut/Mercimek/Fiğ drySubHumid verimini kullanır', () => {
    const highPSoil = makeAnalysis({
      ph: 7.4,
      organicMatterPercent: 1.5,
      phosphorus: 15.0, // Çok yüksek -> 0 P2O5
      potassium: 45,
    });

    // Nohut Edirne (sub_humid) -> hedef verim 180 kg/da olmalı (ölü veri düzeltmesi!) ve DAP önerilmemeli!
    const chickpea = generateFertilizerAdvice({
      analysis: highPSoil,
      cropName: 'Nohut',
      irrigationMode: 'dry',
      provinceName: 'Edirne',
      areaDekar: 10,
    });
    expect(chickpea.referenceTargetYieldKgPerDekar).toBe(180);
    expect(chickpea.applicationSteps).toHaveLength(1);
    expect(chickpea.applicationSteps[0].selectedFertilizerId).toBe('ure');
    expect(chickpea.planTotals.suppliedP.max).toBe(0);
    expect(chickpea.planTotals.overSuppliedP).toBe(false);

    // Kullanıcı manuel olarak DAP seçerse gereksiz fosfor uyarısı ve overSuppliedP çıkmalı
    const chickpeaWithDap = generateFertilizerAdvice({
      analysis: highPSoil,
      cropName: 'Nohut',
      irrigationMode: 'dry',
      provinceName: 'Edirne',
      areaDekar: 10,
      selectedFertilizers: { base: 'dap' },
    });
    expect(chickpeaWithDap.applicationSteps[0].warning).toContain('ek fosfor gerekmez');
    expect(chickpeaWithDap.planTotals.overSuppliedP).toBe(true);

    // Fiğ Edirne -> 550 kg/da kuru ot
    const vetch = generateFertilizerAdvice({
      analysis: highPSoil,
      cropName: 'Fiğ',
      irrigationMode: 'dry',
      provinceName: 'Edirne',
      areaDekar: 10,
    });
    expect(vetch.referenceTargetYieldKgPerDekar).toBe(550);
    expect(vetch.yieldUnitLabel).toBe('kg/da kuru ot');

    // Yonca Bakım Yılı (2.–5. Yıl): 0 N, azotsuz TSP taban ve yüksek bakım potasyumu
    const alfalfaMaint = generateFertilizerAdvice({
      analysis: makeAnalysis({ ph: 7.4, phosphorus: 4.5, potassium: 15 }),
      cropName: 'Yonca',
      irrigationMode: 'irrigated',
      alfalfaStage: 'maintenance',
      areaDekar: 20,
    });
    const alfN = alfalfaMaint.nutrients.find((n) => n.nutrient === 'N')!;
    const alfK = alfalfaMaint.nutrients.find((n) => n.nutrient === 'K2O')!;
    expect(alfN.recommendedPerDekar).toEqual({ min: 0, max: 0 });
    expect(alfN.status).toBe('not_required');
    expect(alfK.recommendedPerDekar).toEqual({ min: 10, max: 18 });
    expect(alfalfaMaint.applicationSteps[0].selectedFertilizerId).toBe('tsp');
  });

  it('alkali toprakta (pH 7.8) 2. üst gübrede CAN yerine Amonyum Sülfat seçer, K<10 için +%20 uygular ve potasyumda 15-15-15 seçilince fazla besin uyarısı verir', () => {
    const alkLowKSoil = makeAnalysis({
      ph: 7.8,
      organicMatterPercent: 1.5,
      phosphorus: 4.5,
      potassium: 7.0, // Çok düşük (<10) -> +%20
    });

    const wheatAlk = generateFertilizerAdvice({
      analysis: alkLowKSoil,
      cropName: 'Buğday',
      irrigationMode: 'dry',
      provinceName: 'Edirne',
      areaDekar: 20,
    });
    const top2 = wheatAlk.applicationSteps.find((s) => s.stepId === 'top2')!;
    expect(top2.selectedFertilizerId).toBe('amonyum-sulfat');

    // Potasyum <10 (Çok Düşük) vs 15 (Düşük) karşılaştırması (Mısır: baz K 8-15)
    const maizeVeryLowK = generateFertilizerAdvice({
      analysis: alkLowKSoil,
      cropName: 'Mısır',
      irrigationMode: 'irrigated',
      areaDekar: 10,
    });
    const maizeLowK = generateFertilizerAdvice({
      analysis: { ...alkLowKSoil, potassium: 15.0 },
      cropName: 'Mısır',
      irrigationMode: 'irrigated',
      areaDekar: 10,
    });
    const kVeryLow = maizeVeryLowK.nutrients.find((n) => n.nutrient === 'K2O')!;
    const kLow = maizeLowK.nutrients.find((n) => n.nutrient === 'K2O')!;
    expect(kVeryLow.recommendedPerDekar.max).toBeGreaterThan(kLow.recommendedPerDekar.max);

    // Potasyum adımında 15-15-15 seçilince çift besin uyarısı ve overSuppliedP dönmeli
    const doubleP = generateFertilizerAdvice({
      analysis: { ...alkLowKSoil, potassium: 15.0 },
      cropName: 'Mısır',
      irrigationMode: 'irrigated',
      areaDekar: 10,
      selectedFertilizers: { potassium: '15-15-15' },
    });
    const kStep = doubleP.applicationSteps.find((s) => s.stepId === 'potassium')!;
    expect(kStep.warning).toContain('çift/fazla besin');
    expect(doubleP.planTotals.overSuppliedP).toBe(true);
  });

  it('önceki sezon baklagil (Fiğ / Yonca / Nohut) ekildiyse tahıl ve mısır azotundan biyolojik azot kredisi düşer ve pH > 8.5 kritik uyarısı verir', () => {
    const soil = makeAnalysis({
      ph: 7.3,
      organicMatterPercent: 1.5, // Buğday Edirne baz: 11-14 kg/da N
      phosphorus: 5.0,
      potassium: 40,
    });
    const prevVetch: CropSeason[] = [
      {
        id: 's-vetch',
        fieldId: 'f-1',
        cropName: 'Fiğ',
        seasonLabel: '2024-2025 Sezonu',
        plantingDate: '2024-10-20',
        status: 'harvested',
        createdAt: '2024-10-20T00:00:00Z',
        updatedAt: '2024-10-20T00:00:00Z',
      },
    ];

    const wheatAfterVetch = generateFertilizerAdvice({
      analysis: soil,
      cropName: 'Buğday',
      irrigationMode: 'dry',
      provinceName: 'Edirne',
      areaDekar: 20,
      previousSeasons: prevVetch,
    });
    const nRec = wheatAfterVetch.nutrients.find((n) => n.nutrient === 'N')!;
    // 11-14 kg/da - 3.5 kg/da Fiğ kredisi = 7.5 - 10.5 kg/da
    expect(wheatAfterVetch.previousCropNitrogenCredit?.creditKgPerDekar).toBe(3.5);
    expect(nRec.recommendedPerDekar).toEqual({ min: 7.5, max: 10.5 });

    // Baklagil üstüne baklagilde kredi uygulanmamalı
    const chickpeaAfterVetch = generateFertilizerAdvice({
      analysis: soil,
      cropName: 'Nohut',
      irrigationMode: 'dry',
      provinceName: 'Edirne',
      areaDekar: 20,
      previousSeasons: prevVetch,
    });
    expect(chickpeaAfterVetch.previousCropNitrogenCredit).toBeNull();

    // pH 8.7 -> USDA Handbook 60 kritik sodiklik uyarısı; eski analiz (>3 yıl) & 30-60 cm derinlik uyarısı
    const oldSubsoilSodic = generateFertilizerAdvice({
      analysis: makeAnalysis({
        analysisDate: '2021-05-01',
        sampleDepthCm: '30-60 cm (Meyve / Derin Kök)',
        ph: 8.7,
        organicMatterPercent: 1.5,
        phosphorus: 5.0,
        potassium: 40,
      }),
      cropName: 'Arpa',
      irrigationMode: 'dry',
      areaDekar: 10,
      referenceDate: new Date('2026-12-23T00:00:00Z'),
    });
    expect(
      oldSubsoilSodic.amendmentAlerts.find((a) => a.id === 'ph-alkaline')?.severity,
    ).toBe('critical');
    expect(oldSubsoilSodic.analysisQualityWarnings.map((w) => w.id)).toEqual([
      'stale-analysis',
      'subsoil-depth',
    ]);
  });

  it('Faz 3: Patateste klorlu MOP için kritik uyarı, Maltlık Arpa protein tavanı, Bahçe ürünleri (Zeytin/Fındık) ve Bor/Kükürt somut doz önerileri çalışır', () => {
    const lowBSZnSoil = makeAnalysis({
      ph: 6.4,
      organicMatterPercent: 1.4,
      phosphorus: 4.5,
      potassium: 14,
      sulfurPpm: 7.5, // Eksik (<10 ppm)
      microElements: { Zn: 0.35, B: 0.3 }, // İkisi de eksik
    });

    // Patates: KCl / MOP seçilince kritik klor hassasiyeti uyarısı
    const potatoMop = generateFertilizerAdvice({
      analysis: lowBSZnSoil,
      cropName: 'Patates',
      irrigationMode: 'irrigated',
      areaDekar: 15,
      selectedFertilizers: { potassium: 'potasyum-klorur' },
    });
    const kStep = potatoMop.applicationSteps.find((s) => s.stepId === 'potassium')!;
    expect(kStep.warningSeverity).toBe('critical');
    expect(kStep.warning).toContain('Klor Hassasiyeti');
    expect(potatoMop.amendmentAlerts.some((a) => a.id === 'micro-B' && a.detail.includes('Etidot-67'))).toBe(true);
    expect(potatoMop.amendmentAlerts.some((a) => a.id === 'sulfur-low')).toBe(true);

    // Maltlık Arpa: saf N tavanı <= 9.5 (kuru), tek erken üst gübre ve protein uyarısı
    const maltBarley = generateFertilizerAdvice({
      analysis: makeAnalysis({ ph: 7.3, organicMatterPercent: 1.4, phosphorus: 4.5, potassium: 40 }),
      cropName: 'Maltlık Arpa',
      irrigationMode: 'dry',
      provinceName: 'Edirne',
      targetYieldKgPerDekar: 600,
      areaDekar: 20,
    });
    const maltN = maltBarley.nutrients.find((n) => n.nutrient === 'N')!;
    expect(maltN.recommendedPerDekar.max).toBeLessThanOrEqual(9.5);
    expect(maltBarley.applicationSteps.filter((s) => s.stepId === 'top1' || s.stepId === 'top2')).toHaveLength(1);
    expect(maltBarley.amendmentAlerts.some((a) => a.id === 'crop-malt-barley-protein')).toBe(true);

    // Zeytin (Bahçe & Çok Yıllık): taç izdüşümü takvimi ve yaprak analizi notu
    const olive = generateFertilizerAdvice({
      analysis: makeAnalysis({ ph: 7.6, organicMatterPercent: 1.3, phosphorus: 4.0, potassium: 16 }),
      cropName: 'Zeytin',
      irrigationMode: 'irrigated',
      provinceName: 'Aydın',
      areaDekar: 25,
    });
    expect(olive.supportedCrop).toBe(true);
    expect(olive.yieldUnitLabel).toBe('kg/da zeytin');
    expect(olive.applicationSteps[0].title).toContain('Taç İzdüşümü');
    expect(olive.amendmentAlerts.some((a) => a.id === 'crop-orchard-reference')).toBe(true);

    // Faz 1 + Faz 2 + Faz 3 Uçtan Uca Senaryo: Edirne, önceki sezon Fiğ, düşük S/B/Zn, pH 7.8 -> Kanola
    const e2eCanola = generateFertilizerAdvice({
      analysis: makeAnalysis({
        ph: 7.8,
        organicMatterPercent: 1.4,
        phosphorus: 5.0,
        potassium: 40,
        sulfurPpm: 8.0,
        microElements: { B: 0.35, Zn: 0.45 },
      }),
      cropName: 'Kanola',
      irrigationMode: 'dry',
      provinceName: 'Edirne',
      areaDekar: 30,
      previousSeasons: [
        {
          id: 's-fig-prev',
          fieldId: 'f-1',
          cropName: 'Fiğ',
          seasonLabel: '2024-2025 Sezonu',
          plantingDate: '2024-10-15',
          status: 'harvested',
          createdAt: '2024-10-15T00:00:00Z',
          updatedAt: '2024-10-15T00:00:00Z',
        },
      ],
    });
    // Faz 2: Fiğ azot kredisi (-3.5 kg/da N) -> Kanola Edirne baz 12-16 -> 8.5-12.5 kg/da N
    expect(e2eCanola.previousCropNitrogenCredit?.creditKgPerDekar).toBe(3.5);
    expect(e2eCanola.nutrients.find((n) => n.nutrient === 'N')?.recommendedPerDekar).toEqual({
      min: 8.5,
      max: 12.5,
    });
    // Faz 3: Düşük S + Kanola -> 20-20-0 + SO3 taban seçilir
    expect(e2eCanola.applicationSteps[0].selectedFertilizerId).toBe('20-20-0-so3');
    // Faz 1: Kanola 1. üst Amonyum Sülfat & "Rozet" başlığı; pH 7.8 -> 2. üst de Amonyum Sülfat (alkali CAN değil!)
    expect(e2eCanola.applicationSteps[1].title).toContain('Rozet');
    expect(e2eCanola.applicationSteps[1].selectedFertilizerId).toBe('amonyum-sulfat');
    // Faz 3: Somut Bor dozu (100-150 g/da Etidot-67 / Boraks)
    expect(e2eCanola.amendmentAlerts.find((a) => a.id === 'micro-B')?.detail).toContain('100–150 g/da');
  });
});
