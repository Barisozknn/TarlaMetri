import type { Field, FieldActivity } from '../types';

export interface NpkRatio {
  /** Saf Azot (N) yüzdesi (0–100) */
  n: number;
  /** Saf Fosfor (P₂O₅) yüzdesi (0–100) */
  p: number;
  /** Saf Potasyum (K₂O) yüzdesi (0–100) */
  k: number;
}

export interface NpkBudgetSummary {
  totalNitrogenKg: number;
  totalPhosphorusKg: number;
  totalPotassiumKg: number;
  nitrogenPerDekarKg: number;
  phosphorusPerDekarKg: number;
  potassiumPerDekarKg: number;
  applicationCount: number;
  unclassifiedCount: number;
  unclassifiedNames: string[];
}

export interface FieldNpkBudgetRow extends NpkBudgetSummary {
  fieldId: string;
  fieldName: string;
  areaDekar: number;
  cropName?: string;
}

export interface NpkReportResult {
  totals: NpkBudgetSummary;
  rows: FieldNpkBudgetRow[];
  totalAreaDekar: number;
}

const KNOWN_FERTILIZER_RATIOS: { match: string[]; ratio: NpkRatio }[] = [
  { match: ['üre', 'ure'], ratio: { n: 46, p: 0, k: 0 } },
  { match: ['dap'], ratio: { n: 18, p: 46, k: 0 } },
  { match: ['map'], ratio: { n: 12, p: 61, k: 0 } },
  { match: ['amonyum sülfat', 'amonyum sulfat', 'şeker gübresi', 'seker gubresi'], ratio: { n: 21, p: 0, k: 0 } },
  { match: ['can (%26)', 'amonyum nitrat / can', 'can 26'], ratio: { n: 26, p: 0, k: 0 } },
  { match: ['amonyum nitrat'], ratio: { n: 33, p: 0, k: 0 } },
  { match: ['uan-32', 'uan 32', 'üan-32', 'üan 32'], ratio: { n: 32, p: 0, k: 0 } },
  { match: ['potasyum sülfat', 'potasyum sulfat'], ratio: { n: 0, p: 0, k: 50 } },
  { match: ['potasyum klorür', 'potasyum klorur', 'mop'], ratio: { n: 0, p: 0, k: 60 } },
  { match: ['potasyum nitrat'], ratio: { n: 13, p: 0, k: 46 } },
  { match: ['kalsiyum nitrat'], ratio: { n: 15.5, p: 0, k: 0 } },
  { match: ['tsp', 'triple süperfosfat', 'triple superfosfat'], ratio: { n: 0, p: 43, k: 0 } },
];

function round2(val: number): number {
  return Math.round(val * 100) / 100;
}

/**
 * Gübre adından Saf N - P₂O₅ - K₂O yüzdelerini çıkarır.
 * Hem standart katalog gübrelerini hem de "18-18-18", "%33 AN" gibi özel isimleri destekler.
 */
