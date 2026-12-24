import {
  CROP_AGRONOMIC_PROFILES,
  findAgronomicProfile,
  findTurkishProvince,
  type CropAgronomicProfile,
  type DrylandRainfallBand,
  type IrrigationMode,
} from '../constants/agronomicStandards';
import {
  PURE_NUTRIENT_UNIT_COST_TRY_PER_KG,
  getDefaultEconomicsForCrop,
  getReferenceBasicSubsidyPerDekar,
  type CropEconomicParams,
  type CropSimulatorUserOverride,
} from '../constants/cropEconomicsDefaults';
import type {
  CropSeason,
  Field,
  FinancialRecord,
  SoilAnalysis,
  SubsidyRecord,
} from '../types';
import {
  evaluateCropSuitabilityForField,
  type CropSuitabilityResult,
  type SuitabilityClassCode,
} from './cropSuitabilityEngine';
import { generateFertilizerAdvice } from './fertilizerAdvisor';
import { getEffectiveAnnualRentTry } from './leaseCalculator';
import { evaluateCropRotation, type RotationAdvice } from './rotationAdvisor';
import type { AnalysisMetadataWarning } from './soilUnitConverters';

export type SimulatorDataMode = 'soil_and_climate' | 'climate_and_rotation';
export type SuitabilityBasis = 'soil_and_climate' | 'climate_only';

export type HistoricalCostFieldKey =
  | 'seedCostPerDekarTry'
  | 'fertilizerCostPerDekarTry'
  | 'pesticideCostPerDekarTry'
  | 'tillageAndFuelPerDekarTry'
  | 'irrigationCostPerDekarTry'
  | 'harvestCostPerDekarTry';

export interface FarmerCropHistoryHint {
  avgYieldKgPerDekar?: number;
  avgSalePriceTryPerKg?: number;
  /** Çiftçinin geçmiş gider kayıtlarından dekar başı kategori ortalamaları (TL/da) */
  avgCostsPerDekar?: Partial<Record<HistoricalCostFieldKey, number>>;
  /** Kayıtlı gider kategorilerinin dekar başı toplamı (TL/da) */
  avgTotalRecordedCostPerDekarTry?: number;
  seasonCount: number;
  expenseSeasonCount: number;
}

export interface CropSubsidyHint {
  amountPerDekarTry: number;
  source: 'farmer_cks' | 'official_reference';
  label: string;
}

export type ScenarioResilienceLevel = 'high' | 'medium' | 'low';

export interface ScenarioSensitivityBand {
  /** Kötü senaryo: Verim -%20 ve Satış Fiyatı -%15 */
  stressNetPerDekarTry: number;
  stressTotalFieldNetTry: number;
  /** Normal senaryo: mevcut simülasyon (destek dâhil) */
  baseNetPerDekarTry: number;
  baseTotalFieldNetTry: number;
  /** İyi senaryo: Verim +%15 ve Satış Fiyatı +%10 */
  optimisticNetPerDekarTry: number;
  optimisticTotalFieldNetTry: number;
  /** Kötü senaryodaki dayanıklılık sınıfı */
  resilienceLevel: ScenarioResilienceLevel;
  resilienceLabel: string;
}

export interface SimulatedCropScenario {
  cropId: string;
  cropName: string;
  emoji: string;
  category: CropAgronomicProfile['category'];
  yieldUnitLabel: string;
  waterRegime: CropAgronomicProfile['waterRegime'];
  requiresIrrigationWarning: boolean;
  /**
   * Kuru tarım modunda yalnızca sulu yetişebilen (irrigated_required) ürünler için true;
   * bu ürünlerde yapay kuru verim/kâr üretilmez ve öneri kartlarına dahil edilmez.
   */
  isInfeasibleInCurrentMode: boolean;
  /** Uygunluk skorunun dayanağı: gerçek toprak analizi + iklim mi, yoksa yalnızca il iklimi/münavebe mi? */
  suitabilityBasis: SuitabilityBasis;
  /** Agronomik uygunluk skoru (toprak+iklim+münavebe) veya iklim uyum skoru (toprak yokken, 0–100) */
  suitabilityScore: number;
  suitabilityClass: SuitabilityClassCode;
  suitabilityLabel: string;
  /** Kısa rozet metni (ör. "S1 • %92" veya toprak yokken "İklim %95 • Toprak ?") */
  suitabilityBadgeText: string;
  rotationAdvice: RotationAdvice | null;
  /** Toprak analizi bazlı tahmini gübre maliyeti kullanıldı mı? */
  usedSoilFertilizerEstimate: boolean;
  /** Model önerisi beklenen verim (kg/da) */
  recommendedYieldKgPerDekar: number;
  /** Hesapta kullanılan nihai verim (kg/da — kullanıcı düzenlemesi dahil) */
  expectedYieldKgPerDekar: number;
  /** Kiralık/ortakçılık sonrası çiftçiye kalan net verim (kg/da) */
  farmerNetYieldKgPerDekar: number;
  /** Kuru tercihli (Nohut/Mercimek/Aspir) üründe sulu tarım hastalık/yatma uyarısı */
  irrigationDiseaseWarning?: string;
  /** Çok yıllık yem bitkisi (Yonca/Korunga) tesis maliyeti ortalama bilgilendirmesi */
  perennialNote?: string;
  /** Agronomi (%45) ve kârlılık (%55) bileşik denge skoru (0–100); kuru tarımda yetişmiyorsa null */
  balanceScore: number | null;
  /** Kullanılan ekonomik parametreler */
  params: CropEconomicParams;
  /** Kiralık tarlada nakit kira (TL/da) veya ortakçılıkta tarla sahibi ürün payı (TL/da) */
  leaseCostPerDekarTry: number;
  /** Ortakçılıkta tarla sahibinin karşıladığı girdi masraf payı (TL/da) */
  landlordInputContributionPerDekarTry: number;
  /** Çiftçinin cebinden çıkan net girdi maliyeti (TL/da — ortakçılık katkısı düşülmüş) */
  farmerInputCostPerDekarTry: number;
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
  /** Çiftçinin kendi geçmiş kayıtlarından gelen verim, fiyat ve maliyet ipucu */
  farmerHistoryHint: FarmerCropHistoryHint | null;
  /** ÇKS kayıtlarından veya resmî temel destek katsayısından tek tıkla uygulanabilir destek ipucu */
  subsidyHint: CropSubsidyHint;
  /** Kötü (Verim -%20, Fiyat -%15) / Normal / İyi (Verim +%15, Fiyat +%10) risk bandı */
  sensitivityBand: ScenarioSensitivityBand | null;
}

