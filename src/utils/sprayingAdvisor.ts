export type SprayingStatus = 'suitable' | 'caution' | 'unsuitable';

export interface HourlyWeatherPoint {
  time: string; // ISO: YYYY-MM-DDTHH:mm
  temperatureC: number;
  humidityPercent: number;
  windSpeedKmh: number;
  windDirectionDeg: number;
  precipitationMm: number;
  precipitationProbability: number;
  soilTemperatureC?: number;
  weatherCode: number;
}

export interface DailyWeatherPoint {
  date: string; // YYYY-MM-DD
  weatherCode: number;
  tempMaxC: number;
  tempMinC: number;
  precipitationSumMm: number;
  precipitationProbabilityMax: number;
  windSpeedMaxKmh: number;
}

export interface FieldWeatherForecast {
  fieldId: string;
  latitude: number;
  longitude: number;
  fetchedAt: string;
  hourly: HourlyWeatherPoint[];
  daily: DailyWeatherPoint[];
}

export interface SprayingEvaluation {
  status: SprayingStatus;
  label: string;
  reasons: string[];
  summaryText: string;
  /** GRDC / FAO Delta-T (Kuru − Yaş termometre farkı, °C; ideal 2–8°C) */
  deltaT: number;
  /** Hava sıcaklığı ile çiy noktası arasındaki fark (T − Td, °C; ≤1°C yoğun çiy riski) */
  dewPointSpreadC: number;
}

export interface SprayingWindow {
  startTime: string;
  endTime: string;
  hoursCount: number;
  avgWindKmh: number;
  avgTempC: number;
  maxRainProb: number;
  /** 'ideal' = tamamen yeşil saatler, 'caution' = yeşil saat yoksa yağışsız/rüzgarsız en iyi dikkatli pencereler */
  quality: 'ideal' | 'caution';
  cautionHint?: string;
}

export interface AgriculturalWeatherAlert {
  type: 'frost' | 'heavy_rain' | 'storm';
  severity: 'warning' | 'critical';
  date: string;
  title: string;
  description: string;
}

/**
 * WMO hava kodlarını okunaklı Türkçe açıklamalara çevirir.
 */
export function describeWeatherCodeTR(code: number): { label: string; emoji: string } {
  if (code === 0) return { label: 'Açık', emoji: '☀️' };
  if (code <= 2) return { label: 'Az Bulutlu', emoji: '⛅' };
  if (code === 3) return { label: 'Kapalı / Bulutlu', emoji: '☁️' };
  if (code === 45 || code === 48) return { label: 'Sisli', emoji: '🌫️' };
  if (code >= 51 && code <= 57) return { label: 'Çiseleme', emoji: '🌦️' };
  if (code >= 61 && code <= 67) return { label: 'Yağmurlu', emoji: '🌧️' };
  if (code >= 71 && code <= 77) return { label: 'Kar Yağışlı', emoji: '❄️' };
  if (code >= 80 && code <= 82) return { label: 'Sağanak Yağış', emoji: '🌧️' };
  if (code >= 95) return { label: 'Gök Gürültülü Fırtına', emoji: '⛈️' };
  return { label: 'Değişken', emoji: '🌤️' };
}

export function formatWindDirectionTR(deg: number): string {
  const dirs = ['K', 'KD', 'D', 'GD', 'G', 'GB', 'B', 'KB'];
  const idx = Math.round((((deg % 360) + 360) % 360) / 45) % 8;
  return dirs[idx];
}

/**
 * Stull (2011) ampirik yaş termometre formülü ile Delta-T (T − Tw, °C) hesaplar.
 * Kaynak: Stull, R. (2011), Journal of Applied Meteorology and Climatology, 50(11), 2267–2269;
 * GRDC / FAO Spray Application Delta-T Rehberi (İdeal: 2–8°C, >10°C yüksek buharlaşma).
 */
export function calculateDeltaT(temperatureC: number, humidityPercent: number): number {
  const rh = Math.max(5, Math.min(100, humidityPercent));
  const t = temperatureC;
  const wetBulb =
    t * Math.atan(0.151977 * Math.sqrt(rh + 8.313659)) +
    Math.atan(t + rh) -
    Math.atan(rh - 1.676331) +
    0.00391838 * Math.pow(rh, 1.5) * Math.atan(0.023101 * rh) -
    4.686035;
  return Math.round(Math.max(0, t - wetBulb) * 10) / 10;
}

