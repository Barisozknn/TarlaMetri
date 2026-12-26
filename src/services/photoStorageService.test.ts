import { describe, it, expect, vi } from 'vitest';
import {
  createHttpPhotoUploader,
  isConfiguredWorkerPhotoUrl,
} from './photoStorageService';

describe('photoStorageService — Cloudflare R2 Worker Adaptörü', () => {
  it('Firebase Auth Bearer token ile POST /upload çağrısı yapar ve storageUrl döndürür', async () => {
    const fetchSpy = vi.fn().mockResolvedValue({
      ok: true,
      json: async () => ({
        storageUrl: 'https://tarlametri-photos.obaris2222.workers.dev/photos/users/u1/a1/p1.jpg',
      }),
    } as Response);

    const uploader = createHttpPhotoUploader(
      'https://tarlametri-photos.obaris2222.workers.dev/upload',
      fetchSpy,
      async () => 'mock-firebase-jwt',
    );

    const url = await uploader.uploadPhoto({
      userId: 'u1',
      activityId: 'a1',
      photoId: 'p1',
      dataUrl: 'data:image/jpeg;base64,AAA',
    });

    expect(url).toBe(
      'https://tarlametri-photos.obaris2222.workers.dev/photos/users/u1/a1/p1.jpg',
    );
    expect(fetchSpy).toHaveBeenCalledWith(
      'https://tarlametri-photos.obaris2222.workers.dev/upload',
      expect.objectContaining({
        method: 'POST',
        headers: expect.objectContaining({
          'Content-Type': 'application/json',
          Authorization: 'Bearer mock-firebase-jwt',
        }),
      }),
    );
  });

  it('deleteAllUserPhotos çağrısında Bearer token ile DELETE /user-photos gönderir', async () => {
    const fetchSpy = vi.fn().mockResolvedValue({
      ok: true,
      json: async () => ({ ok: true, deletedCount: 3 }),
    } as Response);

    const uploader = createHttpPhotoUploader(
      'https://tarlametri-photos.obaris2222.workers.dev/upload',
      fetchSpy,
      async () => 'mock-firebase-jwt',
    );

    await uploader.deleteAllUserPhotos?.();

    expect(fetchSpy).toHaveBeenCalledWith(
      'https://tarlametri-photos.obaris2222.workers.dev/user-photos',
      expect.objectContaining({
        method: 'DELETE',
        headers: { Authorization: 'Bearer mock-firebase-jwt' },
      }),
    );
  });

  it('sunucu hata döndüğünde açıklayıcı Türkçe hata fırlatır', async () => {
    const fetchSpy = vi.fn().mockResolvedValue({
      ok: false,
      status: 401,
      json: async () => ({ error: 'Oturum süresi dolmuş.' }),
    } as Response);

    const uploader = createHttpPhotoUploader(
      'https://tarlametri-photos.obaris2222.workers.dev/upload',
      fetchSpy,
      async () => 'expired-jwt',
    );

    await expect(
      uploader.uploadPhoto({
        userId: 'u1',
        activityId: 'a1',
        photoId: 'p1',
        dataUrl: 'data:image/jpeg;base64,AAA',
      }),
    ).rejects.toThrow(/HTTP 401.*Oturum süresi dolmuş/i);
  });

  it('Faz 2 (P1-2): 401 döndüğünde Firebase ID token ı 1 kez forceRefresh=true ile yenileyip tekrar dener', async () => {
    const getTokenSpy = vi.fn(async (forceRefresh?: boolean) =>
      forceRefresh ? 'fresh-jwt' : 'stale-jwt',
    );
    const fetchSpy = vi
      .fn()
      .mockResolvedValueOnce({
        ok: false,
        status: 401,
        json: async () => ({ error: 'expired' }),
      } as Response)
      .mockResolvedValueOnce({
        ok: true,
        status: 200,
        json: async () => ({
          storageUrl: 'https://tarlametri-photos.obaris2222.workers.dev/photos/ok.jpg',
        }),
      } as Response);

    const uploader = createHttpPhotoUploader(
      'https://tarlametri-photos.obaris2222.workers.dev/upload',
      fetchSpy,
      getTokenSpy,
    );

    const url = await uploader.uploadPhoto({
      userId: 'u1',
      activityId: 'a1',
      photoId: 'p1',
      dataUrl: 'data:image/jpeg;base64,AAA',
    });

    expect(url).toBe('https://tarlametri-photos.obaris2222.workers.dev/photos/ok.jpg');
    expect(getTokenSpy).toHaveBeenNthCalledWith(1, false);
    expect(getTokenSpy).toHaveBeenNthCalledWith(2, true);
    expect(fetchSpy).toHaveBeenCalledTimes(2);
  });

  it('Faz 2 (P1-2): yanıt vermeyen R2 isteğini zaman aşımıyla iptal edip Türkçe hata fırlatır', async () => {
    const hangingFetch = vi.fn(
      (_url: RequestInfo | URL, init?: RequestInit) =>
        new Promise<Response>((_resolve, reject) => {
          init?.signal?.addEventListener('abort', () => {
            const abortErr = new Error('Aborted');
            abortErr.name = 'AbortError';
            reject(abortErr);
          });
        }),
    ) as unknown as typeof fetch;

    const uploader = createHttpPhotoUploader(
      'https://tarlametri-photos.obaris2222.workers.dev/upload',
      hangingFetch,
      async () => 'jwt-ok',
      30, // 30 ms test zaman aşımı
    );

    await expect(
      uploader.uploadPhoto({
        userId: 'u1',
        activityId: 'a1',
        photoId: 'p1',
        dataUrl: 'data:image/jpeg;base64,AAA',
      }),
    ).rejects.toThrow(/zaman aşımına uğradı/i);
  });

  it('Faz 3 (P2-3): deletePhoto yalnızca yapılandırılmış Worker kökenindeki /photos/ adresine DELETE gönderir', async () => {
    const fetchSpy = vi.fn().mockResolvedValue({
      ok: true,
      status: 200,
      json: async () => ({ ok: true }),
    } as Response);

    const uploader = createHttpPhotoUploader(
      'https://tarlametri-photos.obaris2222.workers.dev/upload',
      fetchSpy,
      async () => 'jwt-del',
    );

    // Farklı (3. taraf) kökene asla Bearer token gönderilmemeli
    await uploader.deletePhoto?.('https://evil.example.com/photos/users/u1/a1/p1.jpg');
    expect(fetchSpy).not.toHaveBeenCalled();

    // Kendi Worker kökenine DELETE gitmeli
    await uploader.deletePhoto?.(
      'https://tarlametri-photos.obaris2222.workers.dev/photos/users/u1/a1/p1.jpg',
    );
    expect(fetchSpy).toHaveBeenCalledTimes(1);
    expect(fetchSpy).toHaveBeenCalledWith(
      'https://tarlametri-photos.obaris2222.workers.dev/photos/users/u1/a1/p1.jpg',
      expect.objectContaining({
        method: 'DELETE',
        headers: { Authorization: 'Bearer jwt-del' },
      }),
    );
  });

  it('Faz 1 (Y-1): fetchPhotoDataUrl yalnızca yapılandırılmış Worker kökenine Bearer token gönderir, 401 de yeniler ve SVG/HTML yanıtlarını reddeder', async () => {
    expect(
      isConfiguredWorkerPhotoUrl(
        'https://tarlametri-photos.obaris2222.workers.dev/photos/users/u1/a1/p1.jpg',
        'https://tarlametri-photos.obaris2222.workers.dev/upload',
      ),
    ).toBe(true);
    expect(
      isConfiguredWorkerPhotoUrl(
        'https://evil.example.com/photos/users/u1/a1/p1.jpg',
        'https://tarlametri-photos.obaris2222.workers.dev/upload',
      ),
    ).toBe(false);

    const sampleBytes = new Uint8Array([0xff, 0xd8, 0xff, 0xe0]).buffer;
    const getTokenSpy = vi.fn(async (forceRefresh?: boolean) =>
      forceRefresh ? 'fresh-read-jwt' : 'stale-read-jwt',
    );
    const fetchSpy = vi
      .fn()
      .mockResolvedValueOnce({
        ok: false,
        status: 401,
        headers: new Headers(),
      } as Response)
      .mockResolvedValueOnce({
        ok: true,
        status: 200,
        headers: new Headers({ 'Content-Type': 'image/jpeg' }),
        arrayBuffer: async () => sampleBytes,
      } as Response)
      .mockResolvedValueOnce({
        ok: true,
        status: 200,
        headers: new Headers({ 'Content-Type': 'image/svg+xml' }),
        arrayBuffer: async () => sampleBytes,
      } as Response);

    const uploader = createHttpPhotoUploader(
      'https://tarlametri-photos.obaris2222.workers.dev/upload',
      fetchSpy,
      getTokenSpy,
    );

    // Yabancı köken reddedilmeli (Bearer token sızmamalı)
    const foreignResult = await uploader.fetchPhotoDataUrl?.(
      'https://evil.example.com/photos/users/u1/a1/p1.jpg',
    );
    expect(foreignResult).toBeNull();
    expect(fetchSpy).not.toHaveBeenCalled();

    // Kendi kökeninde 401 -> token yenileme -> geçerli dataUrl
    const dataUrl = await uploader.fetchPhotoDataUrl?.(
      'https://tarlametri-photos.obaris2222.workers.dev/photos/users/u1/a1/p1.jpg',
    );
    expect(dataUrl).toMatch(/^data:image\/jpeg;base64,/);
    expect(getTokenSpy).toHaveBeenNthCalledWith(1, false);
    expect(getTokenSpy).toHaveBeenNthCalledWith(2, true);
    expect(fetchSpy).toHaveBeenNthCalledWith(
      2,
      'https://tarlametri-photos.obaris2222.workers.dev/photos/users/u1/a1/p1.jpg',
      expect.objectContaining({
        method: 'GET',
        headers: { Authorization: 'Bearer fresh-read-jwt' },
        cache: 'no-store',
      }),
    );

    // SVG Content-Type döndüren yanıt güvenlik gereği reddedilmeli
    const svgResult = await uploader.fetchPhotoDataUrl?.(
      'https://tarlametri-photos.obaris2222.workers.dev/photos/users/u1/a1/p2.jpg',
    );
    expect(svgResult).toBeNull();
  });
});
