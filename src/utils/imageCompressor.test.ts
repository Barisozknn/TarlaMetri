import { describe, it, expect } from 'vitest';
import {
  calculateScaledDimensions,
  compressImageFile,
} from './imageCompressor';

describe('imageCompressor — Tarla Fotoğrafı Sıkıştırma Yardımcıları', () => {
  it('en-boy oranını koruyarak büyük görselleri maksimum boyuta ölçekler', () => {
    expect(calculateScaledDimensions(4000, 2000, 1024)).toEqual({
      width: 1024,
      height: 512,
    });
    expect(calculateScaledDimensions(1500, 3000, 1024)).toEqual({
      width: 512,
      height: 1024,
    });
    expect(calculateScaledDimensions(800, 600, 1024)).toEqual({
      width: 800,
      height: 600,
    });
  });

  it('görsel olmayan dosyaları anlaşılır Türkçe hata ile reddeder', async () => {
    const textFile = new File(['hello'], 'notlar.txt', { type: 'text/plain' });
    await expect(compressImageFile(textFile)).rejects.toThrow(
      /geçerli bir fotoğraf dosyası/i,
    );
  });
});
