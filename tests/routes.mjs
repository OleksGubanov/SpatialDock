import assert from 'node:assert/strict'

export async function routes(p, use, begin, shot) {
  const panel = (id) => p.locator('.sd-area[data-id=' + id + ']')
  const corner = (id, k) => panel(id).locator('[data-corner=' + k + ']')
  const json = () => p.evaluate(() => core.serialize())
  const dims = () =>
    p
      .locator('.sd-area')
      .evaluateAll((nodes) =>
        nodes.map((n) => [n.offsetLeft, n.offsetTop, n.offsetWidth, n.offsetHeight]),
      )
  const escape = async () => {
    await p.keyboard.press('Escape')
    await p.mouse.up()
  }
  for (const fx of [false, true])
    for (const fy of [false, true])
      for (const t of [false, true]) {
        await use({ layout: 'Multi-area', width: 1080, height: 720 })
        await p.evaluate(
          ([fx, fy, t]) => {
            const s = core.layout
            for (const a of s.areas) {
              let { left: l, top: u, right: r, bottom: b } = a.rect
              if (fx) [l, r] = [1080 - r, 1080 - l]
              if (fy) [u, b] = [720 - b, 720 - u]
              if (t) a.control.side = 'left'
              a.rect = t
                ? { left: u * 1.5, right: b * 1.5, top: l / 1.5, bottom: r / 1.5 }
                : { left: l, right: r, top: u, bottom: b }
              a.content = 't2'
            }
            if (!core.load(JSON.stringify(s)).ok) throw Error('load')
            window.nodes = [...document.querySelectorAll('textarea')]
            nodes[0].value = 'retained'
            nodes[0].focus()
            nodes[0].setSelectionRange(2, 5)
          },
          [fx, fy, t],
        )
        const saved = await json(),
          before = await dims()
        const x = fx ? 'r' : 'l',
          y = fy ? 'b' : 't'
        const handle = corner('D', t ? (fx ? 'b' : 't') + (fy ? 'r' : 'l') : y + x)
        const point = (x, y) => {
          if (fx) x = 1080 - x
          if (fy) y = 720 - y
          return t ? [y * 1.5, x / 1.5] : [x, y]
        }
        const goal = point(88, 50)
        await begin(handle, goal)
        const after = await dims()
        assert.equal(after[3][t ? 3 : 2], t ? 720 : 1080)
        for (const i of [2, 4, 5]) assert.deepEqual(after[i], before[i])
        assert.equal(await json(), saved)
        if (!fx && !fy && !t) await shot('multi-preview')
        await p.mouse.move(...point(530, 45))
        assert.notDeepEqual(await dims(), after)
        await p.mouse.move(...goal)
        assert.deepEqual(await dims(), after)
        await escape()
        assert.deepEqual(await dims(), before)
        assert.equal(await p.evaluate(() => core.canUndo), false)
        await begin(handle, goal)
        await p.mouse.up()
        assert.deepEqual(await dims(), after)
        assert.equal(await p.evaluate(() => core.execute({ type: 'undo' }).ok && !core.canUndo), true)
        assert.equal(await json(), saved)
        await p.evaluate(() => core.execute({ type: 'redo' }))
        assert.deepEqual(await dims(), after)
        assert.ok(
          await p.evaluate(
            () =>
              nodes.every((n, i) => document.querySelectorAll('textarea')[i] === n) &&
              nodes[0].value === 'retained' &&
              document.activeElement === nodes[0] &&
              nodes[0].selectionStart === 2 &&
              nodes[0].selectionEnd === 5,
          ),
        )
      }
  for (const [layout, id, goal, file] of [
    ['Reflow', 'A', [930, 80], 'repack'],
    ['Cascade', 'A', [970, 70], 'cascade'],
    ['Non-slicing', 'A', [900, 100], 'wheel'],
    ['Blocked', 'A', [940, 55], 'blocked'],
  ]) {
    await use({ width: 1080, height: 720, layout })
    const before = await dims()
    await begin(corner(id, 'tr'), goal)
    await shot(file)
    if (layout === 'Blocked') {
      assert.equal(await p.locator('[data-invalid]').count(), 1)
      await p.mouse.up()
      assert.equal(await p.evaluate(() => core.canUndo), false)
    } else {
      const after = await dims()
      assert.equal(after[0][2], 1080)
      if (layout === 'Cascade') assert.ok(after[6][1] > before[6][1])
      if (layout === 'Reflow') assert.deepEqual(after[4], before[4])
      await escape()
    }
    assert.deepEqual(await dims(), before)
  }
  await use({ width: 1080, height: 720, layout: 'T-junction' })
  const start = await json(),
    before = await dims()
  const handle = corner('A', 'tr')
  await begin(handle, [850, 142])
  assert.deepEqual((await dims())[0], [0, 0, 1080, 360])
  assert.equal(await p.locator('[data-flight=away]').count(), 0)
  await shot('safe-t')
  await p.mouse.up()
  assert.equal(await panel('B').count(), 1)
  await p.evaluate(() => core.execute({ type: 'undo' }))
  await p.evaluate(() => {
    window.allow = core.beforeRemove(() => false)
  })
  await p.keyboard.down('Shift')
  for (const veto of [true, false]) {
    await begin(handle, [850, 142])
    assert.equal(await p.locator('.sd-hint[data-closing=B]').count(), 1)
    assert.equal(await json(), start)
    if (veto) await shot('explicit-t')
    await p.mouse.up()
    if (veto) {
      assert.equal(await json(), start)
      assert.deepEqual(await dims(), before)
      assert.equal(await p.locator('[data-flight]').count(), 0)
      await p.evaluate(() => allow())
    }
  }
  await p.keyboard.up('Shift')
  assert.equal(await panel('B').count(), 0)
  assert.deepEqual((await dims())[1], [0, 360, 1080, 360])
  await p.evaluate(() => core.execute({ type: 'undo' }))
  assert.equal(await json(), start)
  console.log('A01–04 8 mirrored/transposed mouse paths, pressure, retiling, T, warning, veto, rollback')
}

