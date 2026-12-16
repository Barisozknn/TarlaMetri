import { describe, it, expect, vi } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';
import { AuthModal } from './AuthModal';

describe('AuthModal — İlk Giriş Karşılama ve Hesap Ekranı', () => {
  it('ilk giriş modunda hoş geldiniz başlığını ve Kayıt Olmadan Devam Et butonunu gösterir', () => {
    const onClose = vi.fn();
    render(
      <AuthModal
        open={true}
        isFirstLaunch={true}
        onClose={onClose}
        onAuthenticated={vi.fn()}
      />,
    );

    expect(screen.getByText("TarlaMetri'ye Hoş Geldiniz")).toBeInTheDocument();
    const skipBtn = screen.getByRole('button', { name: 'Kayıt Olmadan Devam Et' });
    expect(skipBtn).toBeInTheDocument();

    fireEvent.click(skipBtn);
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it('normal modda (Ayarlar üzerinden açıldığında) Kayıt Olmadan Devam Et butonunu göstermez', () => {
    render(
      <AuthModal
        open={true}
        isFirstLaunch={false}
        onClose={vi.fn()}
        onAuthenticated={vi.fn()}
      />,
    );

    expect(screen.getByText('Hesabına Giriş Yap')).toBeInTheDocument();
    expect(
      screen.queryByRole('button', { name: 'Kayıt Olmadan Devam Et' }),
    ).not.toBeInTheDocument();
  });
});
