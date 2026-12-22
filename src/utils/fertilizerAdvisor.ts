import type { FieldActivity, SoilAnalysis } from '../types';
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
  evaluateMicroElement,
  evaluateTotalNitrogen,
  readMicroElementValue,
  type MicroElementEvaluation,
  type MicroElementKey,
} from './soilEvaluator';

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
  referenceTargetYieldKgPerDekar: number;
  effectiveTargetYieldKgPerDekar: number;
  yieldScaleFactor: number;
  irrigationMismatchWarning?: string;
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
  selectedFertilizers?: SelectedFertilizersByStep;
  seasonActivities?: FieldActivity[];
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

function collectMicroAndAmendmentAlerts(analysis: SoilAnalysis): {
  microEvaluations: MicroElementEvaluation[];
  amendmentAlerts: SoilAmendmentAlert[];
} {
  const microEvaluations: MicroElementEvaluation[] = [];
  const amendmentAlerts: SoilAmendmentAlert[] = [];

  if (analysis.microElements) {
    const keys: MicroElementKey[] = ['Zn', 'Fe', 'Mn', 'Cu'];
    for (const el of keys) {
      const val = readMicroElementValue(analysis.microElements, el);
      if (val === undefined) continue;
      const ev = evaluateMicroElement(el, val);
      microEvaluations.push(ev);
      if (ev.level !== 'ideal') {
        amendmentAlerts.push({
          id: `micro-${el}`,
          severity: ev.level === 'critical' ? 'critical' : 'warning',
          title: `${ev.label}: ${val.toLocaleString('tr-TR')} ppm (${ev.statusLabel})`,
          detail: ev.advice,
          source: ev.source,
        });
      }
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
    } else if (analysis.ph > 8.2) {
      amendmentAlerts.push({
        id: 'ph-alkaline',
        severity: 'warning',
        title: `Yüksek Alkalilik (pH ${analysis.ph.toLocaleString('tr-TR')})`,
        detail:
          'Fosfor, demir ve çinko kilitlenme riski yüksektir. Azot kaynağında Amonyum Sülfat (%21 N) gibi asidik karakterli gübreler, organik madde desteği ve gerekli görüldüğünde elementel kükürt tercih edilmelidir.',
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
    selectedFertilizers,
    seasonActivities = [],
  } = input;

  const provinceMeta = findTurkishProvince(provinceName);
  const drylandRainfallBand: DrylandRainfallBand =
    provinceMeta?.drylandRainfallBand ?? 'semi_arid';

  const appliedNpkSummary = calculateNpkBudget(seasonActivities, areaDekar);
  const { microEvaluations, amendmentAlerts } = collectMicroAndAmendmentAlerts(analysis);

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
  };

  const profile = findAgronomicProfile(cropName);
  if (!profile) {
    return {
      cropName,
      supportedCrop: false,
      unsupportedReason: `"${cropName}" için doğrulanmış TAGEM saf NPK gübreleme tablosu sistemde tanımlı değildir. Yanlış doz vermemek için tahmin üretilmemiştir; genel toprak ıslahı ve mikro element değerlendirmelerini aşağıda inceleyebilirsiniz.`,
      irrigationMode,
      provinceName: provinceMeta?.name,
      drylandRainfallBand,
      referenceTargetYieldKgPerDekar: 0,
      effectiveTargetYieldKgPerDekar: 0,
      yieldScaleFactor: 1,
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

  let irrigationMismatchWarning: string | undefined;
  let baseline = profile.npkBaseline.irrigated;
  let referenceTargetYield = profile.targetYieldKgPerDekar.irrigated;

  if (irrigationMode === 'dry') {
    if (profile.npkBaseline.dry) {
      if (drylandRainfallBand === 'sub_humid' && profile.npkBaseline.drySubHumid) {
        baseline = profile.npkBaseline.drySubHumid;
        referenceTargetYield =
          profile.targetYieldKgPerDekar.drySubHumid ??
          profile.targetYieldKgPerDekar.drySemiArid ??
          profile.targetYieldKgPerDekar.irrigated;
      } else {
        baseline = profile.npkBaseline.dry;
        referenceTargetYield =
          profile.targetYieldKgPerDekar.drySemiArid ??
          profile.targetYieldKgPerDekar.irrigated;
      }
    } else {
      irrigationMismatchWarning = `${profile.name} sulu tarım bitkisidir; kuru şartlar için standart TAGEM gübre tablosu bulunmadığından aşağıdaki değerler sulu tarım tabanına göre verilmiştir.`;
      baseline = profile.npkBaseline.irrigated;
      referenceTargetYield = profile.targetYieldKgPerDekar.irrigated;
    }
  }

  const effectiveTargetYield =
    targetYieldKgPerDekar && Number.isFinite(targetYieldKgPerDekar) && targetYieldKgPerDekar > 0
      ? Math.round(targetYieldKgPerDekar)
      : referenceTargetYield;

  const rawYieldRatio =
    referenceTargetYield > 0 ? effectiveTargetYield / referenceTargetYield : 1;
  const yieldScaleFactor = round1(clamp(rawYieldRatio, 0.65, 1.45) * 10) / 10;
  const yieldPScale = 1 + (yieldScaleFactor - 1) * 0.6;
  const yieldKScale = 1 + (yieldScaleFactor - 1) * 0.7;

  // ==================== 1. SAF AZOT (N) ====================
  let nRange: NutrientRange;
  let nSoilClass: string;
  let nExplanation: string;

  if (profile.isLegume) {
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
    kRange = yieldAdjustedK;
    kSoilClass = 'Çok Düşük (<10 kg/da)';
    kExplanation =
      yieldAdjustedK.max > 0
        ? 'Toprak alınabilir potasyumu çok düşüktür (<10 kg/da); ürünün ihtiyacına göre potasyum takviyesi önerilir.'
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

  let remN = { ...nBalance.remaining };
  const remP = { ...pBalance.remaining };
  let remK = { ...kBalance.remaining };
  let stepCounter = 0;

  // --- ADIM 1: EKİM (TABAN GÜBRESİ) ---
  const needsBaseStep =
    remP.max > 0.2 || (profile.isLegume && remN.max > 0.2);

  if (needsBaseStep) {
    stepCounter += 1;
    // Varsayılan taban gübresi:
    // - DTPA Zn < 0.8 ppm ve tahıl/dengeli ihtiyaç -> 20-20-0 + Zn
    // - Tahılda yüksek N + orta P (ör. Trakya) -> 20-20-0
    // - Diğer durumlarda -> DAP (18-46-0)
    let defaultBaseId = 'dap';
    if (
      !profile.isLegume &&
      profile.applicationScheduleType === 'cereal_split' &&
      remN.max >= 10 &&
      remP.max <= 7
    ) {
      defaultBaseId = hasLowZn ? '20-20-0-zn' : '20-20-0';
    } else if (hasLowZn && !profile.isLegume && remP.max <= 7) {
      defaultBaseId = '20-20-0-zn';
    }

    const baseFert =
      findCommercialFertilizer(selectedFertilizers?.base) ??
      findCommercialFertilizer(defaultBaseId)!;

    let perDekarKg: NutrientRange = { min: 0, max: 0 };
    let warning: string | undefined;
    let rationale = baseFert.shortNote;

    if (remP.max > 0.2) {
      if (baseFert.pPercent > 0) {
        perDekarKg = {
          min: round1(remP.min / (baseFert.pPercent / 100)),
          max: round1(remP.max / (baseFert.pPercent / 100)),
        };
        rationale = `Kalan ${formatRangeText(remP)} kg/da saf P₂O₅ ihtiyacını karşılar.${baseFert.nPercent > 0 ? ` İçerdiği %${baseFert.nPercent} saf azot sonraki üst gübre adımlarından otomatik düşülmüştür.` : ''}${baseFert.kPercent > 0 ? ` İçerdiği %${baseFert.kPercent} K₂O potasyum ihtiyacından düşülmüştür.` : ''}`;
      } else if (baseFert.nPercent > 0) {
        // Kullanıcı tabanda Üre/CAN/AS gibi fosforsuz azotlu gübre seçti!
        const starterShare = profile.isLegume ? 1.0 : 0.33;
        const targetStarterN = scaleRange(remN, starterShare);
        perDekarKg = {
          min: round1(targetStarterN.min / (baseFert.nPercent / 100)),
          max: round1(targetStarterN.max / (baseFert.nPercent / 100)),
        };
        warning = `Dikkat: Seçtiğiniz ${baseFert.name} fosfor (P₂O₅) içermez! Topraktaki kalan ${formatRangeText(remP)} kg/da saf fosfor ihtiyacını karşılamaz; aşağıdaki miktar yalnızca taban başlangıç azotu payına göre hesaplanmıştır. Fosfor için 20-20-0, DAP (18-46-0), 15-15-15 veya TSP tercih edilmelidir.`;
        rationale = `Taban başlangıç azotu payı (${formatRangeText(targetStarterN)} kg/da saf N) baz alınarak hesaplanmıştır.`;
      } else if (baseFert.kPercent > 0 && remK.max > 0.2) {
        perDekarKg = {
          min: round1(remK.min / (baseFert.kPercent / 100)),
          max: round1(remK.max / (baseFert.kPercent / 100)),
        };
        warning = `Dikkat: Seçtiğiniz ${baseFert.name} fosfor (P₂O₅) ve azot (N) içermez; yalnızca kalan potasyum ihtiyacına göre hesaplanmıştır.`;
      } else {
        warning = `Dikkat: Seçtiğiniz ${baseFert.name} taban için gereken fosfor (P₂O₅) besinini içermez.`;
      }
    } else if (remN.max > 0.2) {
      // Baklagil starter azotu (fosfor yeterli)
      if (baseFert.nPercent > 0) {
        perDekarKg = {
          min: round1(remN.min / (baseFert.nPercent / 100)),
          max: round1(remN.max / (baseFert.nPercent / 100)),
        };
        rationale = `Kalan ${formatRangeText(remN)} kg/da başlangıç (starter) azotu ihtiyacını karşılar.`;
      } else {
        warning = `Dikkat: Seçtiğiniz ${baseFert.name} azot (N) içermez.`;
      }
    }

    const supplied = suppliedNutrientsFromProduct(perDekarKg, baseFert);
    const { totalFieldKg, bags50Kg } = computeTotalsAndBags(perDekarKg, areaDekar);

    applicationSteps.push({
      stepId: 'base',
      stepNumber: stepCounter,
      title: 'Ekim (Taban Gübresi)',
      timingLabel: 'Ekimle birlikte / toprağa karıştırarak',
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
    });

    remN = subtractRangesFloorZero(remN, supplied.n);
    remK = subtractRangesFloorZero(remK, supplied.k);
  }

  // --- ADIM 2 & 3: ÜST GÜBRELEME (KALAN SAF AZOT) ---
  if (!profile.isLegume && remN.max > 0.4) {
    const shouldSplitTwoTopDress =
      profile.applicationScheduleType === 'cereal_split' && remN.max >= 6.0;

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
      let rationale = fert.shortNote;

      if (fert.nPercent > 0) {
        perDekarKg = {
          min: round1(params.targetN.min / (fert.nPercent / 100)),
          max: round1(params.targetN.max / (fert.nPercent / 100)),
        };
        rationale = `Bu dönem için hedeflenen ${formatRangeText(params.targetN)} kg/da saf azot ihtiyacını karşılar. ${fert.shortNote}`;

        if (fert.id === 'ure' && ph !== undefined && ph > 7.5) {
          warning = `Toprak pH değeri ${ph.toLocaleString('tr-TR')} (alkali) olduğundan yüzeyde amonyak uçma kaybını önlemek için Üre yağış/sulama öncesinde uygulanmalıdır.`;
        } else if (fert.pPercent > 0) {
          warning = `${fert.name} fosfor içeren bir taban kompozesidir; üst gübrelemede fosfor toprak yüzeyinde hareketsiz kaldığından saf azotlu gübreler (Üre, CAN %26, Amonyum Sülfat) daha etkilidir.`;
        }
      } else {
        warning = `Dikkat: Seçtiğiniz ${fert.name} azot (N) içermez! Bu adımın azot ihtiyacını karşılamak için Üre (%46), CAN (%26), Amonyum Sülfat (%21) veya AN (%33) seçin.`;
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
      });
    };

    if (shouldSplitTwoTopDress) {
      const top1TargetN = scaleRange(remN, 0.55);
      const top2TargetN = subtractRangesFloorZero(remN, top1TargetN);

      const defaultTop1Id = ph !== undefined && ph < 5.8 ? 'can-26' : 'ure';
      const defaultTop2Id =
        ph !== undefined && ph > 8.0 ? 'amonyum-sulfat' : 'can-26';

      buildTopStep({
        stepId: 'top1',
        title: '1. Üst Gübre (Şubat–Mart / Kardeşlenme)',
        timingLabel: 'Kardeşlenme başlangıcı — yağış öncesinde (kalan azotun %55’i)',
        targetN: top1TargetN,
        defaultFertId: defaultTop1Id,
        selectedId: selectedFertilizers?.top1,
      });

      buildTopStep({
        stepId: 'top2',
        title: '2. Üst Gübre (Mart Sonu–Nisan / Sapa Kalkma)',
        timingLabel: 'Sapa kalkma dönemi — hızlı alım ve dane dolumu (kalan azotun %45’i)',
        targetN: top2TargetN,
        defaultFertId: defaultTop2Id,
        selectedId: selectedFertilizers?.top2,
      });
    } else {
      const defaultSingleTopId =
        ph !== undefined && ph > 7.5
          ? 'amonyum-sulfat'
          : ph !== undefined && ph < 6.0
            ? 'can-26'
            : 'ure';

      buildTopStep({
        stepId: 'top1',
        title:
          profile.applicationScheduleType === 'row_crop_split'
            ? 'Üst Gübre (Çapa / Boğaz Doldurma)'
            : 'Üst Gübre (Kardeşlenme / Sapa Kalkma)',
        timingLabel:
          profile.applicationScheduleType === 'row_crop_split'
            ? 'Ara çapa / sulama öncesi (yüksek dozlarda ikiye bölünebilir)'
            : 'Kardeşlenme–sapa kalkma dönemi — yağış öncesinde',
        targetN: remN,
        defaultFertId: defaultSingleTopId,
        selectedId: selectedFertilizers?.top1,
      });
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
    let rationale = kFert.shortNote;

    if (kFert.kPercent > 0) {
      perDekarKg = {
        min: round1(remK.min / (kFert.kPercent / 100)),
        max: round1(remK.max / (kFert.kPercent / 100)),
      };
      rationale = `Kalan ${formatRangeText(remK)} kg/da saf K₂O ihtiyacını karşılar. ${kFert.shortNote}`;
    } else {
      warning = `Dikkat: Seçtiğiniz ${kFert.name} potasyum (K₂O) içermez! Potasyum Sülfat (%50 K₂O) veya 15-15-15 seçmeniz önerilir.`;
    }

    const supplied = suppliedNutrientsFromProduct(perDekarKg, kFert);
    const { totalFieldKg, bags50Kg } = computeTotalsAndBags(perDekarKg, areaDekar);

    applicationSteps.push({
      stepId: 'potassium',
      stepNumber: stepCounter,
      title: 'Potasyum Takviyesi (Ekim Öncesi / Taban)',
      timingLabel: 'Ekim öncesi toprağa karıştırarak',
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
      isOptional: remK.min === 0,
    });
  }

  // Toplam Program Saf Besin Bilançosu
  let suppliedN: NutrientRange = { min: 0, max: 0 };
  let suppliedP: NutrientRange = { min: 0, max: 0 };
  let suppliedK: NutrientRange = { min: 0, max: 0 };
  for (const step of applicationSteps) {
    suppliedN = addRanges(suppliedN, step.suppliedPureN);
    suppliedP = addRanges(suppliedP, step.suppliedPureP);
    suppliedK = addRanges(suppliedK, step.suppliedPureK);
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
  };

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
    if (ph !== undefined && ph > 7.5) {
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
    referenceTargetYieldKgPerDekar: referenceTargetYield,
    effectiveTargetYieldKgPerDekar: effectiveTargetYield,
    yieldScaleFactor,
    irrigationMismatchWarning,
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
