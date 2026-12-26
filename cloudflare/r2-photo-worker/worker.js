// TarlaMetri — Cloudflare R2 Fotoğraf Depolama Worker'ı
// Yalnızca geçerli Firebase Auth ID Token'ı (RS256) taşıyan kullanıcıların kendi
// `users/{uid}/...` alanına sıkıştırılmış fotoğraf yüklemesine ve silmesine izin verir.

const GOOGLE_JWKS_URL =
  'https://www.googleapis.com/service_accounts/v1/jwk/securetoken@system.gserviceaccount.com';
const JWKS_REFRESH_COOLDOWN_URL = 'https://tarlametri.internal/jwks-force-cooldown';
const MAX_REQUEST_BYTES = 1_200_000;
const MAX_IMAGE_BINARY_BYTES = 800_000;
const DEFAULT_MAX_PHOTOS_PER_USER = 250;
const DEFAULT_MAX_BYTES_PER_USER = 50 * 1024 * 1024; // 50 MB
const SAFE_SEGMENT_RE = /^[A-Za-z0-9_-]{1,128}$/;
const STRICT_PHOTO_KEY_RE =
  /^users\/([A-Za-z0-9_-]{1,128})\/([A-Za-z0-9_-]{1,128})\/([A-Za-z0-9_-]{1,128})\.(jpg|png|webp)$/;
const DATA_URL_RE = /^data:(image\/(?:jpeg|jpg|png|webp));base64,([A-Za-z0-9+/=\s]+)$/;
const VERCEL_PREVIEW_ORIGIN_RE =
  /^https:\/\/tarla-metri(?:-[a-z0-9-]+)?-obaris2222-sketchs-projects\.vercel\.app$/;

function safeDecodeObjectKey(rawSuffix) {
  try {
    return decodeURIComponent(rawSuffix);
  } catch {
    return null;
  }
}

export function parseStrictPhotoKey(rawSuffix) {
  if (typeof rawSuffix !== 'string' || rawSuffix.length === 0 || rawSuffix.length > 420) {
    return null;
  }
  // Çift kodlanmış veya kaçışlı dizin ayırıcılarını reddet
  if (/%2f|%5c|\.\./i.test(rawSuffix)) {
    return null;
  }
  const decoded = safeDecodeObjectKey(rawSuffix);
  if (!decoded || decoded.length > 360) {
    return null;
  }
  const match = STRICT_PHOTO_KEY_RE.exec(decoded);
  if (!match) return null;
  return {
    key: decoded,
    uid: match[1],
    activityId: match[2],
    photoId: match[3],
    ext: match[4],
  };
}

export function detectImageMagicMime(bytes) {
  if (!(bytes instanceof Uint8Array)) return null;
  // JPEG: FF D8 FF
  if (bytes.byteLength >= 3 && bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff) {
    return 'image/jpeg';
  }
  // PNG: 89 50 4E 47 0D 0A 1A 0A
  if (
    bytes.byteLength >= 8 &&
    bytes[0] === 0x89 &&
    bytes[1] === 0x50 &&
    bytes[2] === 0x4e &&
    bytes[3] === 0x47 &&
    bytes[4] === 0x0d &&
    bytes[5] === 0x0a &&
    bytes[6] === 0x1a &&
    bytes[7] === 0x0a
  ) {
    return 'image/png';
  }
  // WebP: RIFF....WEBP
  if (
    bytes.byteLength >= 12 &&
    bytes[0] === 0x52 &&
    bytes[1] === 0x49 &&
    bytes[2] === 0x46 &&
    bytes[3] === 0x46 &&
    bytes[8] === 0x57 &&
    bytes[9] === 0x45 &&
    bytes[10] === 0x42 &&
    bytes[11] === 0x50
  ) {
    return 'image/webp';
  }
  return null;
}

function resolveQuotaLimits(env) {
  const rawMaxPhotos = Number(env?.MAX_PHOTOS_PER_USER);
  const rawMaxBytes = Number(env?.MAX_BYTES_PER_USER);
  return {
    maxPhotos:
      Number.isFinite(rawMaxPhotos) && rawMaxPhotos > 0
        ? Math.floor(rawMaxPhotos)
        : DEFAULT_MAX_PHOTOS_PER_USER,
    maxBytes:
      Number.isFinite(rawMaxBytes) && rawMaxBytes > 0
        ? Math.floor(rawMaxBytes)
        : DEFAULT_MAX_BYTES_PER_USER,
  };
}

