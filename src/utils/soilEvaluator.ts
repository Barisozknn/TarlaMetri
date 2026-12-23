import type { SoilAnalysis } from '../types';

export type SoilRatingLevel = 'ideal' | 'warning' | 'critical';

export interface SoilParameterEvaluation {
  key: 'ph' | 'organicMatterPercent' | 'phosphorus' | 'potassium' | 'limePercent' | 'salinityEc';
  label: string;
  value: number;
  unit: string;
  level: SoilRatingLevel;
  statusLabel: string;
  advice: string;
}

export const SOIL_TEXTURES: string[] = [
  'Kumlu',
  'Tınlı-Kum',
  'Kumlu-Tınlı',
  'Tınlı',
  'Siltli-Tınlı',
  'Kumlu-Killi-Tınlı',
  'Killi-Tınlı',
  'Siltli-Killi-Tınlı',
  'Siltli-Kil',
  'Killi',
];

export const SOIL_SAMPLE_DEPTHS: string[] = [
  '0-30 cm (Tarla Bitkileri)',
  '0-20 cm (Yüzeysel)',
  '30-60 cm (Meyve / Derin Kök)',
  '60-90 cm (Derin Profil)',
];

export function evaluatePh(ph: number): SoilParameterEvaluation {
  if (ph < 5.5) {
    return {
      key: 'ph',
      label: 'pH (Asitlik / Alkalilik)',
      value: ph,
      unit: 'pH',
      level: 'critical',
      statusLabel: 'Kuvvetli Asit',
      advice: 'Kireçleme ile toprak pH derecesinin yükseltilmesi önerilir.',
    };
  }
  if (ph < 6.5) {
    return {
      key: 'ph',
      label: 'pH (Asitlik / Alkalilik)',
      value: ph,
      unit: 'pH',
      level: 'warning',
      statusLabel: 'Hafif Asit',
      advice: 'Çoğu kültür bitkisi için kabul edilebilir, kalsiyum takibi faydalıdır.',
    };
  }
  if (ph <= 7.5) {
    return {
      key: 'ph',
      label: 'pH (Asitlik / Alkalilik)',
      value: ph,
      unit: 'pH',
      level: 'ideal',
      statusLabel: 'İdeal / Nötr',
      advice: 'Bitki besin elementlerinin alımı için en uygun aralıktadır.',
    };
  }
  if (ph <= 8.5) {
    return {
      key: 'ph',
      label: 'pH (Asitlik / Alkalilik)',
      value: ph,
      unit: 'pH',
      level: 'warning',
      statusLabel: 'Hafif Alkali',
      advice: 'Fosfor, demir ve çinko alımı kısıtlanabilir; asidik karakterli gübre tercih edin.',
    };
  }
  return {
    key: 'ph',
    label: 'pH (Asitlik / Alkalilik)',
    value: ph,
    unit: 'pH',
    level: 'critical',
    statusLabel: 'Kuvvetli Alkali',
    advice: 'pH > 8,5 sodiklik/alkalilik riskidir (USDA Handbook 60). Jips/kükürt ıslahı ve asidik gübreleme (Amonyum Sülfat) önerilir.',
  };
}

export function evaluateOrganicMatter(percent: number): SoilParameterEvaluation {
  if (percent < 1.0) {
    return {
      key: 'organicMatterPercent',
      label: 'Organik Madde',
      value: percent,
      unit: '%',
      level: 'critical',
      statusLabel: 'Çok Düşük',
      advice: 'Yanmış çiftlik gübresi, kompost, humik asit veya yeşil gübreleme şarttır.',
    };
  }
  if (percent < 2.0) {
    return {
      key: 'organicMatterPercent',
      label: 'Organik Madde',
      value: percent,
      unit: '%',
      level: 'warning',
      statusLabel: 'Düşük',
      advice: 'Organik madde takviyesi ve anızın toprağa karıştırılması verimi artırır.',
    };
  }
  if (percent < 3.0) {
    return {
      key: 'organicMatterPercent',
      label: 'Organik Madde',
      value: percent,
      unit: '%',
      level: 'ideal',
      statusLabel: 'Orta',
      advice: 'Türkiye tarım toprakları ortalamasına göre orta düzeydedir; anız yönetimi ile korunmalıdır.',
    };
  }
  if (percent < 4.0) {
    return {
      key: 'organicMatterPercent',
      label: 'Organik Madde',
      value: percent,
      unit: '%',
      level: 'ideal',
      statusLabel: 'İyi',
      advice: 'Toprak yapısı ve su tutma kapasitesi açısından iyi düzeydedir.',
    };
  }
  return {
    key: 'organicMatterPercent',
    label: 'Organik Madde',
    value: percent,
    unit: '%',
    level: 'ideal',
    statusLabel: 'Yüksek / İdeal',
    advice: 'Su tutma kapasitesi ve mikrobiyolojik aktivite açısından çok verimlidir.',
  };
}

