/**
 * "Ne Eksem?" Kârlılık Simülatörü için düzenlenebilir Türkiye tarla ürünleri
 * başlangıç referans fiyat ve dekar başı maliyet değerleri.
 *
 * NOT: Piyasa fiyatları ve girdi maliyetleri il, sezon, kurak/sulu koşul ve
 * bayi fiyatlarına göre önemli ölçüde değişir. Tüm alanlar kullanıcı tarafından
 * anlık düzenlenebilir ve tarayıcıda hatırlanır.
 */

export interface CropEconomicParams {
  /** Tahmini ürün satış fiyatı (TL/kg) */
  salePriceTryPerKg: number;
  /** Dekar başı tohum/fide maliyeti (TL/da) */
  seedCostPerDekarTry: number;
  /** Dekar başı gübre maliyeti (TL/da) */
  fertilizerCostPerDekarTry: number;
  /** Dekar başı ilaçlama maliyeti (TL/da) */
  pesticideCostPerDekarTry: number;
  /** Dekar başı toprak işleme, ekim, mazot ve işçilik (TL/da) */
  tillageAndFuelPerDekarTry: number;
  /** Yalnızca sulu tarımda eklenen dekar başı sulama/elektrik/su gideri (TL/da) */
  irrigationCostPerDekarTry: number;
  /** Dekar başı biçerdöver / söküm / nakliye gideri (TL/da) */
  harvestCostPerDekarTry: number;
  /** Opsiyonel tahmini ÇKS / destek katkısı (TL/da) */
  subsidyPerDekarTry: number;
}

export interface CropSimulatorUserOverride extends Partial<CropEconomicParams> {
  /** Kullanıcı verimi elle girdiyse model tahminini ezer */
  customYieldKgPerDekar?: number;
}

export const CROP_SIM_OVERRIDES_STORAGE_KEY = 'tarlametri_crop_sim_overrides_v1';

/**
 * Saf besin (N, P₂O₅, K₂O) için yaklaşık ticari gübre birim maliyet karşılıkları (TL / saf kg).
 * Toprak analizi varsa Gübre Danışmanı'ndan önerilen saf NPK ihtiyacını TL/da gübre tahminine
 * dönüştürmek için şeffaf referans olarak kullanılır (kullanıcı elle değiştirebilir).
 */
export const PURE_NUTRIENT_UNIT_COST_TRY_PER_KG = {
  n: 48, // Örn. Üre %46 N (~22 TL/kg) -> ~48 TL / saf kg N
  p2o5: 72, // Örn. DAP / Kompoze fosfor eşdeğeri
  k2o: 56, // Örn. Potasyum Sülfat / Kompoze potasyum eşdeğeri
} as const;

