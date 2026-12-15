import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent, act } from '@testing-library/react';
import type { Field } from '../../types';
import { FarmMap } from './FarmMap';

const mockSetLayoutProperty = vi.fn();
const mockSetData = vi.fn();
const mockZoomIn = vi.fn();
const mockZoomOut = vi.fn();
const mockEaseTo = vi.fn();
const mockFlyTo = vi.fn();
const mockFitBounds = vi.fn();
const mockResize = vi.fn();
const mockRemove = vi.fn();
const mockMarkerSetLngLat = vi.fn();
const mockMarkerAddTo = vi.fn();
const mockMarkerRemove = vi.fn();

let loadCallback: (() => void) | null = null;

vi.mock('maplibre-gl', () => {
  class MockMap {
    on(event: string, cb: () => void) {
      if (event === 'load') {
        loadCallback = cb;
      }
      return this;
    }
    addControl() {
      return this;
    }
    getSource(id: string) {
      if (
        id === 'tarlametri-gps-accuracy-source' ||
        id === 'tarlametri-fields-source' ||
        id === 'tarlametri-draw-source'
      ) {
        return { setData: mockSetData };
      }
      return undefined;
    }
    addSource() {
      return this;
    }
    getLayer() {
      return true;
    }
    addLayer() {
      return this;
    }
    setLayoutProperty(...args: unknown[]) {
      mockSetLayoutProperty(...args);
    }
    getCenter() {
      return { lng: 35.2433, lat: 38.9637 };
    }
    getZoom() {
      return 6;
    }
    getBearing() {
      return 0;
    }
    zoomIn(...args: unknown[]) {
      mockZoomIn(...args);
    }
    zoomOut(...args: unknown[]) {
      mockZoomOut(...args);
    }
    easeTo(...args: unknown[]) {
      mockEaseTo(...args);
    }
    flyTo(...args: unknown[]) {
      mockFlyTo(...args);
    }
    fitBounds(...args: unknown[]) {
      mockFitBounds(...args);
    }
    getCanvas() {
      return { style: { cursor: '' } };
    }
    queryRenderedFeatures() {
      return [];
    }
    resize() {
      mockResize();
    }
    remove() {
      mockRemove();
    }
  }

  class MockMarker {
    setLngLat(...args: unknown[]) {
      mockMarkerSetLngLat(...args);
      return this;
    }
    addTo(...args: unknown[]) {
      mockMarkerAddTo(...args);
      return this;
    }
    remove() {
      mockMarkerRemove();
    }
  }

  class MockAttributionControl {}
  class MockScaleControl {}

  return {
    default: {
      Map: MockMap,
      Marker: MockMarker,
      AttributionControl: MockAttributionControl,
      ScaleControl: MockScaleControl,
    },
  };
});

