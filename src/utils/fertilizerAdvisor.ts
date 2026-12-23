import type { CropSeason, FieldActivity, SoilAnalysis } from '../types';
import {
  AGRONOMIC_REFERENCES,
  findAgronomicProfile,
  findCommercialFertilizer,
  findTurkishProvince,
  type AgronomicReference,
  type CommercialFertilizerSpec,
  type DrylandRainfallBand,
  type IrrigationMode,
  type NutrientRange,
} from '../constants/agronomicStandards';
import { calculateNpkBudget, type NpkBudgetSummary } from './npkCalculator';
import {
  estimatePreviousCropNitrogenCredit,
  type PreviousCropNitrogenCredit,
} from './rotationAdvisor';
import {
  evaluateMicroElement,
  evaluateSulfur,
  evaluateTotalNitrogen,
  readMicroElementValue,
  type MicroElementEvaluation,
  type MicroElementKey,
} from './soilEvaluator';
import {
  evaluateAnalysisMetadataWarnings,
  type AnalysisMetadataWarning,
} from './soilUnitConverters';

export type NutrientBalanceStatus =
  | 'needed'
  | 'maintenance'
  | 'optional'
  | 'within_range'
  | 'exceeded'
  | 'not_required'
  | 'missing_soil_data';

export interface PureNutrientRecommendation {
  nutrient: 'N' | 'P2O5' | 'K2O';
  label: string;
  soilClassLabel: string;
  recommendedPerDekar: NutrientRange;
  appliedPerDekar: number;
  remainingPerDekar: NutrientRange;
  status: NutrientBalanceStatus;
  explanation: string;
}

export interface CommercialFertilizerOption {
  stage: 'taban' | 'ust' | 'potasyum';
  stageLabel: string;
  fertilizerName: string;
  formulaLabel: string;
  perDekarKg: NutrientRange;
  totalFieldKg: NutrientRange;
  bags50Kg: NutrientRange;
  rationale: string;
  isAlternative?: boolean;
}

export type ApplicationStepId = 'base' | 'top1' | 'top2' | 'potassium';
export type AlfalfaStage = 'establishment' | 'maintenance';

export interface SelectedFertilizersByStep {
  base?: string;
  top1?: string;
  top2?: string;
  potassium?: string;
}

export interface ApplicationStepPlan {
  stepId: ApplicationStepId;
  stepNumber: number;
  title: string;
  timingLabel: string;
  primaryTargetNutrient: 'P2O5' | 'N' | 'K2O';
  defaultFertilizerId: string;
  selectedFertilizerId: string;
  fertilizerName: string;
  formulaLabel: string;
  perDekarKg: NutrientRange;
  totalFieldKg: NutrientRange;
  bags50Kg: NutrientRange;
  suppliedPureN: NutrientRange;
  suppliedPureP: NutrientRange;
  suppliedPureK: NutrientRange;
  rationale: string;
  warning?: string;
  warningSeverity?: 'critical' | 'warning';
  isOptional?: boolean;
}

export interface FertilizerPlanTotals {
  suppliedN: NutrientRange;
  suppliedP: NutrientRange;
  suppliedK: NutrientRange;
  targetRemainingN: NutrientRange;
  targetRemainingP: NutrientRange;
  targetRemainingK: NutrientRange;
  unmetN: boolean;
  unmetP: boolean;
  unmetK: boolean;
  overSuppliedN: boolean;
  overSuppliedP: boolean;
  overSuppliedK: boolean;
}

export interface SoilAmendmentAlert {
  id: string;
  severity: 'critical' | 'warning' | 'info';
  title: string;
  detail: string;
  source: string;
}

export interface FertilizerAdviceReport {
  cropName: string;
  supportedCrop: boolean;
  unsupportedReason?: string;
  irrigationMode: IrrigationMode;
  provinceName?: string;
  drylandRainfallBand: DrylandRainfallBand;
  yieldUnitLabel: string;
  alfalfaStage?: AlfalfaStage;
  referenceTargetYieldKgPerDekar: number;
  effectiveTargetYieldKgPerDekar: number;
  yieldScaleFactor: number;
  irrigationMismatchWarning?: string;
  previousCropNitrogenCredit: PreviousCropNitrogenCredit | null;
  analysisQualityWarnings: AnalysisMetadataWarning[];
  areaDekar: number;
  appliedNpkSummary: NpkBudgetSummary;
  nutrients: PureNutrientRecommendation[];
  /** Yeni aşamalı, her adımda gübre çeşidi seçilebilir uygulama takvimi */
  applicationSteps: ApplicationStepPlan[];
  /** Seçili adımların toplam saf NPK bilançosu */
  planTotals: FertilizerPlanTotals;
  /** Geriye dönük uyumluluk için temel ticari gübre görünümü */
  commercialPlan: CommercialFertilizerOption[];
  microEvaluations: MicroElementEvaluation[];
  amendmentAlerts: SoilAmendmentAlert[];
  references: AgronomicReference[];
}

export interface FertilizerAdviceInput {
  analysis: SoilAnalysis;
  cropName: string;
  irrigationMode: IrrigationMode;
  areaDekar: number;
  provinceName?: string | null;
  targetYieldKgPerDekar?: number;
  alfalfaStage?: AlfalfaStage;
  selectedFertilizers?: SelectedFertilizersByStep;
  seasonActivities?: FieldActivity[];
  previousSeasons?: CropSeason[];
  activeSeasonId?: string;
  referenceDate?: Date;
}

function round1(val: number): number {
  return Math.round(val * 10) / 10;
}

function clamp(val: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, val));
}

function scaleRange(range: NutrientRange, factor: number): NutrientRange {
  return {
    min: round1(range.min * factor),
    max: round1(range.max * factor),
  };
}

function addRanges(a: NutrientRange, b: NutrientRange): NutrientRange {
  return {
    min: round1(a.min + b.min),
    max: round1(a.max + b.max),
  };
}

function subtractRangesFloorZero(
  target: NutrientRange,
  deduction: NutrientRange,
): NutrientRange {
  return {
    min: round1(Math.max(0, target.min - deduction.min)),
    max: round1(Math.max(0, target.max - deduction.max)),
  };
}

function formatRangeText(range: NutrientRange): string {
  const minStr = range.min.toLocaleString('tr-TR', { maximumFractionDigits: 1 });
  const maxStr = range.max.toLocaleString('tr-TR', { maximumFractionDigits: 1 });
  return range.min === range.max ? maxStr : `${minStr}–${maxStr}`;
}

function computeBalanceStatus(
  recommended: NutrientRange,
  applied: number,
  options?: { dataMissing?: boolean; isMaintenance?: boolean },
): { remaining: NutrientRange; status: NutrientBalanceStatus } {
  if (options?.dataMissing) {
    return {
      remaining: { min: 0, max: 0 },
      status: 'missing_soil_data',
    };
  }
  if (recommended.max <= 0) {
    return {
      remaining: { min: 0, max: 0 },
      status: applied > 0 ? 'exceeded' : 'not_required',
    };
  }
  const remMin = round1(Math.max(0, recommended.min - applied));
  const remMax = round1(Math.max(0, recommended.max - applied));

  if (applied > recommended.max + 0.2) {
    return { remaining: { min: 0, max: 0 }, status: 'exceeded' };
  }
  if (recommended.min <= 0 && applied <= 0.1) {
    return { remaining: { min: remMin, max: remMax }, status: 'optional' };
  }
  if (applied >= recommended.min - 0.1) {
    return { remaining: { min: remMin, max: remMax }, status: 'within_range' };
  }
  return {
    remaining: { min: remMin, max: remMax },
    status: options?.isMaintenance ? 'maintenance' : 'needed',
  };
}

function computeTotalsAndBags(
  perDekarKg: NutrientRange,
  areaDekar: number,
): { totalFieldKg: NutrientRange; bags50Kg: NutrientRange } {
  const safeArea = Math.max(0, areaDekar);
  const totalMin = Math.round(perDekarKg.min * safeArea);
  const totalMax = Math.round(perDekarKg.max * safeArea);
  return {
    totalFieldKg: { min: totalMin, max: totalMax },
    bags50Kg: { min: round1(totalMin / 50), max: round1(totalMax / 50) },
  };
}

function suppliedNutrientsFromProduct(
  perDekarKg: NutrientRange,
  fert: CommercialFertilizerSpec,
): { n: NutrientRange; p: NutrientRange; k: NutrientRange } {
  return {
    n: scaleRange(perDekarKg, fert.nPercent / 100),
    p: scaleRange(perDekarKg, fert.pPercent / 100),
    k: scaleRange(perDekarKg, fert.kPercent / 100),
  };
}

function buildCommercialOption(params: {
  stage: CommercialFertilizerOption['stage'];
  stageLabel: string;
  fertilizerName: string;
  formulaLabel: string;
  pureRange: NutrientRange;
  nutrientFraction: number;
  areaDekar: number;
  rationale: string;
  isAlternative?: boolean;
}): CommercialFertilizerOption {
  const perDaMin = round1(params.pureRange.min / params.nutrientFraction);
  const perDaMax = round1(params.pureRange.max / params.nutrientFraction);
  const { totalFieldKg, bags50Kg } = computeTotalsAndBags(
    { min: perDaMin, max: perDaMax },
    params.areaDekar,
  );

  return {
    stage: params.stage,
    stageLabel: params.stageLabel,
    fertilizerName: params.fertilizerName,
    formulaLabel: params.formulaLabel,
    perDekarKg: { min: perDaMin, max: perDaMax },
    totalFieldKg,
    bags50Kg,
    rationale: params.rationale,
    isAlternative: params.isAlternative,
  };
}

function buildCropSpecificMicroDoseNote(
  element: MicroElementKey,
  cropId?: string,
  baseAdvice = '',
): string {
  if (element === 'Zn') {
    if (cropId === 'misir' || cropId === 'silajlik-misir' || cropId === 'celtik') {
      return `${baseAdvice} Doz önerisi: Yüksek hassasiyet nedeniyle tabanda 4–6 kg/da Çinko Sülfat (%22 Zn; ≈1–1,3 kg/da saf Zn) veya erken dönemde yapraktan %0,5 ZnSO₄ / şelatlı çinko uygulayın.`;
    }
    if (cropId === 'bugday' || cropId === 'arpa' || cropId === 'tritikale') {
      return `${baseAdvice} Doz önerisi: Ekimde çinkolu taban kompoze (20-20-0 + %1 Zn) veya kardeşlenme–sapa kalkmada yapraktan 250–400 g/da Çinko Sülfat / şelatlı çinko uygulayın.`;
    }
    return `${baseAdvice} Doz önerisi: Tabanda çinkolu kompoze veya gelişim döneminde yapraktan %0,3–0,5 çinko sülfat/şelat takviyesi değerlendirin.`;
  }
  if (element === 'B') {
    if (
      cropId === 'seker-pancari' ||
      cropId === 'aycicegi' ||
      cropId === 'kanola' ||
      cropId === 'pamuk' ||
      cropId === 'zeytin' ||
      cropId === 'findik' ||
      cropId === 'yonca'
    ) {
      return `${baseAdvice} Doz önerisi: Çiçeklenme/tomurcuklanma öncesi yapraktan 100–150 g/da Etidot-67 / Boraks (%20 B) veya ekim öncesi 0,5–1 kg/da toprağa (aşırı doz toksisite yaptığından sınırı aşmayın).`;
    }
    return `${baseAdvice} Doz önerisi: Gerektiğinde yapraktan 80–120 g/da suda çözünür bor (Etidot-67 / Solubor) uygulayın.`;
  }
  if (element === 'Fe') {
    return `${baseAdvice} Doz önerisi: Kireçli/alkali topraklarda damla/topraktan 100–150 g/da Fe-EDDHA (%6 Fe) veya yapraktan %0,3–0,5 şelatlı demir (2–3 tekrar) uygulayın.`;
  }
  if (element === 'Mn') {
    return `${baseAdvice} Doz önerisi: Erken gelişim döneminde yapraktan 200–300 g/da Mangan Sülfat (%30 Mn) veya şelatlı mangan uygulayın.`;
  }
  if (element === 'Cu') {
    return `${baseAdvice} Doz önerisi: Yapraktan 100–150 g/da şelatlı bakır veya bakır sülfat (%0,1–0,2) takviyesi değerlendirin.`;
  }
  return baseAdvice;
}

