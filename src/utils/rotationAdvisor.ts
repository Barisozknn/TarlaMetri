import type { CropSeason } from '../types';

export type RotationFamily =
  | 'cereal'
  | 'corn'
  | 'sunflower'
  | 'beet'
  | 'legume'
  | 'oilseed'
  | 'rice'
  | 'perennial'
  | 'fallow'
  | 'other';

export type RotationRiskLevel = 'danger' | 'warning' | 'good';

export interface RotationAdvice {
  level: RotationRiskLevel;
  badgeLabel: string;
  title: string;
  message: string;
  recommendation?: string;
  consecutiveCount?: number;
}

function normalizeCropName(name: string): string {
  return name.trim().toLocaleLowerCase('tr-TR');
}

/**
 * Ürün adını tarımsal münavebe (ekim nöbeti) ailesine eşler.
 */
export function getCropRotationFamily(cropName: string): RotationFamily {
  const n = normalizeCropName(cropName);
  if (!n) return 'other';

  if (n.includes('nadas')) return 'fallow';

  if (
    n.includes('zeytin') ||
    n.includes('fındık') ||
    n.includes('ceviz') ||
    n.includes('antep') ||
    n.includes('bağ') ||
    n.includes('üzüm') ||
    n.includes('elma') ||
    n.includes('kayısı') ||
    n.includes('kiraz') ||
    n.includes('badem') ||
    n.includes('nar')
  ) {
    return 'perennial';
  }

  if (n.includes('ayçiçeğ') || n.includes('ayciceg')) return 'sunflower';
  if (n.includes('pancar')) return 'beet';
  if (n.includes('mısır') || n.includes('misir')) return 'corn';
  if (n.includes('çeltik') || n.includes('celtik')) return 'rice';

  if (
    n.includes('buğday') ||
    n.includes('bugday') ||
    n.includes('arpa') ||
    n.includes('yulaf') ||
    n.includes('tritikale') ||
    n.includes('çavdar') ||
    n.includes('cavdar')
  ) {
    return 'cereal';
  }

  if (
    n.includes('nohut') ||
    n.includes('mercimek') ||
    n.includes('fasulye') ||
    n.includes('yonca') ||
    n.includes('fiğ') ||
    n.includes('fig') ||
    n.includes('bezelye') ||
    n.includes('bakla') ||
    n.includes('soya')
  ) {
    return 'legume';
  }

  if (n.includes('kanola') || n.includes('pamuk') || n.includes('aspir')) {
    return 'oilseed';
  }

  return 'other';
}

function getStrictCropReason(family: RotationFamily, cropName: string): {
  reason: string;
  recommendation: string;
} {
  switch (family) {
    case 'sunflower':
      return {
        reason:
          'Ayçiçeğinin üst üste ekilmesi orobanş (canavar otu), kök çürüklüğü ve belirgin verim düşüşü riskini artırır.',
        recommendation:
          'Buğday, Arpa veya baklagillerle en az 1 sezon ara bırakarak (2 yıllık tahıl–ayçiçeği ekim nöbeti) ekmeniz önerilir.',
      };
    case 'beet':
      return {
        reason:
          'Şeker Pancarının sık ekilmesi pancar nematodu, rizomani ve kök hastalıklarını hızla artırır.',
        recommendation:
          'Tahıl (Buğday/Arpa) veya baklagil ile münavebe yapıp Şeker Pancarı için en az 3–4 sezon ara vermeniz önerilir.',
      };
    case 'corn':
      return {
        reason:
          'Üst üste Mısır ekimi kök kurdu, yaprak hastalıkları ve gübre ihtiyacını artırarak verimi düşürebilir.',
        recommendation:
          'Buğday, Arpa, Soya veya Baklagil grubu ile ekim nöbeti yapmanız önerilir.',
      };
    case 'legume':
      return {
        reason: `${cropName} ürününün üst üste ekilmesi kök çürüklüğü ve antraknoz gibi toprak kaynaklı hastalık riskini yükseltir.`,
        recommendation:
          'Toprakta biriken azottan yararlanmak için sıradaki sezonda Buğday, Arpa, Tritikale veya Mısır ekmeniz önerilir.',
      };
    case 'oilseed':
      return {
        reason: `${cropName} ürününün üst üste ekilmesi toprak kaynaklı hastalık ve zararlı baskısını artırabilir.`,
        recommendation:
          'Tahıllar (Buğday, Arpa) veya Baklagil grubu ile münavebe uygulamanız önerilir.',
      };
    default:
      return {
        reason: `Aynı ürünün (${cropName}) üst üste ekilmesi toprakta tek yönlü besin tüketimine ve hastalık/zararlı artışına yol açabilir.`,
        recommendation:
          'Mümkünse farklı bir bitki ailesiyle (ör. tahıl, baklagil veya yağlı tohum) münavebe yapmanız önerilir.',
      };
  }
}

