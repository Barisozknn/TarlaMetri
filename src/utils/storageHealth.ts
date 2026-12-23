export interface StorageHealthInfo {
  supported: boolean;
  usageBytes: number;
  quotaBytes: number;
  usagePercent: number;
  persisted: boolean | null;
  isLowSpace: boolean;
}

/**
 * Bayt değerini Türkçe okunabilir biçime (KB / MB / GB) dönüştürür.
 */
export function formatBytesTR(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes <= 0) return '0 KB';
  const kb = bytes / 1024;
  if (kb < 1024) {
    return `${Math.max(1, Math.round(kb)).toLocaleString('tr-TR')} KB`;
  }
  const mb = kb / 1024;
  if (mb < 1024) {
    return `${(Math.round(mb * 10) / 10).toLocaleString('tr-TR')} MB`;
  }
  const gb = mb / 1024;
  return `${(Math.round(gb * 100) / 100).toLocaleString('tr-TR')} GB`;
}

/**
 * Tarayıcıdan/PWA ortamından cihaz yerel depolamasının düşük alan baskısında
 * otomatik silinmemesi için kalıcı depolama (Persistent Storage) izni ister.
 */
export async function requestPersistentStorage(): Promise<boolean> {
  if (typeof navigator === 'undefined' || !navigator.storage) {
    return false;
  }
  try {
    if (typeof navigator.storage.persisted === 'function') {
      const already = await navigator.storage.persisted();
      if (already) return true;
    }
    if (typeof navigator.storage.persist === 'function') {
      return await navigator.storage.persist();
    }
  } catch {
    // Bazı tarayıcılarda izin reddedilebilir veya API kısıtlı olabilir
  }
  return false;
}

/**
 * Cihazdaki yerel depolama kullanımını ve kotasını sorgular.
 */
export async function getStorageHealthEstimate(): Promise<StorageHealthInfo> {
  if (
    typeof navigator === 'undefined' ||
    !navigator.storage ||
    typeof navigator.storage.estimate !== 'function'
  ) {
    return {
      supported: false,
      usageBytes: 0,
      quotaBytes: 0,
      usagePercent: 0,
      persisted: null,
      isLowSpace: false,
    };
  }

  try {
    const [est, persisted] = await Promise.all([
      navigator.storage.estimate(),
      typeof navigator.storage.persisted === 'function'
        ? navigator.storage.persisted().catch(() => null)
        : Promise.resolve(null),
    ]);

    const usageBytes = Math.max(0, Number(est.usage ?? 0));
    const quotaBytes = Math.max(0, Number(est.quota ?? 0));
    const usagePercent =
      quotaBytes > 0
        ? Math.min(100, Math.round((usageBytes / quotaBytes) * 1000) / 10)
        : 0;
    const remainingBytes = Math.max(0, quotaBytes - usageBytes);
    const isLowSpace =
      quotaBytes > 0 && (usagePercent >= 80 || remainingBytes < 50 * 1024 * 1024);

    return {
      supported: quotaBytes > 0,
      usageBytes,
      quotaBytes,
      usagePercent,
      persisted,
      isLowSpace,
    };
  } catch {
    return {
      supported: false,
      usageBytes: 0,
      quotaBytes: 0,
      usagePercent: 0,
      persisted: null,
      isLowSpace: false,
    };
  }
}

/**
 * Verilen hatanın tarayıcı depolama kotası aşımı (QuotaExceededError) olup olmadığını kontrol eder.
 */
export function isQuotaExceededError(err: unknown): boolean {
  if (!err || typeof err !== 'object') return false;
  const candidate = err as {
    name?: string;
    message?: string;
    inner?: { name?: string; message?: string };
  };
  const names = [candidate.name, candidate.inner?.name].filter(Boolean);
  if (names.some((n) => n === 'QuotaExceededError' || n === 'NS_ERROR_DOM_QUOTA_REACHED')) {
    return true;
  }
  const msgs = [candidate.message, candidate.inner?.message].filter(Boolean);
  return msgs.some((m) => /quota|disk full|storage.*full/i.test(m ?? ''));
}

/**
 * Depolama hatalarını kullanıcıya anlaşılır Türkçe mesaja çevirir.
 */
export function formatStorageErrorTR(err: unknown, fallbackMessage: string): string {
  if (isQuotaExceededError(err)) {
    return 'Cihaz depolama alanı dolduğu için kayıt tamamlanamadı. Lütfen telefonunuzda boş yer açın veya eski fotoğraflı kayıtları yedekleyip temizleyin.';
  }
  if (err instanceof Error && err.message.trim()) {
    return err.message;
  }
  return fallbackMessage;
}
