export interface ResolvedPlaceTR {
  il?: string;
  ilce?: string;
  mahalleOrKoy?: string;
  formattedLabel: string;
}

interface NominatimAddress {
  province?: string;
  state?: string;
  city?: string;
  county?: string;
  town?: string;
  city_district?: string;
  district?: string;
  municipality?: string;
  suburb?: string;
  neighbourhood?: string;
  quarter?: string;
  village?: string;
  hamlet?: string;
}

interface NominatimResponse {
  address?: NominatimAddress;
  display_name?: string;
}

const memoryCache = new Map<string, ResolvedPlaceTR>();
const MAX_GEOCODE_CACHE_ENTRIES = 300;
export const GEOCODE_TIMEOUT_MS = 8_000;

function putGeocodeCache(key: string, value: ResolvedPlaceTR): void {
  if (memoryCache.size >= MAX_GEOCODE_CACHE_ENTRIES) {
    const oldest = memoryCache.keys().next().value;
    if (oldest !== undefined) memoryCache.delete(oldest);
  }
  memoryCache.set(key, value);
}

async function fetchGeocodeWithTimeout(
  fetchImpl: typeof fetch,
  url: string,
  init?: RequestInit,
  timeoutMs: number = GEOCODE_TIMEOUT_MS,
): Promise<Response> {
  if (typeof AbortController === 'undefined' || timeoutMs <= 0) {
    return fetchImpl(url, init);
  }
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    return await fetchImpl(url, { ...init, signal: controller.signal });
  } catch (err) {
    if (err instanceof Error && err.name === 'AbortError') {
      throw new Error('Konum servisi zaman aşımına uğradı.');
    }
    throw err;
  } finally {
    clearTimeout(timer);
  }
}

function cleanPart(val?: string): string | undefined {
  if (!val) return undefined;
  const trimmed = val.trim();
  return trimmed.length > 0 ? trimmed : undefined;
}

/**
 * OpenStreetMap Nominatim adres nesnesinden Türkiye formatında
 * "İl / İlçe / Mahalle-Köy" etiketini tekrarsız biçimde çıkarır.
 */
export function formatTurkishPlaceFromNominatim(
  address?: NominatimAddress,
): ResolvedPlaceTR | null {
  if (!address) return null;

  const il = cleanPart(address.province || address.state || address.city);
  const rawIlce = cleanPart(
    address.town ||
      address.county ||
      address.city_district ||
      address.district ||
      address.municipality,
  );
  const ilce =
    rawIlce && rawIlce.toLocaleLowerCase('tr-TR') !== il?.toLocaleLowerCase('tr-TR')
      ? rawIlce
      : undefined;

  const rawMahalle = cleanPart(
    address.village ||
      address.hamlet ||
      address.neighbourhood ||
      address.quarter ||
      address.suburb,
  );
  const mahalleOrKoy =
    rawMahalle &&
    rawMahalle.toLocaleLowerCase('tr-TR') !== il?.toLocaleLowerCase('tr-TR') &&
    rawMahalle.toLocaleLowerCase('tr-TR') !== ilce?.toLocaleLowerCase('tr-TR')
      ? rawMahalle
      : undefined;

  const parts = [il, ilce, mahalleOrKoy].filter((p): p is string => Boolean(p));
  if (parts.length === 0) return null;

  return {
    il,
    ilce,
    mahalleOrKoy,
    formattedLabel: parts.join(' / '),
  };
}

/**
 * Koordinatı ücretsiz OpenStreetMap Nominatim (ve yedek olarak BigDataCloud)
 * üzerinden İl / İlçe / Mahalle / Köy adına çevirir.
 */