export async function carried(p, use, begin, shot) {
  for (const side of ['top', 'right', 'bottom', 'left'])
    for (const align of ['start', 'center', 'end']) {
      await use({ layout: 'T-junction', width: 1120, height: 730 })
      await p.evaluate(
        ([side, align]) => {
          const s = core.layout
          Object.assign(s.areas[1], { content: 't0', pins: ['t1', 't2'] })
          Object.assign(s.areas[1].control, { side, align })
          renderer.setAppearance({ sizes: { border: 3, notchDepth: 40 } })
          if (!core.load(JSON.stringify(s)).ok) throw Error('load')
        },
        [side, align],
      )
      const panel = p.locator('[data-id=B]')
      await begin(panel.locator('[data-action=grip]'), [270, 300])
      for (const [x, y] of [
        [270, 300],
        [90, 300],
        [8, 300],
        [553, 300],
      ]) {
        await p.mouse.move(x, y)
        const f = p.locator('.sd-flight')
        assert.equal(await f.count(), 1)
        assert.equal(await f.getAttribute('data-side'), side)
        assert.equal(await panel.locator('.sd-notch').count(), 0)
        assert.equal(await panel.getAttribute('data-flight'), 'inserted')
        assert.equal(await panel.locator('.sd-corner').count(), 4)
        assert.equal(await f.locator('[data-action=select]').count(), 2)
        assert.ok(
          await f.evaluate(
            (n) =>
              n.querySelector('.sd-path path').getAttribute('d').endsWith('Z') &&
              getComputedStyle(n.querySelector('.sd-path')).strokeWidth === '3px' &&
              [...n.querySelectorAll('.sd-icon svg')].every((s) => {
                const m = s.getScreenCTM()
                return m.a > 0 && m.d > 0 && !m.b && !m.c
              }),
          ),
        )
        if (side === 'right' && align === 'center') await shot('carry-' + x)
      }
      await p.mouse.up()
      assert.equal(await p.locator('.sd-flight').count(), 0)
      assert.equal(await panel.locator('.sd-notch').getAttribute('data-side'), side)
      assert.equal(
        await p.evaluate(() => core.layout.areas.find((a) => a.id === 'B').control.align),
        align,
      )
    }
  console.log('A05 A06 12 placements × 4 targets, closed outline, pins and upright icons')
}
