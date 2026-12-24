import { describe, it, expect, vi } from 'vitest';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import type { CropSeason, Field, SubsidyRecord } from '../../types';
import { FinanceTabContainer } from './FinanceTabContainer';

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

const seasons: CropSeason[] = [];

const subsidies: SubsidyRecord[] = [
  {
    id: 'sub-1',
    fieldId: 'f1',
    seasonLabel: '2025-2026 Sezonu',
    subsidyYear: 2026,
    subsidyType: 'temel_mazot_gubre',
    cropName: 'Buğday',
    areaDekar: 40,
    unitRateTryPerDekar: 244,
    expectedAmountTry: 9760,
    status: 'approved',
    createdAt: '2026-03-01T00:00:00Z',
    updatedAt: '2026-03-01T00:00:00Z',
  },
];

describe('FinanceTabContainer & SubsidyDashboard — Faz 4 Tarım Destekleri (ÇKS)', () => {
  it('Tarım Destekleri (ÇKS) alt sekmesine geçer, KPI özetini gösterir, tek tıkla Gelirlere Aktar ve Toplu ÇKS formunu çalıştırır', async () => {
    const onSaveSubsidy = vi.fn().mockResolvedValue(undefined);
    const onCreateBulkSubsidies = vi.fn().mockResolvedValue(undefined);
    const onUpdateStatus = vi.fn().mockResolvedValue(undefined);
    const onTransferToFinance = vi.fn().mockResolvedValue(undefined);
    const onDeleteSubsidy = vi.fn().mockResolvedValue(undefined);

    render(
      <FinanceTabContainer
        fields={fields}
        seasons={seasons}
        records={[]}
        subsidies={subsidies}
        onOpenNewRecord={vi.fn()}
        onDeleteRecord={vi.fn()}
        onSaveSubsidy={onSaveSubsidy}
        onCreateBulkSubsidies={onCreateBulkSubsidies}
        onUpdateSubsidyStatus={onUpdateStatus}
        onTransferSubsidyToFinance={onTransferToFinance}
        onDeleteSubsidy={onDeleteSubsidy}
      />,
    );

    // ÇKS alt sekmesine geç
    fireEvent.click(screen.getByTestId('finance-subtab-subsidies'));
    expect(screen.getByTestId('subsidy-dashboard')).toBeInTheDocument();
    expect(screen.getByTestId('subsidy-kpi-expected')).toHaveTextContent('9.760');
    expect(screen.getByTestId('subsidy-kpi-pending')).toHaveTextContent('9.760');

    // Tek tıkla Gelirlere Aktar
    fireEvent.click(screen.getByTestId('subsidy-transfer-btn'));
    await waitFor(() => {
      expect(onTransferToFinance).toHaveBeenCalledWith('sub-1');
    });
    expect(screen.getByTestId('subsidy-transfer-toast')).toHaveTextContent(
      /Gelir & Gider defterine aktarıldı/i,
    );

    // Toplu ÇKS Oluştur modalını aç ve 2 tarla (100 da × 300 TL/da = 30.000 TL) kaydet
    fireEvent.click(screen.getByTestId('subsidy-bulk-btn'));
    fireEvent.change(screen.getByLabelText('Birim destek TL/dekar'), {
      target: { value: '300' },
    });
    expect(screen.getByTestId('bulk-subsidy-preview')).toHaveTextContent('30.000 TL');

    fireEvent.click(screen.getByRole('button', { name: /2 Tarlaya Oluştur/i }));
    await waitFor(() => {
      expect(onCreateBulkSubsidies).toHaveBeenCalledWith(
        expect.objectContaining({
          unitRateTryPerDekar: 300,
          subsidyType: 'temel_mazot_gubre',
        }),
      );
    });
  });
});
