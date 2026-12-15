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

    const table = screen.getByTestId('soil-comparison-table');
    expect(table).toHaveTextContent('Yıllar Arası Karşılaştırma — Dere Boyu Tarla');
    expect(table).toHaveTextContent('İyileşti');
    expect(table).toHaveTextContent('Dikkat / Kötüleşti');

    expect(screen.getAllByTestId('soil-score-card')).toHaveLength(2);
    expect(screen.getAllByText('İdeal / Nötr').length).toBeGreaterThanOrEqual(1);
    expect(screen.getAllByText('Fazla Kireçli').length).toBeGreaterThanOrEqual(1);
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
});
