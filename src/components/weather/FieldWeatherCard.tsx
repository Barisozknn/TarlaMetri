import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  RefreshCw,
  Thermometer,
  Wind,
  Droplets,
  CloudRain,
  ShieldAlert,
  WifiOff,
  Loader2,
  MapPin,
  Sprout,
  LocateFixed,
} from 'lucide-react';
import {
  reverseGeocodeTR,
  type ResolvedPlaceTR,
} from '../../services/geocodingService';
import {
  fetchFieldWeather,
  fetchSeasonalRainfall,
  findCurrentHourIndex,
  type SeasonalRainfallFetchResult,
  type WeatherFetchResult,
} from '../../services/weatherService';
import type { CropSeason, Field } from '../../types';
import {
  describeWeatherCodeTR,
  detectAgriculturalAlerts,
  evaluateSprayingHour,
  findBestSprayingWindows,
  formatWeatherNoteSnippet,
  formatWindDirectionTR,
} from '../../utils/sprayingAdvisor';
import { SprayingAlertBanner } from './SprayingAlertBanner';
import {
  COMPACT_FIELD_PICKER_THRESHOLD,
  SearchableFieldSingleSelect,
} from '../common/SearchableFieldPicker';

interface FieldWeatherCardProps {
  fields: Field[];
  seasons?: CropSeason[];
  onRecordPesticideWithWeather?: (fieldId: string, weatherNote: string) => void;
}

const DEFAULT_FALLBACK_LOCATION = {
  id: '__default_turkey__',
  name: 'Konya Ovası (Örnek Konum)',
  center: [32.7758, 37.572] as [number, number],
};

