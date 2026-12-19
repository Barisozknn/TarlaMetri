import { describe, it, expect } from 'vitest';
import type { Field } from '../types';
import type { MultiPolygonGeometry, PolygonGeometry } from '../types/geojson';
import {
  calculateAreaDekar,
  calculateAreaM2,
  calculateBbox,
  calculateCenter,
  calculateDistanceMeters,
  calculatePolygonEdges,
  createAccuracyCirclePolygon,
  findFieldContainingPoint,
  findMergeCandidateField,
  formatCoordinatesTR,
  formatDistanceLabelTR,
  mergeAdjacentPolygons,
  splitPolygonByLine,
} from './geoCalculations';

// Konya ovası civarında yaklaşık ~100m x ~100m (yaklaşık 10 dekar) örnek parsel
const samplePolygon: PolygonGeometry = {
  type: 'Polygon',
  coordinates: [
    [
      [32.5, 37.87],
      [32.50114, 37.87],
      [32.50114, 37.8709],
      [32.5, 37.8709],
      [32.5, 37.87],
    ],
  ],
};

const sampleMultiPolygon: MultiPolygonGeometry = {
  type: 'MultiPolygon',
  coordinates: [
    [
      [
        [33.1, 39.1],
        [33.102, 39.1],
        [33.102, 39.102],
        [33.1, 39.102],
        [33.1, 39.1],
      ],
    ],
    [
      [
        [33.105, 39.105],
        [33.107, 39.105],
        [33.107, 39.107],
        [33.105, 39.107],
        [33.105, 39.105],
      ],
    ],
  ],
};

const sampleFields: Field[] = [
  {
    id: 'field-1',
    customName: 'Dere Boyu Tarla',
    ownershipType: 'own',
    color: '#f59e0b',
    calculatedAreaDekar: calculateAreaDekar(samplePolygon),
    geometry: samplePolygon,
    center: calculateCenter(samplePolygon),
    createdAt: '2026-01-01T00:00:00Z',
    updatedAt: '2026-01-01T00:00:00Z',
  },
  {
    id: 'field-2',
    customName: 'İki Parçalı Kuyu Tarlası',
    ownershipType: 'rented',
    color: '#10b981',
    calculatedAreaDekar: calculateAreaDekar(sampleMultiPolygon),
    geometry: sampleMultiPolygon,
    center: calculateCenter(sampleMultiPolygon),
    createdAt: '2026-01-01T00:00:00Z',
    updatedAt: '2026-01-01T00:00:00Z',
  },
];

