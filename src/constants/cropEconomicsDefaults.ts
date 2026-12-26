/**
 * "Ne Eksem?" Kârlılık Simülatörü için düzenlenebilir Türkiye tarla ve bahçe ürünleri
 * başlangıç referans fiyat ve dekar başı maliyet değerleri.
 *
 * Satış fiyatları Aralık 2026 itibarıyla TMO 2026 alım fiyatları, Trakya Birlik,
 * TÜRKŞEKER, Marmarabirlik, TZOB üretici raporları ve TÜRİB / Polatlı / Konya /
 * Edirne / Uzunköprü / Adana / Gaziantep / Şanlıurfa / Malatya Ticaret Borsaları
 * bülten verilerinden derlenmiştir.
 *
 * NOT: Piyasa fiyatları ve girdi maliyetleri il, kalite/randıman, sezon ve bayi
 * fiyatlarına göre değişir. Tüm alanlar kullanıcı tarafından anlık düzenlenebilir.
 */

export const CROP_PRICE_REFERENCE_LABEL =
  'Aralık 2026 TMO, Birlik ve Ticaret Borsaları referansı';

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
export const LEGACY_CROP_SIM_OVERRIDES_STORAGE_KEY = 'tarlametri_crop_sim_overrides_v1';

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
  // TMO 2026 taban 16,50 TL/kg; Polatlı/Edirne/Konya Ticaret Borsaları 2.-3. sınıf ort. 17,50–18,50 TL/kg
  bugday: {
    salePriceTryPerKg: 17.5,
    seedCostPerDekarTry: 550,
    fertilizerCostPerDekarTry: 1250,
    pesticideCostPerDekarTry: 420,
    tillageAndFuelPerDekarTry: 1050,
    irrigationCostPerDekarTry: 650,
    harvestCostPerDekarTry: 480,
    subsidyPerDekarTry: 0,
  },
  // TMO 2026 12,75 TL/kg; Edirne 13 TL, Polatlı 15 TL, Konya 15,70 TL ort.
  arpa: {
    salePriceTryPerKg: 14.5,
    seedCostPerDekarTry: 480,
    fertilizerCostPerDekarTry: 1050,
    pesticideCostPerDekarTry: 350,
    tillageAndFuelPerDekarTry: 980,
    irrigationCostPerDekarTry: 550,
    harvestCostPerDekarTry: 460,
    subsidyPerDekarTry: 0,
  },
  // Konya/Polatlı borsaları 2026 tritikale bandı (13,00–16,50 TL/kg)
  tritikale: {
    salePriceTryPerKg: 14.5,
    seedCostPerDekarTry: 480,
    fertilizerCostPerDekarTry: 950,
    pesticideCostPerDekarTry: 300,
    tillageAndFuelPerDekarTry: 950,
    irrigationCostPerDekarTry: 500,
    harvestCostPerDekarTry: 450,
    subsidyPerDekarTry: 0,
  },
  // Konya/Polatlı borsaları 2026 çavdar bandı (13,00–16,50 TL/kg)
  cavdar: {
    salePriceTryPerKg: 14.5,
    seedCostPerDekarTry: 440,
    fertilizerCostPerDekarTry: 850,
    pesticideCostPerDekarTry: 260,
    tillageAndFuelPerDekarTry: 920,
    irrigationCostPerDekarTry: 450,
    harvestCostPerDekarTry: 440,
    subsidyPerDekarTry: 0,
  },
  // Konya TB ~15,50 TL, Polatlı TB 16,50–17,30 TL/kg
  yulaf: {
    salePriceTryPerKg: 15.5,
    seedCostPerDekarTry: 460,
    fertilizerCostPerDekarTry: 900,
    pesticideCostPerDekarTry: 280,
    tillageAndFuelPerDekarTry: 920,
    irrigationCostPerDekarTry: 480,
    harvestCostPerDekarTry: 450,
    subsidyPerDekarTry: 0,
  },
  // Trakya Birlik 2026/2027 (%44 yağ) ön alım 37,00 TL/kg (borsa 32–40 TL)
  aycicegi: {
    salePriceTryPerKg: 37.0,
    seedCostPerDekarTry: 880,
    fertilizerCostPerDekarTry: 1050,
    pesticideCostPerDekarTry: 480,
    tillageAndFuelPerDekarTry: 1150,
    irrigationCostPerDekarTry: 950,
    harvestCostPerDekarTry: 520,
    subsidyPerDekarTry: 0,
  },
  // Uzunköprü TB 32,66 TL/kg; Trakya/TOBB 2026 genel 26,00–32,70 TL/kg
  kanola: {
    salePriceTryPerKg: 31.5,
    seedCostPerDekarTry: 780,
    fertilizerCostPerDekarTry: 1450,
    pesticideCostPerDekarTry: 650,
    tillageAndFuelPerDekarTry: 1100,
    irrigationCostPerDekarTry: 700,
    harvestCostPerDekarTry: 550,
    subsidyPerDekarTry: 0,
  },
  // Konya TB ort. 13,40 TL; Adana TB / TÜRİB 1. sınıf 15,00–15,35 TL, 2. ürün 13,60 TL
  misir: {
    salePriceTryPerKg: 14.0,
    seedCostPerDekarTry: 1250,
    fertilizerCostPerDekarTry: 2400,
    pesticideCostPerDekarTry: 750,
    tillageAndFuelPerDekarTry: 1450,
    irrigationCostPerDekarTry: 2100,
    harvestCostPerDekarTry: 850,
    subsidyPerDekarTry: 0,
  },
  // 2026 tarladan dökme silajlık mısır üretici piyasası (1,20–2,50 TL/kg)
  'silajlik-misir': {
    salePriceTryPerKg: 2.2,
    seedCostPerDekarTry: 1200,
    fertilizerCostPerDekarTry: 2200,
    pesticideCostPerDekarTry: 650,
    tillageAndFuelPerDekarTry: 1400,
    irrigationCostPerDekarTry: 1950,
    harvestCostPerDekarTry: 1400,
    subsidyPerDekarTry: 0,
  },
  // TMO 2026: Osmancık 38 TL, Japon 41 TL, Cammeo 43 TL, Baldo 45–46 TL/kg
  celtik: {
    salePriceTryPerKg: 42.0,
    seedCostPerDekarTry: 1450,
    fertilizerCostPerDekarTry: 2350,
    pesticideCostPerDekarTry: 1650,
    tillageAndFuelPerDekarTry: 2400,
    irrigationCostPerDekarTry: 3200,
    harvestCostPerDekarTry: 1600,
    subsidyPerDekarTry: 0,
  },
  // TÜRKŞEKER 2026/2027 (%16 polar, kota tamamlama primi dahil) 3.720 TL/ton
  'seker-pancari': {
    salePriceTryPerKg: 3.72,
    seedCostPerDekarTry: 1350,
    fertilizerCostPerDekarTry: 2600,
    pesticideCostPerDekarTry: 1400,
    tillageAndFuelPerDekarTry: 2200,
    irrigationCostPerDekarTry: 2800,
    harvestCostPerDekarTry: 2400,
    subsidyPerDekarTry: 0,
  },
  // Adana Ticaret Borsası 2026 kütlü pamuk müstahsil 38,00–39,50 TL/kg
  pamuk: {
    salePriceTryPerKg: 39.0,
    seedCostPerDekarTry: 950,
    fertilizerCostPerDekarTry: 2200,
    pesticideCostPerDekarTry: 1900,
    tillageAndFuelPerDekarTry: 1850,
    irrigationCostPerDekarTry: 2400,
    harvestCostPerDekarTry: 1750,
    subsidyPerDekarTry: 0,
  },
  // Adana Ticaret Borsası 2026 standart soya müstahsil/tacir 27,00–29,00 TL (tavan 32,50 TL)
  soya: {
    salePriceTryPerKg: 28.5,
    seedCostPerDekarTry: 850,
    fertilizerCostPerDekarTry: 950,
    pesticideCostPerDekarTry: 700,
    tillageAndFuelPerDekarTry: 1250,
    irrigationCostPerDekarTry: 1600,
    harvestCostPerDekarTry: 650,
    subsidyPerDekarTry: 0,
  },
  // Konya TB 30–32 TL, Gaziantep TB 39 TL/kg (2026 ortalama)
  nohut: {
    salePriceTryPerKg: 36.0,
    seedCostPerDekarTry: 1100,
    fertilizerCostPerDekarTry: 650,
    pesticideCostPerDekarTry: 550,
    tillageAndFuelPerDekarTry: 950,
    irrigationCostPerDekarTry: 500,
    harvestCostPerDekarTry: 520,
    subsidyPerDekarTry: 0,
  },
  // Şanlıurfa TB 36–40 TL, Gaziantep TB kabuklu 41 TL/kg
  mercimek: {
    salePriceTryPerKg: 39.0,
    seedCostPerDekarTry: 980,
    fertilizerCostPerDekarTry: 600,
    pesticideCostPerDekarTry: 450,
    tillageAndFuelPerDekarTry: 900,
    irrigationCostPerDekarTry: 450,
    harvestCostPerDekarTry: 540,
    subsidyPerDekarTry: 0,
  },
  // Konya TB 55–68,30 TL, Gaziantep TB Dermason 68–73 TL/kg
  fasulye: {
    salePriceTryPerKg: 62.0,
    seedCostPerDekarTry: 1550,
    fertilizerCostPerDekarTry: 1200,
    pesticideCostPerDekarTry: 950,
    tillageAndFuelPerDekarTry: 1450,
    irrigationCostPerDekarTry: 1650,
    harvestCostPerDekarTry: 1100,
    subsidyPerDekarTry: 0,
  },
  // 2026 kaba yem üretici piyasası kuru fiğ balyası (9,00–13,00 TL/kg)
  fig: {
    salePriceTryPerKg: 11.0,
    seedCostPerDekarTry: 650,
    fertilizerCostPerDekarTry: 550,
    pesticideCostPerDekarTry: 220,
    tillageAndFuelPerDekarTry: 850,
    irrigationCostPerDekarTry: 450,
    harvestCostPerDekarTry: 580,
    subsidyPerDekarTry: 0,
  },
  // 2026 kaba yem üretici piyasası yem bezelyesi kuru ot (10,00–14,00 TL/kg)
  'yem-bezelyesi': {
    salePriceTryPerKg: 11.5,
    seedCostPerDekarTry: 720,
    fertilizerCostPerDekarTry: 580,
    pesticideCostPerDekarTry: 240,
    tillageAndFuelPerDekarTry: 850,
    irrigationCostPerDekarTry: 480,
    harvestCostPerDekarTry: 600,
    subsidyPerDekarTry: 0,
  },
  // Bölgesel ticaret borsaları 2026 aspir müstahsil (15,00–25,00 TL/kg)
  aspir: {
    salePriceTryPerKg: 22.0,
    seedCostPerDekarTry: 420,
    fertilizerCostPerDekarTry: 750,
    pesticideCostPerDekarTry: 260,
    tillageAndFuelPerDekarTry: 880,
    irrigationCostPerDekarTry: 500,
    harvestCostPerDekarTry: 460,
    subsidyPerDekarTry: 0,
  },
  // 2026 tarla hasat çıkışı (8–15 TL) ve yıl sonu TZOB depolu üretici ort. (20,30 TL) dengesi
  patates: {
    salePriceTryPerKg: 15.0,
    seedCostPerDekarTry: 6500,
    fertilizerCostPerDekarTry: 3600,
    pesticideCostPerDekarTry: 2600,
    tillageAndFuelPerDekarTry: 2900,
    irrigationCostPerDekarTry: 2600,
    harvestCostPerDekarTry: 3200,
    subsidyPerDekarTry: 0,
  },
  // 2026 tarla hasat çıkışı (7–12 TL) ve yıl sonu TZOB depolu üretici ort. (21,50 TL) dengesi
  sogan: {
    salePriceTryPerKg: 14.0,
    seedCostPerDekarTry: 3200,
    fertilizerCostPerDekarTry: 2900,
    pesticideCostPerDekarTry: 2200,
    tillageAndFuelPerDekarTry: 2600,
    irrigationCostPerDekarTry: 2400,
    harvestCostPerDekarTry: 3400,
    subsidyPerDekarTry: 0,
  },
  // Güney Marmara 2026 sözleşmeli alım 5,10–5,30 TL/kg (serbest 4,50 TL/kg)
  domates: {
    salePriceTryPerKg: 5.1,
    seedCostPerDekarTry: 5200,
    fertilizerCostPerDekarTry: 4200,
    pesticideCostPerDekarTry: 3100,
    tillageAndFuelPerDekarTry: 3200,
    irrigationCostPerDekarTry: 3200,
    harvestCostPerDekarTry: 4500,
    subsidyPerDekarTry: 0,
  },
  // 2026 yonca kuru ot balyası üretici/borsa piyasası (9,50–18,00 TL, kaliteli ort. 13–15 TL/kg)
  yonca: {
    salePriceTryPerKg: 13.0,
    seedCostPerDekarTry: 650,
    fertilizerCostPerDekarTry: 1200,
    pesticideCostPerDekarTry: 450,
    tillageAndFuelPerDekarTry: 1100,
    irrigationCostPerDekarTry: 2200,
    harvestCostPerDekarTry: 1650,
    subsidyPerDekarTry: 0,
  },
  // 2026 korunga kuru ot balyası üretici piyasası (10,00–14,00 TL/kg)
  korunga: {
    salePriceTryPerKg: 11.5,
    seedCostPerDekarTry: 520,
    fertilizerCostPerDekarTry: 550,
    pesticideCostPerDekarTry: 180,
    tillageAndFuelPerDekarTry: 750,
    irrigationCostPerDekarTry: 450,
    harvestCostPerDekarTry: 680,
    subsidyPerDekarTry: 0,
  },
  // ==================== BAHÇE & ÇOK YILLIK (OLGUN BAHÇE YILLIK BAKIM) ====================
  // Marmarabirlik 2026/2027: yağlık 40 TL, sofralık taban 50–55 TL, iri tavan 160 TL (karma ort.)
  zeytin: {
    salePriceTryPerKg: 65.0,
    seedCostPerDekarTry: 850,
    fertilizerCostPerDekarTry: 1600,
    pesticideCostPerDekarTry: 1400,
    tillageAndFuelPerDekarTry: 1500,
    irrigationCostPerDekarTry: 1600,
    harvestCostPerDekarTry: 4200,
    subsidyPerDekarTry: 0,
  },
  // TMO 2026/2027: Giresun 255 TL, Levant 250 TL, Sivri 245 TL; yıl sonu serbest 165–190 TL ort.
  findik: {
    salePriceTryPerKg: 225.0,
    seedCostPerDekarTry: 900,
    fertilizerCostPerDekarTry: 1500,
    pesticideCostPerDekarTry: 1800,
    tillageAndFuelPerDekarTry: 1400,
    irrigationCostPerDekarTry: 1100,
    harvestCostPerDekarTry: 5200,
    subsidyPerDekarTry: 0,
  },
  // 2026 üretici/toptan kabuklu ceviz aralığı (180–320 TL/kg)
  ceviz: {
    salePriceTryPerKg: 230.0,
    seedCostPerDekarTry: 1100,
    fertilizerCostPerDekarTry: 2200,
    pesticideCostPerDekarTry: 2400,
    tillageAndFuelPerDekarTry: 1600,
    irrigationCostPerDekarTry: 2200,
    harvestCostPerDekarTry: 3600,
    subsidyPerDekarTry: 0,
  },
  // Gaziantep Ticaret Borsası 2026 kabuklu Antep fıstığı (575–645 TL/kg)
  'antep-fistigi': {
    salePriceTryPerKg: 610.0,
    seedCostPerDekarTry: 1000,
    fertilizerCostPerDekarTry: 1400,
    pesticideCostPerDekarTry: 1900,
    tillageAndFuelPerDekarTry: 1600,
    irrigationCostPerDekarTry: 1900,
    harvestCostPerDekarTry: 4200,
    subsidyPerDekarTry: 0,
  },
  // Manisa/Alaşehir 2026 yaş üzüm üretici piyasası (25+ TL/kg)
  bag: {
    salePriceTryPerKg: 28.0,
    seedCostPerDekarTry: 2200,
    fertilizerCostPerDekarTry: 2100,
    pesticideCostPerDekarTry: 2800,
    tillageAndFuelPerDekarTry: 1800,
    irrigationCostPerDekarTry: 1900,
    harvestCostPerDekarTry: 4600,
    subsidyPerDekarTry: 0,
  },
  // TZOB / Isparta 2026 üretici elma ortalaması (18,75–21,66 TL/kg)
  elma: {
    salePriceTryPerKg: 20.0,
    seedCostPerDekarTry: 2800,
    fertilizerCostPerDekarTry: 3200,
    pesticideCostPerDekarTry: 5800,
    tillageAndFuelPerDekarTry: 2200,
    irrigationCostPerDekarTry: 2600,
    harvestCostPerDekarTry: 7800,
    subsidyPerDekarTry: 0,
  },
  // Malatya 2026 yaş kayısı bahçe/hal bandı (40–80 TL/kg; kuru kayısı borsa 270–285 TL/kg)
  kayisi: {
    salePriceTryPerKg: 55.0,
    seedCostPerDekarTry: 1800,
    fertilizerCostPerDekarTry: 2200,
    pesticideCostPerDekarTry: 2900,
    tillageAndFuelPerDekarTry: 1700,
    irrigationCostPerDekarTry: 2100,
    harvestCostPerDekarTry: 5400,
    subsidyPerDekarTry: 0,
  },
};

