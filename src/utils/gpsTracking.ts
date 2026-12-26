/**
 * Mobil GPS canlı konum sabitleme (titreme/jitter engelleme) ve hareket hâlinde
 * yön açısı (heading / bearing) hesaplama motoru.
 *
 * Amaç:
 * 1. Telefon sabit dururken ±2–8 m ham GPS sapmalarının mavi noktayı haritada
 *    sürekli kıpırdatmasını önlemek (dinamik ölü bölge + doğruluk sıçrama reddi).
 * 2. Hareket hâlindeyken (yürüyüş, traktör, araç) tarayıcının `coords.heading`
 *    verisi veya ardışık filtrelenmiş GPS noktalarından hesaplanan gerçek pusula
 *    açısıyla (bearing) mavi yön okunu pürüzsüz döndürmek.
 */

export interface RawGpsSample {
  lng: number;
  lat: number;
  accuracy: number;
  heading: number | null;
  speed: number | null;
  timestamp: number;
}

export interface StabilizedGpsState {
  lng: number;
  lat: number;
  accuracy: number;
  heading: number | null;
  speed: number | null;
  timestamp: number;
  /** Kullanıcı gerçekten hareket hâlinde mi? (Ok görünürlüğü için histerezisli durum) */
  isMoving: boolean;
  /** Hareket hâlindeyken gösterilecek yumuşatılmış yön açısı (0–360°, Kuzey = 0°); dururken null */
  resolvedHeading: number | null;
  /** En son anlamlı yer değiştirmenin gerçekleştiği zaman damgası (ms) */
  lastMovedAt: number;
  /** Yedek bearing hesabı için bir önceki hareket çıpası */
  headingAnchorLng: number;
  headingAnchorLat: number;
}

const EARTH_RADIUS_METERS = 6_371_000;
const MIN_MOVING_SPEED_MPS = 1.1; // ~4 km/saat (yürüyüş / traktör başlangıcı)
const STOP_SPEED_MPS = 0.5; // ~1.8 km/saat (histerezis durma eşiği)
const STOP_TIMEOUT_MS = 4_500; // Hareket kesilince okun kapanma süresi
const MIN_BEARING_DISTANCE_METERS = 3.5; // İki nokta arası yedek açı hesabı için minimum mesafe
const TELEPORT_SNAP_DISTANCE_METERS = 40; // Telefon uyanışı / ani geçişte doğrudan oturma eşiği

function toRad(deg: number): number {
  return (deg * Math.PI) / 180;
}

function toDeg(rad: number): number {
  return (rad * 180) / Math.PI;
}

function clamp(val: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, val));
}

export function normalizeDegrees(deg: number): number {
  return ((deg % 360) + 360) % 360;
}

/**
 * İki [lng, lat] koordinatı arasındaki gerçek yer mesafesini (metre) Haversine ile hesaplar.
 */
export function haversineDistanceMeters(
  from: [number, number],
  to: [number, number],
): number {
  const dLat = toRad(to[1] - from[1]);
  const dLng = toRad(to[0] - from[0]);
  const lat1 = toRad(from[1]);
  const lat2 = toRad(to[1]);

  const a =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(lat1) * Math.cos(lat2) * Math.sin(dLng / 2) ** 2;
  const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(Math.max(0, 1 - a)));
  return EARTH_RADIUS_METERS * c;
}

/**
 * İki koordinat arasındaki pusula gidiş açısını (0–360°, Kuzey = 0°, Doğu = 90°) hesaplar.
 */
export function calculateBearingDegrees(
  from: [number, number],
  to: [number, number],
): number {
  const lat1 = toRad(from[1]);
  const lat2 = toRad(to[1]);
  const dLng = toRad(to[0] - from[0]);

  const y = Math.sin(dLng) * Math.cos(lat2);
  const x =
    Math.cos(lat1) * Math.sin(lat2) -
    Math.sin(lat1) * Math.cos(lat2) * Math.cos(dLng);
  return normalizeDegrees(toDeg(Math.atan2(y, x)));
}

/**
 * İki açı arasındaki en kısa yön farkını (-180..+180) kullanarak pürüzsüz açı geçişi yapar.
 * 355° -> 5° geçişinde geriye doğru 350° dönmesini engeller.
 */
export function smoothHeadingDegrees(
  prevDeg: number | null,
  nextDeg: number,
  alpha = 0.55,
): number {
  const target = normalizeDegrees(nextDeg);
  if (prevDeg === null || !Number.isFinite(prevDeg)) return target;
  const current = normalizeDegrees(prevDeg);
  let delta = ((target - current + 540) % 360) - 180;
  if (Math.abs(delta) < 1) return current;
  delta *= clamp(alpha, 0.1, 1);
  return normalizeDegrees(current + delta);
}

