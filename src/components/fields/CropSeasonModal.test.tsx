import { describe, it, expect, vi } from 'vitest';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import type { Field } from '../../types';
import { CropSeasonModal } from './CropSeasonModal';

const sampleField: Field = {
  id: 'field-10',
  customName: 'Dere Boyu Tarla',
  ownershipType: 'own',
  color: '#eab308',
  calculatedAreaDekar: 40,
  geometry: {
    type: 'Polygon',
    coordinates: [
      [
        [32.5, 37.87],
        [32.502, 37.87],
        [32.502, 37.872],
        [32.5, 37.872],
        [32.5, 37.87],
      ],
    ],
  },
  center: [32.501, 37.871],
  createdAt: '2026-01-01T00:00:00Z',
  updatedAt: '2026-01-01T00:00:00Z',
};

describe('CropSeasonModal — Ekim Dönemi Başlatma ve Özel Ürün Ekleme', () => {
  it('özel ürün ekler, toplam tohum miktarını hesaplar ve formu kaydeder', async () => {
    const handleSubmit = vi.fn().mockResolvedValue(undefined);
    const handleClose = vi.fn();

    render(
      <CropSeasonModal
        open={true}
        field={sampleField}
        onClose={handleClose}
        onSubmit={handleSubmit}
      />,
    );

    // Özel ürün girişine geç
    fireEvent.click(screen.getByRole('button', { name: /\+ Özel Ürün Ekle/i }));
    fireEvent.change(screen.getByLabelText('Özel ürün adı'), {
      target: { value: 'Aspir' },
    });

    fireEvent.change(screen.getByLabelText('Ekim Tarihi'), {
      target: { value: '2026-10-20' },
    });
    fireEvent.change(screen.getByLabelText('Tohum veya fidan çeşidi'), {
      target: { value: 'Dinçer' },
    });
    fireEvent.change(screen.getByLabelText('Dekara tohum miktarı'), {
      target: { value: '4.5' },
    });

    // 4.5 kg/da * 40 dekar = 180 kg canlı öngörü
    expect(screen.getByText(/Toplam tahmini tohum: 180 kg/i)).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: 'Ekim Dönemini Kaydet' }));

    await waitFor(() => {
      expect(handleSubmit).toHaveBeenCalledWith(
        expect.objectContaining({
          fieldId: 'field-10',
          cropName: 'Aspir',
          variety: 'Dinçer',
          plantingDate: '2026-10-20',
          seasonLabel: '2026-2027 Sezonu',
          seedAmountKgPerDekar: 4.5,
        }),
      );
    });
    expect(handleClose).toHaveBeenCalledTimes(1);
  });

  it('Tahıllar kategorisinde Tritikale ve Çavdar seçeneklerini sunar', () => {
    render(
      <CropSeasonModal
        open={true}
        field={sampleField}
        onClose={vi.fn()}
        onSubmit={vi.fn()}
      />,
    );

    const cropSelect = screen.getByLabelText('Ekili ürün seçin');
    expect(cropSelect).toHaveTextContent('Tritikale');
    expect(cropSelect).toHaveTextContent('Çavdar');
  });
});
