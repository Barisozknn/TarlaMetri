import { describe, it, expect, vi } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';
import type { CropSeason, Field, FieldActivity, SoilAnalysis } from '../../types';
import { SoilAnalysisView } from './SoilAnalysisView';

const sampleField: Field = {
  id: 'f-adv-1',
  customName: 'Konya Kıraç Parsel',
  ownershipType: 'own',
  landUseType: 'cropland',
  currentCrop: 'Buğday',
  color: '#eab308',
  tkgmInfo: { il: 'Konya', ilce: 'Çumra' },
  calculatedAreaDekar: 20,
  geometry: {
    type: 'Polygon',
    coordinates: [[[32.5, 37.87], [32.51, 37.87], [32.51, 37.88], [32.5, 37.87]]],
  },
  center: [32.505, 37.875],
  createdAt: '2026-01-01T00:00:00Z',
  updatedAt: '2026-01-01T00:00:00Z',
};

const sampleAnalysis: SoilAnalysis = {
  id: 'soil-adv-2026',
  fieldId: 'f-adv-1',
  analysisDate: '2026-03-10',
  labName: 'TAGEM Referans Lab',
  sampleDepthCm: '0-30 cm (Tarla Bitkileri)',
  ph: 8.1,
  organicMatterPercent: 1.3,
  phosphorus: 4.2,
  potassium: 45,
  limePercent: 24,
  salinityEc: 1.1,
  texture: 'Killi-Tınlı',
  microElements: { Zn: 0.4, Fe: 3.1 },
  createdAt: '2026-03-10T00:00:00Z',
  updatedAt: '2026-03-10T00:00:00Z',
};

const sampleSeasons: CropSeason[] = [
  {
    id: 'season-2026',
    fieldId: 'f-adv-1',
    cropName: 'Buğday',
    seasonLabel: '2025-2026 Sezonu',
    plantingDate: '2025-10-15',
    status: 'active',
    createdAt: '2025-10-15T00:00:00Z',
    updatedAt: '2025-10-15T00:00:00Z',
  },
  {
    id: 'season-2025',
    fieldId: 'f-adv-1',
    cropName: 'Ayçiçeği',
    seasonLabel: '2024-2025 Sezonu',
    plantingDate: '2024-04-15',
    status: 'harvested',
    createdAt: '2024-04-15T00:00:00Z',
    updatedAt: '2024-09-10T00:00:00Z',
  },
];

const sampleActivities: FieldActivity[] = [
  {
    id: 'act-dap-1',
    fieldId: 'f-adv-1',
    seasonId: 'season-2026',
    activityType: 'fertilizer',
    date: '2025-10-15',
    fertilizerDetails: {
      fertilizerType: 'DAP (18-46-0)',
      amountPerDekar: 15,
      totalAmount: 300, // 20 da * 15 kg/da -> 2.7 kg/da N, 6.9 kg/da P2O5
      unit: 'kg',
    },
    createdAt: '2025-10-15T00:00:00Z',
    updatedAt: '2025-10-15T00:00:00Z',
  },
];

