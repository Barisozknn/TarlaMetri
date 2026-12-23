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

const POINT_MATCH_EPS = 1e-6;

function pointsClose(a: [number, number], b: [number, number]): boolean {
  return (
    Math.abs(a[0] - b[0]) <= POINT_MATCH_EPS &&
    Math.abs(a[1] - b[1]) <= POINT_MATCH_EPS
  );
}

function getOpenRing2D(geometry: Geometry): [number, number][] | null {
  const rawRing =
    geometry.type === 'Polygon'
      ? geometry.coordinates[0]
      : geometry.coordinates[0]?.[0];
  if (!rawRing || rawRing.length < 4) return null;

  const pts: [number, number][] = rawRing.map((p) => [p[0], p[1]]);
  // Kapanış noktasını çıkar
  if (pts.length > 1 && pointsClose(pts[0], pts[pts.length - 1])) {
    pts.pop();
  }
  // Ardışık tekrar eden noktaları temizle
  const deduped: [number, number][] = [];
  for (const pt of pts) {
    if (deduped.length === 0 || !pointsClose(deduped[deduped.length - 1], pt)) {
      deduped.push(pt);
    }
  }
  if (deduped.length > 1 && pointsClose(deduped[0], deduped[deduped.length - 1])) {
    deduped.pop();
  }
  return deduped.length >= 3 ? deduped : null;
}

function signedArea2D(ring: [number, number][]): number {
  let sum = 0;
  for (let i = 0; i < ring.length; i += 1) {
    const [x1, y1] = ring[i];
    const [x2, y2] = ring[(i + 1) % ring.length];
    sum += x1 * y2 - x2 * y1;
  }
  return sum / 2;
}

function removeCollinearPoints(ring: [number, number][]): [number, number][] {
  if (ring.length <= 3) return ring;
  const cleaned: [number, number][] = [];
  const n = ring.length;
  for (let i = 0; i < n; i += 1) {
    const prev = ring[(i - 1 + n) % n];
    const curr = ring[i];
    const next = ring[(i + 1) % n];
    const dx1 = curr[0] - prev[0];
    const dy1 = curr[1] - prev[1];
    const dx2 = next[0] - curr[0];
    const dy2 = next[1] - curr[1];
    const cross = Math.abs(dx1 * dy2 - dy1 * dx2);
    const len1 = Math.hypot(dx1, dy1);
    const len2 = Math.hypot(dx2, dy2);
    if (len1 < 1e-10 || len2 < 1e-10) continue;
    // Sinüs açısı çok küçükse ve aynı yöndeyse gereksiz bölme noktasını sadeleştir
    const dot = dx1 * dx2 + dy1 * dy2;
    if (cross / (len1 * len2) < 1e-5 && dot > 0) {
      continue;
    }
    cleaned.push(curr);
  }
  return cleaned.length >= 3 ? cleaned : ring;
}

/**
 * Ortak bir kesme kenarını paylaşan iki bitişik poligonu (ör. 2'ye bölünmüş A ve B parseli)
 * ortak iç kenarı kaldırarak tek bir poligonda birleştirir.
 */
export function mergeAdjacentPolygons(
  geomA: Geometry,
  geomB: Geometry,
): PolygonGeometry | null {
  const openA = getOpenRing2D(geomA);
  const openB = getOpenRing2D(geomB);
  if (!openA || !openB) return null;

  // Her iki halkayı da aynı yöne (saat yönünün tersi - CCW) normalize et;
  // böylece ortak kesme kenarı iki halkada birbirine zıt yönde geçer.
  const ringA = signedArea2D(openA) < 0 ? [...openA].reverse() : [...openA];
  const ringB = signedArea2D(openB) < 0 ? [...openB].reverse() : [...openB];

  // Ortak kenarı bul: ringA[i] -> ringA[i+1] == ringB[j+1] -> ringB[j]
  let matchI = -1;
  let matchJ = -1;
  for (let i = 0; i < ringA.length; i += 1) {
    const a1 = ringA[i];
    const a2 = ringA[(i + 1) % ringA.length];
    for (let j = 0; j < ringB.length; j += 1) {
      const b1 = ringB[j];
      const b2 = ringB[(j + 1) % ringB.length];
      if (pointsClose(a1, b2) && pointsClose(a2, b1)) {
        matchI = i;
        matchJ = j;
        break;
      }
    }
    if (matchI !== -1) break;
  }

  if (matchI === -1 || matchJ === -1) return null;

  // Birleştirilmiş dış sınırı ör:
  // ringA[(matchI + 1) .. matchI] (ortak kenar a1->a2 hariç) +
  // ringB[(matchJ + 1) .. matchJ] (ortak kenar b1->b2 hariç)
  const stitched: [number, number][] = [];
  for (let k = 1; k < ringA.length; k += 1) {
    stitched.push(ringA[(matchI + k) % ringA.length]);
  }
  for (let k = 1; k < ringB.length; k += 1) {
    stitched.push(ringB[(matchJ + k) % ringB.length]);
  }

  const simplified = removeCollinearPoints(stitched);
  if (simplified.length < 3) return null;

  const closedRing: [number, number][] = [...simplified, simplified[0]];
  const merged: PolygonGeometry = {
    type: 'Polygon',
    coordinates: [closedRing],
  };

  // Alan bütünlüğü kontrolü: birleşen alan ≈ alanA + alanB olmalı
  const areaA = calculateAreaDekar(geomA);
  const areaB = calculateAreaDekar(geomB);
  const mergedArea = calculateAreaDekar(merged);
  const expected = areaA + areaB;
  if (expected <= 0 || Math.abs(mergedArea - expected) / expected > 0.08) {
    return null;
  }

  return merged;
}

