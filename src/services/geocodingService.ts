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
): Promise<ResolvedPlaceTR | null> {
  const cacheKey = `${latitude.toFixed(4)},${longitude.toFixed(4)}`;
  const cached = memoryCache.get(cacheKey);
  if (cached) return cached;

  // 1. Birincil: OpenStreetMap Nominatim (Mahalle / Köy detayında en başarılı ücretsiz servis)
  try {
    const nominatimUrl = `https://nominatim.openstreetmap.org/reverse?format=jsonv2&lat=${latitude.toFixed(
      5,
    )}&lon=${longitude.toFixed(5)}&zoom=18&addressdetails=1&accept-language=tr`;
    const res = await fetchImpl(nominatimUrl, {
      headers: { Accept: 'application/json' },
    });
    if (res.ok) {
      const json = (await res.json()) as NominatimResponse;
      const parsed = formatTurkishPlaceFromNominatim(json.address);
      if (parsed) {
        memoryCache.set(cacheKey, parsed);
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
    const res = await fetchImpl(fallbackUrl);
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
        memoryCache.set(cacheKey, result);
        return result;
      }
    }
  } catch {
    // Çevrimdışıysa sessizce null dön
  }

  return null;
}

export function clearGeocodeCache(): void {
  memoryCache.clear();
}
