import { describe, expect, it } from 'vitest';
import {
  compareSemver,
  DEFAULT_ANDROID_APK_URL,
  DEFAULT_OTA_MANIFEST_URL,
  getAndroidApkDownloadUrl,
  getBundledWebVersion,
  parseOtaManifest,
} from './nativeOtaUpdater';

describe('nativeOtaUpdater', () => {
  it('semver sürümlerini doğru karşılaştırır', () => {
    expect(compareSemver('1.0.0', '1.0.0')).toBe(0);
    expect(compareSemver('1.0.0', '1.0.1')).toBe(-1);
    expect(compareSemver('1.2.0', '1.1.9')).toBe(1);
    expect(compareSemver('v2.0.0', '1.9.9')).toBe(1);
    expect(compareSemver('1.0.0-abc1234', '1.0.0')).toBe(0);
  });

  it('geçerli HTTPS OTA manifestini doğrular', () => {
    const validHash = 'a'.repeat(64);
    const parsed = parseOtaManifest({
      version: '0.1.0-abc1234',
      url: 'https://tarla-metri.vercel.app/ota/bundle.zip',
      sha256: validHash.toUpperCase(),
      minNativeVersion: '1.0.0',
      apkDownloadUrl: DEFAULT_ANDROID_APK_URL,
    });

    expect(parsed).not.toBeNull();
    expect(parsed?.version).toBe('0.1.0-abc1234');
    expect(parsed?.sha256).toBe(validHash);
    expect(parsed?.minNativeVersion).toBe('1.0.0');
  });

  it('güvensiz HTTP veya yabancı alan adına işaret eden OTA manifestini reddeder', () => {
    const validHash = 'b'.repeat(64);
    expect(
      parseOtaManifest({
        version: '0.2.0',
        url: 'http://tarla-metri.vercel.app/ota/bundle.zip',
        sha256: validHash,
      }),
    ).toBeNull();

    expect(
      parseOtaManifest({
        version: '0.2.0',
        url: 'https://evil.example.com/ota/bundle.zip',
        sha256: validHash,
      }),
    ).toBeNull();

    expect(
      parseOtaManifest({
        version: '0.2.0',
        url: 'https://tarla-metri.vercel.app/ota/bundle.zip',
        sha256: 'gecersiz-hash',
      }),
    ).toBeNull();
  });

  it('varsayılan APK indirme ve gömülü sürüm yardımcıları geçerli değer döner', () => {
    expect(getAndroidApkDownloadUrl()).toBe(DEFAULT_ANDROID_APK_URL);
    expect(DEFAULT_OTA_MANIFEST_URL).toContain('tarla-metri.vercel.app/ota/manifest.json');
    expect(getBundledWebVersion().length).toBeGreaterThan(0);
  });
});
