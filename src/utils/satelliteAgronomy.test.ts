import { describe, it, expect } from 'vitest';
import type { CropSeason, Field } from '../types';
import type { SatelliteDateComparison } from '../services/ndviService';
import type { DailyClimatePoint } from './gddCalculator';
import {
  detectCropArchetype,
  evaluateSatelliteAgronomyContext,
  findSeasonForGddFetch,
} from './satelliteAgronomy';

function buildDailyClimateSeries(
  startIso: string,
  daysCount: number,
  tempMinC: number,
  tempMaxC: number,
): DailyClimatePoint[] {
  const [y, m, d] = startIso.split('-').map(Number);
  const base = new Date(Date.UTC(y, m - 1, d));
  const out: DailyClimatePoint[] = [];
  for (let i = 0; i < daysCount; i += 1) {
    const dt = new Date(base.getTime() + i * 24 * 60 * 60 * 1000);
    const iso = dt.toISOString().slice(0, 10);
    out.push({ date: iso, precipitationMm: 0, tempMinC, tempMaxC });
  }
  return out;
}

const wheatField: Pick<Field, 'id' | 'currentCrop' | 'landUseType'> = {
  id: 'field-1',
  currentCrop: 'Buğday',
  landUseType: 'cropland',
};

const activeWinterWheatSeason: CropSeason = {
  id: 'season-wheat-25-26',
  fieldId: 'field-1',
  seasonLabel: '2025-2026 Sezonu',
  cropName: 'Buğday',
  plantingDate: '2025-11-10',
  status: 'active',
  createdAt: '2025-11-10T08:00:00Z',
  updatedAt: '2025-11-10T08:00:00Z',
};

const mockDropComparison: SatelliteDateComparison = {
  indexId: 'ndvi',
  before: {
    itemId: 'S1',
    date: '2026-06-15',
    cloudCoverPercent: 2,
    mean: 0.55,
    min: 0.3,
    max: 0.72,
    std: 0.06,
    median: 0.55,
    pixelCount: 300,
  },
  after: {
    itemId: 'S2',
    date: '2026-06-28',
    cloudCoverPercent: 1,
    mean: 0.34,
    min: 0.15,
    max: 0.5,
    std: 0.05,
    median: 0.34,
    pixelCount: 300,
  },
  meanDelta: -0.21,
  meanChangePercent: -38.2,
  minDelta: -0.15,
  maxDelta: -0.22,
  stdDelta: -0.01,
  daysBetween: 13,
  trend: 'declined',
  isDropAlert: true,
  cloudCaveat: false,
  summary: 'Ani düşüş',
};