export function evaluatePhosphorus(kgPerDekar: number): SoilParameterEvaluation {
  if (kgPerDekar < 3.0) {
    return {
      key: 'phosphorus',
      label: 'Yarayışlı Fosfor (P₂O₅)',
      value: kgPerDekar,
      unit: 'kg/da',
      level: 'critical',
      statusLabel: 'Çok Düşük',
      advice: 'Ekim öncesi taban gübresi (DAP / MAP / TSP) mutlaka uygulanmalıdır.',
    };
  }
  if (kgPerDekar < 6.0) {
    return {
      key: 'phosphorus',
      label: 'Yarayışlı Fosfor (P₂O₅)',
      value: kgPerDekar,
      unit: 'kg/da',
      level: 'warning',
      statusLabel: 'Düşük',
      advice: 'Kök gelişimi için standart dozda fosforlu taban gübresi desteklenmelidir.',
    };
  }
  if (kgPerDekar <= 9.0) {
    return {
      key: 'phosphorus',
      label: 'Yarayışlı Fosfor (P₂O₅)',
      value: kgPerDekar,
      unit: 'kg/da',
      level: 'ideal',
      statusLabel: 'Orta (Bakım Dozu)',
      advice: 'Toprak fosforu orta düzeydedir (6–9 kg/da); ürünün kaldırdığını yerine koymak için azaltılmış bakım dozu önerilir.',
    };
  }
  if (kgPerDekar <= 12.0) {
    return {
      key: 'phosphorus',
      label: 'Yarayışlı Fosfor (P₂O₅)',
      value: kgPerDekar,
      unit: 'kg/da',
      level: 'ideal',
      statusLabel: 'Yüksek',
      advice: 'Toprak fosforu yüksektir (9–12 kg/da); yalnızca düşük başlangıç/idame dozu değerlendirilebilir.',
    };
  }
  return {
    key: 'phosphorus',
    label: 'Yarayışlı Fosfor (P₂O₅)',
    value: kgPerDekar,
    unit: 'kg/da',
    level: 'ideal',
    statusLabel: 'Çok Yüksek',
    advice: 'Toprakta fosfor birikimi çok yüksektir (>12 kg/da); ek fosfor uygulaması gerekmez ve çinko alımını baskılayabilir.',
  };
}

export function evaluatePotassium(kgPerDekar: number): SoilParameterEvaluation {
  if (kgPerDekar < 10.0) {
    return {
      key: 'potassium',
      label: 'Alınabilir Potasyum (K₂O)',
      value: kgPerDekar,
      unit: 'kg/da',
      level: 'critical',
      statusLabel: 'Çok Düşük',
      advice: 'Toprak potasyumu çok düşüktür (<10 kg/da); Potasyum Sülfat veya potasyumlu kompoze gübre önerilir.',
    };
  }
  if (kgPerDekar < 20.0) {
    return {
      key: 'potassium',
      label: 'Alınabilir Potasyum (K₂O)',
      value: kgPerDekar,
      unit: 'kg/da',
      level: 'warning',
      statusLabel: 'Düşük',
      advice: 'Toprak alınabilir potasyumu düşüktür (10–20 kg/da); ürünün ihtiyacına göre potasyum takviyesi önerilir.',
    };
  }
  if (kgPerDekar < 30.0) {
    return {
      key: 'potassium',
      label: 'Alınabilir Potasyum (K₂O)',
      value: kgPerDekar,
      unit: 'kg/da',
      level: 'warning',
      statusLabel: 'Orta',
      advice: 'Orta potasyum sınıfındadır (20–30 kg/da); potasyum seven bitkilerde (pancar, mısır, meyve) destek gübreleme faydalıdır.',
    };
  }
  if (kgPerDekar <= 90.0) {
    return {
      key: 'potassium',
      label: 'Alınabilir Potasyum (K₂O)',
      value: kgPerDekar,
      unit: 'kg/da',
      level: 'ideal',
      statusLabel: 'Yeterli / İdeal',
      advice: 'Hastalık direnci ve kalite için toprak potasyum düzeyi yeterlidir (30–90 kg/da).',
    };
  }
  return {
    key: 'potassium',
    label: 'Alınabilir Potasyum (K₂O)',
    value: kgPerDekar,
    unit: 'kg/da',
    level: 'ideal',
    statusLabel: 'Çok Yüksek',
    advice: 'Toprak potasyumca zengindir (>90 kg/da); ek potasyum gübrelemesine gerek yoktur.',
  };
}

