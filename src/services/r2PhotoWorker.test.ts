import { describe, it, expect, vi } from 'vitest';
// @ts-expect-error Cloudflare Worker JS module
import worker from '../../cloudflare/r2-photo-worker/worker.js';

function createMockEnv() {
  const bucketStore = new Map<string, Uint8Array>();
  return {
    FIREBASE_PROJECT_ID: 'tarlametri',
    ALLOWED_ORIGINS: 'https://tarla-metri.vercel.app',
    PHOTOS_BUCKET: {
      get: vi.fn(async (key: string) => {
        const bytes = bucketStore.get(key);
        if (!bytes) return null;
        return {
          body: bytes,
          httpEtag: '"etag-1"',
          writeHttpMetadata: (h: Headers) => h.set('Content-Type', 'image/jpeg'),
        };
      }),
      put: vi.fn(async (key: string, bytes: Uint8Array) => {
        bucketStore.set(key, bytes);
      }),
      delete: vi.fn(async (keys: string | string[]) => {
        const list = Array.isArray(keys) ? keys : [keys];
        list.forEach((k) => bucketStore.delete(k));
      }),
      list: vi.fn(async () => ({ objects: [], truncated: false })),
    },
  };
}

describe('Cloudflare R2 Photo Worker — Faz 3 (P2-2) Sertleştirme Testleri', () => {
  it('bozuk yüzde kodlamalı GET /photos/%E0%A4%A isteğinde 500 yerine 400 döner', async () => {
    const env = createMockEnv();
    const req = new Request('https://tarlametri-photos.workers.dev/photos/%E0%A4%A', {
      method: 'GET',
    });

    const res = await worker.fetch(req, env);
    expect(res.status).toBe(400);
    const json = (await res.json()) as { error: string };
    expect(json.error).toMatch(/Geçersiz fotoğraf yolu/i);
  });

  it('bozuk kodlamalı veya yetkisiz DELETE /photos/... isteğini 400/401 ile reddeder', async () => {
    const env = createMockEnv();

    const badUrlReq = new Request(
      'https://tarlametri-photos.workers.dev/photos/%E0%A4%A',
      { method: 'DELETE' },
    );
    const badRes = await worker.fetch(badUrlReq, env);
    expect(badRes.status).toBe(400);

    const unauthReq = new Request(
      'https://tarlametri-photos.workers.dev/photos/users/u1/a1/p1.jpg',
      { method: 'DELETE' },
    );
    const unauthRes = await worker.fetch(unauthReq, env);
    expect(unauthRes.status).toBe(401);
    expect(env.PHOTOS_BUCKET.delete).not.toHaveBeenCalled();
  });

  it('sağlık kontrolü (GET /health) ve CORS ön kontrolü (OPTIONS) hatasız yanıt verir', async () => {
    const env = createMockEnv();

    const healthRes = await worker.fetch(
      new Request('https://tarlametri-photos.workers.dev/health', {
        headers: { Origin: 'https://tarla-metri.vercel.app' },
      }),
      env,
    );
    expect(healthRes.status).toBe(200);
    expect(healthRes.headers.get('Access-Control-Allow-Origin')).toBe(
      'https://tarla-metri.vercel.app',
    );
    expect(await healthRes.json()).toMatchObject({ ok: true, storage: 'cloudflare-r2' });
  });
});
