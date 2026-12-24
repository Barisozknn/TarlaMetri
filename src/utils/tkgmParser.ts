import { kml as kmlToGeoJson } from '@tmcw/togeojson';
import type { TkgmInfo } from '../types';
import type { Geometry, Position } from '../types/geojson';
import {
  CLOUD_SCHEMA_LIMITS,
  clampRequiredString,
  sanitizeTkgmInfo,
  simplifyGeometryToMaxBytes,
} from './cloudSchemaLimits';
import { calculateAreaDekar, calculateCenter } from './geoCalculations';

export interface ParsedParcel {
  suggestedName: string;
  tkgmInfo: TkgmInfo;
  geometry: Geometry;
  calculatedAreaDekar: number;
  center: [number, number];
}

export interface ParseResult {
  parcels: ParsedParcel[];
  warnings: string[];
}

function normalizeKey(key: string): string {
  return key
    .trim()
    .toLocaleLowerCase('tr-TR')
    .replace(/ı/g, 'i')
    .replace(/ğ/g, 'g')
    .replace(/ü/g, 'u')
    .replace(/ş/g, 's')
    .replace(/ö/g, 'o')
    .replace(/ç/g, 'c')
    .replace(/[\s_-]+/g, '');
}

function readProp(
  props: Record<string, unknown> | null | undefined,
  candidates: string[],
): string | undefined {
  if (!props || typeof props !== 'object') return undefined;
  const entries = Object.entries(props);
  for (const candidate of candidates) {
    const normalizedCandidate = normalizeKey(candidate);
    const match = entries.find(([k]) => normalizeKey(k) === normalizedCandidate);
    if (match && match[1] !== null && match[1] !== undefined) {
      const value = String(match[1]).trim();
      if (value.length > 0 && value !== '-' && value.toLowerCase() !== 'null') {
        return value;
      }
    }
  }
  return undefined;
}

/**
 * Türkçe ve uluslararası alan sayı formatlarını m² olarak sayıya çevirir.
 * Örn: "42.540,25" -> 42540.25, "12500.5" -> 12500.5, "18.400 m2" -> 18400
 */
export function parseTurkishNumber(raw?: string): number | undefined {
  if (!raw) return undefined;
  const match = raw.match(/\d[\d.,]*/);
  if (!match) return undefined;
  const cleaned = match[0].replace(/[.,]+$/, '');
  if (!cleaned) return undefined;

  let normalized = cleaned;
  if (cleaned.includes(',') && cleaned.includes('.')) {
    // Örn: 42.540,25 (nokta binlik, virgül ondalık)
    if (cleaned.lastIndexOf(',') > cleaned.lastIndexOf('.')) {
      normalized = cleaned.replace(/\./g, '').replace(',', '.');
    } else {
      // Örn: 42,540.25 (virgül binlik, nokta ondalık)
      normalized = cleaned.replace(/,/g, '');
    }
  } else if (cleaned.includes(',')) {
    normalized = cleaned.replace(',', '.');
  } else if (/^\d{1,3}(\.\d{3})+$/.test(cleaned)) {
    // Örn: 42.540 (sadece binlik nokta)
    normalized = cleaned.replace(/\./g, '');
  }

  const parsed = Number(normalized);
  return Number.isFinite(parsed) && parsed > 0 ? parsed : undefined;
}

function isValidPosition(pos: unknown): pos is Position {
  if (!Array.isArray(pos) || pos.length < 2) return false;
  const [lng, lat] = pos;
  return (
    typeof lng === 'number' &&
    typeof lat === 'number' &&
    Number.isFinite(lng) &&
    Number.isFinite(lat) &&
    lng >= -180 &&
    lng <= 180 &&
    lat >= -90 &&
    lat <= 90
  );
}

function ensureClosedRing(ring: Position[]): Position[] {
  if (ring.length < 3) return ring;
  const first = ring[0];
  const last = ring[ring.length - 1];
  if (first[0] !== last[0] || first[1] !== last[1]) {
    return [...ring, [first[0], first[1]]];
  }
  return ring;
}

function validateAndNormalizeGeometry(rawGeometry: unknown): Geometry | null {
  if (!rawGeometry || typeof rawGeometry !== 'object') return null;
  const geom = rawGeometry as { type?: string; coordinates?: unknown };

  if (geom.type === 'Polygon' && Array.isArray(geom.coordinates)) {
    const rings: Position[][] = [];
    for (const ring of geom.coordinates) {
      if (!Array.isArray(ring)) return null;
      const validPoints = ring.filter(isValidPosition);
      if (validPoints.length < 3) return null;
      const closed = ensureClosedRing(validPoints);
      if (closed.length < 4) return null;
      rings.push(closed);
    }
    if (rings.length === 0) return null;
    return { type: 'Polygon', coordinates: rings };
  }

  if (geom.type === 'MultiPolygon' && Array.isArray(geom.coordinates)) {
    const polygons: Position[][][] = [];
    for (const poly of geom.coordinates) {
      if (!Array.isArray(poly)) return null;
      const rings: Position[][] = [];
      for (const ring of poly) {
        if (!Array.isArray(ring)) return null;
        const validPoints = ring.filter(isValidPosition);
        if (validPoints.length < 3) return null;
        const closed = ensureClosedRing(validPoints);
        if (closed.length < 4) return null;
        rings.push(closed);
      }
      if (rings.length > 0) polygons.push(rings);
    }
    if (polygons.length === 0) return null;
    return { type: 'MultiPolygon', coordinates: polygons };
  }

  return null;
}

