import { defineConfig } from 'vitest/config'
import vue from '@vitejs/plugin-vue'

export default defineConfig({
  plugins: [vue()],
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