export function evaluateLime(percent: number): SoilParameterEvaluation {
  if (percent < 1.0) {
    return {
      key: 'limePercent',
      label: 'Kireç (CaCO₃)',
      value: percent,
      unit: '%',
      level: 'ideal',
      statusLabel: 'Az Kireçli',
      advice: 'Kireç kaynaklı besin kilitlenmesi riski yoktur.',
    };
  }
  if (percent < 5.0) {
    return {
      key: 'limePercent',
      label: 'Kireç (CaCO₃)',
      value: percent,
      unit: '%',
      level: 'ideal',
      statusLabel: 'İdeal (Az-Orta)',
      advice: 'Toprak yapısı ve kalsiyum dengesi için ideal kireç düzeyidir.',
    };
  }
  if (percent < 15.0) {
    return {
      key: 'limePercent',
      label: 'Kireç (CaCO₃)',
      value: percent,
      unit: '%',
      level: 'warning',
      statusLabel: 'Kireçli',
      advice: 'Fosfor ve mikro element alımına dikkat edilmelidir.',
    };
  }
  if (percent < 25.0) {
    return {
      key: 'limePercent',
      label: 'Kireç (CaCO₃)',
      value: percent,
      unit: '%',
      level: 'warning',
      statusLabel: 'Fazla Kireçli',
      advice: 'Demir (Fe), çinko (Zn) ve fosfor kilitlenebilir; yapraktan şelatlı takviye önerilir.',
    };
  }
  return {
    key: 'limePercent',
    label: 'Kireç (CaCO₃)',
    value: percent,
    unit: '%',
    level: 'critical',
    statusLabel: 'Çok Fazla Kireçli',
    advice: 'Kloroz (sararma) riski yüksek; kirece dayanıklı çeşit/anaç ve asidik gübre seçin.',
  };
}

export function evaluateSalinity(ecMsCm: number): SoilParameterEvaluation {
  if (ecMsCm < 2.0) {
    return {
      key: 'salinityEc',
      label: 'Tuzluluk (EC)',
      value: ecMsCm,
      unit: 'mS/cm',
      level: 'ideal',
      statusLabel: 'Tuzsuz / İdeal',
      advice: 'Tuzluluk kaynaklı kök veya çimlenme zararı riski yoktur.',
    };
  }
  if (ecMsCm < 4.0) {
    return {
      key: 'salinityEc',
      label: 'Tuzluluk (EC)',
      value: ecMsCm,
      unit: 'mS/cm',
      level: 'warning',
      statusLabel: 'Hafif Tuzlu',
      advice: 'Tuzluluğa hassas sebze ve baklagillerde verim kaybı görülebilir; sulama suyu kalitesini izleyin.',
    };
  }
  if (ecMsCm < 8.0) {
    return {
      key: 'salinityEc',
      label: 'Tuzluluk (EC)',
      value: ecMsCm,
      unit: 'mS/cm',
      level: 'critical',
      statusLabel: 'Tuzlu',
      advice: 'Yalnızca tuza dayanıklı ürünler (arpa, pamuk, şeker pancarı) önerilir; drenaj kontrol edilmelidir.',
    };
  }
  return {
    key: 'salinityEc',
    label: 'Tuzluluk (EC)',
    value: ecMsCm,
    unit: 'mS/cm',
    level: 'critical',
    statusLabel: 'Çok Tuzlu',
    advice: 'Acil drenaj ve yıkama ıslahı gerektirir.',
  };
}

export function evaluateSoilAnalysis(analysis: SoilAnalysis): SoilParameterEvaluation[] {
  const results: SoilParameterEvaluation[] = [];
  if (analysis.ph !== undefined) results.push(evaluatePh(analysis.ph));
  if (analysis.organicMatterPercent !== undefined) {
    results.push(evaluateOrganicMatter(analysis.organicMatterPercent));
  }
  if (analysis.phosphorus !== undefined) {
    results.push(evaluatePhosphorus(analysis.phosphorus));
  }
  if (analysis.potassium !== undefined) {
    results.push(evaluatePotassium(analysis.potassium));
  }
  if (analysis.limePercent !== undefined) {
    results.push(evaluateLime(analysis.limePercent));
  }
  if (analysis.salinityEc !== undefined) {
    results.push(evaluateSalinity(analysis.salinityEc));
  }
  return results;
}

export type ComparisonTrend = 'improved' | 'worsened' | 'unchanged' | 'changed';

export type MicroElementKey = 'Fe' | 'Zn' | 'Mn' | 'Cu' | 'B';

export type SoilComparisonKey =
  | SoilParameterEvaluation['key']
  | 'nitrogenPercent'
  | 'sulfurPpm'
  | `micro_${MicroElementKey}`;

