import { describe, it, expect, vi, beforeAll, afterAll } from 'vitest';
// @ts-expect-error Cloudflare Worker JS module
import worker, { detectImageMagicMime, parseStrictPhotoKey } from '../../cloudflare/r2-photo-worker/worker.js';

function toBase64Url(bytes: Uint8Array): string {
  let bin = '';
  for (let i = 0; i < bytes.length; i += 1) {
    bin += String.fromCharCode(bytes[i]);
  }
  return btoa(bin).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/g, '');
}

function toBase64(bytes: Uint8Array): string {
  let bin = '';
  for (let i = 0; i < bytes.length; i += 1) {
    bin += String.fromCharCode(bytes[i]);
  }
  return btoa(bin);
}

const VALID_JPEG_BYTES = new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 0x00, 0x10, 0x4a, 0x46]);
const VALID_PNG_BYTES = new Uint8Array([
  0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0x00, 0x00,
]);
const VALID_WEBP_BYTES = new Uint8Array([
  0x52, 0x49, 0x46, 0x46, 0x24, 0x00, 0x00, 0x00, 0x57, 0x45, 0x42, 0x50,
]);
const FAKE_HTML_BYTES = new TextEncoder().encode('<html><script>alert(1)</script></html>');

function createMockEnv(overrides?: {
  maxPhotosPerUser?: string;
  maxBytesPerUser?: string;
}) {
  const bucketStore = new Map<string, Uint8Array>();
  return {
    bucketStore,
    FIREBASE_PROJECT_ID: 'tarlametri',
    ALLOWED_ORIGINS: 'https://tarla-metri.vercel.app',
    ...(overrides?.maxPhotosPerUser
      ? { MAX_PHOTOS_PER_USER: overrides.maxPhotosPerUser }
      : {}),
    ...(overrides?.maxBytesPerUser
      ? { MAX_BYTES_PER_USER: overrides.maxBytesPerUser }
      : {}),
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
      list: vi.fn(async (opts?: { prefix?: string }) => {
        const prefix = opts?.prefix ?? '';
        const objects = Array.from(bucketStore.entries())
          .filter(([key]) => key.startsWith(prefix))
          .map(([key, bytes]) => ({ key, size: bytes.byteLength }));
        return { objects, truncated: false };
      }),
    },
  };
}

let signingPrivateKey: CryptoKey;
let publicJwkWithKid: JsonWebKey & { kid: string; alg: string; use: string };
const originalFetch = globalThis.fetch;

async function signTestFirebaseJwt(uid: string): Promise<string> {
  const nowSec = Math.floor(Date.now() / 1000);
  const header = { alg: 'RS256', typ: 'JWT', kid: 'test-kid-1' };
  const payload = {
    aud: 'tarlametri',
    iss: 'https://securetoken.google.com/tarlametri',
    sub: uid,
    user_id: uid,
    iat: nowSec - 10,
    exp: nowSec + 3600,
  };
  const enc = new TextEncoder();
  const headerSeg = toBase64Url(enc.encode(JSON.stringify(header)));
  const payloadSeg = toBase64Url(enc.encode(JSON.stringify(payload)));
  const signingInput = `${headerSeg}.${payloadSeg}`;
  const sigBuf = await crypto.subtle.sign(
    'RSASSA-PKCS1-v1_5',
    signingPrivateKey,
    enc.encode(signingInput),
  );
  return `${signingInput}.${toBase64Url(new Uint8Array(sigBuf))}`;
}

