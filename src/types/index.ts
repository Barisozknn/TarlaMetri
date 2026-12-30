import type { Geometry } from './geojson';

export type TabId =
  | 'map'
  | 'fields'
  | 'activities'
  | 'soil'
  | 'satellite'
  | 'weather'
  | 'finance'
  | 'machinery'
  | 'reports'
  | 'settings';

export type OwnershipType = 'own' | 'rented' | 'neighbor';

export type LandUseType = 'cropland' | 'meadow' | 'pasture';

export type LeaseType = 'fixed_cash' | 'crop_share';

export interface FieldLeaseInfo {
  leaseType: LeaseType;
  annualRentTry?: number;
  rentPerDekarTry?: number;
  landlordSharePercent?: number;
  landlordName?: string;
}

export interface TkgmInfo {
  il?: string;
  ilce?: string;
  mahalle?: string;
  ada?: string;
  parsel?: string;
  mevkii?: string;
  nitelik?: string;
  tapuAlanM2?: number;
}

export interface FieldSplitMeta {
  /** Aynı bölme işleminden oluşan kardeş parçaları bağlayan kimlik */
  splitGroupId: string;
  /** Bölünmeden önceki tarlanın orijinal adı */
  originalName: string;
  /** Bölünmeden önceki tarlanın tam geometrisi (JSON — Firestore uyumlu) */
  originalGeometryJson: string;
}

export interface Field {
  id: string;
  customName: string;
  ownershipType: OwnershipType;
  landUseType?: LandUseType;
  leaseInfo?: FieldLeaseInfo;
  currentCrop?: string;
  color: string;
  tkgmInfo?: TkgmInfo;
  calculatedAreaDekar: number;
  geometry: Geometry;
  center: [number, number]; // [lng, lat]
  splitMeta?: FieldSplitMeta;
  notes?: string;
  createdAt: string;
  updatedAt: string;
}

export type SeasonStatus = 'active' | 'harvested';

export interface CropSeason {
  id: string;
  fieldId: string;
  seasonLabel: string;
  cropName: string;
  variety?: string;
  plantingDate: string;
  seedAmountKgPerDekar?: number;
  harvestDate?: string;
  totalYieldKg?: number;
  yieldPerDekarKg?: number;
  moistureOrQuality?: string;
  salePricePerKgTry?: number;
  totalRevenueTry?: number;
  leaseType?: LeaseType;
  landlordSharePercent?: number;
  landlordShareKg?: number;
  landlordShareTry?: number;
  farmerNetYieldKg?: number;
  farmerNetRevenueTry?: number;
  status: SeasonStatus;
  createdAt: string;
  updatedAt: string;
}

export type ActivityType =
  | 'fertilizer'
  | 'pesticide'
  | 'planting'
  | 'harvest'
  | 'irrigation'
  | 'tillage'
  | 'observation';

export type PhotoTag =
  | 'Çıkış Durumu'
  | 'Hastalık / Zararlı'
  | 'Don / Dolu Hasarı'
  | 'Genel Gözlem'
  | 'Hasat';

export interface FieldPhoto {
  id: string;
  /**
   * Fotoğraf görsel verisi (Base64 dataUrl). Yerel Dexie `activity_photos` tablosuna
   * ayrıştırılmış kayıtlarda bellek tasarrufu için boş bırakılır ve yalnızca gerektiğinde yüklenir.
   */
  dataUrl: string;
  /** İsteğe bağlı harici bulut nesne deposu (ör. Cloudflare R2 / Firebase Storage) HTTPS URL'si */
  storageUrl?: string;
  tag?: PhotoTag;
  caption?: string;
  takenAt: string;
}

export interface FertilizerDetails {
  fertilizerType: string;
  applicationStage?: string;
  totalAmount: number;
  unit: 'kg' | 'litre' | 'ton';
  amountPerDekar: number;
}

export interface PesticideDetails {
  productName: string;
  category: string;
  targetPest?: string;
  dosagePerDekar?: string;
  totalWaterLitre?: number;
  phiDays?: number;
}

export interface HarvestDetails {
  totalYieldKg: number;
  yieldPerDekarKg: number;
  moistureOrQuality?: string;
  salePricePerKgTry?: number;
  totalRevenueTry?: number;
  leaseType?: LeaseType;
  landlordSharePercent?: number;
  landlordShareKg?: number;
  landlordShareTry?: number;
  farmerNetYieldKg?: number;
  farmerNetRevenueTry?: number;
}

