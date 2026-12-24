import { describe, it, expect, vi } from 'vitest';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import type { Field, SoilAnalysis } from '../../types';
import { SoilAnalysisForm } from './SoilAnalysisForm';
import { SoilAnalysisView } from './SoilAnalysisView';

const testFields: Field[] = [
  {
    id: 'f-soil-1',
    customName: 'Dere Boyu Tarla',
    ownershipType: 'own',
    color: '#eab308',
    calculatedAreaDekar: 42.5,
    geometry: {
      type: 'Polygon',
      coordinates: [[[32.5, 37.87], [32.51, 37.87], [32.51, 37.88], [32.5, 37.87]]],
    },
    center: [32.505, 37.875],
    createdAt: '2026-01-01T00:00:00Z',
    updatedAt: '2026-01-01T00:00:00Z',
  },
];

const twoYearAnalyses: SoilAnalysis[] = [
  {
    id: 'soil-2026',
    fieldId: 'f-soil-1',
    analysisDate: '2026-03-15',
    labName: 'Konya Ziraat Lab',
    ph: 7.2,
    organicMatterPercent: 1.9,
    phosphorus: 6.5,
    limePercent: 21,
    salinityEc: 2.6,
    texture: 'Killi-Tınlı',
    createdAt: '2026-03-15T00:00:00Z',
    updatedAt: '2026-03-15T00:00:00Z',
  },
  {
    id: 'soil-2024',
    fieldId: 'f-soil-1',
    analysisDate: '2024-03-10',
    labName: 'Konya Ziraat Lab',
    ph: 7.9,
    organicMatterPercent: 1.1,
    phosphorus: 3.4,
    limePercent: 22,
    salinityEc: 1.1,
    texture: 'Killi-Tınlı',
    createdAt: '2024-03-10T00:00:00Z',
    updatedAt: '2024-03-10T00:00:00Z',
  },
];

