import { readdirSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { actualSize, drawSignature, expect, fixturePath, openPdf, placeAt, saveAndRead, test } from './helpers'

test('manifest is installable and registers .pdf as a file handler', async ({ page, request }) => {
  await page.goto('/')
  const href = await page.locator('link[rel="manifest"]').getAttribute('href')
  const res = await request.get(new URL(href!, page.url()).href)
  expect(res.ok()).toBe(true)
  const m = await res.json()
  expect(m.name).toBe('Cachet')
  expect(m.display).toBe('standalone')
  expect(m.icons.map((i: { sizes: string }) => i.sizes)).toEqual(expect.arrayContaining(['192x192', '512x512']))
  expect(m.file_handlers[0].accept['application/pdf']).toEqual(['.pdf'])
})

test('after the first visit, everything works with the network off', async ({ page, context }) => {
  await page.goto('/')
  // Wait for the service worker to install and precache, then let it take control.
  await page.evaluate(async () => {
    await navigator.serviceWorker.ready
  })
  await expect(page.getByRole('status')).toContainText('ready to work offline', { timeout: 30_000 })
  await page.reload()
  await expect.poll(() => page.evaluate(() => !!navigator.serviceWorker.controller)).toBe(true)

  await context.setOffline(true)
  await page.reload()
  await expect(page.getByRole('heading', { name: 'Sign a PDF' })).toBeVisible()

  // Full flow offline: draw, open (pdf.js worker + standard fonts from cache), place, save.
  await drawSignature(page)
  await openPdf(page, fixturePath('rotate-90'))
  await actualSize(page)
  await placeAt(page, 0, 0.5, 0.5)
  const out = await saveAndRead(page)
  expect(out.bytes.length).toBeGreaterThan(1000)

  // A second document (non-embedded Helvetica needs pdf.js standard fonts) also renders offline.
  await openPdf(page, fixturePath('mixed-sizes'))
  await expect(page.locator('.page[data-page-index="0"]')).toHaveAttribute('data-rendered', 'true')
  await expect(page.locator('.notice.error')).toHaveCount(0)

  // The third-party licenses are precached too.
  await page.goto('/third-party-licenses.txt')
  await expect(page.locator('body')).toContainText('pdfjs-dist')
})

test('the open-source licenses page covers everything the app ships', async ({ page, request }) => {
  await page.goto('/')
  const link = page.getByRole('link', { name: 'Open-source licenses' })
  await expect(link).toBeVisible()
  const res = await request.get(new URL((await link.getAttribute('href'))!, page.url()).href)
  expect(res.ok()).toBe(true)
  expect(res.headers()['content-type']).toMatch(/^text\/plain/)
  const text = await res.text()

  // Vue's code ships from its @vue/* packages; `vue` itself only re-exports them.
  for (const name of ['pdfjs-dist', 'pdf-lib', '@vue/runtime-dom', 'pinia', 'idb-keyval', 'workbox-window']) {
    expect(text, name).toMatch(new RegExp(`^  ${name} `, 'm'))
  }
  expect(text).toContain('standard_fonts/LICENSE_FOXIT')
  expect(text).not.toMatch(/quickjs/i)

  // Every Workbox module bundled into the service worker is listed, so the
  // fixed list in scripts/licenses.ts can't fall behind.
  const dist = join(import.meta.dirname, '..', '..', 'dist')
  const worker = readdirSync(dist)
    .filter((f) => /^(sw|workbox-.*)\.js$/.test(f))
    .map((f) => readFileSync(join(dist, f), 'utf8'))
    .join('\n')
  const modules = [...new Set([...worker.matchAll(/workbox:([a-z-]+):/g)].map((m) => m[1]))]
  expect(modules.length).toBeGreaterThan(0)
  for (const m of modules) expect(text, `workbox-${m}`).toMatch(new RegExp(`^  workbox-${m} `, 'm'))
})
