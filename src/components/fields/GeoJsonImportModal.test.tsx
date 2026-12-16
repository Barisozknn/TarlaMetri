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

    // Mobil web sitesi uyarısı ve bağlantısı görünür olmalı
    const webWarning = screen.getByTestId('tkgm-web-warning');
    expect(webWarning).toHaveTextContent(/TKGM mobil uygulamasından değil/i);
    expect(webWarning).toHaveTextContent(/parselsorgu\.tkgm\.gov\.tr/i);
    expect(screen.getByRole('link', { name: /Web Sitesini Aç/i })).toHaveAttribute(
      'href',
      'https://parselsorgu.tkgm.gov.tr',
    );

    // 3 adım yardım rehberini açıp kontrol et
    fireEvent.click(
      screen.getByText(/TKGM Parsel Sorgu web sitesinden dosya nasıl indirilir/i),
    );
    expect(screen.getAllByText(/parselsorgu\.tkgm\.gov\.tr/i).length).toBeGreaterThanOrEqual(
      2,
    );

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

  it('yapıştırılan GeoJSON metnini çözümleyip tarla olarak kaydeder', () => {
    const handleSave = vi.fn();
    const handleClose = vi.fn();

    render(
      <GeoJsonImportModal
        open={true}
        onClose={handleClose}
        onSaveFields={handleSave}
      />,
    );

    fireEvent.click(
      screen.getByRole('button', { name: /GeoJSON \/ KML Metni Yapıştır/i }),
    );

    const rawGeoJson = JSON.stringify({
      type: 'Feature',
      properties: {
        il: 'Ankara',
        ilce: 'Polatlı',
        ada: '105',
        parsel: '7',
        mevkii: 'Kıraç',
      },
      geometry: {
        type: 'Polygon',
        coordinates: [
          [
            [32.14, 39.58],
            [32.142, 39.58],
            [32.142, 39.582],
            [32.14, 39.582],
            [32.14, 39.58],
          ],
        ],
      },
    });

    fireEvent.change(screen.getByLabelText('GeoJSON veya KML metni'), {
      target: { value: rawGeoJson },
    });
    fireEvent.click(screen.getByRole('button', { name: /Metni Çözümle ve Ekle/i }));

    expect(screen.getAllByTestId('import-parcel-card')).toHaveLength(1);
    fireEvent.click(
      screen.getByRole('button', { name: /1 Tarlayı Haritaya Kaydet/i }),
    );

    expect(handleSave).toHaveBeenCalledTimes(1);
    const saved = handleSave.mock.calls[0][0];
    expect(saved[0].customName).toBe('Kıraç (105/7)');
    expect(saved[0].tkgmInfo.il).toBe('Ankara');
    expect(handleClose).toHaveBeenCalledTimes(1);
  });
});
