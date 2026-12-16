import { drawSignature, expect, fixturePath, openPdf, placeAt, saveAndRead, test } from './helpers'

test('an encrypted PDF shows a clear message and does not open', async ({ page }) => {
  await page.goto('/')
  const chooser = page.waitForEvent('filechooser')
  await page.getByRole('button', { name: 'Open a PDF', exact: true }).click()
  await (await chooser).setFiles(fixturePath('encrypted'))
  await expect(page.getByRole('alert')).toContainText("This PDF is protected and can't be signed here.")
  await expect(page.getByTestId('viewer')).toHaveCount(0)
})

test('a file that is not a PDF is rejected in plain language', async ({ page }) => {
  await page.goto('/')
  const chooser = page.waitForEvent('filechooser')
  await page.getByRole('button', { name: 'Open a PDF', exact: true }).click()
  await (await chooser).setFiles({ name: 'notes.pdf', mimeType: 'application/pdf', buffer: Buffer.from('hello') })
  await expect(page.getByRole('alert')).toContainText("couldn't be read as a PDF")
})

test('saving an already digitally signed PDF warns first, and can continue', async ({ page }) => {
  await page.goto('/')
  await drawSignature(page)
  await openPdf(page, fixturePath('signed'))
  await placeAt(page, 0, 0.5, 0.5)

  await page.getByRole('button', { name: /Save signed copy/ }).click()
  const dialog = page.getByRole('dialog', { name: 'This PDF is digitally signed' })
  await expect(dialog).toContainText('invalidate the existing digital signatures')
  await dialog.getByRole('button', { name: 'Cancel' }).click()
  await expect(dialog).toBeHidden()

  const out = await (async () => {
    const p = saveAndRead(page)
    await page.getByRole('dialog').getByRole('button', { name: 'Save anyway' }).click()
    return p
  })()
  expect(out.name).toBe('signed-signed.pdf')
})

test('a 300-page PDF only keeps canvases near the viewport', async ({ page }) => {
  await page.goto('/')
  await openPdf(page, fixturePath('pages-300'))
  await expect(page.locator('.page')).toHaveCount(300)

  const viewer = page.getByTestId('viewer')
  const stats = async () =>
    page.evaluate(() => {
      const canvases = [...document.querySelectorAll<HTMLCanvasElement>('.page canvas')]
      return { count: canvases.length, pixels: canvases.reduce((n, c) => n + c.width * c.height, 0) }
    })

  let maxCount = 0
  let maxPixels = 0
  // Scroll through the whole document in big steps.
  for (let i = 0; i < 40; i++) {
    await viewer.evaluate((el) => el.scrollBy(0, el.clientHeight * 2))
    await page.waitForTimeout(60)
    const s = await stats()
    maxCount = Math.max(maxCount, s.count)
    maxPixels = Math.max(maxPixels, s.pixels)
  }
  await viewer.evaluate((el) => (el.scrollTop = el.scrollHeight))
  const last = page.locator('.page[data-page-index="299"]')
  await expect(last).toHaveAttribute('data-rendered', 'true')
  await expect(page.locator('.toolbar .pages')).toHaveText('300 / 300')

  // Near the viewport = visible area +/- one screen: a handful of pages.
  expect(maxCount).toBeLessThanOrEqual(12)
  // Bounded memory: never more than ~12 A4 pages' worth of pixels.
  expect(maxPixels).toBeLessThan(12 * 1300 * 1840)
  expect((await stats()).count).toBeLessThanOrEqual(12)
})

test('dropping a PDF onto the window opens it', async ({ page }) => {
  await page.goto('/')
  const bytes = [...(await import('node:fs')).readFileSync(fixturePath('a4-portrait'))]
  await page.evaluate((data) => {
    const file = new File([new Uint8Array(data)], 'dropped.pdf', { type: 'application/pdf' })
    const dt = new DataTransfer()
    dt.items.add(file)
    window.dispatchEvent(new DragEvent('dragover', { dataTransfer: dt, cancelable: true }))
    window.dispatchEvent(new DragEvent('drop', { dataTransfer: dt, cancelable: true }))
  }, bytes)
  await expect(page.locator('.toolbar .name')).toHaveText('dropped.pdf')
  await expect(page.locator('.page')).toHaveCount(2)
})
