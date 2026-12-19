import type { CropSeason, LandUseType, SoilAnalysis } from '../types';
import {
  AGRONOMIC_REFERENCES,
  CROP_AGRONOMIC_PROFILES,
  findTurkishProvince,
  getTurkishRegionLabel,
  type AgronomicReference,
  type CropAgronomicProfile,
  type DrylandRainfallBand,
  type IrrigationMode,
  type TurkishClimateRegion,
} from '../constants/agronomicStandards';
import { evaluateCropRotation, type RotationAdvice } from './rotationAdvisor';

export type SuitabilityClassCode = 'S1' | 'S2' | 'S3' | 'N';

export interface ParameterBreakdownItem {
  key: 'ph' | 'salinityEc' | 'limePercent' | 'texture' | 'climateRegion';
  label: string;
  measuredText: string;
  score: number;
  ratingClass: SuitabilityClassCode;
  note: string;
  source: string;
}

export interface CropSuitabilityResult {
  cropId: string;
  cropName: string;
  emoji: string;
  category: CropAgronomicProfile['category'];
  waterRegime: CropAgronomicProfile['waterRegime'];
  /** Yalnızca toprak analizine dayalı Sys et al. (1993) Karekök İndeksi (0–100) */
  soilScore: number;
  /** Münavebe çarpanı uygulandıktan sonraki nihai uygunluk skoru (0–100) */
  finalScore: number;
  suitabilityClass: SuitabilityClassCode;
  suitabilityLabel: string;
  /** Parametre bazlı şeffaf puan kırılımı */
  breakdown: ParameterBreakdownItem[];
  /** Skoru düşüren kısıtlayıcı faktörlerin anlaşılır açıklamaları */
  limitingFactors: string[];
  /** Tarlanın geçmiş sezonlarına göre münavebe (ekim nöbeti) değerlendirmesi */
  rotationAdvice: RotationAdvice | null;
  rotationMultiplier: number;
  /** Kuru tarım modunda sulama gerektiren ürün mü? */
  requiresIrrigationNotice: boolean;
  agronomyNote: string;
}

export interface FieldSuitabilityReport {
  irrigationMode: IrrigationMode;
  provinceName?: string;
  drylandRainfallBand?: DrylandRainfallBand;
  microclimateNote?: string;
  climateRegion: TurkishClimateRegion | null;
  climateRegionLabel?: string;
  insufficientData: boolean;
  insufficientDataReason?: string;
  nonCropLandUseNotice?: string;
  measuredParamsCount: number;
  totalCoreParamsCount: number;
  missingParams: string[];
  hasRotationHistory: boolean;
  lastSeasonSummary?: string;
  /** Seçili tarım şekline (Kuru/Sulu) uygun ürünler — nihai skora göre azalan sırada */
  recommendedCrops: CropSuitabilityResult[];
  /** Kuru tarım seçiliyken yalnızca sulu şartlarda yetiştirilebilen ürünler */
  irrigationRequiredCrops: CropSuitabilityResult[];
  references: AgronomicReference[];
}

const MIN_REQUIRED_CORE_PARAMS = 2;

function clamp(val: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, val));
}

function lerp(start: number, end: number, t: number): number {
  return start + (end - start) * clamp(t, 0, 1);
}

function scoreToClass(score: number): { code: SuitabilityClassCode; label: string } {
  if (score >= 75) return { code: 'S1', label: 'Çok Uygun' };
  if (score >= 55) return { code: 'S2', label: 'Uygun' };
  if (score >= 35) return { code: 'S3', label: 'Marjinal / Kısıtlı' };
  return { code: 'N', label: 'Uygun Değil' };
}

function scorePh(ph: number, profile: CropAgronomicProfile): ParameterBreakdownItem {
  const { optMin, optMax, accMin, accMax, margMin, margMax } = profile.ph;
  let score: number;
  let note: string;

  if (ph >= optMin && ph <= optMax) {
    score = 100;
    note = `Optimum pH aralığında (${optMin}–${optMax}).`;
  } else if (ph >= accMin && ph < optMin) {
    const t = (ph - accMin) / Math.max(0.01, optMin - accMin);
    score = Math.round(lerp(80, 94, t));
    note = `Hafif asit tarafta kabul edilebilir (${accMin}–${optMin}).`;
  } else if (ph > optMax && ph <= accMax) {
    const t = (accMax - ph) / Math.max(0.01, accMax - optMax);
    score = Math.round(lerp(80, 94, t));
    note = `Hafif alkali tarafta kabul edilebilir (${optMax}–${accMax}).`;
  } else if (ph >= margMin && ph < accMin) {
    const t = (ph - margMin) / Math.max(0.01, accMin - margMin);
    score = Math.round(lerp(55, 74, t));
    note = `Asitlik kısıtı: pH ${ph}, ${profile.name} için marjinal sınırda.`;
  } else if (ph > accMax && ph <= margMax) {
    const t = (margMax - ph) / Math.max(0.01, margMax - accMax);
    score = Math.round(lerp(55, 74, t));
    note = `Alkalilik kısıtı: pH ${ph}, ${profile.name} için marjinal sınırda.`;
  } else {
    const dist = ph < margMin ? margMin - ph : ph - margMax;
    score = dist > 0.5 ? 20 : 28;
    note =
      ph < margMin
        ? `Kuvvetli asitlik (pH ${ph} < ${margMin}): ciddi gelişim kısıtı.`
        : `Kuvvetli alkalilik (pH ${ph} > ${margMax}): ciddi besin alım kısıtı.`;
  }

  return {
    key: 'ph',
    label: 'pH',
    measuredText: ph.toLocaleString('tr-TR'),
    score,
    ratingClass: scoreToClass(score).code,
    note,
    source: 'Sys et al. (1993)',
  };
}