describe('geoCalculations — Alan, Merkez ve "Hangi Tarlamdayım?" Testleri', () => {
  it('poligon alanını m² ve Dekar (Dönüm) cinsinden doğru hesaplar', () => {
    const m2 = calculateAreaM2(samplePolygon);
    const dekar = calculateAreaDekar(samplePolygon);

    expect(m2).toBeGreaterThan(9500);
    expect(m2).toBeLessThan(10600);
    expect(dekar).toBeCloseTo(m2 / 1000, 1);
  });

  it('merkez nokta ve bbox değerlerini doğru döndürür', () => {
    const center = calculateCenter(samplePolygon);
    expect(center[0]).toBeCloseTo(32.50057, 4);
    expect(center[1]).toBeCloseTo(37.87045, 4);

    const bounds = calculateBbox(samplePolygon);
    expect(bounds).toEqual([32.5, 37.87, 32.50114, 37.8709]);
  });

  it('GPS konumu tarla içindeyse ilgili tarlayı tespit eder', () => {
    const found = findFieldContainingPoint([32.5005, 37.8704], sampleFields);
    expect(found?.id).toBe('field-1');
    expect(found?.customName).toBe('Dere Boyu Tarla');
  });

  it('GPS konumu tarla sınır çizgisindeyse tarla içi kabul eder', () => {
    const found = findFieldContainingPoint([32.5, 37.87045], sampleFields);
    expect(found?.id).toBe('field-1');
  });

  it('GPS konumu tüm tarlaların dışındaysa null döndürür', () => {
    const found = findFieldContainingPoint([32.49, 37.86], sampleFields);
    expect(found).toBeNull();
  });

  it('MultiPolygon tarlanın ikinci parçasındaki GPS konumunu da tespit eder', () => {
    const found = findFieldContainingPoint([33.106, 39.106], sampleFields);
    expect(found?.id).toBe('field-2');
  });

  it('GPS hassasiyet halkası (accuracy circle) için kapalı ve doğru yarıçaplı poligon üretir', () => {
    const circle = createAccuracyCirclePolygon([32.5, 37.87], 25, 48);
    expect(circle.type).toBe('Polygon');
    const ring = circle.coordinates[0];
    expect(ring).toHaveLength(49);
    expect(ring[0]).toEqual(ring[ring.length - 1]);

    // 25m yarıçaplı dairenin alanı ~ π * 25^2 ≈ 1963 m²
    const circleArea = calculateAreaM2(circle);
    expect(circleArea).toBeGreaterThan(1850);
    expect(circleArea).toBeLessThan(2080);
  });

  it('koordinatları Türkçe K/D formatında biçimlendirir', () => {
    expect(formatCoordinatesTR(35.2433, 38.9637)).toBe('38.96370° K, 35.24330° D');
  });

  it('poligonu ortadan kesen çizgiyle iki alt parsele böler ve toplam alanı korur', () => {
    const originalArea = calculateAreaDekar(samplePolygon);
    const split = splitPolygonByLine(
      samplePolygon,
      [32.50057, 37.869],
      [32.50057, 37.872],
    );

    expect(split).not.toBeNull();
    const [partA, partB] = split!;
    const areaA = calculateAreaDekar(partA);
    const areaB = calculateAreaDekar(partB);

    expect(areaA).toBeGreaterThan(4);
    expect(areaB).toBeGreaterThan(4);
    expect(areaA + areaB).toBeCloseTo(originalArea, 1);
  });

  it('poligon dışından geçen kesme çizgisinde bölme yapmaz (null döndürür)', () => {
    const split = splitPolygonByLine(samplePolygon, [32.4, 37.86], [32.4, 37.88]);
    expect(split).toBeNull();
  });

  it('iki nokta arasındaki mesafeyi metre olarak hesaplar ve Türkçe biçimlendirir', () => {
    const dist = calculateDistanceMeters([32.5, 37.87], [32.50114, 37.87]);
    expect(dist).toBeGreaterThan(95);
    expect(dist).toBeLessThan(105);

    expect(formatDistanceLabelTR(142.4)).toBe('142 m');
    expect(formatDistanceLabelTR(1250)).toBe('1,25 km');
  });

  it('elle çizilen poligon kenar uzunluklarını, orta noktalarını ve toplam çevreyi hesaplar', () => {
    const triangle: [number, number][] = [
      [32.5, 37.87],
      [32.50114, 37.87],
      [32.50114, 37.8709],
    ];

    const open = calculatePolygonEdges(triangle, false);
    expect(open.edges).toHaveLength(2);
    expect(open.totalPerimeterMeters).toBeGreaterThan(190);
    expect(open.totalPerimeterMeters).toBeLessThan(210);

    const closed = calculatePolygonEdges(triangle, true);
    expect(closed.edges).toHaveLength(3);
    expect(closed.edges[0].midpoint[0]).toBeCloseTo(32.50057, 5);
    expect(closed.edges[0].midpoint[1]).toBeCloseTo(37.87, 5);
    expect(closed.edges[0].label).toMatch(/^\d+ m$/);
    expect(closed.totalPerimeterMeters).toBeGreaterThan(330);
    expect(closed.totalPerimeterMeters).toBeLessThan(355);
  });

  it('2 ye bölünmüş poligonu ortak kenardan tekrar tek poligona birleştirir ve eski/yeni kardeş eşleşmesini bulur', () => {
    const originalArea = calculateAreaDekar(samplePolygon);
    const split = splitPolygonByLine(
      samplePolygon,
      [32.50057, 37.869],
      [32.50057, 37.872],
    );
    expect(split).not.toBeNull();
    const [partA, partB] = split!;

    const merged = mergeAdjacentPolygons(partA, partB);
    expect(merged).not.toBeNull();
    expect(calculateAreaDekar(merged!)).toBeCloseTo(originalArea, 1);

    // Eski sürüm (splitMeta olmadan) (A) / (B) eşleşmesi
    const legacyA = { id: 'a1', customName: 'Tosba Çayırı (189/1) (A)', geometry: partA };
    const legacyB = { id: 'b1', customName: 'Tosba Çayırı (189/1) (B)', geometry: partB };
    expect(findMergeCandidateField(legacyA, [legacyA, legacyB])?.id).toBe('b1');
    expect(findMergeCandidateField(legacyB, [legacyA, legacyB])?.id).toBe('a1');
  });
});
