import { describe, it, expect } from 'vitest';
import type { CropSeason } from '../types';
import {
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
    expect(getCropRotationFamily('Zeytin')).toBe('perennial');
    expect(getCropRotationFamily('Nadas')).toBe('fallow');
  });

  it('üst üste Ayçiçeği ekiminde yüksek risk verir, 1 sezon tahıl arası (2 yıllık münavebe) uyarısız onaylanır', () => {
    const prev = [makeSeason('s1', 'Ayçiçeği', '2025-04-10', '2024-2025 Sezonu')];
    const directRepeat = evaluateCropRotation('Ayçiçeği', prev);
    expect(directRepeat?.level).toBe('danger');
    expect(directRepeat?.title).toMatch(/Üst üste Ayçiçeği/i);

    const twoYearRotation = [
      makeSeason('s1', 'Ayçiçeği', '2024-04-10', '2023-2024 Sezonu'),
      makeSeason('s2', 'Buğday', '2025-10-15', '2025-2026 Sezonu'),
    ];
    const rotatedSunflower = evaluateCropRotation('Ayçiçeği', twoYearRotation);
    expect(rotatedSunflower?.level).toBe('good');

    // Şeker Pancarı 3 sezon kuralını korumalı
    const beetWithin3 = [
      makeSeason('b1', 'Şeker Pancarı', '2024-04-10', '2023-2024 Sezonu'),
      makeSeason('b2', 'Buğday', '2025-10-15', '2025-2026 Sezonu'),
    ];
    const frequentBeet = evaluateCropRotation('Şeker Pancarı', beetWithin3);
    expect(frequentBeet?.level).toBe('danger');
    expect(frequentBeet?.badgeLabel).toBe('Sık Ekim Riski');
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
