import type {
  CropSeason,
  LandUseType,
  SoilAnalysis,
  SoilDepthClass,
  SoilDrainageClass,
  SoilSlopeClass,
} from '../types';
import {
  AGRONOMIC_REFERENCES,
  CROP_AGRONOMIC_PROFILES,
  DRYLAND_RAINFALL_BAND_LABELS,
  findTurkishProvince,
  getTurkishAgroZoneLabel,
  getTurkishRegionLabel,
  type AgronomicReference,
  type CropAgronomicProfile,
  type DrylandRainfallBand,
  type IrrigationMode,
  type TurkishAgroClimateZone,
  type TurkishClimateRegion,
} from '../constants/agronomicStandards';
import { evaluateCropRotation, type RotationAdvice } from './rotationAdvisor';
import {
  SOIL_DEPTH_CLASS_LABELS,
  SOIL_DRAINAGE_CLASS_LABELS,
  SOIL_SLOPE_CLASS_LABELS,
} from './soilEvaluator';
import {
  evaluateAnalysisMetadataWarnings,
  type AnalysisMetadataWarning,
} from './soilUnitConverters';

export type SuitabilityClassCode = 'S1' | 'S2' | 'S3' | 'N';

export interface ParameterBreakdownItem {
  key:
    | 'ph'
    | 'salinityEc'
    | 'limePercent'
    | 'texture'
    | 'organicMatter'
    | 'soilDepth'
    | 'drainage'
    | 'slope'
    | 'climateRegion'
    | 'drylandRainfall';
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
  isPerennial: boolean;
  /** Yalnızca toprak analizine dayalı salt Sys et al. (1993) Karekök İndeksi (0–100) */
  soilScore: number;
  /** İklim / alt zon (+ kuru tarım yağış kuşağı) skoru (0–100); il/bölge yoksa null */
  climateScore: number | null;
  /** Toprak + İklim birleşik Sys et al. (1993) Arazi İndeksi (münavebe öncesi, 0–100) */
  landScore: number;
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
  agroZone: TurkishAgroClimateZone | null;
  agroZoneLabel?: string;
  drylandRainfallBand?: DrylandRainfallBand;
  microclimateNote?: string;
  climateRegion: TurkishClimateRegion | null;
  climateRegionLabel?: string;
  insufficientData: boolean;
  insufficientDataReason?: string;
  nonCropLandUseNotice?: string;
  analysisQualityWarnings: AnalysisMetadataWarning[];
  measuredParamsCount: number;
  totalCoreParamsCount: number;
  missingParams: string[];
  hasRotationHistory: boolean;
  lastSeasonSummary?: string;
  /** Seçili tarım şekline (Kuru/Sulu) uygun tarla bitkileri — nihai skora göre azalan sırada */
  recommendedCrops: CropSuitabilityResult[];
  /** Kuru tarım seçiliyken yalnızca sulu şartlarda yetiştirilebilen tarla bitkileri */
  irrigationRequiredCrops: CropSuitabilityResult[];
  /** Bahçe & Çok Yıllık ürünler (Zeytin, Fındık, Ceviz, Antep Fıstığı, Bağ, Elma, Kayısı) */
  perennialCrops: CropSuitabilityResult[];
  references: AgronomicReference[];
}

const MIN_REQUIRED_CORE_PARAMS = 2;

function clamp(val: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, val));
}

function lerp(start: number, end: number, t: number): number {
  return start + (end - start) * clamp(t, 0, 1);
}

/**
 * Sys, Van Ranst & Debaveye (1993) orijinal Karekök İndeksi uygunluk sınıf eşikleri:
 * S1: 75–100 · S2: 50–74 · S3: 25–49 · N: < 25
 */