async function checkUserQuota(bucket, uid, incomingKey, incomingBytes, env) {
  const { maxPhotos, maxBytes } = resolveQuotaLimits(env);
  const prefix = `users/${uid}/`;
  let cursor;
  let existingCount = 0;
  let existingBytes = 0;

  do {
    const listed = await bucket.list({ prefix, cursor, limit: 500 });
    const objects = Array.isArray(listed?.objects) ? listed.objects : [];
    for (const obj of objects) {
      // Aynı anahtarın üzerine yazma işleminde mevcut boyutu/adedi çift sayma
      if (obj.key === incomingKey) continue;
      existingCount += 1;
      const objSize = typeof obj.size === 'number' && Number.isFinite(obj.size) ? obj.size : 0;
      existingBytes += objSize;
      if (existingCount + 1 > maxPhotos || existingBytes + incomingBytes > maxBytes) {
        return {
          allowed: false,
          existingCount,
          existingBytes,
          maxPhotos,
          maxBytes,
        };
      }
    }
    cursor = listed?.truncated ? listed.cursor : undefined;
  } while (cursor);

  const allowed = existingCount + 1 <= maxPhotos && existingBytes + incomingBytes <= maxBytes;
  return {
    allowed,
    existingCount,
    existingBytes,
    maxPhotos,
    maxBytes,
  };
}

function rejectDisallowedOrigin(request, env) {
  const origin = request.headers.get('Origin');
  if (!origin) return null;
  if (!resolveAllowedOrigin(request, env)) {
    return jsonResponse({ error: 'İzin verilmeyen kaynak (Origin).' }, 403, request, env);
  }
  return null;
}

async function readJsonBodyWithLimit(request, maxBytes) {
  const contentLengthHeader = request.headers.get('Content-Length');
  if (contentLengthHeader !== null) {
    const declared = Number(contentLengthHeader);
    if (Number.isFinite(declared) && declared > maxBytes) {
      return { ok: false, status: 413, error: 'Fotoğraf yükleme isteği boyut sınırını aşıyor.' };
    }
  }

  let rawText = '';
  if (request.body && typeof request.body.getReader === 'function') {
    const reader = request.body.getReader();
    const chunks = [];
    let totalBytes = 0;
    try {
      while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        if (value) {
          totalBytes += value.byteLength;
          if (totalBytes > maxBytes) {
            await reader.cancel().catch(() => {});
            return {
              ok: false,
              status: 413,
              error: 'Fotoğraf yükleme isteği boyut sınırını aşıyor.',
            };
          }
          chunks.push(value);
        }
      }
    } finally {
      reader.releaseLock();
    }

    const merged = new Uint8Array(totalBytes);
    let offset = 0;
    for (const chunk of chunks) {
      merged.set(chunk, offset);
      offset += chunk.byteLength;
    }
    rawText = new TextDecoder('utf-8').decode(merged);
  } else {
    rawText = await request.text();
    const byteLen = new TextEncoder().encode(rawText).byteLength;
    if (byteLen > maxBytes) {
      return { ok: false, status: 413, error: 'Fotoğraf yükleme isteği boyut sınırını aşıyor.' };
    }
  }

  try {
    return { ok: true, body: JSON.parse(rawText) };
  } catch {
    return { ok: false, status: 400, error: 'Geçersiz JSON isteği.' };
  }
}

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

