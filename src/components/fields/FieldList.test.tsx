import { describe, it, expect, vi } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';
import type { Field } from '../../types';
import { FieldList } from './FieldList';

const sampleField: Field = {
  id: 'tarla-1',
  customName: 'Yeni Tarla 1',
  ownershipType: 'rented',
  color: '#38bdf8',
  calculatedAreaDekar: 13.26,
  geometry: {
    type: 'Polygon',
    coordinates: [
      [
        [32.5, 37.87],
        [32.501, 37.87],
        [32.501, 37.871],
        [32.5, 37.871],
        [32.5, 37.87],
      ],
    ],
  },
  center: [32.5005, 37.8705],
  createdAt: '2026-01-01T00:00:00Z',
  updatedAt: '2026-01-01T00:00:00Z',
};

const neighborField: Field = {
  ...sampleField,
  id: 'komsu-1',
  customName: 'Komşu Parsel',
  ownershipType: 'neighbor',
};

describe('FieldList — Tarla Kartına Tıklayınca İşlem Ekleme Açılması', () => {
  it('tarla kartına tıklandığında o tarla için işlem eklemeyi açar, kart içi butonlar çakışmaz', () => {
    const onAddActivity = vi.fn();
    const onViewOnMap = vi.fn();
    const onStartNewSeason = vi.fn();
    const onDeleteField = vi.fn();

    render(
      <FieldList
        fields={[sampleField, neighborField]}
        onOpenImport={vi.fn()}
        onStartDrawOnMap={vi.fn()}
        onViewOnMap={onViewOnMap}
        onAddActivity={onAddActivity}
        onStartNewSeason={onStartNewSeason}
        onDeleteField={onDeleteField}
      />,
    );

    const cards = screen.getAllByTestId('field-list-card');

    // Tarla kartına tıklama -> işlem ekleme açılır
    fireEvent.click(cards[0]);
    expect(onAddActivity).toHaveBeenCalledTimes(1);
    expect(onAddActivity).toHaveBeenCalledWith(sampleField);

    // Kart içindeki Haritada Gör / Ekim / Sil butonları kart tıklamasını tetiklememeli
    fireEvent.click(screen.getAllByRole('button', { name: /Haritada Gör/i })[0]);
    expect(onViewOnMap).toHaveBeenCalledWith(sampleField);
    expect(onAddActivity).toHaveBeenCalledTimes(1);

    fireEvent.click(screen.getByRole('button', { name: /Ekim/i }));
    expect(onStartNewSeason).toHaveBeenCalledWith(sampleField);
    expect(onAddActivity).toHaveBeenCalledTimes(1);

    fireEvent.click(screen.getByRole('button', { name: 'Yeni Tarla 1 tarlasını sil' }));
    // Silme onay penceresi açılmalı ve henüz silinmemeli
    expect(onDeleteField).not.toHaveBeenCalled();
    expect(screen.getByTestId('confirm-delete-modal')).toHaveTextContent(
      /silmek istediğinizden emin misiniz/i,
    );
    expect(onAddActivity).toHaveBeenCalledTimes(1);

    // Vazgeç'e basınca silmeden kapanmalı
    fireEvent.click(screen.getByRole('button', { name: 'Vazgeç' }));
    expect(screen.queryByTestId('confirm-delete-modal')).not.toBeInTheDocument();
    expect(onDeleteField).not.toHaveBeenCalled();

    // Tekrar basıp Evet, Sil ile onaylayınca silinmeli
    fireEvent.click(screen.getByRole('button', { name: 'Yeni Tarla 1 tarlasını sil' }));
    fireEvent.click(screen.getByRole('button', { name: 'Evet, Sil' }));
    expect(onDeleteField).toHaveBeenCalledWith(sampleField.id);
    expect(onAddActivity).toHaveBeenCalledTimes(1);

    // Komşu referans kartına tıklandığında işlem ekleme açılmamalı
    fireEvent.click(cards[1]);
    expect(onAddActivity).toHaveBeenCalledTimes(1);
  });

  it('2 ye bölünmüş kardeş tarlalarda Birleştir butonunu gösterir ve onay sonrası birleştirir', () => {
    const onMergeFields = vi.fn();
    const splitA: Field = {
      ...sampleField,
      id: 'split-a',
      customName: 'Tosba Çayırı (189/1) (A)',
      splitMeta: {
        splitGroupId: 'grp-1',
        originalName: 'Tosba Çayırı (189/1)',
        originalGeometryJson: JSON.stringify(sampleField.geometry),
      },
    };
    const splitB: Field = {
      ...sampleField,
      id: 'split-b',
      customName: 'Tosba Çayırı (189/1) (B)',
      splitMeta: {
        splitGroupId: 'grp-1',
        originalName: 'Tosba Çayırı (189/1)',
        originalGeometryJson: JSON.stringify(sampleField.geometry),
      },
    };

    render(
      <FieldList
        fields={[splitA, splitB]}
        onOpenImport={vi.fn()}
        onStartDrawOnMap={vi.fn()}
        onViewOnMap={vi.fn()}
        onMergeFields={onMergeFields}
        onDeleteField={vi.fn()}
      />,
    );

    const mergeButtons = screen.getAllByRole('button', { name: /Birleştir/i });
    expect(mergeButtons).toHaveLength(2);

    fireEvent.click(mergeButtons[0]);
    expect(screen.getByTestId('confirm-delete-modal')).toHaveTextContent(
      /Bölünmüş Tarlayı Birleştir/i,
    );
    fireEvent.click(screen.getByRole('button', { name: 'Evet, Birleştir' }));
    expect(onMergeFields).toHaveBeenCalledWith(splitA, splitB);
  });

  it('Nadas seçili tarlada normal ürün filizi yerine farklı Nadas dinlendirme simgesi gösterir', () => {
    const fallowField: Field = {
      ...sampleField,
      id: 'nadas-1',
      customName: 'Amcamın Yer',
      currentCrop: 'Nadas',
    };
    const wheatField: Field = {
      ...sampleField,
      id: 'wheat-1',
      customName: 'Buğday Tarlası',
      currentCrop: 'Buğday',
    };

    render(
      <FieldList
        fields={[fallowField, wheatField]}
        onOpenImport={vi.fn()}
        onStartDrawOnMap={vi.fn()}
        onViewOnMap={vi.fn()}
        onDeleteField={vi.fn()}
      />,
    );

    expect(screen.getAllByTestId('fallow-crop-icon')).toHaveLength(1);
    expect(screen.getByText('Nadas')).toBeInTheDocument();
  });

  it('Faz B: 48 üzeri tarlada ilk sayfayı 48 kartla sınırlar ve Daha Fazla Tarla Göster ile genişletir', () => {
    const manyFields: Field[] = Array.from({ length: 60 }, (_, i) => ({
      ...sampleField,
      id: `bulk-f-${i}`,
      customName: `Tarla ${i + 1}`,
    }));

    render(
      <FieldList
        fields={manyFields}
        onOpenImport={vi.fn()}
        onStartDrawOnMap={vi.fn()}
        onViewOnMap={vi.fn()}
        onDeleteField={vi.fn()}
      />,
    );

    expect(screen.getAllByTestId('field-list-card')).toHaveLength(48);
    const loadMoreBtn = screen.getByTestId('fields-load-more-btn');
    expect(loadMoreBtn).toHaveTextContent('12 kaldı');

    fireEvent.click(loadMoreBtn);
    expect(screen.getAllByTestId('field-list-card')).toHaveLength(60);
    expect(screen.queryByTestId('fields-load-more-btn')).not.toBeInTheDocument();
  });

  it('ürüne göre filtreleme (Buğday, Ayçiçeği, Ekim Girilmedi) ve sahiplik filtresiyle birlikte çalışır', () => {
    const wheatOwn: Field = {
      ...sampleField,
      id: 'f-wheat-1',
      customName: 'Buğday Tarlası 1',
      ownershipType: 'own',
      currentCrop: 'Buğday',
      calculatedAreaDekar: 40,
    };
    const wheatRented: Field = {
      ...sampleField,
      id: 'f-wheat-2',
      customName: 'Kiralık Buğday Tarlası',
      ownershipType: 'rented',
      currentCrop: 'Buğday',
      calculatedAreaDekar: 25,
    };
    const sunflowerOwn: Field = {
      ...sampleField,
      id: 'f-sun-1',
      customName: 'Ayçiçeği Tarlası',
      ownershipType: 'own',
      currentCrop: 'Ayçiçeği',
      calculatedAreaDekar: 30,
    };
    const uncroppedOwn: Field = {
      ...sampleField,
      id: 'f-empty-1',
      customName: 'Boş Tarla',
      ownershipType: 'own',
      currentCrop: undefined,
      calculatedAreaDekar: 15,
    };

    render(
      <FieldList
        fields={[wheatOwn, wheatRented, sunflowerOwn, uncroppedOwn]}
        onOpenImport={vi.fn()}
        onStartDrawOnMap={vi.fn()}
        onViewOnMap={vi.fn()}
        onDeleteField={vi.fn()}
      />,
    );

    const cropSelect = screen.getByTestId('field-crop-filter');
    expect(screen.getAllByTestId('field-list-card')).toHaveLength(4);

    // Sadece Buğday tarlaları -> 2 tarla, 65 da
    fireEvent.change(cropSelect, { target: { value: 'Buğday' } });
    expect(screen.getAllByTestId('field-list-card')).toHaveLength(2);
    expect(screen.getByTestId('fields-filtered-summary')).toHaveTextContent(
      '2 tarla • 65 da',
    );

    // Üstüne "Kendi Tarlam" seçilince -> 1 tarla, 40 da
    fireEvent.click(screen.getByRole('button', { name: 'Kendi Tarlam' }));
    expect(screen.getAllByTestId('field-list-card')).toHaveLength(1);
    expect(screen.getByText('Buğday Tarlası 1')).toBeInTheDocument();
    expect(screen.getByTestId('fields-filtered-summary')).toHaveTextContent(
      '1 tarla • 40 da',
    );

    // "Ekim Girilmedi" seçilince -> Boş Tarla
    fireEvent.change(cropSelect, { target: { value: '__uncropped__' } });
    expect(screen.getAllByTestId('field-list-card')).toHaveLength(1);
    expect(screen.getByText('Boş Tarla')).toBeInTheDocument();

    // Sıfırla butonu tüm filtreleri temizler -> 4 tarla
    fireEvent.click(screen.getByRole('button', { name: /Sıfırla/i }));
    expect(screen.getAllByTestId('field-list-card')).toHaveLength(4);
    expect(cropSelect).toHaveValue('all');
  });
});
