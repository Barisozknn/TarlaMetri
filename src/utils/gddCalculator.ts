export interface DailyClimatePoint {
  date: string; // YYYY-MM-DD
  precipitationMm: number;
  tempMaxC?: number;
  tempMinC?: number;
  et0Mm?: number;
}

export interface GddGrowthStage {
  id: string;
  label: string;
  minGdd: number;
  maxGdd: number;
  fieldTip: string;
}

export interface CropGddProfile {
  id: string;
  label: string;
  keywords: string[];
  baseTempC: number;
  upperTempC: number;
  maturityGdd: number;
  reference: string;
  stages: GddGrowthStage[];
}

export interface CumulativeGddPoint {
  date: string;
  dailyGdd: number;
  cumulativeGdd: number;
  cumulativeRainMm: number;
}

export interface SeasonalGddReport {
  cropName: string;
  profile: CropGddProfile;
  isFallbackProfile: boolean;
  totalGdd: number;
  daysWithTempData: number;
  totalDays: number;
  progressPercent: number;
  currentStage: GddGrowthStage;
  nextStage: GddGrowthStage | null;
  gddToNextStage: number | null;
  gddToMaturity: number;
  recentDailyGddAvg: number;
  estimatedDaysToMaturity: number | null;
  isDormantOrSlow: boolean;
  monthlyGdd: { monthKey: string; gdd: number }[];
  cumulativeSeries: CumulativeGddPoint[];
}