export function extractTkgmInfo(
  props: Record<string, unknown> | null | undefined,
): TkgmInfo {
  const tapuAlanRaw = readProp(props, ['tapuAlan', 'alan', 'yuzolcumu', 'area', 'tapuAlani']);
  return (
    sanitizeTkgmInfo({
      il: readProp(props, ['il', 'ilAd', 'ilAdi', 'province']),
      ilce: readProp(props, ['ilce', 'ilceAd', 'ilceAdi', 'district']),
      mahalle: readProp(props, ['mahalle', 'mahalleAd', 'mahalleAdi', 'koy', 'neighborhood']),
      ada: readProp(props, ['ada', 'adaNo', 'adano']),
      parsel: readProp(props, ['parsel', 'parselNo', 'parselno']),
      mevkii: readProp(props, ['mevkii', 'mevki']),
      nitelik: readProp(props, ['nitelik', 'cins', 'vasif', 'zeminKtip']),
      tapuAlanM2: parseTurkishNumber(tapuAlanRaw),
    }) ?? {}
  );
}

function buildSuggestedName(
  tkgmInfo: TkgmInfo,
  props: Record<string, unknown> | null | undefined,
  index: number,
): string {
  const explicitName = readProp(props, ['name', 'ad', 'isim', 'tarlaAdi', 'label']);
  if (explicitName) return explicitName;

  if (tkgmInfo.ada && tkgmInfo.parsel) {
    const prefix = tkgmInfo.mevkii || tkgmInfo.mahalle;
    return prefix
      ? `${prefix} (${tkgmInfo.ada}/${tkgmInfo.parsel})`
      : `${tkgmInfo.ada} Ada / ${tkgmInfo.parsel} Parsel`;
  }

  if (tkgmInfo.parsel) {
    return tkgmInfo.mahalle
      ? `${tkgmInfo.mahalle} - Parsel ${tkgmInfo.parsel}`
      : `Parsel ${tkgmInfo.parsel}`;
  }

  return `Tarla ${index + 1}`;
}

/**
 * TKGM GeoJSON nesnesini ayrıştırır ve parsel listesi döndürür.
 */
export function parseGeoJsonObject(raw: unknown): ParseResult {
  if (!raw || typeof raw !== 'object') {
    throw new Error('Geçersiz GeoJSON formatı. Dosya bir JSON nesnesi içermelidir.');
  }

  const obj = raw as {
    type?: string;
    features?: unknown[];
    geometry?: unknown;
    properties?: Record<string, unknown>;
  };

  let rawFeatures: {
    geometry: unknown;
    properties?: Record<string, unknown>;
  }[] = [];

  if (obj.type === 'FeatureCollection' && Array.isArray(obj.features)) {
    rawFeatures = obj.features.filter(
      (f): f is { geometry: unknown; properties?: Record<string, unknown> } =>
        Boolean(f && typeof f === 'object' && 'geometry' in f),
    );
  } else if (obj.type === 'Feature' && obj.geometry) {
    rawFeatures = [{ geometry: obj.geometry, properties: obj.properties }];
  } else if (obj.type === 'Polygon' || obj.type === 'MultiPolygon') {
    rawFeatures = [{ geometry: obj, properties: {} }];
  } else {
    throw new Error(
      'Dosya geçerli bir GeoJSON (FeatureCollection, Feature veya Polygon) içermiyor.',
    );
  }

  const parcels: ParsedParcel[] = [];
  const warnings: string[] = [];

  rawFeatures.forEach((feat, idx) => {
    const rawGeometry = validateAndNormalizeGeometry(feat.geometry);
    if (!rawGeometry) {
      warnings.push(
        `${idx + 1}. kayıt poligon (alan) geometrisi içermediği için atlandı.`,
      );
      return;
    }

    const { geometry, simplified, byteLength } = simplifyGeometryToMaxBytes(rawGeometry);
    if (byteLength > CLOUD_SCHEMA_LIMITS.GEOMETRY_JSON_MAX_BYTES) {
      warnings.push(
        `${idx + 1}. kaydın parsel sınırı çok yüksek köşe içerdiği için bulut boyut sınırını aştı ve atlandı.`,
      );
      return;
    }
    if (simplified) {
      warnings.push(
        `${idx + 1}. parselin aşırı yoğun köşe noktaları harita ve bulut uyumluluğu için otomatik sadeleştirildi.`,
      );
    }

    const calculatedAreaDekar = calculateAreaDekar(geometry);
    if (!Number.isFinite(calculatedAreaDekar) || calculatedAreaDekar <= 0) {
      warnings.push(`${idx + 1}. kaydın alanı sıfır veya geçersiz olduğu için atlandı.`);
      return;
    }

    const tkgmInfo = extractTkgmInfo(feat.properties);
    const center = calculateCenter(geometry);
    const suggestedName = clampRequiredString(
      buildSuggestedName(tkgmInfo, feat.properties, parcels.length),
      CLOUD_SCHEMA_LIMITS.FIELD_NAME_MAX,
      `Tarla ${parcels.length + 1}`,
    );

    parcels.push({
      suggestedName,
      tkgmInfo,
      geometry,
      calculatedAreaDekar,
      center,
    });
  });

  if (parcels.length === 0) {
    throw new Error(
      'Dosyada geçerli bir tarla sınırı (Polygon veya MultiPolygon) bulunamadı.',
    );
  }

  return { parcels, warnings };
}

