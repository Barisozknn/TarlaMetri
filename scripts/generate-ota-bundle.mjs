import { execSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import {
  existsSync,
  mkdirSync,
  readdirSync,
  readFileSync,
  statSync,
  writeFileSync,
} from 'node:fs';
import { join, posix, relative, resolve } from 'node:path';
import { deflateRawSync } from 'node:zlib';

const ROOT_DIR = resolve(process.cwd());
const DIST_DIR = join(ROOT_DIR, 'dist');
const OTA_DIR = join(DIST_DIR, 'ota');
const BUNDLE_ZIP_PATH = join(OTA_DIR, 'bundle.zip');
const MANIFEST_JSON_PATH = join(OTA_DIR, 'manifest.json');

const DEFAULT_PUBLIC_ORIGIN = 'https://tarla-metri.vercel.app';
const DEFAULT_APK_URL =
  'https://github.com/Barisozknn/TarlaMetri/releases/latest/download/TarlaMetri.apk';
const MIN_NATIVE_VERSION = '1.0.0';

function makeCrc32Table() {
  const table = new Uint32Array(256);
  for (let i = 0; i < 256; i++) {
    let c = i;
    for (let k = 0; k < 8; k++) {
      c = (c & 1) !== 0 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    }
    table[i] = c >>> 0;
  }
  return table;
}

const CRC32_TABLE = makeCrc32Table();

function computeCrc32(buf) {
  let crc = 0xffffffff;
  for (let i = 0; i < buf.length; i++) {
    crc = CRC32_TABLE[(crc ^ buf[i]) & 0xff] ^ (crc >>> 8);
  }
  return (crc ^ 0xffffffff) >>> 0;
}

function resolveBundleVersion() {
  const fromEnv = process.env.TARLAMETRI_BUNDLE_VERSION?.trim();
  if (fromEnv) return fromEnv;

  const pkg = JSON.parse(readFileSync(join(ROOT_DIR, 'package.json'), 'utf8'));
  const baseVersion = pkg.version || '0.1.0';
  const sha =
    process.env.VERCEL_GIT_COMMIT_SHA?.trim() ||
    process.env.GITHUB_SHA?.trim() ||
    (() => {
      try {
        return execSync('git rev-parse --short HEAD', {
          stdio: ['ignore', 'pipe', 'ignore'],
        })
          .toString()
          .trim();
      } catch {
        return 'local';
      }
    })();

  return `${baseVersion}-${sha.slice(0, 7)}`;
}

function collectDistFiles(dir, baseDir) {
  const entries = [];
  for (const name of readdirSync(dir)) {
    const fullPath = join(dir, name);
    const relNative = relative(baseDir, fullPath);
    const relPosix = relNative.split('\\').join('/').split('/').filter(Boolean).join(posix.sep);

    // OTA klasörünü kendi içine dahil etme
    if (relPosix === 'ota' || relPosix.startsWith('ota/')) {
      continue;
    }

    const st = statSync(fullPath);
    if (st.isDirectory()) {
      entries.push(...collectDistFiles(fullPath, baseDir));
    } else if (st.isFile()) {
      entries.push({ fullPath, zipPath: relPosix });
    }
  }
  entries.sort((a, b) => a.zipPath.localeCompare(b.zipPath));
  return entries;
}

function buildZipBuffer(entries) {
  const localParts = [];
  const centralParts = [];
  let offset = 0;

  // Sabit geçerli DOS tarih/saat (deterministic zip)
  const dosTime = 0x0000;
  const dosDate = 0x599a; // 2024-12-26

  for (const entry of entries) {
    const nameBuf = Buffer.from(entry.zipPath, 'utf8');
    const rawData = readFileSync(entry.fullPath);
    const compressedData = deflateRawSync(rawData, { level: 9 });
    const crc = computeCrc32(rawData);

    const localHeader = Buffer.alloc(30);
    localHeader.writeUInt32LE(0x04034b50, 0); // Local file header signature
    localHeader.writeUInt16LE(20, 4); // Version needed to extract (2.0)
    localHeader.writeUInt16LE(0x0800, 6); // General purpose flag (UTF-8)
    localHeader.writeUInt16LE(8, 8); // Compression method: DEFLATE
    localHeader.writeUInt16LE(dosTime, 10);
    localHeader.writeUInt16LE(dosDate, 12);
    localHeader.writeUInt32LE(crc, 14);
    localHeader.writeUInt32LE(compressedData.length, 18);
    localHeader.writeUInt32LE(rawData.length, 22);
    localHeader.writeUInt16LE(nameBuf.length, 26);
    localHeader.writeUInt16LE(0, 28); // Extra field length

    localParts.push(localHeader, nameBuf, compressedData);

    const centralHeader = Buffer.alloc(46);
    centralHeader.writeUInt32LE(0x02014b50, 0); // Central directory signature
    centralHeader.writeUInt16LE(0x0314, 4); // Version made by (Unix, 2.0)
    centralHeader.writeUInt16LE(20, 6); // Version needed to extract
    centralHeader.writeUInt16LE(0x0800, 8); // UTF-8 flag
    centralHeader.writeUInt16LE(8, 10); // DEFLATE
    centralHeader.writeUInt16LE(dosTime, 12);
    centralHeader.writeUInt16LE(dosDate, 14);
    centralHeader.writeUInt32LE(crc, 16);
    centralHeader.writeUInt32LE(compressedData.length, 20);
    centralHeader.writeUInt32LE(rawData.length, 24);
    centralHeader.writeUInt16LE(nameBuf.length, 28);
    centralHeader.writeUInt16LE(0, 30); // Extra length
    centralHeader.writeUInt16LE(0, 32); // Comment length
    centralHeader.writeUInt16LE(0, 34); // Disk number
    centralHeader.writeUInt16LE(0, 36); // Internal file attributes
    centralHeader.writeUInt32LE((0o100644 << 16) >>> 0, 38); // External file attributes
    centralHeader.writeUInt32LE(offset, 42); // Relative offset of local header

    centralParts.push(centralHeader, nameBuf);
    offset += localHeader.length + nameBuf.length + compressedData.length;
  }

  const centralDirBuffer = Buffer.concat(centralParts);
  const eocd = Buffer.alloc(22);
  eocd.writeUInt32LE(0x06054b50, 0); // End of central directory signature
  eocd.writeUInt16LE(0, 4); // Number of this disk
  eocd.writeUInt16LE(0, 6); // Disk where central directory starts
  eocd.writeUInt16LE(entries.length, 8);
  eocd.writeUInt16LE(entries.length, 10);
  eocd.writeUInt32LE(centralDirBuffer.length, 12);
  eocd.writeUInt32LE(offset, 16);
  eocd.writeUInt16LE(0, 20); // Comment length

  return Buffer.concat([...localParts, centralDirBuffer, eocd]);
}

function main() {
  if (!existsSync(join(DIST_DIR, 'index.html'))) {
    throw new Error('dist/index.html bulunamadı. Önce `npm run build` çalıştırın.');
  }

  const entries = collectDistFiles(DIST_DIR, DIST_DIR);
  const zipBuffer = buildZipBuffer(entries);
  const sha256 = createHash('sha256').update(zipBuffer).digest('hex');
  const version = resolveBundleVersion();

  const publicOrigin = (
    process.env.TARLAMETRI_PUBLIC_ORIGIN || DEFAULT_PUBLIC_ORIGIN
  )
    .trim()
    .replace(/\/+$/, '');
  const apkDownloadUrl = (
    process.env.TARLAMETRI_ANDROID_APK_URL || DEFAULT_APK_URL
  ).trim();

  mkdirSync(OTA_DIR, { recursive: true });
  writeFileSync(BUNDLE_ZIP_PATH, zipBuffer);

  const manifest = {
    version,
    url: `${publicOrigin}/ota/bundle.zip`,
    sha256,
    minNativeVersion: MIN_NATIVE_VERSION,
    apkDownloadUrl,
    builtAt: new Date().toISOString(),
  };

  writeFileSync(MANIFEST_JSON_PATH, `${JSON.stringify(manifest, null, 2)}\n`, 'utf8');

  const sizeMb = (zipBuffer.length / (1024 * 1024)).toFixed(2);
  console.log(
    `[TarlaMetri OTA] Paket hazır: v${version} (${entries.length} dosya, ${sizeMb} MB, sha256=${sha256.slice(0, 12)}...)`,
  );
}

main();
