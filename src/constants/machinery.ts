import type { MachineLogType, MachineMeterUnit, MachineType } from '../types';

export interface MachineTypeMeta {
  id: MachineType;
  label: string;
  defaultInterval: number;
  defaultUnit: MachineMeterUnit;
}

export const MACHINE_TYPE_OPTIONS: MachineTypeMeta[] = [
  { id: 'tractor', label: 'Traktör', defaultInterval: 250, defaultUnit: 'hours' },
  { id: 'harvester', label: 'Biçerdöver', defaultInterval: 200, defaultUnit: 'hours' },
  { id: 'sprayer', label: 'İlaçlama Makinesi (Holder)', defaultInterval: 150, defaultUnit: 'hours' },
  { id: 'seeder', label: 'Mibzer / Ekim Makinesi', defaultInterval: 150, defaultUnit: 'hours' },
  { id: 'pump', label: 'Sulama Pompası / Motor', defaultInterval: 250, defaultUnit: 'hours' },
  { id: 'implement', label: 'Toprak İşleme Ekipmanı', defaultInterval: 300, defaultUnit: 'hours' },
  { id: 'other', label: 'Diğer Tarım Makinesi', defaultInterval: 250, defaultUnit: 'hours' },
];

export const MACHINE_TYPE_META: Record<MachineType, MachineTypeMeta> =
  Object.fromEntries(MACHINE_TYPE_OPTIONS.map((t) => [t.id, t])) as Record<
    MachineType,
    MachineTypeMeta
  >;

export const METER_UNIT_LABEL: Record<MachineMeterUnit, string> = {
  hours: 'saat',
  km: 'km',
  years: 'yıl',
};

export interface TractorColorPreset {
  hex: string;
  label: string;
}

export const TRACTOR_COLOR_PRESETS: TractorColorPreset[] = [
  { hex: '#1d4ed8', label: 'Mavi (New Holland / Başak)' },
  { hex: '#dc2626', label: 'Kırmızı (Massey / Case / Tümosan)' },
  { hex: '#15803d', label: 'Yeşil (John Deere / Fendt)' },
  { hex: '#65a30d', label: 'Açık Yeşil (Deutz / Claas)' },
  { hex: '#ea580c', label: 'Turuncu (Fiat / Kubota)' },
  { hex: '#ca8a04', label: 'Sarı / Altın' },
  { hex: '#0f766e', label: 'Turkuaz / Petrol' },
  { hex: '#334155', label: 'Antrasit / Siyah' },
];

/**
 * Traktör ve biçerdöver gibi motorlu makineler haricindeki ekipmanlar için
 * sayaç birimi olarak "yıl" seçeneğinin desteklenip desteklenmediğini döner.
 */
export function supportsYearMeterUnit(machineType: MachineType): boolean {
  return machineType !== 'tractor' && machineType !== 'harvester';
}

/**
 * Seçilen hex arka plan rengi için yüksek kontrastlı metin/ikon rengini (#ffffff veya #1c1917) döner.
 */
export function getContrastTextColor(hex: string): '#ffffff' | '#1c1917' {
  const clean = hex.replace('#', '');
  const full =
    clean.length === 3
      ? clean
          .split('')
          .map((c) => c + c)
          .join('')
      : clean.slice(0, 6);
  if (full.length !== 6) return '#ffffff';
  const r = parseInt(full.slice(0, 2), 16);
  const g = parseInt(full.slice(2, 4), 16);
  const b = parseInt(full.slice(4, 6), 16);
  if ([r, g, b].some((v) => Number.isNaN(v))) return '#ffffff';
  const yiq = (r * 299 + g * 587 + b * 114) / 1000;
  return yiq >= 165 ? '#1c1917' : '#ffffff';
}

export interface MachineLogTypeMeta {
  id: MachineLogType;
  label: string;
  shortLabel: string;
  badgeClass: string;
}

export const MACHINE_LOG_TYPE_OPTIONS: MachineLogTypeMeta[] = [
  {
    id: 'fuel',
    label: 'Yakıt (Mazot)',
    shortLabel: 'Yakıt',
    badgeClass: 'border-amber-200 bg-amber-50 text-amber-950',
  },
  {
    id: 'maintenance',
    label: 'Yağ & Filtre Bakımı',
    shortLabel: 'Bakım',
    badgeClass: 'border-emerald-200 bg-emerald-50 text-emerald-950',
  },
  {
    id: 'repair',
    label: 'Arıza & Tamir',
    shortLabel: 'Tamir',
    badgeClass: 'border-red-200 bg-red-50 text-red-900',
  },
];

export const MACHINE_LOG_TYPE_META: Record<MachineLogType, MachineLogTypeMeta> =
  Object.fromEntries(MACHINE_LOG_TYPE_OPTIONS.map((t) => [t.id, t])) as Record<
    MachineLogType,
    MachineLogTypeMeta
  >;
