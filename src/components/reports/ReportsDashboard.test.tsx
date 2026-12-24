import { describe, it, expect, vi } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';
import type { CropSeason, Field, FieldActivity, SoilAnalysis } from '../../types';
import { ReportsDashboard } from './ReportsDashboard';

const fields: Field[] = [
  {
    id: 'f1',
    customName: 'Dere Boyu Tarla',
    ownershipType: 'own',
    currentCrop: 'Buğday',
    color: '#eab308',
    calculatedAreaDekar: 40,
    geometry: {
      type: 'Polygon',
      coordinates: [[[32.5, 37.87], [32.51, 37.87], [32.51, 37.88], [32.5, 37.87]]],
    },
    center: [32.505, 37.875],
    createdAt: '2025-01-01T00:00:00Z',
    updatedAt: '2025-01-01T00:00:00Z',
  },
];

const seasons: CropSeason[] = [
  {
    id: 's1',
    fieldId: 'f1',
    seasonLabel: '2025-2026 Sezonu',
    cropName: 'Buğday',
    plantingDate: '2025-10-15',
    harvestDate: '2026-06-25',
    totalYieldKg: 24000,
    yieldPerDekarKg: 600,
    status: 'harvested',
    createdAt: '2025-10-15T00:00:00Z',
    updatedAt: '2026-06-25T00:00:00Z',
  },
];

const activities: FieldActivity[] = [
  {
    id: 'a1',
    fieldId: 'f1',
    seasonId: 's1',
    activityType: 'fertilizer',
    date: '2026-03-10',
    cost: 16000,
    fertilizerDetails: {
      fertilizerType: 'Üre (%46 N)',
      totalAmount: 1000,
      unit: 'kg',
      amountPerDekar: 25,
    },
    createdAt: '2026-03-10T00:00:00Z',
    updatedAt: '2026-03-10T00:00:00Z',
  },
  {
    id: 'a2',
    fieldId: 'f1',
    seasonId: 's1',
    activityType: 'harvest',
    date: '2026-06-25',
    harvestDetails: {
      totalYieldKg: 24000,
      yieldPerDekarKg: 600,
    },
    createdAt: '2026-06-25T00:00:00Z',
    updatedAt: '2026-06-25T00:00:00Z',
  },
];

const soilAnalyses: SoilAnalysis[] = [];

