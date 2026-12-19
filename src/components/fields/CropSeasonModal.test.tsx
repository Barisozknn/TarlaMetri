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

  it('aynı tarlada üst üste Ayçiçeği seçildiğinde canlı münavebe riski uyarısı gösterir', () => {
    render(
      <CropSeasonModal
        open={true}
        field={sampleField}
        seasons={[
          {
            id: 's-prev',
            fieldId: 'field-10',
            seasonLabel: '2025-2026 Sezonu',
            cropName: 'Ayçiçeği',
            plantingDate: '2025-04-15',
            status: 'harvested',
            createdAt: '2025-04-15T00:00:00Z',
            updatedAt: '2025-09-10T00:00:00Z',
          },
        ]}
        onClose={vi.fn()}
        onSubmit={vi.fn()}
      />,
    );

    // Önceki sezon Ayçiçeği, varsayılan Buğday -> uygun münavebe
    expect(screen.getByTestId('rotation-advice-card')).toHaveAttribute('data-level', 'good');

    // Ayçiçeği seçilince yüksek risk uyarısına dönmeli
    fireEvent.change(screen.getByLabelText('Ekili ürün seçin'), {
      target: { value: 'Ayçiçeği' },
    });
    const adviceCard = screen.getByTestId('rotation-advice-card');
    expect(adviceCard).toHaveAttribute('data-level', 'danger');
    expect(adviceCard).toHaveTextContent(/Üst üste Ayçiçeği/i);
  });

  it('ekim gideri ve ekimle birlikte taban gübresi bilgisini aynı anda gönderir, geçmiş tarih uyarısını gösterir', async () => {
    const onSubmit = vi.fn().mockResolvedValue(undefined);

    render(
      <CropSeasonModal
        open={true}
        field={sampleField}
        seasons={[
          {
            id: 's-future',
            fieldId: 'field-10',
            seasonLabel: '2026-2027 Sezonu',
            cropName: 'Buğday',
            plantingDate: '2026-10-20',
            status: 'active',
            createdAt: '2026-10-20T00:00:00Z',
            updatedAt: '2026-10-20T00:00:00Z',
          },
        ]}
        onClose={vi.fn()}
        onSubmit={onSubmit}
      />,
    );

    // Geçmiş bir tarih seçildiğinde geçmiş sezon bilgi bandı görünmeli
    fireEvent.change(screen.getByLabelText('Ekim Tarihi'), {
      target: { value: '2025-04-10' },
    });
    expect(screen.getByTestId('past-season-info-banner')).toHaveTextContent(
      /geçmiş sezon/i,
    );

    // Ekim gideri gir
    fireEvent.change(screen.getByLabelText('Ekim maliyeti TL'), {
      target: { value: '12500' },
    });

    // Ekimle birlikte taban gübresi kutusunu aç
    fireEvent.click(screen.getByLabelText(/Ekimle birlikte taban gübresi attım/i));
    expect(screen.getByTestId('planting-base-fertilizer-section')).toBeInTheDocument();

    fireEvent.change(screen.getByLabelText('Taban gübresi miktarı'), {
      target: { value: '20' },
    });
    fireEvent.change(screen.getByLabelText('Taban gübresi maliyeti TL'), {
      target: { value: '16000' },
    });

    fireEvent.click(screen.getByRole('button', { name: 'Ekim Dönemini Kaydet' }));

    await waitFor(() => {
      expect(onSubmit).toHaveBeenCalledWith(
        expect.objectContaining({
          plantingCost: 12500,
          baseFertilizer: expect.objectContaining({
            fertilizerType: 'DAP (18-46-0)',
            amount: 20,
            amountMode: 'perDekar',
            unit: 'kg',
            cost: 16000,
          }),
        }),
      );
    });
  });
});
