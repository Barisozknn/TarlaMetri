import { describe, it, expect } from 'vitest';
import {
  calculateHarvestLeaseSplit,
  formatLeaseSummary,
  getEffectiveAnnualRentTry,
} from './leaseCalculator';

describe('leaseCalculator — Ortak / İcar (Kira) Hesaplayıcı', () => {
  it('ortaklık (% pay) anlaşmasında tarla sahibi ve çiftçi net ürün/gelir payını hesaplar', () => {
    const split = calculateHarvestLeaseSplit(
      {
        ownershipType: 'rented',
        calculatedAreaDekar: 20,
        leaseInfo: {
          leaseType: 'crop_share',
          landlordSharePercent: 25,
          landlordName: 'Ahmet Bey',
        },
      },
      10000,
      120000,
    );

    expect(split).toEqual({
      leaseType: 'crop_share',
      landlordName: 'Ahmet Bey',
      landlordSharePercent: 25,
      landlordShareKg: 2500,
      landlordShareTry: 30000,
      farmerNetYieldKg: 7500,
      farmerNetRevenueTry: 90000,
    });
  });

  it('sabit nakit icar anlaşmasında dekara kiradan yıllık kirayı ve net geliri hesaplar', () => {
    const annual = getEffectiveAnnualRentTry(
      { leaseType: 'fixed_cash', rentPerDekarTry: 600 },
      25,
    );
    expect(annual).toBe(15000);

    const split = calculateHarvestLeaseSplit(
      {
        ownershipType: 'rented',
        calculatedAreaDekar: 25,
        leaseInfo: { leaseType: 'fixed_cash', rentPerDekarTry: 600 },
      },
      12000,
      144000,
    );

    expect(split?.landlordShareTry).toBe(15000);
    expect(split?.farmerNetYieldKg).toBe(12000);
    expect(split?.farmerNetRevenueTry).toBe(129000);
  });

  it('kendi tarlası veya anlaşmasız tarlada null döndürür ve kısa etiket üretir', () => {
    expect(
      calculateHarvestLeaseSplit(
        { ownershipType: 'own', calculatedAreaDekar: 10 },
        5000,
        50000,
      ),
    ).toBeNull();

    expect(
      formatLeaseSummary({
        ownershipType: 'rented',
        calculatedAreaDekar: 10,
        leaseInfo: {
          leaseType: 'crop_share',
          landlordSharePercent: 33.3,
          landlordName: 'Mehmet',
        },
      }),
    ).toBe('Ortaklık %33,3 • Mehmet');
  });
});