async function fetchGoogleJwks({ bypassCache = false } = {}) {
  const cache = typeof caches !== 'undefined' ? caches.default : null;
  const cacheReq = new Request(GOOGLE_JWKS_URL, { method: 'GET' });
  const cooldownReq = new Request(JWKS_REFRESH_COOLDOWN_URL, { method: 'GET' });

  if (bypassCache && cache) {
    // Rastgele kid ile Google JWKS'e DoS yapılmasını engellemek için 60 sn yenileme soğuma süresi
    try {
      const recentRefresh = await cache.match(cooldownReq);
      if (recentRefresh) {
        return null;
      }
      await cache.put(
        cooldownReq,
        new Response('1', {
          status: 200,
          headers: { 'Cache-Control': 'public, max-age=60' },
        }),
      );
    } catch {
      // Önbellek erişilemiyorsa tazelemeye devam et
    }
  }

  if (!bypassCache && cache) {
    try {
      const cached = await cache.match(cacheReq);
      if (cached) {
        const data = await cached.json();
        if (data && Array.isArray(data.keys)) return data.keys;
      }
    } catch {
      // Önbellek okuma hatasında doğrudan Google JWKS ucuna git
    }
  }

  const fresh = await fetch(GOOGLE_JWKS_URL, {
    cf: bypassCache
      ? { cacheTtl: 0, cacheEverything: false }
      : { cacheTtl: 3600, cacheEverything: true },
  });
  if (!fresh.ok) {
    throw new Error(`Google JWKS fetch failed (HTTP ${fresh.status})`);
  }
  const bodyText = await fresh.text();
  const data = JSON.parse(bodyText);
  if (!data || !Array.isArray(data.keys)) {
    throw new Error('Google JWKS yanıtı geçersiz.');
  }

  if (cache) {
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

  let jwks = await fetchGoogleJwks({ bypassCache: false });
  let jwk = Array.isArray(jwks) ? jwks.find((k) => k.kid === header.kid) : undefined;
  // Google anahtar rotasyonu sırasında yeni kid önbellekte yoksa 1 kez taze JWKS çek
  if (!jwk) {
    const refreshedJwks = await fetchGoogleJwks({ bypassCache: true });
    if (Array.isArray(refreshedJwks)) {
      jwks = refreshedJwks;
      jwk = jwks.find((k) => k.kid === header.kid);
    }
  }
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

    // 1) Fotoğraf okuma — Yalnızca geçerli Firebase JWT taşıyan hesap sahibi kendi fotoğraflarını okuyabilir
    if (request.method === 'GET' && url.pathname.startsWith('/photos/')) {
      const parsedKey = parseStrictPhotoKey(url.pathname.slice('/photos/'.length));
      if (!parsedKey) {
        return jsonResponse({ error: 'Geçersiz fotoğraf yolu.' }, 400, request, env);
      }

      const originRejection = rejectDisallowedOrigin(request, env);
      if (originRejection) return originRejection;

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

      if (parsedKey.uid !== verifiedUid) {
        return jsonResponse(
          { error: 'Yalnızca kendi hesabınıza ait fotoğrafları görüntüleyebilirsiniz.' },
          403,
          request,
          env,
        );
      }

      const object = await env.PHOTOS_BUCKET.get(parsedKey.key);
      if (!object) {
        return jsonResponse({ error: 'Fotoğraf bulunamadı.' }, 404, request, env);
      }

      const headers = buildCorsHeaders(request, env);
      object.writeHttpMetadata(headers);
      if (!headers.get('Content-Type')) {
        headers.set('Content-Type', 'image/jpeg');
      }
      headers.set('Cache-Control', 'private, no-store');
      headers.set('Vary', 'Origin, Authorization');
      headers.set('X-Content-Type-Options', 'nosniff');
      headers.set('Cross-Origin-Resource-Policy', 'cross-origin');
      headers.set('ETag', object.httpEtag);

      if (request.headers.get('If-None-Match') === object.httpEtag) {
        return new Response(null, { status: 304, headers });
      }

      return new Response(object.body, { status: 200, headers });
    }

    // 1b) Tekil fotoğraf silme (DELETE /photos/users/{uid}/{activityId}/{fileName})
    if (request.method === 'DELETE' && url.pathname.startsWith('/photos/')) {
      const parsedKey = parseStrictPhotoKey(url.pathname.slice('/photos/'.length));
      if (!parsedKey) {
        return jsonResponse({ error: 'Geçersiz fotoğraf yolu.' }, 400, request, env);
      }

      const originRejection = rejectDisallowedOrigin(request, env);
      if (originRejection) return originRejection;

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

      if (parsedKey.uid !== verifiedUid) {
        return jsonResponse(
          { error: 'Yalnızca kendi hesabınıza ait fotoğrafları silebilirsiniz.' },
          403,
          request,
          env,
        );
      }

      await env.PHOTOS_BUCKET.delete(parsedKey.key);
      console.log(
        JSON.stringify({
          event: 'photo_deleted',
          uid: verifiedUid,
          key: parsedKey.key,
        }),
      );
      return jsonResponse({ ok: true, deletedKey: parsedKey.key }, 200, request, env);
    }

    // 2) Fotoğraf yükleme (POST /upload)
    if (request.method === 'POST' && url.pathname === '/upload') {
      const originRejection = rejectDisallowedOrigin(request, env);
      if (originRejection) return originRejection;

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

      const parsedBody = await readJsonBodyWithLimit(request, MAX_REQUEST_BYTES);
      if (!parsedBody.ok) {
        return jsonResponse({ error: parsedBody.error }, parsedBody.status, request, env);
      }
      const body = parsedBody.body;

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
        const maxKb = Math.round(MAX_IMAGE_BINARY_BYTES / 1000);
        return jsonResponse(
          { error: `Fotoğraf boyutu izin verilen sınırı (${maxKb} KB) aşıyor.` },
          413,
          request,
          env,
        );
      }

      const detectedMime = detectImageMagicMime(bytes);
      if (!detectedMime || detectedMime !== contentType) {
        return jsonResponse(
          { error: 'Dosya içeriği geçerli bir JPG, PNG veya WebP görseli değil.' },
          400,
          request,
          env,
        );
      }

      const ext = mimeToExt(contentType);
      const objectKey = `users/${verifiedUid}/${activityId}/${photoId}.${ext}`;

      const quota = await checkUserQuota(
        env.PHOTOS_BUCKET,
        verifiedUid,
        objectKey,
        bytes.byteLength,
        env,
      );
      if (!quota.allowed) {
        const maxMb = Math.round(quota.maxBytes / (1024 * 1024));
        return jsonResponse(
          {
            error: `Hesap fotoğraf depolama kotasına ulaşıldı (maks. ${quota.maxPhotos} fotoğraf / ${maxMb} MB). Eski fotoğrafları silerek yer açabilirsiniz.`,
            quota: {
              maxPhotos: quota.maxPhotos,
              maxBytes: quota.maxBytes,
            },
          },
          413,
          request,
          env,
        );
      }

      await env.PHOTOS_BUCKET.put(objectKey, bytes, {
        httpMetadata: {
          contentType,
          cacheControl: 'private, no-store',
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
      const originRejection = rejectDisallowedOrigin(request, env);
      if (originRejection) return originRejection;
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
