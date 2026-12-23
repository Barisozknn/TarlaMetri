import { describe, it, expect } from 'vitest';
import type { SoilAnalysis } from '../types';
import {
  buildDetailedSoilComparison,
  compareSoilAnalyses,
  evaluateLime,
  evaluateMicroElement,
  evaluateOrganicMatter,
  evaluatePh,
  evaluatePhosphorus,
  evaluatePotassium,
  evaluateSalinity,
  evaluateSoilAnalysis,
  evaluateSulfur,
  evaluateTotalNitrogen,
} from './soilEvaluator';

describe('soilEvaluator — Türkiye Standartları Toprak Analizi Değerlendirme Testleri', () => {
  it('pH sınır değerlerini doğru sınıflandırır', () => {
    expect(evaluatePh(5.2)).toMatchObject({ level: 'critical', statusLabel: 'Kuvvetli Asit' });
    expect(evaluatePh(6.0)).toMatchObject({ level: 'warning', statusLabel: 'Hafif Asit' });
    expect(evaluatePh(7.1)).toMatchObject({ level: 'ideal', statusLabel: 'İdeal / Nötr' });
    expect(evaluatePh(7.9)).toMatchObject({ level: 'warning', statusLabel: 'Hafif Alkali' });
    expect(evaluatePh(8.3)).toMatchObject({ level: 'warning', statusLabel: 'Hafif Alkali' });
    expect(evaluatePh(8.6)).toMatchObject({ level: 'critical', statusLabel: 'Kuvvetli Alkali' });
  });

  it('Organik Madde (%) sınır değerlerini TAGEM 5 sınıflı standardına göre sınıflandırır', () => {
    expect(evaluateOrganicMatter(0.8)).toMatchObject({ level: 'critical', statusLabel: 'Çok Düşük' });
    expect(evaluateOrganicMatter(1.35)).toMatchObject({ level: 'warning', statusLabel: 'Düşük' });
    expect(evaluateOrganicMatter(2.6)).toMatchObject({ level: 'ideal', statusLabel: 'Orta' });
    expect(evaluateOrganicMatter(3.5)).toMatchObject({ level: 'ideal', statusLabel: 'İyi' });
    expect(evaluateOrganicMatter(4.3)).toMatchObject({ level: 'ideal', statusLabel: 'Yüksek / İdeal' });
  });

  it('Fosfor (P₂O₅) ve Potasyum (K₂O) değerlerini TAGEM / Ülgen & Yurtsever (1995) sınırlarıyla sınıflandırır', () => {
    expect(evaluatePhosphorus(2.2)).toMatchObject({ level: 'critical', statusLabel: 'Çok Düşük' });
    expect(evaluatePhosphorus(4.8)).toMatchObject({ level: 'warning', statusLabel: 'Düşük' });
    expect(evaluatePhosphorus(6.0)).toMatchObject({ level: 'ideal', statusLabel: 'Orta (Bakım Dozu)' });
    expect(evaluatePhosphorus(7.5)).toMatchObject({ level: 'ideal', statusLabel: 'Orta (Bakım Dozu)' });
    expect(evaluatePhosphorus(11.0)).toMatchObject({ level: 'ideal', statusLabel: 'Yüksek' });
    expect(evaluatePhosphorus(14.0)).toMatchObject({ level: 'ideal', statusLabel: 'Çok Yüksek' });

    expect(evaluatePotassium(8)).toMatchObject({ level: 'critical', statusLabel: 'Çok Düşük' });
    expect(evaluatePotassium(15)).toMatchObject({ level: 'warning', statusLabel: 'Düşük' });
    expect(evaluatePotassium(22)).toMatchObject({ level: 'warning', statusLabel: 'Orta' });
    expect(evaluatePotassium(55)).toMatchObject({ level: 'ideal', statusLabel: 'Yeterli / İdeal' });
    expect(evaluatePotassium(105)).toMatchObject({ level: 'ideal', statusLabel: 'Çok Yüksek' });
  });

  it('Kireç (% CaCO₃) ve Tuzluluk (EC) sınır değerlerini doğru sınıflandırır', () => {
    expect(evaluateLime(0.7).level).toBe('ideal');
    expect(evaluateLime(3.2).level).toBe('ideal');
    expect(evaluateLime(11.5).statusLabel).toBe('Kireçli');
    expect(evaluateLime(22.0)).toMatchObject({ level: 'warning', statusLabel: 'Fazla Kireçli' });
    expect(evaluateLime(28.0)).toMatchObject({ level: 'critical', statusLabel: 'Çok Fazla Kireçli' });

    expect(evaluateSalinity(0.9)).toMatchObject({ level: 'ideal', statusLabel: 'Tuzsuz / İdeal' });
    expect(evaluateSalinity(2.8)).toMatchObject({ level: 'warning', statusLabel: 'Hafif Tuzlu' });
    expect(evaluateSalinity(5.5)).toMatchObject({ level: 'critical', statusLabel: 'Tuzlu' });
    expect(evaluateSalinity(9.2)).toMatchObject({ level: 'critical', statusLabel: 'Çok Tuzlu' });
  });

  it('yıllar arası iki toprak analizini karşılaştırıp iyileşme/kötüleşme yönlerini doğru belirler', () => {
    const older: SoilAnalysis = {
      id: 's-2024',
      fieldId: 'f-1',
      analysisDate: '2024-03-10',
      ph: 8.1,
      organicMatterPercent: 1.1,
      phosphorus: 3.5,
      potassium: 40,
      limePercent: 22,
      salinityEc: 1.2,
      createdAt: '2024-03-10T00:00:00Z',
      updatedAt: '2024-03-10T00:00:00Z',
    };

    const newer: SoilAnalysis = {
      id: 's-2026',
      fieldId: 'f-1',
      analysisDate: '2026-03-15',
      ph: 7.4, // 7.0'a yaklaştı -> improved
      organicMatterPercent: 1.85, // arttı -> improved
      phosphorus: 6.2, // arttı -> improved
      potassium: 40, // sabit -> unchanged
      limePercent: 18, // azaldı -> improved
      salinityEc: 2.7, // arttı -> worsened
      createdAt: '2026-03-15T00:00:00Z',
      updatedAt: '2026-03-15T00:00:00Z',
    };

    expect(evaluateSoilAnalysis(newer)).toHaveLength(6);

    const rows = compareSoilAnalyses(older, newer);
    const byKey = new Map(rows.map((r) => [r.key, r]));

    expect(byKey.get('ph')).toMatchObject({ delta: -0.7, trend: 'improved' });
    expect(byKey.get('organicMatterPercent')).toMatchObject({ delta: 0.75, trend: 'improved' });
    expect(byKey.get('phosphorus')).toMatchObject({ delta: 2.7, trend: 'improved' });
    expect(byKey.get('potassium')).toMatchObject({ delta: 0, trend: 'unchanged' });
    expect(byKey.get('limePercent')).toMatchObject({ delta: -4, trend: 'improved' });
    expect(byKey.get('salinityEc')).toMatchObject({ delta: 1.5, trend: 'worsened' });
  });

  it('Lindsay & Norvell (1978) DTPA mikro element kritik sınırlarını doğru değerlendirir', () => {
    expect(evaluateMicroElement('Zn', 0.35)).toMatchObject({
      level: 'critical',
      statusLabel: 'Eksik',
      criticalThresholdPpm: 0.8,
    });
    expect(evaluateMicroElement('Zn', 0.65)).toMatchObject({
      level: 'warning',
      statusLabel: 'Sınırda / Düşük',
    });
    expect(evaluateMicroElement('Zn', 1.2)).toMatchObject({
      level: 'ideal',
      statusLabel: 'Yeterli',
    });

    expect(evaluateMicroElement('Fe', 2.0).level).toBe('critical');
    expect(evaluateMicroElement('Fe', 3.8).level).toBe('warning');
    expect(evaluateMicroElement('Fe', 5.2).level).toBe('ideal');

    expect(evaluateMicroElement('Mn', 0.4).level).toBe('critical');
    expect(evaluateMicroElement('Mn', 0.8).level).toBe('warning');
    expect(evaluateMicroElement('Mn', 2.5).level).toBe('ideal');

    expect(evaluateMicroElement('Cu', 0.15).level).toBe('critical');
    expect(evaluateMicroElement('Cu', 0.4).level).toBe('ideal');

    // Bor (B — Sıcak Su Ekstraksiyonu) ve Kükürt (SO4-S)
    expect(evaluateMicroElement('B', 0.35)).toMatchObject({ level: 'critical', statusLabel: 'Eksik' });
    expect(evaluateMicroElement('B', 0.75)).toMatchObject({ level: 'warning', statusLabel: 'Sınırda / Düşük' });
    expect(evaluateMicroElement('B', 1.6)).toMatchObject({ level: 'ideal', statusLabel: 'Yeterli' });
    expect(evaluateMicroElement('B', 5.8)).toMatchObject({ level: 'critical', statusLabel: 'Yüksek / Toksisite Riski' });

    expect(evaluateSulfur(7.5)).toMatchObject({ level: 'critical', statusLabel: 'Eksik' });
    expect(evaluateSulfur(14.0)).toMatchObject({ level: 'warning', statusLabel: 'Sınırda / Düşük' });
    expect(evaluateSulfur(24.0)).toMatchObject({ level: 'ideal', statusLabel: 'Yeterli' });
  });

  it('Toplam Azot (%) sınıflandırmasını ve ayrıntılı karşılaştırma raporunu (derinlik + mikro element) doğru üretir', () => {
    expect(evaluateTotalNitrogen(0.03)).toMatchObject({ level: 'critical', statusLabel: 'Çok Az' });
    expect(evaluateTotalNitrogen(0.07)).toMatchObject({ level: 'warning', statusLabel: 'Az' });
    expect(evaluateTotalNitrogen(0.14)).toMatchObject({ level: 'ideal', statusLabel: 'Orta' });
    expect(evaluateTotalNitrogen(0.25)).toMatchObject({ level: 'ideal', statusLabel: 'İyi' });

    const older: SoilAnalysis = {
      id: 's-1',
      fieldId: 'f-1',
      analysisDate: '2023-04-01',
      sampleDepthCm: '0-30 cm (Tarla Bitkileri)',
      texture: 'Killi-Tınlı',
      ph: 7.9,
      organicMatterPercent: 1.2,
      nitrogenPercent: 0.06,
      microElements: { Zn: 0.4, Fe: 5.0 },
      createdAt: '2023-04-01T00:00:00Z',
      updatedAt: '2023-04-01T00:00:00Z',
    };

    const newer: SoilAnalysis = {
      id: 's-2',
      fieldId: 'f-1',
      analysisDate: '2026-04-01',
      sampleDepthCm: '30-60 cm (Meyve / Derin Kök)',
      texture: 'Killi',
      ph: 7.3,
      organicMatterPercent: 1.8,
      nitrogenPercent: 0.11,
      microElements: { Zn: 0.95, Fe: 3.2 },
      createdAt: '2026-04-01T00:00:00Z',
      updatedAt: '2026-04-01T00:00:00Z',
    };

    const report = buildDetailedSoilComparison(older, newer);
    expect(report.depthComparison.mismatch).toBe(true);
    expect(report.textureComparison.changed).toBe(true);
    expect(report.daysBetween).toBeGreaterThan(1000);

    const extraByKey = new Map(report.extraRows.map((r) => [r.key, r]));
    expect(extraByKey.get('nitrogenPercent')).toMatchObject({
      trend: 'improved',
      olderStatus: { statusLabel: 'Az' },
      newerStatus: { statusLabel: 'Orta' },
    });
    expect(extraByKey.get('micro_Zn')).toMatchObject({
      trend: 'improved',
      olderStatus: { statusLabel: 'Eksik' },
      newerStatus: { statusLabel: 'Yeterli' },
    });
    expect(extraByKey.get('micro_Fe')).toMatchObject({
      trend: 'worsened',
      olderStatus: { statusLabel: 'Yeterli' },
      newerStatus: { statusLabel: 'Sınırda / Düşük' },
    });

    // pH (+), OM (+), N (+), Zn (+) = 4 improved; Fe (-) = 1 worsened
    expect(report.summary.improvedCount).toBe(4);
    expect(report.summary.worsenedCount).toBe(1);
    expect(report.summary.comparedMetricCount).toBe(5);
  });
});
