import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, fireEvent, act, waitFor } from '@testing-library/react';
import { db } from '../../db/database';
import type { Field } from '../../types';
import { FarmMap, selectVisibleFieldsForLabels } from './FarmMap';
import { PolygonDrawer } from './PolygonDrawer';

const mockSetLayoutProperty = vi.fn();
const mockSetData = vi.fn();
const mockAddSource = vi.fn();
const mockAddLayer = vi.fn();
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
let dragStartCallback: (() => void) | null = null;
let sourceDataListeners: Array<() => void> = [];
let mockIsSourceLoadedImpl: ((id: string) => boolean) | null = null;
let clickCallback: ((e: { lngLat: { lng: number; lat: number }; point: { x: number; y: number } }) => void) | null = null;

interface CreatedMarkerRecord {
  element?: HTMLElement;
  draggable?: boolean;
  lngLat: [number, number];
  listeners: Record<string, () => void>;
}
let createdMarkers: CreatedMarkerRecord[] = [];

vi.mock('maplibre-gl', () => {
  class MockMap {
    on(event: string, cb: (...args: unknown[]) => void) {
      if (event === 'load') {
        loadCallback = cb as () => void;
      } else if (event === 'dragstart') {
        dragStartCallback = cb as () => void;
      } else if (event === 'sourcedata') {
        sourceDataListeners.push(cb as () => void);
      } else if (event === 'click') {
        clickCallback = cb as (e: {
          lngLat: { lng: number; lat: number };
          point: { x: number; y: number };
        }) => void;
      }
      return this;
    }
    off(event: string, cb: (...args: unknown[]) => void) {
      if (event === 'sourcedata') {
        sourceDataListeners = sourceDataListeners.filter((fn) => fn !== cb);
      }
      return this;
    }
    isSourceLoaded(id: string) {
      return mockIsSourceLoadedImpl ? mockIsSourceLoadedImpl(id) : true;
    }
    moveLayer() {
      return this;
    }
    setPaintProperty() {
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
    addSource(...args: unknown[]) {
      mockAddSource(...args);
      return this;
    }
    getLayer() {
      return true;
    }
    addLayer(...args: unknown[]) {
      mockAddLayer(...args);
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
    private record: CreatedMarkerRecord;

    constructor(options?: { element?: HTMLElement; draggable?: boolean }) {
      this.record = {
        element: options?.element,
        draggable: options?.draggable,
        lngLat: [0, 0],
        listeners: {},
      };
      createdMarkers.push(this.record);
    }

    setLngLat(coords: [number, number]) {
      this.record.lngLat = coords;
      mockMarkerSetLngLat(coords);
      return this;
    }
    getLngLat() {
      return { lng: this.record.lngLat[0], lat: this.record.lngLat[1] };
    }
    on(event: string, cb: () => void) {
      this.record.listeners[event] = cb;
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
    clickCallback = null;
    createdMarkers = [];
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

  afterEach(() => {
    vi.restoreAllMocks();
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

  it('köy/ilçe arayıp seçildiğinde haritayı ilgili konuma götürür', async () => {
    vi.spyOn(globalThis, 'fetch').mockResolvedValue({
      ok: true,
      json: async () => [
        {
          place_id: 555,
          lat: '41.55',
          lon: '26.82',
          name: 'Havsa',
          display_name: 'Havsa, Edirne, Türkiye',
          boundingbox: ['41.50', '41.60', '26.75', '26.90'],
          address: { province: 'Edirne', town: 'Havsa' },
        },
      ],
    } as Response);

    render(<FarmMap fields={[testField]} />);
    act(() => {
      loadCallback?.();
    });

    fireEvent.click(screen.getByTestId('map-place-search-trigger'));
    const input = screen.getByLabelText('Haritada köy, mahalle veya ilçe ara');
    fireEvent.change(input, { target: { value: 'Havsa' } });
    fireEvent.submit(input.closest('form')!);

    await waitFor(() => {
      expect(screen.getByTestId('map-place-search-results')).toHaveTextContent('Havsa');
    });

    fireEvent.click(screen.getByRole('option', { name: /Havsa/i }));
    expect(mockFitBounds).toHaveBeenCalledWith(
      [
        [26.75, 41.5],
        [26.9, 41.6],
      ],
      expect.objectContaining({ maxZoom: 15 }),
    );
  });

  it('tarla etiketlerini açıp kapatabilir ve elle çizimde kenar uzunlukları ile sürüklenebilir köşe tutamaçlarını üretir', () => {
    render(<FarmMap fields={[testField]} />);
    act(() => {
      loadCallback?.();
    });

    const mapRoot = screen.getByTestId('farm-map-root');
    expect(mapRoot).toHaveAttribute('data-show-labels', 'true');

    // Tarla etiketlerini gizle
    const labelToggle = screen.getByRole('button', {
      name: 'Tarla etiketlerini göster veya gizle',
    });
    fireEvent.click(labelToggle);
    expect(mapRoot).toHaveAttribute('data-show-labels', 'false');

    // Elle çizim moduna geç ve 3 köşe ekle
    fireEvent.click(screen.getByRole('button', { name: 'Haritada elle tarla çiz' }));
    act(() => {
      clickCallback?.({ lngLat: { lng: 32.5, lat: 37.87 }, point: { x: 10, y: 10 } });
    });
    act(() => {
      clickCallback?.({ lngLat: { lng: 32.50114, lat: 37.87 }, point: { x: 20, y: 10 } });
    });
    act(() => {
      clickCallback?.({ lngLat: { lng: 32.50114, lat: 37.8709 }, point: { x: 20, y: 20 } });
    });

    // Çevre rozeti görünmeli
    expect(screen.getByTestId('draw-perimeter-badge')).toHaveTextContent(/Çevre:/);

    // Sürüklenebilir köşe tutamaçları ve kenar uzunluğu etiketleri oluşturulmuş olmalı
    const draggableVertices = createdMarkers.filter(
      (m) => m.draggable === true && m.element?.dataset.testid === 'draw-vertex-handle',
    );
    const edgeLabels = createdMarkers.filter(
      (m) => m.element?.dataset.testid === 'draw-edge-length-label',
    );
    expect(draggableVertices.length).toBeGreaterThanOrEqual(3);
    expect(edgeLabels.length).toBeGreaterThanOrEqual(3);

    // Son oluşturulan köşe tutamacını sürükleyip bırakmayı simüle et
    const lastVertex = draggableVertices[draggableVertices.length - 1];
    lastVertex.lngLat = [32.502, 37.8715];
    act(() => {
      lastVertex.listeners.dragend?.();
    });
    expect(screen.getByTestId('draw-perimeter-badge')).toHaveTextContent(/Çevre:/);
  });

  it('Çayır ve Mera parsellerini harita lejandında ayrı gösterir ve detay panelinde ekim yerine çayır/mera bilgisi sunar', () => {
    const meadowField: Field = {
      ...testField,
      id: 'cayir-1',
      customName: 'Dere Kenarı Çayırı',
      landUseType: 'meadow',
      currentCrop: undefined,
      color: '#22c55e',
    };

    render(
      <FarmMap
        fields={[meadowField]}
        selectedFieldId={meadowField.id}
        onUpdateField={vi.fn()}
        onDeleteField={vi.fn()}
        onStartNewSeason={vi.fn()}
      />,
    );
    act(() => {
      loadCallback?.();
    });

    const legend = screen.getByTestId('crop-color-legend');
    expect(legend).toHaveTextContent('Çayır');
    expect(legend).toHaveTextContent('42,5 da');

    const sheet = screen.getByTestId('field-detail-sheet');
    expect(sheet).toHaveTextContent('Çayır Alanı');
    expect(screen.queryByRole('button', { name: /Yeni Ekim/i })).not.toBeInTheDocument();
  });

  it('Faz B: 60+ tarlada görünür harita penceresi kırpması uygular ve seçili tarlayı korur', () => {
    const manyFields: Field[] = Array.from({ length: 100 }, (_, i) => ({
      ...testField,
      id: `f-${i}`,
      customName: `Tarla ${i}`,
      calculatedAreaDekar: i + 1,
      center: i < 80 ? [32.5 + i * 0.0005, 37.87] : [40.0, 41.0], // ilk 80 görünür alanda, son 20 dışarıda
    }));

    const visible = selectVisibleFieldsForLabels(
      manyFields,
      'f-0', // en küçük alanlı (1 da) ama seçili olduğu için mutlaka korunmalı
      { west: 32.4, south: 37.8, east: 32.6, north: 37.95 },
      60,
    );

    expect(visible).toHaveLength(60);
    expect(visible.some((f) => f.id === 'f-0')).toBe(true);
    // Pencere dışındaki (40.0, 41.0) tarlalar etiket listesine girmemeli
    expect(visible.some((f) => f.id === 'f-99')).toBe(false);
    // Görünür alandaki en büyük tarla dahil olmalı
    expect(visible.some((f) => f.id === 'f-79')).toBe(true);
  });

  it('harita yüklendiğinde ve tarla seçildiğinde MapLibre marker kökündeki maplibregl-marker sınıflarını asla ezmez', () => {
    const stableFields = [testField];
    const { rerender } = render(
      <FarmMap fields={stableFields} selectedFieldId={null} />,
    );

    const labelMarker = createdMarkers.find((m) =>
      Boolean(m.element?.querySelector('[data-testid="field-map-label"]')),
    );
    expect(labelMarker?.element).toBeDefined();

    // Gerçek MapLibre Marker.addTo() davranışını simüle et
    labelMarker!.element!.classList.add(
      'maplibregl-marker',
      'maplibregl-marker-anchor-center',
    );

    // Harita load ve tarla seçimi sonrası MapLibre sınıfları korunmuş olmalı
    act(() => {
      loadCallback?.();
    });
    const postLoadMarker = [...createdMarkers]
      .reverse()
      .find((m) => Boolean(m.element?.querySelector('[data-testid="field-map-label"]')));
    expect(postLoadMarker?.element).toBeDefined();
    postLoadMarker!.element!.classList.add(
      'maplibregl-marker',
      'maplibregl-marker-anchor-center',
    );
    const countBeforeSelect = createdMarkers.length;

    rerender(<FarmMap fields={stableFields} selectedFieldId={testField.id} />);

    // Seçim değişiminde marker yeniden yaratılmamalı (O(1)) ve kök sınıfları korunmalı
    expect(createdMarkers.length).toBe(countBeforeSelect);
    expect(postLoadMarker!.element!.classList.contains('maplibregl-marker')).toBe(true);
    expect(
      postLoadMarker!.element!.classList.contains('maplibregl-marker-anchor-center'),
    ).toBe(true);
    const innerBtn = postLoadMarker!.element!.querySelector(
      '[data-testid="field-map-label"]',
    ) as HTMLButtonElement;
    expect(innerBtn.className).toContain('border-amber-300');
  });

  it('Faz 3 (P2-4): Elle Çiz araç çubuğu 0 dekar / 0,05 da altı çizimde Çizimi Tamamla butonunu devre dışı bırakır', () => {
    const onComplete = vi.fn();
    render(
      <PolygonDrawer
        mode="draw"
        points={[
          [32.5, 37.87],
          [32.5, 37.87],
          [32.5, 37.87],
        ]}
        liveAreaDekar={0}
        splittingField={null}
        splitError={null}
        onUndoPoint={vi.fn()}
        onCompleteDraw={onComplete}
        onCancel={vi.fn()}
      />,
    );

    const completeBtn = screen.getByRole('button', { name: /Çizimi Tamamla/i });
    expect(completeBtn).toBeDisabled();
    expect(screen.getByTestId('draw-zero-area-warning')).toHaveTextContent(/0,05 da/i);
    fireEvent.click(completeBtn);
    expect(onComplete).not.toHaveBeenCalled();
  });

  it('Faz 3: Haritada NDVI katman panelini açar ve seçili tarlada NDVI skoru ile trend grafiğini gösterir', async () => {
    await db.weather_cache.clear();
    const fetchSpy = vi.spyOn(globalThis, 'fetch').mockImplementation(async (input) => {
      const url = String(input);
      if (url.includes('/stac/v1/search')) {
        return {
          ok: true,
          json: async () => ({
            features: [
              {
                id: 'S2A_TEST_NEW',
                properties: { datetime: '2026-05-18T09:00:00Z', 'eo:cloud_cover': 2.0 },
              },
              {
                id: 'S2A_TEST_OLD',
                properties: { datetime: '2026-05-03T09:00:00Z', 'eo:cloud_cover': 4.0 },
              },
            ],
          }),
        } as Response;
      }
      return {
        ok: true,
        json: async () => ({
          properties: {
            statistics: {
              '(B08-B04)/(B08+B04)': {
                mean: url.includes('NEW') ? 0.66 : 0.48,
                min: 0.35,
                max: 0.81,
                std: 0.06,
                median: 0.65,
                count: 500,
              },
            },
          },
        }),
      } as Response;
    });

    const testField: Field = {
      id: 'f-ndvi-map-1',
      customName: 'Dere Boyu Tarla',
      ownershipType: 'own',
      currentCrop: 'Buğday',
      color: '#eab308',
      calculatedAreaDekar: 40,
      geometry: {
        type: 'Polygon',
        coordinates: [
          [
            [26.55, 41.67],
            [26.555, 41.67],
            [26.555, 41.675],
            [26.55, 41.675],
            [26.55, 41.67],
          ],
        ],
      },
      center: [26.5525, 41.6725],
      createdAt: '2026-01-01T00:00:00Z',
      updatedAt: '2026-01-01T00:00:00Z',
    };

    render(
      <FarmMap
        fields={[testField]}
        selectedFieldId={testField.id}
        onUpdateField={vi.fn()}
        onDeleteField={vi.fn()}
      />,
    );
    act(() => {
      loadCallback?.();
    });

    // Tarla detayındaki NDVI Analiz Et butonuna tıkla
    fireEvent.click(screen.getByTestId('field-ndvi-analyze-btn'));
    await waitFor(() => {
      expect(screen.getByTestId('field-ndvi-score')).toHaveTextContent('0,66');
    });
    expect(screen.getByTestId('field-ndvi-badge')).toHaveTextContent('Sağlıklı Bitki Örtüsü');
    expect(screen.getByTestId('field-ndvi-trend-svg')).toBeInTheDocument();

    // "Bu Tarihi Haritada NDVI Katmanında Göster" butonu harita NDVI panelini açmalı
    fireEvent.click(screen.getByTestId('field-ndvi-show-on-map-btn'));
    expect(await screen.findByTestId('ndvi-overlay-panel')).toBeInTheDocument();
    expect(
      await screen.findByLabelText('NDVI uydu geçiş tarihi'),
    ).toHaveValue('S2A_TEST_NEW');

    fetchSpy.mockRestore();
  });

  it('Faz 3 (Uydu Harita Yükseltmesi): 4 katman değişimi, zaman çizelgesi, A/B kıyaslama, parsel odak maskesi ve Uydu sekmesi kısayolunu çalıştırır', async () => {
    await db.weather_cache.clear();
    mockAddSource.mockClear();
    mockAddLayer.mockClear();

    const fetchSpy = vi.spyOn(globalThis, 'fetch').mockImplementation(async (input) => {
      const url = String(input);
      if (url.includes('/stac/v1/search')) {
        return {
          ok: true,
          json: async () => ({
            features: [
              {
                id: 'S2A_MAY_NEW',
                properties: { datetime: '2026-05-18T09:00:00Z', 'eo:cloud_cover': 1.5 },
              },
              {
                id: 'S2A_MAY_OLD',
                properties: { datetime: '2026-05-03T09:00:00Z', 'eo:cloud_cover': 3.0 },
              },
            ],
          }),
        } as Response;
      }
      return {
        ok: true,
        json: async () => ({ properties: { statistics: {} } }),
      } as Response;
    });

    const onOpenSatellite = vi.fn();
    const mapField: Field = {
      id: 'f-sat-map-1',
      customName: 'Köy Önü Tarla',
      ownershipType: 'own',
      currentCrop: 'Mısır',
      color: '#22c55e',
      calculatedAreaDekar: 45,
      geometry: {
        type: 'Polygon',
        coordinates: [
          [
            [26.55, 41.67],
            [26.555, 41.67],
            [26.555, 41.675],
            [26.55, 41.675],
            [26.55, 41.67],
          ],
        ],
      },
      center: [26.5525, 41.6725],
      createdAt: '2026-01-01T00:00:00Z',
      updatedAt: '2026-01-01T00:00:00Z',
    };

    render(
      <FarmMap
        fields={[mapField]}
        selectedFieldId={mapField.id}
        onUpdateField={vi.fn()}
        onDeleteField={vi.fn()}
        onOpenSatelliteForField={onOpenSatellite}
      />,
    );
    act(() => {
      loadCallback?.();
    });

    // Tarla detay kartındaki "Uydu & Bitki Sağlığı Sekmesinde Aç" kısayolu çalışmalı
    fireEvent.click(screen.getByTestId('field-ndvi-open-tab-btn'));
    expect(onOpenSatellite).toHaveBeenCalledWith(mapField);

    // Haritada uydu katmanını aç
    fireEvent.click(screen.getByTestId('map-ndvi-toggle-btn'));
    expect(await screen.findByTestId('ndvi-timeline-controls')).toBeInTheDocument();

    // Su (NDMI) katmanına geç -> dinamik lejand ve raster URL güncellenmeli
    fireEvent.click(screen.getByTestId('map-satellite-layer-ndmi'));
    expect(screen.getByTestId('ndvi-layer-legend')).toHaveTextContent(
      /Su & Nem Stresi \(NDMI\)/i,
    );
    expect(
      mockAddSource.mock.calls.some(
        ([id, cfg]) =>
          String(id).startsWith('tarlametri-ndvi-raster-source-') &&
          Array.isArray((cfg as { tiles?: string[] })?.tiles) &&
          (cfg as { tiles: string[] }).tiles[0].includes('B08') &&
          (cfg as { tiles: string[] }).tiles[0].includes('B11') &&
          (cfg as { tiles: string[] }).tiles[0].includes('1000'),
      ),
    ).toBe(true);

    // Gerçek (RGB) katmanına geç
    fireEvent.click(screen.getByTestId('map-satellite-layer-truecolor'));
    expect(
      mockAddSource.mock.calls.some(
        ([id, cfg]) =>
          String(id).startsWith('tarlametri-ndvi-raster-source-') &&
          Array.isArray((cfg as { tiles?: string[] })?.tiles) &&
          (cfg as { tiles: string[] }).tiles[0].includes('assets=visual'),
      ),
    ).toBe(true);

    // A/B Kıyasla aç ve Önce (A) tarihine geç -> S2A_MAY_OLD rasterı yüklenmeli
    fireEvent.click(screen.getByTestId('ndvi-compare-toggle-btn'));
    expect(screen.getByTestId('ndvi-compare-panel')).toBeInTheDocument();
    fireEvent.click(screen.getByTestId('ndvi-compare-slot-before'));
    expect(
      mockAddSource.mock.calls.some(
        ([id, cfg]) =>
          String(id).startsWith('tarlametri-ndvi-raster-source-') &&
          Array.isArray((cfg as { tiles?: string[] })?.tiles) &&
          (cfg as { tiles: string[] }).tiles[0].includes('S2A_MAY_OLD'),
      ),
    ).toBe(true);

    // Parsellere Odaklan maskesini aç -> deliksiz dışbükey üçgen MultiPolygon ve tolerance: 0 eklenmeli
    fireEvent.click(screen.getByTestId('ndvi-parcel-mask-toggle'));
    expect(
      mockAddSource.mock.calls.some(([id, cfg]) => {
        if (id !== 'tarlametri-ndvi-focus-mask-source') return false;
        const c = cfg as {
          tolerance?: number;
          data?: {
            features?: {
              geometry?: { type?: string; coordinates?: unknown[][][] };
            }[];
          };
        };
        const geom = c.data?.features?.[0]?.geometry;
        return (
          c.tolerance === 0 &&
          geom?.type === 'MultiPolygon' &&
          (geom.coordinates?.length ?? 0) >= 6 &&
          geom.coordinates!.every((poly) => poly.length === 1)
        );
      }),
    ).toBe(true);

    // Sezon filmi Oynat/Duraklat düğmesi aktif olmalı
    const playBtn = screen.getByTestId('ndvi-timeline-play-btn');
    fireEvent.click(playBtn);
    expect(playBtn).toHaveAttribute('aria-pressed', 'true');
    fireEvent.click(playBtn);
    expect(playBtn).toHaveAttribute('aria-pressed', 'false');

    // Masaüstünde de Küçült butonu katmanı kapatmadan paneli mini çubuğa indirmeli
    fireEvent.click(screen.getByTestId('ndvi-panel-toggle-expand'));
    expect(screen.getByTestId('ndvi-overlay-panel')).toHaveAttribute(
      'data-expanded',
      'false',
    );
    expect(screen.getByTestId('ndvi-mini-legend')).toBeInTheDocument();

    fetchSpy.mockRestore();
  });

  it('Mobilde uydu katmanı ince alt çubuk olarak açılır, Ayarlar ile genişler ve harita sürüklenince / oynatılınca otomatik küçülür', async () => {
    await db.weather_cache.clear();
    const originalWidth = window.innerWidth;
    Object.defineProperty(window, 'innerWidth', {
      configurable: true,
      writable: true,
      value: 390,
    });

    const fetchSpy = vi.spyOn(globalThis, 'fetch').mockResolvedValue({
      ok: true,
      json: async () => ({
        features: [
          {
            id: 'S2_MOB_NEW',
            properties: { datetime: '2026-12-17T09:00:00Z', 'eo:cloud_cover': 0 },
          },
          {
            id: 'S2_MOB_OLD',
            properties: { datetime: '2026-11-10T09:00:00Z', 'eo:cloud_cover': 2 },
          },
        ],
      }),
    } as Response);

    try {
      render(<FarmMap fields={[]} />);
      act(() => {
        loadCallback?.();
      });

      // Mobilde uydu katmanını açınca varsayılan küçültülmüş (ince alt çubuk) başlamalı
      fireEvent.click(screen.getByTestId('map-ndvi-toggle-btn'));
      const panel = await screen.findByTestId('ndvi-overlay-panel');
      expect(panel).toHaveAttribute('data-expanded', 'false');
      expect(await screen.findByTestId('ndvi-mini-legend')).toBeInTheDocument();
      expect(screen.getByTestId('ndvi-mini-layer-select')).toHaveValue('ndvi');

      // Ayarlar butonuyla alttan çekmeceyi genişlet
      fireEvent.click(screen.getByTestId('ndvi-panel-toggle-expand'));
      expect(screen.getByTestId('ndvi-overlay-panel')).toHaveAttribute(
        'data-expanded',
        'true',
      );

      // Haritayı sürükleyince (dragstart) çekmece otomatik ince çubuğa küçülmeli
      act(() => {
        dragStartCallback?.();
      });
      expect(screen.getByTestId('ndvi-overlay-panel')).toHaveAttribute(
        'data-expanded',
        'false',
      );

      // Tekrar genişletip Oynat'a basınca sezon filmi başlarken çekmece yine otomatik küçülmeli
      fireEvent.click(screen.getByTestId('ndvi-panel-toggle-expand'));
      expect(screen.getByTestId('ndvi-overlay-panel')).toHaveAttribute(
        'data-expanded',
        'true',
      );
      fireEvent.click(screen.getByTestId('ndvi-timeline-play-btn'));
      expect(screen.getByTestId('ndvi-overlay-panel')).toHaveAttribute(
        'data-expanded',
        'false',
      );
    } finally {
      Object.defineProperty(window, 'innerWidth', {
        configurable: true,
        writable: true,
        value: originalWidth,
      });
      fetchSpy.mockRestore();
    }
  });

  it('Oynatma modu mevcut uydu görüntüsü yüklenmeden sonraki tarihe geçmez, N+1 kareyi önden yükler ve gizli sekmeden dönüşte parsele doğru odaklanır', async () => {
    await db.weather_cache.clear();
    mockAddSource.mockClear();
    mockFitBounds.mockClear();
    mockResize.mockClear();
    sourceDataListeners = [];

    let loaded = false;
    mockIsSourceLoadedImpl = () => loaded;

    const fetchSpy = vi.spyOn(globalThis, 'fetch').mockResolvedValue({
      ok: true,
      json: async () => ({
        features: [
          {
            id: 'S2_PLAY_NEW',
            properties: { datetime: '2026-12-17T09:00:00Z', 'eo:cloud_cover': 0 },
          },
          {
            id: 'S2_PLAY_OLD',
            properties: { datetime: '2026-11-10T09:00:00Z', 'eo:cloud_cover': 1 },
          },
        ],
      }),
    } as Response);

    const touchingFieldA: Field = {
      id: 'f-touch-a',
      customName: 'Bitişik Parsel A',
      ownershipType: 'own',
      color: '#eab308',
      calculatedAreaDekar: 25,
      geometry: {
        type: 'Polygon',
        coordinates: [
          [
            [26.55, 41.67],
            [26.555, 41.67],
            [26.555, 41.675],
            [26.55, 41.675],
            [26.55, 41.67],
          ],
        ],
      },
      center: [26.5525, 41.6725],
      createdAt: '2026-01-01T00:00:00Z',
      updatedAt: '2026-01-01T00:00:00Z',
    };

    const touchingFieldB: Field = {
      ...touchingFieldA,
      id: 'f-touch-b',
      customName: 'Bitişik Parsel B',
      geometry: {
        type: 'Polygon',
        coordinates: [
          [
            [26.555, 41.67],
            [26.56, 41.67],
            [26.56, 41.675],
            [26.555, 41.675],
            [26.555, 41.67],
          ],
        ],
      },
      center: [26.5575, 41.6725],
    };

    try {
      // 1) Harita gizliyken focusNonce geldiğinde bekletip görünür olunca resize + fitBounds çağırmalı
      const { rerender } = render(
        <FarmMap
          fields={[touchingFieldA, touchingFieldB]}
          selectedFieldId={touchingFieldA.id}
          focusNonce={1}
          isVisible={false}
        />,
      );
      act(() => {
        loadCallback?.();
      });
      expect(mockFitBounds).not.toHaveBeenCalled();

      rerender(
        <FarmMap
          fields={[touchingFieldA, touchingFieldB]}
          selectedFieldId={touchingFieldA.id}
          focusNonce={1}
          isVisible={true}
        />,
      );
      await waitFor(() => {
        expect(mockResize).toHaveBeenCalled();
        expect(mockFitBounds).toHaveBeenCalled();
      });

      // 2) Uydu katmanını aç ve oynatmayı başlat (karo henüz yüklenmemiş: loaded=false)
      fireEvent.click(screen.getByTestId('map-ndvi-toggle-btn'));
      expect(
        await screen.findByLabelText('NDVI uydu geçiş tarihi'),
      ).toHaveValue('S2_PLAY_NEW');

      vi.useFakeTimers();
      fireEvent.click(screen.getByTestId('ndvi-timeline-play-btn'));

      // N+1 (S2_PLAY_OLD) önden yükleme için kaynağa eklenmiş olmalı
      expect(
        mockAddSource.mock.calls.some(([id]) =>
          String(id).includes('S2_PLAY_OLD'),
        ),
      ).toBe(true);

      // 2000ms geçse bile karo henüz yüklenmediği için tarih DEĞİŞMEMELİ ve yükleme ikonu görünmeli
      act(() => {
        vi.advanceTimersByTime(2000);
      });
      expect(screen.getByLabelText('NDVI uydu geçiş tarihi')).toHaveValue(
        'S2_PLAY_NEW',
      );
      expect(screen.getByTestId('ndvi-frame-loading-spinner')).toBeInTheDocument();

      // Karo yüklendi sinyali geldiğinde 1100ms gösterip sonraki tarihe (S2_PLAY_OLD) geçmeli
      loaded = true;
      act(() => {
        sourceDataListeners.forEach((fn) => fn());
      });
      expect(screen.getByLabelText('NDVI uydu geçiş tarihi')).toHaveValue(
        'S2_PLAY_NEW',
      );
      act(() => {
        vi.advanceTimersByTime(1150);
      });
      expect(screen.getByLabelText('NDVI uydu geçiş tarihi')).toHaveValue(
        'S2_PLAY_OLD',
      );

      vi.useRealTimers();

      // 3) Bitişik 2 parselde Parsellere Odaklan maskesi sıfır delikli üçgen MultiPolygon üretmeli
      fireEvent.click(screen.getByTestId('ndvi-parcel-mask-toggle'));
      const maskCall = mockAddSource.mock.calls.find(
        ([id]) => id === 'tarlametri-ndvi-focus-mask-source',
      );
      expect(maskCall).toBeDefined();
      const maskGeom = (
        maskCall![1] as {
          tolerance?: number;
          data: {
            features: {
              geometry: { type: string; coordinates: [number, number][][][] };
            }[];
          };
        }
      ).data.features[0].geometry;
      expect(maskGeom.type).toBe('MultiPolygon');
      expect(maskGeom.coordinates.length).toBeGreaterThanOrEqual(10);
      // Her üçgen yalnızca 1 dış halkadan oluşmalı (sıfır iç delik -> geojson-vt artefaktı imkânsız)
      expect(maskGeom.coordinates.every((poly) => poly.length === 1)).toBe(true);
    } finally {
      vi.useRealTimers();
      mockIsSourceLoadedImpl = null;
      sourceDataListeners = [];
      fetchSpy.mockRestore();
    }
  });

  it('sabit dururken GPS titremesini filtreler; hareket hâlindeyken mavi yön okunu açıp durunca gizler', () => {
    render(<FarmMap fields={[testField]} />);
    act(() => {
      loadCallback?.();
    });

    fireEvent.click(
      screen.getByRole('button', { name: /Canlı konum takibini başlat/i }),
    );

    const t0 = 1_700_000_000_000;
    // 1. İlk sabit GPS kilidi
    act(() => {
      watchSuccessCb?.({
        coords: {
          latitude: 37.871,
          longitude: 32.501,
          accuracy: 8,
          altitude: null,
          altitudeAccuracy: null,
          heading: null,
          speed: 0,
          toJSON: () => ({}),
        },
        timestamp: t0,
        toJSON: () => ({}),
      });
    });

    const blueDotMarker = createdMarkers.find(
      (m) => m.element?.dataset.testid === 'gps-blue-dot',
    );
    expect(blueDotMarker?.element).toBeDefined();
    const arrowEl = blueDotMarker!.element!.querySelector(
      '[data-testid="gps-heading-arrow"]',
    ) as HTMLDivElement;
    expect(arrowEl).not.toBeNull();
    expect(blueDotMarker!.element!.dataset.moving).toBe('false');
    expect(arrowEl.classList.contains('is-visible')).toBe(false);

    const callsAfterInitialFix = mockMarkerSetLngLat.mock.calls.length;
    const easeCallsAfterInitialFix = mockEaseTo.mock.calls.length;

    // 2. Dururken ~2 m GPS gürültüsü -> mavi nokta ve kamera HİÇ kıpırdamamalı
    act(() => {
      watchSuccessCb?.({
        coords: {
          latitude: 37.871018,
          longitude: 32.50101,
          accuracy: 9,
          altitude: null,
          altitudeAccuracy: null,
          heading: null,
          speed: 0.1,
          toJSON: () => ({}),
        },
        timestamp: t0 + 1000,
        toJSON: () => ({}),
      });
    });
    expect(mockMarkerSetLngLat.mock.calls.length).toBe(callsAfterInitialFix);
    expect(mockEaseTo.mock.calls.length).toBe(easeCallsAfterInitialFix);

    // 3. Doğuya ~15 m hareket (3.5 m/s, heading 90°) -> mavi yön oku görünür ve 90° döner
    act(() => {
      watchSuccessCb?.({
        coords: {
          latitude: 37.871,
          longitude: 32.50117,
          accuracy: 7,
          altitude: null,
          altitudeAccuracy: null,
          heading: 90,
          speed: 3.5,
          toJSON: () => ({}),
        },
        timestamp: t0 + 4000,
        toJSON: () => ({}),
      });
    });
    expect(blueDotMarker!.element!.dataset.moving).toBe('true');
    expect(blueDotMarker!.element!.dataset.heading).toBe('90');
    expect(arrowEl.classList.contains('is-visible')).toBe(true);
    expect(arrowEl.style.getPropertyValue('--gps-heading-deg')).toBe('90.0deg');

    // 4. Durduğunda mavi yön oku gizlenmeli
    act(() => {
      watchSuccessCb?.({
        coords: {
          latitude: 37.871,
          longitude: 32.50117,
          accuracy: 7,
          altitude: null,
          altitudeAccuracy: null,
          heading: null,
          speed: 0.1,
          toJSON: () => ({}),
        },
        timestamp: t0 + 7000,
        toJSON: () => ({}),
      });
    });
    expect(blueDotMarker!.element!.dataset.moving).toBe('false');
    expect(arrowEl.classList.contains('is-visible')).toBe(false);
  });
});
