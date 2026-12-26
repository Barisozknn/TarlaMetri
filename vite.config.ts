import { execSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { defineConfig } from 'vitest/config';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';
import { VitePWA } from 'vite-plugin-pwa';

function resolveBundleVersion(): string {
  const fromEnv = process.env.TARLAMETRI_BUNDLE_VERSION?.trim();
  if (fromEnv) return fromEnv;
  const pkg = JSON.parse(
    readFileSync(new URL('./package.json', import.meta.url), 'utf8'),
  ) as { version?: string };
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

export default defineConfig({
  define: {
    __TARLAMETRI_BUNDLE_VERSION__: JSON.stringify(resolveBundleVersion()),
  },
  build: {
    rollupOptions: {
      output: {
        manualChunks(id) {
          if (!id.includes('node_modules')) return undefined;
          if (id.includes('maplibre-gl')) return 'vendor-maplibre';
          if (id.includes('firebase') || id.includes('@firebase')) {
            return 'vendor-firebase';
          }
          if (id.includes('exceljs')) return 'vendor-excel';
          if (id.includes('pdfmake') || id.includes('pdfkit') || id.includes('linebreak')) {
            return 'vendor-pdf';
          }
          if (id.includes('shpjs') || id.includes('jszip') || id.includes('proj4')) {
            return 'vendor-shpjs';
          }
          if (id.includes('@turf') || id.includes('@tmcw')) return 'vendor-geo';
          if (id.includes('dexie')) return 'vendor-dexie';
          if (id.includes('lucide-react')) return 'vendor-icons';
          if (
            id.includes('react-dom') ||
            id.includes('/react/') ||
            id.includes('\\react\\') ||
            id.includes('scheduler')
          ) {
            return 'vendor-react';
          }
          return undefined;
        },
      },
    },
  },
  plugins: [
    react(),
    tailwindcss(),
    VitePWA({
      registerType: 'prompt',
      includeAssets: [
        'theme-init.js',
        'icons/icon-192.svg',
        'icons/icon-512.svg',
        'icons/icon-192.png',
        'icons/icon-512.png',
        'icons/icon-512-maskable.png',
        'icons/apple-touch-icon.png',
        'sample-parsel.geojson',
      ],
      manifest: {
        name: 'TarlaMetri — Akıllı Tarla & Parsel Yönetimi',
        short_name: 'TarlaMetri',
        description:
          'Ücretsiz TKGM GeoJSON parsel haritası, canlı konum, ürün, gübre, ilaç, hasat ve toprak analizi takip uygulaması.',
        theme_color: '#14532d',
        background_color: '#fafaf9',
        display: 'standalone',
        orientation: 'any',
        lang: 'tr',
        start_url: '/',
        icons: [
          {
            src: '/icons/icon-192.png',
            sizes: '192x192',
            type: 'image/png',
            purpose: 'any',
          },
          {
            src: '/icons/icon-512.png',
            sizes: '512x512',
            type: 'image/png',
            purpose: 'any',
          },
          {
            src: '/icons/icon-512-maskable.png',
            sizes: '512x512',
            type: 'image/png',
            purpose: 'maskable',
          },
          {
            src: '/icons/icon-192.svg',
            sizes: '192x192',
            type: 'image/svg+xml',
            purpose: 'any',
          },
          {
            src: '/icons/icon-512.svg',
            sizes: '512x512',
            type: 'image/svg+xml',
            purpose: 'any',
          },
        ],
      },
      workbox: {
        cleanupOutdatedCaches: true,
        globPatterns: ['**/*.{js,css,html,svg,png,ico,geojson}'],
        globIgnores: [
          '**/vendor-excel-*.js',
          '**/vendor-pdf-*.js',
          '**/location-button-*.js',
          '**/ota/**',
        ],
        maximumFileSizeToCacheInBytes: 3 * 1024 * 1024,
        runtimeCaching: [
          {
            urlPattern: /^https:\/\/server\.arcgisonline\.com\/ArcGIS\/rest\/services\/.*/i,
            handler: 'CacheFirst',
            options: {
              cacheName: 'tarlametri-esri-tiles',
              expiration: {
                maxEntries: 600,
                maxAgeSeconds: 60 * 60 * 24 * 30, // 30 gün
              },
              cacheableResponse: {
                statuses: [0, 200],
              },
            },
          },
          {
            urlPattern: /^https:\/\/tile\.openstreetmap\.org\/.*/i,
            handler: 'CacheFirst',
            options: {
              cacheName: 'tarlametri-osm-tiles',
              expiration: {
                maxEntries: 400,
                maxAgeSeconds: 60 * 60 * 24 * 14, // 14 gün
              },
              cacheableResponse: {
                statuses: [0, 200],
              },
            },
          },
        ],
      },
    }),
  ],
  test: {
    environment: 'jsdom',
    globals: true,
    setupFiles: ['./src/test/setup.ts'],
    css: true,
  },
});
