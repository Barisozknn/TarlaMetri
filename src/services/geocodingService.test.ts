import { describe, it, expect, vi, beforeEach } from 'vitest';
import {
  clearGeocodeCache,
  formatTurkishPlaceFromNominatim,
  reverseGeocodeTR,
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
});
