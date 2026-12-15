import { useCallback, useEffect, useRef, useState } from 'react';

export interface LiveGeoPosition {
  lng: number;
  lat: number;
  accuracy: number;
  heading: number | null;
  speed: number | null;
  timestamp: number;
}

export type GeolocationStatus = 'idle' | 'locating' | 'watching' | 'error';

export function mapGeolocationErrorMessage(code?: number): string {
  switch (code) {
    case 1:
      return 'Konum izni reddedildi. Canlı mavi nokta için tarayıcı ayarlarından konum izni verin.';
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

  const stopTracking = useCallback(() => {
    if (
      watchIdRef.current !== null &&
      typeof navigator !== 'undefined' &&
      navigator.geolocation
    ) {
      navigator.geolocation.clearWatch(watchIdRef.current);
      watchIdRef.current = null;
    }
    setStatus('idle');
  }, []);

  const startTracking = useCallback(() => {
    if (typeof navigator === 'undefined' || !navigator.geolocation) {
      setStatus('error');
      setError('Bu tarayıcı veya cihaz GPS konum takibini desteklemiyor.');
      return;
    }

    setError(null);
    setStatus('locating');

    if (watchIdRef.current !== null) {
      navigator.geolocation.clearWatch(watchIdRef.current);
    }

    watchIdRef.current = navigator.geolocation.watchPosition(
      (geoPos) => {
        setPosition({
          lng: geoPos.coords.longitude,
          lat: geoPos.coords.latitude,
          accuracy: geoPos.coords.accuracy,
          heading: geoPos.coords.heading,
          speed: geoPos.coords.speed,
          timestamp: geoPos.timestamp,
        });
        setStatus('watching');
        setError(null);
      },
      (geoErr) => {
        setStatus('error');
        setError(mapGeolocationErrorMessage(geoErr.code));
      },
      {
        enableHighAccuracy: true,
        timeout: 15000,
        maximumAge: 2000,
      },
    );
  }, []);

  const clearError = useCallback(() => {
    setError(null);
    if (status === 'error') {
      setStatus('idle');
    }
  }, [status]);

  useEffect(() => {
    return () => {
      if (
        watchIdRef.current !== null &&
        typeof navigator !== 'undefined' &&
        navigator.geolocation
      ) {
        navigator.geolocation.clearWatch(watchIdRef.current);
      }
    };
  }, []);

  return {
    position,
    status,
    error,
    startTracking,
    stopTracking,
    clearError,
  };
}
