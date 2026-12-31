/**
 * Sıfır bağımlılıklı, deliksiz (hole-free) dış maske üçgenleyici.
 *
 * MapLibre GL'in `geojson-vt` karo kesicisi, iç delikli (`[outerRing, ...holes]`)
 * poligonları yüksek zoom (z16-z18) karo sınırlarından keserken parsel köşelerinde
 * eksen hizalı koyu dikdörtgen artefaktlar oluşturabilir.
 *
 * Bu modül dış çerçeve ile tarla deliklerini Eberly görünür-köşe köprüsü + kulak kesme
 * (ear clipping) yöntemiyle tamamen deliksiz dışbükey üçgenlere böler; böylece `geojson-vt`
 * yalnızca basit dışbükey üçgenleri keser ve karo sınırı artefaktı kesinlikle oluşmaz.
 */

export type Point2D = [number, number];

const EPS = 1e-12;

function signedAreaRing(openRing: Point2D[]): number {
  let sum = 0;
  const n = openRing.length;
  for (let i = 0; i < n; i += 1) {
    const a = openRing[i];
    const b = openRing[(i + 1) % n];
    sum += a[0] * b[1] - b[0] * a[1];
  }
  return sum / 2;
}

function orient(a: Point2D, b: Point2D, c: Point2D): number {
  return (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0]);
}

function samePoint(a: Point2D, b: Point2D): boolean {
  return Math.abs(a[0] - b[0]) <= 1e-10 && Math.abs(a[1] - b[1]) <= 1e-10;
}

function pointInTriangle(
  p: Point2D,
  a: Point2D,
  b: Point2D,
  c: Point2D,
): boolean {
  // Üçgen köşelerinin kendisi iç nokta sayılmaz (köprü tekrar köşeleri dahil)
  if (samePoint(p, a) || samePoint(p, b) || samePoint(p, c)) return false;
  const o1 = orient(a, b, p);
  const o2 = orient(b, c, p);
  const o3 = orient(c, a, p);
  return o1 >= -EPS && o2 >= -EPS && o3 >= -EPS;
}

function pointStrictlyInTriangle(
  p: Point2D,
  a: Point2D,
  b: Point2D,
  c: Point2D,
): boolean {
  if (samePoint(p, a) || samePoint(p, b) || samePoint(p, c)) return false;
  const o1 = orient(a, b, p);
  const o2 = orient(b, c, p);
  const o3 = orient(c, a, p);
  return (
    (o1 >= -EPS && o2 >= -EPS && o3 >= -EPS) ||
    (o1 <= EPS && o2 <= EPS && o3 <= EPS)
  );
}

function normalizeOpenRing(
  ring: Point2D[],
  wantCCW: boolean,
): Point2D[] | null {
  const deduped: Point2D[] = [];
  for (const pt of ring) {
    if (deduped.length === 0 || !samePoint(deduped[deduped.length - 1], pt)) {
      deduped.push([pt[0], pt[1]]);
    }
  }
  if (deduped.length > 1 && samePoint(deduped[0], deduped[deduped.length - 1])) {
    deduped.pop();
  }
  if (deduped.length < 3) return null;
  const area = signedAreaRing(deduped);
  if (Math.abs(area) <= 1e-14) return null;
  if ((wantCCW && area < 0) || (!wantCCW && area > 0)) {
    return [...deduped].reverse();
  }
  return deduped;
}

/**
 * Sağdan sola (+X ışınıyla) bir deliği dış halkaya görünür köprü üzerinden ekler.
 */
