// TarlaMetri — Cloudflare R2 Fotoğraf Depolama Worker'ı
// Yalnızca geçerli Firebase Auth ID Token'ı (RS256) taşıyan kullanıcıların kendi
// `users/{uid}/...` alanına sıkıştırılmış fotoğraf yüklemesine ve silmesine izin verir.

const GOOGLE_JWKS_URL =
  'https://www.googleapis.com/service_accounts/v1/jwk/securetoken@system.gserviceaccount.com';
const MAX_REQUEST_BYTES = 1_200_000;
const MAX_IMAGE_BINARY_BYTES = 800_000;
const SAFE_SEGMENT_RE = /^[A-Za-z0-9_-]{1,128}$/;
const DATA_URL_RE = /^data:(image\/(?:jpeg|jpg|png|webp));base64,([A-Za-z0-9+/=\s]+)$/;
const VERCEL_PREVIEW_ORIGIN_RE =
  /^https:\/\/tarla-metri(?:-[a-z0-9-]+)?-obaris2222-sketchs-projects\.vercel\.app$/;

function resolveAllowedOrigin(request, env) {
  const origin = request.headers.get('Origin');
  if (!origin) return null;
  const configured = String(env.ALLOWED_ORIGINS || '')
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean);
  if (configured.includes(origin) || VERCEL_PREVIEW_ORIGIN_RE.test(origin)) {
    return origin;
  }
  return null;
}

function buildCorsHeaders(request, env) {
  const allowedOrigin = resolveAllowedOrigin(request, env);
  const headers = new Headers();
  if (allowedOrigin) {
    headers.set('Access-Control-Allow-Origin', allowedOrigin);
    headers.set('Vary', 'Origin');
  }
  headers.set('Access-Control-Allow-Methods', 'GET, POST, DELETE, OPTIONS');
  headers.set('Access-Control-Allow-Headers', 'Authorization, Content-Type');
  headers.set('Access-Control-Max-Age', '86400');
  return headers;
}

function jsonResponse(body, status, request, env) {
  const headers = buildCorsHeaders(request, env);
  headers.set('Content-Type', 'application/json; charset=utf-8');
  return new Response(JSON.stringify(body), { status, headers });
}

function base64UrlToUint8Array(input) {
  const normalized = input.replace(/-/g, '+').replace(/_/g, '/');
  const padLen = (4 - (normalized.length % 4)) % 4;
  const padded = normalized + '='.repeat(padLen);
  const binary = atob(padded);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i += 1) {
    bytes[i] = binary.charCodeAt(i);
  }
  return bytes;
}

function base64ToUint8Array(base64) {
  const clean = base64.replace(/\s+/g, '');
  const binary = atob(clean);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i += 1) {
    bytes[i] = binary.charCodeAt(i);
  }
  return bytes;
}

function decodeJwtPart(segment) {
  const bytes = base64UrlToUint8Array(segment);
  const text = new TextDecoder().decode(bytes);
  return JSON.parse(text);
}

async function fetchGoogleJwks() {
  const cache = caches.default;
  const cacheReq = new Request(GOOGLE_JWKS_URL, { method: 'GET' });
  try {
    const cached = await cache.match(cacheReq);
    if (cached) {
      const data = await cached.json();
      if (data && Array.isArray(data.keys)) return data.keys;
    }
  } catch {
    // Önbellek okuma hatasında doğrudan Google JWKS ucuna git
  }

  const fresh = await fetch(GOOGLE_JWKS_URL, {
    cf: { cacheTtl: 3600, cacheEverything: true },
  });
  if (!fresh.ok) {
    throw new Error(`Google JWKS fetch failed (HTTP ${fresh.status})`);
  }
  const bodyText = await fresh.text();
  const data = JSON.parse(bodyText);
  if (!data || !Array.isArray(data.keys)) {
    throw new Error('Google JWKS yanıtı geçersiz.');
  }

  try {
    await cache.put(
      cacheReq,
      new Response(bodyText, {
        status: 200,
        headers: {
          'Content-Type': 'application/json; charset=utf-8',
          'Cache-Control': 'public, max-age=3600',
        },
      }),
    );
  } catch {
    // Önbellek yazma hatası token doğrulamayı engellememeli
  }

  return data.keys;
}