export const CROP_GDD_PROFILES: CropGddProfile[] = [
  {
    id: 'bugday',
    label: 'Buğday',
    keywords: ['buğday', 'bugday', 'ekmeklik', 'makarnalık', 'makarnalik'],
    baseTempC: 0,
    upperTempC: 30,
    maturityGdd: 2050,
    reference: 'Miller et al. (2001) / Zadoks Fenoloji Ölçeği',
    stages: [
      {
        id: 'cikis',
        label: 'Çimlenme & Çıkış',
        minGdd: 0,
        maxGdd: 160,
        fieldTip: 'Çıkış sıklığını ve tarla homojenliğini kontrol edin; göllenme olan alanları gözleyin.',
      },
      {
        id: 'kardeslenme',
        label: 'Kardeşlenme',
        minGdd: 160,
        maxGdd: 500,
        fieldTip: '1. üst azotlu gübreleme (kardeşlenme gübresi) ve yabancı ot kontrolü için uygun dönem.',
      },
      {
        id: 'sapa-kalkma',
        label: 'Sapa Kalkma & Gebe',
        minGdd: 500,
        maxGdd: 950,
        fieldTip: '2. üst azot uygulaması ve pas/septorya gibi yaprak hastalıklarına karşı erken tarama dönemi.',
      },
      {
        id: 'basaklanma',
        label: 'Başaklanma & Çiçeklenme',
        minGdd: 950,
        maxGdd: 1380,
        fieldTip: 'Su ve sıcaklık stresine en hassas dönem; süne/kımıl ve başak yanıklığı takibi kritik.',
      },
      {
        id: 'tane-dolumu',
        label: 'Süt & Hamur Olum',
        minGdd: 1380,
        maxGdd: 1820,
        fieldTip: 'Tane iriliği ve hektolitre ağırlığı bu evrede şekillenir; sulu tarımda son sulama zamanlamasını kontrol edin.',
      },
      {
        id: 'hasat',
        label: 'Sarı Olum & Hasat Olgunluğu',
        minGdd: 1820,
        maxGdd: 2050,
        fieldTip: 'Tane nemi %12–14 bandına indiğinde biçerdöver ayarıyla hasada geçin.',
      },
    ],
  },
  {
    id: 'arpa',
    label: 'Arpa',
    keywords: ['arpa'],
    baseTempC: 0,
    upperTempC: 30,
    maturityGdd: 1800,
    reference: 'Miller et al. (2001) / Zadoks Ölçeği',
    stages: [
      {
        id: 'cikis',
        label: 'Çıkış',
        minGdd: 0,
        maxGdd: 140,
        fieldTip: 'Erken çıkış homojenliğini ve toprak kaymak tabakasını kontrol edin.',
      },
      {
        id: 'kardeslenme',
        label: 'Kardeşlenme',
        minGdd: 140,
        maxGdd: 430,
        fieldTip: 'Üst gübreleme ve yabancı ot mücadelesi dönemi; yatmaya karşı aşırı azottan kaçının.',
      },
      {
        id: 'sapa-kalkma',
        label: 'Sapa Kalkma',
        minGdd: 430,
        maxGdd: 820,
        fieldTip: 'Arpa yaprak lekesi ve külleme açısından tarla içi kontrol yapın.',
      },
      {
        id: 'basaklanma',
        label: 'Başaklanma & Çiçeklenme',
        minGdd: 820,
        maxGdd: 1200,
        fieldTip: 'Kılçık çıkışı ve tozlaşma evresi; sulu üretimde nem açığı bırakılmamalı.',
      },
      {
        id: 'tane-dolumu',
        label: 'Tane Dolumu',
        minGdd: 1200,
        maxGdd: 1600,
        fieldTip: 'Tane dolumu hızla ilerler; yatma ve aşırı sıcak dalgalarına karşı takip edin.',
      },
      {
        id: 'hasat',
        label: 'Hasat Olgunluğu',
        minGdd: 1600,
        maxGdd: 1800,
        fieldTip: 'Buğdaydan 10–15 gün erken olgunlaşır; başak kırılmasına karşı hasadı geciktirmeyin.',
      },
    ],
  },
  {
    id: 'yulaf-cavdar',
    label: 'Yulaf / Çavdar / Tritikale',
    keywords: ['yulaf', 'çavdar', 'cavdar', 'tritikale'],
    baseTempC: 0,
    upperTempC: 30,
    maturityGdd: 1950,
    reference: 'FAO / Serin İklim Tahılları Fenoloji Standardı',
    stages: [
      {
        id: 'cikis',
        label: 'Çıkış',
        minGdd: 0,
        maxGdd: 150,
        fieldTip: 'Çıkış sıklığını ve erken sezon tarla sağlığını gözleyin.',
      },
      {
        id: 'kardeslenme',
        label: 'Kardeşlenme',
        minGdd: 150,
        maxGdd: 480,
        fieldTip: 'Üst azot ve yabancı ot kontrolü için uygun dönem.',
      },
      {
        id: 'sapa-kalkma',
        label: 'Sapa Kalkma',
        minGdd: 480,
        maxGdd: 900,
        fieldTip: 'Bitki boylanması hızlanır; yaprak sağlığını izleyin.',
      },
      {
        id: 'basaklanma',
        label: 'Başaklanma / Salkım Çıkışı',
        minGdd: 900,
        maxGdd: 1320,
        fieldTip: 'Ot/silaj amaçlı üretimde süt olum başlangıcı en yüksek besin değerini verir.',
      },
      {
        id: 'tane-dolumu',
        label: 'Tane Dolumu',
        minGdd: 1320,
        maxGdd: 1740,
        fieldTip: 'Tane gelişimini ve olası dökülme riskini takip edin.',
      },
      {
        id: 'hasat',
        label: 'Hasat Olgunluğu',
        minGdd: 1740,
        maxGdd: 1950,
        fieldTip: 'Tane nemi uygun düzeye indiğinde hasada geçin.',
      },
    ],
  },
  {
    id: 'misir-silaj',
    label: 'Silajlık Mısır',
    keywords: ['silajlık mısır', 'silajlik misir', 'silaj'],
    baseTempC: 10,
    upperTempC: 30,
    maturityGdd: 1180,
    reference: 'USDA / Abendroth et al. (2011) Mısır GDD (10/30°C)',
    stages: [
      {
        id: 'cikis',
        label: 'Çıkış (VE)',
        minGdd: 0,
        maxGdd: 75,
        fieldTip: 'Sıra üzeri çıkış düzenini ve toprak altı zararlılarını kontrol edin.',
      },
      {
        id: 'yapraklanma',
        label: 'Yaprak Gelişimi (V4–V8)',
        minGdd: 75,
        maxGdd: 340,
        fieldTip: 'Ara çapa, boğaz doldurma ve üst azotlu gübreleme dönemi.',
      },
      {
        id: 'boylanma',
        label: 'Hızlı Boylanma (V10–VT)',
        minGdd: 340,
        maxGdd: 650,
        fieldTip: 'Su ve azot tüketimi hızla artar; sulama aralıklarını sıklaştırın.',
      },
      {
        id: 'ciceklenme',
        label: 'Tepe & Koçan Püskülü (R1)',
        minGdd: 650,
        maxGdd: 830,
        fieldTip: 'Tozlaşma döneminde su stresi silaj nişasta oranını ciddi düşürür.',
      },
      {
        id: 'silaj-hasat',
        label: 'Süt Çizgisi & Silaj Hasadı (R5)',
        minGdd: 830,
        maxGdd: 1180,
        fieldTip: 'Kuru madde %32–35 (tane süt çizgisi %50) olduğunda silaj biçimi idealdir.',
      },
    ],
  },
  {
    id: 'misir',
    label: 'Mısır (Dane)',
    keywords: ['mısır', 'misir'],
    baseTempC: 10,
    upperTempC: 30,
    maturityGdd: 1450,
    reference: 'USDA / Abendroth et al. (2011) Mısır GDD (10/30°C)',
    stages: [
      {
        id: 'cikis',
        label: 'Çıkış (VE)',
        minGdd: 0,
        maxGdd: 80,
        fieldTip: 'Çıkış eşitliğini ve bozkurt/telkurdu zararını kontrol edin.',
      },
      {
        id: 'yapraklanma',
        label: 'Yapraklanma (V6–V8)',
        minGdd: 80,
        maxGdd: 360,
        fieldTip: 'Koçan taslağı oluşur; üst azot uygulaması, çapa ve yabancı ot kontrolü kritik.',
      },
      {
        id: 'boylanma',
        label: 'Hızlı Boylanma (V10–VT)',
        minGdd: 360,
        maxGdd: 700,
        fieldTip: 'Su tüketimi pik seviyeye yaklaşır; mısır kurdu takibini ihmal etmeyin.',
      },
      {
        id: 'ciceklenme',
        label: 'Tepe & Koçan Püskülü (R1)',
        minGdd: 700,
        maxGdd: 900,
        fieldTip: 'En kritik su dönemi! Bu evredeki kuraklık koçan ucunda boş tane oluşturur.',
      },
      {
        id: 'tane-dolumu',
        label: 'Süt & Hamur Olum (R3–R5)',
        minGdd: 900,
        maxGdd: 1260,
        fieldTip: 'Nişasta birikimi devam eder; erken sulama kesiminden kaçının.',
      },
      {
        id: 'hasat',
        label: 'Fizyolojik Olgunluk (R6)',
        minGdd: 1260,
        maxGdd: 1450,
        fieldTip: 'Siyah tabaka oluşumu sonrası dane nemi uygun düzeye indiğinde hasat edilir.',
      },
    ],
  },
  {
    id: 'aycicegi',
    label: 'Ayçiçeği',
    keywords: ['ayçiçeği', 'aycicegi', 'ayçiçek', 'aycicek'],
    baseTempC: 8,
    upperTempC: 30,
    maturityGdd: 1550,
    reference: 'Schneiter & Miller (1981) Ayçiçeği Fenolojisi',
    stages: [
      {
        id: 'cikis',
        label: 'Çıkış (VE)',
        minGdd: 0,
        maxGdd: 110,
        fieldTip: 'Çıkış sıklığını ve erken dönem kuş/kesici kurt zararını izleyin.',
      },
      {
        id: 'yaprak',
        label: 'Yaprak Gelişimi (V4–V12)',
        minGdd: 110,
        maxGdd: 480,
        fieldTip: 'Ara çapa, yabancı ot temizliği ve üst gübreleme için en uygun aralık.',
      },
      {
        id: 'tabla',
        label: 'Tabla Oluşumu (R1–R3)',
        minGdd: 480,
        maxGdd: 820,
        fieldTip: 'Bor eksikliği belirtileri ve orobanş takibi; sulu tarımda 1. kritik sulama.',
      },
      {
        id: 'ciceklenme',
        label: 'Çiçeklenme (R5)',
        minGdd: 820,
        maxGdd: 1080,
        fieldTip: 'Arı tozlaşması için ilaçlamadan kaçının; su stresi yağ oranını doğrudan düşürür.',
      },
      {
        id: 'dolum',
        label: 'Tane & Yağ Dolumu (R6–R8)',
        minGdd: 1080,
        maxGdd: 1380,
        fieldTip: 'Tabla arkası sararmaya başlar; mildiyö ve tabla çürüklüğünü gözleyin.',
      },
      {
        id: 'hasat',
        label: 'Fizyolojik Olgunluk & Hasat (R9)',
        minGdd: 1380,
        maxGdd: 1550,
        fieldTip: 'Tabla arkası kahverengileşip nem %9–11 bandına indiğinde hasat edilir.',
      },
    ],
  },
  {
    id: 'kanola',
    label: 'Kanola (Kolza)',
    keywords: ['kanola', 'kolza'],
    baseTempC: 5,
    upperTempC: 30,
    maturityGdd: 1500,
    reference: 'BBCH Kanola / Kolza Gelişim Ölçeği',
    stages: [
      {
        id: 'cikis',
        label: 'Çıkış',
        minGdd: 0,
        maxGdd: 110,
        fieldTip: 'Toprak pireleri ve çıkış yoğunluğunu kontrol edin.',
      },
      {
        id: 'rozet',
        label: 'Rozet Dönemi',
        minGdd: 110,
        maxGdd: 420,
        fieldTip: 'Kışa 6–8 yapraklı sağlıklı rozetle girmesi verim için belirleyicidir.',
      },
      {
        id: 'sapa-kalkma',
        label: 'Sapa Kalkma & Tomurcuklanma',
        minGdd: 420,
        maxGdd: 720,
        fieldTip: 'Azot + kükürt üst gübrelemesi ve bor takviyesi için kritik dönem.',
      },
      {
        id: 'ciceklenme',
        label: 'Çiçeklenme',
        minGdd: 720,
        maxGdd: 1020,
        fieldTip: 'Çiçek böceği takibi yapın; arı sağlığı için gündüz ilaçlamadan kaçının.',
      },
      {
        id: 'kapsul',
        label: 'Kapsül (Harnup) Dolumu',
        minGdd: 1020,
        maxGdd: 1350,
        fieldTip: 'Kapsül dolumunda su açığı ve yaprak biti popülasyonunu izleyin.',
      },
      {
        id: 'hasat',
        label: 'Hasat Olgunluğu',
        minGdd: 1350,
        maxGdd: 1500,
        fieldTip: 'Kapsül çatlaması ve tane dökülmesini önlemek için sabah serinliğinde hasat önerilir.',
      },
    ],
  },
  {
    id: 'celtik',
    label: 'Çeltik (Pirinç)',
    keywords: ['çeltik', 'celtik', 'pirinç', 'pirinc'],
    baseTempC: 10,
    upperTempC: 35,
    maturityGdd: 1650,
    reference: 'IRRI / FAO Çeltik Fenoloji Standardı',
    stages: [
      {
        id: 'cikis',
        label: 'Çimlenme & Çıkış',
        minGdd: 0,
        maxGdd: 140,
        fieldTip: 'Tava su derinliğini fide boğulmayacak seviyede dengede tutun.',
      },
      {
        id: 'kardeslenme',
        label: 'Kardeşlenme',
        minGdd: 140,
        maxGdd: 550,
        fieldTip: 'Darıcan/yabancı ot mücadelesi ve 1. üst azot uygulaması dönemi.',
      },
      {
        id: 'salkim-baslangic',
        label: 'Sapa Kalkma & Salkım Başlangıcı',
        minGdd: 550,
        maxGdd: 950,
        fieldTip: '2. üst azot uygulaması ve çeltik yanıklığına karşı koruyucu gözlem.',
      },
      {
        id: 'ciceklenme',
        label: 'Salkım Çıkışı & Çiçeklenme',
        minGdd: 950,
        maxGdd: 1220,
        fieldTip: 'Gece soğumaları (<15°C) ve aşırı sıcaklar kısır dane riskini artırır; su seviyesini koruyun.',
      },
      {
        id: 'dolum',
        label: 'Tane Dolumu',
        minGdd: 1220,
        maxGdd: 1500,
        fieldTip: 'Sarı olum başlangıcında tavalardan su kesim zamanlamasını planlayın.',
      },
      {
        id: 'hasat',
        label: 'Hasat Olgunluğu',
        minGdd: 1500,
        maxGdd: 1650,
        fieldTip: 'Dane nemi %20–22 aralığındayken kırık oranını azaltmak için hasat edilir.',
      },
    ],
  },
  {
    id: 'seker-pancari',
    label: 'Şeker Pancarı',
    keywords: ['şeker pancarı', 'seker pancari', 'pancar'],
    baseTempC: 3,
    upperTempC: 30,
    maturityGdd: 2400,
    reference: 'FAO / BBCH Şeker Pancarı Fenolojisi',
    stages: [
      {
        id: 'cikis',
        label: 'Çıkış & Seyreltme',
        minGdd: 0,
        maxGdd: 180,
        fieldTip: 'Kaymak kırma, erken yabancı ot ve pancar sineği kontrolü.',
      },
      {
        id: 'yaprak-gelisim',
        label: 'Yaprak Gelişimi & Sıra Kapatma',
        minGdd: 180,
        maxGdd: 700,
        fieldTip: 'Üst azot ve bor/çinko uygulaması; sıra kapanmadan önce son çapa.',
      },
      {
        id: 'yumru-irilesme',
        label: 'Yumru İrileşme',
        minGdd: 700,
        maxGdd: 1550,
        fieldTip: 'Düzenli sulama ve cercospora yaprak lekesine karşı koruma dönemi.',
      },
      {
        id: 'seker-birikimi',
        label: 'Şeker (Polar) Birikimi',
        minGdd: 1550,
        maxGdd: 2150,
        fieldTip: 'Geç dönem azot verilmemeli; gece-gündüz sıcaklık farkı poları artırır.',
      },
      {
        id: 'sokum',
        label: 'Söküm Olgunluğu',
        minGdd: 2150,
        maxGdd: 2400,
        fieldTip: 'Fabrika teslim takvimine göre söküm öncesi son sulamayı 15–20 gün önce kesin.',
      },
    ],
  },
  {
    id: 'pamuk',
    label: 'Pamuk',
    keywords: ['pamuk'],
    baseTempC: 12,
    upperTempC: 35,
    maturityGdd: 1350,
    reference: 'USDA / FAO Pamuk GDD (12/35°C)',
    stages: [
      {
        id: 'cikis',
        label: 'Çıkış & Fide',
        minGdd: 0,
        maxGdd: 75,
        fieldTip: 'Çökerten, thrips ve erken yaprak biti kontrolü.',
      },
      {
        id: 'taraklanma',
        label: 'Taraklanma',
        minGdd: 75,
        maxGdd: 360,
        fieldTip: '1. su zamanlaması ve üst gübreleme; yeşil kurt yumurta takibi.',
      },
      {
        id: 'ciceklenme',
        label: 'Çiçeklenme',
        minGdd: 360,
        maxGdd: 680,
        fieldTip: 'Tarak/çiçek dökümünü önlemek için dengeli sulama ve beyaz sinek kontrolü.',
      },
      {
        id: 'koza',
        label: 'Koza Gelişimi',
        minGdd: 680,
        maxGdd: 1060,
        fieldTip: 'Koza dolumu sürer; pembe kurt ve kırmızı örümcek taraması kritik.',
      },
      {
        id: 'koza-acimi',
        label: 'Koza Açımı & Hasat',
        minGdd: 1060,
        maxGdd: 1350,
        fieldTip: 'Kozaların %60+ açımında yaprak döktürücü ve hasat planlaması yapılır.',
      },
    ],
  },
  {
    id: 'baklagil',
    label: 'Nohut / Mercimek / Fiğ / Baklagil',
    keywords: ['nohut', 'mercimek', 'fiğ', 'fig', 'fasulye', 'bezelye', 'bakla', 'soya'],
    baseTempC: 5,
    upperTempC: 30,
    maturityGdd: 1300,
    reference: 'ICARDA / FAO Baklagil Fenolojisi',
    stages: [
      {
        id: 'cikis',
        label: 'Çıkış',
        minGdd: 0,
        maxGdd: 110,
        fieldTip: 'Çıkış yoğunluğunu ve kök nodülasyonu başlangıcını gözleyin.',
      },
      {
        id: 'vejetatif',
        label: 'Vejetatif Gelişim',
        minGdd: 110,
        maxGdd: 480,
        fieldTip: 'Yabancı ot kontrolü ve nohutta antraknoz (yağışlı baharda) takibi.',
      },
      {
        id: 'ciceklenme',
        label: 'Çiçeklenme',
        minGdd: 480,
        maxGdd: 820,
        fieldTip: 'Çiçek dökümünü azaltmak için aşırı sıcak/su stresinden koruyun.',
      },
      {
        id: 'bakla-dolum',
        label: 'Bakla Bağlama & Dolum',
        minGdd: 820,
        maxGdd: 1150,
        fieldTip: 'Bakla kurdu takibi ve fiğde ot biçimi için en verimli dönem.',
      },
      {
        id: 'hasat',
        label: 'Hasat Olgunluğu',
        minGdd: 1150,
        maxGdd: 1300,
        fieldTip: 'Bakla çatlamasına karşı sabah çiği kalkmadan hasat edilmesi kaybı azaltır.',
      },
    ],
  },
  {
    id: 'patates-sebze',
    label: 'Patates / Sebze',
    keywords: ['patates', 'soğan', 'sogan', 'domates', 'biber', 'karpuz', 'kavun', 'yerfıstığı', 'yerfistigi'],
    baseTempC: 7,
    upperTempC: 30,
    maturityGdd: 1400,
    reference: 'FAO Sebze & Yumrulu Bitkiler GDD Referansı',
    stages: [
      {
        id: 'cikis',
        label: 'Çıkış / Tutunma',
        minGdd: 0,
        maxGdd: 130,
        fieldTip: 'Kök tutunması için sık ve hafif sulama, erken zararlı takibi.',
      },
      {
        id: 'vejetatif',
        label: 'Vejetatif Gelişim',
        minGdd: 130,
        maxGdd: 480,
        fieldTip: 'Boğaz doldurma, üst gübreleme ve mildiyöye karşı önleyici izleme.',
      },
      {
        id: 'ciceklenme',
        label: 'Çiçeklenme & Meyve/Yumru Bağlama',
        minGdd: 480,
        maxGdd: 900,
        fieldTip: 'Potasyum ve kalsiyum dengesi + düzenli damla sulama kaliteyi belirler.',
      },
      {
        id: 'olgunlasma',
        label: 'İrileşme & Olgunlaşma',
        minGdd: 900,
        maxGdd: 1260,
        fieldTip: 'İlaçlama bekleme sürelerine (PHI) dikkat ederek hasat planlaması yapın.',
      },
      {
        id: 'hasat',
        label: 'Hasat Olgunluğu',
        minGdd: 1260,
        maxGdd: 1400,
        fieldTip: 'Kabuk sertleşmesi / olgunluk kontrolü ile hasada geçin.',
      },
    ],
  },
];