describe('Cloudflare R2 Photo Worker — Güvenlik Sertleştirme Testleri', () => {
  beforeAll(async () => {
    const keyPair = await crypto.subtle.generateKey(
      {
        name: 'RSASSA-PKCS1-v1_5',
        modulusLength: 2048,
        publicExponent: new Uint8Array([1, 0, 1]),
        hash: 'SHA-256',
      },
      true,
      ['sign', 'verify'],
    );
    signingPrivateKey = keyPair.privateKey;
    const exportedPublic = await crypto.subtle.exportKey('jwk', keyPair.publicKey);
    publicJwkWithKid = {
      ...exportedPublic,
      kid: 'test-kid-1',
      alg: 'RS256',
      use: 'sig',
    };

    globalThis.fetch = vi.fn(async (input: RequestInfo | URL) => {
      const url = typeof input === 'string' ? input : input.toString();
      if (url.includes('googleapis.com/service_accounts/v1/jwk/')) {
        return new Response(JSON.stringify({ keys: [publicJwkWithKid] }), {
          status: 200,
          headers: { 'Content-Type': 'application/json' },
        });
      }
      throw new Error(`Unexpected fetch in worker test: ${url}`);
    }) as typeof fetch;
  });

  afterAll(() => {
    globalThis.fetch = originalFetch;
  });

  it('yardımcı doğrulayıcılar sıkı yol deseni ve JPEG/PNG/WebP magic-byte imzalarını doğrular', () => {
    expect(parseStrictPhotoKey('users/u1/act-1/p_1.jpg')).toEqual({
      key: 'users/u1/act-1/p_1.jpg',
      uid: 'u1',
      activityId: 'act-1',
      photoId: 'p_1',
      ext: 'jpg',
    });
    expect(parseStrictPhotoKey('users/u1%2Fact1/p1.jpg')).toBeNull();
    expect(parseStrictPhotoKey('users/u1/act1/p1.svg')).toBeNull();
    expect(parseStrictPhotoKey('users/../u2/a1/p1.jpg')).toBeNull();

    expect(detectImageMagicMime(VALID_JPEG_BYTES)).toBe('image/jpeg');
    expect(detectImageMagicMime(VALID_PNG_BYTES)).toBe('image/png');
    expect(detectImageMagicMime(VALID_WEBP_BYTES)).toBe('image/webp');
    expect(detectImageMagicMime(FAKE_HTML_BYTES)).toBeNull();
  });

  it('bozuk yüzde kodlamalı veya şema dışı GET/DELETE yollarında 400 döner', async () => {
    const env = createMockEnv();
    for (const badPath of [
      '/photos/%E0%A4%A',
      '/photos/users/u1/a1/p1.svg',
      '/photos/users/u1%2Fa1/p1.jpg',
    ]) {
      const res = await worker.fetch(
        new Request(`https://tarlametri-photos.workers.dev${badPath}`, {
          method: 'GET',
        }),
        env,
      );
      expect(res.status).toBe(400);
    }

    const badDeleteRes = await worker.fetch(
      new Request('https://tarlametri-photos.workers.dev/photos/%E0%A4%A', {
        method: 'DELETE',
      }),
      env,
    );
    expect(badDeleteRes.status).toBe(400);
  });

  it('Faz 1 (Y-1): GET /photos/... kimlik doğrulamasız istekleri 401, başka kullanıcıyı 403 ile reddeder; yalnızca sahibi private başlıkla okur', async () => {
    const env = createMockEnv();
    env.bucketStore.set('users/u1/a1/p1.jpg', VALID_JPEG_BYTES);

    // 1) Token yok -> 401
    const unauthRes = await worker.fetch(
      new Request('https://tarlametri-photos.workers.dev/photos/users/u1/a1/p1.jpg', {
        method: 'GET',
        headers: { Origin: 'https://tarla-metri.vercel.app' },
      }),
      env,
    );
    expect(unauthRes.status).toBe(401);
    expect(env.PHOTOS_BUCKET.get).not.toHaveBeenCalled();

    // 2) Başka kullanıcının token'ı -> 403
    const otherToken = await signTestFirebaseJwt('u2');
    const forbiddenRes = await worker.fetch(
      new Request('https://tarlametri-photos.workers.dev/photos/users/u1/a1/p1.jpg', {
        method: 'GET',
        headers: {
          Origin: 'https://tarla-metri.vercel.app',
          Authorization: `Bearer ${otherToken}`,
        },
      }),
      env,
    );
    expect(forbiddenRes.status).toBe(403);
    expect(env.PHOTOS_BUCKET.get).not.toHaveBeenCalled();

    // 3) Hesap sahibinin token'ı -> 200 + private, no-store
    const ownerToken = await signTestFirebaseJwt('u1');
    const okRes = await worker.fetch(
      new Request('https://tarlametri-photos.workers.dev/photos/users/u1/a1/p1.jpg', {
        method: 'GET',
        headers: {
          Origin: 'https://tarla-metri.vercel.app',
          Authorization: `Bearer ${ownerToken}`,
        },
      }),
      env,
    );
    expect(okRes.status).toBe(200);
    expect(okRes.headers.get('Cache-Control')).toBe('private, no-store');
    expect(okRes.headers.get('X-Content-Type-Options')).toBe('nosniff');
    expect(okRes.headers.get('Vary')).toContain('Authorization');
  });

  it('izin verilmeyen Origin başlığıyla gelen istekleri 403 ile reddeder', async () => {
    const env = createMockEnv();
    const token = await signTestFirebaseJwt('u1');
    const res = await worker.fetch(
      new Request('https://tarlametri-photos.workers.dev/photos/users/u1/a1/p1.jpg', {
        method: 'GET',
        headers: {
          Origin: 'https://evil.example.com',
          Authorization: `Bearer ${token}`,
        },
      }),
      env,
    );
    expect(res.status).toBe(403);
  });

  it('Faz 1 (O-2): POST /upload sahte magic-byte içeren veya MIME uyuşmayan yüklemeleri 400 ile reddeder', async () => {
    const env = createMockEnv();
    const token = await signTestFirebaseJwt('u1');

    // HTML içeriği image/jpeg etiketiyle gizlenmiş
    const spoofedRes = await worker.fetch(
      new Request('https://tarlametri-photos.workers.dev/upload', {
        method: 'POST',
        headers: {
          Origin: 'https://tarla-metri.vercel.app',
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({
          userId: 'u1',
          activityId: 'a1',
          photoId: 'p1',
          dataUrl: `data:image/jpeg;base64,${toBase64(FAKE_HTML_BYTES)}`,
        }),
      }),
      env,
    );
    expect(spoofedRes.status).toBe(400);
    expect(env.PHOTOS_BUCKET.put).not.toHaveBeenCalled();

    // PNG baytları image/jpeg olarak gönderilmiş
    const mismatchRes = await worker.fetch(
      new Request('https://tarlametri-photos.workers.dev/upload', {
        method: 'POST',
        headers: {
          Origin: 'https://tarla-metri.vercel.app',
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({
          userId: 'u1',
          activityId: 'a1',
          photoId: 'p1',
          dataUrl: `data:image/jpeg;base64,${toBase64(VALID_PNG_BYTES)}`,
        }),
      }),
      env,
    );
    expect(mismatchRes.status).toBe(400);
    expect(env.PHOTOS_BUCKET.put).not.toHaveBeenCalled();
  });

  it('Faz 1 (Y-2): POST /upload geçerli JPEG yükler ve kullanıcı fotoğraf kotasını aşan istekleri 413 ile durdurur', async () => {
    const env = createMockEnv({ maxPhotosPerUser: '2' });
    const token = await signTestFirebaseJwt('u1');
    const validJpegDataUrl = `data:image/jpeg;base64,${toBase64(VALID_JPEG_BYTES)}`;

    const upload = (photoId: string) =>
      worker.fetch(
        new Request('https://tarlametri-photos.workers.dev/upload', {
          method: 'POST',
          headers: {
            Origin: 'https://tarla-metri.vercel.app',
            'Content-Type': 'application/json',
            Authorization: `Bearer ${token}`,
          },
          body: JSON.stringify({
            userId: 'u1',
            activityId: 'a1',
            photoId,
            dataUrl: validJpegDataUrl,
          }),
        }),
        env,
      );

    const res1 = await upload('p1');
    expect(res1.status).toBe(200);
    const res2 = await upload('p2');
    expect(res2.status).toBe(200);

    // 3. yeni fotoğraf kotayı (2) aşar -> 413
    const res3 = await upload('p3');
    expect(res3.status).toBe(413);
    const errJson = (await res3.json()) as { error: string };
    expect(errJson.error).toMatch(/kotasına ulaşıldı/i);

    // Mevcut p1 üzerine yazma kota artışına yol açmadığı için izin verilmeli
    const overwriteRes = await upload('p1');
    expect(overwriteRes.status).toBe(200);
  });

  it('yetkisiz DELETE /photos/... isteğini 401 ile reddeder ve sağlık kontrolü (GET /health) hatasız yanıt verir', async () => {
    const env = createMockEnv();

    const unauthReq = new Request(
      'https://tarlametri-photos.workers.dev/photos/users/u1/a1/p1.jpg',
      { method: 'DELETE' },
    );
    const unauthRes = await worker.fetch(unauthReq, env);
    expect(unauthRes.status).toBe(401);
    expect(env.PHOTOS_BUCKET.delete).not.toHaveBeenCalled();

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
