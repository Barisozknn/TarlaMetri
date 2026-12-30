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
  shrinkPolygonInward,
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

  it('Faz 2 (P1-5): iç boşluklu (delikli) poligon, çok parçalı MultiPolygon ve U-şekli çift kol kesimini reddeder', () => {
    // 1) İçinde boşluk (hole) bulunan poligon
    const holedPolygon: PolygonGeometry = {
      type: 'Polygon',
      coordinates: [
        [
          [32.5, 37.87],
          [32.502, 37.87],
          [32.502, 37.872],
          [32.5, 37.872],
          [32.5, 37.87],
        ],
        [
          [32.5005, 37.8705],
          [32.5015, 37.8705],
          [32.5015, 37.8715],
          [32.5005, 37.8715],
          [32.5005, 37.8705],
        ],
      ],
    };
    expect(splitPolygonByLine(holedPolygon, [32.501, 37.869], [32.501, 37.873])).toBeNull();

    // 2) İki ayrı parçadan oluşan MultiPolygon
    const multiPart: MultiPolygonGeometry = {
      type: 'MultiPolygon',
      coordinates: [
        [
          [
            [32.5, 37.87],
            [32.501, 37.87],
            [32.501, 37.871],
            [32.5, 37.871],
            [32.5, 37.87],
          ],
        ],
        [
          [
            [32.505, 37.87],
            [32.506, 37.87],
            [32.506, 37.871],
            [32.505, 37.871],
            [32.505, 37.87],
          ],
        ],
      ],
    };
    expect(splitPolygonByLine(multiPart, [32.5005, 37.869], [32.5005, 37.872])).toBeNull();

    // 3) Girintili U-şekli poligonu iki kolu birden yatay kesen doğru (sıfır genişlikli köprü artefaktı)
    const uShape: PolygonGeometry = {
      type: 'Polygon',
      coordinates: [
        [
          [32.5, 37.87],
          [32.504, 37.87],
          [32.504, 37.874],
          [32.503, 37.874],
          [32.503, 37.871],
          [32.501, 37.871],
          [32.501, 37.874],
          [32.5, 37.874],
          [32.5, 37.87],
        ],
      ],
    };
    expect(splitPolygonByLine(uShape, [32.499, 37.8725], [32.505, 37.8725])).toBeNull();

    // 4) Geçerli L-şekli tek kesim ve tek parçalı TKGM MultiPolygon hâlâ sorunsuz bölünebilmeli
    const lShape: PolygonGeometry = {
      type: 'Polygon',
      coordinates: [
        [
          [32.5, 37.87],
          [32.504, 37.87],
          [32.504, 37.871],
          [32.501, 37.871],
          [32.501, 37.874],
          [32.5, 37.874],
          [32.5, 37.87],
        ],
      ],
    };
    const lSplit = splitPolygonByLine(lShape, [32.499, 37.8725], [32.505, 37.8725]);
    expect(lSplit).not.toBeNull();
    expect(
      calculateAreaDekar(lSplit![0]) + calculateAreaDekar(lSplit![1]),
    ).toBeCloseTo(calculateAreaDekar(lShape), 1);

    const singlePartMulti: MultiPolygonGeometry = {
      type: 'MultiPolygon',
      coordinates: [samplePolygon.coordinates],
    };
    expect(
      splitPolygonByLine(singlePartMulti, [32.50057, 37.869], [32.50057, 37.872]),
    ).not.toBeNull();
  });

  it('shrinkPolygonInward: >= 3 dekar parseli ~8m içe çeker, çok küçük veya aşırı dar parselde orijinali korur', () => {
    // ~10 dekarlık normal parsel 8m içe çekilmeli (~7 dekar kalmalı)
    const origArea = calculateAreaDekar(samplePolygon);
    const shrunk = shrinkPolygonInward(samplePolygon, 8);
    expect(shrunk.applied).toBe(true);
    expect(shrunk.insetMeters).toBe(8);
    const shrunkArea = calculateAreaDekar(shrunk.geometry);
    expect(shrunkArea).toBeGreaterThan(origArea * 0.55);
    expect(shrunkArea).toBeLessThan(origArea * 0.85);

    // ~1 dekarlık çok küçük parsel (< 3 da) daraltılmamalı
    const tinyParcel: PolygonGeometry = {
      type: 'Polygon',
      coordinates: [
        [
          [32.5, 37.87],
          [32.50035, 37.87],
          [32.50035, 37.8703],
          [32.5, 37.8703],
          [32.5, 37.87],
        ],
      ],
    };
    const tinyResult = shrinkPolygonInward(tinyParcel, 8);
    expect(tinyResult.applied).toBe(false);
    expect(tinyResult.geometry).toBe(tinyParcel);

    // Aşırı ince (~8m x ~500m ≈ 4 da) şerit parselde iç tampon güvenli geri dönüş yapmalı
    const ultraThinStrip: PolygonGeometry = {
      type: 'Polygon',
      coordinates: [
        [
          [32.5, 37.87],
          [32.50009, 37.87],
          [32.50009, 37.8745],
          [32.5, 37.8745],
          [32.5, 37.87],
        ],
      ],
    };
    const thinResult = shrinkPolygonInward(ultraThinStrip, 8);
    expect(thinResult.applied).toBe(false);
    expect(thinResult.geometry).toBe(ultraThinStrip);
  });
});