export function parseFertilizerNpkRatio(fertilizerType?: string): NpkRatio | null {
  if (!fertilizerType || !fertilizerType.trim()) return null;
  const raw = fertilizerType.trim();
  const normalized = raw.toLocaleLowerCase('tr-TR');

  // 1. Öncelik: Açık N-P-K üçlüsü (ör. "18-46-0", "20-20-0", "15-15-15", "13.24.12")
  // Aynı ayırıcı (- veya .) kullanılmalı; "15.05.26" / "12/04/25" gibi tarih kalıpları elenir
  const tripletMatch = normalized.match(
    /(?:^|[^\d])(\d{1,2}(?:[.,]\d)?)\s*([-./])\s*(\d{1,2}(?:[.,]\d)?)\s*\2\s*(\d{1,2}(?:[.,]\d)?)(?:[^\d]|$)/,
  );
  if (tripletMatch) {
    const [, p1Raw, sep, p2Raw, p3Raw] = tripletMatch;
    const hasLeadingZero = /^0\d/.test(p1Raw) || /^0\d/.test(p2Raw);
    const n = Number(p1Raw.replace(',', '.'));
    const p = Number(p2Raw.replace(',', '.'));
    const k = Number(p3Raw.replace(',', '.'));
    const hasExplicitNpkContext = /\b(?:npk|kompoze|taban|gübre|gubre)\b/.test(normalized);
    const looksLikeDate =
      (sep === '.' || sep === '/') &&
      !hasExplicitNpkContext &&
      Number.isInteger(n) &&
      Number.isInteger(p) &&
      Number.isInteger(k) &&
      n >= 1 &&
      n <= 31 &&
      p >= 1 &&
      p <= 12 &&
      k >= 20 &&
      k <= 39;

    if (
      !hasLeadingZero &&
      !looksLikeDate &&
      sep !== '/' &&
      Number.isFinite(n) &&
      Number.isFinite(p) &&
      Number.isFinite(k) &&
      n >= 0 &&
      p >= 0 &&
      k >= 0 &&
      n + p + k > 0 &&
      n + p + k <= 100
    ) {
      return { n, p, k };
    }
  }

  // 2. Tekli açık yüzde kalıpları (ör. "%46 N", "%50 K2O", "%43 P2O5")
  const explicitN = normalized.match(/%?\s*(\d{1,2}(?:[.,]\d)?)\s*%?\s*(?:n\b|azot)/);
  const explicitP = normalized.match(/%?\s*(\d{1,2}(?:[.,]\d)?)\s*%?\s*(?:p2o5|p₂o₅|fosfor)/);
  const explicitK = normalized.match(/%?\s*(\d{1,2}(?:[.,]\d)?)\s*%?\s*(?:k2o|k₂o|potasyum)/);

  if (explicitN || explicitP || explicitK) {
    const n = explicitN ? Number(explicitN[1].replace(',', '.')) : 0;
    const p = explicitP ? Number(explicitP[1].replace(',', '.')) : 0;
    const k = explicitK ? Number(explicitK[1].replace(',', '.')) : 0;
    if (n + p + k > 0 && n + p + k <= 100) {
      return { n, p, k };
    }
  }

  // 3. Bilinen gübre adı + varsa içindeki yüzde (ör. "Amonyum Nitrat (%26)" veya "Amonyum Sülfat (%21)")
  const anyPercentMatch = normalized.match(/%\s*(\d{1,2}(?:[.,]\d)?)/);
  const anyPercent = anyPercentMatch
    ? Number(anyPercentMatch[1].replace(',', '.'))
    : null;

  for (const entry of KNOWN_FERTILIZER_RATIOS) {
    if (entry.match.some((kw) => normalized.includes(kw))) {
      // Tek besinli gübrede özel bir yüzde belirtilmişse (ör. %26 CAN vs %33 AN) onu kullan
      if (anyPercent !== null && anyPercent > 0 && anyPercent <= 100) {
        const nonZeroCount = [entry.ratio.n, entry.ratio.p, entry.ratio.k].filter(
          (v) => v > 0,
        ).length;
        if (nonZeroCount === 1) {
          return {
            n: entry.ratio.n > 0 ? anyPercent : 0,
            p: entry.ratio.p > 0 ? anyPercent : 0,
            k: entry.ratio.k > 0 ? anyPercent : 0,
          };
        }
      }
      return entry.ratio;
    }
  }

  return null;
}

function toKilograms(
  amount: number,
  unit: 'kg' | 'litre' | 'ton',
  fertilizerType?: string,
): number {
  if (!Number.isFinite(amount) || amount <= 0) return 0;
  if (unit === 'ton') return amount * 1000;
  if (unit === 'litre' && fertilizerType) {
    const norm = fertilizerType.toLocaleLowerCase('tr-TR');
    // UAN-32 sıvı gübresi yoğunluğu ~1,32 kg/L (standart tarım kimyası)
    if (norm.includes('uan-32') || norm.includes('uan 32') || norm.includes('üan-32')) {
      return amount * 1.32;
    }
  }
  // Genel sıvı NPK gübrelerinde 1 litre ≈ 1 kg tarımsal pratik kabulü
  return amount;
}

/**
 * Verilen gübreleme işlemleri ve tarla alanına göre toplam ve dekar başına
 * Saf N, P₂O₅ ve K₂O (kg & kg/da) bütçesini hesaplar.
 */
