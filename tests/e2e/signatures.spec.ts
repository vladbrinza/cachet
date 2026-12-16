import type { Page } from '@playwright/test'
import { drawSignature, expect, test } from './helpers'

test('library: limit of 5, persistence, rename, reorder, delete', async ({ page }) => {
  await page.goto('/')
  for (let i = 0; i < 5; i++) await drawSignature(page)
  await expect(page.getByRole('heading', { name: /Signatures 5\/5/ })).toBeVisible()

  const newBtn = page.getByRole('button', { name: 'New', exact: true })
  await expect(newBtn).toBeDisabled()
  await expect(page.getByText('You can keep up to 5 signatures. Delete one to add another.')).toBeVisible()

  // Persisted in IndexedDB across reloads.
  await page.reload()
  await expect(page.getByRole('heading', { name: /Signatures 5\/5/ })).toBeVisible()
  const names = page.locator('.sig-name')
  await expect(names).toHaveText(['Signature 1', 'Signature 2', 'Signature 3', 'Signature 4', 'Signature 5'])

  // Rename.
  await page.getByRole('button', { name: 'Rename Signature 2' }).click()
  await page.keyboard.press('ControlOrMeta+a')
  await page.keyboard.type('Initials')
  await page.keyboard.press('Enter')
  await expect(names.nth(1)).toHaveText('Initials')

  // Reorder.
  await page.getByRole('button', { name: 'Move Initials up' }).click()
  await expect(names.first()).toHaveText('Initials')

  // Delete re-enables "New".
  await page.getByRole('button', { name: 'Delete Signature 5' }).click()
  await page.getByRole('dialog').getByRole('button', { name: 'Delete' }).click()
  await expect(newBtn).toBeEnabled()

  await page.reload()
  await expect(names).toHaveText(['Initials', 'Signature 1', 'Signature 3', 'Signature 4'])
})

/** Replace navigator.storage's persistence API; counts calls in window.persistCalls. */
async function stubPersist(page: Page, grant: boolean) {
  await page.addInitScript((grant) => {
    const w = window as unknown as { persistCalls: number }
    w.persistCalls = 0
    navigator.storage.persisted = async () => false
    navigator.storage.persist = async () => (w.persistCalls++, grant)
  }, grant)
  return () => page.evaluate(() => (window as unknown as { persistCalls: number }).persistCalls)
}

test('saving a signature asks for persistent storage', async ({ page }) => {
  const calls = await stubPersist(page, true)
  await page.goto('/')
  await expect(page.getByRole('heading', { name: /Signatures 0\/5/ })).toBeVisible()
  expect(await calls()).toBe(0) // nothing to keep yet

  await drawSignature(page)
  await expect.poll(calls).toBe(1)

  // Asked again on load, since the browser may decide differently now.
  await page.reload()
  await expect(page.getByRole('heading', { name: /Signatures 1\/5/ })).toBeVisible()
  await expect.poll(calls).toBe(1)
  await expect(page.getByTestId('storage-at-risk')).toBeHidden()
})

test('warns when the browser refuses persistent storage', async ({ page }) => {
  const calls = await stubPersist(page, false)
  const warning = page.getByTestId('storage-at-risk')
  await page.goto('/')
  await expect(page.getByRole('heading', { name: /Signatures 0\/5/ })).toBeVisible()
  await expect(warning).toBeHidden()

  await drawSignature(page)
  await expect(warning).toBeVisible()
  await expect(warning).toContainText('may delete them')

  await page.reload()
  await expect.poll(calls).toBe(1)
  await expect(warning).toBeVisible()

  // Nothing left to lose, so no warning.
  await page.getByRole('button', { name: 'Delete Signature 1' }).click()
  await page.getByRole('dialog').getByRole('button', { name: 'Delete' }).click()
  await expect(warning).toBeHidden()
})

test('signature pad: colour choice, clear and cancel', async ({ page }) => {
  await page.goto('/')
  await page.getByRole('button', { name: 'New', exact: true }).click()
  const save = page.getByRole('button', { name: 'Save signature' })
  await expect(save).toBeDisabled()
  await page.getByText('Dark blue').click()
  await expect(page.getByRole('radio', { name: 'Dark blue' })).toBeChecked()
  const c = (await page.getByTestId('signature-canvas').boundingBox())!
  await page.mouse.move(c.x + 50, c.y + 50)
  await page.mouse.down()
  await page.mouse.move(c.x + 200, c.y + 90, { steps: 10 })
  await page.mouse.up()
  await expect(save).toBeEnabled()
  await page.getByRole('button', { name: 'Clear' }).click()
  await expect(save).toBeDisabled()
  await page.keyboard.press('Escape')
  await expect(page.getByRole('dialog')).toBeHidden()
  await expect(page.getByRole('heading', { name: /Signatures 0\/5/ })).toBeVisible()
})
