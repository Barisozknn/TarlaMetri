import { describe, it, expect } from 'vitest';
import type { CropSeason, SoilAnalysis } from '../types';
import {
  COMMERCIAL_FERTILIZER_CATALOG,
  TURKISH_PROVINCES,
  detectTurkishRegionFromProvince,
  findAgronomicProfile,
  findTurkishProvince,
} from '../constants/agronomicStandards';
import {
  computeSysSquareRootIndex,
  evaluateCropSuitabilityForField,
} from './cropSuitabilityEngine';

function makeAnalysis(overrides: Partial<SoilAnalysis>): SoilAnalysis {
  return {
    id: 'soil-1',
    fieldId: 'f-1',
    analysisDate: '2026-03-15',
    createdAt: '2026-03-15T00:00:00Z',
    updatedAt: '2026-03-15T00:00:00Z',
    ...overrides,
  };
}

function makeSeason(cropName: string, plantingDate: string, seasonLabel: string): CropSeason {
  return {
    id: `season-${plantingDate}`,
    fieldId: 'f-1',
    cropName,
    seasonLabel,
    plantingDate,
    status: 'harvested',
    createdAt: `${plantingDate}T00:00:00Z`,
    updatedAt: `${plantingDate}T00:00:00Z`,
  };
}

describe('cropSuitabilityEngine — Sys et al. (1993), FAO-29 & Münavebe Uygunluk Motoru', () => {
  it('Sys et al. (1993) Karekök İndeksi tek bir kritik kısıtı aritmetik ortalamanın aksine doğru yansıtır', () => {
    expect(computeSysSquareRootIndex([100, 100, 100, 100])).toBe(100);
    // Tek kısıt 25, diğerleri 100 iken: 25 * sqrt(1 * 1 * 1) = 25 (aritmetik ortalama 81 olurdu!)
    expect(computeSysSquareRootIndex([25, 100, 100, 100])).toBe(25);
    // İki orta kısıt: min=80, diğerleri 80 ve 100 -> 80 * sqrt(0.8) = 71.55 -> 72
    expect(computeSysSquareRootIndex([80, 80, 100])).toBe(72);
  });

  it('eksik veri durumunda (2 temel parametreden az) uydurma skor üretmez', () => {
    const sparse = makeAnalysis({ ph: 7.2 });
    const report = evaluateCropSuitabilityForField(sparse, [], {
      irrigationMode: 'dry',
    });

    expect(report.insufficientData).toBe(true);
    expect(report.measuredParamsCount).toBe(1);
    expect(report.recommendedCrops).toHaveLength(0);
    expect(report.missingParams).toContain('Tuzluluk (EC)');
    expect(report.missingParams).toContain('Kireç (% CaCO₃)');
  });

  it('FAO-29 tuzluluk modeline göre yüksek EC (6.5 dS/m) toprağında Arpa/Pamuk/Şeker Pancarını üstte, Mısır/Fasulyeyi altta puanlar', () => {
    const salineSoil = makeAnalysis({
      ph: 7.4,
      salinityEc: 6.5,
      limePercent: 10,
      texture: 'Tınlı',
    });

    const report = evaluateCropSuitabilityForField(salineSoil, [], {
      irrigationMode: 'irrigated',
    });
    expect(report.insufficientData).toBe(false);

    const byName = new Map(report.recommendedCrops.map((c) => [c.cropName, c]));
    // Arpa eşik 8.0, Pamuk 7.7, Şeker Pancarı 7.0, Kanola 11.0 (Maas & Grattan 1999) -> 6.5 dS/m'de tam puan (100)
    expect(byName.get('Arpa')?.finalScore).toBe(100);
    expect(byName.get('Pamuk')?.finalScore).toBe(100);
    expect(byName.get('Şeker Pancarı')?.finalScore).toBe(100);
    expect(byName.get('Kanola')?.finalScore).toBe(100);

    // Mısır eşik 1.7, eğim 12% -> 100 - 12*(6.5-1.7) = 42.4 -> 42 (Marjinal)
    expect(byName.get('Mısır')?.finalScore).toBeLessThanOrEqual(45);
    // Fasulye eşik 1.0, eğim 19% -> 15 (Uygun Değil)
    expect(byName.get('Fasulye')?.suitabilityClass).toBe('N');
    expect(byName.get('Fasulye')?.finalScore).toBeLessThanOrEqual(20);
  });

  it('kireçli ve hafif alkali kuru tarım toprağında sulu ürünleri ayırır ve dayanıklı kuru ürünleri öne çıkarır', () => {
    const konyaDrySoil = makeAnalysis({
      ph: 8.1,
      salinityEc: 1.1,
      limePercent: 24,
      texture: 'Killi-Tınlı',
    });

    const report = evaluateCropSuitabilityForField(konyaDrySoil, [], {
      irrigationMode: 'dry',
    });

    const recNames = report.recommendedCrops.map((c) => c.cropName);
    const irrigatedNames = report.irrigationRequiredCrops.map((c) => c.cropName);

    expect(recNames).toContain('Arpa');
    expect(recNames).toContain('Buğday');
    expect(recNames).toContain('Nohut');
    expect(recNames).not.toContain('Mısır');
    expect(recNames).not.toContain('Çeltik');
    expect(irrigatedNames).toContain('Mısır');
    expect(irrigatedNames).toContain('Şeker Pancarı');
    expect(irrigatedNames).toContain('Çeltik');

    // Kireçli ve alkali kıraç toprakta Korunga ve Arpa en üst sıralarda yer almalı
    const topTwoNames = report.recommendedCrops.slice(0, 2).map((c) => c.cropName);
    expect(topTwoNames).toContain('Korunga');
    expect(topTwoNames).toContain('Arpa');
    const cereals = report.recommendedCrops.filter((c) => c.category === 'Tahıllar');
    expect(cereals[0].cropName).toBe('Arpa');
  });

  it('asit toprakta (pH 5.3) Çavdar ve Tritikaleyi öne çıkarırken Yonca ve Şeker Pancarını ciddi düşürür', () => {
    const acidicSoil = makeAnalysis({
      ph: 5.3,
      salinityEc: 0.5,
      limePercent: 0.4,
      texture: 'Kumlu-Tınlı',
    });

    const report = evaluateCropSuitabilityForField(acidicSoil, [], {
      irrigationMode: 'irrigated',
    });
    const byName = new Map(report.recommendedCrops.map((c) => [c.cropName, c]));

    expect(byName.get('Çavdar')!.finalScore).toBeGreaterThanOrEqual(90);
    expect(byName.get('Tritikale')!.finalScore).toBeGreaterThanOrEqual(75);
    expect(byName.get('Yonca')!.finalScore).toBeLessThanOrEqual(30);
    expect(byName.get('Şeker Pancarı')!.finalScore).toBeLessThanOrEqual(35);
  });

  it('münavebe geçmişini (geçen sezon Ayçiçeği) dikkate alıp Ayçiçeği puanını sert düşürür, tahılları korur', () => {
    const neutralSoil = makeAnalysis({
      ph: 7.0,
      salinityEc: 0.8,
      limePercent: 6,
      texture: 'Tınlı',
    });
    const history: CropSeason[] = [
      makeSeason('Ayçiçeği', '2025-04-15', '2025 Sezonu'),
    ];

    const report = evaluateCropSuitabilityForField(neutralSoil, history, {
      irrigationMode: 'dry',
    });
    expect(report.hasRotationHistory).toBe(true);

    const byName = new Map(report.recommendedCrops.map((c) => [c.cropName, c]));
    const sunflower = byName.get('Ayçiçeği')!;
    const wheat = byName.get('Buğday')!;

    expect(sunflower.soilScore).toBe(100);
    expect(sunflower.rotationAdvice?.level).toBe('danger');
    expect(sunflower.finalScore).toBeLessThanOrEqual(55);
    expect(sunflower.limitingFactors.some((f) => f.includes('Münavebe'))).toBe(true);

    expect(wheat.rotationAdvice?.level).toBe('good');
    expect(wheat.finalScore).toBe(100);
  });

  it('Mera olarak kayıtlı parselde bilgilendirme uyarısı döndürür', () => {
    const soil = makeAnalysis({ ph: 7.2, salinityEc: 0.7 });
    const report = evaluateCropSuitabilityForField(soil, [], {
      irrigationMode: 'dry',
      landUseType: 'pasture',
    });
    expect(report.nonCropLandUseNotice).toContain('Mera');
  });

  it('Türkiye tarım iklim bölgesini ilden otomatik algılar ve iklim dışı ürünleri (ör. Doğu/İç Anadolu Pamuk) eler', () => {
    expect(detectTurkishRegionFromProvince('Edirne')).toBe('marmara');
    expect(detectTurkishRegionFromProvince('Konya')).toBe('ic_anadolu');
    expect(detectTurkishRegionFromProvince('Erzurum')).toBe('dogu_anadolu');
    expect(detectTurkishRegionFromProvince('Şanlıurfa')).toBe('guneydogu');
    expect(detectTurkishRegionFromProvince('Adana')).toBe('akdeniz');
    expect(detectTurkishRegionFromProvince('Samsun')).toBe('karadeniz');
    expect(detectTurkishRegionFromProvince('İzmir')).toBe('ege');

    const idealSoil = makeAnalysis({
      ph: 7.0,
      salinityEc: 0.8,
      limePercent: 8,
      texture: 'Tınlı',
    });

    const eastReport = evaluateCropSuitabilityForField(idealSoil, [], {
      irrigationMode: 'irrigated',
      climateRegion: 'dogu_anadolu',
    });
    const gapReport = evaluateCropSuitabilityForField(idealSoil, [], {
      irrigationMode: 'irrigated',
      climateRegion: 'guneydogu',
    });

    const eastCotton = eastReport.recommendedCrops.find((c) => c.cropName === 'Pamuk')!;
    const eastRice = eastReport.recommendedCrops.find((c) => c.cropName === 'Çeltik')!;
    const eastBarley = eastReport.recommendedCrops.find((c) => c.cropName === 'Arpa')!;
    const gapCotton = gapReport.recommendedCrops.find((c) => c.cropName === 'Pamuk')!;

    expect(eastCotton.suitabilityClass).toBe('N');
    expect(eastCotton.finalScore).toBeLessThanOrEqual(25);
    expect(eastRice.suitabilityClass).toBe('N');
    expect(eastBarley.finalScore).toBe(100);
    expect(gapCotton.finalScore).toBe(100);
    expect(gapCotton.breakdown.some((b) => b.key === 'climateRegion')).toBe(true);
  });

  it('81 ilin tamamı eksiksiz tanımlıdır, yağış kuşağı ve mikroklima bilgisi provinceName ile rapora aktarılır', () => {
    expect(TURKISH_PROVINCES).toHaveLength(81);
    const uniqueNames = new Set(TURKISH_PROVINCES.map((p) => p.name));
    expect(uniqueNames.size).toBe(81);

    expect(findTurkishProvince('Edirne')).toMatchObject({
      name: 'Edirne',
      region: 'marmara',
      drylandRainfallBand: 'sub_humid',
    });
    expect(findTurkishProvince('Konya')).toMatchObject({
      name: 'Konya',
      region: 'ic_anadolu',
      drylandRainfallBand: 'semi_arid',
    });
    expect(findTurkishProvince('Afyon')?.name).toBe('Afyonkarahisar');
    expect(findTurkishProvince('İçel')?.name).toBe('Mersin');
    expect(findTurkishProvince('Urfa')?.name).toBe('Şanlıurfa');

    // Ticari gübre kataloğunda temel gübreler eksiksiz olmalı
    const fertIds = COMMERCIAL_FERTILIZER_CATALOG.map((f) => f.id);
    expect(fertIds).toContain('20-20-0');
    expect(fertIds).toContain('dap');
    expect(fertIds).toContain('ure');
    expect(fertIds).toContain('can-26');
    expect(fertIds).toContain('amonyum-sulfat');

    const report = evaluateCropSuitabilityForField(
      makeAnalysis({ ph: 7.4, salinityEc: 1.0, limePercent: 10, texture: 'Tınlı' }),
      [],
      { irrigationMode: 'dry', provinceName: 'Edirne' },
    );
    expect(report.provinceName).toBe('Edirne');
    expect(report.climateRegion).toBe('marmara');
    expect(report.drylandRainfallBand).toBe('sub_humid');
    expect(report.microclimateNote).toContain('Trakya');
  });

  it('findAgronomicProfile Türkçe karakter farklarını ve yaygın ürün varyantlarını doğru eşler, tanımsız ürünleri reddeder', () => {
    expect(findAgronomicProfile('Ekmeklik Buğday')?.id).toBe('bugday');
    expect(findAgronomicProfile('Makarnalık Bugday')?.id).toBe('bugday');
    expect(findAgronomicProfile('Maltlık Arpa')?.id).toBe('arpa');
    expect(findAgronomicProfile('Silajlık Mısır')?.id).toBe('silajlik-misir');
    expect(findAgronomicProfile('Tane Mısır')?.id).toBe('misir');
    expect(findAgronomicProfile('Yağlık Ayçiçeği')?.id).toBe('aycicegi');
    expect(findAgronomicProfile('Kolza')?.id).toBe('kanola');
    expect(findAgronomicProfile('Pirinç')?.id).toBe('celtik');
    expect(findAgronomicProfile('Kırmızı Mercimek')?.id).toBe('mercimek');
    expect(findAgronomicProfile('Kuru Fasulye')?.id).toBe('fasulye');
    expect(findAgronomicProfile('Macar Fiği')?.id).toBe('fig');
    expect(findAgronomicProfile('Zeytin')?.id).toBe('zeytin');
    expect(findAgronomicProfile('Bağ (Üzüm)')?.id).toBe('bag');
    expect(findAgronomicProfile('Patates')?.id).toBe('patates');
    expect(findAgronomicProfile('Kuru Soğan')?.id).toBe('sogan');
    expect(findAgronomicProfile('Sanayi Domatesi')?.id).toBe('domates');
    expect(findAgronomicProfile('Karpuz')).toBeUndefined();
    expect(findAgronomicProfile('Muz')).toBeUndefined();
  });

  it('13 alt tarım ekolojik zonu ile Afyon/Isparta pamuk, Bayburt çeltik ve Iğdır mikroklima hatalarını düzeltir; toprak ve iklim skorunu ayrı raporlar', () => {
    const idealSoil = makeAnalysis({
      ph: 7.0,
      salinityEc: 0.7,
      limePercent: 6,
      texture: 'Killi-Tınlı',
    });

    // Afyonkarahisar (İç Ege Geçit) ve Isparta (Göller Yöresi): Pamuk Uygun Değil (N), ama toprak skoru 100!
    const afyon = evaluateCropSuitabilityForField(idealSoil, [], {
      irrigationMode: 'irrigated',
      provinceName: 'Afyonkarahisar',
    });
    const afyonCotton = afyon.recommendedCrops.find((c) => c.cropName === 'Pamuk')!;
    expect(afyon.agroZone).toBe('ic_ege_gecit');
    expect(afyonCotton.soilScore).toBe(100);
    expect(afyonCotton.climateScore).toBe(20);
    expect(afyonCotton.suitabilityClass).toBe('N');

    const isparta = evaluateCropSuitabilityForField(idealSoil, [], {
      irrigationMode: 'irrigated',
      provinceName: 'Isparta',
    });
    expect(isparta.agroZone).toBe('goller_yoresi');
    expect(isparta.recommendedCrops.find((c) => c.cropName === 'Pamuk')?.suitabilityClass).toBe('N');

    // Bayburt (Yüksek Doğu Yaylası): Çeltik Uygun Değil (N)
    const bayburt = evaluateCropSuitabilityForField(idealSoil, [], {
      irrigationMode: 'irrigated',
      provinceName: 'Bayburt',
    });
    expect(bayburt.agroZone).toBe('yuksek_dogu_yayla');
    expect(bayburt.recommendedCrops.find((c) => c.cropName === 'Çeltik')?.suitabilityClass).toBe('N');

    // Iğdır Ovası Mikrokliması: Pamuk S1 (Çok Uygun)
    const igdir = evaluateCropSuitabilityForField(idealSoil, [], {
      irrigationMode: 'irrigated',
      provinceName: 'Iğdır',
    });
    expect(igdir.agroZone).toBe('igdir_ovasi');
    expect(igdir.recommendedCrops.find((c) => c.cropName === 'Pamuk')?.suitabilityClass).toBe('S1');

    // Edirne (Trakya) kuru tarım: Ayçiçeği ve Kanola, Nohut'un önünde yer almalı (antraknoz/nem farkı)
    const edirneDry = evaluateCropSuitabilityForField(
      makeAnalysis({ ph: 7.4, salinityEc: 0.8, limePercent: 10, texture: 'Tınlı' }),
      [makeSeason('Buğday', '2024-10-15', '2024-2025 Sezonu')],
      { irrigationMode: 'dry', provinceName: 'Edirne' },
    );
    const edirneSun = edirneDry.recommendedCrops.find((c) => c.cropName === 'Ayçiçeği')!;
    const edirneChickpea = edirneDry.recommendedCrops.find((c) => c.cropName === 'Nohut')!;
    expect(edirneSun.finalScore).toBeGreaterThan(edirneChickpea.finalScore);

    // Konya (yarı kurak) kuru tarım: Ayçiçeği yağış kısıtı nedeniyle S2'ye inerken suluda S1 olmalı
    const konyaDry = evaluateCropSuitabilityForField(idealSoil, [], {
      irrigationMode: 'dry',
      provinceName: 'Konya',
    });
    const konyaSunDry = konyaDry.recommendedCrops.find((c) => c.cropName === 'Ayçiçeği')!;
    expect(konyaSunDry.breakdown.some((b) => b.key === 'drylandRainfall')).toBe(true);
    expect(konyaSunDry.finalScore).toBeLessThan(75);
  });

  it('Mercimek tuzluluğa Nohut tan daha hassas puanlanır ve tahmini kaynak etiketi şeffaf gösterilir', () => {
    const slightlySaline = makeAnalysis({
      ph: 7.1,
      salinityEc: 3.0,
      limePercent: 10,
      texture: 'Tınlı',
    });
    const report = evaluateCropSuitabilityForField(slightlySaline, [], {
      irrigationMode: 'dry',
    });
    const lentil = report.recommendedCrops.find((c) => c.cropName === 'Mercimek')!;
    const chickpea = report.recommendedCrops.find((c) => c.cropName === 'Nohut')!;
    const lentilSal = lentil.breakdown.find((b) => b.key === 'salinityEc')!;

    expect(lentil.soilScore).toBeLessThan(chickpea.soilScore);
    expect(lentilSal.source).toContain('Literatür Tahmini');
  });

  it('Faz 3: arazi derinlik, drenaj, eğim ve organik madde parametrelerini ürün uygunluğuna yansıtır ve 7 bahçe ürününü ayrı listeler', () => {
    // Dik eğimli ve zayıf drenajlı arazi: Çeltik eğimden elenir, Ceviz/Patates drenajdan elenir
    const steepPoorDrainage = makeAnalysis({
      ph: 6.8,
      salinityEc: 0.7,
      limePercent: 6,
      texture: 'Killi-Tınlı',
      organicMatterPercent: 0.7,
      soilDepthClass: 'shallow',
      drainageClass: 'poor',
      slopeClass: 'steep',
    });

    const report = evaluateCropSuitabilityForField(steepPoorDrainage, [], {
      irrigationMode: 'irrigated',
      provinceName: 'Bursa',
    });
    expect(report.perennialCrops).toHaveLength(7);

    const rice = report.recommendedCrops.find((c) => c.cropName === 'Çeltik')!;
    const potato = report.recommendedCrops.find((c) => c.cropName === 'Patates')!;
    const walnut = report.perennialCrops.find((c) => c.cropName === 'Ceviz')!;

    expect(rice.breakdown.some((b) => b.key === 'slope' && b.score <= 20)).toBe(true);
    expect(rice.suitabilityClass).toBe('N');
    expect(potato.breakdown.some((b) => b.key === 'organicMatter')).toBe(true);
    expect(potato.suitabilityClass).toBe('N');
    expect(walnut.suitabilityClass).toBe('N');

    // Bölgesel çok yıllık bahçe doğruluğu: Ordu Fındık (asit), Gaziantep Antep Fıstığı (kireçli), Malatya Kayısı
    const orduAcidSoil = makeAnalysis({ ph: 6.0, salinityEc: 0.5, limePercent: 2, texture: 'Tınlı' });
    const orduReport = evaluateCropSuitabilityForField(orduAcidSoil, [], {
      irrigationMode: 'dry',
      provinceName: 'Ordu',
    });
    expect(orduReport.perennialCrops.find((c) => c.cropName === 'Fındık')?.suitabilityClass).toBe('S1');

    const antepLimeSoil = makeAnalysis({ ph: 7.8, salinityEc: 1.2, limePercent: 28, texture: 'Tınlı' });
    const antepReport = evaluateCropSuitabilityForField(antepLimeSoil, [], {
      irrigationMode: 'dry',
      provinceName: 'Gaziantep',
    });
    expect(antepReport.perennialCrops.find((c) => c.cropName === 'Antep Fıstığı')?.suitabilityClass).toBe('S1');
    expect(antepReport.perennialCrops.find((c) => c.cropName === 'Fındık')?.suitabilityClass).toBe('N');

    const malatyaSoil = makeAnalysis({ ph: 7.4, salinityEc: 0.7, limePercent: 12, texture: 'Tınlı' });
    const malatyaReport = evaluateCropSuitabilityForField(malatyaSoil, [], {
      irrigationMode: 'irrigated',
      provinceName: 'Malatya',
    });
    expect(malatyaReport.perennialCrops.find((c) => c.cropName === 'Kayısı')?.suitabilityClass).toBe('S1');
  });

  it('Faz 3 (P2-5): NaN veya fiziksel sınır dışı toprak değerleri asla NaN skoru üretmez', () => {
    const corruptSoil = makeAnalysis({
      ph: Number.NaN,
      salinityEc: Number.POSITIVE_INFINITY,
      limePercent: -5,
      organicMatterPercent: Number.NaN,
      texture: 'Tınlı',
    });

    const insufficient = evaluateCropSuitabilityForField(corruptSoil, [], {
      irrigationMode: 'dry',
    });
    expect(insufficient.insufficientData).toBe(true);

    // 2 geçerli + 2 NaN/sınır dışı parametre ile çalıştırıldığında hiçbir üründe NaN olmamalı
    const partialCorrupt = makeAnalysis({
      ph: 7.2,
      salinityEc: Number.NaN,
      limePercent: 12,
      organicMatterPercent: Number.NaN,
      texture: 'Tınlı',
    });
    const report = evaluateCropSuitabilityForField(partialCorrupt, [], {
      irrigationMode: 'irrigated',
    });
    expect(report.insufficientData).toBe(false);
    const allCrops = [
      ...report.recommendedCrops,
      ...report.irrigationRequiredCrops,
      ...report.perennialCrops,
    ];
    expect(allCrops.length).toBeGreaterThan(0);
    for (const crop of allCrops) {
      expect(Number.isFinite(crop.soilScore)).toBe(true);
      expect(Number.isFinite(crop.landScore)).toBe(true);
      expect(Number.isFinite(crop.finalScore)).toBe(true);
    }
  });
});
