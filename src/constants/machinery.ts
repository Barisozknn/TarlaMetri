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
};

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