export const SOIL_DEPTH_CLASS_LABELS = {
  shallow: 'Sığ (< 40 cm)',
  medium: 'Orta (40–80 cm)',
  deep: 'Derin (> 80 cm)',
} as const;

export const SOIL_DRAINAGE_CLASS_LABELS = {
  good: 'İyi Drenaj (Su Tutmayan)',
  moderate: 'Orta Drenaj',
  poor: 'Zayıf Drenaj / Taban Suyu',
} as const;

export const SOIL_SLOPE_CLASS_LABELS = {
  flat: 'Düz (%0–2)',
  gentle: 'Hafif Eğimli (%2–8)',
  steep: 'Dik Eğimli (> %8)',
} as const;

export interface SoilStatusSummary {
  level: SoilRatingLevel;
  statusLabel: string;
}

export interface MicroElementEvaluation {
  element: MicroElementKey;
  label: string;
  value: number;
  unit: 'ppm';
  criticalThresholdPpm: number;
  level: SoilRatingLevel;
  statusLabel: string;
  advice: string;
  source: string;
}

/**
 * Lindsay & Norvell (1978) DTPA ekstraksiyon kritik sınır değerleri (ppm = mg/kg).
 * Kaynak: Lindsay, W. L. & Norvell, W. A. (1978), Soil Science Society of America Journal, 42(3), 421–428.
 */
export const DTPA_MICRO_STANDARDS: Record<
  MicroElementKey,
  {
    label: string;
    criticalPpm: number;
    marginalLowPpm: number;
    deficientAdvice: string;
    marginalAdvice: string;
    sufficientAdvice: string;
  }
> = {
  Fe: {
    label: 'Demir (Fe — DTPA)',
    criticalPpm: 2.5,
    marginalLowPpm: 4.5,
    deficientAdvice:
      'Belirgin demir eksikliği (kloroz riski). Kireçli/alkali topraklarda EDDHA şelatlı demir veya yaprak uygulaması önerilir.',
    marginalAdvice:
      'Demir düzeyi sınırda (< 4.5 ppm). Yüksek pH ve kireçli topraklarda demir klorozu izlenmelidir.',
    sufficientAdvice: 'DTPA alınabilir demir düzeyi yeterlidir (≥ 4.5 ppm).',
  },
  Zn: {
    label: 'Çinko (Zn — DTPA)',
    criticalPpm: 0.5,
    marginalLowPpm: 0.8,
    deficientAdvice:
      'Belirgin çinko eksikliği. Tabanda çinkolu kompoze gübre veya yapraktan çinko sülfat/şelatlı çinko uygulaması önerilir.',
    marginalAdvice:
      'Çinko düzeyi sınırda (< 0.8 ppm). Tahıl ve mısırda çinko takviyesi verim ve kaliteyi destekler.',
    sufficientAdvice: 'DTPA alınabilir çinko düzeyi yeterlidir (≥ 0.8 ppm).',
  },
  Mn: {
    label: 'Mangan (Mn — DTPA)',
    criticalPpm: 0.5,
    marginalLowPpm: 1.0,
    deficientAdvice:
      'Belirgin mangan eksikliği. Yüksek pH koşullarında yapraktan mangan sülfat/şelatlı mangan uygulaması değerlendirilmelidir.',
    marginalAdvice:
      'Mangan düzeyi kritik sınıra yakın (< 1.0 ppm). Özellikle tahıl ve baklagillerde izlenmelidir.',
    sufficientAdvice: 'DTPA alınabilir mangan düzeyi yeterlidir (≥ 1.0 ppm).',
  },
  Cu: {
    label: 'Bakır (Cu — DTPA)',
    criticalPpm: 0.2,
    marginalLowPpm: 0.2,
    deficientAdvice:
      'Bakır eksikliği (< 0.2 ppm). Tahıllarda başaklanma ve dane dolumunu etkileyebilir; mikro element takviyesi önerilir.',
    marginalAdvice: 'Bakır düzeyi kritik eşiğe yakındır.',
    sufficientAdvice: 'DTPA alınabilir bakır düzeyi yeterlidir (≥ 0.2 ppm).',
  },
  B: {
    label: 'Bor (B — Sıcak Su)',
    criticalPpm: 0.5,
    marginalLowPpm: 1.0,
    deficientAdvice:
      'Belirgin bor eksikliği (< 0.5 ppm). Şeker pancarı, ayçiçeği, kanola, pamuk, yonca, zeytin ve fındıkta yapraktan Boraks / Etidot-67 (%20 B) uygulaması önerilir.',
    marginalAdvice:
      'Bor düzeyi sınırda (0.5–1.0 ppm). Bor hassas ürünlerde (pancar, ayçiçeği, kanola, zeytin) çiçeklenme öncesi yaprak takviyesi önerilir.',
    sufficientAdvice: 'Alınabilir bor düzeyi yeterlidir (≥ 1.0 ppm; > 3–5 ppm aşırı düzeyde toksisite izlenmelidir).',
  },
};

