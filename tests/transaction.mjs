import assert from 'node:assert/strict'
export async function transactions(p, use, begin, shot) {
  await use({ width: 920, height: 600, layout: 'T-junction', options: { cancelKey: 'F4' } })
  await p.evaluate(() => {
    const layout = core.layout
    const source = layout.areas[1]
    source.content = 't0'
    source.pins = ['t1', 't2']
    Object.assign(source.control, { side: 'right', align: 'center', order: 'reverse' })
    if (!core.load(JSON.stringify(layout)).ok) throw Error('fixture load')
    window.stats = { mount: 0, unmount: 0, commit: 0 }
    core.subscribe(() => stats.commit++)
    for (const name of ['mount', 'unmount'])
      renderer.root.addEventListener('sd:' + name, () => stats[name]++)
    window.field = document.querySelector('[data-id=B] textarea')
    field.value = 'Проверка состояния'
    field.focus()
    field.setSelectionRange(2, 6)
  })
  const handle = p.locator('[data-id=B] [data-action=grip]')
  const dom = () =>
    p.evaluate(() =>
      [...document.querySelectorAll('.sd-area')].map((n) => [
        n.offsetLeft,
        n.offsetTop,
        n.offsetWidth,
        n.offsetHeight,
      ]),
    )
  const state = () => p.evaluate(() => core.serialize())
  const original = await state(),
    originalSize = await dom()
  const checkNode = async () => {
    const result = await p.evaluate(() => [
      document.activeElement === field,
      document.querySelector('[data-id=B] textarea') === field,
      field.isConnected,
      field.value,
      field.selectionStart,
      field.selectionEnd,
      stats.mount,
      stats.unmount,
    ])
    assert.deepEqual(result, [true, true, true, 'Проверка состояния', 2, 6, 0, 0])
  }
  for (const method of ['Escape', 'F4', 'pointercancel', 'lostpointercapture', 'blur', 'invalid']) {
    await begin(handle, [47, 310])
    const flight = p.locator('.sd-flight')
    assert.equal(await flight.count(), 1)
    assert.equal(await flight.getAttribute('data-side'), 'right')
    assert.equal(await flight.locator('[data-action=select]').count(), 2)
    const pos = await flight.locator('[data-action=grip]').boundingBox()
    assert.ok(Math.abs(pos.x + pos.width / 2 - 47) < 2 && Math.abs(pos.y + pos.height / 2 - 310) < 2)
    const first = await dom()
    assert.notDeepEqual(first, originalSize)
    assert.equal(first[2][3], 600)
    if (method === 'Escape') await shot('live-insert')
    await checkNode()
    await p.mouse.move(210, 65, { steps: 5 })
    assert.notDeepEqual(await dom(), first)
    await p.mouse.move(47, 310, { steps: 5 })
    assert.deepEqual(await dom(), first)
    await p.mouse.move(965, 425)
    const away = await dom()
    assert.equal(away[2][3], 600)
    assert.equal(away[0][2], 460)
    assert.equal(await state(), original)
    if (method === 'Escape') await shot('live-extract')
    await checkNode()
    if (method === 'invalid') await p.mouse.up()
    else {
      await p.mouse.move(47, 310)
      if (method === 'pointercancel' || method === 'lostpointercapture') {
        await p.locator('.sd-plane').evaluate((node, method) => {
          const pointerId = [1, 2, 3].find((id) => node.hasPointerCapture(id))
          if (!pointerId) throw Error('missing capture')
          if (method === 'pointercancel') node.dispatchEvent(new PointerEvent(method, { pointerId }))
          else node.releasePointerCapture(pointerId)
        }, method)
        await p.mouse.move(50, 310)
      } else if (method === 'blur') await p.evaluate(() => window.dispatchEvent(new Event('blur')))
      else await p.keyboard.press(method)
      await p.mouse.up()
    }
    await checkNode()
    assert.equal(await flight.count(), 0)
    assert.deepEqual(await dom(), originalSize)
    assert.equal(await state(), original)
    assert.deepEqual(await p.evaluate(() => [core.canUndo, core.canRedo, stats.commit]), [
      false,
      false,
      0,
    ])
  }
  await begin(handle, [47, 310])
  const final = await dom()
  assert.equal(await state(), original)
  await p.mouse.up()
  await checkNode()
  assert.deepEqual(await dom(), final)
  const committed = await state()
  assert.notEqual(committed, original)
  assert.equal(await p.evaluate(() => stats.commit), 1)
  await p.evaluate(() => core.execute({ type: 'undo' }))
  assert.equal(await state(), original)
  assert.equal(await p.evaluate(() => core.canUndo), false)
  await p.evaluate(() => core.execute({ type: 'redo' }))
  assert.equal(await state(), committed)
  await checkNode()
  console.log('A04–07 live dimensions, extraction, controller, six rollback paths, focus and one commit')
}
export async function stripGestures(p, use, exec, shot) {
  for (const [i, side] of ['top', 'bottom', 'left', 'right'].entries()) {
    await use({
      width: 960,
      height: 640,
      options: { showCollapse: i % 2 === 0, appearance: { sizes: { strip: 49 } } },
    })
    const source = p.locator('[data-id=A]')
    const edge = ['bottom', 'top', 'right', 'left'][i]
    await exec({ type: 'control', id: 'A', patch: { side } })
    await exec({ type: 'split', id: 'A', newId: 'B', side: edge })
    const node = source.locator('textarea')
    await node.fill('State ' + side)
    const instance = await node.getAttribute('data-instance')
    const grip = source.locator('[data-edge=' + edge + ']')
    const axis = i < 2 ? 'height' : 'width'
    const sign = i % 2 ? -1 : 1
    const button = source.locator('[data-action=collapse]')
    assert.equal(await button.count(), i % 2 ? 0 : 1)
    const resize = async (n) => {
      const r = await grip.boundingBox()
      const from = (await source.boundingBox())[axis]
      const dx = sign * (n - from)
      const x = r.x + r.width / 2,
        y = r.y + r.height / 2
      await p.mouse.move(x, y)
      await p.mouse.down()
      await p.mouse.move(x + (i < 2 ? 0 : dx), y + (i < 2 ? dx : 0))
      assert.equal((await source.boundingBox())[axis], n)
      await p.mouse.up()
    }
    const original = await p.evaluate(() => core.serialize())
    await resize(49)
    assert.equal(await node.isVisible(), false)
    if (!i) assert.equal(await button.getAttribute('aria-label'), 'Развернуть док')
    const folded = await p.evaluate(() => core.serialize())
    await shot('strip-' + side)
    await resize(50)
    assert.equal(await source.getAttribute('data-collapsed'), 'false')
    assert.equal(await node.getAttribute('data-instance'), instance)
    assert.equal(await node.inputValue(), 'State ' + side)
    await exec({ type: 'undo' })
    assert.equal(await p.evaluate(() => core.serialize()), folded)
    await exec({ type: 'undo' })
    assert.equal(await p.evaluate(() => core.serialize()), original)
    await exec({ type: 'redo' })
    assert.equal(await p.evaluate(() => core.serialize()), folded)
    await source.locator('[data-action=menu]').click()
    await p.locator('.sd-popup [data-action=collapse]').click()
    assert.equal(await node.inputValue(), 'State ' + side)
    assert.equal(await node.getAttribute('data-instance'), instance)
    await shot('restored-' + side)
  }
  console.log('A03 A06 real pointer on all normal axes, 49 → 50, optional control, resize undo/redo')
}
export async function invalidDrop(p, use, exec, begin, shot) {
  await use({
    width: 920,
    height: 600,
    options: {
      appearance: {
        effects: {
          invalid: { strokeWidth: 4, outlineColor: [205, 45, 41, 0.7], fillColor: [201, 10, 50, 0.17] },
        },
      },
    },
  })
  await exec({ type: 'collapse', id: 'A' })
  const before = await p.evaluate(() => core.serialize())
  await begin(p.locator('[data-id=D1] [data-action=grip]'), [470, 240])
  const mark = p.locator('.sd-preview[data-invalid]')
  const style = await mark.evaluate((n) => [
    getComputedStyle(n).borderWidth,
    getComputedStyle(n).borderColor,
    getComputedStyle(n).backgroundColor,
  ])
  assert.deepEqual(style, ['4px', 'rgba(205, 45, 41, 0.7)', 'rgba(201, 10, 50, 0.17)'])
  assert.ok((await p.locator('.sd-hint').innerText()).includes('заполнить'))
  await shot('invalid-extraction')
  await p.mouse.up()
  assert.equal(await p.evaluate(() => core.serialize()), before)
  assert.equal(await p.locator('.sd-flight').count(), 0)
  await exec({ type: 'undo' })
  assert.equal(await p.evaluate(() => core.canUndo), false)
  console.log('D208 invalid extraction shows configured outline and fill and rolls back')
}
