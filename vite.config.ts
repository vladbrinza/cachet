import { defineConfig } from 'vitest/config'
import vue from '@vitejs/plugin-vue'
import { VitePWA } from 'vite-plugin-pwa'

export default defineConfig({
  plugins: [
    vue(),
    VitePWA({
      // A new version waits; the app offers a reload so unsaved work is never lost.
      registerType: 'prompt',
      injectRegister: false,
      includeAssets: ['icons/*.png', 'icons/*.svg'],
      manifest: {
        id: './',
        name: 'PDF Sign',
        short_name: 'PDF Sign',
        description: 'Sign PDFs with your handwritten signature. Works offline; files never leave your device.',
        start_url: './',
        scope: './',
        display: 'standalone',
        background_color: '#f6f7f9',
        theme_color: '#2557d6',
        icons: [
          { src: 'icons/icon-192.png', sizes: '192x192', type: 'image/png' },
          { src: 'icons/icon-512.png', sizes: '512x512', type: 'image/png' },
          { src: 'icons/maskable-512.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' },
        ],
        // "Open with… PDF Sign" for installed PWAs in Chromium desktop browsers.
        file_handlers: [{ action: './', accept: { 'application/pdf': ['.pdf'] } }],
        launch_handler: { client_mode: ['focus-existing', 'auto'] },
      },
      workbox: {
        // Precache everything, including the pdf.js worker, CMaps, standard
        // fonts and wasm decoders, so every feature works offline.
        globPatterns: ['**/*.{js,mjs,css,html,png,svg,ico,webmanifest,bcmap,pfb,ttf,wasm,icc}'],
        globIgnores: ['**/LICENSE*'],
        maximumFileSizeToCacheInBytes: 4 * 1024 * 1024,
        navigateFallback: 'index.html',
        cleanupOutdatedCaches: true,
      },
      devOptions: { enabled: false },
    }),
  ],
  // Relative base so the same dist/ works on any web path and inside Tauri.
  base: './',
  build: {
    target: 'es2022',
    // pdf.js and pdf-lib are big by nature; everything is precached anyway.
    chunkSizeWarningLimit: 1500,
  },
  test: {
    include: ['tests/unit/**/*.test.ts'],
    environment: 'node',
  },
})