function scoreToClass(score: number): { code: SuitabilityClassCode; label: string } {
  if (score >= 75) return { code: 'S1', label: 'Çok Uygun' };
  if (score >= 50) return { code: 'S2', label: 'Uygun' };
  if (score >= 25) return { code: 'S3', label: 'Marjinal / Kısıtlı' };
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
    score = Math.round(lerp(75, 95, t));
    note = `Hafif asit tarafta kabul edilebilir (${accMin}–${optMin}).`;
  } else if (ph > optMax && ph <= accMax) {
    const t = (accMax - ph) / Math.max(0.01, accMax - optMax);
    score = Math.round(lerp(75, 95, t));
    note = `Hafif alkali tarafta kabul edilebilir (${optMax}–${accMax}).`;
  } else if (ph >= margMin && ph < accMin) {
    const t = (ph - margMin) / Math.max(0.01, accMin - margMin);
    score = Math.round(lerp(50, 74, t));
    note = `Asitlik kısıtı: pH ${ph}, ${profile.name} için marjinal sınırda.`;
  } else if (ph > accMax && ph <= margMax) {
    const t = (margMax - ph) / Math.max(0.01, margMax - accMax);
    score = Math.round(lerp(50, 74, t));
    note = `Alkalilik kısıtı: pH ${ph}, ${profile.name} için marjinal sınırda.`;
  } else {
    const dist = ph < margMin ? margMin - ph : ph - margMax;
    score = dist > 0.5 ? 16 : 22;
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
 * FAO Irrigation & Drainage Paper No. 29 — Maas & Hoffman (1977) & Maas & Grattan (1999)
 * doğrusal eşik-eğim verim modeli. Sınıf eşikleri Sys et al. (1993) ile uyumludur.
 */
function scoreSalinity(
  ec: number,
  profile: CropAgronomicProfile,
): ParameterBreakdownItem {
  const { thresholdEc, slopePercentPerDsM, source } = profile.salinity;
  const salinitySource = source ?? 'FAO-29 / Maas & Hoffman (1977)';
  if (ec <= thresholdEc) {
    return {
      key: 'salinityEc',
      label: 'Tuzluluk (EC)',
      measuredText: `${ec.toLocaleString('tr-TR')} mS/cm`,
      score: 100,
      ratingClass: 'S1',
      note: `Tuzluluk eşiğinin (${thresholdEc} dS/m) altında; verim kaybı beklenmez.`,
      source: salinitySource,
    };
  }

  const relativeYield = Math.round(
    clamp(100 - slopePercentPerDsM * (ec - thresholdEc), 15, 100),
  );
  const loss = 100 - relativeYield;

  return {
    key: 'salinityEc',
    label: 'Tuzluluk (EC)',
    measuredText: `${ec.toLocaleString('tr-TR')} mS/cm`,
    score: relativeYield,
    ratingClass: scoreToClass(relativeYield).code,
    note: `Eşik (${thresholdEc} dS/m) aşıldı; tuzluluk modeline göre tahmini %${loss} verim kaybı riski.`,
    source: salinitySource,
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
    score = Math.round(lerp(75, 95, t));
    note = `Orta-yüksek kireç (%${limePercent}); mikro element (Fe/Zn) izlenmelidir.`;
  } else if (limePercent <= margMax) {
    const t = (margMax - limePercent) / Math.max(0.1, margMax - accMax);
    score = Math.round(lerp(50, 74, t));
    note = `Yüksek kireç (%${limePercent}): fosfor ve demir kilitlenme riski artar.`;
  } else {
    score = 22;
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

const DEFAULT_DEPTH_SCORES: Record<SoilDepthClass, number> = {
  shallow: 75,
  medium: 95,
  deep: 100,
};
const DEFAULT_DRAINAGE_SCORES: Record<SoilDrainageClass, number> = {
  good: 100,
  moderate: 85,
  poor: 40,
};
const DEFAULT_SLOPE_SCORES: Record<SoilSlopeClass, number> = {
  flat: 100,
  gentle: 92,
  steep: 65,
};

function scoreOrganicMatter(
  omPercent: number,
  profile: CropAgronomicProfile,
): ParameterBreakdownItem {
  const highDemand = Boolean(profile.highOrganicMatterDemand);
  let score: number;
  let note: string;

  if (omPercent >= 2.0) {
    score = 100;
    note = `Organik madde (%${omPercent.toLocaleString('tr-TR')}) ${profile.name} verimliliği için yeterli/idealdir.`;
  } else if (omPercent >= 1.0) {
    score = highDemand ? 86 : 92;
    note = `Düşük organik madde (%${omPercent.toLocaleString('tr-TR')}): ${highDemand ? `${profile.name} organik maddeye duyarlı olduğundan çiftlik gübresi/kompost desteği verimi belirgin artırır.` : 'gübreleme ve anız yönetimiyle telafi edilebilir.'}`;
  } else {
    score = highDemand ? 72 : 80;
    note = `Çok düşük organik madde (%${omPercent.toLocaleString('tr-TR')}): su tutma kapasitesi ve besin tamponlaması zayıftır; organik ıslah önerilir.`;
  }

  return {
    key: 'organicMatter',
    label: 'Organik Madde (Verimlilik)',
    measuredText: `%${omPercent.toLocaleString('tr-TR')}`,
    score,
    ratingClass: scoreToClass(score).code,
    note,
    source: 'Sys et al. (1993) — f Grubu / TAGEM',
  };
}

function scoreSoilDepth(
  depth: SoilDepthClass,
  profile: CropAgronomicProfile,
): ParameterBreakdownItem {
  const score = profile.siteFactors?.depth?.[depth] ?? DEFAULT_DEPTH_SCORES[depth];
  const label = SOIL_DEPTH_CLASS_LABELS[depth];
  const note =
    score >= 90
      ? `${label} etkili kök derinliği ${profile.name} için idealdir.`
      : score >= 70
        ? `${label} derinlik ${profile.name} için orta düzeyde uygundur.`
        : `${label} sığ toprak, derin kök yapan ${profile.name} gelişimini ciddi biçimde sınırlar.`;

  return {
    key: 'soilDepth',
    label: 'Toprak Derinliği',
    measuredText: label,
    score,
    ratingClass: scoreToClass(score).code,
    note,
    source: 'Sys et al. (1993) — Fiziksel Özellikler (s)',
  };
}

function scoreDrainage(
  drainage: SoilDrainageClass,
  profile: CropAgronomicProfile,
): ParameterBreakdownItem {
  const score =
    profile.siteFactors?.drainage?.[drainage] ?? DEFAULT_DRAINAGE_SCORES[drainage];
  const label = SOIL_DRAINAGE_CLASS_LABELS[drainage];
  const note =
    score >= 90
      ? `${label} koşulları ${profile.name} için çok uygundur.`
      : score >= 65
        ? `${label} koşulları ${profile.name} için yönetilebilir düzeydedir.`
        : profile.id === 'celtik'
          ? 'Aşırı hızlı drenaj çeltikte tava suyu tutumunu zorlaştırır ve su tüketimini artırır.'
          : `${label} / taban suyu riski ${profile.name} köklerinde boğulma ve kök çürüklüğüne yol açar.`;

  return {
    key: 'drainage',
    label: 'Drenaj / Taban Suyu',
    measuredText: label,
    score,
    ratingClass: scoreToClass(score).code,
    note,
    source: 'Sys et al. (1993) — Islaklık / Drenaj (w)',
  };
}

function scoreSlope(
  slope: SoilSlopeClass,
  profile: CropAgronomicProfile,
): ParameterBreakdownItem {
  const score = profile.siteFactors?.slope?.[slope] ?? DEFAULT_SLOPE_SCORES[slope];
  const label = SOIL_SLOPE_CLASS_LABELS[slope];
  const note =
    score >= 90
      ? `${label} arazi yapısı ${profile.name} mekanizasyonu ve sulaması için idealdir.`
      : score >= 60
        ? `${label} eğimde toprak işleme ve erozyon kontrolü dikkate alınmalıdır.`
        : profile.id === 'celtik'
          ? `${label} eğimli arazide çeltik tavası ve su dengesi kurulamaz.`
          : `${label} dik eğim ${profile.name} için çapa/hasat mekanizasyonu ve erozyon açısından ciddi kısıttır.`;

  return {
    key: 'slope',
    label: 'Arazi Eğimi',
    measuredText: label,
    score,
    ratingClass: scoreToClass(score).code,
    note,
    source: 'Sys et al. (1993) — Topoğrafya (t)',
  };
}

function scoreClimateZoneOrRegion(
  params: {
    agroZone: TurkishAgroClimateZone | null;
    region: TurkishClimateRegion | null;
  },
  profile: CropAgronomicProfile,
): ParameterBreakdownItem | null {
  let score: number;
  let measuredText: string;

  if (params.agroZone) {
    score = profile.agroZoneScores[params.agroZone];
    measuredText = getTurkishAgroZoneLabel(params.agroZone);
  } else if (params.region) {
    score = profile.regionScores[params.region];
    measuredText = getTurkishRegionLabel(params.region);
  } else {
    return null;
  }

  let note: string;
  if (score >= 90) {
    note = `${measuredText} iklimi ve tarım havzası ${profile.name} için ana/ideal üretim kuşağındadır.`;
  } else if (score >= 75) {
    note = `${measuredText} iklimi uygun çeşit seçimiyle ${profile.name} yetiştiriciliğine uygundur.`;
  } else if (score >= 50) {
    note = `${measuredText} kuşağında sıcaklık toplamı (GDD), nem/hastalık veya don riski nedeniyle kısıtlı/marjinaldir.`;
  } else {
    note = `${measuredText} iklimi ${profile.name} için sıcaklık toplamı (GDD), rakım veya don sınırları nedeniyle uygun değildir.`;
  }

  return {
    key: 'climateRegion',
    label: params.agroZone ? 'Tarım Zonu / İklim' : 'Bölge / İklim',
    measuredText,
    score,
    ratingClass: scoreToClass(score).code,
    note,
    source: 'T.C. Tarım ve Orman Bakanlığı Tarım Havzaları & FAO EcoCrop',
  };
}

function scoreDrylandRainfall(
  band: DrylandRainfallBand,
  profile: CropAgronomicProfile,
): ParameterBreakdownItem | null {
  const score = profile.drylandRainfallScores?.[band];
  if (score === undefined) return null;

  const bandLabel = DRYLAND_RAINFALL_BAND_LABELS[band];
  let note: string;
  if (score >= 90) {
    note = `${bandLabel} yağış rejimi kuru şartlarda ${profile.name} için çok uygundur.`;
  } else if (score >= 75) {
    note = `${bandLabel} yağış kuşağında kuru tarımda ${profile.name} yetiştirilebilir (nem/hastalık veya kuraklık yönetimine dikkat edilmelidir).`;
  } else {
    note = `${bandLabel} yağış düzeyi kuru şartlarda ${profile.name} verimini belirgin sınırlar; yüksek verim için destek sulaması önerilir.`;
  }

  return {
    key: 'drylandRainfall',
    label: 'Kuru Yağış Kuşağı',
    measuredText: band === 'semi_arid' ? 'Yarı Kurak (~300–450 mm)' : 'Geçiş / Nemli (~550–750+ mm)',
    score,
    ratingClass: scoreToClass(score).code,
    note,
    source: 'MGM (1991–2020) İklim Normalleri & TAGEM',
  };
}

function finiteInRange(
  value: number | undefined,
  min: number,
  max: number,
): number | undefined {
  if (typeof value !== 'number' || !Number.isFinite(value)) return undefined;
  if (value < min || value > max) return undefined;
  return value;
}

/**
 * Sys, Van Ranst & Debaveye (1993) Karekök (Square Root) Parametrik Uygunluk İndeksi:
 * I = R_min * sqrt(prod_{i != min}(R_i / 100))
 */
export function computeSysSquareRootIndex(scores: number[]): number {
  const finiteScores = scores.filter((s) => Number.isFinite(s));
  if (finiteScores.length === 0) return 0;
  if (finiteScores.length === 1) return Math.round(clamp(finiteScores[0], 10, 100));

  let minIdx = 0;
  for (let i = 1; i < finiteScores.length; i += 1) {
    if (finiteScores[i] < finiteScores[minIdx]) minIdx = i;
  }

  const rMin = clamp(finiteScores[minIdx], 10, 100);
  let product = 1;
  for (let i = 0; i < finiteScores.length; i += 1) {
    if (i === minIdx) continue;
    product *= clamp(finiteScores[i], 10, 100) / 100;
  }

  return Math.round(clamp(rMin * Math.sqrt(product), 10, 100));
}

export interface CropSuitabilityOptions {
  irrigationMode: IrrigationMode;
  landUseType?: LandUseType;
  provinceName?: string | null;
  climateRegion?: TurkishClimateRegion | null;
  referenceDate?: Date;
}

/**
 * Toprak analizi, il/alt ekolojik zon, kuru yağış kuşağı ve geçmiş sezon (münavebe)
 * kayıtlarına dayanarak yıllık tarla bitkilerinin bilimsel uygunluk skorlarını (%0–100) hesaplar.
 */
export function evaluateCropSuitabilityForField(
  analysis: SoilAnalysis,
  previousSeasons: CropSeason[],
  options: CropSuitabilityOptions,
): FieldSuitabilityReport {
  const { irrigationMode, landUseType, provinceName, referenceDate } = options;
  const provinceMeta = findTurkishProvince(provinceName);
  const agroZone: TurkishAgroClimateZone | null = provinceMeta?.agroZone ?? null;
  const agroZoneLabel = agroZone ? getTurkishAgroZoneLabel(agroZone) : undefined;
  const climateRegion =
    options.climateRegion !== undefined
      ? options.climateRegion
      : (provinceMeta?.region ?? null);
  const climateRegionLabel = climateRegion
    ? getTurkishRegionLabel(climateRegion)
    : undefined;
  const analysisQualityWarnings = evaluateAnalysisMetadataWarnings(
    analysis,
    referenceDate,
  );

  const safePh = finiteInRange(analysis.ph, 0, 14);
  const safeSalinityEc = finiteInRange(analysis.salinityEc, 0, 1000);
  const safeLimePercent = finiteInRange(analysis.limePercent, 0, 100);
  const safeOrganicMatter = finiteInRange(analysis.organicMatterPercent, 0, 100);

  const missingParams: string[] = [];
  if (safePh === undefined) missingParams.push('pH');
  if (safeSalinityEc === undefined) missingParams.push('Tuzluluk (EC)');
  if (safeLimePercent === undefined) missingParams.push('Kireç (% CaCO₃)');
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
      agroZone,
      agroZoneLabel,
      drylandRainfallBand: provinceMeta?.drylandRainfallBand,
      microclimateNote: provinceMeta?.microclimateNote,
      climateRegion,
      climateRegionLabel,
      insufficientData: true,
      insufficientDataReason: `Güvenilir ürün uygunluk analizi için en az ${MIN_REQUIRED_CORE_PARAMS} temel toprak parametresi (pH, Tuzluluk, Kireç veya Bünye) gereklidir. Eksik veriler için tahmin yapılmamıştır.`,
      nonCropLandUseNotice,
      analysisQualityWarnings,
      measuredParamsCount,
      totalCoreParamsCount: 4,
      missingParams,
      hasRotationHistory,
      lastSeasonSummary,
      recommendedCrops: [],
      irrigationRequiredCrops: [],
      perennialCrops: [],
      references: AGRONOMIC_REFERENCES,
    };
  }

  const allResults: CropSuitabilityResult[] = CROP_AGRONOMIC_PROFILES.map((profile) => {
    const soilBreakdown: ParameterBreakdownItem[] = [];
    if (safePh !== undefined) {
      soilBreakdown.push(scorePh(safePh, profile));
    }
    if (safeSalinityEc !== undefined) {
      soilBreakdown.push(scoreSalinity(safeSalinityEc, profile));
    }
    if (safeLimePercent !== undefined) {
      soilBreakdown.push(scoreLime(safeLimePercent, profile));
    }
    if (validTexture) {
      const texItem = scoreTexture(validTexture, profile);
      if (texItem) soilBreakdown.push(texItem);
    }
    if (safeOrganicMatter !== undefined) {
      soilBreakdown.push(scoreOrganicMatter(safeOrganicMatter, profile));
    }
    if (analysis.soilDepthClass) {
      soilBreakdown.push(scoreSoilDepth(analysis.soilDepthClass, profile));
    }
    if (analysis.drainageClass) {
      soilBreakdown.push(scoreDrainage(analysis.drainageClass, profile));
    }
    if (analysis.slopeClass) {
      soilBreakdown.push(scoreSlope(analysis.slopeClass, profile));
    }

    const climateBreakdown: ParameterBreakdownItem[] = [];
    const zoneItem = scoreClimateZoneOrRegion(
      { agroZone, region: climateRegion },
      profile,
    );
    if (zoneItem) climateBreakdown.push(zoneItem);

    if (
      irrigationMode === 'dry' &&
      provinceMeta?.drylandRainfallBand &&
      profile.waterRegime !== 'irrigated_required'
    ) {
      const rainItem = scoreDrylandRainfall(provinceMeta.drylandRainfallBand, profile);
      if (rainItem) climateBreakdown.push(rainItem);
    }

    const breakdown = [...soilBreakdown, ...climateBreakdown];
    const soilScore = computeSysSquareRootIndex(soilBreakdown.map((b) => b.score));
    const climateScore =
      climateBreakdown.length > 0
        ? computeSysSquareRootIndex(climateBreakdown.map((b) => b.score))
        : null;
    const landScore = computeSysSquareRootIndex(breakdown.map((b) => b.score));

    const rotationAdvice =
      hasRotationHistory && profile.category !== 'Bahçe & Çok Yıllık'
        ? evaluateCropRotation(profile.name, sortedSeasons)
        : null;

    let rotationMultiplier = 1.0;
    let finalScore = landScore;

    if (rotationAdvice) {
      if (rotationAdvice.level === 'warning') {
        rotationMultiplier = 0.85;
        finalScore = Math.round(landScore * rotationMultiplier);
      } else if (rotationAdvice.level === 'danger') {
        rotationMultiplier = 0.55;
        finalScore = Math.min(55, Math.round(landScore * rotationMultiplier));
      }
    }

    const limitingFactors: string[] = [];
    for (const item of breakdown) {
      if (item.score < 75) {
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
      isPerennial: Boolean(profile.isPerennial),
      soilScore,
      climateScore,
      landScore,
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
    if (b.landScore !== a.landScore) return b.landScore - a.landScore;
    if (b.soilScore !== a.soilScore) return b.soilScore - a.soilScore;
    return a.cropName.localeCompare(b.cropName, 'tr-TR');
  };

  const annualOrForageResults = allResults.filter(
    (r) => r.category !== 'Bahçe & Çok Yıllık',
  );
  const perennialCrops = allResults
    .filter((r) => r.category === 'Bahçe & Çok Yıllık')
    .sort(sortByScore);

  const recommendedCrops = annualOrForageResults
    .filter((r) => !r.requiresIrrigationNotice)
    .sort(sortByScore);
  const irrigationRequiredCrops = annualOrForageResults
    .filter((r) => r.requiresIrrigationNotice)
    .sort(sortByScore);

  return {
    irrigationMode,
    provinceName: provinceMeta?.name,
    agroZone,
    agroZoneLabel,
    drylandRainfallBand: provinceMeta?.drylandRainfallBand,
    microclimateNote: provinceMeta?.microclimateNote,
    climateRegion,
    climateRegionLabel,
    insufficientData: false,
    nonCropLandUseNotice,
    analysisQualityWarnings,
    measuredParamsCount,
    totalCoreParamsCount: 4,
    missingParams,
    hasRotationHistory,
    lastSeasonSummary,
    recommendedCrops,
    irrigationRequiredCrops,
    perennialCrops,
    references: AGRONOMIC_REFERENCES,
  };
}