export interface CropSimulationInput {
  field: Field;
  /** Geçmiş gider kayıtlarının dekar başı normalize edilebilmesi için tüm tarlalar (opsiyonel) */
  allFields?: Field[];
  selectedCropIds: string[];
  irrigationMode: IrrigationMode;
  provinceName?: string;
  latestSoilAnalysis?: SoilAnalysis | null;
  fieldSeasons: CropSeason[];
  allSeasons?: CropSeason[];
  financialRecords?: FinancialRecord[];
  /** Faz 4 ÇKS destek kayıtları (varsa simülatöre ürün bazlı gerçek TL/da önerisi sağlar) */
  subsidyRecords?: SubsidyRecord[];
  overridesByCropId?: Record<string, CropSimulatorUserOverride>;
  /** Ortakçılık (crop_share) anlaşmasında tarla sahibinin tohum/gübre/ilaç/sulama/hasat masraflarına katılım yüzdesi (0–100) */
  landlordInputCostSharePercent?: number;
}

export interface CropSimulationSummary {
  dataMode: SimulatorDataMode;
  areaDekar: number;
  provinceName?: string;
  drylandRainfallBand: DrylandRainfallBand;
  scenarios: SimulatedCropScenario[];
  bestProfitScenario: SimulatedCropScenario | null;
  bestBalancedScenario: SimulatedCropScenario | null;
  /** Yetiştirilebilir ürünlerin tamamı agronomik (S3/N) veya münavebe (danger) riski taşıyorsa true */
  allFeasibleAreRisky: boolean;
  /** Mera veya çayır parselinde bilgilendirme/mevzuat uyarısı */
  landUseNotice?: string;
  /** Toprak analizi eskilik veya tutarlılık uyarıları */
  soilQualityWarnings: AnalysisMetadataWarning[];
}

function round2(n: number): number {
  return Math.round(n * 100) / 100;
}

function round0(n: number): number {
  return Math.round(n);
}

/**
 * Toprak analizi yokken yalnızca il iklimi + yağış kuşağı + münavebeye dayalı
 * ön uygunluk sınıflandırması (toprak bilinmediği açıkça belirtilir; Sys S1 kesinliği iddia edilmez).
 */
function classifyClimateOnlyScore(score: number): {
  code: SuitabilityClassCode;
  label: string;
} {
  if (score >= 75) {
    return { code: 'S1', label: 'İklim Uygun (Toprak Bilinmiyor)' };
  }
  if (score >= 50) {
    return { code: 'S2', label: 'İklim Orta (Toprak Bilinmiyor)' };
  }
  if (score >= 25) {
    return { code: 'S3', label: 'İklim Kısıtlı (Toprak Bilinmiyor)' };
  }
  return { code: 'N', label: 'İklim Uygun Değil' };
}

function clampNumber(val: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, val));
}

/**
 * FAO (1976) & Sys et al. (1993) arazi değerlendirme verim bantlarına dayalı
 * sürekli (uçurumsuz) verim dönüşüm eğrisi:
 * - S1 (75–100) → 0.90–1.00
 * - S2 (50–74)  → 0.70–0.90
 * - S3 (25–49)  → 0.45–0.70
 * - N  (10–24)  → 0.25–0.45
 */
