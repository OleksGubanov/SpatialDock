import { chromium } from 'playwright'
import { mkdir, readFile } from 'node:fs/promises'
import assert from 'node:assert/strict'

const browser = await chromium.launch(
  process.env.CHROMIUM ? { executablePath: process.env.CHROMIUM, args: ['--disable-gpu'] } : {},
)
try {
  const page = await browser.newPage()
  const errors = []
  page.on('pageerror', (e) => errors.push(e.message))
  const url = 'https://oleksgubanov.github.io/SpatialDock/'
  const response = await page.goto(url + '?check=' + Date.now(), { waitUntil: 'networkidle' })
  assert.equal(response.status(), 200)
  if (process.env.PUBLISHED_HTML) {
    const actual = await response.body()
    const published = await readFile(process.env.PUBLISHED_HTML)
    assert.ok(actual.equals(published), 'The live HTML differs from gh-pages/index.html')
    console.log('Live page matches gh-pages/index.html byte for byte', actual.length)
  }
  const meta = await page.locator('meta[name=spatialdock-version]').getAttribute('content')
  assert.equal(meta, '26.5.0')
  assert.equal(await page.locator('#algorithm').inputValue(), 'proportional')
  await page.getByRole('button', { name: 'Non-slicing' }).click()
  const panels = page.locator('.sd-area:visible')
  assert.equal(await panels.count(), 5)
  assert.equal(await panels.first().locator('[data-action=collapse]').count(), 0)
  await panels.first().locator('[data-action=menu]').click()
  const items = page.getByRole('menuitem')
  assert.equal(await items.count(), 9)
  assert.equal(await page.locator('.sd-popup .sd-style').count(), 1)
  await mkdir('artifacts', { recursive: true })
  await page.screenshot({ path: 'artifacts/live.png' })
  await items.filter({ hasText: 'Разделить вертикально' }).click()
  assert.equal(await panels.count(), 6)
  await page.locator('#undo').click()
  assert.equal(await panels.count(), 5)
  await panels.first().locator('[data-action=selector]').click()
  assert.equal(await page.locator('.sd-section').count(), 4)
  await page.locator('[data-content=flags]').click()
  assert.equal(await panels.first().locator('[data-action=selector]').getAttribute('title'), 'Отметки')
  await page.locator('[data-name=Chain]').click()
  const widths = () => panels.evaluateAll((nodes) => nodes.map((n) => n.offsetWidth))
  const before = await widths()
  assert.equal(before.length, 4)
  const edge = panels.first().locator('[data-edge=right]')
  const point = await edge.boundingBox()
  const shift = async () => {
    await edge.hover()
    await page.mouse.down()
    await page.mouse.move(point.x + point.width / 2 + 120, point.y + 110, { steps: 8 })
    const result = await widths()
    const hint = page.locator('.sd-plane:visible .sd-hint')
    const initially = await hint.getAttribute('data-algorithm')
    await page.keyboard.down('Shift')
    assert.notEqual(await hint.getAttribute('data-algorithm'), initially)
    assert.notDeepEqual(await widths(), result)
    await page.keyboard.up('Shift')
    assert.deepEqual(await widths(), result)
    await page.mouse.up()
    assert.deepEqual(await widths(), result)
    await page.locator('#undo').click()
    assert.deepEqual(await widths(), before)
    return result
  }
  const a = await shift()
  assert.ok(a[3] < before[3])
  await page.locator('#settings').click()
  await page.selectOption('#algorithm', 'sequential')
  await page.locator('#dismiss').click()
  const b = await shift()
  assert.equal(b[3], before[3])
  assert.equal(a[0], b[0])
  await page.locator('[data-name="T-junction"]').click()
  const start = await widths()
  await panels.first().locator('[data-action=grip]').hover()
  await page.mouse.down()
  await page.mouse.move(1270, 252, { steps: 9 })
  assert.equal(await page.locator('.sd-flight').count(), 1)
  assert.notDeepEqual(await widths(), start)
  await page.keyboard.press('Escape')
  await page.mouse.up()
  assert.deepEqual(await widths(), start)
  await page.locator('[data-name=Multi-area]').click()
  const plane = page.locator('.sd-plane:visible')
  const source = plane.locator('[data-id=D]')
  const initial = await widths()
  const box = await plane.boundingBox()
  await source.locator('[data-corner=tl]').hover()
  await page.mouse.down()
  await page.mouse.move(box.x + 70, box.y + 42, { steps: 10 })
  assert.equal((await source.boundingBox()).width, box.width)
  assert.equal(await panels.count(), 6)
  await page.screenshot({ path: 'artifacts/live-multi.png' })
  await page.mouse.up()
  assert.equal((await source.boundingBox()).width, box.width)
  await page.locator('#undo').click()
  assert.deepEqual(await widths(), initial)
  await page.locator('#settings').click()
  assert.equal(await page.locator('aside [name=id]').count(), 0)
  await page.locator('#preferences summary').filter({ hasText: 'Уголки' }).click()
  for (const style of ['integrated', 'double-stroke']) {
    await page.locator('#preferences [name=cornerStyle]').selectOption(style)
    await source.and(page.locator('[data-corner-style=' + style + ']')).waitFor()
  }
  await page.locator('#dismiss').click()
  await page.locator('[data-name=Columns]').click()
  const columns = await widths()
  assert.equal(columns.length, 2)
  const toggle = async () => {
    await panels.first().locator('[data-action=menu]').click()
    await page.locator('.sd-popup [data-action=collapse]').click()
  }
  await toggle()
  const full = columns[0] + columns[1]
  assert.deepEqual(await widths(), [full, full])
  await page.reload()
  await panels.first().waitFor()
  assert.equal(await panels.first().getAttribute('data-corner-style'), 'double-stroke')
  assert.equal(await panels.first().getAttribute('data-collapsed'), 'true')
  assert.deepEqual(await widths(), [full, full])
  await toggle()
  assert.deepEqual(await widths(), columns)
  assert.deepEqual(errors, [])
  console.log(
    response.status(),
    page.url(),
    await page.title(),
    'Non-slicing → 6 → 5, picker, Proportional / Sequential, live rollback, Double Stroke and collapse across reload',
  )
} finally {
  await browser.close()
}