export const DEFAULT_GENERIC_GDD_PROFILE: CropGddProfile = {
  id: 'genel',
  label: 'Genel Tarla Ürünü',
  keywords: [],
  baseTempC: 5,
  upperTempC: 30,
  maturityGdd: 1600,
  reference: 'FAO Genel Tarımsal Sıcaklık Toplamı (5/30°C)',
  stages: [
    {
      id: 'cikis',
      label: 'Çıkış & Erken Gelişim',
      minGdd: 0,
      maxGdd: 160,
      fieldTip: 'Çıkış sıklığını ve erken sezon yabancı ot durumunu izleyin.',
    },
    {
      id: 'vejetatif',
      label: 'Vejetatif Büyüme',
      minGdd: 160,
      maxGdd: 650,
      fieldTip: 'Üst gübreleme ve bakım işlemlerini bu evrede tamamlayın.',
    },
    {
      id: 'generatif',
      label: 'Çiçeklenme & Meyve/Tane Bağlama',
      minGdd: 650,
      maxGdd: 1120,
      fieldTip: 'Su ve besin dengesinin verime en doğrudan etki ettiği dönem.',
    },
    {
      id: 'olgunlasma',
      label: 'Dolum & Olgunlaşma',
      minGdd: 1120,
      maxGdd: 1450,
      fieldTip: 'Hastalık/zararlı ve hasat öncesi bekleme sürelerini kontrol edin.',
    },
    {
      id: 'hasat',
      label: 'Hasat Olgunluğu',
      minGdd: 1450,
      maxGdd: 1600,
      fieldTip: 'Nem ve olgunluk kontrolü ile hasat planlayın.',
    },
  ],
};