export function FieldWeatherCard({
  fields,
  seasons = [],
  onRecordPesticideWithWeather,
}: FieldWeatherCardProps) {
  const actionableFields = useMemo(
    () => fields.filter((f) => f.ownershipType !== 'neighbor'),
    [fields],
  );

  const [selectedFieldId, setSelectedFieldId] = useState<string>(
    actionableFields[0]?.id ?? DEFAULT_FALLBACK_LOCATION.id,
  );
  const [liveUserLocation, setLiveUserLocation] = useState<{
    center: [number, number];
  } | null>(null);
  const [resolvedPlace, setResolvedPlace] = useState<ResolvedPlaceTR | null>(null);
  const [locatingGps, setLocatingGps] = useState(false);
  const [weatherResult, setWeatherResult] = useState<WeatherFetchResult | null>(null);
  const [loading, setLoading] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const [selectedHourTime, setSelectedHourTime] = useState<string | null>(null);
  const [selectedSeasonId, setSelectedSeasonId] = useState<string>('');
  const [rainfallResult, setRainfallResult] =
    useState<SeasonalRainfallFetchResult | null>(null);
  const [rainfallLoading, setRainfallLoading] = useState(false);
  const [rainfallError, setRainfallError] = useState<string | null>(null);

  const weatherReqSeqRef = useRef(0);
  const weatherAbortRef = useRef<AbortController | null>(null);
  const rainfallReqSeqRef = useRef(0);
  const rainfallAbortRef = useRef<AbortController | null>(null);

  useEffect(() => {
    if (selectedFieldId === '__live_gps__') return;
    if (
      actionableFields.length > 0 &&
      !actionableFields.some((f) => f.id === selectedFieldId)
    ) {
      setSelectedFieldId(actionableFields[0].id);
    } else if (
      actionableFields.length === 0 &&
      selectedFieldId !== DEFAULT_FALLBACK_LOCATION.id
    ) {
      setSelectedFieldId(DEFAULT_FALLBACK_LOCATION.id);
    }
  }, [actionableFields, selectedFieldId]);

  const activeTarget = useMemo(() => {
    if (selectedFieldId === '__live_gps__' && liveUserLocation) {
      return {
        id: '__live_gps__',
        name: 'Anlık Konumunuz',
        tkgmLabel: undefined as string | undefined,
        center: liveUserLocation.center,
        isRealField: false,
      };
    }
    const match = actionableFields.find((f) => f.id === selectedFieldId);
    if (match) {
      const hasValidCenter =
        Array.isArray(match.center) &&
        match.center.length >= 2 &&
        typeof match.center[0] === 'number' &&
        typeof match.center[1] === 'number' &&
        Number.isFinite(match.center[0]) &&
        Number.isFinite(match.center[1]);
      const tkgmParts = [
        match.tkgmInfo?.il,
        match.tkgmInfo?.ilce,
        match.tkgmInfo?.mahalle,
      ].filter(Boolean);
      return {
        id: match.id,
        name: match.customName,
        tkgmLabel: tkgmParts.length > 0 ? tkgmParts.join(' / ') : undefined,
        center: hasValidCenter
          ? ([match.center[0], match.center[1]] as [number, number])
          : DEFAULT_FALLBACK_LOCATION.center,
        isRealField: true,
      };
    }
    return {
      ...DEFAULT_FALLBACK_LOCATION,
      tkgmLabel: 'Konya / Çumra',
      isRealField: false,
    };
  }, [actionableFields, selectedFieldId, liveUserLocation]);

  const fieldSeasons = useMemo(() => {
    if (!activeTarget.isRealField) return [];
    return seasons
      .filter((s) => s.fieldId === activeTarget.id)
      .sort((a, b) => {
        if (a.status === 'active' && b.status !== 'active') return -1;
        if (a.status !== 'active' && b.status === 'active') return 1;
        return b.plantingDate.localeCompare(a.plantingDate);
      });
  }, [activeTarget.id, activeTarget.isRealField, seasons]);

  useEffect(() => {
    if (fieldSeasons.length === 0) {
      setSelectedSeasonId('');
      setRainfallResult(null);
      setRainfallError(null);
      return;
    }
    if (!fieldSeasons.some((s) => s.id === selectedSeasonId)) {
      setSelectedSeasonId(fieldSeasons[0].id);
    }
  }, [fieldSeasons, selectedSeasonId]);

  const activeRainfallSeason = useMemo(
    () => fieldSeasons.find((s) => s.id === selectedSeasonId) ?? fieldSeasons[0] ?? null,
    [fieldSeasons, selectedSeasonId],
  );

  const loadSeasonalRainfall = useCallback(
    async (forceRefresh = false) => {
      rainfallAbortRef.current?.abort();
      const reqId = ++rainfallReqSeqRef.current;

      if (!activeTarget.isRealField || !activeRainfallSeason) {
        rainfallAbortRef.current = null;
        setRainfallResult(null);
        setRainfallError(null);
        setRainfallLoading(false);
        return;
      }

      const controller =
        typeof AbortController !== 'undefined' ? new AbortController() : null;
      rainfallAbortRef.current = controller;

      const [lng, lat] = activeTarget.center;
      const endDate =
        activeRainfallSeason.status === 'harvested' && activeRainfallSeason.harvestDate
          ? activeRainfallSeason.harvestDate
          : undefined;

      if (!forceRefresh) {
        setRainfallResult((prev) =>
          prev?.summary.fieldId === activeTarget.id &&
          prev?.summary.startDate === activeRainfallSeason.plantingDate.slice(0, 10)
            ? prev
            : null,
        );
      }
      setRainfallLoading(true);
      setRainfallError(null);
      try {
        const res = await fetchSeasonalRainfall(
          activeTarget.id,
          lat,
          lng,
          activeRainfallSeason.plantingDate,
          endDate,
          { forceRefresh, signal: controller?.signal },
        );
        if (rainfallReqSeqRef.current !== reqId || controller?.signal.aborted) return;
        setRainfallResult(res);
      } catch (err) {
        if (rainfallReqSeqRef.current !== reqId || controller?.signal.aborted) return;
        setRainfallError(
          err instanceof Error ? err.message : 'Sezonluk yağış verisi alınamadı.',
        );
      } finally {
        if (rainfallReqSeqRef.current === reqId) {
          setRainfallLoading(false);
        }
      }
    },
    [activeRainfallSeason, activeTarget],
  );

  useEffect(() => {
    void loadSeasonalRainfall(false);
    return () => {
      rainfallReqSeqRef.current += 1;
      rainfallAbortRef.current?.abort();
    };
  }, [loadSeasonalRainfall]);

  // Koordinat değiştiğinde (TKGM il/ilçe/mahalle yoksa) ücretsiz ters coğrafi kodlama ile İl/İlçe/Mahalle-Köy çöz
  useEffect(() => {
    if (activeTarget.tkgmLabel) {
      setResolvedPlace(null);
      return;
    }
    let cancelled = false;
    const [lng, lat] = activeTarget.center;
    void reverseGeocodeTR(lat, lng).then((place) => {
      if (!cancelled) {
        setResolvedPlace(place);
      }
    });
    return () => {
      cancelled = true;
    };
  }, [activeTarget.center, activeTarget.tkgmLabel]);

  const handleUseMyLocation = () => {
    if (typeof navigator === 'undefined' || !navigator.geolocation) {
      setErrorMsg('Bu tarayıcı konum almayı desteklemiyor.');
      return;
    }
    setLocatingGps(true);
    setErrorMsg(null);
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        setLiveUserLocation({
          center: [pos.coords.longitude, pos.coords.latitude],
        });
        setSelectedFieldId('__live_gps__');
        setLocatingGps(false);
      },
      () => {
        setLocatingGps(false);
        setErrorMsg(
          'Konum izni alınamadı. Tarayıcıdan konum izni verin veya kendi tarlanızı yükleyin.',
        );
      },
      { enableHighAccuracy: true, timeout: 12000 },
    );
  };

  const loadWeather = useCallback(
    async (forceRefresh = false) => {
      weatherAbortRef.current?.abort();
      const reqId = ++weatherReqSeqRef.current;
      const controller =
        typeof AbortController !== 'undefined' ? new AbortController() : null;
      weatherAbortRef.current = controller;

      if (!forceRefresh) {
        setWeatherResult((prev) =>
          prev?.forecast.fieldId === activeTarget.id ? prev : null,
        );
        setSelectedHourTime(null);
      }
      setLoading(true);
      setErrorMsg(null);
      try {
        const [lng, lat] = activeTarget.center;
        const result = await fetchFieldWeather(activeTarget.id, lat, lng, {
          forceRefresh,
          signal: controller?.signal,
        });
        if (weatherReqSeqRef.current !== reqId || controller?.signal.aborted) return;
        setWeatherResult(result);
      } catch (err) {
        if (weatherReqSeqRef.current !== reqId || controller?.signal.aborted) return;
        setErrorMsg(
          err instanceof Error ? err.message : 'Hava durumu verisi alınamadı.',
        );
      } finally {
        if (weatherReqSeqRef.current === reqId) {
          setLoading(false);
        }
      }
    },
    [activeTarget],
  );

  useEffect(() => {
    void loadWeather(false);
    return () => {
      weatherReqSeqRef.current += 1;
      weatherAbortRef.current?.abort();
    };
  }, [loadWeather]);

  const derived = useMemo(() => {
    if (!weatherResult || weatherResult.forecast.hourly.length === 0) return null;
    const { forecast } = weatherResult;
    const nowIdx = findCurrentHourIndex(forecast.hourly);
    const currentHour = forecast.hourly[nowIdx] ?? forecast.hourly[0];
    const upcomingHourly = forecast.hourly.slice(nowIdx);
    const nextThree = upcomingHourly.slice(1, 4);
    const currentEval = evaluateSprayingHour(currentHour, nextThree);
    const bestWindows = findBestSprayingWindows(upcomingHourly, 48);
    const agriAlerts = detectAgriculturalAlerts(forecast.daily);
    const next24Hours = upcomingHourly.slice(0, 24).map((pt, i) => ({
      point: pt,
      eval: evaluateSprayingHour(pt, upcomingHourly.slice(i + 1, i + 4)),
    }));

    return {
      currentHour,
      currentEval,
      bestWindows,
      agriAlerts,
      next24Hours,
      daily: forecast.daily,
      weatherNote: formatWeatherNoteSnippet(currentHour),
    };
  }, [weatherResult]);

  const locationSubtitle = activeTarget.tkgmLabel || resolvedPlace?.formattedLabel;

  return (
    <div className="mx-auto max-w-6xl space-y-5">
      {/* Üst Tarla Seçici & Güncelle Çubuğu */}
      <div className="flex flex-col gap-3 rounded-2xl border border-stone-200 bg-white p-4 shadow-xs sm:flex-row sm:items-center sm:justify-between sm:p-5">
        <div>
          <h2 className="text-base font-bold text-stone-900">
            Tarlaya Özel Hava Durumu &amp; İlaçlama Danışmanı
          </h2>
          <p
            data-testid="weather-location-label"
            className="mt-0.5 flex flex-wrap items-center gap-1.5 text-xs text-stone-600"
          >
            <MapPin className="h-3.5 w-3.5 shrink-0 text-emerald-700" />
            <span className="font-semibold text-stone-900">{activeTarget.name}</span>
            {locationSubtitle && (
              <span className="rounded-md bg-emerald-50 px-2 py-0.5 font-bold text-emerald-900 ring-1 ring-emerald-200">
                {locationSubtitle}
              </span>
            )}
            <span className="text-stone-400">
              ({activeTarget.center[1].toFixed(4)}° K, {activeTarget.center[0].toFixed(4)}° D) • Open-Meteo
            </span>
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {actionableFields.length > 0 &&
            (actionableFields.length > COMPACT_FIELD_PICKER_THRESHOLD ? (
              <SearchableFieldSingleSelect
                fields={actionableFields}
                value={selectedFieldId}
                onChange={setSelectedFieldId}
                extraOptions={
                  liveUserLocation
                    ? [
                        {
                          value: '__live_gps__',
                          label: 'Anlık Konumunuz',
                          description: 'Cihazınızın GPS konumu',
                        },
                      ]
                    : []
                }
                title="Hava Durumu Tarlası Seçin"
                ariaLabel="Hava durumu tarlası seç"
                buttonClassName="h-10"
                testId="weather-searchable-field-select"
              />
            ) : (
              <select
                aria-label="Hava durumu tarlası seç"
                value={selectedFieldId}
                onChange={(e) => setSelectedFieldId(e.target.value)}
                className="h-10 rounded-xl border border-stone-200 bg-white px-3 text-xs font-semibold text-stone-800 focus:border-emerald-600 focus:outline-none"
              >
                {liveUserLocation && (
                  <option value="__live_gps__">Anlık Konumunuz</option>
                )}
                {actionableFields.map((f) => (
                  <option key={f.id} value={f.id}>
                    {f.customName} ({(Number.isFinite(f.calculatedAreaDekar) ? f.calculatedAreaDekar : 0).toLocaleString('tr-TR')} da)
                  </option>
                ))}
              </select>
            ))}

          <button
            type="button"
            disabled={locatingGps}
            onClick={handleUseMyLocation}
            className="inline-flex h-10 items-center gap-1.5 rounded-xl border border-blue-200 bg-blue-50 px-3.5 text-xs font-semibold text-blue-800 transition hover:bg-blue-100 disabled:opacity-50"
          >
            <LocateFixed
              className={['h-3.5 w-3.5', locatingGps ? 'animate-pulse' : ''].join(' ')}
            />
            {locatingGps ? 'Konum Alınıyor...' : 'Konumumu Kullan'}
          </button>

          <button
            type="button"
            disabled={loading}
            onClick={() => void loadWeather(true)}
            className="inline-flex h-10 items-center gap-1.5 rounded-xl border border-stone-300 bg-white px-3.5 text-xs font-semibold text-stone-700 transition hover:bg-stone-100 disabled:opacity-50"
          >
            <RefreshCw
              className={['h-3.5 w-3.5', loading ? 'animate-spin' : ''].join(' ')}
            />
            Güncelle
          </button>

          {activeTarget.isRealField && derived && onRecordPesticideWithWeather && (
            <button
              type="button"
              onClick={() =>
                onRecordPesticideWithWeather(activeTarget.id, derived.weatherNote)
              }
              className="inline-flex h-10 items-center gap-1.5 rounded-xl bg-rose-600 px-3.5 text-xs font-semibold text-white shadow-xs transition hover:bg-rose-700"
            >
              <ShieldAlert className="h-4 w-4" />
              Hava Verisiyle İlaçlama Kaydet
            </button>
          )}
        </div>
      </div>

      {/* Çevrimdışı Önbellek Bilgi Şeridi */}
      {weatherResult?.fromCache && (
        <div
          data-testid="weather-cache-notice"
          className={[
            'flex items-center gap-2 rounded-xl border px-3.5 py-2 text-xs font-medium',
            weatherResult.offlineFallback
              ? 'border-amber-300 bg-amber-50 text-amber-950'
              : 'border-stone-200 bg-stone-100 text-stone-700',
          ].join(' ')}
        >
          <WifiOff className="h-4 w-4 shrink-0" aria-hidden="true" />
          <span>
            {weatherResult.offlineFallback
              ? 'İnternet bağlantısı yok — Cihazdaki önbellekten gösteriliyor.'
              : 'Önbellekten hızlı yüklendi.'}{' '}
            Son güncelleme:{' '}
            <strong>
              {new Date(weatherResult.forecast.fetchedAt).toLocaleString('tr-TR')}
            </strong>
          </span>
        </div>
      )}

      {/* Yükleniyor / Hata Durumları */}
      {loading && !derived && (
        <div className="flex items-center justify-center gap-2 rounded-2xl border border-stone-200 bg-white py-14 text-sm text-stone-600">
          <Loader2 className="h-5 w-5 animate-spin text-emerald-700" />
          <span>Tarla koordinatı için hava durumu alınıyor...</span>
        </div>
      )}

      {errorMsg && !derived && (
        <div
          role="alert"
          data-testid="weather-error-alert"
          className="rounded-2xl border border-red-200 bg-red-50 p-5 text-xs font-medium text-red-900"
        >
          {errorMsg}
        </div>
      )}

      {derived && (
        <>
          {/* Anlık Hava Özeti KPI Kartları */}
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-5">
            <div className="rounded-2xl border border-stone-200 bg-white p-4 shadow-xs">
              <div className="flex items-center gap-1.5 text-[11px] font-bold uppercase text-stone-500">
                <Thermometer className="h-3.5 w-3.5 text-amber-600" />
                Sıcaklık
              </div>
              <p className="mt-1.5 text-2xl font-extrabold text-stone-900">
                {derived.currentHour.temperatureC.toFixed(1)}°C
              </p>
              <p className="mt-0.5 text-xs text-stone-500">
                {describeWeatherCodeTR(derived.currentHour.weatherCode).emoji}{' '}
                {describeWeatherCodeTR(derived.currentHour.weatherCode).label}
              </p>
            </div>

            <div className="rounded-2xl border border-stone-200 bg-white p-4 shadow-xs">
              <div className="flex items-center gap-1.5 text-[11px] font-bold uppercase text-stone-500">
                <Wind className="h-3.5 w-3.5 text-sky-600" />
                Rüzgar
              </div>
              <p className="mt-1.5 text-2xl font-extrabold text-stone-900">
                {Math.round(derived.currentHour.windSpeedKmh)}{' '}
                <span className="text-xs font-semibold text-stone-500">km/s</span>
              </p>
              <p className="mt-0.5 text-xs text-stone-500">
                Yön: {formatWindDirectionTR(derived.currentHour.windDirectionDeg)}
              </p>
            </div>

            <div className="rounded-2xl border border-stone-200 bg-white p-4 shadow-xs">
              <div className="flex items-center gap-1.5 text-[11px] font-bold uppercase text-stone-500">
                <Droplets className="h-3.5 w-3.5 text-blue-600" />
                Bağıl Nem
              </div>
              <p className="mt-1.5 text-2xl font-extrabold text-stone-900">
                %{Math.round(derived.currentHour.humidityPercent)}
              </p>
              <p className="mt-0.5 text-xs text-stone-500">
                Delta-T: {derived.currentEval.deltaT.toLocaleString('tr-TR')}°C (İdeal 2–8°C)
              </p>
            </div>

            <div className="rounded-2xl border border-stone-200 bg-white p-4 shadow-xs">
              <div className="flex items-center gap-1.5 text-[11px] font-bold uppercase text-stone-500">
                <CloudRain className="h-3.5 w-3.5 text-indigo-600" />
                Yağış İhtimali
              </div>
              <p className="mt-1.5 text-2xl font-extrabold text-stone-900">
                %{Math.round(derived.currentHour.precipitationProbability)}
              </p>
              <p className="mt-0.5 text-xs text-stone-500">
                Miktar: {derived.currentHour.precipitationMm.toFixed(1)} mm
              </p>
            </div>

            <div className="col-span-2 rounded-2xl border border-stone-200 bg-white p-4 shadow-xs sm:col-span-1">
              <div className="flex items-center gap-1.5 text-[11px] font-bold uppercase text-stone-500">
                <Sprout className="h-3.5 w-3.5 text-emerald-700" />
                Toprak (0 cm)
              </div>
              <p className="mt-1.5 text-2xl font-extrabold text-emerald-900">
                {derived.currentHour.soilTemperatureC !== undefined
                  ? `${derived.currentHour.soilTemperatureC.toFixed(1)}°C`
                  : '—'}
              </p>
              <p className="mt-0.5 text-xs text-stone-500">Ekim sıcaklığı</p>
            </div>
          </div>

          {/* İlaçlama Uygunluk Uyarı Şeridi + En Uygun 48 Saat Pencereleri + Zirai Don */}
          <SprayingAlertBanner
            evaluation={derived.currentEval}
            bestWindows={derived.bestWindows}
            agriAlerts={derived.agriAlerts}
          />

          {/* 24 Saatlik İlaçlama & Hava Şeridi */}
          <section className="rounded-2xl border border-stone-200 bg-white p-4 shadow-xs sm:p-5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h3 className="text-sm font-bold text-stone-900">
                Önümüzdeki 24 Saat — Saatlik İlaçlama Uygunluğu
              </h3>
              <span className="text-[11px] text-stone-500">
                Gerekçesini görmek için herhangi bir saate tıklayın
              </span>
            </div>
            <div className="mt-3 flex gap-2 overflow-x-auto pb-2">
              {derived.next24Hours.map(({ point, eval: ev }) => {
                const dotCls =
                  ev.status === 'suitable'
                    ? 'bg-emerald-500'
                    : ev.status === 'caution'
                      ? 'bg-amber-500'
                      : 'bg-red-500';
                const hourLabel = new Date(point.time).toLocaleTimeString('tr-TR', {
                  hour: '2-digit',
                  minute: '2-digit',
                });
                const isSelected = selectedHourTime === point.time;
                return (
                  <button
                    key={point.time}
                    type="button"
                    data-testid="hourly-spray-card"
                    aria-pressed={isSelected}
                    onClick={() =>
                      setSelectedHourTime((prev) =>
                        prev === point.time ? null : point.time,
                      )
                    }
                    className={[
                      'flex w-24 shrink-0 flex-col items-center rounded-xl border p-2.5 text-center transition',
                      isSelected
                        ? 'border-emerald-600 bg-emerald-50/70 ring-2 ring-emerald-500/20'
                        : 'border-stone-200 bg-stone-50/70 hover:border-stone-300 hover:bg-stone-100/70',
                    ].join(' ')}
                  >
                    <span className="text-[11px] font-bold text-stone-700">
                      {hourLabel}
                    </span>
                    <span className="mt-1 text-base">
                      {describeWeatherCodeTR(point.weatherCode).emoji}
                    </span>
                    <span className="mt-0.5 text-xs font-extrabold text-stone-900">
                      {Math.round(point.temperatureC)}°C
                    </span>
                    <span className="mt-0.5 text-[10px] text-stone-500">
                      {Math.round(point.windSpeedKmh)} km/s
                    </span>
                    <span className="text-[10px] text-blue-700">
                      Yağış %{Math.round(point.precipitationProbability)}
                    </span>
                    <span className="text-[10px] text-stone-500">
                      Nem %{Math.round(point.humidityPercent)}
                    </span>
                    <span
                      title={`${ev.label}: ${ev.summaryText}`}
                      className={`mt-1.5 h-2.5 w-2.5 rounded-full ${dotCls}`}
                    />
                  </button>
                );
              })}
            </div>

            {selectedHourTime &&
              (() => {
                const match = derived.next24Hours.find(
                  (h) => h.point.time === selectedHourTime,
                );
                if (!match) return null;
                const { point, eval: ev } = match;
                const hourClock = new Date(point.time).toLocaleTimeString('tr-TR', {
                  hour: '2-digit',
                  minute: '2-digit',
                });
                const badgeCls =
                  ev.status === 'suitable'
                    ? 'bg-emerald-100 text-emerald-800 border-emerald-200'
                    : ev.status === 'caution'
                      ? 'bg-amber-100 text-amber-900 border-amber-200'
                      : 'bg-red-100 text-red-800 border-red-200';
                return (
                  <div
                    data-testid="hourly-spray-detail"
                    className="mt-3 rounded-xl border border-stone-200 bg-stone-50/80 p-3 text-xs"
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="font-bold text-stone-900">
                          Saat {hourClock} Değerlendirmesi
                        </span>
                        <span
                          className={`rounded-full border px-2 py-0.5 text-[10px] font-bold ${badgeCls}`}
                        >
                          {ev.label}
                        </span>
                      </div>
                      <span className="text-[11px] font-medium text-stone-600">
                        {point.temperatureC.toFixed(1)}°C • Rüzgar{' '}
                        {Math.round(point.windSpeedKmh)} km/s • Nem %
                        {Math.round(point.humidityPercent)} • Delta-T{' '}
                        {ev.deltaT.toLocaleString('tr-TR')}°C
                      </span>
                    </div>
                    <ul className="mt-1.5 space-y-0.5 text-[11px] text-stone-700">
                      {ev.reasons.map((r, idx) => (
                        <li key={idx}>• {r}</li>
                      ))}
                    </ul>
                  </div>
                );
              })()}
          </section>

          {/* Sezonluk Toplam Yağış (mm) Takibi */}
          {activeTarget.isRealField && (
            <section
              data-testid="seasonal-rainfall-card"
              className="rounded-2xl border border-sky-200 bg-white p-4 shadow-xs sm:p-5"
            >
              <div className="flex flex-col gap-2.5 sm:flex-row sm:items-center sm:justify-between">
                <div>
                  <h3 className="flex items-center gap-2 text-sm font-bold text-stone-900">
                    <CloudRain className="h-4 w-4 text-sky-600" />
                    Sezonluk Toplam Yağış Takibi (mm)
                  </h3>
                  {activeRainfallSeason ? (
                    <p className="mt-0.5 text-xs text-stone-500">
                      {activeRainfallSeason.cropName} ({activeRainfallSeason.seasonLabel}) •{' '}
                      {new Date(activeRainfallSeason.plantingDate).toLocaleDateString('tr-TR')} —{' '}
                      {activeRainfallSeason.status === 'harvested' &&
                      activeRainfallSeason.harvestDate
                        ? new Date(activeRainfallSeason.harvestDate).toLocaleDateString('tr-TR')
                        : 'Bugün'}
                    </p>
                  ) : (
                    <p className="mt-0.5 text-xs text-stone-500">
                      Ekim tarihinden bugüne tarlanın aldığı kümülatif yağış miktarı
                    </p>
                  )}
                </div>

                {fieldSeasons.length > 0 && (
                  <div className="flex flex-wrap items-center gap-2">
                    {fieldSeasons.length > 1 && (
                      <select
                        aria-label="Yağış takibi için sezon seç"
                        value={selectedSeasonId}
                        onChange={(e) => setSelectedSeasonId(e.target.value)}
                        className="h-8 rounded-xl border border-stone-300 bg-white px-2.5 text-xs font-semibold text-stone-700"
                      >
                        {fieldSeasons.map((s) => (
                          <option key={s.id} value={s.id}>
                            {s.seasonLabel} — {s.cropName}
                          </option>
                        ))}
                      </select>
                    )}
                    <button
                      type="button"
                      disabled={rainfallLoading}
                      onClick={() => void loadSeasonalRainfall(true)}
                      aria-label="Sezonluk yağışı yenile"
                      className="inline-flex items-center gap-1 rounded-xl border border-sky-200 bg-sky-50 px-2.5 py-1.5 text-[11px] font-semibold text-sky-800 hover:bg-sky-100 disabled:opacity-50"
                    >
                      <RefreshCw
                        className={[
                          'h-3 w-3',
                          rainfallLoading ? 'animate-spin' : '',
                        ].join(' ')}
                      />
                      Güncelle
                    </button>
                  </div>
                )}
              </div>

              {fieldSeasons.length === 0 ? (
                <p className="mt-3 rounded-xl border border-dashed border-stone-200 bg-stone-50 px-3.5 py-3 text-xs text-stone-500">
                  Bu tarla için ekim tarihinden itibaren toplam yağışı görmek üzere önce bir{' '}
                  <strong>Ekim Dönemi</strong> ekleyin.
                </p>
              ) : rainfallLoading && !rainfallResult ? (
                <div className="mt-3 flex items-center gap-2 text-xs text-stone-500">
                  <Loader2 className="h-4 w-4 animate-spin text-sky-600" />
                  Geçmiş yağış verileri hesaplanıyor...
                </div>
              ) : rainfallError && !rainfallResult ? (
                <p className="mt-3 rounded-xl border border-amber-200 bg-amber-50 px-3 py-2 text-xs text-amber-900">
                  {rainfallError}
                </p>
              ) : rainfallResult ? (
                <div className="mt-3.5 space-y-4">
                  <div className="grid grid-cols-3 gap-2.5">
                    <div className="rounded-xl border border-sky-200 bg-sky-50/70 p-3">
                      <span className="text-[10px] font-bold uppercase text-sky-700">
                        Sezon Toplamı
                      </span>
                      <p
                        data-testid="seasonal-rainfall-total"
                        className="mt-1 text-lg font-extrabold text-sky-950 sm:text-2xl"
                      >
                        {rainfallResult.summary.totalPrecipitationMm.toLocaleString('tr-TR')}{' '}
                        <span className="text-xs font-semibold">mm</span>
                      </p>
                    </div>
                    <div className="rounded-xl border border-stone-200 bg-stone-50 p-3">
                      <span className="text-[10px] font-bold uppercase text-stone-500">
                        Son 30 Gün
                      </span>
                      <p
                        data-testid="seasonal-rainfall-last30"
                        className="mt-1 text-lg font-extrabold text-stone-900 sm:text-2xl"
                      >
                        {rainfallResult.summary.last30DaysMm.toLocaleString('tr-TR')}{' '}
                        <span className="text-xs font-semibold">mm</span>
                      </p>
                    </div>
                    <div className="rounded-xl border border-stone-200 bg-stone-50 p-3">
                      <span className="text-[10px] font-bold uppercase text-stone-500">
                        Yağışlı Gün
                      </span>
                      <p
                        data-testid="seasonal-rainfall-days"
                        className="mt-1 text-lg font-extrabold text-stone-900 sm:text-2xl"
                      >
                        {rainfallResult.summary.rainyDaysCount}{' '}
                        <span className="text-xs font-semibold">gün</span>
                      </p>
                    </div>
                  </div>

                  {rainfallResult.summary.monthlyBreakdown.length > 0 && (
                    <div>
                      <p className="text-[11px] font-bold uppercase text-stone-500">
                        Aylık Yağış Dağılımı
                      </p>
                      <div className="mt-2 space-y-2">
                        {(() => {
                          const maxMonthMm = Math.max(
                            ...rainfallResult.summary.monthlyBreakdown.map(
                              (m) => m.precipitationMm,
                            ),
                            1,
                          );
                          return rainfallResult.summary.monthlyBreakdown.map((m) => {
                            const widthPct =
                              m.precipitationMm > 0
                                ? Math.max(
                                    6,
                                    Math.round((m.precipitationMm / maxMonthMm) * 100),
                                  )
                                : 0;
                            return (
                              <div key={m.monthKey} className="flex items-center gap-3 text-xs">
                                <span className="w-14 shrink-0 font-semibold text-stone-600">
                                  {m.label}
                                </span>
                                <div className="h-2.5 flex-1 overflow-hidden rounded-full bg-stone-100">
                                  <div
                                    className="h-full rounded-full bg-gradient-to-r from-sky-600 to-cyan-400"
                                    style={{ width: `${widthPct}%` }}
                                  />
                                </div>
                                <span className="w-16 shrink-0 text-right font-bold text-sky-900">
                                  {m.precipitationMm.toLocaleString('tr-TR')} mm
                                </span>
                              </div>
                            );
                          });
                        })()}
                      </div>
                    </div>
                  )}

                  {rainfallResult.offlineFallback && (
                    <p className="inline-flex items-center gap-1 text-[11px] text-amber-800">
                      <WifiOff className="h-3.5 w-3.5" />
                      Çevrimdışı mod — son kaydedilen yağış önbelleği gösteriliyor.
                    </p>
                  )}
                </div>
              ) : null}
            </section>
          )}

          {/* 7 Günlük Tarla Hava Tahmini */}
          <section className="overflow-hidden rounded-2xl border border-stone-200 bg-white shadow-xs">
            <div className="border-b border-stone-100 px-4 py-3 sm:px-5">
              <h3 className="text-sm font-bold text-stone-900">
                7 Günlük Tarla Hava Tahmini
              </h3>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full min-w-[480px] text-left text-xs">
                <thead className="border-b border-stone-200 bg-stone-50 text-[11px] font-bold uppercase text-stone-500">
                  <tr>
                    <th className="px-4 py-2.5">Gün</th>
                    <th className="px-4 py-2.5">Durum</th>
                    <th className="px-4 py-2.5">Min / Maks</th>
                    <th className="px-4 py-2.5">Yağış</th>
                    <th className="px-4 py-2.5">Maks. Rüzgar</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-stone-100">
                  {derived.daily.map((day) => {
                    const desc = describeWeatherCodeTR(day.weatherCode);
                    return (
                      <tr key={day.date} className="hover:bg-stone-50/70">
                        <td className="px-4 py-2.5 font-semibold text-stone-800">
                          {new Date(day.date).toLocaleDateString('tr-TR', {
                            weekday: 'short',
                            day: 'numeric',
                            month: 'short',
                          })}
                        </td>
                        <td className="px-4 py-2.5 text-stone-700">
                          {desc.emoji} {desc.label}
                        </td>
                        <td className="px-4 py-2.5 font-bold text-stone-900">
                          <span className="text-sky-700">
                            {Math.round(day.tempMinC)}°
                          </span>{' '}
                          / {Math.round(day.tempMaxC)}°C
                        </td>
                        <td className="px-4 py-2.5 text-stone-700">
                          {day.precipitationSumMm.toFixed(1)} mm (%
                          {Math.round(day.precipitationProbabilityMax)})
                        </td>
                        <td className="px-4 py-2.5 font-semibold text-stone-700">
                          {Math.round(day.windSpeedMaxKmh)} km/s
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </section>
        </>
      )}
    </div>
  );
}
