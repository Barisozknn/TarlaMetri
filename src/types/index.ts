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

export interface Field {
  id: string;
  customName: string;
  ownershipType: OwnershipType;
  currentCrop?: string;
  color: string;
  tkgmInfo?: TkgmInfo;
  calculatedAreaDekar: number;
  geometry: Geometry;
  center: [number, number]; // [lng, lat]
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
  | 'tillage';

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
  cost?: number;
  notes?: string;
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
  createdAt: string;
  updatedAt: string;
}

export type FinancialRecordType = 'expense' | 'income';

export interface FinancialRecord {
  id: string;
  fieldId?: string;
  seasonId?: string;
  activityId?: string;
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
