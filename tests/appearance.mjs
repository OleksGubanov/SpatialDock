import assert from 'node:assert/strict'

export async function globalStyles(p, use, exec, begin, shot) {
  await use({ width: 940, height: 650, layout: 'T-junction' })
  const panel = (id) => p.locator('.sd-area[data-id=' + id + ']')
  const first = panel('A')
  const actions = () =>
    first.locator('.sd-controls>button').evaluateAll((nodes) => nodes.map((n) => n.dataset.action))
  const set = async (config) => p.evaluate((c) => window.renderer.setAppearance(c), config)
  await p.evaluate(() => window.renderer.setShowCollapse(true))
  assert.deepEqual(await actions(), ['grip', 'selector', 'collapse', 'menu'])
  await p.evaluate(() => window.renderer.setShowCollapse(false))
  assert.deepEqual(await actions(), ['grip', 'selector', 'menu'])
  const menu = async () => first.locator('[data-action=menu]').click()
  await p.evaluate(() => renderer.setControllerStyle({ order: 'reverse' }))
  await menu()
  const popup = p.locator('.sd-popup')
  const left = await popup.locator('.sd-actions').boundingBox()
  const right = await popup.locator('.sd-style').boundingBox()
  assert.ok(right.x > left.x + left.width)
  assert.equal(await popup.getByRole('menuitem').count(), 10)
  assert.equal(await popup.locator('[name=side],[name=align],[name=display],[name=order]').count(), 0)
  await popup.locator('[data-state=expanded] [data-side=left]').first().click()
  assert.equal(
    await popup
      .locator('[name=radius],[name=border],[name=vertical],[name=strip],[data-action=applyControl]')
      .count(),
    0,
  )
  assert.equal(await first.locator('.sd-notch').getAttribute('data-side'), 'left')
  await p.keyboard.press('Escape')
  assert.deepEqual(await actions(), ['menu', 'selector', 'grip'])
  const radius = (loc) => loc.locator('.sd-frame').evaluate((n) => getComputedStyle(n).borderRadius)
  assert.equal(await radius(first), '3px')
  assert.equal(await radius(panel('B')), '3px')
  assert.equal(await first.locator('.sd-notch').getAttribute('data-side'), 'left')
  assert.equal(await panel('B').locator('.sd-notch').getAttribute('data-side'), 'top')
  await menu()
  await popup.locator('[data-action=collapseVertical]').click()
  assert.equal(await first.getAttribute('data-collapsed'), 'true')
  await set({
    sizes: {
      strip: 58,
      gutter: 8,
      border: 2,
      radius: 12,
      notchDepth: 42,
      notchRadius: 8,
      corner: 11,
      cornerHit: 18,
      edgeHit: 13,
    },
  })
  assert.equal((await first.boundingBox()).width, 58)
  await menu()
  assert.equal(await popup.locator('[data-action=collapse]').innerText(), 'Развернуть док')
  await popup.locator('[data-action=collapse]').click()
  await menu()
  await popup.locator('[data-action=resetControl]').click()
  assert.equal(await first.locator('.sd-notch').getAttribute('data-side'), 'top')
  await p.keyboard.press('Escape')
  assert.equal(await radius(first), '12px')
  const sizes = await first.evaluate((n) => {
    const frame = n.querySelector('.sd-frame')
    return [
      getComputedStyle(frame).borderRadius,
      frame.offsetLeft,
      n.querySelector('.sd-notch').offsetHeight,
      n.querySelector('.sd-corner').offsetWidth,
      n.querySelector('.sd-edge').offsetWidth,
    ]
  })
  assert.deepEqual(sizes, ['12px', 4, 42, 18, 13])
  const edge = panel('B').locator('[data-edge=left]')
  await edge.hover()
  const line = p.locator('.sd-line')
  assert.equal((await line.boundingBox()).height, 650)
  assert.equal((await line.boundingBox()).width, 3)
  await shot('connected-edge')
  await p.mouse.move(700, 90)
  assert.equal(await line.count(), 0)
  const effects = {}
  for (const [i, key] of ['resize', 'move', 'split', 'join'].entries()) {
    effects[key] = {
      outline: true,
      fill: true,
      outlineColor: [5, 42, 97 + i, 0.5],
      fillColor: [10, 120 + i, 140, 0.25],
      strokeWidth: i + 2,
    }
  }
  await set({ effects })
  const before = await p.evaluate(() => core.serialize())
  const steps = [
    [edge, [530, 160], 'resize'],
    [first.locator('[data-action=grip]'), [720, 210], 'move'],
    [first.locator('[data-corner=tl]'), [26, 180], 'split'],
    [first.locator('[data-corner=tr]'), [700, 90], 'join'],
  ]
  for (const [i, [source, target, key]] of steps.entries()) {
    await begin(source, target)
    const box = p.locator('.sd-preview:not(.sd-line)[data-operation=' + key + ']').first()
    const bg = await box.evaluate((node) => getComputedStyle(node).backgroundColor)
    assert.equal(bg, 'rgba(10, ' + (120 + i) + ', 140, 0.25)')
    const stroke = await (i === 0 ? line : box).evaluate((node, isLine) => {
      const css = getComputedStyle(node)
      return isLine ? [css.width, css.backgroundColor] : [css.borderTopWidth, css.borderTopColor]
    }, i === 0)
    assert.deepEqual(stroke, [i + 2 + 'px', 'rgba(5, 42, ' + (97 + i) + ', 0.5)'])
    assert.equal(await p.evaluate(() => core.serialize()), before)
    await p.keyboard.press('Escape')
    await p.mouse.up()
  }
  await set({ effects: { split: { outline: false, fill: false } } })
  await begin(steps[2][0], steps[2][1])
  const colors = await p
    .locator('.sd-preview')
    .first()
    .evaluate((node) => [getComputedStyle(node).backgroundColor, getComputedStyle(node).borderTopColor])
  assert.deepEqual(colors, Array(2).fill('rgba(0, 0, 0, 0)'))
  await p.keyboard.press('Escape')
  await p.mouse.up()
  await exec({ type: 'focus', id: 'A' })
  assert.equal(
    await p.evaluate(() => core.execute({ type: 'split', id: 'A', newId: 'Z', side: 'bottom' }).ok),
    false,
  )
  await p.locator('.sd-exit').click()
  console.log('A01 A03 A09 A10 through line, optional button, local actions, RGBA and operation styles')
}

