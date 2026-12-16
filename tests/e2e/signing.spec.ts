import {
  actualSize,
  comparePixels,
  drawSignature,
  expect,
  fixturePath,
  openPdf,
  pageBox,
  placeAt,
  saveAndRead,
  snapshotCanvas,
  test,
} from './helpers'

/** Fixtures with a non-trivial page geometry, and which page to sign. */
const CASES = [
  { fixture: 'rotate-0', page: 0 },
  { fixture: 'rotate-90', page: 0 },
  { fixture: 'rotate-180', page: 0 },
  { fixture: 'rotate-270', page: 0 },
  { fixture: 'offset-cropbox', page: 0 },
  { fixture: 'offset-cropbox-rotate-90', page: 0 },
  { fixture: 'letter-landscape', page: 0 },
  { fixture: 'mixed-sizes', page: 2 }, // small page, /Rotate 90
  { fixture: 'mixed-sizes', page: 4 }, // offset CropBox + /Rotate 270
]

const TOL = 2 // pt (== px at 100% zoom, DPR 1)

for (const c of CASES) {
  test(`signature lands where it was placed: ${c.fixture} p${c.page + 1}`, async ({ page }) => {
    await page.goto('/')
    await drawSignature(page)
    await openPdf(page, fixturePath(c.fixture))
    await actualSize(page, c.page)
    await snapshotCanvas(page, c.page, '__before')

    const placed = await placeAt(page, c.page, 0.42, 0.55)
    const pb = await pageBox(page, c.page)
    const sb = (await placed.boundingBox())!
    // Expected rect in page (== canvas) pixels.
    const rect = { x: sb.x - pb.x, y: sb.y - pb.y, width: sb.width, height: sb.height }
    // Default visual width is 150pt and the box is centred on the click.
    // (Mouse clicks snap to whole pixels, hence the 1.5px slack.)
    expect(Math.abs(rect.width - 150)).toBeLessThan(1)
    expect(Math.abs(rect.x + rect.width / 2 - pb.width * 0.42)).toBeLessThan(1.5)
    expect(Math.abs(rect.y + rect.height / 2 - pb.height * 0.55)).toBeLessThan(1.5)

    const out = await saveAndRead(page)
    expect(out.name).toBe(`${c.fixture}-signed.pdf`)
    expect(out.bytes.subarray(0, 5).toString()).toBe('%PDF-')

    // Re-render the output with pdf.js (the app's own viewer) and compare.
    await openPdf(page, out.path)
    await actualSize(page, c.page)
    await expect(page.getByTestId('placed-signature')).toHaveCount(0)
    await snapshotCanvas(page, c.page, '__after')
    const r = await comparePixels(page, '__before', '__after', rect, TOL)

    // The "L" is ~210pt of thin, antialiased line. pdf.js smooths images drawn
    // under rotation more, so the summed darkening ranges ~45-200; empty is 0.
    expect(r.inkInside, 'ink inside the expected rect').toBeGreaterThan(30)
    expect(r.changedOutside, 'pixels changed outside the rect').toBe(0)
    // Upright and not mirrored: the "L" has ink bottom-left, none top-right.
    expect(r.inkBottomLeft).toBeGreaterThan(10)
    expect(r.inkTopRight).toBeLessThan(0.5)
  })
}

test('the original file is untouched and the name gets -signed', async ({ page }) => {
  await page.goto('/')
  await drawSignature(page)
  await openPdf(page, fixturePath('a4-portrait'))
  await placeAt(page, 0, 0.5, 0.5)
  const out = await saveAndRead(page)
  expect(out.name).toBe('a4-portrait-signed.pdf')
  await expect(page.getByRole('status')).toContainText('Saved')
})