/**
 * CSS `rotate(...)` geçişinin 359° -> 1° sınırında ters yöne dönmemesi için
 * sürekli (unwrapped) hedef açıyı hesaplar.
 */
export function unwrapVisualAngle(
  prevContinuousDeg: number | null,
  targetNormalizedDeg: number,
): number {
  const target = normalizeDegrees(targetNormalizedDeg);
  if (prevContinuousDeg === null || !Number.isFinite(prevContinuousDeg)) {
    return target;
  }
  const currentMod = normalizeDegrees(prevContinuousDeg);
  const delta = ((target - currentMod + 540) % 360) - 180;
  return prevContinuousDeg + delta;
}

function isValidHeading(val: number | null): val is number {
  return typeof val === 'number' && Number.isFinite(val) && val >= 0 && val <= 360;
}

function isValidSpeed(val: number | null): val is number {
  return typeof val === 'number' && Number.isFinite(val) && val >= 0;
}

/**
 * Ham GPS örneğini önceki kararlı durumla karşılaştırarak titremesiz konum ve
 * hareket hâlinde yön bilgisi üretir.
 */
export function filterGpsPosition(
  prev: StabilizedGpsState | null,
  raw: RawGpsSample,
): StabilizedGpsState {
  const safeAccuracy =
    Number.isFinite(raw.accuracy) && raw.accuracy > 0 ? raw.accuracy : 30;
  const safeTimestamp =
    Number.isFinite(raw.timestamp) && raw.timestamp > 0
      ? raw.timestamp
      : Date.now();
  const speed = isValidSpeed(raw.speed) ? raw.speed : null;
  const rawHeading = isValidHeading(raw.heading) ? normalizeDegrees(raw.heading) : null;

  // İlk konum kilidi: her zaman anında kabul edilir
  if (!prev) {
    const initiallyMoving = speed !== null && speed >= MIN_MOVING_SPEED_MPS;
    return {
      lng: raw.lng,
      lat: raw.lat,
      accuracy: safeAccuracy,
      heading: rawHeading,
      speed,
      timestamp: safeTimestamp,
      isMoving: initiallyMoving,
      resolvedHeading: initiallyMoving ? rawHeading : null,
      lastMovedAt: safeTimestamp,
      headingAnchorLng: raw.lng,
      headingAnchorLat: raw.lat,
    };
  }

  const dtMs = Math.max(100, safeTimestamp - prev.timestamp);
  const dtSec = dtMs / 1000;
  const distMeters = haversineDistanceMeters(
    [prev.lng, prev.lat],
    [raw.lng, raw.lat],
  );

  // 1) Anlık kötü doğruluk sıçramasını reddet (ör. ±8 m iyi kilitteyken ±120 m zayıf baz istasyonu gelmesi)
  const isAccuracySpike =
    prev.accuracy <= 25 &&
    safeAccuracy > Math.max(prev.accuracy * 2.5, 65) &&
    distMeters < safeAccuracy &&
    dtSec < 20;
  if (isAccuracySpike) {
    const timedOutMoving =
      prev.isMoving && safeTimestamp - prev.lastMovedAt > STOP_TIMEOUT_MS;
    return timedOutMoving
      ? { ...prev, isMoving: false, resolvedHeading: null }
      : prev;
  }

  // 2) Doğruluk belirgin şekilde iyileştiyse (ör. ±120 m'den ±8 m'ye kilitlendiyse) konumu güncelle
  const majorAccuracyImprovement =
    safeAccuracy < prev.accuracy * 0.65 && prev.accuracy - safeAccuracy >= 5;

  // 3) Dinamik ölü bölge (deadzone): dururken GPS gürültüsünü tamamen bastırır
  const stationaryDeadzoneMeters = clamp(
    Math.max(4.0, safeAccuracy * 0.28),
    4.0,
    12.0,
  );
  const movingDeadzoneMeters = 1.8;

  const hasReliableSpeed = speed !== null && speed >= MIN_MOVING_SPEED_MPS;
  const impliedSpeed = distMeters / dtSec;
  const isPlausibleDisplacement =
    distMeters >= stationaryDeadzoneMeters &&
    (safeAccuracy <= 30 || distMeters >= safeAccuracy * 0.45);

  const startedMoving =
    (hasReliableSpeed && distMeters >= 2.2) ||
    (isPlausibleDisplacement && (speed === null || speed >= STOP_SPEED_MPS) && impliedSpeed >= 0.45);

  const continuesMoving =
    prev.isMoving &&
    ((speed !== null && speed >= STOP_SPEED_MPS && distMeters >= movingDeadzoneMeters) ||
      (speed === null && distMeters >= 2.5) ||
      (safeTimestamp - prev.lastMovedAt <= STOP_TIMEOUT_MS &&
        (speed === null || speed >= STOP_SPEED_MPS)));

  const nextIsMoving = prev.isMoving ? continuesMoving : startedMoving;

  // Duruyor ve doğruluk anlamlı iyileşmedi -> noktayı YERİNDEN HİÇ OYNATMA (sıfır titreme!)
  if (!nextIsMoving && !majorAccuracyImprovement && distMeters < TELEPORT_SNAP_DISTANCE_METERS) {
    // Doğruluk hafifçe iyileştiyse yalnızca hassasiyet çemberini güncelle, koordinata dokunma
    const updatedAccuracy =
      safeAccuracy < prev.accuracy - 2 ? safeAccuracy : prev.accuracy;
    if (
      prev.isMoving === false &&
      prev.resolvedHeading === null &&
      updatedAccuracy === prev.accuracy
    ) {
      return prev;
    }
    return {
      ...prev,
      accuracy: updatedAccuracy,
      speed,
      heading: rawHeading,
      timestamp: safeTimestamp,
      isMoving: false,
      resolvedHeading: null,
    };
  }

  // Konum güncelleme: büyük sıçramalarda/ilk iyileşmede direkt otur, hareket ederken hafif yumuşat;
  // durma histerezisi sırasında (< 1.8 m) noktayı gereksiz kıpırdatma
  const didMeaningfullyMove = distMeters >= movingDeadzoneMeters;
  const shouldSnap =
    majorAccuracyImprovement ||
    distMeters >= TELEPORT_SNAP_DISTANCE_METERS ||
    !prev.isMoving;
  const smoothAlpha = shouldSnap ? 1.0 : distMeters >= 15 ? 0.85 : 0.68;

  const nextLng =
    didMeaningfullyMove || shouldSnap
      ? prev.lng + (raw.lng - prev.lng) * smoothAlpha
      : prev.lng;
  const nextLat =
    didMeaningfullyMove || shouldSnap
      ? prev.lat + (raw.lat - prev.lat) * smoothAlpha
      : prev.lat;

  const nextLastMovedAt = didMeaningfullyMove ? safeTimestamp : prev.lastMovedAt;

  // Yön açısı hesabı (yalnızca hareket hâlindeyken)
  let nextResolvedHeading: number | null = null;
  let nextAnchorLng = prev.headingAnchorLng;
  let nextAnchorLat = prev.headingAnchorLat;

  if (nextIsMoving) {
    const anchorDist = haversineDistanceMeters(
      [prev.headingAnchorLng, prev.headingAnchorLat],
      [nextLng, nextLat],
    );

    let candidateHeading: number | null = null;
    if (rawHeading !== null && (speed === null || speed >= 0.9)) {
      candidateHeading = rawHeading;
    } else if (anchorDist >= MIN_BEARING_DISTANCE_METERS) {
      candidateHeading = calculateBearingDegrees(
        [prev.headingAnchorLng, prev.headingAnchorLat],
        [nextLng, nextLat],
      );
    }

    if (candidateHeading !== null) {
      nextResolvedHeading = smoothHeadingDegrees(
        prev.resolvedHeading,
        candidateHeading,
        0.55,
      );
    } else {
      nextResolvedHeading = prev.resolvedHeading;
    }

    if (anchorDist >= MIN_BEARING_DISTANCE_METERS) {
      nextAnchorLng = nextLng;
      nextAnchorLat = nextLat;
    }
  } else {
    nextAnchorLng = nextLng;
    nextAnchorLat = nextLat;
  }

  return {
    lng: nextLng,
    lat: nextLat,
    accuracy: safeAccuracy,
    heading: rawHeading,
    speed,
    timestamp: safeTimestamp,
    isMoving: nextIsMoving,
    resolvedHeading: nextResolvedHeading,
    lastMovedAt: nextLastMovedAt,
    headingAnchorLng: nextAnchorLng,
    headingAnchorLat: nextAnchorLat,
  };
}

/**
 * Takip modunda (followUser) kameranın gereksiz 1–3 m GPS oynamalarında
 * kaymasını önlemek için kamera ölü bölgesi kontrolü.
 */
export function shouldRecenterFollowCamera(
  lastCameraCenter: [number, number] | null,
  nextLngLat: [number, number],
  minMoveMeters = 8,
): boolean {
  if (!lastCameraCenter) return true;
  return haversineDistanceMeters(lastCameraCenter, nextLngLat) >= minMoveMeters;
}