export interface TillageDetails {
  equipment?: string;
}

export interface FieldActivity {
  id: string;
  fieldId: string;
  seasonId?: string;
  activityType: ActivityType;
  date: string;
  fertilizerDetails?: FertilizerDetails;
  pesticideDetails?: PesticideDetails;
  harvestDetails?: HarvestDetails;
  tillageDetails?: TillageDetails;
  cost?: number;
  notes?: string;
  photos?: FieldPhoto[];
  createdAt: string;
  updatedAt: string;
}

export type SoilDepthClass = 'shallow' | 'medium' | 'deep';
export type SoilDrainageClass = 'good' | 'moderate' | 'poor';
export type SoilSlopeClass = 'flat' | 'gentle' | 'steep';

export interface SoilAnalysis {
  id: string;
  fieldId: string;
  analysisDate: string;
  labName?: string;
  sampleDepthCm?: string;
  ph?: number;
  organicMatterPercent?: number;
  phosphorus?: number;
  potassium?: number;
  limePercent?: number;
  salinityEc?: number;
  texture?: string;
  nitrogenPercent?: number;
  /** Yarayışlı kükürt (SO₄-S, ppm) */
  sulfurPpm?: number;
  /** Toprak etkili kök derinliği sınıfı (Sığ <40 cm, Orta 40–80 cm, Derin >80 cm) */
  soilDepthClass?: SoilDepthClass;
  /** Drenaj / taban suyu durumu */
  drainageClass?: SoilDrainageClass;
  /** Arazi eğim sınıfı (Düz %0–2, Hafif %2–8, Dik >%8) */
  slopeClass?: SoilSlopeClass;
  microElements?: Record<string, number>;
  recommendations?: string;
  costTry?: number;
  createdAt: string;
  updatedAt: string;
}

export type FinancialRecordType = 'expense' | 'income';

export interface FinancialRecord {
  id: string;
  fieldId?: string;
  seasonId?: string;
  activityId?: string;
  soilAnalysisId?: string;
  subsidyId?: string;
  machineLogId?: string;
  recordType: FinancialRecordType;
  category: string;
  date: string;
  amountTry: number;
  quantity?: number;
  unit?: string;
  unitPriceTry?: number;
  counterparty?: string;
  notes?: string;
  createdAt: string;
  updatedAt: string;
}

export type SubsidyType =
  | 'temel_mazot_gubre'
  | 'planli_uretim'
  | 'fark_odemesi'
  | 'sertifikali_tohum'
  | 'organik_iyi_tarim'
  | 'diger';

export type SubsidyStatus = 'planned' | 'applied' | 'approved' | 'paid';

export interface SubsidyRecord {
  id: string;
  fieldId?: string;
  seasonLabel: string;
  subsidyYear: number;
  subsidyType: SubsidyType;
  cropName?: string;
  areaDekar?: number;
  unitRateTryPerDekar?: number;
  expectedAmountTry: number;
  receivedAmountTry?: number;
  status: SubsidyStatus;
  applicationDate?: string;
  paymentDate?: string;
  linkedFinancialRecordId?: string;
  notes?: string;
  createdAt: string;
  updatedAt: string;
}

export type MachineType =
  | 'tractor'
  | 'harvester'
  | 'sprayer'
  | 'seeder'
  | 'pump'
  | 'implement'
  | 'other';

export type MachineMeterUnit = 'hours' | 'km' | 'years';

export interface Machine {
  id: string;
  name: string;
  machineType: MachineType;
  color?: string;
  brandModel?: string;
  plateOrSerial?: string;
  year?: number;
  meterUnit: MachineMeterUnit;
  currentMeter: number;
  maintenanceInterval: number;
  lastMaintenanceMeter: number;
  lastMaintenanceDate?: string;
  notes?: string;
  createdAt: string;
  updatedAt: string;
}

export type MachineLogType = 'fuel' | 'maintenance' | 'repair';

export interface MachineLog {
  id: string;
  machineId: string;
  logType: MachineLogType;
  date: string;
  meterReading?: number;
  fuelLitres?: number;
  fuelPricePerLitre?: number;
  costTry?: number;
  fieldId?: string;
  seasonId?: string;
  serviceOrVendor?: string;
  description: string;
  linkedFinancialRecordId?: string;
  createdAt: string;
  updatedAt: string;
}
