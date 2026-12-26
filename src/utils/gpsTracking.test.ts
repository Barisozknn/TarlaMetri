import { describe, it, expect } from 'vitest';
import {
  calculateBearingDegrees,
  filterGpsPosition,
  haversineDistanceMeters,
  shouldRecenterFollowCamera,
  smoothHeadingDegrees,
  unwrapVisualAngle,
} from './gpsTracking';

describe('gpsTracking — Mobil GPS Titreme Filtresi ve Yön Oku Hesabı', () => {
  const baseLat = 41.675;
  const baseLng = 26.555;

  it('sabit dururken ±2–3 m GPS titremelerini tamamen bastırır (nokta yerinden kıpırdamaz)', () => {
    const t0 = 1_700_000_000_000;
    const s0 = filterGpsPosition(null, {
      lng: baseLng,
      lat: baseLat,
      accuracy: 8,
      heading: null,
      speed: 0,
      timestamp: t0,
    });

    // ~2.2 metre kuzeye gürültü
    const s1 = filterGpsPosition(s0, {
      lng: baseLng,
      lat: baseLat + 0.00002,
      accuracy: 9,
      heading: null,
      speed: 0.1,
      timestamp: t0 + 1000,
    });
    // ~2.0 metre doğuya gürültü
    const s2 = filterGpsPosition(s1, {
      lng: baseLng + 0.000024,
      lat: baseLat,
      accuracy: 8,
      heading: null,
      speed: 0,
      timestamp: t0 + 2000,
    });

    expect(s1).toBe(s0);
    expect(s2).toBe(s0);
    expect(s2.isMoving).toBe(false);
    expect(s2.resolvedHeading).toBeNull();
  });

  it('iyi GPS kilidindeyken anlık zayıf sinyal sıçramasını (±120 m) reddeder', () => {
    const t0 = 1_700_000_000_000;
    const s0 = filterGpsPosition(null, {
      lng: baseLng,
      lat: baseLat,
      accuracy: 8,
      heading: null,
      speed: 0,
      timestamp: t0,
    });

    const spike = filterGpsPosition(s0, {
      lng: baseLng + 0.0005, // ~41 m kayık zayıf kule sinyali
      lat: baseLat,
      accuracy: 120,
      heading: null,
      speed: null,
      timestamp: t0 + 2000,
    });

    expect(spike).toBe(s0);
    expect(spike.lng).toBe(baseLng);
    expect(spike.accuracy).toBe(8);
  });

  it('hareket hâlinde GPS heading varsa mavi ok açısını açar, durunca gizler', () => {
    const t0 = 1_700_000_000_000;
    const s0 = filterGpsPosition(null, {
      lng: baseLng,
      lat: baseLat,
      accuracy: 6,
      heading: null,
      speed: 0,
      timestamp: t0,
    });

    // Doğuya ~10 m hareket, hız 3.2 m/s, heading 90°
    const s1 = filterGpsPosition(s0, {
      lng: baseLng + 0.00012,
      lat: baseLat,
      accuracy: 6,
      heading: 90,
      speed: 3.2,
      timestamp: t0 + 3000,
    });

    expect(s1.isMoving).toBe(true);
    expect(s1.resolvedHeading).toBe(90);

    // Kullanıcı durdu
    const s2 = filterGpsPosition(s1, {
      lng: s1.lng,
      lat: s1.lat,
      accuracy: 6,
      heading: null,
      speed: 0.1,
      timestamp: t0 + 6000,
    });
    expect(s2.isMoving).toBe(false);
    expect(s2.resolvedHeading).toBeNull();
  });

  it('coords.heading null döndüren telefonlarda ardışık iki noktadan yedek bearing açısını hesaplar', () => {
    const t0 = 1_700_000_000_000;
    const s0 = filterGpsPosition(null, {
      lng: baseLng,
      lat: baseLat,
      accuracy: 7,
      heading: null,
      speed: null,
      timestamp: t0,
    });

    // Doğuya ~12 m gerçek hareket, heading = null
    const s1 = filterGpsPosition(s0, {
      lng: baseLng + 0.000145,
      lat: baseLat,
      accuracy: 7,
      heading: null,
      speed: null,
      timestamp: t0 + 3000,
    });

    expect(s1.isMoving).toBe(true);
    expect(s1.resolvedHeading).not.toBeNull();
    expect(s1.resolvedHeading!).toBeGreaterThan(85);
    expect(s1.resolvedHeading!).toBeLessThan(95);
  });

  it('Kuzey sınırında (355° -> 5°) kısa açıdan döner ve kamera ölü bölgesi 8 m altında kaydırmaz', () => {
    const smoothed = smoothHeadingDegrees(355, 5, 0.5);
    expect(smoothed).toBeCloseTo(0, 1);

    const unwrapped = unwrapVisualAngle(355, 5);
    expect(unwrapped).toBe(365);

    const northBearing = calculateBearingDegrees([26.55, 41.67], [26.55, 41.671]);
    expect(northBearing).toBeCloseTo(0, 0);

    const d = haversineDistanceMeters([26.555, 41.675], [26.555, 41.67502]);
    expect(d).toBeLessThan(4);

    expect(shouldRecenterFollowCamera([26.555, 41.675], [26.555, 41.67503], 8)).toBe(false);
    expect(shouldRecenterFollowCamera([26.555, 41.675], [26.555, 41.67512], 8)).toBe(true);
  });
});
