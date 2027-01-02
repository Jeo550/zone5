import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import { VitePWA } from 'vite-plugin-pwa';

export default defineConfig({
  base: './',
  plugins: [
    react(),
    VitePWA({
      registerType: 'autoUpdate',
      useCredentials: true,
      includeAssets: ['icon.svg'],
      manifest: {
        name: 'ZONE5',
        short_name: 'ZONE5',
        id: './',
        lang: 'ko',
        description: 'WOD 기록 · 1RM · 성장 그래프',
        categories: ['health', 'fitness', 'sports'],
        orientation: 'portrait',
        theme_color: '#000000',
        background_color: '#000000',
        display: 'standalone',
        start_url: './',
        icons: [
          { src: 'icon-192.png', sizes: '192x192', type: 'image/png' },
          { src: 'icon-512.png', sizes: '512x512', type: 'image/png' },
          { src: 'icon-maskable-512.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' }
        ]
      },
      workbox: {
        navigateFallbackDenylist: [/^\/privacy\.html/, /^\/\.well-known\//],
        globPatterns: ['**/*.{js,css,html,png,svg}', '**/*-latin-*.woff2'],
        globIgnores: ['**/*aac-encoder*'], // 대부분의 휴대폰에는 필요 없는 1MB짜리라 쓸 때만 받음
        runtimeCaching: [{ urlPattern: /\.woff2?$/, handler: 'CacheFirst', options: { cacheName: 'fonts', expiration: { maxEntries: 400 } } }]
      }
    })
  ]
});
