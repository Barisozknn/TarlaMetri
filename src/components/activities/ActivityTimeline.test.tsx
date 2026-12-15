import { describe, it, expect, vi } from 'vitest';
import { render, screen, fireEvent, within } from '@testing-library/react';
import type { CropSeason, Field, FieldActivity } from '../../types';
import { ActivityTimeline } from './ActivityTimeline';

const sampleFields: Field[] = [
  {
    id: 'f-1',
    customName: 'Tosba Çayırı (189/1)',
    ownershipType: 'own',
    currentCrop: 'Buğday',
    color: '#eab308',
    calculatedAreaDekar: 7.67,
    geometry: {
      type: 'Polygon',
      coordinates: [[[32.5, 37.87], [32.51, 37.87], [32.51, 37.88], [32.5, 37.87]]],
    },
    center: [32.505, 37.875],
    createdAt: '2025-01-01T00:00:00Z',
    updatedAt: '2025-01-01T00:00:00Z',
  },
];

const sampleSeasons: CropSeason[] = [
  {
    id: 's-1',
    fieldId: 'f-1',
    seasonLabel: '2024-2025 Sezonu',
    cropName: 'Buğday',
    plantingDate: '2024-10-20',
    harvestDate: '2025-07-10',
    totalYieldKg: 3500,
    yieldPerDekarKg: 456.32,
    salePricePerKgTry: 12,
    totalRevenueTry: 42000,
    status: 'harvested',
    createdAt: '2024-10-20T00:00:00Z',
    updatedAt: '2025-07-10T00:00:00Z',
  },
];

const sampleActivities: FieldActivity[] = [
  {
    id: 'act-1',
    fieldId: 'f-1',
    seasonId: 's-1',
    activityType: 'harvest',
    date: '2025-07-10',
    cost: 4500,
    notes: 'Biçerdöver öğleden sonra girdi, rutubet düşüktü',
    harvestDetails: {
      totalYieldKg: 3500,
      yieldPerDekarKg: 456.32,
      moistureOrQuality: '%11 nem',
      salePricePerKgTry: 12,
      totalRevenueTry: 42000,
    },
    createdAt: '2025-07-10T10:00:00Z',
    updatedAt: '2025-07-10T10:00:00Z',
  },
];

describe('ActivityTimeline — İşlem Notları, Detay Penceresi ve Düzenleme', () => {
  it('kartta notu ve hasat gelirini gösterir; karta tıklayınca detay penceresi açılır ve düzenleme başlatılabilir', () => {
    const onEditActivity = vi.fn();
    const onDeleteActivity = vi.fn();
    const onOpenNewPlanting = vi.fn();

    render(
      <ActivityTimeline
        fields={sampleFields}
        seasons={sampleSeasons}
        activities={sampleActivities}
        searchQuery=""
        onOpenNewActivity={vi.fn()}
        onOpenNewPlanting={onOpenNewPlanting}
        onEditActivity={onEditActivity}
        onDeleteActivity={onDeleteActivity}
      />,
    );

    // + Ekim butonu görünür olmalı ve tetiklenmeli
    fireEvent.click(screen.getByRole('button', { name: /\+ Ekim/i }));
    expect(onOpenNewPlanting).toHaveBeenCalledTimes(1);

    const card = screen.getByTestId('activity-timeline-card');
    expect(within(card).getByTestId('activity-card-note')).toHaveTextContent(
      'Biçerdöver öğleden sonra girdi, rutubet düşüktü',
    );
    expect(card).toHaveTextContent('+42.000 TL Gelir');

    // Kartın yanındaki Düzenle butonuna tıklayınca detay açılmadan doğrudan düzenleme tetiklenmeli
    fireEvent.click(within(card).getByRole('button', { name: 'Kaydı düzenle' }));
    expect(onEditActivity).toHaveBeenCalledTimes(1);
    expect(onEditActivity).toHaveBeenCalledWith(sampleActivities[0]);
    expect(screen.queryByTestId('activity-detail-modal')).not.toBeInTheDocument();

    // Kartın kendisine tıklayınca detay modalı açılmalı
    fireEvent.click(card);
    const detailModal = screen.getByTestId('activity-detail-modal');
    expect(detailModal).toBeInTheDocument();
    expect(within(detailModal).getByTestId('activity-detail-notes')).toHaveTextContent(
      'Biçerdöver öğleden sonra girdi, rutubet düşüktü',
    );
    expect(detailModal).toHaveTextContent('12 TL/kg');
    expect(detailModal).toHaveTextContent('+42.000 TL');

    // Detay penceresindeki "İşlemi Düzenle" butonu da düzenleme modunu açmalı
    fireEvent.click(within(detailModal).getByRole('button', { name: /İşlemi Düzenle/i }));
    expect(onEditActivity).toHaveBeenCalledTimes(2);
    expect(screen.queryByTestId('activity-detail-modal')).not.toBeInTheDocument();
  });
});
