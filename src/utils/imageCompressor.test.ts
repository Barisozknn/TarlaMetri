import { describe, it, expect } from 'vitest';
import {
  MAX_SINGLE_PHOTO_DATA_URL_BYTES,
  calculateScaledDimensions,
  compressImageFile,
  estimateDataUrlBytes,
  estimatePhotosTotalBytes,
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

  it('görsel olmayan, SVG veya boş MIME li güvensiz dosyaları anlaşılır Türkçe hata ile reddeder', async () => {
    const textFile = new File(['hello'], 'notlar.txt', { type: 'text/plain' });
    await expect(compressImageFile(textFile)).rejects.toThrow(
      /geçerli bir fotoğraf dosyası/i,
    );

    const svgFile = new File(['<svg><script>alert(1)</script></svg>'], 'zararli.svg', {
      type: 'image/svg+xml',
    });
    await expect(compressImageFile(svgFile)).rejects.toThrow(
      /geçerli bir fotoğraf dosyası/i,
    );

    const unknownFile = new File(['<html></html>'], 'sayfa.html', { type: '' });
    await expect(compressImageFile(unknownFile)).rejects.toThrow(
      /geçerli bir fotoğraf dosyası/i,
    );
  });

  it('Faz A: sıkıştırılamayan çok büyük görsellerde ham dev veriyi sessizce döndürmek yerine Türkçe hata fırlatır', async () => {
    // jsdom ortamında Image yüklenemediği için decode timeout sonrası güvenli fallback yoluna düşer
    const largeBytes = new Uint8Array(MAX_SINGLE_PHOTO_DATA_URL_BYTES + 50_000);
    const hugeImage = new File([largeBytes], 'kamera-48mp.jpg', { type: 'image/jpeg' });

    await expect(
      compressImageFile(hugeImage, { decodeTimeoutMs: 50 }),
    ).rejects.toThrow(/boyut sınırını aşıyor/i);
  });

  it('Faz A: güvenli boyuttaki görsel sıkıştırma zaman aşımına uğrasa bile veri kaybı olmadan kabul edilir', async () => {
    const smallBytes = new Uint8Array(1024);
    const smallImage = new File([smallBytes], 'kucuk-gozlem.jpg', {
      type: 'image/jpeg',
    });

    const result = await compressImageFile(smallImage, { decodeTimeoutMs: 50 });
    expect(result.startsWith('data:image/jpeg;base64,')).toBe(true);
  });

  it('Faz A: toplam fotoğraf Base64 bayt boyutunu doğru hesaplar', () => {
    const p1 = { dataUrl: 'data:image/jpeg;base64,' + 'A'.repeat(1000) };
    const p2 = { dataUrl: 'data:image/jpeg;base64,' + 'B'.repeat(2000) };
    expect(estimateDataUrlBytes(p1.dataUrl)).toBe(p1.dataUrl.length);
    expect(estimatePhotosTotalBytes([p1, p2])).toBe(
      p1.dataUrl.length + p2.dataUrl.length,
    );
  });
});
