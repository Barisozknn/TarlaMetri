import type {
  ActivityType,
  CropSeason,
  Field,
  FieldActivity,
  FieldLeaseInfo,
  FieldPhoto,
  FinancialRecord,
  Machine,
  MachineLog,
  MachineLogType,
  MachineMeterUnit,
  MachineType,
  PhotoTag,
  SoilAnalysis,
  SubsidyRecord,
  SubsidyStatus,
  SubsidyType,
  TkgmInfo,
} from '../types';
import type { Geometry, Position } from '../types/geojson';
import {
  getPhotoUploadEndpoint,
  isConfiguredWorkerPhotoUrl,
} from '../services/photoStorageService';

/**
 * Canlı `firebase/firestore.rules` şema sınırlarıyla birebir eşleşen tek doğruluk kaynağı.
 * Hem UI form korumaları (`maxLength`, `min`, `max`) hem de veritabanı / bulut senkron
 * sanitizasyonu bu sabitleri kullanır; böylece hiçbir kayıt `PERMISSION_DENIED` ile
 * bulut eşitlemesini kilitleyemez.
 */
export const CLOUD_SCHEMA_LIMITS = {
  // Metin uzunluk sınırları
  ID_MAX: 128,
  FIELD_NAME_MAX: 250,
  CROP_NAME_MAX: 120,
  COLOR_MAX: 32,
  NOTES_MAX: 5_000,
  RECOMMENDATIONS_MAX: 10_000,
  SEASON_LABEL_MAX: 80,
  VARIETY_MAX: 120,
  MOISTURE_MAX: 120,
  FERTILIZER_TYPE_MAX: 160,
  APPLICATION_STAGE_MAX: 100,
  PESTICIDE_PRODUCT_MAX: 160,
  PESTICIDE_CATEGORY_MAX: 120,
  TARGET_PEST_MAX: 160,
  DOSAGE_MAX: 80,
  EQUIPMENT_MAX: 120,
  PHOTO_CAPTION_MAX: 300,
  PHOTO_URL_MAX: 2_048,
  LAB_NAME_MAX: 160,
  SAMPLE_DEPTH_MAX: 80,
  TEXTURE_MAX: 80,
  UNIT_MAX: 40,
  COUNTERPARTY_MAX: 160,
  LANDLORD_NAME_MAX: 160,
  TKGM_ADMIN_MAX: 100,
  TKGM_PLACE_MAX: 150,
  TKGM_CODE_MAX: 64,
  MACHINE_NAME_MAX: 160,
  MACHINE_MODEL_MAX: 160,
  PLATE_MAX: 64,
  MACHINE_LOG_DESC_MAX: 500,

  // Geometri JSON tavanı (firestore.rules: 400_000 bayt)
  GEOMETRY_JSON_MAX_BYTES: 380_000,

  // Sayısal sınırlar
  MACHINE_METER_MAX: 10_000_000,
  FUEL_LITRES_MAX: 1_000_000,
  PH_MIN: 0,
  PH_MAX: 14,
  PERCENT_MIN: 0,
  PERCENT_MAX: 100,
  SOIL_NUTRIENT_MIN: 0,
  SOIL_NUTRIENT_MAX: 100_000,
  SALINITY_EC_MIN: 0,
  SALINITY_EC_MAX: 1_000,
  MICRO_ELEMENT_MIN: 0,
  MICRO_ELEMENT_MAX: 1_000_000,
  PHI_DAYS_MIN: 0,
  PHI_DAYS_MAX: 3_650,
  SEED_PER_DEKAR_MIN: 0,
  SEED_PER_DEKAR_MAX: 100_000,
  FERT_AMOUNT_MIN: 0,
  FERT_TOTAL_MAX: 100_000_000,
  FERT_PER_DEKAR_MAX: 1_000_000,
  YIELD_TOTAL_MAX: 1_000_000_000,
  YIELD_PER_DEKAR_MAX: 1_000_000,
  UNIT_PRICE_MAX: 1_000_000_000,
  SALE_PRICE_MAX: 1_000_000,
  COST_MAX: 1_000_000_000,
  MONEY_MAX: 100_000_000_000,
  QUANTITY_MAX: 1_000_000_000,
  AREA_DEKAR_MAX: 100_000_000,
  TAPU_ALAN_M2_MAX: 10_000_000_000,
  RENT_PER_DEKAR_MAX: 100_000_000,
  ANNUAL_RENT_MAX: 1_000_000_000,

  // Tarih yıl sınırları (4 haneli YYYY-MM-DD garantisi)
  MIN_YEAR: 1900,
  MAX_YEAR: 2100,
} as const;

export const ALLOWED_ACTIVITY_TYPES: readonly ActivityType[] = [
  'fertilizer',
  'pesticide',
  'planting',
  'harvest',
  'irrigation',
  'tillage',
  'observation',
];

export const ALLOWED_PHOTO_TAGS: readonly PhotoTag[] = [
  'Çıkış Durumu',
  'Hastalık / Zararlı',
  'Don / Dolu Hasarı',
  'Genel Gözlem',
  'Hasat',
];

const ALLOWED_MICRO_ELEMENT_KEYS = new Set([
  'Fe (Demir)',
  'Zn (Çinko)',
  'Mn (Mangan)',
  'Cu (Bakır)',
  'B (Bor)',
  'Fe',
  'Zn',
  'Mn',
  'Cu',
  'B',
  'fe',
  'zn',
  'mn',
  'cu',
  'b',
  'Ca',
  'Mg',
  'Mo',
  'Na',
  'Cl',
]);

const ISO_DATE_ONLY_RE = /^(\d{4})-(\d{2})-(\d{2})$/;
const ISO_TIMESTAMP_RE =
  /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(\.\d{1,9})?(Z|[+-]\d{2}:\d{2})?$/;
export const SAFE_HEX_COLOR_RE = /^#[0-9a-fA-F]{3,8}$/;
export const SAFE_PHOTO_DATA_URL_RE =
  /^data:image\/(?:jpeg|jpg|png|webp);base64,[A-Za-z0-9+/=_\-\s]+$/i;
export const MAX_PHOTO_DATA_URL_LENGTH = 300_000;

export function sanitizeHexColor(
  val: string | undefined | null,
  fallback = '#eab308',
): string {
  if (typeof val === 'string') {
    const trimmed = val.trim();
    if (SAFE_HEX_COLOR_RE.test(trimmed)) {
      return trimmed;
    }
  }
  return fallback;
}

