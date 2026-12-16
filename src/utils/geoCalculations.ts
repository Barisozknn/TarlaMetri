import area from '@turf/area';
import bbox from '@turf/bbox';
import booleanPointInPolygon from '@turf/boolean-point-in-polygon';
import centroid from '@turf/centroid';
import type { Field } from '../types';
import type { Geometry, PolygonGeometry } from '../types/geojson';

/**
 * Geometri alanını metrekare (m²) cinsinden hesaplar.
 */
export function calculateAreaM2(geometry: Geometry): number {
  const m2 = area(geometry);
  return Math.round(m2 * 100) / 100;
}

/**
 * Geometri alanını Türkiye standardı Dekar (Dönüm) cinsinden hesaplar.
 * 1 Dekar (Dönüm) = 1.000 m²
 */
export function calculateAreaDekar(geometry: Geometry): number {
  const m2 = area(geometry);
  return Math.round((m2 / 1000) * 100) / 100;
}

/**
 * Poligonun görsel ağırlık merkezini [boylam, enlem] olarak döndürür.
 */
export function calculateCenter(geometry: Geometry): [number, number] {
  const centerFeature = centroid(geometry);
  const [lng, lat] = centerFeature.geometry.coordinates;
  return [lng, lat];
}

/**
 * Poligonun sınırlayıcı kutusunu [minLng, minLat, maxLng, maxLat] olarak döndürür.
 */
export function calculateBbox(geometry: Geometry): [number, number, number, number] {
  const [minLng, minLat, maxLng, maxLat] = bbox(geometry);
  return [minLng, minLat, maxLng, maxLat];
}

/**
 * Verilen GPS konumunun ([boylam, enlem]) kayıtlı hangi tarlanın içinde olduğunu tespit eder.
 * Sınır çizgisi üzerindeki noktalar da tarla içi kabul edilir (ignoreBoundary: false).
 */
export function findFieldContainingPoint(
  lngLat: [number, number],
  fields: Field[],
): Field | null {
  const pointFeature = {
    type: 'Feature' as const,
    properties: {},
    geometry: {
      type: 'Point' as const,
      coordinates: lngLat,
    },
  };

  for (const field of fields) {
    try {
      const isInside = booleanPointInPolygon(pointFeature, field.geometry, {
        ignoreBoundary: false,
      });
      if (isInside) {
        return field;
      }
    } catch {
      // Geçersiz geometri varsa diğer tarlaları kontrol etmeye devam et
    }
  }

  return null;
}

/**
 * GPS hata payı (metre cinsinden yarıçap) için haritada çizilebilir GeoJSON çember poligonu üretir.
 */
export function createAccuracyCirclePolygon(
  lngLat: [number, number],
  radiusMeters: number,
  steps = 48,
): PolygonGeometry {
  const [lng, lat] = lngLat;
  const clampedRadius = Math.max(radiusMeters, 2);
  const earthRadiusMeters = 6378137;
  const latRad = (lat * Math.PI) / 180;

  const coordinates: [number, number][] = [];
  for (let i = 0; i <= steps; i++) {
    const angle = (i / steps) * 2 * Math.PI;
    const dLat = (clampedRadius * Math.cos(angle)) / earthRadiusMeters;
    const dLng =
      (clampedRadius * Math.sin(angle)) / (earthRadiusMeters * Math.cos(latRad));

    coordinates.push([
      lng + (dLng * 180) / Math.PI,
      lat + (dLat * 180) / Math.PI,
    ]);
  }

  return {
    type: 'Polygon',
    coordinates: [coordinates],
  };
}

export interface PolygonEdgeMeasurement {
  index: number;
  midpoint: [number, number];
  lengthMeters: number;
  label: string;
}

/**
 * İki WGS84 koordinatı ([boylam, enlem]) arasındaki mesafeyi Haversine formülü ile
 * metre cinsinden hesaplar.
 */
export function calculateDistanceMeters(
  p1: [number, number],
  p2: [number, number],
): number {
  const [lng1, lat1] = p1;
  const [lng2, lat2] = p2;
  const R = 6371000;
  const toRad = (deg: number) => (deg * Math.PI) / 180;

  const dLat = toRad(lat2 - lat1);
  const dLng = toRad(lng2 - lng1);
  const a =
    Math.sin(dLat / 2) * Math.sin(dLat / 2) +
    Math.cos(toRad(lat1)) *
      Math.cos(toRad(lat2)) *
      Math.sin(dLng / 2) *
      Math.sin(dLng / 2);
  const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
  return Math.round(R * c * 10) / 10;
}

export function formatDistanceLabelTR(meters: number): string {
  if (meters >= 1000) {
    return `${(Math.round((meters / 1000) * 100) / 100).toLocaleString('tr-TR')} km`;
  }
  return `${Math.round(meters).toLocaleString('tr-TR')} m`;
}

