import type { ActivityType, PhotoTag } from '../types';

export const PHOTO_TAG_OPTIONS: PhotoTag[] = [
  'Çıkış Durumu',
  'Hastalık / Zararlı',
  'Don / Dolu Hasarı',
  'Genel Gözlem',
  'Hasat',
];

export const FERTILIZER_OPTIONS: string[] = [
  'Üre (%46 N)',
  'DAP (18-46-0)',
  '20-20-0 Kompoze',
  '20-20-0 + Zn Kompoze',
  '20-20-0 + SO3 (Kükürtlü Kompoze)',
  '15-15-15 Kompoze',
  '15-15-15 + Zn Kompoze',
  '13-24-12 + SO3 + Zn (Süper Kompoze)',
  '10-25-10 + Zn Kompoze',
  'Amonyum Sülfat (%21)',
  'Amonyum Nitrat / CAN (%26)',
  'Amonyum Nitrat (%33)',
  'UAN-32 (Sıvı %32 N)',
  'MAP (12-61-0)',
  'TSP (%43 P2O5)',
  'Potasyum Sülfat (%50 K2O)',
  'Potasyum Klorür / MOP (%60 K2O)',
  'Kalsiyum Nitrat',
  'Sıvı Humik / Fulvik Asit',
  'Organik / Yanmış Hayvan Gübresi',
];

export const FERTILIZER_STAGES: string[] = [
  'Taban Gübresi',
  'Üst Gübreleme',
  'Damla Sulama (Fertigasyon)',
  'Yapraktan Uygulama',
];

export const PESTICIDE_CATEGORIES: string[] = [
  'Herbisit (Yabancı Ot İlacı)',
  'Fungusit (Mantar / Pas İlacı)',
  'İnsektisit (Böcek / Zararlı İlacı)',
  'Yaprak Gübresi / Gelişim Düzenleyici',
];

export const TILLAGE_EQUIPMENT_OPTIONS: string[] = [
  'Pulluk',
  'Kazayağı / Kültivatör',
  'Diskaro / Goble',
  'Tırmık',
  'Rotovatör',
  'Dipkazan (Çizel)',
  'Merdane',
  'Tiller',
];

export const ACTIVITY_TYPE_META: Record<
  ActivityType,
  {
    label: string;
    shortLabel: string;
    badgeClass: string;
    dotColor: string;
  }
> = {
  fertilizer: {
    label: 'Gübreleme',
    shortLabel: 'Gübre',
    badgeClass: 'bg-emerald-100 text-emerald-800 border-emerald-200',
    dotColor: '#059669',
  },
  pesticide: {
    label: 'İlaçlama',
    shortLabel: 'İlaç',
    badgeClass: 'bg-rose-100 text-rose-800 border-rose-200',
    dotColor: '#e11d48',
  },
  harvest: {
    label: 'Hasat & Verim',
    shortLabel: 'Hasat',
    badgeClass: 'bg-amber-100 text-amber-900 border-amber-200',
    dotColor: '#d97706',
  },
  planting: {
    label: 'Ekim',
    shortLabel: 'Ekim',
    badgeClass: 'bg-lime-100 text-lime-900 border-lime-200',
    dotColor: '#65a30d',
  },
  irrigation: {
    label: 'Sulama',
    shortLabel: 'Sulama',
    badgeClass: 'bg-sky-100 text-sky-900 border-sky-200',
    dotColor: '#0284c7',
  },
  tillage: {
    label: 'Toprak İşleme',
    shortLabel: 'İşleme',
    badgeClass: 'bg-stone-200 text-stone-800 border-stone-300',
    dotColor: '#78716c',
  },
  observation: {
    label: 'Gözlem & Fotoğraf',
    shortLabel: 'Gözlem',
    badgeClass: 'bg-teal-100 text-teal-900 border-teal-200',
    dotColor: '#0d9488',
  },
};
