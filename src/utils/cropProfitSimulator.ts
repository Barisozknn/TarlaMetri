import {
  CROP_AGRONOMIC_PROFILES,
  findTurkishProvince,
  type CropAgronomicProfile,
  type DrylandRainfallBand,
  type IrrigationMode,
} from '../constants/agronomicStandards';
import {
  PURE_NUTRIENT_UNIT_COST_TRY_PER_KG,
  getDefaultEconomicsForCrop,
  type CropEconomicParams,
  type CropSimulatorUserOverride,
} from '../constants/cropEconomicsDefaults';
import type { CropSeason, Field, FinancialRecord, SoilAnalysis } from '../types';
import {
  evaluateCropSuitabilityForField,
  type CropSuitabilityResult,
  type SuitabilityClassCode,
} from './cropSuitabilityEngine';
import { generateFertilizerAdvice } from './fertilizerAdvisor';
import { getEffectiveAnnualRentTry } from './leaseCalculator';
import { evaluateCropRotation, type RotationAdvice } from './rotationAdvisor';

export type SimulatorDataMode = 'soil_and_climate' | 'climate_and_rotation';

export interface FarmerCropHistoryHint {
  avgYieldKgPerDekar?: number;
  avgSalePriceTryPerKg?: number;
  seasonCount: number;
}

export interface SimulatedCropScenario {
  cropId: string;
  cropName: string;
  emoji: string;
  category: CropAgronomicProfile['category'];
  yieldUnitLabel: string;
  waterRegime: CropAgronomicProfile['waterRegime'];
  requiresIrrigationWarning: boolean;
  /** Agronomik uygunluk skoru (toprak+iklim+münavebe veya iklim+münavebe, 0–100) */
  suitabilityScore: number;
  suitabilityClass: SuitabilityClassCode;
  suitabilityLabel: string;
  rotationAdvice: RotationAdvice | null;
  /** Toprak analizi bazlı tahmini gübre maliyeti kullanıldı mı? */
  usedSoilFertilizerEstimate: boolean;
  /** Model önerisi beklenen verim (kg/da) */
  recommendedYieldKgPerDekar: number;
  /** Hesapta kullanılan nihai verim (kg/da — kullanıcı düzenlemesi dahil) */
  expectedYieldKgPerDekar: number;
  /** Kiralık/ortakçılık sonrası çiftçiye kalan net verim (kg/da) */
  farmerNetYieldKgPerDekar: number;
  /** Kullanılan ekonomik parametreler */
  params: CropEconomicParams;
  /** Kiralık tarlada nakit kira (TL/da) veya ortakçılıkta tarla sahibi payı (TL/da) */
  leaseCostPerDekarTry: number;
  leaseTypeLabel: string | null;
  /** Brüt gelir (TL/da, kira/ortakçılık öncesi) */
  grossRevenuePerDekarTry: number;
  /** Toplam girdi maliyeti (TL/da — kira/ortakçılık hariç) */
  inputCostPerDekarTry: number;
  /** Toplam maliyet (TL/da — nakit kira dahil) */
  totalCostPerDekarTry: number;
  /** Çiftçinin eline geçen net kâr (TL/da, destek hariç) */
  netProfitPerDekarTry: number;
  /** Çiftçinin eline geçen net kâr (TL/da, opsiyonel destek dahil) */
  netProfitWithSubsidyPerDekarTry: number;
  /** Tüm tarla için toplam net kâr (TL, destek hariç) */
  totalFieldNetProfitTry: number;
  /** Tüm tarla için toplam net kâr (TL, destek dahil) */
  totalFieldNetProfitWithSubsidyTry: number;
  /** 1 kg üretim başabaş satış fiyatı (TL/kg) */
  breakevenPricePerKgTry: number | null;
  /** Kâr marjı (%) */
  profitMarginPercent: number | null;
  /** Çiftçinin kendi geçmiş kayıtlarından gelen öneri ipucu */
  farmerHistoryHint: FarmerCropHistoryHint | null;
}