/**
 * Ürün adına göre en uygun bilimsel GDD & fenoloji profilini eşleştirir.
 */
export function resolveCropGddProfile(cropName: string): {
  profile: CropGddProfile;
  isFallback: boolean;
} {
  const normalized = (cropName || '').trim().toLocaleLowerCase('tr-TR');
  if (!normalized) {
    return { profile: DEFAULT_GENERIC_GDD_PROFILE, isFallback: true };
  }

  for (const profile of CROP_GDD_PROFILES) {
    if (profile.keywords.some((kw) => normalized.includes(kw))) {
      return { profile, isFallback: false };
    }
  }
  return { profile: DEFAULT_GENERIC_GDD_PROFILE, isFallback: true };
}

/**
 * Standart kesilmiş (capped) günlük GDD (Büyüme Derece Günü) hesabı.
 * Formül: max(0, (clamp(Tmax, Tbase, Tupper) + max(Tmin, Tbase)) / 2 - Tbase)
 */
export function calculateDailyGdd(
  tempMaxC: number,
  tempMinC: number,
  baseTempC: number,
  upperTempC: number,
): number {
  if (!Number.isFinite(tempMaxC) || !Number.isFinite(tempMinC)) return 0;
  const hi = Math.max(tempMaxC, tempMinC);
  const lo = Math.min(tempMaxC, tempMinC);
  const adjMax = Math.max(baseTempC, Math.min(hi, upperTempC));
  const adjMin = Math.max(baseTempC, Math.min(lo, upperTempC));
  const gdd = (adjMax + adjMin) / 2 - baseTempC;
  return gdd > 0 ? Math.round(gdd * 10) / 10 : 0;
}

