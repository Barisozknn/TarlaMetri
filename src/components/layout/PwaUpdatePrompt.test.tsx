import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';

const mockUpdateServiceWorker = vi.fn();
const mockSetNeedRefresh = vi.fn();
let mockNeedRefreshValue = false;

vi.mock('virtual:pwa-register/react', () => ({
  useRegisterSW: () => ({
    needRefresh: [mockNeedRefreshValue, mockSetNeedRefresh],
    offlineReady: [false, vi.fn()],
    updateServiceWorker: mockUpdateServiceWorker,
  }),
}));

import { PwaUpdatePrompt } from './PwaUpdatePrompt';

describe('PwaUpdatePrompt — Yeni Sürüm Yenile Bildirimi', () => {
  beforeEach(() => {
    mockNeedRefreshValue = false;
    mockUpdateServiceWorker.mockReset().mockResolvedValue(undefined);
    mockSetNeedRefresh.mockReset();
  });

  it('yeni sürüm yokken ekranda görünmez', () => {
    render(<PwaUpdatePrompt />);
    expect(screen.queryByTestId('pwa-update-prompt')).not.toBeInTheDocument();
  });

  it('yeni sürüm hazır olduğunda sağ altta Yenile butonunu gösterir ve tıklandığında günceller', () => {
    mockNeedRefreshValue = true;
    render(<PwaUpdatePrompt />);

    const banner = screen.getByTestId('pwa-update-prompt');
    expect(banner).toBeInTheDocument();
    expect(banner).toHaveTextContent('Yeni sürüm hazır');

    fireEvent.click(screen.getByRole('button', { name: 'Yenile' }));
    expect(mockUpdateServiceWorker).toHaveBeenCalledWith(true);

    fireEvent.click(screen.getByRole('button', { name: 'Güncelleme bildirimini kapat' }));
    expect(mockSetNeedRefresh).toHaveBeenCalledWith(false);
  });
});