/**
 * Çizilen köşe noktaları arasındaki kenar uzunluklarını (metre), orta noktalarını
 * ve toplam çevre uzunluğunu hesaplar.
 */
export function calculatePolygonEdges(
  points: [number, number][],
  closed = true,
): { edges: PolygonEdgeMeasurement[]; totalPerimeterMeters: number } {
  if (points.length < 2) {
    return { edges: [], totalPerimeterMeters: 0 };
  }

  const edges: PolygonEdgeMeasurement[] = [];
  let total = 0;

  const pushEdge = (a: [number, number], b: [number, number], index: number) => {
    const lengthMeters = calculateDistanceMeters(a, b);
    total += lengthMeters;
    edges.push({
      index,
      midpoint: [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2],
      lengthMeters,
      label: formatDistanceLabelTR(lengthMeters),
    });
  };

  for (let i = 0; i < points.length - 1; i++) {
    pushEdge(points[i], points[i + 1], i);
  }

  if (closed && points.length >= 3) {
    pushEdge(points[points.length - 1], points[0], points.length - 1);
  }

  return {
    edges,
    totalPerimeterMeters: Math.round(total * 10) / 10,
  };
}

/**
 * Koordinatı okunaklı Türkiye formatına dönüştürür (Örn: 38.96370° K, 35.24330° D).
 */
export function formatCoordinatesTR(lng: number, lat: number): string {
  const latDir = lat >= 0 ? 'K' : 'G';
  const lngDir = lng >= 0 ? 'D' : 'B';
  return `${Math.abs(lat).toFixed(5)}° ${latDir}, ${Math.abs(lng).toFixed(5)}° ${lngDir}`;
}

function clipRingByHalfPlane(
  ring: [number, number][],
  lineStart: [number, number],
  lineEnd: [number, number],
  keepPositiveSide: boolean,
): [number, number][] {
  const [ax, ay] = lineStart;
  const [bx, by] = lineEnd;
  const dx = bx - ax;
  const dy = by - ay;

  const side = (p: [number, number]) => {
    const cross = dx * (p[1] - ay) - dy * (p[0] - ax);
    return keepPositiveSide ? cross : -cross;
  };

  const intersect = (p1: [number, number], p2: [number, number]): [number, number] => {
    const s1 = side(p1);
    const s2 = side(p2);
    const denom = s1 - s2;
    if (Math.abs(denom) < 1e-15) return p1;
    const t = s1 / denom;
    return [p1[0] + t * (p2[0] - p1[0]), p1[1] + t * (p2[1] - p1[1])];
  };

  // Kapanış tekrar noktasını çıkar
  const openRing =
    ring.length > 1 &&
    ring[0][0] === ring[ring.length - 1][0] &&
    ring[0][1] === ring[ring.length - 1][1]
      ? ring.slice(0, -1)
      : ring;

  const output: [number, number][] = [];
  for (let i = 0; i < openRing.length; i++) {
    const curr = openRing[i];
    const prev = openRing[(i + openRing.length - 1) % openRing.length];
    const currIn = side(curr) >= 0;
    const prevIn = side(prev) >= 0;

    if (currIn) {
      if (!prevIn) {
        output.push(intersect(prev, curr));
      }
      output.push(curr);
    } else if (prevIn) {
      output.push(intersect(prev, curr));
    }
  }

  if (output.length < 3) return [];
  return [...output, output[0]];
}

/**
 * Bir poligonu kullanıcının haritada seçtiği 2 noktadan geçen kesme doğrusuyla
 * 2 ayrı alt poligona (A ve B parseli) böler.
 */
export function splitPolygonByLine(
  geometry: Geometry,
  lineStart: [number, number],
  lineEnd: [number, number],
): [PolygonGeometry, PolygonGeometry] | null {
  if (lineStart[0] === lineEnd[0] && lineStart[1] === lineEnd[1]) {
    return null;
  }

  const rawRing =
    geometry.type === 'Polygon'
      ? geometry.coordinates[0]
      : geometry.coordinates[0]?.[0];

  if (!rawRing || rawRing.length < 4) return null;

  const ring2D: [number, number][] = rawRing.map((p) => [p[0], p[1]]);
  const leftRing = clipRingByHalfPlane(ring2D, lineStart, lineEnd, true);
  const rightRing = clipRingByHalfPlane(ring2D, lineStart, lineEnd, false);

  if (leftRing.length < 4 || rightRing.length < 4) {
    return null;
  }

  const polyA: PolygonGeometry = { type: 'Polygon', coordinates: [leftRing] };
  const polyB: PolygonGeometry = { type: 'Polygon', coordinates: [rightRing] };

  if (calculateAreaDekar(polyA) <= 0.01 || calculateAreaDekar(polyB) <= 0.01) {
    return null;
  }

  return [polyA, polyB];
}
