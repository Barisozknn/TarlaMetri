import { describe, expect, it } from 'vitest';
import { isAndroidWebBrowser } from './nativePlatform';

describe('isAndroidWebBrowser', () => {
  it('Android mobil tarayıcılarda true döner', () => {
    expect(
      isAndroidWebBrowser(
        'Mozilla/5.0 (Linux; Android 15; SM-S928B) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/134.0.0.0 Mobile Safari/537.36',
      ),
    ).toBe(true);
  });

  it('iPhone, iPad, Windows ve macOS tarayıcılarında false döner', () => {
    expect(
      isAndroidWebBrowser(
        'Mozilla/5.0 (iPhone; CPU iPhone OS 18_3 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.3 Mobile/15E148 Safari/604.1',
      ),
    ).toBe(false);
    expect(
      isAndroidWebBrowser(
        'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/134.0.0.0 Safari/537.36',
      ),
    ).toBe(false);
    expect(
      isAndroidWebBrowser(
        'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Safari/605.1.15',
      ),
    ).toBe(false);
  });
});