export const CROP_ECONOMICS_DEFAULTS: Record<string, CropEconomicParams> = {
  bugday: {
    salePriceTryPerKg: 13.0,
    seedCostPerDekarTry: 550,
    fertilizerCostPerDekarTry: 1250,
    pesticideCostPerDekarTry: 420,
    tillageAndFuelPerDekarTry: 1050,
    irrigationCostPerDekarTry: 650,
    harvestCostPerDekarTry: 480,
    subsidyPerDekarTry: 0,
  },
  arpa: {
    salePriceTryPerKg: 10.8,
    seedCostPerDekarTry: 480,
    fertilizerCostPerDekarTry: 1050,
    pesticideCostPerDekarTry: 350,
    tillageAndFuelPerDekarTry: 980,
    irrigationCostPerDekarTry: 550,
    harvestCostPerDekarTry: 460,
    subsidyPerDekarTry: 0,
  },
  tritikale: {
    salePriceTryPerKg: 10.5,
    seedCostPerDekarTry: 480,
    fertilizerCostPerDekarTry: 950,
    pesticideCostPerDekarTry: 300,
    tillageAndFuelPerDekarTry: 950,
    irrigationCostPerDekarTry: 500,
    harvestCostPerDekarTry: 450,
    subsidyPerDekarTry: 0,
  },
  cavdar: {
    salePriceTryPerKg: 10.2,
    seedCostPerDekarTry: 440,
    fertilizerCostPerDekarTry: 850,
    pesticideCostPerDekarTry: 260,
    tillageAndFuelPerDekarTry: 920,
    irrigationCostPerDekarTry: 450,
    harvestCostPerDekarTry: 440,
    subsidyPerDekarTry: 0,
  },
  yulaf: {
    salePriceTryPerKg: 10.5,
    seedCostPerDekarTry: 460,
    fertilizerCostPerDekarTry: 900,
    pesticideCostPerDekarTry: 280,
    tillageAndFuelPerDekarTry: 920,
    irrigationCostPerDekarTry: 480,
    harvestCostPerDekarTry: 450,
    subsidyPerDekarTry: 0,
  },
  aycicegi: {
    salePriceTryPerKg: 26.5,
    seedCostPerDekarTry: 880,
    fertilizerCostPerDekarTry: 1050,
    pesticideCostPerDekarTry: 480,
    tillageAndFuelPerDekarTry: 1150,
    irrigationCostPerDekarTry: 950,
    harvestCostPerDekarTry: 520,
    subsidyPerDekarTry: 0,
  },
  kanola: {
    salePriceTryPerKg: 25.0,
    seedCostPerDekarTry: 780,
    fertilizerCostPerDekarTry: 1450,
    pesticideCostPerDekarTry: 650,
    tillageAndFuelPerDekarTry: 1100,
    irrigationCostPerDekarTry: 700,
    harvestCostPerDekarTry: 550,
    subsidyPerDekarTry: 0,
  },
  misir: {
    salePriceTryPerKg: 11.5,
    seedCostPerDekarTry: 1250,
    fertilizerCostPerDekarTry: 2400,
    pesticideCostPerDekarTry: 750,
    tillageAndFuelPerDekarTry: 1450,
    irrigationCostPerDekarTry: 2100,
    harvestCostPerDekarTry: 850,
    subsidyPerDekarTry: 0,
  },
  'silajlik-misir': {
    salePriceTryPerKg: 2.8,
    seedCostPerDekarTry: 1200,
    fertilizerCostPerDekarTry: 2200,
    pesticideCostPerDekarTry: 650,
    tillageAndFuelPerDekarTry: 1400,
    irrigationCostPerDekarTry: 1950,
    harvestCostPerDekarTry: 1400,
    subsidyPerDekarTry: 0,
  },
  celtik: {
    salePriceTryPerKg: 34.0,
    seedCostPerDekarTry: 1450,
    fertilizerCostPerDekarTry: 2350,
    pesticideCostPerDekarTry: 1650,
    tillageAndFuelPerDekarTry: 2400,
    irrigationCostPerDekarTry: 3200,
    harvestCostPerDekarTry: 1600,
    subsidyPerDekarTry: 0,
  },
  'seker-pancari': {
    salePriceTryPerKg: 2.95,
    seedCostPerDekarTry: 1350,
    fertilizerCostPerDekarTry: 2600,
    pesticideCostPerDekarTry: 1400,
    tillageAndFuelPerDekarTry: 2200,
    irrigationCostPerDekarTry: 2800,
    harvestCostPerDekarTry: 2400,
    subsidyPerDekarTry: 0,
  },
  pamuk: {
    salePriceTryPerKg: 31.0,
    seedCostPerDekarTry: 950,
    fertilizerCostPerDekarTry: 2200,
    pesticideCostPerDekarTry: 1900,
    tillageAndFuelPerDekarTry: 1850,
    irrigationCostPerDekarTry: 2400,
    harvestCostPerDekarTry: 1750,
    subsidyPerDekarTry: 0,
  },
  soya: {
    salePriceTryPerKg: 23.0,
    seedCostPerDekarTry: 850,
    fertilizerCostPerDekarTry: 950,
    pesticideCostPerDekarTry: 700,
    tillageAndFuelPerDekarTry: 1250,
    irrigationCostPerDekarTry: 1600,
    harvestCostPerDekarTry: 650,
    subsidyPerDekarTry: 0,
  },
  nohut: {
    salePriceTryPerKg: 38.0,
    seedCostPerDekarTry: 1100,
    fertilizerCostPerDekarTry: 650,
    pesticideCostPerDekarTry: 550,
    tillageAndFuelPerDekarTry: 950,
    irrigationCostPerDekarTry: 500,
    harvestCostPerDekarTry: 520,
    subsidyPerDekarTry: 0,
  },
  mercimek: {
    salePriceTryPerKg: 35.0,
    seedCostPerDekarTry: 980,
    fertilizerCostPerDekarTry: 600,
    pesticideCostPerDekarTry: 450,
    tillageAndFuelPerDekarTry: 900,
    irrigationCostPerDekarTry: 450,
    harvestCostPerDekarTry: 540,
    subsidyPerDekarTry: 0,
  },
  fasulye: {
    salePriceTryPerKg: 48.0,
    seedCostPerDekarTry: 1550,
    fertilizerCostPerDekarTry: 1200,
    pesticideCostPerDekarTry: 950,
    tillageAndFuelPerDekarTry: 1450,
    irrigationCostPerDekarTry: 1650,
    harvestCostPerDekarTry: 1100,
    subsidyPerDekarTry: 0,
  },
  fig: {
    salePriceTryPerKg: 8.5,
    seedCostPerDekarTry: 650,
    fertilizerCostPerDekarTry: 550,
    pesticideCostPerDekarTry: 220,
    tillageAndFuelPerDekarTry: 850,
    irrigationCostPerDekarTry: 450,
    harvestCostPerDekarTry: 580,
    subsidyPerDekarTry: 0,
  },
  'yem-bezelyesi': {
    salePriceTryPerKg: 8.8,
    seedCostPerDekarTry: 720,
    fertilizerCostPerDekarTry: 580,
    pesticideCostPerDekarTry: 240,
    tillageAndFuelPerDekarTry: 850,
    irrigationCostPerDekarTry: 480,
    harvestCostPerDekarTry: 600,
    subsidyPerDekarTry: 0,
  },
  aspir: {
    salePriceTryPerKg: 21.0,
    seedCostPerDekarTry: 420,
    fertilizerCostPerDekarTry: 750,
    pesticideCostPerDekarTry: 260,
    tillageAndFuelPerDekarTry: 880,
    irrigationCostPerDekarTry: 500,
    harvestCostPerDekarTry: 460,
    subsidyPerDekarTry: 0,
  },
  patates: {
    salePriceTryPerKg: 11.0,
    seedCostPerDekarTry: 6500,
    fertilizerCostPerDekarTry: 3600,
    pesticideCostPerDekarTry: 2600,
    tillageAndFuelPerDekarTry: 2900,
    irrigationCostPerDekarTry: 2600,
    harvestCostPerDekarTry: 3200,
    subsidyPerDekarTry: 0,
  },
  sogan: {
    salePriceTryPerKg: 9.5,
    seedCostPerDekarTry: 3200,
    fertilizerCostPerDekarTry: 2900,
    pesticideCostPerDekarTry: 2200,
    tillageAndFuelPerDekarTry: 2600,
    irrigationCostPerDekarTry: 2400,
    harvestCostPerDekarTry: 3400,
    subsidyPerDekarTry: 0,
  },
  domates: {
    salePriceTryPerKg: 4.5,
    seedCostPerDekarTry: 5200,
    fertilizerCostPerDekarTry: 4200,
    pesticideCostPerDekarTry: 3100,
    tillageAndFuelPerDekarTry: 3200,
    irrigationCostPerDekarTry: 3200,
    harvestCostPerDekarTry: 4500,
    subsidyPerDekarTry: 0,
  },
  yonca: {
    salePriceTryPerKg: 8.5,
    seedCostPerDekarTry: 650,
    fertilizerCostPerDekarTry: 1200,
    pesticideCostPerDekarTry: 450,
    tillageAndFuelPerDekarTry: 1100,
    irrigationCostPerDekarTry: 2200,
    harvestCostPerDekarTry: 1650,
    subsidyPerDekarTry: 0,
  },
  korunga: {
    salePriceTryPerKg: 7.5,
    seedCostPerDekarTry: 520,
    fertilizerCostPerDekarTry: 550,
    pesticideCostPerDekarTry: 180,
    tillageAndFuelPerDekarTry: 750,
    irrigationCostPerDekarTry: 450,
    harvestCostPerDekarTry: 680,
    subsidyPerDekarTry: 0,
  },
};

