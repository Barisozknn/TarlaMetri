import { describe, it, expect, vi } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';
import { GeoJsonImportModal } from './GeoJsonImportModal';
import type { ParsedParcel } from '../../utils/tkgmParser';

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

  it('elle çizilen veya TKGM parselini Çayır / Mera olarak işaretleyip kaydeder ve TKGM niteliğinden otomatik algılar', () => {
    const handleSave = vi.fn();
    const handleClose = vi.fn();

    render(
      <GeoJsonImportModal
        open={true}
        onClose={handleClose}
        onSaveFields={handleSave}
        initialParcels={[
          {
            suggestedName: 'Dere Çayırı (88/2)',
            calculatedAreaDekar: 15.4,
            center: [32.5, 37.87],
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
            tkgmInfo: { nitelik: 'Çayır' },
          },
        ]}
      />,
    );

    // TKGM niteliği "Çayır" olduğu için otomatik Çayır seçili gelmeli
    const meadowBtn = screen.getByRole('button', { name: 'Çayır' });
    const pastureBtn = screen.getByRole('button', { name: 'Mera' });
    expect(meadowBtn).toHaveAttribute('aria-pressed', 'true');
    expect(screen.queryByText('Ekili Ürün (Opsiyonel)')).not.toBeInTheDocument();

    // Kullanıcı Mera'ya çevirebilmeli
    fireEvent.click(pastureBtn);
    expect(pastureBtn).toHaveAttribute('aria-pressed', 'true');

    fireEvent.click(
      screen.getByRole('button', { name: /1 Tarlayı Haritaya Kaydet/i }),
    );

    expect(handleSave).toHaveBeenCalledTimes(1);
    const saved = handleSave.mock.calls[0][0];
    expect(saved[0].landUseType).toBe('pasture');
    expect(saved[0].currentCrop).toBeUndefined();
    expect(saved[0].color).toBe('#84cc16');
  });

  it('Faz 2 (P1-1): 45 parselde ilk sayfayı 20 kartla sınırlar ancak Kaydet denildiğinde tüm 45 tarlayı kaydeder', () => {
    const handleSave = vi.fn();
    const parcels: ParsedParcel[] = Array.from({ length: 45 }, (_, i) => ({
      suggestedName: `Parsel ${i + 1}`,
      calculatedAreaDekar: 12.5,
      center: [32.5, 37.87],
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
      tkgmInfo: { ada: '100', parsel: String(i + 1) },
    }));

    render(
      <GeoJsonImportModal
        open={true}
        onClose={vi.fn()}
        onSaveFields={handleSave}
        initialParcels={parcels}
      />,
    );

    // Başlangıçta yalnızca 20 kart DOM'da olmalı
    expect(screen.getAllByTestId('import-parcel-card')).toHaveLength(20);
    const loadMoreBtn = screen.getByTestId('import-load-more');
    expect(loadMoreBtn).toHaveTextContent(/25 kalan/i);

    // Daha Fazla Parsel Göster tıklanınca 40 karta çıkmalı
    fireEvent.click(loadMoreBtn);
    expect(screen.getAllByTestId('import-parcel-card')).toHaveLength(40);

    // Kaydet denildiğinde gizli kalan 5 parsel dahil TÜM 45 parsel kaydedilmeli
    fireEvent.click(screen.getByRole('button', { name: /45 Tarlayı Haritaya Kaydet/i }));
    expect(handleSave).toHaveBeenCalledTimes(1);
    expect(handleSave.mock.calls[0][0]).toHaveLength(45);
  });

  it('Faz 2 (P1-1): 20 MB üstü dosyayı belleğe okumadan reddeder', async () => {
    render(
      <GeoJsonImportModal open={true} onClose={vi.fn()} onSaveFields={vi.fn()} />,
    );

    const fileInput = screen.getByLabelText(/GeoJSON, KML veya SHAPE zip dosyası seç/i);
    const oversizedFile = new File(['{}'], 'dev-parseller.geojson', {
      type: 'application/json',
    });
    Object.defineProperty(oversizedFile, 'size', { value: 25 * 1024 * 1024 });

    fireEvent.change(fileInput, { target: { files: [oversizedFile] } });

    expect(await screen.findByRole('alert')).toHaveTextContent(/20 MB/i);
  });
});
