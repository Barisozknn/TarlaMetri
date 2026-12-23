import { describe, it, expect, vi } from 'vitest';
import { render, screen, fireEvent, within } from '@testing-library/react';
import type { CropSeason, Field, FieldActivity } from '../../types';
import { ActivityTimeline } from './ActivityTimeline';
import { PhotoCompareModal } from './PhotoCompareModal';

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

  it('fotoğraflı gözlemleri kartta ve PhotoCompareModal yan yana kıyaslama ekranında gösterir', () => {
    const photoActivities: FieldActivity[] = [
      {
        id: 'obs-1',
        fieldId: 'f-1',
        seasonId: 's-1',
        activityType: 'observation',
        date: '2025-04-10',
        notes: 'Çıkışlar dengeli',
        photos: [
          {
            id: 'p-1',
            dataUrl: 'data:image/jpeg;base64,AAA',
            tag: 'Çıkış Durumu',
            caption: 'Nisan çıkışı',
            takenAt: '2025-04-10T09:00:00Z',
          },
          {
            id: 'p-2',
            dataUrl: 'data:image/jpeg;base64,BBB',
            tag: 'Hastalık / Zararlı',
            caption: 'Yaprak kontrolü',
            takenAt: '2025-04-10T09:05:00Z',
          },
        ],
        createdAt: '2025-04-10T09:00:00Z',
        updatedAt: '2025-04-10T09:00:00Z',
      },
    ];

    const onOpenPhotoGallery = vi.fn();
    render(
      <ActivityTimeline
        fields={sampleFields}
        seasons={sampleSeasons}
        activities={photoActivities}
        searchQuery=""
        onOpenNewActivity={vi.fn()}
        onOpenPhotoGallery={onOpenPhotoGallery}
        onDeleteActivity={vi.fn()}
      />,
    );

    expect(screen.getByTestId('activity-card-photos')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: /Fotoğraf Günlüğü/i }));
    expect(onOpenPhotoGallery).toHaveBeenCalledTimes(1);

    // PhotoCompareModal galeri -> yan yana kıyaslama geçişi
    render(
      <PhotoCompareModal
        open={true}
        fields={sampleFields}
        seasons={sampleSeasons}
        activities={photoActivities}
        onClose={vi.fn()}
      />,
    );

    expect(screen.getAllByTestId('photo-gallery-card')).toHaveLength(2);
    fireEvent.click(screen.getByRole('button', { name: /Yan Yana Kıyasla/i }));
    expect(screen.getByTestId('photo-compare-view')).toBeInTheDocument();
  });

  it('filtrelenen işlem geçmişi kayıtlarına göre PDF Rapor penceresini açar', () => {
    const writeSpy = vi.fn();
    const printSpy = vi.fn();
    const openSpy = vi.spyOn(window, 'open').mockReturnValue({
      document: {
        open: vi.fn(),
        write: writeSpy,
        close: vi.fn(),
      },
      focus: vi.fn(),
      print: printSpy,
    } as unknown as Window);

    render(
      <ActivityTimeline
        fields={sampleFields}
        seasons={sampleSeasons}
        activities={[
          ...sampleActivities,
          {
            id: 'act-2',
            fieldId: 'f-1',
            seasonId: 's-1',
            activityType: 'pesticide',
            date: '2025-05-01',
            cost: 1200,
            pesticideDetails: {
              productName: 'Yabancı Ot İlacı',
              category: 'Herbisit',
            },
            createdAt: '2025-05-01T10:00:00Z',
            updatedAt: '2025-05-01T10:00:00Z',
          },
        ]}
        searchQuery=""
        onOpenNewActivity={vi.fn()}
        onDeleteActivity={vi.fn()}
      />,
    );

    // Sadece Hasat & Verim türünü filtrele
    fireEvent.click(screen.getByRole('button', { name: 'Hasat & Verim' }));

    // PDF Rapor butonuna bas
    fireEvent.click(screen.getByRole('button', { name: /PDF Rapor/i }));

    expect(openSpy).toHaveBeenCalledTimes(1);
    expect(printSpy).toHaveBeenCalledTimes(1);
    const printedHtml = String(writeSpy.mock.calls[0][0]);
    expect(printedHtml).toContain('İşlem Türleri: Hasat &amp; Verim');
    expect(printedHtml).toContain('Tosba Çayırı (189/1)');
    expect(printedHtml).toContain('+42.000 TL');
    expect(printedHtml).not.toContain('Yabancı Ot İlacı');

    openSpy.mockRestore();
  });

  it('işlem silme butonuna basıldığında önce onay penceresi açar', () => {
    const onDeleteActivity = vi.fn();

    render(
      <ActivityTimeline
        fields={sampleFields}
        seasons={sampleSeasons}
        activities={sampleActivities}
        searchQuery=""
        onOpenNewActivity={vi.fn()}
        onDeleteActivity={onDeleteActivity}
      />,
    );

    fireEvent.click(screen.getByRole('button', { name: 'Kaydı sil' }));
    expect(onDeleteActivity).not.toHaveBeenCalled();
    expect(screen.getByTestId('confirm-delete-modal')).toHaveTextContent(
      /silmek istediğinizden emin misiniz/i,
    );

    // Vazgeç -> silmez
    fireEvent.click(screen.getByRole('button', { name: 'Vazgeç' }));
    expect(onDeleteActivity).not.toHaveBeenCalled();

    // Onayla -> siler
    fireEvent.click(screen.getByRole('button', { name: 'Kaydı sil' }));
    fireEvent.click(screen.getByRole('button', { name: 'Evet, Sil' }));
    expect(onDeleteActivity).toHaveBeenCalledWith('act-1');
  });

  it('Faz B: 40 üzeri işlem kaydında ilk sayfayı 40 kartla sınırlar, fotoğraflara lazy/async ekler ve Daha Fazla Kayıt Göster ile genişletir', () => {
    const manyActivities = Array.from({ length: 55 }, (_, i) => ({
      ...sampleActivities[0],
      id: `bulk-act-${i}`,
      date: i === 0 ? '2025-08-01' : `2025-07-${String((i % 28) + 1).padStart(2, '0')}`,
      photos:
        i === 0
          ? [
              {
                id: 'p-lazy',
                dataUrl: 'data:image/jpeg;base64,AAA',
                takenAt: '2025-08-01T10:00:00Z',
              },
            ]
          : undefined,
    }));

    render(
      <ActivityTimeline
        fields={sampleFields}
        seasons={sampleSeasons}
        activities={manyActivities}
        searchQuery=""
        onOpenNewActivity={vi.fn()}
        onDeleteActivity={vi.fn()}
      />,
    );

    expect(screen.getAllByTestId('activity-timeline-card')).toHaveLength(40);
    const loadMoreBtn = screen.getByTestId('timeline-load-more-btn');
    expect(loadMoreBtn).toHaveTextContent('15 kaldı');

    const img = screen.getByAltText('Tarla fotoğrafı');
    expect(img).toHaveAttribute('loading', 'lazy');
    expect(img).toHaveAttribute('decoding', 'async');

    fireEvent.click(loadMoreBtn);
    expect(screen.getAllByTestId('activity-timeline-card')).toHaveLength(55);
    expect(screen.queryByTestId('timeline-load-more-btn')).not.toBeInTheDocument();
  });
});
