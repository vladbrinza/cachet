import { test as base, expect, type Page } from '@playwright/test'
import { join } from 'node:path'
import { readFile } from 'node:fs/promises'

export const FIXTURES = join(import.meta.dirname, '..', 'fixtures')
export const fixturePath = (name: string) => join(FIXTURES, `${name}.pdf`)

export type Box = { x: number; y: number; width: number; height: number }

/**
 * Test fixture that:
 * - removes the File System Access save picker, so saving falls back to a
 *   normal download that Playwright can capture;
 * - records every request and fails the test if anything leaves the origin.
 */
export const test = base.extend<{ networkGuard: void }>({
  networkGuard: [
    async ({ page, baseURL }, use) => {
      await page.addInitScript(() => {
        delete (Window.prototype as unknown as Record<string, unknown>).showSaveFilePicker
        delete (window as unknown as Record<string, unknown>).showSaveFilePicker
      })
      const foreign: string[] = []
      const origin = new URL(baseURL!).origin
      page.on('request', (r) => {
        const u = r.url()
        if (u.startsWith('blob:') || u.startsWith('data:')) return
        if (new URL(u).origin !== origin) foreign.push(u)
      })
      await use()
      expect(foreign, 'requests to other origins').toEqual([])
    },
    { auto: true },
  ],
})
export { expect }

/** Draw an "L": a vertical stroke down the left, then along the bottom. */
export async function drawSignature(page: Page) {
  await page.getByRole('button', { name: 'New', exact: true }).click()
  const canvas = page.getByTestId('signature-canvas')
  const box = (await canvas.boundingBox())!
  const x0 = box.x + box.width * 0.2
  const x1 = box.x + box.width * 0.8
  const y0 = box.y + box.height * 0.15
  const y1 = box.y + box.height * 0.75
  await page.mouse.move(x0, y0)
  await page.mouse.down()
  await page.mouse.move(x0, y1, { steps: 12 })
  await page.mouse.move(x1, y1, { steps: 20 })
  await page.mouse.up()
  await page.getByRole('button', { name: 'Save signature' }).click()
  await expect(page.getByRole('dialog')).toBeHidden()
}

export async function openPdf(page: Page, file: string) {
  const viewer = page.getByTestId('viewer')
  const prev = (await viewer.count()) ? await viewer.getAttribute('data-doc') : null
  const chooser = page.waitForEvent('filechooser')
  await page.getByRole('button', { name: /^Open/ }).first().click()
  await (await chooser).setFiles(file)
  if (prev !== null) await expect(viewer).not.toHaveAttribute('data-doc', prev)
  // The viewer has mounted and done its initial fit-width once page 1 is drawn.
  await expect(page.locator('.page[data-page-index="0"]')).toHaveAttribute('data-rendered', 'true')
}

/** Set zoom to 100% and wait until the page canvas is rendered at that scale. */
export async function actualSize(page: Page, pageIndex = 0) {
  await page.getByTestId('zoom-label').click()
  await expect(page.getByTestId('zoom-label')).toHaveText('100%')
  const el = page.locator(`.page[data-page-index="${pageIndex}"]`)
  await el.scrollIntoViewIfNeeded()
  await expect(el).toHaveAttribute('data-rendered', 'true')
}

export async function pageBox(page: Page, pageIndex: number): Promise<Box> {
  return (await page.locator(`.page[data-page-index="${pageIndex}"]`).boundingBox())!
}

/** Arm the first saved signature and click at (fx, fy) of the page box. */
export async function placeAt(page: Page, pageIndex: number, fx: number, fy: number) {
  await page.getByRole('button', { name: /^Place / }).first().click()
  const pb = await pageBox(page, pageIndex)
  await page.mouse.click(pb.x + pb.width * fx, pb.y + pb.height * fy)
  const placed = page.getByTestId('placed-signature').last()
  await expect(placed).toBeVisible()
  return placed
}

export async function saveAndRead(page: Page): Promise<{ name: string; path: string; bytes: Buffer }> {
  const dl = page.waitForEvent('download')
  await page.getByRole('button', { name: /Save signed copy/ }).click()
  const d = await dl
  const path = join(FIXTURES, '..', '..', 'test-results', `out-${Date.now()}-${Math.random().toString(36).slice(2)}.pdf`)
  await d.saveAs(path)
  return { name: d.suggestedFilename(), path, bytes: await readFile(path) }
}

/** Keep a copy of a page canvas's pixels in the page under `key`. */
export async function snapshotCanvas(page: Page, pageIndex: number, key: string) {
  await page.evaluate(
    ([i, k]) => {
      const c = document.querySelector<HTMLCanvasElement>(`.page[data-page-index="${i}"] canvas`)!
      const ctx = c.getContext('2d')!
      ;(window as unknown as Record<string, ImageData>)[k!] = ctx.getImageData(0, 0, c.width, c.height)
    },
    [pageIndex, key] as const,
  )
}

export type PixelReport = {
  inkInside: number
  changedOutside: number
  maxDiffOutside: number
  inkTopRight: number
  inkBottomLeft: number
}

/** Compare two stored snapshots around an expected rectangle (canvas px). */
export async function comparePixels(page: Page, before: string, after: string, rect: Box, tol: number) {
  return page.evaluate(
    ({ before, after, rect, tol }) => {
      const w = window as unknown as Record<string, ImageData>
      const a = w[before]!
      const b = w[after]!
      if (a.width !== b.width || a.height !== b.height) throw new Error('canvas size differs')
      const r: PixelReport = { inkInside: 0, changedOutside: 0, maxDiffOutside: 0, inkTopRight: 0, inkBottomLeft: 0 }
      const inner = { x0: rect.x + tol, y0: rect.y + tol, x1: rect.x + rect.width - tol, y1: rect.y + rect.height - tol }
      const outer = { x0: rect.x - tol, y0: rect.y - tol, x1: rect.x + rect.width + tol, y1: rect.y + rect.height + tol }
      const mx = rect.x + rect.width / 2
      const my = rect.y + rect.height / 2
      for (let y = 0; y < b.height; y++) {
        for (let x = 0; x < b.width; x++) {
          const i = (y * b.width + x) * 4
          const lumaA = 0.299 * a.data[i]! + 0.587 * a.data[i + 1]! + 0.114 * a.data[i + 2]!
          const lumaB = 0.299 * b.data[i]! + 0.587 * b.data[i + 1]! + 0.114 * b.data[i + 2]!
          // Ink "mass": how much darker the pixel got (0..1). Summing it is
          // independent of how a thin line falls on the pixel grid.
          const ink = Math.max(0, lumaA - lumaB) / 255
          const px = x + 0.5
          const py = y + 0.5
          const inInner = px >= inner.x0 && px <= inner.x1 && py >= inner.y0 && py <= inner.y1
          const inOuter = px >= outer.x0 && px <= outer.x1 && py >= outer.y0 && py <= outer.y1
          if (inInner) {
            r.inkInside += ink
            if (px > mx && py < my) r.inkTopRight += ink
            if (px < mx && py > my) r.inkBottomLeft += ink
          }
          if (!inOuter) {
            const d = Math.max(
              Math.abs(a.data[i]! - b.data[i]!),
              Math.abs(a.data[i + 1]! - b.data[i + 1]!),
              Math.abs(a.data[i + 2]! - b.data[i + 2]!),
            )
            if (d > 0) r.changedOutside++
            if (d > r.maxDiffOutside) r.maxDiffOutside = d
          }
        }
      }
      return r
    },
    { before, after, rect, tol },
  )
}
