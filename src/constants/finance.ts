import type { ActivityType } from '../types';

export const EXPENSE_CATEGORIES: string[] = [
  'Mazot / Yakıt',
  'Ekim / Tohum',
  'Gübre',
  'İlaç',
  'Sulama / Elektrik',
  'İşçilik / Biçerdöver',
  'Makine Bakım / Tamir',
  'Kira (İcar)',
  'Sigorta / TARSİM',
  'Toprak Analizi',
  'Diğer Gider',
];

export const INCOME_CATEGORIES: string[] = [
  'Ürün Satışı',
  'Devlet Desteği (Mazot/Gübre/Fark)',
  'Saman / Yan Ürün Satışı',
  'Diğer Gelir',
];

export function mapActivityTypeToExpenseCategory(type: ActivityType): string {
  switch (type) {
    case 'fertilizer':
      return 'Gübre';
    case 'pesticide':
      return 'İlaç';
    case 'planting':
      return 'Ekim / Tohum';
    case 'irrigation':
      return 'Sulama / Elektrik';
    case 'tillage':
    case 'harvest':
      return 'İşçilik / Biçerdöver';
    default:
      return 'Diğer Gider';
  }
}
