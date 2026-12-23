import { describe, it, expect } from 'vitest';
import type { CropSeason } from '../types';
import {
  estimatePreviousCropNitrogenCredit,
  evaluateCropRotation,
  evaluateRotationHistory,
  getCropRotationFamily,
} from './rotationAdvisor';

function makeSeason(
  id: string,
  cropName: string,
  plantingDate: string,
  seasonLabel: string,
): CropSeason {
  return {
    id,
    fieldId: 'f-1',
    cropName,
    plantingDate,
    seasonLabel,
    status: 'harvested',
    createdAt: `${plantingDate}T00:00:00Z`,
    updatedAt: `${plantingDate}T00:00:00Z`,
  };
}

describe('rotationAdvisor — Münavebe (Ekim Nöbeti) Değerlendirme Motoru', () => {
  it('ürünleri doğru münavebe ailelerine ayırır', () => {
    expect(getCropRotationFamily('Buğday')).toBe('cereal');
    expect(getCropRotationFamily('Tritikale')).toBe('cereal');
    expect(getCropRotationFamily('Çavdar')).toBe('cereal');
    expect(getCropRotationFamily('Ayçiçeği')).toBe('sunflower');
    expect(getCropRotationFamily('Şeker Pancarı')).toBe('beet');
    expect(getCropRotationFamily('Nohut')).toBe('legume');
    expect(getCropRotationFamily('Kanola')).toBe('brassica');
    expect(getCropRotationFamily('Pamuk')).toBe('cotton');
    expect(getCropRotationFamily('Zeytin')).toBe('perennial');
    expect(getCropRotationFamily('Nadas')).toBe('fallow');
  });

  it('üst üste Ayçiçeği ekiminde yüksek risk, 2 yıllık nöbette sık ekim uyarısı, 3+ yıllık nöbette onay verir', () => {
    const prev = [makeSeason('s1', 'Ayçiçeği', '2025-04-10', '2024-2025 Sezonu')];
    const directRepeat = evaluateCropRotation('Ayçiçeği', prev);
    expect(directRepeat?.level).toBe('danger');
    expect(directRepeat?.title).toMatch(/Üst üste Ayçiçeği/i);

    // 1 sezon tahıl arası (2 yıllık nöbet) -> sahada yaygın ama orobanş/Sclerotinia açısından uyarı
    const twoYearRotation = [
      makeSeason('s1', 'Ayçiçeği', '2024-04-10', '2023-2024 Sezonu'),
      makeSeason('s2', 'Buğday', '2025-10-15', '2025-2026 Sezonu'),
    ];
    const rotatedSunflower = evaluateCropRotation('Ayçiçeği', twoYearRotation);
    expect(rotatedSunflower?.level).toBe('warning');
    expect(rotatedSunflower?.badgeLabel).toBe('Sık Ayçiçeği Uyarısı');

    // 2 sezon farklı ürün arası (3 yıllık nöbet) -> uygun münavebe
    const threeYearRotation = [
      makeSeason('s1', 'Ayçiçeği', '2023-04-10', '2022-2023 Sezonu'),
      makeSeason('s2', 'Buğday', '2024-10-15', '2024-2025 Sezonu'),
      makeSeason('s3', 'Nohut', '2025-03-20', '2025 Sezonu'),
    ];
    expect(evaluateCropRotation('Ayçiçeği', threeYearRotation)?.level).toBe('good');

    // Şeker Pancarı 3 sezon kuralını korumalı
    const beetWithin3 = [
      makeSeason('b1', 'Şeker Pancarı', '2024-04-10', '2023-2024 Sezonu'),
      makeSeason('b2', 'Buğday', '2025-10-15', '2025-2026 Sezonu'),
    ];
    const frequentBeet = evaluateCropRotation('Şeker Pancarı', beetWithin3);
    expect(frequentBeet?.level).toBe('danger');
    expect(frequentBeet?.badgeLabel).toBe('Sık Ekim Riski');
  });

  it('Ayçiçeği ↔ Kanola için Sclerotinia uyarısı, Yonca için çok yıllık devam, Çeltik için 2. yıl uyarı / 3. yıl risk üretir', () => {
    const afterSunflower = [makeSeason('s1', 'Ayçiçeği', '2025-04-10', '2025 Sezonu')];
    const canolaAfterSun = evaluateCropRotation('Kanola', afterSunflower);
    expect(canolaAfterSun?.level).toBe('warning');
    expect(canolaAfterSun?.badgeLabel).toBe('Sclerotinia Riski');

    // Pamuk sonrası Kanola farklı familyalardır -> uygun münavebe
    const afterCotton = [makeSeason('c1', 'Pamuk', '2025-05-01', '2025 Sezonu')];
    expect(evaluateCropRotation('Kanola', afterCotton)?.level).toBe('good');

    // Yonca çok yıllık devamı risk sayılmamalı
    const afterAlfalfa = [makeSeason('a1', 'Yonca', '2024-04-01', '2024 Sezonu')];
    expect(evaluateCropRotation('Yonca', afterAlfalfa)).toMatchObject({
      level: 'good',
      badgeLabel: 'Çok Yıllık Devam',
    });

    // Çeltik 2. yıl monokültür uyarısı, 3. yıl yüksek risk
    const oneRice = [makeSeason('r1', 'Çeltik', '2025-05-10', '2025 Sezonu')];
    expect(evaluateCropRotation('Çeltik', oneRice)?.level).toBe('warning');
    const twoRice = [
      makeSeason('r1', 'Çeltik', '2024-05-10', '2024 Sezonu'),
      makeSeason('r2', 'Çeltik', '2025-05-10', '2025 Sezonu'),
    ];
    expect(evaluateCropRotation('Çeltik', twoRice)?.level).toBe('danger');
  });

  it('baklagil ön bitkisi için bilimsel azot kredisini (Yonca 6, Fiğ 3.5, Nohut 2.5 kg/da N) doğru tahmin eder', () => {
    expect(
      estimatePreviousCropNitrogenCredit([makeSeason('a1', 'Yonca', '2025-04-01', '2025 Sezonu')])
        ?.creditKgPerDekar,
    ).toBe(6.0);
    expect(
      estimatePreviousCropNitrogenCredit([makeSeason('v1', 'Fiğ', '2025-03-01', '2025 Sezonu')])
        ?.creditKgPerDekar,
    ).toBe(3.5);
    expect(
      estimatePreviousCropNitrogenCredit([makeSeason('n1', 'Nohut', '2025-03-20', '2025 Sezonu')])
        ?.creditKgPerDekar,
    ).toBe(2.5);
    expect(
      estimatePreviousCropNitrogenCredit([makeSeason('w1', 'Buğday', '2025-10-15', '2025 Sezonu')]),
    ).toBeNull();
  });

  it('Patates ↔ Domates aynı familya (Solanaceae) riski, Kuru Soğan (allium) ve Korunga/Yem Bezelyesi kurallarını doğru işler', () => {
    expect(getCropRotationFamily('Patates')).toBe('solanaceae');
    expect(getCropRotationFamily('Sanayi Domatesi')).toBe('solanaceae');
    expect(getCropRotationFamily('Kuru Soğan')).toBe('allium');
    expect(getCropRotationFamily('Korunga')).toBe('legume');
    expect(getCropRotationFamily('Yem Bezelyesi')).toBe('legume');

    const afterPotato = [makeSeason('p1', 'Patates', '2025-04-10', '2025 Sezonu')];
    const tomatoAfterPotato = evaluateCropRotation('Sanayi Domatesi', afterPotato);
    expect(tomatoAfterPotato?.level).toBe('danger');
    expect(tomatoAfterPotato?.badgeLabel).toBe('Aynı Familya Riski');

    const afterSainfoin = [makeSeason('k1', 'Korunga', '2024-03-10', '2024 Sezonu')];
    expect(evaluateCropRotation('Korunga', afterSainfoin)?.level).toBe('good');
    expect(
      estimatePreviousCropNitrogenCredit([makeSeason('yb1', 'Yem Bezelyesi', '2025-03-10', '2025 Sezonu')])
        ?.creditKgPerDekar,
    ).toBe(2.5);
  });

  it('üst üste Buğday (2. kez warning, 3. kez danger) ve tahıl üstüne tahıl (warning) uyarısı üretir', () => {
    const oneWheat = [makeSeason('s1', 'Buğday', '2025-10-15', '2025-2026 Sezonu')];
    const secondWheat = evaluateCropRotation('Buğday', oneWheat);
    expect(secondWheat?.level).toBe('warning');
    expect(secondWheat?.consecutiveCount).toBe(2);

    const barleyAfterWheat = evaluateCropRotation('Arpa', oneWheat);
    expect(barleyAfterWheat?.level).toBe('warning');
    expect(barleyAfterWheat?.badgeLabel).toBe('Tahıl Üstüne Tahıl');

    const twoWheats = [
      makeSeason('s1', 'Buğday', '2024-10-15', '2024-2025 Sezonu'),
      makeSeason('s2', 'Buğday', '2025-10-15', '2025-2026 Sezonu'),
    ];
    const thirdWheat = evaluateCropRotation('Buğday', twoWheats);
    expect(thirdWheat?.level).toBe('danger');
    expect(thirdWheat?.consecutiveCount).toBe(3);
  });

  it('baklagil sonrası tahıl veya Nadas sonrası ekimi olumlu değerlendirir; çok yıllıklarda uyarı vermez', () => {
    const chickpeaHistory = [makeSeason('s1', 'Nohut', '2025-03-20', '2024-2025 Sezonu')];
    const wheatAfterChickpea = evaluateCropRotation('Buğday', chickpeaHistory);
    expect(wheatAfterChickpea?.level).toBe('good');
    expect(wheatAfterChickpea?.badgeLabel).toBe('İdeal Münavebe');

    const fallowHistory = [makeSeason('s1', 'Nadas', '2025-03-01', '2024-2025 Sezonu')];
    const afterFallow = evaluateCropRotation('Buğday', fallowHistory);
    expect(afterFallow?.level).toBe('good');

    expect(evaluateCropRotation('Zeytin', chickpeaHistory)).toBeNull();
  });

  it('evaluateRotationHistory bir tarlanın son sezonunu önceki sezonlara göre değerlendirir', () => {
    const history = [
      makeSeason('s1', 'Ayçiçeği', '2024-04-10', '2023-2024 Sezonu'),
      makeSeason('s2', 'Ayçiçeği', '2025-04-12', '2024-2025 Sezonu'),
    ];
    const status = evaluateRotationHistory(history);
    expect(status?.level).toBe('danger');
  });
});