/**
 * FAO Irrigation & Drainage Paper No. 29 — Maas & Hoffman (1977) doğrusal eşik-eğim verim modeli.
 */
function scoreSalinity(
  ec: number,
  profile: CropAgronomicProfile,
): ParameterBreakdownItem {
  const { thresholdEc, slopePercentPerDsM } = profile.salinity;
  if (ec <= thresholdEc) {
    return {
      key: 'salinityEc',
      label: 'Tuzluluk (EC)',
      measuredText: `${ec.toLocaleString('tr-TR')} mS/cm`,
      score: 100,
      ratingClass: 'S1',
      note: `Tuzluluk eşiğinin (${thresholdEc} dS/m) altında; verim kaybı beklenmez.`,
      source: 'FAO-29 / Maas & Hoffman (1977)',
    };
  }

  const relativeYield = Math.round(
    clamp(100 - slopePercentPerDsM * (ec - thresholdEc), 15, 100),
  );
  const loss = 100 - relativeYield;
  const ratingClass: SuitabilityClassCode =
    relativeYield >= 85
      ? 'S1'
      : relativeYield >= 70
        ? 'S2'
        : relativeYield >= 50
          ? 'S3'
          : 'N';

  return {
    key: 'salinityEc',
    label: 'Tuzluluk (EC)',
    measuredText: `${ec.toLocaleString('tr-TR')} mS/cm`,
    score: relativeYield,
    ratingClass,
    note: `Eşik (${thresholdEc} dS/m) aşıldı; FAO-29 modeline göre tahmini %${loss} verim kaybı riski.`,
    source: 'FAO-29 / Maas & Hoffman (1977)',
  };
}

function scoreLime(
  limePercent: number,
  profile: CropAgronomicProfile,
): ParameterBreakdownItem {
  const { optMax, accMax, margMax } = profile.lime;
  let score: number;
  let note: string;

  if (limePercent <= optMax) {
    score = 100;
    note = `Kireç kapsamı %${optMax} ideal tolerans sınırı içinde.`;
  } else if (limePercent <= accMax) {
    const t = (accMax - limePercent) / Math.max(0.1, accMax - optMax);
    score = Math.round(lerp(80, 94, t));
    note = `Orta-yüksek kireç (%${limePercent}); mikro element (Fe/Zn) izlenmelidir.`;
  } else if (limePercent <= margMax) {
    const t = (margMax - limePercent) / Math.max(0.1, margMax - accMax);
    score = Math.round(lerp(55, 74, t));
    note = `Yüksek kireç (%${limePercent}): fosfor ve demir kilitlenme riski artar.`;
  } else {
    score = 30;
    note = `Çok yüksek kireç (%${limePercent} > %${margMax}): kloroz ve verim düşüşü riski yüksek.`;
  }

  return {
    key: 'limePercent',
    label: 'Kireç (CaCO₃)',
    measuredText: `%${limePercent.toLocaleString('tr-TR')}`,
    score,
    ratingClass: scoreToClass(score).code,
    note,
    source: 'Sys et al. (1993)',
  };
}

function scoreTexture(
  texture: string,
  profile: CropAgronomicProfile,
): ParameterBreakdownItem | null {
  const rawScore = profile.textureScores[texture];
  if (rawScore === undefined) return null;

  let note: string;
  if (rawScore >= 90) {
    note = `${texture} bünye ${profile.name} kök gelişimi için idealdir.`;
  } else if (rawScore >= 75) {
    note = `${texture} bünye ${profile.name} için uygundur.`;
  } else if (rawScore >= 55) {
    note = `${texture} bünye su tutma veya drenaj yönünden orta düzeyde kısıt oluşturabilir.`;
  } else {
    note = `${texture} bünye ${profile.name} için fiziksel kısıt oluşturur.`;
  }

  return {
    key: 'texture',
    label: 'Toprak Bünyesi',
    measuredText: texture,
    score: rawScore,
    ratingClass: scoreToClass(rawScore).code,
    note,
    source: 'Sys et al. (1993)',
  };
}