function spliceHoleIntoOuter(outer: Point2D[], holeCW: Point2D[]): Point2D[] | null {
  const hn = holeCW.length;
  const on = outer.length;
  if (hn < 3 || on < 3) return null;

  // 1) Delikte X'i en büyük köşe M
  let mIdx = 0;
  for (let i = 1; i < hn; i += 1) {
    if (
      holeCW[i][0] > holeCW[mIdx][0] ||
      (holeCW[i][0] === holeCW[mIdx][0] && holeCW[i][1] > holeCW[mIdx][1])
    ) {
      mIdx = i;
    }
  }
  const m = holeCW[mIdx];

  // 2) M'den +X yönüne yatay ışın gönder; outer üzerindeki en yakın kesişim I'yi bul
  let bestX = Infinity;
  let bestEdgeStart = -1;
  let exactVertexIdx = -1;

  for (let i = 0; i < on; i += 1) {
    const a = outer[i];
    const b = outer[(i + 1) % on];

    // Yatay kenar veya ışının alt/üstünde kalan kenarları ele
    if (Math.abs(a[1] - m[1]) <= EPS && a[0] >= m[0] - EPS) {
      if (a[0] < bestX - EPS) {
        bestX = a[0];
        exactVertexIdx = i;
        bestEdgeStart = i;
      }
    }

    const crosses =
      (a[1] > m[1] && b[1] <= m[1]) || (b[1] > m[1] && a[1] <= m[1]);
    if (!crosses) continue;

    // CCW dış halkada +X ışınının dışa çıktığı kenar yukarıya (b.y > a.y) doğru gider
    if (b[1] <= a[1]) continue;

    const t = (m[1] - a[1]) / (b[1] - a[1]);
    const ix = a[0] + t * (b[0] - a[0]);
    if (ix >= m[0] - EPS && ix < bestX - EPS) {
      bestX = ix;
      bestEdgeStart = i;
      exactVertexIdx = -1;
    }
  }

  if (bestEdgeStart === -1 || !Number.isFinite(bestX)) {
    return null;
  }

  let bridgeIdx: number;
  if (exactVertexIdx !== -1) {
    bridgeIdx = exactVertexIdx;
  } else {
    const aIdx = bestEdgeStart;
    const bIdx = (bestEdgeStart + 1) % on;
    const a = outer[aIdx];
    const b = outer[bIdx];
    const pIdx = a[0] >= b[0] ? aIdx : bIdx;
    const p = outer[pIdx];
    const intersectionPt: Point2D = [bestX, m[1]];

    // 3) (M, I, P) üçgeni içinde kalan refleks dış köşe varsa en küçük açılı olanı seç
    let candidateIdx = pIdx;
    let bestTan = Infinity;
    let bestDistSq = Infinity;

    for (let i = 0; i < on; i += 1) {
      if (i === pIdx) continue;
      const v = outer[i];
      if (v[0] < m[0] - EPS) continue;

      const prev = outer[(i - 1 + on) % on];
      const next = outer[(i + 1) % on];
      // Refleks köşe (CCW halkada orient <= 0)
      if (orient(prev, v, next) > EPS) continue;

      if (pointStrictlyInTriangle(v, m, intersectionPt, p)) {
        const dx = v[0] - m[0];
        const dy = Math.abs(v[1] - m[1]);
        const tan = dx > EPS ? dy / dx : Infinity;
        const distSq = dx * dx + dy * dy;
        if (
          tan < bestTan - EPS ||
          (Math.abs(tan - bestTan) <= EPS && distSq < bestDistSq)
        ) {
          bestTan = tan;
          bestDistSq = distSq;
          candidateIdx = i;
        }
      }
    }
    bridgeIdx = candidateIdx;
  }

  // 4) Köprüyle birleştir: outer[0..bridgeIdx] + holeCW[mIdx..mIdx] + outer[bridgeIdx..end]
  const merged: Point2D[] = [];
  for (let i = 0; i <= bridgeIdx; i += 1) {
    merged.push(outer[i]);
  }
  for (let k = 0; k < hn; k += 1) {
    merged.push(holeCW[(mIdx + k) % hn]);
  }
  merged.push(holeCW[mIdx]);
  for (let i = bridgeIdx; i < on; i += 1) {
    merged.push(outer[i]);
  }
  return merged;
}

/**
 * Tek bir basit (köprülü olabilir) CCW halkayı kulak kesme (ear clipping) ile
 * dışbükey üçgenlere böler.
 */
