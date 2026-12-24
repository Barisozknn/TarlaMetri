import { describe, it, expect, vi, beforeEach } from 'vitest';
import {
  clearGeocodeCache,
  formatTurkishPlaceFromNominatim,
  reverseGeocodeTR,
  searchTurkishPlaces,
} from './geocodingService';

describe('geocodingService — Ücretsiz İl / İlçe / Mahalle / Köy Çözümleme Testleri', () => {
  beforeEach(() => {
    clearGeocodeCache();
  });

  it('Nominatim adresini İl / İlçe / Mahalle veya Köy olarak tekrarsız biçimlendirir', () => {
    const urban = formatTurkishPlaceFromNominatim({
      province: 'Edirne',
      county: 'Merkez',
      neighbourhood: 'Şükrüpaşa Mahallesi',
    });
    expect(urban).toEqual({
      il: 'Edirne',
      ilce: 'Merkez',
      mahalleOrKoy: 'Şükrüpaşa Mahallesi',
      formattedLabel: 'Edirne / Merkez / Şükrüpaşa Mahallesi',
    });

    const village = formatTurkishPlaceFromNominatim({
      province: 'Edirne',
      town: 'Havsa',
      village: 'Osmanlı Köyü',
    });
    expect(village?.formattedLabel).toBe('Edirne / Havsa / Osmanlı Köyü');

    // İl ve ilçe aynı gelirse tekrar etmemeli
    const dedup = formatTurkishPlaceFromNominatim({
      province: 'Edirne',
      county: 'Edirne',
      suburb: 'Kocasinan',
    });
    expect(dedup?.formattedLabel).toBe('Edirne / Kocasinan');
  });

  it('Nominatim yanıtını önbellekler ve hata durumunda BigDataCloud yedeğine düşer', async () => {
    const nominatimFetch = vi.fn().mockResolvedValue({
      ok: true,
      json: async () => ({
        address: {
          province: 'Edirne',
          county: 'Merkez',
          suburb: 'Fatih Mahallesi',
        },
      }),
    }) as unknown as typeof fetch;

    const first = await reverseGeocodeTR(41.679, 26.5728, nominatimFetch);
    expect(first?.formattedLabel).toBe('Edirne / Merkez / Fatih Mahallesi');

    // İkinci çağrıda bellek önbelleğinden dönmeli (fetch tekrar çağrılmamalı)
    const second = await reverseGeocodeTR(41.679, 26.5728, nominatimFetch);
    expect(second?.formattedLabel).toBe('Edirne / Merkez / Fatih Mahallesi');
    expect(nominatimFetch).toHaveBeenCalledTimes(1);

    // Farklı koordinatta Nominatim çökerse BigDataCloud yedeği çalışmalı
    const fallbackFetch = vi
      .fn()
      .mockRejectedValueOnce(new Error('Nominatim timeout'))
      .mockResolvedValueOnce({
        ok: true,
        json: async () => ({
          principalSubdivision: 'Edirne',
          city: 'Uzunköprü',
          locality: 'Kurttepe',
        }),
      }) as unknown as typeof fetch;

    const fallbackRes = await reverseGeocodeTR(41.26, 26.68, fallbackFetch);
    expect(fallbackRes?.formattedLabel).toBe('Edirne / Uzunköprü / Kurttepe');
  });

  it('Türkiye köy/ilçe aramasında Nominatim sonuçlarını merkez ve bbox ile döndürür', async () => {
    const shortRes = await searchTurkishPlaces('a');
    expect(shortRes).toEqual([]);

    const mockFetch = vi.fn().mockResolvedValue({
      ok: true,
      json: async () => [
        {
          place_id: 98765,
          lat: '37.5735',
          lon: '32.7755',
          name: 'Çumra',
          display_name: 'Çumra, Konya, İç Anadolu Bölgesi, Türkiye',
          boundingbox: ['37.50', '37.65', '32.70', '32.85'],
          address: {
            province: 'Konya',
            town: 'Çumra',
          },
        },
      ],
    });

    const results = await searchTurkishPlaces(
      'Çumra',
      mockFetch as unknown as typeof fetch,
    );
    expect(mockFetch).toHaveBeenCalledTimes(1);
    expect(String(mockFetch.mock.calls[0][0])).toContain('countrycodes=tr');
    expect(results).toHaveLength(1);
    expect(results[0]).toEqual({
      id: '98765',
      label: 'Çumra',
      subLabel: 'Konya',
      center: [32.7755, 37.5735],
      bbox: [32.7, 37.5, 32.85, 37.65],
    });
  });

  it('Faz 3 (P2-3): yanıt vermeyen konum arama isteğini zaman aşımıyla iptal eder', async () => {
    const hangingFetch = vi.fn(
      (_url: RequestInfo | URL, init?: RequestInit) =>
        new Promise<Response>((_resolve, reject) => {
          init?.signal?.addEventListener('abort', () => {
            const abortErr = new Error('Aborted');
            abortErr.name = 'AbortError';
            reject(abortErr);
          });
        }),
    ) as unknown as typeof fetch;

    await expect(searchTurkishPlaces('Edirne', hangingFetch, 30)).rejects.toThrow(
      /zaman aşımına uğradı/i,
    );
  });
});