export interface CropSimulationInput {
  field: Field;
  selectedCropIds: string[];
  irrigationMode: IrrigationMode;
  provinceName?: string;
  latestSoilAnalysis?: SoilAnalysis | null;
  fieldSeasons: CropSeason[];
  allSeasons?: CropSeason[];
  financialRecords?: FinancialRecord[];
  overridesByCropId?: Record<string, CropSimulatorUserOverride>;
}

export interface CropSimulationSummary {
  dataMode: SimulatorDataMode;
  areaDekar: number;
  provinceName?: string;
  drylandRainfallBand: DrylandRainfallBand;
  scenarios: SimulatedCropScenario[];
  bestProfitScenario: SimulatedCropScenario | null;
  bestBalancedScenario: SimulatedCropScenario | null;
}

function round2(n: number): number {
  return Math.round(n * 100) / 100;
}

function round0(n: number): number {
  return Math.round(n);
}

function classifyScore(score: number): {
  code: SuitabilityClassCode;
  label: string;
} {
  if (score >= 78) return { code: 'S1', label: 'Çok Uygun (S1)' };
  if (score >= 58) return { code: 'S2', label: 'Orta Uygun (S2)' };
  if (score >= 38) return { code: 'S3', label: 'Sınırlı Uygun (S3)' };
  return { code: 'N', label: 'Uygun Değil (N)' };
}

function suitabilityYieldFactor(code: SuitabilityClassCode): number {
  switch (code) {
    case 'S1':
      return 1.0;
    case 'S2':
      return 0.88;
    case 'S3':
      return 0.7;
    case 'N':
      return 0.42;
  }
}

function resolveBaseTargetYield(
  profile: CropAgronomicProfile,
  irrigationMode: IrrigationMode,
  rainfallBand: DrylandRainfallBand,
): number {
  if (irrigationMode === 'irrigated') {
    return profile.targetYieldKgPerDekar.irrigated;
  }
  if (rainfallBand === 'sub_humid') {
    return (
      profile.targetYieldKgPerDekar.drySubHumid ??
      profile.targetYieldKgPerDekar.drySemiArid ??
      Math.round(profile.targetYieldKgPerDekar.irrigated * 0.55)
    );
  }
  return (
    profile.targetYieldKgPerDekar.drySemiArid ??
    profile.targetYieldKgPerDekar.drySubHumid ??
    Math.round(profile.targetYieldKgPerDekar.irrigated * 0.45)
  );
}

/**
 * Çiftçinin kendi geçmiş hasat ve satış kayıtlarından seçili ürün için ortalama verim
 * ve ortalama satış fiyatını çıkarır.
 */
export function extractFarmerCropHistoryHint(
  cropName: string,
  allSeasons: readonly CropSeason[],
  financialRecords: readonly FinancialRecord[],
): FarmerCropHistoryHint | null {
  const normCrop = cropName.trim().toLocaleLowerCase('tr-TR');
  if (!normCrop) return null;

  const matchingSeasons = allSeasons.filter((s) => {
    const sNorm = s.cropName.trim().toLocaleLowerCase('tr-TR');
    return sNorm === normCrop || sNorm.includes(normCrop) || normCrop.includes(sNorm);
  });

  const yields = matchingSeasons
    .map((s) => s.yieldPerDekarKg)
    .filter((y): y is number => typeof y === 'number' && Number.isFinite(y) && y > 0);

  const seasonPrices = matchingSeasons
    .map((s) => s.salePricePerKgTry)
    .filter((p): p is number => typeof p === 'number' && Number.isFinite(p) && p > 0);

  const matchingSeasonIds = new Set(matchingSeasons.map((s) => s.id));
  const finPrices = financialRecords
    .filter(
      (r) =>
        r.recordType === 'income' &&
        r.unitPriceTry !== undefined &&
        Number.isFinite(r.unitPriceTry) &&
        r.unitPriceTry > 0 &&
        (r.seasonId ? matchingSeasonIds.has(r.seasonId) : false),
    )
    .map((r) => r.unitPriceTry!);

  const allPrices = [...seasonPrices, ...finPrices];
  if (yields.length === 0 && allPrices.length === 0) return null;

  return {
    avgYieldKgPerDekar:
      yields.length > 0
        ? round0(yields.reduce((a, b) => a + b, 0) / yields.length)
        : undefined,
    avgSalePriceTryPerKg:
      allPrices.length > 0
        ? round2(allPrices.reduce((a, b) => a + b, 0) / allPrices.length)
        : undefined,
    seasonCount: matchingSeasons.length,
  };
}