/**
 * Magnus-Tetens formülüyle çiy noktası sıcaklığını (Td, °C) hesaplar.
 */
export function calculateDewPointC(temperatureC: number, humidityPercent: number): number {
  const rh = Math.max(1, Math.min(100, humidityPercent));
  const a = 17.625;
  const b = 243.04;
  const gamma = Math.log(rh / 100) + (a * temperatureC) / (b + temperatureC);
  const td = (b * gamma) / (a - gamma);
  return Math.round(td * 10) / 10;
}

function extractHourOfDay(isoTime: string): number | null {
  const match = /T(\d{2}):/.exec(isoTime);
  if (!match) return null;
  const h = Number(match[1]);
  return Number.isFinite(h) ? h : null;
}

/**
 * Belirli bir saat dilimi (ve önümüzdeki 3 saatteki yağış beklentisi) için
 * FAO (2001), USDA / ISO 22369, GRDC Delta-T ve BKÜ uygulama esaslarına göre
 * tarımsal ilaçlama uygunluğunu değerlendirir.
 */
export function evaluateSprayingHour(
  point: HourlyWeatherPoint,
  nextThreeHours: HourlyWeatherPoint[] = [],
): SprayingEvaluation {
  const criticalReasons: string[] = [];
  const cautionReasons: string[] = [];

  const deltaT = calculateDeltaT(point.temperatureC, point.humidityPercent);
  const dewPointC = calculateDewPointC(point.temperatureC, point.humidityPercent);
  const dewPointSpreadC =
    Math.round(Math.max(0, point.temperatureC - dewPointC) * 10) / 10;
  const hourOfDay = extractHourOfDay(point.time);
  const isNightOrDawn =
    hourOfDay !== null && (hourOfDay >= 20 || hourOfDay <= 6);

  // 1. Rüzgar kontrolü — FAO (2001) & USDA / ISO 22369: 3–15 km/s ideal, 15–19 dikkatli, >19 uygun değil
  if (point.windSpeedKmh > 19) {
    criticalReasons.push(
      `Rüzgar ${Math.round(point.windSpeedKmh)} km/s — Sürüklenme (drift) riski nedeniyle ilaçlama önerilmez.`,
    );
  } else if (point.windSpeedKmh >= 15) {
    cautionReasons.push(
      `Rüzgar ${Math.round(point.windSpeedKmh)} km/s — 15 km/s üzeri sürüklenme riskine karşı düşük basınç / hava emişli (drift önleyici) meme kullanın.`,
    );
  } else if (point.windSpeedKmh < 2.5 && isNightOrDawn) {
    cautionReasons.push(
      `Çok durgun hava (${point.windSpeedKmh.toFixed(1)} km/s, gece/şafak) — Sıcaklık inversiyonu nedeniyle ince damlacıklar havada asılı kalabilir.`,
    );
  }

  // 2. Anlık ve önümüzdeki 3 saatlik yağış kontrolü (Rainfastness / yıkanma riski)
  if (point.precipitationMm >= 0.2 || point.precipitationProbability >= 40) {
    criticalReasons.push(
      `Yağış riski yüksek (%${Math.round(point.precipitationProbability)}) — İlaç yapraktan yıkanabilir.`,
    );
  } else {
    const rainSoon = nextThreeHours.some(
      (h) => h.precipitationMm >= 0.5 || h.precipitationProbability >= 50,
    );
    if (rainSoon) {
      criticalReasons.push(
        'Önümüzdeki 3 saat içinde yağış beklentisi var — İlaç kuruyamadan yıkanabilir.',
      );
    } else if (point.precipitationProbability >= 20) {
      cautionReasons.push(
        `Hafif yağış ihtimali (%${Math.round(point.precipitationProbability)}) mevcut.`,
      );
    }
  }

  // 3. Sıcaklık kontrolü (FAO 2001 / BKÜ etiket esasları: 8–28°C ideal, 5–8 & 28–32 dikkatli, <5 & >32 uygun değil)
  if (point.temperatureC < 5) {
    criticalReasons.push(
      `Sıcaklık çok düşük (${point.temperatureC.toFixed(1)}°C) — Soğuk/don stresi nedeniyle ilaçlama uygun değil.`,
    );
  } else if (point.temperatureC > 32) {
    criticalReasons.push(
      `Sıcaklık aşırı yüksek (${point.temperatureC.toFixed(1)}°C) — Buharlaşma ve bitki yanıklığı riski var.`,
    );
  } else if (point.temperatureC < 8) {
    cautionReasons.push(
      `Hava serin (${point.temperatureC.toFixed(1)}°C) — Sistemik ot ilaçlarında etkinlik yavaşlayabilir; ürün etiketindeki alt sıcaklığı kontrol edin.`,
    );
  } else if (point.temperatureC > 28) {
    cautionReasons.push(
      `Sıcaklık yükseliyor (${point.temperatureC.toFixed(1)}°C) — Buharlaşma ve fitotoksisite riski artıyor.`,
    );
  }

  // 4. Delta-T (buharlaşma) ve Çiy Noktası (ıslak yaprak) kontrolü — GRDC / FAO Delta-T
  if (deltaT > 10) {
    cautionReasons.push(
      `Yüksek buharlaşma riski (Delta-T ${deltaT.toLocaleString('tr-TR')}°C, nem %${Math.round(point.humidityPercent)}) — Damlacıklar hedefe ulaşmadan buharlaşabilir; iri damla memesi veya serin saat seçin.`,
    );
  } else if (deltaT > 8 || point.humidityPercent < 35) {
    cautionReasons.push(
      `Düşük nem / buharlaşma riski (Delta-T ${deltaT.toLocaleString('tr-TR')}°C, nem %${Math.round(point.humidityPercent)}) — İnce damlacıklar hızlı buharlaşabilir.`,
    );
  } else if (point.humidityPercent >= 93 || dewPointSpreadC <= 1.0) {
    cautionReasons.push(
      `Yoğun çiy / ıslak yaprak riski (nem %${Math.round(point.humidityPercent)}, çiy noktasına ${dewPointSpreadC.toLocaleString('tr-TR')}°C) — Yaprak yüzeyi ıslaksa ilaç akabilir.`,
    );
  }

  if (criticalReasons.length > 0) {
    return {
      status: 'unsuitable',
      label: 'İlaçlamaya Uygun Değil',
      reasons: [...criticalReasons, ...cautionReasons],
      summaryText: criticalReasons[0],
      deltaT,
      dewPointSpreadC,
    };
  }

  if (cautionReasons.length > 0) {
    return {
      status: 'caution',
      label: 'Dikkatli / Sınırda',
      reasons: cautionReasons,
      summaryText: cautionReasons[0],
      deltaT,
      dewPointSpreadC,
    };
  }

  return {
    status: 'suitable',
    label: 'İlaçlamaya Uygun',
    reasons: [
      `Rüzgar ${Math.round(point.windSpeedKmh)} km/s, sıcaklık ${point.temperatureC.toFixed(1)}°C, Delta-T ${deltaT.toLocaleString('tr-TR')}°C ve yağış riski düşük — İlaçlama için ideal.`,
    ],
    summaryText: `Rüzgar ${Math.round(point.windSpeedKmh)} km/s, sıcaklık ${point.temperatureC.toFixed(1)}°C (Delta-T ${deltaT.toLocaleString('tr-TR')}°C) — İlaçlama için ideal.`,
    deltaT,
    dewPointSpreadC,
  };
}

