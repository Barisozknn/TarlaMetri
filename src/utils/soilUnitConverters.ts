import type { SoilAnalysis } from '../types';

export type PhosphorusInputUnit = 'kg_p2o5_da' | 'ppm_p2o5' | 'ppm_p';
export type PotassiumInputUnit = 'kg_k2o_da' | 'ppm_k2o' | 'ppm_k' | 'meq_100g';
export type SalinityInputUnit =
  | 'ece_ms_cm'
  | 'ece_us_cm'
  | 'ec_1_1_ms_cm'
  | 'ec_1_2_5_ms_cm'
  | 'total_salt_percent';

export const PHOSPHORUS_UNIT_OPTIONS: {
  id: PhosphorusInputUnit;
  label: string;
  shortLabel: string;
  hint: string;
}[] = [
  {
    id: 'kg_p2o5_da',
    label: 'kg P₂O₅ / da (TAGEM Standart)',
    shortLabel: 'kg P₂O₅/da',
    hint: 'Doğrudan kaydedilir.',
  },
  {
    id: 'ppm_p2o5',
    label: 'ppm P₂O₅ (mg/kg)',
    shortLabel: 'ppm P₂O₅',
    hint: '0–20 cm (250 ton toprak/da) kabulüyle ×0,25 katsayısıyla kg P₂O₅/da birimine çevrilir.',
  },
  {
    id: 'ppm_p',
    label: 'ppm P — Elementel (mg/kg)',
    shortLabel: 'ppm P',
    hint: '×2,291 (P→P₂O₅) ×0,25 (= ×0,573) katsayısıyla kg P₂O₅/da birimine çevrilir.',
  },
];

export const POTASSIUM_UNIT_OPTIONS: {
  id: PotassiumInputUnit;
  label: string;
  shortLabel: string;
  hint: string;
}[] = [
  {
    id: 'kg_k2o_da',
    label: 'kg K₂O / da (TAGEM Standart)',
    shortLabel: 'kg K₂O/da',
    hint: 'Doğrudan kaydedilir.',
  },
  {
    id: 'ppm_k2o',
    label: 'ppm K₂O (mg/kg)',
    shortLabel: 'ppm K₂O',
    hint: '0–20 cm (250 ton toprak/da) kabulüyle ×0,25 katsayısıyla kg K₂O/da birimine çevrilir.',
  },
  {
    id: 'ppm_k',
    label: 'ppm K — Elementel (mg/kg)',
    shortLabel: 'ppm K',
    hint: '×1,205 (K→K₂O) ×0,25 (= ×0,301) katsayısıyla kg K₂O/da birimine çevrilir.',
  },
  {
    id: 'meq_100g',
    label: 'meq / 100 g K',
    shortLabel: 'meq/100g',
    hint: '×391 (ppm K) ×0,301 (= ×117,8) katsayısıyla kg K₂O/da birimine çevrilir.',
  },
];

export const SALINITY_UNIT_OPTIONS: {
  id: SalinityInputUnit;
  label: string;
  shortLabel: string;
  hint: string;
}[] = [
  {
    id: 'ece_ms_cm',
    label: 'ECe mS/cm (dS/m — Saturasyon)',
    shortLabel: 'mS/cm (ECe)',
    hint: 'FAO-29 saturasyon çamuru standardı; doğrudan kaydedilir.',
  },
  {
    id: 'ece_us_cm',
    label: 'ECe µS/cm (Mikrosiemens)',
    shortLabel: 'µS/cm',
    hint: '÷1000 ile mS/cm (dS/m) birimine çevrilir (ör. 650 µS/cm → 0,65 mS/cm).',
  },
  {
    id: 'ec_1_1_ms_cm',
    label: '1:1 Toprak:Su EC (mS/cm)',
    shortLabel: '1:1 mS/cm',
    hint: 'Orta bünyeli topraklar için ≈ ×2,0 ile saturasyon ECe eşdeğerine çevrilir.',
  },
  {
    id: 'ec_1_2_5_ms_cm',
    label: '1:2,5 Toprak:Su EC (mS/cm)',
    shortLabel: '1:2,5 mS/cm',
    hint: 'Türkiye laboratuvarları 1:2,5 ekstraktı için ≈ ×3,2 ile ECe eşdeğerine çevrilir.',
  },
  {
    id: 'total_salt_percent',
    label: '% Toplam Tuz (TAGEM / Saturasyon)',
    shortLabel: '% Toplam Tuz',
    hint: 'TAGEM sınıf eşiklerine göre (%0,15→2 · %0,35→4 · %0,65→8 dS/m) ECe eşdeğerine çevrilir.',
  },
];

function round2(val: number): number {
  return Math.round(val * 100) / 100;
}

/**
 * Farklı laboratuvar fosfor birimlerini TAGEM standart `kg P₂O₅/da` birimine çevirir.
 * Referans: 0–20 cm işlenmiş katman ≈ 250 ton toprak/da; P → P₂O₅ molekül ağırlığı katsayısı 2,291.
 */
export function convertPhosphorusToKgP2O5PerDekar(
  value: number,
  unit: PhosphorusInputUnit,
): number {
  if (!Number.isFinite(value) || value < 0) return 0;
  switch (unit) {
    case 'kg_p2o5_da':
      return round2(value);
    case 'ppm_p2o5':
      return round2(value * 0.25);
    case 'ppm_p':
      return round2(value * 0.25 * 2.291);
  }
}

