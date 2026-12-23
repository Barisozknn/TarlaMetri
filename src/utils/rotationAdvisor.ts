import type { CropSeason } from '../types';

export type RotationFamily =
  | 'cereal'
  | 'corn'
  | 'sunflower'
  | 'beet'
  | 'legume'
  | 'brassica'
  | 'cotton'
  | 'solanaceae'
  | 'allium'
  | 'oilseed'
  | 'rice'
  | 'perennial'
  | 'fallow'
  | 'other';

export interface PreviousCropNitrogenCredit {
  previousCropName: string;
  seasonLabel: string;
  /** Önerilen saf azot indirimi (kg/da N) */
  creditKgPerDekar: number;
  /** Bilimsel literatürdeki etki aralığı (kg/da N) */
  rangeKgPerDekar: { min: number; max: number };
  note: string;
  source: string;
}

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
    n.includes('korunga') ||
    n.includes('fiğ') ||
    n.includes('fig') ||
    n.includes('bezelye') ||
    n.includes('bakla') ||
    n.includes('soya')
  ) {
    return 'legume';
  }

  if (n.includes('patates') || n.includes('domates') || n.includes('biber') || n.includes('patlıcan')) {
    return 'solanaceae';
  }

  if (n.includes('soğan') || n.includes('sogan') || n.includes('sarımsak') || n.includes('sarimsak')) {
    return 'allium';
  }

  if (n.includes('kanola') || n.includes('kolza')) {
    return 'brassica';
  }

  if (n.includes('pamuk')) {
    return 'cotton';
  }

  if (n.includes('aspir') || n.includes('susam') || n.includes('keten')) {
    return 'oilseed';
  }

  return 'other';
}

function isAlfalfaCrop(cropName: string): boolean {
  const norm = normalizeCropName(cropName);
  return norm.includes('yonca') || norm.includes('korunga');
}

