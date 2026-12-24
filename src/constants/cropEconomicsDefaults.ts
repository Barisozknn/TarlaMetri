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

import type { DrylandRainfallBand, IrrigationMode } from './agronomicStandards';

export interface CropSimulatorUserOverride extends Partial<CropEconomicParams> {
  /** Kullanıcı verimi elle girdiyse model tahminini ezer */
  customYieldKgPerDekar?: number;
}

/**
 * Simülatör kullanıcı düzenlemeleri deposu (v2):
 * - Satış fiyatı (TL/kg) ürün bazlı ortak piyasa fiyatı olarak saklanır.
 * - Verim ve dekar başı girdi maliyetleri tarla + kuru/sulu mod + ürün bağlamında izole edilir;
 *   böylece sulu tarlada girilen verim veya gübre maliyeti kuru tarlaya ya da başka bir parsele karışmaz.
 */
export interface CropSimulatorOverridesStore {
  sharedPricesByCropId: Record<string, { salePriceTryPerKg?: number }>;
  scopedByContextKey: Record<string, CropSimulatorUserOverride>;
}

export const CROP_SIM_OVERRIDES_STORAGE_KEY = 'tarlametri_crop_sim_overrides_v2';
const LEGACY_CROP_SIM_OVERRIDES_STORAGE_KEY = 'tarlametri_crop_sim_overrides_v1';

export function buildCropSimOverrideKey(
  fieldId: string,
  irrigationMode: IrrigationMode,
  cropId: string,
): string {
  return `${fieldId}::${irrigationMode}::${cropId}`;
}

export function createEmptyOverridesStore(): CropSimulatorOverridesStore {
  return {
    sharedPricesByCropId: {},
    scopedByContextKey: {},
  };
}

export function resolveOverridesForContext(
  store: CropSimulatorOverridesStore,
  fieldId: string,
  irrigationMode: IrrigationMode,
  cropIds: readonly string[],
): Record<string, CropSimulatorUserOverride> {
  const result: Record<string, CropSimulatorUserOverride> = {};
  for (const cropId of cropIds) {
    const shared = store.sharedPricesByCropId[cropId];
    const scoped =
      store.scopedByContextKey[buildCropSimOverrideKey(fieldId, irrigationMode, cropId)];
    if (!shared && !scoped) continue;
    result[cropId] = {
      ...(shared?.salePriceTryPerKg !== undefined
        ? { salePriceTryPerKg: shared.salePriceTryPerKg }
        : {}),
      ...(scoped ?? {}),
    };
  }
  return result;
}

export function updateOverridesStoreForContext(
  store: CropSimulatorOverridesStore,
  fieldId: string,
  irrigationMode: IrrigationMode,
  cropId: string,
  patch: Partial<CropSimulatorUserOverride>,
): CropSimulatorOverridesStore {
  const { salePriceTryPerKg, ...scopedPatch } = patch;
  const nextShared = { ...store.sharedPricesByCropId };
  const nextScoped = { ...store.scopedByContextKey };

  if (salePriceTryPerKg !== undefined) {
    nextShared[cropId] = {
      ...(nextShared[cropId] ?? {}),
      salePriceTryPerKg,
    };
  }

  if (Object.keys(scopedPatch).length > 0) {
    const key = buildCropSimOverrideKey(fieldId, irrigationMode, cropId);
    nextScoped[key] = {
      ...(nextScoped[key] ?? {}),
      ...scopedPatch,
    };
  }

  return {
    sharedPricesByCropId: nextShared,
    scopedByContextKey: nextScoped,
  };
}

export function resetOverridesStoreForContext(
  store: CropSimulatorOverridesStore,
  fieldId: string,
  irrigationMode: IrrigationMode,
  cropId: string,
): CropSimulatorOverridesStore {
  const nextShared = { ...store.sharedPricesByCropId };
  const nextScoped = { ...store.scopedByContextKey };
  delete nextShared[cropId];
  delete nextScoped[buildCropSimOverrideKey(fieldId, irrigationMode, cropId)];
  return {
    sharedPricesByCropId: nextShared,
    scopedByContextKey: nextScoped,
  };
}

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

