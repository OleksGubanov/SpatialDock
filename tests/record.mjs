import { chromium } from 'playwright'
import assert from 'node:assert/strict'
import { mkdir, rm, stat } from 'node:fs/promises'
import { pathToFileURL } from 'node:url'

// Real Chromium video. The small ring follows actual pointer events because a
// headless browser's native OS cursor is absent from its recorded surface.
const browser = await chromium.launch(
  process.env.CHROMIUM ? { executablePath: process.env.CHROMIUM, args: ['--disable-gpu'] } : {},
)
const dir = 'artifacts/record'
await mkdir(dir, { recursive: true })
try {
  const size = { width: 1120, height: 680 }
  const context = await browser.newContext({ viewport: size, recordVideo: { dir, size } })
  const p = await context.newPage()
  const video = p.video()
  p.setDefaultTimeout(5000)
  const errors = []
  p.on('pageerror', (e) => errors.push(e.message))
  await p.goto(pathToFileURL('site/index.html').href)
  await p.locator('[data-name="T-junction"]').click()
  const dock = p.locator('section:visible>.sd-root>.sd-plane>.sd-area[data-id=B]')
  const select = dock.locator('[data-action=selector]')
  for (const [id, button] of [
    ['flags', 'right'],
    ['notes', 'right'],
    ['map', 'left'],
  ]) {
    await select.click()
    await p.locator('.sd-popup [data-content=' + id + ']').click({ button })
  }
  await p.evaluate(() => {
    const ring = document.createElement('div')
    ring.style.cssText =
      'position:fixed;z-index:2147483647;border:2px solid white;width:14px;height:14px;box-shadow:0 0 0 1px #141b25;border-radius:50%;pointer-events:none;transform:translate(-50%,-50%)'
    document.body.append(ring)
    for (const name of ['pointerdown', 'pointermove', 'pointerup'])
      document.addEventListener(
        name,
        (e) => {
          Object.assign(ring.style, {
            left: e.clientX + 'px',
            top: e.clientY + 'px',
            background: e.buttons ? '#60d7ff88' : 'transparent',
          })
        },
        true,
      )
  })
  const snapshot = () => p.evaluate(() => localStorage.getItem('spatialdock.1.T-junction'))
  const before = await snapshot()
  const geom = () => dock.evaluate((n) => [n.offsetLeft, n.offsetTop, n.offsetWidth, n.offsetHeight])
  const original = await geom()
  const start = async () => {
    const r = await dock.locator('[data-action=grip]').boundingBox()
    await p.mouse.move(r.x + r.width / 2, r.y + r.height / 2, { steps: 10 })
    await p.mouse.down()
    await p.mouse.move(856, 26, { steps: 12 })
    await p.locator('[data-flight=away]').waitFor()
    await p.waitForTimeout(440)
    await p.mouse.move(278, 140, { steps: 27 })
    await p.locator('[data-flight=inserted]').waitFor()
    await p.waitForTimeout(450)
    const one = await geom()
    await p.mouse.move(78, 343, { steps: 24 })
    await p.waitForTimeout(520)
    assert.notDeepEqual(await geom(), one)
    assert.equal(await snapshot(), before)
    assert.equal(await p.locator('.sd-flight [data-action=select]').count(), 2)
  }
  await start()
  await p.keyboard.press('Escape')
  await p.mouse.up()
  assert.deepEqual(await geom(), original)
  assert.equal(await snapshot(), before)
  await p.waitForTimeout(760)
  await start()
  const last = await geom()
  await p.mouse.up()
  assert.deepEqual(await geom(), last)
  assert.notEqual(await snapshot(), before)
  await p.waitForTimeout(700)
  await p.locator('#undo').click()
  assert.deepEqual(await geom(), original)
  await p.waitForTimeout(490)
  await p.locator('#redo').click()
  assert.deepEqual(await geom(), last)
  await p.waitForTimeout(650)
  await p.locator('[data-name=Multi-area]').click()
  const plane = p.locator('.sd-plane:visible')
  const d = plane.locator('[data-id=D]')
  const r = await plane.boundingBox()
  await d.locator('[data-corner=tl]').hover()
  await p.mouse.down()
  for (const u of [0.44, 0.13, 0.49, 0.09]) {
    await p.mouse.move(r.x + u * r.width, r.y + 45, { steps: 14 })
    await p.waitForTimeout(325)
  }
  await p.mouse.up()
  assert.equal((await d.boundingBox()).width, r.width)
  await p.waitForTimeout(450)
  await p.locator('#undo').click()
  await p.waitForTimeout(550)
  assert.deepEqual(errors, [])
  await context.close()
  await video.saveAs('artifacts/live-drag.webm')
  assert.ok((await stat('artifacts/live-drag.webm')).size > 5000)
  await rm(dir, { recursive: true, force: true })
  console.log('A04–06 recorded extraction, target changes, Escape, confirmed drop, undo and redo')
} finally {
  await browser.close()
}
