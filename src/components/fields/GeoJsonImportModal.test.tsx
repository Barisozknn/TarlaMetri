import { describe, it, expect, vi } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';
import { GeoJsonImportModal } from './GeoJsonImportModal';

describe('GeoJsonImportModal — TKGM GeoJSON Yükleme Sihirbazı', () => {
  it('örnek TKGM parselini yükler, özel isim değiştirir ve haritaya kaydeder', () => {
    const handleSave = vi.fn();
    const handleClose = vi.fn();

    render(
      <GeoJsonImportModal
        open={true}
        onClose={handleClose}
        onSaveFields={handleSave}
      />,
    );

    // 3 adım yardım rehberini açıp kontrol et
    fireEvent.click(screen.getByText(/TKGM Parsel Sorgu'dan GeoJSON nasıl indirilir/i));
    expect(screen.getByText(/parselsorgu.tkgm.gov.tr/i)).toBeInTheDocument();

    // Örnek TKGM parselini yükle
    fireEvent.click(screen.getByRole('button', { name: /Örnek TKGM Parseli Dene/i }));

    const cards = screen.getAllByTestId('import-parcel-card');
    expect(cards).toHaveLength(2);

    // İlk tarlanın özel adını düzenle
    const nameInputs = screen.getAllByPlaceholderText('Örn: Dere Boyu Tarla');
    fireEvent.change(nameInputs[0], { target: { value: 'Köy Önü Buğday Tarlası' } });

    // Kaydet
    fireEvent.click(
      screen.getByRole('button', { name: /2 Tarlayı Haritaya Kaydet/i }),
    );

    expect(handleSave).toHaveBeenCalledTimes(1);
    const savedFields = handleSave.mock.calls[0][0];
    expect(savedFields).toHaveLength(2);
    expect(savedFields[0].customName).toBe('Köy Önü Buğday Tarlası');
    expect(savedFields[0].tkgmInfo.ada).toBe('142');
    expect(savedFields[0].tkgmInfo.parsel).toBe('18');
    expect(savedFields[0].ownershipType).toBe('own');
    expect(savedFields[1].ownershipType).toBe('neighbor');
    expect(handleClose).toHaveBeenCalledTimes(1);
  });
});
