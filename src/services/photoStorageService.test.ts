import { describe, it, expect, vi } from 'vitest';
import { createHttpPhotoUploader } from './photoStorageService';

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
});
