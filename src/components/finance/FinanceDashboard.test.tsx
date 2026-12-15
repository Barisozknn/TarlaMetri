import { describe, it, expect, vi } from 'vitest';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import type { CropSeason, Field, FinancialRecord } from '../../types';
import { FinanceDashboard } from './FinanceDashboard';
import { FinanceFormModal } from './FinanceFormModal';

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
    createdAt: '2026-01-01T00:00:00Z',
    updatedAt: '2026-01-01T00:00:00Z',
  },
  {
    id: 'f2',
    customName: 'Köy Önü Tarla',
    ownershipType: 'own',
    currentCrop: 'Ayçiçeği',
    color: '#facc15',
    calculatedAreaDekar: 60,
    geometry: {
      type: 'Polygon',
      coordinates: [[[32.52, 37.87], [32.53, 37.87], [32.53, 37.88], [32.52, 37.87]]],
    },
    center: [32.525, 37.875],
    createdAt: '2026-01-01T00:00:00Z',
    updatedAt: '2026-01-01T00:00:00Z',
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
    totalYieldKg: 20000,
    yieldPerDekarKg: 500,
    status: 'harvested',
    createdAt: '2025-10-15T00:00:00Z',
    updatedAt: '2026-06-25T00:00:00Z',
  },
];

const records: FinancialRecord[] = [
  {
    id: 'fin-1',
    fieldId: 'f1',
    recordType: 'expense',
    category: 'Gübre',
    date: '2026-03-10',
    amountTry: 80000,
    createdAt: '2026-03-10T00:00:00Z',
    updatedAt: '2026-03-10T00:00:00Z',
  },
  {
    id: 'fin-2',
    fieldId: 'f1',
    recordType: 'income',
    category: 'Ürün Satışı',
    date: '2026-07-05',
    amountTry: 220000,
    quantity: 20000,
    unit: 'kg',
    unitPriceTry: 11,
    createdAt: '2026-07-05T00:00:00Z',
    updatedAt: '2026-07-05T00:00:00Z',
  },
];

describe('FinanceDashboard & FinanceFormModal — Gelir-Gider ve Kârlılık Testleri', () => {
  it('toplam gelir, gider, net kâr ve 1 kg başabaş maliyeti gösterir', () => {
    render(
      <FinanceDashboard
        fields={fields}
        seasons={seasons}
        records={records}
        searchQuery=""
        onOpenNewRecord={vi.fn()}
        onDeleteRecord={vi.fn()}
      />,
    );

    expect(screen.getByTestId('finance-kpi-income')).toHaveTextContent('220.000');
    expect(screen.getByTestId('finance-kpi-expense')).toHaveTextContent('80.000');
    expect(screen.getByTestId('finance-kpi-net')).toHaveTextContent('+140.000');
    // 80.000 / 20.000 kg = 4 TL/kg
    expect(screen.getByTestId('field-profitability-table')).toHaveTextContent('4 TL/kg');
    expect(screen.getByTestId('expense-category-breakdown')).toHaveTextContent('Gübre');
  });

  it('formda miktar × birim fiyat ile tutar hesaplar ve çoklu tarlaya paylaştırma önizlemesi gösterir', async () => {
    const onSave = vi.fn().mockResolvedValue(undefined);
    const onClose = vi.fn();

    render(
      <FinanceFormModal
        open={true}
        fields={fields}
        defaultType="expense"
        onClose={onClose}
        onSave={onSave}
      />,
    );

    // 500 litre x 44 TL = 22.000 TL mazot
    fireEvent.change(screen.getByLabelText('Miktar'), { target: { value: '500' } });
    fireEvent.change(screen.getByLabelText('Birim fiyat TL'), { target: { value: '44' } });

    expect(screen.getByLabelText('Toplam tutar TL')).toHaveValue(22000);

    // Tüm tarlalara bölüştür (40 da -> 8.800 TL, 60 da -> 13.200 TL)
    fireEvent.click(screen.getByRole('button', { name: 'Tüm Tarlalara Bölüştür' }));
    const preview = screen.getByTestId('shared-expense-preview');
    expect(preview).toHaveTextContent('8.800 TL');
    expect(preview).toHaveTextContent('13.200 TL');

    fireEvent.click(
      screen.getByRole('button', { name: /2 Tarlaya Paylaştır ve Kaydet/i }),
    );

    await waitFor(() => {
      expect(onSave).toHaveBeenCalledWith(
        expect.objectContaining({
          fieldIds: ['f1', 'f2'],
          recordType: 'expense',
          amountTry: 22000,
          quantity: 500,
          unitPriceTry: 44,
        }),
      );
    });
    expect(onClose).toHaveBeenCalledTimes(1);
  });
});