function collectMicroAndAmendmentAlerts(
  analysis: SoilAnalysis,
  cropId?: string,
): {
  microEvaluations: MicroElementEvaluation[];
  amendmentAlerts: SoilAmendmentAlert[];
} {
  const microEvaluations: MicroElementEvaluation[] = [];
  const amendmentAlerts: SoilAmendmentAlert[] = [];

  if (analysis.microElements) {
    const keys: MicroElementKey[] = ['Zn', 'Fe', 'Mn', 'Cu', 'B'];
    for (const el of keys) {
      const val = readMicroElementValue(analysis.microElements, el);
      if (val === undefined) continue;
      const ev = evaluateMicroElement(el, val);
      microEvaluations.push(ev);
      if (ev.level !== 'ideal') {
        const detail =
          el === 'B' && val > 5.0
            ? ev.advice
            : buildCropSpecificMicroDoseNote(el, cropId, ev.advice);
        amendmentAlerts.push({
          id: `micro-${el}`,
          severity: ev.level === 'critical' ? 'critical' : 'warning',
          title: `${ev.label}: ${val.toLocaleString('tr-TR')} ppm (${ev.statusLabel})`,
          detail,
          source: ev.source,
        });
      }
    }
  }

  if (analysis.sulfurPpm !== undefined) {
    const sEval = evaluateSulfur(analysis.sulfurPpm);
    if (sEval.level !== 'ideal') {
      amendmentAlerts.push({
        id: 'sulfur-low',
        severity: sEval.level === 'critical' ? 'critical' : 'warning',
        title: `${sEval.label}: ${analysis.sulfurPpm.toLocaleString('tr-TR')} ppm (${sEval.statusLabel})`,
        detail: `${sEval.advice} Hedef kükürt desteği: 3–5 kg/da saf S (ör. 15–20 kg/da Amonyum Sülfat veya 20-20-0 + SO₃).`,
        source: sEval.source,
      });
    }
  }

  if (analysis.ph !== undefined) {
    if (analysis.ph < 5.5) {
      amendmentAlerts.push({
        id: 'ph-acid',
        severity: 'critical',
        title: `Kuvvetli Asit Toprak (pH ${analysis.ph.toLocaleString('tr-TR')})`,
        detail:
          'Besin alımı ve kök gelişimi kısıtlanır. Tarımsal kireçleme gereklidir; kesin kireç dozu (kg/da) toprak bünyesi ve laboratuvar tampon pH testine göre belirlenmelidir.',
        source: 'Ülgen & Yurtsever (1995) — TAGEM',
      });
    } else if (analysis.ph > 8.5) {
      amendmentAlerts.push({
        id: 'ph-alkaline',
        severity: 'critical',
        title: `Kuvvetli Alkali / Sodiklik Riski (pH ${analysis.ph.toLocaleString('tr-TR')})`,
        detail:
          'pH > 8,5 sodiklik ve ağır alkalilik işaretidir (USDA Handbook 60). Değişebilir sodyum (ESP/SAR) analizi, drenaj kontrolü, jips (CaSO₄) veya elementel kükürt ıslahı ve asidik gübre (Amonyum Sülfat) önerilir.',
        source: 'Richards (1954) — USDA Handbook 60 / TAGEM',
      });
    } else if (analysis.ph > 8.0) {
      amendmentAlerts.push({
        id: 'ph-alkaline',
        severity: 'warning',
        title: `Alkali Toprak (pH ${analysis.ph.toLocaleString('tr-TR')})`,
        detail:
          'Fosfor, demir ve çinko kilitlenme riski yüksektir. Azot kaynağında Amonyum Sülfat (%21 N) gibi asidik karakterli gübreler, organik madde desteği ve şelatlı mikro elementler tercih edilmelidir.',
        source: 'Ülgen & Yurtsever (1995) — TAGEM / USDA Handbook 60',
      });
    }
  }

  if (analysis.salinityEc !== undefined && analysis.salinityEc >= 4.0) {
    amendmentAlerts.push({
      id: 'salinity-high',
      severity: 'critical',
      title: `Tuzluluk Sorunu (EC ${analysis.salinityEc.toLocaleString('tr-TR')} mS/cm)`,
      detail:
        'EC ≥ 4 mS/cm tuzlu toprak sınıfındadır. Drenaj kontrolü, kaliteli sulama suyuyla yıkama (leaching) ve tuza dayanıklı ürün seçimi (Arpa, Şeker Pancarı, Pamuk) önerilir.',
      source: 'Richards (1954) — USDA Handbook 60 / FAO-29',
    });
  }

  if (analysis.limePercent !== undefined && analysis.limePercent >= 25) {
    amendmentAlerts.push({
      id: 'lime-very-high',
      severity: 'warning',
      title: `Çok Fazla Kireçli Toprak (%${analysis.limePercent.toLocaleString('tr-TR')} CaCO₃)`,
      detail:
        'Yüksek serbest kireç fosforu bağlar ve Fe/Zn klorozunu tetikler. Fosforlu gübreyi banda/ekimle birlikte uygulamak ve mikro elementleri yapraktan veya EDDHA şelatlı formda vermek etkinlik sağlar.',
      source: 'Ülgen & Yurtsever (1995) — TAGEM',
    });
  }

  if (
    analysis.organicMatterPercent !== undefined &&
    analysis.organicMatterPercent < 2.0
  ) {
    amendmentAlerts.push({
      id: 'om-low',
      severity: analysis.organicMatterPercent < 1.0 ? 'critical' : 'warning',
      title: `Düşük Organik Madde (%${analysis.organicMatterPercent.toLocaleString('tr-TR')})`,
      detail:
        'Toprağın su tutma kapasitesini ve gübre yarayışlılığını artırmak için anız yakılmamalı; mümkünse yanmış çiftlik gübresi, kompost veya baklagil/fiğ yeşil gübrelemesi yapılmalıdır.',
      source: 'Ülgen & Yurtsever (1995) — TAGEM',
    });
  }

  return { microEvaluations, amendmentAlerts };
}

function getNitrogenMultiplierFromTotalN(percent: number): {
  factor: number;
  classLabel: string;
  explanation: string;
} {
  const nEval = evaluateTotalNitrogen(percent);
  if (percent < 0.045) {
    return {
      factor: 1.15,
      classLabel: `Toplam Azot ${nEval.statusLabel} (%${percent.toLocaleString('tr-TR')})`,
      explanation:
        'Organik madde girilmediği için Toplam Azot (% N) yedek olarak kullanılmıştır. Çok düşük toplam azot sınıfı için üst band (+%15) önerilir.',
    };
  }
  if (percent < 0.09) {
    return {
      factor: 1.0,
      classLabel: `Toplam Azot ${nEval.statusLabel} (%${percent.toLocaleString('tr-TR')})`,
      explanation:
        'Organik madde girilmediği için Toplam Azot (% N) yedek olarak kullanılmıştır. Düşük toplam azot sınıfı için tam doz önerilir.',
    };
  }
  if (percent <= 0.17) {
    return {
      factor: 0.85,
      classLabel: `Toplam Azot ${nEval.statusLabel} (%${percent.toLocaleString('tr-TR')})`,
      explanation:
        'Organik madde girilmediği için Toplam Azot (% N) yedek olarak kullanılmıştır. Orta toplam azot sınıfında %15 indirim uygulanmıştır.',
    };
  }
  if (percent <= 0.32) {
    return {
      factor: 0.7,
      classLabel: `Toplam Azot ${nEval.statusLabel} (%${percent.toLocaleString('tr-TR')})`,
      explanation:
        'Organik madde girilmediği için Toplam Azot (% N) yedek olarak kullanılmıştır. İyi toplam azot sınıfında %30 indirim uygulanmıştır.',
    };
  }
  return {
    factor: 0.55,
    classLabel: `Toplam Azot ${nEval.statusLabel} (%${percent.toLocaleString('tr-TR')})`,
    explanation:
      'Organik madde girilmediği için Toplam Azot (% N) yedek olarak kullanılmıştır. Yüksek toplam azot sınıfında düşük idame dozu önerilir.',
  };
}

/**
 * Toprak analizi, il/yağış kuşağı, hedef verim, aktif/seçili ürün, tarım şekli (Kuru/Sulu),
 * kullanıcı gübre seçimleri ve sezon içi uygulanmış gübre kayıtlarına dayanarak
 * TAGEM / TTAE standartlarında saf NPK + aşamalı ticari gübre + ıslah tavsiyesi üretir.
 */