/**
 * Simülatör için varsayılan kıyaslanabilir tarla bitkilerini (tek yıllık + yem bitkileri) döndürür.
 */
export function getSimulatableCropProfiles(): CropAgronomicProfile[] {
  return CROP_AGRONOMIC_PROFILES.filter(
    (p) => !p.isPerennial || p.id === 'yonca' || p.id === 'korunga',
  );
}

/**
 * Seçili tarla ve 1–4 ürün için agronomik uygunluk, münavebe, kira/ortakçılık
 * ve piyasa girdilerini birleştirerek kapsamlı "Ne Eksem?" kârlılık simülasyonu üretir.
 */
export function simulateCropProfitability(
  input: CropSimulationInput,
): CropSimulationSummary {
  const {
    field,
    selectedCropIds,
    irrigationMode,
    provinceName,
    latestSoilAnalysis,
    fieldSeasons,
    allSeasons = fieldSeasons,
    financialRecords = [],
    overridesByCropId = {},
  } = input;

  const areaDekar =
    Number.isFinite(field.calculatedAreaDekar) && field.calculatedAreaDekar > 0
      ? round2(field.calculatedAreaDekar)
      : 10;

  const provinceMeta = provinceName ? findTurkishProvince(provinceName) : undefined;
  const drylandRainfallBand: DrylandRainfallBand =
    provinceMeta?.drylandRainfallBand ?? 'semi_arid';

  const hasUsableSoil = Boolean(latestSoilAnalysis);
  const suitabilityReport = latestSoilAnalysis
    ? evaluateCropSuitabilityForField(latestSoilAnalysis, fieldSeasons, {
        irrigationMode,
        provinceName: provinceMeta?.name ?? provinceName,
        landUseType: field.landUseType,
      })
    : null;

  const dataMode: SimulatorDataMode =
    hasUsableSoil && suitabilityReport && !suitabilityReport.insufficientData
      ? 'soil_and_climate'
      : 'climate_and_rotation';

  const suitabilityByCropId = new Map<string, CropSuitabilityResult>();
  if (suitabilityReport) {
    const allSoilResults = [
      ...suitabilityReport.recommendedCrops,
      ...suitabilityReport.irrigationRequiredCrops,
      ...suitabilityReport.perennialCrops,
    ];
    for (const r of allSoilResults) {
      suitabilityByCropId.set(r.cropId, r);
    }
  }

  const uniqueIds = Array.from(new Set(selectedCropIds)).slice(0, 4);
  const profiles = uniqueIds
    .map((id) => CROP_AGRONOMIC_PROFILES.find((p) => p.id === id))
    .filter((p): p is CropAgronomicProfile => Boolean(p));

  const scenarios: SimulatedCropScenario[] = profiles.map((profile) => {
    const baseDefaults = getDefaultEconomicsForCrop(profile.id);
    const override = overridesByCropId[profile.id] ?? {};
    const soilMatch = suitabilityByCropId.get(profile.id);

    // 1. Agronomik uygunluk ve münavebe
    let suitabilityScore: number;
    let suitabilityClass: SuitabilityClassCode;
    let suitabilityLabel: string;
    let rotationAdvice: RotationAdvice | null;
    let requiresIrrigationWarning =
      irrigationMode === 'dry' && profile.waterRegime === 'irrigated_required';

    if (dataMode === 'soil_and_climate' && soilMatch) {
      suitabilityScore = soilMatch.finalScore;
      suitabilityClass = soilMatch.suitabilityClass;
      suitabilityLabel = soilMatch.suitabilityLabel;
      rotationAdvice = soilMatch.rotationAdvice;
      requiresIrrigationWarning = soilMatch.requiresIrrigationNotice;
    } else {
      // Toprak analizi yok: iklim zonu + yağış kuşağı + münavebe bazlı hızlı tahmin
      const climateScore = provinceMeta
        ? (profile.agroZoneScores[provinceMeta.agroZone] ?? 75)
        : 75;
      const rainScore =
        irrigationMode === 'dry' && profile.drylandRainfallScores
          ? profile.drylandRainfallScores[drylandRainfallBand]
          : 90;
      const waterPenalty = requiresIrrigationWarning ? 0.55 : 1;
      rotationAdvice =
        fieldSeasons.length > 0
          ? evaluateCropRotation(profile.name, fieldSeasons)
          : null;
      const rotMult = rotationAdvice
        ? rotationAdvice.level === 'danger'
          ? 0.8
          : rotationAdvice.level === 'warning'
            ? 0.9
            : 1.02
        : 1;
      const rawScore = Math.round(
        Math.min(100, Math.max(15, Math.sqrt(climateScore * rainScore) * waterPenalty * rotMult)),
      );
      const cls = classifyScore(rawScore);
      suitabilityScore = rawScore;
      suitabilityClass = cls.code;
      suitabilityLabel = cls.label;
    }

    // 2. Model beklenen verimi (kg/da)
    const baseTargetYield = resolveBaseTargetYield(
      profile,
      irrigationMode,
      drylandRainfallBand,
    );
    const suitFactor = suitabilityYieldFactor(suitabilityClass);
    const rotYieldFactor =
      rotationAdvice?.level === 'danger'
        ? 0.88
        : rotationAdvice?.level === 'warning'
          ? 0.95
          : 1.0;
    const waterYieldFactor = requiresIrrigationWarning ? 0.55 : 1.0;
    const recommendedYieldKgPerDekar = Math.max(
      20,
      round0(baseTargetYield * suitFactor * rotYieldFactor * waterYieldFactor),
    );

    const expectedYieldKgPerDekar =
      override.customYieldKgPerDekar !== undefined &&
      Number.isFinite(override.customYieldKgPerDekar) &&
      override.customYieldKgPerDekar >= 0
        ? round2(override.customYieldKgPerDekar)
        : recommendedYieldKgPerDekar;

    // 3. Gübre maliyeti (toprak analizi varsa ve kullanıcı elle değiştirmediyse Gübre Danışmanı'ndan beslenir)
    let defaultFertCost = baseDefaults.fertilizerCostPerDekarTry;
    let usedSoilFertilizerEstimate = false;

    if (
      dataMode === 'soil_and_climate' &&
      latestSoilAnalysis &&
      override.fertilizerCostPerDekarTry === undefined
    ) {
      try {
        const fertAdvice = generateFertilizerAdvice({
          analysis: latestSoilAnalysis,
          cropName: profile.name,
          irrigationMode,
          provinceName: provinceMeta?.name ?? provinceName,
          areaDekar,
          targetYieldKgPerDekar: expectedYieldKgPerDekar,
          previousSeasons: fieldSeasons,
        });
        const nRec =
          fertAdvice.nutrients.find((n) => n.nutrient === 'N')?.recommendedPerDekar ??
          { min: 0, max: 0 };
        const pRec =
          fertAdvice.nutrients.find((n) => n.nutrient === 'P2O5')?.recommendedPerDekar ??
          { min: 0, max: 0 };
        const kRec =
          fertAdvice.nutrients.find((n) => n.nutrient === 'K2O')?.recommendedPerDekar ??
          { min: 0, max: 0 };
        const midN = (nRec.min + nRec.max) / 2;
        const midP = (pRec.min + pRec.max) / 2;
        const midK = (kRec.min + kRec.max) / 2;
        const estimatedFert = round0(
          midN * PURE_NUTRIENT_UNIT_COST_TRY_PER_KG.n +
            midP * PURE_NUTRIENT_UNIT_COST_TRY_PER_KG.p2o5 +
            midK * PURE_NUTRIENT_UNIT_COST_TRY_PER_KG.k2o,
        );
        if (estimatedFert > 0) {
          defaultFertCost = estimatedFert;
          usedSoilFertilizerEstimate = true;
        }
      } catch {
        // Fallback default maliyet kullanılır
      }
    }

    const params: CropEconomicParams = {
      salePriceTryPerKg:
        override.salePriceTryPerKg ?? baseDefaults.salePriceTryPerKg,
      seedCostPerDekarTry:
        override.seedCostPerDekarTry ?? baseDefaults.seedCostPerDekarTry,
      fertilizerCostPerDekarTry:
        override.fertilizerCostPerDekarTry ?? defaultFertCost,
      pesticideCostPerDekarTry:
        override.pesticideCostPerDekarTry ?? baseDefaults.pesticideCostPerDekarTry,
      tillageAndFuelPerDekarTry:
        override.tillageAndFuelPerDekarTry ?? baseDefaults.tillageAndFuelPerDekarTry,
      irrigationCostPerDekarTry:
        irrigationMode === 'irrigated'
          ? (override.irrigationCostPerDekarTry ?? baseDefaults.irrigationCostPerDekarTry)
          : 0,
      harvestCostPerDekarTry:
        override.harvestCostPerDekarTry ?? baseDefaults.harvestCostPerDekarTry,
      subsidyPerDekarTry:
        override.subsidyPerDekarTry ?? baseDefaults.subsidyPerDekarTry,
    };

    // 4. Gelir, Girdi Maliyeti, Kira/Ortakçılık & Net Kâr
    const grossRevenuePerDekarTry = round2(
      expectedYieldKgPerDekar * Math.max(0, params.salePriceTryPerKg),
    );
    const inputCostPerDekarTry = round2(
      Math.max(0, params.seedCostPerDekarTry) +
        Math.max(0, params.fertilizerCostPerDekarTry) +
        Math.max(0, params.pesticideCostPerDekarTry) +
        Math.max(0, params.tillageAndFuelPerDekarTry) +
        Math.max(0, params.irrigationCostPerDekarTry) +
        Math.max(0, params.harvestCostPerDekarTry),
    );

    let leaseCostPerDekarTry = 0;
    let leaseTypeLabel: string | null = null;
    let farmerNetYieldKgPerDekar = expectedYieldKgPerDekar;

    if (field.ownershipType === 'rented' && field.leaseInfo) {
      if (
        field.leaseInfo.leaseType === 'crop_share' &&
        field.leaseInfo.landlordSharePercent &&
        field.leaseInfo.landlordSharePercent > 0 &&
        field.leaseInfo.landlordSharePercent < 100
      ) {
        const sharePct = field.leaseInfo.landlordSharePercent;
        leaseCostPerDekarTry = round2(grossRevenuePerDekarTry * (sharePct / 100));
        farmerNetYieldKgPerDekar = round2(
          expectedYieldKgPerDekar * (1 - sharePct / 100),
        );
        leaseTypeLabel = `Ortakçılık (%${sharePct} tarla sahibi payı)`;
      } else {
        const annualRent = getEffectiveAnnualRentTry(field.leaseInfo, areaDekar);
        if (annualRent && annualRent > 0) {
          leaseCostPerDekarTry = round2(annualRent / areaDekar);
          leaseTypeLabel = `Sabit Kira (${leaseCostPerDekarTry.toLocaleString('tr-TR')} TL/da)`;
        }
      }
    }

    const totalCostPerDekarTry = round2(inputCostPerDekarTry + leaseCostPerDekarTry);
    const netProfitPerDekarTry = round2(
      grossRevenuePerDekarTry - totalCostPerDekarTry,
    );
    const subsidyPerDekar = Math.max(0, params.subsidyPerDekarTry);
    const netProfitWithSubsidyPerDekarTry = round2(
      netProfitPerDekarTry + subsidyPerDekar,
    );

    const totalFieldNetProfitTry = round2(netProfitPerDekarTry * areaDekar);
    const totalFieldNetProfitWithSubsidyTry = round2(
      netProfitWithSubsidyPerDekarTry * areaDekar,
    );

    // Ortakçılıkta maliyet çiftçiye kalan ürün miktarına bölünür; nakit kirada kira maliyete dahildir
    const breakevenCostNumerator =
      field.ownershipType === 'rented' && field.leaseInfo?.leaseType === 'crop_share'
        ? inputCostPerDekarTry
        : totalCostPerDekarTry;
    const breakevenPricePerKgTry =
      farmerNetYieldKgPerDekar > 0
        ? round2(breakevenCostNumerator / farmerNetYieldKgPerDekar)
        : null;

    const farmerGrossRevenue =
      field.ownershipType === 'rented' && field.leaseInfo?.leaseType === 'crop_share'
        ? round2(grossRevenuePerDekarTry - leaseCostPerDekarTry)
        : grossRevenuePerDekarTry;
    const profitMarginPercent =
      farmerGrossRevenue > 0
        ? round2((netProfitPerDekarTry / farmerGrossRevenue) * 100)
        : null;

    const farmerHistoryHint = extractFarmerCropHistoryHint(
      profile.name,
      allSeasons,
      financialRecords,
    );

    return {
      cropId: profile.id,
      cropName: profile.name,
      emoji: profile.emoji,
      category: profile.category,
      yieldUnitLabel: profile.yieldUnitLabel,
      waterRegime: profile.waterRegime,
      requiresIrrigationWarning,
      suitabilityScore,
      suitabilityClass,
      suitabilityLabel,
      rotationAdvice,
      usedSoilFertilizerEstimate,
      recommendedYieldKgPerDekar,
      expectedYieldKgPerDekar,
      farmerNetYieldKgPerDekar,
      params,
      leaseCostPerDekarTry,
      leaseTypeLabel,
      grossRevenuePerDekarTry,
      inputCostPerDekarTry,
      totalCostPerDekarTry,
      netProfitPerDekarTry,
      netProfitWithSubsidyPerDekarTry,
      totalFieldNetProfitTry,
      totalFieldNetProfitWithSubsidyTry,
      breakevenPricePerKgTry,
      profitMarginPercent,
      farmerHistoryHint,
    };
  });

  // Net kâra göre sırala
  const rankedByProfit = [...scenarios].sort(
    (a, b) =>
      b.netProfitWithSubsidyPerDekarTry - a.netProfitWithSubsidyPerDekarTry,
  );
  const bestProfitScenario = rankedByProfit[0] ?? null;

  // En iyi agronomik + kârlılık dengesi (uygunluk >= S2 ve münavebe tehlikesiz öncelikli)
  const safeCandidates = rankedByProfit.filter(
    (s) =>
      (s.suitabilityClass === 'S1' || s.suitabilityClass === 'S2') &&
      s.rotationAdvice?.level !== 'danger' &&
      !s.requiresIrrigationWarning,
  );
  const bestBalancedScenario = safeCandidates[0] ?? bestProfitScenario;

  return {
    dataMode,
    areaDekar,
    provinceName: provinceMeta?.name ?? provinceName,
    drylandRainfallBand,
    scenarios,
    bestProfitScenario,
    bestBalancedScenario,
  };
}