export function evaluateMicroElement(
  element: MicroElementKey,
  ppm: number,
): MicroElementEvaluation {
  const std = DTPA_MICRO_STANDARDS[element];
  const source =
    element === 'B'
      ? 'Berger & Truog / TAGEM & FAO Bor Sınırları'
      : 'Lindsay & Norvell (1978)';
  if (ppm < std.criticalPpm) {
    return {
      element,
      label: std.label,
      value: ppm,
      unit: 'ppm',
      criticalThresholdPpm: std.marginalLowPpm,
      level: 'critical',
      statusLabel: 'Eksik',
      advice: std.deficientAdvice,
      source,
    };
  }
  if (ppm < std.marginalLowPpm) {
    return {
      element,
      label: std.label,
      value: ppm,
      unit: 'ppm',
      criticalThresholdPpm: std.marginalLowPpm,
      level: 'warning',
      statusLabel: 'Sınırda / Düşük',
      advice: std.marginalAdvice,
      source,
    };
  }
  if (element === 'B' && ppm > 5.0) {
    return {
      element,
      label: std.label,
      value: ppm,
      unit: 'ppm',
      criticalThresholdPpm: std.marginalLowPpm,
      level: 'critical',
      statusLabel: 'Yüksek / Toksisite Riski',
      advice:
        'Toprak bor düzeyi > 5 ppm olup hassas bitkilerde (fasulye, ceviz, bağ, meyve ağaçları) bor toksisitesi riski oluşturur; ek bor uygulamayın.',
      source,
    };
  }
  return {
    element,
    label: std.label,
    value: ppm,
    unit: 'ppm',
    criticalThresholdPpm: std.marginalLowPpm,
    level: 'ideal',
    statusLabel: 'Yeterli',
    advice: std.sufficientAdvice,
    source,
  };
}

/**
 * Yarayışlı Kükürt (SO₄-S, ppm) sınıflandırması — TAGEM & FAO Bitki Besleme Standartları.
 */
export function evaluateSulfur(ppm: number): SoilStatusSummary & {
  label: string;
  value: number;
  unit: 'ppm';
  advice: string;
  source: string;
} {
  if (ppm < 10) {
    return {
      label: 'Yarayışlı Kükürt (S)',
      value: ppm,
      unit: 'ppm',
      level: 'critical',
      statusLabel: 'Eksik',
      advice:
        'Belirgin kükürt eksikliği (< 10 ppm). Kanola, soğan, buğday ve baklagillerde Amonyum Sülfat (%24 S), kükürtlü kompoze (20-20-0+SO₃) veya Potasyum Sülfat tercih edilmelidir.',
      source: 'TAGEM / FAO Kükürt Yeterlilik Sınırları',
    };
  }
  if (ppm < 20) {
    return {
      label: 'Yarayışlı Kükürt (S)',
      value: ppm,
      unit: 'ppm',
      level: 'warning',
      statusLabel: 'Sınırda / Düşük',
      advice:
        'Kükürt düzeyi sınırda (10–20 ppm). Kükürt seven ürünlerde (kanola, soğan, ekmeklik buğday) kükürtlü azot/taban gübresi önerilir.',
      source: 'TAGEM / FAO Kükürt Yeterlilik Sınırları',
    };
  }
  return {
    label: 'Yarayışlı Kükürt (S)',
    value: ppm,
    unit: 'ppm',
    level: 'ideal',
    statusLabel: 'Yeterli',
    advice: 'Toprak yarayışlı kükürt düzeyi yeterlidir (≥ 20 ppm).',
    source: 'TAGEM / FAO Kükürt Yeterlilik Sınırları',
  };
}

/**
 * Toplam Azot (%) sınıflandırması — Ülgen & Yurtsever (1995) / TAGEM Türkiye standartları.
 */