async function verifyFirebaseIdToken(authHeader, projectId) {
  if (!authHeader || !authHeader.startsWith('Bearer ')) {
    throw new Error('Yetkilendirme başlığı (Bearer token) eksik.');
  }
  const token = authHeader.slice(7).trim();
  const parts = token.split('.');
  if (parts.length !== 3) {
    throw new Error('Geçersiz kimlik belirteci biçimi.');
  }

  const [headerB64, payloadB64, signatureB64] = parts;
  const header = decodeJwtPart(headerB64);
  const payload = decodeJwtPart(payloadB64);

  if (header.alg !== 'RS256' || typeof header.kid !== 'string' || !header.kid) {
    throw new Error('Desteklenmeyen JWT algoritması veya anahtar kimliği.');
  }

  const nowSec = Math.floor(Date.now() / 1000);
  const expectedIssuer = `https://securetoken.google.com/${projectId}`;

  if (payload.aud !== projectId || payload.iss !== expectedIssuer) {
    throw new Error('Kimlik belirteci proje bilgisi eşleşmiyor.');
  }
  if (typeof payload.sub !== 'string' || payload.sub.length === 0 || payload.sub.length > 128) {
    throw new Error('Kimlik belirtecinde geçerli kullanıcı UID bulunamadı.');
  }
  if (typeof payload.exp !== 'number' || payload.exp <= nowSec) {
    throw new Error('Oturum süresi dolmuş.');
  }
  if (typeof payload.iat !== 'number' || payload.iat > nowSec + 300) {
    throw new Error('Geçersiz oturum zaman damgası.');
  }

  const jwks = await fetchGoogleJwks();
  const jwk = jwks.find((k) => k.kid === header.kid);
  if (!jwk) {
    throw new Error('İmza doğrulama anahtarı bulunamadı.');
  }

  const cryptoKey = await crypto.subtle.importKey(
    'jwk',
    jwk,
    { name: 'RSASSA-PKCS1-v1_5', hash: 'SHA-256' },
    false,
    ['verify'],
  );

  const signingInput = new TextEncoder().encode(`${headerB64}.${payloadB64}`);
  const signatureBytes = base64UrlToUint8Array(signatureB64);
  const isValid = await crypto.subtle.verify(
    'RSASSA-PKCS1-v1_5',
    cryptoKey,
    signatureBytes,
    signingInput,
  );

  if (!isValid) {
    throw new Error('Firebase oturum imzası doğrulanamadı.');
  }

  return payload.sub;
}

function mimeToExt(mime) {
  if (mime === 'image/png') return 'png';
  if (mime === 'image/webp') return 'webp';
  return 'jpg';
}