export function generateFertilizerAdvice(
  input: FertilizerAdviceInput,
): FertilizerAdviceReport {
  const {
    analysis,
    cropName,
    irrigationMode,
    areaDekar,
    provinceName,
    targetYieldKgPerDekar,
    alfalfaStage,
    selectedFertilizers,
    seasonActivities = [],
    previousSeasons = [],
    activeSeasonId,
    referenceDate,
  } = input;

  const provinceMeta = findTurkishProvince(provinceName);
  const drylandRainfallBand: DrylandRainfallBand =
    provinceMeta?.drylandRainfallBand ?? 'semi_arid';

  const profile = findAgronomicProfile(cropName);
  const appliedNpkSummary = calculateNpkBudget(seasonActivities, areaDekar);
  const { microEvaluations, amendmentAlerts } = collectMicroAndAmendmentAlerts(
    analysis,
    profile?.id,
  );
  const analysisQualityWarnings = evaluateAnalysisMetadataWarnings(
    analysis,
    referenceDate,
  );

  const emptyTotals: FertilizerPlanTotals = {
    suppliedN: { min: 0, max: 0 },
    suppliedP: { min: 0, max: 0 },
    suppliedK: { min: 0, max: 0 },
    targetRemainingN: { min: 0, max: 0 },
    targetRemainingP: { min: 0, max: 0 },
    targetRemainingK: { min: 0, max: 0 },
    unmetN: false,
    unmetP: false,
    unmetK: false,
    overSuppliedN: false,
    overSuppliedP: false,
    overSuppliedK: false,
  };

  if (!profile) {
    return {
      cropName,
      supportedCrop: false,
      unsupportedReason: `"${cropName}" için doğrulanmış TAGEM saf NPK gübreleme tablosu sistemde tanımlı değildir. Yanlış doz vermemek için tahmin üretilmemiştir; genel toprak ıslahı ve mikro element değerlendirmelerini aşağıda inceleyebilirsiniz.`,
      irrigationMode,
      provinceName: provinceMeta?.name,
      drylandRainfallBand,
      yieldUnitLabel: 'kg/da',
      referenceTargetYieldKgPerDekar: 0,
      effectiveTargetYieldKgPerDekar: 0,
      yieldScaleFactor: 1,
      previousCropNitrogenCredit: null,
      analysisQualityWarnings,
      areaDekar,
      appliedNpkSummary,
      nutrients: [],
      applicationSteps: [],
      planTotals: emptyTotals,
      commercialPlan: [],
      microEvaluations,
      amendmentAlerts,
      references: AGRONOMIC_REFERENCES,
    };
  }

  const isPerennialLegume = profile.applicationScheduleType === 'perennial_legume';
  const isOrchardPerennial = profile.applicationScheduleType === 'orchard_perennial';
  const effectiveAlfalfaStage: AlfalfaStage | undefined = isPerennialLegume
    ? (alfalfaStage ?? 'establishment')
    : undefined;
  const isPerennialMaintenance = effectiveAlfalfaStage === 'maintenance';
  const isPaddyRice = profile.applicationScheduleType === 'paddy_rice_split';
  const cropNameLower = cropName.trim().toLocaleLowerCase('tr-TR');
  const isMaltBarley =
    profile.id === 'arpa' &&
    (cropNameLower.includes('malt') || cropNameLower.includes('biralık') || cropNameLower.includes('biralik'));
  const isDurumWheat =
    profile.id === 'bugday' &&
    (cropNameLower.includes('makarnalık') || cropNameLower.includes('makarnalik') || cropNameLower.includes('durum'));

  let irrigationMismatchWarning: string | undefined;
  let baseline = profile.npkBaseline.irrigated;
  let referenceTargetYield = profile.targetYieldKgPerDekar.irrigated;

  if (irrigationMode === 'dry') {
    if (profile.npkBaseline.dry) {
      baseline =
        drylandRainfallBand === 'sub_humid' && profile.npkBaseline.drySubHumid
          ? profile.npkBaseline.drySubHumid
          : profile.npkBaseline.dry;
      referenceTargetYield =
        drylandRainfallBand === 'sub_humid'
          ? (profile.targetYieldKgPerDekar.drySubHumid ??
              profile.targetYieldKgPerDekar.drySemiArid ??
              profile.targetYieldKgPerDekar.irrigated)
          : (profile.targetYieldKgPerDekar.drySemiArid ??
              profile.targetYieldKgPerDekar.irrigated);
    } else {
      irrigationMismatchWarning = `${profile.name} sulu tarım bitkisidir; kuru şartlar için standart TAGEM gübre tablosu bulunmadığından aşağıdaki değerler sulu tarım tabanına göre verilmiştir.`;
      baseline = profile.npkBaseline.irrigated;
      referenceTargetYield = profile.targetYieldKgPerDekar.irrigated;
    }
  }

  // Çok yıllık Yonca / Korunga — 2.–5. Bakım Yılları (sıfır azot, yıllık bakım fosforu ve yüksek biçim potasyumu)
  if (isPerennialMaintenance) {
    baseline =
      profile.id === 'korunga'
        ? {
            nitrogen: { min: 0, max: 0 },
            phosphorus: { min: 4, max: 7 },
            potassium: { min: 4, max: 8 },
          }
        : {
            nitrogen: { min: 0, max: 0 },
            phosphorus: { min: 5, max: 9 },
            potassium: { min: 10, max: 18 },
          };
  }

  const effectiveTargetYield =
    targetYieldKgPerDekar && Number.isFinite(targetYieldKgPerDekar) && targetYieldKgPerDekar > 0
      ? Math.round(targetYieldKgPerDekar)
      : referenceTargetYield;

  const rawYieldRatio =
    referenceTargetYield > 0 ? effectiveTargetYield / referenceTargetYield : 1;
  const yieldScaleFactor = Math.round(clamp(rawYieldRatio, 0.65, 1.45) * 100) / 100;
  const yieldPScale = 1 + (yieldScaleFactor - 1) * 0.6;
  const yieldKScale = 1 + (yieldScaleFactor - 1) * 0.7;

  // ==================== 1. SAF AZOT (N) ====================
  let nRange: NutrientRange;
  let nSoilClass: string;
  let nExplanation: string;
  const previousCropNitrogenCredit: PreviousCropNitrogenCredit | null =
    !profile.isLegume && previousSeasons.length > 0
      ? estimatePreviousCropNitrogenCredit(previousSeasons, activeSeasonId)
      : null;

  if (isPerennialMaintenance) {
    nRange = { min: 0, max: 0 };
    nSoilClass = 'Kurulu Yonca (Bakım Yılı)';
    nExplanation =
      '2. yıldan itibaren kurulu yonca kök yumrucuklarıyla tüm azot ihtiyacını atmosferden karşılar; ek azot gübrelemesi yabancı ot rekabetini artırdığından önerilmez.';
  } else if (profile.isLegume) {
    nRange = { ...baseline.nitrogen };
    nSoilClass =
      analysis.organicMatterPercent !== undefined
        ? `Organik Madde %${analysis.organicMatterPercent.toLocaleString('tr-TR')}`
        : 'Baklagil Starter';
    nExplanation =
      'Baklagiller kök yumrucuklarıyla atmosferik azot bağlar; yalnızca çıkış ve köklenme için düşük başlangıç (starter) azotu önerilir.';
  } else {
    const yieldAdjustedN = scaleRange(baseline.nitrogen, yieldScaleFactor);

    if (analysis.organicMatterPercent !== undefined) {
      const om = analysis.organicMatterPercent;
      const totalNNote =
        analysis.nitrogenPercent !== undefined
          ? ` (Toplam N: %${analysis.nitrogenPercent.toLocaleString('tr-TR')} — ${evaluateTotalNitrogen(analysis.nitrogenPercent).statusLabel})`
          : '';

      if (om < 1.0) {
        nRange = scaleRange(yieldAdjustedN, 1.15);
        nSoilClass = 'Organik Madde Çok Düşük (<%1)';
        nExplanation = `Organik madde çok düşük olduğundan azot tavsiyesi üst banda (+%15) ayarlanmıştır.${totalNNote}`;
      } else if (om < 2.0) {
        nRange = yieldAdjustedN;
        nSoilClass = 'Organik Madde Düşük (%1–2)';
        nExplanation = `Düşük organik madde sınıfı için standart TAGEM/TTAE tam azot dozu önerilir.${totalNNote}`;
      } else if (om < 3.0) {
        nRange = scaleRange(yieldAdjustedN, 0.85);
        nSoilClass = 'Organik Madde Orta (%2–3)';
        nExplanation = `Orta organik madde düzeyinden gelen mineralizasyon katkısıyla azot dozunda %15 indirim uygulanmıştır.${totalNNote}`;
      } else if (om < 4.0) {
        nRange = scaleRange(yieldAdjustedN, 0.7);
        nSoilClass = 'Organik Madde İyi (%3–4)';
        nExplanation = `İyi organik madde içeriği nedeniyle azot ihtiyacı %30 azaltılmıştır.${totalNNote}`;
      } else {
        nRange = scaleRange(yieldAdjustedN, 0.55);
        nSoilClass = 'Organik Madde Yüksek (>%4)';
        nExplanation = `Yüksek organik madde içeriği nedeniyle aşırı vejetatif gelişimi/yatmayı önlemek için düşük idame azotu önerilir.${totalNNote}`;
      }
    } else if (analysis.nitrogenPercent !== undefined) {
      // Yedek mekanizma: OM girilmemişse Toplam Azot (% N) kullanılır
      const fallback = getNitrogenMultiplierFromTotalN(analysis.nitrogenPercent);
      nRange = scaleRange(yieldAdjustedN, fallback.factor);
      nSoilClass = fallback.classLabel;
      nExplanation = fallback.explanation;
    } else {
      nRange = yieldAdjustedN;
      nSoilClass = 'OM / N Girilmedi (Standart)';
      nExplanation =
        'Organik madde (%) ve Toplam Azot (% N) girilmediği için standart TAGEM/TTAE taban azot aralığı baz alınmıştır.';
    }

    // Yatma, şeker (polar) kaybı, maltlık arpa protein sınırı veya kuraklık yanmasını önlemek için güvenli saf N üst tavanı
    const maltMaxN = isMaltBarley
      ? irrigationMode === 'irrigated'
        ? 11
        : 9.5
      : undefined;
    const profileMaxSafeN =
      irrigationMode === 'irrigated' || !profile.npkBaseline.dry
        ? profile.maxSafeNitrogenKgPerDekar?.irrigated
        : drylandRainfallBand === 'sub_humid'
          ? (profile.maxSafeNitrogenKgPerDekar?.drySubHumid ??
              profile.maxSafeNitrogenKgPerDekar?.dry)
          : profile.maxSafeNitrogenKgPerDekar?.dry;
    const maxSafeN =
      maltMaxN !== undefined && profileMaxSafeN !== undefined
        ? Math.min(maltMaxN, profileMaxSafeN)
        : (maltMaxN ?? profileMaxSafeN);

    if (maxSafeN !== undefined && nRange.max > maxSafeN) {
      nRange = {
        min: round1(Math.min(nRange.min, maxSafeN)),
        max: round1(maxSafeN),
      };
      const capReason = isMaltBarley
        ? ` Maltlık arpada tane proteinini %11,5 altında tutmak için saf azot ${maxSafeN} kg/da ile sınırlandırılmıştır.`
        : profile.id === 'seker-pancari'
          ? ` Şeker (polar) oranını korumak için agronomik üst sınır ${maxSafeN} kg/da saf N ile sınırlandırılmıştır.`
          : profile.id === 'celtik'
            ? ` Yatma ve çeltik yanıklığı (Pyricularia) riskini önlemek için üst sınır ${maxSafeN} kg/da saf N ile sınırlandırılmıştır.`
            : ` Yatma ve kuraklık stresi riskini önlemek için agronomik üst tavan (${maxSafeN} kg/da saf N) uygulanmıştır.`;
      nExplanation += capReason;
    }

    // Ön bitki baklagil azot kredisi (Fiğ, Nohut, Mercimek, Soya, Yonca bozumu)
    if (previousCropNitrogenCredit) {
      const credit = previousCropNitrogenCredit.creditKgPerDekar;
      nRange = {
        min: round1(Math.max(0, nRange.min - credit)),
        max: round1(Math.max(0, nRange.max - credit)),
      };
      nExplanation += ` ${previousCropNitrogenCredit.note}`;
    }
  }

  const nBalance = computeBalanceStatus(nRange, appliedNpkSummary.nitrogenPerDekarKg);

  // ==================== 2. SAF FOSFOR (P₂O₅) ====================
  let pRange: NutrientRange;
  let pSoilClass: string;
  let pExplanation: string;
  const yieldAdjustedP = scaleRange(baseline.phosphorus, yieldPScale);

  if (analysis.phosphorus === undefined) {
    pRange = yieldAdjustedP;
    pSoilClass = 'Fosfor Girilmedi (Standart)';
    pExplanation =
      'Olsen P₂O₅ analizi girilmediği için standart TAGEM taban fosfor aralığı gösterilmiştir.';
  } else if (analysis.phosphorus < 3.0) {
    pRange = scaleRange(yieldAdjustedP, 1.15);
    pSoilClass = 'Çok Düşük (<3 kg/da)';
    pExplanation =
      'Toprak alınabilir fosforu çok düşüktür; ekimle birlikte tamamı tabana verilmek üzere üst band önerilir.';
  } else if (analysis.phosphorus < 6.0) {
    pRange = yieldAdjustedP;
    pSoilClass = 'Düşük (3–6 kg/da)';
    pExplanation =
      'Düşük fosfor sınıfı için standart TAGEM taban fosfor dozu önerilir.';
  } else if (analysis.phosphorus <= 9.0) {
    pRange = scaleRange(yieldAdjustedP, 0.65);
    pSoilClass = 'Orta (6–9 kg/da)';
    pExplanation =
      'Toprak fosfor düzeyi orta aralıktadır; ürünün topraktan kaldırdığını yerine koymak için %35 azaltılmış bakım dozu yeterlidir.';
  } else if (analysis.phosphorus <= 12.0) {
    pRange = scaleRange(yieldAdjustedP, 0.35);
    pSoilClass = 'Yüksek (9–12 kg/da)';
    pExplanation =
      'Toprak fosforu yüksektir; yalnızca düşük başlangıç/idame dozu değerlendirilebilir.';
  } else {
    pRange = { min: 0, max: 0 };
    pSoilClass = 'Çok Yüksek (>12 kg/da)';
    pExplanation =
      'Toprakta yarayışlı fosfor çok yüksektir (>12 kg/da). Ek fosforlu gübrelemeye gerek yoktur; aşırı fosfor çinko alımını baskılar.';
  }

  const pIsMaintenance =
    analysis.phosphorus !== undefined &&
    analysis.phosphorus >= 6.0 &&
    analysis.phosphorus <= 12.0;
  const pBalance = computeBalanceStatus(
    pRange,
    appliedNpkSummary.phosphorusPerDekarKg,
    { isMaintenance: pIsMaintenance },
  );

  // ==================== 3. SAF POTASYUM (K₂O) ====================
  let kRange: NutrientRange;
  let kSoilClass: string;
  let kExplanation: string;
  let kMissing = false;
  const yieldAdjustedK = scaleRange(baseline.potassium, yieldKScale);

  if (analysis.potassium === undefined) {
    kRange = { min: 0, max: 0 };
    kSoilClass = 'Potasyum Girilmedi';
    kExplanation =
      'Potasyum (K₂O) analizi girilmemiştir. Türkiye topraklarının çoğu potasyumca zengin olduğundan laboratuvar sonucu olmadan K₂O dozu varsayılmamıştır.';
    kMissing = true;
  } else if (analysis.potassium < 10.0) {
    kRange = scaleRange(yieldAdjustedK, 1.2);
    kSoilClass = 'Çok Düşük (<10 kg/da)';
    kExplanation =
      yieldAdjustedK.max > 0
        ? 'Toprak alınabilir potasyumu çok düşüktür (<10 kg/da); ürünün ihtiyacına göre üst band (+%20) potasyum takviyesi önerilir.'
        : 'Toprak potasyumu çok düşük olsa da bu ürünün ek K₂O ihtiyacı sınırlıdır.';
  } else if (analysis.potassium < 20.0) {
    kRange = yieldAdjustedK;
    kSoilClass = 'Düşük (10–20 kg/da)';
    kExplanation =
      yieldAdjustedK.max > 0
        ? 'Toprak alınabilir potasyumu düşüktür (10–20 kg/da); ürünün ihtiyacına göre potasyum takviyesi önerilir.'
        : 'Toprak potasyumu düşük olsa da bu ürünün ek K₂O ihtiyacı çok sınırlıdır.';
  } else if (analysis.potassium < 30.0) {
    kRange = scaleRange(yieldAdjustedK, 0.5);
    kSoilClass = 'Orta (20–30 kg/da)';
    kExplanation =
      kRange.max > 0
        ? 'Orta potasyum sınıfında azaltılmış (%50) takviye dozu yeterlidir.'
        : 'Orta potasyum sınıfında bu ürün için ek potasyum gübrelemesine gerek görülmez.';
  } else {
    kRange = { min: 0, max: 0 };
    kSoilClass = 'Yeterli / Zengin (≥30 kg/da)';
    kExplanation =
      'Toprak alınabilir potasyumu yeterlidir (≥30 kg/da); ek potasyumlu gübreleme gerekmez.';
  }

  const kBalance = computeBalanceStatus(
    kRange,
    appliedNpkSummary.potassiumPerDekarKg,
    { dataMissing: kMissing },
  );

  const nutrients: PureNutrientRecommendation[] = [
    {
      nutrient: 'N',
      label: 'Saf Azot (N)',
      soilClassLabel: nSoilClass,
      recommendedPerDekar: nRange,
      appliedPerDekar: appliedNpkSummary.nitrogenPerDekarKg,
      remainingPerDekar: nBalance.remaining,
      status: nBalance.status,
      explanation: nExplanation,
    },
    {
      nutrient: 'P2O5',
      label: 'Saf Fosfor (P₂O₅)',
      soilClassLabel: pSoilClass,
      recommendedPerDekar: pRange,
      appliedPerDekar: appliedNpkSummary.phosphorusPerDekarKg,
      remainingPerDekar: pBalance.remaining,
      status: pBalance.status,
      explanation: pExplanation,
    },
    {
      nutrient: 'K2O',
      label: 'Saf Potasyum (K₂O)',
      soilClassLabel: kSoilClass,
      recommendedPerDekar: kRange,
      appliedPerDekar: appliedNpkSummary.potassiumPerDekarKg,
      remainingPerDekar: kBalance.remaining,
      status: kBalance.status,
      explanation: kExplanation,
    },
  ];

  // ==================== 4. AŞAMALI & İNTERAKTİF UYGULAMA TAKVİMİ ====================
  const applicationSteps: ApplicationStepPlan[] = [];
  const ph = analysis.ph;
  const znValue = readMicroElementValue(analysis.microElements, 'Zn');
  const hasLowZn = znValue !== undefined && znValue < 0.8;
  const hasLowSulfur = analysis.sulfurPpm !== undefined && analysis.sulfurPpm < 15;

  let remN = { ...nBalance.remaining };
  const remP = { ...pBalance.remaining };
  let remK = { ...kBalance.remaining };
  let stepCounter = 0;

  // --- ADIM 1: EKİM / TABAN (veya KURULU YONCA BAKIM) GÜBRESİ ---
  const needsBaseStep =
    remP.max > 0.2 ||
    (profile.isLegume && !isPerennialMaintenance && remN.max > 0.2) ||
    (isPaddyRice && remN.max > 0.4);

  if (needsBaseStep) {
    stepCounter += 1;

    let defaultBaseId: string;
    if (remP.max > 0.2) {
      if (isPerennialMaintenance) {
        // Kurulu yonca bakım yılında azot verilmez -> azotsuz TSP (%43 P₂O₅)
        defaultBaseId = 'tsp';
      } else if (profile.isLegume && nBalance.remaining.max <= 0.2) {
        defaultBaseId = 'tsp';
      } else if (
        !profile.isLegume &&
        profile.applicationScheduleType === 'cereal_split' &&
        remN.max >= 10 &&
        remP.max <= 7
      ) {
        defaultBaseId = hasLowZn ? '20-20-0-zn' : '20-20-0';
      } else if (
        !profile.isLegume &&
        profile.applicationScheduleType === 'canola_split' &&
        remN.max >= 10 &&
        remP.max <= 8
      ) {
        defaultBaseId = hasLowSulfur
          ? '20-20-0-so3'
          : hasLowZn
            ? '20-20-0-zn'
            : '20-20-0';
      } else if (
        !profile.isLegume &&
        hasLowSulfur &&
        remN.max >= 8 &&
        remP.max <= 7
      ) {
        defaultBaseId = '20-20-0-so3';
      } else if (hasLowZn && !profile.isLegume && remP.max <= 7) {
        defaultBaseId = '20-20-0-zn';
      } else {
        defaultBaseId = 'dap';
      }
    } else if (isPaddyRice) {
      // Fosfor yeterli olsa bile çeltikte azotun ~1/3'ü ekim öncesi kuru toprağa Amonyum Sülfat olarak karıştırılır
      defaultBaseId = 'amonyum-sulfat';
    } else {
      // Baklagil starter azotu (fosfor yeterli/yüksek -> kesinlikle DAP değil, pH'a uygun saf azot!)
      defaultBaseId =
        ph !== undefined && ph > 7.5
          ? 'amonyum-sulfat'
          : ph !== undefined && ph < 6.0
            ? 'can-26'
            : 'ure';
    }

    const baseFert =
      findCommercialFertilizer(selectedFertilizers?.base) ??
      findCommercialFertilizer(defaultBaseId)!;

    let perDekarKg: NutrientRange = { min: 0, max: 0 };
    let warning: string | undefined;
    let warningSeverity: 'critical' | 'warning' | undefined;
    let rationale = baseFert.shortNote;

    if (remP.max > 0.2) {
      if (baseFert.pPercent > 0) {
        perDekarKg = {
          min: round1(remP.min / (baseFert.pPercent / 100)),
          max: round1(remP.max / (baseFert.pPercent / 100)),
        };
        const previewSupplied = suppliedNutrientsFromProduct(perDekarKg, baseFert);
        rationale = `Kalan ${formatRangeText(remP)} kg/da saf P₂O₅ ihtiyacını karşılar.${baseFert.nPercent > 0 ? ` İçerdiği %${baseFert.nPercent} saf azot sonraki üst gübre adımlarından otomatik düşülmüştür.` : ''}${baseFert.kPercent > 0 ? ` İçerdiği %${baseFert.kPercent} K₂O potasyum ihtiyacından düşülmüştür.` : ''}`;

        if (isPerennialMaintenance && baseFert.nPercent > 0) {
          warning = `Dikkat: Kurulu yonca (bakım yılı) kendi azotunu bağladığından azot içeren ${baseFert.name} yabancı ot rekabetini artırır. Azotsuz TSP (%43 P₂O₅) tercih etmeniz önerilir.`;
          warningSeverity = 'warning';
        } else if (
          profile.isLegume &&
          !isPerennialMaintenance &&
          previewSupplied.n.max > remN.max + 1.5
        ) {
          warning = `Dikkat: Seçtiğiniz ${baseFert.name} bu dozda ${formatRangeText(previewSupplied.n)} kg/da saf azot verir; baklagillerde yüksek başlangıç azotu kök yumrucuklarında (Rhizobium) biyolojik azot fiksasyonunu baskılayabilir. DAP (18-46-0), MAP veya TSP (%43 P₂O₅) tercih etmeniz önerilir.`;
          warningSeverity = 'warning';
        } else if (
          !profile.isLegume &&
          previewSupplied.n.min > remN.max + 1.5
        ) {
          warning = `Dikkat: Seçtiğiniz ${baseFert.name} fosfor ihtiyacını karşılarken hedef azot sınırının üzerinde (${formatRangeText(previewSupplied.n)} kg/da saf N) azot uygular. Daha düşük azotlu DAP (18-46-0), MAP (12-61-0) veya TSP (%43 P₂O₅) tercih edebilirsiniz.`;
          warningSeverity = 'warning';
        }
      } else if (baseFert.nPercent > 0) {
        // Kullanıcı tabanda Üre/CAN/AS gibi fosforsuz azotlu gübre seçti!
        const starterShare = profile.isLegume ? 1.0 : 0.33;
        const targetStarterN = scaleRange(remN, starterShare);
        perDekarKg = {
          min: round1(targetStarterN.min / (baseFert.nPercent / 100)),
          max: round1(targetStarterN.max / (baseFert.nPercent / 100)),
        };
        if (isPaddyRice && baseFert.containsNitrate) {
          warning = `KRİTİK UYARI (Denitrifikasyon & Eksik Fosfor): Çeltikte nitrat (NO₃⁻) içeren ${baseFert.name} su altında gaz hâline geçerek (%50–80) kaybolur; ayrıca fosfor (P₂O₅) içermez! Tabanda DAP (18-46-0) veya 20-20-0, azot takviyesinde ise Amonyum Sülfat (%21 N) tercih edilmelidir.`;
          warningSeverity = 'critical';
        } else {
          warning = `Dikkat: Seçtiğiniz ${baseFert.name} fosfor (P₂O₅) içermez! Topraktaki kalan ${formatRangeText(remP)} kg/da saf fosfor ihtiyacını karşılamaz; aşağıdaki miktar yalnızca taban başlangıç azotu payına göre hesaplanmıştır. Fosfor için 20-20-0, DAP (18-46-0), 15-15-15 veya TSP tercih edilmelidir.`;
          warningSeverity = 'warning';
        }
        rationale = `Taban başlangıç azotu payı (${formatRangeText(targetStarterN)} kg/da saf N) baz alınarak hesaplanmıştır.`;
      } else if (baseFert.kPercent > 0 && remK.max > 0.2) {
        perDekarKg = {
          min: round1(remK.min / (baseFert.kPercent / 100)),
          max: round1(remK.max / (baseFert.kPercent / 100)),
        };
        warning = `Dikkat: Seçtiğiniz ${baseFert.name} fosfor (P₂O₅) ve azot (N) içermez; yalnızca kalan potasyum ihtiyacına göre hesaplanmıştır.`;
        warningSeverity = 'warning';
      } else {
        warning = `Dikkat: Seçtiğiniz ${baseFert.name} taban için gereken fosfor (P₂O₅) besinini içermez.`;
        warningSeverity = 'warning';
      }
    } else if (remN.max > 0.2) {
      // Fosfor yeterli/yüksek -> Baklagil starter azotu veya Çeltik ekim öncesi taban azotu (~%34)
      const targetBaseN = isPaddyRice ? scaleRange(remN, 0.34) : remN;
      if (baseFert.nPercent > 0) {
        perDekarKg = {
          min: round1(targetBaseN.min / (baseFert.nPercent / 100)),
          max: round1(targetBaseN.max / (baseFert.nPercent / 100)),
        };
        const previewSupplied = suppliedNutrientsFromProduct(perDekarKg, baseFert);
        rationale = isPaddyRice
          ? `Toprak fosforu yeterli olduğundan ekim öncesi kuru toprağa karıştırılacak taban azotu payını (${formatRangeText(targetBaseN)} kg/da saf N) karşılar.`
          : `Toprak fosforu yeterli olduğundan ek fosfor vermeden kalan ${formatRangeText(targetBaseN)} kg/da başlangıç (starter) azotu ihtiyacını karşılar.`;

        if (isPaddyRice && baseFert.containsNitrate) {
          warning = `KRİTİK UYARI (Denitrifikasyon Riski): Çeltik su altı (anaerobik) tava koşullarında yetiştirildiğinden nitrat (NO₃⁻) içeren ${baseFert.name} hızla gaz hâline geçerek (%50–80 kayıp) uçar ve yıkanır. Çeltikte kesinlikle Amonyum Sülfat (%21 N) veya Üre (%46 N) seçilmelidir.`;
          warningSeverity = 'critical';
        } else if (baseFert.pPercent > 0) {
          warning = `Dikkat: Toprak fosforu yeterli/çok yüksek olduğundan ek fosfor gerekmez; seçtiğiniz ${baseFert.name} gereksiz yere ${formatRangeText(previewSupplied.p)} kg/da saf P₂O₅ uygulayarak çinko alımını baskılayabilir. Saf azot kaynağı (Amonyum Sülfat, Üre veya CAN) seçmeniz önerilir.`;
          warningSeverity = 'warning';
        }
      } else {
        warning = `Dikkat: Seçtiğiniz ${baseFert.name} azot (N) içermez.`;
        warningSeverity = 'warning';
      }
    }

    const supplied = suppliedNutrientsFromProduct(perDekarKg, baseFert);
    const { totalFieldKg, bags50Kg } = computeTotalsAndBags(perDekarKg, areaDekar);

    const baseTitle = isPaddyRice
      ? 'Ekim Öncesi (Taban Gübresi — Tava Hazırlığı)'
      : isOrchardPerennial
        ? 'Kış Sonu / İlkbahar Uyanışı (Taban — Taç İzdüşümü)'
        : isPerennialMaintenance
          ? `İlkbahar Bakım Gübresi (Kurulu ${profile.name})`
          : isPerennialLegume
            ? 'Tesis Ekim Öncesi (Taban Gübresi)'
            : 'Ekim (Taban Gübresi)';

    const baseTimingLabel = isPaddyRice
      ? 'Ekim öncesi kuru toprağa karıştırarak (tava suyu verilmeden önce)'
      : isOrchardPerennial
        ? 'Şubat–Mart uyanış öncesi taç izdüşümüne toprağa karıştırarak'
        : isPerennialMaintenance
          ? 'İlkbahar uyanışı öncesi veya ilk biçim sonrası yüzeyden'
          : isPerennialLegume
            ? `${profile.name} tesisi öncesi derin toprağa karıştırarak`
            : 'Ekimle birlikte / toprağa karıştırarak';

    applicationSteps.push({
      stepId: 'base',
      stepNumber: stepCounter,
      title: baseTitle,
      timingLabel: baseTimingLabel,
      primaryTargetNutrient: remP.max > 0.2 ? 'P2O5' : 'N',
      defaultFertilizerId: defaultBaseId,
      selectedFertilizerId: baseFert.id,
      fertilizerName: baseFert.name,
      formulaLabel: baseFert.formulaLabel,
      perDekarKg,
      totalFieldKg,
      bags50Kg,
      suppliedPureN: supplied.n,
      suppliedPureP: supplied.p,
      suppliedPureK: supplied.k,
      rationale,
      warning,
      warningSeverity,
    });

    remN = subtractRangesFloorZero(remN, supplied.n);
    remK = subtractRangesFloorZero(remK, supplied.k);
  }

  // --- ADIM 2 & 3: ÜRÜNE ÖZEL ÜST GÜBRELEME TAKVİMİ (KALAN SAF AZOT) ---
  if (!profile.isLegume && remN.max > 0.4) {
    const buildTopStep = (params: {
      stepId: 'top1' | 'top2';
      title: string;
      timingLabel: string;
      targetN: NutrientRange;
      defaultFertId: string;
      selectedId?: string;
    }) => {
      stepCounter += 1;
      const fert =
        findCommercialFertilizer(params.selectedId) ??
        findCommercialFertilizer(params.defaultFertId)!;

      let perDekarKg: NutrientRange = { min: 0, max: 0 };
      let warning: string | undefined;
      let warningSeverity: 'critical' | 'warning' | undefined;
      let rationale = fert.shortNote;

      if (fert.nPercent > 0) {
        perDekarKg = {
          min: round1(params.targetN.min / (fert.nPercent / 100)),
          max: round1(params.targetN.max / (fert.nPercent / 100)),
        };
        rationale = `Bu dönem için hedeflenen ${formatRangeText(params.targetN)} kg/da saf azot ihtiyacını karşılar. ${fert.shortNote}`;

        if (isPaddyRice && fert.containsNitrate) {
          warning = `KRİTİK UYARI (Denitrifikasyon Riski): Çeltik su altı (anaerobik) tava koşullarında yetiştirildiğinden nitrat (NO₃⁻) içeren ${fert.name} hızla gaz hâline geçerek (%50–80 kayıp) uçar ve yıkanır. Çeltikte kesinlikle nitratlı gübre yerine Amonyum Sülfat (%21 N) veya Üre (%46 N) kullanılmalıdır.`;
          warningSeverity = 'critical';
        } else if (isPaddyRice && fert.id === 'ure' && (hasLowZn || (ph !== undefined && ph > 7.5))) {
          warning = `Çeltikte su altı koşullarda Üre geçici olarak kök bölgesi pH değerini yükseltip çinko alımını azaltabilir; Amonyum Sülfat (%21 N) birinci tercihtir.`;
          warningSeverity = 'warning';
        } else if (fert.id === 'ure' && ph !== undefined && ph > 7.5) {
          warning = `Toprak pH değeri ${ph.toLocaleString('tr-TR')} (alkali) olduğundan yüzeyde amonyak uçma kaybını önlemek için Üre yağış/sulama öncesinde uygulanmalıdır.`;
          warningSeverity = 'warning';
        } else if (fert.id === 'can-26' && ph !== undefined && ph > 7.8) {
          warning = `Toprak pH değeri ${ph.toLocaleString('tr-TR')} (alkali) olduğundan kalsiyum içerikli (alkali etkili) CAN %26 yerine asidik karakterli Amonyum Sülfat (%21 N) veya yağış öncesi Üre tercih edilmesi önerilir.`;
          warningSeverity = 'warning';
        } else if (fert.pPercent > 0) {
          warning = `${fert.name} fosfor içeren bir taban kompozesidir; üst gübrelemede fosfor toprak yüzeyinde hareketsiz kaldığından saf azotlu gübreler (${isPaddyRice ? 'Amonyum Sülfat, Üre' : 'Üre, CAN %26, Amonyum Sülfat'}) daha etkilidir.`;
          warningSeverity = 'warning';
        }
      } else {
        warning = `Dikkat: Seçtiğiniz ${fert.name} azot (N) içermez! Bu adımın azot ihtiyacını karşılamak için ${isPaddyRice ? 'Amonyum Sülfat (%21) veya Üre (%46)' : 'Üre (%46), CAN (%26), Amonyum Sülfat (%21) veya AN (%33)'} seçin.`;
        warningSeverity = 'warning';
      }

      const supplied = suppliedNutrientsFromProduct(perDekarKg, fert);
      const { totalFieldKg, bags50Kg } = computeTotalsAndBags(perDekarKg, areaDekar);

      applicationSteps.push({
        stepId: params.stepId,
        stepNumber: stepCounter,
        title: params.title,
        timingLabel: params.timingLabel,
        primaryTargetNutrient: 'N',
        defaultFertilizerId: params.defaultFertId,
        selectedFertilizerId: fert.id,
        fertilizerName: fert.name,
        formulaLabel: fert.formulaLabel,
        perDekarKg,
        totalFieldKg,
        bags50Kg,
        suppliedPureN: supplied.n,
        suppliedPureP: supplied.p,
        suppliedPureK: supplied.k,
        rationale,
        warning,
        warningSeverity,
      });
    };

    const defaultTopByPh =
      ph !== undefined && ph > 7.5
        ? 'amonyum-sulfat'
        : ph !== undefined && ph < 6.0
          ? 'can-26'
          : 'ure';

    // pH > 7.5 alkali topraklarda alkalileştirici CAN %26 yerine Amonyum Sülfat seçilir
    const defaultFastTopByPh =
      ph !== undefined && ph > 7.5 ? 'amonyum-sulfat' : 'can-26';

    switch (profile.applicationScheduleType) {
      case 'paddy_rice_split': {
        if (remN.max >= 5.0) {
          const top1TargetN = scaleRange(remN, 0.5);
          const top2TargetN = subtractRangesFloorZero(remN, top1TargetN);
          buildTopStep({
            stepId: 'top1',
            title: '1. Üst Gübre (Kardeşlenme Dönemi)',
            timingLabel:
              'Ekimden ~25–35 gün sonra kardeşlenme başlangıcında — tava suyu kontrolüyle (kalan azotun %50’si)',
            targetN: top1TargetN,
            defaultFertId: 'amonyum-sulfat',
            selectedId: selectedFertilizers?.top1,
          });
          buildTopStep({
            stepId: 'top2',
            title: '2. Üst Gübre (Salkım / Başak Taslağı Dönemi)',
            timingLabel:
              'Ekimden ~55–60 gün sonra salkım oluşumu başlangıcında (kalan azotun %50’si)',
            targetN: top2TargetN,
            defaultFertId: 'amonyum-sulfat',
            selectedId: selectedFertilizers?.top2,
          });
        } else {
          buildTopStep({
            stepId: 'top1',
            title: 'Üst Gübre (Kardeşlenme Dönemi)',
            timingLabel:
              'Kardeşlenme başlangıcı — çeltikte yalnızca amonyum/üre formu kullanın (nitrat kullanmayın)',
            targetN: remN,
            defaultFertId: 'amonyum-sulfat',
            selectedId: selectedFertilizers?.top1,
          });
        }
        break;
      }

      case 'canola_split': {
        // Kanola yüksek kükürt (3–5 kg/da S) ister -> 1. üst gübrede Amonyum Sülfat (%21 N · %24 S) öncelikli
        const defaultCanolaTop1 =
          ph !== undefined && ph < 5.8 ? 'can-26' : 'amonyum-sulfat';
        if (remN.max >= 5.0) {
          const top1TargetN = scaleRange(remN, 0.55);
          const top2TargetN = subtractRangesFloorZero(remN, top1TargetN);
          buildTopStep({
            stepId: 'top1',
            title: '1. Üst Gübre (Şubat Sonu–Mart / Rozet & İlkbahar Uyanışı)',
            timingLabel:
              'İlkbahar uyanışı başlangıcı — azot + kükürt (S) desteği (kalan azotun %55’i)',
            targetN: top1TargetN,
            defaultFertId: defaultCanolaTop1,
            selectedId: selectedFertilizers?.top1,
          });
          buildTopStep({
            stepId: 'top2',
            title: '2. Üst Gübre (Mart Sonu–Nisan / Sapa Kalkma & Tomurcuklanma Öncesi)',
            timingLabel:
              'Sapa kalkma ve tomurcuklanma öncesi — kapsül/yağ oluşumu (kalan azotun %45’i)',
            targetN: top2TargetN,
            defaultFertId: defaultFastTopByPh,
            selectedId: selectedFertilizers?.top2,
          });
        } else {
          buildTopStep({
            stepId: 'top1',
            title: 'Üst Gübre (Rozet / İlkbahar Uyanışı)',
            timingLabel: 'İlkbahar uyanışı — kükürt + azot desteği için yağış öncesinde',
            targetN: remN,
            defaultFertId: defaultCanolaTop1,
            selectedId: selectedFertilizers?.top1,
          });
        }
        break;
      }

      case 'cereal_split': {
        if (!isMaltBarley && remN.max >= 6.0) {
          const top1TargetN = scaleRange(remN, 0.55);
          const top2TargetN = subtractRangesFloorZero(remN, top1TargetN);
          const defaultTop1Id = ph !== undefined && ph < 5.8 ? 'can-26' : 'ure';

          buildTopStep({
            stepId: 'top1',
            title: '1. Üst Gübre (Şubat–Mart / Kardeşlenme)',
            timingLabel:
              'Kardeşlenme başlangıcı — yağış öncesinde (kalan azotun %55’i)',
            targetN: top1TargetN,
            defaultFertId: defaultTop1Id,
            selectedId: selectedFertilizers?.top1,
          });
          buildTopStep({
            stepId: 'top2',
            title: '2. Üst Gübre (Mart Sonu–Nisan / Sapa Kalkma)',
            timingLabel:
              'Sapa kalkma dönemi — hızlı alım ve dane dolumu (kalan azotun %45’i)',
            targetN: top2TargetN,
            defaultFertId: defaultFastTopByPh,
            selectedId: selectedFertilizers?.top2,
          });
        } else {
          buildTopStep({
            stepId: 'top1',
            title: isMaltBarley
              ? 'Üst Gübre (Erken Kardeşlenme — Maltlık Arpa)'
              : 'Üst Gübre (Kardeşlenme / Sapa Kalkma)',
            timingLabel: isMaltBarley
              ? 'Protein yükselmesini önlemek için geç sapa kalkma azotundan kaçının; tamamını erken kardeşlenmede uygulayın'
              : 'Kardeşlenme–sapa kalkma dönemi — yağış öncesinde',
            targetN: remN,
            defaultFertId: defaultTopByPh,
            selectedId: selectedFertilizers?.top1,
          });
        }
        break;
      }

      case 'maize_split': {
        if (remN.max >= 6.0) {
          const top1TargetN = scaleRange(remN, 0.55);
          const top2TargetN = subtractRangesFloorZero(remN, top1TargetN);
          buildTopStep({
            stepId: 'top1',
            title: '1. Üst Gübre (40–50 cm Boy / V6–V8 Ara Çapa)',
            timingLabel:
              'Ara çapa ve sulama öncesi — damla sulamada fertigasyonla haftalık bölünebilir (kalan azotun %55’i)',
            targetN: top1TargetN,
            defaultFertId: defaultTopByPh,
            selectedId: selectedFertilizers?.top1,
          });
          buildTopStep({
            stepId: 'top2',
            title: '2. Üst Gübre (Püskül Çıkarma Öncesi / V10–V12)',
            timingLabel:
              'Püskül öncesi sulama / fertigasyon ile — koçan ve dane dolumu (kalan azotun %45’i)',
            targetN: top2TargetN,
            defaultFertId: ph !== undefined && ph > 7.5 ? 'amonyum-sulfat' : 'ure',
            selectedId: selectedFertilizers?.top2,
          });
        } else {
          buildTopStep({
            stepId: 'top1',
            title: 'Üst Gübre (40–50 cm Boy / Ara Çapa)',
            timingLabel: 'Ara çapa ve sulama öncesi',
            targetN: remN,
            defaultFertId: defaultTopByPh,
            selectedId: selectedFertilizers?.top1,
          });
        }
        break;
      }

      case 'beet_split': {
        if (remN.max >= 5.0) {
          const top1TargetN = scaleRange(remN, 0.55);
          const top2TargetN = subtractRangesFloorZero(remN, top1TargetN);
          buildTopStep({
            stepId: 'top1',
            title: '1. Üst Gübre (Tekleme / İlk Çapa Dönemi)',
            timingLabel:
              'Çıkış ve tekleme sonrası ilk ara çapa / sulama öncesi (kalan azotun %55’i)',
            targetN: top1TargetN,
            defaultFertId: defaultTopByPh,
            selectedId: selectedFertilizers?.top1,
          });
          buildTopStep({
            stepId: 'top2',
            title: '2. Üst Gübre (Sıra Kapama / Boğaz Doldurma Öncesi)',
            timingLabel:
              'Polar (şeker) kaybını önlemek için hasattan en az 8–10 hafta önce tamamlanmalıdır (kalan azotun %45’i)',
            targetN: top2TargetN,
            defaultFertId: defaultFastTopByPh,
            selectedId: selectedFertilizers?.top2,
          });
        } else {
          buildTopStep({
            stepId: 'top1',
            title: 'Üst Gübre (Tekleme / İlk Çapa)',
            timingLabel:
              'Hasattan en az 8–10 hafta önce (polar koruması için geç azot verilmeden) uygulanmalıdır',
            targetN: remN,
            defaultFertId: defaultTopByPh,
            selectedId: selectedFertilizers?.top1,
          });
        }
        break;
      }

      case 'cotton_split': {
        if (remN.max >= 5.0) {
          const top1TargetN = scaleRange(remN, 0.55);
          const top2TargetN = subtractRangesFloorZero(remN, top1TargetN);
          buildTopStep({
            stepId: 'top1',
            title: '1. Üst Gübre (Taraklanma Başlangıcı / İlk Sulama)',
            timingLabel:
              'Taraklanma başlangıcı ilk sulama öncesi (kalan azotun %55’i)',
            targetN: top1TargetN,
            defaultFertId: defaultTopByPh,
            selectedId: selectedFertilizers?.top1,
          });
          buildTopStep({
            stepId: 'top2',
            title: '2. Üst Gübre (Çiçeklenme Başlangıcı)',
            timingLabel:
              'Çiçeklenme başlangıcı sulama öncesi — geç azot koza açımını geciktirir (kalan azotun %45’i)',
            targetN: top2TargetN,
            defaultFertId: defaultFastTopByPh,
            selectedId: selectedFertilizers?.top2,
          });
        } else {
          buildTopStep({
            stepId: 'top1',
            title: 'Üst Gübre (Taraklanma / İlk Sulama)',
            timingLabel: 'Taraklanma dönemi ilk sulama öncesi',
            targetN: remN,
            defaultFertId: defaultTopByPh,
            selectedId: selectedFertilizers?.top1,
          });
        }
        break;
      }

      case 'potato_split': {
        if (remN.max >= 5.0) {
          const top1TargetN = scaleRange(remN, 0.55);
          const top2TargetN = subtractRangesFloorZero(remN, top1TargetN);
          buildTopStep({
            stepId: 'top1',
            title: '1. Üst Gübre (Çıkış Sonrası / Boğaz Doldurma)',
            timingLabel:
              'Bitkiler 15–20 cm boydayken boğaz doldurma ve sulama öncesi (kalan azotun %55’i)',
            targetN: top1TargetN,
            defaultFertId: defaultTopByPh,
            selectedId: selectedFertilizers?.top1,
          });
          buildTopStep({
            stepId: 'top2',
            title: '2. Üst Gübre (Yumru Bağlama / İrileşme Başlangıcı)',
            timingLabel:
              'Yumru irileşmesi başlangıcında sulama/fertigasyon ile — geç aşırı azot yumru kalitesini düşürür (kalan azotun %45’i)',
            targetN: top2TargetN,
            defaultFertId: defaultFastTopByPh,
            selectedId: selectedFertilizers?.top2,
          });
        } else {
          buildTopStep({
            stepId: 'top1',
            title: 'Üst Gübre (Boğaz Doldurma)',
            timingLabel: 'Boğaz doldurma ve sulama öncesi',
            targetN: remN,
            defaultFertId: defaultTopByPh,
            selectedId: selectedFertilizers?.top1,
          });
        }
        break;
      }

      case 'vegetable_split': {
        const isOnion = profile.id === 'sogan';
        if (remN.max >= 5.0) {
          const top1TargetN = scaleRange(remN, 0.55);
          const top2TargetN = subtractRangesFloorZero(remN, top1TargetN);
          buildTopStep({
            stepId: 'top1',
            title: isOnion
              ? '1. Üst Gübre (3–4 Yaprak / İlk Çapa Dönemi)'
              : '1. Üst Gübre (Fide Tutumu / Çiçeklenme Başlangıcı)',
            timingLabel: isOnion
              ? 'Kükürt + azot desteği için Amonyum Sülfat önceliklidir (kalan azotun %55’i)'
              : 'İlk çapa / damla fertigasyon başlangıcı (kalan azotun %55’i)',
            targetN: top1TargetN,
            defaultFertId: isOnion
              ? ph !== undefined && ph < 5.8
                ? 'can-26'
                : 'amonyum-sulfat'
              : defaultTopByPh,
            selectedId: selectedFertilizers?.top1,
          });
          buildTopStep({
            stepId: 'top2',
            title: isOnion
              ? '2. Üst Gübre (Baş Bağlama Başlangıcı)'
              : '2. Üst Gübre (Meyve Tutumu & İrileşme / Fertigasyon)',
            timingLabel: isOnion
              ? 'Depolama ömrünü korumak için baş irileşme sonunda azot kesilmelidir (kalan azotun %45’i)'
              : 'Damla sulama ile haftalık bölünerek; çiçek burnu çürüklüğüne karşı Kalsiyum Nitrat değerlendirilebilir (kalan azotun %45’i)',
            targetN: top2TargetN,
            defaultFertId: defaultFastTopByPh,
            selectedId: selectedFertilizers?.top2,
          });
        } else {
          buildTopStep({
            stepId: 'top1',
            title: isOnion ? 'Üst Gübre (Erken Gelişim)' : 'Üst Gübre (Meyve Tutumu)',
            timingLabel: 'Sulama / fertigasyon öncesi',
            targetN: remN,
            defaultFertId: defaultTopByPh,
            selectedId: selectedFertilizers?.top1,
          });
        }
        break;
      }

      case 'orchard_perennial': {
        if (remN.max >= 5.0) {
          const top1TargetN = scaleRange(remN, 0.55);
          const top2TargetN = subtractRangesFloorZero(remN, top1TargetN);
          buildTopStep({
            stepId: 'top1',
            title: '1. Üst Gübre (İlkbahar Sürgün & Çiçeklenme Öncesi)',
            timingLabel:
              'Mart–Nisan döneminde taç izdüşümüne / damla sulama ile (kalan azotun %55’i)',
            targetN: top1TargetN,
            defaultFertId: defaultTopByPh,
            selectedId: selectedFertilizers?.top1,
          });
          buildTopStep({
            stepId: 'top2',
            title: '2. Üst Gübre (Meyve Tutumu / İrileşme Dönemi)',
            timingLabel:
              'Mayıs–Haziran meyve tutumu sonrası — hasada yakın geç azot meyve kalitesini ve kışa hazırlığı bozar (kalan azotun %45’i)',
            targetN: top2TargetN,
            defaultFertId: defaultFastTopByPh,
            selectedId: selectedFertilizers?.top2,
          });
        } else {
          buildTopStep({
            stepId: 'top1',
            title: 'Üst Gübre (İlkbahar Sürgün & Meyve Tutumu)',
            timingLabel: 'İlkbahar uyanışı sonrası taç izdüşümüne / sulama öncesi',
            targetN: remN,
            defaultFertId: defaultTopByPh,
            selectedId: selectedFertilizers?.top1,
          });
        }
        break;
      }

      case 'sunflower_split':
      default: {
        buildTopStep({
          stepId: 'top1',
          title:
            irrigationMode === 'dry'
              ? 'Üst Gübre (4–6 Yapraklı Dönem / Ara Çapa)'
              : 'Üst Gübre (4–6 Yapraklı Dönem / İlk Çapa & Sulama Öncesi)',
          timingLabel:
            irrigationMode === 'dry'
              ? 'Yağış öncesinde ara çapa ile toprağa karıştırarak (kurak şartlarda geç üst gübre çalışmaz; tav yoksa ekimle birlikte verilmesi tercih edilir)'
              : '4–6 yapraklı dönemde ara çapa ve ilk sulama öncesi (yüksek dozlarda tabla oluşumu öncesi ikiye bölünebilir)',
          targetN: remN,
          defaultFertId: defaultTopByPh,
          selectedId: selectedFertilizers?.top1,
        });
        break;
      }
    }
  }

  // --- ADIM: POTASYUM TAKVİYESİ ---
  if (remK.max > 0.3) {
    stepCounter += 1;
    const defaultKId = 'potasyum-sulfat';
    const kFert =
      findCommercialFertilizer(selectedFertilizers?.potassium) ??
      findCommercialFertilizer(defaultKId)!;

    let perDekarKg: NutrientRange = { min: 0, max: 0 };
    let warning: string | undefined;
    let warningSeverity: 'critical' | 'warning' | undefined;
    let rationale = kFert.shortNote;

    if (kFert.kPercent > 0) {
      perDekarKg = {
        min: round1(remK.min / (kFert.kPercent / 100)),
        max: round1(remK.max / (kFert.kPercent / 100)),
      };
      rationale = `Kalan ${formatRangeText(remK)} kg/da saf K₂O ihtiyacını karşılar. ${kFert.shortNote}`;

      if (profile.chlorideSensitive && kFert.containsChloride) {
        warning = `KRİTİK UYARI (Klor Hassasiyeti): ${profile.name} klorüre (Cl⁻) hassastır! Seçtiğiniz ${kFert.name} yumru/meyve kalitesini (nişasta, şeker, aroma) ve verimi düşürür. Klorsuz Potasyum Sülfat (%50 K₂O) tercih etmeniz önerilir.`;
        warningSeverity = 'critical';
      } else if ((kFert.nPercent > 0 || kFert.pPercent > 0) && applicationSteps.length > 0) {
        // Önceki adımlar varken burada 15-15-15 gibi N+P içeren kompoze seçilirse çift besin uyarısı
        warning = `Dikkat: Seçtiğiniz ${kFert.name} ek azot ve fosfor içerdiğinden diğer adımlarla birlikte çift/fazla besin uygulamasına yol açar. Potasyumu taban adımında 15-15-15 seçerek tek seferde vermeniz veya bu adımda Potasyum Sülfat (%50 K₂O) kullanmanız önerilir.`;
        warningSeverity = 'warning';
      }
    } else {
      warning = `Dikkat: Seçtiğiniz ${kFert.name} potasyum (K₂O) içermez! Potasyum Sülfat (%50 K₂O) seçmeniz önerilir.`;
      warningSeverity = 'warning';
    }

    const supplied = suppliedNutrientsFromProduct(perDekarKg, kFert);
    const { totalFieldKg, bags50Kg } = computeTotalsAndBags(perDekarKg, areaDekar);

    applicationSteps.push({
      stepId: 'potassium',
      stepNumber: stepCounter,
      title: isPerennialMaintenance
        ? 'Potasyum Bakım Takviyesi (Kurulu Yonca)'
        : 'Potasyum Takviyesi (Ekim Öncesi / Taban)',
      timingLabel: isPerennialMaintenance
        ? 'İlkbahar uyanışı veya biçim sonrası yüzeyden / sulama ile'
        : 'Ekim öncesi toprağa karıştırarak',
      primaryTargetNutrient: 'K2O',
      defaultFertilizerId: defaultKId,
      selectedFertilizerId: kFert.id,
      fertilizerName: kFert.name,
      formulaLabel: kFert.formulaLabel,
      perDekarKg,
      totalFieldKg,
      bags50Kg,
      suppliedPureN: supplied.n,
      suppliedPureP: supplied.p,
      suppliedPureK: supplied.k,
      rationale,
      warning,
      warningSeverity,
      isOptional: remK.min === 0,
    });
  }

  // Toplam Program Saf Besin Bilançosu
  let suppliedN: NutrientRange = { min: 0, max: 0 };
  let suppliedP: NutrientRange = { min: 0, max: 0 };
  let suppliedK: NutrientRange = { min: 0, max: 0 };
  let suppliedMaxS = 0;

  for (const step of applicationSteps) {
    suppliedN = addRanges(suppliedN, step.suppliedPureN);
    suppliedP = addRanges(suppliedP, step.suppliedPureP);
    suppliedK = addRanges(suppliedK, step.suppliedPureK);
    const fertSpec = findCommercialFertilizer(step.selectedFertilizerId);
    if (fertSpec?.sulfurPercent) {
      suppliedMaxS += step.perDekarKg.max * (fertSpec.sulfurPercent / 100);
    }
  }

  const planTotals: FertilizerPlanTotals = {
    suppliedN,
    suppliedP,
    suppliedK,
    targetRemainingN: nBalance.remaining,
    targetRemainingP: pBalance.remaining,
    targetRemainingK: kBalance.remaining,
    unmetN:
      nBalance.remaining.max > 0.5 &&
      suppliedN.max < nBalance.remaining.max - 0.6,
    unmetP:
      pBalance.remaining.max > 0.3 &&
      suppliedP.max < pBalance.remaining.max - 0.4,
    unmetK:
      !kMissing &&
      kBalance.remaining.max > 0.3 &&
      suppliedK.max < kBalance.remaining.max - 0.4,
    overSuppliedN:
      nBalance.remaining.max <= 0.2
        ? suppliedN.max > 0.6
        : suppliedN.max > nBalance.remaining.max + 2.0 ||
          (profile.isLegume && suppliedN.max > nBalance.remaining.max + 1.5),
    overSuppliedP:
      pBalance.remaining.max <= 0.2
        ? suppliedP.max > 0.5
        : suppliedP.max > pBalance.remaining.max + 1.5,
    overSuppliedK:
      !kMissing &&
      (kBalance.remaining.max <= 0.2
        ? suppliedK.max > 0.5
        : suppliedK.max > kBalance.remaining.max + 2.0),
  };

  // ==================== ÜRÜNE ÖZEL MİKRO ELEMENT & BESLEME NOTLARI ====================
  if (profile.id === 'kanola') {
    if (suppliedMaxS < 2.5 && applicationSteps.length > 0) {
      amendmentAlerts.push({
        id: 'crop-canola-sulfur',
        severity: 'warning',
        title: 'Kanola — Kükürt (S) Eksikliği Riski',
        detail:
          'Kanola yüksek kükürt (3–5 kg/da saf S; N:S ≈ 5–7:1) talep eder. Seçili gübre programında yeterli kükürt bulunmuyor; 1. üst gübrede Amonyum Sülfat (%21 N · %24 S) veya kükürtlü kompoze tercih edilmesi verim ve yağ oranını korur.',
        source: 'TAGEM / TTAE Kanola Gübreleme Esasları',
      });
    }
    amendmentAlerts.push({
      id: 'crop-canola-boron',
      severity: 'info',
      title: 'Kanola — Bor (B) Takibi',
      detail:
        'Kanola tomurcuklanma ve çiçeklenme döneminde Bor (B) eksikliğine hassastır; kireçli ve düşük organik maddeli topraklarda sapa kalkma öncesi yapraktan Bor takviyesi değerlendirilmelidir.',
      source: 'TAGEM / TTAE Kanola Gübreleme Esasları',
    });
  } else if (profile.id === 'seker-pancari') {
    amendmentAlerts.push({
      id: 'crop-beet-polar-boron',
      severity: 'info',
      title: 'Şeker Pancarı — Polar (Şeker) Koruma & Bor (B) Hassasiyeti',
      detail:
        'Şeker oranının (polar) düşmemesi için azotlu gübreleme hasattan en az 8–10 hafta önce (Temmuz başı öncesi) tamamlanmalıdır. Öz çürüklüğüne karşı sıra kapama öncesi yapraktan Bor (B) takviyesi önerilir.',
      source: 'TAGEM / Türkşeker Şeker Pancarı Tarımı Esasları',
    });
  } else if (profile.id === 'aycicegi') {
    amendmentAlerts.push({
      id: 'crop-sunflower-boron',
      severity: 'info',
      title: 'Ayçiçeği — Bor (B) Hassasiyeti',
      detail:
        'Ayçiçeğinde tabla içi boş dane riskini azaltmak için özellikle kireçli topraklarda 6–8 yapraklı / yıldız tabla döneminde yapraktan Bor (B) uygulaması dane dolumu ve yağ oranını destekler.',
      source: 'TTAE (TAGEM) Ayçiçeği Gübreleme Esasları',
    });
  } else if (profile.id === 'pamuk') {
    amendmentAlerts.push({
      id: 'crop-cotton-boron',
      severity: 'info',
      title: 'Pamuk — Bor (B) & Koza Tutumu',
      detail:
        'Pamukta taraklanma–çiçeklenme döneminde Bor (B) eksikliği koza dökümünü artırır; geç dönem aşırı azot uygulaması ise obur büyümeye ve koza açımının gecikmesine yol açar.',
      source: 'TAGEM Pamuk Yetiştiriciliği Esasları',
    });
  } else if (profile.id === 'misir' || profile.id === 'silajlik-misir') {
    if (znValue === undefined) {
      amendmentAlerts.push({
        id: 'crop-maize-zinc',
        severity: 'info',
        title: `${profile.name} — Yüksek Çinko (Zn) Hassasiyeti`,
        detail:
          'Mısır çinko eksikliğine en duyarlı tarla bitkisidir. Toprak analizinde DTPA Çinko (Zn) girilmediyse çinkolu taban gübresi veya erken gelişim döneminde yapraktan çinko takviyesi değerlendirilmelidir.',
        source: 'Lindsay & Norvell (1978) / TAGEM',
      });
    }
  } else if (profile.id === 'celtik') {
    if (znValue === undefined) {
      amendmentAlerts.push({
        id: 'crop-rice-zinc-nitrate',
        severity: 'info',
        title: 'Çeltik — Çinko (Zn) Hassasiyeti & Nitrat Uyarısı',
        detail:
          'Su altı (tava) çeltik tarımında çinko eksikliği ("kızarıklık") sık görülür; DTPA Çinko takip edilmelidir. Azot kaynağında denitrifikasyon kaybı nedeniyle nitratlı gübreler (CAN/AN) kesinlikle kullanılmamalıdır.',
        source: 'TTAE (TAGEM) Çeltik Gübreleme Esasları',
      });
    }
  } else if (profile.id === 'soya') {
    amendmentAlerts.push({
      id: 'crop-soybean-rhizobium',
      severity: 'info',
      title: 'Soya — Rhizobium Bakteri Aşılaması',
      detail:
        'Önerilen düşük başlangıç (starter) azotu, tohumun uygun Bradyrhizobium japonicum bakterisiyle aşılandığı varsayımına dayanır. Aşılama yapılmayan tarlalarda azot ihtiyacı belirgin biçimde artar.',
      source: 'TAGEM Soya Yetiştiriciliği Esasları',
    });
  } else if (profile.id === 'patates') {
    amendmentAlerts.push({
      id: 'crop-potato-chloride-magnesium',
      severity: 'info',
      title: 'Patates — Klorsuz Potasyum & Yüksek K/Mg Dengesi',
      detail:
        'Patateste nişasta ve kuru madde kalitesi için mutlaka klorsuz Potasyum Sülfat (%50 K₂O) kullanın; yüksek potasyum dozlarında Magnezyum (Mg) noksanlığına karşı yapraktan/fertigasyonla Magnezyum Sülfat izlenmelidir.',
      source: 'TAGEM Patates Araştırma Enstitüsü (Niğde)',
    });
  } else if (profile.id === 'domates') {
    amendmentAlerts.push({
      id: 'crop-tomato-calcium',
      severity: 'info',
      title: 'Sanayi Domatesi — Kalsiyum (Ca) & Çiçek Burnu Çürüklüğü',
      detail:
        'Meyve tutumu döneminde düzensiz sulama ve kalsiyum taşınım eksikliği çiçek burnu çürüklüğüne yol açar; damla sulamada Kalsiyum Nitrat ve klorsuz Potasyum Sülfat tercih edilmelidir.',
      source: 'TAGEM Sanayi Domatesi Besleme Esasları',
    });
  } else if (profile.id === 'sogan') {
    if (suppliedMaxS < 2.0 && applicationSteps.length > 0) {
      amendmentAlerts.push({
        id: 'crop-onion-sulfur',
        severity: 'warning',
        title: 'Kuru Soğan — Kükürt (S) İhtiyacı',
        detail:
          'Soğan aroma ve depolama kalitesi için kükürt (2–4 kg/da saf S) ister. Amonyum Sülfat (%24 S), 20-20-0 + SO₃ veya Potasyum Sülfat kullanımı önerilir.',
        source: 'TAGEM Soğan Yetiştiriciliği Esasları',
      });
    }
  } else if (isOrchardPerennial) {
    amendmentAlerts.push({
      id: 'crop-orchard-reference',
      severity: 'info',
      title: `${profile.name} — Verim Çağı Bahçe Referansı & Yaprak Analizi`,
      detail:
        'Yukarıdaki değerler verim çağındaki tam kapalı bahçeler için dekar başı referans aralıklarıdır. Genç fidanlarda (1–4 yaş) doz %25–60 azaltılmalı; kesin mikro element (Bor, Çinko, Demir, Kalsiyum) programı yaz dönemi yaprak analiziyle doğrulanmalıdır.',
      source: 'TAGEM Meyvecilik ve Bağcılık Gübreleme Rehberi',
    });
  }

  if (isMaltBarley) {
    amendmentAlerts.push({
      id: 'crop-malt-barley-protein',
      severity: 'warning',
      title: 'Maltlık Arpa — Protein Sınırı (<%11,5) & Erken Azot',
      detail:
        'Biralık/maltlık arpada geç ve yüksek azot tane proteinini %11,5 üzerine çıkararak alım reddine yol açabilir. Toplam saf azot üst sınırı kısıtlanmış ve üst gübre erken kardeşlenmeye çekilmiştir.',
      source: 'TAGEM / TTAE Maltlık Arpa Yetiştiriciliği',
    });
  } else if (isDurumWheat) {
    amendmentAlerts.push({
      id: 'crop-durum-wheat-quality',
      severity: 'info',
      title: 'Makarnalık Buğday — Camsılık ve Protein Desteği',
      detail:
        'Makarnalık buğdayda 2. üst gübrenin (sapa kalkma) zamanında uygulanması ve yeterli kükürt (S) desteği tane camsılığı ve gluten kalitesini artırır.',
      source: 'TAGEM / TTAE Buğday Kalite Gübrelemesi',
    });
  }

  // Geriye dönük uyumluluk için commercialPlan dizisini koru
  const commercialPlan: CommercialFertilizerOption[] = [];
  let legacyDapOffsetMin = 0;
  let legacyDapOffsetMax = 0;
  if (pBalance.remaining.max > 0) {
    const dapOption = buildCommercialOption({
      stage: 'taban',
      stageLabel: 'Taban Gübresi (Fosfor + Başlangıç Azotu)',
      fertilizerName: 'DAP (18-46-0)',
      formulaLabel: '%18 N · %46 P₂O₅',
      pureRange: pBalance.remaining,
      nutrientFraction: 0.46,
      areaDekar,
      rationale:
        'Kalan saf P₂O₅ ihtiyacını karşılar. İçerdiği %18 saf azot üst gübre hesabından otomatik düşülmüştür.',
    });
    commercialPlan.push(dapOption);
    legacyDapOffsetMin = round1(dapOption.perDekarKg.min * 0.18);
    legacyDapOffsetMax = round1(dapOption.perDekarKg.max * 0.18);
  }
  const legacyNetN: NutrientRange = {
    min: round1(Math.max(0, nBalance.remaining.min - legacyDapOffsetMin)),
    max: round1(Math.max(0, nBalance.remaining.max - legacyDapOffsetMax)),
  };
  if (!profile.isLegume && legacyNetN.max > 0.3) {
    if (isPaddyRice) {
      commercialPlan.push(
        buildCommercialOption({
          stage: 'ust',
          stageLabel: 'Üst Gübre (Çeltik — Amonyum Formu Önceliği)',
          fertilizerName: 'Amonyum Sülfat (%21 N)',
          formulaLabel: '%21 N · %24 S (Su Altına Uygun)',
          pureRange: legacyNetN,
          nutrientFraction: 0.21,
          areaDekar,
          rationale:
            'Su altı çeltik tavalarında denitrifikasyon kaybını önlemek için amonyum formu tercih edilir.',
        }),
      );
      commercialPlan.push(
        buildCommercialOption({
          stage: 'ust',
          stageLabel: 'Alternatif Üst Gübre (Üre)',
          fertilizerName: 'Üre (%46 N)',
          formulaLabel: '%46 N',
          pureRange: legacyNetN,
          nutrientFraction: 0.46,
          areaDekar,
          rationale: 'Amonyum Sülfat bulunmadığında alternatif olarak bölünerek uygulanabilir.',
          isAlternative: true,
        }),
      );
    } else if (ph !== undefined && ph > 7.5) {
      commercialPlan.push(
        buildCommercialOption({
          stage: 'ust',
          stageLabel: 'Üst Gübre (pH > 7,5 Alkali Toprak Önceliği)',
          fertilizerName: 'Amonyum Sülfat (%21 N)',
          formulaLabel: '%21 N · %24 S (Asidik Karakterli)',
          pureRange: legacyNetN,
          nutrientFraction: 0.21,
          areaDekar,
          rationale: `Toprak pH değeri ${ph.toLocaleString('tr-TR')} (alkali) olduğundan asidik karakterli Amonyum Sülfat tercih edilir.`,
        }),
      );
      commercialPlan.push(
        buildCommercialOption({
          stage: 'ust',
          stageLabel: 'Alternatif Üst Gübre (Ekonomik Yoğun Azot)',
          fertilizerName: 'Üre (%46 N)',
          formulaLabel: '%46 N',
          pureRange: legacyNetN,
          nutrientFraction: 0.46,
          areaDekar,
          rationale: 'Yağış/sulama öncesinde uygulanmalıdır.',
          isAlternative: true,
        }),
      );
    } else if (ph !== undefined && ph < 6.0) {
      commercialPlan.push(
        buildCommercialOption({
          stage: 'ust',
          stageLabel: 'Üst Gübre (pH < 6,0 Asit Toprak Önceliği)',
          fertilizerName: 'CAN — Kalsiyum Amonyum Nitrat (%26 N)',
          formulaLabel: '%26 N · Kalsiyumlu',
          pureRange: legacyNetN,
          nutrientFraction: 0.26,
          areaDekar,
          rationale: `Toprak pH değeri ${ph.toLocaleString('tr-TR')} (asit) olduğundan CAN güvenlidir.`,
        }),
      );
    } else {
      commercialPlan.push(
        buildCommercialOption({
          stage: 'ust',
          stageLabel: 'Üst Gübre (Kalan Saf Azot)',
          fertilizerName: 'Üre (%46 N)',
          formulaLabel: '%46 N',
          pureRange: legacyNetN,
          nutrientFraction: 0.46,
          areaDekar,
          rationale: 'Nötr topraklarda yoğun azot sağlar.',
        }),
      );
      commercialPlan.push(
        buildCommercialOption({
          stage: 'ust',
          stageLabel: 'Alternatif Üst Gübre (Hızlı Etki)',
          fertilizerName: 'CAN (%26 N)',
          formulaLabel: '%26 N',
          pureRange: legacyNetN,
          nutrientFraction: 0.26,
          areaDekar,
          rationale: 'Sapa kalkma döneminde hızlı etki sağlar.',
          isAlternative: true,
        }),
      );
    }
  }
  if (kBalance.remaining.max > 0.3) {
    commercialPlan.push(
      buildCommercialOption({
        stage: 'potasyum',
        stageLabel: 'Potasyum Takviyesi (Klorsuz Form)',
        fertilizerName: 'Potasyum Sülfat (%50 K₂O)',
        formulaLabel: '%50 K₂O · %18 S',
        pureRange: kBalance.remaining,
        nutrientFraction: 0.5,
        areaDekar,
        rationale: 'Klorsuz ve sülfatlı formuyla saf K₂O sağlar.',
      }),
    );
  }

  return {
    cropName: profile.name,
    supportedCrop: true,
    irrigationMode,
    provinceName: provinceMeta?.name,
    drylandRainfallBand,
    yieldUnitLabel: profile.yieldUnitLabel,
    alfalfaStage: effectiveAlfalfaStage,
    referenceTargetYieldKgPerDekar: referenceTargetYield,
    effectiveTargetYieldKgPerDekar: effectiveTargetYield,
    yieldScaleFactor,
    irrigationMismatchWarning,
    previousCropNitrogenCredit,
    analysisQualityWarnings,
    areaDekar,
    appliedNpkSummary,
    nutrients,
    applicationSteps,
    planTotals,
    commercialPlan,
    microEvaluations,
    amendmentAlerts,
    references: AGRONOMIC_REFERENCES,
  };
}