describe('SoilAnalysisView & SoilAnalysisForm — Değerlendirme Kartları ve Karşılaştırma', () => {
  it('aynı tarlanın 2 farklı yıl analizini yıllar arası karşılaştırma tablosuyla gösterir', () => {
    render(
      <SoilAnalysisView
        fields={testFields}
        analyses={twoYearAnalyses}
        searchQuery=""
        onOpenAddForm={vi.fn()}
        onDeleteAnalysis={vi.fn()}
      />,
    );

    expect(screen.getAllByTestId('soil-score-card')).toHaveLength(2);
    expect(screen.getAllByText('İdeal / Nötr').length).toBeGreaterThanOrEqual(1);
    expect(screen.getAllByText('Fazla Kireçli').length).toBeGreaterThanOrEqual(1);

    // Analizler Arası Karşılaştırma sekmesine geç
    fireEvent.click(screen.getByRole('tab', { name: /Analizler Arası Karşılaştırma/i }));
    const table = screen.getByTestId('soil-comparison-table');
    expect(table).toHaveTextContent('Analizler Arası Karşılaştırma — Dere Boyu Tarla');
    expect(table).toHaveTextContent('İyileşti');
    expect(table).toHaveTextContent('Dikkat / Kötüleşti');
  });

  it('toprak analizi formunda canlı değerlendirme rozeti gösterir ve kaydeder', async () => {
    const onSave = vi.fn().mockResolvedValue(undefined);
    const onClose = vi.fn();

    render(
      <SoilAnalysisForm
        open={true}
        fields={testFields}
        defaultFieldId="f-soil-1"
        onClose={onClose}
        onSave={onSave}
      />,
    );

    fireEvent.change(screen.getByLabelText('Toprak pH değeri'), {
      target: { value: '7.1' },
    });
    fireEvent.change(screen.getByLabelText('Organik madde yüzdesi'), {
      target: { value: '0.9' },
    });
    fireEvent.change(screen.getByLabelText('Kireç yüzdesi'), {
      target: { value: '22' },
    });

    expect(screen.getByText('İdeal / Nötr')).toBeInTheDocument();
    expect(screen.getByText('Çok Düşük')).toBeInTheDocument();
    expect(screen.getByText('Fazla Kireçli')).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: 'Analizi Kaydet' }));

    await waitFor(() => {
      expect(onSave).toHaveBeenCalledWith(
        expect.objectContaining({
          fieldId: 'f-soil-1',
          ph: 7.1,
          organicMatterPercent: 0.9,
          limePercent: 22,
        }),
      );
    });
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it('3 analiz arasında Baz (A) / Güncel (B) seçimi, yer değiştirme, derinlik uyarısı ve mikro element kıyaslamasını gösterir', () => {
    const threeAnalyses: SoilAnalysis[] = [
      {
        ...twoYearAnalyses[0],
        id: 'soil-2026',
        analysisDate: '2026-03-15',
        sampleDepthCm: '0-30 cm (Tarla Bitkileri)',
        microElements: { Zn: 1.1, Fe: 3.1 },
      },
      {
        ...twoYearAnalyses[1],
        id: 'soil-2024',
        analysisDate: '2024-03-10',
        sampleDepthCm: '30-60 cm (Meyve / Derin Kök)',
        microElements: { Zn: 0.4, Fe: 5.0 },
      },
      {
        id: 'soil-2022',
        fieldId: 'f-soil-1',
        analysisDate: '2022-03-01',
        labName: 'Eski Lab',
        sampleDepthCm: '0-30 cm (Tarla Bitkileri)',
        ph: 8.3,
        organicMatterPercent: 0.9,
        phosphorus: 2.5,
        limePercent: 24,
        salinityEc: 1.0,
        createdAt: '2022-03-01T00:00:00Z',
        updatedAt: '2022-03-01T00:00:00Z',
      },
    ];

    render(
      <SoilAnalysisView
        fields={testFields}
        analyses={threeAnalyses}
        searchQuery=""
        onOpenAddForm={vi.fn()}
        onDeleteAnalysis={vi.fn()}
      />,
    );

    // Analizler Arası Karşılaştırma alt sekmesine geç
    fireEvent.click(screen.getByRole('tab', { name: /Analizler Arası Karşılaştırma/i }));

    // Varsayılan: 2024 (A) vs 2026 (B) — farklı derinlik uyarısı ve DTPA mikro elementler görünmeli
    expect(screen.getByTestId('soil-depth-mismatch-warning')).toBeInTheDocument();
    const table = screen.getByTestId('soil-comparison-table');
    expect(table).toHaveTextContent('Çinko (Zn — DTPA)');
    expect(table).toHaveTextContent('Demir (Fe — DTPA)');

    // Baz analizi 2022 (0-30 cm) olarak değiştir -> derinlik uyarısı kalkmalı
    fireEvent.change(screen.getByLabelText('Baz analiz seçimi'), {
      target: { value: 'soil-2022' },
    });
    expect(screen.queryByTestId('soil-depth-mismatch-warning')).not.toBeInTheDocument();
    expect(table).toHaveTextContent('Eski Lab');

    // A ↔ B yer değiştir
    fireEvent.click(screen.getByLabelText('Karşılaştırılan analizlerin yerini değiştir'));
    expect((screen.getByLabelText('Baz analiz seçimi') as HTMLSelectElement).value).toBe(
      'soil-2026',
    );
    expect((screen.getByLabelText('Güncel analiz seçimi') as HTMLSelectElement).value).toBe(
      'soil-2022',
    );
  });

  it('kaydedilen toprak analizinde Düzenle butonuna basınca mevcut değerleri (mikro element dahil) doldurup aynı ID ile günceller', async () => {
    const onEditAnalysis = vi.fn();
    const existingWithMicro: SoilAnalysis = {
      ...twoYearAnalyses[0],
      id: 'soil-edit-1',
      potassium: 25,
      nitrogenPercent: 0.08,
      microElements: { 'Zn (Çinko)': 0.45, 'Fe (Demir)': 3.2 },
      recommendations: 'Tabana DAP önerildi',
    };

    render(
      <SoilAnalysisView
        fields={testFields}
        analyses={[existingWithMicro]}
        onOpenAddForm={vi.fn()}
        onEditAnalysis={onEditAnalysis}
        onDeleteAnalysis={vi.fn()}
      />,
    );

    fireEvent.click(screen.getByRole('button', { name: 'Toprak analizini düzenle' }));
    expect(onEditAnalysis).toHaveBeenCalledWith(existingWithMicro);

    const onSave = vi.fn().mockResolvedValue(undefined);
    const onClose = vi.fn();

    render(
      <SoilAnalysisForm
        open={true}
        fields={testFields}
        initialAnalysis={existingWithMicro}
        onClose={onClose}
        onSave={onSave}
      />,
    );

    expect(screen.getByText('Toprak Analizini Düzenle')).toBeInTheDocument();
    expect((screen.getByLabelText('Toprak pH değeri') as HTMLInputElement).value).toBe('7.2');
    expect((screen.getByLabelText('Çinko ppm') as HTMLInputElement).value).toBe('0.45');
    expect((screen.getByLabelText('Demir ppm') as HTMLInputElement).value).toBe('3.2');

    fireEvent.change(screen.getByLabelText('Toprak pH değeri'), {
      target: { value: '7.5' },
    });
    fireEvent.click(screen.getByRole('button', { name: 'Değişiklikleri Kaydet' }));

    await waitFor(() => {
      expect(onSave).toHaveBeenCalledWith(
        expect.objectContaining({
          id: 'soil-edit-1',
          fieldId: 'f-soil-1',
          ph: 7.5,
          potassium: 25,
          nitrogenPercent: 0.08,
          microElements: expect.objectContaining({
            'Zn (Çinko)': 0.45,
            'Fe (Demir)': 3.2,
          }),
        }),
      );
    });
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it('analiz yılı filtresi (2026/2024), maliyet girişi/gösterimi ve TAGEM sınırlar rehberi çalışır', async () => {
    const withCost: SoilAnalysis[] = [
      { ...twoYearAnalyses[0], costTry: 850 },
      twoYearAnalyses[1],
    ];

    render(
      <SoilAnalysisView
        fields={testFields}
        analyses={withCost}
        onOpenAddForm={vi.fn()}
        onDeleteAnalysis={vi.fn()}
      />,
    );

    expect(screen.getAllByTestId('soil-score-card')).toHaveLength(2);
    expect(screen.getByTestId('soil-card-cost')).toHaveTextContent('850 TL');

    // 2024 yılı seçilince yalnızca 1 kart kalmalı
    const yearSelect = screen.getByLabelText('Toprak analizini yıla göre filtrele');
    fireEvent.change(yearSelect, { target: { value: '2024' } });
    expect(screen.getAllByTestId('soil-score-card')).toHaveLength(1);

    // Tüm Yıllar seçilince tekrar 2 kart görünmeli
    fireEvent.change(yearSelect, { target: { value: 'all' } });
    expect(screen.getAllByTestId('soil-score-card')).toHaveLength(2);

    // Bilimsel değerlendirme sınırları rehberi açılıp kapatılabilmeli
    fireEvent.click(
      screen.getByRole('button', { name: /Analiz Değerlendirme Sınırları/i }),
    );
    expect(screen.getByTestId('soil-standards-guide')).toHaveTextContent(
      'Ülgen & Yurtsever (1995)',
    );

    // Formdan maliyet girişi onSave'e aktarılmalı
    const onSave = vi.fn().mockResolvedValue(undefined);
    render(
      <SoilAnalysisForm
        open={true}
        fields={testFields}
        defaultFieldId="f-soil-1"
        onClose={vi.fn()}
        onSave={onSave}
      />,
    );
    fireEvent.change(screen.getByLabelText('Toprak pH değeri'), {
      target: { value: '7.0' },
    });
    fireEvent.change(screen.getByLabelText('Toprak analizi maliyeti TL'), {
      target: { value: '750' },
    });
    fireEvent.click(screen.getByRole('button', { name: 'Analizi Kaydet' }));
    await waitFor(() => {
      expect(onSave).toHaveBeenCalledWith(
        expect.objectContaining({ costTry: 750 }),
      );
    });
  });

  it('toprak analizi formunda ppm P2O5, ppm K, µS/cm tuzluluk ve % Saturasyon dönüştürücüleri doğru çalışır', async () => {
    const onSave = vi.fn().mockResolvedValue(undefined);
    render(
      <SoilAnalysisForm
        open={true}
        fields={testFields}
        defaultFieldId="f-soil-1"
        onClose={vi.fn()}
        onSave={onSave}
      />,
    );

    // Saturasyon %58 -> otomatik Killi-Tınlı seçilmeli
    fireEvent.change(screen.getByLabelText('Saturasyon yüzdesi'), {
      target: { value: '58' },
    });
    expect((screen.getByLabelText('Toprak bünyesi') as HTMLSelectElement).value).toBe(
      'Killi-Tınlı',
    );

    // Fosfor: 18 ppm P2O5 -> 4.5 kg/da
    fireEvent.change(screen.getByLabelText('Fosfor birimi'), {
      target: { value: 'ppm_p2o5' },
    });
    fireEvent.change(screen.getByLabelText('Fosfor miktarı'), {
      target: { value: '18' },
    });
    expect(screen.getByTestId('phosphorus-converted-preview')).toHaveTextContent('4,5');

    // Potasyum: 60 ppm K -> 18.08 kg/da
    fireEvent.change(screen.getByLabelText('Potasyum birimi'), {
      target: { value: 'ppm_k' },
    });
    fireEvent.change(screen.getByLabelText('Potasyum miktarı'), {
      target: { value: '60' },
    });
    expect(screen.getByTestId('potassium-converted-preview')).toHaveTextContent('18,08');

    // Tuzluluk: 650 µS/cm -> 0.65 mS/cm (Tuzsuz)
    fireEvent.change(screen.getByLabelText('Tuzluluk birimi'), {
      target: { value: 'ece_us_cm' },
    });
    fireEvent.change(screen.getByLabelText('Tuzluluk EC değeri'), {
      target: { value: '650' },
    });
    expect(screen.getByTestId('salinity-converted-preview')).toHaveTextContent('0,65');

    fireEvent.click(screen.getByRole('button', { name: 'Analizi Kaydet' }));
    await waitFor(() => {
      expect(onSave).toHaveBeenCalledWith(
        expect.objectContaining({
          texture: 'Killi-Tınlı',
          phosphorus: 4.5,
          potassium: 18.08,
          salinityEc: 0.65,
        }),
      );
    });
  });

  it('Faz 3: formda Bor (B), Kükürt (S), Toprak Derinliği, Drenaj ve Eğim alanlarını kaydeder ve kartta gösterir', async () => {
    const onSave = vi.fn().mockResolvedValue(undefined);
    render(
      <SoilAnalysisForm
        open={true}
        fields={testFields}
        defaultFieldId="f-soil-1"
        onClose={vi.fn()}
        onSave={onSave}
      />,
    );

    fireEvent.click(screen.getByRole('button', { name: /Bor.*Arazi Özellikleri/i }));
    fireEvent.change(screen.getByLabelText('Kükürt ppm'), { target: { value: '8.5' } });
    fireEvent.change(screen.getByLabelText('Bor ppm'), { target: { value: '0.4' } });
    fireEvent.change(screen.getByLabelText('Toprak derinliği sınıfı'), { target: { value: 'deep' } });
    fireEvent.change(screen.getByLabelText('Drenaj sınıfı'), { target: { value: 'good' } });
    fireEvent.change(screen.getByLabelText('Arazi eğim sınıfı'), { target: { value: 'flat' } });

    fireEvent.click(screen.getByRole('button', { name: 'Analizi Kaydet' }));
    await waitFor(() => {
      expect(onSave).toHaveBeenCalledWith(
        expect.objectContaining({
          sulfurPpm: 8.5,
          soilDepthClass: 'deep',
          drainageClass: 'good',
          slopeClass: 'flat',
          microElements: expect.objectContaining({ 'B (Bor)': 0.4 }),
        }),
      );
    });
  });

  it('Faz 2 (P1-1): 20 den fazla toprak analizinde ilk sayfayı 20 kartla sınırlar ve Daha Fazla Analiz Göster ile genişletir', () => {
    const manyAnalyses = Array.from({ length: 35 }, (_, i) => ({
      id: `sa-page-${i + 1}`,
      fieldId: 'f-soil-1',
      analysisDate: `2026-01-${String((i % 28) + 1).padStart(2, '0')}`,
      labName: `Lab #${i + 1}`,
      ph: 7.1,
      organicMatterPercent: 2.0,
      phosphorus: 8.5,
      potassium: 45,
      createdAt: '2026-01-01T00:00:00Z',
      updatedAt: '2026-01-01T00:00:00Z',
    }));

    render(
      <SoilAnalysisView
        fields={testFields}
        analyses={manyAnalyses}
        onOpenAddForm={vi.fn()}
        onDeleteAnalysis={vi.fn()}
      />,
    );

    expect(screen.getAllByTestId('soil-score-card')).toHaveLength(20);
    const loadMoreBtn = screen.getByTestId('soil-load-more-btn');
    expect(loadMoreBtn).toHaveTextContent(/15 kaldı/i);

    fireEvent.click(loadMoreBtn);
    expect(screen.getAllByTestId('soil-score-card')).toHaveLength(35);
    expect(screen.queryByTestId('soil-load-more-btn')).not.toBeInTheDocument();
  });
});