const testField: Field = {
  id: 'tarla-1',
  customName: 'Dere Boyu Tarla',
  ownershipType: 'own',
  color: '#f59e0b',
  tkgmInfo: { mahalle: 'Çumra' },
  calculatedAreaDekar: 42.5,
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

describe('FarmMap — Katman Değiştirme, Harita Kontrolleri ve Canlı GPS (Mavi Nokta)', () => {
  let watchSuccessCb: PositionCallback | null = null;
  let watchErrorCb: PositionErrorCallback | null = null;
  const mockWatchPosition = vi.fn(
    (success: PositionCallback, error?: PositionErrorCallback | null) => {
      watchSuccessCb = success;
      watchErrorCb = error ?? null;
      return 101;
    },
  );
  const mockClearWatch = vi.fn();

  beforeEach(() => {
    vi.clearAllMocks();
    loadCallback = null;
    watchSuccessCb = null;
    watchErrorCb = null;

    Object.defineProperty(navigator, 'geolocation', {
      configurable: true,
      value: {
        watchPosition: mockWatchPosition,
        clearWatch: mockClearWatch,
      },
    });
  });

  it('varsayılan Hibrit Uydu katmanıyla açılır ve Saf Uydu / Sokak katmanlarına geçer', () => {
    render(<FarmMap fields={[testField]} />);
    act(() => {
      loadCallback?.();
    });

    const mapRoot = screen.getByTestId('farm-map-root');
    expect(mapRoot).toHaveAttribute('data-active-layer', 'hybrid');

    // Katman menüsünü aç ve Saf Uydu seç
    fireEvent.click(screen.getByRole('button', { name: 'Harita katmanını değiştir' }));
    fireEvent.click(screen.getByRole('menuitemradio', { name: /Saf Uydu Görünümü/i }));

    expect(mapRoot).toHaveAttribute('data-active-layer', 'satellite');
    expect(mockSetLayoutProperty).toHaveBeenCalledWith(
      'basemap-satellite',
      'visibility',
      'visible',
    );
    expect(mockSetLayoutProperty).toHaveBeenCalledWith(
      'basemap-places-overlay',
      'visibility',
      'none',
    );

    // Sokak & Arazi Haritası seç
    fireEvent.click(screen.getByRole('button', { name: 'Harita katmanını değiştir' }));
    fireEvent.click(screen.getByRole('menuitemradio', { name: /Sokak & Arazi Haritası/i }));

    expect(mapRoot).toHaveAttribute('data-active-layer', 'street');
    expect(mockSetLayoutProperty).toHaveBeenCalledWith(
      'basemap-street',
      'visibility',
      'visible',
    );
  });

  it('yakınlaştırma, uzaklaştırma, pusula ve Türkiye görünümü butonları çalışır', () => {
    render(<FarmMap />);

    fireEvent.click(screen.getByRole('button', { name: 'Haritayı yakınlaştır' }));
    expect(mockZoomIn).toHaveBeenCalledTimes(1);

    fireEvent.click(screen.getByRole('button', { name: 'Haritayı uzaklaştır' }));
    expect(mockZoomOut).toHaveBeenCalledTimes(1);

    fireEvent.click(screen.getByRole('button', { name: 'Haritayı kuzeye sıfırla' }));
    expect(mockEaseTo).toHaveBeenCalledWith({ bearing: 0, pitch: 0, duration: 350 });

    fireEvent.click(screen.getByRole('button', { name: 'Türkiye genel görünümüne dön' }));
    expect(mockFlyTo).toHaveBeenCalledTimes(1);
  });

  it('canlı GPS açıldığında mavi noktayı çizer ve tarla içine girildiğinde bildirim gösterir', () => {
    const handleQuickAction = vi.fn();
    render(<FarmMap fields={[testField]} onQuickActionForField={handleQuickAction} />);
    act(() => {
      loadCallback?.();
    });

    fireEvent.click(
      screen.getByRole('button', { name: /Canlı konum takibini başlat/i }),
    );
    expect(mockWatchPosition).toHaveBeenCalledWith(
      expect.any(Function),
      expect.any(Function),
      expect.objectContaining({ enableHighAccuracy: true }),
    );

    // Sahte GPS konumu: Dere Boyu Tarla'nın tam içi
    act(() => {
      watchSuccessCb?.({
        coords: {
          latitude: 37.871,
          longitude: 32.501,
          accuracy: 12,
          altitude: null,
          altitudeAccuracy: null,
          heading: null,
          speed: null,
          toJSON: () => ({}),
        },
        timestamp: Date.now(),
        toJSON: () => ({}),
      });
    });

    // Mavi nokta yerleştirildi ve doğruluk rozeti göründü
    expect(mockMarkerSetLngLat).toHaveBeenCalledWith([32.501, 37.871]);
    expect(mockMarkerAddTo).toHaveBeenCalled();
    expect(screen.getByTestId('gps-accuracy-badge')).toHaveTextContent('±12 m');

    // "Hangi tarlamdayım?" bildirimi göründü
    const banner = screen.getByTestId('active-field-banner');
    expect(banner).toHaveTextContent('Dere Boyu Tarla');
    expect(banner).toHaveTextContent('42,5 Dekar');

    fireEvent.click(screen.getByRole('button', { name: /Hızlı İşlem Ekle/i }));
    expect(handleQuickAction).toHaveBeenCalledWith(testField);

    // Konum tarla dışına çıkınca bildirim gizlenmeli
    act(() => {
      watchSuccessCb?.({
        coords: {
          latitude: 37.85,
          longitude: 32.45,
          accuracy: 10,
          altitude: null,
          altitudeAccuracy: null,
          heading: null,
          speed: null,
          toJSON: () => ({}),
        },
        timestamp: Date.now(),
        toJSON: () => ({}),
      });
    });
    expect(screen.queryByTestId('active-field-banner')).not.toBeInTheDocument();
  });

  it('konum izni reddedildiğinde Türkçe uyarı gösterir ve kapatılabilir', () => {
    render(<FarmMap />);

    fireEvent.click(
      screen.getByRole('button', { name: /Canlı konum takibini başlat/i }),
    );

    act(() => {
      watchErrorCb?.({
        code: 1,
        message: 'User denied Geolocation',
        PERMISSION_DENIED: 1,
        POSITION_UNAVAILABLE: 2,
        TIMEOUT: 3,
      });
    });

    const alert = screen.getByTestId('gps-error-alert');
    expect(alert).toHaveTextContent(/Konum izni reddedildi/i);

    fireEvent.click(screen.getByRole('button', { name: 'Konum uyarısını kapat' }));
    expect(screen.queryByTestId('gps-error-alert')).not.toBeInTheDocument();
  });

  it('seçili tarla detay panelini açar, odaklanır ve elle çizim moduna geçebilir', () => {
    const handleUpdate = vi.fn();
    const handleDelete = vi.fn();
    const handleSelect = vi.fn();

    render(
      <FarmMap
        fields={[testField]}
        selectedFieldId={testField.id}
        focusNonce={1}
        onSelectField={handleSelect}
        onUpdateField={handleUpdate}
        onDeleteField={handleDelete}
      />,
    );

    act(() => {
      loadCallback?.();
    });

    // Odaklanma (fitBounds) çağrılmış olmalı ve detay paneli görünmeli
    expect(mockFitBounds).toHaveBeenCalled();
    const sheet = screen.getByTestId('field-detail-sheet');
    expect(sheet).toHaveTextContent('Dere Boyu Tarla');
    expect(sheet).toHaveTextContent('42,5 Dekar');

    // Elle çizim moduna geç
    fireEvent.click(screen.getByRole('button', { name: 'Haritada elle tarla çiz' }));
    expect(screen.getByTestId('farm-map-root')).toHaveAttribute(
      'data-interaction-mode',
      'draw',
    );
    expect(screen.getByTestId('polygon-drawer-toolbar')).toHaveTextContent(
      'Elle Tarla Sınırı Çizimi',
    );

    // İptal et
    fireEvent.click(screen.getByRole('button', { name: 'Çizim modunu iptal et' }));
    expect(screen.getByTestId('farm-map-root')).toHaveAttribute(
      'data-interaction-mode',
      'view',
    );
  });

  it('Ürüne Göre Renklendir modunda ürün renk lejandını gösterir ve özel renk moduna geçebilir', () => {
    const wheatField: Field = {
      ...testField,
      currentCrop: 'Buğday',
    };

    render(<FarmMap fields={[wheatField]} />);
    act(() => {
      loadCallback?.();
    });

    const mapRoot = screen.getByTestId('farm-map-root');
    expect(mapRoot).toHaveAttribute('data-color-mode', 'crop');

    const legend = screen.getByTestId('crop-color-legend');
    expect(legend).toHaveTextContent('Buğday');
    expect(legend).toHaveTextContent('42,5 da');

    // Özel Tarla Rengi moduna geçince ürün lejandı gizlenmeli
    fireEvent.click(
      screen.getByRole('button', { name: 'Ürüne göre renklendirme modunu değiştir' }),
    );
    expect(mapRoot).toHaveAttribute('data-color-mode', 'custom');
    expect(screen.queryByTestId('crop-color-legend')).not.toBeInTheDocument();
  });
});