describe('SoilAgronomyAdvisorPanel — Bilimsel Ürün Uygunluğu & Gübre Danışmanı', () => {
  it('münavebe ve toprak analizine göre ürün uygunluk skorlarını, Kuru/Sulu geçişini ve şeffaf kırılımı gösterir', () => {
    render(
      <SoilAnalysisView
        fields={[sampleField]}
        analyses={[sampleAnalysis]}
        seasons={sampleSeasons}
        activities={sampleActivities}
        onOpenAddForm={vi.fn()}
        onDeleteAnalysis={vi.fn()}
      />,
    );

    // Ürün & Gübre Danışmanı alt sekmesine geç
    fireEvent.click(screen.getByRole('tab', { name: /Ürün & Gübre Danışmanı/i }));

    const advisor = screen.getByTestId('soil-agronomy-advisor');
    expect(advisor).toHaveTextContent('Bilimsel Ürün Uygunluğu & Gübre Danışmanı — Konya Kıraç Parsel');
    expect(advisor).toHaveTextContent('Toprak Verisi: 4/4 parametre');
    expect(advisor).toHaveTextContent('Konya → İç Anadolu');
    expect(advisor).toHaveTextContent('Münavebe Aktif');

    // 81 İl seçiciden Edirne'ye geçince Marmara & Trakya, Trakya Tarım Zonu ve iklim notu görünmeli
    fireEvent.change(screen.getByLabelText('Tarım ili seçimi'), {
      target: { value: 'Edirne' },
    });
    expect(advisor).toHaveTextContent('Edirne → Marmara & Trakya');
    expect(screen.getByTestId('advisor-agro-zone-badge')).toHaveTextContent(
      'Trakya & Kuzey Marmara',
    );
    expect(advisor).toHaveTextContent('Edirne İklim Notu:');

    // Kuru tarım varsayılanında Arpa kartı görünmeli
    const barleyCard = screen.getByTestId('crop-suitability-card-arpa');
    expect(barleyCard).toHaveTextContent('Arpa');

    // Detay kırılımını aç
    fireEvent.click(barleyCard.querySelector('button')!);
    expect(barleyCard).toHaveTextContent('Sys et al. (1993)');
    expect(barleyCard).toHaveTextContent('FAO-29 / Maas & Hoffman (1977)');

    // Sulu Tarım moduna geçince Mısır / Şeker Pancarı öneri listesine girmeli
    fireEvent.click(screen.getByRole('button', { name: /Sulu Tarım/i }));
    fireEvent.click(screen.getByRole('button', { name: /Tüm Uygunluk Listesini Göster/i }));
    expect(screen.getByTestId('crop-suitability-card-seker-pancari')).toBeInTheDocument();
  });

  it('aktif ekili ürün (Buğday) için hedef verim, aşamalı takvim, interaktif gübre değişimi (tabanda Üre uyarısı) ve kaynakları gösterir', () => {
    render(
      <SoilAnalysisView
        fields={[sampleField]}
        analyses={[sampleAnalysis]}
        seasons={sampleSeasons}
        activities={sampleActivities}
        onOpenAddForm={vi.fn()}
        onDeleteAnalysis={vi.fn()}
      />,
    );

    // Ürün & Gübre Danışmanı alt sekmesine geç
    fireEvent.click(screen.getByRole('tab', { name: /Ürün & Gübre Danışmanı/i }));

    // İl'i Edirne seç (Trakya nemli kuru kuşağı -> 500 kg/da referans, 3 dönemli takvim)
    fireEvent.change(screen.getByLabelText('Tarım ili seçimi'), {
      target: { value: 'Edirne' },
    });

    // Gübre & Islah sekmesine geç
    fireEvent.click(screen.getByRole('button', { name: /Gübre & Islah/i }));

    const fertTab = screen.getByTestId('advisor-fertilizer-tab');
    expect(fertTab).toHaveTextContent('2025-2026 Sezonu gübrelemeleri otomatik düşüldü');
    // 300 kg DAP / 20 da -> 2.7 kg/da N, 6.9 kg/da P2O5 atılmış
    expect(fertTab).toHaveTextContent('2,7 kg/da');
    expect(fertTab).toHaveTextContent('6,9 kg/da');

    // Hedef verim input'u Trakya kuru buğday için 500 kg/da gelmeli
    const yieldInput = screen.getByLabelText('Hedef verim kg/da') as HTMLInputElement;
    expect(yieldInput.value).toBe('500');

    // Planlama modunda (Arpa seçili -> hiç gübre atılmamış) Adım 1'de gübre çeşidini Üre'ye değiştir
    fireEvent.change(screen.getByLabelText('Gübre programı için hedef ürün'), {
      target: { value: 'Arpa' },
    });
    const baseStepSelect = screen.getByLabelText('Adım 1 gübre seçimi') as HTMLSelectElement;
    fireEvent.change(baseStepSelect, { target: { value: 'ure' } });

    // Tabanda Üre seçilince fosfor uyarısı ve canlı bilançoda Eksik rozeti çıkmalı
    expect(screen.getByTestId('fertilizer-step-base-warning')).toHaveTextContent(
      /fosfor \(P₂O₅\) içermez/i,
    );
    expect(screen.getByTestId('fertilizer-plan-totals')).toHaveTextContent(
      /Saf P₂O₅:.*\(Eksik!\)/i,
    );

    // Önerilene Sıfırla butonu çalışmalı
    fireEvent.click(screen.getByRole('button', { name: /Önerilene Sıfırla/i }));
    expect(screen.queryByTestId('fertilizer-step-base-warning')).not.toBeInTheDocument();

    // DTPA Çinko (0.4 ppm) ve Demir (3.1 ppm) uyarıları görünmeli
    expect(fertTab).toHaveTextContent('Çinko (Zn — DTPA)');
    expect(fertTab).toHaveTextContent('Demir (Fe — DTPA)');

    // Bilimsel kaynakça açılır kutusu
    fireEvent.click(screen.getByRole('button', { name: /Bilimsel Kaynaklar/i }));
    const refs = screen.getByTestId('agronomic-references-list');
    expect(refs).toHaveTextContent('Ülgen & Yurtsever (1995)');
    expect(refs).toHaveTextContent('TTAE (TAGEM)');
    expect(refs).toHaveTextContent('Lindsay & Norvell (1978)');
  });

  it('TKGM ili olmayan elle çizilmiş tarlada harita koordinatından ili otomatik tespit eder', () => {
    const handDrawnEdirneField: Field = {
      ...sampleField,
      id: 'f-drawn-edirne',
      customName: 'Yeni Tarla 11',
      tkgmInfo: undefined,
      // Edirne koordinatı ([lng, lat])
      center: [26.56, 41.67],
    };
    const analysisForDrawn: SoilAnalysis = {
      ...sampleAnalysis,
      id: 'soil-drawn-1',
      fieldId: 'f-drawn-edirne',
    };

    render(
      <SoilAnalysisView
        fields={[handDrawnEdirneField]}
        analyses={[analysisForDrawn]}
        seasons={[]}
        activities={[]}
        onOpenAddForm={vi.fn()}
        onDeleteAnalysis={vi.fn()}
      />,
    );

    fireEvent.click(screen.getByRole('tab', { name: /Ürün & Gübre Danışmanı/i }));

    const provinceSelect = screen.getByLabelText('Tarım ili seçimi') as HTMLSelectElement;
    expect(provinceSelect.value).toBe('Edirne');
    // TKGM ili olmayan GPS tespitinde "• TKGM" değil "• Konum" etiketi görünmeli
    const selectedOptionText = provinceSelect.options[provinceSelect.selectedIndex].textContent ?? '';
    expect(selectedOptionText).toContain('• Konum');
    expect(selectedOptionText).not.toContain('• TKGM');
    expect(screen.getByTestId('soil-agronomy-advisor')).toHaveTextContent(
      'Edirne → Marmara & Trakya',
    );
  });

  it('ekimden 5 gün önce atılan taban gübresini aktif sezondan düşer, sınıflandırılamayan ahır gübresini bildirir ve Yonca Tesis/Bakım geçişini destekler', () => {
    const prePlantAndManureActs: FieldActivity[] = [
      {
        id: 'act-preplant-dap',
        fieldId: 'f-adv-1',
        // seasonId yok ve ekim tarihinden (2025-10-15) 5 gün ÖNCE atılmış!
        activityType: 'fertilizer',
        date: '2025-10-10',
        fertilizerDetails: {
          fertilizerType: 'DAP (18-46-0)',
          amountPerDekar: 15,
          totalAmount: 300, // 20 da -> 2.7 N, 6.9 P2O5
          unit: 'kg',
        },
        createdAt: '2025-10-10T00:00:00Z',
        updatedAt: '2025-10-10T00:00:00Z',
      },
      {
        id: 'act-manure',
        fieldId: 'f-adv-1',
        seasonId: 'season-2026',
        activityType: 'fertilizer',
        date: '2025-10-12',
        fertilizerDetails: {
          fertilizerType: 'Organik / Yanmış Hayvan Gübresi',
          amountPerDekar: 2000,
          totalAmount: 40,
          unit: 'ton',
        },
        createdAt: '2025-10-12T00:00:00Z',
        updatedAt: '2025-10-12T00:00:00Z',
      },
    ];

    render(
      <SoilAnalysisView
        fields={[sampleField]}
        analyses={[sampleAnalysis]}
        seasons={sampleSeasons}
        activities={prePlantAndManureActs}
        onOpenAddForm={vi.fn()}
        onDeleteAnalysis={vi.fn()}
      />,
    );

    fireEvent.click(screen.getByRole('tab', { name: /Ürün & Gübre Danışmanı/i }));
    fireEvent.click(screen.getByRole('button', { name: /Gübre & Islah/i }));

    const fertTab = screen.getByTestId('advisor-fertilizer-tab');
    // Ekimden 5 gün önce atılan DAP hesaptan düşülmüş olmalı
    expect(fertTab).toHaveTextContent('2,7 kg/da');
    expect(fertTab).toHaveTextContent('6,9 kg/da');
    // Ahır gübresi sessizce yutulmamalı, bilgilendirme kutusu çıkmalı
    expect(screen.getByTestId('unclassified-fertilizer-notice')).toHaveTextContent(
      'Organik / Yanmış Hayvan Gübresi',
    );

    // Yonca seçilince Tesis / Bakım Yılı seçicisi ve "kg/da kuru ot" birimi görünmeli
    fireEvent.change(screen.getByLabelText('Gübre programı için hedef ürün'), {
      target: { value: 'Yonca' },
    });
    expect(fertTab).toHaveTextContent('kg/da kuru ot');
    expect(screen.getByTestId('alfalfa-stage-toggle')).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: /Bakım Yılı/i }));
    expect(fertTab).toHaveTextContent('Kurulu Yonca (Bakım Yılı)');
  });

  it('iç tarla seçici yalnızca üst filtrede Tüm Tarlalar seçiliyken hem Danışman hem Karşılaştırma sekmesinde görünür', () => {
    const secondAnalysis: SoilAnalysis = {
      ...sampleAnalysis,
      id: 'soil-adv-2025',
      analysisDate: '2025-03-10',
    };

    render(
      <SoilAnalysisView
        fields={[sampleField]}
        analyses={[sampleAnalysis, secondAnalysis]}
        seasons={sampleSeasons}
        activities={sampleActivities}
        onOpenAddForm={vi.fn()}
        onDeleteAnalysis={vi.fn()}
      />,
    );

    // 1) Üst filtre = Tüm Tarlalar -> Danışman sekmesinde iç tarla seçici görünmeli
    fireEvent.click(screen.getByRole('tab', { name: /Ürün & Gübre Danışmanı/i }));
    expect(screen.getByTestId('advisor-field-picker')).toBeInTheDocument();

    // 2) Karşılaştırma sekmesinde de iç tarla seçici görünmeli
    fireEvent.click(screen.getByRole('tab', { name: /Analizler Arası Karşılaştırma/i }));
    expect(screen.getByTestId('soil-compare-field-picker')).toBeInTheDocument();

    // 3) Üst filtreden tek tarla seçilince her iki sekmedeki iç tarla seçici kaybolmalı
    fireEvent.change(screen.getByLabelText('Toprak analizini tarlaya göre filtrele'), {
      target: { value: sampleField.id },
    });
    expect(screen.queryByTestId('soil-compare-field-picker')).not.toBeInTheDocument();

    fireEvent.click(screen.getByRole('tab', { name: /Ürün & Gübre Danışmanı/i }));
    expect(screen.queryByTestId('advisor-field-picker')).not.toBeInTheDocument();
  });

  it('önceki sezon Fiğ ekiliyse gübre sekmesinde baklagil azot kredisi bannerı ve alt katman/eski analiz uyarısı gösterir', () => {
    const oldSubsoilAnalysis: SoilAnalysis = {
      ...sampleAnalysis,
      id: 'soil-old-subsoil',
      analysisDate: '2021-03-10',
      sampleDepthCm: '30-60 cm (Meyve / Derin Kök)',
    };
    const vetchHistory: CropSeason[] = [
      {
        id: 's-vetch-2025',
        fieldId: 'f-adv-1',
        cropName: 'Fiğ',
        seasonLabel: '2024-2025 Sezonu',
        plantingDate: '2024-10-15',
        status: 'harvested',
        createdAt: '2024-10-15T00:00:00Z',
        updatedAt: '2024-10-15T00:00:00Z',
      },
    ];

    render(
      <SoilAnalysisView
        fields={[sampleField]}
        analyses={[oldSubsoilAnalysis]}
        seasons={vetchHistory}
        activities={[]}
        onOpenAddForm={vi.fn()}
        onDeleteAnalysis={vi.fn()}
      />,
    );

    fireEvent.click(screen.getByRole('tab', { name: /Ürün & Gübre Danışmanı/i }));
    expect(screen.getByTestId('advisor-analysis-quality-warnings')).toHaveTextContent(
      /Eski Toprak Analizi/i,
    );
    expect(screen.getByTestId('advisor-analysis-quality-warnings')).toHaveTextContent(
      /Alt Katman Numunesi/i,
    );

    fireEvent.click(screen.getByRole('button', { name: /Gübre & Islah/i }));
    expect(screen.getByTestId('legume-nitrogen-credit-banner')).toHaveTextContent(
      /3,5 kg\/da saf N/i,
    );
  });

  it('Faz 3: Bahçe & Çok Yıllık sekmesini açar, reçeteyi yazdırır ve adımdan tek tıkla işlem kaydı tetikler', () => {
    const onRecordStep = vi.fn();
    const printMock = vi.fn();
    const writeMock = vi.fn();
    const openSpy = vi.spyOn(window, 'open').mockReturnValue({
      document: { open: vi.fn(), write: writeMock, close: vi.fn() },
      focus: vi.fn(),
      print: printMock,
    } as unknown as Window);

    render(
      <SoilAnalysisView
        fields={[sampleField]}
        analyses={[sampleAnalysis]}
        seasons={sampleSeasons}
        activities={[]}
        onOpenAddForm={vi.fn()}
        onDeleteAnalysis={vi.fn()}
        onRecordFertilizerStep={onRecordStep}
      />,
    );

    fireEvent.click(screen.getByRole('tab', { name: /Ürün & Gübre Danışmanı/i }));

    // Bahçe & Çok Yıllık ürün grubuna geç -> 7 çok yıllık ürün görünmeli
    fireEvent.click(screen.getByTestId('suitability-group-perennial'));
    expect(screen.getByTestId('crop-suitability-card-ceviz')).toBeInTheDocument();

    // Gübre sekmesine geç -> Reçeteyi Yazdır / PDF & İşlem Olarak Kaydet çalışmalı
    fireEvent.click(screen.getByRole('button', { name: /Gübre & Islah/i }));
    fireEvent.click(screen.getByTestId('print-fertilizer-prescription'));
    expect(openSpy).toHaveBeenCalledTimes(1);
    expect(writeMock).toHaveBeenCalledWith(expect.stringContaining('Konya Kıraç Parsel'));
    expect(printMock).toHaveBeenCalledTimes(1);

    fireEvent.click(screen.getByTestId('record-step-base'));
    expect(onRecordStep).toHaveBeenCalledWith(
      expect.objectContaining({
        fieldId: 'f-adv-1',
        applicationStage: 'Taban Gübresi',
        amountPerDekar: expect.any(Number),
      }),
    );

    openSpy.mockRestore();
  });
});