export default {
  async fetch(request, env) {
    const url = new URL(request.url);

    if (request.method === 'OPTIONS') {
      return new Response(null, { status: 204, headers: buildCorsHeaders(request, env) });
    }

    if (request.method === 'GET' && (url.pathname === '/' || url.pathname === '/health')) {
      return jsonResponse(
        { ok: true, service: 'tarlametri-photos', storage: 'cloudflare-r2' },
        200,
        request,
        env,
      );
    }

    // 1) Fotoğraf okuma (GET /photos/users/{uid}/{activityId}/{fileName})
    if (request.method === 'GET' && url.pathname.startsWith('/photos/')) {
      const objectKey = decodeURIComponent(url.pathname.slice('/photos/'.length));
      if (
        !objectKey.startsWith('users/') ||
        objectKey.includes('..') ||
        objectKey.length > 360
      ) {
        return jsonResponse({ error: 'Geçersiz fotoğraf yolu.' }, 400, request, env);
      }

      const object = await env.PHOTOS_BUCKET.get(objectKey);
      if (!object) {
        return jsonResponse({ error: 'Fotoğraf bulunamadı.' }, 404, request, env);
      }

      const headers = buildCorsHeaders(request, env);
      object.writeHttpMetadata(headers);
      if (!headers.get('Content-Type')) {
        headers.set('Content-Type', 'image/jpeg');
      }
      headers.set('Cache-Control', 'public, max-age=31536000, immutable');
      headers.set('X-Content-Type-Options', 'nosniff');
      headers.set('Cross-Origin-Resource-Policy', 'cross-origin');
      headers.set('ETag', object.httpEtag);

      if (request.headers.get('If-None-Match') === object.httpEtag) {
        return new Response(null, { status: 304, headers });
      }

      return new Response(object.body, { status: 200, headers });
    }

    // 2) Fotoğraf yükleme (POST /upload)
    if (request.method === 'POST' && url.pathname === '/upload') {
      const contentLength = Number(request.headers.get('Content-Length') || '0');
      if (Number.isFinite(contentLength) && contentLength > MAX_REQUEST_BYTES) {
        return jsonResponse(
          { error: 'Fotoğraf yükleme isteği boyut sınırını aşıyor.' },
          413,
          request,
          env,
        );
      }

      let verifiedUid;
      try {
        verifiedUid = await verifyFirebaseIdToken(
          request.headers.get('Authorization'),
          env.FIREBASE_PROJECT_ID,
        );
      } catch (err) {
        return jsonResponse(
          { error: err instanceof Error ? err.message : 'Yetkisiz istek.' },
          401,
          request,
          env,
        );
      }

      let body;
      try {
        body = await request.json();
      } catch {
        return jsonResponse({ error: 'Geçersiz JSON isteği.' }, 400, request, env);
      }

      const { userId, activityId, photoId, dataUrl } = body || {};
      if (typeof userId !== 'string' || userId !== verifiedUid) {
        return jsonResponse(
          { error: 'Yalnızca kendi hesabınıza fotoğraf yükleyebilirsiniz.' },
          403,
          request,
          env,
        );
      }
      if (
        typeof activityId !== 'string' ||
        !SAFE_SEGMENT_RE.test(activityId) ||
        typeof photoId !== 'string' ||
        !SAFE_SEGMENT_RE.test(photoId)
      ) {
        return jsonResponse(
          { error: 'Geçersiz işlem veya fotoğraf kimliği.' },
          400,
          request,
          env,
        );
      }
      if (typeof dataUrl !== 'string') {
        return jsonResponse({ error: 'Fotoğraf verisi eksik.' }, 400, request, env);
      }

      const match = dataUrl.match(DATA_URL_RE);
      if (!match) {
        return jsonResponse(
          { error: 'Yalnızca sıkıştırılmış JPG, PNG veya WebP görselleri kabul edilir.' },
          400,
          request,
          env,
        );
      }

      const contentType = match[1] === 'image/jpg' ? 'image/jpeg' : match[1];
      let bytes;
      try {
        bytes = base64ToUint8Array(match[2]);
      } catch {
        return jsonResponse({ error: 'Fotoğraf Base64 verisi çözümlenemedi.' }, 400, request, env);
      }

      if (bytes.byteLength === 0 || bytes.byteLength > MAX_IMAGE_BINARY_BYTES) {
        return jsonResponse(
          { error: 'Fotoğraf boyutu izin verilen sınırı (300 KB) aşıyor.' },
          413,
          request,
          env,
        );
      }

      const ext = mimeToExt(contentType);
      const objectKey = `users/${verifiedUid}/${activityId}/${photoId}.${ext}`;

      await env.PHOTOS_BUCKET.put(objectKey, bytes, {
        httpMetadata: {
          contentType,
          cacheControl: 'public, max-age=31536000, immutable',
        },
        customMetadata: {
          uid: verifiedUid,
          activityId,
          photoId,
        },
      });

      const storageUrl = `${url.origin}/photos/${objectKey}`;
      console.log(
        JSON.stringify({
          event: 'photo_uploaded',
          uid: verifiedUid,
          bytes: bytes.byteLength,
          contentType,
        }),
      );

      return jsonResponse(
        {
          storageUrl,
          key: objectKey,
          bytes: bytes.byteLength,
        },
        200,
        request,
        env,
      );
    }

    // 3) Kullanıcının tüm R2 fotoğraflarını temizleme (DELETE /user-photos)
    if (request.method === 'DELETE' && url.pathname === '/user-photos') {
      let verifiedUid;
      try {
        verifiedUid = await verifyFirebaseIdToken(
          request.headers.get('Authorization'),
          env.FIREBASE_PROJECT_ID,
        );
      } catch (err) {
        return jsonResponse(
          { error: err instanceof Error ? err.message : 'Yetkisiz istek.' },
          401,
          request,
          env,
        );
      }

      const prefix = `users/${verifiedUid}/`;
      let cursor;
      let deletedCount = 0;

      do {
        const listed = await env.PHOTOS_BUCKET.list({ prefix, cursor, limit: 500 });
        if (listed.objects.length > 0) {
          await env.PHOTOS_BUCKET.delete(listed.objects.map((o) => o.key));
          deletedCount += listed.objects.length;
        }
        cursor = listed.truncated ? listed.cursor : undefined;
      } while (cursor);

      console.log(
        JSON.stringify({
          event: 'user_photos_deleted',
          uid: verifiedUid,
          deletedCount,
        }),
      );

      return jsonResponse({ ok: true, deletedCount }, 200, request, env);
    }

    return jsonResponse({ error: 'Uç nokta bulunamadı.' }, 404, request, env);
  },
};