/**
 * Kuru (yarı kurak / nemli-geçiş) ve sulu tarımda değişen girdi maliyet profilleri.
 * Sulu tarımda hedef verim arttığı için gübre, ilaç (fungisit/zararlı), tohum ve hasat/nakliye
 * maliyetleri kuru tarıma göre yükselir; yarı kurak kıraçta ise daha düşük girdiyle çalışılır.
 */
const DUAL_REGIME_MODE_COST_PROFILES: Record<
  string,
  {
    drySemiArid: Partial<CropEconomicParams>;
    drySubHumid: Partial<CropEconomicParams>;
    irrigated: Partial<CropEconomicParams>;
  }
> = {
  bugday: {
    drySemiArid: {
      seedCostPerDekarTry: 520,
      fertilizerCostPerDekarTry: 1100,
      pesticideCostPerDekarTry: 360,
      tillageAndFuelPerDekarTry: 1000,
      harvestCostPerDekarTry: 450,
    },
    drySubHumid: {
      seedCostPerDekarTry: 560,
      fertilizerCostPerDekarTry: 1450,
      pesticideCostPerDekarTry: 480,
      tillageAndFuelPerDekarTry: 1100,
      harvestCostPerDekarTry: 520,
    },
    irrigated: {
      seedCostPerDekarTry: 620,
      fertilizerCostPerDekarTry: 1950,
      pesticideCostPerDekarTry: 620,
      tillageAndFuelPerDekarTry: 1200,
      harvestCostPerDekarTry: 620,
    },
  },
  arpa: {
    drySemiArid: {
      seedCostPerDekarTry: 450,
      fertilizerCostPerDekarTry: 950,
      pesticideCostPerDekarTry: 300,
      tillageAndFuelPerDekarTry: 940,
      harvestCostPerDekarTry: 430,
    },
    drySubHumid: {
      seedCostPerDekarTry: 500,
      fertilizerCostPerDekarTry: 1250,
      pesticideCostPerDekarTry: 400,
      tillageAndFuelPerDekarTry: 1020,
      harvestCostPerDekarTry: 490,
    },
    irrigated: {
      seedCostPerDekarTry: 550,
      fertilizerCostPerDekarTry: 1650,
      pesticideCostPerDekarTry: 500,
      tillageAndFuelPerDekarTry: 1120,
      harvestCostPerDekarTry: 570,
    },
  },
  tritikale: {
    drySemiArid: {
      seedCostPerDekarTry: 450,
      fertilizerCostPerDekarTry: 880,
      pesticideCostPerDekarTry: 270,
      tillageAndFuelPerDekarTry: 920,
      harvestCostPerDekarTry: 430,
    },
    drySubHumid: {
      seedCostPerDekarTry: 490,
      fertilizerCostPerDekarTry: 1150,
      pesticideCostPerDekarTry: 340,
      tillageAndFuelPerDekarTry: 980,
      harvestCostPerDekarTry: 480,
    },
    irrigated: {
      seedCostPerDekarTry: 540,
      fertilizerCostPerDekarTry: 1500,
      pesticideCostPerDekarTry: 430,
      tillageAndFuelPerDekarTry: 1080,
      harvestCostPerDekarTry: 550,
    },
  },
  cavdar: {
    drySemiArid: {
      seedCostPerDekarTry: 420,
      fertilizerCostPerDekarTry: 780,
      pesticideCostPerDekarTry: 240,
      tillageAndFuelPerDekarTry: 900,
      harvestCostPerDekarTry: 420,
    },
    drySubHumid: {
      seedCostPerDekarTry: 460,
      fertilizerCostPerDekarTry: 980,
      pesticideCostPerDekarTry: 290,
      tillageAndFuelPerDekarTry: 950,
      harvestCostPerDekarTry: 460,
    },
    irrigated: {
      seedCostPerDekarTry: 500,
      fertilizerCostPerDekarTry: 1250,
      pesticideCostPerDekarTry: 350,
      tillageAndFuelPerDekarTry: 1020,
      harvestCostPerDekarTry: 520,
    },
  },
  yulaf: {
    drySemiArid: {
      seedCostPerDekarTry: 440,
      fertilizerCostPerDekarTry: 820,
      pesticideCostPerDekarTry: 250,
      tillageAndFuelPerDekarTry: 900,
      harvestCostPerDekarTry: 430,
    },
    drySubHumid: {
      seedCostPerDekarTry: 480,
      fertilizerCostPerDekarTry: 1080,
      pesticideCostPerDekarTry: 320,
      tillageAndFuelPerDekarTry: 960,
      harvestCostPerDekarTry: 480,
    },
    irrigated: {
      seedCostPerDekarTry: 530,
      fertilizerCostPerDekarTry: 1400,
      pesticideCostPerDekarTry: 400,
      tillageAndFuelPerDekarTry: 1040,
      harvestCostPerDekarTry: 540,
    },
  },
  aycicegi: {
    drySemiArid: {
      seedCostPerDekarTry: 820,
      fertilizerCostPerDekarTry: 900,
      pesticideCostPerDekarTry: 420,
      tillageAndFuelPerDekarTry: 1100,
      harvestCostPerDekarTry: 480,
    },
    drySubHumid: {
      seedCostPerDekarTry: 900,
      fertilizerCostPerDekarTry: 1150,
      pesticideCostPerDekarTry: 520,
      tillageAndFuelPerDekarTry: 1180,
      harvestCostPerDekarTry: 540,
    },
    irrigated: {
      seedCostPerDekarTry: 1020,
      fertilizerCostPerDekarTry: 1580,
      pesticideCostPerDekarTry: 680,
      tillageAndFuelPerDekarTry: 1300,
      harvestCostPerDekarTry: 640,
    },
  },
  kanola: {
    drySemiArid: {
      seedCostPerDekarTry: 750,
      fertilizerCostPerDekarTry: 1350,
      pesticideCostPerDekarTry: 580,
      tillageAndFuelPerDekarTry: 1050,
      harvestCostPerDekarTry: 520,
    },
    drySubHumid: {
      seedCostPerDekarTry: 800,
      fertilizerCostPerDekarTry: 1750,
      pesticideCostPerDekarTry: 750,
      tillageAndFuelPerDekarTry: 1150,
      harvestCostPerDekarTry: 580,
    },
    irrigated: {
      seedCostPerDekarTry: 860,
      fertilizerCostPerDekarTry: 2150,
      pesticideCostPerDekarTry: 880,
      tillageAndFuelPerDekarTry: 1250,
      harvestCostPerDekarTry: 650,
    },
  },
  nohut: {
    drySemiArid: {
      seedCostPerDekarTry: 1080,
      fertilizerCostPerDekarTry: 600,
      pesticideCostPerDekarTry: 520,
      tillageAndFuelPerDekarTry: 920,
      harvestCostPerDekarTry: 500,
    },
    drySubHumid: {
      seedCostPerDekarTry: 1120,
      fertilizerCostPerDekarTry: 680,
      pesticideCostPerDekarTry: 680, // Nemli bölgede antraknoz fungisit maliyeti artar
      tillageAndFuelPerDekarTry: 980,
      harvestCostPerDekarTry: 540,
    },
    irrigated: {
      seedCostPerDekarTry: 1180,
      fertilizerCostPerDekarTry: 780,
      pesticideCostPerDekarTry: 800,
      tillageAndFuelPerDekarTry: 1050,
      harvestCostPerDekarTry: 600,
    },
  },
  mercimek: {
    drySemiArid: {
      seedCostPerDekarTry: 960,
      fertilizerCostPerDekarTry: 560,
      pesticideCostPerDekarTry: 430,
      tillageAndFuelPerDekarTry: 880,
      harvestCostPerDekarTry: 520,
    },
    drySubHumid: {
      seedCostPerDekarTry: 1000,
      fertilizerCostPerDekarTry: 640,
      pesticideCostPerDekarTry: 560,
      tillageAndFuelPerDekarTry: 940,
      harvestCostPerDekarTry: 560,
    },
    irrigated: {
      seedCostPerDekarTry: 1050,
      fertilizerCostPerDekarTry: 720,
      pesticideCostPerDekarTry: 650,
      tillageAndFuelPerDekarTry: 1000,
      harvestCostPerDekarTry: 620,
    },
  },
  fig: {
    drySemiArid: {
      seedCostPerDekarTry: 630,
      fertilizerCostPerDekarTry: 520,
      pesticideCostPerDekarTry: 200,
      tillageAndFuelPerDekarTry: 820,
      harvestCostPerDekarTry: 540,
    },
    drySubHumid: {
      seedCostPerDekarTry: 680,
      fertilizerCostPerDekarTry: 600,
      pesticideCostPerDekarTry: 240,
      tillageAndFuelPerDekarTry: 880,
      harvestCostPerDekarTry: 620,
    },
    irrigated: {
      seedCostPerDekarTry: 740,
      fertilizerCostPerDekarTry: 720,
      pesticideCostPerDekarTry: 280,
      tillageAndFuelPerDekarTry: 950,
      harvestCostPerDekarTry: 720,
    },
  },
  'yem-bezelyesi': {
    drySemiArid: {
      seedCostPerDekarTry: 700,
      fertilizerCostPerDekarTry: 540,
      pesticideCostPerDekarTry: 220,
      tillageAndFuelPerDekarTry: 820,
      harvestCostPerDekarTry: 560,
    },
    drySubHumid: {
      seedCostPerDekarTry: 740,
      fertilizerCostPerDekarTry: 620,
      pesticideCostPerDekarTry: 260,
      tillageAndFuelPerDekarTry: 880,
      harvestCostPerDekarTry: 640,
    },
    irrigated: {
      seedCostPerDekarTry: 800,
      fertilizerCostPerDekarTry: 740,
      pesticideCostPerDekarTry: 300,
      tillageAndFuelPerDekarTry: 950,
      harvestCostPerDekarTry: 740,
    },
  },
  aspir: {
    drySemiArid: {
      seedCostPerDekarTry: 400,
      fertilizerCostPerDekarTry: 700,
      pesticideCostPerDekarTry: 240,
      tillageAndFuelPerDekarTry: 850,
      harvestCostPerDekarTry: 440,
    },
    drySubHumid: {
      seedCostPerDekarTry: 440,
      fertilizerCostPerDekarTry: 820,
      pesticideCostPerDekarTry: 320,
      tillageAndFuelPerDekarTry: 920,
      harvestCostPerDekarTry: 490,
    },
    irrigated: {
      seedCostPerDekarTry: 480,
      fertilizerCostPerDekarTry: 1020,
      pesticideCostPerDekarTry: 380,
      tillageAndFuelPerDekarTry: 1000,
      harvestCostPerDekarTry: 560,
    },
  },
  korunga: {
    drySemiArid: {
      seedCostPerDekarTry: 500,
      fertilizerCostPerDekarTry: 520,
      pesticideCostPerDekarTry: 170,
      tillageAndFuelPerDekarTry: 720,
      harvestCostPerDekarTry: 640,
    },
    drySubHumid: {
      seedCostPerDekarTry: 540,
      fertilizerCostPerDekarTry: 600,
      pesticideCostPerDekarTry: 200,
      tillageAndFuelPerDekarTry: 780,
      harvestCostPerDekarTry: 720,
    },
    irrigated: {
      seedCostPerDekarTry: 580,
      fertilizerCostPerDekarTry: 740,
      pesticideCostPerDekarTry: 240,
      tillageAndFuelPerDekarTry: 850,
      harvestCostPerDekarTry: 860,
    },
  },
};