export function evaluateTotalNitrogen(percent: number): SoilStatusSummary & {
  label: string;
  value: number;
  unit: '%';
  advice: string;
} {
  if (percent < 0.045) {
    return {
      label: 'Toplam Azot (N)',
      value: percent,
      unit: '%',
      level: 'critical',
      statusLabel: 'Çok Az',
      advice: 'Toprak toplam azotu çok düşüktür; organik madde desteği ve dengeli azot programı gerekir.',
    };
  }
  if (percent < 0.09) {
    return {
      label: 'Toplam Azot (N)',
      value: percent,
      unit: '%',
      level: 'warning',
      statusLabel: 'Az',
      advice: 'Azot düzeyi düşüktür; ürün ihtiyacına göre bölünmüş azotlu gübreleme önerilir.',
    };
  }
  if (percent <= 0.17) {
    return {
      label: 'Toplam Azot (N)',
      value: percent,
      unit: '%',
      level: 'ideal',
      statusLabel: 'Orta',
      advice: 'Toplam azot düzeyi orta seviyededir.',
    };
  }
  if (percent <= 0.32) {
    return {
      label: 'Toplam Azot (N)',
      value: percent,
      unit: '%',
      level: 'ideal',
      statusLabel: 'İyi',
      advice: 'Toprak toplam azot kapsamı iyi düzeydedir.',
    };
  }
  return {
    label: 'Toplam Azot (N)',
    value: percent,
    unit: '%',
    level: 'ideal',
    statusLabel: 'Yüksek',
    advice: 'Toprak toplam azotça zengindir; aşırı azot uygulamasından kaçının.',
  };
}

export interface SoilComparisonRow {
  key: SoilComparisonKey;
  category: 'core' | 'nitrogen' | 'micro';
  label: string;
  unit: string;
  olderValue?: number;
  newerValue?: number;
  olderStatus?: SoilStatusSummary;
  newerStatus?: SoilStatusSummary;
  delta?: number;
  trend: ComparisonTrend;
}

export interface SoilComparisonReport {
  older: SoilAnalysis;
  newer: SoilAnalysis;
  coreRows: SoilComparisonRow[];
  extraRows: SoilComparisonRow[];
  textureComparison: {
    older?: string;
    newer?: string;
    changed: boolean;
  };
  depthComparison: {
    older?: string;
    newer?: string;
    mismatch: boolean;
  };
  daysBetween: number;
  summary: {
    improvedCount: number;
    worsenedCount: number;
    unchangedCount: number;
    changedCount: number;
    comparedMetricCount: number;
  };
}

function getCoreStatus(
  key: SoilParameterEvaluation['key'],
  val: number | undefined,
): SoilStatusSummary | undefined {
  if (val === undefined) return undefined;
  let ev: SoilParameterEvaluation;
  switch (key) {
    case 'ph':
      ev = evaluatePh(val);
      break;
    case 'organicMatterPercent':
      ev = evaluateOrganicMatter(val);
      break;
    case 'phosphorus':
      ev = evaluatePhosphorus(val);
      break;
    case 'potassium':
      ev = evaluatePotassium(val);
      break;
    case 'limePercent':
      ev = evaluateLime(val);
      break;
    case 'salinityEc':
      ev = evaluateSalinity(val);
      break;
  }
  return { level: ev.level, statusLabel: ev.statusLabel };
}

