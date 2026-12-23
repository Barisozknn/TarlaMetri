import type { Field, LandUseType } from '../types';

export type CropCategory =
  | 'Tahıllar'
  | 'Endüstri & Yağlı Tohum'
  | 'Baklagil & Yem'
  | 'Bahçe & Çok Yıllık'
  | 'Diğer';

export interface CropOption {
  id: string;
  name: string;
  category: CropCategory;
  color: string;
  emoji: string;
}

export const CROP_CATEGORIES: CropCategory[] = [
  'Tahıllar',
  'Endüstri & Yağlı Tohum',
  'Baklagil & Yem',
  'Bahçe & Çok Yıllık',
  'Diğer',
];

export const CROP_OPTIONS: CropOption[] = [
  // Tahıllar
  { id: 'bugday', name: 'Buğday', category: 'Tahıllar', color: '#eab308', emoji: '🌾' },
  { id: 'arpa', name: 'Arpa', category: 'Tahıllar', color: '#ca8a04', emoji: '🌾' },
  { id: 'misir', name: 'Mısır', category: 'Tahıllar', color: '#f59e0b', emoji: '🌽' },
  { id: 'celtik', name: 'Çeltik', category: 'Tahıllar', color: '#84cc16', emoji: '🌾' },
  { id: 'yulaf', name: 'Yulaf', category: 'Tahıllar', color: '#d97706', emoji: '🌾' },
  { id: 'tritikale', name: 'Tritikale', category: 'Tahıllar', color: '#b45309', emoji: '🌾' },
  { id: 'cavdar', name: 'Çavdar', category: 'Tahıllar', color: '#854d0e', emoji: '🌾' },

  // Endüstri & Yağlı Tohum
  {
    id: 'aycicegi',
    name: 'Ayçiçeği',
    category: 'Endüstri & Yağlı Tohum',
    color: '#facc15',
    emoji: '🌻',
  },
  {
    id: 'pamuk',
    name: 'Pamuk',
    category: 'Endüstri & Yağlı Tohum',
    color: '#06b6d4',
    emoji: '☁️',
  },
  {
    id: 'seker-pancari',
    name: 'Şeker Pancarı',
    category: 'Endüstri & Yağlı Tohum',
    color: '#16a34a',
    emoji: '🌱',
  },
  {
    id: 'kanola',
    name: 'Kanola',
    category: 'Endüstri & Yağlı Tohum',
    color: '#fde047',
    emoji: '🌼',
  },
  {
    id: 'soya',
    name: 'Soya',
    category: 'Endüstri & Yağlı Tohum',
    color: '#65a30d',
    emoji: '🫛',
  },
  {
    id: 'aspir',
    name: 'Aspir',
    category: 'Endüstri & Yağlı Tohum',
    color: '#f97316',
    emoji: '🌼',
  },
  {
    id: 'patates',
    name: 'Patates',
    category: 'Endüstri & Yağlı Tohum',
    color: '#a16207',
    emoji: '🥔',
  },
  {
    id: 'sogan',
    name: 'Kuru Soğan',
    category: 'Endüstri & Yağlı Tohum',
    color: '#d97706',
    emoji: '🧅',
  },
  {
    id: 'domates',
    name: 'Sanayi Domatesi',
    category: 'Endüstri & Yağlı Tohum',
    color: '#ef4444',
    emoji: '🍅',
  },

  // Baklagil & Yem
  { id: 'nohut', name: 'Nohut', category: 'Baklagil & Yem', color: '#ea580c', emoji: '🫘' },
  { id: 'mercimek', name: 'Mercimek', category: 'Baklagil & Yem', color: '#c2410c', emoji: '🫘' },
  { id: 'fasulye', name: 'Fasulye', category: 'Baklagil & Yem', color: '#dc2626', emoji: '🫘' },
  { id: 'yonca', name: 'Yonca', category: 'Baklagil & Yem', color: '#22c55e', emoji: '🍀' },
  { id: 'korunga', name: 'Korunga', category: 'Baklagil & Yem', color: '#ec4899', emoji: '🌸' },
  { id: 'fig', name: 'Fiğ', category: 'Baklagil & Yem', color: '#10b981', emoji: '🌿' },
  { id: 'yem-bezelyesi', name: 'Yem Bezelyesi', category: 'Baklagil & Yem', color: '#14b8a6', emoji: '🫛' },
  {
    id: 'silajlik-misir',
    name: 'Silajlık Mısır',
    category: 'Baklagil & Yem',
    color: '#15803d',
    emoji: '🌽',
  },

  // Bahçe & Çok Yıllık
  { id: 'zeytin', name: 'Zeytin', category: 'Bahçe & Çok Yıllık', color: '#4d7c0f', emoji: '🫒' },
  { id: 'findik', name: 'Fındık', category: 'Bahçe & Çok Yıllık', color: '#92400e', emoji: '🌰' },
  { id: 'ceviz', name: 'Ceviz', category: 'Bahçe & Çok Yıllık', color: '#78350f', emoji: '🌰' },
  {
    id: 'antep-fistigi',
    name: 'Antep Fıstığı',
    category: 'Bahçe & Çok Yıllık',
    color: '#65a30d',
    emoji: '🌳',
  },
  { id: 'bag', name: 'Bağ (Üzüm)', category: 'Bahçe & Çok Yıllık', color: '#9333ea', emoji: '🍇' },
  { id: 'elma', name: 'Elma', category: 'Bahçe & Çok Yıllık', color: '#e11d48', emoji: '🍎' },
  { id: 'kayisi', name: 'Kayısı', category: 'Bahçe & Çok Yıllık', color: '#fb923c', emoji: '🍑' },

  // Diğer
  { id: 'nadas', name: 'Nadas', category: 'Diğer', color: '#a16207', emoji: '🟤' },
];