/**
 * Farklı laboratuvar potasyum birimlerini TAGEM standart `kg K₂O/da` birimine çevirir.
 * Referans: 0–20 cm ≈ 250 ton toprak/da; K → K₂O katsayısı 1,205; 1 meq/100g K = 391 ppm K.
 */
export function convertPotassiumToKgK2OPerDekar(
  value: number,
  unit: PotassiumInputUnit,
): number {
  if (!Number.isFinite(value) || value < 0) return 0;
  switch (unit) {
    case 'kg_k2o_da':
      return round2(value);
    case 'ppm_k2o':
      return round2(value * 0.25);
    case 'ppm_k':
      return round2(value * 0.25 * 1.205);
    case 'meq_100g':
      return round2(value * 391 * 0.25 * 1.205);
  }
}

/**
 * Farklı tuzluluk / iletkenlik rapor birimlerini FAO-29 saturasyon çamuru
 * eşdeğeri olan `ECe (mS/cm = dS/m)` birimine çevirir.
 */
export function convertSalinityToEceMsCm(
  value: number,
  unit: SalinityInputUnit,
): number {
  if (!Number.isFinite(value) || value < 0) return 0;
  switch (unit) {
    case 'ece_ms_cm':
      return round2(value);
    case 'ece_us_cm':
      return round2(value / 1000);
    case 'ec_1_1_ms_cm':
      return round2(value * 2.0);
    case 'ec_1_2_5_ms_cm':
      return round2(value * 3.2);
    case 'total_salt_percent': {
      // TAGEM / Ülgen & Yurtsever (1995) % Toplam Tuz <-> USDA ECe (dS/m) parçalı doğrusal eşleşme:
      // 0% -> 0, 0.15% -> 2.0, 0.35% -> 4.0, 0.65% -> 8.0, >0.65% eğim ~12.5 dS/m/%
      if (value <= 0.15) {
        return round2((value / 0.15) * 2.0);
      }
      if (value <= 0.35) {
        return round2(2.0 + ((value - 0.15) / 0.2) * 2.0);
      }
      if (value <= 0.65) {
        return round2(4.0 + ((value - 0.35) / 0.3) * 4.0);
      }
      return round2(8.0 + (value - 0.65) * 12.5);
    }
  }
}

/**
 * Türkiye toprak analizi raporlarında yaygın olan Su ile Doygunluk (Saturasyon %)
 * değerinden standart toprak bünyesini tahmin eder.
 * Kaynak: Ülgen & Yurtsever (1995) — TAGEM Toprak Bünyesi Saturasyon Sınıfları.
 */
export function classifyTextureFromSaturationPercent(
  saturationPercent: number,
): string | null {
  if (!Number.isFinite(saturationPercent) || saturationPercent <= 0) return null;
  if (saturationPercent < 30) return 'Kumlu';
  if (saturationPercent < 40) return 'Kumlu-Tınlı';
  if (saturationPercent < 50) return 'Tınlı';
  if (saturationPercent <= 70) return 'Killi-Tınlı';
  return 'Killi';
}

export interface AnalysisMetadataWarning {
  id: 'stale-analysis' | 'subsoil-depth';
  severity: 'warning' | 'info';
  title: string;
  detail: string;
}

/**
 * Toprak analizinin güncelliğini (>3 yıl) ve numune derinliğinin yıllık tarla
 * bitkileriyle uyumunu (30-60 / 60-90 cm alt katman kontrolü) denetler.
 */
export function evaluateAnalysisMetadataWarnings(
  analysis: Pick<SoilAnalysis, 'analysisDate' | 'sampleDepthCm'>,
  referenceDate: Date = new Date(),
): AnalysisMetadataWarning[] {
  const warnings: AnalysisMetadataWarning[] = [];

  if (analysis.analysisDate) {
    const parsed = new Date(analysis.analysisDate);
    if (!Number.isNaN(parsed.getTime())) {
      const diffMs = referenceDate.getTime() - parsed.getTime();
      const ageYears = diffMs / (1000 * 60 * 60 * 24 * 365.25);
      if (ageYears > 3.0) {
        const roundedYears = Math.floor(ageYears);
        warnings.push({
          id: 'stale-analysis',
          severity: 'warning',
          title: `Eski Toprak Analizi (${roundedYears}+ yıl önce)`,
          detail: `Bu analiz ${new Date(analysis.analysisDate).toLocaleDateString('tr-TR')} tarihlidir. Yarayışlı fosfor, potasyum, organik madde ve tuzluluk 3 yıl içinde belirgin değişebildiğinden güncel bir laboratuvar analizi yaptırmanız önerilir.`,
        });
      }
    }
  }

  if (analysis.sampleDepthCm) {
    const depth = analysis.sampleDepthCm.trim().toLocaleLowerCase('tr-TR');
    if (depth.includes('30-60') || depth.includes('60-90')) {
      warnings.push({
        id: 'subsoil-depth',
        severity: 'warning',
        title: `Alt Katman Numunesi (${analysis.sampleDepthCm})`,
        detail:
          'Bu analiz 30 cm altı derin toprak profilinden alınmıştır. Yıllık tarla bitkileri (tahıl, mısır, ayçiçeği, çeltik, baklagiller) için standart değerlendirme 0–30 cm yüzey numunesiyle yapılmalıdır; alt katmanda organik madde ve fosfor doğal olarak daha düşük çıkabilir.',
      });
    }
  }

  return warnings;
}