export async function reverseGeocodeTR(
  latitude: number,
  longitude: number,
  fetchImpl: typeof fetch = fetch,
  timeoutMs: number = GEOCODE_TIMEOUT_MS,
): Promise<ResolvedPlaceTR | null> {
  const cacheKey = `${latitude.toFixed(4)},${longitude.toFixed(4)}`;
  const cached = memoryCache.get(cacheKey);
  if (cached) return cached;

  // 1. Birincil: OpenStreetMap Nominatim (Mahalle / Köy detayında en başarılı ücretsiz servis)
  try {
    const nominatimUrl = `https://nominatim.openstreetmap.org/reverse?format=jsonv2&lat=${latitude.toFixed(
      5,
    )}&lon=${longitude.toFixed(5)}&zoom=18&addressdetails=1&accept-language=tr`;
    const res = await fetchGeocodeWithTimeout(
      fetchImpl,
      nominatimUrl,
      { headers: { Accept: 'application/json' } },
      timeoutMs,
    );
    if (res.ok) {
      const json = (await res.json()) as NominatimResponse;
      const parsed = formatTurkishPlaceFromNominatim(json.address);
      if (parsed) {
        putGeocodeCache(cacheKey, parsed);
        return parsed;
      }
    }
  } catch {
    // Yedek servise düş
  }

  // 2. Yedek: BigDataCloud ücretsiz client-side reverse geocode
  try {
    const fallbackUrl = `https://api.bigdatacloud.net/data/reverse-geocode-client?latitude=${latitude.toFixed(
      5,
    )}&longitude=${longitude.toFixed(5)}&localityLanguage=tr`;
    const res = await fetchGeocodeWithTimeout(fetchImpl, fallbackUrl, undefined, timeoutMs);
    if (res.ok) {
      const data = (await res.json()) as {
        principalSubdivision?: string;
        city?: string;
        locality?: string;
      };
      const parts = Array.from(
        new Set(
          [data.principalSubdivision, data.city, data.locality]
            .map(cleanPart)
            .filter((p): p is string => Boolean(p)),
        ),
      );
      if (parts.length > 0) {
        const result: ResolvedPlaceTR = {
          il: parts[0],
          ilce: parts[1],
          mahalleOrKoy: parts[2],
          formattedLabel: parts.join(' / '),
        };
        putGeocodeCache(cacheKey, result);
        return result;
      }
    }
  } catch {
    // Çevrimdışıysa sessizce null dön
  }

  return null;
}

export interface PlaceSearchResult {
  id: string;
  label: string;
  subLabel?: string;
  center: [number, number]; // [lng, lat]
  bbox?: [number, number, number, number]; // [minLng, minLat, maxLng, maxLat]
}

interface NominatimSearchItem {
  place_id?: number;
  lat: string;
  lon: string;
  name?: string;
  display_name?: string;
  boundingbox?: [string, string, string, string]; // [south, north, west, east]
  address?: NominatimAddress;
}

/**
 * OpenStreetMap Nominatim ücretsiz arama API'si ile Türkiye'deki köy, mahalle,
 * ilçe ve illeri arar.
 */
export async function searchTurkishPlaces(
  query: string,
  fetchImpl: typeof fetch = fetch,
  timeoutMs: number = GEOCODE_TIMEOUT_MS,
): Promise<PlaceSearchResult[]> {
  const q = query.trim();
  if (q.length < 2) return [];

  const params = new URLSearchParams({
    format: 'jsonv2',
    countrycodes: 'tr',
    limit: '6',
    addressdetails: '1',
    'accept-language': 'tr',
    q,
  });

  const url = `https://nominatim.openstreetmap.org/search?${params.toString()}`;
  const res = await fetchGeocodeWithTimeout(
    fetchImpl,
    url,
    { headers: { Accept: 'application/json' } },
    timeoutMs,
  );
  if (!res.ok) {
    throw new Error(`Konum araması başarısız (HTTP ${res.status})`);
  }

  const rawList = (await res.json()) as NominatimSearchItem[];
  if (!Array.isArray(rawList)) return [];

  const results: PlaceSearchResult[] = [];
  for (let i = 0; i < rawList.length; i++) {
    const item = rawList[i];
    const lat = Number(item.lat);
    const lng = Number(item.lon);
    if (!Number.isFinite(lat) || !Number.isFinite(lng)) continue;

    const parsedAddr = formatTurkishPlaceFromNominatim(item.address);
    const primaryLabel =
      cleanPart(item.name) ||
      parsedAddr?.mahalleOrKoy ||
      parsedAddr?.ilce ||
      parsedAddr?.il ||
      item.display_name?.split(',')[0]?.trim() ||
      q;

    const subParts = [parsedAddr?.ilce, parsedAddr?.il]
      .filter((p): p is string => Boolean(p))
      .filter(
        (p) => p.toLocaleLowerCase('tr-TR') !== primaryLabel.toLocaleLowerCase('tr-TR'),
      );

    let bbox: [number, number, number, number] | undefined;
    if (Array.isArray(item.boundingbox) && item.boundingbox.length === 4) {
      const [south, north, west, east] = item.boundingbox.map(Number);
      if ([south, north, west, east].every((n) => Number.isFinite(n))) {
        bbox = [west, south, east, north];
      }
    }

    results.push({
      id: String(item.place_id ?? `${lng}-${lat}-${i}`),
      label: primaryLabel,
      subLabel:
        subParts.length > 0
          ? subParts.join(' / ')
          : item.display_name
              ?.split(',')
              .slice(1, 3)
              .map((s) => s.trim())
              .filter(Boolean)
              .join(' / '),
      center: [lng, lat],
      bbox,
    });
  }

  return results;
}

export function clearGeocodeCache(): void {
  memoryCache.clear();
}