export function computeContinuousYieldFactor(landScore: number): number {
  const s = clampNumber(Number.isFinite(landScore) ? landScore : 75, 10, 100);
  if (s >= 75) {
    return 0.9 + ((s - 75) / 25) * 0.1;
  }
  if (s >= 50) {
    return 0.7 + ((s - 50) / 25) * 0.2;
  }
  if (s >= 25) {
    return 0.45 + ((s - 25) / 25) * 0.25;
  }
  return 0.25 + ((s - 10) / 15) * 0.2;
}

function resolveBaseTargetYield(
  profile: CropAgronomicProfile,
  irrigationMode: IrrigationMode,
  rainfallBand: DrylandRainfallBand,
): number {
  if (irrigationMode === 'irrigated') {
    return profile.targetYieldKgPerDekar.irrigated;
  }
  // Kuru tarımda sulama zorunlu ürünler (Çeltik, Mısır, Şeker Pancarı, Pamuk vb.) için yapay verim üretme
  if (profile.waterRegime === 'irrigated_required') {
    return 0;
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

function mapExpenseCategoryToSimCostKey(
  category: string,
): HistoricalCostFieldKey | null {
  const norm = category.trim().toLocaleLowerCase('tr-TR');
  if (norm.includes('tohum') || norm.includes('ekim')) return 'seedCostPerDekarTry';
  if (norm.includes('gübre') || norm.includes('gubre')) return 'fertilizerCostPerDekarTry';
  if (norm.includes('ilaç') || norm.includes('ilac')) return 'pesticideCostPerDekarTry';
  if (norm.includes('mazot') || norm.includes('yakıt') || norm.includes('yakit')) {
    return 'tillageAndFuelPerDekarTry';
  }
  if (norm.includes('sulama') || norm.includes('elektrik')) {
    return 'irrigationCostPerDekarTry';
  }
  if (
    norm.includes('biçer') ||
    norm.includes('bicer') ||
    norm.includes('hasat') ||
    norm.includes('işçilik') ||
    norm.includes('iscilik')
  ) {
    return 'harvestCostPerDekarTry';
  }
  return null;
}

/**
 * Çiftçinin kendi geçmiş hasat, satış ve gider kayıtlarından seçili ürün için
 * ortalama verim, satış fiyatı ve dekar başı kategori maliyetlerini çıkarır.
 * Profil eşleştirmesi kullanır; böylece "Silajlık Mısır" kaydı "Mısır (tane)" ile asla karışmaz.
 */
export function extractFarmerCropHistoryHint(
  cropName: string,
  allSeasons: readonly CropSeason[],
  financialRecords: readonly FinancialRecord[],
  allFields: readonly Pick<Field, 'id' | 'calculatedAreaDekar'>[] = [],
): FarmerCropHistoryHint | null {
  const normCrop = cropName.trim().toLocaleLowerCase('tr-TR');
  if (!normCrop) return null;

  const targetProfile = findAgronomicProfile(cropName);

  const matchingSeasons = allSeasons.filter((s) => {
    const rawSeasonName = s.cropName?.trim();
    if (!rawSeasonName) return false;
    const seasonProfile = findAgronomicProfile(rawSeasonName);
    if (targetProfile && seasonProfile) {
      return seasonProfile.id === targetProfile.id;
    }
    if (targetProfile && !seasonProfile) {
      return false;
    }
    return rawSeasonName.toLocaleLowerCase('tr-TR') === normCrop;
  });

  const yields = matchingSeasons
    .map((s) => s.yieldPerDekarKg)
    .filter((y): y is number => typeof y === 'number' && Number.isFinite(y) && y > 0);

  const seasonPrices = matchingSeasons
    .map((s) => s.salePricePerKgTry)
    .filter((p): p is number => typeof p === 'number' && Number.isFinite(p) && p > 0);

  const matchingSeasonById = new Map(matchingSeasons.map((s) => [s.id, s]));
  const fieldAreaById = new Map<string, number>();
  for (const f of allFields) {
    if (Number.isFinite(f.calculatedAreaDekar) && f.calculatedAreaDekar > 0) {
      fieldAreaById.set(f.id, f.calculatedAreaDekar);
    }
  }

  const finPrices: number[] = [];
  // Sezon bazında kategori harcamalarını topla, sonra ilgili parselin dekarına böl
  const seasonExpenseTotals = new Map<
    string,
    Partial<Record<HistoricalCostFieldKey, number>>
  >();

  for (const r of financialRecords) {
    if (!r.seasonId || !matchingSeasonById.has(r.seasonId)) continue;

    if (r.recordType === 'income') {
      if (
        r.unitPriceTry !== undefined &&
        Number.isFinite(r.unitPriceTry) &&
        r.unitPriceTry > 0
      ) {
        finPrices.push(r.unitPriceTry);
        continue;
      }
      // Birim fiyat alanı boş ama toplam tutar ve miktar (kg/ton) girilmişse birim fiyatı türet
      if (
        r.quantity !== undefined &&
        Number.isFinite(r.quantity) &&
        r.quantity > 0 &&
        Number.isFinite(r.amountTry) &&
        r.amountTry > 0
      ) {
        const unitNorm = r.unit?.trim().toLocaleLowerCase('tr-TR');
        if (unitNorm === 'kg') {
          finPrices.push(round2(r.amountTry / r.quantity));
        } else if (unitNorm === 'ton') {
          finPrices.push(round2(r.amountTry / (r.quantity * 1000)));
        }
      }
      continue;
    }

    if (r.recordType === 'expense' && Number.isFinite(r.amountTry) && r.amountTry > 0) {
      const costKey = mapExpenseCategoryToSimCostKey(r.category);
      if (!costKey) continue;
      const bucket = seasonExpenseTotals.get(r.seasonId) ?? {};
      bucket[costKey] = (bucket[costKey] ?? 0) + r.amountTry;
      seasonExpenseTotals.set(r.seasonId, bucket);
    }
  }

  const costSamplesByKey: Partial<Record<HistoricalCostFieldKey, number[]>> = {};
  let expenseSeasonCount = 0;
  for (const [seasonId, bucket] of seasonExpenseTotals.entries()) {
    const season = matchingSeasonById.get(seasonId);
    if (!season) continue;
    const area = fieldAreaById.get(season.fieldId);
    if (!area || area <= 0) continue;
    expenseSeasonCount += 1;
    for (const [key, totalTry] of Object.entries(bucket) as [
      HistoricalCostFieldKey,
      number,
    ][]) {
      if (!Number.isFinite(totalTry) || totalTry <= 0) continue;
      const list = costSamplesByKey[key] ?? [];
      list.push(totalTry / area);
      costSamplesByKey[key] = list;
    }
  }

  const avgCostsPerDekar: Partial<Record<HistoricalCostFieldKey, number>> = {};
  let recordedCostSum = 0;
  for (const [key, list] of Object.entries(costSamplesByKey) as [
    HistoricalCostFieldKey,
    number[],
  ][]) {
    if (!list || list.length === 0) continue;
    const avgVal = round0(list.reduce((a, b) => a + b, 0) / list.length);
    if (avgVal > 0) {
      avgCostsPerDekar[key] = avgVal;
      recordedCostSum += avgVal;
    }
  }
  const hasRecordedCosts = Object.keys(avgCostsPerDekar).length > 0;

  const allPrices = [...seasonPrices, ...finPrices];
  if (yields.length === 0 && allPrices.length === 0 && !hasRecordedCosts) {
    return null;
  }

  return {
    avgYieldKgPerDekar:
      yields.length > 0
        ? round0(yields.reduce((a, b) => a + b, 0) / yields.length)
        : undefined,
    avgSalePriceTryPerKg:
      allPrices.length > 0
        ? round2(allPrices.reduce((a, b) => a + b, 0) / allPrices.length)
        : undefined,
    avgCostsPerDekar: hasRecordedCosts ? avgCostsPerDekar : undefined,
    avgTotalRecordedCostPerDekarTry: hasRecordedCosts
      ? round0(recordedCostSum)
      : undefined,
    seasonCount: matchingSeasons.length,
    expenseSeasonCount,
  };
}

/**
 * Seçili ürün için çiftçinin ÇKS kayıtlarından (en güncel yıl, tüm destek türleri toplamı)
 * veya kaydı yoksa 2025 Resmî Temel Destek katsayısından şeffaf TL/da önerisi üretir.
 */
export function extractSubsidyHintForCrop(
  cropId: string,
  cropName: string,
  subsidyRecords: readonly SubsidyRecord[] = [],
): CropSubsidyHint {
  const targetProfile = findAgronomicProfile(cropName);

  const matching = subsidyRecords.filter((rec) => {
    const raw = rec.cropName?.trim();
    if (!raw) return false;
    const recProfile = findAgronomicProfile(raw);
    if (targetProfile && recProfile) {
      return recProfile.id === targetProfile.id;
    }
    return raw.toLocaleLowerCase('tr-TR') === cropName.trim().toLocaleLowerCase('tr-TR');
  });

  if (matching.length > 0) {
    const latestYear = Math.max(...matching.map((m) => m.subsidyYear));
    const yearRecords = matching.filter((m) => m.subsidyYear === latestYear);

    // Aynı tarladaki farklı destek türlerini (Temel + Planlı + Sertifikalı Tohum) topla, sonra tarlalar arası ortalama al
    const perFieldBuckets = new Map<string, { totalTry: number; area: number }>();
    for (const r of yearRecords) {
      const amt =
        r.receivedAmountTry !== undefined &&
        Number.isFinite(r.receivedAmountTry) &&
        r.receivedAmountTry > 0
          ? r.receivedAmountTry
          : r.expectedAmountTry;
      if (!Number.isFinite(amt) || amt <= 0) continue;
      if (r.areaDekar === undefined || !Number.isFinite(r.areaDekar) || r.areaDekar <= 0) {
        continue;
      }
      const bucketKey = r.fieldId ?? r.id;
      const cur = perFieldBuckets.get(bucketKey);
      if (cur) {
        cur.totalTry += amt;
      } else {
        perFieldBuckets.set(bucketKey, { totalTry: amt, area: r.areaDekar });
      }
    }

    if (perFieldBuckets.size > 0) {
      const rates = Array.from(perFieldBuckets.values()).map(
        (b) => b.totalTry / b.area,
      );
      const avgPerDekar = round0(
        rates.reduce((a, b) => a + b, 0) / rates.length,
      );
      if (avgPerDekar > 0) {
        return {
          amountPerDekarTry: avgPerDekar,
          source: 'farmer_cks',
          label: `ÇKS Kaydınız (${latestYear})`,
        };
      }
    }
  }

  const refRate = getReferenceBasicSubsidyPerDekar(cropId);
  return {
    amountPerDekarTry: refRate,
    source: 'official_reference',
    label: 'Resmî Temel Ref. (2025)',
  };
}

/**
 * Simülatör için kıyaslanabilir tüm ürünleri (ekim listesindeki 31 ürün:
 * Tahıllar, Endüstri & Yağlı Tohum, Baklagil & Yem, Bahçe & Çok Yıllık) döndürür.
 */
export function getSimulatableCropProfiles(): CropAgronomicProfile[] {
  return [...CROP_AGRONOMIC_PROFILES];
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
    allFields = [field],
    selectedCropIds,
    irrigationMode,
    provinceName,
    latestSoilAnalysis,
    fieldSeasons,
    allSeasons = fieldSeasons,
    financialRecords = [],
    subsidyRecords = [],
    overridesByCropId = {},
    landlordInputCostSharePercent = 0,
  } = input;

  const cleanCostSharePct = clampNumber(
    Number.isFinite(landlordInputCostSharePercent) ? landlordInputCostSharePercent : 0,
    0,
    100,
  );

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
    const baseDefaults = getDefaultEconomicsForCrop(
      profile.id,
      irrigationMode,
      drylandRainfallBand,
    );
    const override = overridesByCropId[profile.id] ?? {};
    const soilMatch = suitabilityByCropId.get(profile.id);

    // 1. Agronomik uygunluk ve münavebe (verim hesabında çift ceza olmaması için
    //    münavebe öncesi ham arazi/iklim puanı ayrı tutulur)
    let suitabilityScore: number;
    let preRotationLandScore: number;
    let suitabilityClass: SuitabilityClassCode;
    let suitabilityLabel: string;
    let suitabilityBadgeText: string;
    let suitabilityBasis: SuitabilityBasis;
    let rotationAdvice: RotationAdvice | null;
    let requiresIrrigationWarning =
      irrigationMode === 'dry' && profile.waterRegime === 'irrigated_required';
    const isInfeasibleInCurrentMode =
      irrigationMode === 'dry' && profile.waterRegime === 'irrigated_required';

    if (dataMode === 'soil_and_climate' && soilMatch) {
      suitabilityBasis = 'soil_and_climate';
      suitabilityScore = soilMatch.finalScore;
      preRotationLandScore = soilMatch.landScore;
      suitabilityClass = soilMatch.suitabilityClass;
      suitabilityLabel = soilMatch.suitabilityLabel;
      suitabilityBadgeText = `${suitabilityClass} • %${suitabilityScore}`;
      rotationAdvice = soilMatch.rotationAdvice;
      requiresIrrigationWarning = soilMatch.requiresIrrigationNotice;
    } else {
      // Toprak analizi yok: yalnızca il iklimi + yağış kuşağı + münavebe ön skoru
      // (toprak bilinmediği açıkça belirtilir; Sys S1 kesinliği iddia edilmez)
      suitabilityBasis = 'climate_only';
      const climateScore = provinceMeta
        ? (profile.agroZoneScores[provinceMeta.agroZone] ?? 75)
        : 75;
      const rainScore =
        irrigationMode === 'dry' && profile.drylandRainfallScores
          ? profile.drylandRainfallScores[drylandRainfallBand]
          : 90;
      preRotationLandScore = Math.round(
        clampNumber(Math.sqrt(climateScore * rainScore), 15, 100),
      );
      rotationAdvice =
        fieldSeasons.length > 0
          ? evaluateCropRotation(profile.name, fieldSeasons)
          : null;
      const rotMult = rotationAdvice
        ? rotationAdvice.level === 'danger'
          ? 0.8
          : rotationAdvice.level === 'warning'
            ? 0.9
            : 1.0
        : 1;
      const rawScore = Math.round(
        clampNumber(preRotationLandScore * rotMult, 15, 100),
      );
      const cls = classifyClimateOnlyScore(rawScore);
      suitabilityScore = rawScore;
      suitabilityClass = cls.code;
      suitabilityLabel = cls.label;
      suitabilityBadgeText = `İklim %${rawScore} • Toprak ?`;
    }

    if (isInfeasibleInCurrentMode) {
      suitabilityClass = 'N';
      suitabilityLabel = 'Sulu Tarım Gerekli';
      suitabilityBadgeText = 'Sulama Zorunlu';
    }

    // 2. Model beklenen verimi (kg/da): sürekli Sys eğrisi × TEK münavebe çarpanı (çift ceza yok)
    const baseTargetYield = resolveBaseTargetYield(
      profile,
      irrigationMode,
      drylandRainfallBand,
    );
    const continuousFactor = computeContinuousYieldFactor(preRotationLandScore);
    const rotYieldFactor =
      rotationAdvice?.level === 'danger'
        ? 0.85
        : rotationAdvice?.level === 'warning'
          ? 0.94
          : 1.0;
    const recommendedYieldKgPerDekar = isInfeasibleInCurrentMode
      ? 0
      : Math.max(
          20,
          round0(baseTargetYield * continuousFactor * rotYieldFactor),
        );

    const expectedYieldKgPerDekar = isInfeasibleInCurrentMode
      ? 0
      : override.customYieldKgPerDekar !== undefined &&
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
    let landlordInputContributionPerDekarTry = 0;
    let farmerInputCostPerDekarTry = inputCostPerDekarTry;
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
        if (cleanCostSharePct > 0) {
          // Türkiye yarıcılık geleneği: tohum, gübre, ilaç, sulama ve hasat paylaşılır; traktör/toprak işleme çiftçidedir
          const shareableInputs =
            Math.max(0, params.seedCostPerDekarTry) +
            Math.max(0, params.fertilizerCostPerDekarTry) +
            Math.max(0, params.pesticideCostPerDekarTry) +
            Math.max(0, params.irrigationCostPerDekarTry) +
            Math.max(0, params.harvestCostPerDekarTry);
          landlordInputContributionPerDekarTry = round2(
            shareableInputs * (cleanCostSharePct / 100),
          );
          farmerInputCostPerDekarTry = round2(
            Math.max(0, inputCostPerDekarTry - landlordInputContributionPerDekarTry),
          );
          leaseTypeLabel = `Ortakçılık (%${sharePct} ürün payı · %${cleanCostSharePct} masraf katılımı)`;
        } else {
          leaseTypeLabel = `Ortakçılık (%${sharePct} tarla sahibi payı)`;
        }
      } else {
        const annualRent = getEffectiveAnnualRentTry(field.leaseInfo, areaDekar);
        if (annualRent && annualRent > 0) {
          leaseCostPerDekarTry = round2(annualRent / areaDekar);
          leaseTypeLabel = `Sabit Kira (${leaseCostPerDekarTry.toLocaleString('tr-TR')} TL/da)`;
        }
      }
    }

    const totalCostPerDekarTry = isInfeasibleInCurrentMode
      ? 0
      : round2(farmerInputCostPerDekarTry + leaseCostPerDekarTry);
    const netProfitPerDekarTry = isInfeasibleInCurrentMode
      ? 0
      : round2(grossRevenuePerDekarTry - totalCostPerDekarTry);
    const subsidyPerDekar = isInfeasibleInCurrentMode
      ? 0
      : Math.max(0, params.subsidyPerDekarTry);
    const netProfitWithSubsidyPerDekarTry = isInfeasibleInCurrentMode
      ? 0
      : round2(netProfitPerDekarTry + subsidyPerDekar);

    const totalFieldNetProfitTry = isInfeasibleInCurrentMode
      ? 0
      : round2(netProfitPerDekarTry * areaDekar);
    const totalFieldNetProfitWithSubsidyTry = isInfeasibleInCurrentMode
      ? 0
      : round2(netProfitWithSubsidyPerDekarTry * areaDekar);

    // Ortakçılıkta çiftçinin kendi masrafı kendine kalan ürün miktarına bölünür; nakit kirada kira maliyete dahildir
    const breakevenCostNumerator =
      field.ownershipType === 'rented' && field.leaseInfo?.leaseType === 'crop_share'
        ? farmerInputCostPerDekarTry
        : totalCostPerDekarTry;
    const breakevenPricePerKgTry =
      !isInfeasibleInCurrentMode && farmerNetYieldKgPerDekar > 0
        ? round2(breakevenCostNumerator / farmerNetYieldKgPerDekar)
        : null;

    const farmerGrossRevenue =
      field.ownershipType === 'rented' && field.leaseInfo?.leaseType === 'crop_share'
        ? round2(grossRevenuePerDekarTry - leaseCostPerDekarTry)
        : grossRevenuePerDekarTry;
    const profitMarginPercent =
      !isInfeasibleInCurrentMode && farmerGrossRevenue > 0
        ? round2((netProfitPerDekarTry / farmerGrossRevenue) * 100)
        : null;

    const farmerHistoryHint = extractFarmerCropHistoryHint(
      profile.name,
      allSeasons,
      financialRecords,
      allFields,
    );
    const subsidyHint = extractSubsidyHintForCrop(
      profile.id,
      profile.name,
      subsidyRecords,
    );

    // Kötü (Verim -%20 & Fiyat -%15 -> gelir ×0.68) / Normal / İyi (Verim +%15 & Fiyat +%10 -> gelir ×1.265) risk bandı
    let sensitivityBand: ScenarioSensitivityBand | null = null;
    if (!isInfeasibleInCurrentMode) {
      const isCropShare =
        field.ownershipType === 'rented' &&
        field.leaseInfo?.leaseType === 'crop_share' &&
        field.leaseInfo.landlordSharePercent !== undefined &&
        field.leaseInfo.landlordSharePercent > 0 &&
        field.leaseInfo.landlordSharePercent < 100;
      const landlordShareRatio = isCropShare
        ? (field.leaseInfo!.landlordSharePercent! / 100)
        : 0;
      const fixedRentPerDekar = isCropShare ? 0 : leaseCostPerDekarTry;

      const calcScenarioNetPerDekar = (revenueMultiplier: number): number => {
        const rev = grossRevenuePerDekarTry * revenueMultiplier;
        const farmerRev = rev * (1 - landlordShareRatio);
        return round2(farmerRev - farmerInputCostPerDekarTry - fixedRentPerDekar + subsidyPerDekar);
      };

      const stressNetPerDekarTry = calcScenarioNetPerDekar(0.8 * 0.85); // 0.68
      const optimisticNetPerDekarTry = calcScenarioNetPerDekar(1.15 * 1.1); // 1.265

      let resilienceLevel: ScenarioResilienceLevel;
      let resilienceLabel: string;
      if (stressNetPerDekarTry >= 0) {
        resilienceLevel = 'high';
        resilienceLabel = 'Dayanıklı';
      } else if (
        netProfitWithSubsidyPerDekarTry > 0 &&
        stressNetPerDekarTry >= -(farmerInputCostPerDekarTry + fixedRentPerDekar) * 0.25
      ) {
        resilienceLevel = 'medium';
        resilienceLabel = 'Orta Risk';
      } else {
        resilienceLevel = 'low';
        resilienceLabel = 'Yüksek Risk';
      }

      sensitivityBand = {
        stressNetPerDekarTry,
        stressTotalFieldNetTry: round2(stressNetPerDekarTry * areaDekar),
        baseNetPerDekarTry: netProfitWithSubsidyPerDekarTry,
        baseTotalFieldNetTry: totalFieldNetProfitWithSubsidyTry,
        optimisticNetPerDekarTry,
        optimisticTotalFieldNetTry: round2(optimisticNetPerDekarTry * areaDekar),
        resilienceLevel,
        resilienceLabel,
      };
    }

    const irrigationDiseaseWarning =
      irrigationMode === 'irrigated' && profile.waterRegime === 'dry_preferred'
        ? `Sulu koşulda dikkat: ${profile.name} aşırı sulama ve yüksek neme hassastır (antraknoz, kök çürüklüğü ve yatma riski); yalnızca kritik dönemde hafif destek sulaması önerilir.`
        : undefined;

    const perennialNote = profile.isPerennial
      ? profile.category === 'Bahçe & Çok Yıllık'
        ? 'Çok yıllık bahçe ürünü: Hesaplama verime yatmış (olgun) bahçenin yıllık bakım/hasat gelir-giderine göredir; ilk 4–7 yıl fidan ve tesis yatırım dönemi ayrıca değerlendirilmelidir.'
        : 'Çok yıllık yem bitkisi (4–5 yıl): Tohum ve tesis maliyeti yıllara yayılmış ortalama olarak hesaplanır; 1. tesis yılında nakit çıkış daha yüksek, ilk yıl biçim verimi daha düşük olur.'
      : undefined;

    return {
      cropId: profile.id,
      cropName: profile.name,
      emoji: profile.emoji,
      category: profile.category,
      yieldUnitLabel: profile.yieldUnitLabel,
      waterRegime: profile.waterRegime,
      requiresIrrigationWarning,
      isInfeasibleInCurrentMode,
      suitabilityBasis,
      suitabilityScore,
      suitabilityClass,
      suitabilityLabel,
      suitabilityBadgeText,
      rotationAdvice,
      usedSoilFertilizerEstimate,
      recommendedYieldKgPerDekar,
      expectedYieldKgPerDekar,
      farmerNetYieldKgPerDekar,
      irrigationDiseaseWarning,
      perennialNote,
      balanceScore: null,
      params,
      leaseCostPerDekarTry: isInfeasibleInCurrentMode ? 0 : leaseCostPerDekarTry,
      landlordInputContributionPerDekarTry: isInfeasibleInCurrentMode
        ? 0
        : landlordInputContributionPerDekarTry,
      farmerInputCostPerDekarTry: isInfeasibleInCurrentMode
        ? 0
        : farmerInputCostPerDekarTry,
      leaseTypeLabel,
      grossRevenuePerDekarTry: isInfeasibleInCurrentMode ? 0 : grossRevenuePerDekarTry,
      inputCostPerDekarTry: isInfeasibleInCurrentMode ? 0 : inputCostPerDekarTry,
      totalCostPerDekarTry,
      netProfitPerDekarTry,
      netProfitWithSubsidyPerDekarTry,
      totalFieldNetProfitTry,
      totalFieldNetProfitWithSubsidyTry,
      breakevenPricePerKgTry,
      profitMarginPercent,
      farmerHistoryHint,
      subsidyHint,
      sensitivityBand,
    };
  });

  // Yalnızca seçili sulama modunda yetiştirilebilen ürünleri sırala (kuru modda sulu ürünler elenir)
  const feasibleScenarios = scenarios.filter((s) => !s.isInfeasibleInCurrentMode);

  // Gerçek Agronomi (%45) × Kârlılık (%55) bileşik denge puanını hesapla
  // (Pozitif kârlarda min-max yerine en iyi kâra oran kullanılır; 20 TL'lik küçük fark 100 puanlık sapma yaratmaz)
  if (feasibleScenarios.length > 0) {
    const profits = feasibleScenarios.map((s) => s.netProfitWithSubsidyPerDekarTry);
    const minP = Math.min(...profits);
    const maxP = Math.max(...profits);
    const rangeP = maxP - minP;

    for (const sc of feasibleScenarios) {
      const val = sc.netProfitWithSubsidyPerDekarTry;
      let profitNorm: number;
      if (maxP > 0) {
        if (val >= 0) {
          profitNorm = (val / maxP) * 100;
        } else {
          profitNorm = clampNumber(25 + (val / maxP) * 25, 0, 25);
        }
      } else {
        // Tüm seçenekler zararda: en az zarar eden görece öne çıkar ama 35 puanla sınırlanır
        profitNorm = rangeP <= 0 ? 25 : 5 + ((val - minP) / rangeP) * 30;
      }
      const rotAdj =
        sc.rotationAdvice?.level === 'danger'
          ? -25
          : sc.rotationAdvice?.level === 'warning'
            ? -8
            : sc.rotationAdvice?.level === 'good'
              ? 4
              : 0;
      const agronomyNorm = clampNumber(sc.suitabilityScore + rotAdj, 0, 100);
      sc.balanceScore = Math.round(0.55 * profitNorm + 0.45 * agronomyNorm);
    }
  }

  const rankedByProfit = [...feasibleScenarios].sort(
    (a, b) =>
      b.netProfitWithSubsidyPerDekarTry - a.netProfitWithSubsidyPerDekarTry,
  );
  const bestProfitScenario = rankedByProfit[0] ?? null;

  // En iyi agronomik + kârlılık dengesi: S1/S2 ve münavebesi tehlikesiz adaylar arasında en yüksek balanceScore
  const safeCandidates = feasibleScenarios.filter(
    (s) =>
      (s.suitabilityClass === 'S1' || s.suitabilityClass === 'S2') &&
      s.rotationAdvice?.level !== 'danger' &&
      !s.requiresIrrigationWarning,
  );
  const allFeasibleAreRisky =
    feasibleScenarios.length > 0 && safeCandidates.length === 0;

  const balancePool = safeCandidates.length > 0 ? safeCandidates : feasibleScenarios;
  const bestBalancedScenario =
    [...balancePool].sort((a, b) => {
      const diffBal = (b.balanceScore ?? 0) - (a.balanceScore ?? 0);
      if (diffBal !== 0) return diffBal;
      const diffSuit = b.suitabilityScore - a.suitabilityScore;
      if (diffSuit !== 0) return diffSuit;
      return b.netProfitWithSubsidyPerDekarTry - a.netProfitWithSubsidyPerDekarTry;
    })[0] ?? null;

  const landUseNotice =
    suitabilityReport?.nonCropLandUseNotice ??
    (field.landUseType === 'pasture'
      ? 'Bu parsel "Mera" olarak kayıtlıdır. Mera alanlarının sürülüp yıllık ekime açılması mevzuat ve toprak koruma açısından uygun değildir; sonuçlar yalnızca bilgilendirme amaçlıdır.'
      : field.landUseType === 'meadow'
        ? 'Bu parsel "Çayır" olarak kayıtlıdır. Aşağıdaki simülasyon yalnızca bilgilendirme amaçlıdır.'
        : undefined);

  const soilQualityWarnings = suitabilityReport?.analysisQualityWarnings ?? [];

  return {
    dataMode,
    areaDekar,
    provinceName: provinceMeta?.name ?? provinceName,
    drylandRainfallBand,
    scenarios,
    bestProfitScenario,
    bestBalancedScenario,
    allFeasibleAreRisky,
    landUseNotice,
    soilQualityWarnings,
  };
}
