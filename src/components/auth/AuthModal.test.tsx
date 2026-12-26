import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';
import { clearKvkkConsent, hasAcceptedKvkkConsent } from '../../utils/kvkkConsent';
import { AuthModal } from './AuthModal';

describe('AuthModal — İlk Giriş Karşılama, Hesap Ekranı ve Tek Seferlik KVKK Onayı', () => {
  beforeEach(() => {
    clearKvkkConsent();
  });

  it('ilk giriş modunda KVKK onaylanmadan Kayıt Olmadan Devam Et ve kapatma devre dışıdır; onaylanınca aktif olur', () => {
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
    const closeBtn = screen.getByRole('button', { name: 'Giriş penceresini kapat' });
    expect(skipBtn).toBeDisabled();
    expect(closeBtn).toBeDisabled();

    // KVKK onaylanmadan tıklama ve Escape pencereyi kapatmamalı
    fireEvent.click(skipBtn);
    fireEvent.keyDown(window, { key: 'Escape' });
    expect(onClose).not.toHaveBeenCalled();

    // KVKK onay kutusu işaretlenince buton aktifleşmeli, tıklandığında onayı kaydedip kapatmalı
    fireEvent.click(screen.getByLabelText('KVKK Aydınlatma Metnini onaylıyorum'));
    expect(skipBtn).not.toBeDisabled();
    expect(closeBtn).not.toBeDisabled();

    fireEvent.click(skipBtn);
    expect(hasAcceptedKvkkConsent()).toBe(true);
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

  it('KVKK onayını tek sefer gösterir; onaylandıktan sonra bir daha çıkmaz', () => {
    const { unmount } = render(
      <AuthModal
        open={true}
        isFirstLaunch={false}
        onClose={vi.fn()}
        onAuthenticated={vi.fn()}
      />,
    );

    // İlk açılışta KVKK kutusu görünmeli ve giriş butonu onaylanmadan devre dışı olmalı
    expect(screen.getByTestId('kvkk-consent-box')).toBeInTheDocument();
    expect(
      screen.getByRole('button', { name: /Giriş Yap ve Eşitle/i }),
    ).toBeDisabled();

    // "Metni Oku" tıklanınca tam KVKK penceresi açılmalı
    fireEvent.click(screen.getByRole('button', { name: /Metni Oku/i }));
    const kvkkDialog = screen.getByTestId('kvkk-info-modal');
    expect(kvkkDialog).toHaveTextContent(/6698 Sayılı Kanun/i);
    expect(kvkkDialog).toHaveTextContent(/Cloudflare R2/i);
    expect(kvkkDialog).toHaveTextContent(/Microsoft Planetary Computer/i);
    expect(kvkkDialog).toHaveTextContent(/Esri ArcGIS/i);

    // "Okudum, Onaylıyorum" tıklanınca onay kaydedilmeli ve KVKK kutusu bir daha çıkmamalı
    fireEvent.click(screen.getByRole('button', { name: /Okudum, Onaylıyorum/i }));
    expect(hasAcceptedKvkkConsent()).toBe(true);
    expect(screen.queryByTestId('kvkk-info-modal')).not.toBeInTheDocument();
    expect(screen.queryByTestId('kvkk-consent-box')).not.toBeInTheDocument();
    expect(
      screen.getByRole('button', { name: /Giriş Yap ve Eşitle/i }),
    ).not.toBeDisabled();

    // Pencere kapatılıp yeniden açıldığında (ve Kayıt Ol sekmesine geçildiğinde) artık hiç çıkmamalı
    unmount();
    render(
      <AuthModal
        open={true}
        isFirstLaunch={false}
        onClose={vi.fn()}
        onAuthenticated={vi.fn()}
      />,
    );
    expect(screen.queryByTestId('kvkk-consent-box')).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Kayıt Ol' }));
    expect(screen.queryByTestId('kvkk-consent-box')).not.toBeInTheDocument();
  });
});
