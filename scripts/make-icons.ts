/**
 * Renders public/icons/icon.svg to the PNG sizes the manifest and iOS need,
 * using Playwright's Chromium (already a dev dependency).
 *   npx tsx scripts/make-icons.ts
 */
import { chromium } from '@playwright/test'
import { readFile } from 'node:fs/promises'
import { join } from 'node:path'

const dir = join(import.meta.dirname, '..', 'public', 'icons')
const svg = await readFile(join(dir, 'icon.svg'), 'utf8')
const targets: { file: string; size: number; maskable?: boolean }[] = [
  { file: 'icon-192.png', size: 192 },
  { file: 'icon-512.png', size: 512 },
  { file: 'maskable-512.png', size: 512, maskable: true },
  { file: 'apple-touch-icon.png', size: 180, maskable: true },
  { file: 'favicon-32.png', size: 32 },
]

const browser = await chromium.launch()
const page = await browser.newPage({ deviceScaleFactor: 1 })
for (const t of targets) {
  // Maskable / iOS icons: full-bleed background, artwork inside the 80% safe zone.
  const inner = t.maskable
    ? `<div style="width:${t.size}px;height:${t.size}px;background:#2557d6;display:grid;place-items:center">
         <div style="width:${t.size * 0.86}px;height:${t.size * 0.86}px">${svg.replace('rx="112"', 'rx="0"')}</div></div>`
    : `<div style="width:${t.size}px;height:${t.size}px">${svg}</div>`
  await page.setViewportSize({ width: t.size, height: t.size })
  await page.setContent(
    `<html><body style="margin:0;background:transparent">${inner}<style>svg{width:100%;height:100%;display:block}</style></body></html>`,
  )
  await page.screenshot({ path: join(dir, t.file), omitBackground: true })
  console.log(t.file)
}
await browser.close()