export const FALLBACK_CROP_ECONOMICS: CropEconomicParams = {
  salePriceTryPerKg: 17.5,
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
  zeytin: {
    drySemiArid: {
      seedCostPerDekarTry: 750,
      fertilizerCostPerDekarTry: 1200,
      pesticideCostPerDekarTry: 1150,
      tillageAndFuelPerDekarTry: 1350,
      harvestCostPerDekarTry: 3500,
    },
    drySubHumid: {
      seedCostPerDekarTry: 850,
      fertilizerCostPerDekarTry: 1500,
      pesticideCostPerDekarTry: 1400,
      tillageAndFuelPerDekarTry: 1500,
      harvestCostPerDekarTry: 4200,
    },
    irrigated: {
      seedCostPerDekarTry: 1050,
      fertilizerCostPerDekarTry: 2200,
      pesticideCostPerDekarTry: 1850,
      tillageAndFuelPerDekarTry: 1700,
      harvestCostPerDekarTry: 6200,
    },
  },
  findik: {
    drySemiArid: {
      seedCostPerDekarTry: 800,
      fertilizerCostPerDekarTry: 1200,
      pesticideCostPerDekarTry: 1500,
      tillageAndFuelPerDekarTry: 1250,
      harvestCostPerDekarTry: 4200,
    },
    drySubHumid: {
      seedCostPerDekarTry: 900,
      fertilizerCostPerDekarTry: 1500,
      pesticideCostPerDekarTry: 1800,
      tillageAndFuelPerDekarTry: 1400,
      harvestCostPerDekarTry: 5200,
    },
    irrigated: {
      seedCostPerDekarTry: 1000,
      fertilizerCostPerDekarTry: 1850,
      pesticideCostPerDekarTry: 2100,
      tillageAndFuelPerDekarTry: 1550,
      harvestCostPerDekarTry: 6400,
    },
  },
  'antep-fistigi': {
    drySemiArid: {
      seedCostPerDekarTry: 900,
      fertilizerCostPerDekarTry: 1150,
      pesticideCostPerDekarTry: 1650,
      tillageAndFuelPerDekarTry: 1450,
      harvestCostPerDekarTry: 3600,
    },
    drySubHumid: {
      seedCostPerDekarTry: 1000,
      fertilizerCostPerDekarTry: 1400,
      pesticideCostPerDekarTry: 1900,
      tillageAndFuelPerDekarTry: 1600,
      harvestCostPerDekarTry: 4200,
    },
    irrigated: {
      seedCostPerDekarTry: 1200,
      fertilizerCostPerDekarTry: 2000,
      pesticideCostPerDekarTry: 2400,
      tillageAndFuelPerDekarTry: 1800,
      harvestCostPerDekarTry: 6200,
    },
  },
  bag: {
    drySemiArid: {
      seedCostPerDekarTry: 1800,
      fertilizerCostPerDekarTry: 1500,
      pesticideCostPerDekarTry: 2100,
      tillageAndFuelPerDekarTry: 1500,
      harvestCostPerDekarTry: 3400,
    },
    drySubHumid: {
      seedCostPerDekarTry: 2100,
      fertilizerCostPerDekarTry: 1850,
      pesticideCostPerDekarTry: 2600,
      tillageAndFuelPerDekarTry: 1700,
      harvestCostPerDekarTry: 4200,
    },
    irrigated: {
      seedCostPerDekarTry: 2500,
      fertilizerCostPerDekarTry: 2500,
      pesticideCostPerDekarTry: 3400,
      tillageAndFuelPerDekarTry: 2000,
      harvestCostPerDekarTry: 6200,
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
  // Bahçe & Çok Yıllık (1. Kategori temel destek referansı)
  zeytin: 1.0,
  findik: 1.0,
  ceviz: 1.0,
  'antep-fistigi': 1.0,
  bag: 1.0,
  elma: 1.0,
  kayisi: 1.0,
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
