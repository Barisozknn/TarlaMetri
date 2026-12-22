import type { Geometry } from './geojson';

export type TabId =
  | 'map'
  | 'fields'
  | 'activities'
  | 'soil'
  | 'weather'
  | 'finance'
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
  dataUrl: string;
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