export function parseMicroElementKey(rawKey: string): MicroElementKey | null {
  const norm = rawKey.trim().toLocaleLowerCase('tr-TR');
  if (/^fe(?:\b|[\s(])/.test(norm) || norm.includes('demir')) return 'Fe';
  if (/^zn(?:\b|[\s(])/.test(norm) || norm.includes('çinko') || norm.includes('cinko')) return 'Zn';
  if (/^mn(?:\b|[\s(])/.test(norm) || norm.includes('mangan')) return 'Mn';
  if (/^cu(?:\b|[\s(])/.test(norm) || norm.includes('bakır') || norm.includes('bakir')) return 'Cu';
  if (/^b(?:\b|[\s(])/.test(norm) || norm.includes('bor')) return 'B';
  return null;
}

export function readMicroElementValue(
  microElements: Record<string, number> | undefined,
  element: MicroElementKey,
): number | undefined {
  if (!microElements) return undefined;
  const direct = microElements[element];
  if (typeof direct === 'number' && Number.isFinite(direct)) return direct;
  const lower = microElements[element.toLowerCase()];
  if (typeof lower === 'number' && Number.isFinite(lower)) return lower;
  for (const [key, val] of Object.entries(microElements)) {
    if (
      typeof val === 'number' &&
      Number.isFinite(val) &&
      parseMicroElementKey(key) === element
    ) {
      return val;
    }
  }
  return undefined;
}

function readMicroValue(
  analysis: SoilAnalysis,
  element: MicroElementKey,
): number | undefined {
  return readMicroElementValue(analysis.microElements, element);
}

/**
 * Aynı tarlaya ait iki farklı tarihteki toprak analizini karşılaştırır
 * ve her parametrenin iyileşme / kötüleşme yönünü belirler.
 */
export function compareSoilAnalyses(
  older: SoilAnalysis,
  newer: SoilAnalysis,
): SoilComparisonRow[] {
  const metrics: {
    key: SoilParameterEvaluation['key'];
    label: string;
    unit: string;
  }[] = [
    { key: 'ph', label: 'pH', unit: '' },
    { key: 'organicMatterPercent', label: 'Organik Madde', unit: '%' },
    { key: 'phosphorus', label: 'Fosfor (P₂O₅)', unit: 'kg/da' },
    { key: 'potassium', label: 'Potasyum (K₂O)', unit: 'kg/da' },
    { key: 'limePercent', label: 'Kireç (CaCO₃)', unit: '%' },
    { key: 'salinityEc', label: 'Tuzluluk (EC)', unit: 'mS/cm' },
  ];

  return metrics.map((m) => {
    const olderVal = older[m.key];
    const newerVal = newer[m.key];
    const olderStatus = getCoreStatus(m.key, olderVal);
    const newerStatus = getCoreStatus(m.key, newerVal);

    if (olderVal === undefined || newerVal === undefined) {
      return {
        key: m.key,
        category: 'core',
        label: m.label,
        unit: m.unit,
        olderValue: olderVal,
        newerValue: newerVal,
        olderStatus,
        newerStatus,
        delta: undefined,
        trend: 'unchanged',
      };
    }

    const delta = Math.round((newerVal - olderVal) * 100) / 100;
    if (Math.abs(delta) < 0.01) {
      return {
        key: m.key,
        category: 'core',
        label: m.label,
        unit: m.unit,
        olderValue: olderVal,
        newerValue: newerVal,
        olderStatus,
        newerStatus,
        delta: 0,
        trend: 'unchanged',
      };
    }

    let trend: ComparisonTrend = 'changed';
    if (m.key === 'ph') {
      // Nötr ideal merkez 7.0'a yaklaşmak iyileşmedir
      const oldDist = Math.abs(olderVal - 7.0);
      const newDist = Math.abs(newerVal - 7.0);
      if (newDist < oldDist) trend = 'improved';
      else if (newDist > oldDist) trend = 'worsened';
    } else if (m.key === 'organicMatterPercent') {
      trend = delta > 0 ? 'improved' : 'worsened';
    } else if (m.key === 'phosphorus') {
      // 9 kg/da altına kadar artış iyileşmedir
      if (olderVal < 9 && delta > 0) trend = 'improved';
      else if (newerVal < 6 && delta < 0) trend = 'worsened';
    } else if (m.key === 'potassium') {
      if (olderVal < 30 && delta > 0) trend = 'improved';
      else if (newerVal < 20 && delta < 0) trend = 'worsened';
    } else if (m.key === 'salinityEc') {
      trend = delta < 0 ? 'improved' : 'worsened';
    } else if (m.key === 'limePercent') {
      if (olderVal > 15 && delta < 0) trend = 'improved';
      else if (newerVal > 15 && delta > 0) trend = 'worsened';
    }

    return {
      key: m.key,
      category: 'core',
      label: m.label,
      unit: m.unit,
      olderValue: olderVal,
      newerValue: newerVal,
      olderStatus,
      newerStatus,
      delta,
      trend,
    };
  });
}

/**
 * İki toprak analizini tüm temel + ek (Toplam Azot, DTPA mikro elementler, bünye, derinlik)
 * boyutlarıyla birlikte ayrıntılı karşılaştırma raporuna dönüştürür.
 */
export function buildDetailedSoilComparison(
  older: SoilAnalysis,
  newer: SoilAnalysis,
): SoilComparisonReport {
  const coreRows = compareSoilAnalyses(older, newer);
  const extraRows: SoilComparisonRow[] = [];

  // Toplam Azot (%)
  if (
    older.nitrogenPercent !== undefined ||
    newer.nitrogenPercent !== undefined
  ) {
    const oldN = older.nitrogenPercent;
    const newN = newer.nitrogenPercent;
    const oldStatus =
      oldN !== undefined
        ? {
            level: evaluateTotalNitrogen(oldN).level,
            statusLabel: evaluateTotalNitrogen(oldN).statusLabel,
          }
        : undefined;
    const newStatus =
      newN !== undefined
        ? {
            level: evaluateTotalNitrogen(newN).level,
            statusLabel: evaluateTotalNitrogen(newN).statusLabel,
          }
        : undefined;

    let delta: number | undefined;
    let trend: ComparisonTrend = 'unchanged';
    if (oldN !== undefined && newN !== undefined) {
      delta = Math.round((newN - oldN) * 1000) / 1000;
      if (Math.abs(delta) >= 0.005) {
        if (oldN < 0.17 && delta > 0) trend = 'improved';
        else if (newN < 0.09 && delta < 0) trend = 'worsened';
        else trend = 'changed';
      }
    }

    extraRows.push({
      key: 'nitrogenPercent',
      category: 'nitrogen',
      label: 'Toplam Azot (N)',
      unit: '%',
      olderValue: oldN,
      newerValue: newN,
      olderStatus: oldStatus,
      newerStatus: newStatus,
      delta,
      trend,
    });
  }

  // Yarayışlı Kükürt (ppm)
  if (older.sulfurPpm !== undefined || newer.sulfurPpm !== undefined) {
    const oldS = older.sulfurPpm;
    const newS = newer.sulfurPpm;
    const oldStatus =
      oldS !== undefined
        ? {
            level: evaluateSulfur(oldS).level,
            statusLabel: evaluateSulfur(oldS).statusLabel,
          }
        : undefined;
    const newStatus =
      newS !== undefined
        ? {
            level: evaluateSulfur(newS).level,
            statusLabel: evaluateSulfur(newS).statusLabel,
          }
        : undefined;

    let delta: number | undefined;
    let trend: ComparisonTrend = 'unchanged';
    if (oldS !== undefined && newS !== undefined) {
      delta = Math.round((newS - oldS) * 100) / 100;
      if (Math.abs(delta) >= 0.1) {
        if (oldS < 20 && delta > 0) trend = 'improved';
        else if (newS < 20 && delta < 0) trend = 'worsened';
        else trend = 'changed';
      }
    }

    extraRows.push({
      key: 'sulfurPpm',
      category: 'micro',
      label: 'Yarayışlı Kükürt (S)',
      unit: 'ppm',
      olderValue: oldS,
      newerValue: newS,
      olderStatus: oldStatus,
      newerStatus: newStatus,
      delta,
      trend,
    });
  }

  // DTPA Mikro Elementler (Fe, Zn, Mn, Cu) + Sıcak Su Bor (B)
  const microKeys: MicroElementKey[] = ['Fe', 'Zn', 'Mn', 'Cu', 'B'];
  for (const el of microKeys) {
    const oldVal = readMicroValue(older, el);
    const newVal = readMicroValue(newer, el);
    if (oldVal === undefined && newVal === undefined) continue;

    const std = DTPA_MICRO_STANDARDS[el];
    const oldEval = oldVal !== undefined ? evaluateMicroElement(el, oldVal) : undefined;
    const newEval = newVal !== undefined ? evaluateMicroElement(el, newVal) : undefined;

    let delta: number | undefined;
    let trend: ComparisonTrend = 'unchanged';
    if (oldVal !== undefined && newVal !== undefined) {
      delta = Math.round((newVal - oldVal) * 100) / 100;
      if (Math.abs(delta) >= 0.01) {
        if (oldVal < std.marginalLowPpm && delta > 0) {
          trend = 'improved';
        } else if (newVal < std.marginalLowPpm && delta < 0) {
          trend = 'worsened';
        } else {
          trend = 'changed';
        }
      }
    }

    extraRows.push({
      key: `micro_${el}`,
      category: 'micro',
      label: std.label,
      unit: 'ppm',
      olderValue: oldVal,
      newerValue: newVal,
      olderStatus: oldEval
        ? { level: oldEval.level, statusLabel: oldEval.statusLabel }
        : undefined,
      newerStatus: newEval
        ? { level: newEval.level, statusLabel: newEval.statusLabel }
        : undefined,
      delta,
      trend,
    });
  }

  const allComparable = [...coreRows, ...extraRows].filter(
    (r) => r.olderValue !== undefined && r.newerValue !== undefined,
  );
  const improvedCount = allComparable.filter((r) => r.trend === 'improved').length;
  const worsenedCount = allComparable.filter((r) => r.trend === 'worsened').length;
  const unchangedCount = allComparable.filter((r) => r.trend === 'unchanged').length;
  const changedCount = allComparable.filter((r) => r.trend === 'changed').length;

  const olderTexture = older.texture?.trim() || undefined;
  const newerTexture = newer.texture?.trim() || undefined;
  const olderDepth = older.sampleDepthCm?.trim() || undefined;
  const newerDepth = newer.sampleDepthCm?.trim() || undefined;

  const d1 = new Date(older.analysisDate).getTime();
  const d2 = new Date(newer.analysisDate).getTime();
  const daysBetween =
    Number.isFinite(d1) && Number.isFinite(d2)
      ? Math.round((d2 - d1) / (1000 * 60 * 60 * 24))
      : 0;

  return {
    older,
    newer,
    coreRows,
    extraRows,
    textureComparison: {
      older: olderTexture,
      newer: newerTexture,
      changed: Boolean(olderTexture && newerTexture && olderTexture !== newerTexture),
    },
    depthComparison: {
      older: olderDepth,
      newer: newerDepth,
      mismatch: Boolean(olderDepth && newerDepth && olderDepth !== newerDepth),
    },
    daysBetween,
    summary: {
      improvedCount,
      worsenedCount,
      unchangedCount,
      changedCount,
      comparedMetricCount: allComparable.length,
    },
  };
}
