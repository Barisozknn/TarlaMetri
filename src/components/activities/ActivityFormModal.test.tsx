import { describe, it, expect, vi } from 'vitest';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import type { Field } from '../../types';
import { ActivityFormModal } from './ActivityFormModal';

const fields: Field[] = [
  {
    id: 'f-1',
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
    id: 'f-2',
    customName: 'Köy Önü Tarla',
    ownershipType: 'own',
    currentCrop: 'Buğday',
    color: '#eab308',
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

describe('ActivityFormModal — Gübreleme, İlaçlama, Hasat ve Toplu İşlem Formu', () => {
  it('çoklu tarla seçip çift yönlü gübre hesabıyla toplu gübreleme kaydeder', async () => {
    const onSaveActivity = vi.fn().mockResolvedValue(undefined);
    const onSaveHarvest = vi.fn();
    const onClose = vi.fn();

    render(
      <ActivityFormModal
        open={true}
        fields={fields}
        defaultFieldId="f-1"
        onClose={onClose}
        onSaveActivity={onSaveActivity}
        onSaveHarvest={onSaveHarvest}
      />,
    );

    // Tüm Buğday tarlalarını (40 + 60 = 100 dekar) tek tıkla seç
    fireEvent.click(screen.getByRole('button', { name: /Tüm Buğday \(2\)/i }));

    // Toplam moduna geçip 2500 kg gir -> 25 kg/da canlı hesaplanmalı
    fireEvent.click(screen.getByRole('button', { name: 'Toplam' }));
    fireEvent.change(screen.getByLabelText('Gübre miktarı'), {
      target: { value: '2500' },
    });

    expect(screen.getByTestId('fertilizer-live-calc')).toHaveTextContent('25 kg/da');

    fireEvent.click(screen.getByRole('button', { name: /2 Tarlaya Toplu Kaydet/i }));

    await waitFor(() => {
      expect(onSaveActivity).toHaveBeenCalledWith(
        expect.objectContaining({
          fieldIds: ['f-1', 'f-2'],
          activityType: 'fertilizer',
          fertilizer: expect.objectContaining({
            amount: 2500,
            amountMode: 'total',
            unit: 'kg',
          }),
        }),
      );
    });
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it('hasat ve verim girişinde ton biriminden canlı kg/da hesaplar ve kaydeder', async () => {
    const onSaveActivity = vi.fn();
    const onSaveHarvest = vi.fn().mockResolvedValue(undefined);
    const onClose = vi.fn();

    render(
      <ActivityFormModal
        open={true}
        fields={fields}
        defaultFieldId="f-1"
        defaultType="harvest"
        onClose={onClose}
        onSaveActivity={onSaveActivity}
        onSaveHarvest={onSaveHarvest}
      />,
    );

    fireEvent.change(screen.getByLabelText('Hasat birimi'), {
      target: { value: 'ton' },
    });
    fireEvent.change(screen.getByLabelText('Toplam hasat miktarı'), {
      target: { value: '22' },
    });
    fireEvent.change(screen.getByLabelText('Ürün kg satış fiyatı TL'), {
      target: { value: '12.5' },
    });

    // 22 ton / 40 dekar = 550 kg/da; 22000 kg * 12.5 TL/kg = 275.000 TL gelir
    expect(screen.getByTestId('harvest-live-calc')).toHaveTextContent('550 kg/da');
    expect(screen.getByTestId('harvest-live-revenue')).toHaveTextContent('275.000 TL');

    fireEvent.click(screen.getByRole('button', { name: 'İşlemi Kaydet' }));

    await waitFor(() => {
      expect(onSaveHarvest).toHaveBeenCalledWith(
        expect.objectContaining({
          fieldId: 'f-1',
          amount: 22,
          unit: 'ton',
          salePricePerKgTry: 12.5,
        }),
      );
    });
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it('mevcut işlemi düzenleme modunda önceden doldurur ve değişiklikleri kaydeder', async () => {
    const onUpdateActivity = vi.fn().mockResolvedValue(undefined);
    const onClose = vi.fn();

    render(
      <ActivityFormModal
        open={true}
        fields={fields}
        editingActivity={{
          id: 'act-edit-1',
          fieldId: 'f-1',
          activityType: 'fertilizer',
          date: '2026-03-10',
          cost: 6000,
          notes: 'Sabah rüzgarsız havada',
          fertilizerDetails: {
            fertilizerType: 'Üre (%46 N)',
            applicationStage: 'Üst Gübreleme',
            totalAmount: 800,
            unit: 'kg',
            amountPerDekar: 20,
          },
          createdAt: '2026-03-10T08:00:00Z',
          updatedAt: '2026-03-10T08:00:00Z',
        }}
        onClose={onClose}
        onSaveActivity={vi.fn()}
        onSaveHarvest={vi.fn()}
        onUpdateActivity={onUpdateActivity}
      />,
    );

    expect(screen.getByText('Tarımsal İşlemi Düzenle')).toBeInTheDocument();
    expect(screen.getByLabelText('İşlem notu')).toHaveValue('Sabah rüzgarsız havada');
    expect(screen.getByLabelText('İşlem maliyeti TL')).toHaveValue(6000);

    fireEvent.change(screen.getByLabelText('İşlem notu'), {
      target: { value: 'Yağmur öncesi uygulandı' },
    });
    fireEvent.change(screen.getByLabelText('İşlem maliyeti TL'), {
      target: { value: '7500' },
    });

    fireEvent.click(screen.getByRole('button', { name: 'Değişiklikleri Kaydet' }));

    await waitFor(() => {
      expect(onUpdateActivity).toHaveBeenCalledWith(
        expect.objectContaining({
          id: 'act-edit-1',
          fieldId: 'f-1',
          activityType: 'fertilizer',
          cost: 7500,
          notes: 'Yağmur öncesi uygulandı',
          fertilizer: expect.objectContaining({
            fertilizerType: 'Üre (%46 N)',
            amount: 20,
            amountMode: 'perDekar',
          }),
        }),
      );
    });
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it('kiralık tarlada hasat girilirken canlı ortaklık paylaşımını gösterir', () => {
    const rentedField: Field = {
      ...fields[0],
      id: 'f-rented',
      customName: 'Ortaklık Tarlası',
      ownershipType: 'rented',
      leaseInfo: {
        leaseType: 'crop_share',
        landlordSharePercent: 25,
        landlordName: 'Ahmet Bey',
      },
    };

    render(
      <ActivityFormModal
        open={true}
        fields={[rentedField]}
        defaultFieldId="f-rented"
        defaultType="harvest"
        onClose={vi.fn()}
        onSaveActivity={vi.fn()}
        onSaveHarvest={vi.fn()}
      />,
    );

    fireEvent.change(screen.getByLabelText('Toplam hasat miktarı'), {
      target: { value: '10000' },
    });
    fireEvent.change(screen.getByLabelText('Ürün kg satış fiyatı TL'), {
      target: { value: '10' },
    });

    const leasePreview = screen.getByTestId('harvest-lease-preview');
    expect(leasePreview).toHaveTextContent('2.500 kg');
    expect(leasePreview).toHaveTextContent('25.000 TL');
    expect(leasePreview).toHaveTextContent('7.500 kg');
    expect(leasePreview).toHaveTextContent('75.000 TL');
  });

  it('toprak işleme ekranında opsiyonel kullanılan alet/ekipman bilgisini kaydeder', async () => {
    const onSaveActivity = vi.fn().mockResolvedValue(undefined);
    const onClose = vi.fn();

    render(
      <ActivityFormModal
        open={true}
        fields={fields}
        defaultType="tillage"
        onClose={onClose}
        onSaveActivity={onSaveActivity}
        onSaveHarvest={vi.fn()}
      />,
    );

    // Hızlı seçim çipinden Pulluk seçilebilmeli veya elle yazılabilmeli
    fireEvent.click(screen.getByRole('button', { name: 'Pulluk' }));
    const equipInput = screen.getByLabelText('Kullanılan alet veya ekipman');
    expect(equipInput).toHaveValue('Pulluk');

    fireEvent.change(equipInput, { target: { value: "4'lü Pulluk" } });
    fireEvent.click(screen.getByRole('button', { name: 'İşlemi Kaydet' }));

    await waitFor(() => {
      expect(onSaveActivity).toHaveBeenCalledWith(
        expect.objectContaining({
          activityType: 'tillage',
          tillage: { equipment: "4'lü Pulluk" },
        }),
      );
    });
    expect(onClose).toHaveBeenCalledTimes(1);
  });
});
