import type { SubsidyStatus, SubsidyType } from '../types';

export interface SubsidyTypeMeta {
  id: SubsidyType;
  label: string;
  shortLabel: string;
  description: string;
}

export const SUBSIDY_TYPE_OPTIONS: SubsidyTypeMeta[] = [
  {
    id: 'temel_mazot_gubre',
    label: 'Temel Destek (Mazot & Gübre)',
    shortLabel: 'Temel / Mazot-Gübre',
    description: 'ÇKS kayıtlı tüm ekili parsellere verilen temel destek ödemesi.',
  },
  {
    id: 'planli_uretim',
    label: 'Planlı Üretim Desteği',
    shortLabel: 'Planlı Üretim',
    description: 'Havza bazlı planlı ürün ekimlerine verilen ilave destek.',
  },
  {
    id: 'fark_odemesi',
    label: 'Fark Ödemesi (Prim)',
    shortLabel: 'Fark Ödemesi',
    description: 'Fatura / müstahsil makbuzu karşılığı kg bazlı destekleme primi.',
  },
  {
    id: 'sertifikali_tohum',
    label: 'Sertifikalı Tohum Kullanım Desteği',
    shortLabel: 'Sertifikalı Tohum',
    description: 'Sertifikalı tohum faturasına bağlı dekar başı destek.',
  },
  {
    id: 'organik_iyi_tarim',
    label: 'Organik / İyi Tarım Uygulamaları',
    shortLabel: 'Organik / İTU',
    description: 'Sertifikalı organik tarım veya iyi tarım uygulamaları desteği.',
  },
  {
    id: 'diger',
    label: 'Diğer Tarımsal Destek',
    shortLabel: 'Diğer Destek',
    description: 'Toprak analizi, yem bitkisi, biyolojik mücadele veya yerel hibeler.',
  },
];

export const SUBSIDY_TYPE_META: Record<SubsidyType, SubsidyTypeMeta> =
  Object.fromEntries(SUBSIDY_TYPE_OPTIONS.map((t) => [t.id, t])) as Record<
    SubsidyType,
    SubsidyTypeMeta
  >;

export interface SubsidyStatusMeta {
  id: SubsidyStatus;
  label: string;
  badgeClass: string;
}

export const SUBSIDY_STATUS_OPTIONS: SubsidyStatusMeta[] = [
  {
    id: 'planned',
    label: 'Planlandı',
    badgeClass: 'border-stone-300 bg-stone-100 text-stone-700',
  },
  {
    id: 'applied',
    label: 'Başvuruldu',
    badgeClass: 'border-sky-200 bg-sky-50 text-sky-900',
  },
  {
    id: 'approved',
    label: 'Onaylandı (Askıda)',
    badgeClass: 'border-amber-200 bg-amber-50 text-amber-900',
  },
  {
    id: 'paid',
    label: 'Ödendi (Hesaba Yattı)',
    badgeClass: 'border-emerald-200 bg-emerald-100 text-emerald-900',
  },
];

export const SUBSIDY_STATUS_META: Record<SubsidyStatus, SubsidyStatusMeta> =
  Object.fromEntries(SUBSIDY_STATUS_OPTIONS.map((s) => [s.id, s])) as Record<
    SubsidyStatus,
    SubsidyStatusMeta
  >;
