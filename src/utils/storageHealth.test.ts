import { describe, it, expect, vi, afterEach } from 'vitest';
import {
  formatBytesTR,
  formatStorageErrorTR,
  getStorageHealthEstimate,
  isQuotaExceededError,
  requestPersistentStorage,
} from './storageHealth';

describe('storageHealth — Faz B Kalıcı Depolama & Kota Sağlık Yardımcıları', () => {
  const originalStorage = navigator.storage;

  afterEach(() => {
    Object.defineProperty(navigator, 'storage', {
      configurable: true,
      value: originalStorage,
    });
  });

  it('bayt değerlerini okunabilir Türkçe KB/MB/GB biçimine çevirir', () => {
    expect(formatBytesTR(0)).toBe('0 KB');
    expect(formatBytesTR(512 * 1024)).toBe('512 KB');
    expect(formatBytesTR(15.5 * 1024 * 1024)).toMatch(/15,5 MB/);
    expect(formatBytesTR(2.5 * 1024 * 1024 * 1024)).toMatch(/2,5 GB/);
  });

  it('QuotaExceededError ve iç içe Dexie kota hatalarını tanıyıp Türkçe uyarıya çevirir', () => {
    const domErr = new DOMException('The quota has been exceeded.', 'QuotaExceededError');
    expect(isQuotaExceededError(domErr)).toBe(true);
    expect(formatStorageErrorTR(domErr, 'Varsayılan')).toMatch(
      /Cihaz depolama alanı dolduğu için/i,
    );

    const wrappedDexieErr = {
      name: 'DatabaseClosedError',
      inner: { name: 'QuotaExceededError', message: 'disk full' },
    };
    expect(isQuotaExceededError(wrappedDexieErr)).toBe(true);
    expect(isQuotaExceededError(new Error('Normal ağ hatası'))).toBe(false);
  });

  it('navigator.storage üzerinden kalıcı depolama ister ve doluluk oranını hesaplar', async () => {
    const persistMock = vi.fn().mockResolvedValue(true);
    const persistedMock = vi.fn().mockResolvedValue(false);
    const estimateMock = vi.fn().mockResolvedValue({
      usage: 850 * 1024 * 1024,
      quota: 1000 * 1024 * 1024,
    });

    Object.defineProperty(navigator, 'storage', {
      configurable: true,
      value: {
        persist: persistMock,
        persisted: persistedMock,
        estimate: estimateMock,
      },
    });

    const persistedResult = await requestPersistentStorage();
    expect(persistedResult).toBe(true);
    expect(persistMock).toHaveBeenCalledTimes(1);

    const info = await getStorageHealthEstimate();
    expect(info.supported).toBe(true);
    expect(info.usagePercent).toBe(85);
    expect(info.isLowSpace).toBe(true);
  });
});