function round1(n: number): number {
  return Math.round(n * 10) / 10;
}

/**
 * Günlük iklim serisinden seçili ürün için kümülatif GDD, tahmini fenolojik evre
 * ve hasat olgunluğuna kalan tahmini günü hesaplar.
 */
export function calculateSeasonalGdd(
  cropName: string,
  dailyPoints: readonly DailyClimatePoint[],
  options?: { isHarvested?: boolean },
): SeasonalGddReport {
  const { profile, isFallback } = resolveCropGddProfile(cropName);
  const sorted = [...dailyPoints].sort((a, b) => a.date.localeCompare(b.date));

  let cumulativeGdd = 0;
  let cumulativeRainMm = 0;
  let daysWithTempData = 0;
  const monthlyMap = new Map<string, number>();
  const allSeries: CumulativeGddPoint[] = [];

  for (const pt of sorted) {
    const rain = Number.isFinite(pt.precipitationMm) && pt.precipitationMm > 0
      ? pt.precipitationMm
      : 0;
    cumulativeRainMm = round1(cumulativeRainMm + rain);

    let dailyGdd = 0;
    if (
      typeof pt.tempMaxC === 'number' &&
      Number.isFinite(pt.tempMaxC) &&
      typeof pt.tempMinC === 'number' &&
      Number.isFinite(pt.tempMinC)
    ) {
      daysWithTempData += 1;
      dailyGdd = calculateDailyGdd(
        pt.tempMaxC,
        pt.tempMinC,
        profile.baseTempC,
        profile.upperTempC,
      );
      cumulativeGdd = round1(cumulativeGdd + dailyGdd);
    }

    const monthKey = pt.date.slice(0, 7);
    monthlyMap.set(monthKey, round1((monthlyMap.get(monthKey) ?? 0) + dailyGdd));

    allSeries.push({
      date: pt.date,
      dailyGdd,
      cumulativeGdd,
      cumulativeRainMm,
    });
  }

  // Grafik performansı için en fazla 48 örnekleme noktasına indirge (ilk ve son gün daima korunur)
  let cumulativeSeries = allSeries;
  if (allSeries.length > 48) {
    const step = (allSeries.length - 1) / 47;
    const sampled: CumulativeGddPoint[] = [];
    for (let i = 0; i < 47; i++) {
      sampled.push(allSeries[Math.round(i * step)]);
    }
    sampled.push(allSeries[allSeries.length - 1]);
    cumulativeSeries = sampled;
  }

  // Mevcut fenolojik evre ve bir sonraki evre
  let stageIdx = 0;
  for (let i = 0; i < profile.stages.length; i++) {
    if (cumulativeGdd >= profile.stages[i].minGdd) {
      stageIdx = i;
    }
  }
  const currentStage = profile.stages[stageIdx];
  const nextStage =
    stageIdx + 1 < profile.stages.length ? profile.stages[stageIdx + 1] : null;
  const gddToNextStage = nextStage
    ? round1(Math.max(0, nextStage.minGdd - cumulativeGdd))
    : null;
  const gddToMaturity = round1(Math.max(0, profile.maturityGdd - cumulativeGdd));
  const progressPercent = Math.min(
    100,
    Math.max(0, Math.round((cumulativeGdd / profile.maturityGdd) * 100)),
  );

  // Son 7 günün ortalama günlük GDD birikimi
  const recentSlice = allSeries.slice(-7);
  const recentDailyGddAvg =
    recentSlice.length > 0
      ? round1(
          recentSlice.reduce((s, p) => s + p.dailyGdd, 0) / recentSlice.length,
        )
      : 0;

  const isDormantOrSlow =
    !options?.isHarvested &&
    daysWithTempData >= 3 &&
    gddToMaturity > 0 &&
    recentDailyGddAvg < 2;

  let estimatedDaysToMaturity: number | null = null;
  if (
    !options?.isHarvested &&
    daysWithTempData >= 3 &&
    gddToMaturity > 0 &&
    recentDailyGddAvg >= 2
  ) {
    const est = Math.ceil(gddToMaturity / recentDailyGddAvg);
    if (est <= 365) {
      estimatedDaysToMaturity = est;
    }
  } else if (gddToMaturity === 0 && daysWithTempData > 0) {
    estimatedDaysToMaturity = 0;
  }

  const monthlyGdd = Array.from(monthlyMap.entries())
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([monthKey, gdd]) => ({ monthKey, gdd }));

  return {
    cropName: cropName.trim() || profile.label,
    profile,
    isFallbackProfile: isFallback,
    totalGdd: cumulativeGdd,
    daysWithTempData,
    totalDays: sorted.length,
    progressPercent,
    currentStage,
    nextStage,
    gddToNextStage,
    gddToMaturity,
    recentDailyGddAvg,
    estimatedDaysToMaturity,
    isDormantOrSlow,
    monthlyGdd,
    cumulativeSeries,
  };
}
