import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';
import { AppErrorBoundary } from './AppErrorBoundary';

function ExplodingChild({ message }: { message: string }): never {
  throw new Error(message);
}

describe('AppErrorBoundary — Beyaz Ekran ve Chunk Hatası Kurtarma (P0-3)', () => {
  const originalError = console.error;

  beforeEach(() => {
    console.error = vi.fn();
  });

  afterEach(() => {
    console.error = originalError;
  });

  it('render hatasını yakalayıp beyaz ekran yerine kurtarma arayüzü gösterir ve resetKey değişince sıfırlanır', () => {
    const onReturnHome = vi.fn();
    const { rerender } = render(
      <AppErrorBoundary
        resetKey="reports"
        scopeLabel="Raporlar"
        onReturnHome={onReturnHome}
      >
        <ExplodingChild message="Bozuk kayıt hatası" />
      </AppErrorBoundary>,
    );

    expect(screen.getByTestId('app-error-boundary')).toBeInTheDocument();
    expect(screen.getByText(/Raporlar ekranı yüklenirken bir sorun oluştu/i)).toBeInTheDocument();
    expect(screen.getByText(/Bozuk kayıt hatası/)).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: /Haritaya Dön/i }));
    expect(onReturnHome).toHaveBeenCalledTimes(1);

    // Sekme değişince (resetKey) normal içerik tekrar render edilmeli
    rerender(
      <AppErrorBoundary resetKey="map" scopeLabel="Harita">
        <div data-testid="healthy-content">Harita Hazır</div>
      </AppErrorBoundary>,
    );
    expect(screen.getByTestId('healthy-content')).toBeInTheDocument();
  });

  it('dinamik modül (chunk) yükleme hatasında güncelleme/bağlantı mesajı gösterir', () => {
    render(
      <AppErrorBoundary>
        <ExplodingChild message="Failed to fetch dynamically imported module: SoilAnalysisView-old.js" />
      </AppErrorBoundary>,
    );

    expect(
      screen.getByText(/Uygulama Güncellendi veya Bağlantı Kesildi/i),
    ).toBeInTheDocument();
  });
});
