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
  'Kumlu-Tınlı',
  'Tınlı',
  'Siltli-Tınlı',
  'Killi-Tınlı',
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
  if (ph <= 8.2) {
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
    advice: 'Kükürt uygulaması ve asidik gübreleme (Amonyum Sülfat vb.) önerilir.',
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
  if (percent < 4.0) {
    return {
      key: 'organicMatterPercent',
      label: 'Organik Madde',
      value: percent,
      unit: '%',
      level: 'ideal',
      statusLabel: 'Orta / İyi',
      advice: 'Türkiye tarım toprakları ortalamasına göre iyi seviyededir.',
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
      statusLabel: 'Yeterli / İdeal',
      advice: 'Ürünün ihtiyacına göre bakım dozu yeterlidir.',
    };
  }
  return {
    key: 'phosphorus',
    label: 'Yarayışlı Fosfor (P₂O₅)',
    value: kgPerDekar,
    unit: 'kg/da',
    level: 'ideal',
    statusLabel: 'Yüksek',
    advice: 'Toprakta fosfor birikimi yeterli; aşırı fosfor uygulaması çinko alımını baskılayabilir.',
  };
}

export function evaluatePotassium(kgPerDekar: number): SoilParameterEvaluation {
  if (kgPerDekar < 15.0) {
    return {
      key: 'potassium',
      label: 'Alınabilir Potasyum (K₂O)',
      value: kgPerDekar,
      unit: 'kg/da',
      level: 'critical',
      statusLabel: 'Düşük',
      advice: 'Potasyum Sülfat veya potasyumlu kompoze gübre takviyesi önerilir.',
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
      advice: 'Potasyum seven bitkilerde (pancar, mısır, meyve) destek gübreleme faydalıdır.',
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
      advice: 'Hastalık direnci ve kalite için toprak potasyum düzeyi yeterlidir.',
    };
  }
  return {
    key: 'potassium',
    label: 'Alınabilir Potasyum (K₂O)',
    value: kgPerDekar,
    unit: 'kg/da',
    level: 'ideal',
    statusLabel: 'Çok Yüksek',
    advice: 'Toprak potasyumca zengindir; ek potasyum gübrelemesine gerek yoktur.',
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

export interface SoilComparisonRow {
  key: SoilParameterEvaluation['key'];
  label: string;
  unit: string;
  olderValue?: number;
  newerValue?: number;
  delta?: number;
  trend: ComparisonTrend;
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

    if (olderVal === undefined || newerVal === undefined) {
      return {
        key: m.key,
        label: m.label,
        unit: m.unit,
        olderValue: olderVal,
        newerValue: newerVal,
        delta: undefined,
        trend: 'unchanged',
      };
    }

    const delta = Math.round((newerVal - olderVal) * 100) / 100;
    if (Math.abs(delta) < 0.01) {
      return {
        key: m.key,
        label: m.label,
        unit: m.unit,
        olderValue: olderVal,
        newerValue: newerVal,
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
      else if (newerVal < 15 && delta < 0) trend = 'worsened';
    } else if (m.key === 'salinityEc') {
      trend = delta < 0 ? 'improved' : 'worsened';
    } else if (m.key === 'limePercent') {
      if (olderVal > 15 && delta < 0) trend = 'improved';
      else if (newerVal > 15 && delta > 0) trend = 'worsened';
    }

    return {
      key: m.key,
      label: m.label,
      unit: m.unit,
      olderValue: olderVal,
      newerValue: newerVal,
      delta,
      trend,
    };
  });
}