/**
 * T.C. Tarım ve Orman Bakanlığı 2025 Üretim Yılı Bitkisel Üretim Destekleme Modeli
 * (Resmî Gazete 29.08.2024, Karar No: 8859) Temel Destek Katsayısı = 244 TL/da.
 * Ürün kategorisine göre çarpılan temel destek referans tutarlarıdır (TL/da).
 * Yalnızca kullanıcıya şeffaf öneri (tek tıkla uygulanabilir) olarak sunulur;
 * çiftçinin kendi ÇKS kayıtları varsa öncelik daima kendi kayıtlarındadır.
 */
export const CKS_2025_BASE_RATE_TRY_PER_DEKAR = 244;

export const CKS_2025_BASIC_SUPPORT_CATEGORY_MULTIPLIER: Record<string, number> = {
  // 2. Kategori (×1.3 = 317 TL/da)
  bugday: 1.3,
  arpa: 1.3,
  // 3. Kategori (×1.5 = 366 TL/da)
  aycicegi: 1.5,
  kanola: 1.5,
  soya: 1.5,
  fasulye: 1.5,
  misir: 1.5,
  'silajlik-misir': 1.5,
  yonca: 1.5,
  // 4. Kategori (×2.25 = 549 TL/da)
  celtik: 2.25,
  pamuk: 2.25,
  // 1. Kategori (×1.0 = 244 TL/da)
  tritikale: 1.0,
  cavdar: 1.0,
  yulaf: 1.0,
  'seker-pancari': 1.0,
  nohut: 1.0,
  mercimek: 1.0,
  fig: 1.0,
  'yem-bezelyesi': 1.0,
  aspir: 1.0,
  patates: 1.0,
  sogan: 1.0,
  domates: 1.0,
  korunga: 1.0,
};