function getStrictCropReason(family: RotationFamily, cropName: string): {
  reason: string;
  recommendation: string;
} {
  switch (family) {
    case 'sunflower':
      return {
        reason:
          'Ayçiçeğinin üst üste ekilmesi orobanş (canavar otu), mildiyö, Sclerotinia (beyaz çürüklük) ve ciddi verim kaybı riskini artırır.',
        recommendation:
          'Buğday, Arpa veya baklagillerle ideal olarak 3–4 yıllık ekim nöbeti (en az 2 sezon ara) uygulamanız önerilir.',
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
    case 'rice':
      return {
        reason:
          'Uzun süreli aralıksız Çeltik monokültürü kırmızı çeltik, darıcan yabancı ot direnci ve çeltik yanıklığı (Pyricularia) baskısını artırır.',
        recommendation:
          '2–3 sezon çeltik sonrasında tava kurutulup Buğday, Ayçiçeği veya Baklagil ile münavebe yapılması önerilir.',
      };
    case 'brassica':
      return {
        reason: `${cropName} ürününün üst üste ekilmesi Phoma (kök boğazı çürüklüğü) ve Sclerotinia (beyaz çürüklük) riskini ciddi ölçüde yükseltir.`,
        recommendation:
          'Buğday, Arpa veya Mısır ile en az 2–3 yıllık ekim nöbeti uygulamanız önerilir.',
      };
    case 'cotton':
      return {
        reason:
          'Üst üste Pamuk ekimi Verticillium solgunluğu, nematod ve zararlı popülasyonunu hızla artırır.',
        recommendation:
          'Buğday, Mısır veya Soya/Baklagil ile münavebe uygulamanız önerilir.',
      };
    case 'solanaceae':
      return {
        reason: `${cropName} (Patlıcangiller / Solanaceae) ürününün sık ekimi mildiyö (Phytophthora), Verticillium solgunluğu ve patates kist nematodu riskini hızla artırır.`,
        recommendation:
          'Tahıl (Buğday, Arpa), Mısır veya Baklagillerle en az 3–4 yıllık münavebe uygulamanız önerilir.',
      };
    case 'allium':
      return {
        reason: `${cropName} ürününün üst üste ekilmesi beyaz çürüklük (Sclerotium cepivorum) ve soğan nematodu riskini ciddi ölçüde yükseltir.`,
        recommendation:
          'Tahıllar veya Mısır ile en az 3 yıllık ekim nöbeti uygulamanız önerilir.',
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

    // Yonca 4–5 yıl tarlada kalan çok yıllık bir yem baklagilidir
    if (isAlfalfaCrop(cleanCrop) && isAlfalfaCrop(latestName)) {
      return {
        level: 'good',
        badgeLabel: 'Çok Yıllık Devam',
        title: `Yonca çok yıllık tesis devamı (${nextYearNum}. yıl)`,
        message:
          'Yonca 4–5 yıl boyunca aynı tarlada biçilen çok yıllık bir yem bitkisidir. Mevcut tesisin devamı münavebe riski oluşturmaz; tesis ömrü dolduğunda tahıl veya mısır ile değiştirilmesi idealdir.',
        consecutiveCount: nextYearNum,
      };
    }

    // Çeltik: tava sisteminde 2. yıl uyarı, 3+ yıl yüksek risk
    if (proposedFamily === 'rice') {
      if (consecutiveSameCrop >= 2) {
        const riceInfo = getStrictCropReason('rice', cleanCrop);
        return {
          level: 'danger',
          badgeLabel: 'Yüksek Risk',
          title: `${nextYearNum}. kez üst üste Çeltik ekimi`,
          message: `Bu tarlada son ${consecutiveSameCrop} sezondur aralıksız Çeltik ekilmiş. ${riceInfo.reason}`,
          recommendation: riceInfo.recommendation,
          consecutiveCount: nextYearNum,
        };
      }
      return {
        level: 'warning',
        badgeLabel: 'Monokültür Uyarısı',
        title: `Üst üste Çeltik ekimi (${nextYearNum}. sezon)`,
        message: `Önceki sezonda da bu tarlada ${latestName} (${latestSeason.seasonLabel}) ekiliydi. Çeltik tavalarda 2 yıl üst üste yetiştirilebilse de kırmızı çeltik ve darıcan yabancı ot baskısı yakından izlenmelidir.`,
        recommendation:
          '2–3 sezon sonrasında tavayı kurutup Buğday veya Ayçiçeği ile münavebe yapmanız verimi korur.',
        consecutiveCount: nextYearNum,
      };
    }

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

  // Ayçiçeği ↔ Kanola peş peşe ekimi: ortak Sclerotinia (beyaz çürüklük) konukçusu!
  if (
    (proposedFamily === 'sunflower' && latestFamily === 'brassica') ||
    (proposedFamily === 'brassica' && latestFamily === 'sunflower')
  ) {
    return {
      level: 'warning',
      badgeLabel: 'Sclerotinia Riski',
      title: `${latestName} sonrası ${cleanCrop} — Ortak Hastalık Riski`,
      message: `${latestName} ve ${cleanCrop} farklı familyalardan olsa da her ikisi de beyaz çürüklük (Sclerotinia sclerotiorum) hastalığının ana konukçusudur; peş peşe ekilmeleri hastalık baskısını yükseltir.`,
      recommendation:
        'Ayçiçeği ile Kanola arasına en az 1–2 sezon tahıl (Buğday/Arpa) veya Mısır koymanız önerilir.',
    };
  }

  // Şeker Pancarı son 3 sezon içinde tekrarlanıyorsa (arada başka ürün olsa bile) -> yüksek risk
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

  // Ayçiçeği son 2 sezon içinde tekrarlanıyorsa (2 yıllık tahıl–ayçiçeği nöbeti) -> uyarı (ideal 3–4 yıl)
  if (proposedFamily === 'sunflower') {
    const recentWindow = sortedHistory.slice(0, 2);
    const prevOccurrence = recentWindow.find(
      (s) => getCropRotationFamily(s.cropName) === 'sunflower',
    );
    if (prevOccurrence) {
      return {
        level: 'warning',
        badgeLabel: 'Sık Ayçiçeği Uyarısı',
        title: `Son 2 sezonda tekrar Ayçiçeği ekimi (${prevOccurrence.seasonLabel})`,
        message: `Bu tarlada ${prevOccurrence.seasonLabel} döneminde de ${prevOccurrence.cropName} ekilmiş. 2 yıllık tahıl–ayçiçeği nöbeti sahada yaygın olsa da orobanş, mildiyö ve Sclerotinia riskini azaltmak için ideal ara 3–4 yıldır.`,
        recommendation:
          'Mümkünse orobanşa dayanıklı çeşit tercih edin veya araya bir sezon daha tahıl/baklagil ekleyin.',
      };
    }
  }

  // Patlıcangiller (Patates ↔ Domates) ortak familya uyarısı
  if (proposedFamily === 'solanaceae' && latestFamily === 'solanaceae') {
    return {
      level: 'danger',
      badgeLabel: 'Aynı Familya Riski',
      title: `${latestName} sonrası ${cleanCrop} (Solanaceae)`,
      message: `${latestName} ve ${cleanCrop} aynı familyadan (Patlıcangiller) olduğu için ortak toprak kaynaklı hastalık (Verticillium, Fusarium, Phytophthora) ve nematod baskısı çok yüksektir.`,
      recommendation:
        'Patates ve Domates arasına en az 2–3 sezon tahıl (Buğday, Arpa) veya Mısır koymanız önerilir.',
    };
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
 * Bir tarlanın önceki sezonuna bakarak baklagil ön bitkisinin toprağa bıraktığı
 * tahmini biyolojik azot kredisini (kg/da saf N) hesaplar.
 * Kaynak: TAGEM / Ülgen & Yurtsever (1995) & FAO Baklagil Münavebe Azot Kredisi Esasları.
 */
export function estimatePreviousCropNitrogenCredit(
  seasons: CropSeason[],
  activeSeasonId?: string,
): PreviousCropNitrogenCredit | null {
  const sortedNewestFirst = [...seasons]
    .filter((s) => Boolean(s.cropName?.trim()))
    .sort((a, b) => b.plantingDate.localeCompare(a.plantingDate));

  if (sortedNewestFirst.length === 0) return null;

  let precedingSeason: CropSeason | undefined;
  if (activeSeasonId) {
    const activeIdx = sortedNewestFirst.findIndex((s) => s.id === activeSeasonId);
    if (activeIdx >= 0) {
      precedingSeason = sortedNewestFirst[activeIdx + 1];
    } else {
      precedingSeason = sortedNewestFirst.find((s) => s.status === 'harvested');
    }
  } else {
    // Planlama modunda en son sezon (aktif veya hasat edilmiş) ön bitkidir
    precedingSeason = sortedNewestFirst[0];
  }

  if (!precedingSeason) return null;
  const prevName = precedingSeason.cropName.trim();
  const prevFamily = getCropRotationFamily(prevName);
  if (prevFamily !== 'legume') return null;

  const norm = normalizeCropName(prevName);
  if (norm.includes('yonca')) {
    return {
      previousCropName: prevName,
      seasonLabel: precedingSeason.seasonLabel,
      creditKgPerDekar: 6.0,
      rangeKgPerDekar: { min: 5, max: 8 },
      note: `Önceki sezon (${precedingSeason.seasonLabel}) Yonca bozumu toprağa yüksek organik azot (5–8 kg/da N) bıraktığından azot tavsiyesinden 6 kg/da saf N düşülmüştür.`,
      source: 'TAGEM / FAO Münavebe Azot Kredisi',
    };
  }
  if (norm.includes('fiğ') || norm.includes('fig')) {
    return {
      previousCropName: prevName,
      seasonLabel: precedingSeason.seasonLabel,
      creditKgPerDekar: 3.5,
      rangeKgPerDekar: { min: 3, max: 5 },
      note: `Önceki sezon (${precedingSeason.seasonLabel}) ${prevName} baklagil artığı toprağa biyolojik azot (3–5 kg/da N) kazandırdığından azot tavsiyesinden 3,5 kg/da saf N düşülmüştür.`,
      source: 'TAGEM / FAO Münavebe Azot Kredisi',
    };
  }

  // Tanelik baklagiller (Nohut, Mercimek, Soya, Fasulye, Bezelye, Bakla)
  return {
    previousCropName: prevName,
    seasonLabel: precedingSeason.seasonLabel,
    creditKgPerDekar: 2.5,
    rangeKgPerDekar: { min: 2, max: 3 },
    note: `Önceki sezon (${precedingSeason.seasonLabel}) ${prevName} baklagil ekimi toprağa kalıntı azot (2–3 kg/da N) bıraktığından azot tavsiyesinden 2,5 kg/da saf N düşülmüştür.`,
    source: 'TAGEM / FAO Münavebe Azot Kredisi',
  };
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
