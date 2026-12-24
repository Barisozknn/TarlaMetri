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

  it('tek tarla seçildiğinde Dekara Net Kazanç sadece seçili tarlanın alanına bölünür, hızlı tarih filtreleri ve sezon seçimi çalışır', async () => {
    const onUpdateSeason = vi.fn();

    render(
      <FinanceDashboard
        fields={fields}
        seasons={seasons}
        records={records}
        searchQuery=""
        onOpenNewRecord={vi.fn()}
        onDeleteRecord={vi.fn()}
        onUpdateRecordSeason={onUpdateSeason}
      />,
    );

    // Tüm tarlalar (40 + 60 = 100 da): +140.000 / 100 = 1.400 TL/da
    expect(screen.getByTestId('finance-kpi-per-dekar')).toHaveTextContent('1.400');
    expect(screen.getByTestId('finance-kpi-dekar-scope')).toHaveTextContent('100 dekar toplam');

    // Sadece Dere Boyu Tarla (40 da) seçilince: +140.000 / 40 = 3.500 TL/da olmalı
    fireEvent.change(screen.getByLabelText('Finans tarla filtresi'), {
      target: { value: 'f1' },
    });
    expect(screen.getByTestId('finance-kpi-per-dekar')).toHaveTextContent('3.500');
    expect(screen.getByTestId('finance-kpi-dekar-scope')).toHaveTextContent(
      '40 dekar (Dere Boyu Tarla)',
    );

    // Hızlı tarih filtresi: Geçen Sezon (2025) -> 2026 kayıtları filtrelenmeli
    fireEvent.click(screen.getByRole('button', { name: 'Geçen Sezon' }));
    expect(screen.getByTestId('finance-kpi-income')).toHaveTextContent('0');

    // Tüm Zamanlar'a dön -> kayıtlar geri gelmeli
    fireEvent.click(screen.getByRole('button', { name: 'Tüm Zamanlar' }));
    expect(screen.getByTestId('finance-kpi-income')).toHaveTextContent('220.000');

    // Satır içinden sezon etiketi değiştirme çalışmalı
    const seasonSelect = screen.getByLabelText('Ürün Satışı kaydı sezonu');
    fireEvent.change(seasonSelect, { target: { value: 's1' } });
    expect(onUpdateSeason).toHaveBeenCalledWith('fin-2', 's1');

    // Finans sezon filtresi çalışmalı
    const financeSeasonFilter = screen.getByLabelText('Finans sezon filtresi');
    fireEvent.change(financeSeasonFilter, { target: { value: '2025-2026 Sezonu' } });
    expect(screen.getByTestId('finance-kpi-income')).toHaveTextContent('220.000');
  });

  it('FinanceFormModal tek tarlada sezon seçici gösterir ve seçili sezonu kaydeder', async () => {
    const onSave = vi.fn().mockResolvedValue(undefined);

    render(
      <FinanceFormModal
        open={true}
        fields={fields}
        seasons={seasons}
        defaultType="income"
        defaultFieldId="f1"
        onClose={vi.fn()}
        onSave={onSave}
      />,
    );

    const seasonSelect = screen.getByLabelText('Ait olduğu sezon');
    expect(seasonSelect).toHaveValue('s1');

    fireEvent.change(screen.getByLabelText('Toplam tutar TL'), {
      target: { value: '25000' },
    });
    fireEvent.click(screen.getByRole('button', { name: 'Kaydet' }));

    await waitFor(() => {
      expect(onSave).toHaveBeenCalledWith(
        expect.objectContaining({
          fieldIds: ['f1'],
          seasonId: 's1',
          amountTry: 25000,
        }),
      );
    });
  });

  it('Finans Hareketleri 8 veriden fazlaysa kendi içinde kaydırmalı olur ve Toprak Analizi giderini Gider Dağılımında gösterir', () => {
    const nineRecords: FinancialRecord[] = Array.from({ length: 9 }, (_, i) => ({
      id: `fin-many-${i}`,
      fieldId: 'f1',
      recordType: 'expense',
      category: i === 0 ? 'Toprak Analizi' : 'Gübre',
      date: `2026-03-${String(10 + i).padStart(2, '0')}`,
      amountTry: 1000 * (i + 1),
      createdAt: `2026-03-${String(10 + i).padStart(2, '0')}T00:00:00Z`,
      updatedAt: `2026-03-${String(10 + i).padStart(2, '0')}T00:00:00Z`,
    }));

    render(
      <FinanceDashboard
        fields={fields}
        seasons={seasons}
        records={nineRecords}
        searchQuery=""
        onOpenNewRecord={vi.fn()}
        onDeleteRecord={vi.fn()}
      />,
    );

    expect(screen.getByTestId('expense-category-breakdown')).toHaveTextContent(
      'Toprak Analizi',
    );
    const ledger = screen.getByTestId('finance-ledger-list');
    expect(ledger.className).toContain('overflow-y-auto');
    expect(ledger.className).toContain('max-h-[560px]');
  });

  it('Gelir & Gider Rapor butonundan dışa aktarım modalını açar ve tüm formatları sunar', () => {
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

    const reportBtn = screen.getByTestId('finance-open-export-modal-btn');
    expect(reportBtn).toHaveTextContent('Raporla');
    expect(screen.queryByTestId('finance-quick-excel-btn')).not.toBeInTheDocument();
    fireEvent.click(reportBtn);

    expect(screen.getByTestId('report-export-modal')).toHaveTextContent(
      'Gelir & Gider Raporu Dışa Aktar',
    );
    expect(screen.getByTestId('export-modal-pdf-btn')).toBeEnabled();
    expect(screen.getByTestId('export-modal-xlsx-btn')).toBeEnabled();
    expect(screen.getByTestId('export-modal-print-btn')).toBeEnabled();
    expect(screen.getByTestId('export-modal-csv-btn')).toBeEnabled();
  });
});