function groupWindowsByStatus(
  evaluated: { point: HourlyWeatherPoint; evalResult: SprayingEvaluation }[],
  targetStatus: 'suitable' | 'caution',
): SprayingWindow[] {
  const windows: SprayingWindow[] = [];
  let currentGroup: { point: HourlyWeatherPoint; evalResult: SprayingEvaluation }[] = [];

  const flushGroup = () => {
    if (currentGroup.length === 0) return;
    const avgWind =
      Math.round(
        (currentGroup.reduce((s, item) => s + item.point.windSpeedKmh, 0) /
          currentGroup.length) *
          10,
      ) / 10;
    const avgTemp =
      Math.round(
        (currentGroup.reduce((s, item) => s + item.point.temperatureC, 0) /
          currentGroup.length) *
          10,
      ) / 10;
    const maxRainProb = Math.max(
      ...currentGroup.map((item) => item.point.precipitationProbability),
    );

    windows.push({
      startTime: currentGroup[0].point.time,
      endTime: currentGroup[currentGroup.length - 1].point.time,
      hoursCount: currentGroup.length,
      avgWindKmh: avgWind,
      avgTempC: avgTemp,
      maxRainProb,
      quality: targetStatus === 'suitable' ? 'ideal' : 'caution',
      cautionHint:
        targetStatus === 'caution'
          ? currentGroup[0].evalResult.summaryText
          : undefined,
    });
    currentGroup = [];
  };

  for (const item of evaluated) {
    if (item.evalResult.status === targetStatus) {
      currentGroup.push(item);
    } else {
      flushGroup();
    }
  }
  flushGroup();

  return windows;
}

