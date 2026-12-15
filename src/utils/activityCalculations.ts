import type { Field, FieldActivity } from '../types';

function round2(value: number): number {
  return Math.round(value * 100) / 100;
}

/**
 * Toplam gübre miktarından dekara düşen miktarı hesaplar.
 */
export function calculateAmountPerDekar(
  totalAmount: number,
  areaDekar: number,
): number {
  if (!Number.isFinite(totalAmount) || !Number.isFinite(areaDekar)) return 0;
  if (totalAmount <= 0 || areaDekar <= 0) return 0;
  return round2(totalAmount / areaDekar);
}

/**
 * Dekara uygulanan miktardan toplam gübre miktarını hesaplar.
 */
export function calculateTotalFromPerDekar(
  amountPerDekar: number,
  areaDekar: number,
): number {
  if (!Number.isFinite(amountPerDekar) || !Number.isFinite(areaDekar)) return 0;
  if (amountPerDekar <= 0 || areaDekar <= 0) return 0;
  return round2(amountPerDekar * areaDekar);
}

/**
 * Hasat miktarını kg'a çevirip dekar başına verimi (kg/da) hesaplar.
 */
export function calculateHarvestYield(
  amount: number,
  unit: 'kg' | 'ton',
  areaDekar: number,
): { totalYieldKg: number; yieldPerDekarKg: number } {
  if (!Number.isFinite(amount) || amount <= 0 || !Number.isFinite(areaDekar) || areaDekar <= 0) {
    return { totalYieldKg: 0, yieldPerDekarKg: 0 };
  }
  const totalYieldKg = round2(unit === 'ton' ? amount * 1000 : amount);
  const yieldPerDekarKg = round2(totalYieldKg / areaDekar);
  return { totalYieldKg, yieldPerDekarKg };
}

/**
 * Toplam hasat miktarı (kg) ve kg satış fiyatından (TL/kg) toplam hasat gelirini hesaplar.
 */
export function calculateHarvestRevenue(
  totalYieldKg: number,
  salePricePerKgTry?: number,
): number | undefined {
  if (
    !Number.isFinite(totalYieldKg) ||
    totalYieldKg <= 0 ||
    salePricePerKgTry === undefined ||
    !Number.isFinite(salePricePerKgTry) ||
    salePricePerKgTry <= 0
  ) {
    return undefined;
  }
  return round2(totalYieldKg * salePricePerKgTry);
}

export interface BulkDistributionItem {
  fieldId: string;
  totalAmount: number;
  amountPerDekar: number;
  costShare?: number;
}

/**
 * Toplu gübreleme veya maliyet girişini seçili tarlalara dekar oranında dağıtır.
 * - mode === 'perDekar': Her tarla kendi dekarı * amount alır.
 * - mode === 'total': Toplam miktar tarlaların dekar payına göre dağıtılır (yuvarlama farkı son tarlada dengelenir).
 */
export function distributeBulkApplication(
  fields: Pick<Field, 'id' | 'calculatedAreaDekar'>[],
  inputAmount: number,
  mode: 'total' | 'perDekar',
  totalCost?: number,
): BulkDistributionItem[] {
  const validFields = fields.filter((f) => f.calculatedAreaDekar > 0);
  if (validFields.length === 0) return [];

  const totalDekar = validFields.reduce((sum, f) => sum + f.calculatedAreaDekar, 0);
  if (totalDekar <= 0) return [];

  const hasCost =
    totalCost !== undefined && Number.isFinite(totalCost) && totalCost > 0;

  let remainingAmount = mode === 'total' && inputAmount > 0 ? round2(inputAmount) : 0;
  let remainingCost = hasCost ? round2(totalCost!) : 0;

  return validFields.map((field, index) => {
    const isLast = index === validFields.length - 1;
    const shareRatio = field.calculatedAreaDekar / totalDekar;

    let fieldTotal = 0;
    let fieldPerDekar = 0;

    if (inputAmount > 0 && Number.isFinite(inputAmount)) {
      if (mode === 'perDekar') {
        fieldPerDekar = round2(inputAmount);
        fieldTotal = round2(inputAmount * field.calculatedAreaDekar);
      } else {
        fieldTotal = isLast
          ? round2(Math.max(0, remainingAmount))
          : round2(inputAmount * shareRatio);
        remainingAmount = round2(remainingAmount - fieldTotal);
        fieldPerDekar = calculateAmountPerDekar(
          fieldTotal,
          field.calculatedAreaDekar,
        );
      }
    }

    let costShare: number | undefined;
    if (hasCost) {
      costShare = isLast
        ? round2(Math.max(0, remainingCost))
        : round2(totalCost! * shareRatio);
      remainingCost = round2(remainingCost - costShare);
    }

    return {
      fieldId: field.id,
      totalAmount: fieldTotal,
      amountPerDekar: fieldPerDekar,
      costShare,
    };
  });
}

export interface PhiWarningInfo {
  productName: string;
  applicationDate: string;
  phiDays: number;
  safeHarvestDate: string; // YYYY-MM-DD
  remainingDays: number;
}

function parseLocalDate(dateStr: string): Date | null {
  const isoPart = dateStr.slice(0, 10);
  const parts = isoPart.split('-').map(Number);
  if (parts.length !== 3 || parts.some((n) => !Number.isFinite(n))) {
    const parsed = new Date(dateStr);
    return Number.isNaN(parsed.getTime()) ? null : parsed;
  }
  return new Date(parts[0], parts[1] - 1, parts[2]);
}

function toIsoDate(d: Date): string {
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

/**
 * Bir tarlanın ilaçlama kayıtlarını tarayarak hasat bekleme süresi (PHI)
 * henüz dolmamış en geç bitişli uyarıyı döndürür.
 */
export function getActivePhiWarning(
  activities: FieldActivity[],
  referenceDate: Date = new Date(),
): PhiWarningInfo | null {
  const refDay = new Date(
    referenceDate.getFullYear(),
    referenceDate.getMonth(),
    referenceDate.getDate(),
  );

  let latestWarning: PhiWarningInfo | null = null;
  let latestSafeTime = 0;

  for (const act of activities) {
    if (act.activityType !== 'pesticide') continue;
    const phiDays = act.pesticideDetails?.phiDays;
    if (!phiDays || phiDays <= 0) continue;

    const appDate = parseLocalDate(act.date);
    if (!appDate) continue;

    const safeDate = new Date(appDate.getTime());
    safeDate.setDate(safeDate.getDate() + Math.ceil(phiDays));

    const diffMs = safeDate.getTime() - refDay.getTime();
    const remainingDays = Math.ceil(diffMs / (1000 * 60 * 60 * 24));

    if (remainingDays > 0 && safeDate.getTime() > latestSafeTime) {
      latestSafeTime = safeDate.getTime();
      latestWarning = {
        productName: act.pesticideDetails?.productName || 'İlaçlama',
        applicationDate: toIsoDate(appDate),
        phiDays: Math.ceil(phiDays),
        safeHarvestDate: toIsoDate(safeDate),
        remainingDays,
      };
    }
  }

  return latestWarning;
}