export function calculateNpkBudget(
  activities: FieldActivity[],
  areaDekar: number,
): NpkBudgetSummary {
  let totalN = 0;
  let totalP = 0;
  let totalK = 0;
  let applicationCount = 0;
  let unclassifiedCount = 0;
  const unclassifiedSet = new Set<string>();

  for (const act of activities) {
    if (act.activityType !== 'fertilizer' || !act.fertilizerDetails) continue;
    const fert = act.fertilizerDetails;
    const ratio = parseFertilizerNpkRatio(fert.fertilizerType);
    const kgAmount = toKilograms(fert.totalAmount, fert.unit, fert.fertilizerType);

    if (!ratio || kgAmount <= 0) {
      unclassifiedCount += 1;
      if (fert.fertilizerType.trim()) {
        unclassifiedSet.add(fert.fertilizerType.trim());
      }
      continue;
    }

    totalN += kgAmount * (ratio.n / 100);
    totalP += kgAmount * (ratio.p / 100);
    totalK += kgAmount * (ratio.k / 100);
    applicationCount += 1;
  }

  const safeArea = areaDekar > 0 ? areaDekar : 0;

  return {
    totalNitrogenKg: round2(totalN),
    totalPhosphorusKg: round2(totalP),
    totalPotassiumKg: round2(totalK),
    nitrogenPerDekarKg: safeArea > 0 ? round2(totalN / safeArea) : 0,
    phosphorusPerDekarKg: safeArea > 0 ? round2(totalP / safeArea) : 0,
    potassiumPerDekarKg: safeArea > 0 ? round2(totalK / safeArea) : 0,
    applicationCount,
    unclassifiedCount,
    unclassifiedNames: Array.from(unclassifiedSet),
  };
}

/**
 * Birden fazla tarla için tarla bazlı ve işletme geneli Saf NPK Gübre Bütçesini çıkarır.
 */
export function calculateNpkBudgetByField(
  activities: FieldActivity[],
  fields: Field[],
): NpkReportResult {
  const fieldById = new Map(fields.map((f) => [f.id, f]));
  const grouped = new Map<string, FieldActivity[]>();

  for (const act of activities) {
    if (act.activityType !== 'fertilizer' || !act.fertilizerDetails) continue;
    const list = grouped.get(act.fieldId) ?? [];
    list.push(act);
    grouped.set(act.fieldId, list);
  }

  const rows: FieldNpkBudgetRow[] = [];
  let sumN = 0;
  let sumP = 0;
  let sumK = 0;
  let sumApps = 0;
  let sumUnclassified = 0;
  let totalAreaDekar = 0;
  const unclassifiedAll = new Set<string>();

  for (const [fieldId, fieldActs] of grouped.entries()) {
    const field = fieldById.get(fieldId);
    const areaDekar = field?.calculatedAreaDekar ?? 0;
    const budget = calculateNpkBudget(fieldActs, areaDekar);

    if (budget.applicationCount === 0 && budget.unclassifiedCount === 0) continue;

    rows.push({
      fieldId,
      fieldName: field?.customName ?? 'Silinmiş Tarla',
      areaDekar,
      cropName: field?.currentCrop,
      ...budget,
    });

    sumN += budget.totalNitrogenKg;
    sumP += budget.totalPhosphorusKg;
    sumK += budget.totalPotassiumKg;
    sumApps += budget.applicationCount;
    sumUnclassified += budget.unclassifiedCount;
    budget.unclassifiedNames.forEach((n) => unclassifiedAll.add(n));
    if (budget.applicationCount > 0 && areaDekar > 0) {
      totalAreaDekar += areaDekar;
    }
  }

  rows.sort(
    (a, b) =>
      b.nitrogenPerDekarKg +
      b.phosphorusPerDekarKg +
      b.potassiumPerDekarKg -
      (a.nitrogenPerDekarKg + a.phosphorusPerDekarKg + a.potassiumPerDekarKg),
  );

  const safeTotalArea = round2(totalAreaDekar);

  return {
    totalAreaDekar: safeTotalArea,
    rows,
    totals: {
      totalNitrogenKg: round2(sumN),
      totalPhosphorusKg: round2(sumP),
      totalPotassiumKg: round2(sumK),
      nitrogenPerDekarKg: safeTotalArea > 0 ? round2(sumN / safeTotalArea) : 0,
      phosphorusPerDekarKg: safeTotalArea > 0 ? round2(sumP / safeTotalArea) : 0,
      potassiumPerDekarKg: safeTotalArea > 0 ? round2(sumK / safeTotalArea) : 0,
      applicationCount: sumApps,
      unclassifiedCount: sumUnclassified,
      unclassifiedNames: Array.from(unclassifiedAll),
    },
  };
}