/**
 * Bölünmüş bir tarla adına eklenen " (A)" / " (B)" son ekini temizler.
 */
export function stripSplitSuffix(name: string): string {
  return name.replace(/\s*\((A|B)\)\s*$/i, '').trim();
}

/**
 * Bir tarlanın tekrar birleştirilebileceği kardeş (bölünmüş) parçasını bulur.
 * 1. Öncelik: Aynı `splitMeta.splitGroupId` kimliğine sahip kardeş parça.
 * 2. Öncelik (Geriye dönük uyumluluk): Eski sürümlerde bölünmüş "(A)" / "(B)" isimli bitişik parça.
 */
export function findMergeCandidateField<
  T extends {
    id: string;
    customName: string;
    geometry: Geometry;
    splitMeta?: { splitGroupId: string; originalName: string; originalGeometryJson: string };
  },
>(field: T, allFields: T[]): T | null {
  if (field.splitMeta?.splitGroupId) {
    const groupMatch = allFields.find(
      (other) =>
        other.id !== field.id &&
        other.splitMeta?.splitGroupId === field.splitMeta?.splitGroupId,
    );
    if (groupMatch) return groupMatch;
  }

  const suffixMatch = field.customName.match(/^(.*?)\s*\((A|B)\)\s*$/i);
  if (!suffixMatch) return null;

  const baseName = suffixMatch[1].trim().toLocaleLowerCase('tr-TR');
  const counterpartSuffix = suffixMatch[2].toUpperCase() === 'A' ? 'B' : 'A';

  for (const other of allFields) {
    if (other.id === field.id) continue;
    const otherMatch = other.customName.match(/^(.*?)\s*\((A|B)\)\s*$/i);
    if (!otherMatch) continue;
    if (
      otherMatch[1].trim().toLocaleLowerCase('tr-TR') === baseName &&
      otherMatch[2].toUpperCase() === counterpartSuffix
    ) {
      if (mergeAdjacentPolygons(field.geometry, other.geometry)) {
        return other;
      }
    }
  }

  return null;
}

/**
 * Tüm tarlalar için kardeş (birleştirilebilir) parça eşleşmelerini tek geçişli O(F)
 * harita olarak hesaplar (FieldList içinde O(F²) taramayı ortadan kaldırır).
 */
export function buildMergeCandidateMap<
  T extends {
    id: string;
    customName: string;
    geometry: Geometry;
    splitMeta?: { splitGroupId: string; originalName: string; originalGeometryJson: string };
  },
>(allFields: T[]): Map<string, T> {
  const result = new Map<string, T>();
  if (allFields.length < 2) return result;

  // 1) splitGroupId üzerinden O(F) eşleştirme
  const byGroup = new Map<string, T[]>();
  for (const f of allFields) {
    const gid = f.splitMeta?.splitGroupId;
    if (!gid) continue;
    const list = byGroup.get(gid) ?? [];
    list.push(f);
    byGroup.set(gid, list);
  }
  for (const list of byGroup.values()) {
    if (list.length < 2) continue;
    for (let i = 0; i < list.length; i += 1) {
      const sibling = list.find((other) => other.id !== list[i].id);
      if (sibling) result.set(list[i].id, sibling);
    }
  }

  // 2) Eski sürümlerden kalan "(A)" / "(B)" isimli kardeşler için temel ada göre O(F) gruplama
  const legacyByBase = new Map<string, { a: T[]; b: T[] }>();
  for (const f of allFields) {
    if (result.has(f.id)) continue;
    const m = f.customName.match(/^(.*?)\s*\((A|B)\)\s*$/i);
    if (!m) continue;
    const baseName = m[1].trim().toLocaleLowerCase('tr-TR');
    const bucket = legacyByBase.get(baseName) ?? { a: [], b: [] };
    if (m[2].toUpperCase() === 'A') {
      bucket.a.push(f);
    } else {
      bucket.b.push(f);
    }
    legacyByBase.set(baseName, bucket);
  }

  for (const bucket of legacyByBase.values()) {
    if (bucket.a.length === 0 || bucket.b.length === 0) continue;
    for (const fa of bucket.a) {
      for (const fb of bucket.b) {
        if (fa.id === fb.id) continue;
        if (mergeAdjacentPolygons(fa.geometry, fb.geometry)) {
          if (!result.has(fa.id)) result.set(fa.id, fb);
          if (!result.has(fb.id)) result.set(fb.id, fa);
          break;
        }
      }
    }
  }

  return result;
}