export function clampOptionalString(
  val: string | undefined | null,
  maxLen: number,
): string | undefined {
  if (typeof val !== 'string') return undefined;
  const trimmed = val.trim();
  if (!trimmed) return undefined;
  return trimmed.length > maxLen ? trimmed.slice(0, maxLen) : trimmed;
}

export function clampRequiredString(
  val: string | undefined | null,
  maxLen: number,
  fallback: string,
): string {
  const cleaned = clampOptionalString(val, maxLen);
  return cleaned ?? fallback.slice(0, maxLen);
}

export function clampOptionalNumber(
  val: number | undefined | null,
  min: number,
  max: number,
): number | undefined {
  if (typeof val !== 'number' || !Number.isFinite(val)) return undefined;
  if (val < min) return min;
  if (val > max) return max;
  return val;
}

export function clampRequiredNumber(
  val: number | undefined | null,
  min: number,
  max: number,
  fallback = 0,
): number {
  const clamped = clampOptionalNumber(val, min, max);
  return clamped !== undefined ? clamped : fallback;
}

export function getTodayIsoDateString(): string {
  const d = new Date();
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

/**
 * Tarih dizgesinin kesinlikle 4 haneli geçerli bir `YYYY-MM-DD` (1900..2100) olmasını sağlar.
 * Chrome `<input type="date">` 5-6 haneli yıl yazımını (ör. `20266-05-01`) engeller.
 */
export function isValidIsoDateString(val: unknown): val is string {
  if (typeof val !== 'string') return false;
  const trimmed = val.trim();
  const prefix = trimmed.slice(0, 10);
  const match = ISO_DATE_ONLY_RE.exec(prefix);
  if (!match) return false;
  // 5+ haneli yıl yazılmışsa (ör. 20266-01-01) trimmed[4] '-' olmaz, prefix eşleşmez
  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  if (
    year < CLOUD_SCHEMA_LIMITS.MIN_YEAR ||
    year > CLOUD_SCHEMA_LIMITS.MAX_YEAR ||
    month < 1 ||
    month > 12 ||
    day < 1 ||
    day > 31
  ) {
    return false;
  }
  const dt = new Date(Date.UTC(year, month - 1, day));
  return (
    dt.getUTCFullYear() === year &&
    dt.getUTCMonth() === month - 1 &&
    dt.getUTCDate() === day
  );
}

export function normalizeDateOnlyString(
  val: string | undefined | null,
  fallback = getTodayIsoDateString(),
): string {
  if (typeof val === 'string') {
    const trimmed = val.trim();
    if (isValidIsoDateString(trimmed)) {
      return trimmed.slice(0, 10);
    }
    const parsed = new Date(trimmed);
    if (!Number.isNaN(parsed.getTime())) {
      const y = parsed.getUTCFullYear();
      if (y >= CLOUD_SCHEMA_LIMITS.MIN_YEAR && y <= CLOUD_SCHEMA_LIMITS.MAX_YEAR) {
        const m = String(parsed.getUTCMonth() + 1).padStart(2, '0');
        const d = String(parsed.getUTCDate()).padStart(2, '0');
        return `${y}-${m}-${d}`;
      }
    }
  }
  return fallback;
}

export function normalizeIsoTimestamp(
  val: string | undefined | null,
  fallback = new Date().toISOString(),
): string {
  if (typeof val === 'string') {
    const trimmed = val.trim();
    if (trimmed.length >= 19 && trimmed.length <= 40 && ISO_TIMESTAMP_RE.test(trimmed)) {
      return trimmed;
    }
    const parsed = new Date(trimmed);
    if (!Number.isNaN(parsed.getTime())) {
      const y = parsed.getUTCFullYear();
      if (y >= CLOUD_SCHEMA_LIMITS.MIN_YEAR && y <= CLOUD_SCHEMA_LIMITS.MAX_YEAR) {
        return parsed.toISOString();
      }
    }
  }
  return fallback;
}

// ============================================================================
// Douglas-Peucker Poligon Sadeleştirme (400 KB Firestore sınırı koruması)
// ============================================================================

function pointToSegmentDistSq(
  p: Position,
  a: Position,
  b: Position,
): number {
  const dx = b[0] - a[0];
  const dy = b[1] - a[1];
  if (dx === 0 && dy === 0) {
    const px = p[0] - a[0];
    const py = p[1] - a[1];
    return px * px + py * py;
  }
  const t = Math.max(
    0,
    Math.min(1, ((p[0] - a[0]) * dx + (p[1] - a[1]) * dy) / (dx * dx + dy * dy)),
  );
  const projX = a[0] + t * dx;
  const projY = a[1] + t * dy;
  const rx = p[0] - projX;
  const ry = p[1] - projY;
  return rx * rx + ry * ry;
}

function simplifyOpenLineDP(points: Position[], tolSq: number): Position[] {
  if (points.length <= 2) return points;

  // Özyinelemesiz yığın tabanlı Douglas-Peucker (25.000+ noktada stack overflow olmaz)
  const keep = new Uint8Array(points.length);
  keep[0] = 1;
  keep[points.length - 1] = 1;

  const stack: [number, number][] = [[0, points.length - 1]];
  while (stack.length > 0) {
    const [start, end] = stack.pop()!;
    let maxDistSq = -1;
    let maxIdx = -1;

    for (let i = start + 1; i < end; i++) {
      const dSq = pointToSegmentDistSq(points[i], points[start], points[end]);
      if (dSq > maxDistSq) {
        maxDistSq = dSq;
        maxIdx = i;
      }
    }

    if (maxDistSq > tolSq && maxIdx !== -1) {
      keep[maxIdx] = 1;
      if (maxIdx - start > 1) stack.push([start, maxIdx]);
      if (end - maxIdx > 1) stack.push([maxIdx, end]);
    }
  }

  const out: Position[] = [];
  for (let i = 0; i < points.length; i++) {
    if (keep[i]) out.push(points[i]);
  }
  return out;
}

function simplifyClosedRing(ring: Position[], tolerance: number): Position[] {
  if (ring.length <= 5) return ring;
  const isClosed =
    ring[0][0] === ring[ring.length - 1][0] && ring[0][1] === ring[ring.length - 1][1];
  const open = isClosed ? ring.slice(0, -1) : ring;
  if (open.length <= 4) return ring;

  // Kapalı halkayı en uzak noktadan bölüp iki yarıyı sadeleştir (başlangıç noktası korunur)
  let farthestIdx = Math.floor(open.length / 2);
  let maxDistSq = -1;
  for (let i = 1; i < open.length; i++) {
    const dx = open[i][0] - open[0][0];
    const dy = open[i][1] - open[0][1];
    const dSq = dx * dx + dy * dy;
    if (dSq > maxDistSq) {
      maxDistSq = dSq;
      farthestIdx = i;
    }
  }

  const tolSq = tolerance * tolerance;
  const firstHalf = simplifyOpenLineDP(open.slice(0, farthestIdx + 1), tolSq);
  const secondHalf = simplifyOpenLineDP([...open.slice(farthestIdx), open[0]], tolSq);
  const combined = [...firstHalf.slice(0, -1), ...secondHalf];

  if (combined.length < 4) {
    // Aşırı sadeleştirme olduysa orijinalden eşit aralıklı en az 4 köşe seç
    const step = Math.max(1, Math.floor(open.length / 4));
    const fallback = [open[0], open[step], open[step * 2], open[Math.min(open.length - 1, step * 3)]];
    return [...fallback, fallback[0]];
  }
  return combined;
}

function roundCoords6(ring: Position[]): Position[] {
  return ring.map((pt) => [
    Math.round(pt[0] * 1e6) / 1e6,
    Math.round(pt[1] * 1e6) / 1e6,
  ]);
}

function transformGeometryRings(
  geometry: Geometry,
  fn: (ring: Position[]) => Position[],
): Geometry {
  if (geometry.type === 'Polygon') {
    return {
      type: 'Polygon',
      coordinates: geometry.coordinates.map(fn),
    };
  }
  return {
    type: 'MultiPolygon',
    coordinates: geometry.coordinates.map((poly) => poly.map(fn)),
  };
}

/**
 * Çok yüksek köşeli poligonları (ör. 25.000 noktalı SHP/GeoJSON) bulut belge
 * sınırının (380 KB) altına inecek şekilde kayıpsıza yakın Douglas-Peucker ile sadeleştirir.
 */
export function simplifyGeometryToMaxBytes(
  geometry: Geometry,
  maxBytes = CLOUD_SCHEMA_LIMITS.GEOMETRY_JSON_MAX_BYTES,
): { geometry: Geometry; simplified: boolean; byteLength: number } {
  const initialLen = JSON.stringify(geometry).length;
  if (initialLen <= maxBytes) {
    return { geometry, simplified: false, byteLength: initialLen };
  }

  // 1) Önce koordinatları 6 ondalığa (~11 cm hassasiyet) yuvarla
  let current = transformGeometryRings(geometry, roundCoords6);
  let currentLen = JSON.stringify(current).length;
  if (currentLen <= maxBytes) {
    return { geometry: current, simplified: true, byteLength: currentLen };
  }

  // 2) Artan toleranslarla Douglas-Peucker sadeleştirme (~0.5 m -> ~50 m)
  const tolerances = [0.000005, 0.00001, 0.000025, 0.00005, 0.0001, 0.00025, 0.0005, 0.001, 0.005];
  for (const tol of tolerances) {
    current = transformGeometryRings(current, (ring) => simplifyClosedRing(ring, tol));
    currentLen = JSON.stringify(current).length;
    if (currentLen <= maxBytes) {
      return { geometry: current, simplified: true, byteLength: currentLen };
    }
  }

  return { geometry: current, simplified: true, byteLength: currentLen };
}

// ============================================================================
// Bulut / DB Kayıt Sanitizasyon Yardımcıları (firestore.rules ile %100 uyumlu)
// ============================================================================

export function sanitizeTkgmInfo(info?: TkgmInfo): TkgmInfo | undefined {
  if (!info) return undefined;
  const cleaned: TkgmInfo = {};
  const il = clampOptionalString(info.il, CLOUD_SCHEMA_LIMITS.TKGM_ADMIN_MAX);
  const ilce = clampOptionalString(info.ilce, CLOUD_SCHEMA_LIMITS.TKGM_ADMIN_MAX);
  const mahalle = clampOptionalString(info.mahalle, CLOUD_SCHEMA_LIMITS.TKGM_PLACE_MAX);
  const ada = clampOptionalString(info.ada, CLOUD_SCHEMA_LIMITS.TKGM_CODE_MAX);
  const parsel = clampOptionalString(info.parsel, CLOUD_SCHEMA_LIMITS.TKGM_CODE_MAX);
  const mevkii = clampOptionalString(info.mevkii, CLOUD_SCHEMA_LIMITS.TKGM_PLACE_MAX);
  const nitelik = clampOptionalString(info.nitelik, CLOUD_SCHEMA_LIMITS.TKGM_PLACE_MAX);
  const tapuAlanM2 = clampOptionalNumber(
    info.tapuAlanM2,
    0,
    CLOUD_SCHEMA_LIMITS.TAPU_ALAN_M2_MAX,
  );
  if (il !== undefined) cleaned.il = il;
  if (ilce !== undefined) cleaned.ilce = ilce;
  if (mahalle !== undefined) cleaned.mahalle = mahalle;
  if (ada !== undefined) cleaned.ada = ada;
  if (parsel !== undefined) cleaned.parsel = parsel;
  if (mevkii !== undefined) cleaned.mevkii = mevkii;
  if (nitelik !== undefined) cleaned.nitelik = nitelik;
  if (tapuAlanM2 !== undefined) cleaned.tapuAlanM2 = tapuAlanM2;
  return cleaned;
}

export function sanitizeLeaseInfo(info?: FieldLeaseInfo): FieldLeaseInfo | undefined {
  if (!info || (info.leaseType !== 'fixed_cash' && info.leaseType !== 'crop_share')) {
    return undefined;
  }
  const cleaned: FieldLeaseInfo = { leaseType: info.leaseType };
  const annualRentTry = clampOptionalNumber(
    info.annualRentTry,
    0,
    CLOUD_SCHEMA_LIMITS.ANNUAL_RENT_MAX,
  );
  const rentPerDekarTry = clampOptionalNumber(
    info.rentPerDekarTry,
    0,
    CLOUD_SCHEMA_LIMITS.RENT_PER_DEKAR_MAX,
  );
  const landlordSharePercent = clampOptionalNumber(
    info.landlordSharePercent,
    CLOUD_SCHEMA_LIMITS.PERCENT_MIN,
    CLOUD_SCHEMA_LIMITS.PERCENT_MAX,
  );
  const landlordName = clampOptionalString(
    info.landlordName,
    CLOUD_SCHEMA_LIMITS.LANDLORD_NAME_MAX,
  );
  if (annualRentTry !== undefined) cleaned.annualRentTry = annualRentTry;
  if (rentPerDekarTry !== undefined) cleaned.rentPerDekarTry = rentPerDekarTry;
  if (landlordSharePercent !== undefined) cleaned.landlordSharePercent = landlordSharePercent;
  if (landlordName !== undefined) cleaned.landlordName = landlordName;
  return cleaned;
}

export function sanitizeFieldRecord(field: Field): Field {
  const { geometry } = simplifyGeometryToMaxBytes(field.geometry);
  const safeLng = clampRequiredNumber(field.center?.[0], -180, 180, 35.2433);
  const safeLat = clampRequiredNumber(field.center?.[1], -90, 90, 38.9637);
  const safeOwnership =
    field.ownershipType === 'own' ||
    field.ownershipType === 'rented' ||
    field.ownershipType === 'neighbor'
      ? field.ownershipType
      : 'own';
  const safeLandUse =
    field.landUseType === 'cropland' ||
    field.landUseType === 'meadow' ||
    field.landUseType === 'pasture'
      ? field.landUseType
      : undefined;

  let safeSplitMeta = field.splitMeta;
  if (safeSplitMeta) {
    const origGeomJson =
      typeof safeSplitMeta.originalGeometryJson === 'string' &&
      safeSplitMeta.originalGeometryJson.length >= 20 &&
      safeSplitMeta.originalGeometryJson.length <= CLOUD_SCHEMA_LIMITS.GEOMETRY_JSON_MAX_BYTES
        ? safeSplitMeta.originalGeometryJson
        : undefined;
    if (origGeomJson) {
      safeSplitMeta = {
        splitGroupId: clampRequiredString(
          safeSplitMeta.splitGroupId,
          CLOUD_SCHEMA_LIMITS.ID_MAX,
          'split',
        ),
        originalName: clampRequiredString(
          safeSplitMeta.originalName,
          CLOUD_SCHEMA_LIMITS.FIELD_NAME_MAX,
          'Tarla',
        ),
        originalGeometryJson: origGeomJson,
      };
    } else {
      safeSplitMeta = undefined;
    }
  }

  return {
    id: clampRequiredString(field.id, CLOUD_SCHEMA_LIMITS.ID_MAX, 'field'),
    customName: clampRequiredString(
      field.customName,
      CLOUD_SCHEMA_LIMITS.FIELD_NAME_MAX,
      'Tarla',
    ),
    ownershipType: safeOwnership,
    landUseType: safeLandUse,
    leaseInfo: safeOwnership === 'rented' ? sanitizeLeaseInfo(field.leaseInfo) : undefined,
    currentCrop: clampOptionalString(field.currentCrop, CLOUD_SCHEMA_LIMITS.CROP_NAME_MAX),
    color: sanitizeHexColor(field.color, '#eab308'),
    tkgmInfo: sanitizeTkgmInfo(field.tkgmInfo),
    calculatedAreaDekar: clampRequiredNumber(
      field.calculatedAreaDekar,
      0,
      CLOUD_SCHEMA_LIMITS.AREA_DEKAR_MAX,
      0,
    ),
    geometry,
    center: [safeLng, safeLat],
    splitMeta: safeSplitMeta,
    notes: clampOptionalString(field.notes, CLOUD_SCHEMA_LIMITS.NOTES_MAX),
    createdAt: normalizeIsoTimestamp(field.createdAt),
    updatedAt: normalizeIsoTimestamp(field.updatedAt),
  };
}

export function sanitizeCropSeasonRecord(season: CropSeason): CropSeason {
  return {
    id: clampRequiredString(season.id, CLOUD_SCHEMA_LIMITS.ID_MAX, 'season'),
    fieldId: clampRequiredString(season.fieldId, CLOUD_SCHEMA_LIMITS.ID_MAX, 'field'),
    seasonLabel: clampRequiredString(
      season.seasonLabel,
      CLOUD_SCHEMA_LIMITS.SEASON_LABEL_MAX,
      'Sezon',
    ),
    cropName: clampRequiredString(
      season.cropName,
      CLOUD_SCHEMA_LIMITS.CROP_NAME_MAX,
      'Ürün',
    ),
    variety: clampOptionalString(season.variety, CLOUD_SCHEMA_LIMITS.VARIETY_MAX),
    plantingDate: normalizeDateOnlyString(season.plantingDate),
    seedAmountKgPerDekar: clampOptionalNumber(
      season.seedAmountKgPerDekar,
      CLOUD_SCHEMA_LIMITS.SEED_PER_DEKAR_MIN,
      CLOUD_SCHEMA_LIMITS.SEED_PER_DEKAR_MAX,
    ),
    harvestDate: season.harvestDate
      ? normalizeDateOnlyString(season.harvestDate)
      : undefined,
    totalYieldKg: clampOptionalNumber(
      season.totalYieldKg,
      0,
      CLOUD_SCHEMA_LIMITS.YIELD_TOTAL_MAX,
    ),
    yieldPerDekarKg: clampOptionalNumber(
      season.yieldPerDekarKg,
      0,
      CLOUD_SCHEMA_LIMITS.YIELD_PER_DEKAR_MAX,
    ),
    moistureOrQuality: clampOptionalString(
      season.moistureOrQuality,
      CLOUD_SCHEMA_LIMITS.MOISTURE_MAX,
    ),
    salePricePerKgTry: clampOptionalNumber(
      season.salePricePerKgTry,
      0,
      CLOUD_SCHEMA_LIMITS.SALE_PRICE_MAX,
    ),
    totalRevenueTry: clampOptionalNumber(
      season.totalRevenueTry,
      0,
      CLOUD_SCHEMA_LIMITS.MONEY_MAX,
    ),
    leaseType:
      season.leaseType === 'fixed_cash' || season.leaseType === 'crop_share'
        ? season.leaseType
        : undefined,
    landlordSharePercent: clampOptionalNumber(
      season.landlordSharePercent,
      CLOUD_SCHEMA_LIMITS.PERCENT_MIN,
      CLOUD_SCHEMA_LIMITS.PERCENT_MAX,
    ),
    landlordShareKg: clampOptionalNumber(
      season.landlordShareKg,
      0,
      CLOUD_SCHEMA_LIMITS.YIELD_TOTAL_MAX,
    ),
    landlordShareTry: clampOptionalNumber(
      season.landlordShareTry,
      0,
      CLOUD_SCHEMA_LIMITS.MONEY_MAX,
    ),
    farmerNetYieldKg: clampOptionalNumber(
      season.farmerNetYieldKg,
      0,
      CLOUD_SCHEMA_LIMITS.YIELD_TOTAL_MAX,
    ),
    farmerNetRevenueTry: clampOptionalNumber(
      season.farmerNetRevenueTry,
      -CLOUD_SCHEMA_LIMITS.MONEY_MAX,
      CLOUD_SCHEMA_LIMITS.MONEY_MAX,
    ),
    status: season.status === 'harvested' ? 'harvested' : 'active',
    createdAt: normalizeIsoTimestamp(season.createdAt),
    updatedAt: normalizeIsoTimestamp(season.updatedAt),
  };
}

export function sanitizeFieldPhotos(photos?: FieldPhoto[]): FieldPhoto[] | undefined {
  if (!Array.isArray(photos) || photos.length === 0) return undefined;
  const configuredEndpoint = getPhotoUploadEndpoint();
  const cleaned: FieldPhoto[] = [];
  for (const p of photos.slice(0, 3)) {
    if (!p || typeof p !== 'object') continue;
    const tag =
      p.tag && (ALLOWED_PHOTO_TAGS as readonly string[]).includes(p.tag)
        ? p.tag
        : undefined;
    const rawStorageUrl = typeof p.storageUrl === 'string' ? p.storageUrl.trim() : '';
    const isHttpsUrl =
      rawStorageUrl.length >= 10 &&
      rawStorageUrl.length <= CLOUD_SCHEMA_LIMITS.PHOTO_URL_MAX &&
      /^https:\/\/.+/i.test(rawStorageUrl);
    const storageUrl =
      isHttpsUrl &&
      (!configuredEndpoint ||
        isConfiguredWorkerPhotoUrl(rawStorageUrl, configuredEndpoint))
        ? rawStorageUrl
        : undefined;

    const rawDataUrl = typeof p.dataUrl === 'string' ? p.dataUrl.trim() : '';
    const safeDataUrl =
      rawDataUrl.length > 0 &&
      rawDataUrl.length <= MAX_PHOTO_DATA_URL_LENGTH &&
      SAFE_PHOTO_DATA_URL_RE.test(rawDataUrl)
        ? rawDataUrl
        : '';

    cleaned.push({
      id: clampRequiredString(p.id, CLOUD_SCHEMA_LIMITS.ID_MAX, 'photo'),
      dataUrl: safeDataUrl,
      storageUrl,
      tag,
      caption: clampOptionalString(p.caption, CLOUD_SCHEMA_LIMITS.PHOTO_CAPTION_MAX),
      takenAt: normalizeIsoTimestamp(p.takenAt),
    });
  }
  return cleaned.length > 0 ? cleaned : undefined;
}

export function sanitizeActivityRecord(act: FieldActivity): FieldActivity {
  const safeType = (ALLOWED_ACTIVITY_TYPES as readonly string[]).includes(
    act.activityType,
  )
    ? act.activityType
    : 'observation';

  return {
    id: clampRequiredString(act.id, CLOUD_SCHEMA_LIMITS.ID_MAX, 'act'),
    fieldId: clampRequiredString(act.fieldId, CLOUD_SCHEMA_LIMITS.ID_MAX, 'field'),
    seasonId: clampOptionalString(act.seasonId, CLOUD_SCHEMA_LIMITS.ID_MAX),
    activityType: safeType,
    date: normalizeDateOnlyString(act.date),
    fertilizerDetails: act.fertilizerDetails
      ? {
          fertilizerType: clampRequiredString(
            act.fertilizerDetails.fertilizerType,
            CLOUD_SCHEMA_LIMITS.FERTILIZER_TYPE_MAX,
            'Gübre',
          ),
          applicationStage: clampOptionalString(
            act.fertilizerDetails.applicationStage,
            CLOUD_SCHEMA_LIMITS.APPLICATION_STAGE_MAX,
          ),
          totalAmount: clampRequiredNumber(
            act.fertilizerDetails.totalAmount,
            0,
            CLOUD_SCHEMA_LIMITS.FERT_TOTAL_MAX,
            0,
          ),
          unit:
            act.fertilizerDetails.unit === 'litre' || act.fertilizerDetails.unit === 'ton'
              ? act.fertilizerDetails.unit
              : 'kg',
          amountPerDekar: clampRequiredNumber(
            act.fertilizerDetails.amountPerDekar,
            0,
            CLOUD_SCHEMA_LIMITS.FERT_PER_DEKAR_MAX,
            0,
          ),
        }
      : undefined,
    pesticideDetails: act.pesticideDetails
      ? {
          productName: clampRequiredString(
            act.pesticideDetails.productName,
            CLOUD_SCHEMA_LIMITS.PESTICIDE_PRODUCT_MAX,
            'İlaç',
          ),
          category: clampRequiredString(
            act.pesticideDetails.category,
            CLOUD_SCHEMA_LIMITS.PESTICIDE_CATEGORY_MAX,
            'Diğer',
          ),
          targetPest: clampOptionalString(
            act.pesticideDetails.targetPest,
            CLOUD_SCHEMA_LIMITS.TARGET_PEST_MAX,
          ),
          dosagePerDekar: clampOptionalString(
            act.pesticideDetails.dosagePerDekar,
            CLOUD_SCHEMA_LIMITS.DOSAGE_MAX,
          ),
          totalWaterLitre: clampOptionalNumber(
            act.pesticideDetails.totalWaterLitre,
            0,
            CLOUD_SCHEMA_LIMITS.FERT_TOTAL_MAX,
          ),
          phiDays: clampOptionalNumber(
            act.pesticideDetails.phiDays,
            CLOUD_SCHEMA_LIMITS.PHI_DAYS_MIN,
            CLOUD_SCHEMA_LIMITS.PHI_DAYS_MAX,
          ),
        }
      : undefined,
    harvestDetails: act.harvestDetails
      ? {
          totalYieldKg: clampRequiredNumber(
            act.harvestDetails.totalYieldKg,
            0,
            CLOUD_SCHEMA_LIMITS.YIELD_TOTAL_MAX,
            0,
          ),
          yieldPerDekarKg: clampRequiredNumber(
            act.harvestDetails.yieldPerDekarKg,
            0,
            CLOUD_SCHEMA_LIMITS.YIELD_PER_DEKAR_MAX,
            0,
          ),
          moistureOrQuality: clampOptionalString(
            act.harvestDetails.moistureOrQuality,
            CLOUD_SCHEMA_LIMITS.MOISTURE_MAX,
          ),
          salePricePerKgTry: clampOptionalNumber(
            act.harvestDetails.salePricePerKgTry,
            0,
            CLOUD_SCHEMA_LIMITS.SALE_PRICE_MAX,
          ),
          totalRevenueTry: clampOptionalNumber(
            act.harvestDetails.totalRevenueTry,
            0,
            CLOUD_SCHEMA_LIMITS.MONEY_MAX,
          ),
          leaseType:
            act.harvestDetails.leaseType === 'fixed_cash' ||
            act.harvestDetails.leaseType === 'crop_share'
              ? act.harvestDetails.leaseType
              : undefined,
          landlordSharePercent: clampOptionalNumber(
            act.harvestDetails.landlordSharePercent,
            CLOUD_SCHEMA_LIMITS.PERCENT_MIN,
            CLOUD_SCHEMA_LIMITS.PERCENT_MAX,
          ),
          landlordShareKg: clampOptionalNumber(
            act.harvestDetails.landlordShareKg,
            0,
            CLOUD_SCHEMA_LIMITS.YIELD_TOTAL_MAX,
          ),
          landlordShareTry: clampOptionalNumber(
            act.harvestDetails.landlordShareTry,
            0,
            CLOUD_SCHEMA_LIMITS.MONEY_MAX,
          ),
          farmerNetYieldKg: clampOptionalNumber(
            act.harvestDetails.farmerNetYieldKg,
            0,
            CLOUD_SCHEMA_LIMITS.YIELD_TOTAL_MAX,
          ),
          farmerNetRevenueTry: clampOptionalNumber(
            act.harvestDetails.farmerNetRevenueTry,
            -CLOUD_SCHEMA_LIMITS.MONEY_MAX,
            CLOUD_SCHEMA_LIMITS.MONEY_MAX,
          ),
        }
      : undefined,
    tillageDetails: act.tillageDetails?.equipment
      ? {
          equipment: clampOptionalString(
            act.tillageDetails.equipment,
            CLOUD_SCHEMA_LIMITS.EQUIPMENT_MAX,
          ),
        }
      : undefined,
    cost: clampOptionalNumber(act.cost, 0, CLOUD_SCHEMA_LIMITS.COST_MAX),
    notes: clampOptionalString(act.notes, CLOUD_SCHEMA_LIMITS.NOTES_MAX),
    photos: sanitizeFieldPhotos(act.photos),
    createdAt: normalizeIsoTimestamp(act.createdAt),
    updatedAt: normalizeIsoTimestamp(act.updatedAt),
  };
}

export function sanitizeSoilAnalysisRecord(soil: SoilAnalysis): SoilAnalysis {
  let cleanMicro: Record<string, number> | undefined;
  if (soil.microElements && typeof soil.microElements === 'object') {
    const out: Record<string, number> = {};
    for (const [key, val] of Object.entries(soil.microElements)) {
      if (!ALLOWED_MICRO_ELEMENT_KEYS.has(key)) continue;
      const clamped = clampOptionalNumber(
        val,
        CLOUD_SCHEMA_LIMITS.MICRO_ELEMENT_MIN,
        CLOUD_SCHEMA_LIMITS.MICRO_ELEMENT_MAX,
      );
      if (clamped !== undefined) out[key] = clamped;
    }
    if (Object.keys(out).length > 0) cleanMicro = out;
  }

  return {
    id: clampRequiredString(soil.id, CLOUD_SCHEMA_LIMITS.ID_MAX, 'soil'),
    fieldId: clampRequiredString(soil.fieldId, CLOUD_SCHEMA_LIMITS.ID_MAX, 'field'),
    analysisDate: normalizeDateOnlyString(soil.analysisDate),
    labName: clampOptionalString(soil.labName, CLOUD_SCHEMA_LIMITS.LAB_NAME_MAX),
    sampleDepthCm: clampOptionalString(
      soil.sampleDepthCm,
      CLOUD_SCHEMA_LIMITS.SAMPLE_DEPTH_MAX,
    ),
    ph: clampOptionalNumber(
      soil.ph,
      CLOUD_SCHEMA_LIMITS.PH_MIN,
      CLOUD_SCHEMA_LIMITS.PH_MAX,
    ),
    organicMatterPercent: clampOptionalNumber(
      soil.organicMatterPercent,
      CLOUD_SCHEMA_LIMITS.PERCENT_MIN,
      CLOUD_SCHEMA_LIMITS.PERCENT_MAX,
    ),
    phosphorus: clampOptionalNumber(
      soil.phosphorus,
      CLOUD_SCHEMA_LIMITS.SOIL_NUTRIENT_MIN,
      CLOUD_SCHEMA_LIMITS.SOIL_NUTRIENT_MAX,
    ),
    potassium: clampOptionalNumber(
      soil.potassium,
      CLOUD_SCHEMA_LIMITS.SOIL_NUTRIENT_MIN,
      CLOUD_SCHEMA_LIMITS.SOIL_NUTRIENT_MAX,
    ),
    limePercent: clampOptionalNumber(
      soil.limePercent,
      CLOUD_SCHEMA_LIMITS.PERCENT_MIN,
      CLOUD_SCHEMA_LIMITS.PERCENT_MAX,
    ),
    salinityEc: clampOptionalNumber(
      soil.salinityEc,
      CLOUD_SCHEMA_LIMITS.SALINITY_EC_MIN,
      CLOUD_SCHEMA_LIMITS.SALINITY_EC_MAX,
    ),
    texture: clampOptionalString(soil.texture, CLOUD_SCHEMA_LIMITS.TEXTURE_MAX),
    nitrogenPercent: clampOptionalNumber(
      soil.nitrogenPercent,
      CLOUD_SCHEMA_LIMITS.PERCENT_MIN,
      CLOUD_SCHEMA_LIMITS.PERCENT_MAX,
    ),
    sulfurPpm: clampOptionalNumber(
      soil.sulfurPpm,
      CLOUD_SCHEMA_LIMITS.SOIL_NUTRIENT_MIN,
      CLOUD_SCHEMA_LIMITS.SOIL_NUTRIENT_MAX,
    ),
    soilDepthClass:
      soil.soilDepthClass === 'shallow' ||
      soil.soilDepthClass === 'medium' ||
      soil.soilDepthClass === 'deep'
        ? soil.soilDepthClass
        : undefined,
    drainageClass:
      soil.drainageClass === 'good' ||
      soil.drainageClass === 'moderate' ||
      soil.drainageClass === 'poor'
        ? soil.drainageClass
        : undefined,
    slopeClass:
      soil.slopeClass === 'flat' ||
      soil.slopeClass === 'gentle' ||
      soil.slopeClass === 'steep'
        ? soil.slopeClass
        : undefined,
    microElements: cleanMicro,
    recommendations: clampOptionalString(
      soil.recommendations,
      CLOUD_SCHEMA_LIMITS.RECOMMENDATIONS_MAX,
    ),
    costTry: clampOptionalNumber(soil.costTry, 0, CLOUD_SCHEMA_LIMITS.COST_MAX),
    createdAt: normalizeIsoTimestamp(soil.createdAt),
    updatedAt: normalizeIsoTimestamp(soil.updatedAt),
  };
}

export function sanitizeFinancialRecord(rec: FinancialRecord): FinancialRecord {
  return {
    id: clampRequiredString(rec.id, CLOUD_SCHEMA_LIMITS.ID_MAX, 'fin'),
    fieldId: clampOptionalString(rec.fieldId, CLOUD_SCHEMA_LIMITS.ID_MAX),
    seasonId: clampOptionalString(rec.seasonId, CLOUD_SCHEMA_LIMITS.ID_MAX),
    activityId: clampOptionalString(rec.activityId, CLOUD_SCHEMA_LIMITS.ID_MAX),
    soilAnalysisId: clampOptionalString(rec.soilAnalysisId, CLOUD_SCHEMA_LIMITS.ID_MAX),
    subsidyId: clampOptionalString(rec.subsidyId, CLOUD_SCHEMA_LIMITS.ID_MAX),
    machineLogId: clampOptionalString(rec.machineLogId, CLOUD_SCHEMA_LIMITS.ID_MAX),
    recordType: rec.recordType === 'income' ? 'income' : 'expense',
    category: clampRequiredString(
      rec.category,
      CLOUD_SCHEMA_LIMITS.PESTICIDE_CATEGORY_MAX,
      'Diğer',
    ),
    date: normalizeDateOnlyString(rec.date),
    amountTry: clampRequiredNumber(rec.amountTry, 0, CLOUD_SCHEMA_LIMITS.MONEY_MAX, 0),
    quantity: clampOptionalNumber(rec.quantity, 0, CLOUD_SCHEMA_LIMITS.QUANTITY_MAX),
    unit: clampOptionalString(rec.unit, CLOUD_SCHEMA_LIMITS.UNIT_MAX),
    unitPriceTry: clampOptionalNumber(
      rec.unitPriceTry,
      0,
      CLOUD_SCHEMA_LIMITS.UNIT_PRICE_MAX,
    ),
    counterparty: clampOptionalString(
      rec.counterparty,
      CLOUD_SCHEMA_LIMITS.COUNTERPARTY_MAX,
    ),
    notes: clampOptionalString(rec.notes, CLOUD_SCHEMA_LIMITS.NOTES_MAX),
    createdAt: normalizeIsoTimestamp(rec.createdAt),
    updatedAt: normalizeIsoTimestamp(rec.updatedAt),
  };
}

export const ALLOWED_SUBSIDY_TYPES: readonly SubsidyType[] = [
  'temel_mazot_gubre',
  'planli_uretim',
  'fark_odemesi',
  'sertifikali_tohum',
  'organik_iyi_tarim',
  'diger',
];

export const ALLOWED_SUBSIDY_STATUSES: readonly SubsidyStatus[] = [
  'planned',
  'applied',
  'approved',
  'paid',
];

export function sanitizeSubsidyRecord(rec: SubsidyRecord): SubsidyRecord {
  const subsidyType: SubsidyType = ALLOWED_SUBSIDY_TYPES.includes(rec.subsidyType)
    ? rec.subsidyType
    : 'temel_mazot_gubre';
  const status: SubsidyStatus = ALLOWED_SUBSIDY_STATUSES.includes(rec.status)
    ? rec.status
    : 'planned';

  return {
    id: clampRequiredString(rec.id, CLOUD_SCHEMA_LIMITS.ID_MAX, 'sub'),
    fieldId: clampOptionalString(rec.fieldId, CLOUD_SCHEMA_LIMITS.ID_MAX),
    seasonLabel: clampRequiredString(
      rec.seasonLabel,
      CLOUD_SCHEMA_LIMITS.SEASON_LABEL_MAX,
      `${new Date().getFullYear()} Sezonu`,
    ),
    subsidyYear: Math.round(
      clampRequiredNumber(
        rec.subsidyYear,
        CLOUD_SCHEMA_LIMITS.MIN_YEAR,
        CLOUD_SCHEMA_LIMITS.MAX_YEAR,
        new Date().getFullYear(),
      ),
    ),
    subsidyType,
    cropName: clampOptionalString(rec.cropName, CLOUD_SCHEMA_LIMITS.CROP_NAME_MAX),
    areaDekar: clampOptionalNumber(rec.areaDekar, 0, CLOUD_SCHEMA_LIMITS.AREA_DEKAR_MAX),
    unitRateTryPerDekar: clampOptionalNumber(
      rec.unitRateTryPerDekar,
      0,
      CLOUD_SCHEMA_LIMITS.UNIT_PRICE_MAX,
    ),
    expectedAmountTry: clampRequiredNumber(
      rec.expectedAmountTry,
      0,
      CLOUD_SCHEMA_LIMITS.MONEY_MAX,
      0,
    ),
    receivedAmountTry: clampOptionalNumber(
      rec.receivedAmountTry,
      0,
      CLOUD_SCHEMA_LIMITS.MONEY_MAX,
    ),
    status,
    applicationDate: rec.applicationDate
      ? normalizeDateOnlyString(rec.applicationDate)
      : undefined,
    paymentDate: rec.paymentDate ? normalizeDateOnlyString(rec.paymentDate) : undefined,
    linkedFinancialRecordId: clampOptionalString(
      rec.linkedFinancialRecordId,
      CLOUD_SCHEMA_LIMITS.ID_MAX,
    ),
    notes: clampOptionalString(rec.notes, CLOUD_SCHEMA_LIMITS.NOTES_MAX),
    createdAt: normalizeIsoTimestamp(rec.createdAt),
    updatedAt: normalizeIsoTimestamp(rec.updatedAt),
  };
}

export const ALLOWED_MACHINE_TYPES: readonly MachineType[] = [
  'tractor',
  'harvester',
  'sprayer',
  'seeder',
  'pump',
  'implement',
  'other',
];

export const ALLOWED_MACHINE_METER_UNITS: readonly MachineMeterUnit[] = [
  'hours',
  'km',
  'years',
];

export function sanitizeMachineRecord(rec: Machine): Machine {
  const machineType: MachineType = ALLOWED_MACHINE_TYPES.includes(rec.machineType)
    ? rec.machineType
    : 'tractor';
  const allowYears = machineType !== 'tractor' && machineType !== 'harvester';
  const meterUnit: MachineMeterUnit =
    rec.meterUnit === 'km'
      ? 'km'
      : rec.meterUnit === 'years' && allowYears
        ? 'years'
        : 'hours';
  const rawColor = typeof rec.color === 'string' ? rec.color.trim() : '';
  const color =
    machineType === 'tractor' && rawColor && SAFE_HEX_COLOR_RE.test(rawColor)
      ? rawColor
      : undefined;
  return {
    id: clampRequiredString(rec.id, CLOUD_SCHEMA_LIMITS.ID_MAX, 'mch'),
    name: clampRequiredString(
      rec.name,
      CLOUD_SCHEMA_LIMITS.MACHINE_NAME_MAX,
      'Traktör / Makine',
    ),
    machineType,
    color,
    brandModel: clampOptionalString(
      rec.brandModel,
      CLOUD_SCHEMA_LIMITS.MACHINE_MODEL_MAX,
    ),
    plateOrSerial: clampOptionalString(
      rec.plateOrSerial,
      CLOUD_SCHEMA_LIMITS.PLATE_MAX,
    ),
    year: clampOptionalNumber(
      rec.year,
      CLOUD_SCHEMA_LIMITS.MIN_YEAR,
      CLOUD_SCHEMA_LIMITS.MAX_YEAR,
    ),
    meterUnit,
    currentMeter: clampRequiredNumber(
      rec.currentMeter,
      0,
      CLOUD_SCHEMA_LIMITS.MACHINE_METER_MAX,
      0,
    ),
    maintenanceInterval: clampRequiredNumber(
      rec.maintenanceInterval,
      1,
      CLOUD_SCHEMA_LIMITS.MACHINE_METER_MAX,
      250,
    ),
    lastMaintenanceMeter: clampRequiredNumber(
      rec.lastMaintenanceMeter,
      0,
      CLOUD_SCHEMA_LIMITS.MACHINE_METER_MAX,
      0,
    ),
    lastMaintenanceDate: rec.lastMaintenanceDate
      ? normalizeDateOnlyString(rec.lastMaintenanceDate)
      : undefined,
    notes: clampOptionalString(rec.notes, CLOUD_SCHEMA_LIMITS.NOTES_MAX),
    createdAt: normalizeIsoTimestamp(rec.createdAt),
    updatedAt: normalizeIsoTimestamp(rec.updatedAt),
  };
}

export const ALLOWED_MACHINE_LOG_TYPES: readonly MachineLogType[] = [
  'fuel',
  'maintenance',
  'repair',
];

export function sanitizeMachineLogRecord(rec: MachineLog): MachineLog {
  const logType: MachineLogType = ALLOWED_MACHINE_LOG_TYPES.includes(rec.logType)
    ? rec.logType
    : 'fuel';
  return {
    id: clampRequiredString(rec.id, CLOUD_SCHEMA_LIMITS.ID_MAX, 'mlg'),
    machineId: clampRequiredString(rec.machineId, CLOUD_SCHEMA_LIMITS.ID_MAX, 'mch'),
    logType,
    date: normalizeDateOnlyString(rec.date),
    meterReading: clampOptionalNumber(
      rec.meterReading,
      0,
      CLOUD_SCHEMA_LIMITS.MACHINE_METER_MAX,
    ),
    fuelLitres: clampOptionalNumber(
      rec.fuelLitres,
      0,
      CLOUD_SCHEMA_LIMITS.FUEL_LITRES_MAX,
    ),
    fuelPricePerLitre: clampOptionalNumber(
      rec.fuelPricePerLitre,
      0,
      CLOUD_SCHEMA_LIMITS.UNIT_PRICE_MAX,
    ),
    costTry: clampOptionalNumber(rec.costTry, 0, CLOUD_SCHEMA_LIMITS.COST_MAX),
    fieldId: clampOptionalString(rec.fieldId, CLOUD_SCHEMA_LIMITS.ID_MAX),
    seasonId: clampOptionalString(rec.seasonId, CLOUD_SCHEMA_LIMITS.ID_MAX),
    serviceOrVendor: clampOptionalString(
      rec.serviceOrVendor,
      CLOUD_SCHEMA_LIMITS.COUNTERPARTY_MAX,
    ),
    description: clampRequiredString(
      rec.description,
      CLOUD_SCHEMA_LIMITS.MACHINE_LOG_DESC_MAX,
      logType === 'fuel'
        ? 'Yakıt ikmali'
        : logType === 'maintenance'
          ? 'Periyodik bakım'
          : 'Tamir / arıza kaydı',
    ),
    linkedFinancialRecordId: clampOptionalString(
      rec.linkedFinancialRecordId,
      CLOUD_SCHEMA_LIMITS.ID_MAX,
    ),
    createdAt: normalizeIsoTimestamp(rec.createdAt),
    updatedAt: normalizeIsoTimestamp(rec.updatedAt),
  };
}