export const FALLBACK_CROP_ECONOMICS: CropEconomicParams = {
  salePriceTryPerKg: 14.0,
  seedCostPerDekarTry: 750,
  fertilizerCostPerDekarTry: 1200,
  pesticideCostPerDekarTry: 500,
  tillageAndFuelPerDekarTry: 1100,
  irrigationCostPerDekarTry: 900,
  harvestCostPerDekarTry: 600,
  subsidyPerDekarTry: 0,
};

export function getDefaultEconomicsForCrop(cropId: string): CropEconomicParams {
  return CROP_ECONOMICS_DEFAULTS[cropId] ?? FALLBACK_CROP_ECONOMICS;
}

export function loadCropSimulatorOverrides(): Record<
  string,
  CropSimulatorUserOverride
> {
  if (typeof window === 'undefined' || !window.localStorage) return {};
  try {
    const raw = window.localStorage.getItem(CROP_SIM_OVERRIDES_STORAGE_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw) as unknown;
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) return {};
    return parsed as Record<string, CropSimulatorUserOverride>;
  } catch {
    return {};
  }
}

export function saveCropSimulatorOverrides(
  overrides: Record<string, CropSimulatorUserOverride>,
): void {
  if (typeof window === 'undefined' || !window.localStorage) return;
  try {
    window.localStorage.setItem(
      CROP_SIM_OVERRIDES_STORAGE_KEY,
      JSON.stringify(overrides),
    );
  } catch {
    // Depolama kısıtlıysa sessiz geç
  }
}