describe('satelliteAgronomy — Fenoloji ve Seyrek Örtü NDMI Motoru', () => {
  it('Aralık ayında yeni çıkmış kışlık buğdayda NDVI = 0,30 değerini dönemine göre normal çıkış olarak değerlendirir', () => {
    const evalRes = evaluateSatelliteAgronomyContext({
      field: wheatField,
      seasons: [activeWinterWheatSeason],
      indexId: 'ndvi',
      stat: { date: '2025-12-12', mean: 0.3 }, // 32. gün -> Erken Çıkış (0.18 - 0.42)
    });

    expect(evalRes.hasAgronomyContext).toBe(true);
    expect(evalRes.daysSincePlanting).toBe(32);
    expect(evalRes.stageLabel).toMatch(/Erken Çıkış/i);
    expect(evalRes.status).toBe('on_track');
    expect(evalRes.contextualLabel).toMatch(/Normal/i);
    expect(evalRes.expectedRange).toEqual([0.18, 0.42]);
  });

  it('Mayıs ayında başaklanma dönemindeki kışlık buğdayda aynı NDVI = 0,30 değerini kritik düşük gelişim olarak işaretler', () => {
    const evalRes = evaluateSatelliteAgronomyContext({
      field: wheatField,
      seasons: [activeWinterWheatSeason],
      indexId: 'ndvi',
      stat: { date: '2026-05-15', mean: 0.3 }, // 186. gün -> Başaklanma (0.60 - 0.86)
    });

    expect(evalRes.hasAgronomyContext).toBe(true);
    expect(evalRes.daysSincePlanting).toBe(186);
    expect(evalRes.stageLabel).toMatch(/Başaklanma/i);
    expect(evalRes.status).toBe('critical_low');
    expect(evalRes.contextualLabel).toMatch(/Kritik Düşük/i);
    expect(evalRes.expectedRange).toEqual([0.6, 0.86]);
  });

  it('Haziran sonu doğal sararma/olgunlaşma evresinde beklenen bant içindeki NDVI düşüşünde yalancı alarmı bastırır', () => {
    const evalRes = evaluateSatelliteAgronomyContext({
      field: wheatField,
      seasons: [activeWinterWheatSeason],
      indexId: 'ndvi',
      stat: { date: '2026-06-20', mean: 0.34 }, // 222. gün -> Süt/Hamur Olum & Sararma (0.24 - 0.62)
      comparison: mockDropComparison,
    });

    expect(evalRes.isNaturalSenescenceStage).toBe(true);
    expect(evalRes.status).toBe('on_track');
    expect(evalRes.suppressDropAlertReason).toMatch(/doğal olgunlaşma/i);
  });

  it('hasat sonrası anız tarlada NDVI = 0,15 değerini normal sayar ve hasat kaynaklı ani düşüş alarmını bastırır', () => {
    const harvestedSeason: CropSeason = {
      ...activeWinterWheatSeason,
      status: 'harvested',
      harvestDate: '2026-06-25',
    };

    const evalRes = evaluateSatelliteAgronomyContext({
      field: wheatField,
      seasons: [harvestedSeason],
      indexId: 'ndvi',
      stat: { date: '2026-07-05', mean: 0.15 },
      comparison: mockDropComparison,
    });

    expect(evalRes.status).toBe('fallow_or_harvested');
    expect(evalRes.isBareOrFallow).toBe(true);
    expect(evalRes.contextualLabel).toMatch(/Hasat Sonrası/i);
    expect(evalRes.suppressDropAlertReason).toMatch(/hasat/i);

    // 150 günden eski geçmiş yıl hasadı yeni yıla sızmamalı
    const nextYearStale = evaluateSatelliteAgronomyContext({
      field: wheatField,
      seasons: [harvestedSeason],
      indexId: 'ndvi',
      stat: { date: '2027-04-15', mean: 0.55 },
    });
    expect(nextYearStale.hasAgronomyContext).toBe(false);
    expect(nextYearStale.missingSeasonHint).toMatch(/ekim sezonu ekleyin/i);
  });

  it('nadas ve ekim öncesi geçişleri doğru sınıflandırır', () => {
    const fallowNormal = evaluateSatelliteAgronomyContext({
      field: { id: 'f-nadas', currentCrop: 'Nadas', landUseType: 'cropland' },
      seasons: [],
      indexId: 'ndvi',
      stat: { date: '2026-04-15', mean: 0.14 },
    });
    expect(fallowNormal.status).toBe('fallow_or_harvested');
    expect(fallowNormal.contextualLabel).toMatch(/Nadas — Normal/i);

    const fallowWeeds = evaluateSatelliteAgronomyContext({
      field: { id: 'f-nadas', currentCrop: 'Nadas', landUseType: 'cropland' },
      seasons: [],
      indexId: 'ndvi',
      stat: { date: '2026-04-15', mean: 0.39 },
    });
    expect(fallowWeeds.contextualLabel).toMatch(/Yabancı Ot/i);

    // Ekim tarihinden 20 gün önceki geçiş -> Ekim Öncesi / Toprak Hazırlığı
    const prePlant = evaluateSatelliteAgronomyContext({
      field: wheatField,
      seasons: [activeWinterWheatSeason],
      indexId: 'ndvi',
      stat: { date: '2025-10-21', mean: 0.16 },
    });
    expect(prePlant.status).toBe('fallow_or_harvested');
    expect(prePlant.stageLabel).toMatch(/Ekim Öncesi/i);
  });

  it('NDMI seçiliyken bitki örtüsü seyrekse (pairedNdviMean < 0,30) toprak yüzey nemi yanılgısı uyarısı üretir; örtü kapanınca uyarıyı kaldırır', () => {
    const sparseNdmi = evaluateSatelliteAgronomyContext({
      field: wheatField,
      seasons: [activeWinterWheatSeason],
      indexId: 'ndmi',
      stat: { date: '2025-12-12', mean: 0.14, pairedNdviMean: 0.23 },
    });
    expect(sparseNdmi.ndmiSoilMoistureCaveat).toMatch(/Bitki örtüsü seyrek/i);
    expect(sparseNdmi.ndmiSoilMoistureCaveat).toMatch(/toprak yüzey nemini/i);
    expect(sparseNdmi.contextualLabel).toMatch(/Toprak Nemi Etkisi/i);

    // Sezon kaydı olmasa bile pairedNdviMean < 0.30 uyarısı çalışmalı
    const noSeasonSparseNdmi = evaluateSatelliteAgronomyContext({
      field: { id: 'f-empty', currentCrop: 'Buğday', landUseType: 'cropland' },
      seasons: [],
      indexId: 'ndmi',
      stat: { date: '2026-01-10', mean: 0.08, pairedNdviMean: 0.19 },
    });
    expect(noSeasonSparseNdmi.ndmiSoilMoistureCaveat).toMatch(/0,19/);
    expect(noSeasonSparseNdmi.missingSeasonHint).toBeDefined();

    // Bitki örtüsü kapandığında (NDVI = 0,68) uyarı çıkmamalı, gerçek su stresi değerlendirilmeli
    const closedCanopyDryNdmi = evaluateSatelliteAgronomyContext({
      field: wheatField,
      seasons: [activeWinterWheatSeason],
      indexId: 'ndmi',
      stat: { date: '2026-04-15', mean: 0.02, pairedNdviMean: 0.68 }, // 156. gün -> Sapa Kalkma NDMI [0.14, 0.42]
    });
    expect(closedCanopyDryNdmi.ndmiSoilMoistureCaveat).toBeUndefined();
    expect(closedCanopyDryNdmi.status).toBe('below_expected');
  });

  it('yazlık mısırda NDRE, yaprak döken ceviz bahçesinde kış/yaz farkı ve çayır arazi kullanımını doğru yorumlar', () => {
    const cornSeason: CropSeason = {
      id: 's-corn',
      fieldId: 'f-corn',
      seasonLabel: '2026 Sezonu',
      cropName: 'Mısır',
      plantingDate: '2026-04-20',
      status: 'active',
      createdAt: '2026-04-20T08:00:00Z',
      updatedAt: '2026-04-20T08:00:00Z',
    };
    const cornPeakLowNdre = evaluateSatelliteAgronomyContext({
      field: { id: 'f-corn', currentCrop: 'Mısır', landUseType: 'cropland' },
      seasons: [cornSeason],
      indexId: 'ndre',
      stat: { date: '2026-07-15', mean: 0.21 }, // 86. gün -> Tepe Gelişim NDRE [0.35, 0.60]
    });
    expect(cornPeakLowNdre.status).toBe('critical_low');
    expect(cornPeakLowNdre.stageLabel).toMatch(/Çiçeklenme & Tepe Gelişim/i);

    // Ceviz bahçesinde Ocak ayında yapraksız dönem -> 0.24 normal
    const walnutWinter = evaluateSatelliteAgronomyContext({
      field: { id: 'f-walnut', currentCrop: 'Ceviz', landUseType: 'cropland' },
      seasons: [],
      indexId: 'ndvi',
      stat: { date: '2026-01-20', mean: 0.24 },
    });
    expect(walnutWinter.status).toBe('on_track');
    expect(walnutWinter.stageLabel).toMatch(/Yaprak Dökümü/i);

    // Çayır arazi kullanımı (Mayıs bahar dönemi)
    const meadowSpring = evaluateSatelliteAgronomyContext({
      field: { id: 'f-meadow', landUseType: 'meadow' },
      seasons: [],
      indexId: 'ndvi',
      stat: { date: '2026-05-10', mean: 0.64 },
    });
    expect(meadowSpring.cropLabel).toBe('Çayır');
    expect(meadowSpring.status).toBe('on_track');

    // Ürün arketipi eşleştirmesi
    expect(detectCropArchetype('Makarnalık Buğday')).toBe('winter_cereal');
    expect(detectCropArchetype('Şeker Pancarı')).toBe('long_summer_row');
    expect(detectCropArchetype('Yonca')).toBe('perennial_forage');
    expect(detectCropArchetype('Zeytin')).toBe('evergreen_orchard');
  });

  it('gerçek günlük sıcaklık verisiyle (GDD) soğuk kış ve ılık kış arasındaki fenoloji farkını aynı takvim gününde ayırt eder', () => {
    // 10 Kasım ekiminden 70 gün sonra (19 Ocak) -> 71 günlük seri
    const coldWinter = buildDailyClimateSeries('2025-11-10', 71, 0, 6); // 3 GDD/gün -> ~213 GDD (Kardeşlenme)
    const warmWinter = buildDailyClimateSeries('2025-11-10', 71, 6, 16); // 11 GDD/gün -> ~781 GDD (Sapa Kalkma & Gebe)

    const coldEval = evaluateSatelliteAgronomyContext({
      field: wheatField,
      seasons: [activeWinterWheatSeason],
      indexId: 'ndvi',
      stat: { date: '2026-01-19', mean: 0.34 },
      dailyClimatePoints: coldWinter,
    });

    expect(coldEval.phenologySource).toBe('gdd');
    expect(coldEval.cumulativeGdd).toBeCloseTo(213, 0);
    expect(coldEval.stageLabel).toMatch(/Kardeşlenme/i);
    expect(coldEval.stageLabel).toMatch(/213 GDD/i);
    expect(coldEval.status).toBe('on_track'); // Kardeşlenme bandı [0.22, 0.58] içinde normal
    expect(coldEval.scientificReference).toMatch(/Zadoks/i);

    const warmEval = evaluateSatelliteAgronomyContext({
      field: wheatField,
      seasons: [activeWinterWheatSeason],
      indexId: 'ndvi',
      stat: { date: '2026-01-19', mean: 0.34 }, // Aynı gün, aynı NDVI = 0.34!
      dailyClimatePoints: warmWinter,
    });

    expect(warmEval.phenologySource).toBe('gdd');
    expect(warmEval.cumulativeGdd).toBeCloseTo(781, 0);
    expect(warmEval.stageLabel).toMatch(/Sapa Kalkma/i);
    expect(warmEval.status).toBe('below_expected'); // Sapa kalkmada [0.46, 0.78] beklenir!

    // Eksik (<%60 kapsama) sıcaklık verisinde yanlış GDD yerine güvenli takvim yedeğine düşmeli
    const partialClimate = buildDailyClimateSeries('2025-11-10', 5, 2, 8);
    const fallbackEval = evaluateSatelliteAgronomyContext({
      field: wheatField,
      seasons: [activeWinterWheatSeason],
      indexId: 'ndvi',
      stat: { date: '2026-01-19', mean: 0.34 },
      dailyClimatePoints: partialClimate,
    });
    expect(fallbackEval.phenologySource).toBe('calendar_fallback');
    expect(fallbackEval.cumulativeGdd).toBeUndefined();

    // findSeasonForGddFetch aktif sezonu doğru bulur
    expect(findSeasonForGddFetch('field-1', [activeWinterWheatSeason])?.id).toBe(
      activeWinterWheatSeason.id,
    );
  });
});