function earClipCCW(ring: Point2D[]): [Point2D, Point2D, Point2D][] | null {
  const n = ring.length;
  if (n < 3) return null;

  // Çift yönlü bağlı liste indisleri
  const prev = new Int32Array(n);
  const next = new Int32Array(n);
  const active = new Uint8Array(n);
  for (let i = 0; i < n; i += 1) {
    prev[i] = (i - 1 + n) % n;
    next[i] = (i + 1) % n;
    active[i] = 1;
  }

  let remaining = n;
  let curr = 0;
  const triangles: [Point2D, Point2D, Point2D][] = [];

  const removeNode = (idx: number) => {
    const p = prev[idx];
    const nx = next[idx];
    next[p] = nx;
    prev[nx] = p;
    active[idx] = 0;
    remaining -= 1;
  };

  // Önce sıfır uzunluklu ardışık kopyaları temizle
  const pruneDegenerate = () => {
    let changed = true;
    while (changed && remaining > 3) {
      changed = false;
      let node = curr;
      for (let step = 0; step < remaining; step += 1) {
        const p = prev[node];
        const nx = next[node];
        if (
          samePoint(ring[node], ring[nx]) ||
          samePoint(ring[p], ring[nx])
        ) {
          curr = nx;
          removeNode(node);
          changed = true;
          break;
        }
        node = nx;
      }
    }
  };

  pruneDegenerate();

  const isEar = (idx: number, allowCollinear: boolean): boolean => {
    const a = ring[prev[idx]];
    const b = ring[idx];
    const c = ring[next[idx]];
    const area2 = orient(a, b, c);
    if (allowCollinear ? area2 < -EPS : area2 <= EPS) {
      return false;
    }

    let test = next[next[idx]];
    while (test !== prev[idx]) {
      if (pointInTriangle(ring[test], a, b, c)) {
        return false;
      }
      test = next[test];
    }
    return true;
  };

  let guard = 0;
  const maxIterations = n * n + 50;

  while (remaining > 3 && guard < maxIterations) {
    guard += 1;
    let clipped = false;

    // 1. tur: katı dışbükey kulak ara
    let probe = curr;
    for (let step = 0; step < remaining; step += 1) {
      if (isEar(probe, false)) {
        const a = ring[prev[probe]];
        const b = ring[probe];
        const c = ring[next[probe]];
        if (orient(a, b, c) > EPS) {
          triangles.push([a, b, c]);
        }
        curr = next[probe];
        removeNode(probe);
        clipped = true;
        break;
      }
      probe = next[probe];
    }

    if (clipped) continue;

    // 2. tur: doğrusal (collinear) köprü köşesi varsa temizle
    probe = curr;
    for (let step = 0; step < remaining; step += 1) {
      const a = ring[prev[probe]];
      const b = ring[probe];
      const c = ring[next[probe]];
      if (Math.abs(orient(a, b, c)) <= EPS && isEar(probe, true)) {
        curr = next[probe];
        removeNode(probe);
        clipped = true;
        break;
      }
      probe = next[probe];
    }

    if (!clipped) {
      return null;
    }
  }

  if (remaining === 3) {
    const a = ring[prev[curr]];
    const b = ring[curr];
    const c = ring[next[curr]];
    if (orient(a, b, c) > EPS) {
      triangles.push([a, b, c]);
    }
  }

  return triangles.length > 0 ? triangles : null;
}

/**
 * Bir dış poligon halkası ile içindeki 0+ deliği tamamen deliksiz dışbükey üçgenlere
 * (kapalı 4 noktalı halkalar) böler. Alan doğrulaması geçmezse `null` döner.
 */
export function triangulatePolygonWithHoles(
  outerRing: Point2D[],
  holeRings: Point2D[][],
): Point2D[][] | null {
  let merged = normalizeOpenRing(outerRing, true);
  if (!merged) return null;

  const expectedOuterArea = signedAreaRing(merged);
  let expectedHolesArea = 0;

  const normalizedHoles: { ring: Point2D[]; maxX: number }[] = [];
  for (const h of holeRings) {
    const cw = normalizeOpenRing(h, false);
    if (!cw) continue;
    expectedHolesArea += Math.abs(signedAreaRing(cw));
    let maxX = -Infinity;
    for (const pt of cw) {
      if (pt[0] > maxX) maxX = pt[0];
    }
    normalizedHoles.push({ ring: cw, maxX });
  }

  // En sağdaki delikten sola doğru köprüle (sağdan gelen ışın daha önce açılmış deliğe çarpmaz)
  normalizedHoles.sort((a, b) => b.maxX - a.maxX);

  for (const item of normalizedHoles) {
    const nextMerged = spliceHoleIntoOuter(merged, item.ring);
    if (!nextMerged) return null;
    merged = nextMerged;
  }

  const tris = earClipCCW(merged);
  if (!tris || tris.length === 0) return null;

  // Alan bütünlüğü doğrulaması: üçgenlerin toplam alanı ≈ dış alan - delik alanları
  const expectedArea = expectedOuterArea - expectedHolesArea;
  if (expectedArea <= 0) return null;
  let actualArea = 0;
  for (const [a, b, c] of tris) {
    actualArea += Math.abs(orient(a, b, c)) / 2;
  }
  if (Math.abs(actualArea - expectedArea) / expectedArea > 0.01) {
    return null;
  }

  return tris.map(([a, b, c]) => [a, b, c, a]);
}
