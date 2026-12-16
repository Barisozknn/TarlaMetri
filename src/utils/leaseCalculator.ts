import type { Field, FieldLeaseInfo, LeaseType } from '../types';

function round2(n: number): number {
  return Math.round(n * 100) / 100;
}

export interface HarvestLeaseSplit {
  leaseType: LeaseType;
  landlordName?: string;
  landlordSharePercent?: number;
  landlordShareKg?: number;
  landlordShareTry?: number;
  farmerNetYieldKg: number;
  farmerNetRevenueTry?: number;
}

/**
 * Sabit nakit icar anlaşmasında yıllık toplam kira tutarını (TL) hesaplar.
 * Öncelik annualRentTry alanındadır; yoksa rentPerDekarTry × dekar hesaplanır.
 */
export function getEffectiveAnnualRentTry(
  leaseInfo: FieldLeaseInfo | undefined,
  areaDekar: number,
): number | undefined {
  if (!leaseInfo || leaseInfo.leaseType !== 'fixed_cash') return undefined;
  if (
    leaseInfo.annualRentTry !== undefined &&
    Number.isFinite(leaseInfo.annualRentTry) &&
    leaseInfo.annualRentTry > 0
  ) {
    return round2(leaseInfo.annualRentTry);
  }
  if (
    leaseInfo.rentPerDekarTry !== undefined &&
    Number.isFinite(leaseInfo.rentPerDekarTry) &&
    leaseInfo.rentPerDekarTry > 0 &&
    Number.isFinite(areaDekar) &&
    areaDekar > 0
  ) {
    return round2(leaseInfo.rentPerDekarTry * areaDekar);
  }
  return undefined;
}

/**
 * Kiralık (rented) tarlanın hasat miktarı ve gelirine göre tarla sahibi payı
 * ile çiftçinin net ürün/gelir payını hesaplar.
 */
export function calculateHarvestLeaseSplit(
  field: Pick<Field, 'ownershipType' | 'calculatedAreaDekar' | 'leaseInfo'>,
  totalYieldKg: number,
  totalRevenueTry?: number,
): HarvestLeaseSplit | null {
  if (field.ownershipType !== 'rented' || !field.leaseInfo) return null;
  if (!Number.isFinite(totalYieldKg) || totalYieldKg <= 0) return null;

  const lease = field.leaseInfo;
  const hasRevenue =
    totalRevenueTry !== undefined &&
    Number.isFinite(totalRevenueTry) &&
    totalRevenueTry > 0;

  if (lease.leaseType === 'crop_share') {
    const pct = lease.landlordSharePercent;
    if (pct === undefined || !Number.isFinite(pct) || pct <= 0 || pct >= 100) {
      return null;
    }
    const cleanPct = round2(pct);
    const landlordShareKg = round2(totalYieldKg * (cleanPct / 100));
    const farmerNetYieldKg = round2(Math.max(0, totalYieldKg - landlordShareKg));

    const landlordShareTry = hasRevenue
      ? round2(totalRevenueTry! * (cleanPct / 100))
      : undefined;
    const farmerNetRevenueTry =
      hasRevenue && landlordShareTry !== undefined
        ? round2(Math.max(0, totalRevenueTry! - landlordShareTry))
        : undefined;

    return {
      leaseType: 'crop_share',
      landlordName: lease.landlordName?.trim() || undefined,
      landlordSharePercent: cleanPct,
      landlordShareKg,
      landlordShareTry,
      farmerNetYieldKg,
      farmerNetRevenueTry,
    };
  }

  // Sabit nakit kira (icar)
  const annualRent = getEffectiveAnnualRentTry(lease, field.calculatedAreaDekar);
  if (!annualRent || annualRent <= 0) return null;

  return {
    leaseType: 'fixed_cash',
    landlordName: lease.landlordName?.trim() || undefined,
    landlordShareTry: annualRent,
    farmerNetYieldKg: round2(totalYieldKg),
    farmerNetRevenueTry: hasRevenue ? round2(totalRevenueTry! - annualRent) : undefined,
  };
}

/**
 * Tarla kartlarında ve detay penceresinde gösterilecek kısa icar/ortaklık etiketi üretir.
 */
export function formatLeaseSummary(
  field: Pick<Field, 'ownershipType' | 'calculatedAreaDekar' | 'leaseInfo'>,
): string | null {
  if (field.ownershipType !== 'rented' || !field.leaseInfo) return null;
  const lease = field.leaseInfo;
  const ownerSuffix = lease.landlordName?.trim()
    ? ` • ${lease.landlordName.trim()}`
    : '';

  if (
    lease.leaseType === 'crop_share' &&
    lease.landlordSharePercent &&
    lease.landlordSharePercent > 0
  ) {
    return `Ortaklık %${lease.landlordSharePercent.toLocaleString('tr-TR')}${ownerSuffix}`;
  }

  const annualRent = getEffectiveAnnualRentTry(lease, field.calculatedAreaDekar);
  if (annualRent && annualRent > 0) {
    return `İcar ${annualRent.toLocaleString('tr-TR')} TL/yıl${ownerSuffix}`;
  }

  return null;
}
