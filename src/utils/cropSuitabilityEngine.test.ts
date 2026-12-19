import { describe, it, expect } from 'vitest';
import type { CropSeason, SoilAnalysis } from '../types';
import {
  COMMERCIAL_FERTILIZER_CATALOG,
  TURKISH_PROVINCES,
  detectTurkishRegionFromProvince,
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
    // Arpa eşik 8.0, Pamuk 7.7, Şeker Pancarı 7.0 -> 6.5 dS/m'de tam puan (100)
    expect(byName.get('Arpa')?.finalScore).toBe(100);
    expect(byName.get('Pamuk')?.finalScore).toBe(100);
    expect(byName.get('Şeker Pancarı')?.finalScore).toBe(100);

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

    // Arpa kireç ve alkaliliğe yüksek toleransıyla ilk sıralarda olmalı
    expect(report.recommendedCrops[0].cropName).toBe('Arpa');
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
});
