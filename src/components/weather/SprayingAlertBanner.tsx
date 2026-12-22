import {
  CheckCircle2,
  AlertTriangle,
  OctagonX,
  Clock,
  Snowflake,
  CloudRain,
  Wind,
} from 'lucide-react';
import type {
  AgriculturalWeatherAlert,
  SprayingEvaluation,
  SprayingStatus,
  SprayingWindow,
} from '../../utils/sprayingAdvisor';

interface SprayingAlertBannerProps {
  evaluation: SprayingEvaluation;
  bestWindows: SprayingWindow[];
  agriAlerts: AgriculturalWeatherAlert[];
}

const STATUS_STYLE: Record<
  SprayingStatus,
  {
    container: string;
    badge: string;
    icon: typeof CheckCircle2;
  }
> = {
  suitable: {
    container: 'border-emerald-300 bg-emerald-50 text-emerald-950',
    badge: 'bg-emerald-700 text-white',
    icon: CheckCircle2,
  },
  caution: {
    container: 'border-amber-300 bg-amber-50 text-amber-950',
    badge: 'bg-amber-600 text-white',
    icon: AlertTriangle,
  },
  unsuitable: {
    container: 'border-red-300 bg-red-50 text-red-950',
    badge: 'bg-red-600 text-white',
    icon: OctagonX,
  },
};

function formatWindowRange(startIso: string, endIso: string): string {
  const start = new Date(startIso);
  const end = new Date(endIso);
  // Bitiş saatine 1 saat ekleyerek tam pencere aralığını göster (örn. 06:00 - 09:00)
  const endPlusOne = new Date(end.getTime() + 60 * 60 * 1000);
  const dayLabel = start.toLocaleDateString('tr-TR', {
    weekday: 'short',
    day: 'numeric',
    month: 'short',
  });
  const startClock = start.toLocaleTimeString('tr-TR', {
    hour: '2-digit',
    minute: '2-digit',
  });
  const endClock = endPlusOne.toLocaleTimeString('tr-TR', {
    hour: '2-digit',
    minute: '2-digit',
  });
  return `${dayLabel} ${startClock} – ${endClock}`;
}

export function SprayingAlertBanner({
  evaluation,
  bestWindows,
  agriAlerts,
}: SprayingAlertBannerProps) {
  const style = STATUS_STYLE[evaluation.status];
  const Icon = style.icon;

  return (
    <div className="space-y-3">
      {/* Anlık İlaçlama Uygunluk Kartı */}
      <section
        data-testid="spraying-alert-banner"
        data-spraying-status={evaluation.status}
        className={['rounded-2xl border p-4 shadow-xs sm:p-5', style.container].join(' ')}
      >
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="flex items-start gap-3">
            <div
              className={[
                'flex h-10 w-10 shrink-0 items-center justify-center rounded-xl',
                style.badge,
              ].join(' ')}
            >
              <Icon className="h-5 w-5" aria-hidden="true" />
            </div>
            <div>
              <span
                className={[
                  'inline-flex rounded-full px-2.5 py-0.5 text-[11px] font-bold',
                  style.badge,
                ].join(' ')}
              >
                {evaluation.label}
              </span>
              <p className="mt-1.5 text-sm font-bold leading-snug">
                {evaluation.summaryText}
              </p>
              {evaluation.reasons.length > 1 && (
                <ul className="mt-1.5 space-y-0.5 text-xs opacity-85">
                  {evaluation.reasons.slice(1).map((r, idx) => (
                    <li key={idx}>• {r}</li>
                  ))}
                </ul>
              )}
            </div>
          </div>
        </div>

        {/* Önümüzdeki 48 Saatte En Uygun İlaçlama Saatleri */}
        <div className="mt-4 border-t border-black/10 pt-3">
          {(() => {
            const isCautionFallback =
              bestWindows.length > 0 && bestWindows[0].quality === 'caution';
            return (
              <>
                <p className="flex items-center gap-1.5 text-xs font-bold">
                  <Clock className="h-3.5 w-3.5" aria-hidden="true" />
                  {isCautionFallback
                    ? 'Tam İdeal Pencere Yok — Önümüzdeki 48 Saatte En Uygun Dikkatli (Sınırda) Pencereler'
                    : 'Önümüzdeki 48 Saatte En Uygun İlaçlama Pencereleri'}
                </p>

                {bestWindows.length === 0 ? (
                  <p className="mt-1.5 text-xs opacity-80">
                    Önümüzdeki 48 saat içinde uygun veya dikkatli bir ilaçlama penceresi
                    görünmüyor; rüzgar ve yağış saatlerini aşağıdan kontrol edin.
                  </p>
                ) : (
                  <div
                    data-testid="best-spraying-windows"
                    className="mt-2 grid grid-cols-1 gap-2 sm:grid-cols-2 lg:grid-cols-3"
                  >
                    {bestWindows.slice(0, 3).map((win) => {
                      const isCaution = win.quality === 'caution';
                      return (
                        <div
                          key={win.startTime}
                          className={[
                            'rounded-xl border bg-white/90 px-3 py-2 text-xs text-stone-800 shadow-2xs',
                            isCaution ? 'border-amber-300' : 'border-emerald-200',
                          ].join(' ')}
                        >
                          <p
                            className={[
                              'font-bold',
                              isCaution ? 'text-amber-900' : 'text-emerald-900',
                            ].join(' ')}
                          >
                            {formatWindowRange(win.startTime, win.endTime)}
                          </p>
                          <p className="mt-0.5 text-[11px] text-stone-600">
                            Ort. Rüzgar {win.avgWindKmh} km/s • {win.avgTempC}°C (
                            {win.hoursCount}{' '}
                            {isCaution ? 'saat dikkatli' : 'saat ideal'})
                          </p>
                          {isCaution && win.cautionHint && (
                            <p className="mt-1 line-clamp-2 text-[10px] leading-snug text-amber-800">
                              Not: {win.cautionHint}
                            </p>
                          )}
                        </div>
                      );
                    })}
                  </div>
                )}
              </>
            );
          })()}
        </div>
      </section>

      {/* Zirai Don / Şiddetli Yağış / Fırtına Uyarıları */}
      {agriAlerts.length > 0 && (
        <section
          data-testid="agri-weather-alerts"
          className="space-y-2 rounded-2xl border border-amber-300 bg-amber-50/80 p-4"
        >
          <p className="text-xs font-bold uppercase tracking-wider text-amber-950">
            7 Günlük Zirai Hava Uyarıları
          </p>
          <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
            {agriAlerts.slice(0, 4).map((alert, idx) => (
              <div
                key={`${alert.type}-${alert.date}-${idx}`}
                className={[
                  'flex items-start gap-2.5 rounded-xl border px-3 py-2 text-xs',
                  alert.severity === 'critical'
                    ? 'border-red-200 bg-red-50 text-red-900'
                    : 'border-amber-200 bg-white text-amber-950',
                ].join(' ')}
              >
                {alert.type === 'frost' ? (
                  <Snowflake className="mt-0.5 h-4 w-4 shrink-0 text-sky-600" />
                ) : alert.type === 'heavy_rain' ? (
                  <CloudRain className="mt-0.5 h-4 w-4 shrink-0 text-blue-600" />
                ) : (
                  <Wind className="mt-0.5 h-4 w-4 shrink-0 text-amber-700" />
                )}
                <div>
                  <p className="font-bold">{alert.title}</p>
                  <p className="mt-0.5 text-[11px] opacity-90">{alert.description}</p>
                </div>
              </div>
            ))}
          </div>
        </section>
      )}
    </div>
  );
}
