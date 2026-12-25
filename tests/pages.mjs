import { chromium } from 'playwright'
import { mkdir } from 'node:fs/promises'
import assert from 'node:assert/strict'

const browser = await chromium.launch()
try {
  const page = await browser.newPage()
  const errors = []
  page.on('pageerror', (e) => errors.push(e.message))
  const url = 'https://oleksgubanov.github.io/SpatialDock/'
  const response = await page.goto(url, { waitUntil: 'networkidle' })
  assert.equal(response.status(), 200)
  await page.getByRole('button', { name: 'Non-slicing' }).click()
  const panels = page.locator('.sd-area:visible')
  assert.equal(await panels.count(), 5)
  await panels.first().locator('[data-action=menu]').click()
  const items = page.getByRole('menuitem')
  assert.equal(await items.count(), 8)
  await mkdir('artifacts', { recursive: true })
  await page.screenshot({ path: 'artifacts/live.png' })
  await items.filter({ hasText: 'Разделить вертикально' }).click()
  assert.equal(await panels.count(), 6)
  await page.locator('#undo').click()
  assert.equal(await panels.count(), 5)
  assert.deepEqual(errors, [])
  console.log(response.status(), page.url(), await page.title(), 'Non-slicing → 6 → 5')
} finally {
  await browser.close()
}
