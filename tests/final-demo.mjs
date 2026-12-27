import assert from 'node:assert/strict'
export async function checkFinalDemo(page) {
  await page.locator('[data-name=Blocked]').click()
  await page.locator('#reset').click()
  const c = page.locator('section:visible > .sd-root > .sd-plane > [data-id=C]')
  const edge = c.locator('[data-edge=left]')
  async function drag(steps) {
    const r = await edge.boundingBox()
    const w = (await c.boundingBox()).width
    await edge.hover()
    await page.mouse.down()
    for (const [width, expected] of steps) {
      await page.mouse.move(r.x + r.width / 2 + w - width, r.y + r.height / 2)
      await page.evaluate(() => new Promise(requestAnimationFrame))
      assert.equal((await c.boundingBox()).width, expected)
      const ok = await c.locator('.sd-notch').evaluate((bar) => {
        const rect = bar.getBoundingClientRect(),
          path = bar.querySelector('.sd-path path')
        if (bar.hasAttribute('data-tile'))
          return bar.hasAttribute('data-align') && !!bar.querySelector('[data-unified]')
        for (const e of bar.querySelectorAll('.sd-icon')) {
          const q = e.getBoundingClientRect()
          for (const x of [q.left + 0.1, q.right - 0.1])
            for (const y of [q.top + 0.1, q.bottom - 0.1])
              if (!path.isPointInFill(new DOMPoint(x - rect.x, y - rect.y))) return false
        }
        return true
      })
      assert.ok(ok)
    }
  }
  await drag([
    [110, 110],
    [100, 100],
    [56, 56],
    [53, 53],
    [52, 36],
  ])
  await page.keyboard.press('Escape')
  await page.mouse.up()
  await page.locator('#settings').click()
  const snap = page.locator('[name=collapseSnapThreshold]')
  assert.equal(await snap.inputValue(), '16')
  await snap.fill('0')
  assert.ok(await page.locator('aside').isVisible())
  await page.locator('[data-name=Columns]').click()
  assert.ok(await page.locator('aside').isHidden())
  assert.equal(await page.locator('[data-name=Columns]').getAttribute('aria-pressed'), 'true')
  await page.locator('[data-name=Blocked]').click()
  await page.reload()
  await page.locator('#settings').click()
  assert.equal(await snap.inputValue(), '0')
  await snap.fill('20')
  await page.locator('#dismiss').click()
  await page.reload()
  assert.equal(await snap.inputValue(), '20')
  await drag([
    [57, 57],
    [56, 36],
    [57, 57],
    [56, 36],
  ])
  await page.mouse.up()
  assert.equal(await c.getAttribute('data-collapsed'), 'true')
  await page.locator('#undo').click()
  await page.locator('[data-name=Single]').click()
  await page.locator('#reset').click()
  await page.locator('.sd-area:visible [data-action=selector]').click()
  await page.locator('.sd-popup [data-content=geometry]').click()
  const editor = page.locator('.geometry-editor:visible')
  const extra = editor.locator('.geometry-extra')
  const control = page.locator('.sd-area:visible .sd-notch')
  for (const side of ['top', 'left']) {
    await page.locator('#settings').click()
    await page.locator('#bar [data-side=' + side + '][data-align=center]').click()
    await page.locator('#dismiss').click()
    await page.locator('.sd-area:visible .sd-notch[data-side=' + side + '][data-align=center]').waitFor()
    assert.equal(await extra.count(), 2)
    for (const box of await extra.all()) {
      const button = box.locator('button').first()
      await button.click()
      assert.equal(await button.getAttribute('aria-pressed'), 'true')
      await button.click()
    }
    const rb = await control.boundingBox(),
      overlay = await editor.locator('.geometry-occupied').boundingBox()
    assert.ok(Math.abs(rb.x - overlay.x) <= 1 && Math.abs(rb.y - overlay.y) <= 1)
    await control.locator('[data-action=menu]').click()
    await page.keyboard.press('Escape')
  }
  console.log(
    '26.8.4 Blocked contour, threshold 0/20, reload, reverse, undo, geometry editor and buttons on both axes',
  )
}
