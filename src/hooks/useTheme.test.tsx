import { describe, it, expect, beforeEach } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';
import { THEME_STORAGE_KEY, useTheme } from './useTheme';

function ThemeProbe({ label }: { label: string }) {
  const { theme, isDark, toggleTheme, setTheme } = useTheme();
  return (
    <div data-testid={`probe-${label}`} data-theme={theme}>
      <span>{isDark ? 'dark-mode' : 'light-mode'}</span>
      <button type="button" onClick={toggleTheme}>
        Toggle {label}
      </button>
      <button type="button" onClick={() => setTheme('light')}>
        Light {label}
      </button>
    </div>
  );
}

describe('useTheme — Karanlık Mod (Dark Mode) Yönetimi ve Kalıcılığı', () => {
  beforeEach(() => {
    window.localStorage.removeItem(THEME_STORAGE_KEY);
    document.documentElement.classList.remove('dark');
    document.documentElement.style.colorScheme = '';
  });

  it('varsayılan aydınlık modda başlar, karanlık moda geçince localStorage ve html.dark günceller', () => {
    render(
      <>
        <ThemeProbe label="A" />
        <ThemeProbe label="B" />
      </>,
    );

    expect(document.documentElement.classList.contains('dark')).toBe(false);
    expect(screen.getByTestId('probe-A')).toHaveAttribute('data-theme', 'light');
    expect(screen.getByTestId('probe-B')).toHaveAttribute('data-theme', 'light');

    // A üzerinden karanlık moda geç -> B de senkronize olmalı
    fireEvent.click(screen.getByRole('button', { name: 'Toggle A' }));

    expect(document.documentElement.classList.contains('dark')).toBe(true);
    expect(window.localStorage.getItem(THEME_STORAGE_KEY)).toBe('dark');
    expect(screen.getByTestId('probe-A')).toHaveAttribute('data-theme', 'dark');
    expect(screen.getByTestId('probe-B')).toHaveAttribute('data-theme', 'dark');

    // Aydınlık moda dön
    fireEvent.click(screen.getByRole('button', { name: 'Light B' }));
    expect(document.documentElement.classList.contains('dark')).toBe(false);
    expect(window.localStorage.getItem(THEME_STORAGE_KEY)).toBe('light');
    expect(screen.getByTestId('probe-A')).toHaveAttribute('data-theme', 'light');
  });

  it('localStorage içinde kayıtlı dark tercihini açılışta otomatik yükler', () => {
    window.localStorage.setItem(THEME_STORAGE_KEY, 'dark');
    render(<ThemeProbe label="C" />);

    expect(document.documentElement.classList.contains('dark')).toBe(true);
    expect(screen.getByTestId('probe-C')).toHaveAttribute('data-theme', 'dark');
  });
});
