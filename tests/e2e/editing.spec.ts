import { drawSignature, expect, fixturePath, openPdf, placeAt, actualSize, test } from './helpers'
import type { Locator, Page } from '@playwright/test'

async function box(l: Locator) {
  return (await l.boundingBox())!
}

async function setup(page: Page) {
  await page.goto('/')
  await drawSignature(page)
  await openPdf(page, fixturePath('rotate-90'))
  await actualSize(page)
  return placeAt(page, 0, 0.4, 0.4)
}

test('drag, undo and redo', async ({ page }) => {
  const sig = await setup(page)
  const b0 = await box(sig)
  await page.mouse.move(b0.x + b0.width / 2, b0.y + b0.height / 2)
  await page.mouse.down()
  await page.mouse.move(b0.x + b0.width / 2 + 80, b0.y + b0.height / 2 + 40, { steps: 8 })
  await page.mouse.up()
  const b1 = await box(sig)
  expect(b1.x - b0.x).toBeCloseTo(80, 0)
  expect(b1.y - b0.y).toBeCloseTo(40, 0)

  await page.keyboard.press('ControlOrMeta+z')
  expect((await box(sig)).x).toBeCloseTo(b0.x, 0)
  await page.keyboard.press('ControlOrMeta+Shift+z')
  expect((await box(sig)).x).toBeCloseTo(b1.x, 0)

  // Undo the placement itself, then redo it.
  await page.getByRole('button', { name: 'Undo', exact: true }).click()
  await page.getByRole('button', { name: 'Undo', exact: true }).click()
  await expect(page.getByTestId('placed-signature')).toHaveCount(0)
  await page.getByRole('button', { name: 'Redo', exact: true }).click()
  await expect(page.getByTestId('placed-signature')).toHaveCount(1)
})

test('corner resize keeps the aspect ratio', async ({ page }) => {
  const sig = await setup(page)
  const b0 = await box(sig)
  const handle = sig.locator('.handle.se')
  const h = await box(handle)
  await page.mouse.move(h.x + h.width / 2, h.y + h.height / 2)
  await page.mouse.down()
  await page.mouse.move(h.x + h.width / 2 + 90, h.y + h.height / 2 + 10, { steps: 8 })
  await page.mouse.up()
  const b1 = await box(sig)
  expect(b1.width).toBeGreaterThan(b0.width + 30)
  expect(b1.width / b1.height).toBeCloseTo(b0.width / b0.height, 1)
  expect(b1.x).toBeCloseTo(b0.x, 0) // nw corner anchored
  expect(b1.y).toBeCloseTo(b0.y, 0)
})

test('keyboard: arrows nudge 1pt, Shift 10pt, Delete removes', async ({ page }) => {
  const sig = await setup(page)
  await expect(sig).toBeFocused()
  const b0 = await box(sig)
  await page.keyboard.press('ArrowRight')
  await page.keyboard.press('ArrowRight')
  expect((await box(sig)).x - b0.x).toBeCloseTo(2, 0)
  await page.keyboard.press('Shift+ArrowDown')
  expect((await box(sig)).y - b0.y).toBeCloseTo(10, 0)

  // Quick nudges share one undo step.
  await page.keyboard.press('ControlOrMeta+z')
  expect((await box(sig)).x).toBeCloseTo(b0.x, 0)
  expect((await box(sig)).y).toBeCloseTo(b0.y, 0)

  await sig.focus()
  await page.keyboard.press('Delete')
  await expect(page.getByTestId('placed-signature')).toHaveCount(0)
})

test('keyboard focus can reach a placed signature with Tab', async ({ page }) => {
  await setup(page)
  await page.getByTestId('viewer').click({ position: { x: 5, y: 5 } }) // deselect
  await page.getByRole('button', { name: 'Fit width' }).focus()
  let found = false
  for (let i = 0; i < 25 && !found; i++) {
    await page.keyboard.press('Tab')
    found = await page.evaluate(() => document.activeElement?.getAttribute('data-testid') === 'placed-signature')
  }
  expect(found).toBe(true)
})

test('duplicate and delete from the action bar', async ({ page }) => {
  await setup(page)
  await page.getByRole('button', { name: 'Duplicate signature', exact: true }).click()
  const all = page.getByTestId('placed-signature')
  await expect(all).toHaveCount(2)
  const [a, b] = [await box(all.nth(0)), await box(all.nth(1))]
  expect(b.x - a.x).toBeCloseTo(14, 0)
  await page.getByRole('button', { name: 'Delete signature', exact: true }).click()
  await expect(page.getByTestId('placed-signature')).toHaveCount(1)
})

test('placements stay put across zoom levels', async ({ page }) => {
  const sig = await setup(page)
  const pageEl = page.locator('.page[data-page-index="0"]')
  const rel = async () => {
    const [p, s] = [await box(pageEl), await box(sig)]
    return { x: (s.x - p.x) / p.width, y: (s.y - p.y) / p.height, w: s.width / p.width }
  }
  const r0 = await rel()
  for (const name of ['Zoom in', 'Zoom in', 'Zoom out', 'Zoom out', 'Zoom out', 'Fit width']) {
    await page.getByRole('button', { name, exact: true }).click()
    const r = await rel()
    expect(r.x).toBeCloseTo(r0.x, 3)
    expect(r.y).toBeCloseTo(r0.y, 3)
    expect(r.w).toBeCloseTo(r0.w, 3)
  }
})