/**
 * Bir tarlaya ekilmesi planlanan ürünü, o tarlanın önceki sezonlarıyla
 * karşılaştırarak münavebe (ekim nöbeti) değerlendirmesi üretir.
 */
export function evaluateCropRotation(
  proposedCropName: string,
  previousSeasons: CropSeason[],
): RotationAdvice | null {
  const cleanCrop = proposedCropName.trim();
  if (!cleanCrop) return null;

  const proposedFamily = getCropRotationFamily(cleanCrop);
  if (proposedFamily === 'perennial') return null;

  const sortedHistory = [...previousSeasons]
    .filter((s) => Boolean(s.cropName?.trim()))
    .sort((a, b) => b.plantingDate.localeCompare(a.plantingDate));

  if (sortedHistory.length === 0) return null;

  if (proposedFamily === 'fallow') {
    return {
      level: 'good',
      badgeLabel: 'Toprak Dinlendirme',
      title: 'Nadas ile toprak dinlendirme',
      message:
        'Nadas uygulaması toprağın nem depolamasına ve yabancı ot/hastalık döngüsünün kırılmasına yardımcı olur.',
    };
  }

  const latestSeason = sortedHistory[0];
  const latestName = latestSeason.cropName.trim();
  const latestFamily = getCropRotationFamily(latestName);
  const proposedNorm = normalizeCropName(cleanCrop);

  // Nadas sonrası ekim
  if (latestFamily === 'fallow') {
    return {
      level: 'good',
      badgeLabel: 'Uygun Münavebe',
      title: 'Nadas sonrası uygun ekim',
      message: `Önceki sezon Nadas bırakıldığı için ${cleanCrop} ekimi açısından toprak dinlenmiş ve uygun durumda.`,
    };
  }

  // Aynı ürünün ardışık kaç sezondur ekildiğini say
  let consecutiveSameCrop = 0;
  for (const s of sortedHistory) {
    if (normalizeCropName(s.cropName) === proposedNorm) {
      consecutiveSameCrop += 1;
    } else {
      break;
    }
  }

  // Aynı ürün üst üste ekiliyorsa
  if (consecutiveSameCrop >= 1) {
    const nextYearNum = consecutiveSameCrop + 1;
    if (proposedFamily === 'cereal') {
      if (consecutiveSameCrop >= 2) {
        return {
          level: 'danger',
          badgeLabel: 'Yüksek Risk',
          title: `${nextYearNum}. kez üst üste ${cleanCrop} ekimi`,
          message: `Bu tarlada son ${consecutiveSameCrop} sezondur aralıksız ${latestName} ekilmiş. Uzun süreli tek tip tahıl ekimi kök çürüklüğü, yabancı ot direnci ve verim düşüşüne yol açar.`,
          recommendation:
            'Nohut, Mercimek, Fiğ gibi baklagiller veya Ayçiçeği / Kanola ile ekim nöbeti yapmanız önerilir.',
          consecutiveCount: nextYearNum,
        };
      }
      return {
        level: 'warning',
        badgeLabel: 'Münavebe Uyarısı',
        title: `Üst üste ${cleanCrop} ekimi (${nextYearNum}. sezon)`,
        message: `Önceki sezonda da bu tarlada ${latestName} (${latestSeason.seasonLabel}) ekiliydi. Üst üste aynı tahılın ekilmesi kök hastalıkları ve dar yapraklı yabancı ot baskısını artırabilir.`,
        recommendation:
          'Verim ve toprak sağlığı için Nohut, Mercimek, Fiğ, Ayçiçeği veya Kanola ile münavebe düşünebilirsiniz.',
        consecutiveCount: nextYearNum,
      };
    }

    const strictInfo = getStrictCropReason(proposedFamily, cleanCrop);
    return {
      level: 'danger',
      badgeLabel: 'Yüksek Risk',
      title: `Üst üste ${cleanCrop} ekimi (${nextYearNum}. sezon)`,
      message: strictInfo.reason,
      recommendation: strictInfo.recommendation,
      consecutiveCount: nextYearNum,
    };
  }

  // Şeker Pancarı son 3 sezon içinde tekrarlanıyorsa (arada başka ürün olsa bile)
  // (Ayçiçeği 2 sezonluk tahıl-ayçiçeği münavebesine uygun olduğundan sadece üst üste ekimde uyarılır)
  if (proposedFamily === 'beet') {
    const recentWindow = sortedHistory.slice(0, 3);
    const prevOccurrence = recentWindow.find(
      (s) => getCropRotationFamily(s.cropName) === proposedFamily,
    );
    if (prevOccurrence) {
      const strictInfo = getStrictCropReason(proposedFamily, cleanCrop);
      return {
        level: 'danger',
        badgeLabel: 'Sık Ekim Riski',
        title: `Son 3 sezonda tekrar ${cleanCrop} ekimi`,
        message: `Bu tarlada ${prevOccurrence.seasonLabel} döneminde de ${prevOccurrence.cropName} ekilmiş. ${strictInfo.reason}`,
        recommendation: strictInfo.recommendation,
      };
    }
  }

  // Tahıl üstüne farklı bir tahıl (ör. Buğday -> Arpa / Tritikale)
  if (proposedFamily === 'cereal' && latestFamily === 'cereal') {
    return {
      level: 'warning',
      badgeLabel: 'Tahıl Üstüne Tahıl',
      title: `${latestName} sonrası ${cleanCrop} (Aynı tahıl grubu)`,
      message: `${latestName} ve ${cleanCrop} aynı tahıl ailesindendir. Üst üste tahıl ekimi ortak kök hastalıkları ve yabancı ot sorununu artırabilir.`,
      recommendation:
        'Bir sezon baklagil (Nohut, Mercimek, Fiğ) veya yağlı tohum (Ayçiçeği, Kanola) ekerek tahıl döngüsünü kırmanız verimi destekler.',
    };
  }

  // Baklagil üstüne tahıl/mısır veya tahıl üstüne baklagil -> ideal münavebe!
  if (
    (latestFamily === 'legume' && (proposedFamily === 'cereal' || proposedFamily === 'corn')) ||
    ((latestFamily === 'cereal' || latestFamily === 'corn') && proposedFamily === 'legume')
  ) {
    return {
      level: 'good',
      badgeLabel: 'İdeal Münavebe',
      title: `${latestName} sonrası ${cleanCrop} — Güçlü ekim nöbeti`,
      message:
        latestFamily === 'legume'
          ? `Önceki sezondaki ${latestName} toprağa doğal azot kazandırdığı için ${cleanCrop} verimini ve gübre verimliliğini olumlu etkiler.`
          : `Tahıl sonrası ${cleanCrop} ekimi toprağın azot dengesini yeniler ve hastalık/yabancı ot döngüsünü kırar.`,
    };
  }

  // Farklı bitki aileleri arası geçiş -> uygun münavebe
  if (proposedFamily !== latestFamily && proposedFamily !== 'other' && latestFamily !== 'other') {
    return {
      level: 'good',
      badgeLabel: 'Uygun Münavebe',
      title: `${latestName} sonrası ${cleanCrop} — Uygun ekim nöbeti`,
      message:
        'Farklı bitki aileleri arasında geçiş yapılması toprak verimliliğini korur ve hastalık riskini azaltır.',
    };
  }

  return null;
}

/**
 * Bir tarlanın mevcut sezon geçmişini değerlendirip en son ekim için münavebe
 * durumunu döndürür (Raporlar & İstatistik ekranı için).
 */
export function evaluateRotationHistory(seasons: CropSeason[]): RotationAdvice | null {
  if (seasons.length < 2) return null;
  const sortedNewestFirst = [...seasons].sort((a, b) =>
    b.plantingDate.localeCompare(a.plantingDate),
  );
  const [latest, ...older] = sortedNewestFirst;
  return evaluateCropRotation(latest.cropName, older);
}