function scoreClimateRegion(
  region: TurkishClimateRegion,
  profile: CropAgronomicProfile,
): ParameterBreakdownItem {
  const score = profile.regionScores[region];
  const regionLabel = getTurkishRegionLabel(region);
  let note: string;

  if (score >= 90) {
    note = `${regionLabel} iklimi ve tarım havzası ${profile.name} için ana/ideal üretim kuşağındadır.`;
  } else if (score >= 75) {
    note = `${regionLabel} iklimi uygun çeşit seçimiyle ${profile.name} yetiştiriciliğine uygundur.`;
  } else if (score >= 50) {
    note = `${regionLabel} bölgesinde sıcaklık toplamı (GDD), nem veya don riski nedeniyle yalnızca uygun mikroklimalarda marjinaldir.`;
  } else {
    note = `${regionLabel} iklimi ${profile.name} için sıcaklık toplamı (GDD) veya don sınırları nedeniyle uygun değildir.`;
  }

  return {
    key: 'climateRegion',
    label: 'Bölge / İklim',
    measuredText: regionLabel,
    score,
    ratingClass: scoreToClass(score).code,
    note,
    source: 'T.C. Tarım ve Orman Bakanlığı Tarım Havzaları & FAO EcoCrop',
  };
}

/**
 * Sys, Van Ranst & Debaveye (1993) Karekök (Square Root) Parametrik Uygunluk İndeksi:
 * I = R_min * sqrt(prod_{i != min}(R_i / 100))
 */
export function computeSysSquareRootIndex(scores: number[]): number {
  if (scores.length === 0) return 0;
  if (scores.length === 1) return Math.round(clamp(scores[0], 10, 100));

  let minIdx = 0;
  for (let i = 1; i < scores.length; i += 1) {
    if (scores[i] < scores[minIdx]) minIdx = i;
  }

  const rMin = scores[minIdx];
  let product = 1;
  for (let i = 0; i < scores.length; i += 1) {
    if (i === minIdx) continue;
    product *= clamp(scores[i], 10, 100) / 100;
  }

  return Math.round(clamp(rMin * Math.sqrt(product), 10, 100));
}

export interface CropSuitabilityOptions {
  irrigationMode: IrrigationMode;
  landUseType?: LandUseType;
  provinceName?: string | null;
  climateRegion?: TurkishClimateRegion | null;
}

/**
 * Toprak analizi, il/bölge iklim kuşağı ve geçmiş sezon (münavebe) kayıtlarına dayanarak
 * yıllık tarla bitkilerinin bilimsel uygunluk skorlarını (%0–100) hesaplar.
 */