describe('ReportsDashboard — İstatistik, Verim Karşılaştırması ve Filtreleme', () => {
  it('gübre tüketimi, verim karşılaştırması ve münavebeyi gösterir ve tarih filtresiyle günceller', () => {
    render(
      <ReportsDashboard
        fields={fields}
        seasons={seasons}
        activities={activities}
        soilAnalyses={soilAnalyses}
        searchQuery=""
      />,
    );

    expect(screen.getByTestId('kpi-total-records')).toHaveTextContent('2');
    expect(screen.getByTestId('kpi-avg-yield')).toHaveTextContent('600');
    expect(screen.getByTestId('fertilizer-summary-panel')).toHaveTextContent('Üre (%46 N)');
    expect(screen.getByTestId('yield-comparison-panel')).toHaveTextContent('600 kg/da');
    expect(screen.getByTestId('crop-rotation-panel')).toHaveTextContent('Buğday');

    // Tarih aralığını sadece Mart 2026 ile sınırla -> Hasat (Haziran) hariç kalmalı
    fireEvent.change(screen.getByLabelText('Başlangıç tarihi'), {
      target: { value: '2026-03-01' },
    });
    fireEvent.change(screen.getByLabelText('Bitiş tarihi'), {
      target: { value: '2026-03-31' },
    });

    expect(screen.getByTestId('kpi-total-records')).toHaveTextContent('1');
    expect(screen.getByTestId('kpi-total-harvest')).toHaveTextContent('0');
  });

  it('ilaçlama, ekim, sulama, toprak işleme ve toprak analizi özet panellerini gösterir', () => {
    const extendedActivities: FieldActivity[] = [
      ...activities,
      {
        id: 'a-plant',
        fieldId: 'f1',
        seasonId: 's1',
        activityType: 'planting',
        date: '2025-10-15',
        notes: 'Buğday ekimi (2025-2026 Sezonu) • 22 kg/da tohum',
        createdAt: '2025-10-15T00:00:00Z',
        updatedAt: '2025-10-15T00:00:00Z',
      },
      {
        id: 'a-pest',
        fieldId: 'f1',
        seasonId: 's1',
        activityType: 'pesticide',
        date: '2026-04-05',
        cost: 3200,
        pesticideDetails: {
          productName: 'Mustang',
          category: 'Herbisit (Yabancı Ot İlacı)',
          targetPest: 'Geniş yapraklı otlar',
        },
        createdAt: '2026-04-05T00:00:00Z',
        updatedAt: '2026-04-05T00:00:00Z',
      },
      {
        id: 'a-irr',
        fieldId: 'f1',
        seasonId: 's1',
        activityType: 'irrigation',
        date: '2026-05-10',
        cost: 2500,
        notes: 'Yağmurlama 6 saat',
        createdAt: '2026-05-10T00:00:00Z',
        updatedAt: '2026-05-10T00:00:00Z',
      },
      {
        id: 'a-till',
        fieldId: 'f1',
        seasonId: 's1',
        activityType: 'tillage',
        date: '2025-09-20',
        cost: 4100,
        notes: 'Pulluk ile derin sürüm',
        createdAt: '2025-09-20T00:00:00Z',
        updatedAt: '2025-09-20T00:00:00Z',
      },
    ];

    const extendedSoil: SoilAnalysis[] = [
      {
        id: 'soil-1',
        fieldId: 'f1',
        analysisDate: '2025-09-01',
        labName: 'Konya Ziraat Lab',
        ph: 7.4,
        organicMatterPercent: 1.9,
        createdAt: '2025-09-01T00:00:00Z',
        updatedAt: '2025-09-01T00:00:00Z',
      },
    ];

    render(
      <ReportsDashboard
        fields={fields}
        seasons={seasons}
        activities={extendedActivities}
        soilAnalyses={extendedSoil}
        searchQuery=""
      />,
    );

    expect(screen.getByTestId('activity-type-breakdown-panel')).toHaveTextContent('İlaçlama');
    expect(screen.getByTestId('pesticide-summary-panel')).toHaveTextContent('Mustang');
    expect(screen.getByTestId('planting-summary-panel')).toHaveTextContent('Buğday ekimi');
    expect(screen.getByTestId('irrigation-summary-panel')).toHaveTextContent('Yağmurlama 6 saat');
    expect(screen.getByTestId('tillage-summary-panel')).toHaveTextContent('Pulluk ile derin sürüm');
    expect(screen.getByTestId('soil-summary-panel')).toHaveTextContent('pH: 7.4');
  });

  it('ürün rotasyonu panelinde üst üste aynı ürün ekiminde münavebe risk rozeti gösterir', () => {
    const repeatedSeasons: CropSeason[] = [
      {
        id: 's-old',
        fieldId: 'f1',
        seasonLabel: '2024-2025 Sezonu',
        cropName: 'Ayçiçeği',
        plantingDate: '2024-04-10',
        status: 'harvested',
        createdAt: '2024-04-10T00:00:00Z',
        updatedAt: '2024-09-10T00:00:00Z',
      },
      {
        id: 's-new',
        fieldId: 'f1',
        seasonLabel: '2025-2026 Sezonu',
        cropName: 'Ayçiçeği',
        plantingDate: '2025-04-12',
        status: 'active',
        createdAt: '2025-04-12T00:00:00Z',
        updatedAt: '2025-04-12T00:00:00Z',
      },
    ];

    render(
      <ReportsDashboard
        fields={fields}
        seasons={repeatedSeasons}
        activities={activities}
        soilAnalyses={soilAnalyses}
        searchQuery=""
      />,
    );

    expect(screen.getByTestId('rotation-status-badge')).toHaveTextContent('Yüksek Risk');
    expect(screen.getByTestId('crop-rotation-panel')).toHaveTextContent(/Üst üste Ayçiçeği/i);
  });

  it('Saf NPK Gübre Bütçesi panelinde atılan Üre ve DAP gübrelerinden saf N ve P₂O₅ değerlerini gösterir', () => {
    const fertActivities: FieldActivity[] = [
      {
        id: 'f-ure',
        fieldId: 'f1',
        activityType: 'fertilizer',
        date: '2026-03-10',
        fertilizerDetails: {
          fertilizerType: 'Üre (%46 N)',
          totalAmount: 1000,
          unit: 'kg',
          amountPerDekar: 25,
        },
        createdAt: '2026-03-10T00:00:00Z',
        updatedAt: '2026-03-10T00:00:00Z',
      },
      {
        id: 'f-dap',
        fieldId: 'f1',
        activityType: 'fertilizer',
        date: '2025-10-15',
        fertilizerDetails: {
          fertilizerType: 'DAP (18-46-0)',
          totalAmount: 800,
          unit: 'kg',
          amountPerDekar: 20,
        },
        createdAt: '2025-10-15T00:00:00Z',
        updatedAt: '2025-10-15T00:00:00Z',
      },
    ];

    render(
      <ReportsDashboard
        fields={fields}
        seasons={seasons}
        activities={fertActivities}
        soilAnalyses={[]}
        searchQuery=""
      />,
    );

    const npkPanel = screen.getByTestId('npk-budget-panel');
    // 40 dekar f1: 1000 kg Üre (460 kg N) + 800 kg DAP (144 kg N, 368 kg P2O5)
    // Toplam N = 604 kg (15,1 kg/da), P2O5 = 368 kg (9,2 kg/da)
    expect(npkPanel).toHaveTextContent('15,1');
    expect(npkPanel).toHaveTextContent('604');
    expect(npkPanel).toHaveTextContent('9,2');
    expect(npkPanel).toHaveTextContent('368');
  });

  it('ürün rotasyonunda 4 ten fazla sezon varsa varsayılan son 4 sezonu gösterir ve önceki sezonlar tek tıkla açılır', () => {
    const sixSeasons: CropSeason[] = [
      { id: 'rot-1', fieldId: 'f1', seasonLabel: '2020-2021 Sezonu', cropName: 'Nohut', plantingDate: '2020-03-10', status: 'harvested', createdAt: '2020-03-10T00:00:00Z', updatedAt: '2020-07-10T00:00:00Z' },
      { id: 'rot-2', fieldId: 'f1', seasonLabel: '2021-2022 Sezonu', cropName: 'Arpa', plantingDate: '2021-10-10', status: 'harvested', createdAt: '2021-10-10T00:00:00Z', updatedAt: '2022-06-20T00:00:00Z' },
      { id: 'rot-3', fieldId: 'f1', seasonLabel: '2022-2023 Sezonu', cropName: 'Ayçiçeği', plantingDate: '2023-04-10', status: 'harvested', createdAt: '2023-04-10T00:00:00Z', updatedAt: '2023-09-10T00:00:00Z' },
      { id: 'rot-4', fieldId: 'f1', seasonLabel: '2023-2024 Sezonu', cropName: 'Buğday', plantingDate: '2023-10-15', status: 'harvested', createdAt: '2023-10-15T00:00:00Z', updatedAt: '2024-06-25T00:00:00Z' },
      { id: 'rot-5', fieldId: 'f1', seasonLabel: '2024-2025 Sezonu', cropName: 'Ayçiçeği', plantingDate: '2025-04-10', status: 'harvested', createdAt: '2025-04-10T00:00:00Z', updatedAt: '2025-09-10T00:00:00Z' },
      { id: 'rot-6', fieldId: 'f1', seasonLabel: '2025-2026 Sezonu', cropName: 'Buğday', plantingDate: '2025-10-20', status: 'active', createdAt: '2025-10-20T00:00:00Z', updatedAt: '2025-10-20T00:00:00Z' },
    ];

    render(
      <ReportsDashboard
        fields={fields}
        seasons={sixSeasons}
        activities={[]}
        soilAnalyses={[]}
        searchQuery=""
      />,
    );

    const panel = screen.getByTestId('crop-rotation-panel');
    // İlk 2 eski sezon gizli, "+2 önceki sezon" butonu görünmeli
    expect(panel).not.toHaveTextContent('2020-2021');
    expect(panel).toHaveTextContent('2025-2026');
    const expandBtn = screen.getByRole('button', { name: '+2 önceki sezon' });

    // Tıklanınca tüm 6 sezon açılmalı ve daraltma butonu görünmeli
    fireEvent.click(expandBtn);
    expect(panel).toHaveTextContent('2020-2021');
    expect(panel).toHaveTextContent('Nohut');

    fireEvent.click(screen.getByRole('button', { name: 'Son 4 sezonu göster' }));
    expect(panel).not.toHaveTextContent('2020-2021');
  });

  it('Faz 2 (P1-1): 20 den fazla tarla rotasyonu ve hasat veriminde başlangıçta 20 satır gösterip Daha Fazla Göster ile açar', () => {
    const manyFields: Field[] = Array.from({ length: 30 }, (_, i) => ({
      id: `f-many-${i + 1}`,
      customName: `Tarla ${String(i + 1).padStart(2, '0')}`,
      ownershipType: 'own',
      currentCrop: 'Buğday',
      color: '#eab308',
      calculatedAreaDekar: 25,
      geometry: {
        type: 'Polygon',
        coordinates: [[[32.5, 37.87], [32.51, 37.87], [32.51, 37.88], [32.5, 37.87]]],
      },
      center: [32.505, 37.875],
      createdAt: '2025-01-01T00:00:00Z',
      updatedAt: '2025-01-01T00:00:00Z',
    }));
    const manySeasons: CropSeason[] = manyFields.map((f, i) => ({
      id: `s-many-${i + 1}`,
      fieldId: f.id,
      seasonLabel: '2025-2026 Sezonu',
      cropName: 'Buğday',
      plantingDate: '2025-10-15',
      harvestDate: '2026-07-01',
      totalYieldKg: 10000 + i * 100,
      yieldPerDekarKg: 400 + i * 4,
      status: 'harvested',
      createdAt: '2025-10-15T00:00:00Z',
      updatedAt: '2026-07-01T00:00:00Z',
    }));

    const manyHarvestActivities: FieldActivity[] = manyFields.map((f, i) => ({
      id: `harv-many-${i + 1}`,
      fieldId: f.id,
      seasonId: `s-many-${i + 1}`,
      activityType: 'harvest',
      date: '2026-07-01',
      harvestDetails: {
        totalYieldKg: 10000 + i * 100,
        yieldPerDekarKg: 400 + i * 4,
      },
      createdAt: '2026-07-01T00:00:00Z',
      updatedAt: '2026-07-01T00:00:00Z',
    }));

    render(
      <ReportsDashboard
        fields={manyFields}
        seasons={manySeasons}
        activities={manyHarvestActivities}
        soilAnalyses={[]}
        searchQuery=""
      />,
    );

    const yieldMoreBtn = screen.getByRole('button', {
      name: /Daha Fazla Verim Göster \(10 kaldı\)/i,
    });
    fireEvent.click(yieldMoreBtn);
    expect(
      screen.queryByRole('button', { name: /Daha Fazla Verim Göster/i }),
    ).not.toBeInTheDocument();

    const rotMoreBtn = screen.getByTestId('reports-rotations-load-more');
    expect(rotMoreBtn).toHaveTextContent(/10 kaldı/i);
    fireEvent.click(rotMoreBtn);
    expect(screen.queryByTestId('reports-rotations-load-more')).not.toBeInTheDocument();
  });

  it('PDF & Rapor modalını açar, işletme adını kaydeder, bölüm seçimlerini uygular ve pop-up açmadan A4 yazdırmayı tetikler', () => {
    window.localStorage.clear();
    const openSpy = vi.spyOn(window, 'open');

    render(
      <ReportsDashboard
        fields={fields}
        seasons={seasons}
        activities={activities}
        soilAnalyses={soilAnalyses}
        searchQuery=""
      />,
    );

    // Tarla filtresini seç (raporda UUID değil tarla adı görünmeli)
    fireEvent.click(screen.getByRole('button', { name: 'Dere Boyu Tarla' }));

    // Rapor butonunu doğrula ve modalı aç
    const reportBtn = screen.getByTestId('reports-open-export-modal-btn');
    expect(reportBtn).toHaveTextContent('Raporla');
    expect(screen.queryByTestId('reports-quick-excel-btn')).not.toBeInTheDocument();
    fireEvent.click(reportBtn);
    const modal = screen.getByTestId('report-export-modal');
    expect(modal).toBeInTheDocument();

    // İşletme adı gir
    fireEvent.change(screen.getByLabelText(/İşletme \/ Çiftçi Adı/i), {
      target: { value: 'Özkan Tarım İşletmesi' },
    });

    // A4 Yazdır butonuna bas -> pop-up (window.open) açılmadan gizli iframe ile çalışmalı
    fireEvent.click(screen.getByTestId('export-modal-print-btn'));
    expect(openSpy).not.toHaveBeenCalled();
    expect(screen.getByTestId('export-modal-status')).toHaveTextContent(
      /A4 yazdırma önizlemesi açıldı/i,
    );
    expect(window.localStorage.getItem('tarlametri_report_farm_name_v1')).toBe(
      'Özkan Tarım İşletmesi',
    );

    // Tüm bölümleri kaldırınca PDF/Excel/Yazdır butonları kilitlenmeli
    fireEvent.click(screen.getByRole('button', { name: 'Tümünü Kaldır' }));
    expect(screen.getByTestId('export-modal-pdf-btn')).toBeDisabled();
    expect(screen.getByTestId('export-modal-xlsx-btn')).toBeDisabled();
    expect(screen.getByTestId('export-modal-print-btn')).toBeDisabled();

    openSpy.mockRestore();
  });
});
