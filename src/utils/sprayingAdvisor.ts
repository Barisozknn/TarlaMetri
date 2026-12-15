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
}

export interface SprayingWindow {
  startTime: string;
  endTime: string;
  hoursCount: number;
  avgWindKmh: number;
  avgTempC: number;
  maxRainProb: number;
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
 * Belirli bir saat dilimi (ve önümüzdeki 3 saatteki yağış beklentisi) için
 * tarımsal ilaçlama uygunluğunu değerlendirir.
 */
export function evaluateSprayingHour(
  point: HourlyWeatherPoint,
  nextThreeHours: HourlyWeatherPoint[] = [],
): SprayingEvaluation {
  const criticalReasons: string[] = [];
  const cautionReasons: string[] = [];

  // 1. Rüzgar kontrolü (Sürüklenme / drift riski)
  if (point.windSpeedKmh > 18) {
    criticalReasons.push(
      `Rüzgar ${Math.round(point.windSpeedKmh)} km/s — Sürüklenme (drift) riski nedeniyle ilaçlama önerilmez.`,
    );
  } else if (point.windSpeedKmh >= 12) {
    cautionReasons.push(
      `Rüzgar ${Math.round(point.windSpeedKmh)} km/s — Sürüklenme riskine karşı düşük basınç / drift önleyici meme kullanın.`,
    );
  }

  // 2. Anlık ve önümüzdeki 3 saatlik yağış kontrolü (İlacın yıkanma riski)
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

  // 3. Sıcaklık kontrolü (Don / fitotoksisite / buharlaşma)
  if (point.temperatureC < 5) {
    criticalReasons.push(
      `Sıcaklık çok düşük (${point.temperatureC.toFixed(1)}°C) — Soğuk/don stresi nedeniyle ilaçlama uygun değil.`,
    );
  } else if (point.temperatureC > 32) {
    criticalReasons.push(
      `Sıcaklık aşırı yüksek (${point.temperatureC.toFixed(1)}°C) — Buharlaşma ve bitki yanıklığı riski var.`,
    );
  } else if (point.temperatureC < 10) {
    cautionReasons.push(
      `Hava serin (${point.temperatureC.toFixed(1)}°C) — İlaç etkinliği yavaşlayabilir.`,
    );
  } else if (point.temperatureC > 28) {
    cautionReasons.push(
      `Sıcaklık yükseliyor (${point.temperatureC.toFixed(1)}°C) — Buharlaşma riski artıyor.`,
    );
  }

  // 4. Bağıl nem kontrolü
  if (point.humidityPercent < 40) {
    cautionReasons.push(
      `Bağıl nem düşük (%${Math.round(point.humidityPercent)}) — Damlacıklar hızlı buharlaşabilir.`,
    );
  } else if (point.humidityPercent > 85) {
    cautionReasons.push(
      `Bağıl nem çok yüksek (%${Math.round(point.humidityPercent)}) — Çiy / ıslak yaprak riski.`,
    );
  }

  if (criticalReasons.length > 0) {
    return {
      status: 'unsuitable',
      label: 'İlaçlamaya Uygun Değil',
      reasons: [...criticalReasons, ...cautionReasons],
      summaryText: criticalReasons[0],
    };
  }

  if (cautionReasons.length > 0) {
    return {
      status: 'caution',
      label: 'Dikkatli / Sınırda',
      reasons: cautionReasons,
      summaryText: cautionReasons[0],
    };
  }

  return {
    status: 'suitable',
    label: 'İlaçlamaya Uygun',
    reasons: [
      `Rüzgar ${Math.round(point.windSpeedKmh)} km/s, sıcaklık ${point.temperatureC.toFixed(1)}°C ve yağış riski düşük — İlaçlama için ideal.`,
    ],
    summaryText: `Rüzgar ${Math.round(point.windSpeedKmh)} km/s, sıcaklık ${point.temperatureC.toFixed(1)}°C — İlaçlama için ideal.`,
  };
}

/**
 * Önümüzdeki 48 saat içindeki ardışık "suitable" (ilaçlamaya uygun) saatleri
 * en pratik zaman pencereleri halinde gruplar.
 */
export function findBestSprayingWindows(
  hourly: HourlyWeatherPoint[],
  horizonHours = 48,
): SprayingWindow[] {
  const slice = hourly.slice(0, horizonHours);
  const windows: SprayingWindow[] = [];

  let currentGroup: HourlyWeatherPoint[] = [];

  const flushGroup = () => {
    if (currentGroup.length === 0) return;
    const avgWind =
      Math.round(
        (currentGroup.reduce((s, p) => s + p.windSpeedKmh, 0) /
          currentGroup.length) *
          10,
      ) / 10;
    const avgTemp =
      Math.round(
        (currentGroup.reduce((s, p) => s + p.temperatureC, 0) /
          currentGroup.length) *
          10,
      ) / 10;
    const maxRainProb = Math.max(
      ...currentGroup.map((p) => p.precipitationProbability),
    );

    windows.push({
      startTime: currentGroup[0].time,
      endTime: currentGroup[currentGroup.length - 1].time,
      hoursCount: currentGroup.length,
      avgWindKmh: avgWind,
      avgTempC: avgTemp,
      maxRainProb,
    });
    currentGroup = [];
  };

  for (let i = 0; i < slice.length; i++) {
    const point = slice[i];
    const nextThree = hourly.slice(i + 1, i + 4);
    const evalResult = evaluateSprayingHour(point, nextThree);

    if (evalResult.status === 'suitable') {
      currentGroup.push(point);
    } else {
      flushGroup();
    }
  }
  flushGroup();

  return windows;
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
