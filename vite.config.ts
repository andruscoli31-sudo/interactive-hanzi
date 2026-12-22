// Configurazione di Vite: base di GitHub Pages, PWA offline con cache proprie (Studio è sulla stessa origine), test.
import { readFileSync } from 'node:fs';
import react from '@vitejs/plugin-react';
import { defineConfig } from 'vitest/config';
import { VitePWA } from 'vite-plugin-pwa';

const { version: versione } = JSON.parse(
  readFileSync(new URL('./package.json', import.meta.url), 'utf8'),
) as { version: string };
const giorni = (n: number) => n * 86400;
export default defineConfig({
  base: process.env.VITE_BASE ?? '/interactive-hanzi/',
  plugins: [
    react(),
    VitePWA({
      registerType: 'prompt',
      injectRegister: false,
      includeAssets: ['icone/*.png', 'icone/*.svg'],
      manifest: {
        id: '/interactive-hanzi/',
        name: 'Interactive Hanzi',
        short_name: 'Interactive',
        description:
          'La casa del tè del cinese vero: video, musica, notizie e letture, collegati a Hanzi Studio.',
        lang: 'it',
        display: 'standalone',
        start_url: '.',
        scope: '.',
        theme_color: '#E7EDE4',
        background_color: '#E7EDE4',
        icons: [
          { src: 'icone/icona-192.png', sizes: '192x192', type: 'image/png' },
          { src: 'icone/icona-512.png', sizes: '512x512', type: 'image/png' },
          {
            src: 'icone/icona-maschera-512.png',
            sizes: '512x512',
            type: 'image/png',
            purpose: 'maskable',
          },
        ],
        shortcuts: [
          { name: 'Scopri', url: 'scopri' },
          { name: 'Letture', url: 'letture' },
          { name: 'Aggiungi un link', url: 'aggiungi' },
        ],
        share_target: {
          action: 'aggiungi',
          method: 'GET',
          params: { title: 'titolo', text: 'testo', url: 'link' },
        },
      },
      workbox: {
        cacheId: 'interactive2',
        globPatterns: ['**/*.{js,css,html,json,wasm}', 'fonts/*.woff2', 'icone/*'],
        globIgnores: [
          'data/esito-fonti.json',
          'data/libreria.json',
          'data/catalogo.json',
          '404.html',
        ],
        maximumFileSizeToCacheInBytes: 6_000_000,
        navigateFallback: 'index.html',
        cleanupOutdatedCaches: true,
        runtimeCaching: [
          {
            urlPattern: ({ url }) => url.pathname.includes('/interactive-hanzi/data/'),
            handler: 'StaleWhileRevalidate',
            options: { cacheName: 'interactive2-dati' },
          },
          {
            urlPattern: ({ url }) => url.pathname.includes('/interactive-hanzi/dict/'),
            handler: 'CacheFirst',
            options: { cacheName: 'interactive2-dizionario' },
          },
          {
            urlPattern: ({ url }) =>
              url.pathname.includes('/interactive-hanzi/') && url.pathname.endsWith('.woff2'),
            handler: 'CacheFirst',
            options: { cacheName: 'interactive2-caratteri' },
          },
          {
            urlPattern: ({ request, sameOrigin }) => request.destination === 'image' && !sameOrigin,
            handler: 'CacheFirst',
            options: {
              cacheName: 'interactive2-immagini',
              expiration: { maxEntries: 400, maxAgeSeconds: giorni(30), purgeOnQuotaError: true },
              cacheableResponse: { statuses: [0, 200] },
            },
          },
        ],
      },
    }),
  ],
  define: { __VERSIONE__: JSON.stringify(versione) },
  build: { target: 'es2022', chunkSizeWarningLimit: 900 },
  worker: { format: 'es' },
  test: {
    environment: 'jsdom',
    include: ['src/**/*.test.{ts,tsx,js}'],
    setupFiles: ['src/test/avvio.ts'],
  },
});
