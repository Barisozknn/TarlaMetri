import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';
import {
  clearKvkkConsent,
  DATA_CONTROLLER_NAME,
  hasAcceptedKvkkConsent,
  SUPPORT_CONTACT_EMAIL,
} from '../../utils/kvkkConsent';
import { AuthModal } from './AuthModal';

describe('AuthModal — İlk Giriş Karşılama, KVKK Aydınlatma ve Kullanım Koşulları Ayrımı', () => {
  beforeEach(() => {
    clearKvkkConsent();
  });

  it('ilk giriş modunda Kayıt Olmadan Devam Et (bulutsuz yerel kullanım) zorunlu rıza olmadan serbesttir', () => {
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
    expect(screen.getByTestId('kvkk-disclosure-notice')).toBeInTheDocument();

    const skipBtn = screen.getByRole('button', { name: 'Kayıt Olmadan Devam Et' });
    const closeBtn = screen.getByRole('button', { name: 'Giriş penceresini kapat' });
    const loginBtn = screen.getByRole('button', { name: /Giriş Yap ve Eşitle/i });

    // Yerel (kayıtsız) devam serbest; bulut hesap girişi ise Kullanım Koşulları onayı ister
    expect(skipBtn).not.toBeDisabled();
    expect(closeBtn).not.toBeDisabled();
    expect(loginBtn).toBeDisabled();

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

  it('KVKK Aydınlatma Metni ve Kullanım Koşulları ayrı sekmelerde açılır; onay tek sefer alınır', () => {
    const { unmount } = render(
      <AuthModal
        open={true}
        isFirstLaunch={false}
        onClose={vi.fn()}
        onAuthenticated={vi.fn()}
      />,
    );

    expect(screen.getByTestId('kvkk-consent-box')).toBeInTheDocument();
    expect(
      screen.getByRole('button', { name: /Giriş Yap ve Eşitle/i }),
    ).toBeDisabled();

    // KVKK Aydınlatma linki Veri Sorumlusu ve iletişim bilgilerini içermeli
    fireEvent.click(
      screen.getByRole('button', { name: /KVKK & Çerez Aydınlatma Metni/i }),
    );
    const modal = screen.getByTestId('kvkk-info-modal');
    expect(modal).toHaveTextContent(DATA_CONTROLLER_NAME);
    expect(modal).toHaveTextContent(SUPPORT_CONTACT_EMAIL);
    expect(modal).toHaveTextContent(/Cloudflare R2/i);
    expect(modal).toHaveTextContent(/Microsoft Planetary Computer/i);
    expect(modal).toHaveTextContent(/Esri ArcGIS/i);

    // Kullanım Koşulları sekmesine geçilebilmeli
    fireEvent.click(screen.getByRole('button', { name: /^Kullanım Koşulları$/i }));
    expect(modal).toHaveTextContent(/Tarımsal Danışmanlık Değildir/i);
    expect(modal).toHaveTextContent(/Resmi Tapu, Kadastro/i);

    // "Koşulları Kabul Ediyorum" tıklanınca onay kaydedilmeli ve kutu bir daha çıkmamalı
    fireEvent.click(
      screen.getByRole('button', { name: /Koşulları Kabul Ediyorum/i }),
    );
    expect(hasAcceptedKvkkConsent()).toBe(true);
    expect(screen.queryByTestId('kvkk-info-modal')).not.toBeInTheDocument();
    expect(screen.queryByTestId('kvkk-consent-box')).not.toBeInTheDocument();
    expect(
      screen.getByRole('button', { name: /Giriş Yap ve Eşitle/i }),
    ).not.toBeDisabled();

    // Pencere yeniden açıldığında ve Kayıt Ol sekmesinde onay kutusu bir daha çıkmamalı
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
