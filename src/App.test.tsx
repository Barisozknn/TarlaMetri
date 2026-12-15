import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent, within, waitFor } from '@testing-library/react';
import { db } from './db/database';
import App from './App';

vi.mock('maplibre-gl', () => {
  class MockMap {
    on() {
      return this;
    }
    addControl() {
      return this;
    }
    getSource() {
      return undefined;
    }
    getLayer() {
      return false;
    }
    getCenter() {
      return { lng: 35.2433, lat: 38.9637 };
    }
    getZoom() {
      return 5.4;
    }
    getBearing() {
      return 0;
    }
    fitBounds() {}
    getCanvas() {
      return { style: { cursor: '' } };
    }
    queryRenderedFeatures() {
      return [];
    }
    resize() {}
    remove() {}
  }

  class MockAttributionControl {}
  class MockScaleControl {}
  class MockMarker {
    setLngLat() {
      return this;
    }
    addTo() {
      return this;
    }
    remove() {}
  }

  return {
    default: {
      Map: MockMap,
      Marker: MockMarker,
      AttributionControl: MockAttributionControl,
      ScaleControl: MockScaleControl,
    },
  };
});

describe('TarlaMetri — Aşama 1–9 İskelet, Harita, Sidebar, GeoJSON ve Dexie Veritabanı', () => {
  beforeEach(async () => {
    window.localStorage.clear();
    await db.fields.clear();
    await db.crop_seasons.clear();
    await db.field_activities.clear();
    await db.soil_analyses.clear();
    await db.weather_cache.clear();
    await db.financial_records.clear();
    vi.spyOn(globalThis, 'fetch').mockResolvedValue({
      ok: true,
      json: async () => ({
        latitude: 37.572,
        longitude: 32.7758,
        hourly: {
          time: [new Date().toISOString().slice(0, 13) + ':00'],
          temperature_2m: [18],
          relative_humidity_2m: [55],
          precipitation_probability: [5],
          precipitation: [0],
          wind_speed_10m: [7],
          wind_direction_10m: [45],
          soil_temperature_0cm: [15],
          weather_code: [0],
        },
        daily: {
          time: ['2026-05-10'],
          weather_code: [0],
          temperature_2m_max: [24],
          temperature_2m_min: [10],
          precipitation_sum: [0],
          precipitation_probability_max: [10],
          wind_speed_10m_max: [12],
        },
      }),
    } as Response);
  });

  it('varsayılan olarak Harita sekmesi ve etkileşimli harita bileşeni ile açılır', () => {
    render(<App />);
    expect(screen.getByRole('heading', { level: 1, name: 'Harita' })).toBeInTheDocument();
    expect(screen.getByTestId('farm-map-root')).toBeInTheDocument();
    expect(
      screen.getByRole('button', { name: 'Harita katmanını değiştir' }),
    ).toBeInTheDocument();
  });

  it('masaüstü sol sidebar daraltılıp genişletilebilir', () => {
    render(<App />);
    const desktopSidebar = screen.getByTestId('desktop-sidebar');
    expect(desktopSidebar).toHaveAttribute('data-collapsed', 'false');

    const collapseBtn = screen.getByRole('button', { name: 'Sol menüyü daralt' });
    fireEvent.click(collapseBtn);
    expect(desktopSidebar).toHaveAttribute('data-collapsed', 'true');

    const expandBtn = screen.getByRole('button', { name: 'Sol menüyü genişlet' });
    fireEvent.click(expandBtn);
    expect(desktopSidebar).toHaveAttribute('data-collapsed', 'false');
  });

  it('sol sidebar üzerinden tüm 8 sekme arasında geçiş yapılabilir', () => {
    render(<App />);
    const desktopSidebar = screen.getByTestId('desktop-sidebar');

    const tabs = [
      'Tarlalarım',
      'İşlemler & Geçmiş',
      'Toprak Analizleri',
      'Hava & İlaçlama',
      'Gelir & Gider',
      'Raporlar & İstatistik',
      'Ayarlar & Bulut',
      'Harita',
    ];

    for (const tabName of tabs) {
      fireEvent.click(within(desktopSidebar).getByRole('button', { name: tabName }));
      expect(screen.getByRole('heading', { level: 1, name: tabName })).toBeInTheDocument();
    }
  });

  it('mobil çekmece menüsü açılır, sekme seçilince kapanır ve Escape tuşuyla kapanır', () => {
    render(<App />);
    const mobileSidebar = screen.getByTestId('mobile-sidebar');
    expect(mobileSidebar).toHaveAttribute('aria-hidden', 'true');

    const openMenuBtn = screen.getByRole('button', { name: 'Sol menüyü aç' });
    fireEvent.click(openMenuBtn);
    expect(mobileSidebar).toHaveAttribute('aria-hidden', 'false');

    fireEvent.click(within(mobileSidebar).getByRole('button', { name: 'Toprak Analizleri' }));
    expect(screen.getByRole('heading', { level: 1, name: 'Toprak Analizleri' })).toBeInTheDocument();
    expect(mobileSidebar).toHaveAttribute('aria-hidden', 'true');

    fireEvent.click(openMenuBtn);
    expect(mobileSidebar).toHaveAttribute('aria-hidden', 'false');
    fireEvent.keyDown(window, { key: 'Escape' });
    expect(mobileSidebar).toHaveAttribute('aria-hidden', 'true');
  });

  it('üst arama alanı çalışır ve temizlenebilir', () => {
    render(<App />);
    const searchInput = screen.getByRole('searchbox', {
      name: 'Tarla, ürün veya işlem ara',
    });
    fireEvent.change(searchInput, { target: { value: 'Buğday' } });
    expect(searchInput).toHaveValue('Buğday');

    const clearBtn = screen.getByRole('button', { name: 'Aramayı temizle' });
    fireEvent.click(clearBtn);
    expect(searchInput).toHaveValue('');
  });

  it('GeoJSON yükleme sihirbazı ile örnek parsel ekleyip Dexie üzerinden Tarlalarım sekmesinde listeler', async () => {
    render(<App />);

    fireEvent.click(screen.getByRole('button', { name: /GeoJSON Tarla Yükle/i }));
    fireEvent.click(screen.getByRole('button', { name: /Örnek TKGM Parseli Dene/i }));
    fireEvent.click(screen.getByRole('button', { name: /2 Tarlayı Haritaya Kaydet/i }));

    // Tarlalarım sekmesine geçip Dexie'den gelen 2 parseli doğrula
    const desktopSidebar = screen.getByTestId('desktop-sidebar');
    fireEvent.click(within(desktopSidebar).getByRole('button', { name: 'Tarlalarım' }));

    await waitFor(() => {
      expect(screen.getAllByTestId('field-list-card')).toHaveLength(2);
    });
    expect(screen.getByText('Dere Boyu Büyük Tarla')).toBeInTheDocument();
    expect(screen.getByText('Komşu Parsel (142/19)')).toBeInTheDocument();
  });
});
