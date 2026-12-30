import {
  Map,
  Sprout,
  ClipboardList,
  FlaskConical,
  Satellite,
  CloudSun,
  Wallet,
  Tractor,
  BarChart3,
  Settings,
  type LucideIcon,
} from 'lucide-react';
import type { TabId } from '../types';

export interface NavItem {
  id: TabId;
  label: string;
  shortLabel: string;
  description: string;
  icon: LucideIcon;
  stageTag: string;
}

export const NAV_ITEMS: NavItem[] = [
  {
    id: 'map',
    label: 'Harita',
    shortLabel: 'Harita',
    description: 'Uydu haritası, parsel sınırları ve canlı konum (mavi nokta)',
    icon: Map,
    stageTag: 'Aşama 2 & 3',
  },
  {
    id: 'fields',
    label: 'Tarlalarım',
    shortLabel: 'Tarlalar',
    description: 'TKGM parsel yükleme, tarla isimlendirme ve ekili ürünler',
    icon: Sprout,
    stageTag: 'Aşama 3 & 4',
  },
  {
    id: 'activities',
    label: 'İşlemler & Geçmiş',
    shortLabel: 'İşlemler',
    description: 'Gübreleme, ilaçlama, ekim, hasat kayıtları ve tarih filtreleri',
    icon: ClipboardList,
    stageTag: 'Aşama 5 & 7',
  },
  {
    id: 'soil',
    label: 'Toprak Analizleri',
    shortLabel: 'Toprak',
    description: 'pH, organik madde, fosfor, potasyum, kireç ve tuzluluk takibi',
    icon: FlaskConical,
    stageTag: 'Aşama 6',
  },
  {
    id: 'satellite',
    label: 'Uydu & Bitki Sağlığı',
    shortLabel: 'Uydu',
    description:
      'Sentinel-2 NDVI, su stresi (NDMI), azot (NDRE), toplu sağlık taraması ve iki tarih kıyaslama',
    icon: Satellite,
    stageTag: 'Faz 6',
  },
  {
    id: 'weather',
    label: 'Hava & İlaçlama',
    shortLabel: 'Hava',
    description: 'Tarla koordinatına özel hava tahmini ve ilaçlama uygunluk uyarısı',
    icon: CloudSun,
    stageTag: 'Aşama 9',
  },
  {
    id: 'finance',
    label: 'Gelir & Gider',
    shortLabel: 'Finans',
    description: 'Mazot, tohum, gübre, ilaç giderleri, ÇKS destekleri ve net kâr analizi',
    icon: Wallet,
    stageTag: 'Aşama 11',
  },
  {
    id: 'machinery',
    label: 'Makine & Bakım',
    shortLabel: 'Makine',
    description: 'Traktör çalışma saati, yağ-filtre bakım hatırlatması ve mazot defteri',
    icon: Tractor,
    stageTag: 'Faz 5',
  },
  {
    id: 'reports',
    label: 'Raporlar & İstatistik',
    shortLabel: 'Raporlar',
    description: 'Verim karşılaştırması, işlem özetleri ve PDF/Excel çıktı',
    icon: BarChart3,
    stageTag: 'Aşama 7',
  },
  {
    id: 'settings',
    label: 'Ayarlar & Bulut',
    shortLabel: 'Ayarlar',
    description: 'Bulut senkronizasyonu, hesap yönetimi ve veri yedekleme',
    icon: Settings,
    stageTag: 'Aşama 8 & 10',
  },
];