/**
 * Metin içeriğini dosya uzantısına göre GeoJSON veya KML olarak ayrıştırır.
 */
export function parseParcelFileText(content: string, fileName: string): ParseResult {
  const trimmed = content.replace(/^\uFEFF/, '').trim();
  if (!trimmed) {
    throw new Error(`"${fileName}" dosyası boş.`);
  }

  const lowerName = fileName.toLowerCase();
  const looksLikeXml = trimmed.startsWith('<') || lowerName.endsWith('.kml');

  if (looksLikeXml) {
    const parser = new DOMParser();
    const xmlDoc = parser.parseFromString(trimmed, 'application/xml');
    const parseError = xmlDoc.querySelector('parsererror');
    if (parseError) {
      throw new Error(
        `"${fileName}" KML dosyası okunamadı. XML yapısı bozuk görünüyor.`,
      );
    }
    const geojson = kmlToGeoJson(xmlDoc);
    return parseGeoJsonObject(geojson);
  }

  let parsedJson: unknown;
  try {
    parsedJson = JSON.parse(trimmed);
  } catch {
    throw new Error(
      `"${fileName}" geçerli bir JSON/GeoJSON dosyası değil. TKGM Parsel Sorgu'dan GeoJSON veya KML indirdiğinizden emin olun.`,
    );
  }

  return parseGeoJsonObject(parsedJson);
}

/**
 * Verilen binary verinin ZIP arşivi (PK\x03\x04 / PK\x05\x06) olup olmadığını kontrol eder.
 */
export function isZipBuffer(buffer: ArrayBuffer): boolean {
  if (buffer.byteLength < 4) return false;
  const bytes = new Uint8Array(buffer, 0, 4);
  return bytes[0] === 0x50 && bytes[1] === 0x4b;
}

/**
 * TKGM Parsel Sorgu'dan indirilen SHAPE (.zip) dosyasını tarayıcı içinde
 * GeoJSON'a çevirip parsel listesi olarak ayrıştırır.
 */
export async function parseParcelZipBuffer(
  buffer: ArrayBuffer,
  fileName: string,
): Promise<ParseResult> {
  if (buffer.byteLength === 0) {
    throw new Error(
      `"${fileName}" dosyası boş (0 bayt). TKGM mobil uygulaması yerine telefonun tarayıcısından (Chrome / Safari) parselsorgu.tkgm.gov.tr web sitesini açarak tekrar indirin.`,
    );
  }

  let parsedRaw: unknown;
  try {
    const { parseZip } = await import('shpjs');
    parsedRaw = await parseZip(buffer);
  } catch {
    throw new Error(
      `"${fileName}" SHAPE (.zip) dosyası okunamadı. Arşivde geçerli .shp parsel verisi bulunamadı; lütfen parselsorgu.tkgm.gov.tr web sitesinden yeniden indirin.`,
    );
  }

  const collections = Array.isArray(parsedRaw) ? parsedRaw : [parsedRaw];
  const allParcels: ParsedParcel[] = [];
  const allWarnings: string[] = [];

  for (const col of collections) {
    if (!col || typeof col !== 'object') continue;
    try {
      const res = parseGeoJsonObject(col);
      allParcels.push(...res.parcels);
      allWarnings.push(...res.warnings);
    } catch {
      // Çoklu katman içeren arşivlerde nokta/çizgi katmanlarını atla
    }
  }

  if (allParcels.length === 0) {
    throw new Error(
      `"${fileName}" arşivinde geçerli bir tarla poligonu bulunamadı. Lütfen parselsorgu.tkgm.gov.tr web sitesinden GeoJSON, KML veya SHAPE (.zip) indirin.`,
    );
  }

  return { parcels: allParcels, warnings: allWarnings };
}
