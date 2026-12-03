import { webcrypto } from 'node:crypto';
import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import mdx from '@mdx-js/rollup';
import remarkGfm from 'remark-gfm';
import { VitePWA } from 'vite-plugin-pwa';

// Node 18 lacks globalThis.crypto, which workbox-build -> serialize-javascript@7 expects.
if (!globalThis.crypto) {
  globalThis.crypto = webcrypto;
}

export default defineConfig({
  plugins: [
    { enforce: 'pre', ...mdx({ remarkPlugins: [remarkGfm] }) },
    react(),
    VitePWA({
      registerType: 'prompt',
      // Keep public/manifest.json as the single source of truth for /manifest.json
      manifest: false,
      workbox: {
        // Precache the app shell + icons; lazy route chunks cache on demand
        globPatterns: [
          'index.html',
          'manifest.json',
          'favicon.ico',
          'apple-touch-icon.png',
          'logo*.png',
          'assets/index-*.{js,css}',
        ],
        maximumFileSizeToCacheInBytes: 3 * 1024 * 1024,
        cleanupOutdatedCaches: true,
        navigateFallback: '/index.html',
        navigateFallbackDenylist: [
          /^\/nearmap\//,
          /^\/\.netlify\//,
        ],
        runtimeCaching: [
          // Never cache licensed Nearmap proxy responses or Netlify functions
          {
            urlPattern: ({ url }) =>
              url.origin === self.location.origin &&
              (url.pathname.startsWith('/nearmap/') ||
                url.pathname.startsWith('/.netlify/')),
            handler: 'NetworkOnly',
          },
          // Never cache ArcGIS OAuth / portal / authenticated feature service traffic
          {
            urlPattern: ({ url }) =>
              /arcgis\.com$/i.test(url.hostname) ||
              /detroitmi\.maps\.arcgis\.com$/i.test(url.hostname),
            handler: 'NetworkOnly',
          },
          // Cache hashed lazy-loaded Vite JS/CSS chunks once visited
          {
            urlPattern: ({ url, request }) =>
              url.origin === self.location.origin &&
              url.pathname.startsWith('/assets/') &&
              (request.destination === 'script' || request.destination === 'style'),
            handler: 'CacheFirst',
            options: {
              cacheName: 'app-lazy-assets',
              expiration: {
                maxEntries: 60,
                maxAgeSeconds: 30 * 24 * 60 * 60,
              },
            },
          },
          // Cache Google Fonts stylesheets & font files
          {
            urlPattern: /^https:\/\/fonts\.googleapis\.com\/.*/i,
            handler: 'StaleWhileRevalidate',
            options: {
              cacheName: 'google-fonts-stylesheets',
              expiration: {
                maxEntries: 10,
                maxAgeSeconds: 30 * 24 * 60 * 60,
              },
            },
          },
          {
            urlPattern: /^https:\/\/fonts\.gstatic\.com\/.*/i,
            handler: 'CacheFirst',
            options: {
              cacheName: 'google-fonts-webfonts',
              cacheableResponse: { statuses: [0, 200] },
              expiration: {
                maxEntries: 20,
                maxAgeSeconds: 365 * 24 * 60 * 60,
              },
            },
          },
        ],
      },
    }),
  ],
});
