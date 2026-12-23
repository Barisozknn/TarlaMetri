import { describe, it, expect } from 'vitest';
import {
  classifyTextureFromSaturationPercent,
  convertPhosphorusToKgP2O5PerDekar,
  convertPotassiumToKgK2OPerDekar,
  convertSalinityToEceMsCm,
  evaluateAnalysisMetadataWarnings,
} from './soilUnitConverters';

describe('soilUnitConverters — Türkiye Toprak Analizi Birim Dönüştürücü & Kalite Denetimi', () => {
  it('fosfor birimlerini (kg P2O5/da, ppm P2O5, ppm P) doğru çevirir', () => {
    expect(convertPhosphorusToKgP2O5PerDekar(5.4, 'kg_p2o5_da')).toBe(5.4);
    expect(convertPhosphorusToKgP2O5PerDekar(18, 'ppm_p2o5')).toBe(4.5);
    expect(convertPhosphorusToKgP2O5PerDekar(10, 'ppm_p')).toBe(5.73);
  });

  it('potasyum birimlerini (kg K2O/da, ppm K2O, ppm K, meq/100g) doğru çevirir', () => {
    expect(convertPotassiumToKgK2OPerDekar(48, 'kg_k2o_da')).toBe(48);
    expect(convertPotassiumToKgK2OPerDekar(80, 'ppm_k2o')).toBe(20);
    expect(convertPotassiumToKgK2OPerDekar(60, 'ppm_k')).toBe(18.08);
    expect(convertPotassiumToKgK2OPerDekar(0.5, 'meq_100g')).toBe(58.89);
  });

  it('tuzluluk birimlerini (µS/cm, 1:1, 1:2.5, % Toplam Tuz) saturasyon ECe (mS/cm) birimine doğru çevirir', () => {
    expect(convertSalinityToEceMsCm(1.2, 'ece_ms_cm')).toBe(1.2);
    expect(convertSalinityToEceMsCm(650, 'ece_us_cm')).toBe(0.65);
    expect(convertSalinityToEceMsCm(1.5, 'ec_1_1_ms_cm')).toBe(3.0);
    expect(convertSalinityToEceMsCm(1.0, 'ec_1_2_5_ms_cm')).toBe(3.2);
    // TAGEM % Toplam Tuz eşikleri: 0.15% -> 2.0, 0.35% -> 4.0, 0.65% -> 8.0 dS/m
    expect(convertSalinityToEceMsCm(0.04, 'total_salt_percent')).toBe(0.53);
    expect(convertSalinityToEceMsCm(0.15, 'total_salt_percent')).toBe(2.0);
    expect(convertSalinityToEceMsCm(0.35, 'total_salt_percent')).toBe(4.0);
    expect(convertSalinityToEceMsCm(0.65, 'total_salt_percent')).toBe(8.0);
  });

  it('Saturasyon (%) değerinden standart TAGEM toprak bünyesini belirler', () => {
    expect(classifyTextureFromSaturationPercent(25)).toBe('Kumlu');
    expect(classifyTextureFromSaturationPercent(35)).toBe('Kumlu-Tınlı');
    expect(classifyTextureFromSaturationPercent(45)).toBe('Tınlı');
    expect(classifyTextureFromSaturationPercent(58)).toBe('Killi-Tınlı');
    expect(classifyTextureFromSaturationPercent(78)).toBe('Killi');
    expect(classifyTextureFromSaturationPercent(0)).toBeNull();
  });

  it('3 yıldan eski analizlerde ve 30-60 / 60-90 cm alt katman numunelerinde kalite uyarısı üretir', () => {
    const refDate = new Date('2026-12-23T00:00:00Z');
    const freshSurface = evaluateAnalysisMetadataWarnings(
      { analysisDate: '2026-03-10', sampleDepthCm: '0-30 cm (Tarla Bitkileri)' },
      refDate,
    );
    expect(freshSurface).toHaveLength(0);

    const staleSubsoil = evaluateAnalysisMetadataWarnings(
      { analysisDate: '2022-04-01', sampleDepthCm: '30-60 cm (Meyve / Derin Kök)' },
      refDate,
    );
    expect(staleSubsoil.map((w) => w.id)).toEqual(['stale-analysis', 'subsoil-depth']);
  });
});