export const UNPLANTED_CROP_COLOR = '#64748b';
export const CUSTOM_CROP_PALETTE = [
  '#ec4899',
  '#8b5cf6',
  '#14b8a6',
  '#f97316',
  '#0ea5e9',
  '#84cc16',
];

export const OWNERSHIP_LABELS = {
  own: {
    label: 'Kendi Tarlam',
    shortLabel: 'Kendi',
    defaultColor: '#f59e0b',
    badgeClass: 'bg-emerald-100 text-emerald-800 border-emerald-200',
  },
  rented: {
    label: 'Kiralık Tarla',
    shortLabel: 'Kiralık',
    defaultColor: '#38bdf8',
    badgeClass: 'bg-sky-100 text-sky-800 border-sky-200',
  },
  neighbor: {
    label: 'Komşu / Referans Parsel',
    shortLabel: 'Komşu',
    defaultColor: '#e7e5e4',
    badgeClass: 'bg-stone-200 text-stone-700 border-stone-300',
  },
} as const;

export const LAND_USE_LABELS = {
  cropland: {
    label: 'Tarla (Ürün Ekimi)',
    shortLabel: 'Tarla',
    defaultColor: '#f59e0b',
    badgeClass: 'bg-amber-50 text-amber-800 border-amber-200',
  },
  meadow: {
    label: 'Çayır',
    shortLabel: 'Çayır',
    defaultColor: '#22c55e',
    badgeClass: 'bg-emerald-100 text-emerald-900 border-emerald-300',
  },
  pasture: {
    label: 'Mera',
    shortLabel: 'Mera',
    defaultColor: '#84cc16',
    badgeClass: 'bg-lime-100 text-lime-900 border-lime-300',
  },
} as const;

export function getFieldLandUse(field: { landUseType?: LandUseType }): LandUseType {
  return field.landUseType ?? 'cropland';
}

export function isNonCropLandUse(landUseType?: LandUseType): boolean {
  return landUseType === 'meadow' || landUseType === 'pasture';
}

export function isFallowCrop(cropName?: string): boolean {
  if (!cropName) return false;
  return cropName.trim().toLocaleLowerCase('tr-TR').includes('nadas');
}

/**
 * TKGM parsel niteliğinden (ör. "Çayır", "Mera", "Otlak") arazi kullanımını otomatik tahmin eder.
 */
export function detectLandUseFromNitelik(nitelik?: string): LandUseType {
  if (!nitelik) return 'cropland';
  const normalized = nitelik.trim().toLocaleLowerCase('tr-TR');
  if (normalized.includes('çayır') || normalized.includes('cayir')) {
    return 'meadow';
  }
  if (
    normalized.includes('mera') ||
    normalized.includes('otlak') ||
    normalized.includes('yaylak')
  ) {
    return 'pasture';
  }
  return 'cropland';
}

/**
 * Harita poligonu, etiket noktası ve lejand için tutarlı gösterim rengini döndürür.
 */
export function getFieldDisplayColor(
  field: Pick<Field, 'ownershipType' | 'landUseType' | 'currentCrop' | 'color'>,
  colorMode: 'crop' | 'custom',
): string {
  if (colorMode === 'custom' || field.ownershipType === 'neighbor') {
    return field.color;
  }
  if (field.landUseType === 'meadow') {
    return LAND_USE_LABELS.meadow.defaultColor;
  }
  if (field.landUseType === 'pasture') {
    return LAND_USE_LABELS.pasture.defaultColor;
  }
  return getCropColor(field.currentCrop);
}

/**
 * Harita etiketinde ve kartlarda gösterilecek kullanım/ürün etiketini döndürür.
 */
export function getFieldUsageBadgeText(
  field: Pick<Field, 'landUseType' | 'currentCrop'>,
): string | undefined {
  if (field.landUseType === 'meadow') return LAND_USE_LABELS.meadow.label;
  if (field.landUseType === 'pasture') return LAND_USE_LABELS.pasture.label;
  return field.currentCrop;
}

export function findCropOption(cropName?: string): CropOption | undefined {
  if (!cropName) return undefined;
  const normalized = cropName.trim().toLocaleLowerCase('tr-TR');
  return CROP_OPTIONS.find(
    (c) => c.name.toLocaleLowerCase('tr-TR') === normalized,
  );
}

/**
 * Ürün adına göre deterministik harita rengi döndürür.
 * Katalogda olmayan özel ürünler için adına göre tutarlı bir renk üretir.
 */
export function getCropColor(cropName?: string): string {
  if (!cropName || !cropName.trim()) return UNPLANTED_CROP_COLOR;
  const match = findCropOption(cropName);
  if (match) return match.color;

  const trimmed = cropName.trim().toLocaleLowerCase('tr-TR');
  let hash = 0;
  for (let i = 0; i < trimmed.length; i++) {
    hash = (hash * 31 + trimmed.charCodeAt(i)) >>> 0;
  }
  return CUSTOM_CROP_PALETTE[hash % CUSTOM_CROP_PALETTE.length];
}

export function getDefaultSeasonLabel(dateStr?: string): string {
  const d = dateStr ? new Date(dateStr) : new Date();
  const year = Number.isNaN(d.getTime()) ? new Date().getFullYear() : d.getFullYear();
  const month = Number.isNaN(d.getTime()) ? new Date().getMonth() + 1 : d.getMonth() + 1;
  // Ekim-Aralık arası sonbahar ekimlerinde "YYYY-(YYYY+1) Sezonu"
  if (month >= 9) {
    return `${year}-${year + 1} Sezonu`;
  }
  return `${year - 1}-${year} Sezonu`;
}