export async function themeControls(p, panel, action, shot) {
  await p.locator('#settings').click()
  const group = p.locator('#preferences')
  const collapse = group.locator('[name=showCollapse]')
  await collapse.uncheck()
  await action(panel('A'), 'collapse').waitFor({ state: 'detached' })
  assert.equal(await action(panel('A'), 'collapse').count(), 0)
  const summary = group.locator('#frame summary')
  await summary.click()
  const change = async (name, value) => {
    const field = group.locator('[name=' + name + ']')
    await field.fill(value)
    await field.press('Tab')
    await p.evaluate(() => new Promise(requestAnimationFrame))
  }
  await change('gutter', '10')
  const radius = group.locator('[name=radius]')
  await radius.fill('12')
  await p.evaluate(() => new Promise(requestAnimationFrame))
  assert.equal(await radius.evaluate((el) => document.activeElement === el), true)
  const saved = () =>
    p.evaluate(() => JSON.parse(localStorage.getItem('spatialdock.1.preferences')).appearance.sizes)
  assert.equal((await saved()).radius, 12)
  await radius.fill('')
  assert.equal((await saved()).radius, 12)
  await radius.fill('999999')
  assert.equal((await saved()).radius, 12)
  await group.locator('[data-reset=radius]').click()
  assert.equal((await saved()).radius, undefined)
  assert.equal((await saved()).gutter, 10)
  await group.locator('#frame .reset-section').click()
  assert.deepEqual(await saved(), {})
  await change('gutter', '10')
  await change('radius', '15')
  assert.equal(
    await panel('A')
      .locator('.sd-frame')
      .evaluate((n) => getComputedStyle(n).borderRadius),
    '15px',
  )
  await summary.click()
  await group.locator('#effects summary').click()
  await group.locator('[name=operation]').selectOption('join')
  const color = group.locator('[name=outlineColor]')
  const theme = group.locator('[name=theme]')
  const original = await color.inputValue()
  await change('outlineAlpha', '0.42')
  await theme.selectOption('dark')
  assert.equal(await color.inputValue(), original)
  await group.locator('[data-reset=outlineColor]').click()
  assert.notEqual(await color.inputValue(), original)
  await theme.selectOption('light')
  assert.equal(await color.inputValue(), original)
  await change('outlineAlpha', '0.43')
  await change('strokeWidth', '5')
  await group.locator('[name=fill]').uncheck()
  await shot('global-theme')
  await p.reload()
  await panel('A').waitFor()
  const root = p.locator('main .sd-root:visible')
  const values = await root.evaluate((n) =>
    ['gap', 'dock-radius', 'join-outline', 'join-stroke', 'join-fill'].map((s) =>
      n.style.getPropertyValue('--sd-' + s),
    ),
  )
  assert.equal(values[0], '10px')
  assert.equal(values[1], '15px')
  assert.ok(values[2].includes('0.43'))
  assert.equal(values[3], '5px')
  assert.equal(values[4], 'transparent')
  assert.equal(await action(panel('A'), 'collapse').count(), 0)
  await p.locator('#settings').click()
  await group.locator('#reset-appearance').click()
  await collapse.check()
  await action(panel('A'), 'collapse').waitFor()
  await p.locator('#dismiss').click()
  assert.equal(await action(panel('A'), 'collapse').count(), 1)
  await action(panel('A'), 'menu').click()
  const form = p.locator('.sd-style')
  const bounds = await form.boundingBox()
  for (const btn of await form.locator('button').all()) {
    const r = await btn.boundingBox()
    assert.ok(r.x >= bounds.x && r.x + r.width <= bounds.x + bounds.width)
  }
  await shot('commands-light')
  await p.keyboard.press('Escape')
  console.log('A10 persisted global geometry, visibility, independent opacity, reset and panel bounds')
}
