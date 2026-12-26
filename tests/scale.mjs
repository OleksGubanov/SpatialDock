import assert from 'node:assert/strict'
import { pathToFileURL } from 'node:url'
export async function scale(browser) {
  for (const factor of [1.25, 2]) {
    const context = await browser.newContext({
      viewport: { width: 900, height: 600 },
      deviceScaleFactor: factor,
    })
    const p = await context.newPage()
    const errors = []
    p.on('pageerror', (e) => errors.push(e.message))
    p.setDefaultTimeout(5000)
    await p.goto(pathToFileURL('site/index.html').href)
    await p.locator('[data-name="T-junction"]').click()
    assert.equal(await p.evaluate(() => devicePixelRatio), factor)
    const plane = p.locator('.sd-plane:visible')
    const a = plane.locator('[data-id=A]')
    const b = plane.locator('[data-id=B]')
    const edge = a.locator('[data-edge=right]')
    await edge.hover()
    const line = await plane.locator('.sd-line').boundingBox()
    assert.equal(line.height, (await plane.boundingBox()).height)
    await p.mouse.down()
    await p.mouse.move(line.x + 83, line.y + 110, { steps: 6 })
    await p.mouse.up()
    assert.equal(
      (await a.boundingBox()).width + (await b.boundingBox()).width,
      (await plane.boundingBox()).width,
    )
    const menu = b.locator('[data-action=menu]')
    for (const side of ['left', 'right', 'bottom', 'top']) {
      await menu.click()
      const popup = p.locator('.sd-popup')
      await popup.locator('[name=side]').selectOption(side)
      await popup.locator('[data-action=applyControl]').click()
      await b.locator('[data-action=selector]').click()
      const r = await popup.boundingBox()
      assert.ok(r.x >= 0 && r.y >= 0 && r.x + r.width <= 900 && r.y + r.height <= 600)
      await popup.locator('[data-content=flags]').click({ button: 'right' })
      await b.locator('[data-action=selector]').click()
      await popup.locator('[data-content=notes]').click()
      assert.equal(await b.locator('[data-action=selector]').getAttribute('title'), 'Заметки')
    }
    await p.screenshot({ path: 'artifacts/scale-' + factor + '.png' })
    await context.close()
    assert.deepEqual(errors, [])
  }
  console.log('A01 A08 A11 device scale 125% and 200%, four picker sides')
}