export function evaluateCropSuitabilityForField(
  analysis: SoilAnalysis,
  previousSeasons: CropSeason[],
  options: CropSuitabilityOptions,
): FieldSuitabilityReport {
  const { irrigationMode, landUseType, provinceName } = options;
  const provinceMeta = findTurkishProvince(provinceName);
  const climateRegion =
    options.climateRegion !== undefined
      ? options.climateRegion
      : (provinceMeta?.region ?? null);
  const climateRegionLabel = climateRegion
    ? getTurkishRegionLabel(climateRegion)
    : undefined;

  const missingParams: string[] = [];
  if (analysis.ph === undefined) missingParams.push('pH');
  if (analysis.salinityEc === undefined) missingParams.push('Tuzluluk (EC)');
  if (analysis.limePercent === undefined) missingParams.push('Kireç (% CaCO₃)');
  const validTexture =
    analysis.texture &&
    CROP_AGRONOMIC_PROFILES[0].textureScores[analysis.texture.trim()] !== undefined
      ? analysis.texture.trim()
      : undefined;
  if (!validTexture) missingParams.push('Toprak Bünyesi');

  const measuredParamsCount = 4 - missingParams.length;

  const nonCropLandUseNotice =
    landUseType === 'meadow'
      ? 'Bu parsel "Çayır" olarak kayıtlıdır. Aşağıdaki uygunluk skorları yalnızca bilgilendirme amaçlıdır.'
      : landUseType === 'pasture'
        ? 'Bu parsel "Mera" olarak kayıtlıdır. Mera alanlarının sürülüp yıllık ekime açılması mevzuat ve toprak koruma açısından uygun değildir.'
        : undefined;

  const sortedSeasons = [...previousSeasons]
    .filter((s) => Boolean(s.cropName?.trim()))
    .sort((a, b) => b.plantingDate.localeCompare(a.plantingDate));
  const hasRotationHistory = sortedSeasons.length > 0;
  const lastSeasonSummary = sortedSeasons[0]
    ? `${sortedSeasons[0].cropName} (${sortedSeasons[0].seasonLabel})`
    : undefined;

  if (measuredParamsCount < MIN_REQUIRED_CORE_PARAMS) {
    return {
      irrigationMode,
      provinceName: provinceMeta?.name,
      drylandRainfallBand: provinceMeta?.drylandRainfallBand,
      microclimateNote: provinceMeta?.microclimateNote,
      climateRegion,
      climateRegionLabel,
      insufficientData: true,
      insufficientDataReason: `Güvenilir ürün uygunluk analizi için en az ${MIN_REQUIRED_CORE_PARAMS} temel toprak parametresi (pH, Tuzluluk, Kireç veya Bünye) gereklidir. Eksik veriler için tahmin yapılmamıştır.`,
      nonCropLandUseNotice,
      measuredParamsCount,
      totalCoreParamsCount: 4,
      missingParams,
      hasRotationHistory,
      lastSeasonSummary,
      recommendedCrops: [],
      irrigationRequiredCrops: [],
      references: AGRONOMIC_REFERENCES,
    };
  }

  const allResults: CropSuitabilityResult[] = CROP_AGRONOMIC_PROFILES.map((profile) => {
    const breakdown: ParameterBreakdownItem[] = [];
    if (analysis.ph !== undefined) {
      breakdown.push(scorePh(analysis.ph, profile));
    }
    if (analysis.salinityEc !== undefined) {
      breakdown.push(scoreSalinity(analysis.salinityEc, profile));
    }
    if (analysis.limePercent !== undefined) {
      breakdown.push(scoreLime(analysis.limePercent, profile));
    }
    if (validTexture) {
      const texItem = scoreTexture(validTexture, profile);
      if (texItem) breakdown.push(texItem);
    }
    if (climateRegion) {
      breakdown.push(scoreClimateRegion(climateRegion, profile));
    }

    const soilScore = computeSysSquareRootIndex(breakdown.map((b) => b.score));
    const rotationAdvice = hasRotationHistory
      ? evaluateCropRotation(profile.name, sortedSeasons)
      : null;

    let rotationMultiplier = 1.0;
    let finalScore = soilScore;

    if (rotationAdvice) {
      if (rotationAdvice.level === 'warning') {
        rotationMultiplier = 0.85;
        finalScore = Math.round(soilScore * rotationMultiplier);
      } else if (rotationAdvice.level === 'danger') {
        rotationMultiplier = 0.55;
        finalScore = Math.min(55, Math.round(soilScore * rotationMultiplier));
      }
    }

    const limitingFactors: string[] = [];
    for (const item of breakdown) {
      if (item.score < 80) {
        limitingFactors.push(`${item.label}: ${item.note}`);
      }
    }
    if (rotationAdvice && rotationAdvice.level !== 'good') {
      limitingFactors.push(`Münavebe (${rotationAdvice.badgeLabel}): ${rotationAdvice.title}`);
    }

    const cls = scoreToClass(finalScore);
    const requiresIrrigationNotice =
      irrigationMode === 'dry' && profile.waterRegime === 'irrigated_required';

    return {
      cropId: profile.id,
      cropName: profile.name,
      emoji: profile.emoji,
      category: profile.category,
      waterRegime: profile.waterRegime,
      soilScore,
      finalScore,
      suitabilityClass: cls.code,
      suitabilityLabel: cls.label,
      breakdown,
      limitingFactors,
      rotationAdvice,
      rotationMultiplier,
      requiresIrrigationNotice,
      agronomyNote: profile.agronomyNote,
    };
  });

  const sortByScore = (a: CropSuitabilityResult, b: CropSuitabilityResult) => {
    if (b.finalScore !== a.finalScore) return b.finalScore - a.finalScore;
    if (b.soilScore !== a.soilScore) return b.soilScore - a.soilScore;
    return a.cropName.localeCompare(b.cropName, 'tr-TR');
  };

  const recommendedCrops = allResults
    .filter((r) => !r.requiresIrrigationNotice)
    .sort(sortByScore);
  const irrigationRequiredCrops = allResults
    .filter((r) => r.requiresIrrigationNotice)
    .sort(sortByScore);

  return {
    irrigationMode,
    provinceName: provinceMeta?.name,
    drylandRainfallBand: provinceMeta?.drylandRainfallBand,
    microclimateNote: provinceMeta?.microclimateNote,
    climateRegion,
    climateRegionLabel,
    insufficientData: false,
    nonCropLandUseNotice,
    measuredParamsCount,
    totalCoreParamsCount: 4,
    missingParams,
    hasRotationHistory,
    lastSeasonSummary,
    recommendedCrops,
    irrigationRequiredCrops,
    references: AGRONOMIC_REFERENCES,
  };
}