/**
 * Önümüzdeki 48 saat içindeki ardışık "suitable" (ilaçlamaya uygun) saatleri
 * pencereler halinde gruplar. Tam ideal pencere yoksa, yağışsız/rüzgarsız
 * en iyi "caution" (dikkatli) pencerelerini gerekçesiyle birlikte yedek olarak döndürür.
 */
export function findBestSprayingWindows(
  hourly: HourlyWeatherPoint[],
  horizonHours = 48,
): SprayingWindow[] {
  const slice = hourly.slice(0, horizonHours);
  const evaluated = slice.map((point, i) => ({
    point,
    evalResult: evaluateSprayingHour(point, hourly.slice(i + 1, i + 4)),
  }));

  const idealWindows = groupWindowsByStatus(evaluated, 'suitable');
  if (idealWindows.length > 0) {
    return idealWindows;
  }

  // Tam yeşil pencere yoksa yağışsız/uygun rüzgarlı en iyi "dikkatli" pencereleri göster
  return groupWindowsByStatus(evaluated, 'caution').sort(
    (a, b) => b.hoursCount - a.hoursCount,
  );
}

/**
 * Önümüzdeki 7 günde zirai don, şiddetli yağış veya fırtına risklerini tarar.
 */
export function detectAgriculturalAlerts(
  daily: DailyWeatherPoint[],
): AgriculturalWeatherAlert[] {
  const alerts: AgriculturalWeatherAlert[] = [];

  for (const day of daily) {
    if (day.tempMinC <= 1) {
      alerts.push({
        type: 'frost',
        severity: day.tempMinC <= -2 ? 'critical' : 'warning',
        date: day.date,
        title: 'Zirai Don Riski',
        description: `${new Date(day.date).toLocaleDateString('tr-TR')} tarihinde en düşük sıcaklık ${day.tempMinC.toFixed(1)}°C bekleniyor.`,
      });
    }
    if (day.precipitationSumMm >= 20) {
      alerts.push({
        type: 'heavy_rain',
        severity: day.precipitationSumMm >= 40 ? 'critical' : 'warning',
        date: day.date,
        title: 'Şiddetli Yağış Uyarısı',
        description: `${new Date(day.date).toLocaleDateString('tr-TR')} tarihinde ${day.precipitationSumMm.toFixed(1)} mm yağış bekleniyor.`,
      });
    }
    if (day.windSpeedMaxKmh >= 40) {
      alerts.push({
        type: 'storm',
        severity: day.windSpeedMaxKmh >= 55 ? 'critical' : 'warning',
        date: day.date,
        title: 'Kuvvetli Rüzgar / Fırtına',
        description: `${new Date(day.date).toLocaleDateString('tr-TR')} tarihinde rüzgar ${Math.round(day.windSpeedMaxKmh)} km/s hıza çıkabilir.`,
      });
    }
  }

  return alerts;
}

/**
 * İlaçlama kaydı notuna tek tıkla eklenebilecek özet hava metni üretir.
 */
export function formatWeatherNoteSnippet(point: HourlyWeatherPoint): string {
  const dir = formatWindDirectionTR(point.windDirectionDeg);
  return `Hava: ${point.temperatureC.toFixed(1)}°C, Rüzgar ${Math.round(point.windSpeedKmh)} km/s (${dir}), Nem %${Math.round(point.humidityPercent)}, Yağış %${Math.round(point.precipitationProbability)}`;
}
