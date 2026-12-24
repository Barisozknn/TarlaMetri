import { describe, it, expect, beforeEach, vi } from 'vitest';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import { addFields, db } from '../../db/database';
import { BackupManager } from './BackupManager';

describe('BackupManager — Yedekleme, PWA ve Tüm Verileri Sil Ekranı', () => {
  beforeEach(async () => {
    await db.fields.clear();
    await db.crop_seasons.clear();
    await db.field_activities.clear();
    await db.soil_analyses.clear();
  });

  it('yerel veri sayaçlarını, yedekleme butonlarını, PWA rehberini ve Tüm Verileri Sil akışını çalıştırır', async () => {
    await addFields([
      {
        id: 'f-del-test',
        customName: 'Silinecek Test Tarlası',
        ownershipType: 'own',
        color: '#eab308',
        calculatedAreaDekar: 20,
        geometry: {
          type: 'Polygon',
          coordinates: [[[32.5, 37.87], [32.51, 37.87], [32.51, 37.88], [32.5, 37.87]]],
        },
        center: [32.505, 37.875],
        createdAt: '2026-01-01T00:00:00Z',
        updatedAt: '2026-01-01T00:00:00Z',
      },
    ]);

    render(
      <BackupManager
        counts={{ fields: 4, seasons: 7, activities: 19, soilAnalyses: 3 }}
      />,
    );

    expect(screen.getByTestId('backup-count-fields')).toHaveTextContent('4');
    expect(screen.getByTestId('backup-count-seasons')).toHaveTextContent('7');
    expect(screen.getByTestId('backup-count-activities')).toHaveTextContent('19');
    expect(screen.getByTestId('backup-count-soil')).toHaveTextContent('3');

    expect(
      screen.getByRole('button', { name: /Yedeği İndir/i }),
    ).toBeInTheDocument();
    expect(
      screen.getByRole('button', { name: /Yedek Dosyası Seç/i }),
    ).toBeInTheDocument();
    expect(screen.queryByText(/IndexedDB/i)).not.toBeInTheDocument();
    expect(screen.queryByText(/Firebase Bulut Veritabanı/i)).not.toBeInTheDocument();
    expect(screen.queryByText(/Telefona Uygulama Olarak Kur/i)).not.toBeInTheDocument();
    expect(screen.queryByText(/Ücretsiz HTTPS Yayınlama/i)).not.toBeInTheDocument();
    // Hesap bağlı değilken "Cihaz Önbelleğini Temizle" butonu görünmemeli
    expect(
      screen.queryByRole('button', { name: 'Cihaz Önbelleğini Temizle' }),
    ).not.toBeInTheDocument();

    // Tüm Verileri Sil çift onay akışı
    fireEvent.click(screen.getByRole('button', { name: 'Tüm Verileri Sil' }));
    fireEvent.click(
      screen.getByRole('button', { name: 'Evet, Tüm Verileri Kalıcı Sil' }),
    );

    await waitFor(async () => {
      expect(await db.fields.count()).toBe(0);
    });
    expect(screen.getByTestId('backup-success-alert')).toHaveTextContent(
      /Tüm yerel veriler cihazdan temizlendi/i,
    );
  });

  it('Firebase hesabına giriş yapıldığında Cihaz Önbelleğini Temizle, Hesap Verilerimi Sil ve Hesabı Sil butonlarını çift onayla çalıştırır', async () => {
    const onClearLocalCache = vi.fn().mockResolvedValue(undefined);
    const onDeleteAccountData = vi.fn().mockResolvedValue(undefined);
    const onDeleteAccount = vi.fn().mockResolvedValue(undefined);

    render(
      <BackupManager
        counts={{ fields: 2, seasons: 2, activities: 5, soilAnalyses: 1, financialRecords: 3 }}
        firebaseConfigured={true}
        userEmail="ciftci@tarlametri.com"
        syncState="synced"
        onClearLocalCache={onClearLocalCache}
        onDeleteAccountData={onDeleteAccountData}
        onDeleteAccount={onDeleteAccount}
      />,
    );

    expect(screen.getByTestId('firebase-cloud-section')).toHaveTextContent(
      'ciftci@tarlametri.com',
    );
    // Hesap bağlıyken yalnızca yerel silen "Tüm Verileri Sil" butonu gizlenmeli
    expect(
      screen.queryByRole('button', { name: 'Tüm Verileri Sil' }),
    ).not.toBeInTheDocument();

    // Cihaz Önbelleğini Temizle çift onay (bulut verilerine dokunmamalı)
    fireEvent.click(screen.getByRole('button', { name: 'Cihaz Önbelleğini Temizle' }));
    fireEvent.click(
      screen.getByRole('button', { name: 'Onayla: Yalnızca Cihazı Temizle' }),
    );
    await waitFor(() => {
      expect(onClearLocalCache).toHaveBeenCalledTimes(1);
    });
    expect(onDeleteAccountData).not.toHaveBeenCalled();
    expect(onDeleteAccount).not.toHaveBeenCalled();
    expect(
      await screen.findByTestId('backup-success-alert'),
    ).toHaveTextContent(/bulut hesabınızdaki veriler güvende/i);

    // Hesap Verilerimi Sil çift onay
    fireEvent.click(screen.getByRole('button', { name: 'Hesap Verilerimi Sil' }));
    fireEvent.click(
      screen.getByRole('button', { name: 'Onayla: Hesap Verilerimi Sil' }),
    );
    await waitFor(() => {
      expect(onDeleteAccountData).toHaveBeenCalledTimes(1);
    });

    // Hesabı Sil çift onay
    fireEvent.click(screen.getByRole('button', { name: 'Hesabı Sil' }));
    fireEvent.click(
      screen.getByRole('button', { name: 'Onayla: Hesabımı Kalıcı Sil' }),
    );
    await waitFor(() => {
      expect(onDeleteAccount).toHaveBeenCalledTimes(1);
    });
  });
});
