import assert from 'node:assert/strict'

export async function edges(p, panel, layout, begin, shot) {
  const strategy = p.locator('#algorithm')
  const algorithm = async (value) => {
    await p.locator('#settings').click()
    if (!(await p.locator('#gestures').evaluate((d) => d.open)))
      await p.locator('#gestures > summary').click()
    await strategy.selectOption(value)
    await p.locator('#dismiss').click()
  }
  const dimensions = () =>
    p
      .locator('.sd-plane:visible>.sd-area')
      .evaluateAll((nodes) =>
        nodes.map((n) => [n.offsetLeft, n.offsetTop, n.offsetWidth, n.offsetHeight]),
      )
  const edge = (id, side) => panel(id).locator('[data-edge=' + side + ']')
  const move = async (id, side, dx, dy) => {
    const loc = edge(id, side),
      r = await loc.boundingBox()
    await begin(loc, [r.x + r.width / 2 + dx, r.y + r.height / 2 + dy])
  }
  const saved = () => p.evaluate(() => localStorage.getItem('spatialdock.1.Chain'))
  assert.equal(await strategy.inputValue(), 'proportional')
  await layout('Chain')
  await p.locator('#reset').click()
  const before = await dimensions()
  const plane = p.locator('.sd-plane:visible')
  for (const kind of ['proportional', 'sequential']) {
    await algorithm(kind)
    assert.deepEqual(await dimensions(), before)
    const json = await saved()
    await move('A', 'right', 180, 0)
    assert.equal(await saved(), json)
    const during = await dimensions()
    assert.equal(during[0][2], before[0][2] + 180)
    for (const k of [1, 2, 3]) {
      const freed = before[k][2] - during[k][2]
      assert.ok(Math.abs(freed - (kind === 'proportional' ? 60 : k === 1 ? 180 : 0)) <= 1)
    }
    assert.equal((await plane.locator('.sd-line').boundingBox()).height, before[0][3])
    const opposite = kind === 'sequential' ? 'proportional' : 'sequential'
    const hint = plane.locator('.sd-hint')
    let inverted
    for (let j = 0; j < 4; j++) {
      await p.keyboard.down('Shift')
      assert.equal(await hint.getAttribute('data-algorithm'), opposite)
      const widths = await dimensions()
      assert.notDeepEqual(widths, during)
      if (inverted) assert.deepEqual(widths, inverted)
      inverted = widths
      assert.equal(await strategy.inputValue(), kind)
      assert.equal(await saved(), json)
      await p.keyboard.up('Shift')
      assert.deepEqual(await dimensions(), during)
      assert.equal(await hint.getAttribute('data-algorithm'), kind)
    }
    await p.keyboard.down('Shift')
    await shot('shift-' + kind)
    await p.mouse.up()
    await p.keyboard.up('Shift')
    assert.deepEqual(await dimensions(), inverted)
    await p.locator('#undo').click()
    assert.deepEqual(await dimensions(), before)
    assert.ok(await p.locator('#undo').isDisabled())
    await p.locator('#redo').click()
    assert.deepEqual(await dimensions(), inverted)
    await p.locator('#undo').click()
    for (const cancel of ['blur', 'Escape']) {
      await move('A', 'right', 180, 0)
      await p.keyboard.down('Shift')
      if (cancel === 'blur') await p.evaluate(() => window.dispatchEvent(new Event('blur')))
      else await p.keyboard.press('Escape')
      await p.mouse.up()
      await p.keyboard.up('Shift')
      assert.deepEqual(await dimensions(), before)
      assert.ok(await p.locator('#undo').isDisabled())
    }
    await move('A', 'right', 180, 0)
    assert.deepEqual(await dimensions(), during)
    await shot('chain-' + kind)
    await p.mouse.up()
    assert.deepEqual(await dimensions(), during)
    await p.locator('#undo').click()
    assert.deepEqual(await dimensions(), before)
    assert.ok(await p.locator('#undo').isDisabled())
    await p.locator('#redo').click()
    assert.deepEqual(await dimensions(), during)
    await p.locator('#undo').click()
    await move('D', 'left', -150, 0)
    assert.equal((await dimensions())[3][2], before[3][2] + 150)
    await p.keyboard.press('Escape')
    await p.mouse.up()
    assert.deepEqual(await dimensions(), before)
    await layout('Grid')
    await p.locator('#reset').click()
    const grid = await dimensions()
    for (const dy of [-82, 82]) {
      await move('A', 'bottom', 0, dy)
      const r = await dimensions()
      assert.equal(r[0][3], grid[0][3] + dy)
      assert.equal(r[1][3], grid[1][3] + dy)
      assert.equal(
        (await plane.locator('.sd-line').boundingBox()).width,
        (await plane.boundingBox()).width,
      )
      await p.mouse.up()
      await p.locator('#undo').click()
      assert.deepEqual(await dimensions(), grid)
    }
    await layout('Non-slicing')
    await p.locator('#reset').click()
    const wheel = await dimensions()
    await move('E', 'right', 48, 0)
    assert.notDeepEqual(await dimensions(), wheel)
    await shot('wheel-' + kind)
    await p.mouse.up()
    await p.locator('#undo').click()
    assert.deepEqual(await dimensions(), wheel)
    await layout('Chain')
  }
  for (const key of ['Control', 'Alt', 'Meta', 'Shift']) {
    await p.locator('#settings').click()
    if (!(await p.locator('#gestures').evaluate((d) => d.open)))
      await p.locator('#gestures > summary').click()
    await p.locator('[name=resizeModifier]').selectOption(key)
    await p.locator('[name=showResizeHint]').setChecked(key === 'Shift')
    await p.locator('#dismiss').click()
    await move('A', 'right', 180, 0)
    const baseline = await dimensions()
    assert.equal(await plane.locator('.sd-hint').count(), key === 'Shift' ? 1 : 0)
    await p.keyboard.down(key)
    assert.notDeepEqual(await dimensions(), baseline)
    await p.keyboard.up(key)
    assert.deepEqual(await dimensions(), baseline)
    await p.keyboard.press('Escape')
    await p.mouse.up()
  }
  console.log('P04 modifier inversion, stationary pointer, remapping, blur, escape, history')
  await p.reload()
  await plane.waitFor()
  assert.equal(await strategy.inputValue(), 'sequential')
  await algorithm('proportional')
  await layout('T-junction')
  await p.locator('#reset').click()
  const initial = await dimensions()
  const bounds = await plane.boundingBox()
  const grip = (id) => panel(id).locator('[data-action=grip]')
  const xy = (u, v) => [bounds.x + u * bounds.width, bounds.y + v * bounds.height]
  await begin(grip('A'), xy(0.995, 0.36))
  const wide = await dimensions()
  assert.equal(wide[0][3], bounds.height)
  assert.equal(wide[0][0] + wide[0][2], bounds.width)
  assert.equal(wide[1][2], wide[2][2])
  assert.ok((await plane.locator('.sd-hint').innerText()).includes('Вдоль ребра'))
  await shot('edge-outer')
  await p.mouse.move(...xy(0.9, 0.36))
  assert.equal((await dimensions())[0][3], initial[1][3])
  await p.mouse.move(...xy(0.995, 0.36))
  assert.deepEqual(await dimensions(), wide)
  await p.mouse.up()
  assert.deepEqual(await dimensions(), wide)
  await p.locator('#undo').click()
  assert.deepEqual(await dimensions(), initial)
  // Split the left stem. Its left half now has an exact recipient
  // to its right, while two stacked docks meet the same internal edge.
  await panel('A').locator('[data-action=menu]').click()
  await p.locator('.sd-popup [data-action=vertical]').click()
  const four = await dimensions()
  await begin(grip('A'), xy(0.505, 0.3))
  const inner = await dimensions()
  assert.equal(inner[0][0], initial[0][2])
  assert.equal(inner[0][3], bounds.height)
  assert.equal(inner[1][0], inner[2][0])
  await shot('edge-inner')
  await p.mouse.up()
  assert.deepEqual(await dimensions(), inner)
  await p.locator('#undo').click()
  assert.deepEqual(await dimensions(), four)
  await p.locator('#reset').click()
  console.log(
    'A01 A02 A04 A06 real pressure in both directions and axes, Grid, Non-slicing, external and internal edge bands',
  )
}