export function getReferenceBasicSubsidyPerDekar(cropId: string): number {
  const mult = CKS_2025_BASIC_SUPPORT_CATEGORY_MULTIPLIER[cropId] ?? 1.0;
  return Math.round(CKS_2025_BASE_RATE_TRY_PER_DEKAR * mult);
}

export function getDefaultEconomicsForCrop(
  cropId: string,
  irrigationMode: IrrigationMode = 'dry',
  rainfallBand: DrylandRainfallBand = 'semi_arid',
): CropEconomicParams {
  const base = CROP_ECONOMICS_DEFAULTS[cropId] ?? FALLBACK_CROP_ECONOMICS;
  const modeProfiles = DUAL_REGIME_MODE_COST_PROFILES[cropId];
  if (!modeProfiles) return base;

  const modePatch =
    irrigationMode === 'irrigated'
      ? modeProfiles.irrigated
      : rainfallBand === 'sub_humid'
        ? modeProfiles.drySubHumid
        : modeProfiles.drySemiArid;

  return {
    ...base,
    ...modePatch,
  };
}

export function loadCropSimulatorOverrides(): CropSimulatorOverridesStore {
  if (typeof window === 'undefined' || !window.localStorage) {
    return createEmptyOverridesStore();
  }
  try {
    const rawV2 = window.localStorage.getItem(CROP_SIM_OVERRIDES_STORAGE_KEY);
    if (rawV2) {
      const parsed = JSON.parse(rawV2) as unknown;
      if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
        const record = parsed as Partial<CropSimulatorOverridesStore>;
        return {
          sharedPricesByCropId:
            record.sharedPricesByCropId &&
            typeof record.sharedPricesByCropId === 'object' &&
            !Array.isArray(record.sharedPricesByCropId)
              ? record.sharedPricesByCropId
              : {},
          scopedByContextKey:
            record.scopedByContextKey &&
            typeof record.scopedByContextKey === 'object' &&
            !Array.isArray(record.scopedByContextKey)
              ? record.scopedByContextKey
              : {},
        };
      }
    }

    // Eski v1 deposundan yalnızca piyasa satış fiyatlarını güvenle taşı;
    // tarla/kuru-sulu ayrımı olmayan eski verim ve maliyetleri taşıma
    const rawV1 = window.localStorage.getItem(LEGACY_CROP_SIM_OVERRIDES_STORAGE_KEY);
    if (rawV1) {
      const parsedV1 = JSON.parse(rawV1) as unknown;
      if (parsedV1 && typeof parsedV1 === 'object' && !Array.isArray(parsedV1)) {
        const migrated = createEmptyOverridesStore();
        for (const [cropId, val] of Object.entries(
          parsedV1 as Record<string, CropSimulatorUserOverride>,
        )) {
          if (
            val &&
            typeof val.salePriceTryPerKg === 'number' &&
            Number.isFinite(val.salePriceTryPerKg) &&
            val.salePriceTryPerKg >= 0
          ) {
            migrated.sharedPricesByCropId[cropId] = {
              salePriceTryPerKg: val.salePriceTryPerKg,
            };
          }
        }
        return migrated;
      }
    }

    return createEmptyOverridesStore();
  } catch {
    return createEmptyOverridesStore();
  }
}

export function saveCropSimulatorOverrides(
  overrides: CropSimulatorOverridesStore,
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
