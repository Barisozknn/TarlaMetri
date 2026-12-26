import { useCallback, useEffect, useRef, useState } from 'react';
import {
  filterGpsPosition,
  type StabilizedGpsState,
} from '../utils/gpsTracking';
import { isNativeApp } from '../utils/nativePlatform';

export interface LiveGeoPosition {
  lng: number;
  lat: number;
  accuracy: number;
  heading: number | null;
  speed: number | null;
  timestamp: number;
  /** Hareket hâlinde mi? (Sabit dururken GPS gürültüsü filtrelenir) */
  isMoving: boolean;
  /** Hareket hâlindeyken gösterilecek yumuşatılmış yön açısı (0–360°, Kuzey = 0°); dururken null */
  resolvedHeading: number | null;
}

export type GeolocationStatus = 'idle' | 'locating' | 'watching' | 'error';

export function mapGeolocationErrorMessage(code?: number): string {
  switch (code) {
    case 1:
      return isNativeApp()
        ? 'Konum izni reddedildi. Canlı mavi nokta için uygulama ayarlarından konum izni verin.'
        : 'Konum izni reddedildi. Canlı mavi nokta için tarayıcı ayarlarından konum izni verin.';
    case 2:
      return 'GPS konumu alınamadı. Cihazınızın konum (GPS) servisinin açık olduğundan emin olun.';
    case 3:
      return 'Konum alınırken zaman aşımı oluştu. Açık alanda tekrar deneyin.';
    default:
      return 'Konum bilgisi alınırken beklenmeyen bir hata oluştu.';
  }
}

export function useGeolocation() {
  const [position, setPosition] = useState<LiveGeoPosition | null>(null);
  const [status, setStatus] = useState<GeolocationStatus>('idle');
  const [error, setError] = useState<string | null>(null);
  const watchIdRef = useRef<number | null>(null);
  const nativeWatchIdRef = useRef<string | null>(null);
  const sessionTokenRef = useRef(0);
  const stabilizedRef = useRef<StabilizedGpsState | null>(null);

  const clearActiveWatch = useCallback(() => {
    if (
      watchIdRef.current !== null &&
      typeof navigator !== 'undefined' &&
      navigator.geolocation
    ) {
      navigator.geolocation.clearWatch(watchIdRef.current);
      watchIdRef.current = null;
    }

    if (nativeWatchIdRef.current !== null) {
      const watchId = nativeWatchIdRef.current;
      nativeWatchIdRef.current = null;
      void import('@capacitor/geolocation').then(({ Geolocation }) =>
        Geolocation.clearWatch({ id: watchId }).catch(() => {}),
      );
    }
  }, []);

  const stopTracking = useCallback(() => {
    sessionTokenRef.current += 1;
    clearActiveWatch();
    stabilizedRef.current = null;
    setStatus('idle');
  }, [clearActiveWatch]);

  const applyGpsSample = useCallback(
    (sample: {
      longitude: number;
      latitude: number;
      accuracy: number;
      heading: number | null;
      speed: number | null;
      timestamp: number;
    }) => {
      const prev = stabilizedRef.current;
      const next = filterGpsPosition(prev, {
        lng: sample.longitude,
        lat: sample.latitude,
        accuracy: sample.accuracy,
        heading: sample.heading,
        speed: sample.speed,
        timestamp: sample.timestamp,
      });
      stabilizedRef.current = next;

      if (next !== prev) {
        setPosition({
          lng: next.lng,
          lat: next.lat,
          accuracy: next.accuracy,
          heading: next.heading,
          speed: next.speed,
          timestamp: next.timestamp,
          isMoving: next.isMoving,
          resolvedHeading: next.resolvedHeading,
        });
      }
      setStatus('watching');
      setError(null);
    },
    [],
  );

  const startTracking = useCallback(() => {
    sessionTokenRef.current += 1;
    const currentSession = sessionTokenRef.current;

    setError(null);
    setStatus('locating');
    stabilizedRef.current = null;
    clearActiveWatch();

    if (isNativeApp()) {
      void (async () => {
        try {
          const { Geolocation } = await import('@capacitor/geolocation');
          let permStatus = await Geolocation.checkPermissions();
          if (
            permStatus.location !== 'granted' &&
            permStatus.coarseLocation !== 'granted'
          ) {
            permStatus = await Geolocation.requestPermissions({
              permissions: ['location'],
            });
          }
          if (currentSession !== sessionTokenRef.current) return;

          if (
            permStatus.location !== 'granted' &&
            permStatus.coarseLocation !== 'granted'
          ) {
            setStatus('error');
            setError(mapGeolocationErrorMessage(1));
            return;
          }

          const watchId = await Geolocation.watchPosition(
            {
              enableHighAccuracy: true,
              timeout: 15000,
              maximumAge: 1000,
            },
            (geoPos, geoErr) => {
              if (currentSession !== sessionTokenRef.current) return;
              if (geoErr || !geoPos) {
                const errCode =
                  typeof (geoErr as { code?: unknown } | undefined)?.code ===
                  'number'
                    ? (geoErr as { code: number }).code
                    : undefined;
                setStatus('error');
                setError(
                  errCode
                    ? mapGeolocationErrorMessage(errCode)
                    : 'GPS konumu alınamadı. Cihazınızın konum servisinin açık olduğundan emin olun.',
                );
                return;
              }
              applyGpsSample({
                longitude: geoPos.coords.longitude,
                latitude: geoPos.coords.latitude,
                accuracy: geoPos.coords.accuracy,
                heading: geoPos.coords.heading ?? null,
                speed: geoPos.coords.speed ?? null,
                timestamp: geoPos.timestamp,
              });
            },
          );

          if (currentSession !== sessionTokenRef.current) {
            await Geolocation.clearWatch({ id: watchId });
            return;
          }
          nativeWatchIdRef.current = watchId;
        } catch (err) {
          if (currentSession !== sessionTokenRef.current) return;
          const msg = err instanceof Error ? err.message : '';
          setStatus('error');
          if (/denied|permission/i.test(msg)) {
            setError(mapGeolocationErrorMessage(1));
          } else if (/disabled|location services/i.test(msg)) {
            setError(mapGeolocationErrorMessage(2));
          } else {
            setError(mapGeolocationErrorMessage());
          }
        }
      })();
      return;
    }

    if (typeof navigator === 'undefined' || !navigator.geolocation) {
      setStatus('error');
      setError('Bu tarayıcı veya cihaz GPS konum takibini desteklemiyor.');
      return;
    }

    watchIdRef.current = navigator.geolocation.watchPosition(
      (geoPos) => {
        applyGpsSample({
          longitude: geoPos.coords.longitude,
          latitude: geoPos.coords.latitude,
          accuracy: geoPos.coords.accuracy,
          heading: geoPos.coords.heading,
          speed: geoPos.coords.speed,
          timestamp: geoPos.timestamp,
        });
      },
      (geoErr) => {
        setStatus('error');
        setError(mapGeolocationErrorMessage(geoErr.code));
      },
      {
        enableHighAccuracy: true,
        timeout: 15000,
        maximumAge: 1000,
      },
    );
  }, [applyGpsSample, clearActiveWatch]);

  const clearError = useCallback(() => {
    setError(null);
    if (status === 'error') {
      setStatus('idle');
    }
  }, [status]);

  useEffect(() => {
    return () => {
      sessionTokenRef.current += 1;
      clearActiveWatch();
    };
  }, [clearActiveWatch]);

  return {
    position,
    status,
    error,
    startTracking,
    stopTracking,
    clearError,
  };
}
